'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

test('batch API import creates one board per unique project and continues after a failed fetch', async () => {
  const calls = [];
  let methods;
  class MeteorError extends Error {
    constructor(error) { super(error); this.error = error; }
  }
  const jira = { async fetch(auth, id) {
    if (id === 'BAD') throw new Error(auth.token);
    return { issues: [{ key: id }] };
  } };
  const openproject = { async fetch(auth, id) {
    if (id === '404') throw new Error(auth.token);
    return { _embedded: { elements: [{ id: Number(id) }] } };
  } };
  const { API_IMPORT_SERVICES } = require('../models/lib/apiImportServices.js');
  const { JiraImportVisibilityError, JIRA_VISIBILITY_ERROR } = require('../models/lib/jiraImportVisibility.js');
  const sandbox = {
    ...Object.fromEntries(API_IMPORT_SERVICES.map(({ key }) => [key, {}])),
    JiraImportVisibilityError, JIRA_VISIBILITY_ERROR,
    jira, openproject, apiImportRequest() {}, check() {}, Match: { Optional() {}, OneOf() {} },
    require: () => require('../models/lib/apiImportServices.js'),
    assertImportEnabled: async () => {},
    pruneImportDocument: (document, fields) => ({ ...document, fields }),
    DDPRateLimiter: { addRule() {} },
    Meteor: {
      Error: MeteorError,
      methods(value) { methods = value; },
      async callAsync(...args) { calls.push(args); return 'board-id'; },
    },
  };
  const source = fs.readFileSync(require.resolve('../server/apiImport.js'), 'utf8').replace(/^import .*;$/gm, '');
  vm.runInNewContext(source, sandbox);
  const input = { url: 'https://example.test', token: 'secret' };
  await assert.rejects(methods.apiImportProjects.call({}, 'jira', input, ['A'], ['labels'], 'me'), /notAuthorized/);
  await assert.rejects(methods.apiImportProjects.call({ userId: 'u' }, 'todoistapi', { token: 'secret' },
    ['A'], ['labels'], 'me'), /unknown-service/);
  const result = await methods.apiImportProjects.call({ userId: 'u' }, 'jira', input, ['A', 'BAD', 'A', 'B'], ['labels'], 'me');
  assert.deepEqual(calls.map(call => call[2].workspaceName), ['Jira', 'Jira']);
  assert.deepEqual(JSON.parse(JSON.stringify(result)), [
    { id: 'A', ok: true, boardId: 'board-id' }, { id: 'BAD', ok: false, error: 'api-import-failed' }, { id: 'B', ok: true, boardId: 'board-id' },
  ]);
  assert.deepEqual(calls.map(([method, document, options, service, destination]) =>
    [method, document.issues[0].key, document.fields, options.membersMode, options.attachmentAuth.token, service, destination]), [
    ['importBoard', 'A', ['labels'], 'me', 'secret', 'jira', null],
    ['importBoard', 'B', ['labels'], 'me', 'secret', 'jira', null],
  ]);
  calls.length = 0;
  const openProjectResult = await methods.apiImportProjects.call({ userId: 'u' },
    'openproject', input, ['1', '404', '2'], ['dates'], 'placeholder', false, null, ' Team ');
  assert.deepEqual(calls.map(call => call[2].workspaceName), ['Team', 'Team']);
  assert.deepEqual(JSON.parse(JSON.stringify(openProjectResult)), [
    { id: '1', ok: true, boardId: 'board-id' }, { id: '404', ok: false, error: 'api-import-failed' }, { id: '2', ok: true, boardId: 'board-id' },
  ]);
  assert.deepEqual(calls.map(([method, document, options, service, destination]) => [
    method, document._embedded.elements[0].id, document.fields, options.apiImportProject, options.membersMode, service, destination,
  ]), [
    ['importBoard', 1, ['dates'], '1', 'placeholder', 'openproject', null],
    ['importBoard', 2, ['dates'], '2', 'placeholder', 'openproject', null],
  ]);
  calls.length = 0;
  sandbox.planka.withBoardSession = async (credentials, request, run) => run(async id => {
    if (id === '404') throw new Error(credentials.password);
    return { planka: { item: { id }, included: {} } };
  });
  const boards = await methods.apiImportProjects.call({ userId: 'u' }, 'planka',
    { url: input.url, username: 'test', password: 'secret' }, ['1', '404', '1', '2'], ['dates'], 'me');
  assert.deepEqual(Array.from(boards, row => row.ok), [true, false, true]);
  assert.doesNotMatch(JSON.stringify([boards, calls]), /secret/);
  assert.equal(calls[0][2].apiImportUrl, input.url);
  assert.deepEqual(calls.map(([, doc]) => doc.planka.item.id), ['1', '2']);
  calls.length = 0;
  sandbox.kanboard.fetch = async (credentials, id) => {
    if (id === '404') throw new Error(credentials.token);
    return { board: { id } };
  };
  const projects = await methods.apiImportProjects.call({ userId: 'u' }, 'kanboard',
    { ...input, username: 'admin' }, ['1', '404', '1', '2'], [], 'me');
  assert.deepEqual(Array.from(projects, row => row.ok), [true, false, true]);
  assert.doesNotMatch(JSON.stringify([projects, calls]), /secret/);
  assert.deepEqual(calls.map(([, doc, options]) => [doc.board.id, options.apiImportUrl, options.apiImportProject]),
    [['1', input.url, '1'], ['2', input.url, '2']]);
});

