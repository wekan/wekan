'use strict';

const fs = require('fs');
const path = require('path');
const { Parser } = require('htmlparser2');
const { StringDecoder } = require('string_decoder');
const { createInterface } = require('readline');

const origin = 'https://news.ycombinator.com';
const item = id => origin + '/item?id=' + id;
const number = value => /^[1-9]\d{0,15}$/.test(value);
function publicPage(value) {
  const url = new URL(value);
  if (url.origin !== origin || url.username || url.password ||
      !/^\/(?:news|newest|front|ask|show|shownew|best|jobs|submitted|favorites|item)?$/.test(url.pathname) ||
      (url.pathname === '/item' && !number(url.searchParams.get('id')))) {
    throw new Error('Expected a public listing or item at ' + origin);
  }
  url.hash = '';
  return url;
}

function link(value) {
  if (!value) return '';
  try {
    const url = new URL(value, origin);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return '';
    return url.href.replace(/\(/g, '%28').replace(/\)/g, '%29');
  } catch { return ''; }
}
const escape = text => text.replace(/[\\[\]*_]/g, '\\$&');

// htmlparser2 emits decoded text as it arrives. Retain one rich text block
// at a time, never a DOM, and flush finished comments after each input chunk.
async function parsePage(stream, stories, emit, expected) {
  let story, comment, capture, titleLine, hidden, more, count = 0;
  const stack = [];
  const parser = new Parser({
    onopentag(tag, a) {
      const frame = { end: '' };
      stack.push(frame);
      if (stack.length > 256) throw new Error('HTML nesting limit exceeded');
      if (hidden) return;
      if (['script', 'style', 'noscript'].includes(tag)) { hidden = frame; return; }
      const classes = (a.class || '').split(/\s+/);
      const has = key => classes.includes(key);
      if (tag === 'tr' && has('athing') && number(a.id)) {
        if (has('comtr')) {
          if (story) comment = { id: a.id, frame, depth: 0, author: '', text: '' };
        } else {
          if (expected && a.id !== expected) throw new Error('Unexpected Hacker News discussion');
          story = stories.get(a.id) || { id: a.id, title: '', body: '', order: 0 };
          stories.set(a.id, story);
          if (stories.size > 100) throw new Error('Too many Hacker News stories');
          count++;
        }
      }
      if (!story) return;
      if (has('morelink') && a.href) more = link(a.href);
      if (has('titleline')) titleLine = frame;
      if (comment && has('ind')) comment.depth = Math.min(256, parseInt(a.indent, 10) || 0);
      if (comment && has('age') && a.title) comment.date = a.title.split(' ')[0];
      if (!capture) {
        let field;
        if (tag === 'a' && (titleLine || has('storylink'))) {
          field = 'title';
          titleLine = null;
          story.url = link(a.href);
        } else if (comment && has('hnuser')) field = 'author';
        else if (comment && has('commtext')) field = 'text';
        else if (!comment && has('toptext')) field = 'body';
        else if (!comment && tag === 'a' && link(a.href) === item(story.id)) field = 'discussion';
        if (field) capture = { frame, field, value: '' };
      } else if (['body', 'text'].includes(capture.field)) {
        if (tag === 'p') capture.value += '\n\n';
        if (tag === 'br') capture.value += '  \n';
        if (tag === 'li') capture.value += '\n- ';
        if (tag === 'a' && link(a.href)) {
          capture.value += '[';
          frame.end = '](' + link(a.href) + ')';
        }
        if (['i', 'em', 'b', 'strong', 'code'].includes(tag)) {
          frame.end = tag === 'code' ? '\x60' : ['i', 'em'].includes(tag) ? '*' : '**';
          capture.value += frame.end;
        }
      }
    },
    ontext(text) {
      if (!capture || hidden) return;
      capture.value += ['body', 'text'].includes(capture.field) ? escape(text) : text;
      if (capture.value.length > 256 * 1024) throw new Error('Hacker News text limit exceeded');
    },
    onclosetag() {
      const frame = stack.pop();
      if (hidden === frame) hidden = null;
      if (titleLine === frame) titleLine = null;
      if (capture) {
        capture.value += frame.end;
        if (capture.frame === frame) {
          const value = capture.value.trim();
          if (capture.field === 'discussion') {
            if (/comments?/i.test(value)) story.discussion = true;
          } else (comment || story)[capture.field] = value;
          capture = null;
        }
      }
      if (comment?.frame === frame) {
        const { id, author, depth, text, date } = comment;
        const by = author ? '[' + escape(author) + '](' + origin + '/user?id=' + encodeURIComponent(author) + ') · ' : '';
        emit(story, { depth, date, importedOrder: story.order++,
          text: by + '[Hacker News](' + item(id) + ')\n\n' + (text || '[deleted]') });
        comment = null;
      }
    },
  });
  const decoder = new StringDecoder('utf8');
  let bytes = 0;
  for await (const chunk of stream) {
    bytes += chunk.length;
    if (bytes > 32 * 1024 * 1024) throw new Error('Hacker News page exceeds 32 MiB');
    parser.write(decoder.write(chunk));
    await emit();
  }
  parser.end(decoder.end());
  await emit();
  if (!count) throw new Error('No Hacker News stories found');
  return more;
}

