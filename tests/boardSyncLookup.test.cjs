'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const { test } = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync('client/components/sidebar/sidebar.js', 'utf8');
const lookup = 'click .js-board-sync-find-lists';

function setup(importSyncSource, lists = []) {
  let render;
  let create;
  let handlers;
  let reply;
  const board = { _id: 'board', importSyncSource };
  const methods = [];
  class ReactiveVar {
    constructor(value) { this.value = value; }
    get() { return this.value; }
    set(value) { this.value = value; }
  }
  vm.runInNewContext(source.slice(
    source.indexOf('const boardSyncRepositoryLookupTypes'),
    source.indexOf('Template.boardSyncPopup.events({'),
  ) + source.slice(
    source.indexOf('Template.boardSyncPopup.events({'),
    source.indexOf("  'submit .js-configure-board-sync'"),
  ) + '});', {
    Template: { boardSyncPopup: {
      onCreated: fn => { create = fn; },
      onRendered: fn => { render = fn; },
      helpers() {},
      events: value => { handlers = value; },
    } },
    ...require('../models/lib/importSyncMappings'),
    boardSyncLists: () => lists,
    ReactiveVar,
    Utils: { getCurrentBoard: () => board },
    Meteor: { callAsync(method) {
      methods.push(method);
      return new Promise((resolve, reject) => { reply = { resolve, reject }; });
    } },
    errorMessage: error => error.message,
  });
  const tpl = { view: { isDestroyed: false } };
  create.call(tpl);
  if (!importSyncSource) tpl.boardSyncSource.set('ticktickapi');
  const field = value => ({ value, reportValidity: () => true });
  const elements = { token: field('first-token'), lookupProject: field('first-project'), username: field('operator') };
  const fields = lists.map(list => ({ dataset: { listId: list._id }, value: '' }));
  if (importSyncSource) {
    elements.type = field('jira');
    elements.url = field('');
    tpl.find = () => ({ elements, querySelectorAll: () => fields });
    render.call(tpl);
  }
  const start = () => handlers[lookup]({
    preventDefault() {},
    currentTarget: { form: { elements } },
  }, tpl);
  return { tpl, handlers, elements, fields, methods, start, reply: () => reply };
}

test('board Sync ignores delayed project choices after credentials change', async () => {
  const { tpl, handlers, elements, methods, start, reply } = setup();
  elements.lookupProject.value = '';
  const pending = start();
  elements.token.value = 'new-token';
  handlers['input .js-board-sync-lookup-credential']({ currentTarget: { name: 'token' } }, tpl);
  reply().resolve([{ id: 'old-project', name: 'Old project' }]);
  await pending;
  assert.equal(tpl.boardSyncLookupProjects.get().length, 0);
  assert.equal(tpl.boardSyncTargetChoices.get().length, 0);
  assert.equal(tpl.syncBusy.get(), '');
  assert.deepEqual(methods, ['apiImportList']);
});

test('board Sync discards delayed targets after autofill updates the credentials without an input event', async () => {
  const { tpl, elements, methods, start, reply } = setup();
  const pending = start();
  elements.token.value = 'autofilled-token';
  reply().resolve([{ id: 'first-project/ready', name: 'Ready' }]);
  await pending;
  assert.equal(tpl.boardSyncTargetChoices.get().length, 0);
  assert.equal(tpl.syncBusy.get(), '');

  const next = start();
  reply().resolve([{ id: 'first-project/review', name: 'Review' }]);
  await next;
  assert.equal(tpl.boardSyncTargetChoices.get()[0].id, 'first-project/review');
  assert.deepEqual(methods, ['listBoardSyncColumns', 'listBoardSyncColumns']);
});

