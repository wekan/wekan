const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const HTML = { ...ENTITIES, nbsp: ' ' };

function decode(text, entities) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code) => {
    if (code[0] === '#') {
      const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : whole;
    }
    return Object.hasOwn(entities, code.toLowerCase()) ? entities[code.toLowerCase()] : whole;
  });
}

export const decodeXml = text => decode(text, ENTITIES);
export const decodeHtml = text => decode(text, HTML);

// Repeat because removing a nested marker can reveal another comment.
export function stripComments(html) {
  let out = String(html ?? '');
  let prev;
  do {
    prev = out;
    out = out.replace(/<!--[\s\S]*?-->/g, '');
  } while (out !== prev);
  return out;
}
