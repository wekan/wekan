const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

const root = path.resolve(__dirname, '..');
const read = (name) => readFileSync(path.join(root, name), 'utf8');

test('both Mac app architectures are released and can be rebuilt if missing', () => {
  const mac = read('.github/workflows/mac.yml');
  const all = read('.github/workflows/release-all.yml');
  const missing = read('.github/workflows/release-all-missing.yml');
  const assets = execFileSync('bash', ['releases/expected-assets.sh', '99.1'], {
    cwd: root,
    encoding: 'utf8',
  });

  assert.match(mac, /runs-on: macos-15\s/);
  assert.match(mac, /arch: arm64\s+bundle_arch: mac-arm64/);
  assert.match(mac, /arch: amd64\s+bundle_arch: mac-x64/);
  assert.match(mac, /if \[ "\$MAC_ARCH" = amd64 \]; then\s+test "\$\(payload\/bundle\/node -p process.arch\)" = x64 \|\| \{[^}]+exit 1/);
  assert.match(mac, /shasum -a 256 -c "\$zip\.sha256sum"/);
  assert.match(mac, /for file in main\.js node ferretdb start-wekan\.sh/);
  assert.match(mac, /Smoke test Node\.js, FerretDB and Meteor/);
  assert.match(all, /mac-app:[\s\S]*?needs: \[prepare, release, build-mac-arm64, build-mac-x64\]/);
  assert.match(missing, /mac:[\s\S]*?uses: \.\/\.github\/workflows\/mac\.yml/);
  for (const arch of ['arm64', 'amd64']) {
    assert.ok(assets.includes(`mac ${arch} WeKan-99.1-mac-${arch}.dmg sums`));
  }
});

test('Mac DMG contains the drag target and validates the mounted app before upload', () => {
  const pack = read('releases/mac/package-app.sh');
  const mac = read('.github/workflows/mac.yml');
  assert.match(pack, /ln -s \/Applications "\$scratch\/layout\/Applications"/);
  assert.doesNotMatch(pack, /-srcfolder/);
  assert.match(pack, /hdiutil attach[^\n]*-mountpoint "\$volume"/);
  assert.match(pack, /volume="\$scratch\/volume"/);
  assert.match(pack, /ditto "\$scratch\/layout" "\$volume"\s+detach_volume\s+mounted=false\s+hdiutil convert[^\n]*-format UDZO/);
  assert.match(pack, /if \$mounted; then\s+detach_volume \|\| [^\n]*return 1/);
  assert.match(mac, /hdiutil attach[^\n]*-readonly/);
  assert.match(mac, /codesign --verify --strict "\$app"/);
  assert.match(mac, /dist\/\*\.dmg\.sha256sum/);
  assert.doesNotMatch(mac, /dist\/[^\n]*\.app\.zip/);
});

test('DMG cleanup handles delayed detach and preserves busy or unknown mounts', { skip: process.platform === 'win32' }, () => {
  const { spawnSync } = require('node:child_process');
  const { mkdtempSync, existsSync, rmSync } = require('node:fs');
  const pack = read('releases/mac/package-app.sh');
  const cleanup = pack.slice(pack.indexOf('volume="$scratch/volume"'), pack.indexOf('app="$scratch/layout/WeKan.app"'));
  const copy = pack.slice(pack.indexOf('size_kib='), pack.indexOf('hdiutil verify'));
  for (const mode of ['failed-copy', 'busy', 'delayed', 'unmounted', 'retry', 'late-eject', 'force', 'unknown']) {
    const scratch = mkdtempSync(path.join(require('node:os').tmpdir(), 'mac-image-'));
    try {
      const result = spawnSync('bash', ['-c', `
        set -eu
        scratch="$TEST_SCRATCH"
        name=fixture
        mode="$TEST_MODE"
        attempts=0
        sleep() { :; }
        sync() { echo synced; }
        mkdir "$scratch/layout"
        hdiutil() {
          if [ "$1" = info ]; then
            [ "$mode" != unknown ] || return 1
            if [ "$mode" = delayed ]; then
              echo '<plist><dict><key>images</key><array/></dict></plist>'
            elif [ "$mode" = force ] || [ "$mode" = unmounted ] || { [ "$mode" = late-eject ] && [ "$attempts" -ne 3 ]; }; then
              echo "<plist><dict><key>images</key><array><dict><key>image-path</key><string>$scratch/writable.dmg</string><key>system-entities</key><array><dict><key>dev-entry</key><string>/dev/disk42</string></dict></array></dict></array></dict></plist>"
            else
              echo "<plist><dict><key>images</key><array><dict><key>image-path</key><string>$scratch/writable.dmg</string></dict></array></dict></plist>"
            fi
            return
          fi
          echo "$1"
          if [ "$1" = detach ]; then
            attempts=$((attempts + 1))
            if [ "$2" = -force ]; then
              echo "forced=$3"
              [ "$3" = /dev/disk42 ] || exit 2
              [ "$mode" != force ] || return 0
              shift
            fi
            # v13.90 Intel runner: three timeouts, then an absent mount
            # point, then successful ejection of the backing device.
            if [ "$mode" = late-eject ]; then
              echo "target=$2"
              [ "$attempts" -ge 5 ] && [ "$2" = /dev/disk42 ]
              return
            fi
            if [ "$mode" = unmounted ]; then test "$2" = /dev/disk42; return; fi
            test "$2" = "$scratch/volume" || return 1
            [ "$mode" = failed-copy ] || { [ "$mode" = retry ] && [ "$attempts" -gt 1 ]; }
          fi
        }
        ditto() { [ "$mode" != failed-copy ]; }
        ${cleanup}
        ${copy}
      `], { encoding: 'utf8', env: { ...process.env, TEST_SCRATCH: scratch, TEST_MODE: mode } });
      const success = ['delayed', 'retry', 'unmounted', 'late-eject', 'force'].includes(mode);
      assert.equal(result.status === 0, success, mode + result.stderr);
      assert.equal(result.stdout.includes('convert'), success, mode);
      assert.equal(result.stdout.split('detach').length - 1,
        ({ force: 3, retry: 2, unmounted: 2, 'late-eject': 5, busy: 6, unknown: 6 })[mode] || 1, mode);
      if (mode === 'force') assert.match(result.stdout, /synced\ndetach\nforced=\/dev\/disk42\nconvert/);
      if (mode !== 'force' && mode !== 'late-eject') assert.doesNotMatch(result.stdout, /forced=/);
      if (mode === 'late-eject') {
        const targets = result.stdout.split('\n').filter(line => line.startsWith('target='));
        const volume = 'target=' + scratch + '/volume';
        const disk = 'target=/dev/disk42';
        assert.deepEqual(targets, [volume, disk, disk, volume, disk]);
      }
      assert.equal(existsSync(scratch), mode === 'busy' || mode === 'unknown', mode);
    } finally {
      rmSync(scratch, { recursive: true, force: true });
    }
  }
});

