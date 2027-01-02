'use strict';

const { createHash, randomBytes, scrypt, timingSafeEqual } = require('node:crypto');
const derive = require('node:util').promisify(scrypt);
const options = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

// The same server-generated credential is transported in a URL or via Basic.
async function feedVerifier(secret) {
  const salt = randomBytes(16);
  const key = await derive(secret, salt, 32, options);
  return `scrypt-v1:${salt.toString('hex')}:${key.toString('hex')}`;
}

async function newFeedCredential() {
  const secret = randomBytes(32).toString('base64url');
  return { secret, hash: await feedVerifier(secret) };
}

async function verifyFeedCredential(secret, hash) {
  if (typeof secret !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(secret) ||
      typeof hash !== 'string') return false;
  const match = /^scrypt-v1:([a-f0-9]{32}):([a-f0-9]{64})$/.exec(hash);
  if (match) {
    const key = await derive(secret, Buffer.from(match[1], 'hex'), 32, options);
    return timingSafeEqual(key, Buffer.from(match[2], 'hex'));
  }
  // Existing subscriptions used the digest of a random 256-bit bearer token.
  // Never create a legacy verifier or retry a malformed versioned record.
  if (!/^[a-f0-9]{64}$/.test(hash)) return false;
  const legacy = createHash('sha256').update(secret).digest();
  return timingSafeEqual(legacy, Buffer.from(hash, 'hex'));
}

module.exports = { newFeedCredential, verifyFeedCredential, feedVerifier };
