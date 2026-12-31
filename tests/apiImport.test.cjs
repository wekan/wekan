'use strict';

// Import from a service's API (decided 2026-10-14): the shared part - the
// catalog and its credential check, the server methods' gate, the request
// through the SSRF guard, the import page's form and the wiring of the six
// services. Each service's own client and parser are tested in
// tests/<key>ApiImport.test.cjs; releases/live-tests/<key>-import.mjs run them
// against the real services from build.sh / build.bat.
// Run: node tests/apiImport.test.cjs

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { API_IMPORT_SERVICES, DIRECT_API_EXPORT_SERVICES, MAX_FIELD_LENGTH, apiImportService, cleanApiImportCredentials } = require('../models/lib/apiImportServices.js');

const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const KEYS = ['confluence', 'tasksorgcaldav', 'youtrackapi', 'focalboardapi', 'zenkit', 'azuredevopsapi', 'planeapi', 'vikunjaapi', 'kanboard', 'deck', 'planka', 'mslistsapi', 'plannerapi', 'mstodo', 'onenote', 'teams', 'kanbanflow', 'teamworkapi', 'basecamp', 'googletasks', 'meistertaskapi', 'businessmapapi', 'fizzyapi', 'quireapi', 'googlekeep', 'ticktickapi', 'todoistapi', 'openproject', 'mondayapi', 'wrikeapi', 'redmineapi', 'asana', 'clickupapi', 'linearapi', 'jira', 'jirapostgres', 'notionapi', 'taiga'];
const PARSERS = { confluence: 'parseConfluenceApi', tasksorgcaldav: 'parseTasksOrgCalDav', youtrackapi: 'parseYouTrackApi', focalboardapi: 'parseFocalboardApi', zenkit: 'parseZenkit', azuredevopsapi: 'parseAzureDevOpsApi', planeapi: 'parsePlaneApi', vikunjaapi: 'parseVikunjaApi', kanboard: 'parseKanboard', deck: 'parseNextcloudDeck', planka: 'parsePlankaApi', mslistsapi: 'parseMsListsApi', plannerapi: 'parsePlannerApi', mstodo: 'parseMicrosoftTodoApi', onenote: 'parseOnenoteApi', teams: 'parseTeamsExport', kanbanflow: 'parseKanbanflowApi',
  teamworkapi: 'parseTeamworkApi', basecamp: 'parseBasecampApi', businessmapapi: 'parseBusinessmapApi', fizzyapi: 'parseFizzyApi', quireapi: 'parseQuireApi', meistertaskapi: 'parseMeisterTaskApi', googletasks: 'parseGoogleTasksApi', googlekeep: 'parseGoogleKeepApi', ticktickapi: 'parseTickTickApi', todoistapi: 'parseTodoistApi', openproject: 'parseOpenProject', mondayapi: 'parseMondayApi', wrikeapi: 'parseWrikeApi', jira: 'parseJira', jirapostgres: 'parseJira', redmineapi: 'parseRedmineApi', asana: 'parseAsana', clickupapi: 'parseClickUpApi', linearapi: 'parseLinearApi', taiga: 'parseTaiga', notionapi: 'parseNotionApi' };

