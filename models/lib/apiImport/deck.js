// Nextcloud Deck's REST API. Every request goes through the caller's
// guarded request function, using the instance root and an app password.
const MAX_BOARDS = 5000;
const MAX_CARDS = 20000;

function idOf(value) {
  const id = typeof value === 'number' && Number.isSafeInteger(value) ? String(value) : value;
  return typeof id === 'string' && /^[1-9]\d{0,15}$/.test(id) ? id : undefined;
}

function client({ url, username, token }, request) {
  const base = new URL(url);
  if (!['https:', 'http:'].includes(base.protocol) || base.username || base.password || base.search || base.hash ||
      typeof username !== 'string' || !username.trim() || username.includes(':') || typeof token !== 'string' || !token) {
    throw new Error('Provide a Nextcloud instance URL, username and app password.');
  }
  const headers = {
    Authorization: 'Basic ' + Buffer.from(username + ':' + token).toString('base64'),
    'OCS-APIRequest': 'true', 'Content-Type': 'application/json', Accept: 'application/json',
  };
  const root = base.href.replace(/\/+$/, '') + '/index.php/apps/deck/api/v1.0/boards';
  return path => request(root + path, { method: 'GET', headers });
}

export async function list(credentials, request) {
  const boards = await client(credentials, request)('');
  if (!Array.isArray(boards) || boards.length > MAX_BOARDS) throw new Error('Invalid Nextcloud Deck board list.');
  return boards.flatMap(board => {
    const id = idOf(board?.id);
    return id && Number(board.deletedAt || 0) === 0 && !board.archived
      ? [{ id, name: typeof board.title === 'string' && board.title.trim() ? board.title : id }] : [];
  });
}

export async function fetch(credentials, id, request) {
  const boardId = idOf(id);
  if (!boardId) throw new Error('Choose a Nextcloud Deck board.');
  const get = client(credentials, request);
  const board = await get('/' + boardId);
  if (idOf(board?.id) !== boardId || Number(board.deletedAt || 0) !== 0 || board.archived) {
    throw new Error('Nextcloud Deck did not return the selected active board.');
  }
  const stacks = await get('/' + boardId + '/stacks');
  if (!Array.isArray(stacks) || stacks.length > MAX_BOARDS) throw new Error('Invalid Nextcloud Deck stacks.');
  const stackIds = new Set();
  const cardIds = new Set();
  for (const stack of stacks) {
    const stackId = idOf(stack?.id);
    if (!stackId || stackIds.has(stackId) || idOf(stack.boardId) !== boardId || !Array.isArray(stack.cards)) {
      throw new Error('Nextcloud Deck did not return complete stacks for the selected board.');
    }
    stackIds.add(stackId);
    for (const card of stack.cards) {
      const cardId = idOf(card?.id);
      if (!cardId || cardIds.has(cardId) || idOf(card.stackId) !== stackId || typeof card.title !== 'string') {
        throw new Error('Nextcloud Deck did not return complete cards for the selected stack.');
      }
      cardIds.add(cardId);
      if (cardIds.size > MAX_CARDS) throw new Error('Nextcloud Deck board has too many cards.');
    }
  }
  return { ...board, stacks };
}
