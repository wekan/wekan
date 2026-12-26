const { Tokenizer } = require('htmlparser2');
const { favoriteUrl } = require('./favoriteUrls');
const { isStarrablePageUrl } = require('./starredPages');

const BATCH_SIZE = 64;
const CHUNK_SIZE = 16384;

// Use the tokenizer directly: the DOM parser would retain entire ICON attributes,
// comments and unbounded tag stacks. Only a short overlap for split names and
// entities is needed. No markup or file bytes are sent to the server.
async function readBookmarks(file, origin, send) {
  const decoder = new TextDecoder();
  const path = [];
  let batch = [];
  let total = 0, imported = 0, depth = 0;
  let input = '', base = 0, consumed = 0;
  let tag, attr, href, website, current, heading, itemStart;
  let ignored = '';
  const skip = new Set(['script', 'style', 'iframe', 'template', 'svg', 'noscript', 'object']);
  function text(start, end) {
    return start < base ? '' : input.slice(start - base, end - base);
  }
  function title(part) {
    if (current && current.title.length < 120) current.title += part.slice(0, 120 - current.title.length);
  }
  function address(part) {
    if (attr === 'href' && href.length <= 2048) href += part.slice(0, 2049 - href.length);
  }
  function close(name) {
    if (ignored) {
      if (ignored === name) ignored = '';
      return;
    }
    if (name === 'dl') {
      itemStart = false;
      depth = Math.max(0, depth - 1);
      if (path.length > depth) path.pop();
      current = heading = null;
    }
    if (!current || current.tag !== name) return;
    const item = current;
    current = null;
    const label = item.title.replace(/[\x00-\x1f\x7f]/g, ' ').trim();
    if (name === 'h3') {
      heading = label;
      return;
    }
    total++;
    const raw = item.href.trim();
    if (!raw || raw.length > 2048 || !(isStarrablePageUrl(raw) || /^https?:\/\//i.test(raw))) return;
    let parsed;
    try { parsed = new URL(raw, origin); } catch { return; }
    const link = favoriteUrl(label || parsed.hostname.slice(0, 120), parsed.href);
    if (!link) return;
    if (parsed.origin === origin && !item.website) {
      link.url = parsed.pathname + parsed.search + parsed.hash;
      if (!isStarrablePageUrl(link.url)) return;
    }
    batch.push({ ...link, folders: path.filter(Boolean) });
  }
  function open() {
    if (ignored) return;
    if (skip.has(tag)) {
      ignored = tag;
      current = null;
      itemStart = false;
    } else if (tag === 'dt') {
      itemStart = true;
      current = heading = null;
    } else if (tag === 'dl') {
      itemStart = false;
      if (++depth > 25) throw new Error('Bookmark folders nested too deeply');
      if (heading) batch.push({ title: heading, url: '', folders: path.filter(Boolean) });
      path.push(heading || '');
      heading = current = null;
    } else if (depth && itemStart && (tag === 'a' || tag === 'h3')) {
      itemStart = false;
      current = { tag, title: '', href, website };
      heading = null;
    } else if (tag === 'dd') {
      itemStart = false;
      current = null;
    }
  }
  const ignore = () => {};
  const tokenizer = new Tokenizer({ xmlMode: false, decodeEntities: true }, {
    onopentagname(start, end) {
      tag = text(start, end).toLowerCase();
      href = attr = '';
      website = false;
    },
    onattribname(start, end) {
      attr = tag === 'a' ? text(start, end).toLowerCase() : '';
      if (attr === 'data-wekan-website') website = true;
    },
    onattribdata(start, end) { if (attr === 'href') address(text(start, end)); },
    onattribentity(code) { address(String.fromCodePoint(code)); },
    onattribend() { attr = ''; },
    onopentagend: open,
    onclosetag(start, end) { close(text(start, end).toLowerCase()); },
    ontext(start, end) { if (current) title(text(start, end)); },
    ontextentity(code) { title(String.fromCodePoint(code)); },
    onselfclosingtag: ignore, oncomment: ignore, oncdata: ignore,
    ondeclaration: ignore, onprocessinginstruction: ignore, onend: ignore,
  });
  async function flush(final) {
    while (batch.length >= BATCH_SIZE || (final && batch.length)) {
      imported += await send(batch.splice(0, BATCH_SIZE));
    }
  }
  // Blob slices also work on browsers without ReadableStream async iteration.
  for (let offset = 0; offset < file.size; offset += CHUNK_SIZE) {
    const bytes = await file.slice(offset, offset + CHUNK_SIZE).arrayBuffer();
    const chunk = decoder.decode(bytes, { stream: offset + CHUNK_SIZE < file.size });
    const overlap = input.slice(-4096);
    input = overlap + chunk;
    base = consumed - overlap.length;
    consumed += chunk.length;
    tokenizer.write(chunk);
    await flush(false);
  }
  tokenizer.end();
  await flush(true);
  return { total, imported };
}

module.exports = { readBookmarks };
