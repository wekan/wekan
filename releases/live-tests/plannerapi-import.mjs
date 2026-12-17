import { isDeepStrictEqual } from 'node:util';
import { fetch as fetchPlan, fetchForSync, list, listSyncPlannerBuckets } from '../../models/lib/apiImport/plannerapi.js';
import { parsePlannerApi } from '../../models/lib/plannerApiFormat.js';
import { validateListSyncTasks } from '../../models/lib/listSyncReconcile.js';

async function readOnly(url, { method, headers }) {
  if (method !== 'GET') throw new Error('Expected a read-only Graph request.');
  try {
    const response = await fetch(url, { headers, redirect: 'error', signal: AbortSignal.timeout(30000) });
    if (response.ok) return await response.json();
  } catch {
    // Network and JSON errors may contain private plan data.
  }
  throw new Error('Planner read failed. Check the Graph token and access to plan and task details.');
}

export default async function run({ env = process.env, request = readOnly, log = console.log } = {}) {
  const token = env.WEKAN_LIVE_PLANNER_TOKEN?.trim();
  const id = env.WEKAN_LIVE_PLANNER_PLAN?.trim();
  if (!token || !id) {
    log('SKIP plannerapi-import: set WEKAN_LIVE_PLANNER_TOKEN and WEKAN_LIVE_PLANNER_PLAN');
    return 'skipped';
  }
  const credentials = { token };
  const fields = ['title', 'description', 'startDate', 'dueDate', 'dueComplete', 'labels', 'checklists'];
  const plans = await list(credentials, request);
  if (!plans.some(plan => plan.id === id)) throw new Error('The configured Planner plan was absent from discovery.');
  const pages = { buckets: 0, tasks: 0 };
  const snapshot = await fetchPlan(credentials, id, (url, options) => {
    const collection = new URL(url).pathname.split('/').pop();
    if (Object.hasOwn(pages, collection)) pages[collection]++;
    return request(url, options);
  }, fields);
  const parsed = parsePlannerApi(snapshot, fields);
  validateListSyncTasks(parsed.tasks);
  if (parsed.warnings.length || !parsed.tasks.some(task => task.plannerChecklist?.length) ||
      !parsed.tasks.some(task => task.dueComplete) || !parsed.tasks.some(task => task.tags?.length) ||
      !parsed.tasks.some(task => task.dueDate)) {
    throw new Error('Use a readable plan with a checklist, a completed task, a category and a due date.');
  }
  const choices = await listSyncPlannerBuckets(credentials, id, request);
  const buckets = new Map(snapshot.tasks.map(task => [task.id, task.bucketId]));
  const populated = new Set(buckets.values());
  if (populated.size < 2) throw new Error('Use a plan with at least two populated buckets.');
  const byId = new Map(parsed.tasks.map(task => [task.externalId, task]));
  for (const bucket of populated) {
    const target = bucket === null ? '~' : bucket;
    if (!choices.some(choice => choice.id === target)) throw new Error('Planner bucket missing from discovery.');
    const scoped = parsePlannerApi(await fetchForSync(credentials, id + '/' + target, request, fields), fields);
    validateListSyncTasks(scoped.tasks);
    const expected = snapshot.tasks.filter(task => task.bucketId === bucket).length;
    if (scoped.warnings.length || scoped.tasks.length !== expected || scoped.tasks.some(task => {
      const original = byId.get(task.externalId);
      return !original || buckets.get(task.externalId) !== bucket ||
        [...fields, 'plannerChecklist', 'tags'].some(field => !isDeepStrictEqual(task[field], original[field]));
    })) throw new Error('Planner bucket data differs from the plan import. Check permissions and concurrent edits.');
  }
  log('PASS plannerapi-import: all populated buckets agree with the plan. Bucket pages ' +
    pages.buckets + ', task pages ' + pages.tasks + '.');
  return 'passed';
}
