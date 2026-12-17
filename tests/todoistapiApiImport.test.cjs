'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

test('Todoist reads project pages, sections and active tasks through the injected request', async () => {
  const client = await import('../models/lib/apiImport/todoistapi.js');
  const { parseTodoistApi } = await import('../models/lib/todoistApiFormat.js');
  const project = { id: 'P1', name: 'Errands' };
  const credentials = { token: 'TODOIST_SECRET' };
  const calls = [];
  const request = async (url, options) => {
    const parsed = new URL(url);
    calls.push(parsed);
    assert.equal(parsed.origin, 'https://api.todoist.com');
    assert.ok(!url.includes(credentials.token));
    assert.equal(options.headers.Authorization, 'Bearer TODOIST_SECRET');
    assert.equal(options.method, 'GET');
    const cursor = parsed.searchParams.get('cursor');
    switch (parsed.pathname) {
      case '/api/v1/projects': return cursor
        ? { results: [{ id: 'P2', name: 'Archived', is_archived: true }], next_cursor: null }
        : { results: [project], next_cursor: 'p + 2' };
      case '/api/v1/projects/P1': return project;
      case '/api/v1/sections': return {
        results: [{ id: 'S1', project_id: 'P1', name: 'Inbox' }], next_cursor: null,
      };
      case '/api/v1/tasks': return cursor
        ? { results: [{ id: 'T2', project_id: 'P1', parent_id: 'T1', content: 'Return bottles' }], next_cursor: null }
        : { results: [{ id: 'T1', project_id: 'P1', section_id: 'S1', content: 'Buy milk', description: 'Organic',
          note_count: 2, labels: ['shopping'], due: { date: '2026-12-01' } }], next_cursor: 'tasks2' };
      case '/api/v1/tasks/completed/by_completion_date': return { items: [], next_cursor: null };
      case '/api/v1/comments': {
        if (parsed.searchParams.get('project_id')) {
          assert.equal(parsed.searchParams.get('project_id'), 'P1');
          assert.equal(parsed.searchParams.has('task_id'), false);
          return { results: [{ id: cursor ? 'PNote2' : 'PNote1', content: cursor ? 'Next steps' : 'Project kickoff',
            posted_at: '2026-11-30T10:00:00Z', posted_uid: 'U1' }], next_cursor: cursor ? null : 'project-comments' };
        }
        assert.equal(parsed.searchParams.get('task_id'), 'T1');
        return { results: [{ id: cursor ? 'C2' : 'C1', item_id: 'T1', content: cursor ? 'Second note' : 'First note',
          posted_at: '2026-11-30T10:00:00Z', posted_uid: 'U1' }], next_cursor: cursor ? null : 'more-comments' };
      }
      default: throw new Error('Unexpected path');
    }
  };
  assert.deepEqual(await client.list(credentials, request), [project]);
  const board = parseTodoistApi(await client.fetchForSync(credentials, 'P1', request));
  assert.ok(!calls.some(url => url.pathname.includes('/completed/')));
  assert.deepEqual(board.columns, [{ title: 'Inbox' }, { title: 'Inbox (2)' }]);
  assert.deepEqual(board.tasks.map(task => task.externalId), ['T1', 'T2']);
  assert.deepEqual(board.tasks[0], {
    ref: 'T1', externalId: 'T1', title: 'Buy milk', description: 'Organic', column_name: 'Inbox (2)',
    swimlane_name: 'Default', tags: ['shopping'], date_due: '2026-12-01T00:00:00.000Z',
  });
  assert.equal(board.tasks[1].parent_ref, 'T1');
  assert.ok(!calls.some(url => url.pathname.endsWith('/comments')));
  const document = await client.fetch(credentials, 'P1', request, ['comments']);
  const withComments = parseTodoistApi(document, ['comments']);
  assert.deepEqual(withComments.tasks[0].comments.map(comment => comment.text), ['First note', 'Second note']);
  assert.equal(withComments.tasks[0].comments[0].date, '2026-11-30T10:00:00.000Z');
  assert.equal(withComments.tasks[1].comments, undefined);
  let syncProjectComments = false;
  const sync = await client.fetchForSync(credentials, 'P1', (url, options) => {
    const parsed = new URL(url);
    if (parsed.pathname.endsWith('/comments') && parsed.searchParams.has('project_id')) syncProjectComments = true;
    assert.ok(!parsed.pathname.includes('/completed/'));
    return request(url, options);
  }, ['comments']);
  assert.equal(syncProjectComments, true);
  const discussion = parseTodoistApi(sync, undefined, { forSync: true }).tasks[2];
  assert.equal(discussion.externalId, 'todoist-project:P1');
  assert.deepEqual(discussion.comments.map(comment => comment.externalId), ['PNote1', 'PNote2']);
  const empty = { ...sync, projectComments: [] };
  assert.equal(parseTodoistApi(empty, undefined, { forSync: true }).tasks.length, 2);
  assert.equal(parseTodoistApi(empty, undefined, { forSync: true, includeEmptyDiscussion: true }).tasks[2].externalId,
    'todoist-project:P1');
  assert.deepEqual(parseTodoistApi(sync).tasks[0].comments.map(comment => comment.externalId), ['C1', 'C2']);
  const projectCard = withComments.tasks[2];
  assert.equal(projectCard.title, project.name);
  assert.deepEqual(projectCard.comments.map(comment => comment.text), ['Project kickoff', 'Next steps']);
  assert.equal(projectCard.externalId, undefined);
  assert.equal(parseTodoistApi(document, ['description']).tasks.length, 2);
  const wrongProject = async (url, options) => {
    const page = await request(url, options);
    const parsed = new URL(url);
    if (parsed.pathname.endsWith('/comments') && parsed.searchParams.has('project_id')) {
      page.results[0].project_id = 'Other';
    }
    return page;
  };
  await assert.rejects(client.fetch(credentials, 'P1', wrongProject, ['comments']), /invalid item/);
  assert.ok(calls.some(url => url.searchParams.get('cursor') === 'p + 2'));
  for (const url of calls.filter(url => /\/(tasks|sections)$/.test(url.pathname))) {
    assert.equal(url.searchParams.get('project_id'), 'P1');
  }
});

