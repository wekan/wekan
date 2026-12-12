'use strict';
// Planning Sync (2026-10-08): a synced issue's sprint and releases as the
// card's Scrum planning (models/lib/listSyncPlanning.js), through the same
// saved steps, History and conditional writes as the other Sync fields.
// Run: node tests/listSyncPlanning.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const P = require('../models/lib/listSyncPlanning');
const { validateStep } = require('../server/lib/syncOperationJournal');
const { prepareSyncOperationMutation } = require('../server/lib/syncOperationMutation');
const { applySyncOperationStep } = require('../server/lib/syncOperationApply');
const { buildListSyncSteps } = require('../server/lib/listSyncSteps');
const { prepareSyncFieldHistory, validateSyncFieldHistory } = require('../server/lib/syncHistoryBatch');
const { syncOperationEffectId } = require('../server/lib/syncOperationApply');
const { describeSyncSourceCoverage } = require('../server/lib/listSyncSourceCoverage');
const { syncTextSelector } = require('../models/lib/listSyncTextMerge');
const { historyDocument } = require('../models/lib/scrumHistory');
const { cardReleaseIds } = require('../models/lib/scrum');

const ROOT = path.join(__dirname, '..');
const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const SPRINT = 'com.pyxis.greenhopper.jira:gh-sprint';

// --- Fixtures, in the field names the real APIs use ---------------------------
// Jira Cloud search with the Sprint field (an array of sprint objects) and
// fixVersions; `schema` as server/lib/listSyncFetch.js attaches it.
const jira = () => ({ schema: { customfield_10020: { type: 'array', items: 'json', custom: SPRINT } }, issues: [
  { key: 'PLAN-1', fields: { summary: 'Both', customfield_10020: [
    { id: 41, name: 'Sprint 41', state: 'closed', boardId: 3, startDate: '2026-09-01T08:00:00.000Z', endDate: '2026-09-14T08:00:00.000Z' },
    { id: 42, name: 'Sprint 42', state: 'active', boardId: 3, goal: 'Ship the pump', startDate: '2026-09-15T08:00:00.000Z', endDate: '2026-09-28T08:00:00.000Z' },
    { id: 43, name: 'Sprint 43', state: 'future', boardId: 3 }],
  fixVersions: [{ self: 'https://jira.example.org/rest/api/2/version/10000', id: '10000', name: 'v1.0', archived: false,
    released: true, releaseDate: '2026-09-30' }, { id: '10001', name: 'v1.1', archived: false, released: false,
    releaseDate: '2026-02-30' }] } },
  { key: 'PLAN-2', fields: { summary: 'Future only', customfield_10020: [{ id: 43, name: 'Sprint 43', state: 'future' },
    { id: 44, name: 'Sprint 44', state: 'future', startDate: 'not a date' }], fixVersions: [] } },
  { key: 'PLAN-3', fields: { summary: 'Cleared', customfield_10020: null, fixVersions: null } },
  { key: 'PLAN-4', fields: { summary: 'Absent' } },
  { key: 'PLAN-5', fields: { summary: 'Closed only', customfield_10020: [{ id: 41, name: 'Sprint 41', state: 'closed' }] } },
  { key: 'PLAN-6', fields: { summary: 'Malformed', customfield_10020: [{ name: 'no id', state: 'active' }],
    fixVersions: [{ id: '10002' }] } },
  { key: 'PLAN-7', fields: { summary: 'Legacy form', customfield_10020: [
    'com.atlassian.greenhopper.service.sprint.Sprint@1a2b[id=45,rapidViewId=1,state=ACTIVE,name=Sprint 45,startDate=2026-10-01T08:00:00.000Z,endDate=<null>,goal=<null>]'] } },
] });
// GitLab Issues API v4: `iteration` (1 upcoming, 2 current, 3 closed) and `milestone`.
const gitlab = () => [
  { iid: 7, title: 'Pump', state: 'opened',
    iteration: { id: 501, iid: 5, sequence: 5, group_id: 9, title: null, description: null, state: 2,
      start_date: '2026-10-01', due_date: '2026-10-14', web_url: 'https://gitlab.example.org/groups/g/-/iterations/501' },
    milestone: { id: 12, iid: 3, project_id: 42, title: '2026.10', description: 'October', state: 'active',
      start_date: '2026-10-01', due_date: '2026-10-31', web_url: 'https://gitlab.example.org/g/p/-/milestones/3' } },
  { iid: 8, title: 'Valve', state: 'opened', iteration: null, milestone: null },
  { iid: 9, title: 'Free tier', state: 'opened' },
  { iid: 10, title: 'Closed things', state: 'closed',
    iteration: { id: 499, iid: 3, title: 'Iteration 3', state: 3, start_date: '2026-09-01', due_date: '2026-09-14' },
    milestone: { id: 11, iid: 2, title: '2026.09', state: 'closed', due_date: '2026-09-31' } },
];
// GitHub REST issues (Gitea and Forgejo use the same `milestone` names).
const github = () => [
  { number: 3, title: 'Docs', state: 'open', milestone: { url: 'https://api.github.com/repos/o/r/milestones/1', id: 1002604,
    node_id: 'MDk6TWlsZXN0b25lMTAwMjYwNA==', number: 1, title: 'v1.0', description: 'Tracking milestone for version 1.0',
    open_issues: 4, closed_issues: 8, state: 'open', created_at: '2026-01-10T20:09:31Z', due_on: '2026-10-09T07:00:00Z',
    closed_at: null } },
  { number: 4, title: 'Done', state: 'closed', milestone: { id: 1002605, number: 2, title: 'v0.9', state: 'closed',
    due_on: null, closed_at: '2026-09-01T10:00:00Z' } },
  { number: 5, title: 'None', state: 'open', milestone: null },
  { number: 6, title: 'A pull request', pull_request: { url: 'x' }, milestone: { id: 1, title: 'ignored', state: 'open' } },
];

test('only the planning a source carries can be selected (negative: no sprint from GitHub, Gitea or Forgejo)', () => {
  assert.deepEqual(P.syncPlanningFields({ type: 'jira', fields: ['title', 'sprint', 'releases'] }), ['sprint', 'releases']);
  assert.deepEqual(P.syncPlanningFields({ type: 'gitlab', fields: ['releases'] }), ['releases']);
  assert.deepEqual(P.syncPlanningFields({ type: 'github', fields: ['title'] }), []);
  for (const type of ['github', 'gitea', 'forgejo']) {
    assert.deepEqual(P.syncPlanningFields({ type, fields: ['releases'] }), ['releases']);
    assert.throws(() => P.syncPlanningFields({ type, fields: ['sprint'] }), error => error.code === 'sync-planning-invalid');
  }
});

test('Jira: the active sprint (else the last future one) and every fix version, with their dates', () => {
  const planning = P.sourcePlanning('jira', jira(), ['sprint', 'releases']);
  const one = planning.get('PLAN-1');
  assert.deepEqual([one.sprint.recordId, one.sprint.name, one.sprint.goal], ['42', 'Sprint 42', 'Ship the pump']);
  assert.equal(one.sprint.plannedStart.toISOString(), '2026-09-15T08:00:00.000Z');
  assert.equal(one.sprint.plannedEnd.toISOString(), '2026-09-28T08:00:00.000Z');
  assert.deepEqual(one.releases.map(r => [r.recordId, r.name, r.state]), [['10000', 'v1.0', 'released'], ['10001', 'v1.1', 'planned']]);
  assert.equal(one.releases[0].releasedAt.toISOString(), '2026-09-30T00:00:00.000Z');
  // Malformed date (no February 30th): the release is still made, without it.
  assert.equal(one.releases[1].plannedEnd, undefined);
  const two = planning.get('PLAN-2');
  assert.equal(two.sprint.recordId, '44', 'the last open sprint listed');
  assert.equal(two.sprint.plannedStart, undefined, 'a malformed start date is dropped');
  assert.deepEqual(two.releases, [], 'an empty fixVersions list says: no releases');
  assert.deepEqual(planning.get('PLAN-3'), { sprint: null, releases: [] }, 'null clears');
  assert.equal(planning.has('PLAN-4'), false, 'absent fields say nothing');
  assert.equal(planning.get('PLAN-5').sprint, undefined, 'a closed-only source leaves the current sprint alone');
  assert.equal(planning.get('PLAN-5').pastSprints[0].recordId, '41');
  assert.equal(planning.has('PLAN-6'), false, 'malformed values: unchanged, never a clear');
  assert.deepEqual([planning.get('PLAN-7').sprint.recordId, planning.get('PLAN-7').sprint.name], ['45', 'Sprint 45']);
  // Without the schema, nothing names the Sprint field: no sprint at all.
  const { schema, ...bare } = jira();
  assert.equal(P.sourcePlanning('jira', bare, ['sprint']).size, 0);
  // Only the selected planning is read.
  assert.equal(P.sourcePlanning('jira', jira(), ['releases']).get('PLAN-1').sprint, undefined);
  assert.equal(P.sourcePlanning('jira', jira(), []).size, 0);
});

