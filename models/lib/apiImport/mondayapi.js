import { isMondayId } from '../mondayApiFormat.js';

const endpoint = 'https://api.monday.com/v2';
const pageSize = 100;
const maxPages = 200;

async function query({ token }, request, operation, variables) {
  const response = await request(endpoint, {
    method: 'POST', headers: { Authorization: token, 'API-Version': '2026-10' },
    body: { query: operation, variables },
  });
  if (!response?.data || (response.errors !== undefined &&
      (!Array.isArray(response.errors) || response.errors.length))) {
    throw new Error('monday.com did not return a complete API response');
  }
  return response.data;
}

export async function list(credentials, request) {
  const boards = [];
  const seen = new Set();
  for (let page = 1; page <= maxPages; page++) {
    const data = await query(credentials, request,
      'query WeKanBoards($page: Int!, $limit: Int!) { boards(page: $page, limit: $limit, state: active) { id name } }',
      { page, limit: pageSize });
    if (!Array.isArray(data.boards) || data.boards.length > pageSize) throw new Error('Invalid monday.com board page');
    for (const board of data.boards) {
      if (!isMondayId(board?.id) || typeof board.name !== 'string' || seen.has(board.id)) {
        throw new Error('Invalid or repeated monday.com board');
      }
      seen.add(board.id);
      boards.push({ id: board.id, name: board.name });
    }
    if (data.boards.length < pageSize) return boards;
  }
  throw new Error('monday.com board pagination did not finish');
}

export function fetchForSync(credentials, id, request, fields) {
  return fetch(credentials, id, request, fields, { forSync: true });
}

export async function fetch(credentials, id, request, fields, { forSync = false } = {}) {
  if (!isMondayId(id)) throw new Error('Choose a monday.com board');
  const columns = !fields?.length || fields.some(field =>
    ['description', 'startDate', 'dueDate', 'dueComplete'].includes(field));
  const values = columns ? 'column_values { id text ... on StatusValue { is_done } ... on DateValue { date } }' : '';
  const subtasks = forSync || !fields?.length || fields.includes('subtasks');
  const itemFields = `id name group { id } created_at ${values}
    ${subtasks ? 'subitems { id name created_at parent_item { id } }' : ''}`;
  const { boards } = await query(credentials, request, `query WeKanBoard($ids: [ID!]!, $limit: Int!) {
    boards(ids: $ids, state: active) { id name groups { id title }
      ${columns ? 'columns { id title type }' : ''}
      items_page(limit: $limit) { cursor items { ${itemFields} } }
    }
  }`, { ids: [id], limit: pageSize });
  if (!Array.isArray(boards) || boards.length !== 1 || boards[0]?.id !== id || typeof boards[0].name !== 'string') {
    throw new Error('monday.com did not return the selected board');
  }
  const { items_page: initial, ...board } = boards[0];
  const items = [];
  const seen = new Set();
  const cursors = new Set();
  let page = initial;
  for (let count = 0; count < maxPages; count++) {
    if (!Array.isArray(page?.items) || page.items.length > pageSize) throw new Error('Invalid monday.com item page');
    for (const item of page.items) {
      if (!isMondayId(item?.id) || seen.has(item.id)) throw new Error('Invalid or repeated monday.com item ID');
      seen.add(item.id);
      items.push(item);
    }
    const { cursor } = page;
    if (cursor === null) return { board, items };
    if (typeof cursor !== 'string' || !cursor || cursor.length > 4096 || cursors.has(cursor) || !page.items.length) {
      throw new Error('Incomplete monday.com item pagination');
    }
    cursors.add(cursor);
    const data = await query(credentials, request, `query WeKanNextItems($cursor: String!, $limit: Int!) {
      next_items_page(cursor: $cursor, limit: $limit) { cursor items { ${itemFields} } }
    }`, { cursor, limit: pageSize });
    page = data.next_items_page;
  }
  throw new Error('monday.com item pagination did not finish');
}
