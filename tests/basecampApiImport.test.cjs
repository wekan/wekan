'use strict';

// Basecamp import from its API: the client (models/lib/apiImport/basecamp.js)
// with a fake request, and the parser (models/lib/basecampApiFormat.js). The
// fixtures follow the JSON bc3-api documents (sections/projects.md,
// card_tables.md, card_table_cards.md, todolists.md, todos.md, comments.md).
// Run: node tests/basecampApiImport.test.cjs

const assert = require('node:assert/strict');

const ROOT = 'https://3.basecampapi.com/999999999';
const ana = { id: 1, name: 'Ana Smith', email_address: 'ana@example.com' };
const ben = { id: 2, name: 'Ben Jones', email_address: 'ben@example.com' };

const cardsOfTriage = [{
  id: 501, title: 'New landing page', content: '<div>First <b>draft</b> &amp; images<br>Line two</div><ul><li>one</li><li>two</li></ul>',
  due_on: '2026-11-01', completed: false, assignees: [ana, ben], creator: ana, created_at: '2026-10-01T09:00:00.000Z',
  steps: [{ id: 9, title: 'Sketch', completed: true }, { id: 10, title: 'Review', completed: false }, { title: '' }],
  comments_count: 2, comments_url: `${ROOT}/buckets/77/recordings/501/comments.json`,
}];
const cardsOfDone = [{ id: 502, title: 'Logo', content: '<p>Done &#8212; shipped&nbsp;now</p>', due_on: '2026-09-01', completed: true,
  assignees: [], comments_count: 0, comments_url: `${ROOT}/buckets/77/recordings/502/comments.json` }];

function routes() {
  return {
    [`${ROOT}/projects.json?page=1`]: [{ id: 77, name: 'Website' }, { id: 78, name: '  ' }, { name: 'no id' }],
    [`${ROOT}/projects.json?page=2`]: [{ id: 79, name: 'Office' }],
    [`${ROOT}/projects.json?page=3`]: [],
    [`${ROOT}/projects/77.json`]: { id: 77, name: 'Website', created_at: '2026-01-01T00:00:00.000Z', dock: [
      { id: 300, name: 'kanban_board', title: 'Card Table', enabled: true },
      { id: 400, name: 'todoset', title: 'To-dos', enabled: true },
      { id: 500, name: 'message_board', title: 'Message Board', enabled: true },
      { id: 301, name: 'kanban_board', title: 'Off', enabled: false },
    ] },
    [`${ROOT}/card_tables/300.json`]: { id: 300, title: 'Design', type: 'Kanban::Board', lists: [
      { id: 31, title: 'Triage', type: 'Kanban::Triage', cards_url: `${ROOT}/buckets/77/card_tables/lists/31/cards.json` },
      { id: 32, title: 'Done', type: 'Kanban::DoneColumn' },
      { id: 33, title: 'Not now', type: 'Kanban::NotNowColumn' },
    ] },
    [`${ROOT}/card_tables/lists/31/cards.json?page=1`]: cardsOfTriage,
    [`${ROOT}/card_tables/lists/31/cards.json?page=2`]: [],
    [`${ROOT}/card_tables/lists/32/cards.json?page=1`]: cardsOfDone,
    [`${ROOT}/card_tables/lists/32/cards.json?page=2`]: [],
    [`${ROOT}/card_tables/lists/33/cards.json?page=1`]: [],
    [`${ROOT}/buckets/77/recordings/501/comments.json?page=1`]: [
      { id: 1, content: '<div>Looks <em>good</em></div>', creator: ben, created_at: '2026-10-02T10:00:00.000Z' }],
    [`${ROOT}/buckets/77/recordings/501/comments.json?page=2`]: [
      { id: 2, content: '<div>Thanks</div>', creator: ana, created_at: '2026-10-02T11:00:00.000Z' }],
    [`${ROOT}/buckets/77/recordings/501/comments.json?page=3`]: [],
    [`${ROOT}/todosets/400/todolists.json?page=1`]: [{ id: 41, title: 'Launch', name: 'Launch' }],
    [`${ROOT}/todosets/400/todolists.json?page=2`]: [],
    [`${ROOT}/todolists/41/todos.json?page=1`]: [{ id: 601, content: 'Write press release', title: 'Write press release',
      description: '<div>For &lt;all&gt; media</div>', starts_on: '2026-10-10', due_on: '2026-10-20', completed: false,
      assignees: [ben], created_at: '2026-10-05T08:00:00.000Z', comments_count: 0 }],
    [`${ROOT}/todolists/41/todos.json?page=2`]: [],
    [`${ROOT}/todolists/41/todos.json?completed=true&page=1`]: [{ id: 602, content: 'Book venue', title: 'Book venue',
      description: '', due_on: '2026-09-15', completed: true, assignees: [], comments_count: 1,
      comments_url: 'https://evil.example/999999999/recordings/602/comments.json' }],
    [`${ROOT}/todolists/41/todos.json?completed=true&page=2`]: [],
  };
}

function fakeRequest(table = routes()) {
  const calls = [];
  const request = async (url, options) => {
    calls.push({ url, options });
    if (!(url in table)) { const error = new Error(`404 ${url}`); error.status = 404; throw error; }
    return JSON.parse(JSON.stringify(table[url]));
  };
  return { request, calls };
}

