'use strict';

// WeKan bundles for the BSDs (docs/Platforms/FOSS/OS/BSD.md,
// .github/workflows/bsd.yml): every target is known to each piece it passes
// through, a target without a Node.js is skipped rather than failed, the
// bundle is built and started inside that BSD, and the inputs are verified.
// Run: node tests/bsdBundles.test.cjs

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');
const targets = JSON.parse(read('releases/bsd/targets.json'));
const workflow = read('.github/workflows/bsd.yml');

test('refresh host QEMU packages before any BSD guest starts, except on skipped targets', () => {
  const prepare = workflow.indexOf('      - name: Prepare QEMU on the Ubuntu host');
  assert.ok(prepare > workflow.indexOf('id: node') && prepare >= 0);
  const step = workflow.slice(prepare, workflow.indexOf('      - name:', prepare + 1));
  assert.match(step, /if: steps\.node\.outputs\.skip != 'true'/);
  assert.match(step, /run: bash releases\/apt-install\.sh --no-install-recommends qemu-utils/);
  for (const os of ['freebsd', 'openbsd', 'netbsd']) {
    assert.ok(workflow.indexOf(`uses: vmactions/${os}-vm@`) > prepare);
  }
});

test('the targets: FreeBSD x64/arm64, OpenBSD x64/arm64, NetBSD x64, each with its FerretDB name', () => {
  assert.deepEqual(targets.map(t => t.target), ['freebsd-x64', 'freebsd-arm64', 'openbsd-x64', 'openbsd-arm64', 'netbsd-x64']);
  for (const t of targets) {
    assert.equal(t.target, `${t.os}-${t.arch}`);
    assert.equal(t.ferretdb_arch, `${t.os}-${t.arch === 'x64' ? 'amd64' : t.arch}`, t.target);
    assert.match(t.release, /^\d+\.\d+$/, t.target);
  }
  // node-patches builds OpenBSD's Node.js on 7.8, the first release whose base
  // Clang (19) builds Node 26; the bundle runs where that binary runs.
  for (const t of targets.filter(x => x.os === 'openbsd')) {
    const [major, minor] = t.release.split('.').map(Number);
    assert.ok(major > 7 || (major === 7 && minor >= 8), `${t.target} on OpenBSD ${t.release} (needs 7.8+)`);
  }
});

test('every piece knows every target: the Node.js resolver, the ELF check, the native packages', async () => {
  const resolver = read('releases/resolve-node-source.sh');
  for (const t of targets) {
    assert.match(resolver, new RegExp(`^  ${t.target}\\)\\s+nodename="${t.target}"\\s*; asset="node-${t.target}"`, 'm'), t.target);
  }
  const { TARGETS } = await import(path.join(ROOT, 'releases/platform-native-packages.mjs'));
  for (const t of targets) assert.ok(TARGETS[t.os] && TARGETS[t.os].includes(t.arch), `${t.target} in TARGETS`);
  const addon = read('releases/check-addon-arch.mjs');
  for (const os of ['freebsd', 'openbsd', 'netbsd']) {
    assert.match(addon, new RegExp(`${os}: 'ELF'`), `${os} binaries are ELF`);
    assert.match(addon, new RegExp(`${os}: ELF_MACHINE`), `${os} uses ELF machine numbers`);
  }
});

test('BSD recovery installs the exact npm version from the tagged Dockerfile', () => {
  assert.match(workflow, /npm_version=.*NPM_VERSION.*release_dockerfile/);
  assert.match(workflow, /WEKAN_RELEASE_NPM_VERSION: \$\{\{ steps\.node\.outputs\.npm_version \}\}/);
  const run = version => spawnSync('bash', ['releases/use-release-npm.sh', 'printf', '%s\\n'], {
    cwd: ROOT, encoding: 'utf8', env: { ...process.env, WEKAN_RELEASE_NPM_VERSION: version },
  });
  const pinned = run('11.9.0');
  assert.equal(pinned.status, 0, pinned.stderr);
  assert.deepEqual(pinned.stdout.trim().split('\n').slice(-3), ['install', '--global', 'npm@11.9.0']);
  const invalid = run('latest');
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr, /must be an exact version/);
});

