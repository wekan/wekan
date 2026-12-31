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

function fieldText(cell, field) {
  if (cell == null) return '';
  if (typeof cell !== 'object') return String(cell);
  if (Array.isArray(cell)) return cell.map(part => fieldText(part, field)).filter(Boolean).join(', ');
  if (typeof cell.plain === 'string') return cell.plain;
  if (Object.hasOwn(cell, 'value')) return fieldText(cell.value, field);
  const options = field.settings?.options;
  const option = Array.isArray(options) && options.find(o => o.id === cell.id);
  return String(option?.name ?? option?.label ?? option?.value ?? cell.displayName ?? cell.name ??
    cell.title ?? cell.url ?? cell.text ?? cell.id ?? cell.accountId ?? JSON.stringify(cell));
}

function databaseCards({ database, fields, results }) {
  if ((database.file !== true && !validId(database.id)) || typeof database.name !== 'string' || !Array.isArray(fields) ||
      !fields.length || fields.some(f => !f?.id || typeof f.name !== 'string')) {
    throw new Error('Invalid Confluence database fields.');
  }
  const titleField = fields.find(f => /^(name|title|nimi|otsikko)$/i.test(f.name)) ||
    fields.find(f => f.type === 'text' && !/^(profiilikuva|image|photo|profile picture)$/i.test(f.name)) || fields[0];
  const email = fields.find(f => /^(e-?mail|sähköposti)$/i.test(f.name));
  const seen = new Set();
  const tasks = results.map(row => {
    if (row?.databaseId !== database.id || typeof row.id !== 'string' || !row.id ||
        seen.has(row.id) || !row.values || typeof row.values !== 'object') {
      throw new Error('Expected unique entries from one Confluence database.');
    }
    seen.add(row.id);
    const value = field => fieldText(row.values[field.id], field).trim();
    const primary = value(titleField);
    const title = (primary && primary !== 'Unlicensed user' && primary) || (email && value(email)) || row.id;
    const description = fields.filter(f => f !== titleField).map(f => {
      const text = value(f);
      return text && '**' + f.name + '** — ' + text;
    }).filter(Boolean).join('\n\n');
    const tags = fields.filter(f => f.type === 'select' || /^(toimiala|industry)$/i.test(f.name)).flatMap(f =>
      [row.values[f.id]?.value].flat().map(option => fieldText(option, f)).filter(Boolean));
    return { ref: row.id, externalId: row.id, title, description, tags,
      column_name: 'Confluence', swimlane_name: 'Default' };
  });
  return { board: { name: database.name }, columns: [{ title: 'Confluence' }],
    swimlanes: [{ name: 'Default' }], tasks, warnings: [], unsupported: [] };
}

// Accept both a saved REST v2 pages response and a complete space from the client.
export function parseConfluenceApi(doc) {
  if (!Array.isArray(doc?.results) || doc.results.length > 10000) throw new Error('Invalid Confluence pages.');
  if (doc.database) return databaseCards(doc);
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
