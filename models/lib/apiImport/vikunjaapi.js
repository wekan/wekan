import { createHash } from 'node:crypto';
import { MAX_VIKUNJA_TASKS, vikunjaDate, vikunjaHtml, vikunjaHtmlToText } from '../vikunjaFormat.js';

const MAX_PAGES = 1000;
const PAGE_SIZE = 100;
const MAX_COMMENT_TASKS = 5000;
const MAX_COMMENTS = 20000;
const viewKinds = new Set(['list', 'table', 'gantt']);
const idOf = value => {
  const id = typeof value === 'number' && Number.isSafeInteger(value) ? String(value) : value;
  return typeof id === 'string' && /^[1-9]\d{0,14}$/.test(id) ? id : undefined;
};

function client({ url, token }, request, version = 'v1') {
  const root = new URL(url);
  if (!['http:', 'https:'].includes(root.protocol) || root.username || root.password || root.search || root.hash ||
      typeof token !== 'string' || !token.trim()) throw new Error('Provide a Vikunja instance URL and API token.');
  const base = root.href.replace(/\/+$/, '') + '/api/' + version;
  const headers = { Authorization: 'Bearer ' + token.trim(), Accept: 'application/json' };
  return (path, options = {}) => request(base + path, { method: 'GET', headers, ...options });
}

async function collection(get, path, limit, identify) {
  const rows = [];
  const seen = new Set();
  let totalPages;
  const separator = path.includes('?') ? '&' : '?';
  for (let page = 1; page <= MAX_PAGES; page++) {
    const result = await get(`${path}${separator}page=${page}&per_page=${PAGE_SIZE}`, { pagination: true });
    const items = result?.data;
    const pages = result?.totalPages;
    // Vikunja 2.9 appends virtual projects (e.g. -2 My Open Tasks)
    // without counting them in X-Pagination-Result-Count.
    const extra = path === '/projects' && Array.isArray(items)
      ? items.filter(item => Number.isSafeInteger(item?.id) && item.id < 0).length : 0;
    if (!Array.isArray(items) || !Number.isSafeInteger(pages) || pages < 0 || pages > MAX_PAGES ||
        (totalPages !== undefined && pages !== totalPages) || (result.resultCount !== items.length && result.resultCount !== items.length - extra) ||
        (items.length - extra ? page > pages : pages > 1 || page > 1)) {
      throw new Error('Vikunja returned an incomplete or invalid collection.');
    }
    totalPages = pages;
    for (const item of items) {
      // The same virtual rows appear again on every page. Only real
      // projects count toward the limit and the duplicate-ID check.
      if (extra && Number.isSafeInteger(item?.id) && item.id < 0) continue;
      const key = identify(item);
      if (!key || seen.has(key)) throw new Error('Vikunja returned a missing, repeated or out-of-scope item.');
      seen.add(key);
      rows.push(item);
    }
    if (rows.length > limit) throw new Error('Vikunja returned too many items.');
    if (page >= totalPages) return rows;
  }
  throw new Error('Vikunja pagination did not finish.');
}

export async function list(credentials, request) {
  const projects = await collection(client(credentials, request), '/projects', 5000,
    project => idOf(project?.id));
  return projects.filter(project => idOf(project.id) && project.is_archived !== true)
    .map(project => ({ id: String(project.id), name: project.title || String(project.id) }));
}

function syncTarget(value) {
  const [projectId, viewId, bucketId, extra] = String(value || '').split('/');
  if (!idOf(projectId) || extra !== undefined ||
      (viewId !== undefined && (!idOf(viewId) || (!idOf(bucketId) && !/^rule-[a-f0-9]{64}$/.test(bucketId))))) {
    throw new Error('Choose a Vikunja project or project/view/bucket.');
  }
  return { projectId, viewId, bucketId };
}

async function readProject(get, projectId) {
  const project = await get(`/projects/${projectId}`);
  if (idOf(project?.id) !== projectId || project.is_archived === true || typeof project.title !== 'string') {
    throw new Error('Vikunja did not confirm the selected active project.');
  }
  return project;
}

function kanbanViews(project, mode) {
  return (Array.isArray(project.views) ? project.views : []).filter(view => idOf(view?.id) &&
    idOf(view.project_id) === idOf(project.id) && view.view_kind === 'kanban' && view.bucket_configuration_mode === mode);
}

async function readBuckets(get, projectId, viewId) {
  const buckets = await get(`/projects/${projectId}/views/${viewId}/buckets`);
  if (!Array.isArray(buckets) || buckets.length > MAX_VIKUNJA_TASKS ||
      buckets.some(bucket => !idOf(bucket?.id) || idOf(bucket.project_view_id) !== viewId ||
        typeof bucket.title !== 'string' || !bucket.title.trim()) ||
      new Set(buckets.map(bucket => idOf(bucket.id))).size !== buckets.length) {
    throw new Error('Vikunja returned an invalid Kanban bucket list.');
  }
  return buckets;
}

