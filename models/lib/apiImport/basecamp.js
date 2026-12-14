// Basecamp (Basecamp 4 / 3 API, https://github.com/basecamp/bc3-api) client
// for the import page (models/lib/apiImportServices.js).
// credentials: { account, token } - the account id, the number after
// basecamp.com/ in the address, and an OAuth 2 access token. The token goes in
// the Authorization header only, never in a URL. Basecamp refuses a request
// without a User-Agent naming the app.
//
// One project is fetched: its card tables (the dock's kanban_board) with each
// column's cards, and its to-do set's to-do lists with their pending and
// completed to-dos. The flat routes (/card_tables/2.json) are the ones bc3-api
// documents as canonical; the project-scoped /buckets/1/... ones are legacy.
//
// Paging: Basecamp sends the next page in a Link header, which `request` does
// not hand back (it resolves to the JSON body only). Every collection also
// answers ?page=N, so pages are read N = 1, 2, ... until an empty one, at most
// MAX_PAGES of them.

import { matchesBasecampStepCounts } from '../basecampApiFormat.js';
import { distinctTaskListTitles } from '../taskListTitles.js';
import { assigneeEmailSnapshots } from '../notionSyncMembers.js';
import { isCalendarDate } from '../listSyncIssueDueDates.js';

const HOST = 'https://3.basecampapi.com';
const USER_AGENT = 'WeKan (https://wekan.fi)';
export const MAX_PAGES = 200;
export const MAX_PROJECTS = 5000;
export const MAX_CARD_TABLES = 20;
export const MAX_LISTS = 200;
export const MAX_ITEMS = 20000;
export const MAX_COMMENTS = 20000;

function base(credentials) {
  const account = credentials && typeof credentials.account === 'string' ? credentials.account.trim() : '';
  if (!/^\d{1,20}$/.test(account)) throw new Error('The Basecamp account id is the number in the Basecamp address');
  return `${HOST}/${account}`;
}

function headers(credentials) {
  const token = credentials && typeof credentials.token === 'string' ? credentials.token.trim() : '';
  if (!token) throw new Error('A Basecamp access token is required');
  return { Authorization: `Bearer ${token}`, Accept: 'application/json', 'User-Agent': USER_AGENT };
}

const idOf = value => {
  const id = typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? String(value) : typeof value === 'string' ? value.trim() : '';
  return /^\d{1,20}$/.test(id) ? id : '';
};

const get = (url, credentials, request) => request(url, { method: 'GET', headers: headers(credentials) });

// Every item of a paged collection: ?page=1, 2, ... until an empty page.
async function paged(url, credentials, request, limit, what) {
  const items = [];
  const join = url.includes('?') ? '&' : '?';
  for (let page = 1; ; page += 1) {
    if (page > MAX_PAGES) throw new Error(`Basecamp returned too many pages of ${what}`);
    const answer = await get(`${url}${join}page=${page}`, credentials, request);
    if (!Array.isArray(answer)) throw new Error(`Basecamp returned an unexpected answer for ${what}`);
    if (!answer.length) return items;
    items.push(...answer);
    if (items.length > limit) throw new Error(`Basecamp has more than ${limit} ${what} to import`);
  }
}

// A URL Basecamp handed back (comments_url) is only followed below the
// account's own API address, so the token is never sent anywhere else.
function ownUrl(value, root) {
  if (typeof value !== 'string') return '';
  let parsed;
  try { parsed = new URL(value); } catch (error) { return ''; }
  if (parsed.origin !== HOST || parsed.username || parsed.password) return '';
  return parsed.pathname.startsWith(`${new URL(root).pathname}/`) ? `${parsed.origin}${parsed.pathname}` : '';
}

export async function list(credentials, request) {
  const root = base(credentials);
  const projects = await paged(`${root}/projects.json`, credentials, request, MAX_PROJECTS, 'projects');
  return projects
    .filter(project => project && idOf(project.id))
    .map(project => ({ id: idOf(project.id), name: typeof project.name === 'string' && project.name.trim() ? project.name.trim() : idOf(project.id) }));
}

