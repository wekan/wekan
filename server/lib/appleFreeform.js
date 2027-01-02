'use strict';

const { execFile } = require('node:child_process');
const { createRequire } = require('node:module');
const path = require('node:path');
const fs = require('node:fs/promises');
const { IMAGE_MAX_BYTES, loadSharpAtRuntime } = require('./imageGif.js');

// Keep PDF parsing in a separate, time- and memory-bounded process, as for
// attachment indexing. Only local package paths are supplied on argv.
const render = String.raw`
const { pathToFileURL } = require('node:url');
async function render() {
  const [, library, worker, assets] = process.argv;
  const pdf = await import(pathToFileURL(library).href);
  pdf.GlobalWorkerOptions.workerSrc = pathToFileURL(worker).href;
  const task = pdf.getDocument({
    data: new Uint8Array(require('node:fs').readFileSync(0)),
    isEvalSupported: false, verbosity: 0, maxImageSize: 16000000,
    standardFontDataUrl: assets + '/standard_fonts/', cMapUrl: assets + '/cmaps/', cMapPacked: true,
  });
  try {
    const doc = await task.promise;
    if (doc.numPages !== 1) throw Error();
    const page = await doc.getPage(1);
    const unit = page.getViewport({ scale: 1 });
    const scale = Math.min(4, 3200 / Math.max(unit.width, unit.height));
    const viewport = page.getViewport({ scale });
    const width = Math.ceil(viewport.width), height = Math.ceil(viewport.height);
    if (!(width > 0 && width <= 3200 && height > 0 && height <= 3200)) throw Error();
    const { canvas, context } = doc.canvasFactory.create(width, height);
    await page.render({ canvasContext: context, viewport, annotationMode: pdf.AnnotationMode.DISABLE }).promise;
    const labels = [];
    for await (const chunk of page.streamTextContent()) {
      for (const t of chunk.items) {
        if (!t.str?.trim() || !t.height) continue;
        const [x,y] = viewport.convertToViewportPoint(t.transform[4], t.transform[5]);
        labels.push({ x, y, w: t.width * scale, h: t.height * scale, text: t.str.slice(0,240) });
        if (labels.length > 2000) throw Error();
      }
    }
    const jpeg = canvas.toBuffer('image/jpeg', 93);
    if (jpeg.length > 2000000) throw Error();
    return JSON.stringify({ width, height, labels, jpeg: jpeg.toString('base64') });
  } finally { await task.destroy(); }
}
console.log = console.warn = console.error;
render().then(result => process.stdout.write(result)).catch(() => { process.exitCode = 1; });
`;

async function renderPage(file, svg) {
  if ((await fs.stat(file)).size > IMAGE_MAX_BYTES) throw new Error('Whiteboard file exceeds 32 MiB.');
  const input = await fs.readFile(file);
  const vector = svg && require('./whiteboardSvg');
  const layout = svg && vector.svgInput(input);
  const local = createRequire(path.join(process.cwd(), 'npm', 'package.json'));
  const output = await new Promise((resolve, reject) => {
    const child = execFile(process.execPath, [
      '--max-old-space-size=128', '--input-type=commonjs', '-e', ...(svg ? [vector.renderSvg, local.resolve('sharp')] : [render,
      local.resolve('pdfjs-dist/legacy/build/pdf.mjs'), local.resolve('pdfjs-dist/legacy/build/pdf.worker.mjs'),
      path.dirname(local.resolve('pdfjs-dist/package.json'))]),
    ], { timeout: 30000, killSignal: 'SIGKILL', maxBuffer: 4 * 1024 * 1024, windowsHide: true,
      env: { SystemRoot: process.env.SystemRoot, LD_LIBRARY_PATH: process.env.LD_LIBRARY_PATH },
    }, (error, data) => error ? reject(new Error(svg ? 'Cannot render this SVG.' : 'Cannot read this single-page PDF.')) : resolve(data));
    child.stdin.on('error', () => child.kill('SIGKILL'));
    child.stdin.end(input);
  });
  const page = JSON.parse(output);
  if (svg) page.labels = vector.scaleLabels(layout, page);
  return page;
}

