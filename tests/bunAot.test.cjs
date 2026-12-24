'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

const workflow = read('.github/workflows/bunaot.yml');
const planner = read('releases/bun/assets.py');
const builder = read('releases/bun/build-aot-target.sh');
const local = read('releases/bun/build-aot-local.sh');

assert.match(workflow, /^on:\n  workflow_dispatch:/m);
assert.match(workflow, /python3 releases\/bun\/assets\.py aot-plan/);
assert.match(workflow, /fromJSON\(needs\.plan\.outputs\.matrix\)/);
assert.match(workflow, /assets\.py aot-fetch "\$TARGET" bundle "\$RELEASE_TAG"/);
assert.match(workflow, /Attach the tested AOT files to the selected release/);
assert.match(workflow, /github-release-upload\.sh "\$GITHUB_REPOSITORY" "\$RELEASE_TAG"/);
assert.match(workflow, /dist\/\*\.zip dist\/\*\.zip\.sha256sum/);
assert.match(workflow, /contents: write/);
assert.doesNotMatch(workflow, /git push|release create/);
assert.match(workflow, /matrix\.kind == 'musl'/);

for (const missing of [false, true]) {
  const parent = read(missing ? '.github/workflows/release-all-missing.yml' : '.github/workflows/release-all.yml');
  const job = parent.split('  bunaot:\n')[1].split(/\n  [\w-]+:\n/)[0];
  assert.match(parent, /prepare_only: true/);
  assert.match(job, /matrix: .*fromJSON\(needs.bun.outputs.chains\)/);
  assert.match(job, /fail-fast: false/);
  assert.match(job, /uses: \.\/\.github\/workflows\/bunaot.yml/);
  assert.match(job, /target: .*matrix.target/);
  assert(job.includes('missing_only: ' + missing));
}
assert.match(workflow, /workflow_call:/);
assert.match(workflow, /plan:\n    needs: runtime/);
assert.match(workflow, /ONLY: .*inputs.target/);
assert.match(workflow, /MISSING_ONLY: .*inputs.missing_only/);
assert.match(workflow, /group: .*inputs.target/);
assert.match(workflow, /always\(\) && steps.ready.outcome == 'success'/);

const compile = builder.indexOf('build --compile --aot --aot-allow-code-from-disk');
const smoke = builder.indexOf('aot-smoke.mjs');
const packageAsset = builder.indexOf('assets.py aot-package');
assert(compile >= 0 && compile < smoke && smoke < packageAsset);
assert.match(builder, /start-wekan-bunaot\.sh/);
assert.match(planner, /wekan-\{tag\[1:\]\}-bunaot-\{target\}\.zip/);
assert.match(planner, /api\(f'repos\/\{repository\}\/releases\/'/);

assert.match(local, /assets\.py aot-fetch "\$target" "\$work\/bundle"/);
assert.doesNotMatch(local, /gh release|unzip/);
assert.match(local, /releases\/bun\/build-aot-target\.sh/);
assert.match(read('build.sh'), /bun-aot/);
assert.match(read('build.bat'), /bun-aot/);
assert.match(read('releases/bun/README.md'), /bunaot-\<target\>/);

console.log('Bun AOT workflow, release asset naming, and local build entry points passed.');

assert.match(workflow, /RELEASE_TAG: \$\{\{ inputs.tag \}\}/);
assert.match(workflow, /--network host -e BUN_SMOKE_MONGO_URL/);
assert.match(builder, /live-smoke\.mjs "\$bundle_dir" --aot/);
assert.doesNotMatch(builder, /--compile-in-place/);

const { spawnSync } = require('node:child_process');
const tmp = fs.mkdtempSync(path.join(root, '.tools/tmp/aot-test-'));
try {
  const server = path.join(tmp, 'programs/server');
  const modules = 'npm/node_modules/meteor/npm-mongo/node_modules';
  const driver = modules + '/mongodb/lib/client.js';
  fs.mkdirSync(path.dirname(path.join(server, driver)), { recursive: true });
  fs.writeFileSync(path.join(server, modules, 'mongodb/package.json'), '{"main":"lib/client.js"}');
  fs.writeFileSync(path.join(server, driver), 'module.exports = {};');
  const loader = path.join(server, 'esm-loader.mjs');
  const source = 'function meteorNpmRequire(name, error) { return "other"; }';
  fs.writeFileSync(loader, source);
  const generate = () => spawnSync(process.execPath, ['releases/bun/aot-entry.mjs', tmp],
    { cwd: root, encoding: 'utf8' });
  const manifest = path.join(server, 'program.json');
  fs.writeFileSync(manifest, '{"load":[]}');
  assert.match(generate().stderr, /Missing npm-mongo/);
  fs.writeFileSync(manifest, JSON.stringify({
    load: [{ path: 'packages/npm-mongo.js', node_modules: modules }],
  }));
  const result = generate();
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, 'programs/server/' + driver);
  const generated = path.join(server, 'bunaot-entry.mjs');
  const entry = fs.readFileSync(generated, 'utf8');
  assert(entry.includes('require("./' + driver + '")'));
  assert(entry.includes("getCallerPackagePath() === 'packages/npm-mongo.js'"));
  assert.equal(fs.readFileSync(loader, 'utf8'), source);
  fs.unlinkSync(generated);
  fs.writeFileSync(loader, source + source);
  assert.match(generate().stderr, /Unexpected Meteor ESM resolver/);
  assert(!fs.existsSync(generated));

  if (process.platform !== 'win32') {
    // A non-compiled driver can reach database selection too. Reject it and
    // restore both the driver and the original loader after a failed smoke.
    fs.writeFileSync(loader, source);
    fs.writeFileSync(path.join(tmp, 'bun'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    fs.writeFileSync(path.join(tmp, 'bunaot'), `#!/bin/sh
test ! -e "programs/server/${driver}" || exit 1
echo MongoServerSelectionError
`, { mode: 0o755 });
    const build = spawnSync('bash', ['releases/bun/build-aot-target.sh'], {
      cwd: root, encoding: 'utf8',
      env: { ...process.env, BUNDLE_DIR: tmp, OUTPUT_DIR: path.join(tmp, 'out'),
        TARGET: 'linux-x64', RELEASE_TAG: 'v13.85', BUN_SMOKE_MONGO_URL: '' },
    });
    assert.notEqual(build.status, 0);
    assert.match(build.stderr, /MongoServerSelectionError/);
    assert(fs.existsSync(path.join(server, driver)));
    assert(!fs.existsSync(generated));
    assert(!fs.existsSync(path.join(tmp, '.bunaot-smoke-ok')));
  }
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log('AOT driver selection, resolver validation and smoke failure cleanup passed.');
