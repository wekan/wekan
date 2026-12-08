const assert = require('node:assert/strict');
const { test } = require('node:test');
const { verifiedMemberIds, planNotionSyncMembers } = require('../models/lib/notionSyncMembers');

test('Notion Sync only owns members it adds and preserves local or unresolved memberships', () => {
  const ids = verifiedMemberIds([
    { _id: 'one', emails: [{ address: 'One@example.org', verified: true }] },
    { _id: 'local', emails: [{ address: 'local@example.org', verified: true }] },
    { _id: 'unverified', emails: [{ address: 'private@example.org', verified: false }] },
  ]);
  const card = { members: ['local'] };
  const added = planNotionSyncMembers(card, {
    emails: ['one@example.org', 'local@example.org', 'private@example.org'], complete: true,
  }, ids);
  assert.deepEqual(added, { members: ['local', 'one'], notionSyncedMemberIds: ['one'] });
  assert.equal(planNotionSyncMembers(added, { emails: [], complete: false }, ids), null);
  assert.deepEqual(planNotionSyncMembers(added, { emails: [], complete: true }, ids), {
    members: ['local'], notionSyncedMemberIds: [],
  });
});

test('assignee snapshots distinguish clears, omitted assignees and partially visible email addresses', () => {
  const { assigneeEmailSnapshots } = require('../models/lib/notionSyncMembers');
  const snapshots = assigneeEmailSnapshots([
    { id: 'missing' }, { id: 'clear', assignees: [] },
    { id: 'mixed', assignees: [{ email: ' Member@Example.test ' }, { email: 'member@example.test' },
      { email: 'bad email' }, { username: 'Hidden' }] },
  ], 'id', task => task.assignees);
  assert.equal(snapshots.has('missing'), false);
  assert.deepEqual(snapshots.get('clear'), { emails: [], complete: true });
  assert.deepEqual(snapshots.get('mixed'), { emails: ['member@example.test'], complete: false });
});
