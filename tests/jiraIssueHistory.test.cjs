'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

test('Jira history keeps source events and old and new values separate', async () => {
  const { parseJira } = await import('../models/lib/externalParsers.js');
  const issue = { key: 'PROJ-1', changelog: { histories: [
    { id: '32', created: '2026-12-01T10:00:00+0200', author: { displayName: 'Alex' }, items: [
      { field: 'status', fieldtype: 'jira', from: '1', fromString: 'Open', to: '2', toString: 'Done' },
      { field: 'assignee', from: null, toString: 'Alex' },
      { field: 'invalid data', fromString: { html: 'untrusted' }, to: null },
    ] },
    { id: '32', items: [{ field: 'duplicate' }] },
    { id: 'bad', items: [{ field: 'unusable' }] },
  ] } };
  assert.deepEqual(parseJira({ issues: [issue] }).tasks[0].jiraHistory, [{
    id: '32', created: '2026-12-01T08:00:00.000Z', author: 'Alex', changes: [
      { field: 'status', fieldtype: 'jira', from: '1', fromString: 'Open', to: '2', toString: 'Done' },
      { field: 'assignee', from: null, toString: 'Alex' },
      { field: 'invalid data', to: null },
    ],
  }]);
  assert.equal(parseJira([{ key: 'PROJ-2' }]).tasks[0].jiraHistory, undefined);
});

test('Jira Sync distinguishes malformed history from an explicitly empty changelog', async () => {
  const { parseJira } = await import('../models/lib/externalParsers.js');
  const valid = { id: '32', items: [{ field: 'status', fromString: 'To Do', toString: 'Done' }] };
  const task = (histories, unavailable = false) => parseJira({
    issues: [{ key: 'PROJ-1', changelog: { histories }, jiraHistoryUnavailable: unavailable }],
  }, { forSync: true }).tasks[0];
  assert.equal(task([valid, { id: '33' }]).jiraHistory, undefined);
  assert.equal(task([{ ...valid, items: [...valid.items, {}] }]).jiraHistory, undefined);
  assert.equal(task([valid, valid]).jiraHistory, undefined);
  assert.equal(task([valid], true).jiraHistory, undefined);
  assert.equal(task([{ id: 'bad', items: [] }]).jiraHistory, undefined);
  assert.deepEqual(task([]).jiraHistory, []);
  assert.equal(task([valid]).jiraHistory[0].id, '32');
});

test('Jira history survives a structured Jira JSON round trip', async () => {
  const { parseJira } = await import('../models/lib/externalParsers.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const history = [{ id: '32', created: '2026-12-01T08:00:00.000Z', author: 'Alex',
    changes: [{ field: 'status', fromString: 'Open', toString: 'Done' }, { field: 'labels', from: null, to: 'new' }] }];
  const output = formatters.jira({ board: { title: 'Board' }, items: [{ cardId: 'card', title: 'Card', jiraIssueHistory: history }] });
  assert.deepEqual(output.issues[0].changelog.histories[0].author, { displayName: 'Alex' });
  assert.deepEqual(parseJira(output).tasks[0].jiraHistory, history);
});

test('scoped Jira conversion retains history and respects the People selection', async () => {
  const { scopedExternalDocument } = await import('../models/lib/scopedExternalImport.js');
  const input = { issues: [{ key: 'PROJ-1', fields: { summary: 'Issue' }, changelog: { histories: [
    { id: '32', author: { displayName: 'Alex' }, items: [{ field: 'status', fromString: 'To Do', toString: 'Done' }] },
  ] } }] };
  const full = scopedExternalDocument(input);
  const omitPeople = scopedExternalDocument(input, { includePeople: false });
  assert.equal(full.cards[0].jiraIssueHistory[0].author, 'Alex');
  assert.deepEqual(omitPeople.cards[0].jiraIssueHistory,
    [{ id: '32', changes: [{ field: 'status', fromString: 'To Do', toString: 'Done' }] }]);
});

test('scoped Jira component mapping includes only used labels and selected people', async () => {
  const { scopedExternalDocument } = await import('../models/lib/scopedExternalImport.js');
  const document = {
    issues: [{ key: 'TEST-1', fields: { summary: 'Test issue', components: [{ name: 'API' }] } }],
    jiraProjectComponents: [
      { name: 'API', id: '18', lead: { accountId: 'lead', displayName: 'API Lead' } },
      { name: 'Unused', id: '19', lead: { accountId: 'unused' } },
    ],
  };
  assert.deepEqual(scopedExternalDocument(document, { previewPeople: true }).people, [{ key: 'lead', name: 'API Lead' }]);
  assert.deepEqual(scopedExternalDocument(document, { previewPeople: true, includeLabels: false }).people, []);
  const peopleMapping = [{ source: 'lead', userId: 'member' }];
  const mapped = scopedExternalDocument(document, { peopleMapping }).labels.find(label => label.name === 'API');
  assert.deepEqual(mapped.jiraComponentUserIds, { leadUserId: 'member' });
  assert.equal(mapped.jiraComponent.lead, undefined);
});
