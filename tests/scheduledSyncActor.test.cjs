'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { AsyncLocalStorage } = require('node:async_hooks');
const { withScheduledSyncActor } = require('../server/lib/scheduledSyncActor');
function fixture() {
  const state = { user: { _id: 'author' }, board: { _id: 'board' }, list: { boardId: 'board', writable: true }, write: true, assigned: null, runs: 0, leases: 0 };
  const context = new AsyncLocalStorage();
  const args = { credential: { runAsUserId: 'author' }, list: { boardId: 'board' },
    findUser: async id => { assert.equal(id, 'author'); return state.user; },
    findBoard: async id => { assert.equal(id, 'board'); return state.board; },
    findList: async () => state.list,
    canWrite: (_id, _board, list) => state.write && list.writable, assignedScope: () => state.assigned,
    assertCurrent: async () => { state.leases++; },
    withActor: (id, fn) => context.run(id, fn),
    run: async guard => { state.runs++; assert.equal(context.getStore(), 'author'); await guard(); return 'done'; },
  };
  return { state, context, args };
}
test('scheduled work retains the author across awaits and repeats lease/access checks', async () => {
  const { args, state, context } = fixture();
  assert.equal(await withScheduledSyncActor(args), 'done');
  assert.equal(state.leases, 2); assert.equal(context.getStore(), undefined);
});
test('missing, disabled, revoked and assigned-only authorizations stop before running', async () => {
  for (const change of [f => f.args.credential = null, f => f.args.credential.runAsUserId = '',
    f => f.state.user = null, f => f.state.user.loginDisabled = true,
    f => f.state.board = null, f => f.state.list = null, f => f.state.list.writable = false, f => f.state.write = false, f => f.state.assigned = { assignees: 'author' }]) {
    const f = fixture(); change(f);
    await assert.rejects(withScheduledSyncActor(f.args), error => /^sync-actor-/.test(error.code));
    assert.equal(f.state.runs, 0);
  }
});
test('revocation during fetch stops subsequent writes and never changes another async context', async () => {
  const { args, state, context } = fixture();
  args.run = async guard => { await Promise.resolve(); state.list.writable = false; await guard(); assert.fail('revoked write ran'); };
  await context.run('other-request', async () => {
    await assert.rejects(withScheduledSyncActor(args), /no longer has full-list/);
    assert.equal(context.getStore(), 'other-request');
  });
});
test('lease failures are preserved and no work runs', async () => {
  const { args, state } = fixture();
  args.assertCurrent = async () => { throw new Error('lease lost'); };
  await assert.rejects(withScheduledSyncActor(args), /lease lost/);
  assert.equal(state.runs, 0);
});
test('the recurring scanner always selects the scheduled authorization path', async () => {
  const fs = require('node:fs'), vm = require('node:vm');
  const source = fs.readFileSync(require.resolve('../server/listSync.js'), 'utf8');
  const calls = [];
  const context = { Lists: { find: () => ({ fetchAsync: async () => [{ _id: 'one' }, { _id: 'two' }] }) },
    syncOneList: async (list, options) => calls.push([list._id, options.scheduled]), console };
  // From the scanner to the first Meteor.startup after it (the index for its
  // query, #6855): the function alone, not the startup blocks.
  const start = source.indexOf('export async function scanListSync');
  vm.runInNewContext(source.slice(start, source.indexOf('Meteor.startup(', start))
    .replace('export async', 'async'), context);
  await context.scanListSync();
  assert.deepEqual(calls, [['one', true], ['two', true]]);
});

test('manual Sync authorizes the current list and evaluates the existing card scope', async () => {
  const fs = require('node:fs'), vm = require('node:vm');
  const { listCan } = require('../models/lib/listPermissions');
  const source = fs.readFileSync(require.resolve('../server/methods/listSync.js'), 'utf8');
  const board = { _id: 'board', members: [{ userId: 'editor', isActive: true }] };
  const expectedScope = { members: 'editor' };
  const list = { _id: 'list', boardId: 'board', roleExceptions: {} };
  const context = {
    ReactiveCache: { getBoard: async () => board },
    Lists: { findOneAsync: async selector => selector._id === list._id && selector.boardId === board._id ? list : null },
    allowIsBoardMemberWithWriteAccess: () => true,
    listCan,
    assignedOnlyCardScope: () => expectedScope,
    Meteor: { Error: class extends Error {
      constructor(code) { super(code); this.error = code; }
    } },
  };
  vm.runInNewContext(source.slice(source.indexOf('async function assertWriteAccess('),
    source.indexOf('async function readOpenProjectCardEntries(')), context);
  assert.equal(await context.assertConflictAccess('editor', list), expectedScope);
  list.roleExceptions.normal = { write: false };
  await assert.rejects(context.assertConflictAccess('editor', list), error => error.error === 'not-authorized');
});

