'use strict';

// WeKan for Alpine and the other musl systems (the Planned musl item): the
// Linux bundles rebuilt inside Alpine with the musl Node.js of the same
// version (.github/workflows/musl.yml, releases/musl/build-bundle.sh), and
// AppImages around them (.github/workflows/AppImage.yml, -musl).
// Run: node tests/muslBundles.test.cjs

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');
let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log('  ok -', name);
}

test('one musl bundle per CPU with a musl Node.js, built on that CPU', () => {
  const targets = JSON.parse(read('releases/musl/targets.json'));
  assert.deepEqual(targets.map(t => t.target), ['linux-x64-musl', 'linux-arm64-musl']);
  for (const t of targets) assert.match(t.runner, t.arch === 'arm64' ? /-arm$/ : /^ubuntu-24\.04$/, t.target);
  const resolver = read('releases/resolve-node-source.sh');
  assert.match(resolver, /x64-musl\)\s+nodename="linux-x64-musl"/);
  assert.match(resolver, /arm64-musl\)\s+nodename="linux-arm64-musl"/);
});

test('the bundle is rebuilt for musl, checked, and started before it ships', () => {
  const build = read('releases/musl/build-bundle.sh');
  assert.match(build, /glibcVersionRuntime/, 'refuses a glibc Node.js');
  assert.match(build, /rm -rf "\$root\/bundle\/node-runtime"/, 'no glibc libraries left');
  assert.match(build, /npm-retry\.sh" npm install/, 'native addons compiled against musl');
  // The application's packages (programs/server/npm/node_modules) get their
  // musl platform packages here; npm install above does not touch them.
  // v12.41-v12.44 removed the glibc ones from programs/server/node_modules,
  // where they are not, and sharp failed to load.
  assert.match(build, /platform-native-packages\.mjs" "\$root\/bundle" linux "\$arch" --libc musl/);
  assert.doesNotMatch(build, /rm -rf "\$server\/node_modules\/@img/, 'no removal from the wrong directory');
  assert.match(build, /check-addon-arch\.mjs" "\$root\/bundle" "\$arch" --platform linux --libc musl/);
  assert.match(build, /\(cd "\$server\/npm" && "\$root\/bundle\/node" -e 'require\("sharp"\)/, 'sharp loads from where the application resolves it');
  assert.match(build, /releases\/bsd\/smoke\.sh" "\$root\/bundle"/, 'started as a user starts it');
});

test('negative: nothing is rebuilt from an unverified download', () => {
  const wf = read('.github/workflows/musl.yml');
  assert.match(wf, /sha256sum -c "\$zip\.sha256sum"/);
  assert.match(wf, /\$node_sha256  node-musl\.download" \| sha256sum -c -/);
  assert.match(wf, /binary\) install -m 755 node-musl\.download musl-tools\/bin\/node/);
  assert.match(wf, /if \[ ! -x musl-tools\/bin\/npm \]; then apk add --no-cache npm; fi/);
  assert.match(wf, /has no published SHA256/);
  assert.match(wf, /alpine:3\.23/);
  const all = read('.github/workflows/release-all.yml');
  assert.match(all, /uses: \.\/\.github\/workflows\/musl\.yml/);
  assert.match(all, /needs: \[prepare, release, musl\][\s\S]*?only: '\["x86_64-musl","aarch64-musl"\]'/);
});

test('the musl AppImages are named apart and started inside Alpine', () => {
  const wf = read('.github/workflows/AppImage.yml');
  const targets = JSON.parse(read('releases/appimage/targets.json'));
  for (const [name, bundle] of [['x86_64-musl', 'linux-x64-musl'], ['aarch64-musl', 'linux-arm64-musl']]) {
    assert.equal(targets.find(row => row.name_arch === name)?.bundle_arch, bundle);
  }
  assert.match(wf, /name="WeKan-\$\{version\}-\$\{NAME_ARCH\}"/);
  // The matrix value reaches the script through env (template-injection
  // hardening, tests/workflowHardening.test.cjs).
  assert.match(wf, /MATRIX_MUSL: \$\{\{ matrix\.musl \}\}/);
  assert.match(wf, /if \[ "\$\{MATRIX_MUSL\}" = true \]; then\n\s+docker run --rm -v[^\n]*alpine:3\.23/);
  assert.match(wf, /if \[ "\$\{MATRIX_MUSL\}" = true \]; then\n\s+required="\$required bundle\/node-runtime\/libstdc\+\+\.so\.6 bundle\/node-runtime\/libgcc_s\.so\.1"\n\s+else\n\s+required="\$required bundle\/node-runtime\/libatomic\.so\.1"/);
});

test('the musl bundle carries the C++ runtime its Node.js is linked against', () => {
  // A bare Alpine has no libstdc++: every musl AppImage of v12.51 died with
  // "Error relocating ... node: _ZTVN10__cxxabiv117__class_type_infoE".
  const build = read('releases/musl/build-bundle.sh');
  const at = build.indexOf('rm -rf "$root/bundle/node-runtime"');
  const after = build.slice(at);
  assert.match(after, /for lib in libstdc\+\+\.so\.6 libgcc_s\.so\.1 \$needed; do/);
  // Every NEEDED library, not a fixed pair: x86-64's Node.js also needs
  // libatomic, and every x86_64 musl AppImage of v12.53 died without it.
  assert.match(after, /needed="\$\(readelf -dW "\$root\/bundle\/node" \| sed -n /);
  assert.match(after, /case "\$lib" in libc\.musl-\*\|ld-musl-\*\|libc\.so\) continue ;; esac/, 'musl itself is the system\'s');
  assert.match(after, /cp "\$src" "\$runtime\/\$lib"/);
  assert.match(after, /NOTICE-libstdc\+\+-libgcc\.txt/, 'the libraries go with their license');
  assert.match(after, /GPL-3\.0-or-later WITH GCC-exception-3\.1/);
  assert(after.indexOf('for lib in') < after.indexOf('releases/bsd/smoke.sh'), 'in place before the bundle is started');
  // Legacy bundles still need the old library path fallback.
  assert.match(read('releases/ferretdb/start-wekan.sh'), /if \[ -d "\$DIR\/node-runtime" \]; then\n\s+export LD_LIBRARY_PATH="\$DIR\/node-runtime/);
});

test('desktop helpers and the server use the packaged musl interpreter on Ubuntu', () => {
  const build = read('releases/musl/build-bundle.sh');
  assert.ok(build.includes('cp -L "$loader" "$runtime/ld-musl"'));
  assert.ok(build.includes('run-node,exec-path.cjs,COPYRIGHT-musl'));
  assert.ok(read('releases/desktop/WeKanDesktop.lpr').includes("Engine := Root + 'node-runtime/run-node'"));
  assert.ok(read('releases/ferretdb/start-wekan.sh').includes('NODE="$DIR/node-runtime/run-node"'));
  const smoke = read('.github/workflows/AppImage.yml');
  assert.ok(smoke.includes('"$runtime/run-node" "$runtime/../run-wekan.cjs" --databases'));
  assert.ok(smoke.includes('if [ "$MATRIX_MUSL" != true ] && ! LD_LIBRARY_PATH'));
});

test('the musl launcher preserves paths, arguments and Node child launches', () => {
  const {spawnSync} = require('node:child_process');
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || require('node:os').tmpdir(), 'musl test '));
  try {
    const runtime = path.join(tmp, 'node-runtime');
    fs.mkdirSync(runtime);
    for (const name of ['run-node', 'exec-path.cjs']) {
      fs.copyFileSync(path.join(ROOT, 'releases/musl', name), path.join(runtime, name));
    }
    const run = path.join(runtime, 'run-node');
    const invoke = () => spawnSync(run, ['-e', 'console.log(process.execPath)', 'a b'], {encoding: 'utf8'});
    const missing = invoke();
    assert.notEqual(missing.status, 0);
    assert.match(missing.stderr, /ld-musl/);
    fs.writeFileSync(path.join(runtime, 'ld-musl'), `#!/bin/sh
set -eu
test "$1" = --library-path
test "$2" = "$(dirname "$0")"
test "$3" = "$2/../node"
test "$7" = 'console.log(process.execPath)'
test "$8" = 'a b'
shift 3
exec "${process.execPath}" "$@"
`, {mode: 0o755});
    const result = invoke();
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.trim(), run);
  } finally {
    fs.rmSync(tmp, {recursive: true, force: true});
  }
});

test('negative: a missing C++ runtime stops the build, and the AppImage smoke adds none', () => {
  const build = read('releases/musl/build-bundle.sh');
  assert.match(build, /\[ -f "\$src" \] \|\| \{ echo "::error::this Alpine has no \/usr\/lib\/\$lib/);
  // The AppImage is started in an Alpine with only curl added, as a user's
  // would be: installing libstdc++ there would hide this fault again.
  const wf = read('.github/workflows/AppImage.yml');
  const smoke = wf.slice(wf.indexOf('alpine:3.23 sh -ec'), wf.indexOf('alpine:3.23 sh -ec') + 400);
  assert.match(smoke, /apk add --no-cache curl >\/dev\/null/);
  assert.doesNotMatch(smoke, /libstdc\+\+|libgcc|libatomic/);
  // The AppImage build checks the bundle holds every library its Node.js
  // needs before it packs it.
  const check = wf.slice(wf.indexOf('required="bundle/main.js'), wf.indexOf('python3 releases/check-telemetry.py --bundle bundle'));
  assert.match(check, /for lib in \$\(readelf -dW bundle\/node \| sed -n /);
  assert.match(check, /required="\$required bundle\/node-runtime\/\$lib"/);
});

test('negative: a bundle Node.js with no NEEDED libraries read stops the build', () => {
  const build = read('releases/musl/build-bundle.sh');
  assert.match(build, /\[ -n "\$needed" \] \|\| \{ echo "::error::readelf found no NEEDED libraries/);
  assert.match(read('.github/workflows/musl.yml'), /apk add --no-cache [^\n]*binutils[^\n]*libatomic/, 'readelf, and libatomic to copy');
});

test('every AppImage job has its own name, and each musl AppImage is built by ONE call', () => {
  // v12.54: the glibc call built the musl rows too, so "AppImage x86_64" and
  // "AppImage aarch64" ran twice in each group, and their logs collided in
  // the run's log archive (files that ask to be overwritten when unpacked).
  const wf = read('.github/workflows/AppImage.yml');
  assert.match(wf, /\n    name: AppImage \$\{\{ matrix\.name_arch \|\| matrix\.appimage_arch \}\}\n/);
  const rows = JSON.parse(read('releases/appimage/targets.json'))
    .map(row => row.name_arch || row.appimage_arch);
  assert.deepEqual(rows, ['x86_64', 'aarch64', 'i686', 'armhf', 'x86_64-musl', 'aarch64-musl']);
  assert.equal(new Set(rows).size, rows.length, 'negative: no two matrix rows share a job name');
  const all = read('.github/workflows/release-all.yml');
  const calls = all.split('uses: ./.github/workflows/AppImage.yml').slice(1).map(c => /only: '(\[[^']*\])'/.exec(c.slice(0, 600)));
  assert.equal(calls.length, 2);
  assert(calls.every(Boolean), 'negative: no call builds every row');
  const built = calls.flatMap(m => JSON.parse(m[1]));
  assert.deepEqual([...built].sort(), [...rows].sort(), 'every row built, each exactly once');
});

test('AppImage publication checks only selected targets with published source bundles', () => {
  const { spawnSync } = require('node:child_process');
  const appimage = read('.github/workflows/AppImage.yml');
  const step = appimage.slice(appimage.indexOf('      - name: Say what was built, and what was not'))
    .split('        run: |\n')[1].replace(/^ {10}/gm, '');
  const rows = JSON.parse(read('releases/appimage/targets.json'));
  for (const [arch, published, cancelled, status, message] of [
    ['x86_64-musl', ['wekan-13.53-amd64.zip'], false, 0, 'has no wekan-13.53-linux-x64-musl.zip'],
    ['x86_64-musl', ['wekan-13.53-linux-x64-musl.zip', 'WeKan-13.53-x86_64.AppImage'], false, 1, '::error::'],
    ['x86_64-musl', ['wekan-13.53-linux-x64-musl.zip', 'WeKan-13.53-x86_64-musl.AppImage',
      'WeKan-13.53-x86_64-musl.AppImage.sha256sum', 'WeKan-13.53-x86_64-musl.AppImage.md5sum'],
    false, 0, 'and its checksums are published'],
    ['armhf', ['wekan-13.53-armhf.zip'], false, 0, '::warning::'],
    ['x86_64-musl', ['wekan-13.53-linux-x64-musl.zip'], true, 0, '::warning::'],
  ]) {
    const include = rows.filter(row => (row.name_arch || row.appimage_arch) === arch);
    const result = spawnSync('bash', ['-c', 'gh() { printf "%s\\n" "$ASSETS"; }\n' + step], {
      encoding: 'utf8',
      env: { ...process.env, GITHUB_CTX_REPOSITORY: 'wekan/wekan', NEEDS_RELEASE_TAG: 'v13.53',
        NEEDS_RELEASE_VERSION: '13.53', NEEDS_BUILD_RESULT: cancelled ? 'cancelled' : 'success',
        NEEDS_RELEASE_MATRIX: JSON.stringify({ include }), ASSETS: published.join('\n') },
    });
    assert.equal(result.status, status, result.stderr);
    assert.ok(result.stdout.includes(message), result.stdout);
  }
});

test('recovery plans missing musl ZIPs before rebuilding AppImages', () => {
  const { execFileSync } = require('node:child_process');
  const expected = version => execFileSync('bash', ['releases/expected-assets.sh', version],
    { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(line => line.startsWith('musl '));
  assert.deepEqual(expected('12.40'), []);
  assert.deepEqual(expected('13.52'), JSON.parse(read('releases/musl/targets.json'))
    .map(({ target }) => `musl ${target} wekan-13.52-${target}.zip sums`));

  const recovery = read('.github/workflows/release-all-missing.yml');
  assert.match(recovery, /for kind in .*\bmusl\b/);
  const job = recovery.match(/^  musl:\n([\s\S]*?)(?=^  \S)/m)[1];
  assert.match(job, /uses: \.\/\.github\/workflows\/musl\.yml/);
  assert.match(job, /only: \$\{\{ needs\.plan\.outputs\.musl \}\}/);
  assert.match(recovery, /appimage:\n[^\n]+\n    needs: \[plan, extra-arches, musl\]/);
  assert.match(recovery, /name: what is still missing\n    needs: \[[^\n]+\bmusl\b/);
});

console.log(`muslBundles: ${passed} tests passed`);
