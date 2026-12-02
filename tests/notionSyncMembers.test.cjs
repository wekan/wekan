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
