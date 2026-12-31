'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const org = require('../models/lib/githubOrgImport.js');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('selected GitHub repositories preserve order and ignore duplicate paths', () => {
  const { selected } = org.cleanOrgImport({ owner: ' wekan/wekan, wekan/wami ,WEKAN/Wami,other/wami ' });
  assert.deepEqual(selected, [
    { owner: 'wekan', name: 'wekan' }, { owner: 'wekan', name: 'wami' },
    { owner: 'other', name: 'wami' },
  ]);
  assert.deepEqual(org.cleanOrgImport({ owner: 'https://github.com/wekan/wami' }).selected, [selected[1]]);
  assert.equal(org.cleanOrgImport({ owner: 'https://github.com/wekan/' }).selected, undefined);
  for (const owner of ['wekan,other', 'wekan/wekan,', 'wekan/wekan,other', 'a/..', 'a/.',
    'a/b/c', 'a/b?x', 'https://example.com/a/b', 'a/b, /c', 'a/b, bad name/x',
    Array.from({ length: org.MAX_REPOS + 1 }, (_, i) => 'o/r' + i).join(',')]) {
    assert.throws(() => org.cleanOrgImport({ owner }), /owner-invalid/);
  }
});

test('GitHub form shows and submits the repository list intact', () => {
  const jade = read('client/components/import/import.jade');
  assert.match(jade, /input\.js-github-org-owner.*placeholder="wekan\/wekan,wekan\/wami"/);
  const js = read('client/components/import/import.js');
  const start = js.indexOf('Template.importGithubOrg.events(');
  const source = js.slice(start, js.indexOf('\n});', start) + 4);
  let events, submitted;
  vm.runInNewContext(source, {
    Template: { importGithubOrg: { events: map => { events = map; } } },
    batchMembersMode: () => 'me', chosenWorkspace: () => 'Team',
    Meteor: { call(method, input) { submitted = { method, owner: input.owner, workspaceName: input.workspaceName }; } },
  });
  events['submit .js-github-org-form']({ preventDefault() {} }, {
    error: { set() {} },
    $: selector => ({
      val: () => selector === '.js-github-org-owner' ? 'wekan/wekan,wekan/wami' : '',
      is: () => false, toArray: () => [],
    }),
  });
  let remember;
  events['change .js-github-org-remember']({ currentTarget: { checked: true } },
    { rememberToken: { set(value) { remember = value; } } });
  assert.equal(remember, true);
  assert.deepEqual(submitted, { method: 'githubOrgStartImport', owner: 'wekan/wekan,wekan/wami', workspaceName: 'Team' });
});

