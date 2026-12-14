'use strict';

// WeKan on Android, for Termux (the Planned Android item): the Linux bundles
// rebuilt inside Termux's own image with wekan/node-patches' node-android-<cpu>
// (.github/workflows/android.yml, releases/android/build-bundle.sh).
// Run: node tests/androidBundles.test.cjs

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

test('all four Android CPUs, each from the Linux bundle of its CPU, in Termux of that CPU', () => {
  const targets = JSON.parse(read('releases/android/targets.json'));
  assert.deepEqual(targets.map(t => t.target).sort(), ['android-arm64', 'android-armv7', 'android-x64', 'android-x86']);
  const base = Object.fromEntries(targets.map(t => [t.target, [t.base, t.termux_arch]]));
  assert.deepEqual(base['android-arm64'], ['arm64', 'aarch64']);
  assert.deepEqual(base['android-x64'], ['amd64', 'x86_64']);
  const resolver = read('releases/resolve-node-source.sh');
  for (const t of targets) assert.match(resolver, new RegExp(`${t.target}\\)\\s+nodename="${t.target}"\\s*;\\s*asset="node-${t.target}"`), t.target);
});

test('the bundle is rebuilt by the Android Node.js itself, checked and started', () => {
  const build = read('releases/android/build-bundle.sh');
  assert.match(build, /process\.platform !== "android"/, 'an Android Node.js, not Termux\'s or the host\'s');
  assert.match(build, /npm\(\) \{ "\$node" "\$npm_cli" "\$@"; \}/, 'npm run by that Node.js, so addons build for it');
  // sharp is an application package (programs/server/npm/node_modules): its
  // glibc packages go from there, and it is built from source in its own
  // directory, falling back to WebAssembly with a warning. Until v12.44 both
  // happened in programs/server/node_modules, where sharp is not.
  assert.match(build, /appmods="\$server\/npm\/node_modules"\nrm -rf "\$appmods\/@img\/sharp-linux-"\*/);
  assert.doesNotMatch(build, /rm -rf "\$server\/node_modules\/@img/, 'not the wrong directory');
  assert.match(build, /mktemp -d "\$TMPDIR\/android-sharp\.XXXXXX"/);
  assert.match(build, /trap 'rm -rf "\$sharp_tools"' EXIT/);
  assert.match(build, /--prefix "\$sharp_tools" --no-save --omit=dev --ignore-scripts/);
  assert.match(build, /"\$sharp_tools\/node_modules\/\.bin\/node-gyp" install --devdir "\$sharp_tools\/headers"/);
  assert.match(build, /node_headers="\$sharp_tools\/headers\/\$\("\$node" -p process\.versions\.node\)"/);
  assert.match(build, /android_ndk_path\)\/sources\/android\/cpufeatures[^\n]*\n\s+"\$node_headers\/include\/node\/common\.gypi"/);
  assert.match(build, /cd "\$sharp_tools\/sharp" &&\s+PATH="\$root\/android-tools:\$sharp_tools\/node_modules\/\.bin:\$PATH"[^\n]*\n\s+NODE_PATH="\$sharp_tools\/node_modules[^\n]*\n\s+npm_package_config_node_gyp_nodedir="\$node_headers"[^\n]*\n\s+"\$node" install\/build\.js/);
  assert.match(build, /cp -R "\$appmods\/sharp" "\$sharp_tools\/sharp"/);
  assert.match(build, /cp src\/build\/Release\/sharp-android-"\$arch"-\*\.node "\$appmods\/sharp\/src\/build\/Release\/"/);
  assert.match(build, /::warning::sharp could not be built[^\n]*WebAssembly/);
  // Termux's user does not own the bind mount: chmod only what is not
  // already executable (v12.43-v12.44 stopped at "Operation not permitted").
  assert.match(build, /\[ -x "\$node" \] \|\| chmod \+x "\$node"/);
  assert.doesNotMatch(build, /^chmod \+x/m, 'no unconditional chmod');
  assert.match(build, /\(cd "\$server\/npm" && "\$root\/bundle\/node" <<'NODE'/, 'sharp resolves where the application resolves it');
  assert.match(build, /await sharp\(input\)\.resize\(2, 2\)\.png\(\)\.toBuffer/);
  assert.match(build, /rm -rf "\$root\/bundle\/node-runtime"/);
  assert.match(build, /check-addon-arch\.mjs" "\$root\/bundle" "\$arch" --platform linux/);
  assert.match(build, /require\('sharp'\)/);
  assert.match(build, /releases\/bsd\/smoke\.sh" "\$root\/bundle"/);
});

test('argon2 and bcrypt are compiled for Android and must load before the bundle starts', () => {
  // v12.78: npm 12 blocked their install scripts - allowScripts covers declared
  // dependencies only - so nothing was compiled, check-addon-arch passed the
  // Linux prebuilds, and every Android bundle crash-looped on "No native build
  // was found for platform=android" until the 240 s smoke test gave up.
  const build = read('releases/android/build-bundle.sh');
  const prepare = build.indexOf('"$node" "$root/releases/prepare-bundle-npm.mjs" "$root/bundle"');
  // Through npm-retry.sh since v13.03's Sandstorm .spk was lost to a 504 from
  // github.com (tests/npmRetry.test.cjs): the same install, retried on outage.
  const install = build.indexOf('(cd "$server" && bash "$root/releases/npm-retry.sh" "$node" "$npm_cli" install)');
  const loads = build.indexOf('for (const name of ["argon2", "bcrypt"])');
  assert.ok(prepare > 0 && prepare < install, 'the bundle declares its installers before npm installs');
  assert.ok(loads > install && loads < build.indexOf('check-addon-arch.mjs'), 'loaded with Android Node.js right after the install');
  assert.match(build, /cd "\$server\/npm\/node_modules\/meteor\/accounts-password" && "\$node" -e/);
  assert.match(build, /::error::\$\{name\} has no Android addon/);
});

test('Android and musl recovery distinguish missing bundles from failed downloads', () => {
  const { spawnSync } = require('node:child_process');
  for (const name of ['android', 'musl']) {
    const workflow = read('.github/workflows/' + name + '.yml');
    const staging = workflow.match(/        id: fetch\n[\s\S]*?        run: \|\n([\s\S]*?)\n          sha256sum -c/)[1];
    for (const [mode, status, attempts] of [['absent', 0, 0], ['no-checksum', 1, 0], ['offline', 1, 3]]) {
      const result = spawnSync('bash', ['-c', `
        GITHUB_OUTPUT=/dev/stdout
        GITHUB_REPOSITORY=wekan/wekan
        TAG=v13.53
        TARGET=android-armv7
        BASE=armv7
        gh() {
          if [ "$2" = download ]; then echo download-attempt >&2; return 1; fi
          if [ "$DOWNLOAD_MODE" != absent ]; then echo wekan-13.53-armv7.zip; fi
          if [ "$DOWNLOAD_MODE" = offline ]; then echo wekan-13.53-armv7.zip.sha256sum; fi
          return 0
        }
        sleep() { :; }
        ${staging}
      `], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, DOWNLOAD_MODE: mode } });
      assert.equal(result.status, status, result.stderr);
      assert.equal((result.stderr.match(/download-attempt/g) || []).length, attempts);
      assert.equal(result.stdout.includes('skip=true'), mode === 'absent');
    }
  }
});

test('repack workflows skip an unpublished runtime and fail on resolver errors', () => {
  const { spawnSync } = require('node:child_process');
  for (const name of ['android', 'bsd', 'musl']) {
    const workflow = read('.github/workflows/' + name + '.yml');
    // Keep the command and its two checks, without fetching any runtime.
    const start = workflow.search(/^ {10}(?:rc=0; )?out="\$\(bash releases\/resolve-node-source\.sh/m);
    const end = workflow.indexOf('          fi', workflow.indexOf('could not resolve', start));
    assert.ok(start >= 0 && end > start, name);
    const step = workflow.slice(start, end + '          fi'.length);
    for (const [status, found, expected] of [[3, false, 0], [1, false, 1], [0, false, 1], [0, true, 0]]) {
      const result = spawnSync('bash', ['-c', `
        set -euo pipefail
        GITHUB_OUTPUT=/dev/stdout
        TARGET=sample
        NODE_PLATFORM=sample
        node_version=26.15.0
        bash() { echo node_found=${found}; return ${status}; }
        ${step}
      `], { encoding: 'utf8' });
      assert.equal(result.status, expected, name + ': ' + result.stderr);
      assert.equal(result.stdout.includes('skip=true'), status === 3);
    }
  }
});

test('negative: nothing is built from an unverified download, and a missing Node.js skips', () => {
  const wf = read('.github/workflows/android.yml');
  assert.match(wf, /sha256sum -c "\$zip\.sha256sum"/);
  assert.match(wf, /echo "\$node_sha256  android-node\.download" \| sha256sum -c -/);
  assert.match(wf, /has no published SHA256/);
  assert.match(wf, /has no node-\$TARGET for \$node_version yet; skipped/);
  assert.match(wf, /termux\/termux-docker:\$TERMUX_ARCH" env "ARCH=\$ARCH"/, 'values passed after Termux clears the env');
  const all = read('.github/workflows/release-all.yml');
  assert.match(all, /uses: \.\/\.github\/workflows\/android\.yml/);
  assert.match(all, /build-extra-arches, bsd, android\]/, 'single files wait for the Android bundles');
});

test('repack workflows read one exact Node.js version from the executable', () => {
  const { spawnSync } = require('node:child_process');
  for (const workflow of ['android', 'musl', 'single-file']) {
    assert.match(read(`.github/workflows/${workflow}.yml`), /bash releases\/read-bundled-node-version.sh /);
  }
  const tempRoot = path.join(ROOT, '.tools', 'tmp');
  fs.mkdirSync(tempRoot, { recursive: true });
  const dir = fs.mkdtempSync(path.join(tempRoot, 'node-version-test-'));
  const binary = path.join(dir, 'node');
  const releaseUrl = version => `https://nodejs.org/download/release/${version}/SHASUMS256.txt\0\n`;
  const run = () => spawnSync('bash', ['releases/read-bundled-node-version.sh', binary],
    { cwd: ROOT, encoding: 'utf8' });
  try {
    fs.writeFileSync(path.join(dir, '.node_version.txt'), 'v26.13.1\n');
    fs.writeFileSync(binary, releaseUrl('v26.15.0').repeat(30000));
    const valid = run();
    assert.equal(valid.status, 0, valid.stderr);
    assert.equal(valid.stdout.trim(), 'v26.15.0');
    for (const data of ['no release marker', releaseUrl('v26.15.0') + releaseUrl('v26.13.1')]) {
      fs.writeFileSync(binary, data);
      const invalid = run();
      assert.equal(invalid.status, 1);
      assert.match(invalid.stderr, /Could not determine one Node.js release version/);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the checkout is OWNED by Termux\'s user, not only writable, and handed back', () => {
  // npm chmods each package's bin on install, and only a file's owner may chmod
  // it: a+rwX alone ended every Android build of v12.51 with EPERM.
  const wf = read('.github/workflows/android.yml');
  const run = wf.slice(wf.indexOf('- name: Rebuild and start it in Termux'), wf.indexOf('- name: Package'));
  assert.match(run, /owner="\$\(docker run --rm --security-opt seccomp=unconfined "termux\/termux-docker:\$TERMUX_ARCH" sh -c 'echo "\$\(id -u\):\$\(id -g\)"'/);
  assert.match(run, /sudo chown -R "\$owner" \./);
  assert(run.indexOf('sudo chown -R "$owner"') < run.indexOf('bash releases/android/build-bundle.sh'), 'owned before npm runs');
  const pkg = wf.slice(wf.indexOf('- name: Package'));
  assert.match(pkg, /sudo chown -R "\$\(id -u\):\$\(id -g\)" \./, 'the runner takes the checkout back');
});

test('negative: an unreadable uid stops the job instead of chowning to nothing', () => {
  const wf = read('.github/workflows/android.yml');
  assert.match(wf, /\*\) echo "::error::Could not read the uid of Termux's user/);
});

test('termux-exec is preloaded before npm, so #!/usr/bin/env scripts run', () => {
  // The workflow starts bash without Termux's login, which is what exports
  // termux-exec; without it bcrypt's install script ended every Android build
  // of v12.53: "sh: 1: node-gyp-build: not found".
  const build = read('releases/android/build-bundle.sh');
  const preload = build.indexOf('export LD_PRELOAD="$lib"');
  assert(preload > 0, 'LD_PRELOAD is exported');
  assert.match(build, /"\$PREFIX\/lib\/libtermux-exec-ld-preload\.so" "\$PREFIX\/lib\/libtermux-exec\.so"/, 'both termux-exec generations, newest first, as login does');
  assert.match(build, /LD_PRELOAD="\$lib" sh -c true/, 'kept only if a program still starts with it');
  assert(preload < build.indexOf('(cd "$server" && bash "$root/releases/npm-retry.sh" "$node" "$npm_cli" install)'), 'before npm runs any install script');
});

test('negative: an LD_PRELOAD already set is not replaced', () => {
  const build = read('releases/android/build-bundle.sh');
  assert.match(build, /if \[ -z "\$\{LD_PRELOAD:-\}" \]/);
});

test('Android ARMv7 registers QEMU before starting Termux and reports Docker errors', () => {
  const targets = JSON.parse(read('releases/android/targets.json'));
  assert.equal(targets.find(target => target.target === 'android-armv7').runner, 'ubuntu-24.04');
  const wf = read('.github/workflows/android.yml');
  const qemu = wf.indexOf('- name: Set up QEMU for 32-bit ARM Termux');
  const termux = wf.indexOf('- name: Rebuild and start it in Termux');
  assert(qemu >= 0 && qemu < termux);
  assert.match(wf.slice(qemu, termux), /matrix\.target == 'android-armv7'[\s\S]+platforms: arm/);
  assert.match(wf.slice(termux), /set -o pipefail\s+if ! owner=.*docker run/);
});

test('release recovery plans every Android bundle and waits before building single files', () => {
  const { execFileSync } = require('node:child_process');
  const expected = version => execFileSync('bash', ['releases/expected-assets.sh', version],
    { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(line => line.startsWith('android '));
  assert.deepEqual(expected('12.40'), []);
  assert.deepEqual(expected('13.52'), JSON.parse(read('releases/android/targets.json'))
    .map(({ target }) => `android ${target} wekan-13.52-${target}.zip sums`));

  const recovery = read('.github/workflows/release-all-missing.yml');
  assert.match(recovery, /for kind in .*\bandroid\b/);
  const job = recovery.match(/^  android:\n([\s\S]*?)(?=^  \S)/m)[1];
  assert.match(job, /needs: \[plan, extra-arches\]/);
  assert.match(job, /uses: \.\/\.github\/workflows\/android\.yml/);
  assert.match(job, /only: \$\{\{ needs\.plan\.outputs\.android \}\}/);
  assert.match(recovery, /single-file:\n[^\n]+\n    needs: \[plan, extra-arches, android, bsd\]/);
  assert.match(recovery, /name: what is still missing\n    needs: \[[^\n]+\bandroid\b/);
});

console.log(`androidBundles: ${passed} tests passed`);
