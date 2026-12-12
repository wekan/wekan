import syncMembers from '../notionSyncMembers.js';

const PAGE_SIZE = 200;
const MAX_CARDS = 20000;
const id = value => Number.isSafeInteger(value) && value > 0;
const title = value => typeof value === 'string' && value.trim();

export function businessmapOrigin(url) {
  const match = /^https:\/\/([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.kanbanize\.com)\/?$/i.exec(url || '');
  return match ? 'https://' + match[1].toLowerCase() : undefined;
}

function businessmapClient({ url, token }, request) {
  const origin = businessmapOrigin(url);
  if (!origin) throw new Error('Enter the HTTPS address of your Businessmap account on kanbanize.com');
  if (typeof token !== 'string' || !token.trim()) throw new Error('Enter a Businessmap API key');
  const headers = { apikey: token.trim(), Accept: 'application/json' };
  return async path => (await request(origin + '/api/v2' + path, { method: 'GET', headers }))?.data;
}

export async function list(credentials, request) {
  const boards = await businessmapClient(credentials, request)('/boards');
  if (!Array.isArray(boards) || boards.length > MAX_CARDS) throw new Error('Invalid Businessmap board list');
  return boards.filter(board => id(board?.board_id) && title(board.name) && board.is_archived !== 1)
    .map(board => ({ id: String(board.board_id), name: board.name.trim() }));
}

async function readTags(get, tasks) {
  const ids = [...new Set(tasks.flatMap(card => Array.isArray(card.tag_ids) ? card.tag_ids.filter(id) : []))];
  if (ids.length > MAX_CARDS) throw new Error('Businessmap tag limit exceeded');
  const tags = [];
  for (let offset = 0; offset < ids.length; offset += PAGE_SIZE) {
    const batch = ids.slice(offset, offset + PAGE_SIZE);
    const requested = new Set(batch);
    const query = new URLSearchParams({ tag_ids: batch.join(',') });
    const rows = await get('/tags?' + query).catch(error => {
      if (![403, 404].includes(error.status)) throw error;
      return [];
    });
    if (!Array.isArray(rows) || rows.some(tag => !requested.delete(tag?.tag_id) || !title(tag.label))) {
      throw new Error('Invalid Businessmap tag catalog');
    }
    tags.push(...rows);
  }
  return tags;
}

async function readOwners(get, ownerIds, syncPeople) {
  const ids = [...new Set(ownerIds.filter(id))];
  if (ids.length > MAX_CARDS) throw new Error('Businessmap owner limit exceeded');
  const people = [];
  for (let offset = 0; offset < ids.length; offset += PAGE_SIZE) {
    const batch = ids.slice(offset, offset + PAGE_SIZE);
    const requested = new Set(batch);
    const query = new URLSearchParams({ user_ids: batch.join(','), fields: syncPeople ? 'user_id,email,is_enabled,is_confirmed' : 'user_id,username,realname' });
    const rows = await get('/users?' + query).catch(error => {
      if (![403, 404].includes(error.status)) throw error;
      return [];
    });
    if (!Array.isArray(rows) || rows.some(user => !requested.delete(user?.user_id))) {
      throw new Error('Invalid Businessmap user directory');
    }
    for (const { user_id, realname, username, email, is_enabled, is_confirmed } of rows) {
      if (syncPeople) {
        if (is_enabled === 1 && is_confirmed === 1 && typeof email === 'string') people.push({ id: user_id, email });
      } else {
        const name = title(realname) || title(username);
        if (name) people.push({ id: user_id, name });
      }
    }
  }
  return people;
}

async function readComments(get, tasks) {
  let requests = 0;
  let count = 0;
  for (const card of tasks) {
    if (card.comment_count === 0) {
      card.comments = [];
      continue;
    }
    const rows = requests < 900 && count < MAX_CARDS
      ? await get('/cards/' + card.card_id + '/comments').catch(error => {
        if (![403, 404].includes(error.status)) throw error;
        return undefined;
      }) : undefined;
    requests++;
    const ids = new Set();
    if (!Array.isArray(rows) || count + rows.length > MAX_CARDS ||
        (Number.isSafeInteger(card.comment_count) && card.comment_count !== rows.length) ||
        rows.some(comment => {
          if (!id(comment?.comment_id) || ids.has(comment.comment_id) ||
              !['plain', 'sent as email'].includes(comment.type)) return true;
          ids.add(comment.comment_id);
          return false;
        })) {
      card.commentsUnavailable = true;
      continue;
    }
    count += rows.length;
    card.comments = rows.filter(comment => comment.type === 'plain').map(comment => ({
      comment_id: comment.comment_id, text: comment.text, created_at: comment.created_at,
    }));
  }
}

async function readCards(get, boardId, query) {
  const tasks = [];
  const seen = new Set();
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
      tasks.push({ ...card, archived: query.get('state') === 'archived' });
    }
    if (page >= pages) return tasks;
  }
  throw new Error('Businessmap card pagination did not finish');
}

