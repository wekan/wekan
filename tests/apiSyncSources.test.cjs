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

const planeProject = '00000000-0000-4000-8000-000000000001';
const documents = {
  confluence: { results: ['1', '2'].map(id => ({
    id, spaceId: '23', title: 'Page ' + id, body: { storage: { value: '<p>Notes</p>' } },
  })) },
  tasksorgcaldav: { name: 'Errands', calendarData: ['parent', 'child'].map(uid =>
    ['BEGIN:VCALENDAR', 'VERSION:2.0', 'BEGIN:VTODO', 'UID:' + uid,
      'SUMMARY:' + uid, 'END:VTODO', 'END:VCALENDAR'].join('\r\n')) },
  planeapi: { project: { id: planeProject, name: 'Plane' }, states: [], tasks: [
    { id: '00000000-0000-4000-8000-000000000002', project_id: planeProject, name: 'First' },
    { id: '00000000-0000-4000-8000-000000000003', project_id: planeProject, name: 'Second' },
  ] },
  vikunjaapi: { vikunjaApi: true, project: { id: 7, title: 'Vikunja' }, tasks: [
    { id: 1, project_id: 7, title: 'First' }, { id: 2, project_id: 7, title: 'Second', done: true },
  ] },
  kanboard: { board: { id: 7, name: 'Board' }, columns: [{ id: 1, title: 'Doing' }], tasks: [
    { id: 101, title: 'Buy milk', column_id: 1, date_due: '1796112000', is_active: '1' },
    { id: 102, title: 'Post a letter', column_id: 1, date_due: 0, date_started: null, is_active: '0' },
  ] },
  deck: { id: 7, title: 'Deck', stacks: [{ id: 12, boardId: 7, title: 'Doing', cards: [
    { id: 101, stackId: 12, title: 'Buy milk', duedate: '2026-12-01T10:00:00+02:00', done: true },
    { id: 102, stackId: 12, title: 'Post a letter', duedate: null, done: false },
  ] }] },
  mslistsapi: { msListsApi: true, name: 'Work', columns: [], items: [
    { id: '1', fields: { Title: 'One' } }, { id: '2', fields: { Title: 'Two' } },
  ] },
  plannerapi: { plannerApi: true, plan: { id: 'Plan_1', title: 'Errands' }, buckets: [],
    tasks: [{ id: 'Task_1', planId: 'Plan_1', title: 'One' }, { id: 'Task_2', planId: 'Plan_1', title: 'Two' }] },
  businessmapapi: { businessmapApi: true, board: { board_id: 8, name: 'Errands' },
    tasks: [{ card_id: 1, board_id: 8, title: 'One' }, { card_id: 2, board_id: 8, title: 'Two' }] },
  meistertaskapi: { meistertask: true, project: { id: 8, name: 'Errands' }, sections: [],
    tasks: [{ id: 1, name: 'One', status: 1 }, { id: 2, name: 'Two', status: 2 }] },
  fizzyapi: { fizzyApi: true, board: { id: 'B1', name: 'Fizzy' }, columns: [],
    tasks: [{ id: 'Card1', title: 'One' }, { id: 'Card2', title: 'Two', closed: true }] },
  quireapi: { quire: true, project: { oid: 'Project_1', name: 'Errands' }, tasks: [
    { oid: 'Task_1', id: 1, name: 'Buy milk', parentOid: null },
    { oid: 'Task_2', id: 2, name: 'Post a letter', parentOid: 'Task_1' },
  ] },
  basecamp: { basecamp: true, project: { id: '77', name: 'Errands' }, cardTables: [
    { id: '1', lists: [{ id: '2', cards: [{ id: '101', title: 'Buy milk' }] }] },
  ], todolists: [{ id: '3', todos: [{ id: '102', title: 'Post a letter' }] }] },
  mstodo: { mstodo: true, lists: [{ id: 'L1', displayName: 'Errands', tasks: [{ id: 'T1', title: 'Buy milk' }, { id: 'T2', title: 'Post a letter' }] }] },
  googletasks: { googletasks: true, lists: [{ id: 'L1', title: 'Errands', tasks: [{ id: 'G1', title: 'Buy milk' }, { id: 'G2', title: 'Post a letter' }] }] },
  linearapi: { team: { name: 'Errands' }, issues: [{ id: '21', title: 'Buy milk' }, { id: '22', title: 'Post a letter' }] },
  clickupapi: { list: { name: 'Errands' }, tasks: [{ id: '21', name: 'Buy milk' }, { id: '22', name: 'Post a letter' }] },
  asana: { project: { name: 'Errands' }, data: [{ gid: '21', name: 'Buy milk' }, { gid: '22', name: 'Post a letter' }] },
  notionapi: { source: { name: 'Errands' }, pages: [
    { id: '00aa1234-1234-1234-1234-123456789abc', title: 'Buy milk' },
    { id: '00aa1234-1234-1234-1234-123456789abd', title: 'Post a letter' },
  ] },
  taiga: { name: 'Errands', user_stories: [{ ref: 1, subject: 'Buy milk' }],
    tasks: [{ ref: 2, user_story: 1, subject: 'Post a letter' }], issues: [], epics: [] },
  mondayapi: { board: { id: '90', name: 'Errands', groups: [{ id: 'todo', title: 'To do' }] },
    items: [{ id: '901', name: 'Buy milk', group: { id: 'todo' } },
      { id: '902', name: 'Post a letter', group: { id: 'todo' } }] },
  teamworkapi: { project: { id: 70, name: 'Errands' }, tasklists: [{ id: 71, name: 'Milestones' }],
    tasks: [{ id: 72, tasklistId: 71, name: 'Buy milk' }, { id: 73, tasklistId: 71, name: 'Post a letter' }] },
  azuredevopsapi: { project: { id: '00000000-0000-4000-8000-000000000001', name: 'Errands' }, workItems: [
    { id: 1, fields: { 'System.Title': 'Buy milk', 'System.TeamProject': 'Errands' } },
    { id: 2, fields: { 'System.Title': 'Post a letter', 'System.TeamProject': 'Errands' } },
  ] },
  ticktickapi: { project: { id: 'list-1', name: 'Errands' }, tasks: [
    { id: 'task-1', projectId: 'list-1', title: 'Buy milk' },
    { id: 'task-2', projectId: 'list-1', title: 'Post a letter' },
  ] },
  youtrackapi: { project: { id: '0-6', name: 'Board' }, issues: [
    { id: '2-7', summary: 'First issue' }, { id: '2-8', summary: 'Second issue' },
  ] },
  focalboardapi: { board: { id: 'b1', title: 'Board' }, blocks: [
    { id: 'c1', type: 'card', title: 'First card' }, { id: 'c2', type: 'card', title: 'Second card' },
  ] },
  zenkit: { list: { name: 'Cards' }, elements: [], entries: [
    { uuid: 'first', displayString: 'First card' }, { uuid: 'second', displayString: 'Second card' },
  ] },
  googlekeep: { googlekeep: true, notes: [{ name: 'notes/N1', title: 'First note' },
    { name: 'notes/N2', title: 'Second note' }] },
  teams: { teams: true, chats: [{ id: 'C1', topic: 'First chat', messages: [] },
    { id: 'C2', topic: 'Second chat', messages: [] }] },
  onenote: { onenote: true, notebooks: [{ id: 'N1', sections: [
    { id: 'S1', pages: [{ id: 'P1', title: 'First note' }, { id: 'P2', title: 'Second note' }] },
  ] }] },
  wrikeapi: { folder: { id: 'Folder1', name: 'Errands' }, tasks: [{ id: 'Task1', title: 'Buy milk', status: 'Active' }, { id: 'Task2', title: 'Post a letter', status: 'Active' }] },
  redmineapi: { project: { id: 1, name: 'Errands' }, issues: [{ id: 1, subject: 'Buy milk' }, { id: 2, subject: 'Post a letter' }] },
  todoistapi: { project: { id: 'P1', name: 'Errands' }, sections: [],
    tasks: [{ id: 'D1', content: 'Buy milk' }, { id: 'D2', content: 'Post a letter' }] },
  kanbanflow: { board: { _id: 'B1', name: 'Board', columns: [{ uniqueId: 'C1', name: 'To do' }] },
    tasks: [{ _id: 'K1', name: 'Buy milk', columnId: 'C1' }, { _id: 'K2', name: 'Post a letter', columnId: 'C1' }] },
  planka: { planka: { item: { id: 'B1', name: 'Board' }, included: { lists: [{ id: 'P', name: 'To do', position: 1 }],
    cards: [{ id: 'P1', name: 'Buy milk', listId: 'P', position: 1 }, { id: 'P2', name: 'Post a letter', listId: 'P', position: 2 }] } } },
  trellolist: { trello: true, list: { id: 'a'.repeat(24), name: 'Doing' }, cards: [
    { id: 'c'.repeat(24), name: 'Post a letter', pos: 2, closed: true, labels: [{ name: 'Mail', color: 'blue' }] },
    { id: 'b'.repeat(24), name: 'Buy milk', desc: 'Two', pos: 1, due: '2026-12-01T10:00:00.000Z', dueComplete: true,
      labels: [{ name: '', color: 'red' }, { name: 'x', color: 'not-a-colour' }] },
  ] },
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
  const { tasks: taigaTasks } = EXTERNAL_PARSERS.taiga(documents.taiga);
  assert.deepEqual(taigaTasks.map(task => [task.externalId, task.parent_ref]),
    [['us-1', undefined], ['task-2', 'us-1']]);
  assert.deepEqual(apiSync.listSyncFields('taiga'), ['title', 'description', 'subtasks', 'comments', 'attachments', 'taigaPeople']);
  assert.deepEqual(apiSync.apiSyncCredentials('taiga', { url: 'https://taiga.example' }, { token: 'fixture' }),
    { url: 'https://taiga.example', token: 'fixture' });
  assert.deepEqual(apiSync.listSyncFields('onenote'), ['title', 'description', 'subtasks']);
  assert.ok(!apiSync.WRITE_BACK_SOURCES.includes('onenote'));
  assert.deepEqual(apiSync.listSyncFields('teams'), ['title', 'description', 'comments']);
  assert.ok(!apiSync.WRITE_BACK_SOURCES.includes('teams'));
  assert.ok(SYNC_CAPABLE_SOURCES.includes('focalboardapi'));
  assert.deepEqual(apiSync.listSyncFields('focalboardapi'), ['title', 'description', 'comments', 'labels', 'dueDate', 'startDate', 'checklists']);
  assert.equal(apiSync.listSyncProvider('focalboardapi').archiveMissing, false);
  assert.ok(!apiSync.WRITE_BACK_SOURCES.includes('focalboardapi'));
  assert.ok(SYNC_CAPABLE_SOURCES.includes('zenkit'));
  assert.deepEqual(apiSync.listSyncFields('zenkit'), ['title', 'description', 'dependencies', 'subtasks', 'labels', 'dueDate', 'startDate']);
  assert.equal(apiSync.listSyncProvider('zenkit').archiveMissing, false);
  assert.ok(!apiSync.WRITE_BACK_SOURCES.includes('zenkit'));
  assert.ok(SYNC_CAPABLE_SOURCES.includes('googlekeep'));
  assert.deepEqual(apiSync.listSyncFields('googlekeep'), ['title', 'description']);
  assert.ok(!apiSync.WRITE_BACK_SOURCES.includes('googlekeep'));
});

