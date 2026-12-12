'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');

test('YouTrack discovers projects, reads capped pages and preserves stable issue IDs', async () => {
  const { list, fetch, parseYouTrackApi } = await import('../models/lib/apiImport/youtrackapi.js');
  const { planListSyncReconcile } = await import('../models/lib/listSyncReconcile.js');
  const { selectedIssueLabelNames } = require('../models/lib/listSyncIssueDetails.js');
  const credentials = { url: 'https://issues.example.test/youtrack/api', token: 'fixture' };
  const project = { id: '0-6', name: 'Example', shortName: 'EX' };
  const first = { id: '2-7', idReadable: 'EX-1', summary: 'Initial title', description: 'First issue', resolved: 1773000000000,
    tags: [{ name: 'Build' }], customFields: [{ $type: 'StateIssueCustomField', value: { name: 'Open' } }] };
  const second = { id: '2-8', idReadable: 'EX-2', summary: 'Second issue', description: null, tags: [] };
  let records = [first, second];
  const request = async (target, options) => {
    const url = new URL(target);
    assert.equal(url.origin, 'https://issues.example.test');
    assert.equal(options.method, 'GET');
    assert.equal(options.headers.Authorization, 'Bearer fixture');
    const skip = Number(url.searchParams.get('$skip'));
    if (url.pathname === '/youtrack/api/admin/projects') return skip ? [] : [project];
    if (url.pathname === '/youtrack/api/admin/projects/0-6') return project;
    assert.equal(url.pathname, '/youtrack/api/admin/projects/0-6/issues');
    return records.slice(skip, skip + 1);
  };
  assert.deepEqual(await list(credentials, request), [{ id: '0-6', name: 'Example' }]);
  const imported = parseYouTrackApi(await fetch(credentials, '0-6', request));
  assert.deepEqual(imported.tasks.map(task => [task.externalId, task.column_name]), [['2-7', 'Open'], ['2-8', 'Issues']]);
  assert.deepEqual(selectedIssueLabelNames(imported.tasks[0], 'youtrackapi'), ['Build']);
  assert.deepEqual(selectedIssueLabelNames(imported.tasks[1], 'youtrackapi'), []);
  const { planImportedTask } = await import('../models/lib/importedTaskPlan.js');
  assert.equal(planImportedTask(imported.tasks[0], { source: 'youtrackapi' }).card.dueComplete, true);
  assert.equal(imported.tasks[1].dueComplete, undefined);
  records = [{ ...first, idReadable: 'NEW-900', summary: 'Renamed', resolved: null }, second];
  const updated = parseYouTrackApi(await fetch(credentials, '0-6', request));
  const plan = planListSyncReconcile({ externalTasks: updated.tasks,
    existingCards: imported.tasks.map(task => ({ ...task, _id: task.ref, syncExternalId: task.externalId })) });
  assert.deepEqual(plan.toCreate, []);
  assert.deepEqual(plan.toUpdate, [{ cardId: '2-7', changes: { title: 'Renamed', dueComplete: false } }]);
  records = [first, first];
  await assert.rejects(fetch(credentials, '0-6', request), /repeated YouTrack record/);
  await assert.rejects(fetch(credentials, '../outside', request), /project by its database ID/);
});
