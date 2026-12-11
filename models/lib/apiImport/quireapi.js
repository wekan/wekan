const API_ROOT = 'https://quire.io/api';
const PAGE_SIZE = 100;
const MAX_REQUESTS = 1000;
const MAX_TASKS = 20000;

const validOid = value => typeof value === 'string' && /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$/.test(value);
const validProjectId = value => typeof value === 'string' && value.length > 0 && value.length <= 256 &&
  value !== '-' && value !== '.' && value !== '..' && !/[\x00-\x1f\x7f/\\]/.test(value);
const validTaskId = value => Number.isSafeInteger(value) && value > 0;

function quireClient({ token }, request) {
  if (typeof token !== 'string' || !token.trim()) throw new Error('Enter a Quire access token');
  const headers = { Authorization: 'Bearer ' + token.trim(), Accept: 'application/json' };
  let requests = 0;
  return path => {
    if (++requests > MAX_REQUESTS) throw new Error('Quire request limit exceeded');
    return request(API_ROOT + path, { method: 'GET', headers });
  };
}

export async function list(credentials, request) {
  const projects = await quireClient(credentials, request)('/project/list');
  if (!Array.isArray(projects)) throw new Error('Invalid Quire project list');
  return projects.filter(project => validOid(project?.oid) && typeof project.name === 'string' && project.name.trim())
    .map(project => ({ id: project.oid, name: project.name.trim() }));
}

export async function fetch(credentials, projectOid, request, fields) {
  if (!validOid(projectOid)) throw new Error('Choose a Quire project');
  const get = quireClient(credentials, request);
  const project = await get('/project/' + encodeURIComponent(projectOid));
  if (project?.oid !== projectOid || !validProjectId(project.id)) throw new Error('Quire did not confirm the project');

  const taskPath = '/task/list/id/' + encodeURIComponent(project.id);
  const tasks = [];
  const taskOids = new Set();
  const taskIds = new Set();
  const parents = [null];
  const taskCountWarnings = [];
  for (const parent of parents) {
    const path = parent ? taskPath + '/' + parent.id : taskPath;
    const tokens = new Set();
    const firstTaskIndex = tasks.length;
    const query = new URLSearchParams({ limit: String(PAGE_SIZE) });
    while (true) {
      const page = await get(path + '?' + query);
      if (!Array.isArray(page) || page.length > PAGE_SIZE) throw new Error('Invalid Quire task page');
      for (const [index, task] of page.entries()) {
        if (!validOid(task?.oid) || !validTaskId(task.id) || taskOids.has(task.oid) || taskIds.has(task.id) ||
            typeof task.name !== 'string' || !task.name.trim() || !Number.isSafeInteger(task.childCount) || task.childCount < 0 ||
            (Object.hasOwn(task, 'cursor') && index !== page.length - 1)) {
          throw new Error('Invalid or repeated Quire task');
        }
        taskOids.add(task.oid);
        taskIds.add(task.id);
        const { cursor, ...item } = task;
        tasks.push({ ...item, parentOid: parent?.oid ?? null });
        if (tasks.length > MAX_TASKS) throw new Error('Quire task limit exceeded');
        if (item.childCount) parents.push(item);
      }
      const last = page.at(-1);
      if (!last || !Object.hasOwn(last, 'cursor')) break;
      const cursor = last.cursor;
      if (typeof cursor !== 'string' || !cursor.length || cursor.length > 2048 || tokens.has(cursor)) {
        throw new Error('Invalid or repeated Quire task cursor');
      }
      tokens.add(cursor);
      query.set('cursor', cursor);
    }
    const expected = parent ? parent.childCount : project.rootCount;
    if (Number.isSafeInteger(expected) && expected >= 0 && expected !== tasks.length - firstTaskIndex) {
      taskCountWarnings.push(parent ? '/tasks/' + parent.id + '/subtasks' : '/tasks');
    }
  }
  if (!fields?.length || fields.includes('comments')) {
    const commentPath = '/comment/list/id/' + encodeURIComponent(project.id);
    let commentCount = 0;
    for (const task of tasks) {
      const comments = await get(commentPath + '/' + task.id).catch(error => {
        if (![403, 404].includes(error.status)) throw error;
        return undefined;
      });
      if (comments === undefined) {
        task.commentsUnavailable = true;
        continue;
      }
      const ids = new Set();
      if (!Array.isArray(comments) || commentCount + comments.length > MAX_TASKS || comments.some(comment => {
        if (!validOid(comment?.oid) || ids.has(comment.oid) ||
            (comment.owner?.oid && comment.owner.oid !== task.oid)) return true;
        ids.add(comment.oid);
        return false;
      })) throw new Error('Invalid Quire task comments');
      commentCount += comments.length;
      task.comments = comments;
    }
  }
  return { quire: true, project, tasks, ...(taskCountWarnings.length ? { taskCountWarnings } : {}) };
}