test('Trello: a list\'s cards, the key and token only in the Authorization header', async () => {
  const { parseTrelloListApi } = await load('models/lib/trelloListApiFormat.js');
  const { tasks } = parseTrelloListApi(documents.trellolist);
  assert.deepEqual(tasks.map(t => t.title), ['Buy milk', 'Post a letter'], 'in Trello\'s order');
  assert.deepEqual([tasks[0].description, tasks[0].date_due, tasks[0].due_complete], ['Two', '2026-12-01T10:00:00.000Z', true]);
  assert.deepEqual(tasks[0].tags, [{ name: 'red', color: 'red' }, { name: 'x' }], 'an unknown colour is left out');
  assert.equal(tasks[1].archived, true, 'an archived card is archived');
  assert.deepEqual(apiSync.apiSyncCredentials('trellolist', {}, { username: ' KEY ', token: 'TOK' }), { key: 'KEY', token: 'TOK' });
  assert.throws(() => apiSync.apiSyncCredentials('trellolist', {}, { token: 'TOK' }), /API key/, 'negative: no key');
  const client = await load('models/lib/apiImport/trellolist.js');
  const calls = [];
  const request = async (url, options) => {
    calls.push({ url, options });
    if (url.includes('/members/me/boards')) return [{ name: 'Home', lists: [{ id: 'a'.repeat(24), name: 'Doing' }, { id: 'bad', name: 'x' }] }];
    if (url.includes('/cards')) return documents.trellolist.cards;
    return { name: 'Doing' };
  };
  assert.deepEqual(await client.list({ key: 'KEY', token: 'TOK' }, request), [{ id: 'a'.repeat(24), name: 'Home / Doing' }]);
  const fetched = await client.fetch({ key: 'KEY', token: 'TOK' }, 'a'.repeat(24), request);
  assert.equal(fetched.list.name, 'Doing');
  assert.ok(calls.every(c => new URL(c.url).origin === 'https://api.trello.com' && !c.url.includes('KEY') && !c.url.includes('TOK')),
    'only api.trello.com, and no secret in any URL');
  assert.ok(calls.every(c => c.options.headers.Authorization === 'OAuth oauth_consumer_key="KEY", oauth_token="TOK"'));
  assert.ok(calls.some(c => c.url.includes('filter=all')), 'archived cards too, so they are archived in WeKan');
  await assert.rejects(client.fetch({ key: 'KEY', token: 'TOK' }, '../members/me', request), /Choose a Trello list/,
    'negative: a list id cannot add a path');
  await assert.rejects(client.list({ key: 'K"EY', token: 'TOK' }, request), /character/, 'negative: no header injection');
  assert.throws(() => parseTrelloListApi({ trello: true, cards: [] }), /Trello list data/);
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
  assert.equal(normalizeSyncSource({ type: 'trellolist', url: 'https://evil.example', projectKey: 'L1' }).url, 'https://api.trello.com');
  assert.equal(normalizeSyncSource({ type: 'planka', url: 'https://planka.example/', projectKey: 'B1' }).url, 'https://planka.example');
  assert.throws(() => normalizeSyncSource({ type: 'planka', projectKey: 'B1' }), /URL/, 'negative: Planka needs its address');
  assert.notEqual(syncSourceKey({ type: 'mstodo', projectKey: 'L1' }), syncSourceKey({ type: 'mstodo', projectKey: 'L2' }));
});