test('board Sync runs every eligible list and keeps other scopes out of the batch', async () => {
  const { runInNewContext } = require('node:vm');
  const source = require('node:fs').readFileSync(require.resolve('../server/methods/listSync.js'), 'utf8');
  const start = source.indexOf('  async syncBoardListsNow(');
  const end = source.indexOf('  async configureImportedBoardSync(', start);
  const app = [
    { _id: 'failed', boardId: 'target', syncSource: { type: 'jira' } },
    { _id: 'conflict', boardId: 'target', syncSource: { type: 'jira' } },
    { _id: 'valid', boardId: 'target', syncSource: { type: 'openproject' } },
    { _id: 'locked', boardId: 'target', syncSource: { type: 'jira' }, locked: true },
    { _id: 'archived', boardId: 'target', syncSource: { type: 'jira' }, archived: true },
    { _id: 'paused', boardId: 'target', syncSource: { type: 'jira', enabled: false } },
    { _id: 'other', boardId: 'foreign', syncSource: { type: 'jira' } },
    { _id: 'not-configured', boardId: 'target' },
  ];
  const eligible = (list, filter) => list.boardId === filter.boardId &&
    list.archived !== filter.archived.$ne &&
    filter['syncSource.type'].$in.includes(list.syncSource?.type) &&
    list.syncSource?.enabled !== filter['syncSource.enabled'].$ne;
  const calls = [];
  let assignedOnly = false;
  const { syncBoardListsNow } = runInNewContext('({' + source.slice(start, end) + '})', {
    check(id, type) { if (typeof id !== 'string' || type.name !== 'String') throw new Error('invalid-id'); },
    assertWriteAccess(user, board) {
      if (user !== 'writer' || board !== 'target') throw new Error('not-authorized');
      return { _id: board };
    },
    assignedOnlyCardScope: () => assignedOnly,
    Meteor: { Error },
    SYNC_CAPABLE_SOURCES: ['jira', 'openproject'],
    Lists: {
      find: selector => ({ fetchAsync: async () => app.filter(list => eligible(list, selector)) }),
      findOneAsync: async selector => app.find(list => list._id === selector._id && eligible(list, selector)),
    },
    listCan: (_board, list) => !list.locked,
    assertConflictAccess: async () => null,
    async syncOneList(list, options) {
      calls.push(list._id);
      await options.assertConflictAccess();
      if (list._id === 'failed') throw new Error('private upstream details');
      if (list._id === 'conflict') return { error: 'conflict', conflicts: [{}] };
      return { updated: 1 };
    },
  });
  const result = await syncBoardListsNow.call({ userId: 'writer' }, 'target');
  assert.deepEqual(calls, ['failed', 'conflict', 'valid']);
  assert.deepEqual(JSON.parse(JSON.stringify(result)), [
    { listId: 'failed', status: 'sync-report-failed' },
    { listId: 'conflict', status: 'sync-conflict-heading' },
    { listId: 'valid', status: 'sync-report-completed' },
  ]);
  await assert.rejects(syncBoardListsNow.call({ userId: 'writer' }, 'foreign'), /not-authorized/);
  await assert.rejects(syncBoardListsNow.call({ userId: 'writer' }, {}), /invalid-id/);
  assignedOnly = true;
  await assert.rejects(syncBoardListsNow.call({ userId: 'writer' }, 'target'), /not-authorized/);
  assert.deepEqual(calls, ['failed', 'conflict', 'valid']);
});

