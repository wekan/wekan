'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { editSheet, sheetSvg } = require('../models/lib/whiteboardSheet');
const { findNotes, whiteboardJpeg } = require('../server/lib/confluenceWhiteboard');

const piece = { x: 5, y: 6, sx: 5, sy: 6, w: 20, h: 20, color: '#ffffff' };
const drawing = { width: 100, height: 100, sheet: { jpeg: '/9j/AAAA', pieces: [piece] } };

test('only bounded JPEG image streams are accepted', () => {
  const img = Buffer.from([255, 216, 255, 217]);
  const pdf = Buffer.concat([Buffer.from('%PDF-1.3\n/Subtype /Image /Length 4 /Filter /DCTDecode >>\nstream\n'), img]);
  assert.deepEqual(whiteboardJpeg(pdf), img);
  for (const bad of [img, pdf.subarray(0, -1), Buffer.concat([pdf, pdf])]) assert.throws(() => whiteboardJpeg(bad));
});

test('detect a coloured note with lettering, ignoring narrow lines', () => {
  const data = Buffer.alloc(100 * 100 * 3, 255);
  for (let i = 0; i < 100; i++) data[i * 3] = 100;
  for (let y = 6; y < 26; y++) {
    for (let x = 5; x < 25; x++) data[(y * 100 + x) * 3] = 100;
  }
  data.fill(0, 100 * 3 * 10 + 30, 100 * 3 * 10 + 40);
  assert.deepEqual(findNotes(data, 100, 100, 1), [{ ...piece, color: '#64ffff' }]);
});

test('edits are bounded, reversible and text cannot inject SVG', () => {
  const edit = action => editSheet(drawing, { index: 0, ...action });
  assert.equal(edit({ type: 'move', x: -1, y: 10 }), null);
  assert.equal(edit({ type: 'cut', x: 0, y: 0, w: 120, h: 10 }), null);
  assert.equal(edit({ type: 'text', text: 'a'.repeat(241) }), null);
  assert.equal(edit({ type: 'move', x: 80, y: 80 })[0].x, 80);
  assert.equal(piece.x, 5);
  const pieces = edit({ type: 'text', text: '<script>alert(1)</script>' });
  const svg = sheetSvg({ ...drawing.sheet, pieces }, 100, 100);
  assert.match(svg, /&lt;/);
  assert.doesNotMatch(svg, /<script/);
  assert.equal(sheetSvg({ ...drawing.sheet, jpeg: 'bad' }, 100, 100), '');
  const cut = edit({ type: 'cut', x: 15, y: 20, w: 10, h: 10 });
  assert.deepEqual(editSheet({ ...drawing, sheet: { pieces: cut } }, { type: 'restore', index: 1 }), [piece]);
});

test('Freeform keeps a note label and separate table cells editable', () => {
  const { regions } = require('../server/lib/appleFreeform');
  const data = Buffer.alloc(100 * 100 * 3, 255);
  for (let y = 10; y < 40; y++) {
    for (let x = 10; x < 40; x++) data[(y * 100 + x) * 3 + 2] = 90;
  }
  const labels = [
    { x: 70, y: 100, w: 60, h: 12, text: 'Note' },
    { x: 210, y: 100, w: 30, h: 12, text: '12' },
    { x: 280, y: 100, w: 30, h: 12, text: '45' },
  ];
  const pieces = regions(data, 100, 100, labels);
  assert.deepEqual(pieces.map(p => p.originalText), ['Note', '12', '45']);
  assert.equal(pieces[0].color, '#ffff5a');
  const board = { width: 400, height: 400, sheet: { ...drawing.sheet, pieces } };
  board.sheet.pieces = editSheet(board, { type: 'text', index: 0, text: 'Changed' });
  assert.equal(board.sheet.pieces[0].text, 'Changed');
  assert.deepEqual(editSheet(board, { type: 'restore', index: 0 }), pieces);
});

test('Freeform rejects malformed uploads before starting the renderer', async () => {
  const { uploadedImportValue } = require('../server/lib/importUploadSource');
  const { receiveUpload, removeUpload } = require('../server/lib/importUpload');
  const input = require('node:stream').Readable.from([Buffer.from('not a PDF')]);
  input.headers = {};
  const { uploadId } = await receiveUpload(input, { userId: 'owner', source: 'applefreeform',
    dir: process.env.TMPDIR, room: async () => Infinity });
  try {
    await assert.rejects(uploadedImportValue(uploadId, 'someone', 'applefreeform'), /choose it again/);
    await assert.rejects(uploadedImportValue(uploadId, 'owner', 'applefreeform'), /Freeform PDF/);
  } finally { await removeUpload(uploadId); }
});