// Group nearby ink on a small grid. Preserve the occupied spans of each
// object so dragging a curve does not take unrelated pixels inside its box.
function regions(rgb, width, height, labels) {
  const grid = new Uint8Array(width * height);
  for (let i = 0; i < grid.length; i++) {
    if (Math.min(rgb[3 * i], rgb[3 * i + 1], rgb[3 * i + 2]) < 234) grid[i] = 1;
  }
  const queue = new Int32Array(grid.length);
  const regions = [];
  for (let start = 0; start < grid.length && regions.length < 150; start++) {
    if (!grid[start]) continue;
    let count = 0, left = width, right = 0, bottom = 0;
    const top = Math.floor(start / width);
    function add(i) {
      if (grid[i]) {
        grid[i] = 0;
        queue[count++] = i;
      }
    }
    add(start);
    for (let i = 0; i < count; i++) {
      const n = queue[i], x = n % width;
      left = Math.min(left, x);
      right = Math.max(right, x);
      bottom = Math.max(bottom, Math.floor(n / width));
      for (let dx = Math.max(-2, -x); dx <= 2 && x + dx < width; dx++) {
        for (let dy = -2; dy <= 2; dy++) add(n + dx + dy * width);
      }
    }
    if (count < 12 || right - left < 3 || bottom - top < 3) continue;
    const x = left * 4, y = top * 4, w = (right - left + 1) * 4, h = (bottom - top + 1) * 4;
    const inside = labels.filter(t => t.x + t.w / 2 >= x && t.x + t.w / 2 <= x + w &&
      t.y - t.h / 2 >= y && t.y - t.h / 2 <= y + h);
    // Keep multi-cell grids intact. Give each value its own editable box.
    if (inside.length > 1 || labels.some(t => x < t.x + t.w && x + w > t.x &&
        y < t.y && y + h > t.y - t.h && h < t.h * 1.5)) continue;
    const region = { x, y, sx: x, sy: y, w, h, color: '#ffffff' };
    if (inside.length) {
      const label = inside[0];
      if (h < 2 * label.h) continue;
      region.originalText = label.text;
      label.used = true;
      const sample = ((top + Math.floor(h / 16)) * width + left + Math.floor(w / 16)) * 3;
      region.color = '#' + rgb.subarray(sample, sample + 3).toString('hex');
    } else if (count < (w * h / 16) * 0.3) {
      const spans = new Map();
      for (let i = 0; i < count; i++) {
        const col = queue[i] % width - left, row = Math.floor(queue[i] / width) - top;
        const [a, b] = spans.get(row) || [col, col];
        spans.set(row, [Math.min(a, col), Math.max(b, col)]);
      }
      region.spans = Array.from(spans, ([row, [a, b]]) => [4 * row, 4 * a, 4 * (b - a + 1)]);
    }
    regions.push(region);
  }
  for (const label of labels) {
    if (label.used || regions.length >= 200) continue;
    const x = Math.max(0, Math.floor(label.x - 3)), y = Math.max(0, Math.floor(label.y - label.h));
    const w = Math.min(width * 4 - x, Math.ceil(label.w + 6)), h = Math.min(height * 4 - y, Math.ceil(label.h * 1.3));
    if (w >= 5 && h >= 5) regions.push({ x, y, sx: x, sy: y, w, h, color: '#ffffff', originalText: label.text });
  }
  return regions;
}

let queue = Promise.resolve();
function readFreeform(file, svg = false) {
  const job = queue.then(async () => {
    const { width, height, jpeg, labels } = await renderPage(file, svg);
    const w = Math.floor(width / 4), h = Math.floor(height / 4);
    if (!w || !h) throw new Error('Empty whiteboard.');
    const rgb = await loadSharpAtRuntime()(Buffer.from(jpeg, 'base64'), { limitInputPixels: 3200 * 3200 })
      .resize(w, h, { fit: 'fill' }).raw().toBuffer();
    const pieces = regions(rgb, w, h, labels);
    return { width, height, strokes: [], sheet: { jpeg, pieces, revision: 0 } };
  });
  queue = job.catch(() => {});
  return job;
}

module.exports = { readFreeform, regions };
