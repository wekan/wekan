'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { KanboardOperation, lookup, run } = require('../server/lib/kanboardOperation');

test('only the owner can pause, resume or cancel an active Kanboard transfer', async () => {
  const id = '12345678901234567';
  await run({ userId: 'owner' }, id, async job => {
    assert.equal(lookup('other', id), undefined);
    assert.equal(lookup('owner', id), job);
    job.control('pause');
    const pending = job.checkpoint();
    assert.equal(job.status().paused, true);
    job.control('resume');
    await pending;
    const retry = job.retry(30000, 1, false, true);
    assert.ok(job.control('retry').seconds > 0);
    job.control('cancel');
    await assert.rejects(retry, /cancelled/);
  });
  assert.equal(lookup('owner', id), undefined);
});

test('Kanboard timeouts retry twice, pause for intervention and never replay updates', async () => {
  const { kanboardAttempts } = await import('../models/lib/apiReadBackoff.js');
  const job = new KanboardOperation();
  const endpoint = 'https://kanboard.example/jsonrpc.php';
  const attempts = kanboardAttempts(endpoint, job);
  const timeout = Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' });
  for (const attempt of [1, 2, 3]) {
    const pending = attempts.failed(timeout);
    assert.equal(job.status().attempt, attempt);
    assert.equal(job.status().manual, attempt === 3);
    job.control('retry');
    await pending;
  }
  await assert.rejects(kanboardAttempts(endpoint, job, true).failed(timeout), /timeout/);
  await assert.rejects(attempts.failed(new Error('invalid')), /invalid/);
});

test('Kanboard shares long Retry-After deadlines only with requests to the same origin', async () => {
  const { kanboardAttempts, kanboardRetryDelay } = await import('../models/lib/apiReadBackoff.js');
  const date = new Date(Date.now() + 180000).toUTCString();
  const retryAfterMs = kanboardRetryDelay(new Headers({ 'Retry-After': date }));
  assert.ok(retryAfterMs > 170000);
  const error = Object.assign(new Error('limited'), { status: 429, retryAfterMs });
  await assert.rejects(kanboardAttempts('https://one.example').failed(error), /limited/);
  await assert.rejects(kanboardAttempts('https://one.example/file').before(), /rate limit/);
  await kanboardAttempts('https://two.example').before();
});