test('manual board setup rejects duplicate mappings before writing and keeps configured lists', async () => {
  const { runInNewContext } = require('node:vm');
  const text = require('node:fs').readFileSync(require.resolve('../server/methods/listSync.js'), 'utf8');
  const start = text.indexOf('  async configureBoardSync(');
  const end = text.indexOf('  async syncRecoveryReport(', start);
  const config = { type: 'jira', projectKey: 'TEAM', url: 'https://tracker.example', token: 'fixture', username: '' };
  const writes = [];
  const validation = text.slice(text.indexOf('const boardSyncTargetPatterns'), text.indexOf('async function saveBoardSyncMappings'));
  const { businessmapOrigin } = await import('../models/lib/apiImport/businessmapapi.js');
  const { configureBoardSync } = runInNewContext(validation + '({' + text.slice(start, end) + '})', {
    ...require('../models/lib/listSyncSourceIdentity'),
    check() {},
    Match: { OneOf() {}, Optional() {} },
    assertWriteAccess: async () => ({ _id: 'board' }),
    assignedOnlyCardScope: () => null,
    Meteor: { Error },
    URL,
    businessmapOrigin,
    Lists: { find: () => ({ fetchAsync: async () => [
      { _id: 'ready' }, { _id: 'done' },
      { _id: 'configured', syncSource: { ...config, statusId: '23', enabled: false } },
      { _id: 'redmine-configured', syncSource: { type: 'redmineapi', url: 'https://redmine.example',
        projectKey: '6/3', enabled: false } },
      { _id: 'github-configured', syncSource: { type: 'github', url: 'https://api.github.com',
        projectKey: 'WeKan/Existing', enabled: false } },
      { _id: 'github-milestone', syncSource: { type: 'github', url: 'https://api.github.com',
        projectKey: 'Org/Scoped', filterId: '4', enabled: false } },
      { _id: 'gitlab-configured', syncSource: { type: 'gitlab', url: 'https://gitlab.example/git',
        projectKey: 'group/Sub/Existing', enabled: false } },
      { _id: 'taiga-configured', syncSource: { type: 'taiga', url: 'https://taiga.example/api/v1',
        projectKey: '77', enabled: false } },
      { _id: 'todo-configured', syncSource: { type: 'mstodo', url: 'https://graph.microsoft.com',
        projectKey: 'all', enabled: false } },
      { _id: 'deck-configured', syncSource: { type: 'deck', url: 'https://deck.example/cloud',
        projectKey: '7', enabled: false } },
    ] }) },
    listCan: () => true,
    saveBoardSyncMappings: async (_invocation, _boardId, _source, mappings) => writes.push(...mappings),
  });
  const call = (mappings) => configureBoardSync.call({ userId: 'writer' }, 'board', config, mappings);
  await assert.rejects(call([{ listId: 'ready', statusId: '17' }, { listId: 'done', statusId: '17' }]), /invalid-sync-source/);
  await assert.rejects(call([{ listId: 'ready', statusId: '23' }]), /invalid-sync-source/);
  assert.deepEqual(writes, []);
  await call([{ listId: 'ready', statusId: '17' }, { listId: 'configured', statusId: '23' },
    { listId: 'foreign', statusId: '31' }]);
  assert.deepEqual(JSON.parse(JSON.stringify(writes)), [{ listId: 'ready', statusId: '17' }]);

  writes.length = 0;
  await assert.rejects(call([{ listId: 'ready', filterId: '29' }]), /invalid-sync-source/);
  const filters = (mappings) => configureBoardSync.call({ userId: 'writer' }, 'board',
    { ...config, projectKey: 'OTHER' }, mappings);
  await assert.rejects(filters([{ listId: 'ready', filterId: '29' }, { listId: 'done', filterId: '29' }]),
    /invalid-sync-source/);
  await assert.rejects(filters([{ listId: 'ready', filterId: '29' }, { listId: 'done', statusId: '30' }]),
    /invalid-sync-source/);
  assert.deepEqual(writes, []);
  await filters([{ listId: 'ready', filterId: '29' }, { listId: 'done', filterId: '30' }]);
  assert.deepEqual(JSON.parse(JSON.stringify(writes)), [
    { listId: 'ready', filterId: '29' }, { listId: 'done', filterId: '30' },
  ]);

  writes.length = 0;
  const github = (mappings) => configureBoardSync.call({ userId: 'writer' }, 'board',
    { type: 'github', projectKey: '', url: '', token: '', username: '' }, mappings);
  await assert.rejects(github([{ listId: 'ready', projectKey: 'WeKan/Existing' }]), /invalid-sync-source/);
  await assert.rejects(github([{ listId: 'ready', projectKey: 'org/..' }]), /invalid-sync-source/);
  await assert.rejects(github([{ listId: 'ready', projectKey: 'WeKan/New' },
    { listId: 'done', projectKey: 'wekan/new' }]), /invalid-sync-source/);
  assert.deepEqual(writes, []);
  await assert.rejects(github([{ listId: 'ready', projectKey: 'wekan/existing/4' }]), /invalid-sync-source/);
  await assert.rejects(github([{ listId: 'ready', projectKey: 'org/scoped' }]), /invalid-sync-source/);
  await assert.rejects(github([{ listId: 'ready', projectKey: 'org/scoped/4' }]), /invalid-sync-source/);
  await assert.rejects(github([{ listId: 'ready', projectKey: 'org/milestones' },
    { listId: 'done', projectKey: 'org/milestones/7' }]), /invalid-sync-source/);
  await assert.rejects(github([{ listId: 'ready', projectKey: 'org/milestones/07' }]), /invalid-sync-source/);
  await assert.rejects(github([{ listId: 'ready', projectKey: 'org/milestones' },
    { listId: 'done', projectKey: 'org/milestones/none' }]), /invalid-sync-source/);
  await github([{ listId: 'ready', projectKey: 'Org/Milestones/none' },
    { listId: 'done', projectKey: 'org/milestones/7' }]);
  assert.deepEqual(Array.from(writes, row => row.projectKey), ['org/milestones/none', 'org/milestones/7']);
  writes.length = 0;
  await github([{ listId: 'ready', projectKey: 'Org/Milestones/7' },
    { listId: 'done', projectKey: 'org/milestones/8' }]);
  assert.deepEqual(JSON.parse(JSON.stringify(writes)), [
    { listId: 'ready', projectKey: 'org/milestones/7' }, { listId: 'done', projectKey: 'org/milestones/8' },
  ]);
  writes.length = 0;
  await github([{ listId: 'ready', projectKey: 'WeKan/First' }, { listId: 'done', projectKey: 'wekan/second' }]);
  assert.deepEqual(JSON.parse(JSON.stringify(writes)), [
    { listId: 'ready', projectKey: 'wekan/first' }, { listId: 'done', projectKey: 'wekan/second' },
  ]);

  writes.length = 0;
  const gitlab = (mappings, token = 'fixture') => configureBoardSync.call({ userId: 'writer' }, 'board',
    { type: 'gitlab', projectKey: '', url: 'https://gitlab.example/git/', token, username: '' }, mappings);
  await assert.rejects(gitlab([{ listId: 'ready', projectKey: 'group/sub/existing' }]), /invalid-sync-source/);
  await assert.rejects(gitlab([{ listId: 'ready', projectKey: 'group/sub/existing@17' }]), /invalid-sync-source/);
  await assert.rejects(gitlab([{ listId: 'ready', projectKey: 'group/sub/new' },
    { listId: 'done', projectKey: 'Group/Sub/New@17' }]), /invalid-sync-source/);
  await assert.rejects(gitlab([{ listId: 'ready', projectKey: 'group/sub/new' },
    { listId: 'done', projectKey: 'group/sub/new@none' }]), /invalid-sync-source/);
  await gitlab([{ listId: 'ready', projectKey: 'group/sub/new@none' }, { listId: 'done', projectKey: 'group/sub/new@7' }]);
  assert.deepEqual(Array.from(writes, row => row.projectKey), ['group/sub/new@none', 'group/sub/new@7']);
  writes.length = 0;
  await gitlab([{ listId: 'ready', projectKey: 'group/sub/new@17' },
    { listId: 'done', projectKey: 'group/sub/new@18' }]);
  assert.deepEqual(JSON.parse(JSON.stringify(writes)), [
    { listId: 'ready', projectKey: 'group/sub/new@17' }, { listId: 'done', projectKey: 'group/sub/new@18' },
  ]);
  writes.length = 0;
  await assert.rejects(gitlab([{ listId: 'ready', projectKey: 'group/%2e%2e/project' }]), /invalid-sync-source/);
  await assert.rejects(gitlab([{ listId: 'ready', projectKey: '21' }], ''), /invalid-sync-source/);
  assert.deepEqual(writes, []);
  await gitlab([{ listId: 'ready', projectKey: 'Group/Sub/New' }, { listId: 'done', projectKey: '21' }]);
  assert.deepEqual(JSON.parse(JSON.stringify(writes)), [
    { listId: 'ready', projectKey: 'Group/Sub/New' }, { listId: 'done', projectKey: '21' },
  ]);

  writes.length = 0;
  const trello = (mappings, username = 'fixture-key') => configureBoardSync.call({ userId: 'writer' }, 'board',
    { type: 'trellolist', projectKey: '', url: '', token: 'fixture-token', username }, mappings);
  const first = 'A'.repeat(24);
  const second = 'b'.repeat(24);
  await assert.rejects(trello([{ listId: 'ready', projectKey: 'abc' }]), /invalid-sync-source/);
  await assert.rejects(trello([{ listId: 'ready', projectKey: first }], ''), /invalid-sync-source/);
  await assert.rejects(trello([{ listId: 'ready', projectKey: first }, { listId: 'done', projectKey: first.toLowerCase() }]),
    /invalid-sync-source/);
  assert.deepEqual(writes, []);
  await trello([{ listId: 'ready', projectKey: first }, { listId: 'done', projectKey: second }]);
  assert.deepEqual(JSON.parse(JSON.stringify(writes)), [
    { listId: 'ready', projectKey: first.toLowerCase() }, { listId: 'done', projectKey: second },
  ]);

  writes.length = 0;
  const taskList = (type, mappings, url = '') => configureBoardSync.call({ userId: 'writer' }, 'board',
    { type, projectKey: '', url, token: 'fixture-token', username: '' }, mappings);
  await assert.rejects(taskList('mstodo', [{ listId: 'ready', projectKey: 'Exact/Id==' }]), /invalid-sync-source/);
  for (const projectKey of ['all', '@default', 'list#fragment']) {
    await assert.rejects(taskList('googletasks', [{ listId: 'ready', projectKey }]), /invalid-sync-source/);
  }
  assert.deepEqual(writes, []);
  await taskList('googletasks', [{ listId: 'ready', projectKey: 'CaseSensitive' },
    { listId: 'done', projectKey: 'casesensitive' }]);
  assert.deepEqual(JSON.parse(JSON.stringify(writes)), [
    { listId: 'ready', projectKey: 'CaseSensitive' }, { listId: 'done', projectKey: 'casesensitive' },
  ]);
  writes.length = 0;
  const deck = (mappings) => configureBoardSync.call({ userId: 'writer' }, 'board',
    { type: 'deck', projectKey: '', url: 'https://deck.example/cloud', token: 'fixture-token', username: 'member' }, mappings);
  for (const projectKey of ['7/12', '8', '8/12/13']) {
    await assert.rejects(deck([{ listId: 'ready', projectKey }]), /invalid-sync-source/);
  }
  assert.deepEqual(writes, []);
  await deck([{ listId: 'ready', projectKey: '8/12' }, { listId: 'done', projectKey: '8/13' }]);
  assert.deepEqual(JSON.parse(JSON.stringify(writes)), [
    { listId: 'ready', projectKey: '8/12' }, { listId: 'done', projectKey: '8/13' },
  ]);

  writes.length = 0;
  await taskList('todoistapi', [{ listId: 'ready', projectKey: 'PrJ1' }, { listId: 'done', projectKey: 'prj1' }]);
  assert.deepEqual(JSON.parse(JSON.stringify(writes)), [
    { listId: 'ready', projectKey: 'PrJ1' }, { listId: 'done', projectKey: 'prj1' },
  ]);
  writes.length = 0;
  await assert.rejects(taskList('todoistapi', [
    { listId: 'ready', projectKey: 'PrJ1' }, { listId: 'done', projectKey: 'PrJ1/Review' },
  ]), /invalid-sync-source/);
  assert.deepEqual(writes, []);
  await taskList('todoistapi', [{ listId: 'ready', projectKey: 'PrJ1/Review' }, { listId: 'done', projectKey: 'PrJ1/Done' }]);
  assert.deepEqual(JSON.parse(JSON.stringify(writes)), [
    { listId: 'ready', projectKey: 'PrJ1/Review' }, { listId: 'done', projectKey: 'PrJ1/Done' },
  ]);
  writes.length = 0;
  await assert.rejects(taskList('linearapi', [{ listId: 'ready', projectKey: 'TEAM' }]), /invalid-sync-source/);
  const teamId = 'c0d0e0f0-1234-5678-9012-a0b0c0d0e0f0';
  await taskList('linearapi', [{ listId: 'ready', projectKey: teamId }]);
  assert.equal(writes[0].projectKey, teamId);
  writes.length = 0;
  const teamwork = (url, token = 'fixture') => configureBoardSync.call({ userId: 'writer' }, 'board',
    { type: 'teamworkapi', projectKey: '', url, token, username: '' }, [{ listId: 'ready', projectKey: '42' }]);
  await assert.rejects(teamwork('https://teamwork.example/project'), /invalid-sync-source/);
  await assert.rejects(teamwork('https://teamwork.example', 'foo:bar'), /invalid-sync-source/);
  await teamwork('https://teamwork.example/');
  assert.equal(writes[0].projectKey, '42');

  writes.length = 0;
  await taskList('plannerapi', [{ listId: 'ready', projectKey: 'Plan_ID-a' }, { listId: 'done', projectKey: 'plan_ID-a' }]);
  assert.deepEqual(JSON.parse(JSON.stringify(writes)), [
    { listId: 'ready', projectKey: 'Plan_ID-a' }, { listId: 'done', projectKey: 'plan_ID-a' },
  ]);
  writes.length = 0;
  await assert.rejects(taskList('plannerapi', [{ listId: 'ready', projectKey: 'Plan_ID-a' },
    { listId: 'done', projectKey: 'Plan_ID-a/Bucket1' }]), /invalid-sync-source/);
  await taskList('plannerapi', [{ listId: 'ready', projectKey: 'Plan_ID-a/Bucket1' },
    { listId: 'done', projectKey: 'Plan_ID-a/Bucket2' }]);
  assert.deepEqual(JSON.parse(JSON.stringify(writes)), [
    { listId: 'ready', projectKey: 'Plan_ID-a/Bucket1' }, { listId: 'done', projectKey: 'Plan_ID-a/Bucket2' },
  ]);
  writes.length = 0;
  const basecamp = (url) => configureBoardSync.call({ userId: 'writer' }, 'board',
    { type: 'basecamp', projectKey: '', url, token: 'fixture', username: '' },
    [{ listId: 'ready', projectKey: '9007199254740993' }]);
  await assert.rejects(basecamp('https://basecamp.example/42'), /invalid-sync-source/);
  await basecamp('https://3.basecampapi.com/42/');
  assert.equal(writes[0].projectKey, '9007199254740993');
  const mapBasecamp = (mappings) => configureBoardSync.call({ userId: 'writer' }, 'board',
    { type: 'basecamp', projectKey: '', url: 'https://3.basecampapi.com/42/', token: 'fixture', username: '' }, mappings);
  writes.length = 0;
  await assert.rejects(mapBasecamp([{ listId: 'ready', projectKey: '77' },
    { listId: 'done', projectKey: '77/12' }]), /invalid-sync-source/);
  await mapBasecamp([{ listId: 'ready', projectKey: '77/12' }, { listId: 'done', projectKey: '77/13' }]);
  assert.deepEqual(JSON.parse(JSON.stringify(writes)), [
    { listId: 'ready', projectKey: '77/12' }, { listId: 'done', projectKey: '77/13' },
  ]);
  writes.length = 0;
  await assert.rejects(mapBasecamp([{ listId: 'ready', projectKey: '77' },
    { listId: 'done', projectKey: '77/todos/12' }]), /invalid-sync-source/);
  await mapBasecamp([{ listId: 'ready', projectKey: '77/todos/12' }, { listId: 'done', projectKey: '77/12' }]);
  assert.deepEqual(JSON.parse(JSON.stringify(writes)), [
    { listId: 'ready', projectKey: '77/todos/12' }, { listId: 'done', projectKey: '77/12' },
  ]);

  writes.length = 0;
  await taskList('quireapi', [{ listId: 'ready', projectKey: 'Project.1' }, { listId: 'done', projectKey: 'project.1' }]);
  assert.deepEqual(JSON.parse(JSON.stringify(writes)), [
    { listId: 'ready', projectKey: 'Project.1' }, { listId: 'done', projectKey: 'project.1' },
  ]);
  writes.length = 0;
  await assert.rejects(taskList('meistertaskapi', [{ listId: 'ready', projectKey: '9007199254740993' }]), /invalid-sync-source/);
  await taskList('meistertaskapi', [{ listId: 'ready', projectKey: '71' }, { listId: 'done', projectKey: '72' }]);
  assert.deepEqual(JSON.parse(JSON.stringify(writes)), [
    { listId: 'ready', projectKey: '71' }, { listId: 'done', projectKey: '72' },
  ]);

  for (const [type, invalid, valid, projectKey] of [
    ['fizzyapi', 'https://fizzy.example/boards', 'https://fizzy.example/42/', 'FizzyABC'],
    ['businessmapapi', 'https://elsewhere.example', 'https://board.kanbanize.com/', '42'],
  ]) {
    writes.length = 0;
    const run = url => configureBoardSync.call({ userId: 'writer' }, 'board',
      { type, url, projectKey: '', token: 'fixture', username: '' }, [{ listId: 'ready', projectKey }]);
    await assert.rejects(run(invalid), /invalid-sync-source/);
    await run(valid);
    assert.deepEqual(JSON.parse(JSON.stringify(writes)), [{ listId: 'ready', projectKey }]);
  }

  {
    writes.length = 0;
    const run = (first, second) => configureBoardSync.call({ userId: 'writer' }, 'board',
      { type: 'redmineapi', url: 'https://redmine.example', projectKey: '', token: 'fixture', username: '' },
      [{ listId: 'ready', projectKey: first }, { listId: 'done', projectKey: second }]);
    for (const other of ['5', '5/2', '5/tracker-7']) {
      await assert.rejects(run('5/tracker-7', other), /invalid-sync-source/);
      await assert.rejects(run(other, '5/tracker-7'), /invalid-sync-source/);
    }
    for (const other of ['5', '5/2', '5/tracker-7', '5/priority-7']) {
      await assert.rejects(run('5/priority-7', other), /invalid-sync-source/);
      await assert.rejects(run(other, '5/priority-7'), /invalid-sync-source/);
    }
    await run('5/priority-7', '5/priority-8');
    assert.deepEqual(writes.map(row => row.projectKey), ['5/priority-7', '5/priority-8']);
    writes.length = 0;
    await assert.rejects(run('5/tracker-7', '6/tracker-8'), /invalid-sync-source/);
    await run('5/tracker-7', '5/tracker-8');
    assert.deepEqual(writes.map(row => row.projectKey), ['5/tracker-7', '5/tracker-8']);
  }

  for (const [type, url] of [['taiga', 'https://taiga.example'], ['redmineapi', 'https://redmine.example/projects-root']]) {
    writes.length = 0;
    const run = projectKey => configureBoardSync.call({ userId: 'writer' }, 'board',
      { type, url, projectKey: '', token: 'fixture', username: '' }, [{ listId: 'ready', projectKey }]);
    await assert.rejects(run('project/path'), /invalid-sync-source/);
    if (type === 'taiga') await assert.rejects(run('77'), /invalid-sync-source/);
    await run('78');
    assert.deepEqual(JSON.parse(JSON.stringify(writes)), [{ listId: 'ready', projectKey: '78' }]);
  }

  for (const [type, invalidUrl, url, malformedId, projectKey] of [
    ['planeapi', 'https://plane.example/', 'https://plane.example/workspace/', 'workspace', teamId],
    ['vikunjaapi', '', 'https://vikunja.example/tools/', '12/13', '78'],
  ]) {
    writes.length = 0;
    const run = (url, projectKey) => configureBoardSync.call({ userId: 'writer' }, 'board',
      { type, url, projectKey: '', token: 'fixture', username: '' }, [{ listId: 'ready', projectKey }]);
    await assert.rejects(run(invalidUrl, projectKey), /invalid-sync-source/);
    await assert.rejects(run(url, malformedId), /invalid-sync-source/);
    await run(url, projectKey);
    assert.deepEqual(JSON.parse(JSON.stringify(writes)), [{ listId: 'ready', projectKey }]);
  }

  writes.length = 0;
  const linearTeam = 'cafebabe-0000-4000-8000-000000000001';
  const linearState = 'deadbeef-0000-4000-8000-000000000001';
  await assert.rejects(taskList('linearapi', [
    { listId: 'ready', projectKey: linearTeam + '/' + linearState },
    { listId: 'done', projectKey: linearTeam.toUpperCase() + '/' + linearState.toUpperCase() },
  ]), /invalid-sync-source/);
  await assert.rejects(taskList('linearapi', [
    { listId: 'ready', projectKey: linearTeam },
    { listId: 'done', projectKey: linearTeam.toUpperCase() + '/' + linearState },
  ]), /invalid-sync-source/);
  assert.equal(writes.length, 0);

  const azure = mappings => configureBoardSync.call({ userId: 'writer' }, 'board',
    { type: 'azuredevopsapi', url: 'https://dev.azure.com/example', projectKey: '',
      token: 'fixture', username: '' }, mappings);
  const azureProject = 'deadbeef-0000-4000-8000-000000000001';
  await assert.rejects(azure([{ listId: 'ready', projectKey: 'Engineering' }]), /invalid-sync-source/);
  await assert.rejects(azure([{ listId: 'ready', projectKey: azureProject },
    { listId: 'done', projectKey: azureProject.toUpperCase() }]), /invalid-sync-source/);
  assert.equal(writes.length, 0);
  await azure([{ listId: 'ready', projectKey: azureProject }]);
  assert.equal(writes[0].projectKey, azureProject);

  writes.length = 0;
  await assert.rejects(taskList('notionapi', [{ listId: 'ready', projectKey: 'database-name' }]), /invalid-sync-source/);
  await assert.rejects(taskList('notionapi', [
    { listId: 'ready', projectKey: teamId },
    { listId: 'done', projectKey: teamId.toUpperCase() + '/Status' },
  ]), /invalid-sync-source/);
  await assert.rejects(taskList('notionapi', [
    { listId: 'ready', projectKey: teamId + '/Status' },
    { listId: 'done', projectKey: teamId.toUpperCase() + '/Status' },
  ]), /invalid-sync-source/);
  const statuses = [teamId + '/Status', teamId.toUpperCase() + '/status'];
  await taskList('notionapi', statuses.map((projectKey, index) => ({ listId: index ? 'done' : 'ready', projectKey })));
  assert.deepEqual(writes.map(row => row.projectKey), statuses);
  writes.length = 0;
  for (const invalid of ['%41', '%2f', '%FF', '%2E%2E']) {
    await assert.rejects(taskList('notionapi', [
      { listId: 'ready', projectKey: teamId },
      { listId: 'done', projectKey: teamId + '/' + invalid },
    ]), /invalid-sync-source/);
  }
  await taskList('notionapi', [{ listId: 'ready', projectKey: teamId + '/Status%2FReview' }]);
  assert.equal(writes[0].projectKey, teamId + '/Status%2FReview');
  writes.length = 0;
  await taskList('notionapi', [{ listId: 'ready', projectKey: teamId }]);
  assert.equal(writes[0].projectKey, teamId);
  writes.length = 0;
  const kanboard = (projectKey, username) => configureBoardSync.call({ userId: 'writer' }, 'board',
    { type: 'kanboard', url: 'https://kanboard.example/tools/jsonrpc.php', projectKey: '',
      token: 'fixture', username }, [{ listId: 'ready', projectKey }]);
  await assert.rejects(kanboard('72', ''), /invalid-sync-source/);
  await assert.rejects(kanboard('72', 'person:other'), /invalid-sync-source/);
  await assert.rejects(kanboard('9007199254740993', 'person'), /invalid-sync-source/);
  await kanboard('72', 'person');
  assert.equal(writes[0].projectKey, '72');
  writes.length = 0;
  await kanboard('72/4', 'person');
  assert.equal(writes[0].projectKey, '72/4');
  await assert.rejects(kanboard('72/9007199254740993', 'person'), /invalid-sync-source/);

  writes.length = 0;
  const wrike = (projectKey) => configureBoardSync.call({ userId: 'writer' }, 'board',
    { type: 'wrikeapi', url: 'https://wrike.example', projectKey: '', token: 'fixture', username: '' },
    [{ listId: 'ready', projectKey }]);
  await assert.rejects(wrike('..'), /invalid-sync-source/);
  const wrikeId = 'A'.repeat(252) + ':x=1';
  await wrike(wrikeId);
  assert.equal(writes[0].projectKey, wrikeId);
  writes.length = 0;
  await assert.rejects(taskList('mondayapi', [{ listId: 'ready', projectKey: 'board-name' }]), /invalid-sync-source/);
  await taskList('mondayapi', [{ listId: 'ready', projectKey: '9007199254740993' }]);
  assert.equal(writes[0].projectKey, '9007199254740993');

  for (const type of ['gitea', 'forgejo']) {
    writes.length = 0;
    const run = mappings => configureBoardSync.call({ userId: 'writer' }, 'board',
      { type, url: 'https://forge.example/git/', projectKey: '', token: 'fixture', username: '' }, mappings);
    await assert.rejects(run([{ listId: 'ready', projectKey: '../repo' }]), /invalid-sync-source/);
    await assert.rejects(run([{ listId: 'ready', projectKey: 'Org/Repo' },
      { listId: 'done', projectKey: 'org/repo' }]), /invalid-sync-source/);
    await assert.rejects(run([{ listId: 'ready', projectKey: 'Org/Repo-1' },
      { listId: 'done', projectKey: 'Org/Repo-1@none' }]), /invalid-sync-source/);
    await run([{ listId: 'ready', projectKey: 'Org/Repo-1@none' }, { listId: 'done', projectKey: 'Org/Repo-1@7' }]);
    assert.deepEqual(Array.from(writes, row => row.projectKey), ['Org/Repo-1@none', 'Org/Repo-1@7']);
    writes.length = 0;
    await run([{ listId: 'ready', projectKey: 'Org/Repo-1' }, { listId: 'done', projectKey: 'Org/Repo_2' }]);
    assert.deepEqual(JSON.parse(JSON.stringify(writes)), [
      { listId: 'ready', projectKey: 'Org/Repo-1' }, { listId: 'done', projectKey: 'Org/Repo_2' },
    ]);
  }

  for (const [type, invalid, ids, url] of [
    ['onenote', '../notebook', ['0-ABC!12', '0-abc!12']],
    ['zenkit', '../collection', ['Collection_A', 'Collection-B']],
    ['youtrackapi', '0-6/92-1', ['0-6/92-1/4-2', '0-6/92-1/~'], 'https://issues.example.test/youtrack/api/'],
    ['focalboardapi', '../board', ['Board_A', 'Board-B'], 'https://boards.example.test/plugin/api/v2/'],
    ['teams', 'channel:team:..', ['chat:19:abc@thread.v2', 'channel:team-id:19:def@thread.tacv2']],
  ]) {
    writes.length = 0;
    await assert.rejects(taskList(type, [{ listId: 'ready', projectKey: invalid }], url), /invalid-sync-source/);
    await taskList(type, [{ listId: 'ready', projectKey: ids[0] }, { listId: 'done', projectKey: ids[1] }], url);
    assert.deepEqual(JSON.parse(JSON.stringify(writes)).map(row => row.projectKey), ids);
  }

  writes.length = 0;
  await assert.rejects(taskList('googlekeep', [{ listId: 'ready', projectKey: 'notebook' }]), /invalid-sync-source/);
  await assert.rejects(taskList('googlekeep', [{ listId: 'ready', projectKey: 'all' },
    { listId: 'done', projectKey: 'all' }]), /invalid-sync-source/);
  await taskList('googlekeep', [{ listId: 'ready', projectKey: 'all' }]);
  assert.equal(writes[0].projectKey, 'all');

  for (const type of ['clickupapi', 'asana']) {
    writes.length = 0;
    await assert.rejects(taskList(type, [{ listId: 'ready', projectKey: 'team/project' }]), /invalid-sync-source/);
    await taskList(type, [{ listId: 'ready', projectKey: '9007199254740993' },
      { listId: 'done', projectKey: '9007199254740994' }]);
    assert.deepEqual(JSON.parse(JSON.stringify(writes)), [
      { listId: 'ready', projectKey: '9007199254740993' }, { listId: 'done', projectKey: '9007199254740994' },
    ]);
  }
});