test('Todoist rejects invalid project IDs, malformed pages and repeated pagination cursors', async () => {
  const client = await import('../models/lib/apiImport/todoistapi.js');
  const credentials = { token: 'token' };
  await assert.rejects(client.fetch(credentials, '..', () => assert.fail('made a request')), /Choose a Todoist project/);
  await assert.rejects(client.list(credentials, async () => ({})), /invalid page/);
  await assert.rejects(client.list(credentials, async () => ({ results: [], next_cursor: 'same' })), /repeated a page cursor/);
  await assert.rejects(client.fetch(credentials, 'P1', async url => url.endsWith('/projects/P1')
    ? { id: 'P1' } : { results: [{ id: 'T1', project_id: 'P2' }], next_cursor: null }), /invalid item/);
});

test('Todoist imports all project completion windows and keeps active records ahead of old completions', async () => {
  const { fetch } = await import('../models/lib/apiImport/todoistapi.js');
  const { parseTodoistApi } = await import('../models/lib/todoistApiFormat.js');
  const credentials = { token: 'fixture' };
  const since = new Date(Date.now() - 110 * 24 * 60 * 60 * 1000).toISOString();
  const windows = [];
  const request = async url => {
    const { pathname, searchParams } = new URL(url);
    if (pathname.endsWith('/projects/P1')) return { id: 'P1', created_at: since };
    if (pathname.endsWith('/sections')) return { results: [], next_cursor: null };
    if (pathname.endsWith('/tasks')) {
      return { results: [{ id: 'T1', project_id: 'P1', content: 'Reopened' }], next_cursor: null };
    }
    assert.ok(pathname.endsWith('/completed/by_completion_date'));
    assert.equal(searchParams.get('project_id'), 'P1');
    const start = searchParams.get('since');
    const end = searchParams.get('until');
    const cursor = searchParams.get('cursor');
    windows.push([start, end, cursor]);
    assert.ok(Date.parse(end) - Date.parse(start) <= 84 * 24 * 60 * 60 * 1000);
    const item = (id, timestamp) => ({ id, project_id: 'P1', content: id, completed_at: timestamp });
    if (start === since) {
      return { items: [item('T2', start), item('T3', start)], next_cursor: null };
    }
    return cursor
      ? { items: [item('T2', new Date(Date.parse(start) + 1000).toISOString())], next_cursor: null }
      : { items: [item('T1', start), item('T2', start)], next_cursor: 'second' };
  };
  const document = await fetch(credentials, 'P1', request, ['dates']);
  const [recent, page2, older] = windows;
  assert.deepEqual(page2, [recent[0], recent[1], 'second']);
  assert.deepEqual(older, [since, recent[0], null]);
  assert.equal(document.incompleteCompletionHistory, undefined);
  const mapped = new Map(parseTodoistApi(document).tasks.map(task => [task.externalId, task]));
  assert.equal(mapped.size, 3);
  assert.equal(mapped.get('T1').archived, undefined);
  assert.equal(mapped.get('T2').archived, true);
  assert.equal(mapped.get('T2').date_end, new Date(Date.parse(recent[0]) + 1000).toISOString());
  assert.equal(mapped.get('T3').date_end, since);
  assert.equal(parseTodoistApi(document, ['description']).tasks.find(task => task.externalId === 'T2').date_end, undefined);
  assert.match(parseTodoistApi({ ...document, incompleteCompletionHistory: true }).unsupported[0].reason, /84 days/);

  await assert.rejects(fetch(credentials, 'P1', async url => {
    const page = await request(url);
    if (page.items?.length) page.items[0].completed_at = new URL(url).searchParams.get('until');
    return page;
  }, ['dates']), /invalid completion time/);
});