function basecampSyncTarget(id) {
  const [project, part, list, extra] = String(id).split('/');
  const projectId = idOf(project);
  const columnId = part !== undefined && list === undefined ? idOf(part) : '';
  const todoListId = part === 'todos' ? idOf(list) : '';
  if (!projectId || extra !== undefined || (part !== undefined && !columnId && !todoListId)) {
    throw new Error('Choose a Basecamp project, project/column, or project/todos/list.');
  }
  return { projectId, columnId, todoListId };
}

async function readProjectTools(root, projectId, credentials, request, forSync) {
  const project = await get(`${root}/projects/${projectId}.json`, credentials, request);
  if (!project || typeof project !== 'object' || Array.isArray(project)) throw new Error('Basecamp returned an unexpected project');
  if (idOf(project.id) !== projectId || !Array.isArray(project.dock)) {
    throw new Error('Basecamp did not confirm the project and its tools.');
  }
  const enabled = (Array.isArray(project.dock) ? project.dock : []).filter(tool => tool && tool.enabled !== false);
  if (forSync && enabled.some(tool => ['kanban_board', 'todoset'].includes(tool.name) && !idOf(tool.id))) {
    throw new Error('Basecamp returned a project tool without an ID.');
  }
  const dock = enabled.filter(tool => idOf(tool.id));
  const tools = name => {
    const matches = dock.filter(tool => tool.name === name);
    if (forSync && matches.length > MAX_CARD_TABLES) throw new Error('Basecamp project has too many tools to Sync.');
    return matches.slice(0, MAX_CARD_TABLES);
  };
  return { project, tools };
}

async function readCardTable(root, tool, credentials, request, forSync) {
  const table = await get(`${root}/card_tables/${idOf(tool.id)}.json`, credentials, request);
  if (idOf(table?.id) !== idOf(tool.id) || !Array.isArray(table.lists) ||
      (forSync && (table.lists.length > MAX_LISTS || table.lists.some(column => !idOf(column?.id))))) {
    throw new Error('Basecamp did not return a complete card table.');
  }
  return table;
}

export async function listSyncProjectTargets(credentials, projectId, request) {
  if (!idOf(projectId)) throw new Error('Choose a Basecamp project.');
  const root = base(credentials);
  const { tools } = await readProjectTools(root, projectId, credentials, request, true);
  const choices = new Map();
  const add = (id, name) => {
    if (choices.has(id)) throw new Error('Basecamp returned a repeated column or to-do list.');
    choices.set(id, name);
  };
  for (const tool of tools('kanban_board')) {
    const table = await readCardTable(root, tool, credentials, request, true);
    for (const column of table.lists) {
      add(projectId + '/' + idOf(column.id), (table.title || tool.title || 'Card table') + ' / ' + (column.title || column.id));
    }
  }
  for (const tool of tools('todoset')) {
    const lists = await paged(`${root}/todosets/${idOf(tool.id)}/todolists.json`, credentials, request, MAX_LISTS, 'to-do lists');
    for (const list of lists) {
      const id = idOf(list?.id);
      if (!id) throw new Error('Basecamp returned a to-do list without an ID.');
      add(projectId + '/todos/' + id, (tool.title || 'To-dos') + ' / ' + (list.title || list.name || id));
    }
  }
  return [...distinctTaskListTitles(choices)].map(([id, name]) => ({ id, name }));
}

