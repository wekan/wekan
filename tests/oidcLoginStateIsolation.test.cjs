'use strict';
// Regression coverage for OidcEmailBleed.

// Plain-Node unit test (no Meteor) for #4897 — OAuth2/OIDC users intermittently
// showing stale, missing or ANOTHER user's data. It guards OidcRaceBleed
// (GHSA-6944-p22h-3qpx, https://wekan.fi/hall-of-fame/oidcracebleed/): two
// concurrent logins sharing one serviceData could give one user another's
// account.
// Run: node tests/oidcLoginStateIsolation.test.cjs
//
// Root cause: packages/wekan-oidc kept per-login state in shared module-level /
// implicit-global variables:
//   * oidc_server.js declared `var profile = {}; var serviceData = {};
//     var userinfo = {};` at MODULE scope, so every login of every user reused
//     the same three objects. Fields not overwritten by the current login
//     leaked in from the previous login (refreshToken, whitelisted id-token
//     claims, email under provider-specific branches), and two logins running
//     concurrently (the handler awaits the token, userinfo and two
//     Meteor.callAsync calls) interleaved writes so a user could be
//     created/updated with another user's id/email/username.
//   * loginHandler.js used implicit globals (teamArray, orgArray, isAdmin,
//     teams, orgs, user_email, ...) and a `users` collection global leaked by
//     the caller, with the same cross-login contamination under concurrency.
//
// This test checks BOTH layers:
//   1. Source-level guard on oidc_server.js (an ES module we cannot require
//      from plain Node): per-login state must be declared INSIDE the
//      OAuth.registerService callback, never at module scope.
//   2. Behavioral tests on loginHandler.js (plain CommonJS): concurrent calls
//      must not contaminate each other, and the collection must be addressed
//      via Meteor.users instead of a leaked `users` global.

const assert = require('assert');
const fs = require('fs');
const path = require('path');

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log('  ok -', name);
}
async function testAsync(name, fn) {
  await fn();
  passed += 1;
  console.log('  ok -', name);
}

// --- 1. Source-level guards on oidc_server.js --------------------------------

const oidcServerPath = path.join(
  __dirname, '..', 'packages', 'wekan-oidc', 'oidc_server.js');
const oidcServerSrc = fs.readFileSync(oidcServerPath, 'utf8');
const registerIdx = oidcServerSrc.indexOf("OAuth.registerService('oidc'");

test('POSITIVE: oidc_server.js registers the oidc OAuth service', () => {
  assert.ok(registerIdx > -1, 'OAuth.registerService(\'oidc\' not found');
});

test('POSITIVE: profile/serviceData/userinfo are declared INSIDE the login handler', () => {
  for (const name of ['profile', 'serviceData', 'userinfo']) {
    const decl = new RegExp(`(?:var|let|const)\\s+${name}\\s*=\\s*\\{\\}`);
    const m = decl.exec(oidcServerSrc);
    assert.ok(m, `no fresh-object declaration found for ${name}`);
    assert.ok(
      m.index > registerIdx,
      `${name} is declared at module scope (index ${m.index} before ` +
        `registerService at ${registerIdx}); per-login state would be shared ` +
        'between all OIDC logins (#4897)',
    );
  }
});

test('NEGATIVE: no module-scope mutable login-state objects before registerService', () => {
  const head = oidcServerSrc.slice(0, registerIdx);
  assert.ok(
    !/(?:var|let|const)\s+(?:profile|serviceData|userinfo)\s*=/.test(head),
    'login state must not be declared before OAuth.registerService',
  );
});

test('NEGATIVE: no implicit-global `user =` / `users =` assignments remain', () => {
  // An assignment like `users= Meteor.users` or `user = await ...` without a
  // declaration keyword creates a true global shared by concurrent logins.
  const bareAssign = /^\s*users?\s*=[^=]/m;
  assert.ok(
    !bareAssign.test(oidcServerSrc),
    'found a bare user/users assignment (implicit global) in oidc_server.js',
  );
  assert.ok(
    /const user = await Meteor\.users\.findOneAsync/.test(oidcServerSrc),
    'expected the user lookups to be const-scoped Meteor.users.findOneAsync calls',
  );
});

// --- 2. Behavioral tests on loginHandler.js ----------------------------------

const loginHandlerPath = path.join(
  __dirname, '..', 'packages', 'wekan-oidc', 'loginHandler.js');

test('NEGATIVE: loginHandler no longer relies on a leaked `users` global', () => {
  const src = fs.readFileSync(loginHandlerPath, 'utf8');
  assert.ok(
    !/await\s+users\./.test(src),
    'loginHandler.js still calls the leaked `users` global; it must use Meteor.users',
  );
  assert.ok(
    /Meteor\.users\.updateAsync/.test(src),
    'loginHandler.js should update via Meteor.users.updateAsync',
  );
});