test('board Sync ignores a stale column error and shows the new project choices', async () => {
  const { tpl, handlers, elements, methods, start, reply } = setup();
  const pending = start();
  elements.lookupProject.value = 'next-project';
  handlers['input .js-board-sync-project-choice']({ currentTarget: { name: 'lookupProject' } }, tpl);
  reply().reject(new Error('Old project lookup failed'));
  await pending;
  assert.equal(tpl.syncError.get(), '');

  const next = start();
  reply().resolve([{ id: 'next-project/ready', name: 'Ready' }]);
  await next;
  assert.equal(tpl.boardSyncTargetChoices.get()[0].id, 'next-project/ready');
  assert.equal(tpl.syncBusy.get(), '');
  assert.deepEqual(methods, ['listBoardSyncColumns', 'listBoardSyncColumns']);
});

test('board Sync clears mappings when their provider or shared scope changes', () => {
  const { tpl, handlers } = setup();
  const mapping = { value: '17' };
  const form = { elements: { lookupProject: { value: 'old-project' } }, querySelectorAll: selector => {
    assert.equal(selector, 'input[data-list-id]');
    return [mapping];
  } };
  for (const [handler, values, expected] of [
    ['change .js-configure-board-sync select[name=type]', { value: 'jira' }, ''],
    ['change [name=syncMappingType]', { value: 'filterId' }, ''],
    ['input .js-board-sync-project-choice', { name: 'projectKey' }, ''],
    ['input .js-board-sync-project-choice', { name: 'lookupProject' }, '17'],
  ]) {
    mapping.value = '17';
    handlers[handler]({ currentTarget: { form, ...values } }, tpl);
    assert.equal(mapping.value, expected);
    if (handler.includes('select[name=type]')) assert.equal(form.elements.lookupProject.value, '');
  }
});

test('board Sync clears provider credentials and resets mappings when the server changes', () => {
  const { tpl, handlers } = setup();
  const elements = Object.fromEntries(['lookupProject', 'projectKey', 'url', 'username', 'token']
    .map(name => [name, { value: 'old-value' }]));
  const mapping = { value: '17' };
  const form = { elements, querySelectorAll: () => [mapping] };
  handlers['input .js-board-sync-lookup-credential']({ currentTarget: { name: 'url', form } }, tpl);
  assert.equal(mapping.value, '');
  assert.equal(elements.lookupProject.value, '');
  assert.equal(elements.projectKey.value, '');
  assert.equal(elements.url.value, 'old-value');
  assert.equal(elements.token.value, 'old-value');
  handlers['change .js-configure-board-sync select[name=type]']({ currentTarget: { value: 'openproject', form } }, tpl);
  assert.ok(Object.values(elements).every(field => field.value === ''));
});

for (const [provider, target] of [
  ['meistertaskapi', '8/20'], ['fizzyapi', '8/review'], ['businessmapapi', '8/20'], ['kanboard', '8/20'], ['planeapi', 'project/review'], ['taiga', '8/tasks/20'], ['redmineapi', '8/20'], ['asana', '8/20'], ['clickupapi', '8/p8_review'], ['mondayapi', '8/review'], ['linearapi', 'team/state'], ['quireapi', 'project/100'], ['wrikeapi', 'folder/AAAAAAAAAAAAAAAA'], ['notionapi', 'source/status'], ['teamworkapi', '70/71'], ['onenote', 'notebook/section'], ['vikunjaapi', '12/5/20'], ['todoistapi', 'P1/S1'],
]) {
  test('board Sync looks up columns after selecting a ' + provider + ' project', async () => {
    const { tpl, elements, methods, start, reply } = setup();
    tpl.boardSyncSource.set(provider);
    elements.lookupProject.value = '8';
    const pending = start();
    reply().resolve([{ id: target, name: 'Review' }]);
    await pending;
    assert.equal(tpl.boardSyncTargetChoices.get()[0].id, target);
    assert.deepEqual(methods, ['listBoardSyncColumns']);
  });
}

test('board Sync offers Azure DevOps projects as list targets', async () => {
  const { tpl, elements, methods, start, reply } = setup();
  tpl.boardSyncSource.set('azuredevopsapi');
  delete elements.lookupProject;
  delete elements.username;
  elements.url = { value: 'https://dev.azure.com/example', reportValidity: () => true };
  const pending = start();
  const project = { id: '00000000-0000-4000-8000-000000000001', name: 'Engineering' };
  reply().resolve([project]);
  await pending;
  assert.deepEqual(methods, ['apiImportList']);
  assert.equal(tpl.boardSyncTargetChoices.get()[0], project);
});

