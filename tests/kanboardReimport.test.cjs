'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const identity = require('../models/lib/listSyncSourceIdentity.js');

function fixture() {
  const code = fs.readFileSync(require.resolve('../server/lib/apiBoardReimport.js'), 'utf8')
    .replace(/^import .*;$/gm, '').replace(/^export /gm, '');
  const source = identity.plannedApiImportSource('kanboard', 'https://example.test/team/jsonrpc.php', '10');
  const board = { _id: 'local', importRunId: 'original', hasAdmin: user => user === 'owner' };
  const candidates = [board];
  const run = { _id: 'original', boardId: 'local', userId: 'owner', source: 'kanboard', state: 'finished' };
  const boards = { find(selector) {
    assert.equal(selector['importSyncSource.type'], 'kanboard');
    assert.equal(selector['importSyncSource.url'], 'https://example.test/team');
    assert.equal(selector['importSyncSource.projectKey'], '10');
    return { fetchAsync: async () => candidates };
  } };
  const runs = { findOneAsync: async selector => !selector.state ||
    (selector.userId === run.userId && selector.source === run.source && selector.state.$in.includes(run.state)) ? run : null };
  const load = Function('require', 'Boards', 'ImportRuns', 'Meteor', code + '\nreturn importApiBoard;');
  const importBoard = load(() => identity, boards, runs, { Error });
  return { candidates, run, start: (user = 'owner', create = () => 'new') => importBoard(
    { importSyncSource: source, create() { return this.resumeBoard._id; } }, user, {}, create) };
}

test('Kanboard reuses only the original board while the importer still administers it', async () => {
  const { candidates, run, start } = fixture();
  assert.equal(await start(), 'local');
  assert.equal(await start('former'), 'new');
  run.userId = 'another';
  assert.equal(await start(), 'new');
  run.userId = 'owner';
  run.state = 'interrupted';
  await assert.rejects(start(), /import-in-progress/);
  run.state = 'kept';
  assert.equal(await start(), 'local');
  candidates.push({ ...candidates[0], _id: 'other' });
  await assert.rejects(start(), /ambiguous-kanboard-import/);
});

test('overlapping Kanboard imports are rejected and a failure releases the lock', async () => {
  const { candidates, start } = fixture();
  candidates.length = 0;
  let rejectImport;
  const pending = new Promise((resolve, reject) => { rejectImport = reject; });
  const first = start('owner', () => pending);
  await assert.rejects(start(), /import-in-progress/);
  rejectImport(new Error('interrupted'));
  await assert.rejects(first, /interrupted/);
  assert.equal(await start(), 'new');
});
