const assert = require('node:assert/strict');
const { test } = require('node:test');
const { planGoogleTaskParentMove } = require('../models/lib/googleTaskParentWriteBack');

const since = new Date('2026-12-01T10:00:00Z');
const card = { _id: 'card', syncExternalId: 'task', parentIds: ['parent'],
  googleTaskParentBaseline: { since, parent: '' } };
const parent = { _id: 'parent', syncExternalId: 'parent-task' };
const cards = new Map([[parent._id, parent]]);
const target = (id, fields = {}, listId = 'list') => ({ listId, task: { id, status: 'needsAction', ...fields } });
const task = target('task');
const targets = () => new Map([['task', task], ['parent-task', target('parent-task')]]);

test('parent write-back sends a change from root to the mapped parent and back', () => {
  assert.deepEqual(planGoogleTaskParentMove(card, cards, targets(), since), {
    listId: 'list', task: task.task, parent: 'parent-task', localParent: parent,
  });

  const movedTargets = targets();
  movedTargets.set('task', target('task', { parent: 'parent-task' }));
  assert.deepEqual(planGoogleTaskParentMove({
    ...card, parentIds: [], googleTaskParentBaseline: { since, parent: 'parent-task' },
  }, cards, movedTargets, since), {
    listId: 'list', task: movedTargets.get('task').task, parent: '', localParent: undefined,
  });
});

test('parent write-back leaves remote changes, cross-list parents and multiple local parents alone', () => {
  const movedTargets = targets();
  movedTargets.set('task', target('task', { parent: 'new-remote-parent' }));
  assert.equal(planGoogleTaskParentMove(card, cards, movedTargets, since), undefined);
  movedTargets.set('task', task);
  movedTargets.set('parent-task', target('parent-task', {}, 'different-list'));
  assert.equal(planGoogleTaskParentMove(card, cards, movedTargets, since), undefined);
  assert.equal(planGoogleTaskParentMove({ ...card, parentIds: ['parent', 'another'] }, cards, targets(), since), undefined);
  assert.equal(planGoogleTaskParentMove(card, cards, targets(), new Date('2026-12-02T10:00:00Z')), undefined);
});

test('subtask pull establishes a baseline and keeps a pending local detach until Google confirms it', async () => {
  const fs = require('node:fs');
  const vm = require('node:vm');
  const parentHelpers = require('../models/lib/cardParents');
  const { exactFieldSelector } = require('../models/lib/exactFieldSelector');
  const { zenkitCollectionStageKeyPattern } = require('../models/lib/listSyncSourceIdentity');
  const code = fs.readFileSync(require.resolve('../server/lib/listSyncSubtasks.js'), 'utf8')
    .split('export async function syncSubtasks')[1];
  const child = { _id: 'card', syncExternalId: 'task', parentIds: ['parent'], parentId: 'parent', syncParentId: 'parent' };
  const rows = [child, { ...parent }];
  const simulate = vm.runInNewContext(`(async function syncSubtasks${code})`, {
    ...parentHelpers, exactFieldSelector, zenkitCollectionStageKeyPattern,
    Cards: {
      find: () => ({ fetchAsync: async () => rows }),
      updateAsync: async (selector, modifier) => {
        const row = rows.find(item => item._id === selector._id);
        Object.assign(row, modifier.$set);
        for (const key of Object.keys(modifier.$unset || {})) delete row[key];
        return 1;
      },
    },
  });
  const task = { externalId: 'task', parent_ref: 'parent-task' };
  const options = { list: { boardId: 'board', _id: 'list' }, sourceKey: 'key',
    tasks: [task, { externalId: 'parent-task', parent_ref: null }], googleTaskParentSince: since,
    assertCurrent: async () => {} };
  await simulate(options);
  assert.equal(child.googleTaskParentBaseline.parent, 'parent-task');
  child.parentIds = [];
  child.parentId = '';
  await simulate(options);
  assert.equal(child.parentIds.length, 0);
  assert.equal(child.googleTaskParentBaseline.parent, 'parent-task');
  task.parent_ref = null;
  await simulate(options);
  assert.equal(child.googleTaskParentBaseline.parent, '');
  assert.equal(child.syncParentId, undefined);
});