test('GitLab: iteration as the sprint and milestone as the release', () => {
  const planning = P.sourcePlanning('gitlab', gitlab(), ['sprint', 'releases']);
  const seven = planning.get('7');
  assert.deepEqual([seven.sprint.recordId, seven.sprint.name], ['501', 'Iteration 2026-10-01 - 2026-10-14'],
    'an automatic cadence\'s iteration has no title: named by its dates');
  assert.equal(seven.sprint.plannedEnd.toISOString(), '2026-10-14T00:00:00.000Z');
  assert.deepEqual(seven.releases.map(r => [r.recordId, r.name, r.state, r.notes]), [['12', '2026.10', 'planned', 'October']]);
  assert.deepEqual(planning.get('8'), { sprint: null, releases: [] });
  assert.equal(planning.has('9'), false, 'GitLab Free returns no iteration: unchanged');
  const ten = planning.get('10');
  assert.equal(ten.sprint, undefined, 'a closed iteration is not assigned');
  assert.equal(ten.releases[0].state, 'released');
  assert.equal(ten.releases[0].plannedEnd, undefined, 'September has no 31st');
});

test('GitHub, Gitea and Forgejo: the milestone as the release, if the payload carries one', () => {
  for (const type of ['github', 'gitea', 'forgejo']) {
    const planning = P.sourcePlanning(type, github(), ['releases']);
    assert.deepEqual(planning.get('3').releases.map(r => [r.recordId, r.name, r.state]), [['1002604', 'v1.0', 'planned']]);
    assert.equal(planning.get('3').releases[0].plannedEnd.toISOString(), '2026-10-09T07:00:00.000Z');
    assert.equal(planning.get('4').releases[0].releasedAt.toISOString(), '2026-09-01T10:00:00.000Z');
    assert.deepEqual(planning.get('5').releases, []);
    assert.equal(planning.has('6'), false, 'pull requests are not synced');
    assert.equal(planning.get('3').sprint, undefined);
  }
  // The adapters already read this field: the parsers' milestone tag and due date.
  const parsers = read('models/lib/externalParsers.js');
  assert.match(parsers, /issue\.milestone && \(issue\.milestone\.title \|\| issue\.milestone\.name\)/);
  assert.match(parsers, /issue\.iteration && issue\.iteration\.title/);
});

const ORIGIN = 'https://jira.example.org';
test('records are matched by source id first, then by name, and never from another board (negative)', () => {
  const records = P.planningRecords(P.sourcePlanning('jira', jira(), ['sprint', 'releases']));
  const existing = {
    sprints: [
      // Another board's record with the very same source id and name: never used.
      { _id: 'foreign', boardId: 'other', name: 'Sprint 42', state: 'planned', provenance: { system: 'jira', projectId: ORIGIN, recordId: '42' } },
      // Renamed locally, but it is source sprint 44: matched by id.
      { _id: 'renamed', boardId: 'board', name: 'Our sprint', state: 'planned', provenance: { system: 'jira', projectId: ORIGIN, recordId: '44' } },
      // A finished WeKan sprint of the same name is not given new work.
      { _id: 'closed42', boardId: 'board', name: 'Sprint 42', state: 'closed' },
      // Claimed by another source sprint: not taken by name.
      { _id: 'claimed', boardId: 'board', name: 'Sprint 45', state: 'planned', provenance: { system: 'jira', projectId: ORIGIN, recordId: '99' } },
    ],
    releases: [{ _id: 'byName', boardId: 'board', name: ' V1.0 ', state: 'planned' },
      { _id: 'foreignRelease', boardId: 'other', name: 'v1.1', state: 'planned' }],
  };
  const { resolved, create } = P.resolvePlanningRecords({ boardId: 'board', system: 'jira', origin: ORIGIN, records, existing });
  assert.equal(resolved.get('sprint:44')._id, 'renamed');
  assert.equal(resolved.get('release:10000')._id, 'byName');
  for (const [key, foreign] of [['sprint:42', 'foreign'], ['release:10001', 'foreignRelease'], ['sprint:45', 'claimed']]) {
    assert.notEqual(resolved.get(key)._id, foreign, key);
    assert.notEqual(resolved.get(key)._id, 'closed42', key);
    assert.equal(resolved.get(key).created, true, key);
  }
  const made = Object.fromEntries(create.map(row => [row.document.provenance.recordId, row.document]));
  assert.ok(create.every(row => row.document.boardId === 'board'));
  assert.deepEqual([made['42'].name, made['42'].goal, made['42'].state], ['Sprint 42', 'Ship the pump', 'planned']);
  assert.equal(made['42'].plannedStart.toISOString(), '2026-09-15T08:00:00.000Z');
  assert.deepEqual(made['42'].provenance, { system: 'jira', projectId: ORIGIN, recordId: '42' });
  assert.equal(made['10001'].state, 'planned');
  // The id a record is made with is derived from its source: a retry names the same one.
  const again = P.resolvePlanningRecords({ boardId: 'board', system: 'jira', origin: ORIGIN, records, existing });
  assert.deepEqual(again.create.map(row => row.document._id), create.map(row => row.document._id));
  assert.notEqual(P.syncRecordId({ boardId: 'other', kind: 'sprint', system: 'jira', origin: ORIGIN, recordId: '42' }), made['42']._id);
  // Once made, the next run finds it by id even after a rename.
  const madeSprint = { ...made['42'], name: 'Renamed later' };
  const next = P.resolvePlanningRecords({ boardId: 'board', system: 'jira', origin: ORIGIN, records,
    existing: { sprints: [madeSprint], releases: [] } });
  assert.equal(next.resolved.get('sprint:42')._id, made['42']._id);
  assert.ok(!next.create.some(row => row.document._id === made['42']._id));
  // A Jira-imported record (provenance without a server) is the same sprint.
  const imported = P.resolvePlanningRecords({ boardId: 'board', system: 'jira', origin: ORIGIN, records,
    existing: { sprints: [{ _id: 'imported', boardId: 'board', name: 'x', state: 'active', provenance: { system: 'jira', recordId: '42' } }] } });
  assert.equal(imported.resolved.get('sprint:42')._id, 'imported');
  // ...but another server's is not.
  const elsewhere = P.resolvePlanningRecords({ boardId: 'board', system: 'jira', origin: ORIGIN, records,
    existing: { sprints: [{ _id: 'elsewhere', boardId: 'board', name: 'x', state: 'planned', provenance: { system: 'jira', projectId: 'https://other.example.org', recordId: '42' } }] } });
  assert.notEqual(elsewhere.resolved.get('sprint:42')._id, 'elsewhere');
  // A finished sprint matched by id is never assigned: the card keeps its sprint.
  const finished = P.resolvePlanningRecords({ boardId: 'board', system: 'jira', origin: ORIGIN, records,
    existing: { sprints: [{ _id: 'done', boardId: 'board', name: 'Sprint 42', state: 'closed', provenance: { system: 'jira', projectId: ORIGIN, recordId: '42' } }] } });
  const planning = P.sourcePlanning('jira', jira(), ['sprint']).get('PLAN-1');
  assert.equal(P.localPlanning(planning, finished.resolved).sprintId, undefined);
});

