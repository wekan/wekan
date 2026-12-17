import { distinctTaskListTitles } from '../taskListTitles.js';
import syncMembers from '../notionSyncMembers.js';
import { GRAPH, graphAll, graphHeaders } from './graph.js';

const MAX_PAGES = 100;
const MAX_TASKS = 20000;
const MAX_DETAILS = 900;

export const validPlannerId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const validTitle = value => typeof value === 'string' && value.trim();

const plannerUserId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export function plannerAssigneeIds(assignments) {
  if (!assignments || typeof assignments !== 'object' || Array.isArray(assignments)) return undefined;
  const ids = [];
  for (const [key, value] of Object.entries(assignments)) {
    if (key === '@odata.type' && typeof value === 'string') continue;
    if (!plannerUserId.test(key) || !value || typeof value !== 'object' || Array.isArray(value)) return undefined;
    ids.push(key.toLowerCase());
  }
  return [...new Set(ids)];
}

async function readPlannerPeople(tasks, headers, request, syncPeople) {
  const ids = [...new Set(tasks.flatMap(task => [
    ...(plannerAssigneeIds(task.assignments) || []),
    ...(!syncPeople ? [task.createdBy, task.completedBy].filter(id => plannerUserId.test(id || '')) : []),
  ]))];
  const people = new Map();
  const select = syncPeople ? 'id,mail' : 'id,displayName';
  for (let offset = 0; offset < Math.min(ids.length, MAX_TASKS); offset += 20) {
    const group = ids.slice(offset, offset + 20);
    const requested = new Set(group);
    const body = { requests: group.map(id => ({ id, method: 'GET', url: '/users/' + id + '?$select=' + select })) };
    const batch = await request(GRAPH + '/$batch', { method: 'POST', headers, body }).catch(error => {
      if (![403, 404].includes(error.status)) throw error;
      return undefined;
    });
    if (batch === undefined) continue;
    if (!Array.isArray(batch.responses) || batch.responses.some(response => !requested.delete(response?.id))) {
      throw new Error('Invalid Planner user batch');
    }
    for (const { id, status, body: user } of batch.responses) {
      if (status !== 200 || typeof user?.id !== 'string' || user.id.toLowerCase() !== id) continue;
      if (syncPeople && typeof user.mail === 'string') people.set(id, { email: user.mail });
      else if (!syncPeople && validTitle(user.displayName)) people.set(id, user.displayName.trim());
    }
  }
  return people;
}

function plannerCollection(path, headers, request, state, maxItems) {
  const initial = new URL(GRAPH + path);
  const seen = new Set();
  return graphAll(initial.href, headers, async (address, options) => {
    const next = new URL(address);
    if (next.origin !== initial.origin || next.pathname !== initial.pathname || seen.has(next.href)) {
      throw new Error('Planner returned an unexpected page address');
    }
    seen.add(next.href);
    return request(next.href, options);
  }, state, { what: 'Planner records', max: MAX_PAGES, maxItems });
}

export async function list(credentials, request) {
  const plans = await plannerCollection('/me/planner/plans', graphHeaders(credentials), request, { pages: 0 }, MAX_TASKS);
  const ids = new Set();
  return plans.map(plan => {
    if (!validPlannerId(plan?.id) || !validTitle(plan.title) || ids.has(plan.id)) throw new Error('Invalid or repeated Planner plan');
    ids.add(plan.id);
    return { id: plan.id, name: plan.title.trim() };
  });
}

async function readPlannerPlan(planId, headers, request) {
  if (!validPlannerId(planId)) throw new Error('Choose a Microsoft Planner plan');
  const plan = await request(GRAPH + '/planner/plans/' + planId, { method: 'GET', headers });
  if (plan?.id !== planId || !validTitle(plan.title)) throw new Error('Planner did not confirm the plan');
  return plan;
}

