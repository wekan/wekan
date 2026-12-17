'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { planJiraLabelWriteBack } = require('../models/lib/jiraLabelWriteBack');

const labels = [{ _id: 'p', name: 'pre-existing-local' }, { _id: 'a', name: 'new-local' },
  { _id: 'r', name: 'old-remote' }, { _id: 's', name: 'stays-remote' }];
const baseline = { localIds: ['p', 'r', 's'], remote: [{ id: 'r', name: 'old-remote' }, { id: 's', name: 'stays-remote' }] };

test('Jira label write-back sends local edits and retains independent remote changes', () => {
  const card = { labelIds: ['p', 'a', 's'], jiraLabelBaseline: baseline };
  assert.deepEqual(planJiraLabelWriteBack(card, labels, ['old-remote', 'stays-remote', 'new-remote']),
    [{ add: 'new-local' }, { remove: 'old-remote' }]);
  assert.deepEqual(planJiraLabelWriteBack(card, labels, ['new-local', 'stays-remote', 'new-remote']), []);
});

test('Jira label write-back skips cards without a baseline and ambiguous or invalid names', () => {
  assert.deepEqual(planJiraLabelWriteBack({ labelIds: ['a'] }, labels, []), []);
  const ambiguous = [...labels, { _id: 'duplicate', name: 'new-local' }, { _id: 'invalid', name: 'contains space' }];
  const card = { labelIds: ['p', 'a', 's', 'invalid'], jiraLabelBaseline: baseline };
  assert.deepEqual(planJiraLabelWriteBack(card, ambiguous, ['stays-remote']), []);
});

test('Jira label baseline records stable local IDs and resolved source names', () => {
  const { jiraLabelBaseline } = require('../models/lib/jiraLabelWriteBack');
  const since = new Date('2026-12-01T10:00:00Z');
  assert.deepEqual(jiraLabelBaseline(['b', 'a', 'b'], ['z', 'z', 'missing'], new Map([['z', 'b']]), since),
    { since, localIds: ['a', 'b'], remote: [{ id: 'b', name: 'z' }] });
});

test('Jira label pull waits for search results to reflect each local change', () => {
  const { jiraLabelsReflectWriteBack } = require('../models/lib/jiraLabelWriteBack');
  const operations = [{ add: 'new-local' }, { remove: 'old-remote' }];
  assert.equal(jiraLabelsReflectWriteBack(['old-remote', 'new-local'], operations), false);
  assert.equal(jiraLabelsReflectWriteBack(['new-remote'], operations), false);
  assert.equal(jiraLabelsReflectWriteBack(['new-local', 'new-remote'], operations), true);
});

test('Jira label write-back keeps field markers local and still removes genuine remote labels', () => {
  const markers = ['priority:High', 'version:Next', 'affects:Old', 'component:UI'];
  const boardLabels = [...labels, ...markers.map((name, index) => ({ _id: String(index), name }))];
  const markerBaseline = { ...baseline, remote: [...baseline.remote, { id: '0', name: markers[0] }] };
  const card = { labelIds: ['p', 'a', 's', '1', '2', '3'], jiraLabelBaseline: markerBaseline };
  assert.deepEqual(planJiraLabelWriteBack(card, boardLabels, ['stays-remote', markers[0]]),
    [{ add: 'new-local' }, { remove: markers[0] }]);
});

test('Jira combines ordinary labels with independent field markers and preserves omitted fields', async () => {
  const { parseJira } = await import('../models/lib/externalParsers.js');
  const { selectedIssueLabelNames } = require('../models/lib/listSyncIssueDetails');
  const [task] = parseJira({ issues: [{ key: 'AB-1', fields: {
    labels: ['ordinary'], priority: { name: 'High' }, components: [], versions: [{ name: '1.0' }],
  } }] }).tasks;
  assert.deepEqual(task.tags, ['ordinary']);
  assert.deepEqual(selectedIssueLabelNames(task, 'jira', ['component:Old', 'version:Next']),
    ['ordinary', 'priority:High', 'version:Next', 'affects:1.0']);
});