test('GitHub board setup saves each repository without a status or saved import credential', async () => {
  const { runInNewContext } = require('node:vm');
  const text = require('node:fs').readFileSync(require.resolve('../server/methods/listSync.js'), 'utf8');
  const start = text.indexOf('async function saveBoardSyncMappings');
  const end = text.indexOf('const listSyncMethods', start);
  const calls = [];
  const save = runInNewContext(text.slice(start, end) + 'saveBoardSyncMappings', {
    withListSyncLease: async (_key, callback) => callback({ assertCurrent: async () => {} }),
    listSyncMethods: { setListSyncSource: async (id, config) => {
      assert.equal(Object.hasOwn(config, 'statusId'), false);
      assert.equal(config.reuseImportCredential, false);
      assert.equal(config.token, null);
      calls.push([id, config.projectKey]);
    } },
    assertWriteAccess: async () => {},
  });
  const result = await save({ userId: 'writer' }, 'board', { type: 'github', url: 'https://api.github.com' }, [
    { listId: 'ready', projectKey: 'org/ready' },
    { listId: 'done', projectKey: 'org/done' },
  ], '', '', false);
  assert.deepEqual(calls, [['ready', 'org/ready'], ['done', 'org/done']]);
  assert.deepEqual(Array.from(result, row => row.status), ['list-sync-enabled', 'list-sync-enabled']);
});

