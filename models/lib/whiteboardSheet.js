'use strict';

// Original pixels stay immutable. Edits describe source and destination
// rectangles in drawing units. A reset drops manual cuts and restores notes.
function editSheet(drawing, action) {
  const { width, height, sheet } = drawing;
  const pieces = sheet.pieces.slice();
  const valid = (n, max) => Number.isInteger(n) && n >= 0 && n <= max;
  if (action.type === 'cut') {
    const { x, y, w, h } = action;
    if (pieces.length >= 300 || !valid(w, width) || !valid(h, height) || w < 5 || h < 5 ||
        !valid(x, width - w) || !valid(y, height - h)) return null;
    pieces.push({ x, y, sx: x, sy: y, w, h, manual: true, color: '#ffffff' });
  } else {
    if (!valid(action.index, pieces.length - 1)) return null;
    const piece = { ...pieces[action.index] };
    pieces[action.index] = piece;
    if (action.type === 'move') {
      if (!valid(action.x, width - piece.w) || !valid(action.y, height - piece.h)) return null;
      piece.x = action.x;
      piece.y = action.y;
    } else if (action.type === 'text') {
      if (typeof action.text !== 'string' || action.text.length > 240) return null;
      piece.text = action.text.trim();
    } else if (action.type === 'delete') {
      piece.hidden = true;
    } else if (action.type === 'restore') {
      if (piece.manual) pieces.splice(action.index, 1);
      else {
        Object.assign(piece, { x: piece.sx, y: piece.sy });
        delete piece.hidden;
        delete piece.text;
      }
    } else return null;
  }
  return pieces;
}

// The same layer feeds the interactive board, thumbnail and PNG. Never
// interpolate arbitrary URLs, CSS, ids or unescaped text from saved drawings.
function sheetSvg(sheet, width, height) {
  if (!sheet || !Array.isArray(sheet.pieces) || typeof sheet.jpeg !== 'string' ||
      sheet.jpeg.length > 2700000 || !/^\/9j\/[a-zA-Z0-9+/]+={0,2}$/.test(sheet.jpeg) ||
      ![width, height].every(n => Number.isInteger(n) && n > 0 && n <= 4000)) return '';
  const masks = [], objects = [];
  for (const p of sheet.pieces.slice(0, 300)) {
    if (!p || ![p.x, p.y, p.sx, p.sy, p.w, p.h].every(n => Number.isInteger(n) && n >= 0 && n <= 4000) ||
        !p.w || !p.h || typeof p.color !== 'string' || !/^#[a-f0-9]{6}$/i.test(p.color)) continue;
    if (!p.hidden && p.text === undefined && p.x === p.sx && p.y === p.sy) continue;
    const size = 'width="' + p.w + '" height="' + p.h + '"';
    let clip = '';
    if (Array.isArray(p.spans)) {
      const runs = p.spans.slice(0, 1000).filter(row => Array.isArray(row) && row.length === 3 &&
        row.every(n => Number.isInteger(n) && n >= 0 && n <= 4000));
      const path = runs.map(([y, x, w]) => 'M' + x + ' ' + y + 'h' + w + 'v4h-' + w + 'z').join('');
      const id = 'wb-clip-' + masks.length;
      masks.push('<clipPath id="' + id + '"><path d="' + path + '"/></clipPath>');
      clip = ' clip-path="url(#' + id + ')"';
    }
    masks.push('<g transform="translate(' + p.sx + ' ' + p.sy + ')"' + clip + '><rect ' + size + ' fill="white"/></g>');
    if (p.hidden) continue;
    let content;
    if (typeof p.text === 'string') {
      const text = p.text.slice(0, 240);
      const cols = Math.max(10, Math.ceil(Math.sqrt(text.length * 2 * p.w / p.h)));
      const lines = [];
      let rest = text;
      while (rest) {
        const space = rest.length > cols ? rest.lastIndexOf(' ', cols) : -1;
        const end = space > 0 ? space : cols;
        lines.push(rest.slice(0, end));
        rest = rest.slice(end).trimStart();
      }
      const longest = Math.max(1, ...lines.map(line => line.length));
      const font = Math.min(p.h / (lines.length + 1), p.w / longest * 1.35);
      content = '<rect ' + size + ' fill="' + p.color + '"/>' + lines.map((line, i) =>
        '<text text-anchor="middle" font-family="sans-serif" font-size="' + font + '" x="' + p.w / 2 +
        '" y="' + (p.h / 2 + font * (i - lines.length / 2 + 0.84)) + '">' +
        line.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') + '</text>').join('');
    } else content = '<use href="#wb-original" x="-' + p.sx + '" y="-' + p.sy + '"/>';
    objects.push('<svg overflow="hidden" x="' + p.x + '" y="' + p.y + '" ' + size + '><g' + (typeof p.text === 'string' ? '' : clip) + '>' + content + '</g></svg>');
  }
  return '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + height + '">' +
    '<image id="wb-original" width="' + width + '" height="' + height + '" href="data:image/jpeg;base64,' +
    sheet.jpeg + '"/>' + masks.join('') + objects.join('') + '</svg>';
}

module.exports = { editSheet, sheetSvg };