const fields = ['sprint', 'releases'];
test('a card takes the source\'s planning; a local edit stays until the source changes; replay is idempotent', () => {
  // First Sync of a new card.
  const first = P.planCardPlanning({ incoming: { sprintId: 's1', releaseIds: ['r1', 'r2'] }, fields });
  assert.deepEqual(first.changes.scrum, { releaseId: 'r1', releaseIds: ['r1', 'r2'], sprintId: 's1' });
  assert.equal(first.changes.scrumRevision, 1);
  assert.deepEqual(first.baseline, { sprint: 's1', releases: ['r1', 'r2'] });
  let card = { scrum: first.changes.scrum, scrumRevision: 1, syncLastSource: first.baseline };
  // Replay of the same source: nothing to write.
  assert.equal(P.planCardPlanning({ card, incoming: { sprintId: 's1', releaseIds: ['r1', 'r2'] }, fields }).changes, null);
  // A local edit (another sprint, one more release) survives an unchanged source.
  card = { ...card, scrum: { ...card.scrum, sprintId: 'local', releaseIds: ['r1', 'r2', 'mine'] }, scrumRevision: 2 };
  assert.equal(P.planCardPlanning({ card, incoming: { sprintId: 's1', releaseIds: ['r1', 'r2'] }, fields }).changes, null);
  // The source moves the issue and drops r2: applied; the local-only release stays.
  const moved = P.planCardPlanning({ card, incoming: { sprintId: 's2', releaseIds: ['r1', 'r3'] }, fields });
  assert.equal(moved.changes.scrum.sprintId, 's2');
  assert.deepEqual(cardReleaseIds(moved.changes.scrum), ['r1', 'mine', 'r3']);
  assert.deepEqual(moved.changes.scrum.pastSprintIds, ['local'], 'historical membership, as a manual move records it');
  assert.equal(moved.changes.scrumRevision, 3);
  card = { scrum: moved.changes.scrum, scrumRevision: 3, syncLastSource: moved.baseline };
  assert.equal(P.planCardPlanning({ card, incoming: { sprintId: 's2', releaseIds: ['r1', 'r3'] }, fields }).changes, null);
  // Missing source fields leave the card unchanged; so does an unknown sprint.
  assert.equal(P.planCardPlanning({ card, incoming: {}, fields }).changes, null);
  assert.deepEqual(P.planCardPlanning({ card, incoming: {}, fields }).baseline, {});
  // The source clears: applied against the baseline.
  const cleared = P.planCardPlanning({ card, incoming: { sprintId: null, releaseIds: [] }, fields });
  assert.equal(cleared.changes.scrum.sprintId, null);
  assert.deepEqual(cardReleaseIds(cleared.changes.scrum), ['mine']);
  assert.deepEqual(cleared.baseline, { sprint: '', releases: [] });
  // A first Sync of an existing card never empties local planning.
  const local = { scrum: { sprintId: 'local', releaseId: 'mine', releaseIds: ['mine'] }, scrumRevision: 4 };
  const untouched = P.planCardPlanning({ card: local, incoming: { sprintId: null, releaseIds: [] }, fields });
  assert.equal(untouched.changes, null);
  assert.deepEqual(untouched.baseline, { sprint: '', releases: [] });
  // ...and adds the source's releases beside the card's own.
  const joined = P.planCardPlanning({ card: local, incoming: { releaseIds: ['r9'] }, fields: ['releases'] });
  assert.deepEqual(cardReleaseIds(joined.changes.scrum), ['mine', 'r9']);
  assert.equal(joined.changes.scrum.sprintId, 'local', 'an unselected field is never touched');
  // Unrelated card metadata stays as it is.
  const ranked = P.planCardPlanning({ card: { scrum: { backlogRank: 3, issueType: 'Bug' } }, incoming: { sprintId: 's1' }, fields });
  assert.deepEqual(ranked.changes.scrum, { backlogRank: 3, issueType: 'Bug', sprintId: 's1' });
});

// --- The saved step and its History ---------------------------------------------
const before = { _id: 'card', boardId: 'board', listId: 'list', swimlaneId: 'lane', title: 'T', archived: false,
  scrum: { sprintId: 'old', backlogRank: 2 }, scrumRevision: 4, syncLastSource: { title: 'T', sprint: 'old' } };
const after = { ...before, scrum: { sprintId: 'new', backlogRank: 2, pastSprintIds: ['old'] }, scrumRevision: 5,
  syncLastSource: { title: 'T', sprint: 'new' } };
const step = { kind: 'update', cardId: 'card', before, after };

test('the journal accepts a planning step, and only one (negative)', () => {
  assert.doesNotThrow(() => validateStep(structuredClone(step)));
  const refused = [
    [{ after: { ...after, scrumRevision: 4 } }, /planning/], // revision not moved on
    [{ after: { ...after, scrumRevision: 7 } }, /planning/],
    [{ after: { ...after, scrum: { ...after.scrum, backlogRank: 9 } } }, /unmapped-planning/], // not Sync's key
    [{ after: { ...after, syncLastSource: { title: 'T' } } }, /planning/], // no planning baseline
    [{ after: { ...after, scrum: { ...after.scrum, releaseIds: ['r1'], releaseId: 'r2' } } }, /planning/],
    [{ after: { ...after, scrum: { sprintId: 7 } } }, /planning/],
    [{ after: { ...after, scrum: 'x' } }, /planning/],
    [{ after: { ...after, syncLastSource: { sprint: 7 } } }, /baseline/],
    [{ after: { ...after, syncLastSource: { releases: ['ok', 3] } } }, /baseline/],
    [{ before: { ...before, scrumRevision: -1 } }, /planning/],
  ];
  for (const [over, code] of refused) {
    assert.throws(() => validateStep(structuredClone({ ...step, ...over })), code, JSON.stringify(over).slice(0, 80));
  }
  // A release-only change needs the releases baseline, not the sprint one.
  const releases = { ...after, scrum: { ...before.scrum, releaseId: 'r', releaseIds: ['r'] } };
  assert.throws(() => validateStep(structuredClone({ ...step, after: releases })), /planning/);
  validateStep(structuredClone({ ...step, after: { ...releases, syncLastSource: { title: 'T', sprint: 'old', releases: ['r'] } } }));
  const historical = { ...before, scrum: { ...before.scrum, pastSprintIds: ['closed'] },
    scrumRevision: 5, syncLastSource: { ...before.syncLastSource, pastSprints: ['closed'] } };
  validateStep(structuredClone({ ...step, after: historical }));
  assert.throws(() => validateStep(structuredClone({
    ...step, after: { ...historical, syncLastSource: { pastSprints: [42] } },
  })), /baseline/);
  // A new card's planning starts at revision one.
  const create = { kind: 'create', cardId: 'n', before: null, after: { _id: 'n', boardId: 'board', listId: 'list',
    title: 'N', scrum: { sprintId: 's' }, scrumRevision: 1, syncLastSource: { sprint: 's' } } };
  validateStep(structuredClone(create));
  assert.throws(() => validateStep(structuredClone({ ...create, after: { ...create.after, scrumRevision: 2 } })), /planning/);
  assert.throws(() => validateStep(structuredClone({ ...create, after: { ...create.after, syncLastSource: {} } })), /planning/);
});

test('a planning step records the Scrum History row a manual change records', () => {
  const effectId = syncOperationEffectId(randomUUID(), 0);
  const plan = prepareSyncFieldHistory({ step, effectId, userId: 'actor', createdAt: new Date(0) });
  const row = plan.rows.find(r => r.entityType === 'scrum');
  assert.ok(row);
  assert.deepEqual([row.group, row.changeType, row.cardId, row.entityId, row.listId, row.swimlaneId],
    ['scrum', 'edited', 'card', 'card', 'list', 'lane']);
  // The same content Scrum History's undo compares the live card with.
  assert.deepEqual(row.newContent, { records: [{ type: 'card', id: 'card', document: historyDocument('card', after) }] });
  assert.deepEqual(row.previousContent, { records: [{ type: 'card', id: 'card', document: historyDocument('card', before) }] });
  assert.equal(validateSyncFieldHistory(plan, step, effectId), true);
  // A tampered row is refused.
  const tampered = structuredClone(plan);
  tampered.rows.find(r => r.entityType === 'scrum').newContent.records[0].document.scrum.sprintId = 'elsewhere';
  assert.throws(() => validateSyncFieldHistory(tampered, step, effectId));
  // No planning change: no Scrum row.
  const plainStep = { ...step, after: { ...before, title: 'U' } };
  assert.ok(!prepareSyncFieldHistory({ step: plainStep, effectId, userId: 'actor', createdAt: new Date(0) })
    .rows.some(r => r.entityType === 'scrum'));
});