test('Google Tasks List Sync sends a mapped parent move after checking the current cards', async () => {
  const fs = require('node:fs');
  const vm = require('node:vm');
  const { moveTask } = await import('../models/lib/apiImport/googletasks.js');
  const { parseGoogleTasksApi } = await import('../models/lib/googletasksApiFormat.js');
  const { exactFieldSelector } = require('../models/lib/exactFieldSelector');
  const { zenkitCollectionStageKeyPattern } = require('../models/lib/listSyncSourceIdentity');
  const code = fs.readFileSync(require.resolve('../server/lib/listSyncWriteBack.js'), 'utf8')
    .split('export async function writeBackToGoogleTasks')[1].split('export async function')[0];
  const next = { ...task.task, etag: '"before"' };
  const writes = [];
  const checked = [];
  const run = vm.runInNewContext(`(async function writeBackToGoogleTasks${code})`, {
    Date, MAX_WRITES_PER_RUN: 50, parseGoogleTasksApi, exactFieldSelector, planGoogleTaskParentMove,
    moveGoogleTask: moveTask, isSandstormServer: () => false, planTaskTextWriteBack: () => [],
    fetchGoogleTasks: async () => ({ googletasks: true, lists: [
      { id: 'list', tasks: [next, target('parent-task').task] },
    ] }),
    Cards: {
      find: () => ({ fetchAsync: async () => [card, parent] }),
      findOneAsync: async selector => { checked.push(selector._id); return true; },
    },
  });
  const options = { list: { _id: 'list', boardId: 'board' }, sourceKey: 'key',
    source: { type: 'googletasks', fields: ['subtasks'], writeBack: true, writeBackSince: since, googleTaskParentWriteBackSince: since },
    credential: { token: 'fixture' }, assertCurrent: async () => {},
    request: async (url, options) => {
      writes.push({ url: new URL(url), options });
      return { ...next, parent: 'parent-task', position: '0001' };
    },
  };
  await run(options);
  assert.deepEqual(checked, ['card', 'parent']);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].url.searchParams.get('parent'), 'parent-task');
  assert.equal(writes[0].options.headers['If-Match'], '"before"');
  next.parent = 'other-remote-parent';
  await run(options);
  assert.equal(writes.length, 1);
});

test('Zenkit stage Sync resolves a parent in a sibling stage and preserves it when temporarily unavailable', async () => {
  const fs = require('node:fs');
  const vm = require('node:vm');
  const parentHelpers = require('../models/lib/cardParents');
  const { syncSourceKey, zenkitCollectionStageKeyPattern } = require('../models/lib/listSyncSourceIdentity');
  const code = fs.readFileSync(require.resolve('../server/lib/listSyncSubtasks.js'), 'utf8')
    .split('export async function syncSubtasks')[1];
  const child = { _id: 'child', syncExternalId: 'child-uuid' };
  const sibling = { _id: 'parent', syncExternalId: 'parent-uuid',
    syncSourceKey: syncSourceKey({ type: 'zenkit', projectKey: 'collection/status/2' }) };
  let visible = true;
  const sync = vm.runInNewContext(`(async function syncSubtasks${code})`, {
    ...parentHelpers, zenkitCollectionStageKeyPattern,
    Cards: {
      find(selector) {
        if (selector.listId) return { fetchAsync: async () => [child] };
        if (selector._id) return { fetchAsync: async () => [sibling] };
        assert.equal(selector.boardId, 'board');
        assert.match(sibling.syncSourceKey, new RegExp(selector.syncSourceKey.$regex));
        return { fetchAsync: async () => visible ? [sibling] : [] };
      },
      async findOneAsync(selector) {
        assert.equal(selector._id, sibling._id);
        assert.equal(selector.syncExternalId, sibling.syncExternalId);
        return sibling;
      },
      async updateAsync(_selector, modifier) {
        Object.assign(child, modifier.$set);
        for (const key of Object.keys(modifier.$unset || {})) delete child[key];
        return 1;
      },
    },
  });
  const task = { externalId: child.syncExternalId, parent_ref: sibling.syncExternalId };
  const options = { list: { _id: 'list', boardId: 'board', syncSource: { type: 'zenkit' } },
    sourceKey: syncSourceKey({ type: 'zenkit', projectKey: 'collection/status/1' }), tasks: [task],
    assertCurrent: async () => {} };
  assert.equal(await sync(options), 1);
  assert.equal(child.parentId, sibling._id);
  visible = false;
  assert.equal(await sync(options), 0);
  task.parent_ref = null;
  assert.equal(await sync(options), 1);
  assert.equal(child.syncParentId, undefined);
});
