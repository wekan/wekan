'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { dataRoot, dataPath, configureTemp } = require('../server/lib/runtimePaths');
const { layout } = require('../releases/single-file/lib/paths.cjs');
const { uploadDir } = require('../server/lib/importUpload');

function sandbox(t) {
  const parent = path.resolve(__dirname, '../.tools/tmp');
  fs.mkdirSync(parent, { recursive: true });
  const dir = fs.mkdtempSync(path.join(parent, 'runtime paths-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('portable storage defaults to files and preserves an existing database', t => {
  const dir = sandbox(t);
  const exePath = path.join(dir, 'wekan');
  const files = path.join(dir, 'files');
  assert.equal(layout({ exePath }).files, files);
  fs.mkdirSync(files);
  const db = path.join(dir, 'wekan-files', 'db');
  fs.mkdirSync(db, { recursive: true });
  assert.equal(layout({ exePath }).db, db);
  const env = { WRITABLE_PATH: files };
  assert.equal(layout({ exePath, env }).files, files);
  assert.equal(dataRoot(env), files);
  assert.equal(dataRoot({ WRITABLE_PATH: dir }), files);
  assert.equal(uploadDir(env), path.join(files, 'tmp', 'import-uploads'));
});

test('temporary files stay on the writable volume even without a home', t => {
  const dir = sandbox(t);
  const env = { ...process.env, WRITABLE_PATH: path.join(dir, 'files') };
  delete env.HOME;
  configureTemp(env);
  const tmp = path.join(dir, 'files', 'tmp');
  for (const name of ['TEMP', 'TMP', 'TMPDIR']) assert.equal(env[name], tmp);
  const result = execFileSync(process.execPath, ['-e',
    "process.stdout.write(require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'export-')))"],
    { env, encoding: 'utf8' });
  assert.equal(path.dirname(result), tmp);
  assert.deepEqual(fs.readdirSync(dir), ['files']);
});

test('missing roots, sibling paths and linked subdirectories fail closed', t => {
  const dir = sandbox(t);
  const env = { WRITABLE_PATH: path.join(dir, 'files') };
  assert.throws(() => dataPath('tmp', {}), /WRITABLE_PATH/);
  for (const name of ['.', '../files-other', dir]) assert.throws(() => dataPath(name, env), /subdirectory/);
  fs.mkdirSync(env.WRITABLE_PATH);
  fs.symlinkSync(dir, path.join(env.WRITABLE_PATH, 'tmp'), 'junction');
  assert.throws(() => configureTemp(env), /linked/);
});
