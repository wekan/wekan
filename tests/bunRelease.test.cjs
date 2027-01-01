'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
// Configured URLs may contain userinfo, private paths or query tokens.
for (const file of ['releases/bun/start-bun.cjs', 'releases/ferretdb/start-wekan.sh',
  'releases/ferretdb/start-wekan.bat', 'scripts/dev-source/runtime.cjs']) {
  assert.doesNotMatch(read(file), /(?:console\.\w+\(|\becho\s|\bprintf\s).*?(?:ROOT_URL|rootURL)/i, file);
}
const targets = JSON.parse(read('releases/bun/targets.json'));
const workflow = read('.github/workflows/bun.yml');
assert.match(workflow, /bash releases\/bun\/stage.sh[\s\S]*termux\/termux-docker/);
assert.match(read('releases/bun/stage.sh'), /chmod \+x "\$bundle\/start-wekan.sh"/);
assert.doesNotMatch(read('releases/bun/build-target.sh'), /chmod .*start-wekan/);
assert.equal(targets.length, 12);
assert.equal(new Set(targets.map(x => x.target)).size, 12);
for (const os of ['linux', 'macos', 'windows', 'freebsd', 'android']) {
  for (const arch of ['x64', 'arm64']) assert(targets.some(x => x.target === `${os}-${arch}`));
}
for (const arch of ['x64', 'arm64']) assert(targets.some(x => x.target === `linux-${arch}-musl`));
for (const item of targets.filter(x => ['linux', 'android'].includes(x.platform))) {
  assert.equal(item.runner, item.arch === 'arm64' ? 'ubuntu-24.04-arm' : 'ubuntu-24.04');
}
assert(!targets.some(x => /baseline|profile|i386|riscv/.test(x.target)));
assert(workflow.includes('--format=esm'));
assert(workflow.includes('bun_version: ${{ steps.plan.outputs.bun_version }}'));
assert(workflow.includes('bun-version: ${{ needs.plan.outputs.bun_version }}'));
assert(!workflow.includes('bun-version: ${{ needs.plan.outputs.bun_tag }}'));
assert(workflow.includes('BUN_TAG: ${{ needs.plan.outputs.bun_tag }}'));
assert(workflow.includes('BUN_SMOKE_BROWSER:'));
const sharedTrim = workflow.indexOf('node ../build-tools/releases/bundle-trim.mjs ../esm-output/bundle --transport bun');
assert(sharedTrim > workflow.indexOf('meteor build ../esm-output'));
assert(sharedTrim < workflow.indexOf('tar -cf - -C ../esm-output bundle'));
const browserPrune = workflow.indexOf('prune-unreachable-npm.mjs ../esm-output/bundle --browser-only');
assert(browserPrune > sharedTrim && browserPrune < workflow.indexOf('tar -cf - -C ../esm-output bundle'));
const buildTarget = read('releases/bun/build-target.sh');
const targetSteps = [
  'rebuild.mjs bundle',
  'prune-build-only-modules.mjs bundle',
  'bundle-trim.mjs bundle --keep-maps --trim-prebuilds --native-rebuilt',
  'run-native-check.mjs',
  'live-smoke.mjs bundle',
  'assets.py package',
];
let lastTargetStep = -1;
for (const step of targetSteps) {
  const offset = buildTarget.indexOf(step);
  assert(offset > lastTargetStep, `Missing or out-of-order Bun release step: ${step}`);
  lastTargetStep = offset;
}
assert(buildTarget.includes('--platform "$TARGET_PLATFORM" --arch "$TARGET_ARCH"'));
assert(read('releases/bun/live-smoke.mjs').includes('../../tests/bun-browser-smoke.cjs'));
// The app-local fork takes priority over Meteor's patched core package.
const forkSelection = '--include=packages/ddp-server/*';
const patch = 'releases/bun/meteor-3.6.patch';
assert(read('releases/bun/prepare-meteor.sh').includes(`git apply --include='packages/ddp-server/*' ${patch}`));
if (fs.existsSync(path.join(root, 'packages/ddp-server/package.js'))) {
  const applies = spawnSync('git', ['apply', '--check', forkSelection, patch], { cwd: root, encoding: 'utf8' });
  assert.equal(applies.status, 0, applies.stderr);
}
assert(workflow.includes('ref: refs/tags/${{ needs.plan.outputs.tag }}'));
assert(workflow.includes('termux/termux-docker:$TERMUX_ARCH'));
// Pinned to a commit since the workflow hardening (tests/workflowHardening.test.cjs).
assert(/vmactions\/freebsd-vm@[0-9a-f]{40} # v1\./.test(workflow));
const nativeCheck = fs.readFileSync('releases/bun/check-native.mjs', 'utf8');
assert.match(read('releases/bun/rebuild.mjs'), /process\.platform === 'win32' \|\| process\.platform === 'linux'\) checkedNames\.push\('@napi-rs\/canvas'\)/);
assert.match(nativeCheck, /\(platform === 'win32' \|\| platform === 'linux'\) && !packages\.some\(pkg => pkg\.name === '@napi-rs\/canvas'\)/);
assert.match(nativeCheck, /existsSync\(resolve\(bundle, dir, 'package\.json'\)\)\) packages\.push/);
assert(workflow.includes('fail-fast: false'));
assert(!workflow.includes('continue-on-error:'));
assert(!workflow.includes('self-hosted'));
assert(workflow.indexOf('build-target.sh') < workflow.indexOf('github-release-upload.sh'));
assert(workflow.includes("steps.ready.outcome == 'success' && inputs.publish"));
assert(workflow.includes('missing_only:'));
assert(!workflow.includes('gh release create'));
assert(!workflow.includes('git push'));
for (const name of ['release-all.yml', 'release-all-missing.yml']) {
  assert(read(`.github/workflows/${name}`).includes('uses: ./.github/workflows/bun.yml'));
}
assert(workflow.indexOf('github-release-upload.sh') < workflow.lastIndexOf('actions/upload-artifact@'));
assert.match(workflow, /if: needs.plan.outputs.count != '0' && !inputs.prepared_bun_tag/);
const expected = spawnSync('bash', ['releases/expected-assets.sh', '12.34'], { cwd: root, encoding: 'utf8' });
assert.equal(expected.status, 0, expected.stderr);
for (const { target } of targets) assert(expected.stdout.includes(`bun ${target} wekan-12.34-bun-${target}.zip sums`));
const python = spawnSync('python3', ['-B', 'tests/bun-release.py'], { cwd: root, encoding: 'utf8' });
assert.equal(python.status, 0, python.stdout + python.stderr);
console.log(python.stdout + python.stderr);
console.log('Bun workflow coverage and release contract passed.');