test('Jira priority write-back requires a local change and an unchanged remote priority', () => {
  const { planJiraPriorityWriteBack } = require('../models/lib/jiraLabelWriteBack');
  const board = [{ _id: 'high', name: 'priority:High' }, { _id: 'low', name: 'priority:Low' }];
  const card = { labelIds: ['low'], jiraLabelBaseline: { localIds: ['high'], priorityId: '1' } };
  assert.equal(planJiraPriorityWriteBack(card, board, { id: '1' }), 'low');
  assert.equal(planJiraPriorityWriteBack(card, board, { id: '3' }), undefined);
  assert.equal(planJiraPriorityWriteBack({ ...card, labelIds: [] }, board, { id: '1', name: 'High' }), null);
  assert.equal(planJiraPriorityWriteBack({ ...card, labelIds: [] }, board.slice(1), { id: '1', name: 'High' }), undefined);
  assert.equal(planJiraPriorityWriteBack({ ...card, labelIds: ['high', 'low'] }, board, { id: '1' }), undefined);
});

test('Jira component changes use the previous markers and refuse an independent remote change', () => {
  const { jiraOptionIds, planJiraOptionWriteBack } = require('../models/lib/jiraLabelWriteBack');
  const board = [{ _id: 'old', name: 'component:Backend' }, { _id: 'fresh', name: 'component:Frontend' }];
  const card = { labelIds: ['fresh'], jiraLabelBaseline: { localIds: ['old'], optionIds: { components: ['3'] } } };
  const remote = { components: [{ id: '3', name: 'Backend' }] };
  assert.deepEqual(planJiraOptionWriteBack(card, board, remote), { components: ['frontend'] });
  assert.deepEqual(planJiraOptionWriteBack({ ...card, labelIds: [] }, board, remote), { components: [] });
  assert.deepEqual(planJiraOptionWriteBack(card, board.slice(1), remote), {});
  assert.deepEqual(planJiraOptionWriteBack(card, board, { components: [{ id: '9', name: 'Backend' }] }), {});
  const localOnly = { _id: 'local', name: 'component:Local' };
  const existing = { ...card, labelIds: ['fresh', 'local'],
    jiraLabelBaseline: { ...card.jiraLabelBaseline, localIds: ['old', 'local'] } };
  assert.deepEqual(planJiraOptionWriteBack(existing, [...board, localOnly], remote), { components: ['frontend'] });
  assert.equal(jiraOptionIds([null]), undefined);
});

test('Jira option write-back retains an attached archived version while adding an available version', () => {
  const { jiraOptionWriteBackIds } = require('../models/lib/jiraLabelWriteBack');
  const next = { id: '5', name: 'Next', archived: true };
  const later = { id: '6', name: 'Later' };
  assert.deepEqual(jiraOptionWriteBackIds(['later', 'next'], [later], [next]), ['5', '6']);
  assert.equal(jiraOptionWriteBackIds(['next'], [later, next], []), undefined);
  assert.equal(jiraOptionWriteBackIds(['next'], [later], [next, { ...next, id: '7' }]), undefined);
});

test('Jira option write-back rejects disabled choices and conflicting names for one ID', () => {
  const { jiraOptionWriteBackIds } = require('../models/lib/jiraLabelWriteBack');
  const first = { id: '9', name: 'First' };
  const renamed = { ...first, name: 'Second' };
  assert.equal(jiraOptionWriteBackIds(['first'], [{ ...first, disabled: true }], []), undefined);
  assert.equal(jiraOptionWriteBackIds(['first'], [first, { ...first, disabled: true }], []), undefined);
  assert.equal(jiraOptionWriteBackIds(['first'], [first, renamed], []), undefined);
  assert.equal(jiraOptionWriteBackIds(['second'], [renamed], [first]), undefined);
  assert.equal(jiraOptionWriteBackIds(['first', 'second'], [renamed], [first]), undefined);
  assert.deepEqual(jiraOptionWriteBackIds(['first'], [first, { ...first, name: ' FIRST ' }], []), ['9']);
});
