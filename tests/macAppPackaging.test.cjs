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

  assert.match(mac, /arch: arm64\s+bundle_arch: mac-arm64\s+runner: macos-15/);
  assert.match(mac, /arch: amd64\s+bundle_arch: mac-x64\s+runner: macos-15-intel/);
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
  assert.match(pack, /ditto "\$scratch\/layout" "\$volume"\s+hdiutil detach "\$volume"\s+mounted=false\s+hdiutil convert[^\n]*-format UDZO/);
  assert.match(pack, /if \$mounted; then\s+hdiutil detach "\$volume" \|\| [^\n]*return 1/);
  assert.match(mac, /hdiutil attach[^\n]*-readonly/);
  assert.match(mac, /codesign --verify --strict "\$app"/);
  assert.match(mac, /dist\/\*\.dmg\.sha256sum/);
  assert.doesNotMatch(mac, /dist\/[^\n]*\.app\.zip/);
});

test('a failed image copy detaches before cleanup and keeps a busy volume intact', { skip: process.platform === 'win32' }, () => {
  const { spawnSync } = require('node:child_process');
  const { mkdtempSync, existsSync, rmSync } = require('node:fs');
  const pack = read('releases/mac/package-app.sh');
  const cleanup = pack.slice(pack.indexOf('volume="$scratch/volume"'), pack.indexOf('app="$scratch/layout/WeKan.app"'));
  const copy = pack.slice(pack.indexOf('size_kib='), pack.indexOf('hdiutil verify'));
  for (const busy of [false, true]) {
    const scratch = mkdtempSync(path.join(require('node:os').tmpdir(), 'mac-image-'));
    try {
      const result = spawnSync('bash', ['-c', `
        set -eu
        scratch="$TEST_SCRATCH"
        busy="$TEST_BUSY"
        mkdir "$scratch/layout"
        hdiutil() {
          echo "$1"
          if [ "$1" = detach ]; then
            test "$2" = "$scratch/volume" && test "$busy" = false
          fi
        }
        ditto() { return 1; }
        ${cleanup}
        ${copy}
      `], { encoding: 'utf8', env: { ...process.env, TEST_SCRATCH: scratch, TEST_BUSY: String(busy) } });
      assert.notEqual(result.status, 0);
      assert.equal(result.stdout.trim(), 'create\nattach\ndetach');
      assert.equal(existsSync(scratch), busy);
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