function filterRules(view) {
  if (!Array.isArray(view.bucket_configuration)) throw new Error('Vikunja returned invalid bucket rules.');
  const rules = view.bucket_configuration.map(rule => {
    if (typeof rule?.title !== 'string' || typeof rule.filter?.filter !== 'string' ||
        (rule.filter.s != null && typeof rule.filter.s !== 'string')) {
      throw new Error('Vikunja returned an invalid bucket rule.');
    }
    const filter = rule.filter.filter;
    const search = rule.filter.s || '';
    // A rename or reorder preserves identity. An edited query requires remapping.
    const id = 'rule-' + createHash('sha256').update(JSON.stringify([filter, search])).digest('hex');
    return { id, title: rule.title, filter, search };
  });
  const counts = new Map();
  for (const rule of rules) counts.set(rule.id, (counts.get(rule.id) || 0) + 1);
  return rules.filter(rule => counts.get(rule.id) === 1);
}

async function resolveFilterBucket(get, projectId, viewId, bucketId) {
  const project = await readProject(get, projectId);
  const view = kanbanViews(project, 'filter').find(item => idOf(item.id) === viewId);
  const rule = view && filterRules(view).find(item => item.id === bucketId);
  if (!rule) throw new Error('Vikunja bucket rule is missing or ambiguous. Select the bucket again.');
  const viewFilter = view.filter?.filter || '';
  const search = rule.search || view.filter?.s || '';
  const includeNulls = view.filter?.filter_include_nulls === true;
  return { project, rule, viewFilter, search, includeNulls };
}

async function confirmFilterBucket(get, projectId, viewId, target) {
  const current = await resolveFilterBucket(get, projectId, viewId, target.rule.id);
  if (current.viewFilter !== target.viewFilter || current.search !== target.search ||
      current.includeNulls !== target.includeNulls) {
    throw new Error('Vikunja bucket scope changed during Sync. Run Sync again.');
  }
}

async function filterBucketTasks(get, projectId, { rule, viewFilter, search, includeNulls }, taskId) {
  const query = new URLSearchParams({ sort_by: 'id' });
  const conditions = [viewFilter, rule.filter].filter(Boolean).map(filter => '(' + filter + ')');
  if (taskId) conditions.push('id = ' + taskId);
  if (conditions.length) query.set('filter', conditions.join(' && '));
  if (search) query.set('q', search);
  if (includeNulls) query.set('filter_include_nulls', 'true');
  let total;
  let pageSize;
  const paged = async address => {
    const page = Number(new URLSearchParams(address.split('?')[1]).get('page'));
    const result = await get(address);
    if (!Array.isArray(result?.items) || !Number.isSafeInteger(result.total) || result.total < 0 ||
        result.total > MAX_VIKUNJA_TASKS || result.page !== page || !Number.isSafeInteger(result.per_page) ||
        result.per_page < 1 || result.per_page > PAGE_SIZE ||
        (total !== undefined && (total !== result.total || pageSize !== result.per_page)) ||
        result.total_pages !== Math.ceil(result.total / result.per_page) ||
        result.items.length !== Math.max(0, Math.min(result.per_page, result.total - (page - 1) * result.per_page))) {
      throw new Error('Vikunja returned incomplete filter bucket tasks.');
    }
    total = result.total;
    pageSize = result.per_page;
    return { data: result.items, totalPages: result.total_pages, resultCount: result.items.length };
  };
  return collection(paged, `/projects/${projectId}/tasks?${query}`, taskId ? 1 : MAX_VIKUNJA_TASKS, task =>
    idOf(task?.project_id) === projectId && typeof task.title === 'string' && task.title.trim() &&
      (!taskId || idOf(task.id) === taskId) ? idOf(task.id) : undefined);
}

export async function listSyncVikunjaBuckets(credentials, id, request) {
  const projectId = idOf(id);
  if (!projectId) throw new Error('Choose a Vikunja project.');
  const get = client(credentials, request);
  const project = await readProject(get, projectId);
  const choices = [];
  for (const view of kanbanViews(project, 'manual')) {
    const buckets = await readBuckets(get, projectId, String(view.id));
    for (const bucket of buckets) choices.push({
      id: projectId + '/' + view.id + '/' + bucket.id,
      name: (view.title || String(view.id)) + ' · ' + bucket.title.trim(),
    });
    if (choices.length > MAX_VIKUNJA_TASKS) throw new Error('Vikunja returned too many buckets.');
  }
  for (const view of kanbanViews(project, 'filter')) {
    for (const rule of filterRules(view)) {
      choices.push({ id: projectId + '/' + view.id + '/' + rule.id,
        name: (view.title || String(view.id)) + ' · ' + rule.title });
    }
    if (choices.length > MAX_VIKUNJA_TASKS) throw new Error('Vikunja returned too many buckets.');
  }
  return choices;
}

