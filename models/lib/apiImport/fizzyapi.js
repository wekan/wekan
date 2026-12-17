import { parseDocument } from 'htmlparser2';

import { fizzyAttachmentPath } from '../fizzyAttachmentPath.js';

// Local mapping key outside the alphabet of Fizzy column IDs.
const NO_COLUMN = '~';
const MAX_PAGES = 200;
const MAX_ROWS = 20000;
const MAX_ASSIGNEE_QUERIES = 200;
const ASSIGNEE_CARD_BATCH = 10;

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
    async collection(path, filters = {}, rowsFrom = data => data) {
      const endpoint = new URL(base + path);
      for (const [key, value] of Object.entries(filters)) {
        for (const item of Array.isArray(value) ? value : [value]) endpoint.searchParams.append(key, item);
      }
      const rows = [];
      const current = new URL(endpoint);
      for (let page = 1; page <= MAX_PAGES; page++) {
        const { data, link } = await get(current.href, 'link');
        const items = rowsFrom(data);
        if (!Array.isArray(items) || rows.length + items.length > MAX_ROWS) {
          throw new Error('Invalid or oversized Fizzy collection');
        }
        rows.push(...items);
        if (!link) return rows;
        // Fizzy returns a single Link with the next page. Keep the request on
        // this account and collection, with exactly the original filters.
        const match = /^<([^<>]+)>;\s*rel="next"$/.exec(link.trim());
        if (!match || !items.length) throw new Error('Invalid Fizzy pagination link');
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

function personEmail(person) {
  const email = typeof person.email_address === 'string' ? person.email_address.trim().toLowerCase() : '';
  return /^[^\s@]+@[^\s@]+$/.test(email) ? email : undefined;
}

function uniquePeople(rows) {
  const people = new Map();
  for (const row of rows) {
    if (validId(row?.id)) people.set(row.id, people.has(row.id) ? undefined : row);
  }
  return [...people.values()].filter(Boolean);
}

async function expandCardAssignees(client, boardId, cards) {
  // Board access lists omit some users. Filter results can confirm extra
  // assignments but cannot turn a capped card into a complete snapshot.
  const capped = cards.filter(card => card.has_more_assignees === true);
  if (!capped.length) return;
  for (const card of capped) if (!Array.isArray(card.assignees)) card.assignees = [];
  const directory = await client.collection('/boards/' + boardId + '/accesses', {}, document => {
    if (document?.board_id !== boardId || !Array.isArray(document.users)) return undefined;
    return document.all_access === true
      ? document.users.map(user => user && { ...user, has_access: true }) : document.users;
  }).catch(error => {
    if (![403, 404].includes(error.status)) throw error;
    return undefined;
  });
  const users = uniquePeople(directory || []).filter(user => user.active === true && user.has_access === true);
  let queries = 0;
  for (const person of users) {
    const pending = capped.filter(card => !card.assignees.some(assignee => assignee?.id === person.id));
    for (let offset = 0; offset < pending.length; offset += ASSIGNEE_CARD_BATCH) {
      if (++queries > MAX_ASSIGNEE_QUERIES) return;
      const batch = new Map(pending.slice(offset, offset + ASSIGNEE_CARD_BATCH).map(card => [card.id, card]));
      const matches = await client.collection('/cards', {
        'board_ids[]': boardId, 'card_ids[]': [...batch.keys()], 'assignee_ids[]': person.id,
      }).catch(error => {
        if (![403, 404].includes(error.status)) throw error;
        return undefined;
      });
      if (!matches) return;
      const hit = new Set();
      for (const row of matches) {
        const card = batch.get(row?.id);
        if (!card || row.board?.id !== boardId || hit.has(row.id) ||
            (row.has_more_assignees !== true && (!Array.isArray(row.assignees) ||
              !row.assignees.some(assignee => assignee?.id === person.id)))) {
          throw new Error('Invalid Fizzy filtered assignee response');
        }
        hit.add(row.id);
        const returned = Array.isArray(row.assignees) ? row.assignees.filter(user => user?.id === person.id) : [];
        const email = returned.length === 1 ? personEmail(returned[0]) : undefined;
        const directoryEmail = personEmail(person);
        if (returned.length > 1 || returned[0]?.active === false ||
            (email && directoryEmail && email !== directoryEmail)) continue;
        card.assignees = [...card.assignees, email && !directoryEmail ? { ...person, email_address: email } : person];
      }
    }
  }
}

export function fetch(credentials, boardId, request, fields) {
  return fetchBoard(credentials, boardId, request, fields);
}

export async function fetchForSync(credentials, target, request, fields) {
  const [boardId, columnId, extra] = String(target || '').split('/');
  if (extra !== undefined || (columnId !== undefined && columnId !== NO_COLUMN && !validId(columnId))) throw new Error('Choose a Fizzy board or board/column');
  return fetchBoard(credentials, boardId, request, fields || ['title'], fields?.includes('fizzyPeople'), columnId);
}

async function boardColumns(client, boardId) {
  if (!validId(boardId)) throw new Error('Choose a Fizzy board');
  const path = '/boards/' + boardId;
  const sourceBoard = await client.detail(path);
  if (sourceBoard?.id !== boardId || !validName(sourceBoard.name)) throw new Error('Fizzy did not confirm the board');
  return { sourceBoard, columns: namedRecords(await client.collection(path + '/columns')) };
}

export async function listSyncFizzyColumns(credentials, boardId, request) {
  const { columns } = await boardColumns(fizzyClient(credentials, request), boardId);
  columns.push({ id: NO_COLUMN, name: 'column=null' });
  const counts = new Map();
  for (const { name } of columns) counts.set(name, (counts.get(name) || 0) + 1);
  return columns.map(({ id, name }) => {
    const suffix = counts.get(name) > 1 ? ' (' + id + ')' : '';
    return { id: boardId + '/' + id, name: name.slice(0, 300 - suffix.length) + suffix };
  });
}

async function fetchBoard(credentials, boardId, request, fields, syncPeople = false, columnId) {
  const client = fizzyClient(credentials, request);
  const { sourceBoard, columns } = await boardColumns(client, boardId);
  const columnsById = new Map(columns.map(column => [column.id, column]));
  if (columnId && columnId !== NO_COLUMN && !columnsById.has(columnId)) throw new Error('Fizzy did not confirm the column');
  // Fizzy's default result excludes both closed and postponed cards.
  const visibleCards = [];
  for (const indexed_by of ['all', 'closed', 'not_now']) {
    const group = await client.collection('/cards', { 'board_ids[]': boardId, indexed_by, sorted_by: 'oldest' });
    if (visibleCards.length + group.length > MAX_ROWS) throw new Error('Fizzy card limit exceeded');
    visibleCards.push(...group.map(card => card && { ...card }));
  }
  const ids = new Set();
  for (const card of visibleCards) {
    if (!validId(card?.id) || card.board?.id !== boardId || !validName(card.title) || ids.has(card.id)) {
      throw new Error('Invalid, repeated or out-of-board Fizzy card');
    }
    ids.add(card.id);
  }
  // An omitted or malformed column cannot confirm a move.
  const cards = columnId ? visibleCards.filter(card =>
    columnId === NO_COLUMN ? card.column === null : card.column?.id === columnId) : visibleCards;
  const memberSnapshots = new Map();
  const importPeople = !fields?.length || fields.includes('people');
  if (importPeople || syncPeople) await expandCardAssignees(client, boardId, cards);
  const tasks = cards.map(card => {
    const { id, title, description, tags, closed, postponed, created_at, last_active_at } = card;
    let assignees;
    if ((importPeople || syncPeople) && Array.isArray(card.assignees)) {
      const known = uniquePeople(card.assignees).filter(person => person.active !== false);
      if (importPeople) assignees = known.filter(person => validName(person.name))
        .map(person => ({ id: person.id, name: person.name.trim() }));
      if (syncPeople) {
        const emails = known.map(personEmail).filter(Boolean);
        memberSnapshots.set(id, { emails: [...new Set(emails)],
          complete: card.has_more_assignees === false && emails.length === card.assignees.length });
      }
    }
    const reported = card.column;
    const column = columnsById.get(reported?.id) ||
      (validId(reported?.id) && validName(reported.name) ? { id: reported.id, name: reported.name.trim() } : undefined);
    return { id, title, description, tags, closed, postponed, created_at, last_active_at,
      ...(assignees?.length ? { assignees } : {}),
      ...(column || reported === null ? { column: column ?? null } : {}),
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