test('the workflow: skip without a Node.js, verify every download, build and start inside the BSD (negative: no failure for a missing Node.js)', () => {
  assert.match(workflow, /git show FETCH_HEAD:Dockerfile/);
  assert.match(workflow, /bash releases\/resolve-node-source\.sh "\$TARGET" "\$node_version"/);
  assert.match(workflow, /echo "skip=true" >> "\$GITHUB_OUTPUT"\n\s*exit 0/, 'no Node.js yet is a skip, not a red job');
  for (const os of ['freebsd', 'openbsd', 'netbsd']) {
    assert.match(workflow, new RegExp(`matrix\\.os == '${os}'\\n\\s*uses: vmactions/${os}-vm@`), `${os} builds in a ${os} VM`);
    assert.match(workflow, new RegExp(`bash releases/bsd/build-bundle\\.sh ${os} \\$\\{\\{ matrix\\.arch \\}\\}`));
  }
  // OpenBSD: node runs only from a wxallowed filesystem; NetBSD: GCC 14 for Node 26's C++20.
  assert.match(workflow, /mount -u -o wxallowed "\$\(df -P \. \| awk 'NR==2 \{print \$6\}'\)"/);
  assert.match(workflow, /CC=\/usr\/pkg\/gcc14\/bin\/gcc CXX=\/usr\/pkg\/gcc14\/bin\/g\+\+/);
  // The same FreeBSD VM that built the Node.js builds the native modules. A
  // dependabot bump of one (v1.5.9, #6781; v1.6.1) has to be made in the other too.
  const pin = workflow.match(/uses: vmactions\/freebsd-vm@([0-9a-f]{40})/);
  assert.ok(pin, 'FreeBSD VM pinned to a commit');
  assert.equal(pin[1], 'ce0e1b31d546d0c27ad43c9ec18f10bca2487915', 'FreeBSD VM pinned to the commit node-patches uses');
  const nodePatchWorkflows = path.join(__dirname, '..', '.tools', 'w', 'node-patches', '.github', 'workflows');
  for (const name of ['release-all.yml', 'openbsd-resume.yml']) {
    const file = path.join(nodePatchWorkflows, name);
    if (fs.existsSync(file)) {
      assert.match(fs.readFileSync(file, 'utf8'), new RegExp(`uses: vmactions/freebsd-vm@${pin[1]}`),
        `node-patches ${name} uses the same FreeBSD VM`);
    }
  }
  assert.match(workflow, /asset="wekan-\$\{version\}-amd64\.zip"/);
  assert.match(workflow, /download_release_asset_pair "\$GITHUB_REPOSITORY" "\$TAG" "\$asset"[\s\S]*?sha256sum -c "\$asset\.sha256sum"[\s\S]*?unzip -q "\$asset"/,
    'stage both release assets with retries and verify the checksum before extracting');
  assert.match(workflow, /echo "\$NODE_SHA256  bsd-tools\/bin\/node" \| sha256sum -c -/, 'Node.js is verified');
  // FerretDB (the SQLite-only ferretdb-sqlite-<bsd>-<arch>, or the full one
  // until a release has it) is downloaded and checksum-verified by the helper.
  assert.match(workflow, /releases\/ferretdb-asset\.sh "\$FERRETDB_ARCH" -o bundle\/ferretdb\)/, 'FerretDB is verified');
  assert.match(workflow, /for want in bundle\/main\.js bundle\/node bundle\/ferretdb bundle\/start-wekan\.sh/);
  // Release All calls it, after the amd64 bundle is attached.
  assert.match(read('.github/workflows/release-all.yml'), /bsd:\n\s+name: BSD bundles\n\s+needs: \[prepare, release, build-amd64\][\s\S]*?uses: \.\/\.github\/workflows\/bsd\.yml/);
});

