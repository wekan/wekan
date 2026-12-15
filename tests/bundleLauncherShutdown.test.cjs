'use strict';

const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { copyFile, mkdir, mkdtemp, readFile, rm, symlink, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { test } = require('node:test');

test('bundle launcher forwards TERM and waits for WeKan and FerretDB to exit', {
  skip: process.platform === 'win32',
  timeout: 10000,
}, async () => {
  const bundle = await mkdtemp(join(tmpdir(), 'wekan-launcher-shutdown-'));
  const ready = join(bundle, 'ready');
  let launcher;
  const pids = [];
  try {
    await mkdir(ready);
    await copyFile(join(__dirname, '../releases/ferretdb/start-wekan.sh'), join(bundle, 'start-wekan.sh'));
    await symlink(process.execPath, join(bundle, 'node'));
    const fixture = `
      const fs = require('node:fs');
      const path = require('node:path');
      fs.writeFileSync(path.join(process.env.FIXTURE_READY, path.basename(process.argv[1])), String(process.pid));
      setInterval(() => {}, 1000);
    `;
    await writeFile(join(bundle, 'main.js'), fixture);
    await writeFile(join(bundle, 'ferretdb'), '#!/usr/bin/env node\n' + fixture, { mode: 0o700 });
    launcher = spawn('/bin/sh', [join(bundle, 'start-wekan.sh')], {
      env: {
        ...process.env,
        PATH: [bundle, process.env.PATH].join(':'),
        FIXTURE_READY: ready,
        WRITABLE_PATH: join(bundle, 'files'),
        FERRETDB_BINARY: join(bundle, 'ferretdb'),
        FERRETDB_SQLITE_DIR: join(bundle, 'db'),
        FERRETDB_LISTEN_ADDR: '127.0.0.1:27017',
        MONGO_URL: 'mongodb://127.0.0.1:27017/wekan',
        WEKAN_DB: 'ferretdb',
      },
      stdio: 'ignore',
    });
    const exited = new Promise((resolve, reject) => {
      launcher.once('error', reject);
      launcher.once('exit', (code, signal) => resolve({ code, signal }));
    });
    for (const name of ['main.js', 'ferretdb']) {
      const deadline = Date.now() + 4000;
      for (;;) {
        try {
          pids.push(Number(await readFile(join(ready, name), 'utf8')));
          break;
        } catch (error) {
          if (error.code !== 'ENOENT' || Date.now() >= deadline) throw error;
          await delay(25);
        }
      }
    }
    assert.ok(launcher.kill('SIGTERM'));
    assert.deepEqual(await Promise.race([exited, delay(3000, 'launcher did not exit', { ref: false })]), {
      code: 0, signal: null,
    });
    for (const pid of pids) assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' });
  } finally {
    for (const pid of pids) {
      try { process.kill(pid, 'SIGKILL'); } catch (error) {
        if (error.code !== 'ESRCH') throw error;
      }
    }
    if (launcher?.exitCode === null && launcher.signalCode === null) launcher.kill('SIGKILL');
    await rm(bundle, { recursive: true, force: true });
  }
});
