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
