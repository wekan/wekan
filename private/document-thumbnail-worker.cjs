'use strict';

const { workerData, parentPort } = require('node:worker_threads');
const { createRequire } = require('node:module');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const { kind, input, rows, edge } = workerData;
const load = createRequire(path.join(process.cwd(), 'npm', 'package.json'));
const pdfRoot = path.dirname(load.resolve('pdfjs-dist/package.json'));
const { createCanvas, loadImage } = createRequire(path.join(pdfRoot, 'package.json'))('@napi-rs/canvas');
const sharp = load('sharp');

const officeOptions = {
  resourceLimits: { maxArchiveEntryBytes: 16 * 1024 * 1024, maxTotalInflatedBytes: 64 * 1024 * 1024, maxArchiveEntries: 2048 },
  factory: {
    createCanvas(width, height) {
      if (!Number.isFinite(width * height) || width < 1 || height < 1 || width * height > 4_000_000) {
        throw new Error('Document canvas exceeds the conversion limit');
      }
      return createCanvas(width, height);
    },
    async loadImage(bytes, target) {
      let image = sharp(Buffer.from(bytes), { limitInputPixels: 4_000_000, failOn: 'error' });
      if (target?.width && target?.height) {
        image = image.resize(Math.min(edge, Math.ceil(target.width)), Math.min(edge, Math.ceil(target.height)),
          { fit: 'inside', withoutEnlargement: true });
      }
      return loadImage(await image.png().toBuffer());
    },
  },
};

async function renderPdf() {
  const { getDocument, AnnotationMode, VerbosityLevel } = await import(
    pathToFileURL(load.resolve('pdfjs-dist/legacy/build/pdf.mjs')).href);
  const local = dir => path.join(pdfRoot, dir) + path.sep;
  const document = getDocument({
    data: input, verbosity: VerbosityLevel.ERRORS, useSystemFonts: false, useWorkerFetch: false,
    cMapUrl: local('cmaps'), cMapPacked: true, standardFontDataUrl: local('standard_fonts'),
    wasmUrl: local('wasm'), canvasMaxAreaInBytes: 16_000_000, maxImageSize: 16_000_000,
  });
  try {
    const page = await (await document.promise).getPage(1);
    const original = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: edge / Math.max(original.width, original.height) });
    const canvas = officeOptions.factory.createCanvas(Math.max(1, Math.ceil(viewport.width)),
      Math.max(1, Math.ceil(viewport.height)));
    await page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport,
      annotationMode: AnnotationMode.DISABLE }).promise;
    return canvas;
  } finally {
    await document.destroy();
  }
}

function drawRows(rows, sheet) {
  const canvas = createCanvas(edge, sheet ? 320 : edge);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.font = '17px sans-serif';
  let y = 16;
  for (const row of rows) {
    if (y + 22 > canvas.height) break;
    const values = sheet ? row.slice(0, 6) : [row.join('  ')];
    const width = sheet ? 80 : edge - 24;
    for (let col = 0; col < values.length; col += 1) {
      const x = 12 + col * width;
      if (sheet) {
        ctx.strokeStyle = '#ccd2da';
        ctx.strokeRect(x, y, width, 22);
      }
      ctx.fillStyle = '#202832';
      ctx.fillText(String(values[col] ?? '').slice(0, 100), x + 3, y + 17, width - 6);
    }
    y += 22;
  }
  return canvas;
}

function drawDxf(paths) {
  const canvas = createCanvas(edge, edge);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, edge, edge);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const outline of paths) {
    for (const [x, y] of outline) {
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
  }
  const span = Math.max(maxX - minX, maxY - minY);
  if (!span) throw new Error('DXF geometry has no extent');
  const size = edge - 32;
  const left = (edge - (maxX - minX) / span * size) / 2;
  const top = (edge - (maxY - minY) / span * size) / 2;
  ctx.strokeStyle = '#202832';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (const outline of paths) {
    outline.forEach(([x, y], i) => {
      const px = left + (x - minX) / span * size;
      const py = top + (maxY - y) / span * size;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
  }
  ctx.stroke();
  return canvas;
}

async function renderOffice() {
  const { openDocxDocument, openXlsxWorkbook, openPptxPresentation } = await import(
    pathToFileURL(load.resolve('@wekan/office-open-xml-viewer/node')).href);
  if (kind === 'docx') {
    const doc = await openDocxDocument(input, officeOptions);
    try {
      const { widthPt, heightPt } = doc.pageSize(0);
      return await doc.renderPage(0, { width: Math.max(1, Math.floor(edge * widthPt / Math.max(widthPt, heightPt))), dpr: 1 });
    } finally { await doc.close(); }
  }
  if (kind === 'pptx') {
    const doc = await openPptxPresentation(input, officeOptions);
    try {
      const width = Math.max(1, Math.floor(edge * doc.slideWidth / Math.max(doc.slideWidth, doc.slideHeight)));
      const canvas = createCanvas(1, 1);
      for await (const slide of doc.slides()) {
        await doc.renderSlide(canvas, slide, { width, dpr: 1, factory: officeOptions.factory });
        return canvas;
      }
      throw new Error('Presentation has no slides');
    } finally { await doc.close(); }
  }
  const doc = await openXlsxWorkbook(input, officeOptions);
  try {
    const grid = [];
    for await (const chunk of doc.worksheetRows(0)) {
      if (chunk.kind !== 'rows') break;
      for (const row of chunk.rows) {
        if (row.hidden) continue;
        const cells = Array(6).fill('');
        for (const { col, value } of row.cells) {
          if (col < 0 || col >= cells.length) continue;
          cells[col] = value.text ?? value.number ?? value.bool ?? value.error
            ?? doc.workbookIndex.sharedStrings[value.si]?.text ?? '';
        }
        grid.push(cells);
        if (grid.length === 13) break;
      }
      if (grid.length === 13) break;
    }
    return drawRows(grid, true);
  } finally { await doc.close(); }
}

(async () => {
  let image;
  if (kind === 'embedded') image = Buffer.from(input);
  else {
    const canvas = kind === 'pdf' ? await renderPdf()
      : kind === 'dxf' ? drawDxf(input)
      : rows ? drawRows(rows, kind === 'ods' || kind === 'xls') : await renderOffice();
    image = canvas.toBuffer('image/png');
  }
  const webp = await sharp(image, { limitInputPixels: 4_000_000, failOn: 'error' })
    .flatten({ background: '#fff' }).resize(edge, edge, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 80 }).toBuffer();
  parentPort.postMessage(webp);
})().catch(error => parentPort.postMessage({ error: error.message }));
