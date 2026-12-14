import { distinctTaskListTitles } from '../taskListTitles.js';
const API = 'https://api.clickup.com/api/v2';
const MAX_PAGES = 200;
const listId = value => /^\d{1,32}$/.test(String(value ?? ''));

function get({ token }, request, path, query = {}) {
  return request(`${API}/${path}?${new URLSearchParams(query)}`, {
    headers: { Authorization: token.startsWith('pk_') ? token : `Bearer ${token}` },
  });
}

async function collection(credentials, request, path, key) {
  const result = await get(credentials, request, path, { archived: 'false' });
  if (!Array.isArray(result?.[key]) || result[key].some(row => !listId(row?.id))) {
    throw new Error('Invalid ClickUp collection');
  }
  return result[key];
}

export async function list(credentials, request) {
  const lists = new Map();
  const read = (path, key) => collection(credentials, request, path, key);
  const add = (items, prefix) => {
    for (const item of items) lists.set(String(item.id), { id: String(item.id), name: [...prefix, item.name].join(' / ') });
  };
  for (const team of await read('team', 'teams')) {
    for (const space of await read(`team/${team.id}/space`, 'spaces')) {
      const prefix = [team.name, space.name];
      add(await read(`space/${space.id}/list`, 'lists'), prefix);
      for (const folder of await read(`space/${space.id}/folder`, 'folders')) {
        add(await read(`folder/${folder.id}/list`, 'lists'), [...prefix, folder.name]);
      }
    }
  }
  return [...lists.values()];
}

async function readComments(credentials, request, taskId) {
  const comments = [];
  const seen = new Set();
  let cursor = {};
  const add = (comment, parent) => {
    const id = String(comment?.id ?? '');
    if (!listId(id) || seen.has(id)) throw new Error('Invalid or repeated ClickUp comment ID');
    seen.add(id);
    comments.push({ ...comment, ...(parent ? { parent } : {}) });
  };
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const result = await get(credentials, request, `task/${encodeURIComponent(taskId)}/comment`, cursor);
    if (!Array.isArray(result?.comments)) throw new Error('Invalid ClickUp comment page');
    for (const comment of result.comments) {
      add(comment);
      if (Number(comment.reply_count ?? comment.threaded_replies) > 0) {
        const thread = await get(credentials, request, `comment/${comment.id}/reply`);
        if (!Array.isArray(thread?.comments)) throw new Error('Invalid ClickUp comment thread');
        for (const reply of thread.comments) add(reply, String(comment.id));
      }
    }
    if (result.comments.length < 25) return comments;
    const last = result.comments.at(-1);
    if (!listId(last.date)) throw new Error('Invalid ClickUp comment cursor');
    cursor = { start: last.date, start_id: last.id };
  }
  throw new Error('ClickUp comment pagination limit exceeded');
}

async function readTaskDetails(credentials, request, tasks, { comments, attachments }) {
  const concurrency = 6;
  for (let offset = 0; offset < tasks.length; offset += concurrency) {
    await Promise.all(tasks.slice(offset, offset + concurrency).map(async task => {
      if (comments) task.comments = await readComments(credentials, request, task.id);
      if (attachments) {
        const detail = await get(credentials, request, `task/${encodeURIComponent(task.id)}`);
        if (detail?.id !== task.id || (detail.attachments !== undefined && !Array.isArray(detail.attachments))) {
          throw new Error('ClickUp did not return attachments for the selected task');
        }
        task.attachments = detail.attachments || [];
      }
    }));
  }
}

const statusIdOf = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);

async function readList(credentials, id, request) {
  if (!listId(id)) throw new Error('Invalid ClickUp list ID');
  const list = await get(credentials, request, `list/${id}`);
  if (String(list?.id) !== String(id) || typeof list.name !== 'string') throw new Error('ClickUp did not return the selected list');
  return list;
}

function statusChoices(list) {
  const statuses = list.statuses;
  if (!Array.isArray(statuses) || statuses.length > 1000) throw new Error('ClickUp returned an invalid status catalog');
  const choices = new Map();
  for (const status of statuses) {
    if (!statusIdOf(status?.id) || typeof status.status !== 'string' || !status.status.trim() || choices.has(status.id)) {
      throw new Error('ClickUp returned an invalid or repeated status');
    }
    choices.set(status.id, status.status.trim());
  }
  return choices;
}

export async function listSyncClickUpStatuses(credentials, id, request) {
  const list = await readList(credentials, id, request);
  return [...distinctTaskListTitles(statusChoices(list))].map(([statusId, name]) => ({ id: id + '/' + statusId, name }));
}

export async function fetch(credentials, id, request, fields) {
  return fetchList(credentials, id, request, fields);
}

async function fetchList(credentials, id, request, fields, statusId) {
  const list = await readList(credentials, id, request);
  if (statusId && !statusChoices(list).has(statusId)) throw new Error('ClickUp did not confirm the selected status');
  const tasks = [];
  const seen = new Set();
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const result = await get(credentials, request, `list/${id}/task`, {
      page, order_by: 'id', include_closed: 'true', subtasks: 'true',
      // Status mappings use the home list's workflow. Whole-list reads
      // still include tasks shared from other home lists.
      include_timl: statusId ? 'false' : 'true', include_markdown_description: 'true',
    });
    if (!Array.isArray(result?.tasks) || result.tasks.length > 100) throw new Error('Invalid ClickUp task page');
    for (const task of result.tasks) {
      if (typeof task?.id !== 'string' || !task.id || seen.has(task.id) || typeof task.name !== 'string' || !task.name.trim()) {
        throw new Error('Invalid or repeated ClickUp task');
      }
      seen.add(task.id);
      const homeList = task.list?.id;
      if (!statusId || (task.status?.id === statusId &&
          (homeList == null || String(homeList) === id))) tasks.push(task);
    }
    if (result.last_page === true || (result.last_page !== false && result.tasks.length < 100)) {
      const comments = !fields?.length || fields.includes('comments');
      const attachments = !fields?.length || fields.includes('attachments');
      if (comments || attachments) await readTaskDetails(credentials, request, tasks, { comments, attachments });
      return { list, tasks };
    }
    if (!result.tasks.length) throw new Error('ClickUp pagination did not finish');
  }
  throw new Error('ClickUp pagination limit exceeded');
}

export async function fetchForSync(credentials, target, request) {
  const [id, statusId, extra] = String(target || '').split('/');
  if (extra !== undefined || (statusId !== undefined && !statusIdOf(statusId))) {
    throw new Error('Choose a ClickUp list or list/status');
  }
  return fetchList(credentials, id, request, ['title', 'description'], statusId);
}
