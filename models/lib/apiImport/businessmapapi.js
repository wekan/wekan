const PAGE_SIZE = 200;
const MAX_CARDS = 20000;
const id = value => Number.isSafeInteger(value) && value > 0;
const title = value => typeof value === 'string' && value.trim();

function businessmapClient({ url, token }, request) {
  const match = /^https:\/\/([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.kanbanize\.com)\/?$/i.exec(url || '');
  if (!match) throw new Error('Enter the HTTPS address of your Businessmap account on kanbanize.com');
  if (typeof token !== 'string' || !token.trim()) throw new Error('Enter a Businessmap API key');
  const headers = { apikey: token.trim(), Accept: 'application/json' };
  return async path => (await request('https://' + match[1].toLowerCase() + '/api/v2' + path,
    { method: 'GET', headers }))?.data;
}

export async function list(credentials, request) {
  const boards = await businessmapClient(credentials, request)('/boards');
  if (!Array.isArray(boards) || boards.length > MAX_CARDS) throw new Error('Invalid Businessmap board list');
  return boards.filter(board => id(board?.board_id) && title(board.name) && board.is_archived !== 1)
    .map(board => ({ id: String(board.board_id), name: board.name.trim() }));
}

export async function fetch(credentials, boardId, request) {
  if (!/^[1-9]\d{0,14}$/.test(boardId)) throw new Error('Choose a Businessmap board');
  const get = businessmapClient(credentials, request);
  const board = await get('/boards/' + boardId + '/currentStructure');
  if (String(board?.board_id) !== boardId || !title(board.name)) throw new Error('Businessmap did not confirm the board');
  const tasks = [];
  const seen = new Set();
  const fields = 'card_id,board_id,column_id,lane_id,title,description,deadline,section,created_at';
  const query = new URLSearchParams({ board_ids: boardId, state: 'active', fields, per_page: String(PAGE_SIZE) });
  let pages;
  for (let page = 1; page <= MAX_CARDS / PAGE_SIZE; page++) {
    query.set('page', String(page));
    const batch = await get('/cards?' + query);
    const { all_pages: total, current_page: current, results_per_page: size } = batch?.pagination || {};
    const rows = batch?.data;
    if (!Array.isArray(rows) || !Number.isSafeInteger(total) || total < 0 || total > MAX_CARDS / PAGE_SIZE ||
        current !== page || size !== PAGE_SIZE || rows.length > size || (pages !== undefined && total !== pages) ||
        (page < total && rows.length !== size) || (total === 0 && rows.length) || (page > 1 && !rows.length)) {
      throw new Error('Invalid or changing Businessmap card pagination');
    }
    pages = total;
    for (const card of rows) {
      if (!id(card?.card_id) || String(card.board_id) !== boardId || !title(card.title) || seen.has(card.card_id)) {
        throw new Error('Invalid or repeated Businessmap card');
      }
      seen.add(card.card_id);
      tasks.push(card);
    }
    if (page >= pages) return { businessmapApi: true, board, tasks };
  }
  throw new Error('Businessmap card pagination did not finish');
}