async function main() {
  const { mappedListSourceKeyPattern, syncDetailSourceKey, syncSourceKey } = require('../models/lib/listSyncSourceIdentity');
  const scope = projectKey => syncSourceKey({ type: 'basecamp', url: ROOT, projectKey });
  const oldColumn = scope('77/31');
  assert.equal(syncDetailSourceKey(scope('77/32'), oldColumn), oldColumn);
  assert.equal(syncDetailSourceKey(scope('78/32'), oldColumn), scope('78/32'));
  assert.equal(mappedListSourceKeyPattern(scope('77/todos/41')), undefined);

  const client = await import('../models/lib/apiImport/basecamp.js');
  const { parseBasecampApi, basecampText, MAX_BASECAMP_TASKS } = await import('../models/lib/basecampApiFormat.js');
  const credentials = { account: '999999999', token: 'secret-token' };

  {
    const { default: run } = await import('../releases/live-tests/basecamp-import.mjs');
    const table = routes();
    table[ROOT + '/projects.json?page=1'].unshift({ id: 76, name: 'Earlier project' });
    const { request, calls } = fakeRequest(table);
    const logs = [];
    const env = {
      WEKAN_LIVE_BASECAMP_ACCOUNT: credentials.account,
      WEKAN_LIVE_BASECAMP_TOKEN: credentials.token,
      WEKAN_LIVE_BASECAMP_PROJECT: '77',
      WEKAN_LIVE_BASECAMP_REQUIRE_BOTH_TOOLS: '1',
      WEKAN_LIVE_BASECAMP_COMPARE_SYNC: '1',
    };
    assert.equal(await run({ env, request, log: message => logs.push(message) }), 'passed');
    assert.ok(calls.some(call => call.url.endsWith('/projects/77.json')));
    assert.ok(!calls.some(call => call.url.endsWith('/projects/76.json')));
    assert.doesNotMatch(logs.join('\n'), /Website|999999999|secret-token/);
    assert.ok(logs.some(message => message.includes('agree on titles, dates and completion')));
    let columnReads = 0;
    await assert.rejects(run({ env, log() {}, async request(url, options) {
      const rows = await request(url, options);
      if (url.endsWith('/lists/31/cards.json?page=1') && ++columnReads === 2) rows[0].completed = true;
      return rows;
    } }), /agree on titles, dates and completion/);
    await assert.rejects(run({ env: { ...env, WEKAN_LIVE_BASECAMP_PROJECT: '80' }, request, log() {} }),
      /selected project is visible/);
    for (const [mapping, listId, endpoints] of [
      ['31', 31, ['/card_tables/lists/31/cards.json?page=1']],
      ['todos/41', 41, ['/todolists/41/todos.json?page=1', '/todolists/41/todos.json?completed=true&page=1']],
    ]) {
      for (const endpoint of endpoints) table[ROOT + endpoint] = table[ROOT + endpoint].map(item => ({
        ...item, parent: { id: listId }, bucket: { id: 77 },
      }));
      assert.equal(await run({ env: { ...env, WEKAN_LIVE_BASECAMP_SYNC_MAPPING: mapping }, request, log() {} }), 'passed');
    }
    await assert.rejects(run({ env: { ...env, WEKAN_LIVE_BASECAMP_SYNC_MAPPING: '32/41' }, request, log() {} }),
      /mapping is a column ID or todos/);
    await assert.rejects(run({ env: { ...env, WEKAN_LIVE_BASECAMP_SYNC_MAPPING: '99' }, request, log() {} }),
      /selected mapping exists once/);
    table[ROOT + '/projects/77.json'].dock = table[ROOT + '/projects/77.json'].dock.filter(tool => tool.name !== 'todoset');
    await assert.rejects(run({ env, request, log() {} }), /to-do list contains to-dos/);
  }

  {
    const { request, calls } = fakeRequest();
    const document = await client.fetchForSync(credentials, '77', request);
    const { tasks } = parseBasecampApi(document);
    assert.deepEqual(tasks.map(task => task.externalId), ['501', '502', '601', '602']);
    assert.equal(tasks[0].dueDate, '2026-11-01');
    assert.equal(tasks[2].startDate, '2026-10-10');
    assert.ok(!calls.some(call => call.url.includes('/comments.json')));
    const { planListSyncReconcile } = await import('../models/lib/listSyncReconcile.js');
    const card = { _id: 'existing', syncExternalId: '501', title: 'Old title' };
    const plan = planListSyncReconcile({ externalTasks: tasks, existingCards: [card] });
    assert.equal(plan.toUpdate[0].cardId, card._id);
    assert.ok(plan.toCreate.every(task => task.externalId !== card.syncExternalId));
    for (const [path, replacement, expected] of [
      ['/projects/77.json', { id: 99, dock: [] }, /confirm the project/],
      ['/projects/77.json', { id: 77 }, /confirm the project/],
      ['/card_tables/300.json', { id: 300, lists: [{}] }, /complete card table/],
      ['/card_tables/lists/31/cards.json?page=1', [{ title: 'Missing ID' }], /missing or repeated/],
      ['/card_tables/lists/31/cards.json?page=1', [{ id: 501 }, { id: 501 }], /missing or repeated/],
    ]) {
      const fixture = fakeRequest({ ...routes(), [ROOT + path]: replacement });
      await assert.rejects(client.fetchForSync(credentials, '77', fixture.request), expected);
    }
  }

  for (const [path, replacement, expected] of [
    ['/projects/77.json', { id: 99, dock: [] }, /confirm the project/],
    ['/card_tables/300.json', { id: 301, lists: [] }, /complete card table/],
    ['/card_tables/lists/31/cards.json?page=1', [{ id: 501, parent: { id: 32 } }], /outside the selected column/],
    ['/card_tables/lists/31/cards.json?page=2', [{ id: 501 }], /repeated card or to-do ID/],
    ['/todolists/41/todos.json?page=1', [{ id: 601, bucket: { id: 78 } }], /outside the selected list/],
  ]) {
    const table = { ...routes(), [ROOT + path]: replacement };
    table[ROOT + '/card_tables/lists/31/cards.json?page=3'] = [];
    await assert.rejects(client.fetch(credentials, '77', fakeRequest(table).request), expected);
  }

  // list: pages until an empty one, headers on every call.
  {
    const { request, calls } = fakeRequest();
    const projects = await client.list(credentials, request);
    assert.deepEqual(projects, [{ id: '77', name: 'Website' }, { id: '78', name: '78' }, { id: '79', name: 'Office' }]);
    assert.equal(calls.length, 3, 'paged to the empty third page');
    for (const { url, options } of calls) {
      assert.equal(options.method, 'GET');
      assert.equal(options.headers.Authorization, 'Bearer secret-token');
      assert.equal(options.headers['User-Agent'], 'WeKan (https://wekan.fi)');
      assert.ok(!url.includes('secret-token'), 'the token is never in a URL');
    }
  }

  // Negative: the account must be digits, the token present.
  for (const account of ['1/../x', '../1', 'abc', '', '12 34', '1?x=2']) {
    const { request, calls } = fakeRequest();
    await assert.rejects(client.list({ account, token: 't' }, request), /account id/);
    assert.equal(calls.length, 0, `nothing is requested for account ${JSON.stringify(account)}`);
  }
  await assert.rejects(client.list({ account: '1', token: ' ' }, fakeRequest().request), /access token/);
  await assert.rejects(client.fetch(credentials, '77/../1', fakeRequest().request), /Choose a Basecamp project/);
  await assert.rejects(client.fetch(credentials, '', fakeRequest().request), /Choose a Basecamp project/);

  // fetch: card tables, to-dos, comments only when counted and only from Basecamp.
  const { request, calls } = fakeRequest();
  const data = await client.fetch(credentials, 77, request);
  assert.equal(data.basecamp, true);
  assert.equal(data.project.name, 'Website');
  assert.equal(data.cardTables.length, 1, 'a disabled card table is skipped');
  assert.deepEqual(data.cardTables[0].lists.map(l => [l.title, l.type, l.cards.length]),
    [['Triage', 'Kanban::Triage', 1], ['Done', 'Kanban::DoneColumn', 1], ['Not now', 'Kanban::NotNowColumn', 0]]);
  assert.equal(data.cardTables[0].lists[0].cards[0].comments.length, 2, 'comments are paged');
  assert.equal(data.cardTables[0].lists[1].cards[0].comments.length, 0);
  assert.ok(!calls.some(c => c.url.includes('recordings/502')), 'no comments are fetched for comments_count 0');
  assert.ok(!calls.some(c => c.url.includes('evil.example')), 'a comments_url off Basecamp is not followed');
  assert.deepEqual(data.todolists.map(l => [l.title, l.todos.map(t => t.title)]), [['Launch', ['Write press release', 'Book venue']]]);
  assert.ok(calls.every(c => c.url.startsWith(`${ROOT}/`)));

  assert.equal((await client.fetchForSync(credentials, 77, fakeRequest().request)).memberSnapshots, undefined);
  const memberRoutes = routes();
  memberRoutes[`${ROOT}/card_tables/lists/31/cards.json?page=1`] = [{
    ...cardsOfTriage[0], assignees: [ana, { id: 2, email_address: 'b••@•••.•••' }],
  }];
  delete memberRoutes[`${ROOT}/todolists/41/todos.json?completed=true&page=1`][0].assignees;
  const memberSync = await client.fetchForSync(credentials, 77, fakeRequest(memberRoutes).request, ['basecampPeople']);
  assert.deepEqual(memberSync.memberSnapshots, new Map([
    ['501', { emails: ['ana@example.com'], complete: false }],
    ['502', { emails: [], complete: true }],
    ['601', { emails: ['ben@example.com'], complete: true }],
  ]));

  {
    const { default: run } = await import('../releases/live-tests/basecamp-import.mjs');
    const { request } = fakeRequest(memberRoutes);
    const env = {
      WEKAN_LIVE_BASECAMP_ACCOUNT: credentials.account,
      WEKAN_LIVE_BASECAMP_TOKEN: credentials.token,
      WEKAN_LIVE_BASECAMP_PROJECT: '77',
    };
    for (const [id, visibility] of [['501', 'partial'], ['502', 'empty'], ['601', 'visible']]) {
      const logs = [];
      assert.equal(await run({ request, log: message => logs.push(message),
        env: { ...env, WEKAN_LIVE_BASECAMP_MEMBER_TASK: id, WEKAN_LIVE_BASECAMP_MEMBER_VISIBILITY: visibility },
      }), 'passed');
      assert.doesNotMatch(logs.join('\n'), /example\.com|b••|secret-token/);
    }
    await assert.rejects(run({ request, log() {}, env: { ...env, WEKAN_LIVE_BASECAMP_MEMBER_TASK: '501' } }),
      /expected assignee visibility/);
  }

  // Negative: an error status propagates.
  {
    const table = routes();
    const failing = async (url) => { if (url.includes('card_tables/300')) { const e = new Error('Forbidden'); e.status = 403; throw e; } return table[url]; };
    await assert.rejects(client.fetch(credentials, '77', failing), error => error.status === 403);
    const unauthorized = async () => { const e = new Error('Unauthorized'); e.status = 401; throw e; };
    await assert.rejects(client.list(credentials, unauthorized), error => error.status === 401);
  }
  // Negative: a non-array page and endless pages stop.
  await assert.rejects(client.list(credentials, async () => ({ error: 'x' })), /unexpected answer/);
  {
    let n = 0;
    await assert.rejects(client.list(credentials, async () => [{ id: ++n, name: 'p' }]), /too many pages|more than/);
  }

  // The parser: every field.
  {
    const sample = structuredClone(data);
    sample.todolists[0].title = 'Triage';
    const lists = sample.cardTables[0].lists;
    const card = lists[0].cards[0];
    const linked = () => parseBasecampApi(sample, undefined, { linkedBasecamp: true });
    assert.equal(parseBasecampApi(sample).importStatusIds, undefined);
    assert.equal(linked().tasks[0].basecampSteps, undefined);
    card.steps = [{ id: 9, position: 2, title: 'Review', completed: false },
      { id: 6, position: 1, title: 'Draft', completed: true }];
    const result = linked();
    assert.equal(result.tasks[0].due_complete, false);
    assert.equal(result.tasks.find(task => task.externalId === '601').due_complete, false);
    assert.equal(result.tasks.find(task => task.externalId === '602').due_complete, true);
    assert.equal(parseBasecampApi(sample).tasks[0].due_complete, undefined);
    delete card.completed;
    assert.equal(linked().tasks[0].due_complete, undefined);
    assert.equal(result.importStatusIds.Triage, String(lists[0].id));
    assert.equal(result.importStatusIds['Triage (2)'], 'todos/41');
    assert.deepEqual(result.tasks[0].basecampSteps.map(step => step.externalId), ['6', '9']);
    lists[1].id = lists[0].id;
    assert.equal(linked().importStatusIds.Triage, undefined);
  }
  const board = parseBasecampApi(JSON.stringify(data));
  assert.equal(board.board.name, 'Website');
  assert.deepEqual(board.swimlanes, [{ name: 'Design' }, { name: 'To-dos' }]);
  assert.deepEqual(board.columns.map(c => c.title), ['Triage', 'Done', 'Not now', 'Launch']);
  assert.deepEqual(board.swimlane_columns, { Design: ['Triage', 'Done', 'Not now'], 'To-dos': ['Launch'] });
  assert.deepEqual(board.warnings, []);
  assert.deepEqual(board.unsupported, [{ path: '/todolists/0/todos/1/comments', reason: 'Basecamp did not provide a complete comment list.' }]);
  const [landing, logo, press, venue] = board.tasks;
  assert.deepEqual(landing, {
    title: 'New landing page',
    description: 'First draft & images\nLine two\none\ntwo',
    column_name: 'Triage', swimlane_name: 'Design', tags: [], ref: '501', externalId: '501', dueDate: '2026-11-01',
    owner_name: 'Ana Smith', assignees: ['Ben Jones'],
    date_due: '2026-11-01T00:00:00.000Z', date_creation: '2026-10-01T09:00:00.000Z',
    comments: [
      { text: 'Looks good', author: 'Ben Jones', authorName: 'Ben Jones', date: '2026-10-02T10:00:00.000Z' },
      { text: 'Thanks', author: 'Ana Smith', authorName: 'Ana Smith', date: '2026-10-02T11:00:00.000Z' },
    ],
    checklists: [{ title: 'Steps', items: [{ title: 'Sketch', done: true }, { title: 'Review', done: false }] }],
  });
  assert.equal(logo.description, 'Done — shipped now');
  assert.equal(logo.due_complete, true);
  assert.equal(logo.archived, undefined, 'a card in Done is not archived');
  assert.equal(logo.owner_name, undefined);
  assert.deepEqual(press, {
    title: 'Write press release', description: 'For <all> media', column_name: 'Launch', swimlane_name: 'To-dos', tags: [],
    ref: '601', externalId: '601', dueDate: '2026-10-20', startDate: '2026-10-10', owner_name: 'Ben Jones', date_due: '2026-10-20T00:00:00.000Z', date_started: '2026-10-10T00:00:00.000Z',
    date_creation: '2026-10-05T08:00:00.000Z',
  });
  assert.equal(venue.archived, true, 'a completed to-do is archived');
  assert.equal(venue.due_complete, true);
  assert.equal(venue.comments, undefined);

  // HTML to text.
  assert.equal(basecampText('<p>a</p><p>b</p>'), 'a\nb');
  assert.equal(basecampText('x&#x41;&#65;&unknown;'), 'xAA&unknown;');
  assert.equal(basecampText(null), '');

  // Parser negatives: wrong shapes, bad dates, the cap.
  for (const bad of [null, [], 'not json', '{}', { basecamp: true }, { basecamp: true, project: {}, cardTables: {} },
    { basecamp: true, project: { name: 'x' }, cardTables: [], todolists: [] }, { lists: [] }]) {
    assert.throws(() => parseBasecampApi(bad), Error, `rejects ${JSON.stringify(bad)}`);
  }
  assert.throws(() => parseBasecampApi('nope'), /not valid JSON/);
  const odd = parseBasecampApi({ basecamp: true, project: { name: '' }, cardTables: [{ title: 'T', lists: [
    { title: 'A', cards: [{ title: 'x', due_on: 'soon' }, 7] }, { title: 'A', cards: [] }, 'x'] }, 5] });
  assert.equal(odd.board.name, 'Imported Basecamp project');
  assert.deepEqual(odd.swimlane_columns.T, ['A', 'A (2)']);
  assert.deepEqual(odd.unsupported.map(u => u.path),
    ['/cardTables/0/lists/0/cards/0/due_on', '/cardTables/0/lists/0/cards/1', '/cardTables/0/lists/2', '/cardTables/1']);
  const many = { basecamp: true, project: { name: 'Big' }, todolists: [{ title: 'L', todos: Array.from({ length: MAX_BASECAMP_TASKS + 1 }, () => ({ title: 't' })) }] };
  assert.throws(() => parseBasecampApi(many), /more than/);

  // A card step's own due date and assignee are its checklist item's.
  {
    const { importedChecklists } = await import('../models/lib/importedTaskPlan.js');
    const one = parseBasecampApi({ basecamp: true, project: { name: 'P' }, cardTables: [{ title: 'T', lists: [{ title: 'Doing', cards: [{
      id: 1, title: 'Card', steps: [{ title: 'Draw', completed: false, due_on: '2026-12-01', assignees: [{ name: 'Ann' }] }, { title: 'Ship', completed: true }],
    }] }] }], todolists: [] });
    const items = one.tasks[0].checklists[0].items;
    assert.deepEqual(items[0], { title: 'Draw', done: false, due: '2026-12-01T00:00:00.000Z', assignee: 'Ann' });
    assert.deepEqual(items[1], { title: 'Ship', done: true }, 'negative: a step without them has none');
    const [planned] = importedChecklists(one.tasks[0].checklists, { Ann: 'uA' });
    assert.equal(planned.items[0].assigneeId, 'uA');
    assert.equal(planned.items[0].dueAt.toISOString(), '2026-12-01T00:00:00.000Z');
  }

  {
    const commentPage = ROOT + '/buckets/77/recordings/501/comments.json?page=';
    for (const mode of ['denied', 'partial', 'overlap', 'server error', 'wrong recording', 'wrong project']) {
      const table = routes();
      const cardPage = ROOT + '/card_tables/lists/31/cards.json?page=1';
      const card = table[cardPage][0];
      if (mode === 'wrong recording' || mode === 'wrong project') {
        const comments_url = mode === 'wrong recording'
          ? card.comments_url.replace('/501/', '/502/') : card.comments_url.replace('/77/', '/79/');
        table[cardPage] = [{ ...card, comments_url }];
        table[comments_url + '?page=1'] = [{ id: 8, content: 'Unrelated comment' }];
        table[comments_url + '?page=2'] = [];
      }
      const fixture = fakeRequest(table);
      const request = async (url, options) => {
        if (url === commentPage + '1' && ['denied', 'server error'].includes(mode)) {
          throw Object.assign(new Error('Unavailable'), { status: mode === 'denied' ? 403 : 503 });
        }
        if (url === commentPage + '2' && mode === 'partial') return [];
        if (url === commentPage + '2' && mode === 'overlap') return fixture.request(commentPage + '1', options);
        return fixture.request(url, options);
      };
      if (mode === 'server error') {
        await assert.rejects(client.fetch(credentials, '77', request), { status: 503 });
        continue;
      }
      const result = parseBasecampApi(await client.fetch(credentials, '77', request));
      assert.deepEqual(result.tasks.map(task => task.externalId), ['501', '502', '601', '602']);
      assert.equal(result.tasks[0].comments?.length, ['partial', 'overlap'].includes(mode) ? 1 : undefined);
      assert.ok(!fixture.calls.some(({ url }) => url.includes('/recordings/502/') || url.includes('/buckets/79/')));
      assert.ok(result.unsupported.some(row => row.path === '/cardTables/0/lists/0/cards/0/comments'));
    }
  }

  {
    const { planIssueComments } = require('../models/lib/listSyncIssueDetails');
    const cardPath = `${ROOT}/buckets/77/recordings/501/comments.json`;
    const todoPath = `${ROOT}/recordings/601/comments.json`;
    const cardPage = `${ROOT}/card_tables/lists/31/cards.json?page=1`;
    const todoPage = `${ROOT}/todolists/41/todos.json?page=1`;
    const saved = [{ _id: 'edited', syncCommentId: 'basecamp:1', text: 'Old' },
      { _id: 'removed', syncCommentId: 'basecamp:42', text: 'Removed upstream' },
      { _id: 'local', text: 'Local note' }];
    const table = routes();
    table[todoPage] = [{ ...table[todoPage][0], comments_count: 1, comments_url: todoPath }];
    table[todoPath + '?page=1'] = [{ id: 8, content: '<p>To-do note</p>', creator: { email_address: 'private@example.test' } }];
    table[todoPath + '?page=2'] = [];
    const fixture = fakeRequest(table);
    const parsed = parseBasecampApi(await client.fetchForSync(credentials, '77', fixture.request, ['comments']));
    const [card, empty, todo, unconfirmed] = parsed.tasks;
    assert.deepEqual(card.comments.map(row => row.externalId), ['basecamp:1', 'basecamp:2']);
    assert.deepEqual(empty.comments, []);
    const { default: run } = await import('../releases/live-tests/basecamp-import.mjs');
    const env = {
      WEKAN_LIVE_BASECAMP_ACCOUNT: credentials.account,
      WEKAN_LIVE_BASECAMP_TOKEN: credentials.token,
      WEKAN_LIVE_BASECAMP_PROJECT: '77',
      WEKAN_LIVE_BASECAMP_COMMENT_TASK: '501',
    };
    const logs = [];
    assert.equal(await run({ env, request: fixture.request, log: message => logs.push(message) }), 'passed');
    assert.doesNotMatch(logs.join('\n'), /Looks good|Ben Jones/);
    let reads = 0;
    await assert.rejects(run({ env, log() {}, async request(url, options) {
      const rows = await fixture.request(url, options);
      if (url === cardPath + '?page=1' && ++reads === 2) rows[0].content = 'Edited';
      return rows;
    } }), /agree on comment text and dates/);

    assert.deepEqual(todo.comments, [{ externalId: 'basecamp:8', text: 'To-do note', author: '', date: undefined }]);
    assert.equal(unconfirmed.comments, undefined);
    assert.ok(fixture.calls.every(({ url }) => url.startsWith(ROOT + '/')));
    assert.deepEqual(planIssueComments(card, saved, 'basecamp'), {
      insertComments: [{ syncCommentId: 'basecamp:2', text: 'Ana Smith: Thanks', date: '2026-10-02T11:00:00.000Z' }],
      updateComments: [{ _id: 'edited', text: 'Ben Jones: Looks good' }],
      removeComments: [saved[1]],
    });
    assert.deepEqual(planIssueComments(empty, saved, 'basecamp').removeComments, saved.slice(0, 2));
    const noCommentUrl = routes();
    noCommentUrl[todoPage] = [{ ...noCommentUrl[todoPage][0], description_attachments: [] }];
    const noComments = fakeRequest(noCommentUrl);
    const zero = parseBasecampApi(await client.fetchForSync(credentials, '77', noComments.request,
      ['comments', 'attachments'])).tasks.find(task => task.externalId === '601');
    assert.deepEqual(zero.comments, []);
    assert.deepEqual(zero.attachments, []);
    assert.equal(zero.basecampAttachmentsComplete, true);
    assert.ok(!noComments.calls.some(({ url }) => url.includes('/601/comments.json')));

    for (const mode of ['unavailable', 'partial', 'duplicate', 'mismatched recording', 'missing text']) {
      const bad = { ...table };
      if (mode === 'unavailable') delete bad[cardPath + '?page=1'];
      if (mode === 'partial') bad[cardPath + '?page=2'] = [];
      if (mode === 'duplicate') bad[cardPath + '?page=2'] = bad[cardPath + '?page=1'];
      if (mode === 'mismatched recording') {
        bad[cardPage] = [{ ...bad[cardPage][0], comments_url: cardPath.replace('/501/', '/502/') }];
      }
      if (mode === 'missing text') bad[cardPath + '?page=2'] = [{ id: 2, content: '<div></div>' }];
      const invalid = fakeRequest(bad);
      const result = parseBasecampApi(await client.fetchForSync(credentials, '77', invalid.request, ['comments']));
      assert.equal(result.tasks[0].comments, undefined, mode);
      assert.deepEqual(planIssueComments(result.tasks[0], saved, 'basecamp').removeComments, [], mode);
      assert.ok(result.unsupported.some(row => row.path === '/cardTables/0/lists/0/cards/0/comments'), mode);
      assert.ok(!invalid.calls.some(({ url }) => url.includes('/502/comments.json')), mode);
    }
  }

  {
    const table = routes();
    const cardPage = `${ROOT}/card_tables/lists/31/cards.json?page=1`;
    table[cardPage] = [{ ...table[cardPage][0], steps: [
      { id: 9, title: 'Review', position: 2, completed: true, parent: { id: 501 }, due_on: '2028-02-29' },
      { id: 10, title: 'Sketch', position: 1, completed: false, due_on: null },
    ] }];
    const donePage = `${ROOT}/card_tables/lists/32/cards.json?page=1`;
    table[donePage] = [{ ...table[donePage][0], steps: [] }];
    const { request } = fakeRequest(table);
    const parsed = parseBasecampApi(await client.fetchForSync(credentials, '77', request, ['checklists']));
    assert.deepEqual(parsed.tasks[0].basecampSteps, [
      { externalId: '9', title: 'Review', sort: 2, isFinished: true, dueAt: '2028-02-29T00:00:00.000Z' },
      { externalId: '10', title: 'Sketch', sort: 1, isFinished: false, dueAt: null },
    ]);
    assert.deepEqual(parsed.tasks[1].basecampSteps, []);
    const boardImport = parseBasecampApi(await client.fetch(credentials, '77', request));
    assert.deepEqual(boardImport.tasks[0].checklists[0].items.map(item => item.title), ['Sketch', 'Review']);
    const duplicatePositions = { ...table, [cardPage]: [{ ...table[cardPage][0],
      steps: table[cardPage][0].steps.map(step => ({ ...step, position: 1 })) }] };
    const unsorted = parseBasecampApi(await client.fetch(credentials, '77', fakeRequest(duplicatePositions).request));
    assert.deepEqual(unsorted.tasks[0].checklists[0].items.map(item => item.title), ['Review', 'Sketch']);

    assert.equal(parsed.tasks[2].basecampSteps, undefined, 'to-dos are cards and do not have steps');
    assert.equal(parseBasecampApi(await client.fetchForSync(credentials, '77', request, ['title'])).tasks[0].basecampSteps, undefined);
    const endpoint = ROOT + '/recordings/501/subtasks.json';
    const [first, second] = table[cardPage][0].steps.map(step => ({
      ...step, type: 'Kanban::Step', parent: { id: 501 }, bucket: { id: 77 },
    }));
    for (const mode of ['complete', 'stale completion', 'wrong completion', 'wrong card', 'wrong project', 'denied', 'wrong endpoint']) {
      const fallback = { ...table, [cardPage]: [{ ...table[cardPage][0], steps: mode === 'stale completion' ? [{ ...first, completed: false }, second] : [first],
        subtasks_count: 2, subtasks_completed_count: 1,
        subtasks_url: mode === 'wrong endpoint' ? endpoint.replace('/501/', '/502/') : endpoint,
      }], [endpoint + '?page=1']: [first], [endpoint + '?page=2']: [mode === 'wrong card'
        ? { ...second, parent: { id: 502 } } : mode === 'wrong project' ? { ...second, bucket: { id: 78 } } :
          mode === 'wrong completion' ? { ...second, completed: true } : second],
      [endpoint + '?page=3']: [] };
      if (mode === 'denied') delete fallback[endpoint + '?page=1'];
      const fixture = fakeRequest(fallback);
      const synced = parseBasecampApi(await client.fetchForSync(credentials, '77', fixture.request, ['checklists']));
      const imported = parseBasecampApi(await client.fetch(credentials, '77', fixture.request));
      const recovered = ['complete', 'stale completion'].includes(mode);
      assert.equal(synced.tasks[0].basecampSteps?.length, recovered ? 2 : undefined);
      if (recovered) assert.equal(synced.tasks[0].basecampSteps[0].isFinished, true);
      assert.equal(imported.tasks[0].checklists[0].items.length, recovered ? 2 : 1);
      assert.equal(fixture.calls.some(call => call.url.includes('/subtasks.json')), mode !== 'wrong endpoint');
    }
    const todoPage = ROOT + '/todolists/41/todos.json?page=1';
    const todoSteps = ROOT + '/recordings/601/subtasks.json';
    const step = { ...first, parent: { id: 601 } };
    const todoFixture = { ...table, [todoPage]: [{ ...table[todoPage][0], subtasks_count: 1,
      subtasks_completed_count: 1, subtasks_url: todoSteps }],
    [todoSteps + '?page=1']: [step], [todoSteps + '?page=2']: [] };
    const todoImport = parseBasecampApi(await client.fetch(credentials, '77', fakeRequest(todoFixture).request)).tasks[2];
    assert.deepEqual(todoImport.checklists[0].items, [{ title: 'Review', done: true, due: '2028-02-29T00:00:00.000Z' }]);
    const todoSync = parseBasecampApi(await client.fetchForSync(credentials, '77', fakeRequest(todoFixture).request,
      ['checklists'])).tasks[2];
    assert.equal(todoSync.basecampTodo, true);
    const limited = fakeRequest(todoFixture);
    const limitedRaw = await client.fetch(credentials, '77', limited.request, ['description', 'attachments']);
    const { pruneImportDocument } = require('../models/lib/importParts');
    const withoutSteps = parseBasecampApi(pruneImportDocument(limitedRaw, ['description', 'attachments']));
    assert.ok(withoutSteps.tasks.every(task => !task.checklists));
    assert.ok(!limited.calls.some(call => call.url.includes('/subtasks.json')));
    assert.ok(!withoutSteps.unsupported.some(row => row.path.endsWith('/steps')));

    assert.deepEqual(todoSync.basecampSteps, [{ externalId: '9', title: 'Review', sort: 2,
      isFinished: true, dueAt: '2028-02-29T00:00:00.000Z' }]);
    const { default: run } = await import('../releases/live-tests/basecamp-import.mjs');
    const env = {
      WEKAN_LIVE_BASECAMP_ACCOUNT: credentials.account,
      WEKAN_LIVE_BASECAMP_TOKEN: credentials.token,
      WEKAN_LIVE_BASECAMP_PROJECT: '77',
    };
    for (const id of ['501', '601']) {
      const fixture = fakeRequest(todoFixture);
      assert.equal(await run({ env: { ...env, WEKAN_LIVE_BASECAMP_CHECKLIST_TASK: id },
        request: fixture.request, log() {} }), 'passed');
    }
    const checklistFixture = fakeRequest(todoFixture);
    let stepReads = 0;
    await assert.rejects(run({ env: { ...env, WEKAN_LIVE_BASECAMP_CHECKLIST_TASK: '501' },
      log() {}, async request(url, options) {
        const rows = await checklistFixture.request(url, options);
        if (url === cardPage && ++stepReads === 2) {
          rows[0].steps[0].position = 3;
          rows[0].steps[1].position = 4;
        }
        return rows;
      } }), /agree on checklist order/);
    for (const counts of [{ subtasks_count: 3 }, { subtasks_completed_count: 2 }]) {
      const bad = { ...table, [cardPage]: [{ ...table[cardPage][0], ...counts }] };
      const result = parseBasecampApi(await client.fetchForSync(credentials, '77', fakeRequest(bad).request, ['checklists']));
      assert.equal(result.tasks[0].basecampSteps, undefined);
      assert.ok(result.unsupported.some(row => row.path === '/cardTables/0/lists/0/cards/0/steps'));
      const imported = parseBasecampApi(await client.fetch(credentials, '77', fakeRequest(bad).request));
      assert.equal(imported.tasks[0].checklists[0].items.length, 2);
      assert.ok(imported.unsupported.some(row => row.path === '/cardTables/0/lists/0/cards/0/steps'));
    }
    for (const steps of [undefined, [{ id: 9, title: 'Incomplete' }],
      [{ ...table[cardPage][0].steps[0], parent: { id: 502 } }],
      [table[cardPage][0].steps[0], table[cardPage][0].steps[0]]]) {
      const bad = { ...table, [cardPage]: [{ ...table[cardPage][0], steps }] };
      const result = parseBasecampApi(await client.fetchForSync(credentials, '77', fakeRequest(bad).request, ['checklists']));
      assert.equal(result.tasks[0].basecampSteps, undefined);
      assert.ok(result.unsupported.some(row => row.path === '/cardTables/0/lists/0/cards/0/steps'));
    }
  }

  {
    const { readFileSync } = require('node:fs');
    const { createHash } = require('node:crypto');
    const { isDeepStrictEqual } = require('node:util');
    const { runInNewContext } = require('node:vm');
    const { exactFieldSelector } = require('../models/lib/exactFieldSelector');
    const checklistItems = new Map(), checklists = new Map();
    const matches = (row, selector) => Object.entries(selector).every(([key, value]) => {
      if (value?.$nin) return !value.$nin.includes(row[key]);
      if (value?.$exists === false) return !Object.hasOwn(row, key);
      if (value?.$eq !== undefined) return isDeepStrictEqual(row[key], value.$eq);
      return row[key] === value;
    });
    const mutation = (row, key, value, unset = false) => {
      const [first, child] = key.split('.');
      const target = child ? row[first] : row;
      if (unset) delete target[child || first];
      else target[child || first] = value;
    };
    const storage = rows => ({
      findOneAsync: async selector => [...rows.values()].find(row => matches(row, selector)),
      find: selector => ({ fetchAsync: async () => [...rows.values()].filter(row => matches(row, selector)) }),
      direct: {
        upsertAsync: async (selector, { $setOnInsert }) => {
          assert.ok(!rows.has(selector._id));
          rows.set(selector._id, structuredClone($setOnInsert));
          return { insertedId: selector._id };
        },
        updateAsync: async (selector, { $set = {}, $unset = {} }) => {
          const row = rows.get(selector._id);
          if (!matches(row, selector)) return 0;
          for (const [key, value] of Object.entries($set)) mutation(row, key, value);
          for (const key of Object.keys($unset)) mutation(row, key, undefined, true);
          return 1;
        },
        removeAsync: async selector => {
          const row = rows.get(selector._id);
          return matches(row, selector) && rows.delete(selector._id) ? 1 : 0;
        },
      },
    });
    const source = readFileSync(require('node:path').join(__dirname, '../server/lib/listSyncChecklists.js'), 'utf8');
    const sync = runInNewContext(source.replace(/^import .*$/gm, '').replace(/export /g, '') +
      '\nsourceChecklistSync.basecamp', { createHash, isDeepStrictEqual, Date,
      Cards: { findOneAsync: async () => ({ _id: 'card' }) }, Checklists: storage(checklists),
      ChecklistItems: storage(checklistItems), syncPlankaChecklists: () => {}, require: () => ({ exactFieldSelector }),
    });
    const run = (basecampSteps, dryRun = false) => sync({ card: { _id: 'card', syncExternalId: '501' },
      scope: { boardId: 'board', listId: 'list', syncSourceKey: 'basecamp:account' },
      task: { basecampSteps }, assertCurrent: async () => {}, dryRun });
    const first = { externalId: '1', sort: 1, title: 'Review', isFinished: false, dueAt: '2028-02-29T00:00:00Z' };
    const second = { externalId: '2', sort: 2, title: 'Publish', isFinished: false };
    assert.equal(await run([first, second], true), true);
    assert.equal(checklistItems.size, 0);
    assert.equal(await run([first, second]), true);
    assert.equal(await run([first, second]), false);
    const [review, publish] = [...checklistItems.values()];
    assert.equal(review.dueAt.toISOString(), '2028-02-29T00:00:00.000Z');
    review.title = 'Local review label';
    assert.equal(await run([{ ...first, title: 'New source label', isFinished: true, dueAt: null }]), true);
    assert.equal(review.title, 'Local review label');
    assert.equal(review.isFinished, true);
    assert.equal(review.dueAt, undefined);
    assert.equal(checklistItems.has(publish._id), false);
    assert.equal(await run(undefined), false);
    assert.equal(await run([]), false);
    assert.equal(checklistItems.has(review._id), true);
  }

  {
    const { planTaskTextWriteBack } = require('../models/lib/listSyncWriteBack');
    const table = routes();
    const cardPage = `${ROOT}/card_tables/lists/32/cards.json?page=1`;
    const todoPage = `${ROOT}/todolists/41/todos.json?completed=true&page=1`;
    table[cardPage] = [{ ...table[cardPage][0], due_on: null }];
    table[todoPage] = [{ ...table[todoPage][0], due_on: null }];
    const { request } = fakeRequest(table);
    const parsed = parseBasecampApi(await client.fetchForSync(credentials, '77', request, ['dueComplete']));
    const [, card, open, completed] = parsed.tasks;
    assert.equal(card.dueComplete, true);
    assert.equal(card.date_due, undefined);
    assert.equal(open.dueComplete, false);
    assert.equal(completed.dueComplete, true);
    assert.equal(completed.date_due, undefined);
    assert.equal(card.basecampTodo, undefined);
    assert.equal(completed.basecampTodo, true);
    const selected = [card, open].map(task => ({ _id: task.externalId, syncExternalId: task.externalId,
      dueComplete: !task.dueComplete, syncLastSource: { dueComplete: task.dueComplete } }));
    const plan = planTaskTextWriteBack({ tasks: parsed.tasks.filter(task => task.basecampTodo),
      cards: selected, fields: ['dueComplete'] });
    assert.deepEqual(plan.map(({ card, body }) => [card.syncExternalId, body]), [['601', { dueComplete: true }]]);
    const { planImportedTask } = await import('../models/lib/importedTaskPlan.js');
    const imported = parseBasecampApi(await client.fetch(credentials, '77', request)).tasks;
    for (const task of [imported[1], imported[3]]) {
      assert.equal(task.date_due, undefined);
      assert.equal(planImportedTask(task, { source: 'basecamp' }).card.dueComplete, true);
    }
  }

  {
    const url = `${ROOT}/todos/601`;
    for (const [mode, before, desired] of [
      ['complete', false, true], ['reopen', true, false], ['concurrent', false, true],
      ['wrong-project', false, true], ['wrong-type', false, true], ['stale-card', false, true],
      ['unconfirmed', false, true],
    ]) {
      let isComplete = mode === 'concurrent' ? desired : before;
      const calls = [];
      const request = async (target, options) => {
        calls.push([target, options.method]);
        assert.equal(options.headers.Authorization, 'Bearer secret-token');
        if (target === url + '.json') {
          return { id: 601, type: mode === 'wrong-type' ? 'Kanban::Card' : 'Todo', status: 'active',
            bucket: { id: mode === 'wrong-project' ? 78 : 77 }, completed: isComplete };
        }
        assert.equal(target, url + '/completion.json');
        assert.equal(options.method, desired ? 'POST' : 'DELETE');
        if (mode !== 'unconfirmed') isComplete = desired;
        return null;
      };
      const change = client.writeTodoCompletion(credentials, '77', '601', before, desired, request, async () => mode !== 'stale-card');
      if (mode.startsWith('wrong')) await assert.rejects(change, /configured project/);
      else if (mode === 'unconfirmed') await assert.rejects(change, /confirm the requested/);
      else assert.equal(await change, ['complete', 'reopen'].includes(mode), mode);
      assert.deepEqual(calls, [[url + '.json', 'GET'],
        ...(['complete', 'reopen', 'unconfirmed'].includes(mode)
          ? [[url + '/completion.json', desired ? 'POST' : 'DELETE'], [url + '.json', 'GET']] : []),
      ], mode);
    }
  }

  {
    const url = `${ROOT}/card_tables/cards/501.json`;
    const before = { title: 'Review', dueDate: '2028-02-29' };
    const changes = { title: 'Reviewed', dueDate: '' };
    for (const [mode, expected] of [
      ['both', { title: 'Reviewed', due_on: null }],
      ['title conflict', { due_on: null }],
      ['date conflict', { title: 'Reviewed' }],
      ['invalid local date', { title: 'Reviewed' }],
      ['unconfirmed', { title: 'Reviewed', due_on: null }],
      ['stale local', undefined],
      ['wrong project', undefined],
      ['wrong type', undefined],
    ]) {
      const current = { id: 501, type: mode === 'wrong type' ? 'Todo' : 'Kanban::Card', status: 'active',
        bucket: { id: mode === 'wrong project' ? 78 : 77 },
        title: mode === 'title conflict' ? 'Other title' : before.title,
        due_on: mode === 'date conflict' ? '2028-03-01' : before.dueDate,
        content: '<div><em>Original description</em></div>', assignees: [ana],
      };
      const requests = [];
      const request = async (target, options) => {
        assert.equal(target, url);
        requests.push(options);
        if (options.method === 'GET') return current;
        assert.equal(options.method, 'PUT');
        assert.deepEqual(options.body, expected, mode);
        return mode === 'unconfirmed' ? current : { ...current, ...options.body };
      };
      const desired = mode === 'invalid local date' ? { ...changes, dueDate: '2028-02-30' } : changes;
      const update = client.writeCardFields(credentials, '77', '501', before, desired, request, async () => mode !== 'stale local');
      if (mode.startsWith('wrong')) await assert.rejects(update, /active card in the configured project/);
      else if (mode === 'unconfirmed') await assert.rejects(update, /confirm the requested card update/);
      else assert.equal(await update, Boolean(expected), mode);
      assert.deepEqual(requests.map(call => call.method), expected ? ['GET', 'PUT'] : ['GET'], mode);
    }
  }

  {
    const { pruneImportDocument } = require('../models/lib/importParts');
    const cardPath = `${ROOT}/card_tables/lists/31/cards.json?page=1`;
    const todoPath = `${ROOT}/todolists/41/todos.json?page=1`;
    const commentPath = `${ROOT}/buckets/77/recordings/501/comments.json?page=1`;
    const file = (id, name) => ({ id, filename: name, byte_size: 12,
      download_url: `https://storage.3.basecamp.com/999999999/blobs/opaque-${id}/download/${encodeURIComponent(name)}` });
    const mainFile = file(55, 'Main file.txt');
    const commentFile = file(56, 'Comment file.txt');
    const todoFile = file(57, 'To-do file.txt');
    const table = routes();
    table[cardPath] = [{ ...table[cardPath][0], content_attachments: [mainFile, {
      ...file(58, 'Invalid.txt'), download_url: 'https://other.example/file.txt',
    }] }];
    table[todoPath] = [{ ...table[todoPath][0], description_attachments: [todoFile] }];
    table[commentPath] = [{ ...table[commentPath][0], content_attachments: [mainFile, commentFile] }];
    const raw = await client.fetch(credentials, '77', fakeRequest(table).request);
    const parsed = parseBasecampApi(raw);
    assert.deepEqual(parsed.tasks[0].attachments.map(({ externalId, name }) => [externalId, name]),
      [['55', mainFile.filename], ['56', commentFile.filename]]);
    assert.equal(parsed.tasks[2].attachments[0].name, todoFile.filename);
    assert.ok(parsed.unsupported.some(row => row.path.endsWith('/content_attachments')));
    const pruned = parseBasecampApi(pruneImportDocument(structuredClone(raw), ['description'], 'basecamp'));
    assert.equal(pruned.tasks[0].attachments, undefined);
    assert.equal(pruned.tasks[2].attachments, undefined);
  }

  {
    const { planMirroredAttachments } = require('../models/lib/listSyncIssueDetails');
    const cardPage = `${ROOT}/card_tables/lists/31/cards.json?page=1`;
    const commentPage = `${ROOT}/buckets/77/recordings/501/comments.json?page=`;
    const file = (id, name) => ({ id, filename: name, byte_size: 12,
      download_url: `https://storage.3.basecamp.com/999999999/blobs/opaque-${id}/download/${name}` });
    const mainFile = file(55, 'Main.txt');
    const commentFile = file(56, 'Comment.txt');
    const table = routes();
    table[cardPage] = [{ ...table[cardPage][0], content_attachments: [mainFile] }];
    table[commentPage + '1'] = [{ ...table[commentPage + '1'][0], content_attachments: [mainFile, commentFile] }];
    table[commentPage + '2'] = [{ ...table[commentPage + '2'][0], content_attachments: [] }];
    const fixture = fakeRequest(table);
    const [card] = parseBasecampApi(await client.fetchForSync(credentials, '77', fixture.request, ['attachments'])).tasks;
    assert.equal(card.comments, undefined, 'fetching comment attachments does not opt in to comment Sync');
    assert.equal(card.basecampAttachmentsComplete, true);
    assert.deepEqual(card.attachments.map(({ path }) => path), ['basecamp:55', 'basecamp:56']);
    const { default: run } = await import('../releases/live-tests/basecamp-import.mjs');
    const env = {
      WEKAN_LIVE_BASECAMP_ACCOUNT: credentials.account,
      WEKAN_LIVE_BASECAMP_TOKEN: credentials.token,
      WEKAN_LIVE_BASECAMP_PROJECT: '77',
      WEKAN_LIVE_BASECAMP_ATTACHMENT_TASK: '501',
    };
    assert.equal(await run({ env, request: fixture.request, log() {} }), 'passed');
    assert.ok(fixture.calls.every(call => call.url.startsWith(ROOT)));
    table[commentPage + '2'] = table[commentPage + '2'].map(({ content_attachments, ...comment }) => comment);
    await assert.rejects(run({ env, request: fixture.request, log() {} }), /complete attachment inventory/);
    table[commentPage + '2'][0].content_attachments = [];
    const [main] = card.attachments;
    const sourceKey = 'basecamp:77';
    const files = [
      { _id: 'main', meta: { basecampSyncSourceKey: sourceKey, syncUrl: main.path, basecampSyncRevision: main.revision } },
      { _id: 'stale', meta: { basecampSyncSourceKey: sourceKey, syncUrl: 'basecamp:99' } },
      { _id: 'unrelated', meta: { syncUrl: 'basecamp:99' } },
    ];
    const complete = planMirroredAttachments(card, files, sourceKey, 'basecamp');
    assert.equal(complete.removeStale, true);
    assert.deepEqual(complete.owned.map(file => file._id), ['main', 'stale']);
    assert.equal(complete.transfers[0].current._id, 'main');
    assert.equal(complete.transfers[1].current, undefined);
    for (const mode of ['unreadable comments', 'missing comment metadata', 'malformed file', 'wrong account', 'conflicting duplicate', 'empty']) {
      const altered = { ...table };
      if (mode === 'unreadable comments') delete altered[commentPage + '1'];
      if (mode === 'missing comment metadata') altered[commentPage + '2'] = [{ id: 2, content: 'No attachment inventory' }];
      if (mode === 'malformed file') altered[commentPage + '2'] = [{ id: 2, content_attachments: [{ ...commentFile, byte_size: null }] }];
      if (mode === 'wrong account') altered[commentPage + '2'] = [{ id: 2, content_attachments: [
        { ...commentFile, download_url: commentFile.download_url.replace('/999999999/', '/222/') },
      ] }];
      if (mode === 'conflicting duplicate') altered[commentPage + '2'] = [{ id: 2, content_attachments: [
        { ...commentFile, byte_size: 13 }, commentFile,
      ] }];
      if (mode === 'empty') {
        altered[cardPage] = [{ ...altered[cardPage][0], content_attachments: [], comments_count: 0 }];
      }
      const [row] = parseBasecampApi(await client.fetchForSync(credentials, '77', fakeRequest(altered).request, ['attachments'])).tasks;
      const plan = planMirroredAttachments(row, files, sourceKey, 'basecamp');
      assert.equal(plan.removeStale, mode === 'empty', mode);
      assert.equal(row.attachments.some(attachment => attachment.url.includes('/222/')), false, mode);
      if (mode === 'empty') assert.deepEqual(row.attachments, []);
      else assert.equal(plan.transfers[0].current._id, 'main');
      if (['malformed file', 'wrong account', 'conflicting duplicate'].includes(mode)) {
        assert.deepEqual(row.attachments.map(({ path }) => path), ['basecamp:55'], mode);
        assert.equal(plan.changed, false, mode);
      }
    }
    const incomplete = planMirroredAttachments({ attachments: [main], basecampAttachmentsComplete: false }, files, sourceKey, 'basecamp');
    assert.equal(incomplete.changed, false);
  }

  console.log('basecampApiImport.test.cjs: all tests passed');
}

