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
  assert.equal(credentials.complete(first.challenge, first.profile), true);
  assert.equal(credentials.redeem(first.challenge), undefined);
  assert.deepEqual(mismatches, []);
  assert.equal(credentials.redeem(first.challenge, second.verifier), undefined);
  assert.deepEqual(mismatches, [[]]);
  assert.equal(credentials.redeem(first.challenge, first.verifier), first.profile);
  assert.equal(credentials.redeem(first.challenge, first.verifier), undefined);
});

test('SAML discards expired requests and credentials', () => {
  let now = 0;
  const credentials = createSamlCredentials(() => now);
  const pending = browserAttempt(credentials);
  now += 8 * 60 * 60 * 1000;
  assert.equal(credentials.complete(pending.challenge, pending.profile), false);
  const ready = browserAttempt(credentials);
  assert.equal(credentials.complete(ready.challenge, ready.profile), true);
  now += 5 * 60 * 1000;
  assert.equal(credentials.redeem(ready.challenge, ready.verifier), undefined);
});
