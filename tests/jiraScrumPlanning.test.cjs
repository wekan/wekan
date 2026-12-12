'use strict';
// Jira sprints, fix versions, rank and epic links as Scrum planning data
// (models/lib/jiraScrumPlanning.js). Server test: server/lib/tests/jiraScrumImport.tests.js.
// Run: node tests/jiraScrumPlanning.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const P = require('../models/lib/jiraScrumPlanning');
const { normalizeScrumTransfer } = require('../models/lib/scrumTransfer');

const legacy = '[id=8,rapidViewId=2,state=CLOSED,name=Sprint 8, the old one,goal=Ship it,startDate=2026-08-01T09:00:00.000Z,endDate=2026-08-14T17:00:00.000Z,completeDate=2026-08-14T17:00:00.000Z,sequence=8]';
const data = {
  schema: { customfield_10020: { custom: 'com.pyxis.greenhopper.jira:gh-sprint' },
    customfield_10019: { custom: 'com.pyxis.greenhopper.jira:gh-lexo-rank' } },
  names: { customfield_10014: 'Epic Link', customfield_10020: 'Sprint', customfield_10019: 'Rank' },
  issues: [
    { key: 'P-1', fields: { issuetype: { name: 'Epic' }, customfield_10019: '0|i0000r:' } },
    { key: 'P-2', fields: { issuetype: { name: 'Story' }, customfield_10014: 'P-1', customfield_10019: '0|i0000f:',
      customfield_10020: [`com.atlassian.greenhopper.service.sprint.Sprint@1a2b${legacy}`,
        { id: 9, name: 'Sprint 9', state: 'active', goal: 'Pumps', startDate: '2026-08-15T09:00:00.000Z',
          endDate: '2026-08-28T17:00:00.000Z' }],
      fixVersions: [{ id: '100', name: '1.0', released: true, releaseDate: '2026-08-30' },
        { id: '101', name: '1.1', released: false }] } },
    { key: 'P-3', fields: { customfield_10014: 'X-9', customfield_10020: [{ id: 10, name: 'Sprint 10', state: 'future' }],
      fixVersions: [{ id: '101', name: '1.1' }] } },
  ],
};

test('the planning fields are found by schema, then by name - never by number', () => {
  assert.deepEqual(P.jiraPlanningFields(data), { sprint: 'customfield_10020', rank: 'customfield_10019',
    epicLink: 'customfield_10014' });
  assert.deepEqual(P.jiraPlanningFields({ names: { customfield_1: 'Sprint' } }), { sprint: 'customfield_1' });
  assert.deepEqual(P.jiraPlanningFields({ issues: [] }), {}, 'nothing supplied, nothing guessed');
  assert.deepEqual(P.jiraPlanningFields({ names: { summary: 'Sprint' } }), {}, 'only custom fields');
});

test('sprints in both of Jira\'s forms', () => {
  const closed = P.parseJiraSprint(`com.atlassian.greenhopper.service.sprint.Sprint@1a2b${legacy}`);
  assert.deepEqual([closed.id, closed.name, closed.state, closed.goal], ['8', 'Sprint 8, the old one', 'closed', 'Ship it']);
  assert.equal(closed.startDate.toISOString(), '2026-08-01T09:00:00.000Z');
  assert.equal(P.parseJiraSprint({ id: 9, name: 'S', state: 'ACTIVE' }).state, 'active');
  for (const bad of [null, 'nonsense', { id: 'x', name: 'S', state: 'active' }, { id: 1, name: '', state: 'active' },
    { id: 1, name: 'S', state: 'paused' }]) assert.equal(P.parseJiraSprint(bad), null, JSON.stringify(bad));
});

test('the transfer: open sprints planned, versions as releases, rank order, epic parents, gaps reported', () => {
  const plan = P.jiraScrumPlanning(data);
  const t = plan.transfer;
  // The closed sprint is a closed sprint now (2026-10-15), rebuilt from the issues.
  assert.deepEqual(t.sprints.map(s => [s._id, s.state, s.goal]), [['jira-sprint-9', 'planned', 'Pumps'],
    ['jira-sprint-10', 'planned', ''], ['jira-sprint-8', 'closed', 'Ship it']]);
  assert.equal(t.sprints[0].plannedStart.toISOString(), '2026-08-15T09:00:00.000Z');
  assert.deepEqual(t.releases.map(r => [r._id, r.state, r.releasedAt?.toISOString().slice(0, 10) ?? null]),
    [['jira-version-100', 'released', '2026-08-30'], ['jira-version-101', 'planned', null]]);
  const byKey = Object.fromEntries(t.cards.map(c => [c._id, c.scrum]));
  // Every fix version is one of the card's releases (2026-10-08): the first
  // as `releaseId` too, so an older reader still sees one.
  assert.deepEqual(byKey['P-2'], { issueType: 'Story', sprintId: 'jira-sprint-9', pastSprintIds: ['jira-sprint-8'],
    releaseId: 'jira-version-100', releaseIds: ['jira-version-100', 'jira-version-101'], backlogRank: 1 },
  'the open sprint, the closed one it was in, every version, and the rank before P-1\'s');
  assert.deepEqual(byKey['P-1'], { issueType: 'Epic', backlogRank: 2 });
  assert.deepEqual(byKey['P-3'], { sprintId: 'jira-sprint-10', releaseId: 'jira-version-101' });
  assert.deepEqual(plan.epicParents, { 'P-2': 'P-1' });
  assert.deepEqual(t.settings, { enabled: true });
  assert.deepEqual(plan.skipFields.sort(), ['customfield_10014', 'customfield_10019', 'customfield_10020']);
  // Reported, never invented: the closed sprint, the active one's snapshot and
  // the epic outside the import. A second fix version is no loss any more.
  const reasons = plan.losses.map(l => l.reason).join('\n');
  for (const text of ['closed sprint "Sprint 8, the old one" is imported with its commitment and close rebuilt from the issues (partial)',
    'active sprint "Sprint 9" is imported as planned',
    'epic X-9 is not part of this import']) assert.ok(reasons.includes(text), text);
  assert.doesNotMatch(reasons, /fix version|one release/, 'every fix version is kept, none reported');
  // It is a valid native transfer.
  assert.doesNotThrow(() => normalizeScrumTransfer(t));
});

test('negative: nothing to plan leaves the import as it was; an estimate mapping is kept', () => {
  assert.equal(P.jiraScrumPlanning({ issues: [{ key: 'A-1', fields: { summary: 'x' } }] }).transfer, null);
  const withEstimate = P.jiraScrumPlanning(data, { estimate: { sourceId: 'jira-estimate', unit: 'points' } });
  assert.deepEqual(withEstimate.transfer.settings, { enabled: true, estimateSource: 'customField',
    estimateCustomFieldId: 'jira-estimate', estimateUnit: 'points' });
  // A sprint ending before it starts keeps no planned end.
  const odd = P.jiraScrumPlanning({ names: { customfield_1: 'Sprint' }, issues: [{ key: 'A-1', fields: { customfield_1:
    [{ id: 1, name: 'S', state: 'future', startDate: '2026-09-02', endDate: '2026-09-01' }] } }] });
  assert.equal(odd.transfer.sprints[0].plannedEnd, undefined);
  assert.doesNotThrow(() => normalizeScrumTransfer(odd.transfer));
});

