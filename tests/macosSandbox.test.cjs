'use strict';

// The macOS editor launchers share scoped Docker socket and settings grants.
// Run: node tests/macosSandbox.test.cjs

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const root = path.join(__dirname, '..');
const scripts = [
  ['vscodium.sh', 'VSCODIUM_APP', 'Contents/MacOS/VSCodium', 'vscodium-macos.sb'],
  ['vscode.sh', 'VSCODE_APP', 'Contents/MacOS/Electron', 'vscode-macos.sb'],
  ['vscode-insiders.sh', 'VSCODE_INSIDERS_APP', 'Contents/MacOS/Code - Insiders', 'vscode-insiders-macos.sb'],
];
const sourceDir = path.join(root, '.tools/w/wekan.fi/docs/Security/Sandboxes/macOS');
const script = fs.readFileSync(path.join(sourceDir, 'vscodium.sh'), 'utf8');
let passed = 0;
const test = (name, fn) => { const r = fn(); if (r === 'skip') { console.log('  skip -', name); return; } passed += 1; console.log('  ok -', name); };

test('the profile refuses user files except the checkout and scoped Docker access', () => {
  assert.match(script, /\(deny file-read\* file-write\* \(subpath "\/Users"\) \(subpath "\/Volumes"\)\)/);
  assert.match(script, /\(allow file-read\* file-write\* \(subpath \$\(sb_string "\$REPO"\)\)\)/);
  assert.match(script, /com\\\\\.apple\\\\\.launchd/, 'and the ssh-agent socket');
});

