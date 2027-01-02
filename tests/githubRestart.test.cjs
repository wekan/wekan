'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { recoveryStore } = require('../server/lib/githubImportRecovery');

test('a Sandstorm grain can start and resume imports without a home directory', async () => {
  const source = fs.readFileSync(require.resolve('../server/lib/githubImportRecovery'), 'utf8');
  const env = { SANDSTORM: '1', WEKAN_IMPORT_KEY_DIR: '/outside' };
  const writes = [];
  const files = new Map();
  const storage = {
    async mkdir(dir, options) { writes.push([dir, options.mode]); },
    async writeFile(file, data, options) {
      writes.push([file, options.mode]);
      files.set(file, data);
    },
    async readFile(file) {
      if (!files.has(file)) throw Object.assign(new Error('missing'), { code: 'ENOENT' });
      return files.get(file);
    },
  };
  const load = () => {
    const mod = { exports: {} };
    vm.runInNewContext(source, {
      Buffer, module: mod, process: { env },
      require(name) {
        if (name === 'node:os') return { homedir() {
          throw Object.assign(new Error('uv_os_homedir returned ENOENT'), { code: 'ENOENT' });
        } };
        if (name === 'node:fs/promises') return storage;
        if (name === 'node:path') return path.posix;
        if (name === './runtimePaths') return {
          dataPath: part => require('../server/lib/runtimePaths').dataPath(part, env),
        };
        return require(name);
      },
    });
    return mod.exports.recoveryStore(rows);
  };
  let row;
  const rows = { insertOne(data) { row = data; }, findOne() { return row; } };
  const store = load();
  assert.equal((await store.prepare('user', '', false)).authMode, 'public');
  assert.equal((await store.prepare('user', 'token', false)).authMode, 'memory');
  assert.deepEqual(writes, []);
  await assert.rejects(store.prepare('user', 'token', true), /WRITABLE_PATH/);
  env.WRITABLE_PATH = 'relative';
  await assert.rejects(store.prepare('user', 'token', true), /WRITABLE_PATH/);
  assert.deepEqual(writes, []);
  env.WRITABLE_PATH = '/grain/custom/files';
  const job = { userId: 'user', ...await store.prepare('user', 'token', true) };
  const oldRow = row;
  assert.deepEqual(writes, [
    ['/grain/custom/files/private', 0o700], ['/grain/custom/files/private/github-import.key', 0o600],
  ]);
  assert.equal(await load().restore(job), 'token');

  delete env.SANDSTORM;
  delete env.WEKAN_IMPORT_KEY_DIR;
  delete env.WRITABLE_PATH;
  const noHome = load();
  assert.equal(await noHome.restore({ authMode: 'public' }), '');
  await assert.rejects(noHome.prepare('user', 'token', true), /WRITABLE_PATH/);
  env.SNAP_COMMON = '/snap-data';
  env.WRITABLE_PATH = '/snap-data/files';
  await load().prepare('user', 'token', true);
  assert.ok(files.has('/snap-data/files/private/github-import.key'));
  env.WEKAN_IMPORT_KEY_DIR = '/private';
  await load().prepare('user', 'token', true);
  assert.ok(!files.has('/private/github-import.key'));

  // A deployment with a pre-existing key can still resume an old job.
  files.set('/private/github-import.key', files.get('/grain/custom/files/private/github-import.key'));
  env.WRITABLE_PATH = '/new/files';
  row = oldRow;
  assert.equal(await load().restore(job), 'token');
  assert.equal(files.get('/new/files/private/github-import.key'), files.get('/private/github-import.key'));
  assert.ok(!writes.some(([name]) => name.startsWith('/private/')));
});

