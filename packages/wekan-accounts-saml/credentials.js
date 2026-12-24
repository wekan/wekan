'use strict';

const { createHash, randomBytes, timingSafeEqual } = require('node:crypto');

const challengePattern = /^[a-f0-9]{64}$/;
const verifierPattern = /^[A-Za-z0-9_-]{32,128}$/;
const requestLifetime = 8 * 60 * 60 * 1000;
const credentialLifetime = 5 * 60 * 1000;

function createSamlCredentials(now = Date.now, onVerifierMismatch, onReturnMismatch) {
  const attempts = new Map();

  function get(challenge) {
    const attempt = attempts.get(challenge);
    if (!attempt || attempt.expiresAt > now()) return attempt;
    attempts.delete(challenge);
    return undefined;
  }

  return {
    begin(challenge) {
      if (typeof challenge !== 'string' || !challengePattern.test(challenge) || get(challenge)) return;
      const at = now();
      for (const [key, attempt] of attempts) {
        if (attempt.expiresAt <= at) attempts.delete(key);
      }
      if (attempts.size >= 10000) return;
      const requestId = '_' + randomBytes(20).toString('hex');
      attempts.set(challenge, { requestId, expiresAt: at + requestLifetime });
      return requestId;
    },
    discard(challenge, requestId) {
      if (get(challenge)?.requestId === requestId) attempts.delete(challenge);
    },
    complete(challenge, profile) {
      const attempt = get(challenge);
      if (!attempt || attempt.profile || profile?.inResponseTo !== attempt.requestId) return false;
      // The initiator chooses the verifier. Require an independent proof
      // issued only to the browser returning the validated assertion.
      const credentialSecret = randomBytes(32);
      attempt.credentialSecret = credentialSecret;
      attempt.profile = profile;
      attempt.expiresAt = now() + credentialLifetime;
      return credentialSecret.toString('hex');
    },
    redeem(challenge, verifier, credentialSecret) {
      const attempt = get(challenge);
      if (!attempt?.profile || typeof verifier !== 'string' || !verifierPattern.test(verifier)) return;
      if (createHash('sha256').update(verifier).digest('hex') !== challenge) {
        try {
          onVerifierMismatch?.();
        } catch (error) { /* reporting must never break the denial */ }
        return;
      }
      if (typeof credentialSecret !== 'string' || !challengePattern.test(credentialSecret) ||
          !timingSafeEqual(attempt.credentialSecret, Buffer.from(credentialSecret, 'hex'))) {
        try {
          onReturnMismatch?.();
        } catch (error) { /* reporting must never break the denial */ }
        return;
      }
      attempts.delete(challenge);
      return attempt.profile;
    },
  };
}

module.exports = { createSamlCredentials };