test('the build: native modules compiled on the BSD, the usual bundle steps, then started as a user starts it', () => {
  const build = read('releases/bsd/build-bundle.sh');
  for (const step of ['releases/npm-retry.sh" npm install', 'prune-build-only-modules.mjs', 'bump-bundle-npm-deps.mjs',
    'bundle-trim.mjs', 'prune-unreachable-npm.mjs', 'platform-native-packages.mjs" "$root/bundle" "$os" "$arch"',
    'releases/bsd/smoke.sh" "$root/bundle"']) {
    assert.ok(build.includes(step), step);
  }
  const guard = build.match(/node -e '([^']+)' "\$os" "\$arch"/)?.[1];
  assert.ok(guard, 'run the bundle’s runtime check before building dependencies');
  const validate = (os, arch) => spawnSync(process.execPath, ['-e', guard, '--', os, arch], { encoding: 'utf8' });
  assert.equal(validate(process.platform, process.arch).status, 0);
  const wrongArch = process.arch === 'arm64' ? 'x64' : 'arm64';
  const wrongRuntime = validate(process.platform, wrongArch);
  assert.match(wrongRuntime.stderr, /Node.js reports .*expected/);
  assert.equal(wrongRuntime.status, 1);
  const wrongOs = process.platform === 'freebsd' ? 'openbsd' : 'freebsd';
  assert.equal(validate(wrongOs, process.arch).status, 1);
  const smoke = read('releases/bsd/smoke.sh');
  assert.match(smoke, /exec \.\/start-wekan\.sh/);
  assert.match(smoke, /\[ "\$code" = 200 \]/);
  for (const file of ['releases/bsd/build-bundle.sh', 'releases/bsd/smoke.sh']) {
    assert.equal(spawnSync('bash', ['-n', path.join(ROOT, file)]).status, 0, `${file} parses`);
  }
});