test('only opt-in tokens survive restart, bound to owner and job and removed on completion', async t => {
  const root = path.resolve(__dirname, '../.tools/tmp');
  fs.mkdirSync(root, { recursive: true });
  const dir = fs.mkdtempSync(path.join(root, 'github-restart-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  let row;
  const rows = {
    insertOne(data) { row = data; },
    findOne(q) { return row?.userId === q.userId && row._id === q._id && row.expiresAt > q.expiresAt.$gt ? row : null; },
    deleteMany() { row = null; },
  };
  const store = recoveryStore(rows, dir);
  assert.equal(await store.restore(await store.prepare('user', '', false)), '');
  assert.equal(await store.restore(await store.prepare('user', 'private', false)), null);
  assert.equal(row, undefined);
  const job = { userId: 'user', ...await store.prepare('user', 'private', true) };
  assert.doesNotMatch(JSON.stringify([job, row]), /private/);
  const restarted = recoveryStore(rows, dir);
  assert.equal(await restarted.restore(job), 'private');
  assert.equal(await restarted.restore({ ...job, userId: 'other' }), null);
  row.encryptedToken = Buffer.alloc(40).toString('base64');
  await assert.rejects(restarted.restore(job));
  await restarted.clear(job.recoveryId);
  assert.equal(await restarted.restore(job), null);
  assert.equal(await restarted.restore({}), null);
});

test('restart replays saved page boundaries without sending another request or caching request credentials', async () => {
  const cache = new Map();
  const rows = {
    findOne: q => cache.get(JSON.stringify(q)),
    updateOne: (q, update) => cache.set(JSON.stringify(q), update.$set),
  };
  const job = { recoveryId: 'r', userId: 'u', currentIndex: 2, authMode: 'public' };
  const read = () => recoveryStore(rows).pages(job);
  let requests = 0;
  const fetchPage = async () => {
    requests++;
    return { body: [{ id: 1 }], headers: new Map([['link', 'next'], ['authorization', 'secret']]) };
  };
  await read()('issues', fetchPage);
  const replay = await read()('issues', fetchPage);
  assert.equal(requests, 1);
  assert.equal(replay.headers.get('link'), 'next');
  assert.equal(replay.headers.get('authorization'), null);
  assert.deepEqual(replay.body, [{ id: 1 }]);
  job.currentIndex++;
  await read()('issues', fetchPage);
  assert.equal(requests, 2);
});

test('recovery skips active leases, completed repositories and completed stages, and honors cancellation', async () => {
  const source = fs.readFileSync(path.join(__dirname, '../server/githubOrgImport.js'), 'utf8');
  const job = { _id: 'j', userId: 'u', status: 'running', options: { parts: ['issues', 'actions'] },
    repos: [{ name: 'first' }, { name: 'second' }], currentIndex: 1, results: [{ repo: 'first' }],
    progress: { repo: 'second', boardId: 'b', issues: 1000, rules: 10 }, leaseUntil: new Date(Date.now() + 60000) };
  let boards = 0, token = '';
  const run = vm.runInNewContext(source.slice(source.indexOf('async function listRepos'), source.indexOf('Meteor.methods(')) + '\nrunJob', {
    randomUUID: () => 'worker', running: new Set(), assertImportEnabled: async () => {},
    asUser: (_, fn) => fn(), errorText: e => e.message,
    Meteor: { startup() {}, setInterval() {}, users: { findOneAsync: () => ({}) } },
    recovery: { restore: async () => token, clear() {}, clearPages() {} },
    ReactiveCache: { getBoard() { boards++; return { hasAdmin: () => true }; } },
    GithubImportJobs: {
      findOneAsync: () => structuredClone(job),
      updateAsync(q, op) {
        if (job.status !== q.status || (q.worker && job.worker !== q.worker)) return 0;
        if (q.$or && job.leaseUntil > q.$or[1].leaseUntil.$lte) return 0;
        Object.assign(job, op.$set);
        for (const key of Object.keys(op.$unset || {})) delete job[key];
        if (op.$push?.results) job.results.push(op.$push.results);
        return 1;
      },
    },
  });
  await run('j');
  assert.equal(job.currentIndex, 1);
  job.leaseUntil = new Date(0);
  await run('j');
  assert.equal(job.status, 'done');
  assert.equal(job.currentIndex, 2);
  assert.equal(job.results[1].success, true);
  assert.equal(job.results[1].issues, 1000);
  assert.equal(job.progress, undefined);
  await run('j');
  assert.equal(job.results.length, 2);
  job.status = 'running';
  token = null;
  await run('j');
  assert.equal(job.status, 'paused');
  job.status = 'running';
  job.cancelRequested = true;
  await run('j');
  assert.equal(job.status, 'cancelled');
  assert.equal(boards, 2);
});

test('legacy resume requires the exact source, owner, board and interrupted time window', async () => {
  const code = fs.readFileSync(path.join(__dirname, '../server/lib/apiBoardReimport.js'), 'utf8')
    .replace(/^import .*;$/gm, '').replace(/^export /gm, '');
  const source = { type: 'github', url: 'https://api.github.com', projectKey: 'org/repo' };
  const board = { _id: 'b', importRunId: 'run', importSyncSource: source, hasAdmin: () => true };
  const pending = { _id: 'run', userId: 'u', boardId: 'b', source: 'github', state: 'running',
    startedAt: new Date(20), touchedAt: new Date(30) };
  const importApiBoard = Function('require', 'Boards', 'ImportRuns', 'Meteor', 'escapeForRegex',
    code + '\nreturn importApiBoard;')(
    () => require('../models/lib/listSyncSourceIdentity'),
    { find: () => ({ fetchAsync: () => [board] }) },
    { findOneAsync: q => q.state ? null : pending }, { Error }, RegExp.escape);
  const creator = { importSyncSource: source, githubJobId: 'job' };
  const resume = () => importApiBoard(creator, 'u', {}, () => creator.resumeBoard._id);
  await assert.rejects(resume(), /import-in-progress/);
  creator.githubLegacy = { since: new Date(10), until: new Date(25) };
  await assert.rejects(resume(), /import-in-progress/);
  creator.githubLegacy.until = new Date(40);
  pending.githubJobId = 'another';
  await assert.rejects(resume(), /import-in-progress/);
  delete pending.githubJobId;
  assert.equal(await resume(), 'b');
  assert.equal(creator.resumeRun, pending);
});