async function readPlannerBuckets(planId, headers, request, state) {
  const buckets = await plannerCollection('/planner/plans/' + planId + '/buckets', headers, request, state, MAX_TASKS);
  const ids = new Set();
  for (const bucket of buckets) {
    if (!validPlannerId(bucket?.id) || bucket.planId !== planId || !validTitle(bucket.name) || ids.has(bucket.id)) {
      throw new Error('Invalid or repeated Planner bucket');
    }
    ids.add(bucket.id);
  }
  return buckets;
}

export async function listPlannerBuckets(credentials, planId, request) {
  const headers = graphHeaders(credentials);
  await readPlannerPlan(planId, headers, request);
  const buckets = await readPlannerBuckets(planId, headers, request, { pages: 0 });
  const names = distinctTaskListTitles(new Map(buckets.map(bucket => [bucket.id, bucket.name.trim()])));
  return [...names].map(([id, name]) => ({ id, name }));
}

export function noBucketTitle(titles) {
  const names = new Set(titles);
  let title = 'bucketId=null';
  for (let i = 2; names.has(title); i++) title = 'bucketId=null (' + i + ')';
  return title;
}

// Keep the synthetic mapping out of the export bucket chooser.
export async function listSyncPlannerBuckets(credentials, planId, request) {
  const buckets = await listPlannerBuckets(credentials, planId, request);
  return [{ id: '~', name: noBucketTitle(buckets.map(bucket => bucket.name)) }, ...buckets];
}

// Only an explicit null confirms that a task has no bucket.
function matchesBucket(value, selection) {
  return value === (selection === '~' ? null : selection);
}

function plannerSyncTarget(id) {
  const [planId, bucketId, extra] = String(id).split('/');
  if (!validPlannerId(planId) || extra !== undefined || (bucketId !== undefined && bucketId !== '~' && !validPlannerId(bucketId))) {
    throw new Error('Choose a Microsoft Planner plan or plan/bucket IDs');
  }
  return { planId, bucketId };
}

export function fetchForSync(credentials, target, request, fields) {
  const { planId, bucketId } = plannerSyncTarget(target);
  const selected = (fields?.length ? fields : ['title', 'description']).filter(field => field !== 'attachments');
  return fetchPlan(credentials, planId, request, selected.length ? selected : ['title'], selected.includes('plannerPeople'), bucketId);
}

export function fetch(credentials, planId, request, fields) {
  return fetchPlan(credentials, planId, request, fields);
}

