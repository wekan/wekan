import { parseDocument } from 'htmlparser2';

import { fizzyAttachmentPath } from '../fizzyAttachmentPath.js';

const MAX_PAGES = 200;
const MAX_ROWS = 20000;

const validId = value => typeof value === 'string' && /^[a-z0-9]{1,64}$/i.test(value);
const validName = value => typeof value === 'string' && Boolean(value.trim());

function fizzyClient({ url, token }, request) {
  const account = new URL(url);
  if (!['http:', 'https:'].includes(account.protocol) || account.username || account.password ||
      account.search || account.hash || !/^\/[0-9]+\/?$/.test(account.pathname)) {
    throw new Error('Enter the Fizzy account URL, including its numeric account path');
  }
  const base = account.origin + account.pathname.replace(/\/$/, '');
  const headers = { Authorization: 'Bearer ' + token, Accept: 'application/json' };
  const get = (endpoint, pagination) => request(endpoint, { method: 'GET', headers, pagination });
  return {
    detail: path => get(base + path),
    async collection(path, filters = {}) {
      const endpoint = new URL(base + path);
      for (const [key, value] of Object.entries(filters)) endpoint.searchParams.set(key, value);
      const rows = [];
      const current = new URL(endpoint);
      for (let page = 1; page <= MAX_PAGES; page++) {
        const { data, link } = await get(current.href, 'link');
        if (!Array.isArray(data) || rows.length + data.length > MAX_ROWS) {
          throw new Error('Invalid or oversized Fizzy collection');
        }
        rows.push(...data);
        if (!link) return rows;
        // Fizzy returns a single Link with the next page. Keep the request on
        // this account and collection, with exactly the original filters.
        const match = /^<([^<>]+)>;\s*rel="next"$/.exec(link.trim());
        if (!match || !data.length) throw new Error('Invalid Fizzy pagination link');
        const next = new URL(match[1], current);
        if (next.origin !== endpoint.origin || next.pathname !== endpoint.pathname ||
            next.username || next.password || next.hash ||
            next.searchParams.getAll('page').length !== 1 ||
            next.searchParams.get('page') !== String(page + 1)) {
          throw new Error('Fizzy pagination changed the account, collection or page');
        }
        next.searchParams.delete('page');
        next.searchParams.sort();
        endpoint.searchParams.sort();
        if (next.search !== endpoint.search) throw new Error('Fizzy pagination changed the collection filters');
        current.searchParams.set('page', String(page + 1));
      }
      throw new Error('Fizzy pagination did not finish');
    },
  };
}

function namedRecords(records) {
  const ids = new Set();
  return records.map(row => {
    if (!validId(row?.id) || !validName(row.name) || ids.has(row.id)) {
      throw new Error('Invalid or repeated Fizzy board or column');
    }
    ids.add(row.id);
    return { id: row.id, name: row.name.trim() };
  });
}

export async function list(credentials, request) {
  return namedRecords(await fizzyClient(credentials, request).collection('/boards'));
}

function addFizzyAttachments(files, html, accountUrl, imageUrl) {
  const add = value => {
    const file = fizzyAttachmentPath(value, accountUrl);
    if (file) files.set(file.path, file);
  };
  add(imageUrl);
  if (typeof html !== 'string' || !html.includes('attachment')) return;
  const nodes = [...parseDocument(html).children];
  while (nodes.length) {
    const node = nodes.pop();
    if (node.name === 'action-text-attachment') add(node.attribs?.url);
    if (node.name === 'a' && node.attribs?.class?.split(/\s+/).includes('attachment__link')) add(node.attribs.href);
    if (node.children) for (const child of node.children) nodes.push(child);
  }
}

async function readComments(client, card) {
  const comments = await client.collection('/cards/' + card.number + '/comments').catch(error => {
    if (![403, 404].includes(error.status)) throw error;
    return undefined;
  });
  if (!comments) return undefined;
  const ids = new Set();
  const result = [];
  for (const comment of comments) {
    if (!validId(comment?.id) || ids.has(comment.id) || comment.card?.id !== card.id ||
        typeof comment.body?.plain_text !== 'string') return undefined;
    ids.add(comment.id);
    result.push({ id: comment.id, text: comment.body.plain_text,
      created_at: comment.created_at, author: comment.creator?.name, html: comment.body.html });
  }
  return result;
}

export function fetch(credentials, boardId, request, fields) {
  return fetchBoard(credentials, boardId, request, fields);
}

export function fetchForSync(credentials, boardId, request, fields) {
  return fetchBoard(credentials, boardId, request, fields || ['title'], fields?.includes('fizzyPeople'));
}

