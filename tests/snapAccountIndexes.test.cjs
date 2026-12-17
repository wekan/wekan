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
