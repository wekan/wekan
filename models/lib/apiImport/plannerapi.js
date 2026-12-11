import { GRAPH, graphAll, graphHeaders } from './graph.js';

const MAX_PAGES = 100;
const MAX_TASKS = 20000;
const MAX_DETAILS = 900;

export const validPlannerId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const validTitle = value => typeof value === 'string' && value.trim();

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

export function fetchForSync(credentials, planId, request, fields) {
  const selected = (fields?.length ? fields : ['title', 'description']).filter(field => field !== 'attachments');
  return fetch(credentials, planId, request, selected.length ? selected : ['title']);
}

export async function fetch(credentials, planId, request, fields) {
  if (!validPlannerId(planId)) throw new Error('Choose a Microsoft Planner plan');
  const headers = graphHeaders(credentials);
  const get = path => request(GRAPH + path, { method: 'GET', headers });
  const path = '/planner/plans/' + planId;
  const plan = await get(path);
  if (plan?.id !== planId || !validTitle(plan.title)) throw new Error('Planner did not confirm the plan');
  const state = { pages: 0 };
  const buckets = await plannerCollection(path + '/buckets', headers, request, state, MAX_TASKS);
  const sourceTasks = await plannerCollection(path + '/tasks', headers, request, state, MAX_TASKS);
  const bucketIds = new Set();
  for (const bucket of buckets) {
    if (!validPlannerId(bucket?.id) || bucket.planId !== planId || !validTitle(bucket.name) || bucketIds.has(bucket.id)) {
      throw new Error('Invalid or repeated Planner bucket');
    }
    bucketIds.add(bucket.id);
  }
  const wants = field => !fields?.length || fields.includes(field);
  const labels = wants('labels');
  const taskIds = new Set();
  const tasks = sourceTasks.map(task => {
    if (!validPlannerId(task?.id) || task.planId !== planId || !validTitle(task.title) || taskIds.has(task.id)) {
      throw new Error('Invalid or repeated Planner task');
    }
    taskIds.add(task.id);
    const { id, title, bucketId, orderHint, percentComplete, startDateTime, dueDateTime,
      createdDateTime, hasDescription, checklistItemCount, referenceCount, appliedCategories } = task;
    return { id, planId, title, bucketId, orderHint, percentComplete, startDateTime, dueDateTime,
      createdDateTime, hasDescription, checklistItemCount, referenceCount, ...(labels ? { appliedCategories } : {}) };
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
  return { plannerApi: true, plan, buckets, tasks, ...(categoryDescriptions ? { categoryDescriptions } : {}) };
}
