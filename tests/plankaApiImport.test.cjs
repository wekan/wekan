'use strict';

// Planka, imported from its REST API: the client (models/lib/apiImport/planka.js)
// with a fake `request`, and the parser (models/lib/plankaApiFormat.js). The
// fixtures are written here from the shapes Planka's server returns
// (server/api/controllers/boards/show.js and the models in
// plankanban/planka, v1 and v2). No Planka code is copied.
// Run: node tests/plankaApiImport.test.cjs

const assert = require('node:assert/strict');

const users = [
  { id: '100', username: 'ann', name: 'Ann Example', email: 'ann@example.com' },
  { id: '101', username: 'bob', name: 'Bob Example' },
];

// Planka v2: typed lists, task lists, isDueCompleted, commentsTotal.
function v2Board() {
  return {
    item: { id: '1', name: 'Website', projectId: '9' },
    included: {
      users,
      boardMemberships: [{ id: 'm1', boardId: '1', userId: '100', role: 'editor' }],
      labels: [
        { id: 'l1', name: 'bug', color: 'berry-red', position: 1 },
        { id: 'l2', name: 'later', color: 'antique-blue', position: 2 },
        { id: 'l3', name: null, color: 'egg-yellow', position: 3 },
        { id: 'l4', name: 'odd', color: 'no-such-color', position: 4 },
      ],
      lists: [
        { id: 'a', type: 'archive', position: null, name: null },
        { id: 't', type: 'trash', position: null, name: null },
        { id: 'L2', type: 'closed', position: 2, name: 'Done' },
        { id: 'L1', type: 'active', position: 1, name: 'Todo' },
        { id: 'L3', type: 'active', position: 3, name: 'Todo' },
      ],
      cards: [
        { id: 'c2', listId: 'L2', position: 1, name: 'Ship it', description: null, dueDate: null, commentsTotal: 0, createdAt: '2025-01-02T00:00:00.000Z' },
        { id: 'c1', listId: 'L1', position: 1, name: 'Write copy', description: 'Draft *it*', dueDate: '2025-06-01T12:00:00.000Z',
          isDueCompleted: true, creatorUserId: '100', commentsTotal: 2, createdAt: '2025-01-01T00:00:00.000Z' },
        { id: 'c3', listId: 'a', prevListId: 'L2', position: 1, name: 'Old one', commentsTotal: 0 },
        { id: 'c4', listId: 't', position: 2, name: 'Thrown away', commentsTotal: 0 },
        { id: 'c5', listId: 'L3', position: 1, name: 'Bad date', dueDate: 'soon', commentsTotal: 0 },
      ],
      cardMemberships: [{ id: 'cm1', cardId: 'c1', userId: '101' }, { id: 'cm2', cardId: 'c1', userId: '999' }],
      cardLabels: [
        { id: 'cl1', cardId: 'c1', labelId: 'l1' }, { id: 'cl2', cardId: 'c1', labelId: 'l2' },
        { id: 'cl3', cardId: 'c1', labelId: 'l3' }, { id: 'cl4', cardId: 'c1', labelId: 'l4' },
      ],
      taskLists: [{ id: 'tl1', cardId: 'c1', name: 'Steps', position: 1 }, { id: 'tl0', cardId: 'c1', name: 'First', position: 0 }],
      tasks: [
        { id: 't2', taskListId: 'tl1', position: 2, name: 'Outro', isCompleted: false },
        { id: 't1', taskListId: 'tl1', position: 1, name: 'Intro', isCompleted: true },
        { id: 't3', taskListId: 'tl0', position: 1, name: 'Plan', isCompleted: true },
      ],
      attachments: [{ id: 'at1', cardId: 'c1', name: 'a.png' }],
      customFieldValues: [],
      projects: [{ id: '9', name: 'Marketing' }],
    },
  };
}

// Planka v1: untyped lists, tasks on the card, isDueDateCompleted.
function v1Board() {
  return {
    item: { id: '2', name: 'Old Planka', projectId: '9' },
    included: {
      users,
      labels: [{ id: 'l1', name: 'ops', color: 'lagoon-blue' }],
      lists: [{ id: 'L1', position: 65535, name: 'Backlog' }, { id: 'L0', position: 1, name: 'Inbox' }],
      cards: [{ id: 'c1', listId: 'L1', position: 1, name: 'Deploy', dueDate: '2024-03-01T00:00:00.000Z', isDueDateCompleted: true, creatorUserId: '101' }],
      cardMemberships: [{ cardId: 'c1', userId: '100' }],
      cardLabels: [{ cardId: 'c1', labelId: 'l1' }],
      tasks: [{ id: 't1', cardId: 'c1', position: 1, name: 'Build', isCompleted: true }],
      attachments: [],
    },
  };
}