test('Todoist writes selected text only when the upstream baseline still matches', async () => {
  const { updateTask } = await import('../models/lib/apiImport/todoistapi.js');
  const { planTodoistTextWriteBack } = require('../models/lib/listSyncWriteBack');
  const task = { externalId: 'T1', title: 'Remote edit', description: 'Original description' };
  const card = { _id: 'C1', syncExternalId: 'T1', title: 'Local edit', description: '',
    syncLastSource: { title: 'Original title', description: 'Original description' } };
  assert.deepEqual(planTodoistTextWriteBack({ tasks: [task], cards: [card], fields: ['description'] }), [
    { card, body: { description: '' } },
  ]);
  assert.deepEqual(planTodoistTextWriteBack({ tasks: [task], cards: [card], fields: ['title'] }), []);
  await updateTask({ token: 'fixture' }, 'T1', 'P1', async (url, options) => {
    assert.equal(url, 'https://api.todoist.com/api/v1/tasks/T1');
    assert.equal(options.method, 'POST');
    assert.equal(options.headers.Authorization, 'Bearer fixture');
    assert.deepEqual(options.body, { description: '' });
    return { id: 'T1', project_id: 'P1', description: '' };
  }, { description: '' });
  await assert.rejects(updateTask({ token: 'fixture' }, '../T1', 'P1',
    () => assert.fail('unexpected request'), { description: '' }), /Invalid Todoist task ID/);
  await assert.rejects(updateTask({ token: 'fixture' }, 'T1', 'P1',
    async () => ({ id: 'T1', project_id: 'other', description: '' }), { description: '' }), /updated task/);
});