test('Basecamp Sync binds the token and project to a validated account address', () => {
  const { normalizeSyncSource, syncSourceKey } = require('../models/lib/listSyncSourceIdentity.js');
  const source = normalizeSyncSource({ type: 'basecamp', url: 'https://3.basecampapi.com/123/', projectKey: '77' });
  assert.deepEqual(apiSync.apiSyncCredentials('basecamp', source, { token: 'fixture' }), { account: '123', token: 'fixture' });
  assert.deepEqual(apiSync.listSyncFields('basecamp'), ['title', 'description', 'comments', 'basecampPeople', 'checklists', 'attachments', 'dueDate', 'startDate', 'dueComplete']);
  assert.notEqual(syncSourceKey(source), syncSourceKey({ ...source, url: 'https://3.basecampapi.com/124' }));
  for (const url of ['https://3.basecampapi.com.evil.test/123', 'https://3.basecampapi.com/123?account=2',
    'https://someone@3.basecampapi.com/123', 'http://3.basecampapi.com/123', 'https://3.basecampapi.com/123/projects/77']) {
    assert.throws(() => normalizeSyncSource({ ...source, url }), /Basecamp account ID/);
  }
  assert.throws(() => normalizeSyncSource({ ...source, projectKey: '../77' }), /Basecamp project ID/);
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

test('Trello member Sync reads only the authorized account and the selected list', async () => {
  const { fetchForSync } = await import('../models/lib/apiImport/trellolist.js');
  const listId = 'a'.repeat(24);
  const own = 'b'.repeat(24);
  const other = 'c'.repeat(24);
  const card = (digit, idMembers, idList = listId) => ({ id: digit.repeat(24), idList, idMembers });
  const calls = [];
  let noAccountScope = false;
  const request = async address => {
    const url = new URL(address);
    assert.equal(url.origin, 'https://api.trello.com');
    if (url.pathname === `/1/lists/${listId}`) return { name: 'Project' };
    if (url.pathname === `/1/lists/${listId}/cards`) {
      calls.push(url.searchParams.get('fields').split(','));
      return [card('1', [own]), card('2', [own, other]), card('3', [other]),
        card('4', []), card('5', undefined), card('6', [own], other)];
    }
    assert.equal(url.pathname, '/1/members/me');
    assert.equal(url.searchParams.get('fields'), 'id,email');
    calls.push('me');
    if (noAccountScope) throw Object.assign(new Error('Unauthorized'), { status: 401 });
    return { id: own, email: ' Pat@Example.Test ' };
  };
  const credentials = { key: 'key', token: 'token' };
  const ordinarySync = await fetchForSync(credentials, listId, request, ['title']);
  assert.equal(ordinarySync.memberSnapshots, undefined);
  assert.ok(!calls[0].includes('idMembers'));
  assert.equal(calls.length, 1);
  const synced = await fetchForSync(credentials, listId, request, ['trelloPeople']);
  assert.deepEqual(calls[1].slice(-2), ['idMembers', 'idList']);
  assert.equal(calls[2], 'me');
  assert.deepEqual(synced.memberSnapshots, new Map([
    ['1'.repeat(24), { emails: ['pat@example.test'], complete: true }],
    ['2'.repeat(24), { emails: ['pat@example.test'], complete: false }],
    ['3'.repeat(24), { emails: [], complete: false }],
    ['4'.repeat(24), { emails: [], complete: true }],
  ]));
  noAccountScope = true;
  const hidden = await fetchForSync(credentials, listId, request, ['trelloPeople']);
  assert.deepEqual(hidden.memberSnapshots.get('1'.repeat(24)), { emails: [], complete: false });
});

test('Trello write-back verifies the selected list before updating a card', async () => {
  const { updateCard } = await import('../models/lib/apiImport/trellolist.js');
  const credentials = { key: 'fixture-key', token: 'fixture-token' };
  const listId = 'aaaaaaaaaaaaaaaaaaaaaaaa';
  const card = { id: 'bbbbbbbbbbbbbbbbbbbbbbbb', idList: listId, name: 'Pump', desc: 'Old text', closed: false };
  const requests = [];
  const request = async (url, options) => {
    assert.ok(!url.includes(credentials.key) && !url.includes(credentials.token));
    requests.push(options.method);
    return { ...card, ...options.body };
  };
  const updated = await updateCard(credentials, listId.toUpperCase(), card, request, { desc: '' },
    async () => { requests.push('fence'); });
  assert.equal(updated.desc, '');
  assert.deepEqual(requests, ['GET', 'fence', 'PUT']);
  await assert.rejects(updateCard(credentials, listId, card, async () => ({ ...card, idList: 'cccccccccccccccccccccccc' }),
    { closed: true }, async () => assert.fail('the write fence ran for a moved card')), /card changed/);
});

test('Trello Sync timestamps retain the time and distinguish missing and cleared values', async () => {
  const { addTrelloSyncDates } = await import('../models/lib/trelloListApiFormat.js');
  const tasks = [{ externalId: 'a' }];
  const fields = ['startDate', 'dueDate'];
  const cards = [{ id: 'a', start: null, due: '2028-03-01T14:25:00Z' }];
  assert.deepEqual(addTrelloSyncDates({ cards }, tasks, fields),
    [{ externalId: 'a', startDate: '', dueDate: '2028-03-01T14:25:00.000Z' }]);
  delete cards[0].start;
  cards[0].due = '2028-02-30T14:25:00.000Z';
  assert.deepEqual(addTrelloSyncDates({ cards }, tasks, ['startDate']), tasks);
  assert.throws(() => addTrelloSyncDates({ cards }, tasks, fields), /invalid due date/);
});

test('list Sync uses the same supported fields in its picker, save method and schema', async () => {
  const { SYNC_CAPABLE_SOURCES, WRITE_BACK_SOURCES, LIST_SYNC_FIELDS, listSyncFields } = await load('models/lib/apiSyncSources.js');
  assert.deepEqual(listSyncFields('onenote'), ['title', 'description', 'subtasks']);
  assert.ok(listSyncFields('jira').includes('labels'));
  assert.ok(listSyncFields('openproject').includes('labels'));
  assert.ok(listSyncFields('openproject').includes('budget'));
  assert.ok(listSyncFields('openproject').includes('derivedDueDate'));
  assert.deepEqual(listSyncFields('trellolist'), ['title', 'description', 'startDate', 'dueDate', 'trelloPeople']);
  assert.deepEqual(listSyncFields('planka'), ['title', 'description', 'comments', 'labels', 'dueDate', 'dueComplete', 'spentTime', 'checklists', 'plankaPeople']);
  assert.ok(WRITE_BACK_SOURCES.every(type => SYNC_CAPABLE_SOURCES.includes(type)));
  assert.deepEqual(LIST_SYNC_FIELDS, [...new Set(SYNC_CAPABLE_SOURCES.flatMap(listSyncFields))]);
});

test('Sync provider capabilities reuse API import lookup and keep directions consistent', () => {
  const { apiImportService } = require('../models/lib/apiImportServices');
  for (const type of apiSync.SYNC_CAPABLE_SOURCES) {
    const provider = apiSync.listSyncProvider(type);
    const service = apiImportService(type);
    assert.equal(provider.projectLookup, Boolean(service));
    assert.equal(Boolean(provider.writeBack), apiSync.WRITE_BACK_SOURCES.includes(type));
    if (service && type !== 'trellolist') assert.equal(provider.name, service.name);
  }
  assert.equal(apiSync.listSyncProvider('github').writeBack, undefined);
  assert.deepEqual(apiSync.listSyncProvider('gitlab').writeBack, []);
  assert.equal(apiSync.listSyncProvider('googlekeep').archiveMissing, false);
  assert.equal(apiSync.listSyncProvider('constructor'), null);
});

test('Deck API retrieves the selected board and refuses incomplete or mixed snapshots', async () => {
  const { list, fetch, fetchForSync, listSyncStacks } = await import('../models/lib/apiImport/deck.js');
  const { parseNextcloudDeck } = await import('../models/lib/externalParsers.js');
  const url = 'https://cloud.example/nextcloud';
  const base = url + '/index.php/apps/deck/api/v1.0/boards';
  const credentials = apiSync.apiSyncCredentials('deck', { url }, { username: 'member', token: 'fixture' });
  assert.throws(() => apiSync.apiSyncCredentials('deck', { url }, { token: 'fixture' }), /username/);
  const stack = documents.deck.stacks[0];
  const responses = {
    [base]: [{ id: 7, title: 'Deck' }, { id: 8, title: 'Archived', archived: true }],
    [base + '/7']: { id: 7, title: 'Deck' },
    [base + '/7/stacks']: [stack],
  };
  const request = async (target, options) => {
    assert.equal(options.method, 'GET');
    assert.equal(options.headers.Authorization, 'Basic ' + Buffer.from('member:fixture').toString('base64'));
    assert.equal(options.headers['OCS-APIRequest'], 'true');
    assert.ok(Object.hasOwn(responses, target), target);
    return responses[target];
  };
  assert.deepEqual(await list(credentials, request), [{ id: '7', name: 'Deck' }]);
  const { tasks } = parseNextcloudDeck(await fetch(credentials, '7', request));
  assert.deepEqual(tasks.map(({ externalId, dueDate, dueComplete }) => [externalId, dueDate, dueComplete]),
    [['101', '2026-12-01T08:00:00.000Z', true], ['102', '', false]]);
  await assert.rejects(fetch(credentials, '../7', request), /Choose a Nextcloud Deck board/);
  responses[base + '/7/stacks'] = [stack, {
    ...stack, id: 13, title: 'Done', cards: [{ ...stack.cards[0], id: 103, stackId: 13 }],
  }, { ...stack, id: 14, deletedAt: 123, cards: [] }, { id: 15, boardId: 7, title: 'Empty' }];
  assert.deepEqual(await listSyncStacks(credentials, '7', request), [
    { id: '7/12', name: 'Doing' }, { id: '7/13', name: 'Done' }, { id: '7/15', name: 'Empty' },
  ]);
  assert.deepEqual(parseNextcloudDeck(await fetchForSync(credentials, '7/13', request)).tasks.map(task => task.externalId),
    ['103']);
  assert.deepEqual((await fetchForSync(credentials, '7/15', request)).stacks[0].cards, []);
  for (const id of ['7/14', '7/99']) {
    await assert.rejects(fetchForSync(credentials, id, request), /selected active stack/);
  }
  await assert.throws(() => fetchForSync(credentials, '7/12/13', request), /board and stack/);
  for (const invalid of [{ ...stack, cards: null }, { ...stack, cards: {} }, { ...stack, boardId: 8 },
    { ...stack, cards: [{ ...stack.cards[0], stackId: 13 }] },
    { ...stack, cards: [stack.cards[0], stack.cards[0]] }]) {
    responses[base + '/7/stacks'] = [invalid];
    await assert.rejects(fetch(credentials, '7', request), /complete (stacks|cards)/);
  }
  responses[base + '/7'] = { id: 8 };
  await assert.rejects(fetch(credentials, '7', request), /selected active board/);
});

test('Kanboard API imports active and closed tasks and checks JSON-RPC responses', async () => {
  const { list, fetch } = await import('../models/lib/apiImport/kanboard.js');
  const { parseKanboard } = await import('../models/lib/externalParsers.js');
  const { syncSourceKey } = require('../models/lib/listSyncSourceIdentity.js');
  const url = 'https://kanboard.example/tools';
  const source = { type: 'kanboard', url, projectKey: '7' };
  const sign = apiSync.apiSyncCredentials('kanboard', source, { username: 'jsonrpc', token: 'fixture' });
  assert.equal(syncSourceKey(source), syncSourceKey({ ...source, url: url + '/jsonrpc.php' }));
  const response = {
    getAllProjects: [{ id: '7', name: 'Board' }],
    getProjectById: { id: '7', name: 'Board' },
    getColumns: [{ id: 1, title: 'Doing' }],
    getAllCategories: [], getTaskTags: {}, getTaskMetadata: {}, getAllTaskFiles: [],
    getAllSubtasks: [], getAllComments: [], getAllTaskLinks: [], getAllExternalTaskLinks: [],
    getAllSwimlanes: [],
  };
  const calls = [];
  const request = async (target, options) => {
    assert.equal(target, url + '/jsonrpc.php');
    assert.equal(options.method, 'POST');
    assert.equal(options.headers.Authorization, 'Basic ' + Buffer.from('jsonrpc:fixture').toString('base64'));
    const { id, method, params } = options.body;
    if (params?.task_id) assert.ok([101, 102].includes(params.task_id));
    else if (method !== 'getAllProjects') assert.equal(params.project_id, 7);
    calls.push([method, id]);
    return { jsonrpc: '2.0', id, result: method === 'getAllTasks'
      ? [{ ...documents.kanboard.tasks[1 - params.status_id], project_id: '7' }] : response[method] };
  };
  assert.deepEqual(await list(sign, request), [{ id: '7', name: 'Board' }]);
  assert.deepEqual(await list({ ...sign, username: 'member' }, async (_target, { body }) => {
    assert.equal(body.method, 'getMyProjects');
    return { jsonrpc: '2.0', id: body.id, result: response.getAllProjects };
  }), [{ id: '7', name: 'Board' }]);
  const { tasks } = parseKanboard(await fetch(sign, '7', request));
  assert.deepEqual(tasks.map(t => [t.externalId, t.archived, t.dueDate]),
    [['101', false, new Date(1796112000000).toISOString()], ['102', true, '']]);
  assert.equal(tasks[1].startDate, '');
  assert.equal(new Set(calls.slice(1).map(([, id]) => id)).size, 20);
  await assert.rejects(fetch(sign, '7', async (_target, { body }) =>
    ({ jsonrpc: '2.0', id: body.id + 1, result: { id: 7 } })), /valid result/);
  response.getColumns = [];
  await assert.rejects(fetch(sign, '7', request), /complete project/);
});

test('Kanboard write-back checks the remote snapshot and local fence before updating', async () => {
  const { updateTask } = await import('../models/lib/apiImport/kanboard.js');
  const sign = { url: 'https://kanboard.example', username: 'jsonrpc', token: 'fixture' };
  const task = { id: '42', project_id: '7', title: 'Old', description: 'Old body', is_active: '1' };
  const changes = { title: 'New', description: '' };
  for (const [current, localCurrent, accepted] of [
    [task, true, true], [task, false, false], [{ ...task, project_id: '8' }, true, false],
    [{ ...task, title: 'Remote edit' }, true, false], [{ ...task, is_active: '0' }, true, false],
  ]) {
    const methods = [];
    let fence = 0;
    const result = await updateTask(sign, '7', task, async (_target, { body }) => {
      methods.push(body.method);
      const value = body.method === 'updateTask' ? true : methods.length > 1 ? { ...task, ...changes } : current;
      if (body.method === 'updateTask') assert.deepEqual(body.params, { id: 42, ...changes });
      return { jsonrpc: '2.0', id: body.id, result: value };
    }, changes, async () => { fence += 1; return localCurrent; });
    assert.equal(result, accepted);
    assert.deepEqual(methods, accepted ? ['getTask', 'updateTask', 'getTask'] : ['getTask']);
    assert.equal(fence, current === task ? 1 : 0);
  }
  await assert.rejects(updateTask(sign, '7', task, async (_target, { body }) =>
    ({ jsonrpc: '2.0', id: body.id, result: body.method === 'updateTask' ? true : task }), changes, async () => true),
  /did not confirm/);
});

test('imported status hints require one exact status per list and one list per status', () => {
  const { statusIdsByList, importedStatusHint, importedSyncCard } = require('../models/lib/importSyncMappings');
  const statusIds = statusIdsByList([
    ['Ready', 7], ['Ready', '7'], ['Unknown', 8], ['Unknown', undefined],
    ['Mixed', 9], ['Mixed', 10], ['Duplicate name 1', '11'], ['Duplicate name 2', '11'],
    ['Invalid', '12x'], ['Unsafe', Number.MAX_SAFE_INTEGER + 2],
  ]);
  assert.deepEqual([...statusIds], [['Ready', '7']]);
  const source = { type: 'jira', projectKey: 'TEAM', url: 'https://tracker.example' };
  const key = JSON.stringify(['jira', 'https://tracker.example', 'TEAM']);
  assert.deepEqual(importedStatusHint(source, statusIds.get('Ready')),
    { importSyncStatus: { sourceKey: key, statusId: '7' } });
  assert.deepEqual(importedSyncCard(source, 'TEAM-1'),
    { syncSourceType: 'jira', syncSourceKey: key, syncExternalId: 'TEAM-1' });
  assert.deepEqual(importedSyncCard(source, {}), {});
  assert.deepEqual(importedSyncCard(undefined, 'TEAM-1'), {});
});

test('board setup only selects unconfigured lists with an unoccupied imported status', () => {
  const { importedStatusHint, importedSyncCandidates } = require('../models/lib/importSyncMappings');
  const source = { type: 'jira', projectKey: 'TEAM', url: 'https://tracker.example' };
  const same = (name, id) => ({ name, ...importedStatusHint(source, id) });
  const retained = same('Ready', '1');
  const result = importedSyncCandidates(source, [
    retained,
    { ...same('Archived', '1'), archived: true },
    same('Duplicate A', '2'),
    same('Duplicate B', '2'),
    same('Occupied', '3'),
    { name: 'Existing', syncSource: { ...source, statusId: '3', enabled: false } },
    { ...same('Already configured', '4'), syncSource: { ...source, statusId: '4' } },
    { name: 'Other project', ...importedStatusHint({ ...source, projectKey: 'OTHER' }, '5') },
    { name: 'Manual list' },
  ]);
  assert.deepEqual(result, [retained]);
});

test('Kanboard maps columns across swimlanes and skips write-back after a task moves', async () => {
  const { fetchForSync, listSyncKanboardColumns, updateTask } = await import('../models/lib/apiImport/kanboard.js');
  const credentials = { url: 'https://kanboard.example/tools', username: 'operator', token: 'fixture' };
  const task = { id: '30', project_id: '8', column_id: '20', swimlane_id: '1', title: 'Review', is_active: '1' };
  const request = async (url, { body }) => {
    assert.equal(url, credentials.url + '/jsonrpc.php');
    const result = {
      getProjectById: { id: '8', name: 'Project' },
      getColumns: [{ id: '20', project_id: '8', title: 'Review' }, { id: 21, project_id: 8, title: 'Ready' }],
      getAllSwimlanes: [],
      getAllTasks: body.params?.status_id === 1
        ? [task, { ...task, id: '31', column_id: '21' }]
        : [{ ...task, id: '32', swimlane_id: '2', is_active: '0' }],
      getTask: { ...task, column_id: '21' },
    };
    assert.ok(Object.hasOwn(result, body.method), body.method);
    return { jsonrpc: '2.0', id: body.id, result: result[body.method] };
  };
  assert.deepEqual(await listSyncKanboardColumns(credentials, '8', request),
    [{ id: '8/20', name: 'Review' }, { id: '8/21', name: 'Ready' }]);
  assert.deepEqual((await fetchForSync(credentials, '8/20', request)).tasks.map(row => row.id), ['30', '32']);
  assert.deepEqual((await fetchForSync(credentials, '8/21', request)).tasks.map(row => row.id), ['31']);
  assert.equal((await fetchForSync(credentials, '8', request)).tasks.length, 3);
  await assert.rejects(() => fetchForSync(credentials, '8/22', request), /did not confirm the selected column/);
  assert.equal(await updateTask(credentials, '8/20', task, request, { title: 'New' }, () => true), false);
});

test('Tasks.org CalDAV reports map stable task UIDs without accepting incomplete collections', async () => {
  const { fetch, list, readCalDavCalendarData } = await load('models/lib/apiImport/tasksorgcaldav.js');
  const { parseTasksOrgCalDav } = await load('models/lib/externalParsers.js');
  const { validateListSyncTasks } = await load('models/lib/listSyncReconcile.js');
  const credentials = { url: 'https://calendar.example.test/dav/alice/tasks', username: 'alice', token: 'fixture-secret' };
  const path = '/dav/alice/tasks/';
  const report = rows => '<D:multistatus xmlns:D="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav">' +
    rows.join('') + '</D:multistatus>';
  const response = (href, calendarData, status = 200) =>
    `<D:response><D:href>${href}</D:href><D:propstat><D:prop><C:calendar-data><![CDATA[${calendarData}]]></C:calendar-data></D:prop><D:status>HTTP/1.1 ${status} status</D:status></D:propstat></D:response>`;
  const calendar = (...todo) => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'BEGIN:VTODO', ...todo,
    'END:VTODO', 'END:VCALENDAR'].join('\r\n');
  const parent = calendar('UID:cal-parent@example.test', 'SUMMARY:Renamed parent', 'DTSTART:20261214T130000Z');
  const child = calendar('UID:cal-child@example.test', 'SUMMARY:Child', 'RELATED-TO:cal-parent@example.test',
    'DUE:20261215', 'STATUS:COMPLETED');
  const rows = [response(path + 'parent.ics', parent), response(path + 'child.ics', child)];
  assert.deepEqual(readCalDavCalendarData('\uFEFF' + report(rows), new URL(credentials.url + '/')),
    readCalDavCalendarData(report(rows), new URL(credentials.url + '/')));
  assert.deepEqual(await list(credentials), [{ id: 'calendar', name: 'tasks' }]);
  const raw = await fetch(credentials, 'calendar', async (url, options) => {
    assert.equal(url, credentials.url + '/');
    assert.equal(options.method, 'REPORT');
    assert.equal(options.xmlReport, true);
    assert.equal(options.binary, true);
    assert.equal(options.headers.Depth, '1');
    assert.equal(Buffer.from(options.headers.Authorization.slice(6), 'base64').toString(), 'alice:fixture-secret');
    assert.match(options.body, /name="VTODO"/);
    return { buffer: Buffer.from(report(rows)) };
  });
  const { tasks } = parseTasksOrgCalDav(raw, { forSync: true });
  assert.doesNotThrow(() => validateListSyncTasks(tasks));
  assert.equal(tasks[0].externalId, 'cal-parent@example.test');
  assert.equal(tasks[0].startDate, '2026-12-14T13:00:00.000Z');
  assert.equal(tasks[1].parent_ref, tasks[0].externalId);
  assert.equal(tasks[1].dueComplete, true);
  assert.equal(tasks[1].dueDate, '2026-12-15T00:00:00.000Z');
  for (const invalid of [
    report([response(path + 'hidden.ics', child, 403)]),
    report([response('/other/foreign.ics', child)]),
    report([rows[0], rows[0]]),
    '<!DOCTYPE xml>' + report(rows),
    ' \uFEFF' + report(rows),
    report(rows).replace('</D:multistatus>', '</D:wrong>'),
  ]) {
    assert.throws(() => readCalDavCalendarData(invalid, new URL(credentials.url + '/')), /CalDAV/);
  }
  assert.throws(() => parseTasksOrgCalDav({ name: 'tasks', calendarData: [parent, parent] }), /duplicate UID/);
  assert.deepEqual(parseTasksOrgCalDav({ name: 'tasks', calendarData: [] }).tasks, []);
  const dates = parseTasksOrgCalDav({ name: 'tasks', calendarData: [
    calendar('UID:gap', 'DTSTART;TZID=America/New_York:20070311T023000',
      'DUE;TZID=America/New_York:20071104T013000'),
    calendar('UID:summer', 'DTSTART;TZID=Europe/Helsinki:20260712T090000', 'DUE:20260713'),
  ] }, { forSync: true }).tasks;
  assert.equal(dates[0].startDate, '2007-03-11T07:30:00.000Z');
  assert.equal(dates[0].dueDate, '2007-11-04T05:30:00.000Z');
  assert.equal(dates[1].startDate, '2026-07-12T06:00:00.000Z');
  assert.equal(dates[1].dueDate, '2026-07-13T00:00:00.000Z');
  assert.throws(() => parseTasksOrgCalDav({ name: 'tasks', calendarData: [
    calendar('UID:unknown-zone', 'DTSTART;TZID=Unknown/Zone:20260712T090000'),
  ] }), /invalid task date/);
  assert.equal(apiSync.listSyncProvider('tasksorgcaldav').archiveMissing, false);
});

test('Tasks.org CalDAV keeps one stable series card when recurrence has exceptions', async () => {
  const { parseTasksOrgCalDav } = await load('models/lib/externalParsers.js');
  const begin = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'BEGIN:VTODO', 'UID:weekly-task',
    'SUMMARY:Weekly task', 'DTSTART:20261214T130000Z', 'DUE:20261215T130000Z', 'RRULE:FREQ=WEEKLY'];
  const end = ['END:VTODO', 'END:VCALENDAR'];
  const parse = lines => parseTasksOrgCalDav({ name: 'tasks', calendarData: [lines.join('\r\n')] }, { forSync: true });
  const simple = parse([...begin, ...end]);
  assert.equal(simple.tasks[0].recurrence, 'weekly');
  assert.deepEqual(simple.unsupported, []);
  const { recurrence, ...seriesCard } = simple.tasks[0];
  for (const lines of [
    [...begin, 'EXDATE:20261221T130000Z', ...end],
    [...begin, 'RDATE:20261222T130000Z', ...end],
    [...begin, 'END:VTODO', 'BEGIN:VTODO', 'UID:weekly-task',
      'RECURRENCE-ID:20261221T130000Z', 'DTSTART:20261222T130000Z', 'SUMMARY:Rescheduled occurrence', ...end],
  ]) {
    const parsed = parse(lines);
    assert.deepEqual(parsed.tasks, [seriesCard]);
    assert.equal(parsed.unsupported.length, 1);
    assert.match(parsed.unsupported[0].reason, /CalDAV recurrence exceptions/);
  }
});

