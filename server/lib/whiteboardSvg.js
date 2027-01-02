'use strict';

const { parseDocument, DomUtils } = require('htmlparser2');
const { sanitizeSvgString } = require('../../models/lib/svgSanitizer');

// Parse only static, self-contained images. Never place the uploaded XML in
// the application DOM. The renderer receives bytes, without a base file URL.
function svgInput(input) {
  const xml = input.toString('utf8').trim();
  const invalid = () => { throw new Error('Expected a self-contained SVG.'); };
  if (/<!DOCTYPE|<!ENTITY|<\?xml-stylesheet/i.test(xml) || sanitizeSvgString(xml).changed) invalid();
  // Bound allocation before building a node tree. Large data URIs do not
  // count as elements. External CSS and imported styles have no local base.
  let tags = 0;
  for (const c of xml) if (c === '<' && ++tags > 50000) invalid();
  if (/@import|url\(\s*['"]?(?:https?:|file:|\/\/)/i.test(xml)) invalid();
  const doc = parseDocument(xml, { xmlMode: true });
  const roots = doc.children.filter(node => node.type === 'tag');
  if (roots.length !== 1 || roots[0].name !== 'svg') invalid();
  const root = roots[0];
  const stack = [[root, 0]];
  const labels = [];
  let nodes = 0;
  while (stack.length) {
    const [node, depth] = stack.pop();
    if (depth > 64 || ++nodes > 50000) invalid();
    const attrs = node.attribs || {};
    for (const [key, value] of Object.entries(attrs)) {
      if (/^(?:.*:)?(?:href|src|base)$/i.test(key) &&
          !/^#[\w.-]+$/.test(value) && !/^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+=*$/.test(value)) invalid();
    }
    // Simple SVG labels have baseline coordinates just like PDF text.
    // Rotated or grouped content is still selectable as a region.
    if (node.name === 'text' && depth === 1 && !attrs.transform && labels.length < 200 &&
        node.children.every(child => child.type === 'text')) {
      const text = DomUtils.textContent(node).trim().slice(0, 240);
      const h = Number.parseFloat(attrs['font-size'] || '16');
      const x = Number(attrs.x || 0), y = Number(attrs.y || 0);
      if (text && [x, y, h].every(Number.isFinite) && h > 0) labels.push({ x, y, h, w: h * text.length * 0.6, text });
    }
    for (const child of node.children || []) stack.push([child, depth + 1]);
  }
  const box = (root.attribs.viewBox || '').trim().split(/[ ,]+/).map(Number);
  return { labels, box };
}

// Executed in the same bounded child process as the PDF renderer.
const renderSvg = String.raw`
const sharp = require(process.argv[1]);
async function render() {
  const input = require('node:fs').readFileSync(0);
  const image = sharp(input, { limitInputPixels: 16000000 });
  const meta = await image.metadata();
  if (meta.format !== 'svg') throw Error();
  const { data, info } = await image.resize(3200, 3200, { fit: 'inside' })
    .flatten({ background: '#ffffff' }).jpeg({ quality: 93 }).toBuffer({ resolveWithObject: true });
  if (data.length > 2000000) throw Error();
  return JSON.stringify({ width: info.width, height: info.height,
    sourceWidth: meta.width, sourceHeight: meta.height, jpeg: data.toString('base64') });
}
render().then(result => process.stdout.write(result)).catch(() => { process.exitCode = 1; });
`;

function scaleLabels({ labels, box }, image) {
  const [x, y, w, h] = box.length === 4 ? box : [0, 0, image.sourceWidth, image.sourceHeight];
  if (![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0) return [];
  const scale = Math.min(image.width / w, image.height / h);
  return labels.map(t => ({ text: t.text, w: t.w * scale, h: t.h * scale,
    x: (t.x - x) * scale + (image.width - w * scale) / 2,
    y: (t.y - y) * scale + (image.height - h * scale) / 2 }));
}

module.exports = { svgInput, renderSvg, scaleLabels };