test('wiring: the Jira importer writes the plan as a native Scrum import', () => {
  const src = fs.readFileSync(path.join(__dirname, '../models/jiraCreator.js'), 'utf8');
  assert.match(src, /this\.planning = jiraScrumPlanning\(board, \{ estimate: this\.estimateMapping/);
  assert.match(src, /if \(this\.planning\.transfer\) normalizeScrumTransfer\(this\.planning\.transfer\);/);
  assert.match(src, /await this\.createDependencies\(board\);\n    await this\.createScrumPlanning\(boardId\);/);
  assert.match(src, /\.\.\.this\.planning\.losses,/);
  assert.match(src, /this\.includeProjectPlanning \? this\.planning\?\.epicParents\[issues\[index\]\.key\] : undefined/);
});

// Closed sprints (2026-10-15): Jira's sprint report has no documented API, so
// the commitment and the close are rebuilt from each issue's change history.
test('a closed sprint: committed at its start, done at its close, from the change history', () => {
  const sprint = { id: 20, name: 'Sprint 20', state: 'closed', startDate: '2026-09-01T09:00:00.000Z',
    endDate: '2026-09-14T17:00:00.000Z', completeDate: '2026-09-14T18:00:00.000Z' };
  const done = { name: 'Done', statusCategory: { key: 'done' } };
  const doing = { name: 'In Progress', statusCategory: { key: 'indeterminate' } };
  const issue = (key, status, histories) => ({ key, fields: { status, customfield_1: [sprint] }, changelog: { histories } });
  const history = (created, items) => ({ created, items });
  const plan = P.jiraScrumPlanning({ names: { customfield_1: 'Sprint' }, issues: [
    // In the sprint from before the start; In Progress, then Done during it.
    issue('A-1', done, [history('2026-08-30T10:00:00.000Z', [{ field: 'Sprint', from: '', to: '20' }]),
      history('2026-09-10T10:00:00.000Z', [{ field: 'status', fromString: 'In Progress', toString: 'Done' }])]),
    // Added after the start: not committed, in at the close, not done then (done later).
    issue('A-2', done, [history('2026-09-05T10:00:00.000Z', [{ field: 'Itération', fieldId: 'customfield_1', from: '', to: '20' }]),
      history('2026-09-04T10:00:00.000Z', [{ field: 'Sprint', fieldId: 'customfield_99', from: '20', to: '' }]),
      history('2026-09-20T10:00:00.000Z', [{ field: 'Statut', fieldId: 'status', fromString: 'In Progress', toString: 'Done' }])]),
    // Committed, then taken out before the close; it no longer names the sprint.
    { key: 'A-3', fields: { status: doing, customfield_1: [] }, changelog: { histories: [
      history('2026-08-31T10:00:00.000Z', [{ field: 'Sprint', from: '', to: '20' }]),
      history('2026-09-08T10:00:00.000Z', [{ field: 'Sprint', from: '20', to: '' }])] } },
    // The issue that keeps In Progress a list on the board.
    issue('A-4', doing, []),
    { key: 'A-5', fields: { created: '2026-09-10T00:00:00Z', status: doing, customfield_1: [sprint] } },
    { key: 'A-6', fields: { created: '2026-09-15T00:00:00Z', status: doing, customfield_1: [sprint] } },
    { key: 'A-7', jiraHistoryUnavailable: true,
      fields: { created: '2026-08-20T00:00:00Z', status: done, customfield_1: [sprint] } },
  ] });
  const closed = plan.transfer.sprints.find(s => s._id === 'jira-sprint-20');
  assert.equal(closed.state, 'closed');
  assert.equal(closed.startedAt.toISOString(), '2026-09-01T09:00:00.000Z');
  assert.equal(closed.completedAt.toISOString(), '2026-09-14T18:00:00.000Z', 'completed, not merely the planned end');
  const rows = snap => Object.fromEntries(snap.cards.map(c => [c.cardId, [c.listId, c.done]]));
  assert.deepEqual(rows(closed.startSnapshot), { 'A-1': ['In Progress', false], 'A-3': ['In Progress', false], 'A-4': ['In Progress', false] },
    'committed at the start: A-2 came later');
  assert.deepEqual(rows(closed.closeSnapshot), { 'A-1': ['Done', true], 'A-2': ['In Progress', false], 'A-4': ['In Progress', false], 'A-5': ['In Progress', false] },
    'at the close: A-3 was taken out, A-2 was not done yet');
  assert.deepEqual(plan.transfer.cards.find(card => card._id === 'A-3').scrum.pastSprintIds, [closed._id]);
  assert.equal(closed.startSnapshot.partial, true, 'rebuilt, and says so');
  assert.match(plan.losses.find(loss => loss.path === 'issues/changelog').reason, /count: 1/);
  assert.doesNotThrow(() => normalizeScrumTransfer(plan.transfer), 'a valid native transfer');
});

test('closed sprints without dates retain metadata and card references', () => {
  const noDates = P.jiraScrumPlanning({ names: { customfield_1: 'Sprint' }, issues: [{ key: 'B-1', fields: {
    customfield_1: [{ id: 30, name: 'Undated', state: 'closed' }] } }] });
  const undated = noDates.transfer.sprints[0];
  assert.equal(undated.state, 'closed');
  assert.equal(undated.startedAt, undefined);
  assert.equal(undated.closeSnapshot, undefined);
  assert.deepEqual(noDates.transfer.cards[0].scrum.pastSprintIds, ['jira-sprint-30']);
  assert.ok(noDates.losses.some(loss => loss.reason.includes('is imported without snapshots')));
  assert.doesNotThrow(() => normalizeScrumTransfer(noDates.transfer));
  assert.throws(() => normalizeScrumTransfer({ ...noDates.transfer,
    sprints: [{ ...undated, provenance: { system: 'openproject', recordId: '30' } }] }), /start snapshot/);
  // No change history: committed = naming it now; done = resolved by the close.
  const sprint = { id: 31, name: 'Plain', state: 'closed', startDate: '2026-09-01T00:00:00Z', completeDate: '2026-09-10T00:00:00Z' };
  const plain = P.jiraScrumPlanning({ names: { customfield_1: 'Sprint' }, issues: [
    { key: 'C-1', fields: { status: { name: 'Done' }, resolutiondate: '2026-09-05T00:00:00Z', customfield_1: [sprint] } },
    { key: 'C-2', fields: { status: { name: 'Done' }, resolutiondate: '2026-09-20T00:00:00Z', customfield_1: [sprint] } },
    { key: 'C-3', fields: { status: { name: 'Done' }, resolutiondate: '2026-02-30T00:00:00Z', customfield_1: [sprint] } },
    { key: 'C-4', fields: { status: { name: 'Done' }, resolutiondate: '2026-09-05T00:00:00', customfield_1: [sprint] } },
  ] });
  const rec = plain.transfer.sprints.find(s => s._id === 'jira-sprint-31');
  assert.deepEqual(rec.closeSnapshot.cards.map(c => [c.cardId, c.done]), [['C-1', true], ['C-2', false], ['C-3', false], ['C-4', false]]);
  assert.deepEqual(rec.startSnapshot.cards.map(c => c.cardId), ['C-1', 'C-2', 'C-3', 'C-4']);
});

test('Jira board JSON preserves assigned and unassigned sprint definitions', async () => {
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const assigned = { id: '41', name: 'Assigned sprint', state: 'future', goal: 'Deliver' };
  const unassigned = { id: '42', name: 'Unassigned sprint', state: 'future' };
  const document = formatters.jira({ board: { title: 'Board' }, jiraProjectSprints: [assigned, unassigned],
    jiraEstimateMapping: { estimateFieldId: 'customfield_90000', estimateUnit: 'points' },
    items: [{ cardId: '1', title: 'Story', jiraSprint: assigned, customFields: { Sprint: 'An unrelated field' } }] });
  assert.equal(document.schema.customfield_90000.type, 'number');
  const { transfer } = P.jiraScrumPlanning(document);
  assert.deepEqual(transfer.sprints.map(sprint => sprint.name), ['Assigned sprint', 'Unassigned sprint']);
  assert.deepEqual(transfer.cards[0].scrum, { sprintId: 'jira-sprint-41' });
  assert.doesNotThrow(() => normalizeScrumTransfer(transfer));
});

test('Jira JSON keeps estimates and custom values with overlapping field IDs', async () => {
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const { jiraIssueExtras } = await import('../models/lib/jiraIssueExtras.js');
  const estimateFieldId = 'customfield_90001';
  const output = formatters.jira({ board: { title: 'Board' },
    jiraEstimateMapping: { estimateFieldId, estimateUnit: 'points' },
    items: [{ cardId: '1', title: 'Story', jiraEstimate: { [estimateFieldId]: 5 },
      jiraSprint: { id: '41', name: 'Planned', state: 'future' },
      customFields: { Risk: 'High', Reviewed: false, customfield_90000: 'Existing', customfield_90002: 'Original ID' } }],
  });
  const [issue] = output.issues;
  assert.equal(issue.fields[estimateFieldId], 5);
  assert.equal(issue.fields.customfield_90000, 'Existing');
  assert.equal(issue.fields.customfield_90002, 'Original ID');
  assert.equal(output.names.customfield_89999, 'Sprint');
  assert.equal(P.jiraScrumPlanning(output).transfer.cards[0].scrum.sprintId, 'jira-sprint-41');
  assert.deepEqual(jiraIssueExtras(issue, { names: output.names, skipFields: [estimateFieldId, 'customfield_89999'] }).custom_fields,
    { Risk: 'High', Reviewed: false, customfield_90000: 'Existing', customfield_90002: 'Original ID' });
});

test('Jira project sprint definitions enrich assigned sprints and retain issue-only dates', () => {
  const { transfer } = P.jiraScrumPlanning({
    names: { customfield_1: 'Sprint' },
    issues: [{ key: 'TEST-1', fields: { customfield_1: [
      { id: 41, name: 'Old name', state: 'active', startDate: '2026-09-01T10:00:00Z' },
    ] } }],
    jiraProjectSprints: [
      { id: 41, name: 'Current name', state: 'active', goal: 'Ship the update', endDate: '2026-09-10T10:00:00Z' },
    ],
  });
  assert.equal(transfer.sprints.length, 1);
  const sprint = transfer.sprints[0];
  assert.equal(sprint.name, 'Current name');
  assert.equal(sprint.goal, 'Ship the update');
  assert.equal(sprint.plannedStart.toISOString(), '2026-09-01T10:00:00.000Z');
  assert.equal(sprint.plannedEnd.toISOString(), '2026-09-10T10:00:00.000Z');
  assert.equal(transfer.cards[0].scrum.sprintId, sprint._id);
  assert.doesNotThrow(() => normalizeScrumTransfer(transfer));
});

test('Jira sprint IDs resolve to assignments and historical snapshot membership', () => {
  const { transfer, losses } = P.jiraScrumPlanning({
    names: { customfield_1: 'Sprint' },
    issues: [{ key: 'TEST-1', fields: { customfield_1: [42, '43', 999] } }],
    jiraProjectSprints: [
      { id: 42, name: 'Previous', state: 'closed', startDate: '2026-09-01T10:00:00Z',
        completeDate: '2026-09-10T10:00:00Z' },
      { id: 43, name: 'Current', state: 'active' },
    ],
  });
  assert.deepEqual(transfer.cards[0].scrum, { sprintId: 'jira-sprint-43', pastSprintIds: ['jira-sprint-42'] });
  const closed = transfer.sprints.find(sprint => sprint.state === 'closed');
  assert.deepEqual(closed.closeSnapshot.cards.map(card => card.cardId), ['TEST-1']);
  assert.equal(losses.filter(loss => loss.reason.includes('unknown form')).length, 1);
});

test('closed Jira project sprints retain dates even without issue history', () => {
  const { transfer, losses } = P.jiraScrumPlanning({
    issues: [{ key: 'TEST-1', fields: { summary: 'Unassigned' } }],
    jiraProjectSprints: [
      { id: 42, name: 'Previous release', state: 'closed', startDate: '2026-09-01T10:00:00.000Z',
        endDate: '2026-09-10T10:00:00.000Z', completeDate: '2026-09-10T11:00:00.000Z' },
      { id: 43, name: 'Undated', state: 'closed' },
    ],
  });
  assert.equal(transfer.sprints.length, 2);
  const sprint = transfer.sprints[0];
  assert.equal(sprint.state, 'closed');
  assert.equal(sprint.completedAt.toISOString(), '2026-09-10T11:00:00.000Z');
  for (const snapshot of [sprint.startSnapshot, sprint.closeSnapshot]) {
    assert.equal(snapshot.partial, true);
    assert.deepEqual(snapshot.cards, []);
  }
  assert.ok(losses.some(loss => loss.reason.includes('no imported issues establish its commitment or close')));
  assert.ok(losses.some(loss => loss.reason.includes('Undated')));
  assert.doesNotThrow(() => normalizeScrumTransfer(transfer));
});

test('Jira export preserves past sprint links without inferring snapshot membership', async () => {
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const sprint = { id: '45', name: 'Previous', state: 'closed',
    startDate: '2026-09-01T10:00:00Z', completeDate: '2026-09-10T11:00:00Z' };
  const doc = formatters.jira({ board: { title: 'Board' }, items: [
    { cardId: '1', title: 'Moved card', jiraPastSprints: [sprint, { id: '46', name: 'Future', state: 'future' }] },
  ] });
  const { transfer } = P.jiraScrumPlanning(doc);
  assert.deepEqual(transfer.cards[0].scrum, { pastSprintIds: ['jira-sprint-45'] });
  assert.equal(transfer.sprints.length, 1);
  assert.deepEqual(transfer.sprints[0].startSnapshot.cards, []);
  assert.deepEqual(transfer.sprints[0].closeSnapshot.cards, []);
  assert.doesNotThrow(() => normalizeScrumTransfer(transfer));
});

test('Jira JSON preserves scoped sprint rows and recalculates snapshot totals', async () => {
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const sprint = { id: '45', name: 'Previous', state: 'closed',
    startDate: '2026-09-01T10:00:00.000Z', completeDate: '2026-09-10T11:00:00.000Z' };
  const makeSnapshot = at => ({ at, unit: 'points', estimateSource: 'poker',
    completionPolicy: 'dueComplete', cards: [
      { cardId: 'visible', listId: 'todo', estimate: 5, done: true, archived: false },
      { cardId: 'outside', listId: 'todo', estimate: 3, done: false, archived: false },
    ], missingEstimates: 0, totalEstimate: 8 });
  const doc = formatters.jira({ board: { title: 'Board' }, lists: [{ _id: 'todo', title: 'Todo' }],
    jiraSprintSnapshots: [{ id: '45', startSnapshot: makeSnapshot(sprint.startDate), closeSnapshot: makeSnapshot(sprint.completeDate) }],
    items: [{ cardId: 'visible', title: 'Card', listTitle: 'Todo', jiraPastSprints: [sprint] }],
  });
  const { transfer, losses } = P.jiraScrumPlanning(doc);
  assert.deepEqual(transfer.sprints[0].closeSnapshot.cards, [
    { cardId: 'WEKAN-1', listId: 'Todo', estimate: 5, done: true, archived: false },
  ]);
  assert.equal(transfer.sprints[0].closeSnapshot.totalEstimate, 5);
  assert.equal(transfer.sprints[0].closeSnapshot.partial, true);
  assert.equal(losses.length, 0);
  assert.doesNotThrow(() => normalizeScrumTransfer(transfer));
});

test('Jira restores each matching exported sprint boundary independently', () => {
  const startDate = '2028-04-04T00:00:00Z';
  const completeDate = '2028-04-12T00:00:00Z';
  const doc = { jiraProjectSprints: [{ id: 45, name: 'Previous', state: 'closed', startDate, completeDate }],
    issues: [{ key: 'TEST-1', fields: { status: { name: 'Doing' } } }] };
  const snapshot = at => ({ at, unit: 'points', estimateSource: 'poker', estimateCustomFieldId: null,
    completionPolicy: 'dueComplete', cards: [{ cardId: 'TEST-1', listId: 'Doing', estimate: 5, done: true, archived: false }],
    missingEstimates: 0, totalEstimate: 5 });
  doc.wekanSprintSnapshots = [{ id: '45', startSnapshot: snapshot(startDate), closeSnapshot: snapshot(startDate) }];
  const { transfer, losses } = P.jiraScrumPlanning(doc);
  const sprint = transfer.sprints[0];
  assert.deepEqual(sprint.startSnapshot, snapshot(startDate));
  assert.equal(sprint.closeSnapshot.partial, true);
  assert.equal(sprint.closeSnapshot.at.toISOString(), '2028-04-12T00:00:00.000Z');
  assert.ok(losses.some(loss => loss.path === 'sprint/45'));
  assert.doesNotThrow(() => normalizeScrumTransfer(transfer));
});

test('scoped Jira planning keeps numeric snapshot field references when custom fields are selected', async () => {
  const { scopedExternalDocument } = await import('../models/lib/scopedExternalImport.js');
  const sprint = { id: '45', name: 'Previous', state: 'closed',
    startDate: '2026-09-01T10:00:00.000Z', completeDate: '2026-09-10T11:00:00.000Z' };
  const doc = { issues: [{ key: 'TEST-1', fields: { summary: 'Story', status: { name: 'Todo' }, customfield_12: 8 } }],
    names: { customfield_12: 'Story points' }, schema: { customfield_12: { type: 'number' } },
    wekanScrumMapping: { estimateFieldId: 'customfield_12', estimateUnit: 'points' }, jiraProjectSprints: [sprint] };
  const snapshot = at => ({ at, unit: 'points', estimateSource: 'customField', estimateCustomFieldId: 'jira-estimate',
    completionPolicy: 'dueComplete', cards: [{ cardId: 'TEST-1', listId: 'Todo', estimate: 3.5, done: true, archived: false }],
    missingEstimates: 0, totalEstimate: 3.5 });
  doc.wekanSprintSnapshots = [{ id: '45', startSnapshot: snapshot(sprint.startDate), closeSnapshot: snapshot(sprint.completeDate) }];
  const scoped = scopedExternalDocument(doc);
  const statusField = scoped.customFields.find(field => field.name === 'Jira source status');
  assert.deepEqual(scoped.cards[0].customFields, [{ _id: statusField._id, value: 'Todo' }, { _id: 'jira-estimate', value: 8 }]);
  assert.equal(scoped.scrumTransfer.sprints[0].closeSnapshot.totalEstimate, 3.5);
  const estimateField = scoped.customFields.find(field => field._id === 'jira-estimate');
  assert.equal(estimateField.settings.jiraEstimateFieldId, 'customfield_12');
  const excluded = scopedExternalDocument(doc, { includeCustomFields: false });
  assert.equal(excluded.scrumTransfer.sprints[0].closeSnapshot.estimateCustomFieldId, null);
});

test('scoped Jira import retains custom fields named like native time estimates', async () => {
  const { scopedExternalDocument } = await import('../models/lib/scopedExternalImport.js');
  const board = scopedExternalDocument({
    names: { customfield_51: 'Jira original estimate (hours)' },
    issues: [{ key: 'TEST-1', fields: { summary: 'Story', customfield_51: 'Reviewed',
      timetracking: { originalEstimateSeconds: 7200 } } }],
  });
  const values = Object.fromEntries(board.cards[0].customFields.map(({ _id, value }) =>
    [board.customFields.find(field => field._id === _id).name, value]));
  assert.deepEqual(values, { customfield_51: 'Reviewed', 'Jira original estimate (hours)': 2 });
});

test('Jira Cloud undoes same-timestamp sprint additions and estimate changes in reverse source order', () => {
  const at = new Date('2028-03-01T10:00:00Z');
  const created = '2028-03-01T10:00:01.000Z';
  const issue = { changelog: { oldestFirst: true, histories: [
    { created, items: [{ field: 'Sprint', from: '10', to: '11' },
      { fieldId: 'customfield_10', fromString: '3', toString: '5' }] },
    { created, items: [{ field: 'Sprint', from: '11', to: '12' },
      { fieldId: 'customfield_10', fromString: '5', toString: '8' }] },
  ] } };
  assert.equal(P.jiraValueAt(issue, 'sprint', at, { id: '12' }).id, '10');
  assert.equal(P.jiraValueAt(issue, 'customfield_10', at, { name: 8 }).name, '3');
  assert.equal(P.jiraValueAt(issue, 'sprint', new Date(created), { id: '12' }).id, '12');
});

test('Jira reconstructs a name-only sprint change only for an unambiguous single sprint', () => {
  const started = '2028-03-01T10:00:00Z';
  const closed = { id: 32, name: 'Release train', state: 'closed', startDate: started, completeDate: '2028-03-10T10:00:00Z' };
  const makeIssue = (key, from, fromString) => ({
    key, fields: { status: { name: 'Todo' }, customfield_1: [] },
    changelog: { histories: [{ created: '2028-03-03T10:00:00Z',
      items: [{ field: 'Sprint', from, fromString }] }] },
  });
  const raw = { names: { customfield_1: 'Sprint' }, jiraProjectSprints: [closed], issues: [
    makeIssue('TEST-1', null, 'Release train'),
    makeIssue('TEST-2', '999', 'Release train'),
    makeIssue('TEST-3', null, 'Release train, Other sprint'),
  ] };
  const plan = () => P.jiraScrumPlanning(raw);
  const snapshot = () => plan().transfer.sprints.find(sprint => sprint._id === 'jira-sprint-32');
  const unresolved = () => plan().losses.find(loss => loss.path === 'issues/changelog/sprint')?.reason;
  assert.deepEqual(snapshot().startSnapshot.cards.map(card => card.cardId), ['TEST-1']);
  assert.deepEqual(snapshot().closeSnapshot.cards, []);
  assert.match(unresolved(), /affected issues: 1/);
  assert.doesNotMatch(unresolved(), /Release train|TEST-3/);
  raw.jiraProjectSprints.push({ id: 33, name: closed.name, state: 'future' });
  assert.deepEqual(snapshot().startSnapshot.cards, []);
  assert.match(unresolved(), /affected issues: 2/);
});

test('Jira snapshots resolve historical list placement by a stable status ID after a rename', () => {
  const sprint = { id: 32, name: 'Sprint', state: 'closed',
    startDate: '2028-03-01T10:00:00Z', completeDate: '2028-03-10T10:00:00Z' };
  const raw = { names: { customfield_1: 'Sprint' }, issues: [
    { key: 'TEST-1', fields: { status: { id: '12', name: 'Done', statusCategory: { key: 'done' } },
      customfield_1: [sprint] }, changelog: { histories: [
      { created: '2028-03-05T10:00:00Z', items: [{ field: 'status', from: '11', fromString: 'Review' }] },
    ] } },
    { key: 'TEST-2', fields: { status: { id: '11', name: 'In Review', statusCategory: { key: 'indeterminate' } } } },
    { key: 'TEST-3', fields: { status: { id: '14', name: 'Review', statusCategory: { key: 'new' } } } },
  ] };
  const snapshot = () => P.jiraScrumPlanning(raw).transfer.sprints[0];
  assert.equal(snapshot().startSnapshot.cards[0].listId, 'In Review');
  assert.equal(snapshot().startSnapshot.cards[0].done, false);
  assert.equal(snapshot().closeSnapshot.cards[0].listId, 'Done');
  // Inconsistent current names for one ID leave the historical name usable.
  raw.issues.push({ key: 'TEST-4', fields: { status: { id: '11', name: 'Reviewing' } } });
  assert.equal(snapshot().startSnapshot.cards[0].listId, 'Review');
});

test('Jira sprint snapshots use historical resolution when the status category is unavailable', () => {
  const sprint = { id: 32, name: 'Sprint', state: 'closed',
    startDate: '2028-03-01T10:00:00Z', completeDate: '2028-03-10T10:00:00Z' };
  const issue = (key, statusId, fromResolution, resolutiondate) => ({
    key,
    fields: { status: { id: '12', name: 'To Do', statusCategory: { key: 'new' } },
      customfield_1: [sprint], resolutiondate },
    changelog: { histories: [{ created: '2028-03-11T10:00:00Z', items: [
      { field: 'status', from: statusId, fromString: 'Old status' },
      { field: 'Résolution', fieldId: 'resolution', from: fromResolution },
    ] }] },
  });
  const raw = { names: { customfield_1: 'Sprint' }, issues: [
    issue('TEST-1', '11', '10000'),
    issue('TEST-2', '11', null, '2028-03-11T10:00:00Z'),
    issue('TEST-3', '12', '10000'),
  ] };
  const cards = P.jiraScrumPlanning(raw).transfer.sprints[0].closeSnapshot.cards;
  assert.deepEqual(cards.map(card => [card.cardId, card.done]), [
    ['TEST-1', true], ['TEST-2', false], ['TEST-3', false],
  ]);
});

test('Jira commitment uses activation rather than the scheduled sprint start', () => {
  const sprint = { id: 64, name: 'Late start', state: 'closed', startDate: '2028-03-01T10:00:00Z',
    activatedDate: '2028-03-02T10:00:00Z', endDate: '2028-03-10T10:00:00Z',
    completeDate: '2028-03-10T11:00:00Z' };
  const doc = { names: { customfield_1: 'Sprint' }, jiraProjectSprints: [sprint], issues: [{
    key: 'A-64', fields: { customfield_1: [64], created: '2028-03-01T12:00:00Z' },
    changelog: { histories: [{ created: '2028-03-01T13:00:00Z', items: [{ field: 'Sprint', from: '', to: '64' }] }] },
  }] };
  const record = P.jiraScrumPlanning(doc).transfer.sprints[0];
  assert.equal(record.plannedStart.toISOString(), '2028-03-01T10:00:00.000Z');
  assert.equal(record.startedAt.toISOString(), '2028-03-02T10:00:00.000Z');
  assert.deepEqual(record.startSnapshot.cards.map(card => card.cardId), ['A-64']);
  assert.doesNotThrow(() => normalizeScrumTransfer(P.jiraScrumPlanning(doc).transfer));
  const synced = require('../models/lib/listSyncPlanning').sourceProjectPlanning('jira', doc, ['sprint'])[0];
  assert.equal(synced.startedAt.toISOString(), record.startedAt.toISOString());
  assert.equal(synced.plannedStart.toISOString(), record.plannedStart.toISOString());
});

test('Jira Software named sprint fields preserve current and past memberships without a custom-field schema', () => {
  const active = { id: 72, state: 'active', name: 'In progress' };
  const closed = { id: 71, state: 'closed', name: 'Previous', startDate: '2028-03-01T10:00:00Z',
    completeDate: '2028-03-10T10:00:00Z' };
  const raw = { issues: [{ key: 'A-71', fields: { sprint: active, closedSprints: [closed, closed, active] } }] };
  const { transfer } = P.jiraScrumPlanning(raw);
  assert.deepEqual(transfer.cards[0].scrum, { sprintId: 'jira-sprint-72', pastSprintIds: ['jira-sprint-71'] });
  assert.equal(transfer.sprints.find(sprint => sprint.state === 'closed').startSnapshot.cards[0].cardId, 'A-71');
  const planning = require('../models/lib/listSyncPlanning');
  const issue = planning.sourcePlanning('jira', raw, ['sprint']).get('A-71');
  assert.equal(issue.sprint.recordId, '72');
  assert.deepEqual(issue.pastSprints.map(sprint => sprint.recordId), ['71']);
  const onlyPast = planning.sourcePlanning('jira',
    { issues: [{ key: 'A-71', fields: { closedSprints: [closed] } }] }, ['sprint']).get('A-71');
  assert.equal(onlyPast.sprint, undefined);
});

test('Jira reconstructs each usable sprint boundary without inventing the other', () => {
  const { sprintReport } = require('../models/lib/scrumReports');
  const start = { id: 81, state: 'closed', name: 'Commitment only',
    startDate: '2028-03-01T10:00:00Z', endDate: '2028-03-10T10:00:00Z' };
  const close = { id: 82, state: 'closed', name: 'Close only', completeDate: '2028-03-10T12:00:00Z' };
  const { transfer, losses } = P.jiraScrumPlanning({
    issues: [{ key: 'A-81', fields: { closedSprints: [start, close],
      status: { id: '18', name: 'Done', statusCategory: { key: 'done' } } },
    changelog: { histories: [] } }],
  });
  const [committed, completed] = normalizeScrumTransfer(transfer).sprints;
  assert.equal(committed.startSnapshot.cards.length, 1);
  assert.equal(committed.completedAt, undefined);
  assert.equal(committed.closeSnapshot, undefined);
  assert.equal(completed.closeSnapshot.cards.length, 1);
  assert.equal(completed.startSnapshot, undefined);
  assert.equal(sprintReport(committed).committed.count, 1);
  assert.equal(sprintReport(committed).completed, null);
  assert.equal(sprintReport(completed).completed.count, 1);
  assert.equal(sprintReport(completed).committed, null);
  assert.equal(sprintReport(completed).added, null);
  assert.ok(losses.some(loss => loss.reason.includes('partial commitment snapshot')));
  assert.ok(losses.some(loss => loss.reason.includes('partial close snapshot')));
  const invalid = structuredClone(transfer);
  delete invalid.sprints[0].startedAt;
  assert.throws(() => normalizeScrumTransfer(invalid), /snapshot timestamp/);
});

test('Jira JSON metadata-only sprint records retain dates without gaining synthetic history', async () => {
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const sprint = { id: '90', name: 'Catalog only', state: 'closed',
    startDate: '2028-03-01T10:00:00Z', completeDate: '2028-03-10T10:00:00Z' };
  const doc = formatters.jira({ board: { title: 'Board' }, jiraProjectSprints: [sprint],
    jiraSprintSnapshots: [{ id: '90', metadataOnly: true }],
    items: [{ cardId: 'legacy', title: 'Issue', jiraPastSprints: [sprint] }],
  });
  assert.deepEqual(doc.wekanSprintSnapshots, [{ id: '90', metadataOnly: true }]);
  const { transfer, losses } = P.jiraScrumPlanning(doc);
  const closed = normalizeScrumTransfer(transfer).sprints[0];
  assert.equal(closed.startedAt.toISOString(), '2028-03-01T10:00:00.000Z');
  assert.equal(closed.completedAt.toISOString(), '2028-03-10T10:00:00.000Z');
  assert.equal(Object.hasOwn(closed, 'startSnapshot'), false);
  assert.equal(Object.hasOwn(closed, 'closeSnapshot'), false);
  assert.deepEqual(transfer.cards[0].scrum.pastSprintIds, [closed._id]);
  assert.ok(losses.some(loss => loss.reason.includes('has only its metadata')));
});

test('Jira reconstructs sprint membership from explicit history when the current Sprint field is omitted', () => {
  const sprint = { id: 92, name: 'Previous', state: 'closed',
    startDate: '2028-03-01T10:00:00Z', completeDate: '2028-03-10T10:00:00Z' };
  const joined = { created: '2028-03-02T10:00:00Z', items: [{ field: 'Sprint', from: '', to: '92' }] };
  const removed = { created: '2028-03-09T10:00:00Z', items: [{ field: 'Sprint', from: '92', to: '' }] };
  const raw = { names: { customfield_1: 'Sprint' }, jiraProjectSprints: [sprint], issues: [
    { key: 'A-1', fields: {}, changelog: { histories: [joined] } },
    { key: 'A-2', fields: {}, changelog: { histories: [joined, removed] } },
    { key: 'A-3', fields: { customfield_1: [] }, changelog: { histories: [joined] } },
    { key: 'A-4', fields: {}, jiraHistoryUnavailable: true, changelog: { histories: [joined] } },
  ] };
  const result = P.jiraScrumPlanning(raw).transfer.sprints[0];
  assert.deepEqual(result.startSnapshot.cards, []);
  assert.deepEqual(result.closeSnapshot.cards.map(card => card.cardId), ['A-1']);
  assert.ok(result.closeSnapshot.partial);
});

test('closed sprint snapshots recover unchanged issues when Jira history is unavailable', () => {
  const sprint = { id: 93, name: 'Sprint 93', state: 'closed',
    startDate: '2028-04-04T00:00:00Z', completeDate: '2028-04-12T00:00:00Z' };
  const makeIssue = (key, updated, security = null, created = '2028-04-01T00:00:00Z') => ({
    key, jiraHistoryUnavailable: true,
    fields: { created, updated, security, customfield_1: [sprint],
      status: { id: '5', name: 'Done', statusCategory: { key: 'done' } } },
  });
  const plan = P.jiraScrumPlanning({ names: { customfield_1: 'Sprint' }, issues: [
    makeIssue('REC-1', '2028-04-02T00:00:00Z'),
    makeIssue('REC-2', '2028-04-08T00:00:00Z'),
    makeIssue('REC-3', '2028-04-13T00:00:00Z'),
    makeIssue('REC-4', '2028-04-02T00:00:00Z', { id: '9' }),
    makeIssue('REC-5', '2028-03-30T00:00:00Z'),
    makeIssue('REC-6', undefined),
  ] });
  const record = plan.transfer.sprints.find(item => item._id === 'jira-sprint-93');
  assert.deepEqual(record.startSnapshot.cards.map(({ cardId, done }) => [cardId, done]), [['REC-1', true]]);
  assert.deepEqual(record.closeSnapshot.cards.map(({ cardId, done }) => [cardId, done]), [['REC-1', true], ['REC-2', true]]);
  assert.equal(record.startSnapshot.partial, true);
  assert.equal(record.closeSnapshot.partial, true);
});

test('Jira file imports use timestamp evidence when a changelog is omitted', () => {
  const sprint = { id: 93, name: 'Sprint 93', state: 'closed',
    startDate: '2028-04-04T00:00:00Z', completeDate: '2028-04-12T00:00:00Z' };
  const makeIssue = (key, updated) => ({ key, fields: {
    created: '2028-04-01T00:00:00Z', updated, security: null, customfield_1: [sprint],
    status: { id: '5', name: 'Done', statusCategory: { key: 'done' } },
  } });
  const result = P.jiraScrumPlanning({
    names: { customfield_1: 'Sprint' },
    jiraProjectStatuses: [{ id: '5', name: 'Stale catalog status', category: 'indeterminate' }],
    issues: [makeIssue('FILE-1', '2028-04-02T00:00:00Z'),
      makeIssue('FILE-2', '2028-04-08T00:00:00Z'), makeIssue('FILE-3', '2028-04-13T00:00:00Z')],
  });
  const { startSnapshot, closeSnapshot } = result.transfer.sprints[0];
  const rows = snapshot => snapshot.cards.map(({ cardId, listId, done }) => [cardId, listId, done]);
  assert.deepEqual(rows(startSnapshot), [['FILE-1', 'Done', true]]);
  assert.deepEqual(rows(closeSnapshot), [['FILE-1', 'Done', true], ['FILE-2', 'Done', true]]);
  assert.ok(closeSnapshot.partial);
});

test('Jira file imports exclude incomplete changelogs from sprint reconstruction', () => {
  const sprint = { id: 93, name: 'Sprint 93', state: 'closed',
    startDate: '2028-04-04T00:00:00Z', completeDate: '2028-04-12T00:00:00Z' };
  const makeIssue = (key, metadata, updated) => ({ key, fields: {
    created: '2028-04-01T00:00:00Z', updated, security: null, customfield_1: [sprint],
    status: { id: '5', name: 'Done', statusCategory: { key: 'done' } },
  }, changelog: { histories: [{ created: '2028-04-13T00:00:00Z', items: [{ field: 'status', fromString: 'To do' }] }],
    ...metadata } });
  const result = P.jiraScrumPlanning({
    names: { customfield_1: 'Sprint' },
    issues: [makeIssue('FILE-1', { startAt: 0, total: 1 }),
      makeIssue('FILE-2', { startAt: 1, total: 1 }), makeIssue('FILE-3', { total: 2 }),
      makeIssue('FILE-4', { total: 2, histories: [] }, '2028-04-08T00:00:00Z'),
      makeIssue('FILE-5', { startAt: 0, total: 2, histories: [
        { id: '18', created: '2028-04-13T00:00:00Z', items: [{ field: 'status', fromString: 'To do' }] },
        { id: 18, created: '2028-04-13T00:00:00Z', items: [{ field: 'status', fromString: 'To do' }] },
      ] }),
      makeIssue('FILE-6', { total: 1, histories: [{ created: '2028-02-30T00:00:00Z',
        items: [{ field: 'status', fromString: 'To do' }] }] }),
      makeIssue('FILE-7', { total: 1, histories: [{ created: '2028-04-13T00:00:00Z' }] }),
      makeIssue('FILE-8', { total: 2, histories: [] }, '2028-02-30T00:00:00Z')],
  });
  assert.match(result.losses.find(loss => loss.path === 'issues/changelog').reason, /count: 7/);
  const { startSnapshot, closeSnapshot } = result.transfer.sprints[0];
  const rows = snapshot => snapshot.cards.map(({ cardId, listId, done }) => [cardId, listId, done]);
  assert.deepEqual(rows(startSnapshot), [['FILE-1', 'To do', false]]);
  assert.deepEqual(rows(closeSnapshot), [['FILE-1', 'To do', false], ['FILE-4', 'Done', true]]);
  assert.ok(closeSnapshot.partial);
});

test('Jira snapshots prefer directly observed status for issues unchanged at the boundary', () => {
  const sprint = { id: 93, name: 'Sprint 93', state: 'closed',
    startDate: '2028-04-04T00:00:00Z', completeDate: '2028-04-12T00:00:00Z' };
  const makeIssue = (key, status, extra = {}) => ({ key, jiraHistoryUnavailable: true, fields: {
    created: '2028-04-01T00:00:00Z', updated: '2028-04-02T00:00:00Z', security: null,
    customfield_1: [sprint], status, issuetype: { id: '5' }, ...extra,
  } });
  const result = P.jiraScrumPlanning({
    names: { customfield_1: 'Sprint' },
    jiraProjectStatuses: [{ id: '4', issueTypeId: '5', name: 'Released', category: 'done' }],
    issues: [
      makeIssue('REC-1', { id: '4', name: 'In review', statusCategory: { key: 'indeterminate' } }),
      makeIssue('REC-2', { id: '7', name: 'Reopened' }, { resolution: null, resolutiondate: '2028-04-01T12:00:00Z' }),
      makeIssue('REC-3', { id: '8', name: 'Resolved' }, { resolution: { id: '1', name: 'Fixed' } }),
    ],
  });
  const record = result.transfer.sprints[0];
  for (const snapshot of [record.startSnapshot, record.closeSnapshot]) {
    assert.deepEqual(snapshot.cards.map(({ listId, done }) => [listId, done]), [
      ['In review', false], ['Reopened', false], ['Resolved', true],
    ]);
    assert.equal(snapshot.partial, true);
  }
});

test('Jira category change dates establish sprint completion when status history is absent', () => {
  const sprint = { id: 94, name: 'Sprint 94', state: 'closed',
    startDate: '2028-04-04T00:00:00Z', completeDate: '2028-04-12T00:00:00Z' };
  const makeIssue = (key, when, statusCategory, extra = {}) => ({ key, fields: {
    created: '2028-04-01T00:00:00Z', statuscategorychangedate: when, security: null,
    customfield_1: [sprint], status: { name: statusCategory, statusCategory: { key: statusCategory } }, ...extra,
  } });
  const plan = P.jiraScrumPlanning({ names: { customfield_1: 'Sprint' }, issues: [
    makeIssue('DATE-1', '2028-04-08T00:00:00.000+0000', 'done'),
    makeIssue('DATE-2', '2028-04-02T00:00:00Z', 'indeterminate', { resolutiondate: '2028-04-03T00:00:00Z' }),
    makeIssue('DATE-3', '2028-04-13T00:00:00Z', 'done'),
    makeIssue('DATE-4', '2028-04-02T00:00:00Z', 'done', { security: { id: '9' } }),
    makeIssue('DATE-5', '2028-04-08', 'done'),
    makeIssue('DATE-6', '2028-04-08T00:00:00', 'done'),
    makeIssue('DATE-7', '2028-04-11T21:00:00-0400', 'done'),
    makeIssue('DATE-8', '2028-04-11T21:00:00+0400', 'done'),
  ] });
  const { startSnapshot, closeSnapshot } = plan.transfer.sprints[0];
  const done = snapshot => snapshot.cards.filter(card => card.done).map(card => card.cardId);
  assert.deepEqual(done(startSnapshot), []);
  assert.deepEqual(done(closeSnapshot), ['DATE-1', 'DATE-8']);
});

test('Jira sprint history uses category dates when the historical status has no catalog entry', () => {
  const sprint = { id: 94, name: 'Sprint 94', state: 'closed',
    startDate: '2028-04-04T00:00:00Z', completeDate: '2028-04-12T00:00:00Z' };
  const makeIssue = (key, categoryChanged, security = null) => ({ key, fields: {
    created: '2028-04-01T00:00:00Z', statuscategorychangedate: categoryChanged, security,
    customfield_1: [sprint], status: { id: '5', name: 'Released', statusCategory: { key: 'done' } },
  }, changelog: { histories: [{ created: '2028-04-13T00:00:00Z',
    items: [{ field: 'status', from: '4', fromString: 'Former status', to: '5' }],
  }] } });
  const result = P.jiraScrumPlanning({ names: { customfield_1: 'Sprint' }, issues: [
    makeIssue('DATE-1', '2028-04-08T00:00:00Z'),
    makeIssue('DATE-2', '2028-04-13T00:00:00Z'),
    makeIssue('DATE-3', '2028-04-08T00:00:00Z', { id: '9' }),
  ] });
  const { startSnapshot, closeSnapshot } = result.transfer.sprints[0];
  const done = snapshot => snapshot.cards.filter(card => card.done).map(card => card.cardId);
  assert.deepEqual(done(startSnapshot), []);
  assert.deepEqual(done(closeSnapshot), ['DATE-1']);
});

test('Jira sprint history prefers timestamped issue categories to current project status mappings', () => {
  const sprint = { id: 94, name: 'Sprint 94', state: 'closed',
    startDate: '2028-04-04T00:00:00Z', completeDate: '2028-04-12T00:00:00Z' };
  const makeIssue = (key, changed) => ({ key, fields: {
    security: null, created: '2028-04-01T00:00:00Z', statuscategorychangedate: changed,
    customfield_1: [sprint], status: { id: '5', name: 'Today', statusCategory: { key: 'indeterminate' } },
  }, changelog: { histories: [{ created: '2028-04-13T00:00:00Z',
    items: [{ field: 'status', from: '4', fromString: 'Former status', to: '5' }],
  }] } });
  const result = P.jiraScrumPlanning({ names: { customfield_1: 'Sprint' },
    jiraProjectStatuses: [{ id: '4', name: 'Former status', category: 'done' }],
    issues: [makeIssue('DEMO-1', '2028-04-08T00:00:00Z'), makeIssue('DEMO-2', '2028-04-13T00:00:00Z')],
  });
  const { closeSnapshot } = result.transfer.sprints[0];
  assert.deepEqual(closeSnapshot.cards.map(({ cardId, done }) => [cardId, done]),
    [['DEMO-1', false], ['DEMO-2', true]]);
});

test('Jira project status catalog maps historical IDs to existing lists', () => {
  const sprint = { id: 95, name: 'Sprint 95', state: 'closed',
    startDate: '2028-04-04T00:00:00Z', completeDate: '2028-04-12T00:00:00Z' };
  const makeIssue = (key, from) => ({ key, fields: {
    customfield_1: [sprint], status: { id: '2', name: 'Doing', statusCategory: { key: 'indeterminate' } },
  }, changelog: { histories: [{ created: '2028-04-13T00:00:00Z', items: [{ field: 'status', from }] }] } });
  const plan = P.jiraScrumPlanning({ names: { customfield_1: 'Sprint' },
    jiraProjectStatuses: [{ id: '4', name: 'Released', category: 'done' },
      { id: '6', name: 'Legacy', category: 'done' }, { id: '6', name: 'Released', category: 'done' }],
    issues: [makeIssue('CAT-1', '4'), makeIssue('CAT-2', '6'),
      { key: 'CAT-3', fields: { status: { name: 'Released' } } },
      { key: 'CAT-4', fields: { status: { name: 'Legacy' } } }],
  });
  const cards = plan.transfer.sprints[0].closeSnapshot.cards;
  assert.deepEqual(cards.map(({ listId, done }) => [listId, done]), [['Released', true], ['Doing', true]]);
});

test('Jira sprint history resolves status evidence for the issue type at the boundary', () => {
  const sprint = { id: 95, name: 'Sprint 95', state: 'closed',
    startDate: '2028-04-04T00:00:00Z', completeDate: '2028-04-12T00:00:00Z' };
  const makeIssue = (key, from) => ({ key, fields: {
    customfield_1: [sprint], issuetype: { id: '5', name: 'Task' },
    status: { id: '2', name: 'Doing', statusCategory: { key: 'indeterminate' } },
  }, changelog: { histories: [{ created: '2028-04-13T00:00:00Z', items: [
    { field: 'status', from: '4' }, { field: 'Issue Type', from, to: '5' },
  ] }] } });
  const result = P.jiraScrumPlanning({ names: { customfield_1: 'Sprint' },
    jiraProjectStatuses: [{ id: '4', issueTypeId: '4', category: 'done', name: 'Released' },
      { id: '4', issueTypeId: '5', category: 'indeterminate', name: 'Testing' }],
    issues: [makeIssue('TYPE-1', '4'), makeIssue('TYPE-2', undefined),
      { key: 'TYPE-4', fields: { status: { name: 'Testing' } } }],
  });
  const cards = result.transfer.sprints[0].closeSnapshot.cards;
  assert.deepEqual(cards.map(({ cardId, listId, done }) => [cardId, listId, done]),
    [['TYPE-1', 'Released', true], ['TYPE-2', 'Doing', false]]);
  assert.deepEqual(result.historicalListNames, ['Released']);
  assert.deepEqual(result.reconstructedHistoricalListNames, ['Released']);
});

test('Jira sprint history resolves name-only issue types when the catalogs agree', () => {
  const sprint = { id: 95, name: 'Sprint 95', state: 'closed',
    startDate: '2028-04-04T00:00:00Z', completeDate: '2028-04-12T00:00:00Z' };
  const makeIssue = (key, fromString, from) => ({ key, fields: {
    customfield_1: [sprint], issuetype: { id: '5', name: 'Task' }, status: { id: '2', name: 'Doing' },
  }, changelog: { histories: [{ created: '2028-04-13T00:00:00Z', items: [
    { field: 'status', from: '4' }, { field: 'Issue Type', from, fromString, to: '5' },
  ] }] } });
  const result = P.jiraScrumPlanning({
    names: { customfield_1: 'Sprint' },
    board: { projectIdentity: { key: 'TYPE', issueTypes: [
      { id: '4', name: 'Bug' }, { id: '6', name: 'Task' },
    ] } },
    jiraProjectStatuses: [
      { id: '4', issueTypeId: '4', category: 'done', name: 'Released' },
      { id: '4', issueTypeId: '5', issueTypeName: 'Task', category: 'indeterminate', name: 'Testing' },
      { id: '4', issueTypeId: '7', issueTypeName: 'Incident', category: 'done', name: 'Resolved' },
    ],
    issues: [makeIssue('TYPE-1', 'Bug'), makeIssue('TYPE-2', 'Task'),
      makeIssue('TYPE-3', 'Bug', '5'), makeIssue('TYPE-4', 'Incident', null)],
  });
  const cards = result.transfer.sprints[0].closeSnapshot.cards;
  assert.deepEqual(cards.map(({ listId, done }) => [listId, done]),
    [['Released', true], ['Doing', false], ['Testing', false], ['Resolved', true]]);
});

test('Jira sprint snapshots keep a changelog status name when the status ID is unavailable in the catalog', () => {
  const sprint = { id: 95, name: 'Sprint 95', state: 'closed',
    startDate: '2028-04-04T00:00:00Z', completeDate: '2028-04-12T00:00:00Z' };
  const makeIssue = (key, fromString) => ({ key, fields: {
    customfield_1: [sprint], status: { id: '2', name: 'Doing', statusCategory: { key: 'indeterminate' } },
  }, changelog: { histories: [{ created: '2028-04-13T00:00:00Z', items: [{ field: 'status', from: '4', fromString }] }] } });
  const result = P.jiraScrumPlanning({ names: { customfield_1: 'Sprint' },
    issues: [makeIssue('NAME-1', 'Original status'), makeIssue('NAME-2', 'x'.repeat(201))],
  });
  const cards = result.transfer.sprints[0].closeSnapshot.cards;
  assert.deepEqual(cards.map(({ listId, done }) => [listId, done]), [['Original status', false], ['Doing', false]]);
  assert.deepEqual(result.reconstructedHistoricalListNames, ['Original status']);
});

test('Jira recovers omitted fields from the latest destination before a sprint boundary', () => {
  const issue = { changelog: { histories: [
    { created: '2028-04-04T00:00:00Z', items: [{ field: 'resolution', from: 'Fixed', to: null }] },
    { created: '2028-04-02T00:00:00Z', items: [
      { fieldId: 'status', to: '18', toString: 'Released' },
      { fieldId: 'customfield_10', toString: '3.5' },
      { field: 'resolution', to: 'Fixed' },
    ] },
  ] } };
  const at = new Date('2028-04-05T00:00:00Z');
  assert.equal(P.jiraValueAt(issue, 'status', at, undefined, undefined, 'status').name, 'Released');
  assert.equal(P.jiraValueAt(issue, 'customfield_10', at).name, '3.5');
  assert.equal(P.jiraValueAt(issue, 'resolution', at).id, null);
  assert.equal(P.jiraValueAt(issue, 'resolution', new Date('2028-04-03T00:00:00Z')).id, 'Fixed');
  assert.equal(P.jiraValueAt(issue, 'customfield_10', at, { name: null }).name, null);
});

test('Jira reconstructs a missing previous value without overriding an explicit clear', () => {
  const at = new Date('2028-04-04T00:00:00Z');
  const issue = from => ({ changelog: { histories: [
    { created: '2028-04-06T00:00:00Z', items: [{ fieldId: 'customfield_10', from, to: '8' }] },
    { created: '2028-04-02T00:00:00Z', items: [{ fieldId: 'customfield_10', to: '3.5' }] },
  ] } });
  assert.equal(P.jiraValueAt(issue(undefined), 'customfield_10', at, { name: 8 }).id, '3.5');
  assert.equal(P.jiraValueAt(issue(null), 'customfield_10', at, { name: 8 }).id, null);
  const gap = issue(undefined);
  gap.changelog.histories.pop();
  assert.equal(P.jiraValueAt(gap, 'customfield_10', at, { name: 8 }), undefined);
});

test('Jira snapshots do not substitute current estimates or membership across an unresolved change', () => {
  const sprint = { id: 96, name: 'Sprint with gaps', state: 'closed',
    startDate: '2028-04-04T00:00:00Z', completeDate: '2028-04-12T00:00:00Z' };
  const makeIssue = (key, item) => ({ key, fields: {
    customfield_1: [sprint], customfield_10: 8, status: { name: 'Doing' },
  }, changelog: { histories: [{ created: '2028-04-06T00:00:00Z', items: [item] }] } });
  const plan = P.jiraScrumPlanning({ names: { customfield_1: 'Sprint' }, issues: [
    makeIssue('GAP-1', { fieldId: 'customfield_10', to: '8' }),
    makeIssue('GAP-2', { field: 'Sprint', to: '96' }),
  ] }, { estimate: { sourceId: 'jira-estimate', unit: 'points', mapping: { estimateFieldId: 'customfield_10' } } });
  const { startSnapshot, closeSnapshot } = plan.transfer.sprints[0];
  const rows = snapshot => snapshot.cards.map(({ cardId, estimate }) => [cardId, estimate]);
  assert.deepEqual(rows(startSnapshot), [['GAP-1', null]]);
  assert.deepEqual(rows(closeSnapshot), [['GAP-1', 8], ['GAP-2', 8]]);
});

test('Jira imports active sprints with evidenced partial commitments', () => {
  const sprint = { id: 97, name: 'Active sprint', state: 'active',
    startDate: '2028-04-04T00:00:00Z', activatedDate: '2028-04-05T00:00:00Z' };
  const makeIssue = (key, joined) => ({ key, fields: { security: null,
    customfield_1: [sprint], status: { name: 'Doing' },
  }, changelog: { histories: [{ created: joined, items: [{ field: 'sprint', from: '', to: '97' }] }] } });
  const doc = { names: { customfield_1: 'Sprint' }, issues: [
    makeIssue('ACT-1', '2028-04-04T12:00:00Z'), makeIssue('ACT-2', '2028-04-06T00:00:00Z'),
  ] };
  const { transfer } = P.jiraScrumPlanning(doc);
  const imported = transfer.sprints[0];
  assert.equal(imported.state, 'active');
  assert.equal(imported.startedAt.toISOString(), '2028-04-05T00:00:00.000Z');
  assert.equal(imported.startSnapshot.partial, true);
  assert.deepEqual(imported.startSnapshot.cards.map(card => card.cardId), ['ACT-1']);
  const exported = {
    ...imported.startSnapshot, partial: false, missingEstimates: 0, totalEstimate: 3,
    cards: [{ cardId: 'ACT-1', listId: 'Doing', estimate: 3, done: false, archived: false }],
  };
  doc.wekanSprintSnapshots = [{ id: '97', startSnapshot: exported }];
  const restored = P.jiraScrumPlanning(doc);
  assert.deepEqual(restored.transfer.sprints[0].startSnapshot, exported);
  assert.ok(!restored.losses.some(loss => loss.path === 'sprint/97'));
  assert.doesNotThrow(() => normalizeScrumTransfer(restored.transfer));
  doc.wekanSprintSnapshots[0].startSnapshot = { ...exported, at: sprint.startDate };
  const mismatched = P.jiraScrumPlanning(doc);
  assert.deepEqual(mismatched.transfer.sprints[0].startSnapshot, imported.startSnapshot);
  assert.ok(mismatched.losses.some(loss => loss.path === 'sprint/97'));
  assert.ok(transfer.cards.every(card => card.scrum.sprintId === imported._id && !card.scrum.pastSprintIds));
  assert.doesNotThrow(() => normalizeScrumTransfer(transfer));
});

test('Jira combines sprint references and converts stale open references to past membership', () => {
  const active = { id: 98, name: 'Repeated sprint', state: 'active', startDate: '2028-04-04T00:00:00Z' };
  const closed = { id: 98, name: 'Repeated sprint', state: 'closed', completeDate: '2028-04-12T00:00:00Z' };
  for (const refs of [[active, closed], [closed, active]]) {
    const { transfer } = P.jiraScrumPlanning({ names: { customfield_1: 'Sprint' }, issues: refs.map((sprint, i) => ({
      key: 'REP-' + i, fields: { customfield_1: [sprint], status: { name: 'Doing' } },
    })) });
    assert.equal(transfer.sprints.length, 1);
    const sprint = transfer.sprints[0];
    assert.equal(sprint.state, 'closed');
    assert.equal(sprint.startedAt.toISOString(), '2028-04-04T00:00:00.000Z');
    assert.equal(sprint.completedAt.toISOString(), '2028-04-12T00:00:00.000Z');
    for (const card of transfer.cards) assert.deepEqual(card.scrum, { pastSprintIds: [sprint._id] });
    assert.doesNotThrow(() => normalizeScrumTransfer(transfer));
  }
});

test('Jira past sprint lists do not mask historical membership when current Sprint is omitted', () => {
  const active = { id: 97, name: 'Active sprint', state: 'active', startDate: '2028-04-05T00:00:00Z' };
  const closed = { id: 96, name: 'Previous sprint', state: 'closed',
    startDate: '2028-03-01T10:00:00Z', completeDate: '2028-03-10T10:00:00Z' };
  const issue = (key, joined, left) => ({
    key, fields: { security: null, closedSprints: [closed], status: { name: 'Doing' } },
    changelog: { histories: [
      { created: joined, items: [{ field: 'Sprint', from: '96', to: '96,97' }] },
      ...(left ? [{ created: left, items: [{ field: 'Sprint', from: '96,97', to: '96' }] }] : []),
    ] },
  });
  const result = P.jiraScrumPlanning({
    jiraProjectSprints: [active, closed],
    issues: [
      issue('SPLIT-1', '2028-04-04T00:00:00Z'),
      issue('SPLIT-2', '2028-04-06T00:00:00Z'),
      issue('SPLIT-3', '2028-04-03T00:00:00Z', '2028-04-04T00:00:00Z'),
      { key: 'SPLIT-4', fields: { security: null, closedSprints: [closed] }, changelog: { histories: [] } },
    ],
  });
  const started = result.transfer.sprints.find(sprint => sprint.state === 'active');
  assert.equal(started.startSnapshot.partial, true);
  assert.deepEqual(started.startSnapshot.cards.map(card => card.cardId), ['SPLIT-1']);
  const previous = result.transfer.sprints.find(sprint => sprint.state === 'closed');
  assert.deepEqual(previous.closeSnapshot.cards.map(card => card.cardId), ['SPLIT-1', 'SPLIT-2', 'SPLIT-3', 'SPLIT-4']);
});

test('Jira Data Center audit events recover missing sprint boundaries without overriding source dates', () => {
  const start = Date.parse('2028-04-04T00:00:00Z');
  const end = Date.parse('2028-04-08T00:00:00Z');
  const makeSprint = (id, fields) => ({ id, name: 'Sprint ' + id, state: 'closed', ...fields });
  const doc = {
    jiraProjectSprints: [
      makeSprint(1), makeSprint(2, { activatedDate: new Date(start + 1).toISOString() }),
      makeSprint(3), makeSprint(4), makeSprint(5, { completeDate: new Date(start - 1).toISOString() }),
      makeSprint(6, { state: 'future' }), makeSprint(7), makeSprint(8),
    ],
    jiraSprintAuditEvents: [
      { sprintId: 1, operation: 'OPEN', time: start },
      { sprintId: '1', operation: 'OPEN', time: start },
      { sprintId: 1, operation: 'CLOSE', time: end },
      { sprintId: 2, operation: 'OPEN', time: start },
      { sprintId: 2, operation: 'CLOSE', time: end },
      { sprintId: 3, operation: 'OPEN', time: start },
      { sprintId: 3, operation: 'OPEN', time: start + 1 },
      { sprintId: 3, operation: 'CLOSE', time: end },
      { sprintId: 4, operation: 'OPEN', time: end },
      { sprintId: 4, operation: 'CLOSE', time: start },
      { sprintId: 5, operation: 'OPEN', time: start },
      { sprintId: 6, operation: 'OPEN', time: start },
      { sprintId: 7, operation: 'OPEN', time: 'invalid' },
      { CATEGORY: 'SprintOpenClose', ENTITY_CLASS: 'SPRINT', ENTITY_ID: 8, DATA: '{"operation":"OPEN"}', TIME: String(start) },
      { CATEGORY: 'SprintOpenClose', ENTITY_CLASS: 'SPRINT', ENTITY_ID: '8', DATA: { operation: 'CLOSE' }, TIME: end },
      { CATEGORY: 'Other', ENTITY_CLASS: 'SPRINT', ENTITY_ID: 8, DATA: { operation: 'OPEN' }, TIME: start + 1 },
      { CATEGORY: 'SprintOpenClose', ENTITY_CLASS: 'OTHER', ENTITY_ID: 8, DATA: { operation: 'OPEN' }, TIME: start + 1 },
      { CATEGORY: 'SprintOpenClose', ENTITY_CLASS: 'SPRINT', ENTITY_ID: 8, DATA: '{invalid', TIME: start + 1 },
      { sprintId: 99, operation: 'OPEN', time: start },
    ],
    issues: [{ key: 'AUDIT-1', fields: { security: null, customfield_1: ['1'], status: { name: 'Doing' } },
      changelog: { histories: [{ created: new Date(start + 1000).toISOString(), items: [{ field: 'Sprint', from: '', to: '1' }] }] } }],
    names: { customfield_1: 'Sprint' },
  };
  const { transfer } = P.jiraScrumPlanning(doc);
  const rows = new Map(transfer.sprints.map(row => [row.provenance.recordId, row]));
  assert.equal(+rows.get('1').startedAt, start);
  assert.equal(+rows.get('1').completedAt, end);
  assert.deepEqual(rows.get('1').startSnapshot.cards, []);
  assert.equal(rows.get('1').closeSnapshot.cards[0].cardId, 'AUDIT-1');
  assert.equal(rows.get('1').closeSnapshot.partial, true);
  assert.equal(+rows.get('2').startedAt, start + 1);
  assert.equal(+rows.get('2').completedAt, end);
  assert.equal(+rows.get('8').startedAt, start);
  assert.equal(+rows.get('8').completedAt, end);
  for (const id of ['3', '4', '5', '6', '7']) assert.equal(rows.get(id).startedAt, undefined, id);
  assert.equal(+rows.get('5').completedAt, start - 1);
  assert.equal(rows.get('6').state, 'planned');
  assert.equal(rows.has('99'), false);
  assert.equal(P.jiraScrumPlanning(doc, { includeProjectPlanning: false }).transfer, null);
});

test('Jira Data Lake history fills sprint membership and status gaps for unrestricted imported issues', () => {
  const sprint = { id: 98, name: 'Cloud sprint', state: 'closed',
    activatedDate: '2028-04-04T00:00:00Z', completeDate: '2028-04-09T00:00:00Z' };
  const membership = (issueKey, action, day) => ({ issueKey, sprintId: 98, action, at: '2028-04-0' + day + 'T00:00:00Z' });
  const issue = (key, security = null) => ({ key, jiraHistoryUnavailable: true, fields: {
    security, status: { name: 'Current' },
  } });
  const doc = { jiraProjectSprints: [sprint], issues: [
    issue('DATA-1'), issue('DATA-2'), issue('DATA-3'), issue('DATA-4', { id: 'secret' }),
    { key: 'DATA-5', fields: { security: null, status: { id: '1', name: 'Doing', statusCategory: { key: 'indeterminate' } } } },
  ], jiraDataLakeSprintHistory: {
    membership: [
      membership('DATA-1', 'added', 3), membership('DATA-1', 'removed', 7),
      membership('DATA-2', 'added', 5), membership('DATA-3', 'added', 3), membership('DATA-3', 'removed', 3),
      membership('DATA-4', 'added', 3), membership('DATA-5', 'added', 3), membership('FOREIGN-1', 'added', 3),
    ],
    statuses: [
      { issueKey: 'DATA-1', start: '2028-04-02T00:00:00Z', end: '2028-04-05T00:00:00Z', name: 'Review', category: 'In progress' },
      { issueKey: 'DATA-2', start: '2028-04-05T00:00:00Z', end: null, name: 'Released', category: 'Done' },
      { issueKey: 'DATA-5', start: '2028-04-01T00:00:00Z', end: null, name: 'Released', category: 'Done' },
      { issueKey: 'DATA-5', start: '2028-04-02T00:00:00Z', end: null, name: 'Review', category: 'In progress' },
    ],
  } };
  const { startSnapshot, closeSnapshot } = P.jiraScrumPlanning(doc).transfer.sprints[0];
  const rows = snapshot => snapshot.cards.map(({ cardId, listId, done }) => [cardId, listId, done]);
  assert.deepEqual(rows(startSnapshot), [['DATA-1', 'Review', false], ['DATA-5', 'Doing', false]]);
  assert.deepEqual(rows(closeSnapshot), [['DATA-2', 'Released', true], ['DATA-5', 'Doing', false]]);
  assert.equal(startSnapshot.partial, true);
  assert.equal(closeSnapshot.partial, true);
  assert.equal(P.jiraScrumPlanning(doc, { includeProjectPlanning: false }).transfer, null);
});

test('Jira uses the supplied rightmost board column at the matching sprint boundary', () => {
  const started = '2028-04-04T00:00:00Z';
  const completed = '2028-04-09T00:00:00Z';
  const statusStart = '2028-04-03T00:00:00Z';
  const sprint = { id: 21, name: 'Board columns', state: 'closed', activatedDate: started, completeDate: completed };
  const doc = { jiraProjectSprints: [sprint], issues: [
    { key: 'COLUMN-1', jiraHistoryUnavailable: true, fields: { security: null, status: { name: 'Current' } } },
    { key: 'COLUMN-2', fields: { security: null, sprint, status: { id: '18', name: 'Done', statusCategory: { key: 'done' } } },
      changelog: { histories: [] } },
    { key: 'COLUMN-3', fields: { security: null, sprint, status: { id: '42', name: 'Other done', statusCategory: { key: 'done' } } },
      changelog: { histories: [] } },
  ], jiraDataLakeSprintHistory: {
    membership: [{ issueKey: 'COLUMN-1', sprintId: 21, action: 'added', at: statusStart }],
    statuses: [{ issueKey: 'COLUMN-1', start: statusStart, end: null, name: 'Review', category: 'In progress', statusId: 19 }],
  }, jiraSprintBoardColumns: [
    { sprintId: 21, at: started, columns: [['18'], [19], []] },
    { sprintId: 21, at: '2028-04-08T00:00:00Z', columns: [['18'], ['19']] },
  ] };
  const checks = () => {
    const { startSnapshot, closeSnapshot } = P.jiraScrumPlanning(doc).transfer.sprints[0];
    const done = snapshot => Object.fromEntries(snapshot.cards.map(row => [row.cardId, row.done]));
    return [done(startSnapshot), done(closeSnapshot)];
  };
  const categories = { 'COLUMN-1': false, 'COLUMN-2': true, 'COLUMN-3': true };
  assert.deepEqual(checks(), [{ 'COLUMN-1': false, 'COLUMN-2': false, 'COLUMN-3': true }, categories]);
  doc.jiraSprintBoardColumns[0].columns.pop();
  assert.deepEqual(checks(), [{ 'COLUMN-1': true, 'COLUMN-2': false, 'COLUMN-3': true }, categories]);
  const status = doc.jiraDataLakeSprintHistory.statuses[0];
  doc.jiraDataLakeSprintHistory.statuses.unshift({ ...status, statusId: undefined });
  assert.deepEqual(checks(), [{ 'COLUMN-1': true, 'COLUMN-2': false, 'COLUMN-3': true }, categories]);
  doc.jiraDataLakeSprintHistory.statuses.push({ ...status, statusId: 18 });
  assert.deepEqual(checks(), [{ 'COLUMN-1': false, 'COLUMN-2': false, 'COLUMN-3': true }, categories]);
  doc.jiraDataLakeSprintHistory.statuses.pop();
  doc.jiraSprintBoardColumns.push({ sprintId: '21', at: '2028-04-04T02:00:00+02:00', columns: [[18], ['19']] });
  assert.deepEqual(checks(), [{ 'COLUMN-1': true, 'COLUMN-2': false, 'COLUMN-3': true }, categories]);
  doc.jiraSprintBoardColumns.push({ sprintId: 21, at: started, columns: [['19'], ['18']] });
  assert.deepEqual(checks(), [categories, categories]);
  doc.jiraSprintBoardColumns.push({ sprintId: 21, at: started, columns: [['18'], ['19']] });
  assert.deepEqual(checks(), [categories, categories]);
  doc.jiraSprintBoardColumns = [{ sprintId: 21, at: started, columns: [[19], [19, '18']] }];
  assert.deepEqual(checks(), [categories, categories]);
});

test('Jira Cloud Data Lake dates supply actual boundaries without overriding Jira sprint dates', () => {
  const opened = '2028-04-04T00:00:00.000Z';
  const closed = '2028-04-09T00:00:00.000Z';
  const equivalent = '2028-04-04T02:00:00.000+02:00';
  const makeSprint = (id, fields) => ({ id, name: 'Cloud sprint ' + id, state: 'closed', ...fields });
  const doc = { jiraProjectSprints: [
    makeSprint(1), makeSprint(2, { activatedDate: equivalent }), makeSprint(3), makeSprint(4), makeSprint(5),
    makeSprint(6), makeSprint(7),
  ], issues: [], jiraDataLakeSprintHistory: { sprints: [
    { sprintId: 1, activatedAt: opened, completedAt: closed },
    { sprintId: '1', activatedAt: equivalent },
    { sprintId: 2, activatedAt: '2028-04-05T00:00:00.000Z', completedAt: closed },
    { sprintId: 3, activatedAt: opened, completedAt: closed },
    { sprintId: 4, activatedAt: '2028-04-04T00:00:00', completedAt: closed },
    { sprintId: 5, activatedAt: closed, completedAt: opened },
    { sprintId: 6, activatedAt: '2028-02-30T00:00:00Z', completedAt: closed },
    { sprintId: 7, activatedAt: '2028-04-04T24:00:00Z', completedAt: closed },
    { sprintId: 99, activatedAt: opened, completedAt: closed },
  ] }, jiraSprintAuditEvents: [{ sprintId: 3, operation: 'OPEN', time: Date.parse(opened) + 1 }] };
  const rows = new Map(P.jiraScrumPlanning(doc).transfer.sprints.map(row => [row.provenance.recordId, row]));
  for (const id of ['1', '2']) {
    assert.equal(rows.get(id).startedAt.toISOString(), opened);
    assert.equal(rows.get(id).completedAt.toISOString(), closed);
    assert.equal(rows.get(id).startSnapshot.partial, true);
    assert.equal(rows.get(id).closeSnapshot.partial, true);
  }
  for (const id of ['3', '4', '5', '6', '7']) assert.equal(rows.get(id).startedAt, undefined, id);
  assert.equal(rows.get('3').completedAt, undefined);
  assert.equal(rows.get('4').completedAt.toISOString(), closed);
  assert.equal(rows.get('5').completedAt, undefined);
  assert.equal(rows.has('99'), false);
  assert.equal(P.jiraScrumPlanning(doc, { includeProjectPlanning: false }).transfer, null);
});

test('Jira Cloud imports raw sprint dates only from the selected Data Lake workspace', () => {
  const opened = '2028-04-04T00:00:00.000Z';
  const closed = '2028-04-09T00:00:00.000Z';
  const data = {
    issues: [],
    jiraProjectSprints: [21, 22].map(id => ({ id, name: 'Sprint ' + id, state: 'closed' })),
    jiraDataLakeSprintHistory: {
      workspaceId: 'original-workspace',
      sprints: [
        { workspace_id: 'original-workspace', sprint_id: 'another-id', sprint_ref: '21',
          activated_at: opened, completed_at: closed },
        { workspace_id: 'other-workspace', sprint_ref: 21, completed_at: '2028-04-10T00:00:00Z' },
        { workspace_id: 'original-workspace', sprint_id: '22', activated_at: opened, completed_at: closed },
      ],
    },
  };
  const [first, second] = P.jiraScrumPlanning(data).transfer.sprints;
  assert.equal(first.startedAt.toISOString(), opened);
  assert.equal(first.completedAt.toISOString(), closed);
  assert.equal(second.startedAt, undefined);
  delete data.jiraDataLakeSprintHistory.workspaceId;
  assert.equal(P.jiraScrumPlanning(data).transfer.sprints[0].startedAt, undefined);
});

test('Jira uses workspace-scoped sprint membership and status history joined by REST references', () => {
  const item = (id, key, security = null) => ({
    id, key, jiraHistoryUnavailable: true, fields: { security, status: { name: 'Current' } },
  });
  const row = (issue_ref, action, day) => ({
    issue_ref, sprint_ref: '21', action, workspace_id: 'site-a',
    action_at: '2028-04-0' + day + 'T00:00:00Z',
  });
  const data = {
    issues: [item('101', 'JIRA-1'), item('102', 'JIRA-2'), item('103', 'JIRA-3', { id: 'secret' }),
      item('104', 'JIRA-4'), item('104', 'JIRA-5')],
    jiraProjectSprints: [{ id: 21, name: 'Sprint', state: 'closed',
      activatedDate: '2028-04-04T00:00:00Z', completeDate: '2028-04-09T00:00:00Z' }],
    jiraSprintBoardColumns: [{ sprintId: 21, at: '2028-04-04T00:00:00Z', columns: [[7], [8]] }],
    jiraDataLakeSprintHistory: {
      workspaceId: 'site-a',
      membership: [row('101', 'added', 3), row('101', 'removed', 7), row('102', 'added', 5),
        { ...row('101', 'removed', 3), workspace_id: 'site-b' },
        row('103', 'added', 3), row('104', 'added', 3)],
      statuses: [
        { issue_ref: '101', workspace_id: 'site-a', started_at: '2028-04-03T00:00:00Z',
          ended_at: '2028-04-07T00:00:00Z', status: 'Review', status_category: 'In progress',
          status_ref: '8', status_id: '7' },
        { issue_ref: '101', workspace_id: 'site-b', started_at: '2028-04-03T00:00:00Z',
          ended_at: null, status: 'Foreign', status_category: 'Done' },
        { issue_ref: '102', workspace_id: 'site-a', started_at: '2028-04-05T00:00:00Z',
          ended_at: null, status: 'Shipped', status_category: 'Done' },
      ],
    },
  };
  const [sprint] = P.jiraScrumPlanning(data).transfer.sprints;
  assert.deepEqual(sprint.startSnapshot.cards.map(card => card.cardId), ['JIRA-1']);
  assert.deepEqual(sprint.closeSnapshot.cards.map(card => card.cardId), ['JIRA-2']);
  assert.deepEqual(sprint.startSnapshot.cards.map(({ listId, done }) => [listId, done]), [['Review', true]]);
  assert.deepEqual(sprint.closeSnapshot.cards.map(({ listId, done }) => [listId, done]), [['Shipped', true]]);
  delete data.jiraDataLakeSprintHistory.workspaceId;
  assert.deepEqual(P.jiraScrumPlanning(data).transfer.sprints[0].startSnapshot?.cards ?? [], []);
});

test('Jira Data Lake estimate intervals use the mapped field and preserve zero and explicit clears', () => {
  const started = '2028-04-04T00:00:00Z';
  const completed = '2028-04-09T00:00:00Z';
  const earlier = '2028-04-03T00:00:00Z';
  const changed = '2028-04-06T00:00:00Z';
  const fieldId = 'customfield_10';
  const sprint = { id: 21, name: 'Estimates', state: 'closed', activatedDate: started, completeDate: completed };
  const makeIssue = (key, security = null) => ({ key, fields: {
    security, sprint, [fieldId]: 7, status: { name: 'Doing' },
  }, changelog: { histories: [] } });
  const interval = (issueKey, value, start = earlier, end = null) => ({ issueKey, fieldId, value, start, end });
  const doc = { jiraProjectSprints: [sprint], issues: [
    makeIssue('EST-1'), makeIssue('EST-2'), makeIssue('EST-3'), makeIssue('EST-4', { id: 'secret' }),
    { key: 'EST-5', jiraHistoryUnavailable: true, fields: { security: null, [fieldId]: 17 } },
  ], jiraDataLakeSprintHistory: {
    membership: [{ issueKey: 'EST-5', sprintId: 21, action: 'added', at: earlier }],
    estimates: [interval('EST-1', 0, earlier, changed), interval('EST-1', 3.5, changed),
      interval('EST-2', null), { ...interval('EST-2', 12), fieldId: 'customfield_11' },
      interval('EST-3', 1), interval('EST-3', 2), interval('EST-4', 9), interval('EST-5', 2, earlier, changed),
      interval('EST-5', -3, changed)],
  } };
  const estimate = { sourceId: 'jira-estimate', unit: 'points', mapping: { estimateFieldId: fieldId } };
  const { startSnapshot, closeSnapshot } = P.jiraScrumPlanning(doc, { estimate }).transfer.sprints[0];
  const values = snapshot => Object.fromEntries(snapshot.cards.map(row => [row.cardId, row.estimate]));
  assert.deepEqual(values(startSnapshot), { 'EST-1': 0, 'EST-2': null, 'EST-3': 7, 'EST-4': 7, 'EST-5': 2 });
  assert.deepEqual(values(closeSnapshot), { 'EST-1': 3.5, 'EST-2': null, 'EST-3': 7, 'EST-4': 7, 'EST-5': null });
  assert.equal(startSnapshot.totalEstimate, 16);
  assert.equal(closeSnapshot.totalEstimate, 17.5);
  assert.equal(closeSnapshot.missingEstimates, 2);
});

test('Jira Data Lake field history imports SQL estimates for the selected workspace and REST field', () => {
  const fieldId = 'customfield_10';
  const sprint = { id: 21, name: 'SQL estimates', state: 'closed',
    activatedDate: '2028-04-04T00:00:00Z', completeDate: '2028-04-09T00:00:00Z' };
  const changedAt = '2028-04-06T00:00:00Z';
  const start = { issue_ref: '101', field_ref: fieldId, workspace_id: 'site-a',
    started_at: '2028-04-03T00:00:00Z', ended_at: changedAt, value: '0' };
  const close = { ...start, started_at: changedAt, ended_at: null, value: '3.5' };
  const data = { jiraProjectSprints: [sprint], issues: [{
    id: '101', key: 'SQL-1', fields: { security: null, sprint, [fieldId]: 7 }, changelog: { histories: [] },
  }], jiraDataLakeSprintHistory: {
    workspaceId: 'site-a',
    estimates: [start, close, { ...close, value: '' },
      { ...close, workspace_id: 'site-b', value: '9' },
      { ...close, field_ref: 'customfield_11', field_id: fieldId, value: '9' }],
  } };
  const estimate = { sourceId: 'jira-estimate', unit: 'points', mapping: { estimateFieldId: fieldId } };
  const snapshots = () => P.jiraScrumPlanning(data, { estimate }).transfer.sprints[0];
  assert.equal(snapshots().startSnapshot.cards[0].estimate, 0);
  assert.equal(snapshots().closeSnapshot.cards[0].estimate, 3.5);
  close.value = null;
  assert.equal(snapshots().closeSnapshot.cards[0].estimate, null);
  delete data.jiraDataLakeSprintHistory.workspaceId;
  assert.equal(snapshots().closeSnapshot.cards[0].estimate, 7);
});

test('Jira Data Lake membership does not backdate current fields after an issue update', () => {
  const started = '2028-04-04T00:00:00Z';
  const completed = '2028-04-09T00:00:00Z';
  const earlier = '2028-04-03T00:00:00Z';
  const fieldId = 'customfield_10';
  const sprint = { id: 21, name: 'Historical fields', state: 'closed', activatedDate: started, completeDate: completed };
  const makeIssue = (key, categoryChangedAt) => ({ key, jiraHistoryUnavailable: true, fields: {
    security: null, created: earlier, updated: '2028-04-06T00:00:00Z', [fieldId]: 7,
    ...(categoryChangedAt ? { statuscategorychangedate: categoryChangedAt } : {}),
    status: { id: '18', name: 'Released', statusCategory: { key: 'done' } },
  } });
  const doc = { jiraProjectSprints: [sprint], issues: [
    makeIssue('LATE-1'), makeIssue('LATE-2', earlier),
  ], jiraDataLakeSprintHistory: {
    membership: ['LATE-1', 'LATE-2'].map(issueKey => ({ issueKey, sprintId: 21, action: 'added', at: earlier })),
  }, jiraSprintBoardColumns: [{ sprintId: 21, at: started, columns: [['18']] }] };
  const estimate = { sourceId: 'jira-estimate', unit: 'points', mapping: { estimateFieldId: fieldId } };
  const { startSnapshot, closeSnapshot } = P.jiraScrumPlanning(doc, { estimate }).transfer.sprints[0];
  const rows = snapshot => snapshot.cards.map(({ cardId, listId, estimate, done }) => [cardId, listId, estimate, done]);
  assert.deepEqual(rows(startSnapshot), [['LATE-1', 'Imported', null, false], ['LATE-2', 'Imported', null, true]]);
  assert.deepEqual(rows(closeSnapshot), [['LATE-1', 'Released', 7, true], ['LATE-2', 'Released', 7, true]]);
});

test('the offline Jira Sprint Report comparison checks membership, completion, estimates and both timestamps', () => {
  const { compareJiraSprintReport } = require('../releases/compare-jira-sprint-report.cjs');
  const start = '2028-04-04T00:00:00Z';
  const close = '2028-04-09T00:00:00Z';
  const sprint = { id: 21, name: 'Report', state: 'closed', activatedDate: start, completeDate: close };
  const doc = { schema: { customfield_10: { type: 'number' } },
    wekanScrumMapping: { estimateFieldId: 'customfield_10', estimateUnit: 'points' },
    issues: [{ key: 'REPORT-1', fields: { security: null, sprint, customfield_10: 3,
      status: { name: 'Done', statusCategory: { key: 'done' } } }, changelog: { histories: [] } }],
  };
  const issues = { 'REPORT-1': { done: true, estimate: 3 } };
  const report = { sprintId: '21', start: { at: start, issues }, close: { at: close, issues } };
  assert.deepEqual(compareJiraSprintReport(doc, report), ['start', 'close'].map(boundary => ({
    boundary, timestampMatches: true, missing: [], extra: [], different: [],
  })));
  const [before, after] = compareJiraSprintReport(doc, { ...report,
    start: { at: '2028-04-05T00:00:00Z', issues: { 'REPORT-2': { done: false } } },
    close: { at: close, issues: { 'REPORT-1': { done: true, estimate: 4 } } },
  });
  assert.deepEqual(before, { boundary: 'start', timestampMatches: false, missing: ['REPORT-2'], extra: ['REPORT-1'], different: [] });
  assert.deepEqual(after, { boundary: 'close', timestampMatches: true, missing: [], extra: [], different: ['REPORT-1'] });
});