async function fetchPlan(credentials, planId, request, fields, syncPeople = false, selectedBucketId) {
  const headers = graphHeaders(credentials);
  const get = path => request(GRAPH + path, { method: 'GET', headers });
  const plan = await readPlannerPlan(planId, headers, request);
  const path = '/planner/plans/' + planId;
  const state = { pages: 0 };
  const planBuckets = await readPlannerBuckets(planId, headers, request, state);
  const buckets = selectedBucketId ? planBuckets.filter(bucket => bucket.id === selectedBucketId) : planBuckets;
  if (selectedBucketId && selectedBucketId !== '~' && buckets.length !== 1) throw new Error('Planner did not return the selected bucket');
  const sourceTasks = await plannerCollection(path + '/tasks', headers, request, state, MAX_TASKS);
  const wants = field => !fields?.length || fields.includes(field);
  const labels = wants('labels');
  const includePeople = wants('people');
  const taskIds = new Set();
  const tasks = sourceTasks.flatMap(task => {
    if (!validPlannerId(task?.id) || task.planId !== planId || !validTitle(task.title) || taskIds.has(task.id)) {
      throw new Error('Invalid or repeated Planner task');
    }
    taskIds.add(task.id);
    if (selectedBucketId) {
      if (task.bucketId !== null && !validPlannerId(task.bucketId)) throw new Error('Planner returned a task without a bucket');
      if (!matchesBucket(task.bucketId, selectedBucketId)) return [];
    }
    const { id, title, bucketId, orderHint, percentComplete, startDateTime, dueDateTime,
      createdDateTime, completedDateTime, priority, createdBy, completedBy,
      hasDescription, checklistItemCount, referenceCount, appliedCategories, assignments } = task;
    const userId = identity => {
      const key = identity?.user?.id;
      return typeof key === 'string' && plannerUserId.test(key) ? key.toLowerCase() : undefined;
    };
    return { id, planId, title, bucketId, orderHint, percentComplete, startDateTime, dueDateTime,
      createdDateTime, completedDateTime, priority, hasDescription, checklistItemCount, referenceCount, ...(labels ? { appliedCategories } : {}),
      ...(includePeople || syncPeople ? { assignments } : {}),
      ...(includePeople ? { createdBy: userId(createdBy), completedBy: userId(completedBy) } : {}) };
  });
  let categoryDescriptions;
  if (labels && tasks.some(task => task.appliedCategories && Object.values(task.appliedCategories).includes(true))) {
    const details = await get(path + '/details').catch(error => {
      if (![403, 404].includes(error.status)) throw error;
      return undefined;
    });
    if (details && details.id !== planId) throw new Error('Planner did not confirm the plan details');
    categoryDescriptions = details?.categoryDescriptions;
  }
  const descriptions = wants('description');
  const references = descriptions && wants('attachments');
  const checklists = wants('checklists');
  let detailReads = 0;
  if (descriptions || checklists) {
    for (const task of tasks) {
      if ((!descriptions || task.hasDescription === false) && (!checklists || task.checklistItemCount === 0) &&
          (!references || task.referenceCount === 0)) continue;
      const details = detailReads < MAX_DETAILS ? await get('/planner/tasks/' + task.id + '/details').catch(error => {
        if (![403, 404].includes(error.status)) throw error;
        return undefined;
      }) : undefined;
      detailReads++;
      if (details && details.id !== task.id) throw new Error('Planner did not confirm the task details');
      if (details) task.details = { ...(descriptions ? { description: details.description } : {}),
        ...(checklists ? { checklist: details.checklist } : {}),
        ...(references ? { references: details.references } : {}) };
      else task.detailsUnavailable = true;
    }
  }
  const data = { plannerApi: true, plan, buckets, tasks, ...(categoryDescriptions ? { categoryDescriptions } : {}) };
  if (includePeople || syncPeople) {
    const people = await readPlannerPeople(tasks, headers, request, syncPeople);
    if (syncPeople) {
      data.memberSnapshots = syncMembers.assigneeEmailSnapshots(tasks, 'id', task =>
        plannerAssigneeIds(task.assignments)?.map(id => people.get(id)));
    } else data.people = [...people].map(([id, name]) => ({ id, name }));
  }
  return data;
}

function plannerETag(resource) {
  const etag = resource['@odata.etag'];
  if (typeof etag !== 'string' || !/^(?:W\/)?"[^"\x00-\x1f\x7f]{1,512}"$/.test(etag)) {
    throw new Error('Planner did not provide a task version');
  }
  return etag;
}

export function updatePlannerDescription(credentials, planId, task, request, description, assertCurrent) {
  return updatePlannerDetails(credentials, planId, task, request, { description }, assertCurrent);
}

