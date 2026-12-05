'use strict';

// wekan/wekan#3275: /cdn/storage/attachments/<id>/thumbnail.
// Run: node tests/attachmentThumbnail.test.cjs

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');
const { drawing, sampleDxf, sampleDoc, sampleXls, samplePpt } = require('./lib/documentThumbnailFixtures.cjs');
const { isThumbnailPath, canThumbnail, documentThumbnailKind, thumbnailUrl, THUMBNAIL_EDGE } = require('../models/lib/attachmentThumbnail.js');

const ROOT = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');

async function loadImageLib() {
  const thumbnails = await import('../server/lib/imageThumbnail.js');
  const { gifCacheKey } = await import('../server/lib/imageGif.js');
  return { ...thumbnails, gifCacheKey };
}

async function main() {
  // Only exactly "<id>/thumbnail" asks for one.
  assert.ok(isThumbnailPath('/abc123/thumbnail'));
  assert.ok(isThumbnailPath('/abc123/thumbnail?x=1'));
  for (const p of ['/abc123', '/abc123/original/photo.png', '/abc123/thumbnail/extra', '/thumbnail', '', null, '/abc/THUMBNAIL']) {
    assert.ok(!isThumbnailPath(p), String(p));
  }
  // Raster images only - never SVG, never a non-image.
  assert.ok(canThumbnail({ type: 'image/png' }));
  assert.ok(canThumbnail({ type: 'image/jpeg; charset=binary' }));
  assert.ok(canThumbnail({ name: 'photo.JPG' }), 'a migrated file with only a name');
  for (const doc of [{ type: 'image/svg+xml' }, { name: 'drawing.svg' }, { type: 'application/pdf' }, { type: 'text/html', name: 'x.png' },
    { name: 'README' }, null, {}]) {
    assert.ok(!canThumbnail(doc), JSON.stringify(doc));
  }
  assert.equal(thumbnailUrl('/cdn/storage/attachments/abc'), '/cdn/storage/attachments/abc/thumbnail');
  assert.equal(thumbnailUrl('/sub/cdn/storage/attachments/abc/'), '/sub/cdn/storage/attachments/abc/thumbnail');
  assert.equal(thumbnailUrl(''), '');
  console.log('  ok - thumbnail paths and eligible files');

  assert.equal(documentThumbnailKind({ type: 'application/pdf' }), 'pdf');
  assert.equal(documentThumbnailKind({ name: 'Report.DOCX', type: 'application/zip' }), 'docx');
  assert.equal(documentThumbnailKind({ name: 'report.pdf', type: 'text/html' }), null);
  assert.equal(documentThumbnailKind({ name: 'report.doc' }), 'doc');
  assert.equal(documentThumbnailKind({ type: 'application/vnd.ms-powerpoint' }), 'ppt');
  assert.equal(documentThumbnailKind({ name: 'order.XLS', type: 'application/x-ole-storage' }), 'xls');
  assert.equal(documentThumbnailKind({ type: 'application/dxf' }), 'dxf');
  assert.equal(documentThumbnailKind({ type: 'image/vnd.dxf', isImage: true }), 'dxf');
  assert.equal(documentThumbnailKind({ name: 'cut.dxf', type: 'text/plain' }), 'dxf');
  assert.equal(documentThumbnailKind({ name: 'cut.DXF', type: 'application/octet-stream' }), 'dxf');
  assert.equal(documentThumbnailKind({ name: 'cut.dwg', type: 'application/octet-stream' }), null);

  // Conversion: a WebP no larger than THUMBNAIL_EDGE, never enlarged.
  const lib = await loadImageLib();
  const big = await sharp({ create: { width: 3000, height: 1000, channels: 3, background: '#224488' } }).jpeg().toBuffer();
  const meta = await sharp(await lib.convertImageBufferToThumbnail(big)).metadata();
  assert.deepEqual([meta.format, meta.width, meta.height], ['webp', THUMBNAIL_EDGE, 171]);
  const small = await sharp({ create: { width: 40, height: 30, channels: 4, background: '#fff0' } }).png().toBuffer();
  const smallMeta = await sharp(await lib.convertImageBufferToThumbnail(small)).metadata();
  assert.deepEqual([smallMeta.width, smallMeta.height], [40, 30], 'never enlarged');
  // Negative: not an image, empty, or not a buffer.
  for (const bad of [Buffer.from('not an image'), Buffer.alloc(0), 'png']) {
    await assert.rejects(() => lib.convertImageBufferToThumbnail(bad));
  }
  console.log('  ok - conversion makes a bounded WebP and refuses non-images');

  const { renderDocumentThumbnail, DOCUMENT_MAX_BYTES } = await import('../server/lib/documentThumbnail.js');
  const source = read('private/document-thumbnail-worker.cjs');
  const PDFDocument = require('pdfkit');
  const pdf = await new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: [400, 200], compress: false });
    const chunks = [];
    doc.on('data', chunk => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    doc.rect(0, 0, 400, 200).fill('#3366aa');
    doc.addPage({ size: [200, 400] }).rect(0, 0, 200, 400).fill('#aa6633');
    doc.end();
  });
  const firstPage = await renderDocumentThumbnail('pdf', pdf, source);
  const pdfMeta = await sharp(firstPage).metadata();
  assert.deepEqual([pdfMeta.format, pdfMeta.width, pdfMeta.height], ['webp', 512, 256]);
  const { r, b } = (await sharp(firstPage).stats()).dominant;
  assert.ok(b > r, 'the thumbnail shows the blue first page');
  const { zipSync, strToU8 } = require('fflate');
  const docx = Buffer.from(zipSync(Object.fromEntries(Object.entries({
    '[Content_Types].xml': '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    '_rels/.rels': '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    'word/document.xml': '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Document thumbnail</w:t></w:r></w:p><w:sectPr><w:pgSz w:w="12240" w:h="15840"/></w:sectPr></w:body></w:document>',
  }).map(([name, text]) => [name, strToU8(text)]))));
  const odt = Buffer.from(zipSync({
    'content.xml': strToU8('<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"><office:body><office:text><text:p>OpenDocument thumbnail</text:p></office:text></office:body></office:document-content>'),
  }));
  for (const [kind, input] of [['docx', docx], ['odt', odt],
    ['xlsx', fs.readFileSync(path.join(ROOT, 'npm-packages/exceljs/test/data/simple_excel.xlsx'))]]) {
    const image = await renderDocumentThumbnail(kind, input, source);
    const info = await sharp(image).metadata();
    assert.equal(info.format, 'webp', kind);
    assert.ok(Math.max(info.width, info.height) <= THUMBNAIL_EDGE, kind);
    const stats = await sharp(image).stats();
    assert.ok(stats.channels.some(c => c.min < 128), `${kind} thumbnail contains document content`);
  }
  const { legacyOfficeThumbnailRows } = await import('../server/lib/legacyOfficeThumbnail.js');
  const { dxfThumbnailPaths } = await import('../server/lib/dxfThumbnail.js');
  const [, , , closingEdge, firstHole, secondHole] = dxfThumbnailPaths(sampleDxf());
  assert.deepEqual(closingEdge, [[0, 50], [0, 0]]);
  assert.deepEqual(firstHole[0], [33, 25]);
  assert.deepEqual(secondHole[0], [83, 25]);
  const curves = dxfThumbnailPaths(drawing(
    [0, 'LWPOLYLINE', 10, 0, 20, 0, 42, 1, 10, 10, 20, 0],
    [0, 'ARC', 10, 0, 20, 0, 40, 10, 50, 350, 51, 10],
    [0, 'ELLIPSE', 10, 0, 20, 0, 11, 10, 21, 0, 40, 0.5],
    [0, 'SPLINE', 10, 0, 20, 0, 10, 1, 20, 2, 10, 3, 20, 4],
    [0, 'POLYLINE', 70, 1], [0, 'VERTEX', 10, 0, 20, 0],
    [0, 'VERTEX', 10, 1, 20, 0], [0, 'SEQEND'],
    [0, 'LINE', 67, 1, 10, 0, 20, 0, 11, 1000, 21, 1000],
  ));
  assert.equal(curves.length, 6);
  assert.ok(Math.abs(curves[0][16][1] + 5) < 1e-8, 'a bulge produces a semicircle');
  assert.deepEqual(curves[3], [[0, 0], [1, 2], [3, 4]]);
  const examples = [
    ['doc', sampleDoc(), [['Workshop order'], ['Part 100']]],
    ['xls', sampleXls(), [['Part Å-100', 42, '', '', '', '']]],
    ['ppt', samplePpt(), [['First slide'], ['Workshop']]],
  ];
  for (const [kind, input, rows] of examples) {
    assert.deepEqual(await legacyOfficeThumbnailRows(kind, input), rows);
    await assert.rejects(() => renderDocumentThumbnail(kind, Buffer.from('not an Office file'), source));
  }
  for (const [kind, input] of [...examples, ['dxf', sampleDxf()]]) {
    const image = await renderDocumentThumbnail(kind, input, source);
    const info = await sharp(image).metadata();
    assert.equal(info.format, 'webp', kind);
    assert.deepEqual([info.width, info.height], [512, kind === 'xls' ? 320 : 512]);
    assert.ok((await sharp(image).stats()).channels[0].min < 100, kind);
    if (kind === 'dxf') {
      const { data: pixels, info: { channels, width } } = await sharp(image).raw().toBuffer({ resolveWithObject: true });
      const red = (x, y) => pixels[(y * width + x) * channels];
      assert.ok(red(16, 256) < 128, 'the rectangle outline is visible');
      assert.ok(red(174, 256) < 128 && red(414, 256) < 128, 'both hole outlines are visible');
      assert.ok(red(136, 256) > 240 && red(376, 256) > 240, 'the holes are white inside');
    }
  }
  await assert.rejects(() => renderDocumentThumbnail('doc', sampleDoc({ encrypted: true }), source));
  await assert.rejects(() => renderDocumentThumbnail('xls', sampleXls({ encrypted: true }), source));
  for (const bad of [Buffer.from('AutoCAD Binary DXF\r\n\0'), drawing([0, 'TEXT', 1, 'nothing']),
    drawing([0, 'LINE', 10, 'NaN', 20, 0, 11, 2, 21, 3]), Buffer.alloc(2 * 1024 * 1024 + 1, 32)]) {
    await assert.rejects(() => renderDocumentThumbnail('dxf', bad, source));
  }

  await assert.rejects(() => renderDocumentThumbnail('pdf', Buffer.from('not a PDF'), source));
  await assert.rejects(() => renderDocumentThumbnail('pdf', Buffer.alloc(DOCUMENT_MAX_BYTES + 1), source),
    /thumbnail conversion limit/);
  const embedded = Buffer.from(zipSync({ 'Thumbnails/thumbnail.png': await sharp(big).resize(92, 48).png().toBuffer() }));
  const embeddedMeta = await sharp(await renderDocumentThumbnail('odp', embedded, source)).metadata();
  assert.deepEqual([embeddedMeta.width, embeddedMeta.height], [92, 48]);

  const { getDocumentThumbnail } = await import('../server/lib/documentThumbnail.js');
  const { removePreviews, previewRoot } = require('../server/lib/attachmentPreviewStore.js');
  const { Readable } = require('node:stream');
  const folder = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'wekan-doc-thumb-'));
  const writable = process.env.WRITABLE_PATH;
  process.env.WRITABLE_PATH = folder;
  try {
    let opens = 0;
    const fetch = () => getDocumentThumbnail({ _id: 'document-test' }, 'a'.repeat(64), 'pdf', () => {
      opens += 1;
      return Readable.from([pdf]);
    }, () => source);
    const [one, two] = await Promise.all([fetch(), fetch()]);
    assert.deepEqual(one, two);
    assert.deepEqual(await fetch(), one);
    assert.equal(opens, 1, 'concurrent and subsequent reads share the generated thumbnail');
    removePreviews('document-test');
    assert.deepEqual(fs.readdirSync(previewRoot()), [], 'attachment removal also clears its thumbnail');
  } finally {
    if (writable === undefined) delete process.env.WRITABLE_PATH;
    else process.env.WRITABLE_PATH = writable;
    fs.rmSync(folder, { recursive: true, force: true });
  }
  console.log('  ok - first page, Office and OpenDocument thumbnails render actual document content');

  // Cache: bounded by count, least recently used out, keyed by file version.
  for (let i = 0; i < 510; i += 1) lib.rememberThumbnail(`k${i}`, Buffer.from([i % 256]));
  assert.equal(lib.cachedThumbnail('k0'), null, 'the oldest entries were evicted');
  assert.equal(lib.cachedThumbnail('k9'), null);
  assert.ok(lib.cachedThumbnail('k509'));
  // Reading k10 (now the oldest) makes it recent, so the next insert evicts k11.
  assert.ok(lib.cachedThumbnail('k10'));
  lib.rememberThumbnail('fresh', Buffer.from([1]));
  assert.ok(lib.cachedThumbnail('k10'), 'reading an entry keeps it');
  assert.equal(lib.cachedThumbnail('k11'), null, 'the least recently used goes first');
  // Bounded by bytes too: one oversized buffer is never cached.
  lib.rememberThumbnail('huge', Buffer.alloc(65 * 1024 * 1024));
  assert.equal(lib.cachedThumbnail('huge'), null);
  const v1 = lib.gifCacheKey({ _id: 'a', versions: { original: { size: 1, sha256: 'x' } } });
  const v2 = lib.gifCacheKey({ _id: 'a', versions: { original: { size: 2, sha256: 'y' } } });
  assert.notEqual(v1, v2, 'a replaced file does not reuse the old thumbnail');
  console.log('  ok - the cache is bounded and keyed by file version');

  // The route: thumbnails come after every access check the original has.
  const route = read('server/routes/universalFileServer.js');
  const handler = route.slice(route.indexOf("WebApp.handlers.use('/cdn/storage/attachments'"), route.indexOf("WebApp.handlers.use('/cdn/storage/avatars'"));
  const at = text => { const i = handler.indexOf(text); assert.notEqual(i, -1, text); return i; };
  const thumbnail = at('const wantsThumbnail = isThumbnailPath(');
  for (const check of ['isAuthorizedForBoard(req, board, attachment,', 'isActiveSiteLogo(', 'attachmentDownloadLimits.blocked',
    'attachmentDownloadLimits.maxBytes', 'isStorageReadEnabled(storageName)']) {
    assert.ok(at(check) < thumbnail, `${check} runs before a thumbnail is served`);
  }
  assert.match(handler, /if \(wantsThumbnail && !documentKind && !canThumbnail\(attachment\)\) \{\s*res\.writeHead\(404\);/);
  assert.match(handler, /convertImageBufferToThumbnail\(await boundedStreamBuffer\(readStream\)\)/);
  assert.match(handler, /res\.writeHead\(302, \{ Location: Meteor\.absoluteUrl\(`cdn\/storage\/attachments\/\$\{fileId\}`\)/);
  // CacheBleed (GHSA-w3qg-pf27-g68r): cached as the original is - private and
  // revalidated - through the shared helper (tests/fileCacheHeaders.test.cjs).
  assert.match(route.slice(route.indexOf('function sendThumbnail')), /\.\.\.privateFileCacheHeaders\(\)/);
  assert.doesNotMatch(route.slice(route.indexOf('function sendThumbnail')), /'Cache-Control': 'public/,
    'a thumbnail of a private board is never publicly cacheable');
  // The client uses it where images are shown small, and only there.
  assert.match(read('client/components/cards/attachments.jade'), /img\.attachment-thumbnail\(src="\{\{attachmentPreviewUrl this\}\}"/);
  // The cover is an img now (v12.12 email: a CSS background had no URL and no
  // fallback); it still uses the thumbnail, and only when there is one.
  assert.match(read('client/components/cards/minicard.jade'), /img\.minicard-cover-image\(alt="" src="\{\{attachmentPreviewUrl cover\}\}\?dummyReloadAfterSessionEstablished/);
  assert.match(read('client/components/cards/attachments.js'), /return canThumbnail\(attachment\) \? thumbnailUrl\(url\) : url;/);
  console.log('  ok - the route checks access first, and the gallery and cover use it');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