test('each launcher generates scoped Docker grants and an opt-out', () => {
  if (process.platform !== 'darwin') return 'skip';
  const tmpBase = path.join(root, '.tools', 'tmp');
  fs.mkdirSync(tmpBase, { recursive: true });
  const tmp = fs.mkdtempSync(path.join(tmpBase, 'macos-docker-'));
  try {
    const repo = path.join(tmp, 'checkout with spaces');
    const dest = path.join(repo, '.tools/w/wekan.fi/docs/Security/Sandboxes/macOS');
    const bin = path.join(tmp, 'bin');
    const home = path.join(tmp, 'isolated-home');
    const app = path.join(tmp, 'Fake App');
    const capture = path.join(tmp, 'arguments');
    fs.mkdirSync(dest, { recursive: true });
    fs.mkdirSync(bin);
    fs.mkdirSync(home);
    fs.writeFileSync(path.join(bin, 'git'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    fs.writeFileSync(path.join(bin, 'sandbox-exec'), '#!/bin/sh\nprintf "%s\\n" "$@" > "$TEST_CAPTURE"\n', { mode: 0o755 });
    const hostHome = os.userInfo().homedir;
    const socket = `${hostHome}/.docker/run/docker.sock`;
    const settings = [
      `${hostHome}/Library/Group Containers/group.com.docker/settings-store.json`,
      `${hostHome}/Library/Group Containers/group.com.docker/settings.json`,
      `${hostHome}/Library/Application Support/Docker/settings-store.json`,
    ];
    const docker = '/Applications/Docker.app/Contents/Resources/bin/docker';
    const dockerEnv = { ...process.env, HOME: home, DOCKER_HOST: `unix://${socket}` };
    const sandboxAvailable = spawnSync('/usr/bin/sandbox-exec',
      ['-p', '(version 1) (allow default)', '/usr/bin/true']).status === 0;
    const dockerAvailable = sandboxAvailable && fs.existsSync(docker) &&
      spawnSync(docker, ['version', '--format', '{{.Server.Version}}'], { env: dockerEnv, timeout: 10000 }).status === 0;
    if (!dockerAvailable) console.log('  skip - live Docker socket probe (daemon or nested sandbox unavailable)');
    if (!sandboxAvailable) console.log('  skip - live settings access probe (nested sandbox unavailable)');
    for (const [name, appVar, binary, profileName] of scripts) {
      const target = path.join(dest, name);
      fs.copyFileSync(path.join(sourceDir, name), target);
      const appBin = path.join(app, binary);
      fs.mkdirSync(path.dirname(appBin), { recursive: true });
      fs.writeFileSync(appBin, '', { mode: 0o755 });
      for (const enabled of [true, false]) {
        const result = spawnSync('bash', [target, '--check'], {
          encoding: 'utf8',
          env: { ...process.env, HOME: home, PATH: `${bin}:${process.env.PATH}`,
            [appVar]: app, TEST_CAPTURE: capture, WEKAN_SANDBOX_HOST_DOCKER: enabled ? '1' : '0' },
        });
        assert.strictEqual(result.status, 0, `${name}: ${result.stderr}`);
        const profile = fs.readFileSync(path.join(repo, '.tools/sandbox', profileName), 'utf8');
        const args = fs.readFileSync(capture, 'utf8');
        assert.ok(profile.includes(`(literal ${JSON.stringify(socket)})`));
        assert.ok(profile.includes('(deny file-read* file-write* (subpath "/Users") (subpath "/Volumes"))'));
        assert.ok(!profile.includes(`(subpath ${JSON.stringify(hostHome + '/.docker')})`));
        assert.strictEqual(args.includes(`DOCKER_HOST=unix://${socket}\n`), enabled);
        assert.strictEqual(profile.includes('(allow file-read* file-write* network-outbound (literal ' + JSON.stringify(socket) + '))'), enabled);
        assert.strictEqual(profile.includes('(literal "/var/run/docker.sock")'), !enabled);
        for (const file of settings) assert.strictEqual(profile.includes(`(literal ${JSON.stringify(file)})`), enabled, `${name}: ${file}`);
        const settingsGrant = `(allow file-read* file-write*\n${settings.map(file => `\t(literal ${JSON.stringify(file)})`).join('\n')})`;
        assert.strictEqual(profile.includes(settingsGrant), enabled, `${name}: settings read/write grant`);
        assert.ok(!profile.includes(`(subpath ${JSON.stringify(hostHome + '/Library')})`));
        assert.ok(!profile.includes(`(subpath ${JSON.stringify(hostHome + '/Library/Group Containers/group.com.docker')})`));
        assert.strictEqual(args.includes(`WEKAN_DOCKER_SETTINGS=${settings[0]}\n`), enabled);
        assert.match(args, /docker version --format/);
        assert.match(args, /read Docker Desktop settings/);
        if (sandboxAvailable) {
          const mockHome = path.join(tmp, 'mock-home');
          const mockSettings = settings[0].replace(hostHome + '/Library', mockHome + '/Library');
          const sibling = path.join(path.dirname(mockSettings), 'other.json');
          fs.mkdirSync(path.dirname(mockSettings), { recursive: true });
          fs.writeFileSync(mockSettings, 'fixture');
          fs.writeFileSync(sibling, 'private');
          const allowRepo = `(allow file-read* file-write* (subpath ${JSON.stringify(repo)}))`;
          const mockProfile = profile
            .replaceAll(hostHome + '/Library', mockHome + '/Library')
            .replace(allowRepo, `${allowRepo}\n(deny file-read* file-write* (subpath ${JSON.stringify(mockHome)}))`);
          const mockProfilePath = path.join(tmp, 'mock-settings.sb');
          fs.writeFileSync(mockProfilePath, mockProfile);
          const read = file => spawnSync('/usr/bin/sandbox-exec',
            ['-f', mockProfilePath, '/bin/cat', file], { encoding: 'utf8' });
          const write = file => spawnSync('/usr/bin/sandbox-exec',
            ['-f', mockProfilePath, '/bin/sh', '-c', 'printf updated > "$OUTPUT_FILE"'],
            { encoding: 'utf8', env: { ...process.env, OUTPUT_FILE: file } });
          assert.strictEqual(read(mockSettings).status === 0, enabled, `${name}: settings read`);
          assert.strictEqual(write(mockSettings).status === 0, enabled, `${name}: settings write`);
          assert.strictEqual(fs.readFileSync(mockSettings, 'utf8'), enabled ? 'updated' : 'fixture');
          assert.notStrictEqual(read(sibling).status, 0, `${name}: sibling read`);
          assert.notStrictEqual(write(sibling).status, 0, `${name}: sibling write`);
          assert.strictEqual(fs.readFileSync(sibling, 'utf8'), 'private');
        }
        if (dockerAvailable) {
          const real = spawnSync('/usr/bin/sandbox-exec', ['-f', path.join(repo, '.tools/sandbox', profileName),
            docker, 'version', '--format', '{{.Server.Version}}'], { encoding: 'utf8', env: dockerEnv, timeout: 10000 });
          if (enabled) assert.strictEqual(real.status, 0, `${name}: ${real.stderr}`);
          else assert.notStrictEqual(real.status, 0, `${name}: opted-out socket connected`);
        }
      }
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('VSCodium runs with a clean environment, its data and temporary files in .tools', () => {
  assert.match(script, /sandbox-exec -f "\$PROFILE" \/usr\/bin\/env -i/);
  assert.match(script, /HOME="\$TOOLS\/home" TMPDIR="\$TOOLS\/tmp"/);
  assert.match(script, /--user-data-dir "\$TOOLS\/vscodium\/user-data"/);
  assert.match(script, /--extensions-dir "\$TOOLS\/vscodium\/extensions"/);
  // Chromium's own helper sandbox cannot start inside sandbox-exec.
  assert.match(script, /VSCodium" --no-sandbox/);
});

test('the commit author is copied into the checkout, as ~/.gitconfig is out of reach', () => {
  assert.match(script, /git -C "\$REPO" config --local "\$key" "\$value"/);
});

test('on macOS: the profile really refuses the home directory and allows the checkout', () => {
  if (process.platform !== 'darwin' || spawnSync('which', ['sandbox-exec']).status !== 0) return 'skip';
  const tmp = fs.mkdtempSync(path.join(root, '.tools', 'tmp', 'macos-sandbox-'));
  try {
    // Inside the sandbox this test is about (VSCodium started by the script),
    // macOS refuses to apply a second profile at all: "sandbox_apply:
    // Operation not permitted", even for (allow default). Nothing can be
    // measured there, so it is a skip - but only when that probe fails.
    const probe = path.join(tmp, 'probe.sb');
    fs.writeFileSync(probe, '(version 1)\n(allow default)\n');
    const nested = spawnSync('sandbox-exec', ['-f', probe, '/usr/bin/true'], { encoding: 'utf8' });
    if (nested.status !== 0 && /sandbox_apply/.test(nested.stderr)) return 'skip';
    const homeDir = os.homedir();
    const profile = path.join(tmp, 'test.sb');
    fs.writeFileSync(profile, `(version 1)\n(allow default)\n(deny file-read* file-write* (subpath "/Users") (subpath "/Volumes"))\n`
      + `(allow file-read* file-write* (subpath ${JSON.stringify(root)}))\n`);
    // No shell at all (CodeQL alerts #601-#603): each probe is its own
    // program under the profile, its path an argument.
    const home = spawnSync('sandbox-exec', ['-f', profile, '/bin/ls', homeDir + '/Desktop'], { encoding: 'utf8' });
    assert.notStrictEqual(home.status, 0, 'the home directory is refused');
    const written = spawnSync('sandbox-exec', ['-f', profile, '/usr/bin/touch', tmp + '/ok'], { encoding: 'utf8' });
    assert.strictEqual(written.status, 0, written.stderr);
    assert.ok(fs.existsSync(tmp + '/ok'), 'the checkout is written');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

console.log(`\nmacosSandbox: ${passed} passed`);
