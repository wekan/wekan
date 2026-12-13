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
  const clientNames = 'youtrackapi focalboardapi zenkit azuredevopsapi kanboard deck planeapi vikunjaapi planka mstodo onenote teams teamworkapi kanbanflow basecamp plannerapi businessmapapi fizzyapi quireapi meistertaskapi googletasks googlekeep ticktickapi trellolist todoistapi redmineapi mondayapi wrikeapi asana clickupapi linearapi taiga notionapi'.split(' ');
  const sandbox = {
    ...Object.fromEntries(clientNames.map(name => [name, {}])),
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
    'openproject', input, ['1', '404', '2'], ['dates'], 'placeholder');
  assert.deepEqual(JSON.parse(JSON.stringify(openProjectResult)), [
    { id: '1', ok: true, boardId: 'board-id' }, { id: '404', ok: false, error: 'api-import-failed' }, { id: '2', ok: true, boardId: 'board-id' },
  ]);
  assert.deepEqual(calls.map(([method, document, options, service, destination]) => [
    method, document._embedded.elements[0].id, document.fields, options.apiImportProject, options.membersMode, service, destination,
  ]), [
    ['importBoard', 1, ['dates'], '1', 'placeholder', 'openproject', null],
    ['importBoard', 2, ['dates'], '2', 'placeholder', 'openproject', null],
  ]);
});