test('board repository lookup authorizes before fetching and lists only unique valid paths', async () => {
  const { runInNewContext } = require('node:vm');
  const text = require('node:fs').readFileSync(require.resolve('../server/methods/listSync.js'), 'utf8');
  const start = text.indexOf('  async listBoardSyncRepositories(');
  const end = text.indexOf('  async syncRecoveryReport(', start);
  const validation = text.slice(text.indexOf('const boardSyncTargetPatterns'), text.indexOf('async function saveBoardSyncMappings'));
  const calls = [];
  let allowed = true;
  let revokeDuringFetch = false;
  const { listBoardSyncRepositories } = runInNewContext(validation + '({' + text.slice(start, end) + '})', {
    ...require('../models/lib/listSyncSourceIdentity'),
    check() {},
    Match: { OneOf() {} },
    Meteor: { Error },
    assertWriteAccess: async userId => {
      if (!allowed || userId !== 'writer') throw new Error('not-authorized');
      return { _id: 'board' };
    },
    assignedOnlyCardScope: () => false,
    assertSyncUrlAllowed: async url => calls.push(url),
    fetchSyncRepositoryChoices: async (source, token) => {
      assert.equal(source.type, 'gitlab');
      assert.equal(token, 'fixture');
      if (revokeDuringFetch) allowed = false;
      return ['Owner/Repo', 'owner/repo', 'group/sub/another', '../escape', null];
    },
  });
  const call = (userId, token) => listBoardSyncRepositories.call({ userId }, 'board', 'gitlab', 'https://gitlab.example/git/', token);
  await assert.rejects(call('outsider', 'fixture'), /not-authorized/);
  await assert.rejects(call('writer', ''), /invalid-sync-source/);
  assert.deepEqual(calls, []);
  const records = await call('writer', ' fixture ');
  assert.deepEqual(calls, ['https://gitlab.example/git']);
  assert.deepEqual(JSON.parse(JSON.stringify(records)), [
    { id: 'Owner/Repo', name: 'Owner/Repo' }, { id: 'group/sub/another', name: 'group/sub/another' },
  ]);
  revokeDuringFetch = true;
  await assert.rejects(call('writer', 'fixture'), /not-authorized/);
  assert.equal(calls.length, 2);
});