test('the Caddy configuration keeps local HTTPS private and separates both ports', () => {
  const { getConfiguration } = require('../releases/server-launch-settings.cjs');
  const data = '/data';
  assert.equal(getConfiguration({}, {}, data).caddy, undefined);
  const local = getConfiguration({ port: 8080, rootURL: 'https://localhost:8443', https: 'local' }, {}, data);
  const services = local.caddy.apps;
  assert.deepEqual(services.http.servers.wekan.listen, ['127.0.0.1:8443', '[::1]:8443']);
  assert.deepEqual(services.http.servers.wekan.routes[0].handle[0].upstreams, [{ dial: '127.0.0.1:8080' }]);
  assert.equal(services.pki.certificate_authorities.local.install_trust, false);
  assert.equal(services.tls.automation.policies[0].issuers[0].module, 'internal');
  assert.throws(() => getConfiguration({ port: 443, rootURL: 'https://localhost', https: 'local' }, {}, data));
  assert.throws(() => getConfiguration({ rootURL: 'https://127.0.0.1', https: 'public' }, {}, data));
  const remote = getConfiguration({ rootURL: 'https://board.example.org', https: 'public' }, {}, data);
  assert.deepEqual(remote.caddy.apps.http.servers.wekan.listen, [':443']);
  assert.equal(remote.caddy.apps.pki, undefined);
});

