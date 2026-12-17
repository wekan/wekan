import { isDeepStrictEqual } from 'node:util';
import { fetch as fetchProject, fetchForSync, list, listSyncMeisterTaskSections } from '../../models/lib/apiImport/meistertaskapi.js';
import { parseMeisterTaskApi } from '../../models/lib/meisterTaskApiFormat.js';

async function readOnly(url, { method, headers }) {
  if (method !== 'GET') throw new Error('Expected a read-only request.');
  try {
    const response = await fetch(url, { headers, redirect: 'error', signal: AbortSignal.timeout(30000) });
    if (response.ok) return await response.json();
  } catch {
    // Network and JSON errors can include private request or response data.
  }
  throw new Error('MeisterTask read failed. Check project access and the API token.');
}

export default async function run({ env = process.env, request = readOnly, log = console.log } = {}) {
  const token = env.WEKAN_LIVE_MEISTERTASK_TOKEN?.trim();
  const id = env.WEKAN_LIVE_MEISTERTASK_PROJECT?.trim();
  if (!token || !id) {
    log('SKIP meistertaskapi-import: set WEKAN_LIVE_MEISTERTASK_TOKEN and WEKAN_LIVE_MEISTERTASK_PROJECT');
    return 'skipped';
  }
  const credentials = { token };
  const fields = ['title', 'description', 'dueDate', 'dueComplete', 'subtasks', 'labels', 'comments'];
  const projects = await list(credentials, request);
  if (projects.length < 2 || !projects.some(project => project.id === id)) {
    throw new Error('Use an account with the selected project and another visible project.');
  }
  const snapshot = await fetchProject(credentials, id, request, [...fields, 'dates']);
  const parsed = parseMeisterTaskApi(snapshot, [...fields, 'dates']);
  const tasks = new Map(parsed.tasks.map(task => [task.externalId, task]));
  if (parsed.warnings.length || !parsed.tasks.some(task => tasks.has(tasks.get(task.parent_ref)?.parent_ref)) ||
      !parsed.tasks.some(task => task.dueComplete) || !parsed.tasks.some(task => task.tags?.length) ||
      !parsed.tasks.some(task => task.comments?.length) || !parsed.tasks.some(task => task.worklogs?.length)) {
    throw new Error('Use a fully readable project with nested subtasks, completed tasks, labels, comments and finished work intervals.');
  }
  const populated = new Map();
  for (const section of snapshot.sections) {
    const ids = snapshot.tasks.filter(task => task.section_id === section.id).map(task => String(task.id));
    if (!ids.length) continue;
    const name = section.name.trim();
    if (!populated.has(name)) populated.set(name, []);
    populated.get(name).push({ key: id + '/' + section.id, ids });
  }
  const pair = [...populated.values()].find(group => group.length >= 2)?.slice(0, 2);
  if (!pair) throw new Error('Populate two MeisterTask sections with the same name.');
  const choices = await listSyncMeisterTaskSections(credentials, id, request);
  const names = pair.map(({ key }) => choices.find(choice => choice.id === key)?.name);
  if (!names.every(Boolean) || names[0] === names[1]) throw new Error('Section mappings are missing or ambiguous.');
  for (const { key, ids } of pair) {
    const section = parseMeisterTaskApi(await fetchForSync(credentials, key, request, fields), fields);
    const expected = new Set(ids);
    if (section.warnings.length || expected.size !== section.tasks.length || section.tasks.some(task => {
      const original = tasks.get(task.externalId);
      return !expected.has(task.externalId) || !original ||
        ['title', 'description', 'dueDate', 'dueComplete', 'tags', 'comments'].some(field =>
          !isDeepStrictEqual(task[field], original[field])) ||
        (expected.has(original.parent_ref) && original.parent_ref !== task.parent_ref);
    })) throw new Error('MeisterTask section data differs from the project import. Check visibility and retry without concurrent edits.');
  }
  log('PASS meistertaskapi-import: project and both section reads agree.');
  return 'passed';
}