// A store that answers the exact selectors the journal makes.
function matches(doc, selector) {
  return Object.entries(selector).every(([key, want]) => {
    const value = doc[key];
    if (want && typeof want === 'object' && !Array.isArray(want)) {
      if (Object.hasOwn(want, '$exists') && (value !== undefined) !== want.$exists) return false;
      if (Object.hasOwn(want, '$eq')) return JSON.stringify(value ?? null) === JSON.stringify(want.$eq);
      return true;
    }
    return JSON.stringify(value) === JSON.stringify(want);
  });
}
test('a planning step replays idempotently and never overwrites a concurrent Scrum edit (negative)', async () => {
  const run = async row => {
    const state = { row: structuredClone(row), writes: 0 };
    const cards = { findOne: async q => (matches(state.row, q) ? state.row : null),
      insertOne: async () => assert.fail('no insert'),
      updateOne: async (q, m) => { if (!matches(state.row, q)) return { matchedCount: 0 }; state.writes++;
        Object.assign(state.row, structuredClone(m.$set || {})); for (const k of Object.keys(m.$unset || {})) delete state.row[k];
        return { matchedCount: 1 }; } };
    const args = { cards, step: structuredClone(step), operationId: randomUUID(), index: 0, assertCurrent: async () => {},
      completeEffects: async ({ effectId }) => effectId };
    return { state, args };
  };
  const { state, args } = await run(before);
  assert.equal(await applySyncOperationStep(args), 'applied');
  assert.deepEqual(state.row.scrum, after.scrum);
  assert.equal(state.row.scrumRevision, 5);
  assert.equal(await applySyncOperationStep(args), 'already-applied');
  assert.equal(state.writes, 1);
  // Somebody moved the card to another sprint meanwhile: the step does not write.
  const edited = await run({ ...before, scrum: { ...before.scrum, sprintId: 'theirs' }, scrumRevision: 5 });
  await assert.rejects(applySyncOperationStep(edited.args), /write-unconfirmed/);
  assert.equal(edited.state.row.scrum.sprintId, 'theirs');
  assert.ok(prepareSyncOperationMutation(step).modifier.$set.scrum);
});

test('steps carry planning only when the run maps it, and a changed card stops the plan', () => {
  const fetched = { _id: 'card', title: 'T', archived: false, syncLastSource: before.syncLastSource,
    scrum: before.scrum, scrumRevision: 4 };
  const stored = { ...before };
  const changes = { scrum: after.scrum, scrumRevision: 5, syncLastSource: after.syncLastSource };
  const [planned] = buildListSyncSteps({ creations: [], updates: [{ cardId: 'card', changes }], archives: [],
    fetched: [fetched], current: new Map([['card', stored]]), now: new Date(0) });
  assert.deepEqual(planned.before.scrum, before.scrum);
  assert.deepEqual(planned.after.scrum, after.scrum);
  validateStep(planned);
  // A run without planning neither carries nor compares it.
  const { scrum, scrumRevision, ...withoutPlanning } = fetched;
  const [plain] = buildListSyncSteps({ creations: [], updates: [{ cardId: 'card', changes: { title: 'U' } }], archives: [],
    fetched: [withoutPlanning], current: new Map([['card', { ...stored, scrumRevision: 99 }]]), now: new Date(0) });
  assert.equal(Object.hasOwn(plain.before, 'scrum'), false);
  assert.throws(() => buildListSyncSteps({ creations: [], updates: [{ cardId: 'card', changes }], archives: [],
    fetched: [fetched], current: new Map([['card', { ...stored, scrumRevision: 5 }]]), now: new Date(0) }), /sync-card-changed/);
  // The direct path's conditional write compares the same fields.
  assert.deepEqual(Object.keys(syncTextSelector({ ...fetched }, 'board', 'list')).filter(k => k.startsWith('scrum')), ['scrum', 'scrumRevision']);
  assert.ok(!Object.keys(syncTextSelector(withoutPlanning, 'board', 'list')).some(k => k.startsWith('scrum')));
});

test('source coverage reports the planning attributes as synced once selected', () => {
  const jiraRows = describeSyncSourceCoverage('jira', jira(), ['title', 'sprint', 'releases']).rows;
  assert.ok(jiraRows.some(row => row.path.endsWith('/fixVersions') && row.target === 'releases' && row.reason === 'converted'));
  assert.ok(jiraRows.some(row => row.path.endsWith('/customfield_10020') && row.target === 'sprint'));
  assert.ok(!jiraRows.some(row => row.path === '/schema'), 'the fetched schema is transport, not issue data');
  const plainJira = describeSyncSourceCoverage('jira', jira(), ['title']).rows;
  assert.ok(plainJira.some(row => row.path.endsWith('/fixVersions') && row.reason === 'unmapped'));
  const lab = describeSyncSourceCoverage('gitlab', gitlab(), ['title', 'sprint', 'releases']).rows;
  assert.ok(lab.some(row => row.path.endsWith('/iteration') && row.target === 'sprint'));
  assert.ok(lab.some(row => row.path.endsWith('/milestone') && row.target === 'releases'));
  const hub = describeSyncSourceCoverage('github', github(), ['title']).rows;
  assert.ok(hub.some(row => row.path.endsWith('/milestone') && row.target === 'tags'), 'unselected: as before');
});

