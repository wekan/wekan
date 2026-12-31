'use strict';
// Regression coverage for ImportAvatarBleed.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'models/wekanCreator.js'), 'utf8');
const method = source.slice(source.indexOf('async createPlaceholderUsers('),
  source.indexOf('async recordImportedUsernames('))
  .replace("import('/server/lib/localizeAvatar')", 'avatarModule');

test('only a successful new placeholder insert authorizes avatar restoration', async () => {
  const writes = [];
  const inserts = [];
  const creator = vm.runInNewContext('({' + method + '})', {
    Meteor: { isServer: true }, Buffer, process: { env: {} },
    ReactiveCache: { getUser: async id => id === 'existing' ? { _id: id } : null },
    Users: { direct: { insertAsync: async user => {
      inserts.push(user._id);
      if (user._id === 'race') throw new Error('duplicate key');
      return user._id === 'failed' ? undefined : user._id;
    } } },
    avatarModule: { localizeAvatarFromBuffer: async (id, bytes) => writes.push([id, bytes.toString()]) },
  });
  creator.members = { mapped: 'another' };
  creator._uniquePlaceholderUsername = async name => name;
  const users = ['existing', 'mapped', 'new', 'new', 'race', 'failed', {}].map(_id => ({
    _id, profile: { avatarFile: Buffer.from('picture').toString('base64') },
  }));
  await creator.createPlaceholderUsers({ users });
  assert.deepEqual(inserts, ['new', 'race', 'failed']);
  assert.deepEqual(writes, [['new', 'picture']]);
  assert.deepEqual(creator.members, {
    existing: 'existing', mapped: 'another', new: 'new', race: 'race', failed: 'failed',
  });
});

test('all server avatar uploads and buffer restores go through reviewed paths', () => {
  const callers = [];
  for (const dir of ['models', 'server', 'imports']) {
    for (const file of fs.readdirSync(path.join(root, dir), { recursive: true })) {
      if (!/\.[cm]?[jt]s$/.test(file)) continue;
      const name = path.join(dir, file);
      const code = fs.readFileSync(path.join(root, name), 'utf8');
      for (const match of code.matchAll(/\b(Avatars\.(?:write|insert)(?:Async)?|localizeAvatarFromBuffer)\s*\(\s*(\w+)/g)) {
        callers.push([name.split(path.sep).join('/'), match[1], match[2]]);
      }
    }
  }
  assert.deepEqual(callers.sort(), [
    ['models/wekanCreator.js', 'localizeAvatarFromBuffer', 'placeholderId'],
    ['server/lib/localizeAvatar.js', 'Avatars.writeAsync', 'buffer'],
    ['server/lib/localizeAvatar.js', 'localizeAvatarFromBuffer', 'userId'],
    ['server/lib/localizeAvatar.js', 'localizeAvatarFromBuffer', 'userId'],
    ['server/trelloApiImport.js', 'Avatars.writeAsync', 'buffer'],
  ]);
});
