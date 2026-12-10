'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('node:test');
const launcher = require('../releases/server-launch-settings.cjs');
const updates = require('../releases/standalone-updates.cjs');
const { launchDaemon, systemdUnit, cronQuote } = require('../releases/standalone-service.cjs');

async function scratch(t) {
  const parent = path.resolve(__dirname, '../.tools/tmp');
  await fs.mkdir(parent, { recursive: true });
  const dir = await fs.mkdtemp(path.join(parent, 'standalone-launcher-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  return dir;
}

test('loopback launcher rejects cross-origin writes and saves selected backend without returning credentials', async t => {
  const data = await scratch(t);
  let onReady;
  const ready = new Promise(resolve => { onReady = resolve; });
  const done = launcher.browserSettings({ data, open: onReady, handlers: new Set(['sqlite', 'mysql']) });
  const url = await ready;
  const origin = new URL(url).origin;
  const content = await (await fetch(url)).text();
  assert.match(content, /MariaDB/);
  assert.match(content, /value="duckdb" disabled/);
  assert.match(content, /Download FerretDB v1 update/);
  const fields = new URLSearchParams({
    action: 'start', port: '8080', rootURL: 'https://localhost:8443', https: 'local',
    database: 'mariadb', connection: 'mysql://user:private-password@db.example.org:3306/ferretdb',
    'auto-caddy': 'on',
  });
  const rejected = await fetch(url, { method: 'POST', headers: { Origin: 'https://outside.example.org' }, body: fields });
  assert.equal(rejected.status, 403);
  const response = await fetch(url, { method: 'POST', headers: { Origin: origin }, body: fields });
  assert.equal(response.status, 200);
  assert.doesNotMatch(await response.text(), /private-password/);
  assert.equal(await done, true);
  const saved = launcher.readSettings(path.join(data, 'settings.json'));
  assert.equal(saved.autoUpdate.caddy, true);
  const env = launcher.databaseEnvironment(saved);
  assert.equal(env.FERRETDB_HANDLER, 'mysql');
  assert.equal(env.FERRETDB_MYSQL_URL, fields.get('connection'));
  if (process.platform !== 'win32') {
    assert.equal((await fs.stat(path.join(data, 'settings.json'))).mode & 0o777, 0o600);
  }
});

test('verified FerretDB v1 update activates only after the checksum passes', async t => {
  const dir = await scratch(t);
  const data = path.join(dir, 'data');
  await fs.writeFile(path.join(dir, 'launcher-release.json'), JSON.stringify({
    target: 'amd64', version: '13.50', ferretTarget: 'amd64', ferretVersion: '1.120.0', caddyVersion: '2.11.9',
  }));
  const payload = 'test general build';
  const digest = createHash('sha256').update(payload).digest('hex');
  function remote(version, body) {
    return async url => {
      if (url.startsWith('https://api.github.com/')) return Response.json({
        tag_name: 'v' + version,
        assets: [{
          name: 'ferretdb-amd64', digest: 'sha256:' + digest, size: Buffer.byteLength(body),
          browser_download_url: 'https://outside.example.org/ignored',
        }],
      });
      assert.match(url, /^https:\/\/github\.com\/wekan\/FerretDB\/releases\/download\//);
      return new Response(body);
    };
  }
  await assert.rejects(() => updates.stage(dir, data, 'ferretdb', remote('1.121.0', 'different contents')), /SHA-256 mismatch/);
  assert.equal(updates.installed(dir, data, 'ferretdb').version, '1.120.0');
  await updates.stage(dir, data, 'ferretdb', remote('1.121.0', payload));
  const result = updates.installed(dir, data, 'ferretdb');
  assert.equal(result.version, '1.121.0');
  assert.equal(await fs.readFile(result.path, 'utf8'), payload);
  await assert.rejects(() => updates.stage(dir, data, 'ferretdb', remote('2.0.0', payload)), /compatible stable release/);
});

test('WeKan update follows the Admin Panel version feed and exact release asset', async t => {
  const dir = await scratch(t);
  await fs.writeFile(path.join(dir, 'launcher-release.json'), '{"target":"mac-arm64","version":"13.50"}');
  const requested = [];
  const result = await updates.check(dir, dir, 'wekan', async url => {
    requested.push(url);
    if (url === updates.VERSION_FEED) return new Response('WeKan 13.51\nNode 26.15.0\n');
    return Response.json({ tag_name: 'v13.51', assets: [{
      name: 'wekan-13.51-mac-arm64.zip', digest: 'sha256:' + 'b'.repeat(64),
    }] });
  });
  assert.deepEqual(requested, ['https://wekan.fi/version.txt', 'https://api.github.com/repos/wekan/wekan/releases/tags/v13.51']);
  assert.equal(result.url, 'https://github.com/wekan/wekan/releases/download/v13.51/wekan-13.51-mac-arm64.zip');
});

test('Caddy stages a matching verified archive and keeps it when a later release lacks the platform', async t => {
  const dir = await scratch(t);
  await fs.writeFile(path.join(dir, 'launcher-release.json'), JSON.stringify({
    target: 'amd64', caddyVersion: '2.11.8', caddyFlavor: 'linux_amd64',
  }));
  const filename = 'caddy_2.11.9_linux_amd64.tar.gz';
  await fs.writeFile(path.join(dir, 'caddy'), 'caddy fixture');
  execFileSync('tar', ['-czf', path.join(dir, filename), '-C', dir, 'caddy']);
  const archive = await fs.readFile(path.join(dir, filename));
  const sha = createHash('sha256').update(archive).digest('hex');
  await updates.stage(dir, dir, 'caddy', async url => {
    if (url === 'https://api.github.com/repos/caddyserver/caddy/releases/latest') return Response.json({
      tag_name: 'v2.11.9', assets: [{ name: filename, digest: 'sha256:' + sha, size: archive.length }],
    });
    assert.equal(url, 'https://github.com/caddyserver/caddy/releases/download/v2.11.9/' + filename);
    return new Response(archive);
  });
  const result = updates.installed(dir, dir, 'caddy');
  assert.equal(result.version, '2.11.9');
  assert.equal(await fs.readFile(result.path, 'utf8'), 'caddy fixture');
  await assert.rejects(() => updates.stage(dir, dir, 'caddy', async () => Response.json({
    tag_name: 'v2.12.0', assets: [],
  })), /no matching asset/);
  assert.deepEqual(updates.installed(dir, dir, 'caddy'), result);
});

test('boot services run the same launcher under the named account', () => {
  const cmd = {
    executable: '/opt/WeKan Tools/node', script: '/opt/WeKan Tools/run-wekan.cjs', data: '/home/wekan/files & data',
  };
  assert.match(systemdUnit(cmd, 'wekan'), /User=wekan\nEnvironment="WRITABLE_PATH=\/home\/wekan\/files & data"/);
  assert.match(systemdUnit(cmd, 'wekan'), /ExecStart="\/opt\/WeKan Tools\/node" "\/opt\/WeKan Tools\/run-wekan\.cjs"/);
  assert.match(launchDaemon(cmd, 'wekan'), /<key>UserName<\/key><string>wekan<\/string>/);
  assert.match(launchDaemon(cmd, 'wekan'), /files &amp; data/);
});

test('cron keeps literal percent signs after backslashes in service paths', () => {
  const value = String.raw`/srv/wekan\%data`;
  assert.equal(cronQuote(value), String.raw`'/srv/wekan\'\%'data'`);
  assert.equal(cronQuote('/srv/wekan'), "'/srv/wekan'");
  assert.equal(cronQuote("a'%b"), String.raw`'a'\'''\%'b'`);
});
