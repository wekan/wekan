'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash, randomBytes } = require('node:crypto');
const { createSamlCredentials } = require('../packages/wekan-accounts-saml/credentials');

function browserAttempt(credentials) {
  const verifier = randomBytes(32).toString('hex');
  const challenge = createHash('sha256').update(verifier).digest('hex');
  const requestId = credentials.begin(challenge);
  assert.ok(requestId);
  return { verifier, challenge, profile: { inResponseTo: requestId } };
}

test('SamlBrowserBleed: SAML exchanges a response once in the initiating browser', () => {
  const mismatches = [];
  const credentials = createSamlCredentials(Date.now, (...details) => {
    mismatches.push(details);
    throw new Error('reporting unavailable');
  });
  const first = browserAttempt(credentials);
  const second = browserAttempt(credentials);
  assert.equal(credentials.begin(first.challenge), undefined);
  assert.equal(credentials.redeem(first.challenge, first.verifier), undefined);
  assert.equal(credentials.complete(first.challenge, second.profile), false);
  const secret = credentials.complete(first.challenge, first.profile);
  assert.match(secret, /^[a-f0-9]{64}$/);
  assert.equal(credentials.redeem(first.challenge), undefined);
  assert.deepEqual(mismatches, []);
  assert.equal(credentials.redeem(first.challenge, second.verifier, secret), undefined);
  assert.deepEqual(mismatches, [[]]);
  assert.equal(credentials.redeem(first.challenge, first.verifier, secret), first.profile);
  assert.equal(credentials.redeem(first.challenge, first.verifier, secret), undefined);
});

test('SAML discards expired requests and credentials', () => {
  let now = 0;
  const credentials = createSamlCredentials(() => now);
  const pending = browserAttempt(credentials);
  now += 8 * 60 * 60 * 1000;
  assert.equal(credentials.complete(pending.challenge, pending.profile), false);
  const ready = browserAttempt(credentials);
  const secret = credentials.complete(ready.challenge, ready.profile);
  assert.ok(secret);
  now += 5 * 60 * 1000;
  assert.equal(credentials.redeem(ready.challenge, ready.verifier, secret), undefined);
});

test('SamlReturnBleed: neither browser proof alone or from another attempt is sufficient', () => {
  const events = [];
  const credentials = createSamlCredentials(Date.now, undefined, (...details) => {
    events.push(details);
    throw new Error('logging unavailable');
  });
  const a = browserAttempt(credentials);
  const b = browserAttempt(credentials);
  const first = credentials.complete(a.challenge, a.profile);
  const second = credentials.complete(b.challenge, b.profile);
  assert.notEqual(first, second);
  assert.equal(credentials.complete(a.challenge, a.profile), false);
  assert.equal(credentials.redeem(a.challenge, undefined, first), undefined);
  for (const invalid of [undefined, null, {}, '', 'short', a.challenge, second]) {
    assert.equal(credentials.redeem(a.challenge, a.verifier, invalid), undefined);
    assert.deepEqual(events.pop(), []);
  }
  assert.equal(credentials.redeem(a.challenge, a.verifier, first), a.profile);
  assert.equal(credentials.redeem(a.challenge, a.verifier, first), undefined);
  assert.equal(credentials.redeem(b.challenge, b.verifier, second), b.profile);
});
