const assert = require('node:assert/strict');
const path = require('node:path');
const { test } = require('node:test');
const { versionStorage } = require('../server/lib/versionStorage');

test('single-file paths use the configured root and the active database name', () => {
  const root = path.resolve('portable folder', 'wekan-files');
  const db = path.resolve('custom database');
  const env = { WRITABLE_PATH: root, WEKAN_LOCAL_SQLITE_DIR: db, MONGO_URL: 'secret' };
  const file = path.join(db, 'board_data.sqlite');
  assert.deepEqual(versionStorage(env, 'board_data', name => name === file), {
    writablePath: root, attachments: path.join(root, 'attachments'),
    avatars: path.join(root, 'avatars'), sqlite: file,
  });
});

test('external, missing and inaccessible databases do not produce guessed SQLite paths', () => {
  const env = { WRITABLE_PATH: 'data', FERRETDB_SQLITE_DIR: 'db' };
  assert.equal(versionStorage(env, null, () => true).sqlite, undefined);
  assert.equal(versionStorage(env, '../other', () => true).sqlite, undefined);
  assert.equal(versionStorage(env, 'test', () => false).sqlite, undefined);
  assert.equal(versionStorage(env, 'test', () => { throw Error('denied'); }).sqlite, undefined);
  assert.equal(versionStorage({}, 'test', () => true).sqlite, undefined);
  assert.equal(versionStorage(env).attachments, path.resolve('data/files/attachments'));
});