function inBucket(task, viewId, bucketId) {
  if (!Array.isArray(task?.buckets)) return false;
  const buckets = task.buckets.filter(bucket => idOf(bucket?.project_view_id) === viewId);
  return buckets.length === 1 && idOf(buckets[0].id) === bucketId;
}

async function fetchProject(get, id, viewId, bucketId, importLayout = false) {
  const projectId = idOf(id);
  if (!projectId) throw new Error('Choose a Vikunja project.');
  const project = await readProject(get, projectId);
  const view = bucketId
    ? kanbanViews(project, 'manual').find(item => idOf(item.id) === viewId)
    : Array.isArray(project.views) && project.views.find(item => idOf(item?.id) &&
      idOf(item.project_id) === projectId && viewKinds.has(item.view_kind) &&
      (item.filter == null || item.filter.filter === ''));
  if (!view) throw new Error(bucketId ? 'Vikunja did not confirm the selected manual Kanban view.'
    : 'The Vikunja project needs an unfiltered List, Table or Gantt view.');
  if (bucketId && !(await readBuckets(get, projectId, viewId)).some(bucket => idOf(bucket.id) === bucketId)) {
    throw new Error('Vikunja did not confirm the selected bucket.');
  }
  // Import still reads every task from the unfiltered flat view. A manual
  // Kanban view adds placement information without changing that scope.
  const manual = importLayout && kanbanViews(project, 'manual').find(item =>
    !item.filter?.filter && !item.filter?.s);
  const query = bucketId ? '?' + new URLSearchParams({ filter: 'bucket_id = ' + bucketId, expand: 'buckets' })
    : manual ? '?expand=buckets' : '';
  const readTasks = suffix => collection(get, `/projects/${projectId}/views/${view.id}/tasks${suffix}`, MAX_VIKUNJA_TASKS,
    task => idOf(task?.project_id) === projectId && typeof task.title === 'string' && task.title.trim() &&
      (!bucketId || inBucket(task, viewId, bucketId)) ? idOf(task.id) : undefined);
  let expanded = Boolean(manual);
  const tasks = await readTasks(query).catch(error => {
    // Older servers can reject optional expansion. Never relax a Sync filter.
    if (!expanded || ![400, 403, 422].includes(error?.status)) throw error;
    expanded = false;
    return readTasks('');
  });
  let layout;
  if (expanded) {
    const view = idOf(manual.id);
    try {
      const buckets = await readBuckets(get, projectId, view);
      layout = { view, buckets: buckets.map(({ id, title, position, limit }) => ({ id, title, position, limit })) };
    } catch (error) {
      if (![403, 404].includes(error?.status)) throw error;
    }
  }
  return { vikunjaApi: true, ...(layout ? { layout } : {}), ...(bucketId ? { syncManualBucket: true } : {}),
    project: { id: project.id, title: project.title },
    tasks: tasks.map(({ comments, ...task }) => task) };
}

async function readTaskComments(get, tasks) {
  if (tasks.length > MAX_COMMENT_TASKS) throw new Error('Vikunja returned too many tasks to read comments.');
  let count = 0;
  const concurrency = 6;
  for (let offset = 0; offset < tasks.length; offset += concurrency) {
    await Promise.all(tasks.slice(offset, offset + concurrency).map(async task => {
      let comments;
      try {
        comments = await collection(get, `/tasks/${idOf(task.id)}/comments`, MAX_COMMENTS,
          comment => typeof comment?.comment === 'string' ? idOf(comment.id) : undefined);
      } catch (error) {
        if (error?.status === 403 || error?.status === 404) return;
        throw error;
      }
      count += comments.length;
      if (count > MAX_COMMENTS) throw new Error('Vikunja returned too many comments.');
      task.comments = comments;
    }));
  }
}

export async function fetch(credentials, id, request, fields = []) {
  const get = client(credentials, request);
  const data = await fetchProject(get, id, undefined, undefined, true);
  if (!fields.length || fields.includes('comments')) await readTaskComments(get, data.tasks);
  return data;
}