for (const [type, sign, selected, choice, credentials] of [
  ['focalboardapi', 'urltoken', 'remote-board/property/column', 'remote-board/property/~',
    { url: 'https://boards.example.test', token: 'fixture' }],
  ['zenkit', 'token', 'remote-board/status/1', 'remote-board/status/2', { token: 'fixture' }],
]) test('the list popup looks up scoped choices for ' + type, async () => {
  const source = fs.readFileSync('client/components/lists/listHeader.js', 'utf8');
  const start = source.indexOf('Template.listSyncPopup.events({');
  const end = source.indexOf("  'change .js-list-sync-found'", start);
  let handlers;
  let call;
  const results = [];
  const input = { value: selected };
  const tpl = {
    data: { boardId: 'wekan-board' },
    selectedSyncType: { get: () => type },
    syncFinding: { get: () => false, set() {} },
    syncFindMessage: { set() {} },
    syncFoundItems: { set: items => results.push(JSON.parse(JSON.stringify(items))) },
    view: {},
    find: () => input,
    $: selector => ({ val: () => ({ '.js-list-sync-token': 'fixture', '.js-list-sync-url': 'https://boards.example.test' })[selector] }),
    importSyncSource: { get: () => undefined },
  };
  vm.runInNewContext(source.slice(start, end) + '});', {
    Template: { listSyncPopup: { events: events => { handlers = events; } } },
    Meteor: { callAsync: async (...args) => {
      call = JSON.parse(JSON.stringify(args));
      return [{ id: choice, name: 'Stage' }];
    } },
    API_SYNC_SOURCES: { [type]: { sign } },
    supportsColumnLookup: value => value === type,
    supportsProjectLookup: () => true,
  });
  const click = handlers['click .js-list-sync-find, click .js-list-sync-find-columns'];
  await click({ preventDefault() {}, currentTarget: { classList: { contains: () => true } } }, tpl);
  assert.deepEqual(call, ['listBoardSyncColumns', 'wekan-board', type, 'remote-board', credentials]);
  assert.deepEqual(results[0].map(item => item.id), [selected, choice]);
  assert.equal(input.value, selected);
});

test('Microsoft Lists import preselects the site and list for choice lookup', async () => {
  const source = { type: 'mslistsapi', url: 'https://example.sharepoint.com/sites/project',
    projectKey: '12345678-1234-1234-1234-123456789abc' };
  const { elements, start, methods, reply } = setup(source);
  assert.equal(elements.type.value, source.type);
  assert.equal(elements.url.value, source.url);
  assert.equal(elements.lookupProject.value, source.projectKey);
  const pending = start();
  assert.deepEqual(methods, ['listBoardSyncColumns']);
  reply().resolve([]);
  await pending;
});

test('Planner import preselects the plan and uses the bucket lookup', async () => {
  const source = { type: 'plannerapi', url: 'https://graph.microsoft.com', projectKey: 'Plan_1' };
  const { elements, start, methods, reply } = setup(source);
  assert.equal(elements.type.value, source.type);
  assert.equal(elements.lookupProject.value, source.projectKey);
  const pending = start();
  assert.deepEqual(methods, ['listBoardSyncPlannerBuckets']);
  reply().resolve([]);
  await pending;
});

test('Board Sync fills only unambiguous unconfigured column fields', () => {
  const { importedStatusHint } = require('../models/lib/importSyncMappings');
  const source = { type: 'vikunjaapi', url: 'https://vikunja.example.test', projectKey: '42' };
  const list = (_id, id) => ({ _id, ...importedStatusHint(source, id) });
  const { fields } = setup(source, [
    list('a', '5/1'), list('b', '5/2'), list('c', '5/2'), list('d', '5/3'),
    { ...list('e', '5/4'), syncSource: { ...source, projectKey: '42/5/3' } },
  ]);
  assert.deepEqual(fields.map(field => field.value), ['42/5/1', '', '', '', '']);
});