async function fetchProject(credentials, id, request, forSync, fields, { columnId, todoListId } = {}) {
  const root = base(credentials);
  const projectId = idOf(id);
  if (!projectId) throw new Error('Choose a Basecamp project to import');
  const { project, tools } = await readProjectTools(root, projectId, credentials, request, forSync);
  const budget = { items: 0, comments: 0 };
  const outsideList = (item, listId, requireMembership) =>
    ((requireMembership || item?.parent != null) && idOf(item?.parent?.id) !== listId) ||
    ((requireMembership || item?.bucket != null) && idOf(item?.bucket?.id) !== projectId);


  const commentsUrl = recording => {
    const id = idOf(recording.id);
    const url = ownUrl(recording.comments_url, root);
    return id && [
      `${root}/recordings/${id}/comments.json`,
      `${root}/buckets/${projectId}/recordings/${id}/comments.json`,
    ].includes(url) ? url : undefined;
  };

  // Comments of a recording, only when it says it has some.
  const commentsOf = async (recording) => {
    const count = Number(recording.comments_count ?? recording.comment_count) || 0;
    if (count <= 0) return { comments: [] };
    const url = commentsUrl(recording);
    if (!url) return { comments: [], commentsUnavailable: true };
    try {
      const comments = await paged(url, credentials, request, MAX_COMMENTS - budget.comments, 'comments');
      budget.comments += comments.length;
      const seen = new Set();
      const unique = comments.filter(comment => {
        const id = idOf(comment?.id);
        if (!id) return true;
        if (seen.has(id)) return false;
        seen.add(id);
        return true;
      });
      const complete = comments.length === count && unique.length === comments.length;
      return { comments: unique, ...(complete ? {} : { commentsUnavailable: true }) };
    } catch (error) {
      if (![403, 404, 410].includes(error.status)) throw error;
      return { comments: [], commentsUnavailable: true };
    }
  };
  const includeSyncComments = forSync && fields?.includes('comments');
  const includeSyncAttachments = forSync && fields?.includes('attachments');
  const includeSteps = fields?.includes('checklists') || (!forSync && !fields?.length);
  const syncCommentsOf = async recording => {
    const count = recording.comments_count ?? recording.comment_count;
    if (count === 0 && recording.comments_url == null) return [];
    const url = commentsUrl(recording);
    if (!Number.isSafeInteger(count) || count < 0 || !url) return undefined;
    if (count === 0) return [];
    try {
      const comments = await paged(url, credentials, request, MAX_COMMENTS - budget.comments, 'comments');
      budget.comments += comments.length;
      const ids = comments.map(comment => idOf(comment?.id));
      return comments.length === count && ids.every(Boolean) && new Set(ids).size === ids.length ? comments : undefined;
    } catch (error) {
      if (![403, 404, 410].includes(error.status)) throw error;
      return undefined;
    }
  };
  let fetchedSteps = 0;
  const withSteps = async card => {
    const count = card.subtasks_count;
    if (!Number.isSafeInteger(count) || count < 0 ||
        (Array.isArray(card.steps) && matchesBasecampStepCounts(card, card.steps))) return card;
    if (count === 0 && card.steps === undefined) return { ...card, steps: [] };
    const id = idOf(card.id);
    const url = ownUrl(card.subtasks_url, root);
    if (!id || url !== `${root}/recordings/${id}/subtasks.json`) return card;
    try {
      const steps = await paged(url, credentials, request, MAX_ITEMS - fetchedSteps, 'checklist steps');
      fetchedSteps += steps.length;
      const ids = steps.map(step => idOf(step?.id));
      if (!matchesBasecampStepCounts(card, steps) || !ids.every(Boolean) || new Set(ids).size !== count ||
          steps.some(step => !step || step.type !== 'Kanban::Step' ||
            idOf(step.parent?.id) !== id || idOf(step.bucket?.id) !== projectId)) return card;
      return { ...card, steps };
    } catch (error) {
      if (![403, 404, 410].includes(error.status)) throw error;
      return card;
    }
  };

  const seen = new Set();
  const readRecordings = async items => {
    budget.items += items.length;
    if (budget.items > MAX_ITEMS) throw new Error(`Basecamp has more than ${MAX_ITEMS} cards and to-dos to import`);
    const out = [];
    for (const item of items) {
      const itemId = idOf(item?.id);
      if ((forSync && !itemId) || seen.has(itemId)) {
        throw new Error('Basecamp returned a missing or repeated card or to-do ID.');
      }
      if (itemId) seen.add(itemId);
      if (!item || typeof item !== 'object') continue;
      const row = { ...item, ...(forSync ? { comments: [] } : await commentsOf(item)) };
      if (includeSyncComments || includeSyncAttachments) {
        const comments = await syncCommentsOf(item);
        if (comments) row.syncComments = comments;
        else if (item.comments_url != null || item.comments_count != null || item.comment_count != null) {
          row.syncCommentsUnavailable = true;
        }
      }
      out.push(includeSteps ? await withSteps(row) : row);
    }
    return out;
  };

  const cardTables = [];
  let columnFound = false;
  for (const tool of todoListId ? [] : tools('kanban_board')) {
    const table = await readCardTable(root, tool, credentials, request, forSync);
    const lists = [];
    for (const column of (table && Array.isArray(table.lists) ? table.lists : []).slice(0, MAX_LISTS)) {
      const listId = column && idOf(column.id);
      if (!listId || (columnId && listId !== columnId)) continue;
      if (columnId) {
        if (columnFound) throw new Error('Basecamp returned a repeated card-table column.');
        columnFound = true;
      }
      const cards = await paged(`${root}/card_tables/lists/${listId}/cards.json`, credentials, request, MAX_ITEMS - budget.items, 'cards');
      if (cards.some(card => outsideList(card, listId, Boolean(columnId)))) {
        throw new Error('Basecamp returned a card outside the selected column.');
      }
      lists.push({ id: listId, title: column.title, type: column.type, color: column.color,
        cards: await readRecordings(cards) });
    }
    if (!columnId || lists.length) cardTables.push({ id: idOf(tool.id), title: (table && table.title) || tool.title, lists });
  }

  if (columnId && !columnFound) throw new Error('Basecamp did not return the selected card-table column.');
  const todolists = [];
  for (const tool of columnId ? [] : tools('todoset')) {
    const lists = await paged(`${root}/todosets/${idOf(tool.id)}/todolists.json`, credentials, request, MAX_LISTS, 'to-do lists');
    for (const todolist of lists) {
      const listId = todolist && idOf(todolist.id);
      if (forSync && !listId) throw new Error('Basecamp returned a to-do list without an ID.');
      if (!listId || (todoListId && listId !== todoListId)) continue;
      if (todoListId && todolists.length) throw new Error('Basecamp returned a repeated to-do list.');
      const pending = await paged(`${root}/todolists/${listId}/todos.json`, credentials, request, MAX_ITEMS - budget.items, 'to-dos');
      const done = await paged(`${root}/todolists/${listId}/todos.json?completed=true`, credentials, request, MAX_ITEMS - budget.items - pending.length, 'to-dos');
      const todos = [...pending, ...done];
      if (todos.some(todo => outsideList(todo, listId, Boolean(todoListId)))) {
        throw new Error('Basecamp returned a to-do outside the selected list.');
      }
      todolists.push({ id: listId, title: todolist.title || todolist.name, description: todolist.description,
        todos: await readRecordings(todos) });
    }
  }

  if (todoListId && !todolists.length) throw new Error('Basecamp did not return the selected to-do list.');

  return {
    basecamp: true,
    ...(forSync ? { basecampSync: true } : {}),
    ...(includeSyncComments ? { syncBasecampComments: true } : {}),
    ...(includeSyncAttachments ? { syncBasecampAttachments: true, basecampAccount: root.split('/').pop() } : {}),
    ...(forSync && fields?.includes('checklists') ? { syncCardSteps: true } : {}),
    project: { id: projectId, name: project.name, description: project.description, created_at: project.created_at },
    cardTables,
    todolists,
  };
}

