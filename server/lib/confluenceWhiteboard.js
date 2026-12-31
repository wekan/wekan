'use strict';

const fs = require('fs');
const { IMAGE_MAX_BYTES, IMAGE_MAX_PIXELS, loadSharpAtRuntime } = require('./imageGif.js');

// The Confluence canvas export wraps a single JPEG in a PDF. Accept just
// that format. Never execute PDF actions or resolve fonts or links.
function whiteboardJpeg(pdf) {
  const invalid = () => { throw new Error('Expected a single-image Confluence whiteboard PDF.'); };
  if (!Buffer.isBuffer(pdf) || pdf.length > IMAGE_MAX_BYTES || pdf.toString('ascii', 0, 5) !== '%PDF-') invalid();
  const marker = Buffer.from('/Subtype /Image');
  const start = pdf.indexOf(marker);
  if (start < 0 || pdf.indexOf(marker, start + marker.length) !== -1) invalid();
  const header = pdf.toString('latin1', start, start + 1024);
  const stream = /\bstream\r?\n/.exec(header);
  if (!stream) invalid();
  const dict = header.slice(0, stream.index);
  const length = Number(/\/Length\s+([0-9]+)\s*(?=\/|>>)/.exec(dict)?.[1]);
  if (!length || !/\/Filter\s*\/DCTDecode\b/.test(dict)) invalid();
  const offset = start + stream.index + stream[0].length;
  const jpeg = pdf.subarray(offset, offset + length);
  if (jpeg.length !== length || jpeg.readUInt16BE(0) !== 0xffd8 || jpeg.readUInt16BE(length - 2) !== 0xffd9) invalid();
  return jpeg;
}

// Find solid, nearly square coloured regions on a reduced RGB grid. Thin
// connectors and lettering should neither join notes nor split them apart.
function findNotes(rgb, width, height, scale) {
  const mask = new Uint8Array(width * height);
  for (let i = 0; i < mask.length; i++) {
    const r = rgb[3 * i], g = rgb[3 * i + 1], b = rgb[3 * i + 2];
    if (Math.min(r, g, b) > 85 && Math.max(r, g, b) - Math.min(r, g, b) > 20) mask[i] = 1;
  }
  const queue = new Int32Array(mask.length);
  const notes = [];
  for (let i = 0; i < mask.length && notes.length < 200; i++) {
    if (!mask[i]) continue;
    const seed = i * 3;
    let left = i % width, right = left, top = Math.floor(i / width), bottom = top;
    let count = 0;
    function add(p) {
      if (!mask[p]) return;
      for (let c = 0; c < 3; c++) if (Math.abs(rgb[p * 3 + c] - rgb[seed + c]) > 32) return;
      mask[p] = 0;
      queue[count++] = p;
    }
    add(i);
    for (let j = 0; j < count; j++) {
      const p = queue[j], x = p % width;
      left = Math.min(left, x);
      right = Math.max(right, x);
      bottom = Math.max(bottom, Math.floor(p / width));
      if (x) add(p - 1);
      if (x + 1 < width) add(p + 1);
      add(p - width);
      add(p + width);
    }
    const w = right - left + 1, h = bottom - top + 1;
    if (w < Math.max(10, width / 150) || w > width / 4 || w / h < 0.8 || w / h > 1.25 || count < w * h * 0.75) continue;
    const color = '#' + rgb.subarray(queue[Math.floor(count / 2)] * 3, queue[Math.floor(count / 2)] * 3 + 3).toString('hex');
    const x = left * scale, y = top * scale;
    notes.push({ x, y, sx: x, sy: y, w: w * scale, h: h * scale, color });
  }
  return notes;
}

async function readWhiteboard(file) {
  if ((await fs.promises.stat(file)).size > IMAGE_MAX_BYTES) throw new Error('Whiteboard PDF exceeds 32 MiB.');
  const image = loadSharpAtRuntime()(whiteboardJpeg(await fs.promises.readFile(file)), {
    limitInputPixels: IMAGE_MAX_PIXELS, failOn: 'error',
  });
  const { data, info } = await image.resize(4000, 4000, { fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 90 }).toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  if (data.length > 2000000) throw new Error('Whiteboard image too large.');
  const scale = width > 2000 ? 2 : 1;
  const grid = await image.resize(Math.floor(width / scale), Math.floor(height / scale), { fit: 'fill' })
    .toColourspace('srgb').raw().toBuffer({ resolveWithObject: true });
  const pieces = findNotes(grid.data, grid.info.width, grid.info.height, scale);
  return { width, height, strokes: [], sheet: { jpeg: data.toString('base64'), pieces, revision: 0 } };
}

module.exports = { readWhiteboard, whiteboardJpeg, findNotes };
