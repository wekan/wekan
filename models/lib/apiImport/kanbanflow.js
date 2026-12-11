// KanbanFlow's API client for the API import (models/lib/apiImportServices.js).
// Plain Node, no Meteor: tests/kanbanflowApiImport.test.cjs drives it with a
// fake `request`, releases/live-tests/kanbanflow-import.mjs with plain fetch.
//
// A KanbanFlow API token belongs to ONE board (board menu -> Settings -> API &
// Webhooks), so list() returns that board and fetch() reads it. The token is
// sent as HTTP Basic auth, user "apiToken", never in a URL
// (https://kanbanflow.com/api).
//
// fetch() returns what models/lib/kanbanflowApiFormat.js reads:
//   { kanbanflow: true, board, tasks: [task with columnId/swimlaneId],
//     users: [{ _id, fullName, email }], comments: { [taskId]: [comment] } }

import { assigneeEmailSnapshots } from '../notionSyncMembers.js';

const API = 'https://kanbanflow.com/api/v1';
// Bounds, so one board cannot keep the server fetching for ever.
export const MAX_KANBANFLOW_FETCH_TASKS = 20000;
export const MAX_KANBANFLOW_COMMENT_TASKS = 5000;
const PAGE_SIZE = 100;
const MAX_PAGES_PER_CELL = Math.ceil(MAX_KANBANFLOW_FETCH_TASKS / PAGE_SIZE);
const COMMENT_CONCURRENCY = 4;

function headers(credentials) {
  const token = credentials && typeof credentials.token === 'string' ? credentials.token : '';
  if (!token) throw new Error('token is required');
  return {
    Authorization: `Basic ${Buffer.from(`apiToken:${token}`, 'utf8').toString('base64')}`,
    Accept: 'application/json',
  };
}

const get = (request, credentials, path) => request(`${API}${path}`, { method: 'GET', headers: headers(credentials) });

async function readBoard(credentials, request) {
  const board = await get(request, credentials, '/board');
  if (!board || typeof board !== 'object' || Array.isArray(board) || !Array.isArray(board.columns)) {
    throw new Error('KanbanFlow did not return a board');
  }
  return board;
}

export async function list(credentials, request) {
  const board = await readBoard(credentials, request);
  return [{ id: String(board._id || ''), name: String(board.name || 'KanbanFlow board') }];
}

export async function listSyncColumns(credentials, request) {
  const board = await readBoard(credentials, request);
  const validId = id => typeof id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(id);
  if (!validId(board._id)) throw new Error('KanbanFlow did not confirm the board.');
  const seen = new Set();
  return board.columns.map(column => {
    const id = column?.uniqueId;
    if (!validId(id) || seen.has(id)) throw new Error('Invalid KanbanFlow column.');
    seen.add(id);
    return { id: board._id + '/' + id, name: String(column.name || id) };
  });
}

// One answer of GET /tasks: an array of { columnId, swimlaneId?, tasks,
// tasksLimited, nextTaskId }, one per column (and swimlane).
const cellsOf = answer => (Array.isArray(answer) ? answer : answer && typeof answer === 'object' ? [answer] : []);