export function fetch(credentials, id, request, fields) {
  return fetchProject(credentials, id, request, false, fields);
}

export async function fetchForSync(credentials, id, request, fields) {
  const target = basecampSyncTarget(id);
  const data = await fetchProject(credentials, target.projectId, request, true, fields, target);
  if (fields?.includes('basecampPeople')) {
    const items = [
      ...data.cardTables.flatMap(table => table.lists.flatMap(list => list.cards)),
      ...data.todolists.flatMap(list => list.todos),
    ];
    const assignments = items.map(item => ({ id: String(item.id), assignees: item.assignees }));
    data.memberSnapshots = assigneeEmailSnapshots(assignments, 'id', item => {
      if (!Array.isArray(item.assignees)) return undefined;
      // Basecamp redacts addresses for credentials without permission to see them.
      return item.assignees.map(person => ({
        email: idOf(person?.id) && typeof person.email_address === 'string' &&
          !person.email_address.includes('•') ? person.email_address : undefined,
      }));
    });
  }
  return data;
}

function confirmsRecording(row, id, projectId, type) {
  return idOf(row?.id) === id && idOf(row?.bucket?.id) === projectId && row?.type === type &&
    (row.status === undefined || row.status === 'active');
}

export async function writeCardFields(credentials, project, card, before, changes, request, stillCurrent) {
  const { projectId, columnId, todoListId } = basecampSyncTarget(project);
  const cardId = idOf(card);
  if (todoListId || !projectId || !cardId) throw new Error('Invalid Basecamp card identity.');
  const url = `${base(credentials)}/card_tables/cards/${cardId}.json`;
  const current = await get(url, credentials, request);
  if (!confirmsRecording(current, cardId, projectId, 'Kanban::Card')) {
    throw new Error('Basecamp did not confirm an active card in the configured project.');
  }
  if (columnId && idOf(current.parent?.id) !== columnId) return false;
  const body = {};
  if (typeof changes.title === 'string' && changes.title.trim() && typeof current.title === 'string' &&
      current.title.trim() === before.title) body.title = changes.title.trim();
  const due = current.due_on === null ? '' : isCalendarDate(current.due_on) ? current.due_on : undefined;
  if (due !== undefined && due === before.dueDate && (changes.dueDate === '' || isCalendarDate(changes.dueDate))) {
    body.due_on = changes.dueDate || null;
  }
  if (!Object.keys(body).length || (stillCurrent && !await stillCurrent())) return false;
  const saved = await request(url, { method: 'PUT', headers: headers(credentials), body });
  if (!confirmsRecording(saved, cardId, projectId, 'Kanban::Card') ||
      (columnId && idOf(saved.parent?.id) !== columnId) ||
      Object.entries(body).some(([field, value]) => saved[field] !== value)) {
    throw new Error('Basecamp did not confirm the requested card update.');
  }
  return true;
}

export async function writeTodoCompletion(credentials, project, todo, before, completed, request, stillCurrent) {
  const { projectId, columnId, todoListId } = basecampSyncTarget(project);
  const todoId = idOf(todo);
  if (columnId || !projectId || !todoId || typeof before !== 'boolean' || typeof completed !== 'boolean' || before === completed) {
    throw new Error('Invalid Basecamp to-do completion change.');
  }
  const url = `${base(credentials)}/todos/${todoId}`;
  const read = async () => {
    const row = await get(url + '.json', credentials, request);
    if (!confirmsRecording(row, todoId, projectId, 'Todo') || typeof row.completed !== 'boolean') {
      throw new Error('Basecamp did not confirm an active to-do in the configured project.');
    }
    return todoListId && idOf(row.parent?.id) !== todoListId ? undefined : row.completed;
  };
  if (await read() !== before || (stillCurrent && !await stillCurrent())) return false;
  await request(url + '/completion.json', { method: completed ? 'POST' : 'DELETE', headers: headers(credentials) });
  if (await read() !== completed) throw new Error('Basecamp did not confirm the requested to-do completion.');
  return true;
}
