'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { Readable } = require('node:stream');
const { svgInput } = require('../server/lib/whiteboardSvg');
const { readFreeform } = require('../server/lib/appleFreeform');
const { exportWhiteboard } = require('../models/lib/whiteboardExport');
const { editSheet } = require('../models/lib/whiteboardSheet');
const { receiveUpload, removeUpload } = require('../server/lib/importUpload');
const { uploadedImportValue, WHITEBOARD_SVG, WHITEBOARD_PDF } = require('../server/lib/importUploadSource');

const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="300">' +
  '<rect x="20" y="20" width="140" height="80" fill="yellow"/>' +
  '<text x="40" y="65" font-size="18">Test</text></svg>';
const strokes = [{ color: '#000000', width: 8, points: [[10, 10], [300, 240]] }];

test('the uploaded format is detected by content and confined to its owner', async () => {
  for (const [data, format] of [[svg, WHITEBOARD_SVG], ['%PDF-1.4', WHITEBOARD_PDF], ['wrong', null]]) {
    const input = Readable.from([Buffer.from(data)]);
    input.headers = {};
    const { uploadId } = await receiveUpload(input, { userId: 'owner', source: 'whiteboard',
      dir: process.env.TMPDIR, room: async () => Infinity });
    try {
      await assert.rejects(uploadedImportValue(uploadId, 'other', 'whiteboard'));
      const read = uploadedImportValue(uploadId, 'owner', 'whiteboard');
      if (format) assert.equal(await read, format);
      else await assert.rejects(read, /PDF or SVG/);
    } finally { await removeUpload(uploadId); }
  }
});

test('reject active markup and external images', () => {
  for (const bad of ['<html/>', '<!DOCTYPE svg><svg/>', '<svg onload="x()"/>',
    '<svg><script>x()</script></svg>', '<svg><image href="https://example.test/x"/></svg>']) {
    assert.throws(() => svgInput(Buffer.from(bad)));
  }
});

test('both exported formats reimport as editable regions without embedding the original layer', async () => {
  const dir = await fs.mkdtemp(path.join(process.env.TMPDIR || require('node:os').tmpdir(), 'wb-'));
  try {
    const file = path.join(dir, 'drawing');
    await fs.writeFile(file, svg);
    const drawing = await readFreeform(file, true);
    const index = drawing.sheet.pieces.findIndex(p => p.originalText === 'Test');
    assert.ok(index >= 0);
    drawing.sheet.pieces = editSheet(drawing, { type: 'text', index, text: 'Updated' });
    drawing.strokes = strokes;
    const render = async layer => {
      assert.match(layer, /Updated/);
      return (await require('sharp')(Buffer.from(layer)).jpeg().toBuffer()).toString('base64');
    };
    for (const format of ['svg', 'pdf']) {
      const fileData = await exportWhiteboard(format, drawing, render);
      const bytes = Buffer.from(await fileData.arrayBuffer());
      assert.ok(!bytes.includes(Buffer.from(drawing.sheet.jpeg, 'base64')));
      assert.ok(!bytes.includes(drawing.sheet.jpeg));
      if (format === 'svg') assert.match(bytes.toString(), /<path d="M10 10L300 240"/);
      await fs.writeFile(file, bytes);
      const imported = await readFreeform(file, format === 'svg');
      assert.ok(imported.sheet.pieces.length);
      assert.ok(editSheet(imported, { type: 'delete', index: 0 })[0].hidden);
      assert.equal(imported.width, 2 * imported.height);
    }
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test('a pen-only whiteboard exports vector strokes without rendering a sheet', async () => {
  const drawing = { width: 600, height: 300, strokes };
  const pdf = await exportWhiteboard('pdf', drawing);
  assert.match(await pdf.text(), /10 10 m\n300 240 l/);
  const out = await exportWhiteboard('svg', drawing);
  assert.match(await out.text(), /<path/);
  await assert.rejects(exportWhiteboard('svg', { ...drawing, width: 5000 }));
});