export async function updatePlannerDetails(credentials, target, task, request, changes, assertCurrent) {
  const { planId, bucketId } = plannerSyncTarget(target);
  const { description, checklist } = changes;
  if (!validPlannerId(task?.id) || task.planId !== planId || (bucketId && !matchesBucket(task.bucketId, bucketId))) {
    throw new Error('Invalid Planner task for write-back');
  }
  const headers = graphHeaders(credentials);
  const taskUrl = GRAPH + '/planner/tasks/' + task.id;
  const row = await request(taskUrl, { method: 'GET', headers });
  if (row?.id !== task.id || row.planId !== planId) throw new Error('Planner did not confirm the task for write-back');
  if (bucketId && !matchesBucket(row.bucketId, bucketId)) return false;
  const url = taskUrl + '/details';
  const read = async () => {
    const details = await request(url, { method: 'GET', headers });
    if (details?.id !== task.id) throw new Error('Planner did not confirm the task details for write-back');
    return details;
  };
  const previous = task.details?.description;
  const expected = typeof previous === 'string' ? previous
    : previous === null || task.hasDescription === false ? '' : undefined;
  const current = await read();
  const actual = current.description === null ? '' : current.description;
  if (description !== undefined && (expected === undefined || actual !== expected)) return false;
  if (checklist && (!current.checklist || Object.keys(current.checklist).some(key => key !== '@odata.type'))) return false;
  if (!await assertCurrent()) return false;
  if (bucketId) {
    const latest = await request(taskUrl, { method: 'GET', headers });
    if (latest?.id !== task.id || latest.planId !== planId || !matchesBucket(latest.bucketId, bucketId)) return false;
    if (!await assertCurrent()) return false;
  }
  await request(url, { method: 'PATCH', headers: { ...headers, 'If-Match': plannerETag(current) },
    body: changes, emptyStatus: 204 });
  const saved = await read();
  if (description !== undefined && (saved.description === null ? '' : saved.description) !== description) {
    throw new Error('Planner did not confirm the description update');
  }
  if (checklist) {
    let previousHint;
    for (const [id, item] of Object.entries(checklist)) {
      const confirmed = saved.checklist?.[id];
      if (!confirmed || confirmed.title !== item.title || confirmed.isChecked !== item.isChecked ||
          typeof confirmed.orderHint !== 'string' || (previousHint !== undefined && previousHint >= confirmed.orderHint)) {
        throw new Error('Planner did not confirm the checklist update');
      }
      previousHint = confirmed.orderHint;
    }
  }
  return true;
}

export async function updatePlannerTask(credentials, target, task, request, changes, assertCurrent) {
  const { planId, bucketId } = plannerSyncTarget(target);
  if (!validPlannerId(task?.id) || task.planId !== planId || (bucketId && !matchesBucket(task.bucketId, bucketId))) {
    throw new Error('Invalid Planner task for write-back');
  }
  const headers = graphHeaders(credentials);
  const url = GRAPH + '/planner/tasks/' + task.id;
  const read = async () => {
    const row = await request(url, { method: 'GET', headers });
    if (row?.id !== task.id || row.planId !== planId) throw new Error('Planner did not confirm the task for write-back');
    return row;
  };
  const current = await read();
  if (bucketId && !matchesBucket(current.bucketId, bucketId)) return false;
  const etag = plannerETag(current);
  const payload = {
    ...(changes.title !== undefined ? { title: changes.title } : {}),
    ...(changes.dueComplete !== undefined ? { percentComplete: changes.dueComplete ? 100 : 0 } : {}),
    ...(changes.startDate !== undefined ? { startDateTime: changes.startDate || null } : {}),
    ...(changes.dueDate !== undefined ? { dueDateTime: changes.dueDate || null } : {}),
  };
  const matches = (field, a, b) => a === b ||
    (['startDateTime', 'dueDateTime'].includes(field) && typeof a === 'string' && typeof b === 'string' &&
      Number.isFinite(Date.parse(a)) && Date.parse(a) === Date.parse(b));
  const fields = Object.keys(payload);
  if (!fields.length || fields.some(field => !matches(field, current[field], task[field]))) return false;
  if (!await assertCurrent()) return false;
  await request(url, { method: 'PATCH', headers: { ...headers, 'If-Match': etag }, body: payload, emptyStatus: 204 });
  const saved = await read();
  if (fields.some(field => !matches(field, saved[field], payload[field]))) throw new Error('Planner did not confirm the task update');
  return true;
}
