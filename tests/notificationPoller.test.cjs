'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { notificationPoller } = require('../server/lib/notificationPoller');

function clock() {
  let pending;
  return {
    setTimeout(run, delay) {
      assert.equal(pending, undefined, 'only one timer per worker');
      pending = { run, delay };
      return pending;
    },
    clearTimeout(timer) {
      assert.equal(timer, pending);
      pending = undefined;
    },
    delay: () => pending?.delay,
    tick() {
      const { run } = pending;
      pending = undefined;
      return run();
    },
  };
}

test('empty scans back off, work and errors restore fast polling', async () => {
  const timers = clock(), errors = [];
  let rows = 0;
  const worker = notificationPoller(timers, async () => {
    if (rows < 0) throw new Error('offline');
    return rows;
  }, error => errors.push(error.message));
  await worker.run();
  for (const delay of [2000, 4000, 8000, 16000, 30000, 30000]) {
    assert.equal(timers.delay(), delay);
    await timers.tick();
  }
  rows = 100;
  await timers.tick();
  assert.equal(timers.delay(), 1000);
  rows = 0;
  await timers.tick();
  rows = -1;
  await timers.tick();
  assert.deepEqual(errors, ['offline']);
  assert.equal(timers.delay(), 1000);
});

test('enqueue shortens an idle wait and cannot overlap a running scan', async () => {
  const timers = clock();
  let resolve;
  const worker = notificationPoller(timers, () => new Promise(done => { resolve = done; }),
    assert.fail, { maxIdle: 5000 });
  const first = worker.run();
  resolve(false);
  await first;
  worker.wake();
  worker.wake();
  assert.equal(timers.delay(), 1000);
  const busy = timers.tick();
  worker.wake();
  assert.equal(timers.delay(), undefined);
  resolve(false);
  await busy;
  assert.equal(timers.delay(), 1000);
});

test('explicit recovery interval stays fixed even when idle', async () => {
  const timers = clock();
  const worker = notificationPoller(timers, async () => 0, assert.fail,
    { interval: 45000, maxIdle: 45000 });
  await worker.run();
  assert.equal(timers.delay(), 45000);
});
