'use strict';

// v12.39: both Mac apps were skipped although their bundles were already on
// the release. The check was `gh release view … --jq '.assets[].name' | grep
// -qxF "$zip"` under `set -o pipefail`: grep -q exits at the first match while
// gh is still writing, gh gets SIGPIPE, pipefail makes the pipeline fail, and
// the job reported "has not been published yet" and skipped every step that
// would have built and attached the app - green, with two notices. The same
// shape decided the Windows EXE, the Docker image and the snap-launchpad
// bundle check. Each now reads the list whole, then matches.
// Run: node tests/releaseAssetCheckNoSigpipe.test.cjs

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const bash = script => spawnSync('bash', ['-c', `set -euo pipefail\n${script}`], { encoding: 'utf8' });

test('the old shape can report a present asset missing; the new one cannot', () => {
  // A writer still producing output after the match: grep -q closes the pipe.
  const old = bash('if seq 1 200000 | grep -qx 1; then echo found; else echo missing; fi');
  assert.equal(old.stdout.trim(), 'missing', 'SIGPIPE + pipefail turns a match into "missing"');
  const fixed = bash('assets="$(seq 1 200000)"\nif grep -qx 1 <<< "$assets"; then echo found; else echo missing; fi');
  assert.equal(fixed.stdout.trim(), 'found');
  const absent = bash('assets="$(seq 1 10)"\nif grep -qx 99 <<< "$assets"; then echo found; else echo missing; fi');
  assert.equal(absent.stdout.trim(), 'missing', 'an asset that is not there is still reported missing');
});

test('every release-asset check reads the list before matching', () => {
  for (const file of ['mac.yml', 'windows.yml', 'release-all.yml']) {
    const src = fs.readFileSync(path.join(ROOT, '.github/workflows', file), 'utf8');
    assert.match(src, /assets="\$\(gh release view [^)]*--jq '\.assets\[\]\.name'[^)]*\)"\n\s+if (?:! )?grep -(?:qxF?|Fqx) "[^"]+" <<< "\$assets"(?: && grep -(?:qxF?|Fqx) "[^"]+" <<< "\$assets")*; then/, file);
  }
});

test('Docker CI distinguishes a missing release from a release lookup failure', () => {
  const helper = 'releases/check-docker-release-assets.sh';
  for (const file of ['dockerimage.yml', 'docker-publish.yml']) {
    const workflow = fs.readFileSync(path.join(ROOT, '.github/workflows', file), 'utf8');
    assert.ok(workflow.includes('run: bash ' + helper), file);
  }
  const script = fs.readFileSync(path.join(ROOT, helper), 'utf8');
  for (const [mode, status, build, attempts] of [
    ['published', 0, 'yes', 1], ['missing', 0, 'no', 1], ['no-checksum', 0, 'no', 1],
    ['retry', 0, 'yes', 2], ['offline', 1, undefined, 3],
  ]) {
    const result = bash(`
      GITHUB_OUTPUT=/dev/stdout
      GITHUB_CTX_REPOSITORY=wekan/wekan
      gh() {
        if [ "${mode}" = missing ]; then
          echo 'release not found' >&2
          return 1
        fi
        if [ "${mode}" = offline ] || { [ "${mode}" = retry ] && [ "$attempt" = 1 ]; }; then
          echo 'HTTP 502' >&2
          return 1
        fi
        echo "wekan-${'$'}{VERSION}-linux-x64-musl.zip"
        if [ "${mode}" != no-checksum ]; then
          echo "wekan-${'$'}{VERSION}-linux-x64-musl.zip.sha256sum"
        fi
      }
      sleep() { echo retrying; }
      ${script}
    `);
    assert.equal(result.status, status, mode);
    assert.equal(/^build=(yes|no)$/m.exec(result.stdout)?.[1], build, mode);
    assert.equal((result.stdout.match(/^retrying$/gm) || []).length, attempts - 1, mode);
  }
});

test('nothing pipes gh or curl output into grep -q (negative)', () => {
  const files = [];
  const walk = dir => {
    for (const entry of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
      const rel = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(rel);
      else if (/\.(ya?ml|sh|bash)$/.test(entry.name)) files.push(rel);
    }
  };
  walk('.github');
  walk('releases');
  const offenders = [];
  for (const file of files) {
    // Join continuation lines, so a command split with `\` is one statement.
    const lines = fs.readFileSync(path.join(ROOT, file), 'utf8').replace(/\\\n\s*/g, ' ').split('\n');
    lines.forEach((line, i) => {
      if (/^\s*#/.test(line)) return;
      if (/\b(gh|curl)\b[^|#\n]*\|\s*grep\s+-[a-zA-Z]*q/.test(line)) offenders.push(`${file}: ${line.trim()}`);
    });
  }
  assert.deepEqual(offenders, []);
});
