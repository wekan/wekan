import assert from 'node:assert/strict';
import { fetch as fetchProject, fetchForSync, list, listSyncQuireStatuses } from '../../models/lib/apiImport/quireapi.js';
import { parseQuireApi } from '../../models/lib/quireApiFormat.js';
import { validateListSyncTasks } from '../../models/lib/listSyncReconcile.js';

async function request(url, { method, headers }) {
  const response = await fetch(url, { method, headers, redirect: 'error', signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error('Quire answered HTTP ' + response.status);
  return response.json();
}

export default async function run({ log = console.log, readRequest = request, env = process.env } = {}) {
  const token = env.WEKAN_LIVE_QUIRE_TOKEN?.trim();
  const projectId = env.WEKAN_LIVE_QUIRE_PROJECT?.trim();
  if (!token || !projectId) {
    log('SKIP quireapi-import: set WEKAN_LIVE_QUIRE_TOKEN and WEKAN_LIVE_QUIRE_PROJECT');
    return 'skipped';
  }

  const credentials = { token };
  const fields = ['title', 'subtasks', 'dueComplete'];
  const projects = await list(credentials, readRequest);
  assert.ok(projects.some(project => project.id === projectId), 'The configured project must appear in discovery');
  let continuedPages = 0;
  const snapshot = await fetchProject(credentials, projectId, (url, options) => {
    if (new URL(url).searchParams.has('cursor')) continuedPages += 1;
    return readRequest(url, options);
  }, fields);
  assert.ok(continuedPages > 0, 'Use a project that returns a cursor for a second task page');

  const imported = parseQuireApi(snapshot, fields);
  validateListSyncTasks(imported.tasks);
  const parents = new Map(imported.tasks.map(task => [task.externalId, task.parent_ref]));
  assert.ok(imported.tasks.some(task => task.parent_ref && parents.get(task.parent_ref)),
    'Use a project with a subtask nested under another subtask');

  const choices = await listSyncQuireStatuses(credentials, projectId, readRequest);
  const completed = [...new Set(snapshot.tasks.map(task => task.status?.value)
    .filter(value => Number.isSafeInteger(value) && value >= 100))].slice(0, 2);
  assert.equal(completed.length, 2, 'Use tasks in two different completed statuses');
  for (const value of completed) {
    const target = projectId + '/' + value;
    assert.ok(choices.some(choice => choice.id === target), 'The completed status must be selectable by value');
    const scoped = parseQuireApi(await fetchForSync(credentials, target, readRequest, fields), fields);
    validateListSyncTasks(scoped.tasks);
    const expected = new Set(snapshot.tasks.filter(task => task.status?.value === value).map(task => task.oid));
    assert.ok(scoped.tasks.length === expected.size &&
      scoped.tasks.every(task => expected.has(task.externalId) && task.dueComplete && task.parent_ref === parents.get(task.externalId)),
    'The status mapping must return the same completed tasks and parent links as the project snapshot');
  }
  log('PASS quireapi-import: verified paginated tasks, nested parent IDs and two completed status mappings');
  return 'passed';
}