main().catch(error => { console.error(error); process.exit(1); });

require('node:test').test('Basecamp column Sync fetches only the selected column and checks the current column before writing', async () => {
  const { fetchForSync, writeCardFields } = await import('../models/lib/apiImport/basecamp.js');
  const credentials = { account: '42', token: 'fixture' };
  const writes = [];
  let cardColumn = 32;
  let listedColumn = 31;
  const request = async (target, options) => {
    const url = new URL(target);
    const path = url.pathname;
    if (path === '/42/projects/77.json') return { id: 77, name: 'Project', dock: [
      { id: 300, name: 'kanban_board' }, { id: 400, name: 'todoset' },
    ] };
    if (path === '/42/card_tables/300.json') {
      return { id: 300, title: 'Table', lists: [{ id: 31, title: 'Ready' }, { id: 32, title: 'Done' }] };
    }
    const card = { id: 501, type: 'Kanban::Card', title: 'Original', due_on: null, bucket: { id: 77 } };
    if (path === '/42/card_tables/lists/31/cards.json') {
      return url.searchParams.get('page') === '1' ? [{ ...card, parent: { id: listedColumn } }] : [];
    }
    assert.equal(path, '/42/card_tables/cards/501.json');
    if (options.method === 'PUT') writes.push(options.body);
    return { ...card, parent: { id: cardColumn }, ...options.body };
  };
  const data = await fetchForSync(credentials, '77/31', request, ['title']);
  assert.deepEqual(data.cardTables[0].lists.map(list => list.id), ['31']);
  assert.deepEqual(data.cardTables[0].lists[0].cards.map(card => card.id), [501]);
  assert.deepEqual(data.todolists, []);
  await assert.rejects(fetchForSync(credentials, '77/99', request), /selected card-table column/);
  listedColumn = 32;
  await assert.rejects(fetchForSync(credentials, '77/31', request), /outside the selected column/);
  const update = () => writeCardFields(credentials, '77/31', '501',
    { title: 'Original' }, { title: 'Edited' }, request, async () => true);
  assert.equal(await update(), false);
  assert.deepEqual(writes, []);
  cardColumn = 31;
  assert.equal(await update(), true);
  assert.deepEqual(writes, [{ title: 'Edited' }]);
});