test('board column lookup returns unique valid Notion status targets and rechecks access', async () => {
  const { runInNewContext } = require('node:vm');
  const text = require('node:fs').readFileSync(require.resolve('../server/methods/listSync.js'), 'utf8');
  const start = text.indexOf('  async listBoardSyncColumns(');
  const end = text.indexOf('  async listBoardSyncStatuses(', start);
  const validation = text.slice(text.indexOf('const boardSyncTargetPatterns'), text.indexOf('async function saveBoardSyncMappings'));
  const id = 'deadbeef-0000-4000-8000-000000000001';
  const targets = [
    { id: id + '/Review', name: 'Review' },
    { id: id.toUpperCase() + '/Review', name: 'Duplicate' },
    { id: id + '/review', name: 'Distinct status' },
    { id: id + '/%41', name: 'Invalid encoding' },
    { id: id + '/Missing' }, null,
  ];
  let revoke = false;
  let allowed = true;
  const { listBoardSyncColumns } = runInNewContext(validation + '({' + text.slice(start, end) + '})', {
    ...require('../models/lib/listSyncSourceIdentity'),
    check() {},
    Match: { OneOf() {} },
    Meteor: { Error },
    cleanApiImportCredentials: (_type, credentials) => credentials,
    apiImportRequest() {},
    assertWriteAccess: async () => {
      if (!allowed) throw new Error('not-authorized');
      return { _id: 'board' };
    },
    assignedOnlyCardScope: () => false,
    listSyncNotionStatuses: async (_clean, projectId) => {
      assert.equal(projectId, id);
      if (revoke) allowed = false;
      return targets;
    },
  });
  const call = () => listBoardSyncColumns.call({ userId: 'writer' }, 'board', 'notionapi', id, { token: 'fixture' });
  assert.deepEqual(Array.from(await call(), row => row.id), [targets[0].id, targets[2].id]);
  revoke = true;
  await assert.rejects(call(), /not-authorized/);
});

