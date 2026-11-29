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

export async function fetch(credentials, id, request) {
  if (!listId(id)) throw new Error('Invalid ClickUp list ID');
  const list = await get(credentials, request, `list/${id}`);
  if (String(list?.id) !== String(id) || typeof list.name !== 'string') throw new Error('ClickUp did not return the selected list');
  const tasks = [];
  const seen = new Set();
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const result = await get(credentials, request, `list/${id}/task`, {
      page, order_by: 'id', include_closed: 'true', subtasks: 'true',
      include_timl: 'true', include_markdown_description: 'true',
    });
    if (!Array.isArray(result?.tasks) || result.tasks.length > 100) throw new Error('Invalid ClickUp task page');
    for (const task of result.tasks) {
      if (typeof task?.id !== 'string' || !task.id || seen.has(task.id) || typeof task.name !== 'string' || !task.name.trim()) {
        throw new Error('Invalid or repeated ClickUp task');
      }
      seen.add(task.id);
      tasks.push(task);
    }
    if (result.last_page === true || (result.last_page !== false && result.tasks.length < 100)) return { list, tasks };
    if (!result.tasks.length) throw new Error('ClickUp pagination did not finish');
  }
  throw new Error('ClickUp pagination limit exceeded');
}