export function businessmapPlacementNames(records) {
  const entries = Object.entries(records || {}).filter(([id, record]) =>
    /^[1-9]\d{0,14}$/.test(id) && typeof record?.name === 'string' && record.name.trim());
  const counts = new Map();
  for (const [, record] of entries) {
    const name = record.name.trim();
    counts.set(name, (counts.get(name) || 0) + 1);
  }
  return new Map(entries.map(([id, record]) => {
    const name = record.name.trim();
    return [id, counts.get(name) === 1 ? name : name + ' (' + id + ')'];
  }));
}

async function readBoard(get, boardId) {
  if (!/^[1-9]\d{0,14}$/.test(boardId)) throw new Error('Choose a Businessmap board');
  const board = await get('/boards/' + boardId + '/currentStructure');
  if (String(board?.board_id) !== boardId || !title(board.name)) throw new Error('Businessmap did not confirm the board');
  return board;
}

export async function listSyncBusinessmapColumns(credentials, boardId, request) {
  const board = await readBoard(businessmapClient(credentials, request), boardId);
  return [...businessmapPlacementNames(board.columns)].map(([id, name]) => ({ id: boardId + '/' + id, name }));
}

export async function fetchForSync(credentials, target, request, fields) {
  if (!/^[1-9]\d{0,14}(?:\/[1-9]\d{0,14})?$/.test(target)) {
    throw new Error('Choose a Businessmap board or board/column');
  }
  const [boardId, columnId] = target.split('/');
  const selected = fields?.length ? fields : ['title', 'description'];
  return fetchBoard(credentials, boardId, request, selected, true, columnId);
}

export function fetch(credentials, boardId, request, fields) {
  return fetchBoard(credentials, boardId, request, fields);
}

async function fetchBoard(credentials, boardId, request, fields, forSync = false, columnId) {
  const get = businessmapClient(credentials, request);
  const board = await readBoard(get, boardId);
  if (columnId && !businessmapPlacementNames(board.columns).has(columnId)) {
    throw new Error('Businessmap did not confirm the column');
  }
  const syncPeople = forSync && fields.includes('businessmapPeople');
  const includeComments = !fields?.length || fields.includes('comments');
  const includePeople = !fields?.length || fields.includes('people');
  const includeChecklists = !fields?.length || fields.includes('checklists');
  const cardFields = 'card_id,board_id,column_id,lane_id,title,description,deadline,section,created_at,position,color,is_blocked,block_reason' +
    ((!fields?.length || fields.includes('custom-fields')) ? ',custom_id,priority,size,workflow_id' : '') +
    (includeChecklists ? ',finished_subtask_count,unfinished_subtask_count' : '') +
    (includePeople || syncPeople ? ',owner_user_id' : '') +
    (includeComments ? ',comment_count' : '') +
    (forSync ? '' : ',last_column_id,last_lane_id');
  const query = new URLSearchParams({ board_ids: boardId, state: 'active', fields: cardFields, per_page: String(PAGE_SIZE) });
  const includeTags = !fields?.length || fields.includes('labels');
  const includeAttachmentLinks = !fields?.length || (fields.includes('attachments') && fields.includes('description'));
  const expansions = [];
  if (includeTags) expansions.push('tag_ids');
  if (includeChecklists || includeAttachmentLinks) expansions.push('subtasks');
  if (!fields?.length || fields.includes('dependencies') || fields.includes('subtasks')) expansions.push('linked_cards');
  if (expansions.length) query.set('expand', expansions.join(','));
  const active = await readCards(get, boardId, query);
  const tasks = columnId ? active.filter(card => String(card.column_id) === columnId) : active;
  let archivedUnavailable = false;
  if (!forSync) {
    query.set('state', 'archived');
    const archived = await readCards(get, boardId, query).catch(error => {
      if (![403, 404].includes(error.status)) throw error;
      return undefined;
    });
    if (archived) {
      const activeIds = new Set(tasks.map(card => card.card_id));
      if (tasks.length + archived.length > MAX_CARDS || archived.some(card => activeIds.has(card.card_id))) {
        throw new Error('Businessmap card limit exceeded or card archived during import');
      }
      tasks.push(...archived);
    } else archivedUnavailable = true;
  }
  const tags = includeTags ? await readTags(get, tasks) : undefined;
  if (includeComments) await readComments(get, tasks);
  const data = { businessmapApi: true, board, tasks,
    ...(archivedUnavailable ? { archivedUnavailable } : {}),
    ...(includeAttachmentLinks ? { attachmentOrigin: businessmapOrigin(credentials.url) } : {}),
    ...(tags ? { tags } : {}) };
  if (syncPeople) {
    const owners = await readOwners(get, tasks.map(card => card.owner_user_id), true);
    const byId = new Map(owners.map(owner => [owner.id, owner]));
    data.memberSnapshots = syncMembers.assigneeEmailSnapshots(
      tasks.map(card => ({ id: String(card.card_id), owner: card.owner_user_id })), 'id', ({ owner }) => {
        if (owner === null) return [];
        if (id(owner)) return [byId.get(owner)];
      });
  } else if (includePeople) {
    const owners = tasks.flatMap(card => [card.owner_user_id, ...(includeChecklists && Array.isArray(card.subtasks)
      ? card.subtasks.map(subtask => subtask?.owner_user_id) : [])]);
    data.people = await readOwners(get, owners, false);
  }
  return data;
}
