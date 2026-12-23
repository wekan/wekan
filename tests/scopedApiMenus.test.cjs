'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const services = require('../models/lib/apiImportServices');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const source = read('client/components/boards/exportScope.js');
function section(start, end) {
  const offset = source.indexOf(start);
  const limit = source.indexOf(end, offset);
  assert.ok(offset >= 0 && limit > offset, start);
  return source.slice(offset, limit);
}

// Execute the shared Blaze helpers and event handlers with local form data.
// Stub the network methods so a menu test never writes to a real service.
function menus() {
  let data, helpers, submit, choice, imported;
  const calls = [];
  const template = {
    view: {}, find: () => null, state: { get() {}, set() {} },
    apiService: { get: () => choice, set(value) { choice = value; } },
  };
  const Meteor = {
    settings: { public: {} },
    async callAsync(...args) { calls.push(args); return []; },
    async applyAsync(method, args, options) { calls.push([method, ...args, options]); },
  };
  const Template = {
    currentData: () => data, instance: () => template,
    exportScopeBody: { helpers(value) { helpers = value; } },
    directApiExport: { events(value) { submit = value['submit form']; } },
  };
  const bind = new Function('Template', 'Meteor', 'Session', 'services', 'applyScopedDocument', `
    const { BOARD_API_IMPORT_SERVICES, DIRECT_API_EXPORT_SERVICES } = services;
    const selectedFields = () => [];
    const startPlankaTransfer = () => undefined;
    const importState = { get() {}, set() {} };
    ${section('function currentScope(', '// ONE url builder')}
    ${section('function scopedImportTarget(', 'async function applyScopedDocument')}
    ${section('Template.exportScopeBody.helpers({\n  directApiExportServices', 'Template.exportScopeSelect.helpers')}
    ${section('function directExportCredentials(', '\n});')}
    });
    return ({ ${section("'change .js-scoped-import-api-service'", "async 'change .js-import-file'")} });
  `);
  const events = bind(Template, Meteor, { get: () => 'board' }, services,
    (_, doc, target) => { imported = { doc, target }; });
  return { calls, helpers, submit, template, Meteor, show(value) { data = value; },
    async load(key, credentials) {
      events['change .js-scoped-import-api-service']({ currentTarget: { value: key } }, template);
      await helpers.scopedApiImportSelection()[0].scopedImport({ credentials, id: 'project', fields: [] });
      return imported;
    } };
}

for (const scope of [{}, { listId: 'list' }, { swimlaneId: 'lane' }, { cardId: 'card', listId: 'list' }]) {
  test('API menus retain the selected scope ' + JSON.stringify(scope), async () => {
    const ui = menus();
    const target = { boardId: 'board', ...scope };
    ui.show(scope);
    const visibleImports = services.BOARD_API_IMPORT_SERVICES.filter(service => !service.adminOnly);
    assert.deepEqual(ui.helpers.scopedApiServices(), visibleImports);
    assert.ok(ui.helpers.scopedApiServices().every(service => !service.adminOnly),
      'admin-only imports are not offered from board menus');
    const credentials = { token: 'fixture' };
    assert.deepEqual(await ui.load('jira', credentials), { target,
      doc: { scopedApiSource: 'jira', scopedApiDocument: [] } });
    assert.deepEqual(ui.calls.shift(), ['apiImportFetch', 'jira', credentials, 'project', []]);
    const choices = ui.helpers.directApiExportServices();
    assert.deepEqual(choices.map(choice => choice.key), services.DIRECT_API_EXPORT_SERVICES.map(service => service.key));
    for (const service of choices) {
      ui.show(service);
      const values = Object.fromEntries(service.fields.map(({ name }) => [name, 'fixture-' + name]));
      const controls = Object.fromEntries(Object.entries({ ...values, project: 'project', issueType: 'issue', bucket: 'bucket' })
        .map(([name, value]) => [name, { value }]));
      const form = { elements: { namedItem: name => controls[name] } };
      for (const value of ['list', 'export']) {
        await ui.submit({ preventDefault() {}, currentTarget: form, submitter: { value } }, ui.template);
      }
      assert.deepEqual(ui.calls.shift(), [service.directExport.listMethod, 'board', scope, values]);
      const write = ui.calls.shift();
      assert.deepEqual(write.slice(0, 5), [service.directExport.writeMethod, 'board', scope, values, 'project']);
      assert.equal(write.at(-1).noRetry, true);
      for (const field of service.fields.filter(field => field.secret)) assert.equal(controls[field.name].value, '');
    }
    ui.Meteor.settings.public.sandstorm = true;
    assert.deepEqual(ui.helpers.scopedApiServices(), []);
    assert.deepEqual(ui.helpers.directApiExportServices(), []);
  });
}

test('all four menus open the shared transfer forms and their applicable Sync settings', () => {
  const shared = read('client/components/boards/exportScope.jade');
  assert.match(shared, /each scopedApiImportSelection\s+\+apiImportFetch/);
  assert.match(shared, /each directApiExportServices\s+\+directApiExport/);
  const list = read('client/components/lists/listHeader.jade');
  for (const [component, scope, syncClass, popup] of [
    ['sidebar/sidebar', 'Board', 'js-open-board-sync', 'boardSync'],
    ['lists/listHeader', 'List', 'js-list-sync', 'listSync'],
    ['swimlanes/swimlaneHeader', 'Swimlane', 'js-swimlane-sync-settings', 'scopedSyncSettings'],
    ['cards/cardDetails', 'Card', 'js-card-sync-settings', 'scopedSyncSettings'],
  ]) {
    const base = 'client/components/' + component;
    const jade = read(base + '.jade');
    const js = read(base + '.js');
    assert.ok(jade.includes('a.' + syncClass));
    const at = js.indexOf('click .' + syncClass);
    assert.ok(at >= 0 && js.slice(at, at + 160).includes("Popup.open('" + popup + "'"));
    const form = popup === 'scopedSyncSettings' ? list : jade;
    const settings = form.split('template(name="' + popup + 'Popup")')[1].split('\ntemplate(')[0];
    assert.match(settings, /type="password"/);
    const exportBody = (jade + '\n' + shared).split('template(name="export' + scope + 'Popup")')[1].split('\ntemplate(')[0];
    assert.ok(exportBody.includes('+exportScopeBody('));
    if (scope !== 'Board') assert.ok(exportBody.includes(scope.toLowerCase() + 'Id=_id'));
  }
});

test('scoped Planka people preview has no transfer to finish', async () => {
  const calls = [];
  const load = new Function('Meteor', 'startPlankaTransfer',
    section('function importJsonDocument(', '// POST the archive') + '\nreturn importJsonDocument;');
  const send = load({
    call(...args) {
      const done = args.pop();
      calls.push(args);
      done(null, []);
    },
  }, () => assert.fail('preview must not start a transfer'));
  await send({ scopedApiSource: 'planka' }, {}, null, { preview: true }, []);
  assert.equal(calls[0].length, 6);
});
