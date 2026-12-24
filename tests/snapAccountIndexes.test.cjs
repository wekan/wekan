'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { repairAccountIndexes } = require('../snap-src/bin/repair-account-indexes.mjs');

const token = 'services.email.verificationTokens.token';
const legacy = { name: token + '_1', key: { [token]: 1 }, unique: true };
const conflict = Object.assign(new Error('IndexOptionsConflict'), { code: 85 });

function collection(indexes, failure) {
  return {
    indexes: async () => [...indexes],
    drops: [],
    async dropIndex(name) {
      this.drops.push(name);
      indexes.splice(indexes.findIndex(i => i.name === name), 1);
    },
    async createIndex(key, options) {
      if (indexes.some(i => i.name === options.name)) throw conflict;
      if (failure && options.sparse) throw failure;
      indexes.push({ key, ...options });
    },
  };
}

test('#7037 repairs legacy account indexes once and preserves uniqueness', async () => {
  const when = 'services.password.reset.when';
  const ordinary = { name: when + '_1', key: { [when]: 1 } };
  const users = collection([legacy, ordinary]);
  await repairAccountIndexes(users);
  await repairAccountIndexes(users);
  assert.deepEqual(users.drops, [legacy.name, ordinary.name]);
  assert.deepEqual(await users.indexes(), [
    { ...legacy, sparse: true }, { ...ordinary, unique: false, sparse: true },
  ]);
});

test('#7037 repairs registered provider IDs after the password indexes are current', async () => {
  const providers = [
    'facebook', 'github', 'google', 'meetup', 'meteor-developer',
    'twitter', 'weibo', 'oidc', 'sandstorm',
  ];
  const providerIndex = name => ({
    name: `services.${name}.id_1`, key: { [`services.${name}.id`]: 1 }, unique: true,
  });
  const current = { ...legacy, sparse: true };
  const custom = providerIndex('custom');
  const ldap = { ...providerIndex('ldap'), unique: false };
  const old = providers.map(providerIndex);
  const users = collection([current, custom, ldap, ...old]);
  await repairAccountIndexes(users);
  await repairAccountIndexes(users);
  assert.deepEqual(users.drops, old.map(i => i.name));
  assert.deepEqual(await users.indexes(), [
    current, custom, ldap, ...old.map(i => ({ ...i, sparse: true })),
  ]);
});

test('leave custom, unrelated, differently constrained and current indexes alone', async () => {
  const users = collection([
    { ...legacy, name: 'custom' }, { ...legacy, unique: false },
    { ...legacy, sparse: true }, { ...legacy, hidden: true },
    { ...legacy, key: { ...legacy.key, other: 1 } },
    { name: 'other_1', key: { other: 1 } },
  ]);
  await repairAccountIndexes(users);
  assert.deepEqual(users.drops, []);
});

test('restore the old unique index if sparse key creation fails', async () => {
  const failure = new Error('duplicate key');
  const users = collection([legacy], failure);
  await assert.rejects(repairAccountIndexes(users), failure);
  assert.deepEqual(await users.indexes(), [legacy]);
});

test('skip missing collection and never drop after an unrelated error', async () => {
  const users = collection([legacy]);
  users.createIndex = async () => { throw new Error('connection lost'); };
  await assert.rejects(repairAccountIndexes(users), /connection lost/);
  users.indexes = async () => { throw Object.assign(new Error(), { code: 26 }); };
  await repairAccountIndexes(users);
  assert.deepEqual(users.drops, []);
});

test('#7063 snap supplies legacy sparse keys and retains both backups until readiness', {
  skip: process.platform === 'win32',
}, t => {
  const fs = require('node:fs');
  const path = require('node:path');
  const { spawnSync } = require('node:child_process');
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'snap-index-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const bin = path.resolve(__dirname, '../snap-src/bin');
  const db = path.join(dir, 'files/db');
  fs.mkdirSync(path.join(dir, 'bin'));
  fs.mkdirSync(path.join(db, 'backup'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'bin/wekan-read-settings'), '');
  fs.writeFileSync(path.join(dir, 'bin/database-role'), 'echo ferretdb');
  fs.symlinkSync(process.execPath, path.join(dir, 'bin/node'));
  fs.copyFileSync(path.join(bin, 'repair-account-indexes.mjs'), path.join(dir, 'bin/repair-account-indexes.mjs'));
  fs.writeFileSync(path.join(dir, 'ferretdb'), `#!/bin/bash
echo "$FERRETDB_SQLITE_LEGACY_SPARSE_UNIQUE" > "$SNAP/config"
exit 42
`, { mode: 0o755 });
  const start = () => {
    const result = spawnSync('bash', [path.join(bin, 'ferretdb-control')], {
      env: { PATH: process.env.PATH, SNAP: dir, SNAP_COMMON: dir, SNAP_INSTANCE_NAME: 'wekan', GOMEMLIMIT: '256MiB' },
      encoding: 'utf8',
    });
    assert.equal(result.status, 42, result.stderr);
  };
  const write = (subdir, data) => fs.writeFileSync(path.join(db, subdir, 'wekan.sqlite'), data);
  const read = subdir => fs.readFileSync(path.join(db, subdir, 'wekan.sqlite'), 'utf8');
  write('backup', 'previous');
  write('.', 'original');
  start();
  const config = JSON.parse(fs.readFileSync(path.join(dir, 'config'), 'utf8'));
  assert.deepEqual(Object.keys(config), ['wekan.users']);
  const fields = config['wekan.users'];
  for (const field of [token, 'username', 'emails.address', 'sqrl.idk', 'services.github.id']) {
    assert.ok(fields.includes(field), field);
  }
  assert.ok(!fields.includes('services.password.reset.when'));
  write('.', 'changed');
  start();
  start();
  assert.equal(read('backup'), 'original');
  assert.equal(read('backup/prev'), 'previous');

  const control = fs.readFileSync(path.join(bin, 'wekan-control'), 'utf8');
  const ready = control.slice(control.indexOf('echo "FerretDB is ready."'), control.indexOf('# #6473: SELF-HEALING'));
  for (const bundled of ['false', 'true']) {
    const result = spawnSync('bash', ['-c', ready], {
      env: { PATH: process.env.PATH, FERRETDB_SQLITE_DIR: db, bundled_db_url: bundled, DB_EVAL: 'true' },
    });
    assert.equal(result.status, 0);
    assert.equal(fs.existsSync(path.join(db, '.ferretdb-starting')), bundled === 'false');
  }
  start();
  assert.equal(read('backup'), 'changed');
  assert.equal(read('backup/prev'), 'original');
});
