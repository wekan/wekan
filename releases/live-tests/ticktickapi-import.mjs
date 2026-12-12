#!/usr/bin/env node
import { pathToFileURL } from 'node:url';
import { fetch as fetchProject, fetchForSync, list, listSyncTickTickColumns, validTickTickId } from '../../models/lib/apiImport/ticktickapi.js';
import { parseTickTickApi } from '../../models/lib/ticktickApiFormat.js';

async function request(url, options) {
  const response = await fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error('TickTick returned a failed response.');
  return response.json();
}

export default async function run({ log = console.log } = {}) {
  const token = process.env.WEKAN_LIVE_TICKTICK_TOKEN?.trim();
  const id = process.env.WEKAN_LIVE_TICKTICK_PROJECT?.trim();
  if (!token || !id) {
    log('SKIP ticktickapi-import: set WEKAN_LIVE_TICKTICK_TOKEN and WEKAN_LIVE_TICKTICK_PROJECT');
    return 'skipped';
  }
  if (!validTickTickId(id)) throw new Error('Set WEKAN_LIVE_TICKTICK_PROJECT to a valid project ID.');
  const credentials = { token };
  const read = promise => promise.catch(() => {
    throw new Error('TickTick could not read the configured project. Check the token scope and project access.');
  });
  const projects = await read(list(credentials, request));
  if (!projects.some(project => project.id === id)) throw new Error('TickTick discovery did not return the configured active project.');
  const data = await read(fetchProject(credentials, id, request));
  if (data.columns?.length < 2 || !data.columns) throw new Error('Use a Kanban project with at least two columns.');
  const choices = await read(listSyncTickTickColumns(credentials, id, request));
  const targets = new Set(choices.map(choice => choice.id));
  const columnIds = new Set(data.columns.map(column => column.id));
  if (targets.size !== columnIds.size || [...columnIds].some(column => !targets.has(id + '/' + column))) {
    throw new Error('Column IDs changed between reads. Retry with a stable project.');
  }
  const expected = new Map(data.columns.map(column => [column.id, new Set()]));
  const unassigned = new Set();
  for (const task of data.tasks) {
    if (task.columnId == null || task.columnId === '') unassigned.add(task.id);
    else if (!expected.has(task.columnId)) throw new Error('TickTick returned a task linked to an unknown column.');
    else expected.get(task.columnId).add(task.id);
  }
  if ([...expected.values()].filter(ids => ids.size).length < 2 || !unassigned.size) {
    throw new Error('Use a project with tasks in at least two columns and at least one unassigned task.');
  }
  const board = parseTickTickApi(data);
  const fallback = new Set(board.tasks.filter(task => task.column_name === 'Tasks').map(task => task.externalId));
  if (fallback.size !== unassigned.size || [...unassigned].some(task => !fallback.has(task))) {
    throw new Error('Import did not put exactly the unassigned tasks in the default list.');
  }
  // Check two nonempty mappings to keep the number of remote reads bounded.
  for (const [column, ids] of [...expected].filter(([, ids]) => ids.size).slice(0, 2)) {
    const scoped = await read(fetchForSync(credentials, id + '/' + column, request));
    if (scoped.tasks.length !== ids.size || scoped.tasks.some(task => !ids.has(task.id))) {
      throw new Error('A scoped read returned different tasks from the initial project read. Verify the mapping or retry with a stable project.');
    }
  }
  log('PASS ticktickapi-import: discovered columns, imported unassigned tasks, and verified two scoped reads');
  return 'passed';
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  run().then(result => { process.exitCode = result === 'skipped' ? 2 : 0; }, error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