// Stub the Meteor and the app’s group lookup bridge the handler expects, recording every
// Users-collection write per user id.
const updatesByUser = {};
function resetUpdates() {
  for (const k of Object.keys(updatesByUser)) delete updatesByUser[k];
}
const tick = () => new Promise((resolve) => setImmediate(resolve));

global.Meteor = {
  users: {
    async updateAsync(selector, modifier) {
      await tick(); // widen the interleaving window, like a real DB write
      const id = selector._id || selector;
      (updatesByUser[id] = updatesByUser[id] || [])
        .push(modifier);
    },
    // The teams before the push, for the team-board sync (#4178).
    async findOneAsync(selector) {
      await tick();
      return { _id: selector._id, teams: [] };
    },
  },
  async callAsync(...args) {
    await tick();
    groupCalls.push(args);
  },
};
const groupCalls = [];
global.__wekanFindOidcGroup = async (isOrg, name) => {
  await tick();
  if (isOrg && name === 'engineering') {
    return { _id: 'org-engineering', orgAutoAddUsersWithDomainName: 'example.org' };
  }
  if (name !== 'missing') return { _id: (isOrg ? 'org-' : 'team-') + name };
};
// #4178: the app's team-board sync, reached through a global by the package.
const boardSyncCalls = [];
global.__wekanAddUserToTeamBoards = async (userId, before, after) => {
  await tick();
  boardSyncCalls.push({ userId, before, after: after.map(t => t.teamId) });
};

// Deliberately NO global.users: before the fix loginHandler depended on the
// caller leaking `users = Meteor.users` into the global scope, so calling any
// updater here would throw ReferenceError.

const {
  addGroupsWithAttributes,
  addEmail,
  changeFullname,
  changeUsername,
} = require('../packages/wekan-oidc/loginHandler');