// A fake Planka: records every call, answers by method and path.
function fakePlanka({ version = 2, board = v2Board(), failBoard } = {}) {
  const calls = [];
  const request = async (url, { method = 'GET', headers = {}, body } = {}) => {
    calls.push({ url, method, headers, body });
    const path = new URL(url).pathname + new URL(url).search;
    const fail = status => { const error = new Error(`HTTP ${status}`); error.status = status; throw error; };
    if (method === 'POST' && path === '/planka/api/access-tokens') {
      if (body.password !== 'secret-pw') fail(401);
      return { item: 'tok123' };
    }
    if (method === 'DELETE' && path === '/planka/api/access-tokens/me') return { item: 'tok123' };
    if (headers.Authorization !== 'Bearer tok123') fail(401);
    if (path === '/planka/api/projects') {
      return { items: [{ id: '9', name: 'Marketing' }], included: { boards: [
        { id: '2', projectId: '9', name: 'Second', position: 2 }, { id: '1', projectId: '9', name: 'Website', position: 1 }] } };
    }
    if (/^\/planka\/api\/boards\//.test(path)) { if (failBoard) fail(failBoard); return board; }
    let match = /^\/planka\/api\/cards\/(\w+)\/comments(\?beforeId=(\w+))?$/.exec(path);
    if (match) {
      if (version !== 2) fail(404);
      if (match[1] !== 'c1') return { items: [], included: { users: [] } };
      // 51 comments over two pages, newest first.
      const all = Array.from({ length: 51 }, (_, i) => ({ id: `k${100 + i}`, text: `note ${i}`, userId: i === 50 ? '102' : '100', createdAt: `2025-02-01T00:00:${String(i % 60).padStart(2, '0')}.000Z` })).reverse();
      const start = match[3] ? all.findIndex(c => c.id === match[3]) + 1 : 0;
      return { items: all.slice(start, start + 50), included: { users: [{ id: '102', username: 'cara', name: 'Cara Former' }] } };
    }
    match = /^\/planka\/api\/cards\/(\w+)\/actions$/.exec(path);
    if (match) {
      return { items: [
        { id: 'x2', type: 'moveCard', data: {}, userId: '100' },
        { id: 'x1', type: 'commentCard', data: { text: 'v1 note' }, userId: '100', createdAt: '2024-01-01T00:00:00.000Z' },
      ], included: { users } };
    }
    return fail(404);
  };
  return { request, calls };
}

const credentials = { url: 'https://planka.example.com/planka', username: 'ann', password: 'secret-pw' };

async function main() {
  const { parsePlankaApi, plankaLabelColor, MAX_PLANKA_CARDS } = await import('../models/lib/plankaApiFormat.js');
  const client = await import('../models/lib/apiImport/planka.js');
  const { WEKAN_COLOR_HEX } = await import('../models/lib/kanriFormat.js');
  const { API_IMPORT_SERVICES } = require('../models/lib/apiImportServices.js');
  let passed = 0;
  const test = async (name, fn) => { await fn(); passed += 1; console.log('  ok -', name); };

  await test('planka is a service with url, username and a secret password', async () => {
    const service = API_IMPORT_SERVICES.find(s => s.key === 'planka');
    assert.deepEqual(service.fields.map(f => [f.name, Boolean(f.secret)]), [['url', false], ['username', false], ['password', true]]);
  });

  await test('a v2 board maps lists, cards, dates, members, labels, task lists and comments', async () => {
    const parsed = parsePlankaApi({ planka: v2Board(), comments: { c1: [
      { text: 'Hello', userId: '100', createdAt: '2025-02-01T00:00:00.000Z' },
      { text: 'From a former member', userId: '102' },
      { text: '   ' }] }, commentUsers: { 102: { username: 'cara', name: 'Cara Former' } } });
    assert.equal(parsed.board.name, 'Website');
    assert.deepEqual(parsed.columns.map(c => c.title), ['Todo', 'Done', 'Todo (2)'], 'by position, repeated name gets (2)');
    assert.deepEqual(parsed.swimlanes, [{ name: 'Default' }]);
    assert.deepEqual(parsed.warnings, []);
    const c1 = parsed.tasks.find(t => t.ref === 'c1');
    assert.equal(c1.title, 'Write copy');
    assert.equal(c1.description, 'Draft *it*');
    assert.equal(c1.column_name, 'Todo');
    assert.equal(c1.swimlane_name, 'Default');
    assert.equal(c1.date_due, '2025-06-01T12:00:00.000Z');
    assert.equal(c1.due_complete, true);
    assert.equal(c1.date_creation, '2025-01-01T00:00:00.000Z');
    assert.equal(c1.owner_username, 'ann');
    assert.deepEqual(c1.assignees, ['bob'], 'an unknown member is left out');
    assert.deepEqual(c1.tags, [{ name: 'bug', color: 'red' }, { name: 'later', color: '#6c99bb' },
      { name: 'egg-yellow', color: 'yellow' }, { name: 'odd' }]);
    assert.deepEqual(c1.checklists, [
      { title: 'First', items: [{ title: 'Plan', done: true }] },
      { title: 'Steps', items: [{ title: 'Intro', done: true }, { title: 'Outro', done: false }] }]);
    assert.deepEqual(c1.comments, [
      { text: 'Hello', author: 'ann', authorName: 'Ann Example', date: '2025-02-01T00:00:00.000Z' },
      { text: 'From a former member', author: 'cara', authorName: 'Cara Former' }]);
    const c2 = parsed.tasks.find(t => t.ref === 'c2');
    assert.equal(c2.column_name, 'Done');
    assert.equal(c2.description, '');
    assert.equal(c2.date_due, undefined);
    assert.equal(c2.archived, undefined);
    const c3 = parsed.tasks.find(t => t.ref === 'c3');
    assert.equal(c3.archived, true, 'an archive-list card is archived');
    assert.equal(c3.column_name, 'Done', 'in the list it came from');
    assert.equal(parsed.tasks.some(t => t.ref === 'c4'), false, 'a trash card is not imported');
    const reasons = parsed.unsupported.map(u => u.reason).join('\n');
    assert.match(reasons, /two lists named "Todo"/);
    assert.match(reasons, /1 card\(s\) in the Planka trash/);
    assert.deepEqual(c1.attachments, [{ plankaId: 'at1', name: 'a.png' }]);
    assert.match(reasons, /due date "soon" is not a date/);
  });

  await test('Sync normalizes due timestamps and distinguishes missing from cleared dates', async () => {
    const { addPlankaSyncDueDates } = await import('../models/lib/plankaApiFormat.js');
    const board = { included: { cards: [
      { id: 'dated', dueDate: '2028-02-29T09:45:00+02:00' },
      { id: 'cleared', dueDate: null },
      { id: 'partial' },
    ] } };
    const tasks = board.included.cards.map(card => ({ externalId: card.id }));
    assert.deepEqual(addPlankaSyncDueDates(board, tasks), [
      { externalId: 'dated', dueDate: '2028-02-29T07:45:00.000Z' },
      { externalId: 'cleared', dueDate: '' },
      { externalId: 'partial' },
    ]);
    board.included.cards[0].dueDate = '2028-02-29';
    assert.throws(() => addPlankaSyncDueDates(board, tasks), /invalid due date/i);
  });

  await test('Sync reads completion from v1 and v2 cards and ignores omitted flags', async () => {
    const { addPlankaSyncDueComplete, plankaDueCompleteField } = await import('../models/lib/plankaApiFormat.js');
    const board = { included: { cards: [
      { id: 'v1', isDueDateCompleted: true },
      { id: 'v2', isDueCompleted: false },
      { id: 'partial' },
    ] } };
    const tasks = board.included.cards.map(card => ({ externalId: card.id }));
    assert.deepEqual(addPlankaSyncDueComplete(board, tasks), [
      { externalId: 'v1', dueComplete: true },
      { externalId: 'v2', dueComplete: false },
      { externalId: 'partial' },
    ]);
    assert.equal(plankaDueCompleteField(board.included.cards[0]), 'isDueDateCompleted');
    assert.equal(plankaDueCompleteField(board.included.cards[1]), 'isDueCompleted');
  });

  await test('every mapped label color is a WeKan color name or a hex', async () => {
    for (const name of ['muddy-grey', 'berry-red', 'pink-tulip', 'pirate-gold', 'turquoise-sea']) {
      const color = plankaLabelColor(name);
      assert.ok(WEKAN_COLOR_HEX[color] || /^#[0-9a-f]{6}$/.test(color), `${name} -> ${color}`);
    }
    assert.equal(plankaLabelColor('LAGOON-BLUE'), 'blue');
    assert.equal(plankaLabelColor('nope'), undefined);
  });

  await test('a v1 board maps tasks on the card and isDueDateCompleted; JSON text is read too', async () => {
    const parsed = parsePlankaApi(JSON.stringify({ planka: v1Board(), comments: { c1: [{ text: 'v1 note', userId: '100' }] } }));
    assert.equal(parsed.board.name, 'Old Planka');
    assert.deepEqual(parsed.columns.map(c => c.title), ['Inbox', 'Backlog']);
    const [task] = parsed.tasks;
    assert.equal(task.column_name, 'Backlog');
    assert.equal(task.due_complete, true);
    assert.equal(task.owner_username, 'bob');
    assert.deepEqual(task.assignees, ['ann']);
    assert.deepEqual(task.tags, [{ name: 'ops', color: 'blue' }]);
    assert.deepEqual(task.checklists, [{ title: 'Tasks', items: [{ title: 'Build', done: true }] }]);
    assert.equal(task.comments[0].author, 'ann');
  });

  await test('wrong shapes are refused with a clear error', async () => {
    assert.throws(() => parsePlankaApi('not json'), /not valid JSON/);
    assert.throws(() => parsePlankaApi([]), /must be an object/);
    assert.throws(() => parsePlankaApi({ item: {} }), /must be an object/);
    assert.throws(() => parsePlankaApi({ planka: { item: {} } }), /needs "item" and "included"/);
    assert.throws(() => parsePlankaApi({ planka: { item: {}, included: { lists: [] } } }), /needs lists and cards/);
    const big = v1Board();
    big.included.cards = Array.from({ length: MAX_PLANKA_CARDS + 1 }, (_, i) => ({ id: `c${i}`, listId: 'L1' }));
    assert.throws(() => parsePlankaApi({ planka: big }), /more than 20000 cards/);
  });

  await test('the client logs in, lists boards as "project / board" and logs out', async () => {
    const { request, calls } = fakePlanka();
    const boards = await client.list(credentials, request);
    assert.deepEqual(boards, [{ id: '1', name: 'Marketing / Website' }, { id: '2', name: 'Marketing / Second' }]);
    assert.deepEqual(calls[0].body, { emailOrUsername: 'ann', password: 'secret-pw' });
    assert.equal(calls[0].method, 'POST');
    assert.equal(calls.at(-1).method, 'DELETE');
    assert.ok(calls.every(c => !c.url.includes('secret-pw')), 'the password is never in a URL');
  });

  await test('fetch reads the board and v2 comments over pages, oldest first, and parses', async () => {
    const { request, calls } = fakePlanka();
    const data = await client.fetch(credentials, '1', request);
    assert.equal(data.planka.item.name, 'Website');
    assert.equal(data.comments.c1.length, 51);
    assert.equal(data.comments.c1[0].text, 'note 0');
    assert.equal(data.commentUsers['102'].username, 'cara');
    assert.ok(calls.some(c => c.url.endsWith('/comments?beforeId=k101')), 'the second page');
    assert.ok(!calls.some(c => /cards\/c2\//.test(c.url)), 'a card with commentsTotal 0 is not asked');
    assert.ok(calls.every(c => !c.url.includes('secret-pw')));
    const parsed = parsePlankaApi(data);
    assert.equal(parsed.tasks.find(t => t.ref === 'c1').comments.at(-1).author, 'cara');
  });

  await test('fetch falls back to v1 comment actions when /comments is 404', async () => {
    const { request, calls } = fakePlanka({ version: 1, board: v1Board() });
    const data = await client.fetch(credentials, '2', request);
    assert.deepEqual(data.comments, { c1: [{ id: 'x1', text: 'v1 note', userId: '100', createdAt: '2024-01-01T00:00:00.000Z' }] });
    assert.ok(calls.some(c => c.url.endsWith('/api/cards/c1/actions')));
  });

  await test('errors keep their status; bad input is refused before any request', async () => {
    const wrong = fakePlanka();
    await assert.rejects(client.list({ ...credentials, password: 'wrong' }, wrong.request), error => error.status === 401);
    const failing = fakePlanka({ failBoard: 403 });
    await assert.rejects(client.fetch(credentials, '1', failing.request), error => error.status === 403);
    assert.equal(failing.calls.at(-1).method, 'DELETE', 'logged out even after a failure');
    const none = fakePlanka();
    await assert.rejects(client.fetch(credentials, '../x', none.request), /Choose a Planka board/);
    await assert.rejects(client.list({ ...credentials, url: 'ftp://x' }, none.request), /must start with/);
    await assert.rejects(client.list({ ...credentials, password: '' }, none.request), /username and password/);
    assert.equal(none.calls.length, 0);
    const noToken = async () => ({ pendingToken: 'p' });
    await assert.rejects(client.list(credentials, noToken), /did not log in/);
  });

  await test('v2 custom fields are custom fields, the stopwatch total spent time', () => {
    const board = v2Board();
    const card = board.included.cards[0];
    card.stopwatch = { startedAt: null, total: 5400 };
    board.included.customFieldGroups = [{ id: 'g1', name: 'Effort' }, { id: 'g2', name: 'Review' }];
    board.included.customFields = [{ id: 'f1', customFieldGroupId: 'g1', name: 'Points' }, { id: 'f2', customFieldGroupId: 'g1', name: 'Owner' },
      { id: 'f3', customFieldGroupId: 'g2', name: 'Owner' }];
    board.included.customFieldValues = [
      { cardId: card.id, customFieldGroupId: 'g1', customFieldId: 'f1', content: '5' },
      { cardId: card.id, customFieldGroupId: 'g1', customFieldId: 'f2', content: 'Ann' },
      { cardId: card.id, customFieldGroupId: 'g2', customFieldId: 'f3', content: 'Bob' },
      { cardId: card.id, customFieldGroupId: 'g1', customFieldId: 'gone', content: 'x' },
      { cardId: card.id, customFieldGroupId: 'g1', customFieldId: 'f1', content: '' },
    ];
    const parsed = parsePlankaApi({ planka: board, comments: {} });
    const task = parsed.tasks.find(t => t.ref === String(card.id));
    assert.equal(task.spent_hours, 1.5);
    assert.deepEqual(task.custom_fields, { Points: '5', 'Effort: Owner': 'Ann', 'Review: Owner': 'Bob' },
      'a field name in two groups is told apart by its group');
    // Negative: a value of a field the export does not name is reported; the
    // stopwatch is no loss any more.
    const reasons = parsed.unsupported.map(u => u.reason).join('|');
    assert.match(reasons, /1 Planka custom field value\(s\) of a field the export does not name/);
    assert.doesNotMatch(reasons, /stopwatch/);
  });

  await test('Sync suggestions use only unique list IDs from the selected board', async () => {
    const { plannedApiImportSource } = require('../models/lib/listSyncSourceIdentity');
    const url = 'https://planka.example.com/server';
    const plan = id => plannedApiImportSource('planka', url + '/', id);
    assert.deepEqual(plan('board-1'), { type: 'planka', url, projectKey: 'board-1' });
    for (const id of ['', 'B/L', 'a'.repeat(65), 1]) assert.equal(plan(id), undefined);
    const planka = v2Board();
    const hints = () => parsePlankaApi({ planka }).importStatusIds;
    assert.deepEqual(hints(), { Todo: 'L1', Done: 'L2', 'Todo (2)': 'L3' });
    planka.included.lists.push({ id: 'L1', name: 'Copy', type: 'active', position: 4 },
      { id: 'L4', name: 'Other', boardId: '2', position: 5 },
      { id: 'bad/id', name: 'Invalid', position: 6 });
    assert.deepEqual(hints(), { Done: 'L2', 'Todo (2)': 'L3' });
  });

  await test('List Sync keeps stable comment IDs and only requests comments when selected', async () => {
    const { fetchForSync } = await import('../models/lib/apiImport/planka.js');
    const { parsePlankaApi } = await import('../models/lib/plankaApiFormat.js');
    const { calls, request } = fakePlanka();
    const base = await fetchForSync(credentials, '1', request, ['title']);
    assert.equal(base.comments, undefined);
    assert.ok(!calls.some(call => call.url.includes('/comments')));
    const raw = await fetchForSync(credentials, '1', request, ['comments']);
    assert.deepEqual(raw.comments.c2, []);
    const task = parsePlankaApi(raw).tasks.find(item => item.externalId === 'c1');
    assert.equal(task.comments.length, 51);
    assert.equal(task.comments[0].externalId, 'planka:k100');
    const incomplete = await fetchForSync(credentials, '1', async (url, opts) =>
      url.includes('/comments?') ? {} : request(url, opts), ['comments']);
    assert.equal(Object.hasOwn(incomplete.comments, 'c1'), false);
  });

  await test('Planka sends comments only after checking the current remote card and local edit', async () => {
    const { writeCardChanges } = await import('../models/lib/apiImport/planka.js');
    const card = { id: '90', boardId: '77', listId: 'list' };
    const seen = [];
    let comment = { id: '121', text: 'Ready' };
    const request = async (url, opts) => {
      const path = new URL(url).pathname.replace('/planka', '');
      seen.push([path, opts.method]);
      if (path === '/api/access-tokens') return { item: 'token' };
      if (path === '/api/access-tokens/me') return {};
      if (path === '/api/boards/77') return { item: { id: '77' }, included: { cards: [card] } };
      if (path === '/api/cards/90') return { item: card };
      if (path === '/api/comments/121' && opts.method === 'DELETE') {
        const removed = comment;
        comment = null;
        return { item: removed };
      }
      if (path === '/api/comments/121') {
        assert.equal(opts.method, 'PATCH');
        assert.deepEqual(opts.body, { text: 'Updated' });
        comment = { ...comment, text: opts.body.text };
        return { item: comment };
      }
      if (path === '/api/cards/90/comments' && opts.method === 'GET') return { items: comment ? [comment] : [] };
      assert.equal(path, '/api/cards/90/comments');
      assert.deepEqual(opts.body, { text: 'Ready' });
      return { item: { id: '121' } };
    };
    await writeCardChanges(credentials, '77', request, () => [], async (targets, send, edit, remove) => {
      assert.ok(targets.has('90'));
      assert.equal(await send('90', { text: 'Stale' }, async () => false), null);
      assert.equal(await send('90', { text: 'Ready' }, async () => true), 'planka:121');
      assert.equal(await edit('90', 'planka:121', 'Another baseline', 'Must not write', async () => true), false);
      assert.equal(await edit('90', 'planka:121', 'Ready', 'Updated', async () => true), true);
      assert.equal(await edit('90', 'planka:121', 'Ready', 'Updated', async () => true), true);
      assert.equal(await remove('90', 'planka:121', text => text === 'Ready', async () => true), false);
      assert.equal(await remove('90', 'planka:121', text => text === 'Updated', async () => false), false);
      assert.equal(await remove('90', 'planka:121', text => text === 'Updated', async () => true), true);
      assert.equal(await remove('90', 'planka:121', () => false, async () => true), true);
    });
    assert.equal(seen.filter(([path, method]) => path.endsWith('/comments') && method === 'POST').length, 1);
    assert.equal(seen.filter(([, method]) => method === 'PATCH').length, 1);
    assert.equal(seen.filter(([path, method]) => path === '/api/comments/121' && method === 'DELETE').length, 1);
  });

  await test('Planka checklist identities survive renames, and v1 tasks have a stable group', async () => {
    const { addPlankaSyncChecklists } = await import('../models/lib/plankaApiFormat.js');
    const sync = board => addPlankaSyncChecklists(board, [{ externalId: 'c1' }])[0].plankaChecklists;
    const board = v2Board();
    assert.deepEqual(sync(board).map(list => [list.externalId, list.items.map(task => task.externalId)]),
      [['tl0', ['t3']], ['tl1', ['t1', 't2']]]);
    board.included.taskLists.find(list => list.id === 'tl1').name = 'Renamed';
    assert.equal(sync(board)[1].externalId, 'tl1');
    assert.equal(sync(board)[1].title, 'Renamed');
    assert.equal(sync(v1Board())[0].externalId, 'legacy:tasks');
    const complete = value => addPlankaSyncChecklists(value, [{ externalId: 'c1' }])[0].plankaChecklistsComplete;
    assert.equal(complete(board), true);
    assert.equal(complete(v1Board()), false);
    board.included.tasks.push(null);
    assert.equal(complete(board), false);
    assert.deepEqual(sync({ included: { taskLists: [], tasks: [] } }), []);
    assert.equal(complete({ included: { taskLists: [], tasks: [] } }), true);
    assert.equal(complete({ included: { tasks: [] } }), false);
  });

  await test('Planka checklist updates check the current board and skip a duplicated or relinked task', async () => {
    const { writeCardChanges } = await import('../models/lib/apiImport/planka.js');
    const card = { id: '90', listId: '81' };
    const list = { id: '11', cardId: '90', name: 'Review' };
    const task = { id: '22', taskListId: '11', name: 'Inspect', isCompleted: false };
    let tasks = [task];
    const patches = [];
    const request = async (url, opts) => {
      const path = new URL(url).pathname.replace('/planka', '');
      if (path === '/api/access-tokens') return { item: 'token' };
      if (path === '/api/access-tokens/me') return {};
      if (path === '/api/boards/77') return { item: { id: '77' }, included: { cards: [card], taskLists: [list], tasks } };
      patches.push([path, opts.method, opts.body]);
      return { item: { ...task, ...opts.body } };
    };
    await writeCardChanges(credentials, '77', request, () => [], undefined, async (board, patch) => {
      const change = { cardId: '90', listId: '11', taskId: '22', values: { isCompleted: true }, previous: { isCompleted: false } };
      tasks = [task, { ...task }];
      assert.equal(await patch(change, async () => true), false);
      tasks = [{ ...task, taskListId: '12' }];
      assert.equal(await patch(change, async () => true), false);
      tasks = [task];
      assert.equal(await patch(change, async () => false), false);
      assert.equal(await patch(change, async () => true), true);
    });
    assert.deepEqual(patches, [['/api/tasks/22', 'PATCH', { isCompleted: true }]]);
  });

  await test('Planka checklist creation checks the current parent and acknowledges the created ID', async () => {
    const { writeCardChanges } = await import('../models/lib/apiImport/planka.js');
    const card = { id: '90', listId: '81' };
    const list = { id: '11', cardId: '90', name: 'Existing', position: 100 };
    const posts = [];
    let listId = '81';
    let validParent = true;
    const request = async (url, opts) => {
      const path = new URL(url).pathname.replace('/planka', '');
      if (path === '/api/access-tokens') return { item: 'token' };
      if (path === '/api/access-tokens/me') return {};
      if (path === '/api/boards/77') return { item: { id: '77' },
        included: { cards: [{ ...card, listId }], taskLists: [list], tasks: [] } };
      posts.push([path, opts.method, opts.body]);
      return { item: { id: '22', taskListId: validParent ? '11' : '12', ...opts.body } };
    };
    await writeCardChanges(credentials, '77', request, () => [], undefined, async (board, patch, create) => {
      const change = { cardId: '90', listId: '11', values: { name: 'New task', isCompleted: true } };
      const mustNotReserve = () => assert.fail('must not reserve a POST on a moved card');
      listId = '82';
      assert.equal(await create(change, mustNotReserve), undefined);
      listId = '81';
      assert.equal(await create(change, () => false), undefined);
      assert.equal(await create(change, () => true), '22');
      validParent = false;
      await assert.rejects(() => create(change, () => true), /did not confirm the checklist creation/);
    });
    const post = ['/api/task-lists/11/tasks', 'POST', { name: 'New task', isCompleted: true, position: 65536 }];
    assert.deepEqual(posts, [post, post]);
  });

  await test('Planka checklist deletion compares the full list and respects a moved or linked task', async () => {
    const { writeCardChanges } = await import('../models/lib/apiImport/planka.js');
    const card = { id: '90', listId: '81' };
    const list = { id: '11', cardId: '90', name: 'Existing', position: 100 };
    const task = { id: '22', taskListId: '11', name: 'Check', isCompleted: false };
    const deletions = [];
    let tasks = [task];
    const request = async (url, opts) => {
      const path = new URL(url).pathname.replace('/planka', '');
      if (path === '/api/access-tokens') return { item: 'token' };
      if (path === '/api/access-tokens/me') return {};
      if (path === '/api/boards/77') return { item: { id: '77' },
        included: { cards: [card], taskLists: [list], tasks } };
      deletions.push([path, opts.method]);
      return { item: list };
    };
    await writeCardChanges(credentials, '77', request, () => [], undefined, async (board, patch, create, remove) => {
      const target = { cardId: '90', listId: '11' };
      const unchanged = (title, items) => JSON.stringify([title, items]) === JSON.stringify(['Existing', [['22', 'Check', false]]]);
      assert.equal(await remove(target, unchanged, () => false), false);
      tasks = [task, { ...task, id: '23' }];
      assert.equal(await remove(target, unchanged, () => true), false);
      tasks = [{ ...task, linkedCardId: '91' }];
      assert.equal(await remove(target, unchanged, () => true), false);
      tasks = [{ ...task, taskListId: '12' }];
      assert.equal(await remove({ ...target, taskId: '22' }, () => true, () => true), false);
      tasks = [task];
      assert.equal(await remove(target, unchanged, () => true), true);
    });
    assert.deepEqual(deletions, [['/api/task-lists/11', 'DELETE']]);
  });

  console.log(`\nplankaApiImport: ${passed} checks passed`);
}

main().catch(error => { console.error(error); process.exit(1); });

require('node:test').test('Planka sync uses exact stopped seconds and leaves running or missing stopwatches alone', async () => {
  const { addPlankaSyncSpentTime, plankaStopwatchForHours } = await import('../models/lib/plankaApiFormat.js');
  const board = { included: { cards: [
    { id: 'stopped', stopwatch: { startedAt: null, total: 3601 } },
    { id: 'running', stopwatch: { startedAt: '2026-12-01T10:00:00Z', total: 3600 } },
    { id: 'disabled', stopwatch: null }, { id: 'missing' },
  ] } };
  const [stopped, running, disabled, missing] = addPlankaSyncSpentTime(board, board.included.cards.map(({ id }) => ({ externalId: id })));
  assert.equal(stopped.spentTime, 3601 / 3600);
  assert.equal(disabled.spentTime, 0);
  assert.equal(running.spentTime, undefined);
  assert.equal(missing.spentTime, undefined);
  assert.deepEqual(plankaStopwatchForHours(1.5), { startedAt: null, total: 5400 });
  assert.equal(plankaStopwatchForHours(1.0001), undefined);
  const { planTaskTextWriteBack } = require('../models/lib/listSyncWriteBack');
  const card = { syncExternalId: 'stopped', spentTime: 1.5, syncLastSource: { spentTime: 3601 / 3600 } };
  assert.deepEqual(planTaskTextWriteBack({ tasks: [stopped], cards: [card], fields: ['spentTime'] })[0].body,
    { spentTime: 1.5 });
  assert.deepEqual(planTaskTextWriteBack({ tasks: [{ ...stopped, spentTime: 2 }], cards: [card], fields: ['spentTime'] }), []);
});

require('node:test').test('Planka sends stopped stopwatch changes and skips a stopwatch started since the board read', async () => {
  const { writeCardChanges } = await import('../models/lib/apiImport/planka.js');
  const stored = { id: 'card', boardId: 'board', listId: 'list', stopwatch: { startedAt: null, total: 3600 } };
  const writes = [];
  let startedAt = null;
  const credentials = { url: 'https://planka.example.com', username: 'test', password: 'fixture' };
  const request = async (url, options) => {
    const { pathname } = new URL(url);
    if (pathname === '/api/access-tokens') return { item: 'session' };
    if (pathname === '/api/access-tokens/me') return {};
    if (pathname === '/api/boards/board') return { item: { id: 'board' }, included: { cards: [stored] } };
    assert.equal(pathname, '/api/cards/card');
    if (options.method === 'GET') return { item: { ...stored, stopwatch: { ...stored.stopwatch, startedAt } } };
    writes.push(options.body);
    return { item: { ...stored, stopwatch: { ...options.body.stopwatch } } };
  };
  const body = { stopwatch: { startedAt: null, total: 5400 } };
  const plan = async () => [{ id: 'card', body, stillCurrent: async () => true }];
  await writeCardChanges(credentials, 'board', request, plan);
  assert.deepEqual(writes, [body]);
  startedAt = '2026-12-01T10:00:00Z';
  await writeCardChanges(credentials, 'board', request, plan);
  assert.deepEqual(writes, [body]);
});

require('node:test').test('Planka sync removes only its own labels and ignores incomplete label snapshots', async () => {
  const { addPlankaSyncLabels, parsePlankaApi } = await import('../models/lib/plankaApiFormat.js');
  const { selectedIssueLabelNames, planIssueLabels } = require('../models/lib/listSyncIssueDetails');
  const planka = {
    item: { id: 'board' },
    included: { lists: [{ id: 'list', name: 'Work' }], cards: [{ id: 'card', listId: 'list', name: 'Card' }],
      labels: [{ id: 'label', name: 'New' }], cardLabels: [{ cardId: 'card', labelId: 'label' }] },
  };
  const names = () => selectedIssueLabelNames(addPlankaSyncLabels(planka, parsePlankaApi({ planka }).tasks)[0], 'planka');
  const card = { labelIds: ['local', 'old'], syncLabelIds: ['old'] };
  const ids = new Map([['New', 'new']]);
  assert.deepEqual(names(), ['New']);
  assert.deepEqual(planIssueLabels(card, names(), ids, true), { labelIds: ['local', 'new'], syncLabelIds: ['new'] });
  planka.included.cardLabels = [];
  assert.deepEqual(planIssueLabels(card, names(), ids, true), { labelIds: ['local'], syncLabelIds: [] });
  planka.included.cardLabels = [{ cardId: 'card', labelId: 'unknown' }];
  assert.equal(names(), undefined);
  delete planka.included.cardLabels;
  assert.equal(names(), undefined);
});

require('node:test').test('Planka updates only changed card-label associations and supports the legacy routes', async () => {
  const { writeCardChanges } = await import('../models/lib/apiImport/planka.js');
  const card = { id: 'card', boardId: 'board', listId: 'list' };
  const board = { item: { id: 'board' }, included: { cards: [card] } };
  const writes = [];
  let legacy = false;
  const request = async (url, options) => {
    const { pathname } = new URL(url);
    if (pathname === '/api/access-tokens') return { item: 'session' };
    if (pathname === '/api/access-tokens/me') return {};
    if (pathname === '/api/boards/board') return board;
    if (pathname === '/api/cards/card') return { item: card, included: {
      cardLabels: [{ cardId: 'card', labelId: 'old' }, { cardId: 'card', labelId: 'unchanged' }],
    } };
    writes.push([options.method, pathname, options.body]);
    if (legacy && pathname.includes('card-labels')) throw Object.assign(new Error('missing route'), { status: 404 });
    return { item: { cardId: 'card', labelId: options.body?.labelId || 'old' } };
  };
  const credentials = { url: 'https://planka.example.com', username: 'test', password: 'fixture' };
  const plan = async () => [{ id: 'card', stillCurrent: async () => true, labelChanges: [
    { action: 'add', labelId: 'unchanged' }, { action: 'add', labelId: 'new' }, { action: 'remove', labelId: 'old' },
  ] }];
  await writeCardChanges(credentials, 'board', request, plan);
  assert.deepEqual(writes.splice(0), [
    ['POST', '/api/cards/card/card-labels', { labelId: 'new' }],
    ['DELETE', '/api/cards/card/card-labels/labelId:old', undefined],
  ]);
  legacy = true;
  await writeCardChanges(credentials, 'board', request, plan);
  assert.deepEqual(writes.filter(([, path]) => !path.includes('card-labels')), [
    ['POST', '/api/cards/card/labels', { labelId: 'new' }],
    ['DELETE', '/api/cards/card/labels/old', undefined],
  ]);
});

require('node:test').test('Planka label planning keeps independent assignments and skips renamed or ambiguous labels', () => {
  const { planPlankaLabelChanges } = require('../models/lib/plankaLabelWriteBack');
  const card = { labelIds: ['added', 'local'], plankaLabelBaseline: {
    localIds: ['old', 'local'], remote: [{ id: 'remote-old', localId: 'old', name: 'Old' }],
  } };
  const labels = [{ _id: 'added', name: 'New' }, { _id: 'old', name: 'Old' }, { _id: 'local', name: 'Local' }];
  const catalog = [{ id: 'remote-new', name: 'New' }, { id: 'remote-old', name: 'Old' }, { id: 'untouched', name: 'Someone else' }];
  const attached = catalog.slice(1);
  assert.deepEqual(planPlankaLabelChanges(card, labels, catalog, attached), [
    { action: 'add', labelId: 'remote-new', localId: 'added', name: 'New' },
    { action: 'remove', labelId: 'remote-old', localId: 'old', name: 'Old' },
  ]);
  assert.deepEqual(planPlankaLabelChanges(card, labels, [
    ...catalog.map(label => label.id === 'remote-old' ? { ...label, name: 'Renamed' } : label),
    { id: 'duplicate', name: 'New' },
  ], attached), []);
});

require('node:test').test('Planka acknowledges a local addition already present on the remote card', () => {
  const { planPlankaLabelChanges } = require('../models/lib/plankaLabelWriteBack');
  const card = { labelIds: ['local'], plankaLabelBaseline: { localIds: [], remote: [] } };
  const labels = [{ _id: 'local', name: 'Ready' }];
  const catalog = [{ id: 'remote', name: 'Ready' }, { id: 'unrelated', name: 'Other' }];
  assert.deepEqual(planPlankaLabelChanges(card, labels, catalog, catalog), [
    { action: 'add', labelId: 'remote', localId: 'local', name: 'Ready' },
  ]);
  card.plankaLabelBaseline.localIds.push('local');
  assert.deepEqual(planPlankaLabelChanges(card, labels, catalog, catalog), []);
});

require('node:test').test('Planka member snapshots retain uncertainty for hidden or ambiguous users', async () => {
  const { plankaMemberSnapshots } = await import('../models/lib/plankaApiFormat.js');
  const included = {
    cards: [{ id: 'c1' }, { id: 'c2' }, { id: 'c3' }],
    users: [{ id: 'u1', email: 'Known@Example.test' }, { id: 'u2', email: 'one@example.test' },
      { id: 'u2', email: 'two@example.test' }],
    cardMemberships: [
      { cardId: 'c1', userId: 'u1' }, { cardId: 'c1', userId: 'u2' }, { cardId: 'c2', userId: 'u3' },
    ],
  };
  const raw = { planka: { item: { id: 'b1' }, included } };
  assert.deepEqual(plankaMemberSnapshots(raw, 'b1'), new Map([
    ['c1', { emails: ['known@example.test'], complete: false }],
    ['c2', { emails: [], complete: false }],
    ['c3', { emails: [], complete: true }],
  ]));
  assert.equal(plankaMemberSnapshots(raw, 'other'), undefined);
  included.cardMemberships.push({ userId: 'u1' });
  assert.equal(plankaMemberSnapshots(raw, 'b1'), undefined);
  delete included.cardMemberships;
  assert.equal(plankaMemberSnapshots(raw, 'b1'), undefined);
});

require('node:test').test('Planka list Sync scopes reads and writes to the selected list', async () => {
  const { fetchForSync, writeCardChanges, listSyncLists } = await import('../models/lib/apiImport/planka.js');
  const board = v2Board();
  const requests = [];
  let currentList = 'L1';
  const request = async (target, options) => {
    const pathname = new URL(target).pathname.replace(/^\/planka/, '');
    requests.push([options.method, pathname]);
    if (pathname === '/api/access-tokens') return { item: 'session' };
    if (pathname === '/api/access-tokens/me') return {};
    if (pathname === '/api/boards/1') return board;
    assert.equal(pathname, '/api/cards/c1');
    return { item: { ...board.included.cards.find(card => card.id === 'c1'), boardId: '1',
      listId: currentList, ...options.body } };
  };
  assert.deepEqual(await listSyncLists(credentials, '1', request), [
    { id: '1/L2', name: 'Done' }, { id: '1/L1', name: 'Todo' }, { id: '1/L3', name: 'Todo' },
  ]);
  const raw = await fetchForSync(credentials, '1/L1', request, ['title']);
  assert.deepEqual(raw.planka.included.lists.map(list => list.id), ['L1']);
  assert.deepEqual(raw.planka.included.cards.map(card => card.id), ['c1']);
  await assert.rejects(fetchForSync(credentials, '1/a', request), /selected active list/);
  await assert.rejects(fetchForSync(credentials, '1/missing', request), /selected active list/);
  const plan = async scoped => {
    assert.deepEqual(scoped.included.cards.map(card => card.id), ['c1']);
    return ['c1', 'c2'].map(id => ({ id, body: { name: 'Updated' }, stillCurrent: async () => true }));
  };
  await writeCardChanges(credentials, '1/L1', request, plan);
  assert.deepEqual(requests.filter(([method]) => method === 'PATCH'), [['PATCH', '/api/cards/c1']]);
  currentList = 'L2';
  await writeCardChanges(credentials, '1/L1', request, plan);
  assert.deepEqual(requests.filter(([method]) => method === 'PATCH'), [['PATCH', '/api/cards/c1']]);
});

require('node:test').test('Planka downloads use the configured origin, fixed route and a short-lived cookie', async () => {
  const { downloadPlankaFile, withPlankaFiles } = await import('../models/lib/apiImport/planka.js');
  const { parsePlankaApi } = await import('../models/lib/plankaApiFormat.js');
  const board = v2Board();
  board.included.cards.find(row => row.id === 'c1').coverAttachmentId = 'a';
  board.included.attachments = [
    { id: 'a', cardId: 'c1', type: 'file', name: 'Photo', data: { size: 3, url: 'https://other.invalid/image.png' } },
    { id: 'b', cardId: 'c1', name: 'Photo.png', url: '/attachments/b/download/photo.png' },
    { id: 'b', cardId: 'c1', name: 'duplicate' },
    { id: 'link', cardId: 'c1', type: 'link', name: 'Docs', data: { url: 'https://example.org/' } },
    { id: '../bad', cardId: 'c2', name: 'bad' },
  ];
  const parsed = parsePlankaApi({ planka: board });
  const files = parsed.tasks.find(row => row.ref === 'c1').attachments;
  assert.deepEqual(files.map(row => row.name), ['Photo.png', 'Photo.png', 'Docs.txt']);
  assert.ok(files[0].cover);
  assert.ok(parsed.unsupported.some(row => row.path === '/attachments'));
  const calls = [];
  const request = async (url, options) => {
    calls.push(url);
    if (options.method === 'POST') return { item: 'session' };
    if (options.method === 'DELETE') return null;
    assert.equal(options.size, 3);
    assert.deepEqual(options.headers, { Cookie: 'accessToken=session' });
    return { stream: require('node:stream').Readable.from([Buffer.from([1, 0, 3])]), type: 'image/png' };
  };
  await withPlankaFiles({ ...credentials, token: credentials.password }, request, async auth => {
    assert.equal((await downloadPlankaFile(auth, files[2], request)).buffer.toString(), 'https://example.org/');
    assert.deepEqual(await require('node:stream/consumers').buffer((await downloadPlankaFile(auth, files[0], request)).stream), Buffer.from([1, 0, 3]));
    assert.ok((await downloadPlankaFile(auth, { plankaId: '../x' }, request)).lost);
    assert.ok((await downloadPlankaFile(null, files[0], request)).lost);
  });
  assert.deepEqual(calls, ['/api/access-tokens', '/attachments/a/download/file', '/api/access-tokens/me']
    .map(path => credentials.url + path));
});

require('node:test').test('Planka v2 reads archived cards and their attachments beyond the first page', async () => {
  const client = await import('../models/lib/apiImport/planka.js');
  const { parsePlankaApi } = await import('../models/lib/plankaApiFormat.js');
  const board = v2Board();
  board.included.cards = [];
  const archive = Array.from({ length: 51 }, (_, i) => ({ id: 'old' + i, listId: 'a', name: 'Archive',
    commentsTotal: 0, listChangedAt: '2026-01-02T03:04:05.000Z' }));
  const data = await client.fetch(credentials, '1', async (url, options) => {
    if (options.method === 'POST') return { item: 'session' };
    if (options.method === 'DELETE') return null;
    if (url.endsWith('/boards/1')) return board;
    assert.match(url, /lists\/a\/cards/);
    if (!url.includes('?')) return { items: archive.slice(0, 50) };
    assert.equal(new URL(url).searchParams.get('before[id]'), 'old49');
    return { items: archive.slice(50), included: { attachments: [{ id: 'file', cardId: 'old50', name: 'abc' }] } };
  });
  const parsed = parsePlankaApi(data);
  assert.equal(parsed.tasks.length, 51);
  assert.equal(parsed.tasks.at(-1).attachments[0].plankaId, 'file');
});

require('node:test').test('v1.26 bypasses the HTML fallback and keeps the original comment ID', async () => {
  const client = await import('../models/lib/apiImport/planka.js');
  const board = v1Board();
  board.included.projects = [{ id: '9' }];
  const { request, calls } = fakePlanka({ board, version: 1 });
  const result = await client.fetch(credentials, '2', request);
  assert.equal(result.comments.c1[0].id, 'x1');
  assert.ok(!calls.some(call => call.url.endsWith('/comments')));
});

require('node:test').test('Planka keeps unused labels and task assignees and budgets time for nested files', async () => {
  const { parsePlankaApi } = await import('../models/lib/plankaApiFormat.js');
  const { importRecordCount } = await import('../models/lib/importDeadline.js');
  const board = v2Board();
  board.included.labels.push({ id: 'unused', name: 'Ready', color: 'berry-red' });
  board.included.tasks[0].assigneeUserId = '101';
  const parsed = parsePlankaApi({ planka: board });
  assert.ok(parsed.boardLabels.some(label => label.name === 'Ready' && label.color === 'red'));
  assert.equal(parsed.tasks.find(task => task.ref === 'c1').checklists[1].items[1].assignee, 'bob');
  assert.equal(importRecordCount({ planka: board }), board.included.cards.length + 1);
  assert.equal(importRecordCount({ tasks: parsed.tasks }), parsed.tasks.length + 1);
});

require('node:test').test('repeat imports require the original importer and current board admin, and refuse ambiguity', async () => {
  const code = require('node:fs').readFileSync(require.resolve('../server/lib/apiBoardReimport.js'), 'utf8')
    .replace(/^import .*;$/gm, '').replace(/^export /gm, '');
  const source = { type: 'planka', url: credentials.url, projectKey: 'B' };
  const board = { _id: 'local', importRunId: 'run', hasAdmin: user => user !== 'former' };
  const candidates = [board];
  const { importApiBoard, missingImportedComments } = Function('require', 'Boards', 'ImportRuns', 'Meteor', 'CardComments',
    code + '\nreturn { importApiBoard, missingImportedComments };')(
    name => name === '/models/activities' ? { default: { findOneAsync: async () => null } }
      : require('../models/lib/listSyncSourceIdentity.js'),
    { find: selector => {
      assert.equal(selector['importSyncSource.url'], source.url);
      assert.equal(selector['importSyncSource.projectKey'], source.projectKey);
      return { fetchAsync: async () => candidates };
    } },
    { findOneAsync: async selector => selector.userId !== 'other' && selector.source === 'planka' },
    { Error },
    { find: () => ({ fetchAsync: async () => [{ text: 'Older comment' }, { syncCommentId: 'planka:1', text: 'Local' }] }) },
  );
  const run = user => importApiBoard({ importSyncSource: source, create() { return this.resumeBoard._id; } },
    user, {}, () => 'new');
  assert.equal(await run('former'), 'new');
  assert.equal(await run('other'), 'new');
  assert.equal(await run('owner'), 'local');
  candidates.push({ ...board, _id: 'second' });
  await assert.rejects(run('owner'), /ambiguous-planka-import/);
  const added = await missingImportedComments('local', 'card', [
    { text: 'Older comment', syncCommentId: 'planka:2' }, { text: 'Remote', syncCommentId: 'planka:1' },
    { text: 'Older comment', syncCommentId: 'planka:3' },
  ]);
  assert.deepEqual(added, [{ text: 'Older comment', syncCommentId: 'planka:3' }]);
});

require('node:test').test('Planka streams validate exact lengths, including chunked responses above 1 GiB', async () => {
  const { checkedBody } = require('../server/lib/plankaAttachment');
  const chunk = Buffer.alloc(65536);
  async function* large() {
    for (let i = 0; i < 16385; i++) yield chunk;
  }
  let count = 0;
  for await (const part of checkedBody(large(), 16385 * chunk.length)) {
    assert.equal(part, chunk);
    count++;
  }
  assert.equal(count, 16385);
  const read = size => Array.fromAsync(checkedBody([Buffer.from('abc')], size));
  await assert.rejects(read(4), /Incomplete/);
  await assert.rejects(read(2), /Oversized/);
  assert.equal((await read(undefined))[0].toString(), 'abc');
  const { importDeadlineFor } = await import('../models/lib/importDeadline.js');
  const doc = { tasks: [{ attachments: [{ plankaId: 'A' }] }] };
  assert.equal(importDeadlineFor(120000, doc, 'planka'), 0);
  assert.ok(importDeadlineFor(120000, doc, 'kanboard') > 0);
  assert.ok(importDeadlineFor(120000, { tasks: [] }, 'planka') > 0);
});

require('node:test').test('Planka v1 background paths stay relative and field selection excludes pictures', async () => {
  const { fetch, plankaBackgroundPath } = await import('../models/lib/apiImport/planka.js');
  const { parsePlankaApi } = await import('../models/lib/plankaApiFormat.js');
  const path = '/project-background-images/ab-12/original.jpg';
  const raw = await fetch(credentials, 'B', async (url, options) => {
    if (options.method === 'POST') return { item: 'session' };
    if (options.method === 'DELETE') return null;
    return { item: { id: 'B', projectId: 'P' }, included: { lists: [], cards: [], projects: [
      { id: 'P', background: { type: 'image' }, backgroundImage: { url: 'https://other.invalid' + path } },
    ] } };
  });
  assert.equal(raw.background, path);
  assert.equal(parsePlankaApi(raw).board.background, path);
  assert.equal(parsePlankaApi(raw, ['description']).board.background, undefined);
  for (const bad of [path + '?next=secret', path.replace('ab-12', '..'), '/api/access-tokens']) {
    assert.ok(!plankaBackgroundPath(bad));
  }
});

require('node:test').test('Planka maps the selected cover to its local file on first import and on retry', async () => {
  const { parsePlankaApi } = await import('../models/lib/plankaApiFormat.js');
  const board = v2Board();
  board.included.cards.find(row => row.id === 'c1').coverAttachmentId = 'second';
  board.included.attachments = ['first', 'second'].map(id => ({ id, cardId: 'c1', name: 'same.png' }));
  const files = parsePlankaApi({ planka: board }).tasks.find(row => row.ref === 'c1').attachments;
  const source = require('node:fs').readFileSync(require.resolve('../models/kanboardCreator.js'), 'utf8');
  const method = source.slice(source.indexOf('  async createAttachments('), source.indexOf('  // One board custom field'));
  let coverId = '';
  const stored = [];
  const create = require('node:vm').runInNewContext('({' + method + '}).createAttachments', {
    Meteor: { isServer: true }, attachmentAuth: new WeakMap(),
    ReactiveCache: { getAttachments: () => stored },
    require(name) {
      if (name === '/models/lib/attachmentSoftDelete') return { liveAttachments: selector => selector };
      return { default: { writeAsync(buffer, { meta }) {
        const file = { _id: 'local-' + meta.plankaId, meta };
        stored.push(file);
        return file;
      } } };
    },
    Cards: { direct: { updateAsync(selector, update) {
      assert.equal(selector._id, 'card');
      assert.equal(selector.boardId, 'board');
      if (selector.coverId.$in.includes(coverId ?? null)) coverId = update.$set.coverId;
    } } },
  });
  const receiver = { source: 'planka', wantsAttachments: true, losses: [], _user: () => 'u' };
  const run = () => create.call(receiver, files, { boardId: 'board', cardId: 'card' }, () => ({ buffer: Buffer.alloc(1) }));
  await run();
  assert.equal(coverId, 'local-second');
  receiver.resumeBoard = {};
  for (const before of [null, undefined, '', 'local-choice']) {
    coverId = before;
    await run();
    assert.equal(coverId, before || 'local-second');
  }
  assert.equal(stored.length, 2);
  assert.deepEqual(receiver.losses, []);
});
