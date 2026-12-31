import { Parser } from 'htmlparser2';
import { validId } from './confluenceCloud.js';

function pageText(value) {
  const parts = [];
  const blocks = new Set(['p', 'div', 'li', 'tr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'pre']);
  let hidden = 0;
  const skip = name => ['script', 'style', 'ac:parameter'].includes(name);
  new Parser({
    onopentag(name) {
      if (skip(name)) hidden++;
      if (!hidden && name === 'br') parts.push('\n');
    },
    ontext(text) { if (!hidden) parts.push(text); },
    onclosetag(name) {
      if (skip(name)) hidden--;
      if (!hidden && blocks.has(name)) parts.push('\n');
      if (!hidden && ['td', 'th'].includes(name)) parts.push('\t');
    },
  }, { recognizeCDATA: true }).end(value);
  return parts.join('').trim();
}

// Accept both a saved REST v2 pages response and a complete space from the client.
export function parseConfluenceApi(doc) {
  if (!Array.isArray(doc?.results) || doc.results.length > 10000) throw new Error('Invalid Confluence pages.');
  if (doc.space && (typeof doc.space.name !== 'string' || !validId(doc.space.id))) throw new Error('Invalid Confluence space.');
  const name = doc.space?.name || 'Confluence';
  const spaceId = doc.space?.id || doc.results[0]?.spaceId;
  const ids = new Set();
  const tasks = doc.results.map(page => {
    const value = page?.body?.storage?.value;
    if (!validId(page?.id) || ids.has(page.id) || !validId(spaceId) || page.spaceId !== spaceId ||
        typeof page.title !== 'string' || !page.title.trim() || typeof value !== 'string') {
      throw new Error('Expected unique Confluence pages from one space with storage bodies.');
    }
    ids.add(page.id);
    return { ref: page.id, externalId: page.id, title: page.title, description: pageText(value),
      column_name: 'Confluence', swimlane_name: 'Default' };
  });
  for (const [index, page] of doc.results.entries()) {
    if (page.parentType === 'page' && ids.has(page.parentId) && page.parentId !== page.id) {
      tasks[index].parent_ref = page.parentId;
    }
  }
  return { board: { name }, columns: [{ title: 'Confluence' }], swimlanes: [{ name: 'Default' }],
    tasks, warnings: [], unsupported: doc._links?.next
      ? [{ path: '/_links/next', reason: 'Only the pages in this file are imported. Use the API to import the whole space.' }] : [] };
}