test('board Planner lookup returns bucket mapping IDs and rechecks authorization', async () => {
  const { runInNewContext } = require('node:vm');
  const { validPlannerId } = await import('../models/lib/apiImport/plannerapi.js');
  const text = require('node:fs').readFileSync(require.resolve('../server/methods/listSync.js'), 'utf8');
  const start = text.indexOf('  async listBoardSyncPlannerBuckets(');
  const end = text.indexOf('  async syncRecoveryReport(', start);
  let reads = 0;
  let revoked = false;
  const { listBoardSyncPlannerBuckets } = runInNewContext('({' + text.slice(start, end) + '})', {
    check() {},
    Meteor: { Error },
    assertWriteAccess: async userId => {
      if (revoked || userId !== 'writer') throw new Error('not-authorized');
      return { _id: 'board' };
    },
    assignedOnlyCardScope: () => false,
    validPlannerId,
    apiImportRequest() {},
    async listSyncPlannerBuckets({ token }, planId) {
      reads++;
      assert.equal(planId, 'Plan_1');
      if (token === 'revoked') revoked = true;
      return [{ id: '~', name: 'bucketId=null' }, { id: 'Bucket_1', name: 'Ready' }];
    },
  });
  const call = (userId, id, token) => listBoardSyncPlannerBuckets.call({ userId }, 'board', id, token);
  await assert.rejects(call('outsider', 'Plan_1', 'fixture'), /not-authorized/);
  await assert.rejects(call('writer', 'Plan_1/other', 'fixture'), /invalid-sync-source/);
  assert.equal(reads, 0);
  assert.deepEqual(JSON.parse(JSON.stringify(await call('writer', 'Plan_1', 'fixture'))),
    [{ id: 'Plan_1/~', name: 'bucketId=null' }, { id: 'Plan_1/Bucket_1', name: 'Ready' }]);
  await assert.rejects(call('writer', 'Plan_1', 'revoked'), /not-authorized/);
  assert.equal(reads, 2);
});