test('Todoist Sync dates map deadlines and preserve floating calendar dates', () => {
  const { addTodoistSyncDates } = require('../models/lib/listSyncIssueDueDates');
  const tasks = [{ externalId: 'T1' }, { externalId: 'todoist-project:P1' }];
  const fields = ['startDate', 'dueDate'];
  const raw = { tasks: [{ id: 'T1', deadline: { date: '2028-03-04' }, due: { date: '2028-02-29T23:45:00.000000' } }] };
  assert.deepEqual(addTodoistSyncDates(raw, tasks, fields), [
    { ...tasks[0], startDate: '2028-02-29T00:00:00.000Z', dueDate: '2028-03-04T00:00:00.000Z' }, tasks[1],
  ]);
  delete raw.tasks[0].deadline;
  assert.deepEqual(addTodoistSyncDates(raw, tasks, fields), tasks);
  Object.assign(raw.tasks[0], { deadline: null, due: { date: '2028-02-30' } });
  assert.throws(() => addTodoistSyncDates(raw, tasks, fields), /invalid scheduled date/);
});

test('recurring completion uses the same Todoist command UUID after a lost response', async () => {
  const { completeRecurringOccurrence } = await import('../models/lib/apiImport/todoistapi.js');
  const commandId = 'c5888360-96b1-46be-aaac-b49b1135feab';
  const occurrence = '2026-12-01T10:00:00';
  const task = { id: 'Task1', project_id: 'P1', checked: false, due: { datetime: occurrence, is_recurring: true } };
  const commands = [];
  let reserved = false;
  const options = {
    id: task.id, projectId: task.project_id, occurrence, commandId,
    credentials: { token: 'fixture' },
    assertCurrent: async () => { reserved = true; },
    request: async (url, options) => {
      if (options.method === 'GET') return task;
      assert.equal(url, 'https://api.todoist.com/api/v1/sync');
      assert.equal(reserved, true);
      reserved = false;
      commands.push(JSON.parse(options.body.get('commands')));
      if (commands.length === 1) throw new Error('lost response');
      return { sync_status: { [commandId]: 'ok' } };
    },
  };
  await assert.rejects(completeRecurringOccurrence(options), /lost response/);
  assert.equal(await completeRecurringOccurrence(options), true);
  assert.deepEqual(commands, Array.from({ length: 2 }, () => [
    { type: 'item_close', uuid: commandId, args: { id: task.id } },
  ]));
  task.due.datetime = '2026-12-02T10:00:00';
  assert.equal(await completeRecurringOccurrence(options), false);
  assert.equal(commands.length, 2);
  task.project_id = 'other';
  await assert.rejects(completeRecurringOccurrence(options), /selected task state/);
});