(async () => {
  // The import page's services; trellolist is for List Sync only
  // (tests/apiSyncSources.test.cjs), refused by apiImportFetch.
  assert.deepEqual(API_IMPORT_SERVICES.filter(s => !s.syncOnly).map(s => s.key), KEYS);
  assert.deepEqual(API_IMPORT_SERVICES.filter(s => s.syncOnly).map(s => s.key), ['trellolist']);
  assert.deepEqual(DIRECT_API_EXPORT_SERVICES.map(service => service.key), ['confluence', 'tasksorgcaldav', 'mslistsapi', 'plannerapi', 'openproject', 'jira']);
  const serverSource = read('server/apiImport.js');
  const { BOARD_EXPORT_FIELD_KEYS } = await import('../models/lib/exportFields.js');
  for (const service of DIRECT_API_EXPORT_SERVICES) {
    assert.ok(service.fields.some(field => field.secret && field.required));
    assert.ok(service.directExport.fields.every(field => BOARD_EXPORT_FIELD_KEYS.includes(field)));
    for (const method of [service.directExport.listMethod, service.directExport.writeMethod]) {
      assert.ok(serverSource.includes(`async ${method}(`), method + ' is registered on the server');
    }
  }
  assert.match(read('server/apiImport.js'), /if \(!boardApiImportService\(service\)\) throw new Meteor\.Error\('api-import-unknown-service'\);/);
  // The credentials a call may carry.
  assert.deepEqual(cleanApiImportCredentials('planka', { url: ' https://planka.example.org/ ', username: ' me ', password: ' p w ' }),
    { url: 'https://planka.example.org', username: 'me', password: ' p w ' }, 'a secret is kept exactly, the rest trimmed');
  assert.deepEqual(cleanApiImportCredentials('basecamp', { account: '123', token: 't' }), { account: '123', token: 't' });
  // Negative: an unknown service or field, a missing one, a non-string, too long, a bad address.
  for (const [key, input, why] of [
    ['trello', { token: 't' }, /Unknown import service/],
    ['mstodo', null, /required/],
    ['mstodo', ['t'], /required/],
    ['mstodo', {}, /token is required/],
    ['mstodo', { token: 't', url: 'https://x' }, /Unexpected credential field url/],
    ['mstodo', { token: 42 }, /not valid/],
    ['mstodo', { token: 'x'.repeat(MAX_FIELD_LENGTH + 1) }, /not valid/],
    ['planka', { url: 'file:///etc/passwd', username: 'u', password: 'p' }, /url is not valid/],
    ['planka', { url: 'https://user:pw@planka.example.org', username: 'u', password: 'p' }, /url is not valid/],
    ['planka', { url: 'not a url', username: 'u', password: 'p' }, /url is not valid/],
  ]) assert.throws(() => cleanApiImportCredentials(key, input), why, `${key} ${JSON.stringify(input)}`);
  assert.equal(apiImportService('nope'), null);
  assert.equal(apiImportService('jirapostgres').adminOnly, true);
  assert.equal(apiImportService('jirapostgres').importSource, 'jira');
  assert.deepEqual(cleanApiImportCredentials('jirapostgres', {}), {});
  console.log('  ok - the catalog and its credential check');

  // The server: login, the import switch, no Sandstorm, rate limited, nothing stored.
  const server = read('server/apiImport.js');
  assert.match(server, /if \(!userId\) throw new Meteor\.Error\('error-notAuthorized'\);/);
  assert.match(server, /await assertImportEnabled\(\);/, 'the Admin Panel switch that disables import also disables this');
  assert.match(server, /Meteor\.settings\?\.public\?\.sandstorm\) throw/);
  assert.match(server, /cleanApiImportCredentials\(service, credentials\)/);
  assert.match(server, /if \(serviceInfo\.adminOnly\)/, 'the PostgreSQL import is site-admin-only');
  assert.match(server, /DDPRateLimiter\.addRule\(\{ type: 'method', name: name => \['apiImportList', 'apiImportFetch'\]\.includes\(name\)/);
  for (const key of KEYS) assert.match(server, new RegExp(`import \\* as ${key} from '/models/lib/apiImport/${key}';`));
  // Negative: credentials never written anywhere or logged.
  assert.doesNotMatch(server, /insertAsync|updateAsync|upsertAsync|console\.(log|warn|error)/);
  assert.match(read('server/imports.js'), /^import '\/server\/apiImport';$/m);
  const request = read('server/lib/apiImportRequest.js');
  assert.match(request, /fetchSafe\(url, \{/);
  assert.match(request, /maxRedirects: 0, maxResponseBytes: MAX_RESPONSE_BYTES/);
  assert.match(request, /redirect: inspectRedirect \? 'manual' : 'error'/,
    'an allowed private host may return a binary redirect for inspection only');
  assert.match(request, /API_IMPORT_ALLOWED_PRIVATE_HOSTS/);
  // Negative: an error says only the origin and the status, never the answer.
  // A successful answer may be text (2026-11-21: a OneNote page's HTML, asked
  // for with Accept: text/html), read only after the non-2xx answer has been
  // turned into an error that holds no body.
  const okAt = request.indexOf('if (!response.ok) {');
  assert.ok(okAt > 0);
  assert.doesNotMatch(request.slice(0, request.indexOf('if (response.status === 204)')), /response\.text\(\)/);
  assert.match(request.slice(okAt, okAt + 200), /new Error\(`\$\{origin\} answered HTTP \$\{response\.status\}`\)/);
  assert.match(request, /if \(\/\^text\\\/\/i\.test\(accept\)\) \{\s*try \{ return await response\.text\(\); \}/);
  const upload = Buffer.from([0x00, 0x80, 0xff]);
  const requests = [];
  const context = require('node:vm').createContext({
    Buffer, URL, URLSearchParams, process: { env: {} },
    fetchSafe: async (url, options) => {
      requests.push({ url, options });
      return { ok: true, status: 200, json: async () => ({ id: 1 }) };
    },
  });
  require('node:vm').runInContext(request.replace(/^import .*$/gm, '').replace(/^export default .*$/gm, '').replace(/^export /gm, ''), context);
  const target = 'https://work.example.test/api/v3/work_packages/1/attachments';
  await context.apiImportRequest(target, { method: 'POST', body: upload, multipartBoundary: 'wekan-fixture' });
  assert.equal(requests[0].url, target);
  assert.equal(requests[0].options.body, upload);
  assert.equal(requests[0].options.headers['Content-Type'], 'multipart/form-data; boundary=wekan-fixture');
  assert.equal(requests[0].options.headers['Content-Length'], '3');
  assert.equal(requests[0].options.maxRedirects, 0);
  await assert.rejects(context.apiImportRequest(target, { method: 'POST', body: 'not bytes', multipartBoundary: 'wekan-fixture' }),
    /Invalid multipart API request/);
  assert.equal(requests.length, 1);
  context.fetchSafe = async () => ({ ok: false, status: 429, headers: new Headers({ 'Retry-After': '4' }) });
  await assert.rejects(context.apiImportRequest(target), error => error.status === 429 && error.retryAfterMs === 4000);
  console.log('  ok - the server methods: gated, rate limited, through the SSRF guard');

  // The wiring of every service.
  const { importSource, isApiImport } = await import('../models/lib/importSources.js');
  const shape = read('models/lib/importSourceShape.js');
  const parsers = read('models/lib/externalParsers.js');
  const importJs = read('models/import.js');
  const en = JSON.parse(read('imports/i18n/data/en.i18n.json'));
  assert.equal(isApiImport('trellolist'), false, 'Trello list lookup is for Sync only');
  assert.equal(isApiImport('redmine'), false, 'the CSV source has its own key');
  for (const key of KEYS) {
    assert.ok(importSource(key), `${key} is available from Add Board`);
    assert.equal(isApiImport(key), true, key);
    assert.match(shape, new RegExp(`case '${key}'`), key);
    assert.match(parsers, new RegExp(`  ${key}: ${PARSERS[key]},`), key);
    if (!['openproject', 'asana', 'deck', 'zenkit', 'youtrackapi', 'focalboardapi', 'tasksorgcaldav'].includes(key)) assert.match(importJs, new RegExp(`      case '${key}':`), key);
    assert.ok(fs.existsSync(path.join(ROOT, `models/lib/apiImport/${key}.js`)), `${key} client`);
    const testPrefix = { azuredevopsapi: 'azureDevOps', planeapi: 'plane', mondayapi: 'monday', wrikeapi: 'wrike', teamworkapi: 'teamwork', fizzyapi: 'fizzy', quireapi: 'quire', meistertaskapi: 'meistertask', businessmapapi: 'businessmap', plannerapi: 'planner', ticktickapi: 'ticktick', jirapostgres: 'jiraPostgres' }[key] || key;
    const testFile = ['deck', 'kanboard'].includes(key) ? 'apiSyncSources.test.cjs'
      : { tasksorgcaldav: 'apiSyncSources.test.cjs', youtrackapi: 'youTrackApiImport.test.cjs', zenkit: 'zenkitImport.test.cjs', focalboardapi: 'focalboard.test.cjs' }[key] || testPrefix + 'ApiImport.test.cjs';
    assert.ok(fs.existsSync(path.join(ROOT, 'tests', testFile)), key + ' test');
    if (['confluence', 'tasksorgcaldav', 'youtrackapi', 'focalboardapi', 'azuredevopsapi', 'planeapi', 'vikunjaapi', 'teamworkapi', 'todoistapi', 'redmineapi', 'clickupapi', 'linearapi', 'taiga', 'notionapi', 'mondayapi', 'wrikeapi', 'fizzyapi', 'quireapi', 'meistertaskapi', 'businessmapapi', 'plannerapi', 'ticktickapi', 'mslistsapi'].includes(key)) {
      const { instructionKey } = await import('../models/lib/importSources.js');
      assert.equal(instructionKey(key), 'api-import-desc');
    } else if (!['openproject', 'jira', 'jirapostgres', 'asana', 'deck', 'kanboard', 'zenkit'].includes(key)) {
      assert.ok(fs.existsSync(path.join(ROOT, `releases/live-tests/${key}-import.mjs`)), `${key} live test`);
      assert.equal(typeof en[`import-board-instruction-${key}`], 'string', `${key} instruction`);
    }
  }
  assert.match(importJs, /creator = new KanboardCreator\(data, importSource\);/);
  // The page: the form, and secrets cleared once used.
  const page = read('client/components/import/import.js');
  assert.match(read('client/components/import/import.jade'), /if apiImport\s*\n\s*\+apiImportFetch\(service=apiImport\)/);
  assert.match(read('client/components/import/import.jade'), /js-api-import-notice/);
  assert.match(page, /tpl\.\$\('\.js-api-import-field\[type="password"\]'\)\.val\(''\);/);
  assert.match(read('client/components/import/import.jade'), /type="password" autocomplete="off"/);
  for (const key of ['api-import-desc', 'api-import-list', 'api-import-fetch', 'api-import-fetched', 'api-import-failed', 'api-import-token']) {
    assert.equal(typeof en[key], 'string', key);
  }
  console.log('  ok - services wired: source, shape, parser, import, client, test, live test, instruction');

  // A shape the fetch does not return is refused before any parser runs.
  const { validateImportSourceShape } = await import('../models/lib/importSourceShape.js');
  validateImportSourceShape('planka', { planka: { item: { id: '1' }, included: {} } });
  validateImportSourceShape('mstodo', { lists: [] });
  validateImportSourceShape('kanbanflow', { board: {}, tasks: [] });
  validateImportSourceShape('basecamp', { project: {}, cardTables: [] });
  validateImportSourceShape('googlekeep', { notes: [] });
  validateImportSourceShape('ticktickapi', { project: { id: 'list-1', name: 'Planning' }, tasks: [] });
  for (const [key, value] of [['planka', {}], ['mstodo', { value: [] }], ['kanbanflow', { tasks: [] }], ['basecamp', { project: {} }],
    ['googletasks', []], ['googlekeep', { items: [] }], ['ticktickapi', { tasks: [] }]]) {
    assert.throws(() => validateImportSourceShape(key, value), /Invalid/, key);
  }
  console.log('  ok - the import refuses a shape no fetch returns');

  console.log('\napiImport: all tests passed');
})().catch(error => { console.error(error); process.exit(1); });

require('node:test').test('scoped API import uses the selected provider and rejects mismatched documents', async () => {
  const { scopedExternalDocument } = await import('../models/lib/scopedExternalImport.js');
  const payloads = {
    kanboard: { columns: [{ id: 1, title: 'Doing' }], tasks: [{ id: 10, title: 'Issue', column_id: 1 }] },
    vikunjaapi: { vikunjaApi: true, project: { id: 1, title: 'Board' }, tasks: [{ id: 2, title: 'Issue' }] },
    deck: { title: 'Board', stacks: [{ title: 'Doing', cards: [{ id: 1, title: 'Issue' }] }] },
    redmineapi: { project: { name: 'Project' }, issues: [{ id: 1, subject: 'Issue' }] },
    linearapi: { team: { name: 'Team' }, issues: [{ id: '1', title: 'Issue' }] },
    clickupapi: { list: { name: 'List' }, tasks: [{ id: '1', name: 'Issue' }] },
    planka: { planka: { item: { id: 'B', name: 'Board' }, included: { lists: [{ id: 'L', name: 'Doing' }],
      cards: [{ id: 'C', listId: 'L', name: 'Issue' }] } } },
    kanbanflow: { board: { columns: [{ uniqueId: 'L', name: 'Doing' }] }, tasks: [{ _id: 'C', columnId: 'L', name: 'Issue' }] },
    basecamp: { basecamp: true, project: { name: 'Project' }, todolists: [{ title: 'Doing', todos: [{ id: 3, title: 'Issue' }] }] },
    onenote: { onenote: true, notebooks: [{ displayName: 'Notebook', sections: [
      { displayName: 'Section', pages: [{ id: 'p1', title: 'Issue', content: '<p>Note</p>' }] },
    ] }] },
    teams: { teams: true, chats: [{ id: 'c1', topic: 'Issue', messages: [] }] },
  };
  const convert = (scopedApiSource, scopedApiDocument) => scopedExternalDocument({ scopedApiSource, scopedApiDocument });
  for (const [service, payload] of Object.entries(payloads)) {
    const result = convert(service, payload);
    assert.equal(result.externalSource, service);
    assert.equal(result.cards[0].title, 'Issue');
  }
  assert.throws(() => convert('redmineapi', payloads.linearapi), /Invalid redmineapi import document shape/);
  assert.throws(() => convert('redmineapi', { ...payloads.redmineapi, issues: [] }), /API import contains no cards/);
  assert.throws(() => convert('trellolist', { trello: true, cards: [] }), /Unsupported scoped API import/);
});

require('node:test').test('scoped Microsoft To Do keeps reminders and Todoist accepts a complete export without warnings', async () => {
  const { scopedExternalDocument } = await import('../models/lib/scopedExternalImport.js');
  const reminder = scopedExternalDocument({ scopedApiSource: 'mstodo', scopedApiDocument: { mstodo: true, lists: [
    { id: 'list', displayName: 'Tasks', tasks: [{ id: 'a', title: 'Remind me', isReminderOn: true,
      reminderDateTime: { dateTime: '2026-10-04T08:30:00', timeZone: 'UTC' },
      recurrence: { pattern: { type: 'daily', interval: 1 } } }] },
  ] } });
  assert.equal(reminder.cards[0].reminderAt.toISOString(), '2026-10-04T08:30:00.000Z');
  assert.equal(reminder.cards[0].recurrenceInterval, 'daily');
  const todoist = scopedExternalDocument({ scopedApiSource: 'todoistapi', scopedApiDocument: {
    project: { name: 'Project' }, sections: [], tasks: [
      { id: 'a', content: 'Parent' }, { id: 'b', content: 'Child', parent_id: 'a' },
    ],
  } });
  assert.equal(todoist.cards[1].parentId, todoist.cards[0]._id);
  assert.deepEqual(todoist.importWarnings, []);
  assert.deepEqual(todoist.importUnsupported, []);
  const google = scopedExternalDocument({ scopedApiSource: 'googletasks', scopedApiDocument: {
    googletasks: true, lists: [{ id: 'list', title: 'Tasks', tasks: [
      { id: 'a', title: 'Parent' }, { id: 'b', title: 'Child', parent: 'a' },
    ] }],
  } });
  assert.equal(google.cards[1].parentId, google.cards[0]._id);
});