test('rate limit pauses before creating a board and resume only retries the interrupted repo', async () => {
  const source = read('server/githubOrgImport.js');
  const job = { options: org.cleanOrgImport({ owner: 'wekan/wekan,wekan/wami' }), results: [], userId: 'u' };
  const requests = [], titles = [];
  let limited = true;
  const run = vm.runInNewContext(source.slice(source.indexOf('async function listRepos'), source.indexOf('Meteor.methods(')) + '\nrunJob', {
    githubImportContext: { run: (_, fn) => fn() }, placeImportedBoards: async () => {},
    ...org, running: new Set(), randomUUID: () => 'worker', assertImportEnabled: async () => {},
    recovery: { pages() {}, clear() {}, clearPages() {}, restore: async () => '' }, asUser: (_, fn) => fn(), errorText: e => e.message,
    GithubImportJobs: {
      findOneAsync: () => job,
      updateAsync(_, update) {
        Object.assign(job, update.$set);
        for (const key of Object.keys(update.$unset || {})) delete job[key];
        if (update.$push?.results) job.results.push(update.$push.results);
        return 1;
      },
    },
    fetchGithubApi: url => {
      requests.push(url);
      if (limited && url === '/repos/wekan/wami/contents/.github/workflows') {
        throw Object.assign(new Error('rate limit'), { rateLimited: true });
      }
      return url.includes('/contents/') ? [] : { has_wiki: false };
    },
    fetchGithubApiPages: url => { requests.push(url); return []; },
    fetchGithubIssues: ({ projectKey }) => { requests.push(projectKey); return []; },
    Meteor: { startup() {}, setInterval() {}, users: { findOneAsync: () => ({}) }, callAsync: () => 'board' },
    ReactiveCache: { getBoard: () => ({ hasAdmin: () => true }) },
    Boards: { updateAsync: (_, update) => titles.push(update.$set.title) },
    VCS_VIEW: 'version-control', defaultBoardViewModifier: () => ({}),
  });
  await run('job');
  assert.equal(job.status, 'paused');
  assert.equal(job.currentIndex, 1);
  assert.deepEqual(titles, ['wekan/wekan']);
  limited = false;
  await run('job');
  assert.equal(job.status, 'done');
  assert.deepEqual(titles, ['wekan/wekan', 'wekan/wami']);
  assert.deepEqual(job.results.map(r => r.repo), titles);
  assert.equal(requests.some(url => /^\/(orgs|users)\//.test(url)), false);
});

test('wiki HTTP adapter accepts the plain lower-case headers returned by fetchSafe', async () => {
  const source = read('server/lib/githubWiki.js');
  const headers = { 'content-type': 'application/x-git-upload-pack-advertisement' };
  Object.defineProperty(headers, 'get', { value: key => headers[key] });
  const guardedHttp = vm.runInNewContext(source.slice(source.indexOf('function guardedHttp'), source.indexOf('async function treeFiles')) + '\nguardedHttp', {
    URL, Buffer, MAX_WIKI_BYTES: 1000,
    fetchSafe: async () => ({ status: 200, headers, arrayBuffer: () => Buffer.from('0000') }),
  });
  const http = guardedHttp('https://github.com');
  const response = await http.request({ url: 'https://github.com/wekan/wami.wiki.git/info/refs' });
  assert.deepEqual({ ...response.headers }, headers);
  assert.equal(response.headers.get, undefined);
  assert.equal(Buffer.from(response.body[0]).toString(), '0000');
  await assert.rejects(http.request({ url: 'https://example.com' }), /leave its server/);
});

test('reimport uses the original GitHub run, matches full issue paths and preserves local changes', async () => {
  const source = { type: 'github', url: 'https://api.github.com', projectKey: 'wekan/wami' };
  const identity = require('../models/lib/listSyncSourceIdentity.js');
  const board = { _id: 'b', members: [], importRunId: 'original', hasAdmin: id => id === 'me' };
  const cards = [
    { _id: 'old', boardId: 'b', description: 'Source: #12 https://github.com/wekan/wami/issues/12' },
    { _id: 'new', boardId: 'b', syncSourceKey: identity.syncSourceKey(source), syncExternalId: '13' },
    { _id: 'other', syncSourceKey: identity.syncSourceKey({ ...source, projectKey: 'wekan/wekan' }), syncExternalId: '13' },
  ];
  const code = read('server/lib/apiBoardReimport.js').replace(/^import .*;$/gm, '').replace(/^export /gm, '');
  const rows = entries => ({ find: () => ({ fetchAsync: async () => entries }) });
  const updates = [];
  const escapeModule = require('escape-string-regexp');
  let title;
  const { importApiBoard, loadApiBoard, fillImportedCard, missingImportedComments } = Function(
    'escapeForRegex', 'require', 'Boards', 'ImportRuns', 'Meteor', 'ReactiveCache', 'Cards', 'CardComments',
    code + '\nreturn { importApiBoard, loadApiBoard, fillImportedCard, missingImportedComments };')(
    escapeModule.default || escapeModule, () => identity, {
      find(selector) {
        title = selector.$or[1].title;
        return rows([board]).find();
      },
      direct: { updateAsync: (_, op) => Object.assign(board, op.$set) } },
    { findOneAsync: async selector => selector.userId === 'me' && selector.source === 'github' },
    { users: rows([]), Error },
    { getLists: () => [], getSwimlanes: () => [], getCustomFields: () => [], getCards: () => cards },
    { direct: { updateAsync: (_, op) => updates.push(op) } }, rows([{ syncCommentId: '10', text: 'edited' }]));
  const creator = { importSyncSource: source, _columnNames: () => [], create() { return this.resumeBoard._id; } };
  assert.equal(await importApiBoard(creator, 'me', {}, () => 'duplicate'), 'b');
  assert.equal(board.importSyncSource.projectKey, 'wekan/wami');
  assert.equal(await importApiBoard({ importSyncSource: source }, 'other', {}, () => 'separate'), 'separate');
  const literal = { ...source, projectKey: 'org/repo.v2' };
  await importApiBoard({ importSyncSource: literal }, 'other', {}, () => 'separate');
  assert.ok(title.test('Org/Repo.v2'));
  assert.ok(!title.test('org/repo-v2'));
  literal.projectKey = String.raw`org/repo\(old)+`;
  await importApiBoard({ importSyncSource: literal }, 'other', {}, () => 'separate');
  assert.ok(title.test(literal.projectKey));
  assert.ok(!title.test('org/repo(old)+'));
  await loadApiBoard(creator, {});
  assert.deepEqual([...creator.importedCards.keys()], ['12', '13']);
  assert.equal(creator.importedCards.get('13')._id, 'new');
  updates.length = 0;
  await fillImportedCard(cards[0], { title: 'upstream', description: 'replacement', labelIds: ['extra'] });
  assert.deepEqual(updates, [{ $addToSet: { labelIds: { $each: ['extra'] } } }]);
  assert.deepEqual(await missingImportedComments('b', 'old', [{ syncCommentId: '10' }, { syncCommentId: '11' }]),
    [{ syncCommentId: '11' }]);
});

test('second import adds missing release assets and workflow jobs without duplicating cards or rules', async () => {
  const source = read('server/githubOrgImport.js');
  const cards = [], rules = [], attachments = [];
  const collection = items => ({
    find: () => ({ fetchAsync: async () => [...items] }),
    insertAsync: async item => { items.push({ ...item, _id: String(items.length) }); return items.at(-1)._id; },
  });
  const { importReleases, importActions } = Function('Cards', 'Rules', 'Actions', 'Triggers', 'Attachments',
    'ReactiveCache', 'liveAttachments', 'listFor', 'RELEASES_LIST_TITLE', 'MAX_RELEASE_FILES', 'fetchImportedAttachment',
    source.slice(source.indexOf('async function importReleases'), source.indexOf('function repoLabel')) +
    '\nreturn { importReleases, importActions };')(
    collection(cards), collection(rules), collection([]), collection([]),
    { writeAsync: async (_, options) => attachments.push(options) }, { getAttachments: () => attachments },
    query => query, () => 'list', 'Releases', 200, () => ({ buffer: Buffer.from('asset') }));
  const board = { _id: 'b', getDefaultSwimlineAsync: () => ({ _id: 's' }), getNextCardNumber: () => cards.length + 1 };
  const releases = org.releaseCards([{ id: 1, tag_name: 'v1', assets: [{ name: 'file', browser_download_url: 'https://example.com/a' }] }]);
  const rule = { title: 'Build', jobId: 'build', trigger: {}, actions: [{}], extraTriggers: [] };
  const workflows = [{ file: 'build.yml', rules: [rule], unmapped: [] }];
  await importReleases({ board, releases });
  cards[0].title = 'My title';
  await importActions({ board, repo: 'wami', workflows });
  workflows[0].rules.push({ ...rule, jobId: 'test' });
  for (let i = 0; i < 2; i++) {
    await importReleases({ board, releases, withFiles: true });
    await importActions({ board, repo: 'wami', workflows });
  }
  assert.equal(cards.length, 1);
  assert.equal(cards[0].title, 'My title');
  assert.equal(attachments.length, 1);
  assert.equal(rules.length, 2);
});

test('wiki reimport appends unseen revisions once and keeps local text', async () => {
  const source = read('server/lib/githubWiki.js');
  const cards = [], edits = [];
  const Cards = {
    find: () => ({ fetchAsync: () => cards }),
    insertAsync(doc) {
      cards.push({ ...doc, _id: 'home', originRelativeUrl: () => '/home' });
      return 'home';
    },
    findOneAsync: () => cards[0],
    direct: { updateAsync: (_, op) => Object.assign(cards[0], op.$set) },
  };
  const writeWikiCards = Function('Cards', 'Lists', 'wiki', 'crypto', 'prepareCardFieldHistory',
    'persistSyncFieldHistory', 'ChangeHistory', 'SYNC_FIELDS',
    source.slice(source.indexOf('async function writeWikiCards')) + '\nreturn writeWikiCards;')(
    Cards, { findOneAsync: () => ({ _id: 'wiki' }) }, require('../models/lib/githubWiki'),
    require('node:crypto'), plan => plan, ({ plan }) => edits.push(plan.after.description), {}, []);
  const page = { path: 'Home.md', name: 'Home', text: 'First', revisions: [] };
  const write = () => writeWikiCards({ board: { _id: 'b', getNextCardNumber: () => 1 },
    userId: 'u', swimlaneId: 's', pages: [page], repoWikiUrl: 'https://github.com/wekan/wami/wiki' });
  for (const text of ['First', 'Second', 'Third']) {
    page.text = text;
    page.revisions.push({ text, commit: text, at: new Date() });
    if (text === 'Third') cards[0].description = 'Local';
    await write();
    await write();
  }
  assert.equal(cards.length, 1);
  assert.deepEqual(edits, ['First', 'Second']);
  assert.equal(cards[0].description, 'Local');
});
