'use strict';

// Nextcloud Deck import field fidelity (models/lib/externalParsers.js).
// Run: node tests/deckImport.test.cjs
//
// The Deck parser used to keep title, description, due date, one assignee and
// label names. It now keeps every assignee, comments embedded from the OCS
// comments API, archive state, done and creation times and the stack/card
// order; trashed stacks and cards are skipped rather than resurrected, and
// sharing rules and attachments are reported as losses. ACL entries never
// become board members: a file naming a user must not grant them access.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

async function main() {
  const { parseNextcloudDeck } = await import('../models/lib/externalParsers.js');
  const { planImportedTask } = await import('../models/lib/importedTaskPlan.js');
  const fixture = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/import-formats/deck.json')));
  const expected = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/import-formats/expectations.json')));

  const parsed = parseNextcloudDeck(fixture);
  assert.equal(parsed.tasks.length, 1, 'the trashed card is skipped');
  const [task] = parsed.tasks;
  assert.equal(task.title, expected.title);
  assert.equal(task.description, expected.description);
  assert.equal(task.owner_username, 'deck-a');
  assert.deepEqual(task.assignees, ['deck-b']);
  assert.equal(task.requested_by, 'deck-owner');
  // A Deck label keeps its color, onto the board label.
  assert.deepEqual(task.tags, [{ name: expected.label, color: '0082c9' }]);
  const { planImportedLabels } = await import('../models/lib/importedTaskPlan.js');
  assert.deepEqual(planImportedLabels([task]), [{ name: expected.label, color: '#0082c9' }]);
  // Negative: a label with no color is its name, black on the board as before.
  const plain = parseNextcloudDeck({ title: 'B', stacks: [{ title: 'S', cards: [{ title: 'C', labels: [{ title: 'Plain' }] }] }] });
  assert.deepEqual(plain.tasks[0].tags, ['Plain']);
  assert.deepEqual(planImportedLabels(plain.tasks), [{ name: 'Plain', color: 'black' }]);
  assert.deepEqual(parsed.warnings, [{ path: '/stacks/0/cards', reason: '1 deleted card(s) skipped' }]);
  assert.deepEqual(parsed.unsupported.map(u => u.path), ['/acl']);
  // Each listed attachment is downloaded from Deck's attachment endpoint.
  assert.deepEqual(task.attachments, [{ name: 'audit.txt', deck: { boardId: 1, stackId: 1, cardId: task.attachments[0].deck.cardId, id: 1, type: 'file' } }]);

  const plan = planImportedTask(task, { members: { 'deck-a': 'uA', 'deck-b': 'uB', 'deck-guest': 'uG' } });
  assert.deepEqual(plan.memberIds, ['uA', 'uB'], 'assignees become members; the ACL guest does not');
  assert.equal(plan.card.createdAt.toISOString(), '2026-09-01T00:00:00.000Z');
  assert.equal(plan.card.archived, false);
  assert.equal(plan.card.endAt, undefined, 'done: null is not a completion date');
  assert.deepEqual(plan.comments.map(c => [c.text, c.createdAt.toISOString()]),
    [[`deck-user: ${expected.comment}`, '2026-09-30T12:34:56.000Z']]);

  // Order, archive, done and trashed stacks.
  const ordered = parseNextcloudDeck({
    board: { title: 'B' },
    stacks: [
      { title: 'Later', order: 2, cards: [] },
      { title: 'Gone', order: 0, deletedAt: 5, cards: [{ title: 'ghost' }] },
      { title: 'First', order: 1, cards: [
        { title: 'second', order: 9, archived: true, done: '2026-09-30T12:34:56+00:00' },
        { title: 'first', order: 1, labels: ['plain'] },
      ] },
    ],
  });
  assert.deepEqual(ordered.columns.map(c => c.title), ['First', 'Later']);
  assert.deepEqual(ordered.tasks.map(t => t.title), ['first', 'second']);
  assert.equal(ordered.tasks[1].archived, true);
  assert.equal(planImportedTask(ordered.tasks[1]).card.endAt.toISOString(), '2026-09-30T12:34:56.000Z');
  assert.deepEqual(ordered.tasks[0].tags, ['plain']);
  assert.deepEqual(ordered.warnings, [{ path: '/stacks', reason: '1 deleted stack(s) skipped' }]);

  const duplicateNames = parseNextcloudDeck({ stacks: [
    { title: 'Review', order: 2, cards: [{ title: 'Later card' }] },
    { title: 'Review', order: 1, cards: [{ title: 'First card' }] },
  ] });
  assert.deepEqual(duplicateNames.columns.map(column => column.title), ['Review', 'Review']);
  assert.deepEqual(duplicateNames.tasks.map(task => [task.title, task.column_index]), [
    ['First card', 0], ['Later card', 1],
  ]);

  const mapped = parseNextcloudDeck({ stacks: [
    { id: 13, title: 'Review', order: 2 },
    { id: 10, title: 'Deleted', order: 0, deletedAt: 123 },
    { id: '12', title: 'Review', order: 1 },
    { id: 14, title: 'Empty', order: 3 },
  ] });
  assert.deepEqual(mapped.importStatusIds, { 0: '12', 1: '13', 2: '14' });
  assert.deepEqual(parseNextcloudDeck({ stacks: [
    { id: 1 }, { id: '1' }, { id: '2/3' }, { id: 0 }, { id: Number.MAX_SAFE_INTEGER + 1 },
  ] }).importStatusIds, {});

  const { plannedApiImportSource } = require('../models/lib/listSyncSourceIdentity');
  const url = 'https://cloud.example.test/nextcloud';
  const deckSource = (id, server = url) => plannedApiImportSource('deck', server, id);
  assert.deepEqual(deckSource('7', url + '/'), { type: 'deck', url, projectKey: '7' });
  for (const id of ['7/12', '0', '01', '12345678901234567', 7]) assert.equal(deckSource(id), undefined);
  assert.equal(deckSource('7', url + '?token=test'), undefined);

  // Negative: malformed members and comments are ignored, not thrown on.
  const odd = parseNextcloudDeck({ stacks: [{ title: 'S', cards: [{ assignedUsers: [null, {}, 'plain-uid'], comments: 'x', archived: 'true', attachmentCount: 2 }] }] });
  assert.equal(odd.tasks[0].owner_username, 'plain-uid');
  assert.deepEqual(odd.tasks[0].comments, []);
  assert.equal(odd.tasks[0].archived, false, 'only a real boolean archives');
  assert.match(odd.unsupported[0].reason, /^2 attachment\(s\) not listed in the export/, 'a count names nothing to download');
  assert.deepEqual(parseNextcloudDeck({}).tasks, []);

  const { fetchForSync } = await import('../models/lib/apiImport/deck.js');
  const credentials = { url: 'https://deck.example/cloud', username: 'operator', token: 'app-password' };
  const makeCard = (id, assignedUsers) => ({ id, stackId: 7, title: 'Card', assignedUsers });
  const assignee = (cardId, uid, type = 0) => ({ cardId, type, participant: { uid } });
  const cards = [
    makeCard(21, [assignee(21, 'pat@example.test'), assignee(21, 'team', 1)]),
    makeCard(22, [assignee(22, 'pat@example.test'), assignee(22, 'hidden')]),
    makeCard(23, []),
    makeCard(24, null),
    makeCard(25, [assignee(25, '..'), assignee(25, 'path/other'), assignee(15, 'wrong-card')]),
    makeCard(26, [assignee(26, 'wrong-user'), assignee(26, 'disabled')]),
    { ...makeCard(27, [assignee(27, 'deleted')]), deletedAt: 1 },
  ];
  const lookups = [];
  const request = async (address, { headers }) => {
    const url = new URL(address);
    assert.equal(url.origin, 'https://deck.example');
    assert.equal(headers.Authorization, 'Basic ' + Buffer.from('operator:app-password').toString('base64'));
    assert.equal(headers['OCS-APIRequest'], 'true');
    const boardPath = '/cloud/index.php/apps/deck/api/v1.0/boards/5';
    if (url.pathname === boardPath) return { id: 5, title: 'Board' };
    if (url.pathname === boardPath + '/stacks') return [{ id: 7, boardId: 5, cards }];
    const userPath = '/cloud/ocs/v1.php/cloud/users/';
    assert.ok(url.pathname.startsWith(userPath));
    assert.equal(url.searchParams.get('format'), 'json');
    const lookup = url.pathname.slice(userPath.length);
    lookups.push(lookup);
    if (lookup === 'hidden') return { ocs: { meta: { statuscode: 404 }, data: [] } };
    const profiles = {
      'pat%40example.test': { id: 'pat@example.test', email: 'Pat@Example.Test', enabled: true },
      'wrong-user': { id: 'other', email: 'other@example.test' },
      disabled: { id: 'disabled', email: 'disabled@example.test', enabled: false },
    };
    return { ocs: { meta: { statuscode: 100 }, data: profiles[lookup] } };
  };
  assert.equal((await fetchForSync(credentials, '5', request, ['title'])).memberSnapshots, undefined);
  assert.deepEqual(lookups, []);
  const synced = await fetchForSync(credentials, '5', request, ['deckPeople']);
  assert.deepEqual(lookups, ['pat%40example.test', 'hidden', 'wrong-user', 'disabled']);
  assert.deepEqual(synced.memberSnapshots, new Map([
    ['21', { emails: ['pat@example.test'], complete: false }],
    ['22', { emails: ['pat@example.test'], complete: false }],
    ['23', { emails: [], complete: true }],
    ['25', { emails: [], complete: false }],
    ['26', { emails: [], complete: false }],
  ]));

  console.log('  ok - Deck assignees, comments, order, archive/done state and losses import');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
