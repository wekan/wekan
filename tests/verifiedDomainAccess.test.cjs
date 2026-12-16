'use strict';
// DomainProofBleed, GHSA-mprq-vg65-wjvw

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { verifiedEmailAddresses, emailDomain, orgsToAutoAddForEmail } =
  require('../models/lib/orgAutoAddByDomain');
const { boardVisibilitySelectors } = require('../models/lib/boardVisibilitySelectors');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const users = read('models/users.js');
const server = read('server/models/users.js');
// Exercise the actual user helper and signup hook with a stub organization lookup.
const emailDomains = new Function('verifiedEmailAddresses', 'emailDomain',
  'return ({' + users.slice(users.indexOf('  emailDomains() {'), users.indexOf('  orgsUserBelongs()')) +
  '}).emailDomains')(verifiedEmailAddresses, emailDomain);
const autoAdd = new Function('verifiedEmailAddresses', 'orgsToAutoAddForEmail', 'ReactiveCache',
  server.slice(server.indexOf('const autoAddOrgsByDomain ='), server.indexOf('Accounts.onCreateUser(async')) +
  'return autoAddOrgsByDomain;')(verifiedEmailAddresses, orgsToAutoAddForEmail, {
  getOrgs: async () => ['own.example', 'other.example'].map(domain => ({
    _id: domain, orgAutoAddUsersWithDomainName: domain,
  })),
});

async function checkAccess(emails, expected) {
  const user = { emails, orgs: [{ orgId: 'explicit' }] };
  const clauses = boardVisibilitySelectors({ userId: 'u', emailDomains: emailDomains.call(user) });
  assert.deepEqual(clauses.filter(c => c.domains).map(c => c.domains.$elemMatch.domain.$in),
    expected.length ? [expected] : []);
  await autoAdd(user);
  assert.deepEqual(user.orgs.map(o => o.orgId), ['explicit', ...expected]);
}

test('absent, unverified and non-boolean claims confer no domain access', async () => {
  for (const verified of [false, undefined, null, 1, 'true']) {
    await checkAccess([{ address: 'a@other.example', verified }], []);
  }
  await checkAccess(undefined, []);
  await checkAccess([null, { verified: true, address: 42 }], []);
});

test('each address proves only its own domain, once', async () => {
  await checkAccess([
    { address: 'a@other.example', verified: false },
    { address: 'b@OWN.example', verified: true },
    { address: 'c@own.example', verified: true },
  ], ['own.example']);
});

test('domain shares and signup use the verified address paths', () => {
  assert.match(read('server/sharedTemplateTargets.js'), /user\.emailDomains\(\)/);
  assert.equal((server.match(/await autoAddOrgsByDomain\(user\)/g) || []).length, 2);
  for (const dir of ['models', 'server', 'client']) {
    for (const file of fs.readdirSync(path.join(__dirname, '..', dir), { recursive: true })) {
      if (!file.endsWith('.js')) continue;
      const source = read(path.join(dir, file));
      for (const [, value] of source.matchAll(/\bemailDomains:\s*([^,\n]+)/g)) {
        assert.match(value, /emailDomains\(\)|typeof .*emailDomains/, file);
      }
    }
  }
});