test('the settings, fetchers, schemas and both write paths are wired (source checks)', () => {
  const methods = read('server/methods/listSync.js');
  assert.match(methods, /fields: Match\.Optional\(\[Match\.OneOf\(\.\.\.LIST_SYNC_FIELDS\)\]\)/);
  assert.match(methods, /if \(source\) syncPlanningFields\(config\);/);
  assert.match(read('models/lists.js'), /'syncSource\.fields\.\$':[^\n]*allowedValues: LIST_SYNC_FIELDS/);
  const cards = read('models/cards.js');
  for (const key of ["'syncLastSource.sprint'", "'syncLastSource.releases'", "'syncLastSource.releases.$'"]) assert.ok(cards.includes(key), key);
  const fetch = read('server/lib/listSyncFetch.js');
  assert.match(fetch, /\/rest\/api\/2\/field/);
  assert.match(fetch, /if \(planning\.releases \|\| planning\.labels\) fields\.push\('fixVersions'\)/);
  assert.ok(fetch.includes(`const JIRA_SPRINT_SCHEMA = '${require('../models/lib/jiraScrumPlanning').JIRA_PLANNING_SCHEMA.sprint}';`),
    'the fetcher and the Jira import find the same Sprint field');
  const sync = read('server/listSync.js');
  assert.match(sync, /planningSkipped = await planningUnavailable\(/);
  assert.match(sync, /await createPlanningRecords\(/);
  assert.match(sync, /await recordPlanningHistory\(/);
  assert.match(sync, /\.\.\.\(planningFields\.length \? \{ scrum: c\.scrum, scrumRevision: c\.scrumRevision \} : \{\}\)/);
  const server = read('server/lib/listSyncPlanning.js');
  assert.match(server, /board\.scrum\?\.enabled !== true\) return 'scrum-disabled'/);
  assert.match(server, /withScrumBoardLock\(boardId/);
  assert.match(server, /normalizeScrumRecord\(kind/);
  // Negative: the board's records are read for THIS board only, everywhere.
  assert.ok(!/Scrum(Sprints|Releases)\.find\(\{\s*\}/.test(server));
  assert.equal((server.match(/Scrum(?:Sprints|Releases)\.find\(\{ boardId \}/g) || []).length, 2);
  const ui = read('client/components/lists/listHeader.js');
  assert.match(ui, /listSyncFields\(Template\.instance\(\)\.selectedSyncType\.get\(\)\)/);
  const { listSyncFields } = require('../models/lib/apiSyncSources');
  for (const type of ['jira', 'gitlab', 'openproject']) {
    assert.ok(listSyncFields(type).includes('sprint'));
    assert.ok(listSyncFields(type).includes('releases'));
  }
  for (const type of ['github', 'gitea', 'forgejo']) {
    assert.ok(listSyncFields(type).includes('releases'));
    assert.ok(!listSyncFields(type).includes('sprint'));
  }
  assert.match(read('client/components/lists/listHeader.jade'), /if syncPlanningEnabled\n\s+p\.quiet\.js-list-sync-planning-hint/);
  assert.match(read('server/lib/tests/index.js'), /import '\.\/listSyncPlanning\.tests';/);
});

test('OpenProject Sync resolves title-only planning links when their record is unique', () => {
  const elements = [{ id: 1, _links: { version: { title: 'Release' }, sprint: { title: 'Sprint' } } }];
  const version = { id: 4, name: 'Release', status: 'open', endDate: '2028-03-01' };
  const sprint = { id: 5, name: 'Sprint' };
  const parse = (versions, work = elements) => P.sourcePlanning('openproject', {
    _embedded: { elements: work }, openProjectPlanningCatalog: { versions, sprints: [sprint] },
  }, ['sprint', 'releases']).get('1');
  const matched = parse([version]);
  assert.equal(matched.releases[0].recordId, '4');
  assert.equal(matched.releases[0].plannedEnd.toISOString(), '2028-03-01T00:00:00.000Z');
  assert.equal(matched.sprint.recordId, '5');
  const scoped = { _embedded: { elements }, openProjectPlanningLookup: { versions: [version], sprints: [sprint] } };
  assert.deepEqual(P.sourcePlanning('openproject', scoped, ['sprint', 'releases']).get('1'), matched);
  assert.deepEqual(P.sourceProjectPlanning('openproject', scoped, ['sprint', 'releases']), []);
  assert.equal(parse([version, { ...version, id: 6 }]).releases, undefined);
  const sameTitle = { ...version, id: 6 };
  const attached = [{ ...elements[0], _embedded: { version: sameTitle } }];
  assert.equal(parse([version, sameTitle], attached).releases[0].recordId, '6');
  const locallyAmbiguous = [{ ...elements[0], _embedded: { targetVersions: [version, sameTitle] } }];
  assert.equal(parse([version], locallyAmbiguous).releases, undefined);
  assert.equal(parse([version], [{ id: 1, _links: {
    sprint: { href: '/api/v3/work_packages/5', title: 'Sprint' },
    version: { href: '/api/v3/sprints/4', title: 'Release' },
  } }]), undefined);
  assert.equal(parse([], [{ ...elements[0], _embedded: { version } }]).releases[0].recordId, '4');
  assert.deepEqual(parse([version], [{ id: 1, _links: { targetVersions: [], sprint: null } }]),
    { releases: [], sprint: null });
});


test('planning records reuse a name only when both sides have one eligible match', () => {
  const name = 'Shared release';
  const record = { kind: 'release', recordId: '4', name, state: 'planned' };
  const duplicate = { ...record, recordId: '5' };
  const local = { _id: 'manual', boardId: 'board', name, state: 'planned' };
  const resolve = (records, releases) => P.resolvePlanningRecords({
    boardId: 'board', system: 'openproject', origin: ORIGIN, records, existing: { releases },
  });
  assert.equal(resolve([record, record], [local]).resolved.get('release:4')._id, local._id);
  const twoSources = resolve([record, duplicate], [local]);
  assert.equal(twoSources.create.length, 2);
  assert.notEqual(twoSources.resolved.get('release:4')._id, twoSources.resolved.get('release:5')._id);
  assert.equal(resolve([record], [local, { ...local, _id: 'other' }]).create.length, 1);
  const identified = { ...local, provenance: { system: 'openproject', projectId: ORIGIN, recordId: '4' } };
  assert.equal(resolve([record, duplicate], [identified]).resolved.get('release:4')._id, local._id);
});

test('Jira numeric version dates survive import and Sync without guessing invalid values', () => {
  const { jiraScrumPlanning } = require('../models/lib/jiraScrumPlanning');
  const start = Date.UTC(2028, 1, 29);
  const end = Date.UTC(2028, 2, 1);
  const versions = [
    { id: '60', name: 'Released on March 1', released: true, startDate: start, releaseDate: end },
    { id: '61', name: 'Invalid dates', startDate: 1.5, releaseDate: 8640000000000000 },
    { id: '62', name: 'Contradictory dates', released: true, startDate: null, startDateSet: true,
      releaseDate: end, releaseDateSet: false },
  ];
  const raw = { jiraProjectVersions: versions, issues: [{ key: 'PLAN-1', fields: { fixVersions: versions } }] };
  const imported = jiraScrumPlanning(raw).transfer.releases;
  const synced = P.sourcePlanning('jira', raw, ['releases']).get('PLAN-1').releases;
  for (const [valid, invalid, contradictory] of [imported, synced]) {
    assert.equal(valid.plannedStart.getTime(), start);
    assert.equal(valid.plannedEnd.getTime(), end);
    assert.equal(valid.releasedAt.getTime(), end);
    assert.equal(invalid.plannedStart, undefined);
    assert.equal(invalid.plannedEnd, undefined);
    assert.equal(contradictory.plannedStart, undefined);
    assert.equal(contradictory.plannedEnd, undefined);
    assert.equal(contradictory.releasedAt, undefined);
  }
});

test('Jira List Sync resolves numeric sprint references and leaves unknown references unchanged', () => {
  const raw = {
    names: { customfield_1: 'Sprint' },
    jiraProjectSprints: [{ id: 2, name: 'Current', state: 'active' }],
    issues: [
      { key: 'PLAN-1', fields: { customfield_1: '2' } },
      { key: 'PLAN-2', fields: { customfield_1: [2, 999] } },
    ],
  };
  const planning = P.sourcePlanning('jira', raw, ['sprint']);
  assert.equal(planning.get('PLAN-1').sprint.recordId, '2');
  assert.equal(planning.has('PLAN-2'), false);
});

test('Jira release archive flags remain separate from release state through import, Sync creation and JSON export', () => {
  const { jiraScrumPlanning } = require('../models/lib/jiraScrumPlanning');
  const { jiraFixVersion } = require('../models/lib/jiraScrumMetadata');
  const { normalizeScrumRecord } = require('../models/lib/scrum');
  const raw = { jiraProjectVersions: [
    { id: '60', name: 'Archived after release', released: true, archived: true },
    { id: '61', name: 'Still planned', released: false, archived: false },
    { id: '62', name: 'Archive unspecified', released: false },
  ], issues: [] };
  const imported = jiraScrumPlanning(raw).transfer.releases;
  const { create } = P.resolvePlanningRecords({
    boardId: 'board', system: 'jira', origin: 'https://jira.example.test', existing: {},
    records: P.sourceProjectPlanning('jira', raw, ['releases']),
  });
  const clean = create.map(({ document }) => {
    const { _id, boardId, ...content } = document;
    return { _id, ...normalizeScrumRecord('release', content) };
  });
  for (const releases of [imported, clean]) {
    assert.deepEqual(releases.map(release => release.state), ['released', 'planned', 'planned']);
    assert.deepEqual(releases.map(release => jiraFixVersion(release).archived), [true, false, undefined]);
  }
});

test('Jira plans archive refresh only for an explicitly linked release and a supplied flag', () => {
  const origin = 'https://jira.example.test';
  const provenance = { system: 'jira', projectId: origin, recordId: '60', jiraArchived: true };
  const existing = { releases: [
    { _id: 'linked', boardId: 'board', name: 'Release', provenance },
    { _id: 'legacy', boardId: 'board', name: 'Legacy', provenance: { system: 'jira', recordId: '61' } },
    { _id: 'local', boardId: 'board', name: 'Local' },
  ] };
  const records = [
    { kind: 'release', recordId: '60', name: 'Release', jiraArchived: false },
    { kind: 'release', recordId: '61', name: 'Legacy', jiraArchived: false },
    { kind: 'release', recordId: '62', name: 'Local', jiraArchived: false },
  ];
  const plan = () => P.resolvePlanningRecords({ boardId: 'board', system: 'jira', origin, records, existing });
  assert.deepEqual(plan().releaseMetadataUpdates, [{ _id: 'linked', name: 'Release', provenance, metadata: { jiraArchived: false } }]);
  assert.deepEqual(plan().create, []);
  delete records[0].jiraArchived;
  assert.deepEqual(plan().releaseMetadataUpdates, []);
  const { jiraScrumPlanning } = require('../models/lib/jiraScrumPlanning');
  const raw = { jiraProjectVersions: [{ id: '60', name: 'Release', archived: true }], issues: [] };
  assert.equal(jiraScrumPlanning(raw).transfer.releases[0].provenance.projectId, undefined);
  const fromApi = jiraScrumPlanning(raw, { sourceUrl: origin }).transfer.releases[0];
  const apiPlan = P.resolvePlanningRecords({
    boardId: 'board', system: 'jira', origin,
    records: [{ kind: 'release', recordId: '60', name: 'Release', jiraArchived: false }],
    existing: { releases: [{ ...fromApi, boardId: 'board' }] },
  });
  assert.equal(apiPlan.releaseMetadataUpdates.length, 1);
});

test('Jira preserves a closed catalog sprint separately from a local open sprint of the same name', () => {
  const raw = {
    names: { customfield_1: 'Sprint' },
    jiraProjectSprints: [
      { id: 12, name: 'Repeated name', state: 'closed', startDate: '2028-01-03T10:00:00Z',
        endDate: '2028-01-05T10:00:00Z', completeDate: '2028-01-02T10:00:00Z' },
      { id: 13, name: 'Repeated name', state: 'future' },
    ],
    issues: [{ key: 'PLAN-1', fields: { customfield_1: [12] } }],
  };
  const existing = { sprints: [{ _id: 'local', boardId: 'b', name: 'Repeated name', state: 'planned' }] };
  const plan = P.resolvePlanningRecords({ boardId: 'b', system: 'jira', origin: 'jira', existing,
    records: P.sourceProjectPlanning('jira', raw, ['sprint']) });
  assert.equal(plan.create.length, 1);
  const closed = plan.create[0].document;
  assert.equal(closed.state, 'closed');
  assert.equal(closed.startedAt.toISOString(), '2028-01-03T10:00:00.000Z');
  assert.equal(closed.completedAt, undefined, 'an invalid completion date is omitted');
  assert.equal(plan.resolved.get('sprint:13')._id, 'local');
  const issue = P.sourcePlanning('jira', raw, ['sprint']).get('PLAN-1');
  const incoming = P.localPlanning(issue, plan.resolved);
  const old = { scrum: { sprintId: 'local', pastSprintIds: ['earlier'] }, scrumRevision: 4 };
  const applied = P.planCardPlanning({ card: old, incoming, fields: ['sprint'] });
  assert.deepEqual(applied.changes.scrum, { sprintId: 'local', pastSprintIds: ['earlier', closed._id] });
  assert.deepEqual(applied.baseline, { pastSprints: [closed._id] });
  const replay = P.planCardPlanning({ card: { ...applied.changes, syncLastSource: applied.baseline }, incoming, fields: ['sprint'] });
  assert.equal(replay.changes, null);
});

test('Jira List Sync adds only confirmed closed memberships from selected usable history', () => {
  const sprint = (id, state) => ({ id, name: String(id), state });
  const issue = { key: 'PLAN-1', fields: { security: null }, changelog: { histories: [
    { created: '2028-01-03T10:00:00Z', items: [{ field: 'Sprint', fieldId: 'customfield_1', from: '11, 12', to: '13,999' }] },
    { created: 'invalid', items: [{ field: 'Sprint', fieldId: 'customfield_1', from: '14' }] },
    { created: '2028-01-04T10:00:00Z', items: [{ field: 'Sprint', fieldId: 'customfield_9', from: '14' }] },
  ] } };
  const raw = { names: { customfield_1: 'Sprint' }, issues: [issue], jiraProjectSprints: [
    sprint(11, 'closed'), sprint(12, 'active'), sprint(13, 'closed'), sprint(14, 'closed'),
  ] };
  const read = () => P.sourcePlanning('jira', raw, ['sprint'], { includeJiraHistory: true });
  const planning = read().get(issue.key);
  assert.deepEqual(planning.pastSprints.map(sprint => sprint.recordId), ['11', '13']);
  assert.equal(planning.sprint, undefined);
  assert.equal(P.sourcePlanning('jira', raw, ['sprint']).has(issue.key), false);
  issue.jiraHistoryUnavailable = true;
  assert.equal(read().has(issue.key), false);
  issue.jiraHistoryUnavailable = false;
  issue.fields.security = { id: '8' };
  assert.equal(read().has(issue.key), false);
});

test('Jira List Sync resolves name-only closed sprint history only when the name is unique', () => {
  const raw = { names: { customfield_1: 'Sprint' }, jiraProjectSprints: [
    { id: 21, name: 'Unique', state: 'closed' },
    { id: 22, name: 'Repeated', state: 'closed' },
    { id: 23, name: 'Repeated', state: 'active' },
    { id: 24, name: 'Sprint, comma', state: 'closed' },
    { id: 25, name: 'Explicit ID only', state: 'closed' },
    { id: 26, name: 'Invalid timestamp', state: 'closed' },
  ], issues: [{ key: 'PLAN-1', fields: { security: null }, changelog: { histories: [
    { created: '2028-01-03T10:00:00Z', items: [{ field: 'Sprint', fieldId: 'customfield_1',
      fromString: 'Unique', toString: 'Repeated' }] },
    { created: '2028-01-04T10:00:00Z', items: [{ field: 'Sprint', fieldId: 'customfield_1',
      fromString: 'Sprint, comma', to: '999', toString: 'Explicit ID only' }] },
    { created: '2028-02-30T00:00:00Z', items: [{ field: 'Sprint', fieldId: 'customfield_1', from: '26' }] },
    { created: '2028-04-04T24:00:00Z', items: [{ field: 'Sprint', fieldId: 'customfield_1', from: '26' }] },
  ] } }] };
  const planning = P.sourcePlanning('jira', raw, ['sprint'], { includeJiraHistory: true }).get('PLAN-1');
  assert.deepEqual(planning.pastSprints.map(sprint => sprint.recordId), ['21']);
  assert.equal(planning.sprint, undefined);
});

test('project catalogs refresh names only when the linked release still has its baseline name', () => {
  const origin = 'https://jira.example.test';
  const plan = (name, releases = []) => P.resolvePlanningRecords({
    boardId: 'board', system: 'jira', origin, existing: { releases },
    records: P.sourceProjectPlanning('jira', { jiraProjectVersions: [{ id: '60', name }] }, ['releases']),
  });
  const [{ document }] = plan('Original').create;
  assert.ok(document.provenance.syncCatalogNameHash);
  const rename = plan('Remote rename', [document]).releaseMetadataUpdates[0];
  assert.equal(rename.rename, 'Remote rename');
  assert.notEqual(rename.metadata.syncCatalogNameHash, document.provenance.syncCatalogNameHash);
  assert.deepEqual(plan('Remote rename', [{ ...document, name: 'Local edit' }]).releaseMetadataUpdates, []);
  const { syncCatalogNameHash, ...legacyProvenance } = document.provenance;
  const legacy = { ...document, provenance: legacyProvenance };
  assert.deepEqual(plan('Remote rename', [legacy]).releaseMetadataUpdates, []);
  const [seed] = plan('Original', [legacy]).releaseMetadataUpdates;
  assert.equal(seed.rename, undefined);
  assert.equal(seed.metadata.syncCatalogNameHash, syncCatalogNameHash);
});

test('catalog release descriptions have their own baseline and treat an explicit clear as a change', () => {
  const origin = 'https://openproject.example.test';
  const remote = { id: 8, name: 'Release', description: { raw: 'Original notes' } };
  const plan = (version, releases = []) => P.resolvePlanningRecords({
    boardId: 'board', system: 'openproject', origin, existing: { releases },
    records: P.sourceProjectPlanning('openproject', { openProjectPlanningCatalog: { versions: [version] } }, ['releases']),
  });
  const [{ document }] = plan(remote).create;
  assert.ok(document.provenance.syncCatalogNotesHash);
  assert.deepEqual(plan({ id: 8, name: 'Release' }, [document]).releaseMetadataUpdates, []);
  const [cleared] = plan({ ...remote, description: { raw: '' } }, [document]).releaseMetadataUpdates;
  assert.equal(cleared.notes, '');
  assert.equal(cleared.previousNotes, 'Original notes');
  const local = { ...document, name: 'Local name', notes: 'Local notes' };
  const competing = { ...remote, description: { raw: 'Remote edit' } };
  assert.deepEqual(plan(competing, [local]).releaseMetadataUpdates, []);
  assert.deepEqual(P.planCatalogReleaseEdit(local, competing, 'openproject', origin), {
    before: { name: 'Release' }, fields: { name: 'Local name' },
  });
});

test('OpenProject List Sync creates and refreshes linked version metadata independently of release state', () => {
  const origin = 'https://openproject.example.test';
  const version = { id: 8, name: 'Release', status: 'locked', sharing: 'tree' };
  const plan = (source, releases = []) => P.resolvePlanningRecords({
    boardId: 'board', system: 'openproject', origin, existing: { releases },
    records: P.sourceProjectPlanning('openproject', {
      openProjectPlanningCatalog: { versions: [source] },
    }, ['releases']),
  });
  const [{ document }] = plan(version).create;
  assert.equal(document.state, 'planned');
  assert.equal(document.provenance.openProjectVersionLocked, true);
  assert.equal(document.provenance.openProjectVersionSharing, 'tree');

  const existing = { ...document, state: 'released' };
  const openVersion = { ...version, status: 'open', sharing: 'none' };
  const refresh = plan(openVersion, [existing]);
  const metadata = { openProjectVersionLocked: false, openProjectVersionSharing: 'none' };
  assert.deepEqual(refresh.releaseMetadataUpdates, [{
    _id: document._id, name: document.name, provenance: document.provenance, metadata,
  }]);
  assert.equal(refresh.resolved.get('release:8').state, 'released');
  assert.deepEqual(plan({ id: 8, name: 'Release' }, [existing]).releaseMetadataUpdates, []);
  assert.deepEqual(plan(openVersion, [{ ...existing, provenance: { ...existing.provenance, projectId: 'other' } }])
    .releaseMetadataUpdates, []);
  assert.deepEqual(plan(openVersion, [{ ...existing, provenance: { ...existing.provenance, ...metadata } }])
    .releaseMetadataUpdates, []);
});

test('OpenProject release dates merge independently and reject a reversed range', () => {
  const origin = 'https://openproject.example.test';
  const version = { id: 8, name: 'Release', startDate: '2028-02-01', endDate: '2028-03-01' };
  const plan = (version, releases = []) => P.resolvePlanningRecords({
    boardId: 'board', system: 'openproject', origin, existing: { releases },
    records: P.sourceProjectPlanning('openproject', { openProjectPlanningCatalog: { versions: [version] } }, ['releases']),
  });
  const [{ document }] = plan(version).create;
  assert.equal(document.plannedStart.toISOString(), '2028-02-01T00:00:00.000Z');
  assert.ok(document.provenance.syncCatalogStartHash);
  assert.ok(document.provenance.syncCatalogEndHash);
  const local = { ...document, plannedStart: new Date('2028-02-20') };
  assert.deepEqual(plan({ ...version, endDate: '2028-02-15' }, [local]).releaseMetadataUpdates, []);
  const [clear] = plan({ ...version, endDate: null }, [local]).releaseMetadataUpdates;
  assert.deepEqual(clear.dates, { plannedEnd: null });
  assert.deepEqual(clear.previousDates, { plannedStart: local.plannedStart, plannedEnd: document.plannedEnd });
  assert.deepEqual(plan({ ...version, endDate: undefined }, [document]).releaseMetadataUpdates, []);
  assert.deepEqual(plan({ ...version, endDate: '2028-02-31' }, [document]).releaseMetadataUpdates, []);
  assert.deepEqual(P.planCatalogReleaseEdit({ ...document, plannedEnd: null }, version, 'openproject', origin), {
    before: { plannedEnd: '2028-03-01' }, fields: { plannedEnd: null },
  });
  assert.equal(P.planCatalogReleaseEdit(local, { ...version, endDate: '2028-02-15' }, 'openproject', origin), undefined);
  assert.equal(P.planCatalogReleaseEdit({ ...document, plannedEnd: new Date('2028-03-02T09:00:00Z') },
    version, 'openproject', origin), undefined);
});

test('Jira release dates accept epoch values and explicit unset flags', () => {
  const origin = 'https://jira.example.test';
  const version = { id: '60', name: 'Release', startDateSet: false, releaseDate: Date.parse('2028-03-01T09:00:00Z') };
  const plan = (version, releases = []) => P.resolvePlanningRecords({
    boardId: 'board', system: 'jira', origin, existing: { releases },
    records: P.sourceProjectPlanning('jira', { jiraProjectVersions: [version] }, ['releases']),
  });
  const [{ document }] = plan(version).create;
  assert.equal(document.plannedEnd.toISOString(), '2028-03-01T00:00:00.000Z');
  assert.deepEqual(P.planCatalogReleaseEdit({ ...document, plannedStart: new Date('2028-02-20') },
    version, 'jira', origin), { before: { plannedStart: null }, fields: { plannedStart: '2028-02-20' } });
  assert.deepEqual(P.planCatalogReleaseEdit({ ...document, plannedEnd: null }, version, 'jira', origin), {
    before: { plannedEnd: '2028-03-01' }, fields: { plannedEnd: null },
  });
  assert.equal(P.planCatalogReleaseEdit({ ...document, plannedEnd: null },
    { ...version, releaseDate: '2028-03-02' }, 'jira', origin), undefined);
  const [clear] = plan({ ...version, releaseDate: undefined, releaseDateSet: false }, [document]).releaseMetadataUpdates;
  assert.deepEqual(clear.dates, { plannedEnd: null });
});

test('catalog release state syncs explicit transitions and preserves unsupported states', () => {
  for (const [system, catalogue, planned, released, unsupported] of [
    ['jira', version => ({ jiraProjectVersions: [version] }), { released: false }, { released: true }, {}],
    ['openproject', version => ({ openProjectPlanningCatalog: { versions: [version] } }),
      { status: 'open' }, { status: 'closed' }, { status: 'finished' }],
  ]) {
    const origin = 'https://planning.example.test';
    const version = { id: 8, name: 'Release' };
    const plan = (state, releases = []) => P.resolvePlanningRecords({
      boardId: 'board', system, origin, existing: { releases },
      records: P.sourceProjectPlanning(system, catalogue({ ...version, ...state }), ['releases']),
    });
    const [{ document }] = plan(planned).create;
    assert.ok(document.provenance.syncCatalogStateHash);
    const [closed] = plan(released, [document]).releaseMetadataUpdates;
    assert.equal(closed.state, 'released');
    assert.equal(closed.previousState, 'planned');
    assert.deepEqual(plan(unsupported, [document]).releaseMetadataUpdates, []);
    const releasedLocally = { ...document, state: 'released' };
    assert.deepEqual(P.planCatalogReleaseEdit(releasedLocally, { ...version, ...planned }, system, origin), {
      before: { state: 'planned' }, fields: { state: 'released' },
    });
    assert.equal(P.planCatalogReleaseEdit(releasedLocally, { ...version, ...unsupported }, system, origin), undefined);
    const cancelled = { ...document, state: 'cancelled' };
    assert.deepEqual(plan(released, [cancelled]).releaseMetadataUpdates, []);
    assert.equal(P.planCatalogReleaseEdit(cancelled, { ...version, ...planned }, system, origin), undefined);
    const { syncCatalogStateHash, ...legacyProvenance } = document.provenance;
    assert.deepEqual(plan(released, [{ ...document, provenance: legacyProvenance }]).releaseMetadataUpdates, []);
    assert.equal(plan(planned, [{ ...document, provenance: legacyProvenance }])
      .releaseMetadataUpdates[0].metadata.syncCatalogStateHash, syncCatalogStateHash);
  }
});

test('provider catalog edits retain their original baseline until the provider confirms them', () => {
  const { editReleaseCatalog, normalizeScrumRecord } = require('../models/lib/scrum');
  const origin = 'https://openproject.example.test';
  const version = { id: 8, name: 'Release', status: 'open', sharing: 'tree' };
  const plan = (version, releases = []) => P.resolvePlanningRecords({
    boardId: 'board', system: 'openproject', origin, existing: { releases },
    records: P.sourceProjectPlanning('openproject', { openProjectPlanningCatalog: { versions: [version] } }, ['releases']),
  });
  const [{ document }] = plan(version).create;
  const edits = { openProjectVersionLocked: true, openProjectVersionSharing: 'none' };
  const provenance = editReleaseCatalog(document.provenance, document.state, edits);
  const local = { ...document, ...normalizeScrumRecord('release', { provenance }) };
  assert.equal(provenance.openProjectVersionSharing, 'tree');
  assert.deepEqual(P.planCatalogReleaseEdit(local, version, 'openproject', origin), {
    before: { openProjectVersionLocked: false, openProjectVersionSharing: 'tree' }, fields: edits,
  });
  const closed = { ...version, status: 'closed', sharing: 'hierarchy' };
  assert.equal(P.planCatalogReleaseEdit(local, closed, 'openproject', origin), undefined);
  const [competing] = plan(closed, [local]).releaseMetadataUpdates;
  assert.equal(competing.metadata.openProjectVersionSharing, 'hierarchy');
  assert.equal(competing.metadata.syncCatalogEdits, undefined);
  assert.deepEqual(editReleaseCatalog({ ...provenance, ...competing.metadata }, 'planned', edits).syncCatalogEdits,
    provenance.syncCatalogEdits);
  const [confirmed] = plan({ ...version, status: 'locked', sharing: 'none' }, [local]).releaseMetadataUpdates;
  assert.deepEqual(confirmed.metadata.syncCatalogEdits, {});
  assert.throws(() => editReleaseCatalog(provenance, 'planned', { jiraArchived: true }), /Unsupported field/);
  assert.throws(() => editReleaseCatalog(document.provenance, 'released', { openProjectVersionLocked: true }), /planned releases/);
});

test('OpenProject project Sync updates planned sprint names and dates without overwriting local edits', () => {
  const date = value => new Date(value + 'T00:00:00Z');
  const sprint = (name, startDate, finishDate) => ({ id: 21, name, startDate, finishDate });
  const plan = (remote, sprints = []) => P.resolvePlanningRecords({
    boardId: 'board', system: 'openproject', origin: ORIGIN,
    existing: { sprints }, records: P.sourceProjectPlanning('openproject', {
      openProjectPlanningCatalog: { sprints: [remote] },
    }, ['sprint']),
  });
  const initial = plan(sprint('First', '2026-12-01', '2026-12-15')).create[0].document;
  const changed = sprint('Renamed', '2026-12-02', '2026-12-16');
  const [update] = plan(changed, [initial]).sprintMetadataUpdates;
  assert.deepEqual(update.changes, { name: 'Renamed', plannedStart: '2026-12-02', plannedEnd: '2026-12-16' });
  assert.equal(update.previous.plannedStart.toISOString(), '2026-12-01T00:00:00.000Z');
  const after = { ...initial, name: 'Renamed', plannedStart: date('2026-12-02'),
    plannedEnd: date('2026-12-16'), provenance: { ...initial.provenance, ...update.metadata } };
  assert.deepEqual(plan(changed, [after]).sprintMetadataUpdates, []);
  assert.deepEqual(plan(sprint('Renamed', '2026-12-02', null), [after]).sprintMetadataUpdates[0].changes,
    { plannedEnd: null });
  assert.deepEqual(plan(changed, [{ ...initial, state: 'active' }]).sprintMetadataUpdates, []);
  assert.deepEqual(plan(changed, [{ ...initial, name: 'Edited locally' }]).sprintMetadataUpdates[0].changes,
    { plannedStart: '2026-12-02', plannedEnd: '2026-12-16' });
  assert.deepEqual(plan(sprint('First', '2026-12-12', '2026-12-16'),
    [{ ...initial, plannedEnd: date('2026-12-09') }]).sprintMetadataUpdates, []);
  const older = { ...initial, provenance: { system: 'openproject', projectId: ORIGIN, recordId: '21' } };
  assert.deepEqual(plan(changed, [older]).sprintMetadataUpdates, []);
  const [baseline] = plan(sprint('First', '2026-12-01', '2026-12-15'), [older]).sprintMetadataUpdates;
  assert.deepEqual(baseline.changes, {});
  assert.equal(Object.keys(baseline.metadata).length, 3);
});

test('Jira project Sync tracks planned sprint goals and preserves timestamp precision', () => {
  const plan = (sprint, sprints = []) => P.resolvePlanningRecords({
    boardId: 'board', system: 'jira', origin: ORIGIN, existing: { sprints },
    records: P.sourceProjectPlanning('jira', { jiraProjectSprints: [sprint] }, ['sprint']),
  });
  const first = { id: 17, name: 'First', state: 'future', goal: 'Initial goal',
    startDate: '2026-12-01T12:15:00+02:00', endDate: '2026-12-15T12:15:00+02:00' };
  const existing = plan(first).create[0].document;
  const next = { ...first, name: 'Renamed', goal: '', startDate: '2026-12-02T12:15:00+02:00' };
  const changes = { name: 'Renamed', goal: '', plannedStart: '2026-12-02T10:15:00.000Z' };
  assert.deepEqual(plan(next, [existing]).sprintMetadataUpdates[0].changes, changes);
  const localGoal = plan(next, [{ ...existing, goal: 'Local change' }]).sprintMetadataUpdates[0];
  assert.deepEqual(localGoal.changes, { name: 'Renamed', plannedStart: '2026-12-02T10:15:00.000Z' });
  assert.equal(localGoal.metadata.syncCatalogGoalHash, undefined);
  const missingGoal = { ...next };
  delete missingGoal.goal;
  assert.equal(plan(missingGoal, [existing]).sprintMetadataUpdates[0].changes.goal, undefined);
  const malformedDates = { ...next, startDate: '2026-02-30T12:15:00+02:00', endDate: '2026-12-16T12:15:00' };
  const invalidDateChanges = plan(malformedDates, [existing]).sprintMetadataUpdates[0].changes;
  assert.deepEqual(invalidDateChanges, { name: 'Renamed', goal: '' });
  assert.deepEqual(plan({ ...next, state: 'closed' }, [existing]).sprintMetadataUpdates, []);
});

test('Jira future sprint write-back plans only locally changed fields with current source baselines', () => {
  const remote = { id: 17, name: 'Sprint', state: 'future', goal: 'Initial goal',
    startDate: '2028-03-01T10:00:00+02:00', endDate: '2028-03-14T10:00:00+02:00' };
  const existing = P.resolvePlanningRecords({ boardId: 'board', system: 'jira', origin: ORIGIN,
    existing: {}, records: P.sourceProjectPlanning('jira', { jiraProjectSprints: [remote] }, ['sprint']),
  }).create[0].document;
  const local = { ...existing, goal: '', plannedStart: new Date('2028-03-02T08:00:00.000Z') };
  const { before, fields } = P.planJiraCatalogSprintEdit(local, remote, ORIGIN);
  assert.deepEqual(fields, { goal: '', plannedStart: '2028-03-02T08:00:00.000Z' });
  assert.deepEqual(P.planJiraCatalogSprintEdits({ jiraProjectSprints: [remote] }, [local], ORIGIN)
    .map(edit => edit.change.fields), [fields]);
  assert.deepEqual(P.planJiraCatalogSprintEdits({ jiraProjectSprints: [remote] },
    [local, { ...local, _id: 'duplicate' }], ORIGIN), []);
  assert.deepEqual(P.planJiraCatalogSprintEdits({ jiraProjectSprints: [remote], jiraProjectSprintsUnavailable: true },
    [local], ORIGIN), []);
  assert.deepEqual(before, { goal: 'Initial goal', plannedStart: '2028-03-01T08:00:00.000Z',
    plannedEnd: '2028-03-14T08:00:00.000Z' });
  assert.deepEqual(P.planJiraCatalogSprintEdit(local, { ...remote, goal: 'Remote edit' }, ORIGIN).fields,
    { plannedStart: '2028-03-02T08:00:00.000Z' });
  assert.equal(P.planJiraCatalogSprintEdit(local, { ...remote, state: 'active' }, ORIGIN), undefined);
  assert.equal(P.planJiraCatalogSprintEdit({ ...existing, plannedStart: null }, remote, ORIGIN), undefined);
  assert.equal(P.planJiraCatalogSprintEdit({ ...existing, plannedStart: new Date('2028-03-20T08:00:00Z') }, remote, ORIGIN), undefined);
});
