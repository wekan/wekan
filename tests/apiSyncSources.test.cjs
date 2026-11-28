'use strict';

// List Sync from the services WeKan imports from through their API
// (models/lib/apiSyncSources.js, 2026-11-28): Microsoft To Do, Google Tasks,
// KanbanFlow and Planka, one way, with the same clients, parsers and
// SSRF-guarded request as the API import.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');

const root = path.join(__dirname, '..');
const load = rel => import(pathToFileURL(path.join(root, rel)).href);
const apiSync = require('../models/lib/apiSyncSources.js');

const documents = {
  mstodo: { mstodo: true, lists: [{ id: 'L1', displayName: 'Errands', tasks: [{ id: 'T1', title: 'Buy milk' }, { id: 'T2', title: 'Post a letter' }] }] },
  googletasks: { googletasks: true, lists: [{ id: 'L1', title: 'Errands', tasks: [{ id: 'G1', title: 'Buy milk' }, { id: 'G2', title: 'Post a letter' }] }] },
  kanbanflow: { board: { _id: 'B1', name: 'Board', columns: [{ uniqueId: 'C1', name: 'To do' }] },
    tasks: [{ _id: 'K1', name: 'Buy milk', columnId: 'C1' }, { _id: 'K2', name: 'Post a letter', columnId: 'C1' }] },
  planka: { planka: { item: { id: 'B1', name: 'Board' }, included: { lists: [{ id: 'P', name: 'To do', position: 1 }],
    cards: [{ id: 'P1', name: 'Buy milk', listId: 'P', position: 1 }, { id: 'P2', name: 'Post a letter', listId: 'P', position: 2 }] } } },
};

test('each service is a Sync source, and its parser gives every task its id as externalId', async () => {
  const { EXTERNAL_PARSERS, SYNC_CAPABLE_SOURCES } = await load('models/lib/externalParsers.js');
  const { validateListSyncTasks } = await load('models/lib/listSyncReconcile.js');
  const { validateImportSourceShape } = await load('models/lib/importSourceShape.js');
  for (const type of apiSync.API_SYNC_TYPES) {
    assert.ok(SYNC_CAPABLE_SOURCES.includes(type), type);
    validateImportSourceShape(type, documents[type]);
    const { tasks } = EXTERNAL_PARSERS[type](documents[type]);
    assert.equal(tasks.length, 2, type);
    assert.ok(tasks.every(t => typeof t.externalId === 'string' && t.externalId && t.externalId === t.ref), type);
    validateListSyncTasks(tasks);
    assert.equal(apiSync.apiSyncItemCount(type, documents[type]), 2, type);
  }
  // Negative: Teams, OneNote, Keep and Basecamp are imported, not synced.
  for (const type of ['teams', 'onenote', 'googlekeep', 'basecamp']) assert.ok(!SYNC_CAPABLE_SOURCES.includes(type), type);
});

test('the sign-in: a token, or Planka\'s address, username and password', () => {
  assert.deepEqual(apiSync.apiSyncCredentials('mstodo', {}, { token: 'GRAPH' }), { token: 'GRAPH' });
  assert.deepEqual(apiSync.apiSyncCredentials('planka', { url: 'https://planka.example' }, { username: ' ann ', token: 'pw' }),
    { url: 'https://planka.example', username: 'ann', password: 'pw' });
  assert.throws(() => apiSync.apiSyncCredentials('mstodo', {}, {}), /sign-in/, 'negative: no token');
  assert.throws(() => apiSync.apiSyncCredentials('planka', {}, { token: 'pw' }), /username/, 'negative: Planka without its username');
  assert.throws(() => apiSync.apiSyncCredentials('jira', {}, { token: 'x' }), /Not a service/);
  assert.equal(apiSync.isApiSyncSource('constructor'), false, 'negative: no inherited names');
});

test('a hosted service\'s address is its own, whatever is typed', () => {
  const { normalizeSyncSource, syncSourceKey } = require('../models/lib/listSyncSourceIdentity.js');
  assert.equal(normalizeSyncSource({ type: 'mstodo', url: 'https://attacker.example', projectKey: 'L1' }).url, 'https://graph.microsoft.com');
  assert.equal(normalizeSyncSource({ type: 'googletasks', projectKey: 'L1' }).url, 'https://tasks.googleapis.com');
  assert.equal(normalizeSyncSource({ type: 'kanbanflow', projectKey: 'B1' }).url, 'https://kanbanflow.com');
  assert.equal(normalizeSyncSource({ type: 'planka', url: 'https://planka.example/', projectKey: 'B1' }).url, 'https://planka.example');
  assert.throws(() => normalizeSyncSource({ type: 'planka', projectKey: 'B1' }), /URL/, 'negative: Planka needs its address');
  assert.notEqual(syncSourceKey({ type: 'mstodo', projectKey: 'L1' }), syncSourceKey({ type: 'mstodo', projectKey: 'L2' }));
});

test('the fetcher signs in with the stored credential and fetches the chosen item through the given request', async () => {
  const context = { URL, Buffer, AbortController, setTimeout, clearTimeout, process: { env: {} },
    ...require('../models/lib/listSyncIssueDetails.js'),
    require: id => ({ '/models/lib/apiSyncSources': apiSync, '/models/lib/apiImportServices': require('../models/lib/apiImportServices.js') })[id] };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(root, 'server/lib/listSyncFetch.js'), 'utf8')
    .replace(/^import .*$/gm, '').replace(/export /g, ''), context);
  const calls = [];
  const request = async () => ({});
  const client = { fetch: async (sign, id, req) => { calls.push({ sign, id, req }); return documents.mstodo; } };
  const fetcher = context.apiSyncFetcher('mstodo', () => client, () => request);
  assert.equal(await fetcher({ type: 'mstodo', projectKey: 'L1' }, { token: 'GRAPH' }), documents.mstodo);
  assert.deepEqual(JSON.parse(JSON.stringify(calls[0].sign)), { token: 'GRAPH' });
  assert.equal(calls[0].id, 'L1');
  assert.equal(calls[0].req, request, 'the API import\'s SSRF-guarded request');
  await assert.rejects(fetcher({ type: 'mstodo', projectKey: 'L1' }, {}), /sign-in/, 'negative: no credential, no request');
  assert.equal(calls.length, 1);
  const src = fs.readFileSync(path.join(root, 'server/lib/listSyncFetch.js'), 'utf8');
  for (const type of apiSync.API_SYNC_TYPES) {
    assert.match(src, new RegExp(`  ${type}: apiSyncFetcher\\('${type}', \\(\\) => ${type}Client\\),`), type);
  }
  assert.match(src, /import \{ apiImportRequest \} from '\/server\/lib\/apiImportRequest';/);
});

test('the coverage report counts the items and the Sync popup offers the services', () => {
  const { describeSyncSourceCoverage } = require('../server/lib/listSyncSourceCoverage.js');
  const report = describeSyncSourceCoverage('kanbanflow', documents.kanbanflow, ['title', 'description']);
  assert.deepEqual([report.rows.length, report.sourceItems], [0, 2]);
  const ui = fs.readFileSync(path.join(root, 'client/components/lists/listHeader.js'), 'utf8');
  assert.match(ui, /Meteor\.callAsync\('apiImportList', type, credentials\)/);
  const jade = fs.readFileSync(path.join(root, 'client/components/lists/listHeader.jade'), 'utf8');
  assert.match(jade, /if isApiSyncType\n\s+p\n\s+button\.js-list-sync-find/);
  assert.match(jade, /unless syncFixedUrl\n\s+label \{\{_ 'list-sync-url'\}\}/);
});
