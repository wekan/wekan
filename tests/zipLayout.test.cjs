'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

test('portable ZIP keeps one desktop and a working CLI, then restores the build tree',
  { skip: process.platform === 'win32' }, () => {
    const tmp = path.resolve(__dirname, '../.tools/tmp');
    fs.mkdirSync(tmp, { recursive: true });
    const cwd = fs.mkdtempSync(path.join(tmp, 'portable zip '));
    const root = 'wekan-14.28-arm64';
    const zip = root + '.zip';
    const tools = path.resolve(__dirname, '../releases');
    const run = (cmd, ...args) => execFileSync(cmd, args, { cwd, encoding: 'utf8' });
    try {
      const bundle = path.join(cwd, 'bundle');
      fs.mkdirSync(bundle);
      for (const file of ['main.js', 'WeKanDesktop']) fs.writeFileSync(path.join(bundle, file), 'test', { mode: 0o755 });
      fs.writeFileSync(path.join(bundle, 'start-wekan.sh'),
        '#!/bin/sh\necho "$WRITABLE_PATH|$WEKAN_NO_UI|$1"\n', { mode: 0o755 });
      run('python3', '-B', path.join(tools, 'zip_layout.py'), zip);
      assert.ok(fs.existsSync(path.join(bundle, 'WeKanDesktop')));
      run('unzip', '-q', zip, '-d', 'unpacked');
      const unpacked = path.join(cwd, 'unpacked');
      assert.deepEqual(fs.readdirSync(unpacked), [root]);
      const dir = path.join(unpacked, root);
      assert.deepEqual(fs.readdirSync(dir).sort(), ['README.txt', 'WeKanDesktop', 'bundle', 'scripts', 'wekan-files']);
      assert.ok(!fs.existsSync(path.join(dir, 'bundle/WeKanDesktop')));
      const cli = path.join(dir, 'scripts/start-wekan.sh');
      assert.equal(execFileSync(cli, ['one two'], { cwd, env: { PATH: process.env.PATH }, encoding: 'utf8' }).trim(),
        path.join(dir, 'wekan-files') + '|1|one two');
      const restore = path.join(tools, 'restore-bundle.sh');
      run('sh', restore, zip, unpacked);
      run('sh', restore, 'legacy.zip', unpacked);
      assert.equal(fs.readFileSync(path.join(unpacked, 'bundle/WeKanDesktop'), 'utf8'), 'test');
    } finally {
      fs.rmSync(cwd, { force: true, recursive: true });
    }
  });