require('node:test').test('Basecamp to-do list Sync isolates tasks and checks their current list before completion', async () => {
  const { fetchForSync, writeTodoCompletion } = await import('../models/lib/apiImport/basecamp.js');
  const credentials = { account: '42', token: 'fixture' };
  const writes = [];
  let listingParent = 41;
  let currentParent = 42;
  let completed = false;
  const request = async (target, options) => {
    const url = new URL(target);
    const path = url.pathname;
    if (path === '/42/projects/77.json') return { id: 77, name: 'Project', dock: [
      { id: 300, name: 'kanban_board' }, { id: 400, name: 'todoset' },
    ] };
    if (path === '/42/todosets/400/todolists.json') {
      return url.searchParams.get('page') === '1' ? [{ id: 41, title: 'Ready' }, { id: 42, title: 'Later' }] : [];
    }
    const todo = { id: 501, type: 'Todo', title: 'Original', completed, bucket: { id: 77 } };
    if (path === '/42/todolists/41/todos.json') {
      return url.searchParams.get('page') === '1' && !url.searchParams.has('completed')
        ? [{ ...todo, parent: { id: listingParent } }] : [];
    }
    if (path === '/42/todos/501.json') return { ...todo, parent: { id: currentParent } };
    assert.equal(path, '/42/todos/501/completion.json');
    writes.push(options.method);
    completed = options.method === 'POST';
  };
  const target = '77/todos/41';
  const data = await fetchForSync(credentials, target, request, ['title']);
  assert.deepEqual(data.todolists.map(list => list.id), ['41']);
  assert.deepEqual(data.todolists[0].todos.map(todo => todo.id), [501]);
  assert.deepEqual(data.cardTables, []);
  await assert.rejects(fetchForSync(credentials, '77/todos/99', request), /selected to-do list/);
  listingParent = 42;
  await assert.rejects(fetchForSync(credentials, target, request), /outside the selected list/);
  const update = () => writeTodoCompletion(credentials, target, '501', false, true, request);
  assert.equal(await update(), false);
  assert.deepEqual(writes, []);
  currentParent = 41;
  assert.equal(await update(), true);
  assert.deepEqual(writes, ['POST']);
});

require('node:test').test('Basecamp project lookup lists only mapping targets from its enabled tools', async () => {
  const { listSyncProjectTargets } = await import('../models/lib/apiImport/basecamp.js');
  const request = async address => {
    const url = new URL(address);
    if (url.pathname === '/42/projects/77.json') return { id: 77, dock: [
      { id: 300, name: 'kanban_board' }, { id: 400, title: 'Release tasks', name: 'todoset' },
      { id: 500, name: 'kanban_board', enabled: false },
    ] };
    if (url.pathname === '/42/card_tables/300.json') {
      return { id: 300, title: 'Delivery', lists: [{ id: 31, title: 'Ready' }, { id: 32, title: 'Ready' }] };
    }
    assert.equal(url.pathname, '/42/todosets/400/todolists.json');
    return url.searchParams.get('page') === '1' ? [{ id: 31, name: 'Later' }] : [];
  };
  assert.deepEqual(await listSyncProjectTargets({ account: '42', token: 'fixture' }, '77', request), [
    { id: '77/31', name: 'Delivery / Ready (77/31)' },
    { id: '77/32', name: 'Delivery / Ready (77/32)' },
    { id: '77/todos/31', name: 'Release tasks / Later' },
  ]);
});