export async function fetchForSync(credentials, target, request, fields = []) {
  const get = client(credentials, request);
  const { projectId, viewId, bucketId } = syncTarget(target);
  let data;
  if (bucketId?.startsWith('rule-')) {
    const target = await resolveFilterBucket(get, projectId, viewId, bucketId);
    const tasks = await filterBucketTasks(client(credentials, request, 'v2'), projectId, target);
    await confirmFilterBucket(get, projectId, viewId, target);
    data = { vikunjaApi: true, project: { id: target.project.id, title: target.project.title },
      tasks: tasks.map(({ comments, ...task }) => task) };
  } else {
    data = await fetchProject(get, projectId, viewId, bucketId);
  }
  if (fields.includes('labels') && data.tasks.some(task => task.labels !== null &&
      (!Array.isArray(task.labels) || task.labels.some(label => typeof label?.title !== 'string' || !label.title.trim())))) {
    throw new Error('Vikunja returned incomplete task labels.');
  }
  if (fields.includes('subtasks') || fields.includes('dependencies')) {
    if (data.tasks.some(task => {
      const relations = task.related_tasks;
      return !relations || typeof relations !== 'object' || Array.isArray(relations) ||
        Object.values(relations).some(rows => !Array.isArray(rows) || rows.some(item => !idOf(item?.id)));
    })) throw new Error('Vikunja returned incomplete task relations.');
    // Choose a stable owner for reciprocal relations regardless of view order.
    data.tasks = data.tasks.slice().sort((left, right) => Number(left.id) - Number(right.id))
      .map(({ position, kanban_position, ...task }) => task);
  }
  if (fields.includes('comments')) await readTaskComments(get, data.tasks);
  return data;
}

const dateFields = { startDate: 'start_date', dueDate: 'due_date' };
const taskFields = { title: 'title', description: 'description', ...dateFields, dueComplete: 'done' };
const zeroDate = '0001-01-01T00:00:00Z';

export function vikunjaCanWriteCompletion(task) {
  return typeof task?.done === 'boolean' && task.repeat_after === 0 && [0, 2].includes(task.repeat_mode);
}

export async function updateTask(credentials, target, previous, request, changes, assertCurrent) {
  const { projectId, viewId, bucketId } = syncTarget(target);
  const id = idOf(previous?.id);
  const filterBucket = bucketId?.startsWith('rule-');
  if (!id || idOf(previous.project_id) !== projectId || (bucketId && !filterBucket && !inBucket(previous, viewId, bucketId))) {
    throw new Error('Invalid Vikunja task or project ID.');
  }
  const fields = Object.keys(changes);
  if (!fields.length || fields.some(field => !Object.hasOwn(taskFields, field) ||
      !Object.hasOwn(previous, taskFields[field]) ||
      (field === 'title' ? typeof changes[field] !== 'string' || !changes[field].trim()
        : field === 'dueComplete' ? typeof changes[field] !== 'boolean' || !vikunjaCanWriteCompletion(previous)
          : field === 'description' ? typeof changes[field] !== 'string' || typeof previous.description !== 'string'
            : changes[field] !== '' && vikunjaDate(changes[field]) !== changes[field]))) {
    throw new Error('Invalid Vikunja task changes.');
  }
  const get = client(credentials, request, 'v2');
  const tests = [
    { op: 'test', path: '/id', value: previous.id },
    { op: 'test', path: '/project_id', value: previous.project_id },
    ...fields.map(field => ({ op: 'test', path: '/' + taskFields[field], value: previous[taskFields[field]] })),
    ...(fields.includes('dueComplete') ? ['repeat_after', 'repeat_mode']
      .map(field => ({ op: 'test', path: '/' + field, value: previous[field] })) : []),
  ];
  const values = { ...changes };
  if (fields.includes('description')) {
    values.description = vikunjaHtml(changes.description, vikunjaHtmlToText(previous.description).checklists);
  }
  const replacements = fields.map(field => ({
    op: 'replace', path: '/' + taskFields[field],
    value: Object.hasOwn(dateFields, field) && values[field] === '' ? zeroDate : values[field],
  }));
  if (filterBucket) {
    const read = client(credentials, request);
    const target = await resolveFilterBucket(read, projectId, viewId, bucketId);
    if (!(await filterBucketTasks(get, projectId, target, id)).length) {
      throw new Error('Vikunja task moved out of the selected bucket.');
    }
    await confirmFilterBucket(read, projectId, viewId, target);
  } else if (bucketId) {
    const current = await get(`/tasks/${id}?expand=buckets`);
    if (idOf(current?.id) !== id || idOf(current.project_id) !== projectId || !inBucket(current, viewId, bucketId)) {
      throw new Error('Vikunja task moved out of the selected bucket.');
    }
  }
  await assertCurrent();
  const task = await get(`/tasks/${id}`, { method: 'PATCH', jsonPatch: true, body: [...tests, ...replacements] });
  if (idOf(task?.id) !== id || idOf(task.project_id) !== idOf(projectId) ||
      fields.some(field => {
        const value = task[taskFields[field]];
        return !Object.hasOwn(dateFields, field) ? value !== values[field]
          : changes[field] === '' ? value !== null && value !== zeroDate : vikunjaDate(value) !== changes[field];
      })) {
    throw new Error('Vikunja did not confirm the task update.');
  }
  return task;
}