test('Todoist Sync completes the recorded occurrence then restores the card for the next one', async () => {
  const { recurringOccurrence, completeRecurringOccurrence } = await import('../models/lib/apiImport/todoistapi.js');
  const { exactFieldSelector } = require('../models/lib/exactFieldSelector');
  const fs = require('node:fs');
  const vm = require('node:vm');
  const since = new Date('2026-11-30T00:00:00Z');
  const { SCOPED_ARCHIVE_SOURCES, pendingScopedTaskArchive, pendingTodoistOccurrence } = require('../models/lib/scopedTaskArchive');
  const card = { _id: 'card', syncExternalId: 'Task1', syncSourceType: 'todoistapi', swimlaneId: 'lane', archived: false };
  const task = { id: 'Task1', project_id: 'P1', checked: false, due: { is_recurring: true, date: '2026-12-01' } };
  const raw = { tasks: [task] };
  const commands = [];
  const selectors = [];
  const Cards = {
    find: selector => {
      selectors.push(selector);
      return { fetchAsync: async () => [card] };
    },
    findOneAsync: async () => card,
    updateAsync: async (selector, modifier) => {
      Object.assign(card, modifier.$set);
      for (const key of Object.keys(modifier.$unset || {})) delete card[key];
      return 1;
    },
  };
  const request = async (url, options) => {
    if (options.method === 'GET') return task;
    const [command] = JSON.parse(options.body.get('commands'));
    commands.push(command);
    task.due.date = '2026-12-02';
    return { sync_status: { [command.uuid]: 'ok' } };
  };
  const options = { list: { boardId: 'board', _id: 'list' }, sourceKey: 'key',
    source: { type: 'todoistapi', projectKey: 'P1', writeBack: true, writeBackSince: since, todoistStateSince: since },
    credential: { token: 'fixture' }, request, assertCurrent: async () => {} };
  const read = path => fs.readFileSync(require.resolve(path), 'utf8');
  const reader = vm.runInNewContext(`(async function syncTodoistOccurrences${read('../server/lib/listSyncTodoistOccurrences.js')
    .split('export async function syncTodoistOccurrences')[1]})`,
  { Cards, recurringOccurrence, exactFieldSelector });
  const writer = vm.runInNewContext(`(async function writeBackToTodoist${read('../server/lib/listSyncWriteBack.js')
    .split('export async function writeBackToTodoist')[1].split('export async function')[0]})`, {
    Cards, recurringOccurrence, completeRecurringOccurrence, exactFieldSelector,
    createHash: require('node:crypto').createHash, MAX_WRITES_PER_RUN: 50, isSandstormServer: () => false,
    fetchTodoist: async () => raw, parseTodoistApi: () => ({ tasks: [{ externalId: task.id }] }),
    planTodoistTextWriteBack: () => [], todoistDiscussionId: () => 'discussion',
  });
  await reader({ ...options, sourceTasks: raw.tasks });
  assert.equal(card.syncTodoistOccurrence.date, '2026-12-01');
  card.archived = true;
  card.archivedAt = new Date('2026-12-01T10:00:00Z');
  assert.ok(pendingTodoistOccurrence(card, options.source));
  assert.equal(pendingTodoistOccurrence({ ...card, syncArchivedFromSourceAt: card.archivedAt }, options.source), false);
  assert.equal(pendingTodoistOccurrence({ ...card, deletedAt: card.archivedAt }, options.source), false);
  const scopeCards = vm.runInNewContext(`(async function scopedWriteBackCards${read('../server/listSync.js')
    .split('async function scopedWriteBackCards')[1].split('async function reconcileList')[0]})`,
  { Cards, SCOPED_ARCHIVE_SOURCES, pendingScopedTaskArchive });
  const targets = [
    [{ cardId: 'card', externalId: 'Task1' }, undefined],
    [undefined, { swimlaneId: 'lane' }],
  ];
  for (const [targetCard, targetSwimlane] of targets) {
    const cardScope = await scopeCards(options.list, options.source, options.sourceKey, targetCard, targetSwimlane);
    assert.deepEqual(JSON.parse(JSON.stringify(cardScope.$or)), [{ _id: 'card', syncExternalId: 'Task1', archived: true }]);
    await writer({ ...options, cardScope });
    assert.equal(selectors.at(-1).$or, cardScope.$or);
  }
  assert.equal(commands.length, 1);
  assert.equal(commands[0].type, 'item_close');
  const changed = [];
  await reader({ ...options, sourceTasks: raw.tasks, cardScope: { _id: 'card', deletedAt: null },
    markChanged: id => changed.push(id) });
  assert.equal(selectors.at(-1)._id, 'card');
  assert.deepEqual(changed, ['card']);
  assert.equal(card.archived, false);
  assert.equal(card.archivedAt, undefined);
  assert.equal(card.syncTodoistOccurrence.date, '2026-12-02');
});