async function fetchBoard(credentials, boardId, request, fields, syncPeople = false) {
  if (!validId(boardId)) throw new Error('Choose a Fizzy board');
  const client = fizzyClient(credentials, request);
  const path = '/boards/' + boardId;
  const sourceBoard = await client.detail(path);
  if (sourceBoard?.id !== boardId || !validName(sourceBoard.name)) throw new Error('Fizzy did not confirm the board');
  const columns = namedRecords(await client.collection(path + '/columns'));
  // Fizzy's default result excludes both closed and postponed cards.
  const cards = [];
  for (const indexed_by of ['all', 'closed', 'not_now']) {
    const group = await client.collection('/cards', { 'board_ids[]': boardId, indexed_by, sorted_by: 'oldest' });
    if (cards.length + group.length > MAX_ROWS) throw new Error('Fizzy card limit exceeded');
    cards.push(...group);
  }
  const ids = new Set();
  const memberSnapshots = new Map();
  const importPeople = !fields?.length || fields.includes('people');
  const tasks = cards.map(card => {
    if (!validId(card?.id) || card.board?.id !== boardId || !validName(card.title) || ids.has(card.id)) {
      throw new Error('Invalid, repeated or out-of-board Fizzy card');
    }
    ids.add(card.id);
    const { id, title, description, tags, closed, postponed, created_at, last_active_at } = card;
    let assignees;
    if ((importPeople || syncPeople) && Array.isArray(card.assignees)) {
      const known = card.assignees.filter(person => validId(person?.id) && person.active !== false);
      if (importPeople) assignees = known.filter(person => validName(person.name))
        .map(person => ({ id: person.id, name: person.name.trim() }));
      if (syncPeople) {
        const emails = known.map(person => typeof person.email_address === 'string'
          ? person.email_address.trim().toLowerCase() : '').filter(email => /^[^\s@]+@[^\s@]+$/.test(email));
        memberSnapshots.set(id, { emails: [...new Set(emails)],
          complete: card.has_more_assignees === false && emails.length === card.assignees.length });
      }
    }
    return { id, title, description, tags, closed, postponed, created_at, last_active_at,
      ...(assignees?.length ? { assignees } : {}),
      ...(validId(card.column?.id) && validName(card.column.name) ? {
        column: { id: card.column.id, name: card.column.name.trim() },
      } : {}),
    };
  });
  if (!fields?.length || fields.includes('checklists')) {
    let stepsRead = 0;
    for (const [index, card] of cards.entries()) {
      if (!Number.isSafeInteger(card.number) || card.number < 1) continue;
      const detail = await client.detail('/cards/' + card.number).catch(error => {
        if (![403, 404].includes(error.status)) throw error;
        return undefined;
      });
      if (!detail) continue;
      if (detail.id !== card.id || detail.number !== card.number || detail.board?.id !== boardId) {
        throw new Error('Fizzy did not confirm the card when reading steps');
      }
      if (!Array.isArray(detail.steps)) continue;
      stepsRead += detail.steps.length;
      if (stepsRead > MAX_ROWS) throw new Error('Fizzy step limit exceeded');
      const stepIds = new Set();
      const steps = [];
      for (const step of detail.steps) {
        if (!validId(step?.id) || !validName(step.content) || typeof step.completed !== 'boolean' || stepIds.has(step.id)) break;
        stepIds.add(step.id);
        steps.push({ id: step.id, content: step.content, completed: step.completed });
      }
      if (steps.length === detail.steps.length) tasks[index].steps = steps;
    }
  }
  const includeComments = !fields?.length || fields.includes('comments');
  const includeAttachments = !fields?.length || fields.includes('attachments');
  if (includeComments || includeAttachments) {
    let count = 0;
    for (const [index, card] of cards.entries()) {
      const comments = Number.isSafeInteger(card.number) && card.number > 0
        ? await readComments(client, card) : undefined;
      count += comments?.length || 0;
      if (count > MAX_ROWS) throw new Error('Fizzy comment limit exceeded');
      if (includeComments && comments) tasks[index].comments = comments.map(({ html, ...comment }) => comment);
      if (includeAttachments) {
        const files = new Map();
        addFizzyAttachments(files, card.description_html, credentials.url, card.image_url);
        for (const comment of comments || []) addFizzyAttachments(files, comment.html, credentials.url);
        if (files.size) tasks[index].attachments = [...files.values()];
      }
    }
  }
  return { fizzyApi: true, board: { id: boardId, name: sourceBoard.name.trim() }, columns, tasks,
    ...(syncPeople ? { memberSnapshots } : {}) };
}
