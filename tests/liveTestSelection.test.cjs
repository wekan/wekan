'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { test } = require('node:test');

test('an unknown live test stops the entire selection before any test runs', () => {
  const runner = path.join(__dirname, '../releases/live-tests/run.mjs');
  for (const names of [
    ['openproject-calculaton-recovery'],
    ['openproject-cost-summary', 'openproject-calculaton-recovery'],
  ]) {
    const run = spawnSync(process.execPath, [runner, ...names], { encoding: 'utf8' });
    assert.equal(run.status, 1, run.stderr);
    assert.match(run.stderr, /Unknown live test:.*openproject-calculaton-recovery/);
    assert.match(run.stderr, /Available tests:.*openproject-custom-field-objects/);
    assert.equal(run.stdout, '');
  }
});
