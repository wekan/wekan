'use strict';

const { cleanStrokes, strokesToSvg } = require('./cardDrawing');

// One page in drawing coordinates. All PDF syntax is ASCII, so Blob sizes
// are byte offsets even when the background contains binary JPEG data.
function pdfPage(width, height, strokes, jpeg) {
  const commands = jpeg ? ['q ' + width + ' 0 0 ' + height + ' 0 0 cm /Sheet Do Q'] : [];
  commands.push('1 0 0 -1 0 ' + height + ' cm 1 J 1 j');
  for (const { points, color, width: pen } of strokes) {
    const rgb = color.slice(1).match(/../g).map(c => (parseInt(c, 16) / 255).toFixed(5));
    commands.push(rgb.join(' ') + ' RG ' + pen + ' w');
    points.forEach(([x, y], i) => commands.push(x + ' ' + y + (i ? ' l' : ' m')));
    if (points.length === 1) commands.push(points[0].join(' ') + ' l');
    commands.push('S');
  }
  const stream = commands.join('\n') + '\n';
  const resources = jpeg ? '/XObject << /Sheet 5 0 R >>' : '';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + width + ' ' + height +
      '] /Resources << ' + resources + ' >> /Contents 4 0 R >>',
    '<< /Length ' + stream.length + ' >>\nstream\n' + stream + 'endstream',
  ];
  if (jpeg) {
    const bytes = Uint8Array.from(atob(jpeg), c => c.charCodeAt(0));
    objects.push(new Blob(['<< /Type /XObject /Subtype /Image /Width ' + width + ' /Height ' + height +
      ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + bytes.length +
      ' >>\nstream\n', bytes, '\nendstream']));
  }
  const parts = ['%PDF-1.4\n'];
  let offset = parts[0].length;
  const xref = ['xref', '0 ' + (objects.length + 1), '0000000000 65535 f '];
  objects.forEach((object, i) => {
    xref.push(String(offset).padStart(10, '0') + ' 00000 n ');
    const part = new Blob([String(i + 1) + ' 0 obj\n', object, '\nendobj\n']);
    parts.push(part);
    offset += part.size;
  });
  parts.push(xref.join('\n') + '\ntrailer\n<< /Size ' + (objects.length + 1) +
    ' /Root 1 0 R >>\nstartxref\n' + offset + '\n%%EOF\n');
  return new Blob(parts, { type: 'application/pdf' });
}

// Flatten the edited sheet only. Embedding the original JPEG plus masks
// would let recipients recover deleted notes. Pen strokes remain vectors.
async function exportWhiteboard(format, drawing, renderSheet) {
  const { width, height, sheet } = drawing;
  if (![width, height].every(n => Number.isInteger(n) && n > 0 && n <= 4000)) throw new Error('Invalid size');
  const strokes = cleanStrokes(drawing.strokes, { width, height });
  const layer = sheet && strokesToSvg([], { width, height, sheet });
  if (sheet && !layer.includes('id="wb-original"')) throw new Error('Invalid sheet');
  const jpeg = sheet ? await renderSheet(layer, width, height) : null;
  if (sheet && !/^\/9j\/[a-zA-Z0-9+/]+={0,2}$/.test(jpeg)) throw new Error('Invalid sheet');
  if (format === 'pdf') return pdfPage(width, height, strokes, jpeg);
  if (format !== 'svg') throw new Error('Invalid format');
  const svg = strokesToSvg(strokes, { width, height });
  const background = jpeg ? '<image width="' + width + '" height="' + height +
    '" href="data:image/jpeg;base64,' + jpeg + '"/>' : '';
  return new Blob([svg.replace('/>', '/>' + background)], { type: 'image/svg+xml' });
}

module.exports = { exportWhiteboard };
