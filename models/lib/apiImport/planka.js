import { readWithBackoff } from '../apiReadBackoff.js';

// Planka (https://github.com/plankanban/planka, self-hosted) client for the
// import page (models/lib/apiImportServices.js).
// credentials: { url, username, password } - the Planka address and a login.
// The password goes in the body of the login request only, never in a URL;
// the token it returns is used for this fetch and revoked at the end.
//
// Planka's REST API (server/config/routes.js), v1 and v2 alike:
//   POST   /api/access-tokens      { emailOrUsername, password } -> { item: token }
//   GET    /api/projects           -> { items: projects, included: { boards } }
//   GET    /api/boards/:id         -> { item: board, included: { lists, cards, ... } }
//   DELETE /api/access-tokens/me   logs out
// Comments: v2 has GET /api/cards/:cardId/comments ({ items: [{ text, userId }] });
// v1 has them as actions, GET /api/cards/:cardId/actions, type 'commentCard'
// with data.text. Both return 50 at a time, newest first, and take ?beforeId=.

export const MAX_COMMENT_CARDS = 5000;
export const MAX_COMMENT_PAGES = 100;
const PAGE = 50;

function base(credentials) {
  const url = credentials && typeof credentials.url === 'string' ? credentials.url.trim().replace(/\/+$/, '') : '';
  if (!/^https?:\/\//i.test(url)) throw new Error('The Planka address must start with https:// or http://');
  return url;
}

const idOf = value => {
  const id = typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? String(value) : typeof value === 'string' ? value.trim() : '';
  return /^[A-Za-z0-9_-]{1,64}$/.test(id) ? id : '';
};

async function login(credentials, request) {
  const url = base(credentials);
  const username = credentials && typeof credentials.username === 'string' ? credentials.username.trim() : '';
  const password = credentials && typeof credentials.password === 'string' ? credentials.password : '';
  if (!username || !password) throw new Error('A Planka username and password are required');
  const answer = await readWithBackoff(() => request(`${url}/api/access-tokens`, {
    method: 'POST', headers: {}, body: { emailOrUsername: username, password },
  }), { plankaLogin: true });
  const token = answer && typeof answer.item === 'string' ? answer.item : '';
  // Planka asks for a TOTP code or accepting its terms with a pending token
  // instead; neither can be answered from the import page.
  if (!token) throw new Error('Planka did not log in (two-factor login or terms to accept are not supported)');
  return { url, token, headers: { Authorization: `Bearer ${token}` } };
}

async function logout(session, request) {
  try { await request(`${session.url}/api/access-tokens/me`, { method: 'DELETE', headers: session.headers }); } catch (error) { /* the token expires anyway */ }
}

const get = (session, path, request) => readWithBackoff(() =>
  request(`${session.url}${path}`, { method: 'GET', headers: session.headers }));

export async function list(credentials, request) {
  const session = await login(credentials, request);
  try {
    const answer = await get(session, '/api/projects', request);
    if (!answer || !Array.isArray(answer.items)) throw new Error('Planka returned an unexpected answer for its projects');
    const projects = new Map(answer.items.filter(p => p && idOf(p.id)).map(p => [idOf(p.id), p]));
    const boards = answer.included && Array.isArray(answer.included.boards) ? answer.included.boards : [];
    return boards
      .filter(board => board && idOf(board.id))
      .sort((a, b) => (Number(a.position) || 0) - (Number(b.position) || 0))
      .map(board => {
        const project = projects.get(idOf(board.projectId));
        const projectName = project && typeof project.name === 'string' ? project.name : '';
        const name = typeof board.name === 'string' && board.name ? board.name : 'Untitled';
        return { id: idOf(board.id), name: projectName ? `${projectName} / ${name}` : name };
      });
  } finally {
    await logout(session, request);
  }
}

// One card's comments, every page: v2's comments, or v1's comment actions
// when the v2 route is not there. `version` remembers which one answered.
async function cardComments(session, cardId, request, state) {
  const out = [];
  let beforeId = '';
  const cursors = new Set();
  let complete = false;
  for (let page = 0; page < MAX_COMMENT_PAGES; page += 1) {
    const query = beforeId ? `?beforeId=${encodeURIComponent(beforeId)}` : '';
    let answer;
    if (state.version !== 1) {
      try {
        answer = await get(session, `/api/cards/${encodeURIComponent(cardId)}/comments${query}`, request);
        state.version = 2;
      } catch (error) {
        if (error && error.status === 404 && !state.version) state.version = 1;
        else throw error;
      }
    }
    if (state.version === 1) answer = await get(session, `/api/cards/${encodeURIComponent(cardId)}/actions${query}`, request);
    if (!Array.isArray(answer?.items)) break;
    const items = answer.items;
    const users = answer && answer.included && Array.isArray(answer.included.users) ? answer.included.users : [];
    users.forEach(user => { if (user && idOf(user.id)) state.users[idOf(user.id)] = { username: user.username || '', name: user.name || '' }; });
    for (const item of items) {
      if (!item) continue;
      if (state.version === 1 && state.activities && item.type !== 'commentCard') {
        state.activities.push(activityRecord(item, cardId));
      }
      const text = state.version === 1
        ? (item.type === 'commentCard' && item.data && typeof item.data.text === 'string' ? item.data.text : '')
        : (typeof item.text === 'string' ? item.text : '');
      if (text) out.push({ text, id: idOf(item.id), userId: idOf(item.userId) || null, createdAt: item.createdAt || null });
    }
    if (items.length < PAGE) { complete = true; break; }
    beforeId = idOf(items[items.length - 1]?.id);
    if (!beforeId || cursors.has(beforeId)) break;
    cursors.add(beforeId);
  }
  return { items: out.reverse(), complete };
}

function sameCardField(field, value, expected) {
  if (value === expected) return true;
  if (field === 'stopwatch') {
    return value?.startedAt === null && expected?.startedAt === null &&
      Number.isSafeInteger(value.total) && value.total === expected.total;
  }
  return field === 'dueDate' && typeof value === 'string' && typeof expected === 'string' &&
    Date.parse(value) === Date.parse(expected);
}

async function writeCardLabel(session, path, cardId, change, request) {
  const labelId = idOf(change?.labelId);
  if (!labelId || !['add', 'remove'].includes(change?.action)) throw new Error('Invalid Planka label change');
  const label = encodeURIComponent(labelId);
  const add = change.action === 'add';
  const options = { method: add ? 'POST' : 'DELETE', headers: session.headers,
    ...(add ? { body: { labelId } } : {}) };
  const modern = `${path}/card-labels${add ? '' : `/labelId:${label}`}`;
  const legacy = `${path}/labels${add ? '' : `/${label}`}`;
  let answer;
  try {
    answer = await request(session.url + modern, options);
  } catch (error) {
    if (error.status !== 404) throw error;
    answer = await request(session.url + legacy, options);
  }
  if (idOf(answer?.item?.cardId) !== cardId || idOf(answer?.item?.labelId) !== labelId) {
    throw new Error('Planka did not confirm the requested label change');
  }
}

function syncTarget(id) {
  const [board, list, extra] = String(id).split('/');
  const boardId = idOf(board);
  const listId = idOf(list);
  if (!boardId || extra !== undefined || (list !== undefined && !listId)) {
    throw new Error('Choose a Planka board or board/list IDs');
  }
  return { boardId, listId };
}

export async function listSyncLists(credentials, id, request) {
  const boardId = idOf(id);
  if (!boardId) throw new Error('Choose a Planka board');
  const session = await login(credentials, request);
  try {
    const board = await get(session, `/api/boards/${encodeURIComponent(boardId)}`, request);
    const lists = board?.included?.lists;
    if (idOf(board?.item?.id) !== boardId || !Array.isArray(lists)) throw new Error('Invalid Planka board lists');
    const seen = new Set();
    return lists.flatMap(list => {
      const listId = idOf(list?.id);
      if (!listId || seen.has(listId) || (list.boardId !== undefined && idOf(list.boardId) !== boardId)) {
        throw new Error('Invalid Planka list');
      }
      seen.add(listId);
      return ['archive', 'trash'].includes(list.type) ? [] : [{ id: boardId + '/' + listId, name: String(list.name || listId) }];
    });
  } finally {
    await logout(session, request);
  }
}

function selectSyncList(board, boardId, listId) {
  if (!listId) return board;
  const included = board?.included;
  if (idOf(board?.item?.id) !== boardId || !Array.isArray(included?.lists) || !Array.isArray(included.cards)) {
    throw new Error('Planka did not return the selected board and its lists');
  }
  const lists = included.lists.filter(list => idOf(list?.id) === listId);
  if (lists.length !== 1 || ['archive', 'trash'].includes(lists[0].type) ||
      (lists[0].boardId !== undefined && idOf(lists[0].boardId) !== boardId)) {
    throw new Error('Planka did not return the selected active list');
  }
  const ids = new Set();
  for (const card of included.cards) {
    const id = idOf(card?.id);
    if (!id || ids.has(id) || !idOf(card.listId) ||
        (card.boardId !== undefined && idOf(card.boardId) !== boardId)) {
      throw new Error('Planka returned invalid or repeated card IDs');
    }
    ids.add(id);
  }
  const cards = included.cards.filter(card => idOf(card.listId) === listId);
  return { ...board, included: { ...included, lists, cards } };
}

export async function writeCardChanges(credentials, id, request, plan, writeComments, writeChecklists) {
  const { boardId, listId } = syncTarget(id);
  const session = await login(credentials, request);
  try {
    const raw = await get(session, `/api/boards/${encodeURIComponent(boardId)}`, request);
    const board = selectSyncList(raw, boardId, listId);
    if (idOf(board?.item?.id) !== boardId || !Array.isArray(board.included?.cards)) {
      throw new Error('Planka did not return the selected board and its cards');
    }
    const cards = new Map(board.included.cards.map(card => [idOf(card?.id), card]));
    if (cards.has('') || cards.size !== board.included.cards.length) {
      throw new Error('Planka returned invalid or repeated card IDs');
    }
    for (const { id: cardId, body = {}, labelChanges = [], stillCurrent } of await plan(board)) {
      const original = cards.get(cardId);
      if (!original) continue;
      const path = `/api/cards/${encodeURIComponent(cardId)}`;
      const currentAnswer = await get(session, path, request);
      const current = currentAnswer?.item;
      if (idOf(current?.id) !== cardId || idOf(current.boardId) !== boardId ||
          idOf(current.listId) !== idOf(original.listId) ||
          Object.keys(body).some(field => !Object.hasOwn(current, field) || !sameCardField(field, current[field], original[field]))) continue;
      if (Object.keys(body).length) {
        if (!await stillCurrent()) continue;
        const answer = await request(`${session.url}${path}`, { method: 'PATCH', headers: session.headers, body });
        if (idOf(answer?.item?.id) !== cardId || Object.keys(body).some(field => !sameCardField(field, answer.item[field], body[field]))) {
          throw new Error('Planka did not confirm the card update');
        }
      }
      if (!labelChanges.length) continue;
      const links = currentAnswer?.included?.cardLabels;
      if (!Array.isArray(links) || links.some(link => idOf(link?.cardId) !== cardId || !idOf(link?.labelId))) {
        throw new Error('Planka did not return the current card labels');
      }
      const currentLabels = new Set(links.map(link => idOf(link.labelId)));
      for (const change of labelChanges) {
        const labelId = idOf(change.labelId);
        if (currentLabels.has(labelId) === (change.action === 'add')) continue;
        if (!await stillCurrent()) break;
        await writeCardLabel(session, path, cardId, change, request);
        if (change.action === 'add') currentLabels.add(labelId);
        else currentLabels.delete(labelId);
      }
    }
    if (writeComments) {
      const currentPath = async cardId => {
        const original = cards.get(cardId);
        if (!original) return null;
        const path = `/api/cards/${encodeURIComponent(cardId)}`;
        const { item: current } = await get(session, path, request);
        return idOf(current?.id) === cardId && idOf(current.boardId) === boardId &&
          idOf(current.listId) === idOf(original.listId) ? path : null;
      };
      const send = async (cardId, body, stillCurrent) => {
        const path = await currentPath(cardId);
        if (!path || !await stillCurrent()) return null;
        const answer = await request(`${session.url}${path}/comments`, {
          method: 'POST', headers: session.headers, body,
        });
        const commentId = idOf(answer?.item?.id);
        if (!commentId) throw new Error('Planka did not confirm the comment delivery');
        return `planka:${commentId}`;
      };
      const readComment = async (cardId, remoteId) => {
        const commentId = typeof remoteId === 'string' && remoteId.startsWith('planka:') && idOf(remoteId.slice(7));
        if (!commentId || !await currentPath(cardId)) return null;
        const { items, complete } = await cardComments(session, cardId, request, { version: 2, users: {} });
        const matches = items.filter(item => item.id === commentId);
        if (!complete || matches.length > 1 || items.some(item => !item.id)) return null;
        return { commentId, current: matches[0] };
      };
      const edit = async (cardId, remoteId, previous, text, stillCurrent) => {
        const remote = await readComment(cardId, remoteId);
        if (!remote?.current) return false;
        const { commentId, current } = remote;
        if ((current.text !== previous && current.text !== text) || !await stillCurrent()) return false;
        if (current.text === text) return true;
        const answer = await request(`${session.url}/api/comments/${encodeURIComponent(commentId)}`, {
          method: 'PATCH', headers: session.headers, body: { text },
        });
        if (idOf(answer?.item?.id) !== commentId || answer.item.text !== text) {
          throw new Error('Planka did not confirm the comment edit');
        }
        return true;
      };
      const remove = async (cardId, remoteId, matchesPrevious, stillCurrent) => {
        const remote = await readComment(cardId, remoteId);
        if (!remote || (remote.current && !matchesPrevious(remote.current.text)) || !await stillCurrent()) return false;
        if (!remote.current) return true;
        const answer = await request(`${session.url}/api/comments/${encodeURIComponent(remote.commentId)}`, {
          method: 'DELETE', headers: session.headers,
        });
        if (idOf(answer?.item?.id) !== remote.commentId) throw new Error('Planka did not confirm the comment deletion');
        return true;
      };
      await writeComments(cards, send, edit, remove);
    }
    if (writeChecklists) {
      const create = async ({ cardId, listId, values }, reserve) => {
        if (idOf(cardId) !== cardId || (listId && idOf(listId) !== listId)) return;
        const latest = await get(session, `/api/boards/${encodeURIComponent(boardId)}`, request);
        const included = latest?.included;
        if (idOf(latest?.item?.id) !== boardId || !Array.isArray(included?.cards) ||
            !Array.isArray(included.taskLists) || !Array.isArray(included.tasks)) return;
        const cardMatches = included.cards.filter(row => idOf(row?.id) === cardId);
        if (cardMatches.length !== 1 || !cards.has(cardId) ||
            idOf(cardMatches[0].listId) !== idOf(cards.get(cardId).listId)) return;
        if (listId) {
          const listMatches = included.taskLists.filter(row => idOf(row?.id) === listId);
          if (listMatches.length !== 1 || idOf(listMatches[0].cardId) !== cardId) return;
        }
        const rows = listId ? included.tasks : included.taskLists;
        const parentField = listId ? 'taskListId' : 'cardId';
        const parentId = listId || cardId;
        const siblings = rows.filter(row => idOf(row?.[parentField]) === parentId);
        if (siblings.some(row => !Number.isFinite(row.position))) return;
        const position = siblings.reduce((max, row) => Math.max(max, row.position), 0) + 65536;
        if (!Number.isSafeInteger(Math.ceil(position)) || !await reserve()) return;
        const parentRoute = listId ? 'task-lists' : 'cards';
        const childRoute = listId ? 'tasks' : 'task-lists';
        const answer = await request(`${session.url}/api/${parentRoute}/${encodeURIComponent(parentId)}/${childRoute}`, {
          method: 'POST', headers: session.headers, body: { ...values, position },
        });
        const item = answer?.item;
        const remoteId = idOf(item?.id);
        if (!remoteId || idOf(item[parentField]) !== parentId ||
            rows.some(row => idOf(row?.id) === remoteId) ||
            Object.entries(values).some(([field, value]) => item[field] !== value)) {
          throw new Error('Planka did not confirm the checklist creation');
        }
        return remoteId;
      };
      const remove = async ({ cardId, listId, taskId }, matches, stillCurrent) => {
        if (![cardId, listId, ...(taskId ? [taskId] : [])].every(value => value && idOf(value) === value)) return false;
        const latest = await get(session, `/api/boards/${encodeURIComponent(boardId)}`, request);
        const included = latest?.included;
        if (idOf(latest?.item?.id) !== boardId || !Array.isArray(included?.cards) ||
            !Array.isArray(included.taskLists) || !Array.isArray(included.tasks)) return false;
        const cardMatches = included.cards.filter(row => idOf(row?.id) === cardId);
        if (cardMatches.length !== 1 || !cards.has(cardId) ||
            idOf(cardMatches[0].listId) !== idOf(cards.get(cardId).listId)) return false;
        const validRows = (rows, parent) => rows.every(row => idOf(row?.id) && idOf(row?.[parent]) &&
          typeof row.name === 'string') && new Set(rows.map(row => idOf(row.id))).size === rows.length;
        if (!validRows(included.taskLists, 'cardId') || !validRows(included.tasks, 'taskListId') ||
            included.tasks.some(row => typeof row.isCompleted !== 'boolean')) return false;
        const list = included.taskLists.find(row => idOf(row.id) === listId);
        const task = taskId && included.tasks.find(row => idOf(row.id) === taskId);
        if (list && idOf(list.cardId) !== cardId) return false;
        if (task && (!list || idOf(task.taskListId) !== listId)) return false;
        if (!(taskId ? task : list)) return !!await stillCurrent();
        const children = taskId ? [task] : included.tasks.filter(row => idOf(row.taskListId) === listId);
        if (children.some(row => row.linkedCardId)) return false;
        const baseline = taskId ? task.isCompleted : children.map(row =>
          [idOf(row.id), row.name.trim(), row.isCompleted]).sort();
        if (!matches((taskId ? task : list).name.trim(), baseline) || !await stillCurrent()) return false;
        const route = taskId ? 'tasks' : 'task-lists';
        const targetId = taskId || listId;
        const result = await request(`${session.url}/api/${route}/${encodeURIComponent(targetId)}`, {
          method: 'DELETE', headers: session.headers,
        });
        if (idOf(result?.item?.id) !== targetId) throw new Error('Planka did not confirm the checklist deletion');
        return true;
      };
      await writeChecklists(board, async ({ cardId, listId, taskId, values, previous }, stillCurrent) => {
        if (![cardId, listId, ...(taskId ? [taskId] : [])].every(value => idOf(value) === value)) return false;
        const latest = await get(session, `/api/boards/${encodeURIComponent(boardId)}`, request);
        if (idOf(latest?.item?.id) !== boardId) return false;
        const uniqueById = (rows, id) => {
          const matches = Array.isArray(rows) ? rows.filter(row => idOf(row?.id) === id) : [];
          return matches.length === 1 ? matches[0] : undefined;
        };
        const included = latest.included;
        const currentCard = uniqueById(included?.cards, cardId);
        const currentList = uniqueById(included?.taskLists, listId);
        if (!currentCard || idOf(currentCard.listId) !== idOf(cards.get(cardId)?.listId) ||
            idOf(currentList?.cardId) !== cardId) return false;
        const target = taskId ? uniqueById(included?.tasks, taskId) : currentList;
        if (!target || (taskId && (idOf(target.taskListId) !== listId || target.linkedCardId))) return false;
        const fieldValue = (row, field) => field === 'name' && typeof row[field] === 'string'
          ? row[field].trim() : row[field];
        if (Object.keys(values).some(field => {
          const value = fieldValue(target, field);
          return value !== previous[field] && value !== values[field];
        }) || !await stillCurrent()) return false;
        const payload = Object.fromEntries(Object.entries(values)
          .filter(([field, value]) => fieldValue(target, field) !== value));
        if (!Object.keys(payload).length) return true;
        const route = taskId ? 'tasks' : 'task-lists';
        const targetId = taskId || listId;
        const answer = await request(`${session.url}/api/${route}/${encodeURIComponent(targetId)}`, {
          method: 'PATCH', headers: session.headers, body: payload,
        });
        if (idOf(answer?.item?.id) !== targetId ||
            Object.entries(payload).some(([field, value]) => fieldValue(answer.item, field) !== value)) {
          throw new Error('Planka did not confirm the checklist update');
        }
        return true;
      }, create, remove);
    }
  } finally {
    await logout(session, request);
  }
}

export function fetchForSync(credentials, id, request, fields) {
  const { boardId, listId } = syncTarget(id);
  return fetchBoard(credentials, boardId, request, { sync: true, listId, comments: fields?.includes('comments') });
}

export function fetch(credentials, id, request) {
  return fetchBoard(credentials, id, request, { comments: true });
}

async function fetchBoard(credentials, id, request, options) {
  const boardId = idOf(id);
  if (!boardId) throw new Error('Choose a Planka board');
  return withBoardSession(credentials, request, read => read(boardId, options));
}

// Keep one token for the selected boards, scoped to this import invocation.
export async function withBoardSession(credentials, request, run) {
  const session = await login(credentials, request);
  try {
    return await run((id, options = { comments: true }) => readBoard(session, id, request, options), session.token);
  } finally {
    await logout(session, request);
  }
}

// Planka authenticates /attachments via the accessToken cookie. Never send
// it to a URL supplied by the board, including a link attachment.
export async function downloadPlankaFile(auth, file, request) {
  if (file.link) return { buffer: Buffer.from(file.link, 'utf8'), type: 'text/plain' };
  const id = idOf(file.plankaId);
  if (!id || !auth?.token) return { lost: 'fetch the board from Planka to copy this file' };
  const url = new URL(base(auth));
  if (url.username || url.password || url.search || url.hash) return { lost: 'invalid Planka address' };
  return readWithBackoff(() => request(
    url.href.replace(/\/+$/, '') + '/attachments/' + id + '/download/file',
    { transfer: auth.transfer, name: file.name, size: file.size, expectedType: file.type, headers: { Cookie: 'accessToken=' + encodeURIComponent(auth.token) } },
  ));
}

// A batch already has a token. For a single board, the preview session
// has ended and the one-use attachment sign-in opens a fresh session.
export function withPlankaFiles(auth, request, run) {
  if (!auth?.username) return run(auth);
  return withBoardSession({ ...auth, password: auth.token }, request,
    (_, token) => run({ url: auth.url, token }));
}

// Current v2 only embeds the active and closed lists' cards in a board.
async function readArchive(session, included, request) {
  const archive = included.lists?.find(list => list?.type === 'archive');
  const listId = idOf(archive?.id);
  if (!listId || included.cards.some(card => idOf(card.listId) === listId)) return;
  let query = '';
  for (;;) {
    const page = await get(session, '/api/lists/' + listId + '/cards' + query, request);
    if (!Array.isArray(page?.items)) throw new Error('Invalid Planka archive page');
    included.cards.push(...page.items);
    if (included.cards.length > 20000) throw new Error('Planka board has more than 20000 cards');
    for (const key of ['users', 'cardMemberships', 'cardLabels', 'taskLists', 'tasks',
      'customFieldGroups', 'customFields', 'customFieldValues', 'attachments']) {
      if (Array.isArray(page.included?.[key])) (included[key] ||= []).push(...page.included[key]);
    }
    if (page.items.length < PAGE) return;
    const last = page.items.at(-1);
    const next = '?before[id]=' + idOf(last.id) + '&before[listChangedAt]=' + encodeURIComponent(last.listChangedAt);
    if (!idOf(last.id) || !last.listChangedAt || next === query) throw new Error('Invalid Planka archive cursor');
    query = next;
  }
}

// Only retain the selected background's relative path. Project responses
// can also contain managers and notification endpoints.
export function plankaBackgroundPath(url) {
  return typeof url === 'string' && url.match(/\/(?:project-)?background-images\/[a-zA-Z0-9_-]+\/original\.(?:png|jpe?g|webp|gif)$/i)?.[0];
}

async function readBackground(session, board, request) {
  const projectId = idOf(board.item.projectId);
  const project = board.included.projects?.find(row => idOf(row?.id) === projectId);
  if (project?.background?.type === 'image') {
    const path = plankaBackgroundPath(project.backgroundImage?.url);
    if (!path) throw new Error('Missing Planka background');
    return path;
  }
  if (!projectId || project?.backgroundType !== 'image' || !idOf(project.backgroundImageId)) return;
  const response = await get(session, '/api/projects/' + projectId, request);
  const image = response?.included?.backgroundImages?.find(row => idOf(row?.id) === idOf(project.backgroundImageId));
  const path = plankaBackgroundPath(image?.url);
  if (!path) throw new Error('Missing Planka background');
  return path;
}

// Avoid retaining snapshots of unrelated users or card contents in history.
function activityRecord(action, cardId = action.cardId) {
  const { id, userId, type, createdAt } = action;
  const data = {};
  for (const key of ['list', 'fromList', 'toList', 'user', 'task']) {
    const ref = idOf(action.data?.[key]?.id);
    if (ref) data[key] = { id: ref };
  }
  return { id, cardId, userId, type, createdAt, data };
}

async function boardActivities(session, boardId, request, state) {
  const cursors = new Set();
  let query = '';
  for (let page = 0; page < MAX_COMMENT_PAGES; page += 1) {
    const answer = await get(session, '/api/boards/' + boardId + '/actions' + query, request);
    if (!Array.isArray(answer?.items)) return false;
    for (const user of answer.included?.users || []) {
      if (idOf(user?.id)) state.users[idOf(user.id)] = { username: user.username || '', name: user.name || '' };
    }
    for (const action of answer.items) if (action) state.activities.push(activityRecord(action));
    if (answer.items.length < PAGE) return true;
    const cursor = idOf(answer.items.at(-1)?.id);
    if (!cursor || cursors.has(cursor)) return false;
    cursors.add(cursor);
    query = '?beforeId=' + cursor;
  }
  return false;
}

async function readBoard(session, id, request, options) {
  const boardId = idOf(id);
  if (!boardId) throw new Error('Choose a Planka board');
  const raw = await get(session, `/api/boards/${encodeURIComponent(boardId)}`, request);
  if (!raw?.item || !raw.included) throw new Error('Planka returned an unexpected answer for the board');
  if (!options.sync && Array.isArray(raw.included.cards)) await readArchive(session, raw.included, request);
  const planka = selectSyncList(raw, boardId, options.listId);
  if (!options.comments) return { planka };
  const cards = Array.isArray(planka.included.cards) ? planka.included.cards : [];
  const comments = {};
  // v1.26 returns the HTML app with status 200 for unknown API routes.
  // Its board includes projects and has tasks directly on cards.
  const legacy = Array.isArray(raw.included.projects) && !Array.isArray(raw.included.taskLists);
  const state = { version: legacy ? 1 : 0, users: {} };
  if (!options.sync) state.activities = [];
  let skipped = 0;
  let asked = 0;
  for (const card of cards) {
    const cardId = idOf(card && card.id);
    if (!cardId) continue;
    // v2 counts a card's comments; a card with none needs no request.
    if (card.commentsTotal === 0) {
      if (options.sync) comments[cardId] = [];
      continue;
    }
    if (asked >= MAX_COMMENT_CARDS) { skipped += 1; continue; }
    asked += 1;
    const { items, complete } = await cardComments(session, cardId, request, state);
    if (options.sync) {
      const ids = new Set(items.map(item => item.id));
      if (complete && !ids.has('') && ids.size === items.length) comments[cardId] = items;
      else skipped += 1;
    } else if (items.length) comments[cardId] = items;
  }
  const result = { planka, comments, commentUsers: state.users };
  if (!options.sync) {
    result.activities = state.activities;
    if (state.version !== 1) {
      try {
        if (!await boardActivities(session, boardId, request, state)) result.activitiesIncomplete = true;
      } catch { result.activitiesIncomplete = true; }
    }
    try {
      const background = await readBackground(session, planka, request);
      if (background) result.background = background;
    } catch { result.backgroundMissing = true; }
  }
  if (skipped) result.commentsSkipped = skipped;
  return result;
}