test('Tasks.org CalDAV derives due dates from task durations', async () => {
  const { parseTasksOrgCalDav } = await load('models/lib/externalParsers.js');
  const parse = lines => parseTasksOrgCalDav({ name: 'tasks', calendarData: [
    ['BEGIN:VCALENDAR', 'VERSION:2.0', 'BEGIN:VTODO', 'UID:dated-task', ...lines,
      'END:VTODO', 'END:VCALENDAR'].join('\r\n'),
  ] }, { forSync: true }).tasks[0];

  for (const [start, duration, due] of [
    ['DTSTART;TZID=Europe/Helsinki:20260328T090000', 'P1D', '2026-03-29T06:00:00.000Z'],
    ['DTSTART;TZID=Europe/Helsinki:20260328T090000', 'PT24H', '2026-03-29T07:00:00.000Z'],
    ['DTSTART;TZID=Europe/Helsinki:20261024T090000', 'P1DT2H', '2026-10-25T09:00:00.000Z'],
    ['DTSTART;VALUE=DATE:20261229', 'P1W', '2027-01-05T00:00:00.000Z'],
    ['DTSTART:20261214T130000Z', '+PT1H15M8S', '2026-12-14T14:15:08.000Z'],
  ]) assert.equal(parse([start, 'DURATION:' + duration]).dueDate, due);

  for (const duration of ['P', 'PT', 'P0D', '-P1D', 'P1W1D', 'PT1H1S', 'P9999999999999D']) {
    assert.throws(() => parse(['DTSTART:20261214T130000Z', 'DURATION:' + duration]), /invalid task duration/);
  }
  assert.throws(() => parse(['DURATION:PT1H']), /invalid task duration/);
  assert.throws(() => parse(['DTSTART;VALUE=DATE:20261214', 'DURATION:PT24H']), /invalid task duration/);
  assert.throws(() => parse(['DTSTART:20261214T130000Z', 'DUE:20261215T130000Z', 'DURATION:P1D']), /conflicting/);
  assert.equal(parse(['DTSTART:20261214T130000Z']).dueDate, '');
});