test('Jira and OpenProject status lookup returns stable IDs from their catalogs', async () => {
  const { listSyncStatuses: jira } = await import('../models/lib/apiImport/jira.js');
  const { listSyncStatuses: openProject } = await import('../models/lib/apiImport/openproject.js');
  const status = { id: '17', name: 'Ready' };
  const jiraChoices = await jira({ url: 'https://jira.example', token: 'fixture' }, 'DEMO', async address => {
    assert.equal(new URL(address).pathname, '/rest/api/2/project/DEMO/statuses');
    return [{ statuses: [status] }, { statuses: [status, { id: '18', name: 'Ready' }] }];
  });
  assert.deepEqual(jiraChoices, [{ id: '17', name: 'Ready' }, { id: '18', name: 'Ready' }]);
  const credentials = { url: 'https://openproject.example', token: 'fixture' };
  const request = async address => {
    if (new URL(address).pathname === '/api/v3/projects/demo') return { id: 8, identifier: 'demo' };
    assert.equal(new URL(address).pathname, '/api/v3/statuses');
    return { _type: 'Collection', total: 1, count: 1, _embedded: { elements: [
      { _type: 'Status', id: 17, name: 'Ready', _links: { self: { href: '/api/v3/statuses/17' } } },
    ] } };
  };
  assert.deepEqual(await openProject(credentials, 'demo', request), [{ id: '17', name: 'Ready' }]);
  await assert.rejects(openProject(credentials, 'demo', async () => ({ id: 9, identifier: 'other' })),
    /Invalid OpenProject project/);
});

test('OpenProject status lookup validates the exact status identity under a URL prefix', async () => {
  const { listSyncStatuses } = await import('../models/lib/apiImport/openproject.js');
  const credentials = { url: 'https://openproject.example/op', token: 'fixture' };
  const lookup = href => listSyncStatuses(credentials, 'demo', async address => {
    const { pathname } = new URL(address);
    if (pathname === '/op/api/v3/projects/demo') return { id: 8, identifier: 'demo' };
    assert.equal(pathname, '/op/api/v3/statuses');
    return { _type: 'Collection', total: 1, count: 1, _embedded: { elements: [
      { _type: 'Status', id: 17, name: 'Ready', _links: { self: { href } } },
    ] } };
  });
  assert.deepEqual(await lookup('/op/api/v3/statuses/17'), [{ id: '17', name: 'Ready' }]);
  for (const href of ['/op/api/v3/statuses/18', '/other/api/v3/statuses/17',
    'https://other.example/op/api/v3/statuses/17']) {
    await assert.rejects(lookup(href), /Invalid OpenProject status catalog/);
  }
});

test('Jira saved filter lookup reads Cloud pages and Data Center favorites', async () => {
  const { listSyncSavedFilters } = await import('../models/lib/apiImport/jira.js');
  const cloud = { url: 'https://work.atlassian.net', username: 'test@example.org', token: 'fixture' };
  const page = offset => ({
    startAt: offset, isLast: offset === 1,
    values: [{ id: String(20 + offset), name: 'Ready ' + offset, jql: 'private' }],
  });
  const offsets = [];
  const records = await listSyncSavedFilters(cloud, 'DEMO', async address => {
    const url = new URL(address);
    assert.equal(url.pathname, '/rest/api/3/filter/search');
    const offset = Number(url.searchParams.get('startAt'));
    offsets.push(offset);
    return page(offset);
  });
  assert.deepEqual(offsets, [0, 1]);
  assert.deepEqual(records, [{ id: '20', name: 'Ready 0' }, { id: '21', name: 'Ready 1' }]);
  await assert.rejects(listSyncSavedFilters(cloud, 'DEMO', async () => page(0)), /pagination/);

  const dataCenter = { url: 'https://jira.example/jira', token: 'fixture' };
  assert.deepEqual(await listSyncSavedFilters(dataCenter, 'DEMO', async address => {
    assert.equal(new URL(address).pathname, '/jira/rest/api/2/filter/favourite');
    return page(0).values;
  }), [{ id: '20', name: 'Ready 0' }]);
});

test('OpenProject saved query lookup uses the resolved project ID and excludes unrelated queries', async () => {
  const { listSyncSavedFilters } = await import('../models/lib/apiImport/openproject.js');
  const credentials = { url: 'https://openproject.example/op', token: 'fixture' };
  const query = (id, name, href) => ({ _type: 'Query', id, name, _links: { project: { href } } });
  assert.deepEqual(await listSyncSavedFilters(credentials, 'demo', async address => {
    const url = new URL(address);
    if (url.pathname === '/op/api/v3/projects/demo') return { id: '8', identifier: 'demo' };
    assert.equal(url.pathname, '/op/api/v3/queries');
    assert.deepEqual(JSON.parse(url.searchParams.get('filters')), [{ project_id: { operator: '=', values: ['8'] } }]);
    return { total: 5, count: 5, _embedded: { elements: [
      query(10, 'Ready', '/api/v3/projects/8'),
      query(11, 'Done', 'https://openproject.example/op/api/v3/workspaces/8/'),
      query(12, 'Other', '/api/v3/projects/9'),
      query(13, 'Global', null),
      query(14, 'Other instance', 'https://other.example/op/api/v3/workspaces/8'),
    ] } };
  }), [{ id: '10', name: 'Ready' }, { id: '11', name: 'Done' }]);
});
