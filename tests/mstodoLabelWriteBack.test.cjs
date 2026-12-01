const { test } = require('node:test');
const assert = require('node:assert/strict');

const planner = import('../models/lib/mstodoLabelWriteBack.js');
const categoryNames = new Set(['Work', 'Home', 'Travel']);

test('label edits merge with concurrent Graph category changes', async () => {
  const { planMicrosoftTodoLabelPatch } = await planner;
  assert.deepEqual(planMicrosoftTodoLabelPatch({
    baseline: { localNames: ['Work', 'Local'], categories: ['Work'], importance: 'normal' },
    remote: { categories: ['Work', 'Travel'], importance: 'normal' },
    localNames: ['Home', 'Local', 'Unmapped', 'High importance'],
    categoryNames,
  }), { categories: ['Travel', 'Home'], importance: 'high' });
});

test('missing baseline, conflicting importance, and ambiguous labels preserve the Graph value', async () => {
  const { planMicrosoftTodoLabelPatch } = await planner;
  const remote = { categories: [], importance: 'low' };
  const baseline = { localNames: ['High importance'], categories: [], importance: 'high' };
  assert.deepEqual(planMicrosoftTodoLabelPatch({ localNames: [], remote, categoryNames }), {});
  assert.deepEqual(planMicrosoftTodoLabelPatch({ baseline, localNames: [], remote, categoryNames }), {});
  assert.deepEqual(planMicrosoftTodoLabelPatch({
    baseline: { ...baseline, categories: ['High importance'] },
    localNames: [], remote: { ...remote, importance: 'high' }, categoryNames,
  }), {});
  assert.deepEqual(planMicrosoftTodoLabelPatch({
    baseline, localNames: ['High importance', 'Low importance'],
    remote: { ...remote, importance: 'high' }, categoryNames,
  }), {});
  assert.deepEqual(planMicrosoftTodoLabelPatch({
    baseline, localNames: [], remote: { ...remote, importance: 'high' }, categoryNames,
  }), { importance: 'normal' });
});

test('List Sync writes category and importance together with the task ETag', async () => {
  const format = await import('../models/lib/mstodoApiFormat.js');
  const { patchTask, fetchCategoryNames } = await import('../models/lib/apiImport/mstodo.js');
  const { planMicrosoftTodoLabelPatch } = await planner;
  const { planTaskTextWriteBack, MAX_WRITES_PER_RUN } = require('../models/lib/listSyncWriteBack');
  const { exactFieldSelector } = require('../models/lib/exactFieldSelector');
  const sourceCode = require('node:fs').readFileSync(require.resolve('../server/lib/listSyncWriteBack.js'), 'utf8');
  const code = sourceCode.split('export async function writeBackToMicrosoftToDo')[1]
    .split('export async function writeBackToTrello')[0];
  const since = new Date();
  const task = { id: 'task', title: 'Send report', status: 'notStarted', categories: ['Work'],
    importance: 'normal', '@odata.etag': 'W/"v1"' };
  const card = { _id: 'card', syncExternalId: task.id, title: task.title, labelIds: ['home', 'high'],
    msTodoLabelBaseline: { since, localNames: ['Work'], categories: ['Work'], importance: 'normal' } };
  const writer = require('node:vm').runInNewContext(`(async function writeBackToMicrosoftToDo${code})`, {
    ...format, Date, planTaskTextWriteBack, planMicrosoftTodoLabelPatch, exactFieldSelector, MAX_WRITES_PER_RUN,
    isSandstormServer: () => false,
    fetchMicrosoftToDo: async () => ({ mstodo: true, lists: [{ id: 'source', tasks: [task] }] }),
    patchMicrosoftTask: patchTask,
    fetchCategoryNames,
    Boards: { findOneAsync: async () => ({ labels: [{ _id: 'home', name: 'Home' }, { _id: 'high', name: 'High importance' }] }) },
    Cards: { find: () => ({ fetchAsync: async () => [card] }), findOneAsync: async () => true },
  });
  const snapshots = new Map();
  const requests = [];
  await writer({
    list: { boardId: 'board', _id: 'list' }, sourceKey: 'key',
    source: { type: 'mstodo', writeBack: true, writeBackSince: since, msTodoLabelWriteBackSince: since, fields: ['labels'] },
    credential: { token: 'fixture' }, msTodoLabelSnapshots: snapshots,
    assertCurrent: async () => {},
    request: async (url, options) => {
      requests.push({ url, ...options });
      if (options.method === 'GET') return { value: [{ displayName: 'Home' }] };
      return { ...task, ...options.body };
    },
  });
  assert.equal(requests[0].url, 'https://graph.microsoft.com/v1.0/me/outlook/masterCategories');
  assert.equal(requests[1].headers['If-Match'], task['@odata.etag']);
  assert.deepEqual(JSON.parse(JSON.stringify(requests[1].body)), { categories: ['Home'], importance: 'high' });
  assert.deepEqual(JSON.parse(JSON.stringify(snapshots.get('card').localIds)), ['home', 'high']);
});

test('clearing a category leaves a reserved Outlook category and remote importance intact', async () => {
  const { planMicrosoftTodoLabelPatch } = await planner;
  assert.deepEqual(planMicrosoftTodoLabelPatch({
    baseline: { localNames: ['Work', 'High importance'], categories: ['Work', 'High importance'], importance: 'high' },
    remote: { categories: ['Work', 'High importance'], importance: 'high' },
    localNames: [],
    categoryNames,
  }), { categories: ['High importance'] });
});
