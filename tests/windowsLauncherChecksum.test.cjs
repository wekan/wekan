'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { test } = require('node:test');

const root = path.resolve(__dirname, '..');

test('Windows launcher staging verifies WinSW with sha256sum when shasum is unavailable', () => {
  const tempRoot = path.join(root, '.tools', 'tmp');
  fs.mkdirSync(tempRoot, { recursive: true });
  const dir = fs.mkdtempSync(path.join(tempRoot, 'windows-launcher-test-'));
  try {
    const releases = path.join(dir, 'releases');
    const bundle = path.join(dir, 'bundle');
    const bin = path.join(dir, 'bin');
    for (const folder of [path.join(releases, 'windows'), bundle, bin]) {
      fs.mkdirSync(folder, { recursive: true });
    }
    const script = path.join(releases, 'windows', 'add-launcher.sh');
    for (const file of ['windows/add-launcher.sh', 'windows/windows-service.ps1']) {
      fs.copyFileSync(path.join(root, 'releases', file), path.join(releases, file));
    }
    fs.writeFileSync(path.join(releases, 'tools-env.sh'), '');
    fs.writeFileSync(path.join(releases, 'fetch.sh'), 'printf "%s" "$3" > "$2"\n');
    fs.writeFileSync(path.join(releases, 'add-standalone-launcher.sh'), 'printf "%s" "$2" > "$1/launcher-target"\n');
    fs.writeFileSync(path.join(bin, 'shasum'), '#!/bin/sh\nexit 127\n', { mode: 0o755 });
    fs.writeFileSync(path.join(bin, 'sha256sum'), `#!/bin/sh
[ "$*" = '-c -' ] || exit 2
IFS=' ' read -r hash file
[ -s "$file" ] || exit 2
[ "$hash" = "$EXPECTED_HASH" ] || exit 1
`, { mode: 0o755 });

    const run = (arch, expectedHash) => spawnSync('bash', [script, bundle, arch], {
      env: { ...process.env, TMPDIR: dir, PATH: bin + path.delimiter + process.env.PATH, EXPECTED_HASH: expectedHash },
      encoding: 'utf8',
    });

    assert.equal(run('x64', 'wrong-digest').status, 1);
    assert.ok(!fs.existsSync(path.join(bundle, 'WinSW.exe')));
    for (const [arch, target, hash] of [
      ['x64', 'win64', '77bc980a0ad882ada588d7682ad4281fcdf4a540e6dd599e35d3a28d1f622448'],
      ['arm64', 'win-arm64', '064557d9dc462d74b4e95cda12e0ceceb4be88a8d964723137b703433302a903'],
      ['x86', 'win32', '819daf6145ce1fbc41c035476518b78ddd097c4556b19ec437abb5615f02e467'],
    ]) {
      const result = run(arch, hash);
      assert.equal(result.status, 0, result.stderr);
      assert.equal(fs.readFileSync(path.join(bundle, 'launcher-target'), 'utf8'), target);
      assert.match(fs.readFileSync(path.join(bundle, 'WinSW.exe'), 'utf8'), new RegExp(`/WinSW-${arch}\\.exe$`));
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Windows Caddy staging extracts the verified ZIP without unzip', () => {
  const tempRoot = path.join(root, '.tools', 'tmp');
  fs.mkdirSync(tempRoot, { recursive: true });
  const dir = fs.mkdtempSync(path.join(tempRoot, 'windows-caddy-test-'));
  try {
    const releases = path.join(dir, 'releases');
    const bundle = path.join(dir, 'bundle with spaces');
    const bin = path.join(dir, 'bin');
    for (const folder of [releases, bundle, bin]) {
      fs.mkdirSync(folder);
    }
    for (const file of ['add-standalone-launcher.sh', 'server-launch-settings.cjs',
      'standalone-service.cjs', 'standalone-updates.cjs']) {
      fs.copyFileSync(path.join(root, 'releases', file), path.join(releases, file));
    }
    fs.writeFileSync(path.join(releases, 'tools-env.sh'), '');
    fs.writeFileSync(path.join(releases, 'fetch.sh'), `python3 - "$2" <<'PYTHON'
import sys
from zipfile import ZipFile
with ZipFile(sys.argv[1], "w") as archive:
    archive.writestr("caddy.exe", "Caddy")
    archive.writestr("LICENSE", "Caddy license")
PYTHON
`);
    fs.writeFileSync(path.join(bin, 'unzip'), '#!/bin/sh\nexit 127\n', { mode: 0o755 });
    fs.writeFileSync(path.join(bin, 'sha256sum'), `#!/bin/sh
[ "$*" = '-c -' ] || exit 2
IFS=' ' read -r hash file
[ -s "$file" ] && [ "$hash" = ad93112d335ee687100c4c9f11bced16ca590377976b7fe7883882b9e797e472 ]
`, { mode: 0o755 });

    fs.writeFileSync(path.join(bundle, 'caddy'), 'Inherited Linux Caddy');
    const result = spawnSync('bash', [path.join(releases, 'add-standalone-launcher.sh'), bundle, 'win64'], {
      env: { ...process.env, TMPDIR: dir, PATH: bin + path.delimiter + process.env.PATH, VERSION: '13.52' },
      encoding: 'utf8',
    });

    assert.equal(result.status, 0, result.stderr);
    assert.equal(fs.readFileSync(path.join(bundle, 'caddy.exe'), 'utf8'), 'Caddy');
    assert.ok(!fs.existsSync(path.join(bundle, 'caddy')));
    assert.equal(fs.readFileSync(path.join(bundle, 'Caddy-LICENSE.txt'), 'utf8'), 'Caddy license');
    assert.equal(JSON.parse(fs.readFileSync(path.join(bundle, 'launcher-release.json'))).target, 'win64');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