let nextRead = 0;
async function download(url, job) {
  while (Date.now() < nextRead) {
    const delay = Math.max(1, nextRead - Date.now());
    if (job) {
      job.until = nextRead;
      await job.wait(delay);
      await job.checkpoint();
    } else await new Promise(resolve => setTimeout(resolve, delay));
  }
  nextRead = Date.now() + 30000;
  const response = await require('./ssrfGuard').fetchSafe(url.href, { stream: true, maxRedirects: 0,
    timeoutMs: 30000, maxStreamBytes: 32 * 1024 * 1024, blocksAccount: false,
    headers: { Accept: 'text/html', 'Accept-Encoding': 'identity' } });
  if (!response.ok) {
    response.body.destroy();
    throw new Error('Hacker News HTTP ' + response.status);
  }
  return response.body;
}

// Finish network reads before creating the board. Disk-backed rows keep
// memory bounded even for long discussions and allow cleanup on cancellation.
async function withStories({ url, file, job, comments = true, read = download, sanitize = v => v,
  dir = require('./importUpload').uploadDir() }, create) {
  const first = file ? null : publicPage(url);
  await job?.checkpoint();
  await fs.promises.mkdir(dir, { recursive: true });
  const tmp = await fs.promises.mkdtemp(path.join(dir, 'hn-'));
  const stories = new Map();
  const pending = new Map();
  const filename = story => path.join(tmp, story.id);
  let size = 0;
  function emit(story, row) {
    if (!story) return flush();
    if (!comments) return;
    const line = JSON.stringify(row) + '\n';
    size += Buffer.byteLength(line);
    if (size > 128 * 1024 * 1024) throw new Error('Hacker News comments exceed 128 MiB');
    pending.set(story, (pending.get(story) || '') + line);
  }
  async function flush() {
    await job?.checkpoint();
    for (const [story, rows] of pending) await fs.promises.appendFile(filename(story), rows);
    pending.clear();
  }
  async function* rows(story) {
    if (!comments || !story.order) return;
    const parents = [];
    const input = fs.createReadStream(filename(story));
    try {
      for await (const line of createInterface({ input, crlfDelay: Infinity })) {
        await job?.checkpoint();
        const row = sanitize(JSON.parse(line));
        const depth = Math.max(0, Math.min(row.depth, parents.length));
        parents.length = depth;
        // HN age titles without an explicit offset use UTC.
        const utc = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/.test(row.date);
        const createdAt = new Date(utc ? row.date + 'Z' : row.date);
        yield { text: row.text, importedOrder: row.importedOrder, parentIndex: parents[depth - 1],
          ...(Number.isFinite(+createdAt) ? { createdAt } : {}) };
        parents.push(row.importedOrder);
      }
    } finally { input.destroy(); }
  }
  try {
    const single = first?.pathname === '/item' && first.searchParams.get('id');
    const more = await parsePage(file ? fs.createReadStream(file) : await read(first, job), stories, emit, single);
    const list = [...stories.values()];
    let requests = 0;
    for (const [index, story] of list.entries()) {
      if (job) Object.assign(job, { card: index + 1, cards: list.length });
      let next = single ? more : story.discussion ? item(story.id) : null;
      const seen = new Set([first?.href]);
      while (first && comments && next) {
        const page = publicPage(next);
        if (page.pathname !== '/item' || page.searchParams.get('id') !== story.id ||
            seen.has(page.href) || ++requests > 100) throw new Error('Invalid Hacker News pagination');
        seen.add(page.href);
        next = await parsePage(await read(page, job), stories, emit, story.id);
      }
    }
    const tasks = list.map(story => {
      if (!story.title) throw new Error('Missing Hacker News title');
      return { title: story.title, column_name: 'Hacker News', swimlane_name: 'Default',
        description: ['[' + escape(story.title) + '](' + (story.url || item(story.id)) + ')',
          story.body, '[Hacker News](' + item(story.id) + ')'].filter(Boolean).join('\n\n') };
    });
    return await create(sanitize({ board: { name: 'Hacker News' }, columns: [{ title: 'Hacker News' }],
      swimlanes: [{ name: 'Default' }], tasks, warnings: [], unsupported: [] }), i => rows(list[i]));
  } finally { await fs.promises.rm(tmp, { recursive: true, force: true }); }
}

module.exports = { withStories, publicPage };