test('Mac smoke test stops the whole app group without an unbounded wait', { skip: process.platform === 'win32' }, () => {
  const { spawnSync } = require('node:child_process');
  const workflow = read('.github/workflows/mac.yml');
  assert.match(workflow, /python3 releases\/mac\/smoke-app.py/);
  assert.doesNotMatch(workflow, /trap 'kill.*wait/);
  const result = spawnSync('python3', ['-B', 'tests/mac-smoke-app.py'], {
    cwd: root, encoding: 'utf8', timeout: 10000,
  });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.doesNotMatch(result.stdout, /::error::/, 'negative fixtures must not annotate the real build');
});

test('all macOS release paths sign before publication, including recovery', () => {
  const script = read('.github/scripts/sign-mac.sh');
  const keys = ['APPLE_CERTIFICATE_BASE64', 'APPLE_CERTIFICATE_PASSWORD',
    'APPLE_ID', 'APPLE_TEAM_ID', 'APPLE_APP_SPECIFIC_PASSWORD'];
  for (const file of ['release-all', 'release-all-missing', 'bun', 'bunaot', 'bun-single-file', 'single-file', 'mac']) {
    const source = read('.github/workflows/' + file + '.yml');
    for (const call of source.matchAll(/uses: \.\/\.github\/workflows\/(?:bun|bunaot|bun-single-file|single-file|mac)\.yml\n([\s\S]*?)    permissions:/g)) {
      for (const key of keys) assert.ok(call[1].includes('secrets.' + key), file + ' ' + key);
    }
    if (file === 'release-all-missing') continue;
    const steps = source.split('      - ').filter(step => step.includes('scripts/sign-mac.sh'));
    assert.equal(steps.length, file === 'release-all' ? 2 : 1, file);
    for (const step of steps) {
      for (const key of keys) assert.ok(step.includes('secrets.' + key), file + ' ' + key);
    }
    if (file === 'release-all') assert.equal(source.match(/steps\.signed\.outcome == 'success'/g).length, 2);
    if (file === 'bun-single-file') assert.equal(source.match(/steps\.signed\.outcome == 'success'/g).length, 2);
  }
  assert.match(script, /sign_tree "\$app\/Contents\/Resources"\s+sign_native "\$app"/);
  assert.match(script, /--options runtime/);
  assert.match(script, /--timestamp/);
  assert.match(script, /notarytool submit[\s\S]*stapler staple[\s\S]*stapler validate[\s\S]*shasum -a 256/);
  assert.doesNotMatch(read('releases/mac/package-app.sh'), /--sign -/);
});

test('macOS signing refuses missing credentials and Apple rejection, and hashes signed bytes', {
  skip: process.platform !== 'darwin',
}, () => {
  const fs = require('node:fs');
  const { spawnSync } = require('node:child_process');
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'sign-mac-'));
  try {
    const stub = (name, body) => fs.writeFileSync(path.join(dir, name), '#!/bin/bash\nset -eu\n' + body, {mode: 0o755});
    stub('security', `if [ "$1" = list-keychains ]; then
      if [ "$#" = 3 ]; then echo '    "/test/login keychain-db"'
      else printf '%s\\n' "$@" > search-list; fi
    elif [ "$1" = find-identity ]; then
      echo '1) 0123456789012345678901234567890123456789 "Developer ID Application: Example (TESTTEAM)"'
    fi`);
    stub('codesign', `if [ "$1" = --force ]; then
      grep -q '/sign.keychain-db$' search-list
      echo "$*" >> signed
      for last in "$@"; do :; done; printf signed >> "$last"
    fi`);
    stub('xcrun', `if [ "$2" = submit ]; then
      printf '{"id":"fixture","status":"%s"}' "$STATUS"
    fi`);
    const run = (status, args, cert = 'YWJj') => spawnSync('bash', [path.join(root, '.github/scripts/sign-mac.sh'), ...args], {
      cwd: dir, encoding: 'utf8', env: {PATH: dir + ':/usr/bin:/bin', APPLE_CERTIFICATE_BASE64: cert,
        APPLE_CERTIFICATE_PASSWORD: 'fixture', APPLE_ID: 'fixture', APPLE_TEAM_ID: 'TESTTEAM',
        APPLE_APP_SPECIFIC_PASSWORD: 'fixture', STATUS: status},
    });
    fs.writeFileSync(path.join(dir, 'test-single-file'), 'fixture');
    const single = ['single', 'test-single-file'];
    assert.notEqual(run('Accepted', single, '').status, 0);
    assert.notEqual(run('Invalid', single).status, 0);
    assert.ok(!fs.existsSync(path.join(dir, 'test-single-file.sha256sum')));
    fs.mkdirSync(path.join(dir, 'bundle'));
    for (const name of ['node', 'native addon.node']) fs.copyFileSync('/usr/bin/true', path.join(dir, 'bundle', name));
    fs.writeFileSync(path.join(dir, 'bundle/main.js'), 'fixture');
    execFileSync('zip', ['-qr', 'bundle.zip', 'bundle'], {cwd: dir});
    for (const args of [single, ['zip', 'bundle.zip']]) {
      const result = run('Accepted', args);
      assert.equal(result.status, 0, result.stderr);
      execFileSync('shasum', ['-a', '256', '-c', args[1] + '.sha256sum'], {cwd: dir});
    }
    assert.deepEqual(fs.readFileSync(path.join(dir, 'search-list'), 'utf8').trim().split('\n'),
      ['list-keychains', '-d', 'user', '-s', '/test/login keychain-db']);
    const signed = fs.readFileSync(path.join(dir, 'signed'), 'utf8');
    assert.match(signed, /--entitlements .*jit.plist .*bundle\/node/);
    assert.match(signed, /bundle\/native addon.node/);
    assert.doesNotMatch(signed, /main.js/);
    assert.ok(execFileSync('unzip', ['-p', 'bundle.zip', 'bundle/node'], {cwd: dir}).toString().endsWith('signed'));
    assert.deepEqual(fs.readdirSync(path.join(dir, '.tools/tmp')), []);
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});

test('local Mac signing keeps the source and only submits with a profile', {
  skip: process.platform !== 'darwin',
}, () => {
  assert.match(read('build.sh'), /Release\|Sign macOS .*sign-local\.sh\|\|\|sign-mac/);
  execFileSync('bash', ['tests/macLocalSign.sh'], { cwd: root });
});