(async () => {
  await testAsync('POSITIVE: two CONCURRENT logins keep their teams/admin flags apart', async () => {
    resetUpdates();
    const userA = { _id: 'userA', teams: [], orgs: [] };
    const userB = { _id: 'userB', teams: [], orgs: [] };
    await Promise.all([
      addGroupsWithAttributes(userA, [{ displayName: 'alpha', isAdmin: true }]),
      addGroupsWithAttributes(userB, [{ displayName: 'beta' }]),
    ]);

    const teamsPushedTo = (id) => {
      const push = updatesByUser[id].find((m) => m.$addToSet && m.$addToSet.teams);
      return push.$addToSet.teams.$each.map((t) => t.teamId);
    };
    // Before the fix teamArray/isAdmin were implicit globals: the interleaved
    // logins pushed each other's teams and admin flags onto the same arrays.
    assert.deepStrictEqual(teamsPushedTo('userA'), ['team-alpha']);
    assert.deepStrictEqual(teamsPushedTo('userB'), ['team-beta']);
    // ...and each login's new team is followed by ITS boards (#4178).
    const synced = id => boardSyncCalls.filter(call => call.userId === id).map(call => call.after);
    assert.deepStrictEqual(synced('userA'), [['team-alpha']]);
    assert.deepStrictEqual(synced('userB'), [['team-beta']]);

    const isAdminSet = (id) => {
      const set = updatesByUser[id].find(
        (m) => m.$set && 'isAdmin' in m.$set);
      return set.$set.isAdmin;
    };
    assert.strictEqual(isAdminSet('userA'), true);
    assert.strictEqual(isAdminSet('userB'), false,
      'userB inherited userA\'s admin flag — shared login state (#4897)');
  });

  await testAsync('Keycloak group names add existing teams and leave their settings alone', async () => {
    resetUpdates();
    const before = groupCalls.length;
    const user = { _id: 'keycloak-user', teams: [{ teamId: 'team-existing' }] };
    await addGroupsWithAttributes(user, ['existing', 'new', 'new', 'missing', null,
      { displayName: { $ne: null } }]);
    const changes = updatesByUser[user._id];
    assert.deepStrictEqual(changes.find(update => update.$addToSet).$addToSet.teams.$each,
      [{ teamId: 'team-new', teamDisplayName: 'new' }]);
    assert.ok(!changes.some(update => update.$set && 'isAdmin' in update.$set));
    assert.strictEqual(groupCalls.length, before);
  });

  await testAsync('attributed organization updates preserve the domain and named admin policy', async () => {
    resetUpdates();
    const user = { _id: 'org-user', orgs: [{ orgId: 'org-engineering' }] };
    await addGroupsWithAttributes(user, [{
      displayName: 'engineering', isOrganisation: true, isAdmin: true,
      website: 'https://engineering.example', isActive: true,
    }], false);
    assert.deepStrictEqual(groupCalls.at(-1), ['setOrgAllFieldsFromOidc',
      { _id: 'org-engineering', orgAutoAddUsersWithDomainName: 'example.org' },
      'engineering', 'engineering', 'engineering', 'example.org', 'https://engineering.example', true]);
    assert.ok(!updatesByUser[user._id].some(update => update.$set && 'isAdmin' in update.$set));
  });

  await testAsync('POSITIVE: two CONCURRENT addEmail calls write each email to its own user', async () => {
    resetUpdates();
    await Promise.all([
      addEmail({ _id: 'userA', emails: [] }, 'a@example.com'),
      addEmail({ _id: 'userB', emails: [] }, 'b@example.com'),
    ]);
    const emailsSetOn = (id) =>
      updatesByUser[id][0].$set.emails.map((e) => e.address);
    assert.deepStrictEqual(emailsSetOn('userA'), ['a@example.com']);
    assert.deepStrictEqual(emailsSetOn('userB'), ['b@example.com']);
  });

  await testAsync('OIDC propagation requires explicit verification for new and reordered addresses', async () => {
    const calls = fs.readdirSync(path.dirname(oidcServerPath))
      .filter(file => file.endsWith('.js'))
      .flatMap(file => fs.readFileSync(path.join(path.dirname(oidcServerPath), file), 'utf8')
        .match(/\baddEmail\s*\([^)]*\)/g) || []);
    assert.deepStrictEqual(calls, ['addEmail(user, info.email, info.email_verified)']);
    resetUpdates();
    for (const invalid of [[], {}, null, '  ']) {
      await addEmail({ _id: 'userA' }, invalid, true);
    }
    assert.strictEqual(updatesByUser.userA, undefined);
    await addEmail({ _id: 'userA' }, ['User@example.com', 'other@example.com'], false);
    assert.deepStrictEqual(updatesByUser.userA[0].$set.emails, [
      { address: 'user@example.com', verified: false },
    ]);
    const primary = { address: 'primary@example.com', verified: true };
    const secondary = { address: 'other@example.com', verified: false };
    for (const claim of [undefined, false, 'false', 'true', 1, true]) {
      for (const emails of [[], [primary, secondary], [secondary]]) {
        resetUpdates();
        await addEmail({ _id: 'userA', emails }, 'Other@Example.com', claim);
        const updated = updatesByUser.userA?.[0].$set.emails;
        if (emails[0] === secondary && claim !== true) assert.strictEqual(updated, undefined);
        assert.deepStrictEqual(updated || emails, [
          { ...secondary, verified: claim === true },
          ...(emails.includes(primary) ? [primary] : []),
        ]);
      }
    }
    resetUpdates();
    await addEmail({ _id: 'userA', emails: [secondary, primary] }, 'PRIMARY@example.com', false);
    assert.deepStrictEqual(updatesByUser.userA[0].$set.emails, [primary, secondary]);
  });

  await testAsync('POSITIVE: addEmail moves a known secondary email to the front, verified', async () => {
    resetUpdates();
    await addEmail(
      {
        _id: 'userA',
        emails: [
          { address: 'old@example.com', verified: true },
          { address: 'new@example.com', verified: false },
        ],
      },
      'new@example.com',
      true,
    );
    const set = updatesByUser.userA[0].$set.emails;
    assert.strictEqual(set[0].address, 'new@example.com');
    assert.strictEqual(set[0].verified, true);
    assert.strictEqual(set.length, 2);
  });

  await testAsync('NEGATIVE: addEmail does NOT rewrite emails when the address is already primary', async () => {
    resetUpdates();
    await addEmail(
      { _id: 'userA', emails: [{ address: 'same@example.com', verified: true }] },
      'same@example.com',
    );
    assert.strictEqual(updatesByUser.userA, undefined,
      'no update expected when the OIDC email is already the primary one');
  });

  await testAsync('POSITIVE: changeUsername/changeFullname update the right fields when changed', async () => {
    resetUpdates();
    await changeUsername({ _id: 'userA', username: 'old' }, 'new');
    await changeFullname(
      { _id: 'userA', username: 'new', profile: { fullname: 'Old Name' } },
      'New Name',
    );
    assert.deepStrictEqual(updatesByUser.userA[0], { $set: { username: 'new' } });
    assert.deepStrictEqual(updatesByUser.userA[1], {
      $set: { 'profile.fullname': 'New Name' },
    });
  });

  await testAsync('NEGATIVE: changeUsername/changeFullname skip the write when nothing changed', async () => {
    resetUpdates();
    await changeUsername({ _id: 'userA', username: 'same' }, 'same');
    await changeFullname(
      { _id: 'userA', profile: { fullname: 'Same Name' } },
      'Same Name',
    );
    assert.strictEqual(updatesByUser.userA, undefined,
      'no update expected when the OIDC values match the stored ones');
  });

  console.log(`\n${passed} passing`);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
