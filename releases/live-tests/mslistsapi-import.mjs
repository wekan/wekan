import assert from 'node:assert/strict';
import { list, fetch as fetchList, fetchForSync, listSyncMsListsChoices } from '../../models/lib/apiImport/mslistsapi.js';
import { parseMsListsApi } from '../../models/lib/msListsApiFormat.js';
import { planListSyncReconcile } from '../../models/lib/listSyncReconcile.js';

async function readJson(address, { method, headers }) {
  const response = await fetch(address, { method, headers, redirect: 'error', signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error('Microsoft Graph answered HTTP ' + response.status);
  return response.json();
}

async function verifyChoices(document, columnId, credentials, request) {
  const column = document.columns.find(row => typeof row?.id === 'string' && row.id.toLowerCase() === columnId);
  const populated = new Set(document.items.flatMap(item =>
    column && Object.hasOwn(item.fields, column.name) ? [item.fields[column.name]] : []));
  const values = (Array.isArray(column?.choice?.choices) ? column.choice.choices : [])
    .filter(value => typeof value === 'string' && populated.has(value));
  const first = values.find(value => values.some(other => other !== value && other.toLowerCase() === value.toLowerCase()));
  const second = values.find(value => value !== first && value.toLowerCase() === first?.toLowerCase());
  assert.ok(first && second && populated.has(null),
    'Choose a single-choice column with two populated choices differing only by case and an explicit empty value.');

  const prefix = document.id + '/' + columnId + '/';
  const targets = (await listSyncMsListsChoices(credentials, document.id, request)).filter(row => row.id.startsWith(prefix));
  for (const value of [first, second, null]) {
    const target = targets.find(row => value === null ? row.id === prefix + '~' : row.name === column.displayName + ' / ' + value);
    assert.ok(target, 'Choice discovery did not return a fixture value.');
    const scoped = await fetchForSync(credentials, target.id, request);
    const actual = parseMsListsApi(scoped, { forSync: true }).tasks.map(task => task.externalId).sort();
    const expected = document.items.filter(item => Object.hasOwn(item.fields, column.name) && item.fields[column.name] === value)
      .map(item => item.id).sort();
    assert.deepEqual(actual, expected, 'Choice Sync item IDs differ from the full-list read.');
  }
}

export default async function run({ env = process.env, log = console.log, read = readJson } = {}) {
  const { WEKAN_LIVE_MSLISTS_URL: url, WEKAN_LIVE_MSLISTS_TOKEN: token,
    WEKAN_LIVE_MSLISTS_LIST: id, WEKAN_LIVE_MSLISTS_CHOICE_COLUMN: columnId } = env;
  if (!url || !token || !id) {
    log('SKIP mslistsapi-import: SharePoint site, token and list ID are required.');
    return 'skipped';
  }
  let itemPages = 0;
  async function request(address, options) {
    const document = await read(address, options);
    if (new URL(address).pathname.endsWith('/items')) itemPages += 1;
    return document;
  }
  const credentials = { url, token };
  const discovered = await list(credentials, request);
  if (!discovered.some(row => row.id.toLowerCase() === id.toLowerCase())) {
    throw new Error('The selected list did not appear in site discovery.');
  }
  const document = await fetchList(credentials, id, request);
  if (itemPages < 2) throw new Error('Choose a Microsoft List that spans at least two item pages.');
  const imported = parseMsListsApi(document);
  const externalTasks = parseMsListsApi(document, { forSync: true }).tasks;
  const existingCards = imported.tasks.map(task => ({
    _id: 'card-' + task.externalId, syncExternalId: task.externalId,
    title: task.title, description: task.description, startDate: task.startDate, dueDate: task.dueDate,
  }));
  const plan = planListSyncReconcile({ externalTasks, existingCards });
  if (plan.toCreate.length || plan.toArchive.length) {
    throw new Error('Import and List Sync assigned different item IDs.');
  }
  if (columnId) {
    await verifyChoices(document, columnId.trim().toLowerCase(), credentials, request);
    log('PASS mslistsapi-import: paginated import and Sync IDs match, including case-sensitive and empty choices.');
  } else {
    log('PASS mslistsapi-import: paginated discovery, import and List Sync item IDs.');
  }
  return 'passed';
}