test('Tasks.org CalDAV export creates stable, separate task resources without overwrites', async () => {
  const { createTasks } = await load('models/lib/apiImport/tasksorgcaldav.js');
  const { parseExportScope } = require('../models/lib/exportFields');
  for (const prefix of ['sync-', 'sync-replacement-']) {
    const cardId = prefix + 'a'.repeat(64);
    assert.deepEqual(parseExportScope({ cardId }), { cardId });
    assert.deepEqual(parseExportScope({ listId: cardId }), {});
  }
  assert.deepEqual(parseExportScope({ cardId: 'sync-' + 'a'.repeat(65) }), {});
  const { parseTasksOrgCalDav } = await load('models/lib/externalParsers.js');
  const credentials = { url: 'https://calendar.example.test/dav/alice/tasks', username: 'alice', token: 'fixture-secret' };
  const title = 'Review ' + 'ä'.repeat(65) + '\r\nBEGIN:VEVENT';
  const cards = [
    { cardId: 'parent', title, description: 'First\nSecond', dueAt: new Date('2026-12-15T13:00:00Z') },
    { cardId: 'child', title: 'Child', dueComplete: true, endAt: new Date('2026-12-14T13:00:00Z'), parentId: 'parent' },
  ];
  const requests = [];
  const first = await createTasks(credentials, 'calendar', cards, async (url, options) => {
    requests.push({ url, options });
    assert.equal(options.method, 'PUT');
    assert.equal(options.headers['If-None-Match'], '*');
    assert.equal(options.emptyStatus, 201);
    assert.ok(options.body.split('\r\n').every(line => Buffer.byteLength(line) <= 75));
    assert.match(url, /^https:\/\/calendar\.example\.test\/dav\/alice\/tasks\/wekan-[a-f0-9]{64}\.ics$/);
  }, async () => true);
  assert.equal(first.created.length, 2);
  const { tasks } = parseTasksOrgCalDav({ name: 'tasks', calendarData: requests.map(row => row.options.body) });
  assert.equal(tasks[0].title, title.replace('\r\n', '\n'));
  assert.equal(tasks[0].date_due, '2026-12-15T13:00:00.000Z');
  assert.equal(tasks[1].parent_ref, tasks[0].externalId);
  assert.equal(tasks[1].due_complete, true);
  const rejected = await createTasks(credentials, 'calendar', cards, async (url) => {
    assert.equal(url, requests[0].url);
    throw Object.assign(new Error('Already exists'), { status: 412 });
  }, async () => true);
  assert.deepEqual(rejected, { created: [], stoppedAt: 'parent', status: 412, outcome: 'rejected', remaining: 1 });
  const denied = await createTasks(credentials, 'calendar', cards, async () => assert.fail('Unexpected write'), async () => false);
  assert.equal(denied.status, 403);
});

test('Board Sync suggests unique imported columns and respects configured nested targets', () => {
  const { importedColumnCandidates, importedStatusHint } = require('../models/lib/importSyncMappings');
  const source = { type: 'vikunjaapi', url: 'https://vikunja.example.test', projectKey: '42' };
  const hint = id => importedStatusHint(source, id);
  const existing = projectKey => ({ ...source, projectKey, enabled: false });
  const retained = hint('5/1');
  assert.deepEqual(importedColumnCandidates(source, [
    retained,
    { ...hint('5/1'), archived: true },
    { syncSource: existing('421/5/1') },
    { syncSource: { ...existing('42/5/1'), url: 'https://other.example.test' } },
    hint('5/2'), hint('5/2'),
    hint('5/3'), { syncSource: existing('42/5/3') },
    { ...hint('5/4'), syncSource: existing('42/6/4') },
    importedStatusHint(existing('43'), '5/5'),
  ]), [retained]);
});
