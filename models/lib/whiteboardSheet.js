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
      else Object.assign(piece, { x: piece.sx, y: piece.sy, text: '', hidden: false });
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
    if (!p.hidden && !p.text && p.x === p.sx && p.y === p.sy) continue;
    const size = 'width="' + p.w + '" height="' + p.h + '"';
    masks.push('<rect x="' + p.sx + '" y="' + p.sy + '" ' + size + ' fill="white"/>');
    if (p.hidden) continue;
    let content;
    if (typeof p.text === 'string' && p.text) {
      const text = p.text.slice(0, 240);
      const cols = Math.max(4, Math.ceil(Math.sqrt(text.length * 2 * p.w / p.h)));
      const lines = [];
      for (let i = 0; i < text.length; i += cols) lines.push(text.slice(i, i + cols));
      const font = Math.min(p.h / (lines.length + 1), p.w / cols * 1.4);
      content = '<rect ' + size + ' fill="' + p.color + '"/>' + lines.map((line, i) =>
        '<text text-anchor="middle" font-family="sans-serif" font-size="' + font + '" x="' + p.w / 2 +
        '" y="' + (p.h / 2 + font * (i - lines.length / 2 + 0.84)) + '">' +
        line.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') + '</text>').join('');
    } else content = '<use href="#wb-original" x="-' + p.sx + '" y="-' + p.sy + '"/>';
    objects.push('<svg overflow="hidden" x="' + p.x + '" y="' + p.y + '" ' + size + '>' + content + '</svg>');
  }
  return '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + height + '">' +
    '<image id="wb-original" width="' + width + '" height="' + height + '" href="data:image/jpeg;base64,' +
    sheet.jpeg + '"/>' + masks.join('') + objects.join('') + '</svg>';
}

module.exports = { editSheet, sheetSvg };