test('Todoist member Sync resolves assignees through the selected project collaborator pages', async () => {
  const { fetchForSync } = await import('../models/lib/apiImport/todoistapi.js');
  const credentials = { token: 'fixture' };
  const makeTask = (id, responsible_uid) => ({ id, project_id: 'P1', content: 'Task', responsible_uid });
  const tasks = [
    makeTask('T1', 'U2'), makeTask('T2', 'U1'), makeTask('T3', 'missing'),
    makeTask('T4', null), makeTask('T5', ''), makeTask('T6', undefined),
    { ...makeTask('T7', 'U2'), is_deleted: true },
  ];
  const cursors = [];
  let forbidden = false;
  const request = async (address, options) => {
    const url = new URL(address);
    assert.equal(url.origin, 'https://api.todoist.com');
    assert.equal(options.headers.Authorization, 'Bearer fixture');
    if (url.pathname === '/api/v1/projects/P1') return { id: 'P1', name: 'Project' };
    if (url.pathname === '/api/v1/sections') return { results: [], next_cursor: null };
    if (url.pathname === '/api/v1/tasks') return { results: tasks, next_cursor: null };
    assert.equal(url.pathname, '/api/v1/projects/P1/collaborators');
    if (forbidden) throw Object.assign(new Error('Forbidden'), { status: 403 });
    const cursor = url.searchParams.get('cursor');
    cursors.push(cursor);
    return cursor
      ? { results: [{ id: 'U2', email: ' Pat@Example.Test ' }], next_cursor: null }
      : { results: [{ id: 'U1' }], next_cursor: 'page2' };
  };
  assert.equal((await fetchForSync(credentials, 'P1', request, ['title'])).memberSnapshots, undefined);
  assert.deepEqual(cursors, []);
  const synced = await fetchForSync(credentials, 'P1', request, ['todoistPeople']);
  assert.deepEqual(cursors, [null, 'page2']);
  assert.deepEqual(synced.memberSnapshots, new Map([
    ['T1', { emails: ['pat@example.test'], complete: true }],
    ['T2', { emails: [], complete: false }],
    ['T3', { emails: [], complete: false }],
    ['T4', { emails: [], complete: true }],
    ['T5', { emails: [], complete: true }],
  ]));
  forbidden = true;
  const hidden = await fetchForSync(credentials, 'P1', request, ['todoistPeople']);
  assert.deepEqual(hidden.memberSnapshots.get('T1'), { emails: [], complete: false });
});

test('Todoist maps active sections and checks section membership before writes', async () => {
  const { fetchForSync, listSyncTodoistSections, updateTask, setTaskClosed, assertTodoistTaskScope,
    completeRecurringOccurrence } = await import('../models/lib/apiImport/todoistapi.js');
  const credentials = { token: 'fixture' };
  const task = { id: 'Task1', project_id: 'P1', section_id: 'S1', content: 'Review', checked: false, note_count: 1 };
  let currentSection = 'S1';
  let wrongCollection = false;
  const mutations = [];
  const request = async (address, options) => {
    const { pathname, searchParams } = new URL(address);
    if (options.method === 'POST') {
      mutations.push(pathname);
      return { ...task, section_id: currentSection, ...options.body };
    }
    if (pathname === '/api/v1/projects/P1') return { id: 'P1', name: 'Project' };
    if (pathname === '/api/v1/sections') {
      assert.equal(searchParams.get('project_id'), 'P1');
      return { results: [
        { id: 'S1', name: 'Review', project_id: 'P1' },
        { id: 'S2', name: 'Review', project_id: 'P1', is_archived: true },
        { id: 'S3', name: 'Review', project_id: 'P1' },
        { id: 'S4', name: 'Review (S1)', project_id: 'P1' },
      ], next_cursor: null };
    }
    if (pathname === '/api/v1/tasks') {
      assert.equal(searchParams.get('section_id'), 'S1');
      assert.equal(searchParams.get('project_id'), 'P1');
      return { results: [{ ...task, section_id: wrongCollection ? 'S2' : 'S1' }], next_cursor: null };
    }
    if (pathname === '/api/v1/comments') {
      assert.equal(searchParams.get('task_id'), 'Task1');
      return { results: [], next_cursor: null };
    }
    assert.equal(pathname, '/api/v1/tasks/Task1');
    return { ...task, section_id: currentSection };
  };
  assert.deepEqual(await listSyncTodoistSections(credentials, 'P1', request), [
    { id: 'P1/S1', name: 'Review (S1) (2)' }, { id: 'P1/S3', name: 'Review (S3)' }, { id: 'P1/S4', name: 'Review (S1)' },
    { id: 'P1/~', name: 'section_id=null' },
  ]);
  const data = await fetchForSync(credentials, 'P1/S1', request, ['comments']);
  assert.deepEqual(data.tasks.map(row => row.id), ['Task1']);
  assert.equal(data.projectComments, undefined);
  const title = await updateTask(credentials, 'Task1', 'P1/S1', request, { content: 'Changed' }, async () => {});
  assert.equal(title.content, 'Changed');
  currentSection = 'S2';
  await assert.rejects(() => updateTask(credentials, 'Task1', 'P1/S1', request, { content: 'Rejected' }, async () => {}), /moved out/);
  await assert.rejects(() => assertTodoistTaskScope(credentials, 'Task1', 'P1/S1', request), /moved out/);
  await assert.rejects(() => setTaskClosed(credentials, 'Task1', 'P1/S1', request, true, async () => {}), /selected task state/);
  await assert.rejects(() => completeRecurringOccurrence({ credentials, request, id: 'Task1', projectId: 'P1/S1',
    occurrence: '2026-12-12', commandId: 'c70d5a5a-8e3f-4f4b-8c83-12fc807af796', assertCurrent: async () => {} }), /selected task state/);
  wrongCollection = true;
  await assert.rejects(() => fetchForSync(credentials, 'P1/S1', request), /invalid item/);
  assert.deepEqual(mutations, ['/api/v1/tasks/Task1']);
});