async function fetchBoard(credentials, id, request, people = false, columnId) {
  const board = await readBoard(credentials, request);
  if (id && board._id && String(id) !== String(board._id)) throw new Error('This token belongs to another KanbanFlow board');

  if ((people || columnId) && (typeof board._id !== 'string' || board._id !== id)) {
    throw new Error('KanbanFlow did not confirm the selected board.');
  }
  const columns = columnId ? board.columns.filter(column => column?.uniqueId === columnId) : board.columns;
  if (columnId && columns.length !== 1) throw new Error('KanbanFlow did not return the selected column.');

  const tasks = [];
  const seen = new Set();
  const add = (cell, task) => {
    if (columnId && (typeof task?._id !== 'string' || !task._id || (task.columnId && task.columnId !== columnId))) {
      throw new Error('KanbanFlow returned a task outside the selected column or without an ID.');
    }
    if (!task || typeof task !== 'object' || seen.has(task._id)) return;
    if (tasks.length >= MAX_KANBANFLOW_FETCH_TASKS) throw new Error(`KanbanFlow board has more than ${MAX_KANBANFLOW_FETCH_TASKS} tasks`);
    seen.add(task._id);
    tasks.push({ ...task, columnId: task.columnId || cell.columnId, swimlaneId: task.swimlaneId || cell.swimlaneId });
  };
  const answer = await get(request, credentials, '/tasks');
  if (columnId && (!answer || typeof answer !== 'object' ||
      cellsOf(answer).some(cell => typeof cell?.columnId !== 'string' || !Array.isArray(cell.tasks)))) {
    throw new Error('KanbanFlow returned an invalid task snapshot.');
  }
  for (const cell of cellsOf(answer)) {
    if (columnId && cell.columnId !== columnId) continue;
    (Array.isArray(cell.tasks) ? cell.tasks : []).forEach(task => add(cell, task));
    // A column with more tasks than one answer holds: page through it.
    let next = cell.tasksLimited ? cell.nextTaskId : null;
    const visited = new Set();
    if (columnId && cell.tasksLimited && !next) throw new Error('KanbanFlow pagination did not finish.');
    for (let page = 0; next && page < MAX_PAGES_PER_CELL; page += 1) {
      if (columnId && visited.has(next)) throw new Error('KanbanFlow pagination did not finish.');
      visited.add(next);
      const query = new URLSearchParams({ columnId: String(cell.columnId), startTaskId: String(next), limit: String(PAGE_SIZE) });
      if (cell.swimlaneId) query.set('swimlaneId', String(cell.swimlaneId));
      const more = cellsOf(await get(request, credentials, `/tasks?${query}`))
        .find(c => c?.columnId === cell.columnId && (!cell.swimlaneId || c.swimlaneId === cell.swimlaneId));
      if (columnId && (!Array.isArray(more?.tasks) || (more.tasksLimited && !more.nextTaskId))) {
        throw new Error('KanbanFlow returned an incomplete column page.');
      }
      if (!more) break;
      (Array.isArray(more.tasks) ? more.tasks : []).forEach(task => add(cell, task));
      if (columnId && more.tasksLimited && more.nextTaskId === next) throw new Error('KanbanFlow pagination did not finish.');
      next = more.tasksLimited && more.nextTaskId !== next ? more.nextTaskId : null;
    }
    if (columnId && next) throw new Error('KanbanFlow pagination did not finish.');
  }

  let users;
  try {
    users = await get(request, credentials, people ? '/members' : '/users');
  } catch (error) {
    if (!people || (error?.status !== 403 && error?.status !== 404)) throw error;
  }

  // Comments are one request per task: for the first MAX_KANBANFLOW_COMMENT_TASKS.
  const comments = {};
  const withComments = tasks.slice(0, MAX_KANBANFLOW_COMMENT_TASKS);
  let at = 0;
  const worker = async () => {
    while (at < withComments.length) {
      const task = withComments[at++];
      const answer = await get(request, credentials, `/tasks/${encodeURIComponent(task._id)}/comments`);
      if (Array.isArray(answer) && answer.length) comments[task._id] = answer;
    }
  };
  await Promise.all(Array.from({ length: COMMENT_CONCURRENCY }, worker));

  return {
    kanbanflow: true,
    board: columnId ? { ...board, columns } : board,
    tasks,
    users: Array.isArray(users) ? users : [],
    comments,
    ...(people ? { memberSnapshots: memberSnapshots(tasks, users) } : {}),
    ...(tasks.length > MAX_KANBANFLOW_COMMENT_TASKS ? { commentsLimited: MAX_KANBANFLOW_COMMENT_TASKS } : {}),
  };
}

function memberSnapshots(tasks, users) {
  const members = new Map();
  for (const member of Array.isArray(users) ? users : []) {
    if (typeof member?._id !== 'string' || !member._id) continue;
    // A repeated ID makes the contact ambiguous.
    members.set(member._id, members.has(member._id) ? undefined : { email: member.email });
  }
  return assigneeEmailSnapshots(tasks, '_id', task => {
    const { responsibleUserId, collaborators } = task;
    // The v1 task response omits both fields on unassigned tasks.
    const assigned = responsibleUserId == null || responsibleUserId === ''
      ? [] : [members.get(responsibleUserId)];
    if (Array.isArray(collaborators)) {
      assigned.push(...collaborators.map(person => members.get(person?.userId)));
    } else if (collaborators != null) {
      assigned.push(undefined);
    }
    return assigned;
  });
}

export function fetch(credentials, id, request) {
  return fetchBoard(credentials, id, request);
}

export function fetchForSync(credentials, id, request, fields) {
  const [boardId, columnId, extra] = String(id).split('/');
  if (extra !== undefined || (columnId !== undefined &&
      ![boardId, columnId].every(value => /^[A-Za-z0-9_-]{1,64}$/.test(value)))) {
    throw new Error('Choose a KanbanFlow board or board/column IDs.');
  }
  return fetchBoard(credentials, columnId ? boardId : id, request, fields?.includes('kanbanflowPeople'), columnId);
}
