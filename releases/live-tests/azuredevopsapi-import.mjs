#!/usr/bin/env node
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { fetch as fetchProject, fetchForSync, list, listSyncAzureStates, azureStateKey } from '../../models/lib/apiImport/azuredevopsapi.js';
import { azureProjectId, parseAzureDevOpsApi } from '../../models/lib/azureDevOpsApiFormat.js';

// Azure DevOps uses read-only POSTs for WIQL and batched work item reads.
async function request(url, { method, headers, body }) {
  const endpoint = new URL(url).pathname;
  if (method !== 'GET' && (method !== 'POST' || !/\/_apis\/wit\/(wiql|workitemsbatch)$/.test(endpoint))) {
    throw new Error('This live test only reads Azure DevOps work items.');
  }
  const response = await fetch(url, {
    method, headers, redirect: 'error', signal: AbortSignal.timeout(30000),
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!response.ok) {
    const error = new Error('Azure DevOps returned HTTP ' + response.status);
    error.status = response.status;
    throw error;
  }
  return response.json();
}

export default async function run({ log = console.log, read = request, env = process.env } = {}) {
  const url = env.WEKAN_LIVE_AZURE_DEVOPS_URL?.trim();
  const token = env.WEKAN_LIVE_AZURE_DEVOPS_TOKEN?.trim();
  const project = env.WEKAN_LIVE_AZURE_DEVOPS_PROJECT?.trim();
  if (!url || !token || !project) {
    log('SKIP azuredevopsapi-import: set WEKAN_LIVE_AZURE_DEVOPS_URL, WEKAN_LIVE_AZURE_DEVOPS_TOKEN and WEKAN_LIVE_AZURE_DEVOPS_PROJECT');
    return 'skipped';
  }
  const id = azureProjectId(project);
  if (!id) throw new Error('Set WEKAN_LIVE_AZURE_DEVOPS_PROJECT to the project UUID.');
  const credentials = { url, token };
  const projects = await list(credentials, read).catch(() => {
    throw new Error('Azure DevOps could not list projects. Check the organization URL and project read permission.');
  });
  if (!projects.some(project => project.id === id)) {
    throw new Error('The configured project was not returned by discovery.');
  }
  let board, snapshot;
  try {
    snapshot = await fetchProject(credentials, id, read);
    board = parseAzureDevOpsApi(snapshot);
  } catch {
    throw new Error('Azure DevOps could not read and parse the configured project. Check work item read permission and project size.');
  }
  if (!board.tasks.length) throw new Error('Use a project containing at least one work item.');
  const columns = new Set(board.columns.map(column => column.title));
  if (board.tasks.some(task => !columns.has(task.column_name))) {
    throw new Error('An imported work item has no workflow-state list.');
  }
  const ids = new Set(board.tasks.map(task => task.externalId));
  if (ids.size !== board.tasks.length || board.tasks.some(task => task.externalId !== task.ref)) {
    throw new Error('Imported work item identities are inconsistent.');
  }
  if (!board.tasks.some(task => task.dueComplete === true)) {
    throw new Error('No completed work item was recognized. Check that the project contains one and the token can read its workflow metadata.');
  }
  const states = await listSyncAzureStates(credentials, id, read);
  const itemsByTarget = new Map(states.map(({ id }) => [id, { id, items: [] }]));
  for (const { id: itemId, fields } of snapshot.workItems) {
    const type = fields['System.WorkItemType'];
    const state = fields['System.State'];
    itemsByTarget.get(id + '/' + azureStateKey(type, state))?.items.push({ id: itemId, state });
  }
  const populated = [...itemsByTarget.values()].filter(target => target.items.length);
  assert.ok(populated.length, 'Use a project containing a work item with readable workflow metadata.');
  const importedById = new Map(board.tasks.map(task => [task.externalId, task]));
  const importedColumns = new Set();
  for (const { items } of populated) {
    const matchingColumns = new Set(items.map(item => importedById.get(String(item.id))?.column_name));
    assert.equal(matchingColumns.size, 1, 'A work item state must import into a single list.');
    const [column] = matchingColumns;
    assert.ok(!importedColumns.has(column), 'Different work item type/state pairs must import into separate lists.');
    importedColumns.add(column);
  }
  // Check two disjoint targets with the same state name when the fixture has them.
  let pair;
  const byState = new Map();
  for (const target of populated) {
    const [{ state }] = target.items;
    if (byState.has(state)) {
      pair = [byState.get(state), target];
      break;
    }
    byState.set(state, target);
  }
  if (env.WEKAN_LIVE_AZURE_DEVOPS_REQUIRE_SHARED_STATE === '1' && !pair) {
    throw new Error('Use two populated work item types with the same state name.');
  }
  for (const target of pair || populated.slice(0, 1)) {
    const scoped = await fetchForSync(credentials, target.id, read);
    assert.deepEqual(scoped.workItems.map(item => item.id).sort(), target.items.map(item => item.id).sort(),
      'The state mapping must select exactly the work items of its type and state.');
    for (const task of parseAzureDevOpsApi(scoped).tasks) {
      const expected = importedById.get(task.externalId);
      if (['startDate', 'dueDate', 'dueComplete', 'tags'].some(field => !isDeepStrictEqual(task[field], expected?.[field]))) {
        throw new Error('A scoped read returned different dates, completion or tags. Retry with a stable project.');
      }
    }
  }
  log('PASS azuredevopsapi-import: project discovery, workflow-state lists, completion and scoped List Sync reads' +
    (pair ? ', including the same state name under two work item types' : ''));
  return 'passed';
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  run().then(result => { process.exitCode = result === 'skipped' ? 2 : 0; }, error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
