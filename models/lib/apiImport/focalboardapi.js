import { MAX_FOCALBOARD_BLOCKS, parseFocalboardApi } from '../focalboardFormat.js';

const sourceId = /^[A-Za-z0-9_-]{1,100}$/;

function transport({ url, token }, request) {
  const base = new URL(url);
  if (!['https:', 'http:'].includes(base.protocol) || base.username || base.password || base.search || base.hash ||
      typeof token !== 'string' || !token.trim()) throw new Error('Provide a Focalboard URL and session token.');
  const root = base.href.replace(/\/+$/, '').replace(/\/api\/v2$/, '') + '/api/v2';
  const headers = { Authorization: 'Bearer ' + token.trim(), 'X-Requested-With': 'XMLHttpRequest' };
  return path => request(root + path, { method: 'GET', headers });
}

export async function list(credentials, request) {
  const get = transport(credentials, request);
  const teams = await get('/teams');
  if (!Array.isArray(teams) || teams.length > 100) throw new Error('Invalid Focalboard teams.');
  const boards = new Map();
  for (const team of teams) {
    if (typeof team?.id !== 'string' || !sourceId.test(team.id)) throw new Error('Invalid Focalboard team ID.');
    const rows = await get('/teams/' + team.id + '/boards');
    if (!Array.isArray(rows) || rows.length > 5000) throw new Error('Invalid Focalboard boards.');
    for (const board of rows) {
      if (typeof board?.id !== 'string' || !sourceId.test(board.id) || typeof board.title !== 'string' ||
          board.teamId !== team.id) throw new Error('Invalid Focalboard board.');
      if (!board.isTemplate && !board.deleteAt) boards.set(board.id, { id: board.id, name: board.title.trim() || board.id });
    }
  }
  return [...boards.values()];
}

async function fetchBoard(credentials, id, request) {
  if (typeof id !== 'string' || !sourceId.test(id)) throw new Error('Invalid Focalboard board ID.');
  const get = transport(credentials, request);
  const path = '/boards/' + id;
  const [board, blocks] = await Promise.all([get(path), get(path + '/blocks?all=true')]);
  if (board?.id !== id || typeof board.title !== 'string' || board.isTemplate || board.deleteAt ||
      !Array.isArray(blocks) || blocks.length >= MAX_FOCALBOARD_BLOCKS) throw new Error('Invalid Focalboard board or block collection.');
  const blockIds = new Set();
  for (const block of blocks) {
    if (typeof block?.id !== 'string' || !sourceId.test(block.id) || block.boardId !== id ||
        typeof block.type !== 'string' || blockIds.has(block.id)) throw new Error('Invalid or repeated Focalboard block.');
    blockIds.add(block.id);
  }
  return { board, blocks };
}

export { fetchBoard as fetch };

export async function fetchForSync(credentials, key, request) {
  const [boardId, ...columnTarget] = key.split('/');
  const [propertyId, columnId] = columnTarget;
  if (columnTarget.length && (columnTarget.length !== 2 || !sourceId.test(propertyId) ||
      (columnId !== '~' && !sourceId.test(columnId)))) {
    throw new Error('Invalid Focalboard column target.');
  }
  const data = await fetchBoard(credentials, boardId, request);
  return columnTarget.length ? { ...data, columnTarget } : data;
}

export async function listSyncFocalboardColumns(credentials, boardId, request) {
  const data = await fetchBoard(credentials, boardId, request);
  return parseFocalboardApi(data, { includeColumnChoices: true });
}