// Exercise the smoke gate with child processes: a runtime exception must never
// be accepted merely because a database error also appears in its output.
if (process.platform !== 'win32') {
  const tmp = fs.mkdtempSync(path.join(root, '.tools/tmp/bun-smoke-test-'));
  try {
    const binary = path.join(tmp, 'bun');
    const marker = path.join(tmp, '.bun-smoke-ok');
    for (const [output, success] of [
      ['MongoServerSelectionError: connect ECONNREFUSED 127.0.0.1:1', true],
      ['::error::expected database rejection\nMongoServerSelectionError: refused', true],
      ['SyntaxError: broken bundle', false],
      ['MongoServerSelectionError: refused\nError: Cannot find module argon2', false],
      ['', false],
    ]) {
      fs.rmSync(marker, { force: true });
      fs.writeFileSync(binary, `#!/bin/sh\ncat <<'BUN_TEST_OUTPUT'\n${output}\nBUN_TEST_OUTPUT\nexit 1\n`, { mode: 0o755 });
      const result = spawnSync(process.execPath, ['releases/bun/smoke.mjs', tmp], { cwd: root, encoding: 'utf8' });
      assert.equal(result.status === 0, success, result.stdout + result.stderr);
      assert.equal(fs.existsSync(marker), success);
      assert(!/^::error::/m.test(result.stdout + result.stderr), 'expected errors must not create CI annotations');
      if (!success && output) assert(result.stderr.includes(output.split('\n')[0]), 'real failure diagnostics must remain visible');
    }
    // Exercise both Windows smoke gates with a silent child. A TCP connect
    // alone is insufficient, and AOT must still prove the driver was embedded.
    for (const [aot, hello, loaded, success] of [
      [false, true, false, true], [false, false, false, false],
      [true, true, false, false], [true, true, true, true],
    ]) {
      const exe = path.join(tmp, aot ? 'bunaot.exe' : 'bun.exe');
      const flag = path.join(tmp, aot ? '.bunaot-smoke-ok' : '.bun-smoke-ok');
      fs.rmSync(flag, { force: true });
      fs.writeFileSync(exe, `#!/usr/bin/env node
        if (${loaded}) console.log('AOT MongoDB driver loaded');
        const socket = require('node:net').connect(Number(new URL(process.env.MONGO_URL).port), '127.0.0.1');
        const header = Buffer.alloc(16);
        header.writeInt32LE(2013, 12);
        socket.write(header);
        socket.end(${hello} ? 'hello\\0' : 'other\\0');
      `, { mode: 0o755 });
      const script = './releases/bun/' + (aot ? 'aot-' : '') + 'smoke.mjs';
      const result = spawnSync(process.execPath, ['--input-type=module', '-e',
        `Object.defineProperty(process, 'platform', { value: 'win32' }); await import('${script}');`,
        'smoke', tmp], { cwd: root, encoding: 'utf8', timeout: 5000 });
      assert.ifError(result.error);
      assert.equal(result.status === 0, success, result.stdout + result.stderr);
      assert.equal(fs.existsSync(flag), success);
    }
    // Use Node as a process-compatible stand-in for the bundle's Bun.
    for (const file of ['start-wekan.sh', 'start-wekan-bunaot.sh', 'start-bun.cjs']) {
      fs.copyFileSync(path.join(root, 'releases/bun', file), path.join(tmp, file));
    }
    fs.unlinkSync(binary);
    fs.symlinkSync(process.execPath, binary);
    fs.writeFileSync(path.join(tmp, 'index.mjs'), `
      if (process.env.EXPECTED_URL) {
        if (process.env.ROOT_URL !== process.env.EXPECTED_URL) process.exit(2);
        console.log('configured URL received');
      } else {
        console.log('server', process.env.MONGO_URL, process.env.ROOT_URL, process.env.METEOR_REACTIVITY_ORDER);
      }
    `);
    const run = (mongo = '', flavor = '', overrides = {}) => spawnSync('sh', ['start-wekan' + flavor + '.sh'], {
      cwd: tmp, encoding: 'utf8', timeout: 10000,
      env: { ...process.env, WRITABLE_PATH: tmp, MONGO_URL: mongo, ROOT_URL: '', PORT: '3100', ...overrides },
    });
    const external = run('mongodb://db.example/wekan');
    assert.equal(external.status, 0, external.stderr);
    assert.match(external.stdout, /server mongodb:\/\/db\.example\/wekan http:\/\/localhost:3100/);
    assert.match(external.stdout, /Open: http:\/\/localhost:3100/);
    fs.writeFileSync(path.join(tmp, 'bunaot'), '#!/bin/sh\necho aot\nexec ./bun index.mjs\n', { mode: 0o755 });
    const secret = 'https://user:privatePassword@example.invalid/privatePath?token=privateToken#privateFragment';
    for (const flavor of ['', '-bunaot']) {
      fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rootURL: secret }));
      for (const url of ['', secret + 'Override']) {
        const result = run('mongodb://db.example/wekan', flavor, {
          ROOT_URL: url, EXPECTED_URL: url || secret,
        });
        assert.equal(result.status, 0, result.stderr);
        assert.match(result.stdout, /configured URL received/);
        assert.doesNotMatch(result.stdout + result.stderr, /private|example\.invalid|Open:/);
      }
      fs.unlinkSync(path.join(tmp, 'settings.json'));
    }
    const missing = run();
    assert.notEqual(missing.status, 0);
    assert.match(missing.stderr, /ferretdb/);
    fs.writeFileSync(path.join(tmp, 'ferretdb'), `#!/usr/bin/env node
      const args = process.argv.slice(2);
      if (process.env.FERRETDB_STATE_DIR !== process.env.WEKAN_LOCAL_SQLITE_DIR) process.exit(2);
      if (!args.includes('--handler=sqlite') || !args.some(x => x.startsWith('--sqlite-url=file:'))) process.exit(1);
      const addr = args.find(x => x.startsWith('--listen-addr=')).split(':');
      require('node:net').createServer().listen(Number(addr[1]), '127.0.0.1');
    `, { mode: 0o755 });
    for (const flavor of ['', '-bunaot']) {
      const local = run('', flavor, { FERRETDB_STATE_DIR: '' });
      assert.equal(local.status, 0, local.stderr);
      assert.match(local.stdout, /server mongodb:\/\/127\.0\.0\.1:\d+\/wekan http:\/\/localhost:3100 polling/);
      if (flavor) assert.match(local.stdout, /aot/);
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
console.log('Bun smoke positive/negative process tests passed.');

// Exercise the workflow's actual npm flags with offline local packages. A
// production-configured runner must still install its dev and optional tools.
const dependencyTmp = fs.mkdtempSync(path.join(root, '.tools/tmp/bun-build-deps-'));
try {
  const write = (file, value) => {
    const dest = path.join(dependencyTmp, file);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, JSON.stringify(value));
  };
  for (const name of ['build-tool', 'native-tool']) {
    write(`${name}/package.json`, { name, version: '1.0.0' });
  }
  write('package.json', {
    name: 'bun-build-deps-test', version: '1.0.0',
    devDependencies: { 'build-tool': 'file:build-tool' },
    optionalDependencies: { 'native-tool': 'file:native-tool' },
  });
  fs.writeFileSync(path.join(dependencyTmp, '.npmrc'), 'omit[]=dev\nomit[]=optional\ninstall-links=true\n');
  const env = { ...process.env, NODE_ENV: 'production',
    npm_config_cache: path.join(dependencyTmp, 'cache'),
    PATH: path.dirname(process.execPath) + path.delimiter + process.env.PATH };
  const npm = args => {
    const result = spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm',
      [...args, '--offline', '--ignore-scripts', '--no-audit', '--no-fund'],
      { cwd: dependencyTmp, env, encoding: 'utf8', shell: process.platform === 'win32' });
    assert.equal(result.status, 0, result.error?.message || result.stdout + result.stderr);
  };
  npm(['install', '--package-lock-only']);
  const lock = fs.readFileSync(path.join(dependencyTmp, 'package-lock.json'), 'utf8');
  npm(['ci']);
  for (const name of ['build-tool', 'native-tool']) {
    assert(!fs.existsSync(path.join(dependencyTmp, 'node_modules', name)), 'control must omit tools');
  }
  const install = workflow.match(/^ +meteor npm (ci[^\n]*)$/m);
  assert(install, 'ESM build must use a locked npm install');
  npm(install[1].trim().split(/\s+/));
  for (const name of ['build-tool', 'native-tool']) {
    assert(fs.existsSync(path.join(dependencyTmp, 'node_modules', name, 'package.json')),
      `ESM build omitted ${name}`);
  }
  assert.equal(fs.readFileSync(path.join(dependencyTmp, 'package-lock.json'), 'utf8'), lock);
  const configCheck = 'test -s node_modules/@meteorjs/rspack/rspack.config.js';
  assert(workflow.indexOf(configCheck) > workflow.indexOf(install[0]));
  assert(workflow.indexOf(configCheck) < workflow.indexOf('meteor build ../esm-output'));
} finally {
  fs.rmSync(dependencyTmp, { recursive: true, force: true });
}
console.log('Bun build dependencies survive production npm settings; lockfile unchanged.');
