'use strict';

// Test the production workspace-lock cleanup against simulated Docker labels.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const root = path.join(__dirname, '..');
const script = fs.readFileSync(path.join(root, 'releases/db-conformance.sh'), 'utf8');

let passed = 0;
function test(name, fn) { fn(); passed += 1; console.log('  ok -', name); }

console.log('dbConformanceStaleContainers:');

test('every container and network the script makes is labelled with its run', () => {
  const runs = script.match(/docker_exec run -d [^\n]*/g) || [];
  assert.ok(runs.length >= 2, 'the database and FerretDB 2 containers');
  for (const r of runs) assert.match(r, /--label "\$OWNER_LABEL"/, r);
  const nets = script.match(/docker_exec network create [^\n]*/g) || [];
  assert.ok(nets.length >= 1);
  for (const n of nets) assert.match(n, /--label "\$OWNER_LABEL"/, n);
  assert.match(script, /OWNER_LABEL="\$OWNER_LABEL_KEY=\$\{run_lock##\*\/\}"/);
});

test('negative: nothing is removed without asking whether its run has ended', () => {
  assert.match(script, /stale="\$\(left_behind container /);
  assert.match(script, /stale_nets="\$\(left_behind network /);
  assert.doesNotMatch(script, /stale="\$\(docker_exec ps/, 'the old unconditional removal');
});

const start = script.indexOf('left_behind() {');
const end = script.indexOf('# shellcheck disable=SC2046', start);
const cleanup = script.slice(start, end);
const tmp = fs.mkdtempSync(path.join(root, '.tools', 'tmp', 'conformance-lock-test-'));
try {
  for (const owner of ['2026-12-10_00-00-00.active', '2026-12-10_00-00-00.ended1']) {
    fs.writeFileSync(path.join(tmp, owner), '');
  }
  const fixture = `
    OWNER_LABEL_KEY=wekan.conformance.run
    RUN_LOCK_DIR=$1
    run_lock=$2
    docker_exec() {
      case "$*" in
        *active) echo '2026-12-10_00-00-00.active';;
        *ended) echo '2026-12-10_00-00-00.ended1';;
        *foreign) echo '2026-12-10_00-00-00.absent';;
        *legacy) echo '1234';;
      esac
    }
    flock() {
      [ "$1" = -n ] && [ "$3" = true ] && [ "$2" = "$RUN_LOCK_DIR/2026-12-10_00-00-00.ended1" ]
    }
    ${cleanup}
    left_behind "$3" active ended foreign legacy unlabelled
  `;
  const inspect = (lock, kind) => execFileSync('bash', ['-c', fixture, 'fixture', tmp, lock, kind],
    { encoding: 'utf8' }).trim();
  test('only resources with an unlocked lock in this workspace are removed', () => {
    for (const kind of ['container', 'network']) {
      assert.equal(inspect('current-run-lock', kind), 'ended');
    }
  });
  test('without its own lock, a run leaves existing resources alone', () => {
    assert.equal(inspect('', 'container'), '');
    assert.equal(inspect('', 'network'), '');
  });
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log(`dbConformanceStaleContainers: ${passed} passed`);