test('Todoist suggests only active section IDs and reserves Inbox for the project', async () => {
  const { parseTodoistApi } = await import('../models/lib/todoistApiFormat.js');
  const { plannedApiImportSource } = require('../models/lib/listSyncSourceIdentity.js');
  const result = parseTodoistApi({
    project: { id: 'P1', name: 'Errands' },
    sections: [
      { id: 'S1', name: 'Inbox' }, { id: 'S2', name: 'Inbox' },
      { id: 'S3', name: 'Old', is_archived: true }, { id: 'S4', name: 'Gone', is_deleted: true },
      { id: 'bad/id', name: 'Invalid' },
    ],
    tasks: ['S2', 'S1', null, 'S3', 'S4', 'bad/id'].map((section_id, index) =>
      ({ id: 'T' + index, section_id, content: 'Task' })),
    projectComments: [{ id: 'C1', content: 'Discussion' }],
  }, undefined, { forSync: true });
  assert.deepEqual(result.importStatusIds, { 'Inbox (2)': 'S1', 'Inbox (3)': 'S2' });
  assert.deepEqual(result.tasks.map(task => result.importStatusIds[task.column_name]),
    ['S2', 'S1', undefined, undefined, undefined, undefined, undefined]);
  assert.equal(result.tasks.at(-1).externalId, 'todoist-project:P1');
  const source = plannedApiImportSource('todoistapi', 'https://other.example.test', 'P1');
  assert.equal(source.url, 'https://api.todoist.com');
  assert.equal(source.projectKey, 'P1');
  for (const invalid of ['P1/S1', 'invalid-id', null]) {
    assert.equal(plannedApiImportSource('todoistapi', undefined, invalid), undefined);
  }
});

test('linked Todoist imports use the Sync calendar day and respect omitted dates', async () => {
  const { parseTodoistApi } = await import('../models/lib/todoistApiFormat.js');
  const data = { project: { id: 'P1' }, sections: [], tasks: [
    { id: 'T1', content: 'Scheduled', deadline: { date: '2028-03-04' }, due: { date: '2028-02-29T23:45:00' } },
    { id: 'T2', content: 'Cleared', deadline: null, due: null },
    { id: 'T3', content: 'Unknown' },
  ] };
  const parse = fields => parseTodoistApi(data, fields, { forSync: true, linkedImport: true }).tasks;
  const [scheduled, cleared, unknown] = parse(['dates']);
  assert.equal(scheduled.date_started, '2028-02-29T00:00:00.000Z');
  assert.equal(scheduled.startDate, scheduled.date_started);
  assert.equal(scheduled.dueDate, scheduled.date_due);
  assert.equal(cleared.dueDate, '');
  assert.equal(unknown.dueDate, undefined);
  for (const task of parse(['comments'])) {
    for (const key of ['startDate', 'dueDate', 'date_started', 'date_due']) assert.equal(task[key], undefined);
  }
});

