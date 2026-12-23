import { assigneeEmailSnapshots } from '../notionSyncMembers.js';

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
  const root = base.href.replace(/\/+$/, '');
  const get = path => request(root + path, { method: 'GET', headers });
  return {
    attachments: path => get('/index.php/apps/deck/api/v1.1/boards' + path),
    boards: path => get('/index.php/apps/deck/api/v1.0/boards' + path),
    user: uid => get('/ocs/v1.php/cloud/users/' + encodeURIComponent(uid) + '?format=json'),
  };
}

export async function list(credentials, request) {
  const boards = await client(credentials, request).boards('');
  if (!Array.isArray(boards) || boards.length > MAX_BOARDS) throw new Error('Invalid Nextcloud Deck board list.');
  return boards.flatMap(board => {
    const id = idOf(board?.id);
    return id && Number(board.deletedAt || 0) === 0 && !board.archived
      ? [{ id, name: typeof board.title === 'string' && board.title.trim() ? board.title : id }] : [];
  });
}

export async function listSyncStacks(credentials, id, request) {
  const boardId = idOf(id);
  if (!boardId) throw new Error('Choose a Nextcloud Deck board.');
  const { boards: get } = client(credentials, request);
  const board = await get('/' + boardId);
  if (idOf(board?.id) !== boardId || Number(board.deletedAt || 0) !== 0 || board.archived) {
    throw new Error('Nextcloud Deck did not return the selected active board.');
  }
  const stacks = await get('/' + boardId + '/stacks');
  if (!Array.isArray(stacks) || stacks.length > MAX_BOARDS) throw new Error('Invalid Nextcloud Deck stacks.');
  const seen = new Set();
  return stacks.flatMap(stack => {
    const stackId = idOf(stack?.id);
    if (!stackId || idOf(stack.boardId) !== boardId || seen.has(stackId)) throw new Error('Invalid Nextcloud Deck stack.');
    seen.add(stackId);
    return Number(stack.deletedAt) > 0 ? [] : [{ id: boardId + '/' + stackId, name: String(stack.title || stackId) }];
  });
}

async function fetchBoard(credentials, id, request, people = false, selectedStackId) {
  const boardId = idOf(id);
  if (!boardId) throw new Error('Choose a Nextcloud Deck board.');
  const { boards: get, user } = client(credentials, request);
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
    if (!stackId || stackIds.has(stackId) || idOf(stack.boardId) !== boardId ||
        (Object.hasOwn(stack, 'cards') && !Array.isArray(stack.cards))) {
      throw new Error('Nextcloud Deck did not return complete stacks for the selected board.');
    }
    stackIds.add(stackId);
    // Deck's Stack serializer omits the cards property for empty stacks.
    for (const card of stack.cards ?? []) {
      const cardId = idOf(card?.id);
      if (!cardId || cardIds.has(cardId) || idOf(card.stackId) !== stackId || typeof card.title !== 'string') {
        throw new Error('Nextcloud Deck did not return complete cards for the selected stack.');
      }
      cardIds.add(cardId);
      if (cardIds.size > MAX_CARDS) throw new Error('Nextcloud Deck board has too many cards.');
    }
  }
  const selectedStacks = selectedStackId
    ? stacks.filter(stack => idOf(stack.id) === selectedStackId && !(Number(stack.deletedAt) > 0))
    : stacks;
  if (selectedStackId && selectedStacks.length !== 1) {
    throw new Error('Nextcloud Deck did not return the selected active stack.');
  }
  const data = { ...board, stacks: selectedStacks.map(stack => ({ ...stack, cards: stack.cards ?? [] })) };
  if (people) {
    const cards = data.stacks.filter(stack => !(Number(stack.deletedAt) > 0))
      .flatMap(stack => stack.cards.filter(card => !(Number(card.deletedAt) > 0)));
    data.memberSnapshots = await readMemberSnapshots(user, cards);
  }
  return data;
}

function localAssigneeId(assignment, cardId) {
  // Deck uses type 0 for local users, distinct from groups, circles and federated users.
  if (assignment?.type !== 0 || idOf(assignment.cardId) !== cardId) return undefined;
  const uid = assignment.participant?.uid;
  if (typeof uid !== 'string' || !/^[\p{L}\p{M}\p{N}_.@+' -]{1,255}$/u.test(uid) ||
      uid !== uid.trim() || uid === '.' || uid === '..') return undefined;
  return uid;
}

async function readMemberSnapshots(getUser, cards) {
  const assignments = cards.map(card => {
    const id = idOf(card.id);
    const users = Array.isArray(card.assignedUsers)
      ? card.assignedUsers.map(assignment => localAssigneeId(assignment, id)) : undefined;
    return { id, users };
  });
  const ids = [...new Set(assignments.flatMap(card => card.users || []).filter(Boolean))];
  const profiles = new Map();
  const concurrency = 6;
  for (let offset = 0; offset < ids.length; offset += concurrency) {
    await Promise.all(ids.slice(offset, offset + concurrency).map(async uid => {
      let ocs;
      try {
        ({ ocs } = await getUser(uid) || {});
      } catch (error) {
        if (error?.status === 403 || error?.status === 404) return;
        throw error;
      }
      const user = ocs?.data;
      if (String(ocs?.meta?.statuscode) === '100' && user?.id === uid &&
          ![false, 0, '0', 'false'].includes(user.enabled)) {
        profiles.set(uid, { email: user.email });
      }
    }));
  }
  return assigneeEmailSnapshots(assignments, 'id', card => card.users?.map(uid => profiles.get(uid)));
}

export async function fetch(credentials, id, request, fields = []) {
  const board = await fetchBoard(credentials, id, request);
  if (fields.length && !fields.includes('attachments')) return board;
  const { attachments } = client(credentials, request);
  // Stack responses may report a positive count with an empty attachment
  // array. Deck v1.1 lists Nextcloud Files as well as legacy Deck uploads.
  for (const stack of board.stacks) {
    if (Number(stack.deletedAt) > 0) continue;
    for (const card of stack.cards) {
      if (Number(card.deletedAt) > 0 || !(Number(card.attachmentCount) > (card.attachments?.length || 0))) continue;
      const path = '/' + id + '/stacks/' + stack.id + '/cards/' + card.id + '/attachments';
      let files;
      try {
        files = await attachments(path);
      } catch (error) {
        if (![403, 404].includes(error.status)) throw error;
        continue;
      }
      if (!Array.isArray(files) || files.some(file => !idOf(file?.id) || idOf(file.cardId) !== idOf(card.id))) {
        throw new Error('Invalid Nextcloud Deck attachment list.');
      }
      card.attachments = files;
    }
  }
  return board;
}

export function fetchForSync(credentials, id, request, fields) {
  const [boardId, stackId, extra] = String(id).split('/');
  if (extra !== undefined || (stackId !== undefined && !idOf(stackId))) {
    throw new Error('Choose a Nextcloud Deck board and stack.');
  }
  return fetchBoard(credentials, boardId, request, fields?.includes('deckPeople'), stackId);
}