test('Planka waits on login and read limits, shares one batch session and logs out on failure', async () => {
  const waits = [];
  const ctx = { setTimeout(resolve, ms) { waits.push(ms); resolve(); } };
  for (const file of ['apiReadBackoff', 'apiImport/planka']) {
    vm.runInNewContext(fs.readFileSync(require.resolve('../models/lib/' + file + '.js'), 'utf8')
      .replace(/^import .*;$/gm, '').replace(/^export /gm, ''), ctx);
  }
  const credentials = { url: 'https://planka.example', username: 'test', password: 'secret' };
  const calls = [];
  const request = async (url, options) => {
    const path = new URL(url).pathname;
    calls.push(path);
    if (calls.length === 1) throw Object.assign(new Error(), { status: 409 });
    if (path === '/api/access-tokens') return { item: 'session' };
    assert.equal(options.headers.Authorization, 'Bearer session');
    if (calls.length === 3) throw Object.assign(new Error(), { status: 429, retryAfterMs: 3000 });
    return { item: { id: path.split('/').pop() }, included: { cards: [] } };
  };
  await assert.rejects(ctx.withBoardSession(credentials, request, async read => {
    assert.equal((await read('1')).planka.item.id, '1');
    assert.equal((await read('2')).planka.item.id, '2');
    throw new Error('interrupted');
  }), /interrupted/);
  assert.deepEqual(waits, [61000, 3000]);
  assert.deepEqual(calls, ['/api/access-tokens', '/api/access-tokens', '/api/boards/1',
    '/api/boards/1', '/api/boards/1/actions', '/api/boards/2', '/api/boards/2/actions', '/api/access-tokens/me']);
  for (const [status, attempts] of [[401, 1], [403, 1], [409, 3], [429, 3]]) {
    let count = 0;
    await assert.rejects(ctx.fetchForSync(credentials, '1', async () => {
      count++;
      throw Object.assign(new Error(), { status });
    }), error => error.status === status);
    assert.equal(count, attempts);
  }
});

test('Kanboard retries throttled JSON-RPC reads but never replays task writes', async () => {
  const waits = [];
  const ctx = { URL, Buffer, setTimeout(resolve, ms) { waits.push(ms); resolve(); } };
  for (const file of ['apiReadBackoff', 'apiImport/kanboard']) {
    vm.runInNewContext(fs.readFileSync(require.resolve('../models/lib/' + file + '.js'), 'utf8')
      .replace(/^import .*;$/gm, '').replace(/^export /gm, ''), ctx);
  }
  const credentials = { url: 'https://kanboard.example', username: 'member', token: 'test' };
  const task = { id: 2, project_id: 1, title: 'Old' };
  const calls = [];
  const request = async (url, { body }) => {
    calls.push(body.method);
    if (calls.length === 1 || body.method === 'updateTask') {
      throw Object.assign(new Error('throttled'), { status: 429, retryAfterMs: 2000 });
    }
    return { jsonrpc: '2.0', id: body.id, result: task };
  };
  await assert.rejects(ctx.updateTask(credentials, '1', task, request, { title: 'New' }, async () => true), /throttled/);
  assert.deepEqual(calls, ['getTask', 'getTask', 'updateTask']);
  assert.deepEqual(waits, [2000]);
});
