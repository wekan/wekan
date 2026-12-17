const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const { test } = require('node:test');

test('Snap recovery checks the ZIP layout and rejects mismatched packages', () => {
  const result = spawnSync('python3', ['-B', 'tests/verify-snap-bundle.py'], {
    cwd: path.resolve(__dirname, '..'), encoding: 'utf8', stdio: 'pipe', timeout: 30000,
  });
  assert.equal(result.status, 0, result.stdout + result.stderr);
});