test('the smoke test fails when WeKan never answers, and passes when it does (runs here, with a stand-in launcher)', () => {
  const tmp = fs.mkdtempSync(path.join(ROOT, '.tools', 'tmp', 'bsd-smoke-'));
  try {
    // A launcher that exits at once: smoke.sh must fail, and say so.
    fs.writeFileSync(path.join(tmp, 'start-wekan.sh'), '#!/bin/sh\necho launcher broke\nexit 3\n', { mode: 0o755 });
    const bad = spawnSync('bash', [path.join(ROOT, 'releases/bsd/smoke.sh'), tmp, '3197'], { encoding: 'utf8', env: { ...process.env, TMPDIR: tmp } });
    assert.notEqual(bad.status, 0);
    assert.match(bad.stdout, /exited before WeKan answered/);
    assert.match(bad.stdout, /launcher broke/);
    // A launcher that serves HTTP 200 on PORT: smoke.sh passes.
    fs.writeFileSync(path.join(tmp, 'start-wekan.sh'),
      `#!/bin/sh
set -eu
test "$FERRETDB_STATE_DIR" = "$WRITABLE_PATH"
echo uuid > "$FERRETDB_STATE_DIR/state.json"
echo "$FERRETDB_STATE_DIR" > test-state-dir
exec "${process.execPath}" -e "require('http').createServer((q,r)=>r.end('ok')).listen(process.env.PORT,'127.0.0.1')"\n`, { mode: 0o755 });
    const good = spawnSync('bash', [path.join(ROOT, 'releases/bsd/smoke.sh'), tmp, '3198'], { encoding: 'utf8', env: { ...process.env, TMPDIR: tmp } });
    assert.equal(good.status, 0, good.stdout + good.stderr);
    assert.match(good.stdout, /WeKan answered HTTP 200/);
    const stateDir = fs.readFileSync(path.join(tmp, 'test-state-dir'), 'utf8').trim();
    assert.equal(fs.existsSync(stateDir), false, 'the temporary FerretDB state was cleaned up');
    assert.equal(fs.existsSync(path.join(tmp, 'state.json')), false);

    // A previous run may already have contaminated the input bundle.
    const stale = path.join(tmp, 'state.json');
    fs.writeFileSync(stale, 'previous run');
    const dirty = spawnSync('bash', [path.join(ROOT, 'releases/bsd/smoke.sh'), tmp, '3198'],
      { encoding: 'utf8', env: { ...process.env, TMPDIR: tmp } });
    assert.equal(dirty.status, 1);
    assert.match(dirty.stderr, /FerretDB state\.json/);
    assert.equal(fs.readFileSync(stale, 'utf8'), 'previous run');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

// v12.96 openbsd-arm64: smoke.sh said OK and returned with WeKan and FerretDB
// still running - start-wekan.sh defers its TERM trap until the foreground
// node exits - and FerretDB removed wekan.sqlite-wal/-shm while the VM's
// copyback rsync walked the workspace, failing the job with rsync exit 24.
// This launcher has start-wekan.sh's shape: FerretDB in the background, WeKan
// in the foreground, a TERM trap, a restart loop.
test('the smoke test leaves nothing running and nothing on disk when it returns (runs here)', () => {
  const tmp = fs.mkdtempSync(path.join(ROOT, '.tools', 'tmp', 'bsd-smoke-'));
  const bundle = path.join(tmp, 'bundle');
  const tdir = path.join(tmp, 't');
  const alive = () => spawnSync('pgrep', ['-f', `${bundle}/(ferretdb|main\\.js)`]).status === 0;
  try {
    fs.mkdirSync(bundle); fs.mkdirSync(tdir);
    fs.writeFileSync(path.join(bundle, 'ferretdb'),
      "const fs=require('fs'),p=require('path');const d=p.join(process.env.WRITABLE_PATH,'files','db');fs.mkdirSync(d,{recursive:true});"
      + "for(const s of ['','-wal','-shm'])fs.writeFileSync(p.join(d,'wekan.sqlite'+s),'x');"
      + "process.on('SIGTERM',()=>setTimeout(()=>{for(const s of ['-wal','-shm'])fs.rmSync(p.join(d,'wekan.sqlite'+s),{force:true});process.exit(0)},500));"
      + 'setInterval(()=>{},1000);\n');
    fs.writeFileSync(path.join(bundle, 'main.js'),
      "require('http').createServer((q,r)=>r.end('ok')).listen(process.env.PORT,'127.0.0.1');\n");
    fs.writeFileSync(path.join(bundle, 'start-wekan.sh'), [
      '#!/usr/bin/env bash',
      'DIR="$(cd "$(dirname "$0")" && pwd)"',
      'FERRET_PID=""',
      'stop_ferret() { [ -n "$FERRET_PID" ] && kill "$FERRET_PID" 2>/dev/null || true; }',
      "trap 'stop_ferret; exit 0' INT TERM",
      'while true; do',
      '  "$NODE" "$DIR/ferretdb" &',
      '  FERRET_PID=$!',
      '  "$NODE" "$DIR/main.js" || true',
      '  stop_ferret; FERRET_PID=""; sleep 1',
      'done', ''].join('\n'), { mode: 0o755 });
    const res = spawnSync('bash', [path.join(ROOT, 'releases/bsd/smoke.sh'), bundle, '3199'],
      { encoding: 'utf8', env: { ...process.env, TMPDIR: tdir, NODE: process.execPath }, timeout: 120000 });
    assert.equal(res.status, 0, res.stdout + res.stderr);
    assert.match(res.stdout, /WeKan answered HTTP 200/);
    assert.equal(alive(), false, 'negative: no WeKan or FerretDB left running after smoke.sh returned');
    assert.deepEqual(fs.readdirSync(tdir).filter(n => n.startsWith('wekan-smoke.')), [],
      'negative: no smoke-test files left for a copyback to find');
  } finally {
    spawnSync('pkill', ['-9', '-f', `${bundle}/(ferretdb|main\\.js)`]);
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('the resolver answers "not built" for a BSD nobody publishes yet (negative), without failing', () => {
  const res = spawnSync('bash', [path.join(ROOT, 'releases/resolve-node-source.sh'), 'netbsd-x64', 'v26.11.1'], { encoding: 'utf8', timeout: 120000 });
  if (res.error || /Could not resolve host|curl: \(6\)/.test(res.stderr)) return; // offline: nothing to check
  assert.ok(res.status === 0 || res.status === 3, res.stderr);
  if (res.status === 3) assert.match(res.stdout, /node_found=false/);
});

test('the release manifest reports staged FreeBSD ARM64 assets and incomplete BSD publications', () => {
  const expected = (version, inventory) => execFileSync(
    'bash', ['releases/expected-assets.sh', version, '--published-assets'],
    { cwd: ROOT, encoding: 'utf8', input: inventory },
  ).split('\n').filter(line => /^(bsd|single-file) /.test(line));
  assert.deepEqual(expected('13.56', 'wekan-13.56-freebsd-arm64-single-file.sha256sum\n'), [
    'bsd freebsd-arm64 wekan-13.56-freebsd-arm64.zip sums',
    'single-file freebsd-arm64 wekan-13.56-freebsd-arm64-single-file sums',
  ]);
  for (const version of ['13.57', '13.58', '13.62', '13.63', '13.64', '13.65', '13.66']) {
    const required = [
      `bsd freebsd-arm64 wekan-${version}-freebsd-arm64.zip sums`,
      `single-file freebsd-arm64 wekan-${version}-freebsd-arm64-single-file sums`,
    ];
    assert.deepEqual(expected(version, ''), required);
    assert.deepEqual(expected(version, `wekan-${version}-freebsd-arm64.zip\n`), required);
    const published = required.flatMap(row => {
      const name = row.split(' ')[2];
      return [name, name + '.sha256sum'];
    });
    for (const asset of published) assert.deepEqual(expected(version, asset), required);
    assert.deepEqual(expected(version, published.join('\n')), required);
  }
  assert.deepEqual(expected('13.59', ''), []);
  assert.deepEqual(expected('13.55', 'wekan-13.55-openbsd-arm64.zip.sha256sum\n'), [
    'bsd openbsd-arm64 wekan-13.55-openbsd-arm64.zip sums',
  ]);
  assert.deepEqual(expected('13.55', 'wekan-13.55-bun-freebsd-arm64.zip\n'), []);
});

test('Release All Missing selects missing BSD targets before planning single-file recovery', () => {
  const recover = read('.github/workflows/release-all-missing.yml');
  assert.match(recover, /for kind in extra appimage android bsd /);
  assert.match(recover, /name: Missing BSD bundles[\s\S]*?needs.plan.outputs.bsd != '\[\]'[\s\S]*?uses: \.\/\.github\/workflows\/bsd.yml[\s\S]*?only: \$\{\{ needs.plan.outputs.bsd \}\}/);
  assert.match(recover, /name: Missing single-file WeKan\n    needs: \[plan, extra-arches, android, bsd\]/);
});

test('new release scans use the tagged runtime for FreeBSD ARM64 recovery', t => {
  const dir = fs.mkdtempSync(path.join(ROOT, '.tools', 'tmp', 'bsd-runtime-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'gh'), `#!/bin/bash
case "$1 $2" in
  'release list') echo v13.67 ;;
  'release view') echo wekan-13.67-amd64.zip ;;
  'api repos/example/wekan/contents/Dockerfile?ref=v13.67')
    [ "$3" = -H ] && [ "$4" = 'Accept: application/vnd.github.raw+json' ] || exit 4
    [ "$RUNTIME" != unavailable ] || exit 5
    echo "    NODE_VERSION=$RUNTIME " ;;
  *) exit 6 ;;
esac
`, { mode: 0o755 });
  const run = (runtime, script = 'expected-assets.sh', args = ['13.67', '--published-assets', 'example/wekan'], input = '') =>
    spawnSync('bash', ['releases/' + script, ...args], { cwd: ROOT, encoding: 'utf8', input,
      env: { ...process.env, PATH: dir + ':' + process.env.PATH, RUNTIME: runtime } });
  const rows = result => {
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.split('\n').filter(line => /^(bsd|single-file) freebsd-arm64 /.test(line));
  };
  const expected = ['bsd freebsd-arm64 wekan-13.67-freebsd-arm64.zip sums',
    'single-file freebsd-arm64 wekan-13.67-freebsd-arm64-single-file sums'];
  assert.deepEqual(rows(run('v26.15.0')), expected);
  assert.deepEqual(rows(run('v26.15.0', undefined, undefined, 'wekan-13.67-freebsd-arm64.zip\n')), expected);
  assert.deepEqual(rows(run('v26.15.1')), []);
  assert.deepEqual(rows(run('v26.15.1', undefined, undefined, 'wekan-13.67-freebsd-arm64.zip\n')), [expected[0]]);
  for (const invalid of ['unavailable', 'v26.15.0beta', '']) assert.notEqual(run(invalid).status, 0);
  const scan = runtime => run(runtime, 'release-missing-scan.sh', ['example/wekan']);
  const missing = scan('v26.15.0');
  const other = scan('v26.15.1');
  assert.equal(missing.status, 0, missing.stderr);
  assert.equal(other.status, 0, other.stderr);
  assert.equal(Number(missing.stdout.split(' ')[1]), Number(other.stdout.split(' ')[1]) + 2);
  assert.notEqual(scan('unavailable').status, 0);
});

test('OpenBSD settings and server launches keep the JIT only on wxallowed mounts', () => {
  const dir = fs.mkdtempSync(path.join(ROOT, '.tools/tmp/openbsd-'));
  try {
    const fake = (file, body) => fs.writeFileSync(path.join(dir, file), '#!/bin/sh\n' + body + '\n', { mode: 0o755 });
    fake('uname', 'echo OpenBSD');
    fake('df', 'echo header; echo "disk 10 5 5 50% /home"');
    fake('mount', 'echo "disk on /home type ffs ($FLAGS)"; echo "other on /usr/local type ffs (local, wxallowed)"');
    fake('node', 'echo "$NODE_OPTIONS"');
    fs.writeFileSync(path.join(dir, 'run-wekan.cjs'), '');
    fs.copyFileSync(path.join(ROOT, 'releases/ferretdb/start-wekan.sh'), path.join(dir, 'start.sh'));
    const run = FLAGS => execFileSync('sh', ['start.sh', '--settings'], {
      cwd: dir, encoding: 'utf8',
      env: { PATH: dir + ':/usr/bin:/bin', FLAGS, NODE_OPTIONS: '--no-warnings' },
    }).trim();
    assert.equal(run('local'), '--no-warnings --jitless');
    assert.equal(run('local, wxallowed'), '--no-warnings');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('OpenBSD builds and packages the native dashboard for both CPUs without requiring fpc', () => {
  const builder = read('releases/desktop/build.sh');
  const native = read('releases/desktop/build-openbsd.sh');
  assert.match(builder, /openbsd-\*\)[^;]+bash build-openbsd\.sh "\$out" "\$work"/);
  assert.doesNotMatch(builder, /pkg_add fpc/);
  assert.ok(native.indexOf('signify -C') > 0 && native.indexOf('signify -C') < native.indexOf('tar -xzf'));
  assert.match(native, /openbsd\.c -o "\$out\/WeKanDesktop" -lXaw -lXt -lX11/);
  assert.match(native, /WeKanDesktop" --check/);
  assert.match(workflow, /test -x bundle\/WeKanDesktop/);
  assert.match(workflow, /wekan-\$version-\$TARGET\/WeKanDesktop/);
  const dir = fs.mkdtempSync(path.join(ROOT, '.tools/tmp/openbsd-zip-'));
  try {
    const bundle = path.join(dir, 'bundle');
    fs.mkdirSync(bundle);
    fs.writeFileSync(path.join(bundle, 'main.js'), '');
    fs.writeFileSync(path.join(bundle, 'start-wekan.sh'), '#!/bin/sh\necho "$WRITABLE_PATH"\n', { mode: 0o755 });
    fs.writeFileSync(path.join(bundle, 'WeKanDesktop'), '#!/bin/sh\nexec "$(dirname "$0")/scripts/start-wekan.sh"\n', { mode: 0o755 });
    for (const { target } of targets.filter(t => t.os === 'openbsd')) {
      const root = 'wekan-14.35-' + target;
      const zip = root + '.zip';
      execFileSync('python3', [path.join(ROOT, 'releases/zip_layout.py'), zip], { cwd: dir });
      execFileSync('unzip', ['-q', zip], { cwd: dir });
      const folder = path.join(dir, root);
      assert.match(fs.readFileSync(path.join(folder, 'README.txt'), 'utf8'), /WeKanDesktop in X11/);
      const data = execFileSync(path.join(folder, 'WeKanDesktop'), [], { encoding: 'utf8', env: { PATH: process.env.PATH } });
      assert.equal(data.trim(), path.join(fs.realpathSync(folder), 'files'));
      assert.ok(!fs.existsSync(path.join(folder, 'bundle/WeKanDesktop')));
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('OpenBSD desktop waits for Start and edits settings without starting a browser', () => {
  const gui = read('releases/desktop/openbsd.c');
  assert.doesNotMatch(gui.slice(gui.indexOf('int main(')), /\blaunch\(/);
  assert.doesNotMatch(gui, /--web-settings/);
  assert.match(gui, /trayLabels\[\] = \{txDashboard, txLog, txStorage, txLanguage\}/);
  assert.match(gui, /"Settings"\)\) selectPage\(SETTINGS\)/);
  assert.match(gui, /"Start"\)\) launch\(\)/);
  for (const name of ['Save', 'Stop', 'Restart', 'Open', 'Exit', 'Logs', 'Storage', 'Language']) {
    assert.ok(gui.includes('button(box, "' + name + '"'));
  }
  const cwd = fs.mkdtempSync(path.join(ROOT, '.tools/tmp/openbsd-settings-'));
  try {
    const data = path.join(cwd, 'custom files');
    fs.mkdirSync(path.join(cwd, 'bundle'));
    fs.writeFileSync(path.join(cwd, 'bundle/run-wekan.cjs'),
      'module.exports = require(' + JSON.stringify(path.join(ROOT, 'releases/server-launch-settings.cjs')) + ');');
    const config = (mode, input) => spawnSync(process.execPath,
      ['--jitless', '-e', read('releases/desktop/openbsd-settings.cjs'), mode], {
        cwd, input, encoding: 'utf8', env: { WRITABLE_PATH: data },
      });
    const first = config('read');
    assert.equal(first.status, 0, first.stderr);
    assert.ok(!fs.existsSync(data));
    const fields = ['8090', 'http://localhost:8090', 'off', 'mysql', 'mysql://private',
      '', 'fi', 'yes', 'no', 'yes', ''];
    const save = () => config('write', fields.join('\0'));
    const result = save();
    assert.equal(result.status, 0, result.stderr);
    const file = path.join(data, 'settings.json');
    assert.equal(fs.statSync(file).mode & 0o777, 0o600);
    fields[4] = '';
    assert.deepEqual(config('read').stdout.split('\0'), fields);
    assert.equal(save().status, 0);
    const saved = fs.readFileSync(file, 'utf8');
    assert.equal(JSON.parse(saved).connection, 'mysql://private');
    fields[0] = '65536';
    assert.notEqual(save().status, 0);
    assert.equal(fs.readFileSync(file, 'utf8'), saved);
  } finally { fs.rmSync(cwd, { recursive: true, force: true }); }
});

test('OpenBSD single file checks its payload, opens the GUI and forwards explicit CLI commands', async () => {
  const { packageOpenBSD } = await import('../releases/single-file/build.mjs');
  const work = fs.mkdtempSync(path.join(ROOT, '.tools/tmp/openbsd-sfx-'));
  try {
    const exe = path.join(work, 'WeKan test');
    const data = path.join(work, 'data dir');
    const runtime = path.join(work, 'runtime');
    fs.writeFileSync(runtime, '#!/bin/sh\nprintf "%s\\n" "$WRITABLE_PATH" "$NODE_OPTIONS" "$@"\n');
    fs.writeFileSync(path.join(work, 'sha256'), '#!/bin/sh\nshasum -a 256 "$2" | cut -d " " -f 1\n', { mode: 0o755 });
    packageOpenBSD(work, exe, [{ name: 'bundle/WeKanDesktop', data: 'test' }], runtime);
    const run = (...args) => spawnSync(exe, args, { encoding: 'utf8',
      env: { PATH: work + ':' + process.env.PATH, DISPLAY: ':1', WRITABLE_PATH: data } });
    const first = run();
    assert.equal(first.status, 0, first.stderr);
    assert.ok(first.stdout.startsWith(fs.realpathSync(data) + '/files\n--jitless'));
    assert.match(first.stdout, /launcher\.cjs\n--desktop\n$/);
    assert.match(run('start').stdout, /launcher\.cjs\nstart\n$/);
    assert.equal(fs.readdirSync(path.join(data, 'files/bin')).length, 1);
    fs.renameSync(data, data + '-old');
    fs.appendFileSync(exe, 'damaged');
    assert.match(run().stderr, /Invalid WeKan archive checksum/);
    assert.deepEqual(fs.readdirSync(path.join(data, 'files/bin')), []);
  } finally { fs.rmSync(work, { recursive: true, force: true }); }
});