test('Todoist maps only explicit null sections across pages, completion history and writes', async () => {
  const { fetchForSync, confirmedTodoistSectionCompletions, updateTask, setTaskClosed } =
    await import('../models/lib/apiImport/todoistapi.js');
  const { normalizeSyncSource, mappedListSourceKeyPattern, syncSourceKey } = require('../models/lib/listSyncSourceIdentity.js');
  const source = projectKey => normalizeSyncSource({ type: 'todoistapi', projectKey });
  const key = projectKey => syncSourceKey(source(projectKey));
  assert.match(key('P1/~'), new RegExp(mappedListSourceKeyPattern(key('P1/S1'))));
  assert.match(key('P1/S1'), new RegExp(mappedListSourceKeyPattern(key('P1/~'))));
  assert.doesNotMatch(key('P2/S1'), new RegExp(mappedListSourceKeyPattern(key('P1/~'))));
  assert.throws(() => source('P1/~~'));
  const credentials = { token: 'fixture' };
  const task = { id: 'T1', project_id: 'P1', section_id: null, checked: false, note_count: 1 };
  const other = { ...task, id: 'T2', section_id: 'S1' };
  const unknown = { id: 'T3', project_id: 'P1', note_count: 1 };
  let writes = 0;
  let section = null;
  const request = async (address, options) => {
    const { pathname, searchParams } = new URL(address);
    assert.equal(searchParams.has('section_id'), false);
    if (pathname.endsWith('/projects/P1')) return { id: 'P1' };
    if (pathname.endsWith('/sections')) return { results: [], next_cursor: null };
    if (pathname.endsWith('/tasks')) return searchParams.has('cursor')
      ? { results: [task, other], next_cursor: null }
      : { results: [{ ...other, section_id: null }, unknown], next_cursor: 'next' };
    if (pathname.endsWith('/comments')) {
      assert.equal(searchParams.get('task_id'), 'T1');
      return { results: [{ id: 'C1', task_id: 'T1', content: 'Notes' }], next_cursor: null };
    }
    if (pathname.endsWith('/by_completion_date')) return {
      items: [other, unknown, { ...task, id: 'T4' }].map(row => ({
        ...row, completed_at: new Date(Date.now() - 60000).toISOString(),
      })), next_cursor: null,
    };
    if (pathname.endsWith('/tasks/T4')) throw Object.assign(new Error('Closed'), { status: 404 });
    assert.ok(pathname.endsWith('/tasks/T1'));
    if (options.method === 'POST') writes++;
    return { ...task, section_id: section, ...options.body };
  };
  const data = await fetchForSync(credentials, 'P1/~', request, ['comments']);
  assert.deepEqual(data.tasks.map(row => row.id), ['T1']);
  assert.equal(data.tasks[0].comments[0].content, 'Notes');
  assert.equal(data.projectComments, undefined);
  assert.deepEqual(await confirmedTodoistSectionCompletions(credentials, 'P1/~', request,
    new Set(['T2', 'T3', 'T4'])), new Set(['T4']));
  const write = () => updateTask(credentials, 'T1', 'P1/~', request, { content: 'Updated' }, async () => {});
  assert.equal((await write()).content, 'Updated');
  for (section of ['S1', undefined]) {
    await assert.rejects(write, /moved out/);
    await assert.rejects(() => setTaskClosed(credentials, 'T1', 'P1/~', request, true, async () => {}), /selected task state/);
  }
  assert.equal(writes, 1);
});
