'use strict';

// OpenProject as a List Sync source (2026-11-28), and Jira's Data Center
// personal access token in Sync too:
//   * parseOpenProject gives each work package its id as `externalId`, so a
//     re-fetched work package updates the card it made instead of a new one;
//   * the fetcher reads every status and every page of
//     /api/v3/projects/<project>/work_packages with Basic apikey:KEY;
//   * the coverage report knows a work package's fields;
//   * Jira Sync sends a token with no username as Bearer, outside Cloud.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');

const root = path.join(__dirname, '..');

function harness(responses, extras = {}) {
  const calls = [];
  const context = { URL, Buffer, AbortController, setTimeout, clearTimeout, process: { env: {} },
    ...require('../models/lib/listSyncIssueDetails.js'),
    ...require('../models/lib/jiraVotes.js'),
    ...require('../models/lib/jiraDescriptionWriteBack.js'),
    verifyJiraDataCenterIssueSecurity: async (...args) =>
      (await import('../models/lib/jiraImportVisibility.js')).verifyJiraDataCenterIssueSecurity(...args),
    readJiraSyncWebLinks: async (...args) =>
      (await import('../models/lib/apiImport/jira.js')).readJiraSyncWebLinks(...args),
    ...require('../models/lib/openProjectDurations.js'),
    readOpenProjectProject: async (...args) =>
      (await import('../models/lib/apiImport/openproject.js')).readOpenProjectProject(...args),
    readOpenProjectLinkTitles: async (...args) =>
      (await import('../models/lib/apiImport/openproject.js')).readOpenProjectLinkTitles(...args),
    normalizeOpenProjectWorkPackagePaths: require('../models/lib/apiImport/openproject.js').normalizeOpenProjectWorkPackagePaths,
    openProjectApiPath: require('../models/lib/apiImport/openproject.js').openProjectApiPath,
    matchesOpenProjectSchema: require('../models/lib/apiImport/openproject.js').matchesOpenProjectSchema,
    readOpenProjectWorkPackageDetails: async (...args) =>
      (await import('../models/lib/apiImport/openproject.js')).readOpenProjectWorkPackageDetails(...args),
    readOpenProjectPlanning: async (...args) =>
      (await import('../models/lib/apiImport/openproject.js')).readOpenProjectPlanning(...args),
    ...require('../models/lib/openProjectVersions.js'), ...require('../models/lib/listSyncPlanning.js'), ...extras,
    fetchSafe: async (url, options) => {
      calls.push({ url, options });
      const response = responses.shift();
      if (!response) throw new Error('Unexpected request');
      return { ok: (response.status || 200) < 400, status: response.status || 200, headers: new Headers(response.headers || {}), json: async () => response.body };
    } };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(root, 'server/lib/listSyncFetch.js'), 'utf8')
    .replace(/^import .*$/gm, '').replace(/export /g, ''), context);
  return { context, calls };
}

test('Jira web link Sync distinguishes a complete empty list from unavailable records', async () => {
  const { parseJira } = await import('../models/lib/externalParsers.js');
  const row = key => ({ key, fields: { summary: key, security: null } });
  for (const [url, version] of [['https://example.atlassian.net', '3'], ['https://jira.example.test', '2']]) {
    const issues = ['PROJ-1', 'PROJ-2', 'PROJ-3', 'PROJ-4'].map(row);
    const page = version === '3' ? { issues, isLast: true } : { issues, total: 4, startAt: 0 };
    const { context, calls } = harness([{ body: page },
      { body: [{ object: { title: 'Build', url: 'https://ci.invalid/build' } }] },
      { body: [] }, { status: 403 }, { body: [{ object: { url: 'file:///etc/hosts' } }] },
    ]);
    const result = await context.fetchJiraIssues({ url, projectKey: 'PROJ', fields: ['jiraWebLinks'] }, { token: 'fixture' });
    assert.deepEqual(calls.slice(1).map(call => new URL(call.url).pathname),
      issues.map(issue => `/rest/api/${version}/issue/${issue.key}/remotelink`));
    const tasks = parseJira(result, { forSync: true }).tasks;
    assert.deepEqual(tasks.map(task => task.jiraRemoteLinks), [
      [{ title: 'Build', url: 'https://ci.invalid/build' }], [], undefined, undefined,
    ]);
  }
});

test('Jira Cloud and Data Center search request the creator when selected', async () => {
  for (const url of ['https://example.atlassian.net', 'https://jira.example.test']) {
    const cloud = new URL(url).hostname === 'example.atlassian.net';
    const page = cloud ? { isLast: true, issues: [] } : { startAt: 0, total: 0, issues: [] };
    const { context, calls } = harness([{ body: page }]);
    await context.fetchJiraIssues({ url, projectKey: 'DEMO', fields: ['jiraCreator'] },
      { token: 'fixture', username: 'name@example.test' });
    assert.ok(new URL(calls[0].url).searchParams.get('fields').split(',').includes('creator'));
  }
});

test('Jira Sync requires an explicitly unrestricted issue on every search page', async () => {
  for (const cloud of [true, false]) {
    const url = cloud ? 'https://example.atlassian.net' : 'https://jira.example.test';
    const source = { url, projectKey: 'DEMO', fields: ['title'] };
    for (const security of [undefined, false, '', { id: '1' }]) {
      const issue = { key: 'DEMO-1', fields: { summary: 'Task',
        ...(security !== undefined ? { security } : {}) } };
      const body = cloud ? { issues: [issue], isLast: true }
        : { issues: [issue], startAt: 0, total: 1 };
      const { context, calls } = harness([{ body }]);
      await assert.rejects(context.fetchJiraIssues(source, { token: 'fixture' }),
        /cannot preserve their visibility/);
      assert.equal(calls.length, 1);
      assert.ok(new URL(calls[0].url).searchParams.get('fields').split(',').includes('security'));
    }
    const issue = { key: 'DEMO-1', fields: { summary: 'Task', security: null } };
    const body = cloud ? { issues: [issue], isLast: true }
      : { issues: [issue], startAt: 0, total: 1 };
    const { context } = harness([{ body }]);
    assert.equal((await context.fetchJiraIssues(source, { token: 'fixture' })).issues[0].key, issue.key);
    const restricted = { key: 'DEMO-2', fields: { security: { id: '1' } } };
    const pages = cloud
      ? [{ issues: [issue], isLast: false, nextPageToken: 'next' }, { issues: [restricted], isLast: true }]
      : [{ issues: [issue], startAt: 0, total: 2 }, { issues: [restricted], startAt: 1, total: 2 }];
    const paged = harness(pages.map(page => ({ body: page })));
    await assert.rejects(paged.context.fetchJiraIssues(source, { token: 'fixture' }),
      /cannot preserve their visibility/);
    assert.equal(paged.calls.length, 2);
  }
});

test('Jira Data Center Sync verifies omitted security against an unchanged issue', async () => {
  const issue = { id: '17', key: 'DEMO-1', fields: {
    summary: 'Task', updated: '2026-12-19T10:00:00.000+0000',
  } };
  const source = { url: 'https://jira.example.test', projectKey: 'DEMO', fields: ['title'] };
  const page = { startAt: 0, total: 1, issues: [issue] };
  const success = harness([{ body: page }, { body: page }]);
  const result = await success.context.fetchJiraIssues(source, { token: 'fixture' });
  assert.equal(result.issues[0].fields.security, null);
  assert.match(new URL(success.calls[1].url).searchParams.get('jql'), /level IS EMPTY/);
  const changed = harness([{ body: page }, { body: { ...page,
    issues: [{ ...issue, fields: { ...issue.fields, updated: '2026-12-19T10:01:00.000+0000' } }] } }]);
  await assert.rejects(changed.context.fetchJiraIssues(source, { token: 'fixture' }), /cannot preserve their visibility/);
});

test('Jira workflow transitions require one available destination and a current issue and card', async () => {
  const { applyJiraStatusTransition } = await import('../models/lib/jiraStatusTransition.js');
  const source = { url: 'https://jira.example.test', projectKey: 'DEMO' };
  const credential = { token: 'test-token' };
  const issue = { id: '63', key: 'DEMO-1', fields: { project: { key: 'DEMO' }, status: { id: '1', name: 'Open' } } };
  const transition = { id: '22', to: { id: '2', name: 'Review' }, fields: {} };
  const choices = { body: { transitions: [transition] } };
  const saved = { ...issue, fields: { ...issue.fields, status: transition.to } };
  const current = async () => true;
  const make = responses => harness(responses, { applyJiraStatusTransition });
  for (const [url, version] of [[source.url, 2], ['https://jira-fixture.atlassian.net', 3]]) {
    const { context, calls } = make([choices, { body: issue }, { status: 204 }, { body: saved }]);
    assert.equal((await context.transitionJiraIssue({ ...source, url }, credential, issue, 'Review', current)).status, true);
    assert.deepEqual(calls.map(call => call.options.method || 'GET'), ['GET', 'GET', 'POST', 'GET']);
    assert.equal(new URL(calls[2].url).pathname, `/rest/api/${version}/issue/63/transitions`);
    assert.deepEqual(JSON.parse(calls[2].options.body), { transition: { id: '22' } });
  }
  const scoped = make([]);
  assert.equal((await scoped.context.transitionJiraIssue({ ...source, filterId: '51' }, credential, issue, 'Review', current)).status, false);
  assert.deepEqual(scoped.calls, []);

  for (const [responses, check] of [
    [[{ body: { transitions: [transition, { ...transition, id: '23' }] } }], current],
    [[{ body: { transitions: [{ ...transition, fields: { resolution: { required: true } } }] } }], current],
    [[choices, { body: saved }], current],
    [[choices, { body: issue }], async () => false],
  ]) {
    const { context, calls } = make(responses);
    assert.equal((await context.transitionJiraIssue(source, credential, issue, 'Review', check)).status, false);
    assert.ok(calls.every(call => !call.options.method || call.options.method === 'GET'));
  }
  const { context } = make([choices, { body: issue }, { status: 204 }, { body: issue }]);
  assert.deepEqual({ ...await context.transitionJiraIssue(source, credential, issue, 'Review', current) },
    { status: false, resolution: false });
  const unavailable = make([choices, { body: issue }, { status: 204 }, { status: 503 }]);
  await assert.rejects(unavailable.context.transitionJiraIssue(source, credential, issue, 'Review', current), /HTTP 503/);
  const resolving = { ...issue, fields: { ...issue.fields, resolution: null } };
  const fixed = { id: '18', name: 'Fixed' };
  const required = { body: { transitions: [{ ...transition, fields: {
    resolution: { required: true, operations: ['set'], allowedValues: [fixed] },
  } }] } };
  const stale = make([required, { body: { ...issue, fields: { ...issue.fields, resolution: fixed } } }]);
  assert.deepEqual({ ...await stale.context.transitionJiraIssue(source, credential, resolving, 'Review', current, 'Fixed') },
    { status: false, resolution: false });
  assert.ok(stale.calls.every(call => !call.options.method || call.options.method === 'GET'));
  const confirmed = make([required, { body: resolving }, { status: 204 }, { body: { ...saved, fields: { ...saved.fields, resolution: fixed } } }]);
  assert.deepEqual({ ...await confirmed.context.transitionJiraIssue(source, credential, resolving, 'Review', current, 'Fixed') },
    { status: true, resolution: true });
  assert.deepEqual(JSON.parse(confirmed.calls[2].options.body), { transition: { id: '22' }, fields: { resolution: { id: '18' } } });
  const changedType = make([choices, { body: { ...issue, fields: { ...issue.fields, issuetype: { id: '11' } } } }]);
  const typed = { ...issue, fields: { ...issue.fields, issuetype: { id: '10' } } };
  assert.equal((await changedType.context.transitionJiraIssue(source, credential, typed, 'Review', current, undefined, '10')).status, false);
  assert.ok(changedType.calls.every(call => !call.options.method || call.options.method === 'GET'));
  const migrated = { ...saved, fields: { ...saved.fields, issuetype: { id: '11' }, resolution: fixed } };
  const already = make([{ body: migrated }]);
  assert.deepEqual({ ...await already.context.transitionJiraIssue(source, credential, typed, 'Review', current, 'Fixed', '11') },
    { status: true, resolution: true });
  assert.equal(already.calls.length, 1);
  const unexpected = make([{ body: { ...migrated, fields: { ...migrated.fields, status: { id: '3', name: 'Unexpected' } } } }]);
  assert.equal((await unexpected.context.transitionJiraIssue(source, credential, typed, 'Review', current, 'Fixed', '11')).status, false);
  assert.equal(unexpected.calls.length, 1);
  const resolved = { ...issue, fields: { ...issue.fields, resolution: fixed } };
  for (const [operations, resolvedAfter, clears] of [
    [null, null, true],
    [null, undefined, false],
    [null, fixed, false],
    [['set'], null, true],
    [['set'], fixed, false],
    [['remove'], null, true],
  ]) {
    const metadata = operations ? { body: { transitions: [{ ...transition, fields: {
      resolution: { required: false, operations },
    } }] } } : choices;
    const reopened = make([metadata, { body: resolved }, { status: 204 }, { body: { ...saved,
      fields: { ...saved.fields, ...(resolvedAfter !== undefined ? { resolution: resolvedAfter } : {}) },
    } }]);
    const result = await reopened.context.transitionJiraIssue(source, credential, resolved, 'Review', current, null);
    assert.deepEqual({ ...result }, { status: true, resolution: clears });
    assert.deepEqual(JSON.parse(reopened.calls[2].options.body), { transition: { id: '22' },
      ...(operations?.includes('set') ? { fields: { resolution: null } } : {}) });
    assert.equal(new URL(reopened.calls[3].url).searchParams.get('fields'), 'status,project,resolution');
  }
});

test('Jira Data Center Sync recovers truncated history only when history is selected', async () => {
  const { readJiraDataCenterIssueHistories } = await import('../models/lib/apiImport/jira.js');
  const source = { url: 'https://jira.example.test', projectKey: 'DEMO' };
  const fields = { security: null, updated: '2028-04-13T00:00:00Z', project: { key: 'DEMO' } };
  const history = [{ id: '1' }, { id: '2' }];
  const issue = { id: '10', key: 'DEMO-1', fields, changelog: { startAt: 0, total: 2, histories: history.slice(0, 1) } };
  const page = { body: { startAt: 0, total: 1, issues: [issue] } };
  for (const [selected, detail, recovered] of [
    [['jiraHistory'], { body: { ...issue, changelog: { ...issue.changelog, histories: history } } }, true],
    [['jiraHistory'], { status: 403 }, false],
    [['title'], undefined, false],
  ]) {
    const { context, calls } = harness(detail ? [page, detail] : [page], { readJiraDataCenterIssueHistories });
    const data = await context.fetchJiraIssues({ ...source, fields: selected }, { token: 'fixture' });
    const query = new URL(calls[0].url).searchParams;
    if (detail) {
      assert.equal(query.get('expand'), 'changelog');
      assert.ok(query.get('fields').split(',').includes('updated'));
      assert.equal(new URL(calls[1].url).pathname, '/rest/api/2/issue/DEMO-1');
      assert.deepEqual(data.issues[0].changelog?.histories, recovered ? history : undefined);
      assert.equal(data.issues[0].jiraHistoryUnavailable, recovered ? undefined : true);
    } else {
      assert.equal(query.get('expand'), null);
      assert.equal(calls.length, 1);
    }
  }
});

test('Jira Cloud comment creation attaches a delivery marker before awaiting confirmation', async () => {
  const deliveryId = '12345678-1234-4123-8123-123456789012';
  const { context, calls } = harness([
    { body: { id: '63', key: 'DEMO-1', fields: { project: { key: 'DEMO' }, security: null } } },
    { body: { id: '203' } },
  ], { require: () => require('../models/lib/jiraCommentDelivery.js') });
  const id = await context.addJiraIssueComment({ url: 'https://demo.atlassian.net', projectKey: 'DEMO' },
    { username: 'fixture', token: 'fixture' }, { id: '63', key: 'DEMO-1' }, 'Example', async () => true, deliveryId);
  assert.equal(id, 'jira:203');
  assert.equal(new URL(calls[1].url).pathname, '/rest/api/3/issue/63/comment');
  assert.deepEqual(JSON.parse(calls[1].options.body), { body: 'Example',
    properties: [{ key: 'wekan.comment.delivery', value: { id: deliveryId } }] });
});

const wp = (id, subject) => ({ _type: 'WorkPackage', id, subject, description: { raw: `About ${subject}` },
  _links: { status: { title: 'In progress' } } });
const config = { url: 'https://openproject.example/', projectKey: 'demo-project' };

test('OpenProject confirms a new comment only for the requested work package', async () => {
  const { confirmsOpenProjectComment } = await import('../models/lib/apiImport/openproject.js');
  const source = { ...config, url: new URL('/tracker', config.url).href };
  const item = { id: 41, _links: { project: { href: '/api/v3/projects/7' } } };
  const send = (href, project = '/tracker/api/v3/projects/7') => {
    const { context, calls } = harness([
      { body: { ...item, _links: { project: { href: project } } } },
      { body: { id: 53, comment: { raw: 'Example' }, _links: { workPackage: { href } } } },
    ], { confirmsOpenProjectComment });
    const result = context.addOpenProjectComment(source, { token: 'fixture' }, item, 'Example', async () => true);
    return { result, calls };
  };
  const { result, calls } = send('https://openproject.example/tracker/api/v3/work_packages/41/');
  assert.equal(await result, '53');
  assert.equal(new URL(calls[1].url).pathname, '/tracker/api/v3/work_packages/41/activities');
  assert.deepEqual(JSON.parse(calls[1].options.body), { comment: { raw: 'Example' } });
  const absolute = send('/api/v3/work_packages/41', 'https://openproject.example/tracker/api/v3/workspaces/7/');
  assert.equal(await absolute.result, '53');
  const foreign = send('/api/v3/work_packages/41', 'https://other.example/tracker/api/v3/projects/7');
  assert.equal(await foreign.result, null);
  assert.equal(foreign.calls.length, 1);
  for (const href of ['https://other.example/tracker/api/v3/work_packages/41', '/other/api/v3/work_packages/41',
    '/api/v3/work_packages/141', '/api/v3/work_packages/41/activities', 41]) {
    await assert.rejects(send(href).result, /did not confirm the comment/);
  }
});

test('OpenProject: every page and status, with the API key as Basic apikey', async () => {
  const { context, calls } = harness([
    { body: { _type: 'WorkPackageCollection', total: 3, count: 2, pageSize: 100, offset: 1, _embedded: { elements: [wp(1, 'One'), wp(2, 'Two')] } } },
    { body: { _type: 'WorkPackageCollection', total: 3, count: 1, pageSize: 100, offset: 2, _embedded: { elements: [wp(3, 'Three')] } } },
  ]);
  const result = await context.fetchOpenProjectWorkPackages(config, { token: 'KEY' });
  assert.deepEqual(Array.from(result._embedded.elements, e => e.id), [1, 2, 3]);
  assert.equal(result.total, 3);
  const first = new URL(calls[0].url);
  assert.equal(first.origin + first.pathname, 'https://openproject.example/api/v3/projects/demo-project/work_packages');
  assert.equal(first.searchParams.get('filters'), '[]', 'closed work packages too');
  assert.equal(first.searchParams.get('offset'), '1');
  assert.equal(new URL(calls[1].url).searchParams.get('offset'), '2');
  assert.equal(calls[0].options.headers.Authorization, `Basic ${Buffer.from('apikey:KEY').toString('base64')}`);
  assert.equal(calls[0].options.maxRedirects, 0, 'through the SSRF guard, no redirect');
  assert.match(fs.readFileSync(path.join(root, 'server/lib/listSyncFetch.js'), 'utf8'),
    /LIST_SYNC_FETCHERS = \{[\s\S]*?\n  openproject: fetchOpenProjectWorkPackages,/, 'the sync job finds the fetcher');
});

test('OpenProject List Sync reads workspace pages when the project collection is retired', async () => {
  const { context, calls } = harness([
    { status: 410 },
    { status: 410 },
    { body: { _type: 'Project', id: 7, identifier: 'demo-project' } },
    { body: { total: 2, _embedded: { elements: [wp(1, 'One')] } } },
    { body: { total: 2, _embedded: { elements: [wp(2, 'Two')] } } },
  ]);
  const raw = await context.fetchOpenProjectWorkPackages(config, { token: 'KEY' });
  assert.deepEqual(Array.from(raw._embedded.elements, row => row.id), [1, 2]);
  assert.deepEqual(calls.map(call => new URL(call.url).pathname), [
    '/api/v3/projects/demo-project/work_packages', '/api/v3/projects/demo-project', '/api/v3/workspaces/demo-project',
    '/api/v3/workspaces/7/work_packages', '/api/v3/workspaces/7/work_packages',
  ]);
});

test('OpenProject List Sync resolves untitled label collections by resource ID', async () => {
  const label = '/api/v3/labels/3';
  const category = '/api/v3/categories/4';
  const priority = '/api/v3/priorities/5';
  const version = '/api/v3/versions/6';
  const task = { ...wp(1, 'One'), _links: { labels: [{ href: label }], categories: [{ href: category }],
    priority: { href: priority }, observedInVersions: [{ href: version }] } };
  const other = { ...wp(2, 'Two'), _links: { labels: [{ href: label }], categories: [{ href: 'https://other.example/categories/4' }],
    observedInVersions: [{ href: '/api/v3/versions/7' }], targetVersions: [{ href: '/api/v3/versions/7' }] },
  _embedded: { observedInVersions: { elements: [{ id: 7, name: 'Embedded release' }] } } };
  const { context, calls } = harness([
    { body: { total: 2, _embedded: { elements: [task, other] } } },
    { body: { _type: 'Label', id: 3, name: 'Urgent', _links: { self: { href: label } } } },
    { status: 403 },
    { body: { _type: 'Version', id: 6, name: 'Previous release', _links: { self: { href: version } } } },
    { body: { _type: 'Priority', id: 5, name: 'High', _links: { self: { href: priority } } } },
  ]);
  const raw = await context.fetchOpenProjectWorkPackages({ ...config, fields: ['labels'] }, { token: 'KEY' });
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const { selectedIssueLabelNames } = require('../models/lib/listSyncIssueDetails.js');
  const previous = ['OpenProject category: Existing'];
  const [first, second] = parseOpenProject(raw).tasks;
  assert.deepEqual(selectedIssueLabelNames(first, 'openproject', previous),
    ['observed-in:Previous release', 'priority:High', 'OpenProject label: Urgent', ...previous]);
  assert.deepEqual(selectedIssueLabelNames(second, 'openproject', previous),
    ['version:Embedded release', 'observed-in:Embedded release', 'OpenProject label: Urgent', ...previous]);
  assert.deepEqual(calls.slice(1).map(call => new URL(call.url).pathname), [label, category, version, priority]);
});

test('OpenProject Labels sync resolves target versions and preserves assignments on incomplete lookups', async () => {
  const task = (id, links) => ({ ...wp(id, 'Task'), _links: links });
  const version = '/api/v3/versions/8';
  const unavailable = '/api/v3/versions/9';
  const { context, calls } = harness([
    { body: { total: 4, _embedded: { elements: [
      task(1, { targetVersions: [{ href: version }] }),
      task(2, { targetVersions: [{ href: version }, { href: unavailable }], labels: [] }),
      task(3, { targetVersions: [], version: { href: version } }),
      task(4, { version: { href: version } }),
    ] } } },
    { body: { id: 8, name: 'Next release' } },
    { status: 403 },
  ]);
  const raw = await context.fetchOpenProjectWorkPackages({ ...config, fields: ['labels'] }, { token: 'KEY' });
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const { selectedIssueLabelNames } = require('../models/lib/listSyncIssueDetails.js');
  const labels = Array.from(parseOpenProject(raw).tasks, row => selectedIssueLabelNames(row, 'openproject', ['version:Previous']));
  assert.deepEqual(labels, [['version:Next release'], ['version:Next release', 'version:Previous'], [], ['version:Next release']]);
  assert.deepEqual(calls.slice(1).map(call => new URL(call.url).pathname), [version, unavailable]);
});

test('OpenProject List Sync reads untitled budget, phase and phase definition mappings by resource ID', async () => {
  const { openProjectTextValue } = require('../models/lib/openProjectDurations.js');
  const budget = '/api/v3/budgets/12';
  const phase = '/api/v3/project_phases/13';
  const definition = '/api/v3/project_phase_definitions/14';
  const item = { ...wp(1, 'One'), _links: {
    budget: { href: budget }, projectPhase: { href: phase }, projectPhaseDefinition: { href: definition },
  } };
  const { context } = harness([
    { body: { total: 1, _embedded: { elements: [item] } } },
    { body: { _type: 'Budget', id: 12, subject: 'Operating budget', _links: { self: { href: budget } } } },
    { body: { _type: 'ProjectPhase', id: 13, name: 'Delivery', _links: { self: { href: phase } } } },
    { body: { _type: 'ProjectPhaseDefinition', id: 14, name: 'Standard delivery', _links: { self: { href: definition } } } },
  ]);
  const raw = await context.fetchOpenProjectWorkPackages({ ...config, fields: ['budget', 'projectPhase', 'projectPhaseDefinition'] }, { token: 'KEY' });
  const [workPackage] = raw._embedded.elements;
  assert.equal(openProjectTextValue(workPackage, 'budget'), 'Operating budget');
  assert.equal(openProjectTextValue(workPackage, 'projectPhase'), 'Delivery');
  assert.equal(openProjectTextValue(workPackage, 'projectPhaseDefinition'), 'Standard delivery');
});

test('OpenProject List Sync maps budget and phase paths without fetching display names', async () => {
  const { OPENPROJECT_TEXT_FIELDS } = require('../models/lib/openProjectDurations.js');
  const { syncTimeMappings, addSyncTimeEstimates } = require('../models/lib/listSyncTimeEstimates.js');
  const budget = '/api/v3/budgets/12';
  const phase = '/api/v3/project_phases/13';
  const definition = '/api/v3/project_phase_definitions/14';
  const rows = [
    { ...wp(1, 'Assigned'), _links: { budget: { href: budget }, projectPhase: { href: phase }, projectPhaseDefinition: { href: definition } } },
    { ...wp(2, 'Cleared'), _links: { budget: { href: null }, projectPhase: { href: null }, projectPhaseDefinition: null } },
    { ...wp(3, 'Unavailable'), _links: { budget: { href: 'https://other.invalid/api/v3/budgets/12' } } },
  ];
  const fields = ['budgetReference', 'projectPhaseReference', 'projectPhaseDefinitionReference'];
  const source = { ...config, type: 'openproject', fields };
  const definitions = fields.map(field => ({ _id: field, name: OPENPROJECT_TEXT_FIELDS[field].name, type: 'text' }));
  const { context, calls } = harness([{ body: { total: rows.length, _embedded: { elements: rows } } }]);
  const raw = await context.fetchOpenProjectWorkPackages(source, { token: 'KEY' });
  assert.equal(calls.length, 1);
  const tasks = addSyncTimeEstimates(rows.map(row => ({ externalId: String(row.id) })), raw, syncTimeMappings(source, definitions));
  assert.deepEqual(tasks.map(task => fields.map(field => task[field])),
    [[budget, phase, definition], [null, null, null], [undefined, undefined, undefined]]);
});

test('OpenProject List Sync maps portable type, status and priority paths', async () => {
  const { OPENPROJECT_TEXT_FIELDS } = require('../models/lib/openProjectDurations.js');
  const { syncTimeMappings, addSyncTimeEstimates } = require('../models/lib/listSyncTimeEstimates.js');
  const fields = ['typeReference', 'statusReference', 'priorityReference'];
  const source = { ...config, type: 'openproject', fields };
  const definitions = fields.map(field => ({ _id: field, name: OPENPROJECT_TEXT_FIELDS[field].name, type: 'text' }));
  const rows = [
    { ...wp(1, 'Valid'), _links: { type: { href: '/api/v3/types/2' },
      status: { href: '/api/v3/statuses/3' }, priority: { href: '/api/v3/priorities/4' } } },
    { ...wp(2, 'Invalid'), _links: { type: { href: '/api/v3/statuses/2' },
      status: { href: 'https://other.invalid/api/v3/statuses/3' } } },
  ];
  const { context, calls } = harness([{ body: { total: rows.length, _embedded: { elements: rows } } }]);
  const raw = await context.fetchOpenProjectWorkPackages(source, { token: 'KEY' });
  assert.equal(calls.length, 1);
  const tasks = addSyncTimeEstimates(rows.map(row => ({ externalId: String(row.id) })), raw, syncTimeMappings(source, definitions));
  assert.deepEqual(tasks.map(task => fields.map(field => task[field])),
    [['/api/v3/types/2', '/api/v3/statuses/3', '/api/v3/priorities/4'], [undefined, undefined, undefined]]);
});

test('OpenProject List Sync resolves singleton category selections without reading multi-category assignments', async () => {
  const { openProjectTextValue } = require('../models/lib/openProjectDurations.js');
  const href = '/api/v3/categories/12';
  const single = { ...wp(1, 'Single'), _links: { categories: [{ href }] } };
  const multiple = { ...wp(2, 'Multiple'), _links: { categories: [{ href }, { href: '/api/v3/categories/13' }] } };
  const { context, calls } = harness([
    { body: { total: 2, _embedded: { elements: [single, multiple] } } },
    { body: { _type: 'Category', id: 12, name: 'Operations', _links: { self: { href } } } },
  ]);
  const raw = await context.fetchOpenProjectWorkPackages({ ...config, fields: ['category', 'categoryReferences'] }, { token: 'KEY' });
  assert.equal(openProjectTextValue(raw._embedded.elements[0], 'category', { allowSingleCategoryCollection: true }), 'Operations');
  assert.equal(openProjectTextValue(raw._embedded.elements[1], 'category', { allowSingleCategoryCollection: true }), undefined);
  const { syncTimeMappings, addSyncTimeEstimates } = require('../models/lib/listSyncTimeEstimates.js');
  const mappings = syncTimeMappings({ type: 'openproject', fields: ['categoryReferences'] },
    [{ _id: 'categories', type: 'text', name: 'OpenProject source categories' }]);
  const tasks = addSyncTimeEstimates([{ externalId: '1' }, { externalId: '2' }], raw, mappings);
  assert.deepEqual(JSON.parse(tasks[1].categoryReferences), multiple._links.categories);
  assert.deepEqual(calls.slice(1).map(call => new URL(call.url).pathname), [href]);
});

test('OpenProject List Sync resolves a selected workspace name only from the matching resource', async () => {
  const { openProjectTextValue } = require('../models/lib/openProjectDurations.js');
  const hrefs = ['/api/v3/workspaces/7', '/api/v3/workspaces/8', '/api/v3/programs/9', '/api/v3/portfolios/10'];
  const items = hrefs.map((href, index) => ({
    ...wp(index + 7, 'Task'), _links: { project: { href } },
  }));
  const { context } = harness([
    { body: { total: items.length, _embedded: { elements: items } } },
    { body: { _type: 'Project', id: 7, name: 'Delivery', _links: { self: { href: hrefs[0] } } } },
    { body: { _type: 'Project', id: 8, name: 'Wrong workspace', _links: { self: { href: '/api/v3/workspaces/9' } } } },
    { body: { _type: 'Program', id: 9, name: 'Research', _links: { self: { href: '/api/v3/workspaces/9' } } } },
    { body: { _type: 'Portfolio', id: 10, name: 'Roadmap', _links: { self: { href: hrefs[3] } } } },
  ]);
  const raw = await context.fetchOpenProjectWorkPackages({ ...config, fields: ['project'] }, { token: 'KEY' });
  assert.deepEqual(Array.from(raw._embedded.elements, row => openProjectTextValue(row, 'project')),
    ['Delivery', undefined, 'Research', 'Roadmap']);
});

test('OpenProject List Sync maps source paths from the work package without requesting them', async () => {
  const { OPENPROJECT_TEXT_FIELDS } = require('../models/lib/openProjectDurations.js');
  const { syncTimeMappings, addSyncTimeEstimates } = require('../models/lib/listSyncTimeEstimates.js');
  const fields = ['relationsReference', 'activitiesReference', 'watchersReference', 'timeEntriesReference',
    'attachmentsReference', 'availableWatchersReference', 'availableRelationCandidatesReference', 'costsByTypeReference'];
  const links = {
    relations: { href: '/api/v3/work_packages/7/relations' },
    activities: { href: '/api/v3/work_packages/7/activities' },
    watchers: { href: '/api/v3/work_packages/7/watchers' },
    timeEntries: { href: '/work_packages/7/time_entries' },
    attachments: { href: '/api/v3/work_packages/7/attachments' },
    availableWatchers: { href: '/api/v3/work_packages/7/available_watchers' },
    availableRelationCandidates: { href: '/api/v3/work_packages/7/available_relation_candidates' },
    costsByType: { href: '/api/v3/work_packages/7/summarized_costs_by_type' },
  };
  const items = [7, 8, 9].map(id => ({
    ...wp(id, 'Task'), _links: id === 9 ? {} : {
      ...links, costsByType: { href: '/op' + links.costsByType.href },
    },
  }));
  const { context, calls } = harness([{ body: { total: 3, _embedded: { elements: items } } }]);
  const source = { ...config, url: config.url + 'op', type: 'openproject', fields };
  const definitions = fields.map(field => ({ _id: field, name: OPENPROJECT_TEXT_FIELDS[field].name, type: 'text' }));
  const mappings = syncTimeMappings(source, definitions);
  assert.deepEqual(Object.keys(mappings), fields);
  const raw = await context.fetchOpenProjectWorkPackages(source, { token: 'KEY' });
  assert.equal(calls.length, 1);
  const tasks = addSyncTimeEstimates(items.map(item => ({ externalId: String(item.id) })), raw, mappings);
  for (const [field, link] of Object.entries(links)) {
    assert.deepEqual(tasks.map(task => task[field + 'Reference']),
      [link.href, undefined, undefined]);
  }
});

test('negative: OpenProject pagination that is malformed, shrinking, changing or unbounded aborts', async () => {
  const cases = [
    [{ body: { total: 2, _embedded: {} } }],
    [{ body: { total: 2, _embedded: { elements: [wp(1, 'a')] } } }, { body: { total: 2, _embedded: { elements: [] } } }],
    [{ body: { total: 2, _embedded: { elements: [wp(1, 'a')] } } }, { body: { total: 3, _embedded: { elements: [wp(2, 'b')] } } }],
    [{ body: { total: 1, _embedded: { elements: [wp(1, 'a'), wp(2, 'b')] } } }],
    [{ body: { total: 100001, _embedded: { elements: [] } } }],
  ];
  for (const responses of cases) {
    const { context } = harness(responses);
    await assert.rejects(context.fetchOpenProjectWorkPackages(config, { token: 'KEY' }));
  }
  const empty = harness([{ body: { total: 0, _embedded: { elements: [] } } }]);
  assert.equal((await empty.context.fetchOpenProjectWorkPackages(config, { token: 'KEY' }))._embedded.elements.length, 0);
  // A project identifier cannot add a path or a query.
  for (const projectKey of ['../admin', 'a/b', 'a?x=1', '', 'a b']) {
    const { context, calls } = harness([]);
    await assert.rejects(context.fetchOpenProjectWorkPackages({ ...config, projectKey }, { token: 'KEY' }), /project identifier/);
    assert.equal(calls.length, 0);
  }
});

test('OpenProject pagination rejects repeated identities and unexpected offsets before returning tasks', async () => {
  const page = (offset, ...elements) => ({ body: { offset, total: 2, _embedded: { elements } } });
  for (const [responses, error] of [
    [[page(1, wp(1, 'First')), page(2, wp('1', 'Repeated'))], /repeated work package ID/],
    [[page(1, wp(1, 'First')), page(1, wp(2, 'Second'))], /Invalid OpenProject page/],
    [[{ body: { ...page(1, wp(1, 'First'), wp(2, 'Second')).body, count: 1 } }], /Invalid OpenProject page/],
    [[page(1, wp(1, 'First'), { subject: 'Unknown identity' })], /Invalid OpenProject work package ID/],
  ]) {
    const { context } = harness(responses);
    await assert.rejects(context.fetchOpenProjectWorkPackages(config, { token: 'KEY' }), error);
  }
  const { context } = harness([page(1, wp('1', 'First')), page(2, wp(2, 'Second'))]);
  const result = await context.fetchOpenProjectWorkPackages(config, { token: 'KEY' });
  assert.deepEqual(Array.from(result._embedded.elements, row => row.id), ['1', 2]);
});

test('Jira Sync: a Data Center personal access token is Bearer, Cloud stays Basic', () => {
  const { context } = harness([]);
  assert.equal(context.jiraAuthorization('https://jira.example.org', { token: 'PAT' }), 'Bearer PAT');
  assert.equal(context.jiraAuthorization('https://jira.example.org', { username: 'anna', token: 'pw' }), `Basic ${Buffer.from('anna:pw').toString('base64')}`);
  assert.equal(context.jiraAuthorization('https://acme.atlassian.net', { token: 'T' }), `Basic ${Buffer.from(':T').toString('base64')}`,
    'negative: Cloud never gets a Bearer API token');
});

test('the parser gives a work package its id as externalId, and OpenProject is a Sync source', async () => {
  const { parseOpenProject, SYNC_CAPABLE_SOURCES } = await import(pathToFileURL(path.join(root, 'models/lib/externalParsers.js')).href);
  const parsed = parseOpenProject({ _embedded: { elements: [wp(7, 'Seven'), { subject: 'No id' }] } });
  assert.equal(parsed.tasks[0].externalId, '7');
  assert.equal(parsed.tasks[0].title, 'Seven');
  assert.equal('externalId' in parsed.tasks[1], false, 'negative: no id, no externalId');
  assert.ok(SYNC_CAPABLE_SOURCES.includes('openproject'));
  // The popup names it and offers what Sync writes for it.
  const ui = fs.readFileSync(path.join(root, 'client/components/lists/listHeader.js'), 'utf8');
  assert.equal(require('../models/lib/apiSyncSources').listSyncProvider('openproject').name, 'OpenProject');
  assert.match(ui, /return listSyncProvider\(type\)\?\.name \|\| type/);
});

test('the coverage report reads a work package collection', () => {
  const { describeSyncSourceCoverage } = require('../server/lib/listSyncSourceCoverage.js');
  const raw = { _type: 'WorkPackageCollection', total: 1, count: 1, _embedded: { elements: [{
    ...wp(1, 'One'), dueDate: '2026-12-01', lockVersion: 3, _links: { status: { title: 'New' }, project: { title: 'Demo' },
      version: { href: '/api/v3/versions/8' }, targetVersions: [{ href: '/api/v3/versions/9' }] },
  }] } };
  const report = describeSyncSourceCoverage('openproject', raw, ['title', 'description']);
  assert.equal(report.sourceItems, 1);
  const paths = report.rows.map(r => `${r.path}:${r.reason}`);
  assert.ok(paths.includes('/_embedded/elements/*/lockVersion:unmapped'), paths.join(' '));
  assert.ok(paths.includes('/_embedded/elements/*/_links/project:unmapped'));
  assert.ok(paths.includes('/_embedded/elements/*/dueDate:excluded'));
  assert.ok(paths.includes('/_embedded/elements/*/_links/version:fallback'));
  const selected = describeSyncSourceCoverage('openproject', raw, ['dueDate']);
  assert.ok(selected.rows.some(row => row.path === '/_embedded/elements/*/dueDate' &&
    row.reason === 'converted' && row.target === 'dueDate'));
  assert.ok(describeSyncSourceCoverage('openproject', raw, ['releases']).rows.some(row =>
    row.path === '/_embedded/elements/*/_links/targetVersions' && row.reason === 'unmapped'));
  assert.ok(!paths.some(p => p.startsWith('/_embedded/elements/*/subject')), 'the title is synced');
  Object.assign(raw._embedded.elements[0], { position: 1, wekanSourceBacklogPosition: 137 });
  const ranks = describeSyncSourceCoverage('openproject', raw, ['position'], null, { position: {} }).rows;
  assert.ok(ranks.some(row => row.path === '/_embedded/elements/*/position' && row.reason === 'fallback'));
  assert.ok(ranks.some(row => row.path === '/_embedded/elements/*/wekanSourceBacklogPosition' &&
    row.reason === 'converted' && row.target === 'position'));
  assert.ok(!paths.some(p => /^\/(total|count|_type)/.test(p)), 'collection counters are no data');
  // Jira: a wiki-markup description is converted; WeKan's own Markdown export is not.
  const jira = issues => describeSyncSourceCoverage('jira', issues, ['title', 'description']);
  const converted = r => r.rows.some(row => row.path === '/issues/*/fields/description' && row.reason === 'converted');
  assert.equal(converted(jira({ issues: [{ key: 'A-1', fields: { description: 'h1. x' } }] })), true);
  assert.equal(converted(jira({ wekanTextFormat: 'markdown', issues: [{ key: 'A-1', fields: { description: '# x' } }] })), false);
  assert.ok(!jira({ wekanTextFormat: 'markdown', issues: [] }).rows.some(r => r.path === '/wekanTextFormat'));
});

test('OpenProject Sync carries sprint and version planning only when selected', async () => {
  const { readOpenProjectPlanning } = await import('../models/lib/apiImport/openproject.js');
  const planning = require('../models/lib/listSyncPlanning.js');
  const fields = ['sprint', 'releases'];
  const item = wp(1, 'One');
  item._links.sprint = { href: '/api/v3/sprints/2', title: 'Old title' };
  item._links.version = { href: '/api/v3/versions/99' };
  item._links.targetVersions = [{ href: '/api/v3/versions/3' }, { href: '/api/v3/versions/4' }];
  item._embedded = { targetVersions: { elements: [{ id: 4, name: 'Another version' }] } };
  const absent = wp(2, 'No links');
  const empty = wp(3, 'Removed links');
  empty._links.sprint = { href: null };
  empty._links.version = { href: '/api/v3/versions/99' };
  empty._links.targetVersions = [];
  const incomplete = wp(4, 'Incomplete links');
  incomplete._links.targetVersions = [{ href: '/api/v3/versions/3' }, { href: null }];
  const { context, calls } = harness([
    { body: { total: 4, _embedded: { elements: [item, absent, empty, incomplete] } } },
    { body: { id: 2, name: 'Sprint', startDate: '2026-11-30', finishDate: '2026-12-07' } },
    { body: { id: 3, name: 'Version', endDate: '2026-12-10' } },
  ], { readOpenProjectPlanning });
  const raw = await context.fetchOpenProjectWorkPackages({ ...config, fields, statusId: '4' }, { token: 'test' });
  const selected = planning.syncPlanningFields({ type: 'openproject', fields });
  const records = planning.sourcePlanning('openproject', raw, selected);
  assert.equal(records.get('1').sprint.name, 'Sprint');
  assert.equal(records.get('1').sprint.plannedStart.toISOString(), '2026-11-30T00:00:00.000Z');
  assert.deepEqual(records.get('1').releases.map(release => release.name), ['Version', 'Another version']);
  assert.equal(records.has('2'), false);
  assert.deepEqual(records.get('3'), { sprint: null, releases: [] });
  assert.equal(records.has('4'), false);
  assert.equal(calls.length, 3);
});

test('OpenProject Sync distinguishes inaccessible time entries from an empty collection', async () => {
  const { readOpenProjectTimeEntries } = await import('../models/lib/apiImport/openproject.js');
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const source = { ...config, projectKey: '12', fields: ['title', 'timeEntries'] };
  for (const status of [200, 403, 404, 503]) {
    const { context, calls } = harness([
      { body: { total: 1, _embedded: { elements: [wp(1, 'Still visible')] } } },
      { status, body: { total: 0, _embedded: { elements: [] } } },
    ], { readOpenProjectTimeEntries });
    const fetched = context.fetchOpenProjectWorkPackages(source, { token: 'test' });
    if (status === 503) {
      await assert.rejects(fetched, /HTTP 503/);
      continue;
    }
    const raw = await fetched;
    const parsed = parseOpenProject(raw, undefined, { forSync: true });
    assert.equal(new URL(calls[1].url).pathname, '/api/v3/time_entries');
    assert.equal(parsed.tasks[0].title, 'Still visible');
    if (status === 200) {
      assert.deepEqual(Array.from(raw.timeEntries), []);
      assert.equal(raw.timeEntriesUnavailable, undefined);
      assert.deepEqual(parsed.warnings, []);
    } else {
      assert.equal(raw.timeEntries, undefined);
      assert.equal(raw.timeEntriesUnavailable, true);
      assert.match(parsed.warnings[0].reason, /did not provide the complete project time entry collection/);
    }
  }
});

test('OpenProject Sync reads attachments with absolute owner links under the source prefix', async () => {
  const { readOpenProjectWorkPackageDetails } = await import('../models/lib/apiImport/openproject.js');
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const url = 'https://projects.example.test/tracker';
  const file = {
    _type: 'Attachment', id: 8, fileName: 'Report.txt', fileSize: 10,
    _links: { container: { href: url + '/api/v3/work_packages/1' } },
  };
  const page = elements => ({ body: { total: elements.length, _embedded: { elements } } });
  const { context, calls } = harness([page([wp(1, 'Work package')]), page([file])],
    { readOpenProjectWorkPackageDetails });
  const raw = await context.fetchOpenProjectWorkPackages(
    { ...config, url, projectKey: '12', fields: ['title', 'attachments'] }, { token: 'test' });
  assert.equal(new URL(calls[1].url).pathname, '/tracker/api/v3/work_packages/1/attachments');
  const { tasks } = parseOpenProject(raw, undefined, { forSync: true });
  assert.deepEqual(tasks[0].attachments.map(({ path }) => path), ['/api/v3/attachments/8/content']);
});

test('OpenProject Sync uses remote status and completion instead of JSON round-trip fields', async () => {
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const raw = { _embedded: { elements: [{
    ...wp(1, 'Work package'), _links: { status: { title: 'Closed' } },
    openProjectStatusClosed: true, wekanDueComplete: false, wekanListName: 'Waiting',
  }] } };
  const [synced] = parseOpenProject(raw, undefined, { forSync: true }).tasks;
  assert.equal(synced.column_name, 'Closed');
  assert.equal(synced.dueComplete, true);
  const [imported] = parseOpenProject(raw).tasks;
  assert.equal(imported.column_name, 'Waiting');
  assert.equal(imported.dueComplete, false);
});

test('OpenProject Sync mirrors booked totals independently of visible time entries', async () => {
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const { selectSyncTextFields } = require('../models/lib/listSyncTextMerge.js');
  const timeEntries = [{ hours: 'PT2H', spentOn: '2026-12-01' }];
  const raw = { _embedded: { elements: [
    { ...wp(1, 'One'), spentTime: 'PT1H30M', _embedded: { timeEntries } },
    { ...wp(2, 'Two'), spentTime: 'PT0H', _embedded: { timeEntries } },
    { ...wp(3, 'Three'), _embedded: { timeEntries } },
    { ...wp(4, 'Four'), spentTime: 'invalid', _embedded: { timeEntries } },
  ] } };
  const { tasks } = parseOpenProject(raw, undefined, { forSync: true });
  assert.deepEqual(tasks.map(task => task.spentTime), [1.5, 0, undefined, undefined]);
  assert.deepEqual(selectSyncTextFields(tasks, ['title']).map(task => task.spentTime), Array(4).fill(undefined));
  assert.deepEqual(parseOpenProject(raw).tasks.map(task => task.spentTime), [2, 2, 2, 2]);
});

test('OpenProject Sync rejects a next page after the reported total for mapped lists', async () => {
  const next = { nextByOffset: { href: '/api/v3/queries/21?offset=3' } };
  const empty = { total: 0, _links: next, _embedded: { elements: [] } };
  for (const statusId of ['', '9']) {
    const { context, calls } = harness([{ body: empty }]);
    await assert.rejects(context.fetchOpenProjectWorkPackages({ ...config, statusId }, { token: 'fixture' }),
      /Incomplete OpenProject/);
    assert.equal(calls.length, 1);
  }
  const query = offset => ({ body: { id: 21, _links: { project: { href: '/api/v3/projects/5' } },
    _embedded: { results: { total: 2, offset, _links: offset === 2 ? next : {},
      _embedded: { elements: [wp(offset, 'Task')] } } } } });
  const { context, calls } = harness([{ body: { id: 5 } }, query(1), query(2)]);
  await assert.rejects(context.fetchOpenProjectWorkPackages({ ...config, filterId: '21' }, { token: 'fixture' }),
    /Incomplete OpenProject/);
  assert.equal(calls.length, 3);
});

test('OpenProject Sync applies a status filter without changing the source identity', async () => {
  const { normalizeSyncSource, syncSourceKey } = require('../models/lib/listSyncSourceIdentity.js');
  const source = { ...config, type: 'openproject' };
  const narrowed = normalizeSyncSource({ ...source, statusId: ' 9 ' });
  assert.equal(narrowed.statusId, '9');
  assert.equal(syncSourceKey(narrowed), syncSourceKey(source));
  const { context, calls } = harness([{ body: { total: 0, _embedded: { elements: [] } } }]);
  await context.fetchOpenProjectWorkPackages(narrowed, { token: 'fixture' });
  assert.deepEqual(JSON.parse(new URL(calls[0].url).searchParams.get('filters')),
    [{ status_id: { operator: '=', values: ['9'] } }]);
  await assert.rejects(context.fetchOpenProjectWorkPackages({ ...source, statusId: '9&offset=2' }, { token: 'fixture' }), /Invalid/);
  assert.equal(calls.length, 1);

  const statusPage = href => ({ body: { total: 1, _embedded: { elements: [
    { ...wp(1, 'Task'), _links: { status: { href } } },
  ] } } });
  const url = new URL(source.url);
  const local = harness([statusPage(url.origin + '/tracker/api/v3/statuses/9/')]);
  const result = await local.context.fetchOpenProjectWorkPackages(
    { ...narrowed, url: url.origin + '/tracker' }, { token: 'fixture' });
  assert.equal(result._embedded.elements[0].id, 1);
  for (const href of ['/api/v3/statuses/10', 'https://other.invalid/api/v3/statuses/9', null]) {
    const invalid = harness([statusPage(href)]);
    await assert.rejects(invalid.context.fetchOpenProjectWorkPackages(narrowed, { token: 'fixture' }),
      /outside the configured status/);
  }
});

test('Jira Cloud and Data Center Sync scope each issue search to the selected status', async () => {
  const { normalizeSyncSource, syncSourceKey } = require('../models/lib/listSyncSourceIdentity.js');
  for (const cloud of [true, false]) {
    const url = cloud ? 'https://example.atlassian.net' : 'https://jira.example.test';
    const base = { url, type: 'jira', projectKey: 'DEMO' };
    const source = normalizeSyncSource({ ...base, statusId: ' 22 ', filterId: ' 34 ' });
    assert.equal(syncSourceKey(source), syncSourceKey(base));
    const { context, calls } = harness([{ body: cloud
      ? { issues: [], isLast: true } : { issues: [], startAt: 0, total: 0 } }]);
    await context.fetchJiraIssues(source, { token: 'fixture', username: 'jira@example.test' });
    const request = new URL(calls[0].url);
    assert.equal(request.pathname, cloud ? '/rest/api/3/search/jql' : '/rest/api/2/search');
    assert.equal(request.searchParams.get('jql'), 'project="DEMO" AND status=22 AND filter=34');
    await assert.rejects(context.fetchJiraIssues({ ...source, statusId: '22 extra' }, { token: 'fixture' }), /status ID/);
    await assert.rejects(context.fetchJiraIssues({ ...source, filterId: '34 extra' }, { token: 'fixture' }), /filter ID/);
    assert.equal(calls.length, 1);
  }
});

test('OpenProject Sync paginates a saved query and refuses a different project', async () => {
  const { normalizeSyncSource, syncSourceKey } = require('../models/lib/listSyncSourceIdentity.js');
  const source = { ...config, type: 'openproject' };
  const querySource = normalizeSyncSource({ ...source, filterId: ' 21 ' });
  assert.equal(syncSourceKey(querySource), syncSourceKey(source));
  const queryPage = (offset, href) => ({ body: { id: 21, _links: { project: { href } },
    _embedded: { results: { offset, total: 2, _embedded: { elements: [wp(offset, 'Task')] } } } } });
  const workspaceLink = new URL('/api/v3/workspaces/5/', source.url).href;
  const { context, calls } = harness([{ body: { id: 5 } }, queryPage(1, '/api/v3/projects/5'), queryPage(2, workspaceLink)]);
  const result = await context.fetchOpenProjectWorkPackages(querySource, { token: 'fixture' });
  for (const body of [
    { id: [5], identifier: source.projectKey },
    { id: 9007199254740992, identifier: source.projectKey },
    { id: 5, identifier: 'different-project' },
    { _type: 'Program', id: 5, identifier: source.projectKey },
    { id: 5, identifier: source.projectKey, _links: { self: { href: '/api/v3/projects/6' } } },
    { id: 5, identifier: source.projectKey, _links: { self: { href: 'https://other.example.test/api/v3/projects/5' } } },
  ]) {
    const invalid = harness([{ body }]);
    await assert.rejects(invalid.context.fetchOpenProjectWorkPackages(querySource, { token: 'fixture' }),
      /Invalid OpenProject project/);
    assert.equal(invalid.calls.length, 1);
  }

  assert.deepEqual(Array.from(result._embedded.elements, item => item.id), [1, 2]);
  assert.equal(new URL(calls[0].url).pathname, '/api/v3/projects/demo-project');
  assert.equal(new URL(calls[1].url).pathname, '/api/v3/queries/21');
  assert.equal(new URL(calls[2].url).searchParams.get('offset'), '2');
  assert.equal(new URL(calls[2].url).searchParams.has('filters'), false);
  const foreign = harness([{ body: { id: 5 } }, queryPage(1, '/api/v3/projects/6')]);
  await assert.rejects(foreign.context.fetchOpenProjectWorkPackages(querySource, { token: 'fixture' }), /configured project/);
  for (const fields of [{ _type: 'Project' }, { id: [21] }]) {
    const page = queryPage(1, '/api/v3/projects/5');
    Object.assign(page.body, fields);
    const invalid = harness([{ body: { id: 5 } }, page]);
    await assert.rejects(invalid.context.fetchOpenProjectWorkPackages(querySource, { token: 'fixture' }),
      /configured project/);
    assert.equal(invalid.calls.length, 2);
  }
  const anotherInstance = harness([{ body: { id: 5 } }, queryPage(1, 'https://other.example/api/v3/projects/5')]);
  await assert.rejects(anotherInstance.context.fetchOpenProjectWorkPackages(querySource, { token: 'fixture' }),
    /configured project/);
  assert.throws(() => normalizeSyncSource({ ...querySource, statusId: '2' }), /saved OpenProject query or a status ID/);
});

test('selected OpenProject milestone dates distinguish null from missing and reject invalid dates', () => {
  const { addIssueDueDates } = require('../models/lib/listSyncIssueDueDates');
  const tasks = [1, 2, 3].map(id => ({ externalId: String(id) }));
  const elements = [{ id: 1, date: '2028-02-29' }, { id: 2, date: null }, { id: 3 }];
  assert.deepEqual(addIssueDueDates('openproject', { _embedded: { elements } }, tasks), [
    { externalId: '1', dueDate: '2028-02-29' }, { externalId: '2', dueDate: '' }, { externalId: '3' },
  ]);
  assert.deepEqual(addIssueDueDates('openproject', { _embedded: { elements } }, tasks, 'startDate'), [
    { externalId: '1', startDate: '' }, { externalId: '2', startDate: '' }, { externalId: '3' },
  ]);
  elements[0].date = '2028-02-30';
  assert.throws(() => addIssueDueDates('openproject', { _embedded: { elements } }, tasks), /invalid due date/);
});

test('selected relations are paginated and invalid relation endpoints abort the run', async () => {
  const { readOpenProjectRelations } = await import('../models/lib/apiImport/openproject.js');
  const relation = id => ({ id, type: 'blocks', _links: {
    from: { href: '/api/v3/work_packages/1' }, to: { href: '/api/v3/work_packages/2' },
  } });
  const page = (total, elements) => ({ body: { total, _embedded: { elements } } });
  const { context, calls } = harness([
    page(1, [wp(1, 'One')]), page(2, [relation(5)]), page(2, [relation(6)]),
  ], { readOpenProjectRelations });
  const raw = await context.fetchOpenProjectWorkPackages({ ...config, fields: ['dependencies'] }, { token: 'fixture' });
  assert.deepEqual(raw._embedded.elements[0]._embedded.relations.map(row => row.id), [5, 6]);
  const url = new URL(calls[2].url);
  assert.equal(url.pathname, '/api/v3/relations');
  assert.deepEqual(JSON.parse(url.searchParams.get('filters')), [{ from: { operator: '=', values: ['1'] } }]);
  assert.equal(url.searchParams.get('offset'), '2');
  const malformed = harness([page(1, [wp(2, 'Two')]), page(1, [{ ...relation(5), _links: {} }])],
    { readOpenProjectRelations });
  await assert.rejects(malformed.context.fetchOpenProjectWorkPackages(
    { ...config, fields: ['dependencies'] }, { token: 'fixture' }), /Invalid OpenProject work package relation/);
  for (const invalid of [{ ...relation(5), _type: 'WorkPackage' }, { ...relation(5), _links: {
    ...relation(5)._links, self: { href: '/api/v3/relations/6' },
  } }]) {
    const response = harness([page(1, [wp(1, 'One')]), page(1, [invalid])], { readOpenProjectRelations });
    await assert.rejects(response.context.fetchOpenProjectWorkPackages(
      { ...config, fields: ['dependencies'] }, { token: 'fixture' }), /Invalid OpenProject work package relation/);
  }
});

test('Jira List Sync reads unassigned components only when syncing project-wide labels', async () => {
  const { jiraProjectComponents } = require('../models/lib/jiraProjectComponents');
  const readJiraProjectComponents = async (...args) =>
    (await import('../models/lib/apiImport/jira.js')).readJiraProjectComponents(...args);
  for (const [cloud, url] of [[true, 'https://fixture.atlassian.net'], [false, 'https://jira.example.test']]) {
    const source = { url, projectKey: 'DEMO', fields: ['labels'] };
    const empty = { body: { issues: [], isLast: true, startAt: 0, total: 0 } };
    const component = { id: '23', name: 'Unassigned', lead: { accountId: 'private-id', displayName: 'Lead' } };
    const { context, calls } = harness([empty, { body: [component] }], { jiraProjectComponents, readJiraProjectComponents });
    const result = await context.fetchJiraIssues(source, { token: 'fixture' });
    assert.equal(new URL(calls[1].url).pathname, `/rest/api/${cloud ? 3 : 2}/project/DEMO/components`);
    assert.deepEqual([...result.jiraProjectComponents], [['Unassigned', { id: '23', leadDisplayName: 'Lead' }]]);
    for (const scoped of [{ ...source, statusId: '12' }, { ...source, filterId: '8' }, { ...source, fields: ['title'] }]) {
      const fixture = harness([empty], { jiraProjectComponents, readJiraProjectComponents });
      const result = await fixture.context.fetchJiraIssues(scoped, { token: 'fixture' });
      assert.equal(result.jiraProjectComponents, undefined);
      assert.equal(fixture.calls.length, 1);
    }
  }
});

test('Jira Cloud and Data Center request issue links when dependencies are selected', async () => {
  for (const url of ['https://fixture.atlassian.net', 'https://jira.example.test']) {
    const { context, calls } = harness([{ body: { issues: [], isLast: true, startAt: 0, total: 0 } }]);
    await context.fetchJiraIssues({ url, projectKey: 'DEMO', fields: ['dependencies'] }, { token: 'fixture' });
    assert.ok(new URL(calls[0].url).searchParams.get('fields').split(',').includes('issuelinks'));
  }
  const { addJiraSyncDependencies } = require('../models/lib/jiraIssueDependencies');
  const link = { id: '1', type: { name: 'Duplicate' }, inwardIssue: { key: 'B' } };
  const tasks = [{ externalId: 'A' }];
  assert.deepEqual(addJiraSyncDependencies([{ key: 'A', fields: { issuelinks: [link] } }], tasks),
    [{ externalId: 'A', dependencies: [{ ref: 'B', type: 'is-duplicated-by' }] }]);
  assert.throws(() => addJiraSyncDependencies([{ key: 'A', fields: { issuelinks: [{}] } }], tasks), /invalid issue link/);
});

test('Jira Cloud and Data Center request parent links only for selected subtasks', async () => {
  for (const url of ['https://fixture.atlassian.net', 'https://jira.example.test']) {
    for (const fields of [['title'], ['subtasks']]) {
      const { context, calls } = harness([{ body: { issues: [], isLast: true, startAt: 0, total: 0 } }]);
      await context.fetchJiraIssues({ url, projectKey: 'DEMO', fields }, { token: 'fixture' });
      const requested = new URL(calls[0].url).searchParams.get('fields')?.split(',') || [];
      assert.equal(requested.includes('parent'), fields.includes('subtasks'));
    }
  }
  const { parseJira } = await import('../models/lib/externalParsers.js');
  const tasks = parseJira({ issues: [undefined, null, { key: 'DEMO-1' }, { key: 42 }].map((parent, i) =>
    ({ key: `DEMO-${i + 2}`, fields: parent === undefined ? {} : { parent } })) }).tasks;
  assert.deepEqual(tasks.map(task => task.parent_ref), [undefined, null, 'DEMO-1', undefined]);
});

test('OpenProject write-back requires a version and sends the selected fields to a fixed path', async () => {
  const { context, calls } = harness([{ body: { id: 41, subject: 'Renamed' } }]);
  await assert.rejects(context.updateOpenProjectWorkPackage(config, { token: 'fixture' }, { id: 41 },
    { title: 'Renamed' }), /identity or version/);
  assert.equal(calls.length, 0);
  await context.updateOpenProjectWorkPackage(config, { token: 'fixture' }, { id: 41, lockVersion: 0 },
    { title: 'Renamed' });
  assert.equal(calls[0].url, 'https://openproject.example/api/v3/work_packages/41');
  assert.equal(calls[0].options.method, 'PATCH');
  assert.equal(calls[0].options.maxRedirects, 0);
  assert.deepEqual(JSON.parse(calls[0].options.body), { lockVersion: 0, subject: 'Renamed' });
});

test('OpenProject confirms current and legacy target version assignments in the edit form', async () => {
  const { sameCustomChoice } = await import('../models/lib/openProjectApiExport.js');
  const selector = { id: 41, lockVersion: 5 };
  const links = [{ href: '/api/v3/versions/7' }, { href: '/api/v3/versions/9' }];
  const cases = [
    { field: 'targetVersions', existing: [], wanted: links, ids: links.map(link => link.href) },
    { field: 'version', existing: links[0], wanted: { href: null }, ids: [] },
  ];
  for (const { field, existing, wanted, ids } of cases) {
    const next = { _links: { [field]: wanted } };
    const original = { ...selector, _links: { [field]: existing } };
    const form = { body: { _type: 'Form', _embedded: { payload: next } } };
    const { context, calls } = harness([form, { body: original }, { body: { id: 41, ...next } }], { sameCustomChoice });
    const result = await context.updateOpenProjectWorkPackage(config, { token: 'fixture' },
      original, { targetVersions: ids });
    assert.equal(result, undefined);
    assert.deepEqual(calls.map(call => call.options.method ?? 'GET'), ['POST', 'GET', 'PATCH']);
    assert.deepEqual(JSON.parse(calls[2].options.body), { lockVersion: 5, _links: { [field]: wanted } });
    const concurrentVersion = { href: '/api/v3/versions/10' };
    const concurrent = { ...selector, _links: { [field]: Array.isArray(existing) ? [concurrentVersion] : concurrentVersion } };
    const changed = harness([form, { body: concurrent }, { body: { id: 41, subject: 'Independent title' } }], { sameCustomChoice });
    assert.match(await changed.context.updateOpenProjectWorkPackage(config, { token: 'fixture' },
      original, { targetVersions: ids, title: 'Independent title' }), /target versions changed before write-back/);
    assert.deepEqual(JSON.parse(changed.calls[2].options.body), { lockVersion: 5, subject: 'Independent title' });
  }
  const { context, calls } = harness([{ body: { _type: 'Form', _embedded: { payload: { _links: { targetVersions: [] } } } } }]);
  assert.match(await context.updateOpenProjectWorkPackage(config, { token: 'fixture' },
    { ...selector, _links: { targetVersions: [] } }, { targetVersions: links.map(link => link.href) }), /did not confirm/);
  assert.equal(calls.length, 1);
});

test('release write-back requires a matching OpenProject baseline and exact version provenance', () => {
  const { planOpenProjectReleaseWriteBack } = require('../models/lib/listSyncWriteBack');
  const origin = 'https://openproject.example';
  const releases = ['7', '9'].map(recordId => ({ _id: recordId, provenance: { system: 'openproject', projectId: origin, recordId } }));
  const options = { origin, releases, remote: { _links: { version: { href: '/api/v3/versions/7' } } },
    card: { scrum: { releaseIds: ['9'] }, syncLastSource: { releases: ['7'] } } };
  assert.deepEqual(planOpenProjectReleaseWriteBack(options), ['/api/v3/versions/9']);
  assert.deepEqual(planOpenProjectReleaseWriteBack({ ...options, card: { ...options.card, scrum: {} } }), []);
  assert.equal(planOpenProjectReleaseWriteBack({ ...options, origin: 'https://other.invalid' }), undefined);
  assert.equal(planOpenProjectReleaseWriteBack({ ...options, remote: { _links: { targetVersions: [] } } }), undefined);
});

test('Jira distinguishes local-only option labels from skipped remote assignments', async () => {
  const credential = { token: 'fixture' };
  const source = { url: 'https://jira.example.test', projectKey: 'DEMO' };
  const issue = { id: '41', key: 'DEMO-1', fields: { components: [{ id: '3', name: 'Backend' }] } };
  const metadata = { body: { fields: { components: {
    operations: [], allowedValues: [{ id: '4', name: 'Frontend' }],
  } } } };
  for (const [names, skipped] of [
    [['backend', 'local label'], []],
    [['frontend'], ['components']],
    [['local label'], ['components']],
  ]) {
    const { context, calls } = harness([metadata], { require: () => require('../models/lib/jiraLabelWriteBack') });
    const result = await context.updateJiraIssueOptions(source, credential, issue, { components: names }, async () => true);
    assert.deepEqual(Object.keys(result.optionIds), []);
    assert.deepEqual(Array.from(result.skippedOptions), skipped);
    assert.equal(calls.length, 1);
  }
});

test('Jira reports per-issue update rejections without retrying or confirming them', async () => {
  const credential = { token: 'fixture' };
  const issue = { id: '41', key: 'DEMO-1', fields: { summary: 'Original' } };
  for (const status of [400, 401, 409, 422, 503]) {
    const { context, calls } = harness([{ body: issue }, { status }], { require });
    const result = context.updateJiraIssue({ url: 'https://jira.example.test' }, credential, issue,
      { summary: 'Local edit' }, async () => true);
    if ([401, 503].includes(status)) await assert.rejects(result, new RegExp(`HTTP ${status}`));
    else assert.equal((await result).rejectedStatus, status);
    assert.deepEqual(calls.map(call => call.options.method || 'GET'), ['GET', 'PUT']);
  }
});

test('Jira Cloud and Data Center require fix-version edit permission and a current assignment', async () => {
  const versions = [{ id: '7', name: 'Current' }];
  const issue = { id: '41', key: 'DEMO-1', fields: { fixVersions: versions } };
  const fields = { fixVersions: [{ id: '9' }] };
  const metadata = { fields: { fixVersions: {
    operations: ['set'], required: false, allowedValues: [{ id: '9', name: 'New' }],
  } } };
  const credential = { token: 'fixture' };
  const extra = { require };
  for (const [url, version] of [['https://fixture.atlassian.net', '3'], ['https://jira.example.test', '2']]) {
    const { context, calls } = harness([{ body: metadata }, { body: issue }, { status: 204 }], extra);
    assert.equal((await context.updateJiraIssue({ url }, credential, issue, fields, async () => true)).updated, true);
    assert.equal(new URL(calls[2].url).pathname, '/rest/api/' + version + '/issue/41');
    assert.deepEqual(JSON.parse(calls[2].options.body), { fields });
  }
  const stale = harness([{ body: metadata }, { body: { ...issue, fields: { fixVersions: [] } } }], extra);
  assert.equal((await stale.context.updateJiraIssue(config, credential, issue, fields, async () => true)).updated, false);
  assert.equal(stale.calls.length, 2);
  const disallowed = harness([{ body: metadata }], extra);
  const result = await disallowed.context.updateJiraIssue(config, credential, issue,
    { fixVersions: [{ id: '10' }] }, async () => true);
  assert.equal(result.skippedFixVersions, true);
  assert.equal(disallowed.calls.length, 1);
});

test('OpenProject sprint planning skips completed targets and unconfirmed remote assignments', () => {
  const { planOpenProjectSprintWriteBack } = require('../models/lib/listSyncWriteBack');
  const origin = 'https://openproject.example';
  const next = { state: 'planned', provenance: { system: 'openproject', projectId: origin, recordId: '9' } };
  const sprints = new Map([['next', next]]);
  const card = { scrum: { sprintId: 'next' }, syncLastSource: { sprint: '' } };
  const remote = { _links: { sprint: { href: null } } };
  assert.equal(planOpenProjectSprintWriteBack({ card, origin, sprints, remote }), '/api/v3/sprints/9');
  assert.equal(planOpenProjectSprintWriteBack({ card, origin, sprints, remote: { _links: {} } }), undefined);
  assert.equal(planOpenProjectSprintWriteBack({ card, origin, sprints,
    remote: { _links: { sprint: { href: '/api/v3/sprints/7' } } } }), undefined);
  next.state = 'completed';
  assert.equal(planOpenProjectSprintWriteBack({ card, origin, sprints, remote }), undefined);
});

test('OpenProject sprint writes require form confirmation and a current card', async () => {
  const { sameCustomChoice } = await import('../models/lib/openProjectApiExport.js');
  const prefix = '/tracker';
  const source = { ...config, url: new URL(prefix, config.url).href };
  const credential = { token: 'fixture' };
  const item = { id: 41, lockVersion: 5, _links: { sprint: { href: prefix + '/api/v3/sprints/7' } } };
  for (const sprint of ['/api/v3/sprints/9', null]) {
    const next = { _links: { sprint: { href: sprint === null ? null : prefix + sprint } } };
    const form = { body: { _type: 'Form', _embedded: { payload: next } } };
    const { context, calls } = harness([form, { body: item }, { body: { id: 41, ...next } }], { sameCustomChoice });
    assert.equal(await context.updateOpenProjectWorkPackage(source, credential, item, { sprint }), undefined);
    assert.deepEqual(calls.map(call => call.options.method ?? 'GET'), ['POST', 'GET', 'PATCH']);
    assert.deepEqual(JSON.parse(calls[2].options.body), { lockVersion: 5, _links: { sprint: { href: sprint } } });
    const moved = harness([form]);
    await moved.context.updateOpenProjectWorkPackage(source, credential, item, { sprint }, async () => moved.calls.length === 0);
    assert.deepEqual(moved.calls.map(call => call.options.method), ['POST']);
  }
  const changed = harness([
    { body: { _type: 'Form', _embedded: { payload: { _links: { sprint: { href: null } } } } } },
    { body: { ...item, _links: { sprint: { href: prefix + '/api/v3/sprints/8' } } } },
  ], { sameCustomChoice });
  assert.match(await changed.context.updateOpenProjectWorkPackage(source, credential, item, { sprint: null }),
    /sprint changed before write-back/);
  assert.deepEqual(changed.calls.map(call => call.options.method ?? 'GET'), ['POST', 'GET']);

  const rejected = harness([{ status: 422 }, { body: { id: 41, subject: 'Independent title' } }]);
  assert.match(await rejected.context.updateOpenProjectWorkPackage(source, credential, item,
    { sprint: '/api/v3/sprints/9', title: 'Independent title' }), /did not confirm the requested sprint/);
  assert.deepEqual(JSON.parse(rejected.calls[1].options.body), { lockVersion: 5, subject: 'Independent title' });
});

test('Jira sprint write-back fences issue identity and verifies the confirmed assignment', async () => {
  const { jiraOpenSprintId } = require('../models/lib/listSyncWriteBack');
  const fieldId = 'customfield_44';
  const open = { id: 7, name: 'Sprint', state: 'future' };
  const closed = { id: 6, name: 'Finished', state: 'closed' };
  const source = { ...config, projectKey: 'DEMO' };
  const project = { key: 'DEMO' };
  const issue = { id: '41', key: 'DEMO-1', fields: { project, [fieldId]: [open, closed] } };
  const assigned = { ...issue, fields: { project, [fieldId]: [closed] } };
  const credential = { token: 'fixture' };
  const catalog = new Map();
  const extra = { require: () => ({ jiraOpenSprintId }) };
  const call = context => context.moveJiraIssueSprint(source, credential, issue, fieldId,
    { expected: '7', desired: '' }, catalog, async () => true);
  for (const body of [assigned, { ...issue, fields: { ...issue.fields, project: { key: 'OTHER' } } }]) {
    const stale = harness([{ body }], extra);
    assert.equal((await call(stale.context)).attempted, false);
    assert.equal(stale.calls.length, 1);
  }
  const mismatch = harness([{ body: issue }, { status: 204 }, { body: issue }], extra);
  assert.match((await call(mismatch.context)).warning, /did not confirm the sprint edit/);
  const rejected = harness([{ body: issue }, { status: 400 }], extra);
  assert.match((await call(rejected.context)).warning, /issue 41 with HTTP 400/);
  assert.equal(rejected.calls.length, 2);
  const clear = harness([{ body: issue }, { status: 204 }, { body: assigned }], extra);
  assert.equal((await call(clear.context)).confirmed, true);
  assert.equal(new URL(clear.calls[1].url).pathname, '/rest/agile/1.0/backlog/issue');
  assert.deepEqual(JSON.parse(clear.calls[1].options.body), { issues: ['41'] });
  assert.equal(jiraOpenSprintId({ [fieldId]: [open, { ...open, id: 8 }] }, fieldId, catalog), undefined);
});

test('catalog release renames use the exact provider version and leave competing names alone', async () => {
  const credential = { token: 'fixture' };
  const change = { before: { name: 'Old name' }, fields: { name: 'New name' } };
  const row = { id: 21, name: change.before.name, _links: { definingProject: { href: '/api/v3/workspaces/7' } } };
  const approved = { body: { _type: 'Form', _embedded: { payload: { name: change.fields.name } } } };
  const openProject = harness([approved, { body: row }, { body: { ...row, name: change.fields.name } }]);
  assert.equal(await openProject.context.updateSyncCatalogVersion({ ...config, type: 'openproject' },
    credential, row, change, '7', async () => true), true);
  assert.deepEqual(openProject.calls.map(call => call.options.method || 'GET'), ['POST', 'GET', 'PATCH']);
  assert.deepEqual(JSON.parse(openProject.calls[2].options.body), { name: change.fields.name });
  const unrelated = harness([]);
  assert.equal(await unrelated.context.updateSyncCatalogVersion({ ...config, type: 'openproject' },
    credential, row, change, '8', async () => true), false);
  assert.equal(unrelated.calls.length, 0);
  const jiraRow = { id: '21', name: change.before.name, projectId: 7 };
  const stale = harness([{ body: { ...jiraRow, name: 'Concurrent rename' } }]);
  assert.equal(await stale.context.updateSyncCatalogVersion({ url: 'https://jira.example.test', type: 'jira' },
    credential, jiraRow, change, undefined, async () => true), false);
  assert.equal(stale.calls.length, 1);
});

test('OpenProject milestone write-back clears its date through the milestone field', async () => {
  const { context, calls } = harness([{ body: { id: 41, date: null } }]);
  const warning = await context.updateOpenProjectWorkPackage(config, { token: 'fixture' }, { id: 41, lockVersion: 2, date: '2028-03-01' },
    { dueDate: '', startDate: '2028-02-29' });
  assert.match(warning, /milestones do not have a start date/);
  assert.deepEqual(JSON.parse(calls[0].options.body), { lockVersion: 2, date: null });
});

test('OpenProject Sync confirms prefixed time entry receipts and action links', async () => {
  const { normalizeOpenProjectTimeEntryLinks } = await import('../models/lib/apiImport/openproject.js');
  const timeEntries = require('../models/lib/openProjectTimeEntryWriteBack.js');
  const extras = { normalizeOpenProjectTimeEntryLinks, require: () => timeEntries };
  const prefix = '/tracker';
  const date = '2026-12-01';
  const since = new Date(date);
  const source = { ...config, url: new URL(prefix, config.url).href, openProjectTimeSince: since };
  const credential = { token: 'fixture' };
  const item = { id: 41, _links: { project: { href: '/api/v3/workspaces/5' } } };
  const project = { href: prefix + item._links.project.href };
  const path = '/api/v3/time_entries/8';
  const entry = { source: 'manual', createdAt: since, date, hours: 1,
    openProjectSentTimeEntryId: '8', openProjectTimeWorkPackageId: '41', openProjectTimeSentActivityId: 7,
    openProjectTimeBaseline: { date, hours: 1 } };
  const saved = { _type: 'TimeEntry', id: 8, spentOn: date, hours: 'PT1H', _links: {
    entity: { href: prefix + '/api/v3/work_packages/41' },
    activity: { href: prefix + '/api/v3/time_entries/activities/7' },
    project, updateImmediately: { href: prefix + path, method: 'patch' },
    delete: { href: prefix + path, method: 'delete' },
  } };
  const created = harness([{ body: { ...item, _links: { project } } }, { body: saved }], extras);
  assert.equal(await created.context.addOpenProjectTimeEntry(source, credential, item, entry, 7, async () => true), '8');
  assert.equal(new URL(created.calls.at(-1).url).pathname, prefix + '/api/v3/time_entries');
  const wrongProjectReceipt = harness([{ body: item }, { body: { ...saved, _links: {
    ...saved._links, project: { href: '/api/v3/projects/6' },
  } } }], extras);
  await assert.rejects(wrongProjectReceipt.context.addOpenProjectTimeEntry(
    source, credential, item, entry, 7, async () => true), /did not confirm the time entry project/);
  const absolute = { ...saved, _links: Object.fromEntries(Object.entries(saved._links)
    .map(([key, link]) => [key, { ...link, href: new URL(link.href, source.url).href + '/' }])) };
  absolute._links.project.href = new URL(prefix + '/api/v3/projects/5', source.url).href;
  const edited = harness([{ body: absolute }, { body: { ...absolute, hours: 'PT2H' } }], extras);
  assert.equal(await edited.context.updateOpenProjectTimeEntry(source, credential, item,
    { ...entry, hours: 2 }, async () => true), true);
  assert.equal(edited.calls.at(-1).options.method, 'PATCH');
  assert.equal(new URL(edited.calls.at(-1).url).pathname, prefix + path);
  const removed = harness([{ body: absolute }, { status: 204 }], extras);
  assert.equal(await removed.context.removeOpenProjectTimeEntry(source, credential, item, entry, async () => true), true);
  assert.equal(removed.calls.at(-1).options.method, 'DELETE');
  const unrelated = harness([{ body: { ...saved, _links: { ...saved._links, delete: { href: '/other' + path, method: 'delete' } } } }], extras);
  await assert.rejects(unrelated.context.removeOpenProjectTimeEntry(source, credential, item, entry, async () => true), /does not allow removal/);
  assert.equal(unrelated.calls.length, 1);
  const foreign = { ...absolute, _links: { ...absolute._links,
    project: { href: 'https://other.invalid/tracker/api/v3/projects/5' } } };
  const foreignProject = harness([{ body: foreign }], extras);
  await assert.rejects(foreignProject.context.removeOpenProjectTimeEntry(
    source, credential, item, entry, async () => true), /changed since it was sent/);
  assert.equal(foreignProject.calls.length, 1);
});

test('OpenProject write-back verifies explicit work package identities before and after PATCH', async () => {
  const credential = { token: 'fixture' };
  const workPackage = { id: 41, lockVersion: 2 };
  const change = { title: 'Renamed' };
  const links = { self: { href: '/api/v3/work_packages/42' } };
  const wrongSource = harness([]);
  await assert.rejects(wrongSource.context.updateOpenProjectWorkPackage(
    config, credential, { ...workPackage, _links: links }, change), /Invalid OpenProject work package identity/);
  assert.equal(wrongSource.calls.length, 0);
  for (const fields of [{ _type: 'Project' }, { _links: links }]) {
    const wrongReceipt = harness([{ body: { id: 41, subject: 'Renamed', ...fields } }]);
    assert.match(await wrongReceipt.context.updateOpenProjectWorkPackage(
      config, credential, workPackage, change), /did not confirm the update/);
    assert.deepEqual(wrongReceipt.calls.map(call => call.options.method), ['PATCH']);
  }
});

test('OpenProject estimate write-back confirms equivalent durations and explicit nulls', async () => {
  const durations = require('../models/lib/openProjectDurations');
  const { context, calls } = harness([{ body: { id: 41, estimatedTime: 'PT1H30M', remainingTime: null } }], durations);
  const workPackage = { id: 41, lockVersion: 2 };
  assert.match(await context.updateOpenProjectWorkPackage(config, { token: 'fixture' }, workPackage,
    { originalEstimate: 1.0001 }), /whole-second precision/);
  assert.equal(calls.length, 0);
  assert.equal(await context.updateOpenProjectWorkPackage(config, { token: 'fixture' }, workPackage,
    { originalEstimate: 1.5, remainingEstimate: null }), undefined);
  assert.deepEqual(JSON.parse(calls[0].options.body), { lockVersion: 2, estimatedTime: 'PT5400S', remainingTime: null });
  for (const estimatedTime of ['PT1H', 'PT1H30M0.25S']) {
    const rejected = harness([{ body: { id: 41, estimatedTime } }], durations);
    assert.match(await rejected.context.updateOpenProjectWorkPackage(config, { token: 'fixture' }, workPackage,
      { originalEstimate: 1.5 }), /did not confirm the update for work package 41/);
    assert.equal(rejected.calls.length, 1);
  }
});

test('OpenProject sends and confirms whole-number story points including zero', async () => {
  const { context, calls } = harness([{ body: { id: 41, storyPoints: 0 } }]);
  const workPackage = { id: 41, lockVersion: 2 };
  assert.match(await context.updateOpenProjectWorkPackage(config, { token: 'fixture' }, workPackage,
    { estimate: 0.5 }), /whole numbers/);
  assert.equal(calls.length, 0);
  await context.updateOpenProjectWorkPackage(config, { token: 'fixture' }, workPackage, { estimate: 0 });
  assert.deepEqual(JSON.parse(calls[0].options.body), { lockVersion: 2, storyPoints: 0 });
});


test('OpenProject write-back excludes deleted cards and rechecks deletion before writing', async () => {
  const source = fs.readFileSync(path.join(root, 'server/lib/listSyncWriteBack.js'), 'utf8');
  const start = source.indexOf('export async function writeBackToOpenProject');
  const end = source.indexOf('export async function writeBackToJira', start);
  const card = { _id: 'card', syncExternalId: '41', title: 'Edited', syncLastSource: { title: 'Original' } };
  const remote = { id: 41 };
  for (const deletedBeforeRead of [true, false]) {
    let deleted = deletedBeforeRead;
    let writes = 0;
    const context = {
      ...require('../models/lib/listSyncWriteBack'),
      ...require('../models/lib/exactFieldSelector'),
      require: name => require(path.join(root, name)),
      isSandstormServer: () => false,
      parseOpenProject: () => ({ tasks: [{ externalId: '41', title: 'Original' }] }),
      fieldReadContext: { exit: callback => callback() },
      Cards: {
        find: selector => ({ fetchAsync: async () => deleted && selector.deletedAt === null ? [] : [card] }),
        findOneAsync: async selector => deleted && selector.deletedAt === null ? null : card,
      },
      addOpenProjectTimeEntry() {}, removeOpenProjectTimeEntry() {}, updateOpenProjectTimeEntry() {},
    };
    vm.runInNewContext(source.slice(start, end).replace(/^export /, ''), context);
    await context.writeBackToOpenProject({
      source: { type: 'openproject', writeBack: true, writeBackSince: new Date(), fields: ['title'] },
      list: { _id: 'list', boardId: 'board' }, sourceKey: 'fixture', assertCurrent: async () => {},
      readOpenProject: async () => ({ _embedded: { elements: [remote] } }),
      writeOpenProject: async (config, credential, item, body, stillCurrent) => {
        assert.equal(deletedBeforeRead, false);
        assert.equal(body.title, 'Edited');
        deleted = true;
        if (await stillCurrent()) writes += 1;
      },
    });
    assert.equal(writes, 0);
  }
});

test('OpenProject reads work package independent planning from the selected project', async () => {
  const { readOpenProjectPlanningCatalog, readOpenProjectPlanning } = await import('../models/lib/apiImport/openproject.js');
  const planning = require('../models/lib/listSyncPlanning');
  const collection = elements => ({ body: { total: elements.length, _embedded: { elements } } });
  const { context, calls } = harness([
    { body: { id: 12 } }, collection([]),
    collection([
      { id: 8, name: 'Owned sprint', _links: { definingWorkspace: { href: '/api/v3/projects/12' } } },
      { id: 9, name: 'Shared sprint', _links: { definingWorkspace: { href: '/api/v3/workspaces/13' } } },
    ]),
    collection([{ id: 90, name: 'Available version', status: 'closed' }]),
  ], { readOpenProjectPlanningCatalog, readOpenProjectPlanning });
  const fields = ['sprint', 'releases'];
  const raw = await context.fetchOpenProjectWorkPackages({ ...config, fields }, { token: 'test' });
  assert.equal(new URL(calls[3].url).pathname, '/api/v3/projects/12/versions');
  assert.equal(new URL(calls[2].url).pathname, '/api/v3/projects/12/sprints');
  assert.deepEqual(planning.sourceProjectPlanning('openproject', raw, fields)
    .map(({ kind, recordId }) => [kind, recordId]), [['sprint', '8'], ['sprint', '9'], ['release', '90']]);
});


test('OpenProject reads the project catalog only for selected title-only planning on a filtered list', async () => {
  const { readOpenProjectPlanning, readOpenProjectPlanningCatalog } = await import('../models/lib/apiImport/openproject.js');
  const item = wp(1, 'Named version');
  item._links.version = { title: 'Release' };
  const { context, calls } = harness([
    { body: { total: 1, _embedded: { elements: [item] } } },
    { body: { id: 8 } },
    { body: { total: 1, _embedded: { elements: [{ id: 9, name: 'Release' }] } } },
  ], { readOpenProjectPlanning, readOpenProjectPlanningCatalog });
  const result = await context.fetchOpenProjectWorkPackages({
    ...config, fields: ['sprint', 'releases'], statusId: '4',
  }, { token: 'test' });
  assert.equal(result.openProjectPlanningCatalog, undefined);
  assert.equal(result.openProjectPlanningLookup.versions[0].id, 9);
  assert.deepEqual(calls.map(call => new URL(call.url).pathname), [
    '/api/v3/projects/demo-project/work_packages',
    '/api/v3/projects/demo-project',
    '/api/v3/projects/8/versions',
  ]);
});


test('OpenProject filtered Sync uses embedded planning without fetching a project catalog', async () => {
  const { readOpenProjectPlanning } = await import('../models/lib/apiImport/openproject.js');
  const { sourcePlanning } = require('../models/lib/listSyncPlanning');
  const item = wp(1, 'Embedded planning');
  item._links.sprint = { title: 'Sprint' };
  item._links.version = { title: 'Release' };
  item._embedded = { sprint: { id: 8, name: 'Sprint' }, version: { id: 9, name: 'Release' } };
  const { context, calls } = harness([
    { body: { total: 1, _embedded: { elements: [item] } } },
  ], { readOpenProjectPlanning });
  const fields = ['sprint', 'releases'];
  const result = await context.fetchOpenProjectWorkPackages({ ...config, fields, statusId: '4' }, { token: 'test' });
  assert.equal(result.openProjectPlanningLookup, undefined);
  assert.equal(calls.length, 1);
  const planning = sourcePlanning('openproject', result, fields).get('1');
  assert.equal(planning.sprint.recordId, '8');
  assert.equal(planning.releases[0].recordId, '9');
});

test('OpenProject status write-back uses a unique transition from the versioned edit form', async () => {
  const credential = { token: 'fixture' };
  const workPackage = { id: 41, lockVersion: 7 };
  const choice = { href: '/api/v3/statuses/6', title: 'Done' };
  const form = links => ({ body: { _embedded: { schema: {
    status: { writable: true, _links: { allowedValues: links }, _embedded: { allowedValues: [
      { name: 'Done', _links: { self: { href: choice.href } } },
    ] } },
  } } } });
  const { context, calls } = harness([form([choice]), { body: workPackage }, { body: { id: 41, _links: { status: choice } } }]);
  await context.updateOpenProjectWorkPackage(config, credential, workPackage, { status: 'Done' });
  assert.deepEqual(calls.map(call => [new URL(call.url).pathname, call.options.method || 'GET', call.options.body ? JSON.parse(call.options.body) : undefined]), [
    ['/api/v3/work_packages/41/form', 'POST', { lockVersion: 7 }],
    ['/api/v3/work_packages/41', 'GET', undefined],
    ['/api/v3/work_packages/41', 'PATCH', { lockVersion: 7, _links: { status: { href: choice.href } } }],
  ]);
  const ambiguous = harness([form([{ ...choice, href: '/api/v3/statuses/7' }])]);
  assert.match(await ambiguous.context.updateOpenProjectWorkPackage(config, credential, workPackage,
    { status: 'Done' }), /unique allowed transition/);
  assert.equal(ambiguous.calls.length, 1);
  const independent = harness([form([]), { body: { id: 41, subject: 'Renamed' } }]);
  assert.match(await independent.context.updateOpenProjectWorkPackage(config, credential, workPackage,
    { status: 'Unavailable', title: 'Renamed' }), /unique allowed transition/);
  assert.deepEqual(JSON.parse(independent.calls[1].options.body), { lockVersion: 7, subject: 'Renamed' });
  const stale = harness([form([choice])]);
  await stale.context.updateOpenProjectWorkPackage(config, credential, workPackage, { status: 'Done' }, async () => false);
  assert.equal(stale.calls.length, 1);
  await assert.rejects(context.updateOpenProjectWorkPackage({ ...config, statusId: '4' }, credential, workPackage,
    { status: 'Done' }), /unfiltered list/);
  assert.equal(calls.length, 3);
});

test('OpenProject read-only work packages allow status edits without sending other changes', async () => {
  const credential = { token: 'fixture' };
  const workPackage = { id: 41, lockVersion: 7, readonly: true };
  const status = { href: '/api/v3/statuses/6' };
  const { context, calls } = harness([
    { body: { _embedded: { schema: { status: { writable: true, _links: {
      allowedValues: [{ ...status, title: 'Done' }],
    } } } } } },
    { body: workPackage },
    { body: { id: 41, _links: { status } } },
  ]);
  assert.match(await context.updateOpenProjectWorkPackage(config, credential, workPackage,
    { title: 'Local edit', assignee: '/api/v3/users/9' }), /only allows status changes/);
  assert.equal(calls.length, 0);
  assert.match(await context.updateOpenProjectWorkPackage(config, credential, workPackage,
    { title: 'Local edit', status: 'Done' }), /only allows status changes/);
  assert.deepEqual(calls.filter(call => call.options.body).map(call => JSON.parse(call.options.body)), [
    { lockVersion: 7 }, { lockVersion: 7, _links: { status } },
  ]);
});

test('OpenProject confirms a linked status collection choice through the versioned edit form', async () => {
  const { openProjectWorkspaceResourceChoices } = await import('../models/lib/apiImport/openproject.js');
  const status = { href: '/api/v3/statuses/4' };
  const initial = { body: { _type: 'Form', _embedded: { schema: {
    status: { writable: true, _links: { allowedValues: { href: '/api/v3/statuses' } } },
  } } } };
  const catalog = { body: { _type: 'Collection', total: 1, count: 1, _embedded: { elements: [
    { _type: 'Status', id: 4, name: 'Ready', _links: { self: status } },
  ] } } };
  for (const allowed of [true, false]) {
    const confirmed = allowed ? { body: { _type: 'Form', _embedded: {
      validationErrors: {}, payload: { _links: { status } },
    } } } : { status: 422 };
    const { context, calls } = harness([initial, catalog, confirmed, ...(allowed ? [{ body: { id: 41 } }] : []), {
      body: { id: 41, subject: 'Independent edit', ...(allowed ? { _links: { status } } : {}) },
    }], { openProjectWorkspaceResourceChoices });
    const warning = await context.updateOpenProjectWorkPackage(config, { token: 'fixture' }, { id: 41, lockVersion: 7 },
      { status: 'Ready', title: 'Independent edit' });
    assert.deepEqual(calls.map(call => call.options.method || 'GET'), ['POST', 'GET', 'POST', ...(allowed ? ['GET'] : []), 'PATCH']);
    assert.deepEqual(JSON.parse(calls.at(-1).options.body), {
      lockVersion: 7, subject: 'Independent edit', ...(allowed ? { _links: { status } } : {}),
    });
    if (allowed) assert.equal(warning, undefined);
    else assert.match(warning, /did not confirm the requested status transition/);
  }
});

test('OpenProject Sync confirms prefixed status and type choices', async () => {
  const { openProjectWorkspaceResourceChoices, openProjectPriorityChoices } = await import('../models/lib/apiImport/openproject.js');
  const prefix = '/tracker';
  const source = { ...config, url: new URL(prefix, config.url).href };
  const workPackage = { id: 41, lockVersion: 7, _links: { project: { href: prefix + '/api/v3/workspaces/10' } } };
  for (const [field, resource, kind, path] of [
    ['status', 'statuses', 'Status', '/api/v3/statuses'],
    ['priority', 'priorities', 'Priority', '/api/v3/priorities'],
    ['type', 'types', 'Type', '/api/v3/workspaces/10/types'],
  ]) {
    const href = '/api/v3/' + resource + '/4';
    const links = { [field]: { href: source.url + href + '/' } };
    const initial = { body: { _type: 'Form', _embedded: { schema: {
      [field]: { writable: true, _links: { allowedValues: { href: source.url + path + '/' } } },
    } } } };
    const catalog = { body: { _type: 'Collection', total: 1, count: 1, _embedded: { elements: [
      { _type: kind, id: 4, name: 'Selected', isActive: true, _links: { self: links[field] } },
    ] } } };
    const preview = { body: { _type: 'Form', _embedded: {
      schema: { dueDate: { type: 'Date' } }, payload: { _links: links }, validationErrors: {},
    } } };
    const { context, calls } = harness([initial, catalog, ...(field === 'priority' ? [] : [preview]),
      { body: workPackage }, { body: { id: 41, _links: links } }],
    { openProjectWorkspaceResourceChoices, openProjectPriorityChoices });
    assert.equal(await context.updateOpenProjectWorkPackage(source, { token: 'fixture' }, workPackage,
      { [field]: 'Selected' }), undefined, field);
    assert.equal(new URL(calls[1].url).pathname, prefix + path);
    assert.deepEqual(JSON.parse(calls.at(-1).options.body), { lockVersion: 7, _links: { [field]: { href } } });
  }
});

test('OpenProject Sync writes prefixed assignee and responsible choices only after confirmation', async () => {
  const prefix = '/tracker';
  const source = { ...config, url: new URL(prefix, config.url).href };
  const assignee = { href: '/api/v3/users/9' };
  const responsible = { href: '/api/v3/groups/10' };
  const form = (field, href, id = 41, project = 5) => ({ body: { _type: 'Form', _embedded: {
    schema: { [field]: { writable: true } }, payload: { id, _links: { [field]: { href }, project: { href: source.url + '/api/v3/workspaces/' + project } } },
  } } });
  const upstream = { id: 41, lockVersion: 7, _links: { assignee: null, responsible: { href: null }, project: { href: '/api/v3/projects/5' } } };
  for (const mode of ['allowed', 'absolute', 'foreign', 'rejected', 'changed', 'wrong-preview', 'wrong-project']) {
    const allowed = ['allowed', 'absolute'].includes(mode);
    const receiptBase = mode === 'absolute' ? source.url : prefix;
    const current = { ...upstream, _links: { ...upstream._links,
      responsible: mode === 'changed' ? { href: prefix + '/api/v3/users/11' } : null,
    } };
    const saved = { assignee: { href: receiptBase + assignee.href } };
    if (allowed) saved.responsible = { href: receiptBase + responsible.href };
    const { context, calls } = harness([
      form('assignee', receiptBase + assignee.href),
      form('responsible', (mode === 'rejected' ? '/other' : mode === 'foreign' ? 'https://other.example.test/tracker' : receiptBase) + responsible.href, mode === 'wrong-preview' ? 42 : 41, mode === 'wrong-project' ? 6 : 5),
      { body: current },
      { body: { id: 41, _links: saved } },
    ]);
    const warning = await context.updateOpenProjectWorkPackage(source, { token: 'fixture' },
      upstream, { assignee: assignee.href, responsible: responsible.href });
    assert.equal(calls.at(-1).options.method, 'PATCH');
    assert.deepEqual(JSON.parse(calls.at(-1).options.body), {
      lockVersion: 7, _links: { assignee, ...(allowed ? { responsible } : {}) },
    });
    if (allowed) assert.equal(warning, undefined);
    else assert.match(warning, mode === 'changed' ? /responsible assignment changed before write-back/
      : /did not allow this responsible assignment/);
  }

  const moved = harness([
    form('responsible', source.url + responsible.href),
    { body: { ...upstream, _links: { ...upstream._links, project: { href: '/api/v3/workspaces/6' } } } },
  ]);
  assert.match(await moved.context.updateOpenProjectWorkPackage(source, { token: 'fixture' },
    upstream, { responsible: responsible.href }), /moved to a different project/);
  assert.deepEqual(moved.calls.map(call => call.options.method || 'GET'), ['POST', 'GET']);

  for (const project of [undefined, { href: null }, { href: 'https://other.example.test/api/v3/projects/5' }]) {
    const unconfirmed = harness([
      form('responsible', source.url + responsible.href),
      { body: { ...upstream, _links: { ...upstream._links, project } } },
    ]);
    assert.match(await unconfirmed.context.updateOpenProjectWorkPackage(source, { token: 'fixture' },
      upstream, { responsible: responsible.href, title: 'Local edit' }), /did not confirm the work package project/);
    assert.deepEqual(unconfirmed.calls.map(call => call.options.method || 'GET'), ['POST', 'GET']);
  }

  const wrongReceipt = harness([{ body: {
    id: 41, subject: 'Renamed', _links: { project: { href: '/api/v3/workspaces/6' } },
  } }]);
  assert.match(await wrongReceipt.context.updateOpenProjectWorkPackage(source, { token: 'fixture' },
    upstream, { title: 'Renamed' }), /did not confirm the update/);
});

test('OpenProject priority write-back ignores choices outside the priority resource', async () => {
  const credential = { token: 'fixture' };
  const workPackage = { id: 41, lockVersion: 7 };
  const { context, calls } = harness([{ body: { _embedded: { schema: {
    priority: { writable: true, _links: { allowedValues: [{ href: '/api/v3/statuses/6', title: 'High' }] } },
  } } } }]);
  assert.match(await context.updateOpenProjectWorkPackage(config, credential, workPackage, { priority: 'High' }),
    /priority as a unique allowed value/);
  assert.equal(calls.length, 1);
});

test('OpenProject priority write-back uses the advertised collection and skips inactive choices', async () => {
  const { openProjectPriorityChoices } = await import('../models/lib/apiImport/openproject.js');
  const { sameCustomChoice } = await import('../models/lib/openProjectApiExport.js');
  const credential = { token: 'fixture' };
  const workPackage = { id: 41, lockVersion: 7 };
  const href = '/api/v3/priorities/4';
  const form = { body: { _embedded: { schema: {
    priority: { writable: true, _links: { allowedValues: { href: '/api/v3/priorities' } } },
  } } } };
  const catalog = isActive => ({ body: { _type: 'Collection', count: 1, total: 1, _embedded: { elements: [
    { _type: 'Priority', id: 4, name: 'High', isActive, _links: { self: { href } } },
  ] } } });
  const valid = harness([form, catalog(true), { body: workPackage }, { body: { id: 41, _links: { priority: { href } } } }],
    { openProjectPriorityChoices, sameCustomChoice });
  assert.equal(await valid.context.updateOpenProjectWorkPackage(config, credential, workPackage, { priority: 'High' }), undefined);
  assert.equal(new URL(valid.calls[1].url).pathname, '/api/v3/priorities');
  assert.deepEqual(JSON.parse(valid.calls[3].options.body), { lockVersion: 7, _links: { priority: { href } } });
  const inactive = harness([form, catalog(false)], { openProjectPriorityChoices });
  assert.match(await inactive.context.updateOpenProjectWorkPackage(config, credential, workPackage, { priority: 'High' }),
    /unique allowed value/);
  assert.equal(inactive.calls.length, 2);

  const inactivePriority = catalog(false).body._embedded.elements[0];
  const embedded = harness([{ body: { _embedded: { schema: {
    priority: { writable: true, _links: { allowedValues: [{ href, title: 'High' }] },
      _embedded: { allowedValues: [inactivePriority] } },
  } } } }]);
  assert.match(await embedded.context.updateOpenProjectWorkPackage(config, credential, workPackage, { priority: 'High' }),
    /unique allowed value/);
  assert.equal(embedded.calls.length, 1);

  const { readOpenProjectLinkTitles } = await import('../models/lib/apiImport/openproject.js');
  const unnamed = harness([{ body: { _embedded: { schema: {
    priority: { writable: true, _links: { allowedValues: [{ href }] } },
  } } } }, { body: inactivePriority }], { readOpenProjectLinkTitles });
  assert.match(await unnamed.context.updateOpenProjectWorkPackage(config, credential, workPackage, { priority: 'High' }),
    /unique allowed value/);
  assert.equal(unnamed.calls.length, 2);
});

test('OpenProject writes a work package type only after the versioned form confirms it', async () => {
  const credential = { token: 'fixture' };
  const workPackage = { id: 41, lockVersion: 7, _links: { type: { href: '/api/v3/types/5' } } };
  const href = '/api/v3/types/6';
  const type = { href };
  const choices = { body: { _embedded: { schema: {
    type: { writable: true, _links: { allowedValues: [{ href, title: 'Bug' }] } },
  } } } };
  const confirmed = schema => ({ body: { _type: 'Form', _embedded: {
    schema, validationErrors: {}, payload: { _links: { type } },
  } } });
  const valid = harness([choices, confirmed({ dueDate: { type: 'Date' } }),
    { body: workPackage }, { body: { id: 41, _links: { type } } }]);
  assert.equal(await valid.context.updateOpenProjectWorkPackage(config, credential, workPackage, { type: 'Bug' }), undefined);
  assert.deepEqual(valid.calls.map(call => [call.options.method || 'GET', call.options.body && JSON.parse(call.options.body)]), [
    ['POST', { lockVersion: 7 }],
    ['POST', { lockVersion: 7, _links: { type } }],
    ['GET', undefined],
    ['PATCH', { lockVersion: 7, _links: { type } }],
  ]);
  const changed = harness([choices, confirmed({ dueDate: { type: 'Date' } }), {
    body: { ...workPackage, _links: { type: { href: '/api/v3/types/8' } } },
  }]);
  assert.match(await changed.context.updateOpenProjectWorkPackage(config, credential, workPackage,
    { type: 'Bug', title: 'Independent edit' }), /type changed before write-back/);
  assert.deepEqual(changed.calls.map(call => call.options.method || 'GET'), ['POST', 'POST', 'GET']);
  const incompatible = harness([choices, confirmed({ date: { type: 'Date' } }),
    { body: { id: 41, subject: 'Independent edit' } }]);
  assert.match(await incompatible.context.updateOpenProjectWorkPackage(config, credential, workPackage,
    { type: 'Bug', title: 'Independent edit' }), /compatible work package type/);
  assert.deepEqual(JSON.parse(incompatible.calls[2].options.body), { lockVersion: 7, subject: 'Independent edit' });
  const filtered = harness([]);
  await assert.rejects(filtered.context.updateOpenProjectWorkPackage({ ...config, filterId: '4' },
    credential, workPackage, { type: 'Bug' }), /unfiltered list/);
  assert.equal(filtered.calls.length, 0);
});

test('OpenProject confirms a type from the destination workspace collection before writing it', async () => {
  const { openProjectWorkspaceResourceChoices } = await import('../models/lib/apiImport/openproject.js');
  const credential = { token: 'fixture' };
  const workPackage = { id: 41, lockVersion: 7, _links: { project: { href: '/api/v3/workspaces/10' } } };
  const type = { href: '/api/v3/types/6' };
  const choices = workspace => ({ body: { _embedded: { schema: {
    type: { writable: true, _links: { allowedValues: { href: `/api/v3/workspaces/${workspace}/types` } } },
  } } } });
  const catalog = { body: { _type: 'Collection', total: 1, count: 1, _embedded: { elements: [
    { _type: 'Type', id: 6, name: 'Bug', _links: { self: type } },
  ] } } };
  const confirmed = { body: { _type: 'Form', _embedded: {
    schema: { dueDate: { type: 'Date' } }, validationErrors: {}, payload: { _links: { type } },
  } } };
  const valid = harness([choices(10), catalog, confirmed, { body: workPackage }, { body: { id: 41, _links: { type } } }],
    { openProjectWorkspaceResourceChoices });
  assert.equal(await valid.context.updateOpenProjectWorkPackage(config, credential, workPackage, { type: 'Bug' }), undefined);
  assert.deepEqual(valid.calls.map(call => call.options.method || 'GET'), ['POST', 'GET', 'POST', 'GET', 'PATCH']);
  assert.deepEqual(JSON.parse(valid.calls.at(-1).options.body), { lockVersion: 7, _links: { type } });
  const foreign = harness([choices(11)]);
  assert.match(await foreign.context.updateOpenProjectWorkPackage(config, credential, workPackage, { type: 'Bug' }),
    /unique allowed value/);
  assert.equal(foreign.calls.length, 1);
});

test('OpenProject writes a category from the current workspace edit form', async () => {
  const { sameCustomChoice } = await import('../models/lib/openProjectApiExport.js');
  const { openProjectCategoryLinks } = await import('../models/lib/apiImport/openproject.js');
  const workPackage = { id: 41, lockVersion: 7, _links: { category: null, project: { href: '/api/v3/workspaces/10' } } };
  const href = '/api/v3/categories/12';
  const catalog = { body: { _type: 'Collection', total: 1, count: 1, _embedded: { elements: [
    { _type: 'Category', id: 12, name: 'Operations', _links: { self: { href } } },
  ] } } };
  const form = path => ({ body: { _type: 'Form', _embedded: { schema: {
    category: { writable: true, _links: { allowedValues: { href: path } } },
  } } } });
  const path = '/api/v3/workspaces/10/categories';
  const allowed = harness([form(path), catalog, { body: workPackage }, { body: { id: 41, _links: { category: { href } } } }],
    { openProjectCategoryLinks, sameCustomChoice });
  await allowed.context.updateOpenProjectWorkPackage(config, { token: 'fixture' }, workPackage, { category: 'Operations' });
  assert.equal(new URL(allowed.calls[1].url).pathname, path);
  assert.deepEqual(JSON.parse(allowed.calls[3].options.body), { lockVersion: 7, _links: { category: { href } } });
  const changed = harness([form(path), catalog,
    { body: { ...workPackage, _links: { ...workPackage._links, category: { href: '/api/v3/categories/13' } } } }],
    { openProjectCategoryLinks, sameCustomChoice });
  assert.match(await changed.context.updateOpenProjectWorkPackage(config, { token: 'fixture' }, workPackage,
    { category: 'Operations' }), /categories changed before write-back/);
  assert.equal(changed.calls.length, 3);
  assert.equal(new URL(changed.calls[2].url).pathname, '/api/v3/work_packages/41');
  assert.equal(changed.calls[2].options.method ?? 'GET', 'GET');

  const prefix = '/tracker';
  const prefixed = harness([form(prefix + path), { body: { _type: 'Collection', total: 1, count: 1,
    _embedded: { elements: [{ _type: 'Category', id: 12, name: 'Operations',
      _links: { self: { href: prefix + href }, project: { href: prefix + '/api/v3/projects/10' } } }] },
  } }, { body: workPackage }, { body: { id: 41, _links: { category: { href: prefix + href } } } }],
  { openProjectCategoryLinks, sameCustomChoice });
  const response = await prefixed.context.updateOpenProjectWorkPackage({ ...config, url: new URL(prefix, config.url).href },
    { token: 'fixture' }, workPackage, { category: 'Operations' });
  assert.equal(response, undefined);
  assert.equal(new URL(prefixed.calls[1].url).pathname, prefix + path);
  assert.deepEqual(JSON.parse(prefixed.calls[3].options.body), { lockVersion: 7, _links: { category: { href } } });

  const foreign = harness([form('/api/v3/workspaces/11/categories')]);
  assert.match(await foreign.context.updateOpenProjectWorkPackage(config, { token: 'fixture' }, workPackage,
    { category: 'Operations' }), /not report this category/);
  assert.equal(foreign.calls.length, 1);
});

test('OpenProject single-category write-back supports singleton collections and protects multiple assignments', async () => {
  const { sameCustomChoice } = await import('../models/lib/openProjectApiExport.js');
  const href = '/api/v3/categories/12';
  const existing = { href: '/api/v3/categories/11' };
  const form = required => ({ body: { _type: 'Form', _embedded: { schema: {
    categories: { writable: true, required, _links: { allowedValues: [{ href, title: 'Operations' }] } },
  } } } });
  for (const [current, category, expected] of [[[], 'Operations', [{ href }]], [[existing], null, []]]) {
    const workPackage = { id: 41, lockVersion: 7, _links: { categories: current } };
    const accepted = harness([form(false), { body: workPackage }, { body: { id: 41, _links: { categories: expected } } }], { sameCustomChoice });
    assert.equal(await accepted.context.updateOpenProjectWorkPackage(config, { token: 'fixture' }, workPackage, { category }), undefined);
    assert.deepEqual(JSON.parse(accepted.calls[2].options.body), { lockVersion: 7, _links: { categories: expected } });
    const unconfirmed = harness([form(false), { body: workPackage }, { body: { id: 41, _links: { categories: current } } }], { sameCustomChoice });
    assert.match(await unconfirmed.context.updateOpenProjectWorkPackage(config, { token: 'fixture' }, workPackage, { category }),
      /did not confirm the update/);
  }
  for (const [categories, required] of [[[existing, { href }], false], [[existing], true], [undefined, false]]) {
    const workPackage = { id: 41, lockVersion: 7, _links: { categories } };
    const refused = harness([form(required)]);
    assert.match(await refused.context.updateOpenProjectWorkPackage(config, { token: 'fixture' }, workPackage, { category: null }),
      /single category or an empty category list|writable and optional/);
    assert.equal(refused.calls.length, 1);
  }
});

test('OpenProject writes or clears a budget through the current project edit form', async () => {
  const { openProjectBudgetLinks } = await import('../models/lib/apiImport/openproject.js');
  const { sameCustomChoice } = await import('../models/lib/openProjectApiExport.js');
  const budgetPath = '/api/v3/projects/10/budgets';
  const href = '/api/v3/budgets/12';
  const workPackage = { id: 41, lockVersion: 7, _links: { project: { href: '/api/v3/workspaces/10' } } };
  const form = (path, writable = true) => ({ body: { _embedded: { schema: {
    budget: { writable, required: false, _links: { allowedValues: { href: path } } },
  } } } });
  const catalog = { body: { _type: 'Collection', total: 1, count: 1, _embedded: { elements: [
    { _type: 'Budget', subject: 'Operations', id: 12, _links: { self: { href } } },
  ] } } };
  const confirmed = href => ({ body: { id: 41, _links: { budget: { href } } } });
  const credential = { token: 'fixture' };
  const valid = harness([form(budgetPath), catalog, { body: workPackage }, confirmed(href)], { openProjectBudgetLinks, sameCustomChoice });
  assert.equal(await valid.context.updateOpenProjectWorkPackage(config, credential, workPackage, { budget: 'Operations' }), undefined);
  assert.equal(new URL(valid.calls[1].url).pathname, budgetPath);
  assert.deepEqual(JSON.parse(valid.calls[3].options.body), { lockVersion: 7, _links: { budget: { href } } });
  const prefix = '/tracker';
  const prefixedConfig = { ...config, url: new URL(prefix, config.url).href };
  const prefixedPackage = { ...workPackage, _links: { project: { href: prefix + workPackage._links.project.href } } };
  const prefixedCatalog = { body: { ...catalog.body, _embedded: { elements: [
    { ...catalog.body._embedded.elements[0], _links: { self: { href: prefix + href } } },
  ] } } };
  const prefixed = harness([form(prefix + budgetPath), prefixedCatalog, { body: prefixedPackage }, confirmed(prefix + href)],
    { openProjectBudgetLinks, sameCustomChoice });
  assert.equal(await prefixed.context.updateOpenProjectWorkPackage(prefixedConfig, credential, prefixedPackage,
    { budget: 'Operations' }), undefined);
  assert.equal(new URL(prefixed.calls[1].url).pathname, prefix + budgetPath);
  assert.deepEqual(JSON.parse(prefixed.calls[3].options.body), { lockVersion: 7, _links: { budget: { href } } });
  const clear = harness([form(budgetPath), { body: workPackage }, confirmed(null)], { sameCustomChoice });
  await clear.context.updateOpenProjectWorkPackage(config, credential, workPackage, { budget: null });
  assert.deepEqual(JSON.parse(clear.calls[2].options.body), { lockVersion: 7, _links: { budget: { href: null } } });
  const foreign = harness([form('/api/v3/projects/11/budgets')]);
  assert.match(await foreign.context.updateOpenProjectWorkPackage(config, credential, workPackage, { budget: 'Operations' }),
    /not report this budget/);
  assert.equal(foreign.calls.length, 1);
});

test('Jira Sync discovers and reads one Start date field on Cloud and Data Center', async () => {
  const { addIssueDueDates } = require('../models/lib/listSyncIssueDueDates');
  const field = { id: 'customfield_105', name: 'Start date', schema: { type: 'date' } };
  const issues = [
    { key: 'DEMO-1', fields: { [field.id]: '2028-02-29', duedate: '2028-03-01', security: null } },
    { key: 'DEMO-2', fields: { [field.id]: null, security: null } },
    { key: 'DEMO-3', fields: { security: null } },
  ];
  for (const [url, version, result] of [
    ['https://demo.atlassian.net', 3, { issues, isLast: true }],
    ['https://jira.example.test', 2, { issues, startAt: 0, total: issues.length }],
  ]) {
    const source = { url, projectKey: 'DEMO', fields: ['startDate'] };
    const { context, calls } = harness([{ body: [field] }, { body: result }]);
    const raw = await context.fetchJiraIssues(source, { token: 'fixture', username: 'test@example.test' });
    assert.equal(new URL(calls[0].url).pathname, `/rest/api/${version}/field`);
    assert.match(new URL(calls[1].url).searchParams.get('fields'), /customfield_105/);
    const tasks = issues.map(issue => ({ externalId: issue.key }));
    assert.deepEqual(addIssueDueDates('jira', raw, tasks, 'startDate'), [
      { externalId: 'DEMO-1', startDate: '2028-02-29', startDateMapping: field.id },
      { externalId: 'DEMO-2', startDate: '', startDateMapping: field.id }, tasks[2],
    ]);
    const ambiguous = harness([{ body: [field, { ...field, id: 'customfield_106' }] }]);
    await assert.rejects(ambiguous.context.fetchJiraIssues(source, { token: 'fixture', username: 'test@example.test' }),
      /one visible date field/);
    assert.equal(ambiguous.calls.length, 1);
  }
  assert.throws(() => addIssueDueDates('jira', { jiraStartDateFieldId: field.id,
    issues: [{ key: 'DEMO-1', fields: { [field.id]: '2028-02-30' } }] }, [], 'startDate'), /invalid start date/);
});

test('Jira start date writes require edit metadata and an unchanged remote field', async () => {
  const field = 'customfield_105';
  const issue = { id: '10', key: 'DEMO-1', fields: { [field]: '2028-02-29' } };
  const credential = { token: 'fixture' };
  const source = { url: 'https://jira.example.test', projectKey: 'DEMO' };
  const metadata = (operations, required = false) => ({ body: {
    fields: { [field]: { schema: { type: 'date' }, operations, required } },
  } });
  const extras = { require };
  for (const [responses, value, expected, skippedStartDate = false] of [
    [[metadata(['set']), { body: issue }, { status: 204 }, { body: { ...issue, fields: {
      [field]: '2028-03-04', project: { key: 'DEMO' },
    } } }], '2028-03-04', true],
    [[metadata(['set']), { body: { ...issue, fields: { [field]: '2028-03-02' } } }], '2028-03-04', false, true],
    [[metadata([])], '2028-03-04', false, true],
    [[metadata(['set'], true)], null, false, true],
  ]) {
    const { context, calls } = harness(responses, extras);
    const result = await context.updateJiraIssue(source, credential, issue, { [field]: value }, async () => true, undefined, field);
    assert.deepEqual({ ...result }, { updated: expected, skippedStartDate });
    assert.equal(calls.some(call => call.options.method === 'PUT'), expected);
  }
  const current = { ...issue, fields: { ...issue.fields, summary: 'Old' } };
  const { context, calls } = harness([{ status: 404 }, { body: current }, { status: 204 },
    { body: { ...current, fields: { summary: 'New', project: { key: 'DEMO' } } } }], extras);
  const updated = await context.updateJiraIssue(source, credential, current, {
    summary: 'New', [field]: '2028-03-04',
  }, async () => true, undefined, field);
  assert.deepEqual({ ...updated }, { updated: true, skippedStartDate: true });
  assert.deepEqual(JSON.parse(calls[2].options.body), { fields: { summary: 'New' } });

});

test('Jira confirms Start and due date clears independently on the same issue', async () => {
  const field = 'customfield_105';
  const source = { url: 'https://jira.example.test', projectKey: 'DEMO' };
  const issue = { id: '10', key: 'DEMO-1', fields: { [field]: '2028-02-29', duedate: '2028-03-05' } };
  const editableDate = { schema: { type: 'date' }, operations: ['set'], required: false };
  const metadata = { body: { fields: { [field]: editableDate, duedate: editableDate } } };
  for (const [dates, project, startConfirmed, dueConfirmed] of [
    [{ [field]: null, duedate: null }, 'DEMO', true, true],
    [{ [field]: null }, 'DEMO', true, false],
    [{ [field]: '2028-02-29', duedate: null }, 'DEMO', false, true],
    [{ [field]: null, duedate: null }, 'OTHER', false, false],
  ]) {
    const saved = { ...issue, fields: { ...dates, project: { key: project } } };
    const { context, calls } = harness([metadata, { body: issue }, { status: 204 }, { body: saved }], { require });
    const result = await context.updateJiraIssue(source, { token: 'fixture' }, issue,
      { [field]: null, duedate: null }, async () => true, undefined, field);
    assert.equal(result.skippedStartDate, !startConfirmed);
    assert.equal(Boolean(result.skippedDueDate), !dueConfirmed);
    assert.equal(new URL(calls[3].url).searchParams.get('fields'), `duedate,${field},project`);
  }
});

test('Jira confirms ordinary label edits while allowing unrelated remote labels', async () => {
  const source = { url: 'https://jira.example.test', projectKey: 'DEMO' };
  const issue = { id: '10', key: 'DEMO-1' };
  const row = labels => ({ body: { ...issue, fields: { project: { key: 'DEMO' }, labels } } });
  const operations = [{ add: 'local' }, { remove: 'obsolete' }];
  const run = async (responses, expected, methods) => {
    const { context, calls } = harness(responses, { require: () => require('../models/lib/jiraLabelWriteBack') });
    assert.equal(await context.updateJiraIssueLabels(source, { token: 'fixture' }, issue, operations, async () => true), expected);
    assert.deepEqual(calls.map(call => call.options.method || 'GET'), methods);
    if (methods.includes('PUT')) assert.deepEqual(JSON.parse(calls[1].options.body), { update: { labels: operations } });
  };
  const current = row(['obsolete', 'remote']);
  await run([current, { status: 204 }, row(['local', 'remote', 'concurrent'])], true, ['GET', 'PUT', 'GET']);
  await run([current, { status: 204 }, row(['obsolete', 'local'])], false, ['GET', 'PUT', 'GET']);
  await run([current, { status: 204 }, { status: 403 }], false, ['GET', 'PUT', 'GET']);
  await run([row(['local'])], true, ['GET']);
});

test('Jira verifies each saved component and affected version assignment independently', async () => {
  const component = { id: '2', name: 'Frontend' };
  const oldVersion = { id: '3', name: 'Old' };
  const issue = { id: '10', key: 'DEMO-1', fields: { project: { key: 'DEMO' }, components: [], versions: [oldVersion] } };
  const metadata = { body: { fields: {
    components: { operations: ['set'], allowedValues: [component] },
    versions: { operations: ['set'], required: false },
  } } };
  for (const [saved, confirmed, skipped] of [
    [{ body: { ...issue, fields: { ...issue.fields, components: [component], versions: [] } } },
      { components: ['2'], versions: [] }, []],
    [{ body: { ...issue, fields: { ...issue.fields, components: [component], versions: undefined } } },
      { components: ['2'] }, ['versions']],
    [{ status: 403 }, {}, ['components', 'versions']],
  ]) {
    const { context, calls } = harness([metadata, { body: issue }, { status: 204 }, saved], {
      require: () => require('../models/lib/jiraLabelWriteBack'),
    });
    const result = await context.updateJiraIssueOptions({ url: 'https://jira.example.test', projectKey: 'DEMO' },
      { token: 'fixture' }, issue, { components: ['frontend'], versions: [] }, async () => true);
    assert.deepEqual({ ...result.optionIds }, confirmed);
    assert.deepEqual([...result.skippedOptions], skipped);
    assert.deepEqual(JSON.parse(calls[2].options.body), { fields: { components: [{ id: '2' }], versions: [] } });
    assert.equal(calls[3].url, calls[1].url);
  }
});

test('Jira confirms the saved priority or clear before advancing the label baseline', async () => {
  const jiraLabels = require('../models/lib/jiraLabelWriteBack');
  const source = { url: 'https://jira.example.test', projectKey: 'DEMO' };
  const issue = { id: '10', key: 'DEMO-1', fields: { project: { key: 'DEMO' }, priority: { id: '1' } } };
  const metadata = { body: { fields: { priority: {
    operations: ['set'], required: false, allowedValues: [{ id: '2', name: 'Low' }],
  } } } };
  for (const allowedValues of [
    [{ id: '2', name: 'Low', disabled: true }],
    [{ id: '2', name: 'Low' }, { id: '2', name: 'Other' }],
  ]) {
    const { context, calls } = harness([{ body: { fields: { priority: { operations: ['set'], allowedValues } } } }],
      { require: () => jiraLabels });
    assert.equal(await context.updateJiraIssuePriority(source, { token: 'fixture' }, issue, 'low', async () => true), undefined);
    assert.equal(calls.length, 1);
  }
  const saved = priority => ({ ...issue, fields: { ...issue.fields, priority } });
  for (const [name, response, expected] of [
    ['low', { body: saved({ id: '2' }) }, '2'],
    [null, { body: saved(null) }, 'none'],
    ['low', { body: issue }, undefined],
    [null, { body: saved(undefined) }, undefined],
    ['low', { body: { ...saved({ id: '2' }), key: 'OTHER-1' } }, undefined],
    ['low', { status: 403 }, undefined],
  ]) {
    const { context, calls } = harness([metadata, { body: issue }, { status: 204 }, response], {
      require: name => name === '/models/lib/jiraLabelWriteBack' ? jiraLabels : require(name),
    });
    const result = await context.updateJiraIssuePriority(source, { token: 'fixture' }, issue, name, async () => true);
    assert.equal(result, expected);
    assert.equal(calls[3].url, calls[1].url);
    assert.deepEqual(JSON.parse(calls[2].options.body), { fields: { priority: name === null ? null : { id: '2' } } });
  }
});

test('Jira preserves an upstream description or environment edit while saving the other field', async () => {
  const source = { url: 'https://jira.example.test', projectKey: 'DEMO' };
  const issue = { id: '10', key: 'DEMO-1', fields: { description: 'Old description', environment: 'Old environment' } };
  const metadata = { body: { fields: { environment: { operations: ['set'] } } } };
  for (const [stale, accepted, skipped] of [
    ['description', 'environment', 'skippedDescription'],
    ['environment', 'description', 'skippedEnvironment'],
  ]) {
    const current = { ...issue, fields: { ...issue.fields, [stale]: 'Upstream edit' } };
    const saved = { ...issue, fields: { project: { key: 'DEMO' }, [accepted]: 'Local edit' } };
    const { context, calls } = harness([metadata, { body: current }, { status: 204 }, { body: saved }], { require });
    const result = await context.updateJiraIssue(source, { token: 'fixture' }, issue,
      { description: 'Local edit', environment: 'Local edit' }, async () => true);
    assert.deepEqual({ ...result }, { updated: true, skippedStartDate: false, [skipped]: true });
    assert.deepEqual(JSON.parse(calls[2].options.body), { fields: { [accepted]: 'Local edit' } });
  }
});

test('Jira preserves upstream date changes while applying other current edits', async () => {
  const start = 'customfield_105';
  const source = { url: 'https://jira.example.test', projectKey: 'DEMO' };
  const issue = { id: '10', key: 'DEMO-1', fields: { [start]: '2028-02-29', duedate: '2028-03-05', summary: 'Old' } };
  const date = { schema: { type: 'date' }, operations: ['set'], required: false };
  for (const stale of [start, 'duedate']) {
    const current = { ...issue, fields: { ...issue.fields, [stale]: '2028-03-06' } };
    const accepted = stale === start ? 'duedate' : start;
    const saved = { ...issue, fields: { summary: 'New', [accepted]: null, project: { key: 'DEMO' } } };
    const metadata = { body: { fields: { [start]: date, duedate: date } } };
    const { context, calls } = harness([metadata, { body: current }, { status: 204 }, { body: saved }], { require });
    const result = await context.updateJiraIssue(source, { token: 'fixture' }, issue,
      { summary: 'New', [start]: null, duedate: null }, async () => true, undefined, start);
    assert.deepEqual({ ...result }, { updated: true, skippedStartDate: stale === start,
      ...(stale === 'duedate' ? { skippedDueDate: true } : {}) });
    assert.deepEqual(JSON.parse(calls[2].options.body), { fields: { summary: 'New', [accepted]: null } });
  }
});

test('Jira due date write-back omits a hidden, read-only or required clear while saving the title', async () => {
  const source = { url: 'https://jira.example.test', projectKey: 'DEMO' };
  const issue = { id: '10', key: 'DEMO-1', fields: { duedate: '2028-03-05', summary: 'Old' } };
  const date = { schema: { type: 'date' }, operations: ['set'], required: false };
  for (const [metadata, value] of [
    [{ status: 404 }, '2028-03-09'],
    [{ body: { fields: { duedate: { ...date, operations: [] } } } }, '2028-03-09'],
    [{ body: { fields: { duedate: { ...date, required: true } } } }, null],
  ]) {
    const saved = { ...issue, fields: { summary: 'New', project: { key: 'DEMO' } } };
    const { context, calls } = harness([metadata, { body: issue }, { status: 204 }, { body: saved }], { require });
    const result = await context.updateJiraIssue(source, { token: 'fixture' }, issue,
      { summary: 'New', duedate: value }, async () => true);
    assert.deepEqual({ ...result }, { updated: true, skippedStartDate: false, skippedDueDate: true });
    assert.deepEqual(JSON.parse(calls[2].options.body), { fields: { summary: 'New' } });
  }
});

test('Jira Environment writes require edit permission, an unchanged issue and a current card', async () => {
  const credential = { token: 'fixture', username: 'test@example.com' };
  const wiki = '*Staging*';
  const adf = { type: 'doc', version: 1, content: [{ type: 'paragraph',
    content: [{ type: 'text', text: 'Staging' }] }] };
  for (const [url, original, edit] of [
    ['https://jira.example.test', wiki, '*Production*'],
    ['https://demo.atlassian.net', adf, { ...adf, content: [{ type: 'paragraph',
      content: [{ type: 'text', text: 'Production' }] }] }],
  ]) {
    const source = { url, projectKey: 'DEMO' };
    const issue = { id: '10', key: 'DEMO-1', fields: { environment: original } };
    const metadata = (operations, required = false) => ({ body: { fields: { environment: { operations, required } } } });
    const saved = fields => ({ body: { ...issue, fields: { ...fields, project: { key: 'DEMO' } } } });
    for (const [responses, value, currentCard, updated, skipped] of [
      [[metadata(['set']), { body: issue }, { status: 204 }, saved({ environment: edit })], edit, true, true, false],
      [[metadata(['set']), { body: issue }, { status: 204 }, saved({ environment: null })], null, true, true, false],
      [[metadata(['set']), { body: issue }, { status: 204 }, saved({})], null, true, true, true],
      [[metadata(['set']), { body: issue }, { status: 204 }, saved({ environment: original })], edit, true, true, true],
      [[metadata(['set']), { body: issue }], edit, false, false, false],
      [[metadata(['set']), { body: { ...issue, fields: { environment: null } } }], edit, true, false, true],
      [[metadata(['set']), { body: { ...issue, fields: {} } }], edit, true, false, true],
      [[metadata([])], edit, true, false, true],
      [[metadata(['set'], true)], null, true, false, true],
    ]) {
      const { context, calls } = harness(responses, { require });
      const result = await context.updateJiraIssue(source, credential, issue, { environment: value }, async () => currentCard);
      assert.equal(result.updated, updated);
      assert.equal(Boolean(result.skippedEnvironment), skipped);
      const put = calls.find(call => call.options.method === 'PUT');
      assert.equal(Boolean(put), updated);
      if (put) assert.deepEqual(JSON.parse(put.options.body), { fields: { environment: value } });
    }
  }
});

test('Jira preserves concurrent title and fix version changes independently', async () => {
  const source = { url: 'https://jira.example.test', projectKey: 'DEMO' };
  const issue = { id: '10', key: 'DEMO-1', fields: { summary: 'Old', fixVersions: [{ id: '1' }] } };
  const fields = { summary: 'Local', fixVersions: [{ id: '2' }] };
  const metadata = { body: { fields: { fixVersions: { operations: ['set'], allowedValues: [{ id: '2' }] } } } };
  for (const [stale, concurrent, accepted, skipped] of [
    ['summary', 'Upstream', 'fixVersions', 'skippedTitle'],
    ['fixVersions', [{ id: '3' }], 'summary', 'skippedFixVersions'],
  ]) {
    const current = { ...issue, fields: { ...issue.fields, [stale]: concurrent } };
    const saved = { ...issue, fields: { ...current.fields, project: { key: 'DEMO' }, [accepted]: fields[accepted] } };
    const { context, calls } = harness([metadata, { body: current }, { status: 204 }, { body: saved }], { require });
    const result = await context.updateJiraIssue(source, { token: 'fixture' }, issue, fields, async () => true);
    assert.deepEqual({ ...result }, { updated: true, skippedStartDate: false, [skipped]: true });
    assert.deepEqual(JSON.parse(calls[2].options.body), { fields: { [accepted]: fields[accepted] } });
  }
});

test('Jira rejects a direct edit when the current read reports a different or invalid project', async () => {
  const source = { url: 'https://jira.example.test', projectKey: 'DEMO' };
  const issue = { id: '10', key: 'DEMO-1', fields: { summary: 'Old' } };
  for (const project of [{ key: 'OTHER' }, null, { key: 42 }]) {
    const { context, calls } = harness([{ body: { ...issue, fields: { ...issue.fields, project } } }], { require });
    const result = await context.updateJiraIssue(source, { token: 'fixture' }, issue, { summary: 'New' }, async () => true);
    assert.equal(result.updated, false);
    assert.equal(calls.length, 1);
    assert.equal(new URL(calls[0].url).searchParams.get('fields'), 'summary,project');
  }
});

test('Jira confirms titles independently from other issue fields', async () => {
  const source = { url: 'https://jira.example.test', projectKey: 'DEMO' };
  const issue = { id: '10', key: 'DEMO-1', fields: { summary: 'Old', description: 'Old body' } };
  const fields = { summary: 'New', description: 'New body' };
  for (const [summary, project, skippedTitle, skippedDescription] of [
    ['New', 'DEMO', undefined, undefined],
    ['Old', 'DEMO', true, undefined],
    [undefined, 'DEMO', true, undefined],
    ['New', 'OTHER', true, true],
  ]) {
    const saved = { ...issue, fields: { summary, description: 'New body', project: { key: project } } };
    const { context, calls } = harness([{ body: issue }, { status: 204 }, { body: saved }], { require });
    const result = await context.updateJiraIssue(source, { token: 'fixture' }, issue, fields, async () => true);
    assert.equal(result.skippedTitle, skippedTitle);
    assert.equal(result.skippedDescription, skippedDescription);
    assert.equal(new URL(calls[2].url).searchParams.get('fields'), 'summary,description,project');
  }
});

test('Jira confirms description edits independently from Environment', async () => {
  const source = { url: 'https://jira.example.test', projectKey: 'DEMO' };
  const issue = { id: '10', key: 'DEMO-1', fields: { description: 'Old', environment: 'Staging' } };
  const metadata = { body: { fields: { environment: { operations: ['set'], required: false } } } };
  const saved = { ...issue, fields: { ...issue.fields, project: { key: 'DEMO' }, environment: 'Production' } };
  const { context, calls } = harness([metadata, { body: issue }, { status: 204 }, { body: saved }], { require });
  const result = await context.updateJiraIssue(source, { token: 'fixture' }, issue,
    { description: 'New', environment: 'Production' }, async () => true);
  assert.equal(result.skippedDescription, true);
  assert.equal(result.skippedEnvironment, undefined);
  assert.equal(new URL(calls[3].url).searchParams.get('fields'), 'description,environment,project');
});

test('Jira Cloud writes task text and checks the returned task state and ID', async () => {
  const { jiraCloudDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const source = { url: 'https://fixture.atlassian.net', projectKey: 'DEMO' };
  const original = { type: 'doc', version: 1, content: [{ type: 'taskList', attrs: { localId: 'list' }, content: [
    { type: 'taskItem', attrs: { localId: 'item', state: 'TODO' }, content: [{ type: 'text', text: 'Plan' }] },
  ] }] };
  const issue = { id: '10', key: 'DEMO-1', fields: { description: original, project: { key: 'DEMO' } } };
  const description = jiraCloudDescription(jiraTextToMarkdown(original, adfPlainText).replace('Plan', 'Review'), original);
  for (const change of [{}, { state: 'DONE' }, { localId: 'other' }]) {
    const saved = structuredClone(description);
    Object.assign(saved.content[0].content[0].attrs, change);
    const { context, calls } = harness([{ body: issue }, { status: 204 },
      { body: { ...issue, fields: { ...issue.fields, description: saved } } }], { require });
    const result = await context.updateJiraIssue(source, { token: 'fixture' }, issue, { description }, async () => true);
    assert.deepEqual(JSON.parse(calls[1].options.body), { fields: { description } });
    assert.equal(result.skippedDescription, Object.keys(change).length ? true : undefined);
  }
});

test('Jira Cloud confirms regrouped text with reordered marks and requires the original inline media', async () => {
  const { jiraCloudDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const source = { url: 'https://fixture.atlassian.net', projectKey: 'DEMO' };
  const media = { type: 'mediaInline', attrs: { id: 'existing-media', collection: '' } };
  const original = { type: 'doc', version: 1, content: [{ type: 'paragraph', content: [
    { type: 'text', text: 'Original ' }, media,
  ] }] };
  const issue = { id: '10', key: 'DEMO-1', fields: { description: original, project: { key: 'DEMO' } } };
  const description = jiraCloudDescription('Review **_notes_** `[Jira inline media 1]`', original);
  assert.deepEqual(description.content[0].content.at(-1), media);
  for (const change of ['none', 'split', 'plain-split', 'split-mark', 'mark', 'media']) {
    const savedDescription = structuredClone(description);
    const content = savedDescription.content[0].content;
    const marked = content.find(node => node.text === 'notes');
    assert.equal(marked.marks.length, 2);
    marked.marks.reverse();
    if (change === 'split' || change === 'split-mark') {
      content.splice(content.indexOf(marked), 1,
        { ...marked, text: 'no' }, { ...marked, text: 'tes', ...(change === 'split-mark' ? { marks: [] } : {}) });
    }
    if (change === 'plain-split') {
      content.splice(0, 1, { type: 'text', text: 'Re', marks: [] }, { type: 'text', text: 'view ' });
    }
    if (change === 'mark') marked.marks.pop();
    if (change === 'media') content.at(-1).attrs.id = 'different-media';
    const saved = { ...issue, fields: { ...issue.fields, description: savedDescription } };
    const { context, calls } = harness([{ body: issue }, { status: 204 }, { body: saved }], { require });
    const result = await context.updateJiraIssue(source, { token: 'fixture' }, issue, { description }, async () => true);
    assert.equal(result.updated, true);
    assert.equal(result.skippedDescription, ['none', 'split', 'plain-split'].includes(change) ? undefined : true);
    assert.equal(new URL(calls[1].url).pathname, '/rest/api/3/issue/10');
    assert.deepEqual(JSON.parse(calls[1].options.body), { fields: { description } });
  }
});

test('Jira Cloud rich-text write-back keeps the conflict check across equivalent text runs', async () => {
  const { jiraCloudDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const source = { url: 'https://fixture.atlassian.net', projectKey: 'DEMO' };
  const document = (...runs) => ({ type: 'doc', version: 1, content: [{ type: 'paragraph',
    content: runs.map(text => ({ type: 'text', text })),
  }] });
  for (const field of ['description', 'environment']) {
    const issue = { id: '10', key: 'DEMO-1', fields: { [field]: document('Original'), project: { key: 'DEMO' } } };
    const metadata = field === 'environment' ? [{ body: { fields: { environment: { operations: ['set'] } } } }] : [];
    const next = jiraCloudDescription('Updated', issue.fields[field]);
    for (const [currentValue, expected] of [[document('Orig', 'inal'), true], [document('Remote edit'), false]]) {
      const current = { ...issue, fields: { ...issue.fields, [field]: currentValue } };
      const saved = { ...issue, fields: { ...issue.fields, [field]: next } };
      const { context, calls } = harness([...metadata, { body: current }, { status: 204 }, { body: saved }], { require });
      const result = await context.updateJiraIssue(source, { token: 'fixture' }, issue, { [field]: next }, async () => true);
      assert.equal(result.updated, expected);
      assert.equal(calls.length, metadata.length + (expected ? 3 : 1));
    }
  }
});

test('Jira Cloud comment edits accept regrouped text and still detect remote changes', async () => {
  const { jiraCommentHasNoKnownRestriction } = await import('../models/lib/jiraImportVisibility.js');
  const source = { url: 'https://fixture.atlassian.net', projectKey: 'DEMO' };
  const credential = { token: 'fixture' };
  const issue = { id: '10', key: 'DEMO-1', fields: { project: { key: 'DEMO' }, security: null } };
  const doc = (...runs) => ({ type: 'doc', version: 1, content: [{ type: 'paragraph',
    content: runs.map(text => ({ type: 'text', text, marks: [{ type: 'strong' }] })),
  }] });
  const previous = doc('Original');
  const next = doc('Updated');
  const reply = body => ({ body: { id: '20', body } });
  const fixture = (...rest) => harness([{ body: issue }, ...rest], { require, jiraCommentHasNoKnownRestriction });
  const edit = ({ context }) => context.updateJiraIssueComment(source, credential, issue, 'jira:20', previous, next, async () => true);

  const changed = fixture(reply(doc('Orig', 'inal')), reply(doc('Up', 'dated')));
  assert.equal(await edit(changed), true);
  assert.deepEqual(JSON.parse(changed.calls[2].options.body), { body: next });

  const delivered = fixture(reply(doc('Up', 'dated')));
  assert.equal(await edit(delivered), true);
  assert.equal(delivered.calls.length, 2);

  const conflict = fixture(reply(doc('Edited elsewhere')));
  await assert.rejects(edit(conflict), /comment changed/);
  assert.equal(conflict.calls.length, 2);

  const unconfirmed = fixture(reply(previous), reply(doc('Different response')));
  await assert.rejects(edit(unconfirmed), /did not confirm the comment edit/);

  for (const flags of [{ public: false }, { jsdPublic: 'false' }, { visibility: false }]) {
    const restricted = fixture({ body: { id: '20', body: previous, ...flags } });
    assert.equal(await edit(restricted), false);
    assert.equal(restricted.calls.length, 2);

    const changedVisibility = fixture(reply(previous), { body: { id: '20', body: next, ...flags } });
    await assert.rejects(edit(changedVisibility), /did not confirm the comment edit/);
  }
});

test('Jira Service Management write-back rejects conflicting comment visibility', async () => {
  const { jiraCommentHasNoKnownRestriction } = await import('../models/lib/jiraImportVisibility.js');
  const source = { url: 'https://jira.example.test', projectKey: 'DEMO' };
  const credential = { token: 'fixture' };
  const issue = { id: '10', key: 'DEMO-1', fields: { project: { key: 'DEMO' }, security: null } };
  const request = { issueId: '10', issueKey: 'DEMO-1' };
  const publicComment = { id: '20', public: true };
  const fixture = responses => harness(responses, { require, jiraCommentHasNoKnownRestriction });

  const created = fixture([{ body: issue }, { body: request }, { body: { ...publicComment, body: 'New' } }]);
  assert.equal(await created.context.addJiraServiceRequestComment(source, credential, issue, 'New', async () => true), 'jira:20');
  const edited = fixture([{ body: issue }, { body: publicComment }, { body: { id: '20', body: 'Old' } },
    { body: { id: '20', body: 'New' } }, { body: publicComment }]);
  assert.equal(await edited.context.updateJiraIssueComment(source, credential, issue, 'jira:20', 'Old', 'New',
    async () => true, { serviceRequest: true }), true);

  for (const flags of [{ jsdPublic: 'false' }, { visibility: false }]) {
    const restricted = fixture([{ body: issue }, { body: { ...publicComment, ...flags } }]);
    assert.equal(await restricted.context.updateJiraIssueComment(source, credential, issue, 'jira:20', 'Old', 'New',
      async () => true, { serviceRequest: true }), false);
    assert.equal(restricted.calls.length, 2);

    const unconfirmed = fixture([{ body: issue }, { body: request },
      { body: { ...publicComment, ...flags, body: 'New' } }]);
    await assert.rejects(unconfirmed.context.addJiraServiceRequestComment(source, credential, issue, 'New',
      async () => true), /did not confirm the public comment/);
  }
});

test('Jira skips a changed assignee or reporter independently during write-back', async () => {
  const { jiraPersonUpdate } = require('../models/lib/jiraSyncTextFields');
  const editable = { required: false, operations: ['set'] };
  const metadata = { body: { fields: { assignee: editable, reporter: editable } } };
  for (const [url, key] of [['https://jira.example.test', 'name'], ['https://demo.atlassian.net', 'accountId']]) {
    const source = { url, projectKey: 'DEMO' };
    const issue = { id: '10', key: 'DEMO-1', fields: { assignee: { [key]: 'old-dev' }, reporter: { [key]: 'old-reporter' } } };
    for (const [stale, accepted, value] of [['assignee', 'reporter', { [key]: 'new-reporter' }], ['reporter', 'assignee', null]]) {
      const current = { ...issue, fields: { ...issue.fields, [stale]: { [key]: 'upstream' } } };
      const saved = { ...issue, fields: { ...current.fields, project: { key: 'DEMO' }, [accepted]: value } };
      const { context, calls } = harness([metadata, { body: current }, { status: 204 }, { body: saved }], { require, jiraPersonUpdate });
      const result = await context.updateJiraIssue(source, { token: 'fixture' }, issue,
        { assignee: null, reporter: 'new-reporter' }, async () => true);
      assert.deepEqual({ ...result }, { updated: true, skippedStartDate: false, skippedPeople: 1 });
      assert.deepEqual(JSON.parse(calls[2].options.body), { fields: { [accepted]: value } });
    }
  }
});

test('Jira confirms people changes by provider identity and requires an explicit null for clears', async () => {
  const metadata = { body: { fields: {
    assignee: { required: false, operations: ['set'] }, reporter: { required: true, operations: ['set'] },
  } } };
  const credential = { token: 'fixture', username: 'test@example.test' };
  const { jiraPersonUpdate } = require('../models/lib/jiraSyncTextFields');
  for (const [url, key] of [['https://jira.example.test', 'name'], ['https://demo.atlassian.net', 'accountId']]) {
    const source = { url, projectKey: 'DEMO' };
    const issue = { id: '10', key: 'DEMO-1', fields: { assignee: { [key]: 'old-dev' }, reporter: { [key]: 'old-reporter' } } };
    for (const [savedFields, skipped] of [
      [{ assignee: null, reporter: { [key]: 'new-reporter', displayName: 'New Reporter' } }, 0],
      [{ reporter: { [key]: 'new-reporter' } }, 1],
      [{ assignee: null, reporter: { [key]: 'wrong-reporter' } }, 1],
    ]) {
      const saved = { ...issue, fields: { ...savedFields, project: { key: 'DEMO' } } };
      const { context, calls } = harness([metadata, { body: issue }, { status: 204 }, { body: saved }], { require, jiraPersonUpdate });
      const result = await context.updateJiraIssue(source, credential, issue, { assignee: null, reporter: 'new-reporter' }, async () => true);
      assert.equal(result.skippedPeople || 0, skipped);
      assert.deepEqual(JSON.parse(calls[2].options.body), { fields: { assignee: null, reporter: { [key]: 'new-reporter' } } });
      assert.equal(new URL(calls[3].url).searchParams.get('fields'), 'assignee,reporter,project');
    }
  }
});

test('Jira confirms the full fix version assignment and explicit clears', async () => {
  const source = { url: 'https://jira.example.test', projectKey: 'DEMO' };
  const seven = { id: '7' };
  const nine = { id: '9' };
  const issue = { id: '10', key: 'DEMO-1', fields: { fixVersions: [seven] } };
  const metadata = { body: { fields: { fixVersions: {
    operations: ['set'], required: false, allowedValues: [seven, nine],
  } } } };
  for (const [desired, actual, skipped] of [
    [[seven, nine], [{ id: 9, name: 'Nine' }, seven], false],
    [[seven, nine], [seven, seven], true],
    [[], [], false],
    [[], [seven], true],
    [[], undefined, true],
  ]) {
    const saved = { ...issue, fields: { fixVersions: actual, project: { key: 'DEMO' } } };
    const { context, calls } = harness([metadata, { body: issue }, { status: 204 }, { body: saved }], { require });
    const result = await context.updateJiraIssue(source, { token: 'fixture' }, issue,
      { fixVersions: desired }, async () => true);
    assert.equal(result.updated, true);
    assert.equal(result.skippedFixVersions || false, skipped);
    assert.deepEqual(JSON.parse(calls[2].options.body), { fields: { fixVersions: desired } });
    assert.equal(new URL(calls[3].url).searchParams.get('fields'), 'fixVersions,project');
  }
});

test('Jira confirms each selected estimate independently in the same project', async () => {
  const source = { url: 'https://jira.example.test', projectKey: 'DEMO' };
  const estimateField = 'customfield_10001';
  const issue = { id: '10', key: 'DEMO-1', fields: {
    [estimateField]: 3, timetracking: { originalEstimateSeconds: 3600, remainingEstimateSeconds: 1800 },
  } };
  const fields = { [estimateField]: 5 };
  const edit = { originalEstimate: '75m', remainingEstimate: '0m' };
  const timetracking = { originalEstimateSeconds: 4500, remainingEstimateSeconds: 0 };
  for (const [project, estimate, savedTimes, skipped] of [
    ['DEMO', 5, timetracking, 0],
    ['DEMO', 3, { originalEstimateSeconds: 4500 }, 2],
    ['DEMO', 5, { ...timetracking, originalEstimateSeconds: 3600 }, 1],
    ['OTHER', 5, timetracking, 3],
  ]) {
    const saved = { ...issue, fields: { project: { key: project }, [estimateField]: estimate, timetracking: savedTimes } };
    const metadata = { body: { fields: { timetracking: { operations: ['set', 'edit'] },
      [estimateField]: { schema: { type: 'number' }, operations: ['set'] } } } };
    const { context, calls } = harness([metadata, { body: issue }, { status: 204 }, { body: saved }], { require });
    const result = await context.updateJiraIssue(source, { token: 'fixture' }, issue,
      fields, async () => true, edit, undefined, estimateField);
    assert.equal(result.updated, true);
    assert.equal(result.skippedEstimates || 0, skipped);
    assert.deepEqual(JSON.parse(calls[2].options.body), { fields, update: { timetracking: [{ edit }] } });
    assert.equal(new URL(calls[3].url).searchParams.get('fields'), `${estimateField},timetracking,project`);
  }
});

test('Jira List Sync skips mapped estimates that are not writable numeric fields', async () => {
  const source = { url: 'https://jira.example.test', projectKey: 'DEMO' };
  const estimateField = 'customfield_10001';
  const issue = { id: '10', key: 'DEMO-1', fields: { summary: 'Old', [estimateField]: 3 } };
  const writable = { schema: { type: 'number' }, operations: ['set'], required: false };
  for (const [metadata, value, accepted] of [
    [writable, null, true],
    [{ ...writable, required: true }, null, false],
    [{ ...writable, operations: [] }, 5, false],
    [{ ...writable, schema: { type: 'string' } }, 5, false],
    [undefined, 5, false],
  ]) {
    const saved = { ...issue, fields: { summary: 'New', project: { key: 'DEMO' }, ...(accepted ? { [estimateField]: value } : {}) } };
    const { context, calls } = harness([{ body: { fields: metadata ? { [estimateField]: metadata } : {} } },
      { body: issue }, { status: 204 }, { body: saved }], { require });
    const result = await context.updateJiraIssue(source, { token: 'fixture' }, issue,
      { summary: 'New', [estimateField]: value }, async () => true, undefined, undefined, estimateField);
    assert.deepEqual({ ...result }, { updated: true, skippedStartDate: false, ...(accepted ? {} : { skippedEstimates: 1 }) });
    assert.deepEqual(JSON.parse(calls[2].options.body), { fields: { summary: 'New', ...(accepted ? { [estimateField]: value } : {}) } });
  }
});

test('Jira preserves a stale or omitted mapped estimate while saving the current title', async () => {
  const source = { url: 'https://jira.example.test', projectKey: 'DEMO' };
  const estimateField = 'customfield_10001';
  const issue = { id: '10', key: 'DEMO-1', fields: { summary: 'Old', [estimateField]: 3 } };
  const metadata = { body: { fields: { [estimateField]: { schema: { type: 'number' }, operations: ['set'] } } } };
  for (const estimate of [{ [estimateField]: 8 }, {}]) {
    const current = { ...issue, fields: { summary: 'Old', ...estimate } };
    const saved = { ...issue, fields: { summary: 'New', project: { key: 'DEMO' } } };
    const { context, calls } = harness([metadata, { body: current }, { status: 204 }, { body: saved }], { require });
    const result = await context.updateJiraIssue(source, { token: 'fixture' }, issue,
      { summary: 'New', [estimateField]: 5 }, async () => true, undefined, undefined, estimateField);
    assert.deepEqual({ ...result }, { updated: true, skippedStartDate: false, skippedEstimates: 1 });
    assert.deepEqual(JSON.parse(calls[2].options.body), { fields: { summary: 'New' } });
    assert.equal(new URL(calls[3].url).searchParams.get('fields'), 'summary,project');
  }
});

test('Jira preserves upstream estimate changes while still sending current estimates', async () => {
  const source = { url: 'https://jira.example.test', projectKey: 'DEMO' };
  const time = { originalEstimateSeconds: 3600, remainingEstimateSeconds: 1800 };
  const issue = { id: '10', key: 'DEMO-1', fields: { timetracking: time } };
  const metadata = { body: { fields: { timetracking: { operations: ['edit'] } } } };
  const edit = { originalEstimate: '75m', remainingEstimate: '0m' };
  for (const [currentTime, accepted, savedTime] of [
    [{ ...time, originalEstimateSeconds: 7200 }, { remainingEstimate: '0m' }, { originalEstimateSeconds: 7200, remainingEstimateSeconds: 0 }],
    [{ originalEstimateSeconds: 3600 }, { originalEstimate: '75m' }, { originalEstimateSeconds: 4500 }],
    [{}, undefined, undefined],
  ]) {
    const current = { ...issue, fields: { timetracking: currentTime } };
    const saved = { ...issue, fields: { timetracking: savedTime, project: { key: 'DEMO' } } };
    const { context, calls } = harness([metadata, { body: current },
      ...(accepted ? [{ status: 204 }, { body: saved }] : [])], { require });
    const result = await context.updateJiraIssue(source, { token: 'fixture' }, issue, {}, async () => true, edit);
    assert.deepEqual({ ...result }, { updated: !!accepted, skippedStartDate: false, skippedEstimates: accepted ? 1 : 2 });
    if (accepted) assert.deepEqual(JSON.parse(calls[2].options.body), { update: { timetracking: [{ edit: accepted }] } });
    else assert.equal(calls.length, 2);
  }
});

test('Jira skips unavailable time estimate edits and still writes an eligible title', async () => {
  const source = { url: 'https://jira.example.test', projectKey: 'DEMO' };
  const issue = { id: '10', key: 'DEMO-1', fields: { summary: 'Old', timetracking: { remainingEstimateSeconds: 1800 } } };
  const saved = { ...issue, fields: { summary: 'New', project: { key: 'DEMO' } } };
  for (const metadata of [{ status: 404 }, { body: { fields: {} } },
    { body: { fields: { timetracking: { operations: ['set'] } } } }]) {
    const { context, calls } = harness([metadata, { body: issue }, { status: 204 }, { body: saved }], { require });
    const result = await context.updateJiraIssue(source, { token: 'fixture' }, issue,
      { summary: 'New' }, async () => true, { remainingEstimate: '0m' });
    assert.deepEqual({ ...result }, { updated: true, skippedStartDate: false, skippedEstimates: 1 });
    assert.equal(new URL(calls[1].url).searchParams.get('fields'), 'summary,project');
    assert.deepEqual(JSON.parse(calls[2].options.body), { fields: { summary: 'New' } });
  }
});

test('OpenProject phase write-back requires a unique allowed phase on the versioned form', async () => {
  const { sameCustomChoice } = await import('../models/lib/openProjectApiExport.js');
  const item = { id: 41, lockVersion: 7 };
  const credential = { token: 'fixture' };
  const href = '/api/v3/project_phases/9';
  const delivery = { href, title: 'Delivery' };
  const form = (allowedValues, required = false) => ({ body: { _embedded: { schema: {
    projectPhase: { writable: true, required, _links: { allowedValues } },
  } } } });
  for (const [value, metadata, next] of [
    ['Delivery', form([delivery]), { href }],
    [null, form([delivery]), { href: null }],
    ['Delivery', form([delivery, { ...delivery, href: '/api/v3/project_phases/10' }]), undefined],
    ['Delivery', form([{ ...delivery, href: 'https://other.invalid/api/v3/project_phases/9' }]), undefined],
    [null, form([delivery], true), undefined],
  ]) {
    const { context, calls } = harness([metadata, ...(next ? [{ body: item }, { body: { id: 41, _links: { projectPhase: next } } }] : [])], { sameCustomChoice });
    const warning = await context.updateOpenProjectWorkPackage(config, credential, item, { projectPhase: value });
    if (next) {
      assert.equal(warning, undefined);
      assert.deepEqual(JSON.parse(calls[2].options.body), { lockVersion: 7, _links: { projectPhase: next } });
    } else {
      assert.match(warning, /not report this projectPhase/);
      assert.equal(calls.length, 1);
    }
  }
});

test('OpenProject phase write-back resolves untitled choices only in its workspace', async () => {
  const { matchesOpenProjectPhase, readOpenProjectLinkTitles } = await import('../models/lib/apiImport/openproject.js');
  const prefix = '/tracker';
  const source = { ...config, url: new URL(prefix, config.url).href };
  const href = '/api/v3/project_phases/9';
  const item = { id: 41, lockVersion: 7, _links: { project: { href: prefix + '/api/v3/workspaces/5' } } };
  const form = { body: { _type: 'Form', _embedded: { schema: {
    projectPhase: { writable: true, _links: { allowedValues: [{ href: prefix + href }] },
      _embedded: { allowedValues: [{ _type: 'ProjectPhase', id: 9, name: 'Delivery', _links: {
        self: { href: prefix + href }, project: { href: prefix + '/api/v3/projects/8' },
      } }] } },
  } } } };
  for (const [owner, active] of [[5, true], [8, true], [5, false]]) {
    const allowed = owner === 5 && active;
    const phase = { _type: 'ProjectPhase', id: 9, name: 'Delivery', active, _links: {
      self: { href: prefix + href }, project: { href: prefix + '/api/v3/projects/' + owner },
    } };
    const saved = { id: 41, _links: { projectPhase: { href: prefix + href } } };
    const { context, calls } = harness([form, { body: phase }, ...(allowed ? [{ body: item }, { body: saved }] : [])],
      { matchesOpenProjectPhase, readOpenProjectLinkTitles });
    const warning = await context.updateOpenProjectWorkPackage(source, { token: 'fixture' }, item, { projectPhase: 'Delivery' });
    assert.equal(new URL(calls[1].url).pathname, prefix + href);
    assert.deepEqual(calls.map(call => call.options.method || 'GET'), ['POST', 'GET', ...(allowed ? ['GET', 'PATCH'] : [])]);
    if (allowed) {
      assert.equal(warning, undefined);
      assert.deepEqual(JSON.parse(calls.at(-1).options.body), { lockVersion: 7, _links: { projectPhase: { href } } });
    } else assert.match(warning, /not report this projectPhase/);
  }
});

test('OpenProject keeps concurrent budget, phase, priority and status changes while sending independent edits', async () => {
  for (const [field, resource, label] of [['budget', 'budgets', 'budget'], ['projectPhase', 'project_phases', 'project phase'], ['priority', 'priorities', 'priority'], ['status', 'statuses', 'status']]) {
    const item = { id: 41, lockVersion: 7, _links: { [field]: { href: '/api/v3/' + resource + '/1' } } };
    const current = { ...item, _links: { [field]: { href: '/api/v3/' + resource + '/3' } } };
    const { context, calls } = harness([
      { body: { _embedded: { schema: { [field]: { writable: true,
        _links: { allowedValues: [{ href: '/api/v3/' + resource + '/2', title: 'Desired' }] },
      } } } } },
      { body: current },
      { body: { ...current, subject: 'Independent' } },
    ]);
    const result = await context.updateOpenProjectWorkPackage(config, { token: 'fixture' }, item,
      { [field]: 'Desired', title: 'Independent' });
    assert.match(result, new RegExp(label + ' changed before write-back'));
    assert.deepEqual(JSON.parse(calls.at(-1).options.body), { lockVersion: 7, subject: 'Independent' });
  }
});

test('OpenProject preserves a concurrent status when the source reports names without links', async () => {
  const item = { id: 41, lockVersion: 7, status: 'Open' };
  const status = { href: '/api/v3/statuses/6' };
  const { context, calls } = harness([
    { body: { _embedded: { schema: { status: {
      writable: true, _links: { allowedValues: [{ ...status, title: 'Done' }] },
    } } } } },
    { body: { ...item, _links: { status: { title: 'In progress' } } } },
    { body: { id: 41, subject: 'Independent' } },
  ]);
  const warning = await context.updateOpenProjectWorkPackage(config, { token: 'fixture' }, item,
    { status: 'Done', title: 'Independent' });
  assert.match(warning, /status changed before write-back/);
  assert.deepEqual(JSON.parse(calls.at(-1).options.body), { lockVersion: 7, subject: 'Independent' });
});

test('OpenProject completion Sync reads closed status by ID and leaves unknown statuses alone', async () => {
  const { readOpenProjectCompletion } = await import('../models/lib/apiImport/openproject.js');
  const statusPath = '/api/v3/statuses/';
  const elements = [4, 6, 8].map(id => ({ ...wp(id, 'Work package'), _links: { status: { href: statusPath + id } } }));
  const project = { body: { _type: 'WorkPackageCollection', total: 3, count: 3, offset: 1, _embedded: { elements } } };
  const statuses = [4, 6].map(id => ({
    _type: 'Status', id, name: 'Status ' + id, isClosed: id === 6, _links: { self: { href: statusPath + id } },
  }));
  const catalog = { body: { _type: 'Collection', total: 2, count: 2, _embedded: { elements: statuses } } };
  const fixture = harness([project, catalog], { readOpenProjectCompletion });
  const result = await fixture.context.fetchOpenProjectWorkPackages({ ...config, fields: ['dueComplete'] }, { token: 'fixture' });
  assert.equal(new URL(fixture.calls[1].url).pathname, '/api/v3/statuses');
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  assert.deepEqual(Array.from(parseOpenProject(result).tasks, task => task.dueComplete), [false, true, undefined]);
  const denied = harness([project, { status: 403 }], { readOpenProjectCompletion });
  const unavailable = await denied.context.fetchOpenProjectWorkPackages({ ...config, fields: ['dueComplete'] }, { token: 'fixture' });
  assert.ok(parseOpenProject(unavailable).tasks.every(task => !Object.hasOwn(task, 'dueComplete')));
  const limited = harness([project, { status: 403, headers: { 'Retry-After': '120' } }], { readOpenProjectCompletion });
  await assert.rejects(limited.context.fetchOpenProjectWorkPackages({ ...config, fields: ['dueComplete'] },
    { token: 'fixture' }), /rate limit reached/);
  assert.equal(limited.calls.length, 2);
  const statusOnly = harness([project, { status: 503 }, { status: 503 }, { status: 503 }, catalog],
    { readOpenProjectCompletion });
  const statusesOnly = await statusOnly.context.fetchOpenProjectWorkPackages({ ...config, fields: ['status'] }, { token: 'fixture' });
  assert.deepEqual(Array.from(parseOpenProject(statusesOnly).tasks, task => task.column_name),
    ['Status 4', 'Status 6', 'Imported']);
  assert.ok(parseOpenProject(statusesOnly).tasks.every(task => !Object.hasOwn(task, 'dueComplete')));
});

test('OpenProject person write-back accepts explicit clears and keeps independent edits after validation errors', async () => {
  const credential = { token: 'fixture' };
  const item = { id: 41, lockVersion: 7, _links: { assignee: { href: '/api/v3/users/5' } } };
  for (const [preview, confirmed] of [
    [{ body: { _type: 'Form', _embedded: {
      schema: { assignee: { writable: true, required: false } }, payload: { _links: { assignee: null } },
    } } }, true],
    [{ status: 422 }, false],
  ]) {
    const saved = { id: 41, subject: 'Independent edit', _links: { assignee: null } };
    const { context, calls } = harness([preview, ...(confirmed ? [{ body: item }] : []), { body: saved }]);
    const warning = await context.updateOpenProjectWorkPackage(config, credential, item,
      { title: saved.subject, assignee: null });
    assert.deepEqual(calls.map(call => call.options.method || 'GET'), ['POST', ...(confirmed ? ['GET'] : []), 'PATCH']);
    assert.deepEqual(JSON.parse(calls.at(-1).options.body), {
      lockVersion: 7, subject: saved.subject, ...(confirmed ? { _links: { assignee: { href: null } } } : {}),
    });
    if (confirmed) assert.equal(warning, undefined);
    else assert.match(warning, /did not allow this assignee assignment/);
  }
});

test('OpenProject completion writes a unique confirmed workflow status in either direction', async () => {
  const { openProjectWorkspaceResourceChoices, openProjectCompletionStatus } = await import('../models/lib/apiImport/openproject.js');
  const status = (id, name, isClosed) => ({
    _type: 'Status', id, name, isClosed, _links: { self: { href: '/api/v3/statuses/' + id } },
  });
  const ready = status(4, 'Ready', false);
  const done = status(6, 'Done', true);
  const duplicate = status(7, 'Accepted', true);
  const unknown = status(8, 'Unknown', undefined);
  const catalog = [ready, done, duplicate, unknown];
  const collection = { body: { _type: 'Collection', total: catalog.length, count: catalog.length,
    _embedded: { elements: catalog } } };
  const form = rows => ({ body: { _type: 'Form', _embedded: { schema: {
    status: { writable: true, _links: { allowedValues: rows.map(row => row._links.self) } },
  } } } });
  const credential = { token: 'fixture' };
  const item = { id: 41, lockVersion: 7 };
  for (const [dueComplete, selected] of [[true, done], [false, ready]]) {
    const statusLink = selected._links.self;
    const result = { _links: { status: statusLink } };
    const { context, calls } = harness([form([ready, done]), collection,
      { body: { _type: 'Form', _embedded: { payload: result } } }, { body: item }, { body: { id: 41, ...result } },
    ], { openProjectWorkspaceResourceChoices, openProjectCompletionStatus });
    assert.equal(await context.updateOpenProjectWorkPackage(config, credential, item, { dueComplete }), undefined);
    assert.deepEqual(calls.map(call => call.options.method || 'GET'), ['POST', 'GET', 'POST', 'GET', 'PATCH']);
    assert.deepEqual(JSON.parse(calls.at(-1).options.body), { lockVersion: 7, ...result });
  }
  for (const [options, fields, rejected] of [
    [[ready, done, duplicate], {}, []],
    [[ready, done, unknown], {}, []],
    [[ready, done], { status: 'Ready' }, []],
    [[ready, done], {}, [{ status: 422 }]],
  ]) {
    const { context, calls } = harness([form(options), collection, ...rejected,
      { body: { id: 41, subject: 'Independent edit' } },
    ], { openProjectWorkspaceResourceChoices, openProjectCompletionStatus });
    assert.match(await context.updateOpenProjectWorkPackage(config, credential, item,
      { title: 'Independent edit', dueComplete: true, ...fields }), /requested (completion|status transition)/);
    assert.deepEqual(JSON.parse(calls.at(-1).options.body), { lockVersion: 7, subject: 'Independent edit' });
  }
  for (const status of [403, 408, 503]) {
    const { context, calls } = harness([form([ready, done]), { status }, { body: { id: 41, subject: 'Independent edit' } }],
      { openProjectWorkspaceResourceChoices, openProjectCompletionStatus });
    assert.match(await context.updateOpenProjectWorkPackage(config, credential, item,
      { title: 'Independent edit', dueComplete: true }), /requested completion/);
    assert.deepEqual(calls.map(call => call.options.method || 'GET'), ['POST', 'GET', 'PATCH']);
    assert.deepEqual(JSON.parse(calls.at(-1).options.body), { lockVersion: 7, subject: 'Independent edit' });
  }
  for (const status of [403, 429]) {
    const rateLimited = harness([form([ready, done]), { status, headers: { 'Retry-After': '120' } }],
      { openProjectWorkspaceResourceChoices, openProjectCompletionStatus });
    await assert.rejects(rateLimited.context.updateOpenProjectWorkPackage(config, credential, item,
      { title: 'Independent edit', dueComplete: true }), /rate limit reached/);
    assert.equal(rateLimited.calls.length, 2);
  }
  const filtered = harness([]);
  await assert.rejects(filtered.context.updateOpenProjectWorkPackage({ ...config, filterId: '4' },
    credential, item, { dueComplete: false }), /unfiltered list/);
  assert.equal(filtered.calls.length, 0);
});

test('Jira resolution write-back corrects a resolved issue only with one editable match', async () => {
  const credential = { token: 'fixture' };
  const source = { url: 'https://jira.example.test', projectKey: 'DEMO' };
  const issue = { id: '10', key: 'DEMO-1', fields: { summary: 'Old', resolution: { id: '2', name: 'Duplicate' } } };
  const fixed = { id: '1', name: 'Fixed' };
  const metadata = (options = [fixed], operations = ['set']) => ({ body: {
    fields: { resolution: { operations, allowedValues: options } },
  } });
  const inject = { require: name => name === '/models/lib/jiraSyncTextFields' ? require('../models/lib/jiraSyncTextFields') : require(name) };
  const saved = (resolution, project = 'DEMO') => ({ body: { ...issue, fields: { ...issue.fields, project: { key: project }, resolution } } });
  const accepted = harness([metadata(), { body: issue }, { status: 204 }, saved(fixed)], inject);
  const result = await accepted.context.updateJiraIssue(source, credential, issue, { resolution: 'Fixed' }, async () => true);
  assert.equal(result.updated, true);
  assert.equal(result.skippedResolution, undefined);
  assert.deepEqual(JSON.parse(accepted.calls[2].options.body), { fields: { resolution: { id: '1' } } });
  assert.equal(new URL(accepted.calls[3].url).searchParams.get('fields'), 'resolution,project');
  for (const response of [saved(issue.fields.resolution), saved(fixed, 'OTHER'), { status: 404 }]) {
    const unconfirmed = harness([metadata(), { body: issue }, { status: 204 }, response], inject);
    const result = await unconfirmed.context.updateJiraIssue(source, credential, issue, { resolution: 'Fixed' }, async () => true);
    assert.equal(result.skippedResolution, true);
    assert.equal(unconfirmed.calls.filter(call => call.options.method === 'PUT').length, 1);
  }
  for (const [original, resolution, meta] of [
    [issue, null, metadata()],
    [issue, 'Fixed', metadata([fixed, { ...fixed, id: '3' }])],
    [issue, 'Fixed', metadata([fixed], [])],
    [{ ...issue, fields: { summary: 'Old', resolution: null } }, 'Fixed', metadata()],
  ]) {
    const skipped = harness([meta, { body: original }, { status: 204 }], inject);
    const result = await skipped.context.updateJiraIssue(source, credential, original,
      { summary: 'Edited', resolution }, async () => true);
    assert.equal(result.skippedResolution, true);
    assert.deepEqual(JSON.parse(skipped.calls[2].options.body), { fields: { summary: 'Edited' } });
  }
  const current = { ...issue, fields: { ...issue.fields, resolution: null } };
  const changed = harness([metadata(), { body: current }], inject);
  const resolutionOnly = await changed.context.updateJiraIssue(source, credential, issue, { resolution: 'Fixed' }, async () => true);
  assert.equal(resolutionOnly.updated, false);
  assert.equal(resolutionOnly.skippedResolution, true);
  assert.equal(changed.calls.length, 2);

  const withTitle = harness([metadata(), { body: current }, { status: 204 }, {
    body: { ...current, fields: { ...current.fields, summary: 'Edited', project: { key: 'DEMO' } } },
  }], inject);
  const titleResult = await withTitle.context.updateJiraIssue(source, credential, issue,
    { summary: 'Edited', resolution: 'Fixed' }, async () => true);
  assert.deepEqual({ ...titleResult }, { updated: true, skippedStartDate: false, skippedResolution: true });
  assert.deepEqual(JSON.parse(withTitle.calls[2].options.body), { fields: { summary: 'Edited' } });
});

test('Jira issue type write-back confirms the target type on the same issue and project', async () => {
  const source = { url: 'https://jira.example.test', projectKey: 'DEMO' };
  const task = { id: '10', name: 'Task', subtask: false };
  const bug = { id: '11', name: 'Bug', subtask: false };
  const issue = { id: '41', key: 'DEMO-1', fields: { issuetype: task, project: { key: 'DEMO' } } };
  const metadata = { body: { fields: { issuetype: { operations: ['set'], allowedValues: [task, bug] } } } };
  const inject = { require: name => name === '/models/lib/jiraIssueType' ? require('../models/lib/jiraIssueType') : require(name) };
  for (const [type, project, confirmed] of [[bug, 'DEMO', true], [task, 'DEMO', false], [bug, 'OTHER', false]]) {
    const saved = { ...issue, fields: { issuetype: type, project: { key: project } } };
    const { context, calls } = harness([metadata, { body: issue }, { status: 204 }, { body: saved }], inject);
    const result = await context.updateJiraIssue(source, { token: 'fixture' }, issue, { issuetype: 'Bug' }, async () => true);
    assert.equal(result.confirmedIssueType, confirmed ? '11' : undefined);
    assert.equal(result.unconfirmedIssueType, confirmed ? undefined : true);
    assert.equal(result.skippedIssueType, confirmed ? undefined : true);
    assert.equal(new URL(calls[3].url).searchParams.get('fields'), 'issuetype,project');
  }
  for (const fields of [{ issuetype: bug }, {}]) {
    const current = { ...issue, fields: { ...fields, summary: 'Old' } };
    const { context, calls } = harness([metadata, { body: current }], inject);
    const result = await context.updateJiraIssue(source, { token: 'fixture' },
      { ...issue, fields: { ...issue.fields, summary: 'Old' } }, { issuetype: 'Bug', summary: 'New' }, async () => true);
    assert.deepEqual({ ...result }, {
      updated: false, skippedStartDate: false, skippedIssueType: true, unconfirmedIssueType: true,
    });
    assert.equal(calls.length, 2);
    assert.ok(calls.every(call => !call.options.method || call.options.method === 'GET'));
  }
});

test('OpenProject plans native label edits against the last synced assignments', () => {
  const { planOpenProjectLabelWriteBack } = require('../models/lib/openProjectVersions');
  const board = new Map([
    ['old', 'OpenProject label: Previous'], ['add', 'OpenProject label: New'], ['local', 'Release'],
  ]);
  const card = { syncLastSource: {}, syncLabelIds: ['old'], labelIds: ['add', 'local'] };
  const existing = { href: '/api/v3/labels/1', title: 'Previous' };
  const remote = { _links: { labels: [existing] } };
  assert.deepEqual(planOpenProjectLabelWriteBack(card, board, remote), [{ href: null, title: 'New' }]);
  assert.deepEqual(planOpenProjectLabelWriteBack({ ...card, labelIds: ['local'] }, board, remote), []);
  assert.equal(planOpenProjectLabelWriteBack({ ...card, syncLastSource: undefined }, board, remote), undefined);
  for (const labels of [undefined, [], [existing, { href: '/api/v3/labels/2', title: 'Other' }],
    [existing, { href: '/api/v3/labels/2' }]]) {
    assert.equal(planOpenProjectLabelWriteBack(card, board, { _links: { labels } }), undefined);
  }
});

test('OpenProject plans observed version label edits against the last synced names', () => {
  const { planOpenProjectObservedVersionWriteBack } = require('../models/lib/openProjectVersions');
  const board = new Map([['old', 'observed-in:Old'], ['new', 'observed-in:New'], ['local', 'Local']]);
  const card = { syncLastSource: {}, syncLabelIds: ['old'], labelIds: ['new', 'local'] };
  const existing = { href: '/api/v3/versions/1', title: 'Old' };
  const remote = { _links: { observedInVersions: [existing] } };
  assert.deepEqual(planOpenProjectObservedVersionWriteBack(card, board, remote), ['New']);
  assert.deepEqual(planOpenProjectObservedVersionWriteBack(card, board, {
    _links: { observedInVersions: [{ title: 'Old' }] },
    _embedded: { observedInVersions: [{ id: 1, name: 'Old' }] },
  }), ['New']);
  assert.deepEqual(planOpenProjectObservedVersionWriteBack({ ...card, labelIds: ['local'] }, board, remote), []);
  for (const observedInVersions of [undefined, [], [existing, { href: '/api/v3/versions/2', title: 'Concurrent' }]]) {
    assert.equal(planOpenProjectObservedVersionWriteBack(card, board, { _links: { observedInVersions } }), undefined);
  }
  assert.equal(planOpenProjectObservedVersionWriteBack({ ...card, labelIds: ['old'] }, board, remote), undefined);
});

test('OpenProject keeps same-named observed versions only when their saved IDs match', () => {
  const { planOpenProjectObservedVersionWriteBack } = require('../models/lib/openProjectVersions');
  const board = new Map([['old', 'observed-in:Old'], ['new', 'observed-in:New']]);
  const links = [1, 2].map(id => ({ href: '/api/v3/versions/' + id, title: 'Old' }));
  const card = { syncLastSource: { observedVersionReferences: JSON.stringify(links) },
    syncLabelIds: ['old'], labelIds: ['old', 'new'] };
  const remote = { _links: { observedInVersions: links } };
  assert.deepEqual(planOpenProjectObservedVersionWriteBack(card, board, remote),
    [...links.map(({ href }) => ({ href })), 'New']);
  assert.equal(planOpenProjectObservedVersionWriteBack({ ...card, syncLastSource: {} }, board, remote), undefined);
  assert.equal(planOpenProjectObservedVersionWriteBack(card, board, {
    _links: { observedInVersions: [links[0], { href: '/api/v3/versions/3', title: 'Old' }] },
  }), undefined);
});

test('OpenProject observed version write-back accepts only existing and writable retained IDs', async () => {
  const { allowedWorkLink, sameCustomChoice } = await import('../models/lib/openProjectApiExport.js');
  const old = [1, 2].map(id => ({ href: '/api/v3/versions/' + id, title: 'Old' }));
  const added = { href: '/api/v3/versions/3', title: 'New' };
  const workPackage = { id: 41, lockVersion: 7, _links: { observedInVersions: old } };
  const desired = [...old, added].map(({ href }) => ({ href }));
  const patch = { lockVersion: 7, _links: { observedInVersions: desired } };
  for (const mode of ['accepted', 'not-offered', 'not-assigned']) {
    const requested = mode === 'not-assigned' ? [{ href: added.href }] : [...desired.slice(0, 2), 'New'];
    const { context, calls } = harness(mode === 'not-assigned' ? [] : [
      { body: { _type: 'Form', _embedded: { schema: { observedInVersions: {
        writable: true, _links: { allowedValues: mode === 'not-offered' ? [old[0], added] : [...old, added] },
      } } } } },
      ...(mode === 'accepted' ? [
        { body: { _type: 'Form', _embedded: { payload: patch } } },
        { body: workPackage },
        { body: { id: 41, _links: patch._links } },
      ] : []),
    ], { allowedWorkLink, sameCustomChoice });
    const warning = await context.updateOpenProjectWorkPackage(config, { token: 'fixture' }, workPackage,
      { observedInVersions: requested });
    if (mode === 'accepted') {
      assert.equal(warning, undefined);
      assert.deepEqual(JSON.parse(calls.at(-1).options.body), patch);
    } else {
      assert.match(warning, /could not represent|could not resolve/);
      assert.equal(calls.some(call => call.options.method === 'PATCH'), false);
    }
  }
});

test('OpenProject validates and confirms observed version write-back without discarding other edits', async () => {
  const { allowedWorkLink, sameCustomChoice } = await import('../models/lib/openProjectApiExport.js');
  const { readOpenProjectVersionChoices } = await import('../models/lib/apiImport/openproject.js');
  const embedded = (id, name) => ({
    _links: { project: { href: '/api/v3/workspaces/5' }, observedInVersions: [{ title: name }] },
    _embedded: { observedInVersions: [{ id, name }] },
  });
  for (const mode of ['add', 'catalog', 'prefixed-catalog', 'absolute-catalog', 'clear', 'ambiguous', 'denied', 'foreign', 'unconfirmed', 'concurrent', 'embedded', 'embedded-concurrent']) {
    const names = mode === 'clear' ? [] : ['New'];
    const links = mode === 'clear' ? [] : [{ href: '/api/v3/versions/2' }];
    const allowedValues = [{ href: '/api/v3/versions/2', title: 'New' }];
    if (mode === 'ambiguous') allowedValues.push({ href: '/api/v3/versions/3', title: 'New' });
    const prefix = ['prefixed-catalog', 'absolute-catalog'].includes(mode) ? '/tracker' : '';
    const source = { ...config, url: new URL(prefix || '/', config.url).href };
    const linkPrefix = mode === 'absolute-catalog' ? source.url : prefix;
    const reportedLinks = mode === 'absolute-catalog' ? links.map(({ href }) => ({ href: source.url + href })) : links;
    const confirmedCatalog = ['catalog', 'prefixed-catalog', 'absolute-catalog'].includes(mode);
    const catalog = confirmedCatalog || mode === 'foreign';
    const choices = catalog ? { href: `${linkPrefix}/api/v3/workspaces/${confirmedCatalog ? 5 : 6}/versions` } : allowedValues;
    const wroteVersions = !['ambiguous', 'denied', 'foreign'].includes(mode);
    const usesEmbedded = mode.startsWith('embedded');
    const concurrent = ['concurrent', 'embedded-concurrent'].includes(mode);
    const workPackage = { id: 41, lockVersion: 7, ...(usesEmbedded ? embedded(1, 'Old') : { _links: {
      project: { href: '/api/v3/workspaces/5' },
      observedInVersions: [{ href: '/api/v3/versions/1', title: 'Old' }],
    } }) };
    const title = 'Independent edit';
    const patch = { lockVersion: 7, subject: title, ...(wroteVersions ? { _links: { observedInVersions: links } } : {}) };
    const responses = [
      mode === 'denied' ? { status: 403 } : { body: { _type: 'Form', _embedded: {
        schema: { observedInVersions: { writable: true, required: false, _links: { allowedValues: choices } } },
      } } },
      ...(confirmedCatalog ? [{ body: { _type: 'Collection', total: 1, count: 1, _embedded: {
        elements: [{ id: 2, name: 'New', _links: { self: { href: linkPrefix + '/api/v3/versions/2' } } }],
      } } }] : []),
      ...(wroteVersions ? [{ body: { _type: 'Form', _embedded: { payload: usesEmbedded ? embedded(2, 'New') : { ...patch, _links: { observedInVersions: reportedLinks } } } } },
        { body: concurrent ? { ...workPackage, ...embedded(3, 'Old') } : workPackage }] : []),
      { body: { id: 41, subject: title,
        ...(usesEmbedded ? embedded(2, 'New') : { _links: { observedInVersions: mode === 'unconfirmed' ? [] : reportedLinks } }) } },
    ];
    const { context, calls } = harness(responses, { allowedWorkLink, sameCustomChoice, readOpenProjectVersionChoices });
    const result = await context.updateOpenProjectWorkPackage(source, { token: 'fixture' }, workPackage, { title, observedInVersions: names });
    assert.equal(calls.length, (wroteVersions ? 4 : 2) + Number(confirmedCatalog));
    if (confirmedCatalog) assert.equal(new URL(calls[1].url).pathname, prefix + '/api/v3/workspaces/5/versions');
    assert.deepEqual(JSON.parse(calls.at(-1).options.body), concurrent ? { lockVersion: 7, subject: title } : patch);
    if (concurrent) assert.match(result, /remote assignments were preserved/);
    else if (['add', 'catalog', 'prefixed-catalog', 'absolute-catalog', 'clear', 'embedded'].includes(mode)) assert.equal(result, undefined);
    else assert.match(result, /could not resolve|did not confirm/);
  }
});

test('OpenProject reports category form conflicts before sending an update', async () => {
  const { allowedWorkLink, sameCustomChoice } = await import('../models/lib/openProjectApiExport.js');
  const workPackage = { id: 41, lockVersion: 7, _links: { category: { href: '/api/v3/categories/1' } } };
  const schema = { category: { writable: true, required: false } };
  for (const forms of [[], [{ body: { _type: 'Form', _embedded: { schema } } }]]) {
    const { context, calls } = harness([...forms, { status: 409 }], { allowedWorkLink, sameCustomChoice });
    const warning = await context.updateOpenProjectWorkPackage(config, { token: 'fixture' }, workPackage,
      { title: 'Independent edit', categoryLabels: [] });
    assert.match(warning, /work package 41 with HTTP 409/);
    assert.deepEqual(calls.map(call => call.options.method), Array(forms.length + 1).fill('POST'));
  }
});

test('OpenProject plans category labels for both category API shapes', () => {
  const { planOpenProjectCategoryLabelWriteBack } = require('../models/lib/openProjectVersions');
  const board = new Map([
    ['old', 'OpenProject category: Old'], ['new', 'OpenProject category: New'], ['other', 'OpenProject category: Other'],
  ]);
  const card = { syncLastSource: {}, syncLabelIds: ['old'], labelIds: ['new', 'other'] };
  const existing = { href: '/api/v3/categories/1', title: 'Old' };
  const plan = (labels, links) => planOpenProjectCategoryLabelWriteBack({ ...card, labelIds: labels }, board, { _links: links });
  assert.deepEqual(plan(['new', 'other'], { categories: [existing] }), ['New', 'Other']);
  assert.deepEqual(plan(['new'], { category: existing }), ['New']);
  assert.deepEqual(plan([], { category: existing }), []);
  assert.equal(plan(['new', 'other'], { category: existing }), undefined);
  assert.equal(plan(['new'], { categories: [existing, { href: '/api/v3/categories/2', title: 'Concurrent' }] }), undefined);
  const links = [existing, { href: '/api/v3/categories/2', title: 'Old' }];
  const remote = { _links: { categories: links } };
  const duplicate = { ...card, labelIds: ['old', 'new'],
    syncLastSource: { categoryReferences: JSON.stringify(links) } };
  assert.deepEqual(planOpenProjectCategoryLabelWriteBack(duplicate, board, remote),
    [{ href: links[0].href }, { href: links[1].href }, 'New']);
  assert.deepEqual(planOpenProjectCategoryLabelWriteBack(duplicate, board, { _links: { categories: [...links].reverse() } }),
    [{ href: links[1].href }, { href: links[0].href }, 'New']);
  const changed = { _links: { categories: [existing, { href: '/api/v3/categories/3', title: 'Old' }] } };
  assert.equal(planOpenProjectCategoryLabelWriteBack(duplicate, board, changed), undefined);

});

test('OpenProject uses the writable category link shape and rejects ambiguous choices', async () => {
  const { allowedWorkLink, sameCustomChoice } = await import('../models/lib/openProjectApiExport.js');
  const title = 'Independent edit';
  const original = { href: '/api/v3/categories/1', title: 'Old' };
  for (const mode of ['legacy', 'legacy-clear', 'multiple', 'multiple-clear', 'ambiguous', 'absolute', 'foreign', 'wrong-preview']) {
    const single = mode.startsWith('legacy');
    const field = single ? 'category' : 'categories';
    const clear = mode.endsWith('clear');
    const names = clear ? [] : mode === 'multiple' ? ['New', 'Other'] : ['New'];
    const desired = single ? { href: clear ? null : '/api/v3/categories/2' }
      : clear ? [] : names.map((_, index) => ({ href: `/api/v3/categories/${index + 2}` }));
    const allowedValues = [{ href: '/api/v3/categories/2', title: 'New' }, { href: '/api/v3/categories/3', title: 'Other' }];
    if (mode === 'ambiguous') allowedValues.push({ href: '/api/v3/categories/4', title: 'New' });
    if (mode === 'absolute' || mode === 'foreign') {
      allowedValues[0].href = new URL(allowedValues[0].href,
        mode === 'foreign' ? 'https://other.invalid' : config.url).href;
    }
    const offeredCategory = !['ambiguous', 'foreign'].includes(mode);
    const wroteCategory = offeredCategory && mode !== 'wrong-preview';
    const patch = { lockVersion: 7, subject: title, ...(wroteCategory ? { _links: { [field]: desired } } : {}) };
    const workPackage = { id: 41, lockVersion: 7, _links: { [field]: single ? original : [original] } };
    const responses = [
      { body: { _type: 'Form', _embedded: { schema: { [field]: { writable: true, required: false, _links: { allowedValues } } } } } },
      ...(offeredCategory ? [{ body: { _type: 'Form', _embedded: { payload: wroteCategory ? patch
        : { id: 42, _links: { [field]: desired } } } } }] : []),
      ...(wroteCategory ? [{ body: workPackage }] : []),
      { body: { id: 41, subject: title, _links: { [field]: mode === 'legacy-clear' ? null : desired } } },
    ];
    const { context, calls } = harness(responses, { allowedWorkLink, sameCustomChoice });
    const result = await context.updateOpenProjectWorkPackage(config, { token: 'fixture' }, workPackage, { title, categoryLabels: names });
    assert.equal(calls.length, wroteCategory ? 4 : offeredCategory ? 3 : 2);
    assert.deepEqual(JSON.parse(calls.at(-1).options.body), patch);
    if (wroteCategory) assert.equal(result, undefined);
    else assert.match(result, offeredCategory ? /did not confirm/ : /could not resolve/);
  }
});

test('OpenProject category write-back keeps verified existing IDs and validates new categories', async () => {
  const { allowedWorkLink, sameCustomChoice } = await import('../models/lib/openProjectApiExport.js');
  const current = [1, 2].map(id => ({ href: '/api/v3/categories/' + id, title: 'Shared' }));
  const newCategory = { href: '/api/v3/categories/3', title: 'New' };
  const workPackage = { id: 41, lockVersion: 7, _links: { categories: current } };
  const desired = [...current, newCategory].map(({ href }) => ({ href }));
  const patch = { lockVersion: 7, _links: { categories: desired } };
  const { context, calls } = harness([
    { body: { _type: 'Form', _embedded: { schema: { categories: {
      writable: true, _links: { allowedValues: [...current, newCategory] },
    } } } } },
    { body: { _type: 'Form', _embedded: { payload: patch } } },
    { body: workPackage },
    { body: { id: 41, _links: patch._links } },
  ], { allowedWorkLink, sameCustomChoice });
  const result = await context.updateOpenProjectWorkPackage(config, { token: 'fixture' }, workPackage,
    { categoryLabels: [...desired.slice(0, 2), 'New'] });
  assert.equal(result, undefined);
  assert.deepEqual(JSON.parse(calls.at(-1).options.body), patch);
});

test('OpenProject plans priority replacement and optional phase changes from labels', () => {
  const { planOpenProjectSingleLabelWriteBack } = require('../models/lib/openProjectVersions');
  const board = new Map([
    ['normal', 'priority:Normal'], ['high', 'priority:High'],
    ['delivery', 'OpenProject phase: Delivery'], ['review', 'OpenProject phase: Review'],
  ]);
  const priority = { href: '/api/v3/priorities/1', title: 'Normal' };
  const projectPhase = { href: '/api/v3/project_phases/4', title: 'Delivery' };
  const read = (labelIds, links = { priority, projectPhase }, syncLabelIds = ['normal', 'delivery']) =>
    planOpenProjectSingleLabelWriteBack({ syncLastSource: {}, syncLabelIds, labelIds }, board, { _links: links });
  assert.deepEqual(read(['high']), { priority: 'High', projectPhase: null });
  assert.deepEqual(read(['normal', 'review'], { priority, projectPhase: null }, ['normal']), { projectPhase: 'Review' });
  assert.deepEqual(read(['normal', 'high', 'delivery', 'review']), {});
  assert.deepEqual(read([], { priority: { href: '/api/v3/priorities/2', title: 'High' }, projectPhase: undefined }), {});
  assert.deepEqual(read(['high', 'review'], { priority, projectPhase: { href: '/api/v3/project_phases/5', title: 'Concurrent' } }),
    { priority: 'High' });
});

test('OpenProject checks label edits on the versioned form and preserves independent edits', async () => {
  const credential = { token: 'fixture' };
  const workPackage = { id: 41, lockVersion: 7, _links: { labels: [{ href: '/api/v3/labels/1', title: 'Previous' }] } };
  for (const mode of ['created', 'reused-existing', 'cleared', 'form-rejected', 'response-incomplete', 'concurrent-label-edit']) {
    const labels = mode === 'cleared' ? [] : [{ href: null, title: 'New' }];
    const payload = { lockVersion: 7, subject: 'Independent edit', _links: { labels } };
    const accepted = mode !== 'form-rejected';
    const saved = [{ href: '/api/v3/labels/2', title: 'New' }];
    const preview = mode === 'reused-existing' ? { ...payload, _links: { labels: saved } } : payload;
    const concurrent = mode === 'concurrent-label-edit';
    const current = concurrent ? { ...workPackage, _links: { labels: saved } } : workPackage;
    const { context, calls } = harness([
      { body: { _type: 'Form', _embedded: { payload: preview, validationErrors: accepted ? {} : { labels: {} } } } },
      ...(accepted ? [{ body: current }] : []),
      { body: { id: 41, subject: payload.subject, _links: { labels: ['created', 'reused-existing'].includes(mode) ? saved : [] } } },
    ]);
    const result = await context.updateOpenProjectWorkPackage(config, credential, workPackage, { title: payload.subject, labels });
    assert.match(calls[0].url, /work_packages\/41\/form$/);
    assert.deepEqual(calls.map(call => call.options.method || 'GET'), accepted ? ['POST', 'GET', 'PATCH'] : ['POST', 'PATCH']);
    assert.deepEqual(JSON.parse(calls[0].options.body), payload);
    assert.deepEqual(JSON.parse(calls.at(-1).options.body), accepted && !concurrent ? payload : { lockVersion: 7, subject: payload.subject });
    if (concurrent) assert.match(result, /remote assignments were preserved/);
    else if (mode === 'form-rejected' || mode === 'response-incomplete') assert.match(result, /did not confirm/);
    else assert.equal(result, undefined);
  }
});

test('OpenProject preserves required or unconfirmed link fields while writing other edits', async () => {
  const credential = { token: 'fixture' };
  const workPackage = { id: 41, lockVersion: 7 };
  for (const [field, property] of [
    ['budget', { writable: true, required: true }],
    ['category', { writable: true }],
    ['projectPhase', { writable: false, required: false }],
  ]) {
    const { context, calls } = harness([
      { body: { _embedded: { schema: { [field]: property } } } },
      { body: { id: 41, subject: 'Updated title' } },
    ]);
    const warning = await context.updateOpenProjectWorkPackage(config, credential, workPackage, {
      title: 'Updated title', [field]: null,
    });
    assert.match(warning, new RegExp(field + ' as writable and optional'));
    assert.equal(calls[1].options.method, 'PATCH');
    assert.deepEqual(JSON.parse(calls[1].options.body), { lockVersion: 7, subject: 'Updated title' });
  }
});

test('OpenProject clears optional progress and sends other edits when progress is required', async () => {
  const credential = { token: 'fixture' };
  const workPackage = { id: 41, lockVersion: 7, _links: { schema: { href: '/api/v3/work_packages/schemas/10-20' } } };
  const { openProjectSchemaPath } = await import('../models/lib/apiImport/openproject.js');
  for (const required of [true, false, undefined]) {
    const expected = required === false ? { percentageDone: null } : {};
    const { context, calls } = harness([
      { body: { percentageDone: { writable: true, required } } },
      { body: { id: 41, subject: 'Updated title', ...expected } },
    ], { openProjectSchemaPath });
    const warning = await context.updateOpenProjectWorkPackage(config, credential, workPackage, {
      title: 'Updated title', progress: null,
    });
    if (required === false) assert.equal(warning, undefined);
    else assert.match(warning, /progress field as optional/);
    assert.deepEqual(JSON.parse(calls[1].options.body), { lockVersion: 7, subject: 'Updated title', ...expected });
  }
});

test('OpenProject writes whole-day duration equivalents and reports unsupported edits independently', async () => {
  const credential = { token: 'fixture' };
  const workPackage = { id: 41, lockVersion: 7, dueDate: '2028-03-04' };
  for (const [item, duration, expected, message] of [
    [workPackage, 'PT48H', { duration: 'P2D' }],
    [workPackage, 'P1DT24H', { duration: 'P2D' }],
    [workPackage, 'PT25H', {}, /requires whole days/],
    [workPackage, null, {}, /duration as writable and optional/],
    [{ ...workPackage, dueDate: null }, 'P2D', { duration: 'P2D' }],
    [{ ...workPackage, date: '2028-03-04' }, 'P2D', {}, /milestones do not have an editable duration/],
  ]) {
    const { context, calls } = harness([{ body: { id: 41, subject: 'Updated title', duration: 'PT48H' } }]);
    const warning = await context.updateOpenProjectWorkPackage(config, credential, item, { title: 'Updated title', duration });
    if (message) assert.match(warning, message);
    else assert.equal(warning, undefined);
    assert.deepEqual(JSON.parse(calls[0].options.body), { lockVersion: 7, subject: 'Updated title', ...expected });
  }
});

test('OpenProject writes valid fields alongside unsupported numeric edits', async () => {
  const credential = { token: 'fixture' };
  const workPackage = { id: 41, lockVersion: 7 };
  const { context, calls } = harness([{ body: { id: 41, subject: 'Updated title', remainingTime: 'PT30M' } }]);
  const warning = await context.updateOpenProjectWorkPackage(config, credential, workPackage, {
    title: 'Updated title', originalEstimate: 1.0001, remainingEstimate: 0.5, estimate: 1.5, progress: 10.5,
  });
  assert.match(warning, /whole-second precision/);
  assert.match(warning, /nonnegative whole numbers/);
  assert.match(warning, /whole percentage/);
  assert.deepEqual(JSON.parse(calls[0].options.body), {
    lockVersion: 7, subject: 'Updated title', remainingTime: 'PT1800S',
  });
});

test('OpenProject reports an unconfirmed update alongside skipped field warnings', async () => {
  const credential = { token: 'fixture' };
  const workPackage = { id: 41, lockVersion: 7 };
  for (const response of [{ id: 42, subject: 'Local edit' }, { id: 41, subject: 'Original' }]) {
    const { context, calls } = harness([{ body: response }]);
    const warning = await context.updateOpenProjectWorkPackage(config, credential, workPackage, {
      title: 'Local edit', estimate: 1.5,
    });
    assert.match(warning, /story points must be nonnegative whole numbers/);
    assert.match(warning, /did not confirm the update for work package 41/);
    assert.deepEqual(calls.map(call => call.options.method), ['PATCH']);
  }
});

test('OpenProject reports work package PATCH conflicts and validation errors without retrying', async () => {
  const credential = { token: 'fixture' };
  const workPackage = { id: 41, lockVersion: 7 };
  for (const status of [409, 422, 503]) {
    const { context, calls } = harness([{ status }]);
    const result = context.updateOpenProjectWorkPackage(config, credential, workPackage, { title: 'Local edit' });
    if (status === 503) await assert.rejects(result, /HTTP 503/);
    else assert.match(await result, new RegExp(`work package 41 with HTTP ${status}`));
    assert.deepEqual(calls.map(call => call.options.method), ['PATCH']);
  }
});

test('OpenProject honors date restrictions without dropping independent edits', async () => {
  const credential = { token: 'fixture' };
  const path = '/api/v3/work_packages/schemas/10-20';
  const workPackage = { id: 41, lockVersion: 7, _links: { schema: { href: path } } };
  const { openProjectSchemaPath } = await import('../models/lib/apiImport/openproject.js');
  const { context, calls } = harness([
    { body: { startDate: { writable: false }, dueDate: { writable: true, required: true } } },
    { body: { id: 41, subject: 'Updated title' } },
  ], { openProjectSchemaPath });
  const warning = await context.updateOpenProjectWorkPackage(config, credential, workPackage, {
    title: 'Updated title', startDate: '2028-03-01', dueDate: '',
  });
  assert.match(warning, /startDate as read-only/);
  assert.match(warning, /requires dueDate/);
  assert.equal(new URL(calls[0].url).pathname, path);
  assert.deepEqual(JSON.parse(calls[1].options.body), { lockVersion: 7, subject: 'Updated title' });
  const milestone = harness([{ body: { date: { writable: true, required: true } } }], { openProjectSchemaPath });
  assert.match(await milestone.context.updateOpenProjectWorkPackage(config, credential,
    { ...workPackage, date: '2028-03-01' }, { dueDate: '' }), /requires date/);
  assert.equal(milestone.calls.length, 1);
});

test('OpenProject progress write-back requires a matching schema receipt', async () => {
  const credential = { token: 'fixture' };
  const path = '/api/v3/work_packages/schemas/10-20';
  const base = 'https://projects.example.test/tracker';
  const source = { ...config, url: base };
  const workPackage = { id: 41, lockVersion: 7, _links: { schema: { href: base + path } } };
  const fields = { title: 'Updated title', progress: 10 };
  const { openProjectSchemaPath } = await import('../models/lib/apiImport/openproject.js');
  for (const [href, accepted] of [
    [base + path, true], [base + path.replace('10-20', '10-21'), false],
    ['https://foreign.example.test/tracker' + path, false],
  ]) {
    const { context, calls } = harness([
      { body: { _links: { self: { href } }, percentageDone: { writable: true } } },
      { body: { id: 41, subject: fields.title, percentageDone: fields.progress } },
    ], { openProjectSchemaPath });
    const warning = await context.updateOpenProjectWorkPackage(source, credential, workPackage, fields);
    assert.equal(new URL(calls[0].url).pathname, '/tracker' + path);
    assert.deepEqual(JSON.parse(calls[1].options.body), {
      lockVersion: 7, subject: fields.title, ...(accepted ? { percentageDone: fields.progress } : {}),
    });
    if (accepted) assert.equal(warning, undefined);
    else assert.match(warning, /progress field as writable/);
  }
  const rejected = harness([], { openProjectSchemaPath });
  const foreign = { ...workPackage, _links: { schema: { href: 'https://foreign.example.test/tracker' + path } } };
  assert.match(await rejected.context.updateOpenProjectWorkPackage(source, credential, foreign, { progress: 10 }),
    /progress field as writable/);
  assert.deepEqual(rejected.calls, []);
});

test('OpenProject honors effort field restrictions without suppressing independent edits', async () => {
  const credential = { token: 'fixture' };
  const path = '/api/v3/work_packages/schemas/10-20';
  const workPackage = { id: 41, lockVersion: 7, _links: { schema: { href: path } } };
  const { openProjectSchemaPath } = await import('../models/lib/apiImport/openproject.js');
  const { context, calls } = harness([
    { body: { estimatedTime: { writable: false }, remainingTime: { writable: true, required: true },
      storyPoints: { writable: true, required: false } } },
    { body: { id: 41, subject: 'Updated title', storyPoints: null } },
  ], { openProjectSchemaPath });
  const warning = await context.updateOpenProjectWorkPackage(config, credential, workPackage, {
    title: 'Updated title', originalEstimate: 1, remainingEstimate: null, estimate: null,
  });
  assert.match(warning, /estimatedTime as read-only/);
  assert.match(warning, /requires remainingTime/);
  assert.equal(new URL(calls[0].url).pathname, path);
  assert.deepEqual(JSON.parse(calls[1].options.body), {
    lockVersion: 7, subject: 'Updated title', storyPoints: null,
  });
  assert.equal(calls.length, 2);
});

test('OpenProject honors read-only scheduling fields and writes independent edits', async () => {
  const credential = { token: 'fixture' };
  const workPackage = { id: 41, lockVersion: 7, dueDate: '2028-03-04',
    _links: { schema: { href: '/api/v3/work_packages/schemas/10-20' } } };
  const { openProjectSchemaPath } = await import('../models/lib/apiImport/openproject.js');
  const { context, calls } = harness([
    { body: { scheduleManually: { writable: false }, ignoreNonWorkingDays: { writable: true },
      duration: { writable: false }, percentageDone: { writable: true } } },
    { body: { id: 41, subject: 'Updated title', ignoreNonWorkingDays: false, percentageDone: 10 } },
  ], { openProjectSchemaPath });
  const warning = await context.updateOpenProjectWorkPackage(config, credential, workPackage, {
    title: 'Updated title', scheduleManually: false, ignoreNonWorkingDays: false, duration: 'P2D', progress: 10,
  });
  assert.match(warning, /scheduleManually as read-only/);
  assert.match(warning, /duration as read-only/);
  assert.equal(calls.length, 2);
  assert.deepEqual(JSON.parse(calls[1].options.body), {
    lockVersion: 7, subject: 'Updated title', ignoreNonWorkingDays: false, percentageDone: 10,
  });
});

test('OpenProject clears an explicitly optional duration when the dates do not derive it', async () => {
  const credential = { token: 'fixture' };
  const undated = { id: 41, lockVersion: 7, duration: 'P2D', startDate: null, dueDate: null,
    _links: { schema: { href: '/api/v3/work_packages/schemas/10-20' } } };
  const { openProjectSchemaPath } = await import('../models/lib/apiImport/openproject.js');
  const { context, calls } = harness([
    { body: { duration: { writable: true, required: false } } }, { body: { id: 41, duration: null } },
  ], { openProjectSchemaPath });
  assert.equal(await context.updateOpenProjectWorkPackage(config, credential, undated, { duration: null }), undefined);
  assert.deepEqual(JSON.parse(calls[1].options.body), { lockVersion: 7, duration: null });
  const dated = harness([
    { body: { subject: { writable: true }, duration: { writable: true, required: false } } },
    { body: { id: 41, subject: 'Renamed' } },
  ], { openProjectSchemaPath });
  assert.match(await dated.context.updateOpenProjectWorkPackage(config, credential,
    { ...undated, startDate: '2028-03-01', dueDate: '2028-03-02' }, { title: 'Renamed', duration: null }), /derives duration/);
  assert.deepEqual(JSON.parse(dated.calls[1].options.body), { lockVersion: 7, subject: 'Renamed' });
});

test('catalog date write-back confirms clears and rechecks the full range against the latest version', async () => {
  const credential = { token: 'fixture' };
  const source = { ...config, type: 'openproject' };
  const row = { id: 21, startDate: '2028-02-01', endDate: '2028-03-01',
    _links: { definingProject: { href: '/api/v3/workspaces/7' } } };
  const form = payload => ({ body: { _type: 'Form', _embedded: { payload } } });
  const clear = harness([form({ endDate: null }), { body: row }, { body: { ...row, endDate: null } }]);
  assert.equal(await clear.context.updateSyncCatalogVersion(source, credential, row,
    { before: { plannedEnd: row.endDate }, fields: { plannedEnd: null } }, '7', async () => true), true);
  assert.deepEqual(JSON.parse(clear.calls[2].options.body), { endDate: null });

  const moved = '2028-02-20';
  const competing = harness([form({ startDate: moved }), { body: { ...row, endDate: '2028-02-10' } }]);
  assert.equal(await competing.context.updateSyncCatalogVersion(source, credential, row,
    { before: { plannedStart: row.startDate }, fields: { plannedStart: moved } }, '7', async () => true), false);
  assert.equal(competing.calls.length, 2);

  const jira = harness([{ body: { ...row, releaseDate: row.endDate } },
    { body: { ...row, releaseDate: Date.parse(moved) } }]);
  assert.equal(await jira.context.updateSyncCatalogVersion({ url: 'https://jira.example.test', type: 'jira' },
    credential, { id: row.id }, { before: { plannedEnd: row.endDate }, fields: { plannedEnd: moved } },
    undefined, async () => true), true);
  assert.deepEqual(JSON.parse(jira.calls[1].options.body), { releaseDate: moved });
});

test('Jira catalog write-back sends null dates and requires an explicit confirmation', async () => {
  const credential = { username: 'fixture', token: 'fixture' };
  const row = { id: '21', projectId: 7, startDate: '2028-02-01', releaseDate: '2028-03-01' };
  const change = {
    before: { plannedStart: row.startDate, plannedEnd: row.releaseDate },
    fields: { plannedStart: null, plannedEnd: null },
  };
  for (const [url, version, response] of [
    ['https://demo.atlassian.net', 3, { startDateSet: false, releaseDateSet: false }],
    ['https://jira.example.test', 2, { startDate: null, releaseDate: null }],
  ]) {
    const source = { type: 'jira', url };
    const accepted = harness([{ body: row }, { body: { id: row.id, projectId: row.projectId, ...response } }]);
    assert.equal(await accepted.context.updateSyncCatalogVersion(source, credential, row, change, undefined,
      async () => true), true);
    assert.deepEqual(JSON.parse(accepted.calls[1].options.body), { startDate: null, releaseDate: null });
    assert.equal(new URL(accepted.calls[1].url).pathname, '/rest/api/' + version + '/version/21');
    const changed = harness([{ body: { ...row, releaseDate: '2028-03-02' } }]);
    assert.equal(await changed.context.updateSyncCatalogVersion(source, credential, row, change, undefined,
      async () => true), false);
    assert.equal(changed.calls.length, 1);
    for (const dates of [
      {},
      { startDate: null, startDateSet: true, releaseDate: null },
      { startDate: null, releaseDate: null, releaseDateSet: true },
      { startDate: row.startDate, startDateSet: false, releaseDate: null },
    ]) {
      const unconfirmed = harness([{ body: row }, { body: { id: row.id, projectId: row.projectId, ...dates } }]);
      await assert.rejects(unconfirmed.context.updateSyncCatalogVersion(source, credential, row, change, undefined,
        async () => true), { code: 'catalog-version-unconfirmed', message: /did not confirm/ });
    }
  }
});

test('Jira sprint write-back rechecks identity, date range and scope before sending a partial update', async () => {
  const values = require('../models/lib/listSyncPlanning.js');
  const row = { id: 31, originBoardId: 7, state: 'future', name: 'Sprint', goal: 'Goal',
    startDate: '2028-03-01T10:00:00+02:00', endDate: '2028-03-14T10:00:00+02:00' };
  const source = { type: 'jira', url: 'https://jira.example.test' };
  const change = {
    before: { goal: 'Goal', plannedStart: '2028-03-01T08:00:00.000Z', plannedEnd: '2028-03-14T08:00:00.000Z' },
    fields: { goal: '', plannedStart: '2028-03-02T08:00:00.000Z' },
  };
  const confirmed = { ...row, goal: '', startDate: change.fields.plannedStart };
  for (const [current, stillCurrent] of [[{ ...row, originBoardId: 8 }, true], [{ ...row, state: 'active' }, true],
    [{ ...row, endDate: '2028-03-12T08:00:00Z' }, true], [row, false]]) {
    const { context, calls } = harness([{ body: current }], values);
    assert.equal(await context.updateJiraCatalogSprint(source, { token: 'fixture' }, row, change, async () => stillCurrent), false);
    assert.equal(calls.length, 1);
  }
  const { context, calls } = harness([{ body: row }, { body: confirmed }], values);
  assert.equal(await context.updateJiraCatalogSprint(source, { token: 'fixture' }, row, change, async () => true), true);
  assert.deepEqual(calls.map(call => call.options.method), [undefined, 'POST']);
  assert.deepEqual(JSON.parse(calls[1].options.body), { goal: '', startDate: '2028-03-02T08:00:00.000Z' });
  const unconfirmed = harness([{ body: row }, { body: row }], values);
  await assert.rejects(unconfirmed.context.updateJiraCatalogSprint(source, { token: 'fixture' }, row, change, async () => true),
    { code: 'catalog-sprint-unconfirmed' });
});

test('OpenProject resolves bare priority choices before applying versioned write-back', async () => {
  const { sameCustomChoice } = await import('../models/lib/openProjectApiExport.js');
  const credential = { token: 'fixture' };
  const workPackage = { id: 41, lockVersion: 7 };
  const first = '/api/v3/priorities/4';
  const second = '/api/v3/priorities/5';
  const priority = { href: first };
  const form = { body: { _type: 'Form', _embedded: { schema: {
    priority: { writable: true, _links: { allowedValues: [priority, { href: second },
      { href: 'https://other.example/api/v3/priorities/6' }] } },
  } } } };
  const choice = (id, name) => ({ body: { _type: 'Priority', id, name, active: true,
    _links: { self: { href: '/api/v3/priorities/' + id } } } });
  for (const [mode, response] of [
    ['unique', choice(5, 'Normal')],
    ['ambiguous', choice(5, 'High')],
    ['unavailable', { status: 403 }],
    ['wrong-id', choice(6, 'Normal')],
  ]) {
    const confirmed = { id: 41, subject: 'Independent edit',
      ...(mode === 'unique' ? { _links: { priority } } : {}) };
    const { context, calls } = harness([form, choice(4, 'High'), response,
      ...(mode === 'unique' ? [{ body: workPackage }] : []), { body: confirmed }], { sameCustomChoice });
    const warning = await context.updateOpenProjectWorkPackage(config, credential, workPackage,
      { priority: 'High', title: 'Independent edit' });
    assert.deepEqual(calls.map(call => new URL(call.url).pathname), [
      '/api/v3/work_packages/41/form', first, second, '/api/v3/work_packages/41',
      ...(mode === 'unique' ? ['/api/v3/work_packages/41'] : []),
    ]);
    assert.deepEqual(JSON.parse(calls.at(-1).options.body), {
      lockVersion: 7, subject: confirmed.subject, ...(confirmed._links ? { _links: confirmed._links } : {}),
    });
    if (mode === 'unique') assert.equal(warning, undefined);
    else assert.match(warning, /priority as a unique allowed value/);
  }
});

test('OpenProject confirms scalar custom changes with the lock version before writing', async () => {
  const { sameScalarWorkValue } = await import('../models/lib/openProjectApiExport.js');
  const key = 'customField9';
  const upstream = { id: 41, lockVersion: 7, [key]: 5 };
  const editorForm = (property, payload) => ({ body: { _type: 'Form',
    _embedded: { schema: { [key]: property }, payload } } });
  for (const [mode, property, previewValue] of [
    ['writable', { type: 'Integer', writable: true }, 0],
    ['required clear', { type: 'Integer', writable: true, required: true }, null],
    ['changed upstream', { type: 'Integer', writable: true }, 0],
    ['optional clear', { type: 'Integer', writable: true, required: false }, null],
    ['read-only', { type: 'Integer', writable: false }, 0],
    ['type changed', { type: 'Float', writable: true }, 0],
    ['form changed value', { type: 'Integer', writable: true }, 2],
  ]) {
    const value = previewValue === null ? null : 0;
    const applies = mode === 'writable' || mode === 'optional clear';
    const patch = { lockVersion: 7, subject: 'Independent edit', ...(applies ? { [key]: value } : {}) };
    const changed = mode === 'changed upstream';
    const { context, calls } = harness([editorForm(property, { [key]: previewValue }),
      ...(applies || changed ? [{ body: changed ? { ...upstream, [key]: 6 } : upstream }] : []),
      { body: { id: 41, ...patch } }], { sameScalarWorkValue });
    const warning = await context.updateOpenProjectWorkPackage(config, { token: 'fixture' }, upstream, {
      title: 'Independent edit', openProjectCustomFields: [{ key, type: 'Integer', value }],
    }, async () => true);
    assert.deepEqual(calls.filter(call => call.options.body).map(call => JSON.parse(call.options.body)), [
      { lockVersion: 7, subject: 'Independent edit', [key]: value }, patch,
    ]);
    if (changed) assert.match(warning, /custom field customField9 changed before write-back/);
    else if (applies) assert.equal(warning, undefined);
    else assert.match(warning, /did not confirm the requested custom field/);
  }
  const stale = harness([editorForm({ type: 'Integer', writable: true }, { [key]: 0 })], { sameScalarWorkValue });
  await stale.context.updateOpenProjectWorkPackage(config, { token: 'fixture' }, upstream,
    { openProjectCustomFields: [{ key, type: 'Integer', value: 0 }] }, async () => false);
  assert.equal(stale.calls.length, 1);

  const conflict = harness([{ status: 409 }], { sameScalarWorkValue });
  const warning = await conflict.context.updateOpenProjectWorkPackage(config, { token: 'fixture' }, upstream, {
    title: 'Independent edit', openProjectCustomFields: [{ key, type: 'Integer', value: 0 }],
  }, async () => true);
  assert.match(warning, /work package 41 with HTTP 409/);
  assert.deepEqual(conflict.calls.map(call => call.options.method), ['POST']);
});

test('OpenProject write-back preserves DateTime edits below millisecond precision', async () => {
  const { sameScalarWorkValue } = await import('../models/lib/openProjectApiExport.js');
  const key = 'customField9';
  const upstream = { id: 41, lockVersion: 7, [key]: '2028-03-01T00:00:00.123456780Z' };
  const proposal = '2028-03-02T00:00:00.000Z';
  for (const [currentValue, applies] of [
    ['2028-03-01T02:00:00.12345678+02:00', true],
    ['2028-03-01T00:00:00.123456781Z', false],
  ]) {
    const patch = { lockVersion: 7, subject: 'Independent edit', ...(applies ? { [key]: proposal } : {}) };
    const { context, calls } = harness([
      { body: { _type: 'Form', _embedded: {
        schema: { [key]: { type: 'DateTime', writable: true } }, payload: { [key]: proposal },
      } } },
      { body: { ...upstream, [key]: currentValue } },
      { body: { id: 41, ...patch } },
    ], { sameScalarWorkValue });

    const warning = await context.updateOpenProjectWorkPackage(config, { token: 'fixture' }, upstream, {
      title: 'Independent edit', openProjectCustomFields: [{ key, type: 'DateTime', value: proposal }],
    }, async () => true);

    assert.deepEqual(calls.map(call => call.options.method || 'GET'), ['POST', 'GET', 'PATCH']);
    assert.deepEqual(JSON.parse(calls.at(-1).options.body), patch);
    if (applies) assert.equal(warning, undefined);
    else assert.match(warning, /custom field customField9 changed before write-back/);
  }
});

test('OpenProject confirms linked custom changes and uses the form cardinality and optionality', async () => {
  const { sameCustomChoice } = await import('../models/lib/openProjectApiExport.js');
  const key = 'customField14';
  const user = { href: '/api/v3/users/9' };
  const group = { href: '/api/v3/groups/9' };
  const upstream = { id: 41, lockVersion: 7, _links: { [key]: [group] } };
  for (const [value, reviewed, required, valid] of [
    [[user, group], [group, user], true, true],
    [[user, group], [user], false, false],
    [[], [], false, true],
    [[], [], true, false],
  ]) {
    const form = { body: { _type: 'Form', _embedded: {
      schema: { [key]: { type: '[]User', location: '_links', writable: true, required } },
      payload: { _links: { [key]: reviewed } },
    } } };
    const patch = { lockVersion: 7, subject: 'Independent edit', ...(valid ? { _links: { [key]: value } } : {}) };
    const { context, calls } = harness([form, ...(valid ? [{ body: upstream }] : []), { body: { id: 41, ...patch } }], { sameCustomChoice });
    const warning = await context.updateOpenProjectWorkPackage(config, { token: 'fixture' }, upstream, {
      title: 'Independent edit', openProjectCustomFields: [{ key, type: '[]User', value, linked: true }],
    }, async () => true);
    assert.deepEqual(calls.filter(call => call.options.body).map(call => JSON.parse(call.options.body)), [
      { lockVersion: 7, subject: 'Independent edit', _links: { [key]: value } }, patch,
    ]);
    if (valid) assert.equal(warning, undefined);
    else assert.match(warning, /did not confirm the requested custom field/);
  }
});

test('OpenProject Sync confirms prefixed hierarchy writes and optional clears', async () => {
  const { sameCustomChoice } = await import('../models/lib/openProjectApiExport.js');
  const key = 'customField9';
  const prefix = '/tracker';
  const source = { ...config, url: new URL(prefix, config.url).href };
  const path = '/api/v3/custom_field_items/8';
  const upstream = { id: 41, lockVersion: 7, _links: { [key]: { href: prefix + path } } };
  const type = 'CustomField::Hierarchy::Item';
  for (const [href, reviewed, saved, required] of [
    [path, prefix + path, prefix + path, true],
    [null, null, null, false],
    [null, null, null, true],
    [path, '/other' + path, prefix + path, true],
    [path, prefix + path, '/other' + path, true],
  ]) {
    const form = { body: { _type: 'Form', _embedded: {
      schema: { [key]: { type, location: '_links', writable: true, required } },
      payload: { _links: { [key]: { href: reviewed } } },
    } } };
    const patch = !(href === null && required) && reviewed !== '/other' + path;
    const { context, calls } = harness([form, ...(patch ? [{ body: upstream }] : []),
      { body: { id: 41, _links: { [key]: { href: saved } } } }],
      { sameCustomChoice });
    const warning = await context.updateOpenProjectWorkPackage(source, { token: 'fixture' }, upstream, {
      openProjectCustomFields: [{ key, type, value: { href }, linked: true }],
    });
    assert.equal(calls.length, patch ? 3 : 1);
    if (patch) assert.deepEqual(JSON.parse(calls.at(-1).options.body), { lockVersion: 7, _links: { [key]: { href } } });
    if (!patch) assert.match(warning, /did not confirm the requested custom field/);
    else if (saved === '/other' + path) assert.match(warning, /did not confirm the update/);
    else assert.equal(warning, undefined);
  }
});

test('OpenProject skips a custom choice that invalidates an already confirmed custom edit', async () => {
  const { sameCustomChoice, sameScalarWorkValue } = await import('../models/lib/openProjectApiExport.js');
  const upstream = { id: 41, lockVersion: 7, customField9: 5, _links: { customField14: { href: null } } };
  const choice = { href: '/api/v3/users/9' };
  const form = (schema, payload) => ({ body: { _type: 'Form', _embedded: { schema, payload } } });
  for (const previous of [0, 5]) {
    const patch = { lockVersion: 7, subject: 'Independent edit', customField9: 0,
      ...(previous === 0 ? { _links: { customField14: choice } } : {}) };
    const { context, calls } = harness([
      form({ customField9: { type: 'Integer', writable: true } }, { customField9: 0 }),
      form({ customField14: { type: 'User', writable: true } }, { customField9: previous, _links: { customField14: choice } }),
      { body: upstream },
      { body: { id: 41, ...patch } },
    ], { sameCustomChoice, sameScalarWorkValue });
    const warning = await context.updateOpenProjectWorkPackage(config, { token: 'fixture' }, upstream, {
      title: 'Independent edit',
      openProjectCustomFields: [
        { key: 'customField9', type: 'Integer', value: 0 },
        { key: 'customField14', type: 'User', value: choice, linked: true },
      ],
    }, async () => true);
    assert.deepEqual(JSON.parse(calls.at(-1).options.body), patch);
    if (previous === 0) assert.equal(warning, undefined);
    else assert.match(warning, /did not confirm the requested custom field customField14/);
  }
});

test('OpenProject rejects an assignment schema from a different work package or lock version', async () => {
  const item = { id: 41, lockVersion: 7 };
  for (const payload of [{ id: 42, lockVersion: 7 }, { id: 41, lockVersion: 8 }]) {
    const { context, calls } = harness([{ body: { _type: 'Form', _embedded: { schema: {}, payload } } }]);
    const warning = await context.updateOpenProjectWorkPackage(config, { token: 'fixture' }, item, {
      type: 'Bug', title: 'Local edit',
    });
    assert.match(warning, /did not confirm the work package in the edit form/);
    assert.deepEqual(calls.map(call => call.options.method || 'GET'), ['POST']);
  }
});

test('OpenProject skips a custom edit approved for a different lock version', async () => {
  const { sameScalarWorkValue } = await import('../models/lib/openProjectApiExport.js');
  const upstream = { id: 41, lockVersion: 7, customField9: 5 };
  const form = { body: { _type: 'Form', _embedded: {
    schema: { customField9: { type: 'Integer', writable: true } },
    payload: { id: 41, lockVersion: 8, customField9: 0 },
  } } };
  const { context, calls } = harness([form], { sameScalarWorkValue });
  const warning = await context.updateOpenProjectWorkPackage(config, { token: 'fixture' }, upstream, {
    openProjectCustomFields: [{ key: 'customField9', type: 'Integer', value: 0 }],
  });
  assert.match(warning, /did not confirm the requested custom field customField9/);
  assert.deepEqual(calls.map(call => call.options.method || 'GET'), ['POST']);
});

test('OpenProject stops a form-approved update when the work package lock version advances', async () => {
  const { sameScalarWorkValue } = await import('../models/lib/openProjectApiExport.js');
  const upstream = { id: 41, lockVersion: 7, customField9: 5 };
  const form = { body: { _type: 'Form', _embedded: {
    schema: { customField9: { type: 'Integer', writable: true } }, payload: { customField9: 0 },
  } } };
  const { context, calls } = harness([form, { body: { ...upstream, lockVersion: 8 } }], { sameScalarWorkValue });
  const warning = await context.updateOpenProjectWorkPackage(config, { token: 'fixture' }, upstream, {
    title: 'Local edit',
    openProjectCustomFields: [{ key: 'customField9', type: 'Integer', value: 0 }],
  });
  assert.match(warning, /lock version no longer matches/);
  assert.deepEqual(calls.map(call => call.options.method || 'GET'), ['POST', 'GET']);
});

test('OpenProject stops an approved custom field edit if the work package type changes', async () => {
  const { sameScalarWorkValue } = await import('../models/lib/openProjectApiExport.js');
  const upstream = { id: 41, lockVersion: 7, customField9: 5, _links: { type: { href: '/api/v3/types/1' } } };
  const form = { body: { _type: 'Form', _embedded: {
    schema: { customField9: { type: 'Integer', writable: true } }, payload: { customField9: 0 },
  } } };
  for (const links of [{ type: { href: '/api/v3/types/2' } }, {}]) {
    const { context, calls } = harness([form, { body: { ...upstream, _links: links } }], { sameScalarWorkValue });
    const warning = await context.updateOpenProjectWorkPackage(config, { token: 'fixture' }, upstream, {
      openProjectCustomFields: [{ key: 'customField9', type: 'Integer', value: 0 }],
    }, async () => true);
    assert.match(warning, /type changed before write-back/);
    assert.deepEqual(calls.map(call => call.options.method || 'GET'), ['POST', 'GET']);
  }
});

test('OpenProject List Sync mirrors complete version references without resolving display names', () => {
  const { OPENPROJECT_TEXT_FIELDS } = require('../models/lib/openProjectDurations.js');
  const { syncTimeMappings, addSyncTimeEstimates } = require('../models/lib/listSyncTimeEstimates.js');
  const fields = ['targetVersionReferences', 'observedVersionReferences'];
  const source = { ...config, type: 'openproject', fields };
  const definitions = fields.map(field => ({ _id: field, name: OPENPROJECT_TEXT_FIELDS[field].name, type: 'text' }));
  const target = { href: '/api/v3/versions/3' };
  const observed = { href: '/api/v3/versions/4' };
  const rows = [
    { ...wp(1, 'Assigned'), _links: { targetVersions: [target], observedInVersions: [observed] } },
    { ...wp(2, 'Cleared'), _links: { targetVersions: [], observedInVersions: [] } },
    { ...wp(3, 'Incomplete'), _links: { observedInVersions: [{ title: 'No source path' }] } },
    ...[1, 2].map((total, index) => ({
      ...wp(4 + index, 'Embedded collection'),
      _links: { targetVersions: [target], observedInVersions: [{ title: 'Release' }] },
      _embedded: { observedInVersions: { total, count: 1, _embedded: { elements: [{ id: 4, name: 'Release' }] } } },
    })),
  ];
  const tasks = addSyncTimeEstimates(rows.map(row => ({ externalId: String(row.id) })),
    { _embedded: { elements: rows } }, syncTimeMappings(source, definitions));
  assert.deepEqual(tasks.map(task => fields.map(field => task[field])), [
    [JSON.stringify([target]), JSON.stringify([observed])], ['[]', '[]'], [undefined, undefined],
    [JSON.stringify([target]), JSON.stringify([{ ...observed, title: 'Release' }])],
    [JSON.stringify([target]), undefined],
  ]);
});

test('OpenProject Sync reads prefixed source paths without fetching linked collections', async () => {
  const { openProjectTextValue } = require('../models/lib/openProjectDurations.js');
  const { context, calls } = harness([{ body: { total: 1, _embedded: { elements: [{
    ...wp(16, 'References'), _links: {
      relations: { href: '/tracker/api/v3/work_packages/16/relations' },
      activities: { href: '/tracker/api/v3/work_packages/16/activities' },
      watchers: { href: '/tracker/api/v3/work_packages/16/watchers' },
      timeEntries: { href: '/tracker/work_packages/16/time_entries' },
    },
  }] } } }]);
  const fields = ['relationsReference', 'activitiesReference', 'watchersReference', 'timeEntriesReference'];
  const raw = await context.fetchOpenProjectWorkPackages({ ...config, url: 'https://example.test/tracker', fields }, { token: 'fixture' });
  const [issue] = raw._embedded.elements;
  assert.deepEqual(fields.map(field => openProjectTextValue(issue, field)), [
    '/api/v3/work_packages/16/relations', '/api/v3/work_packages/16/activities',
    '/api/v3/work_packages/16/watchers', '/work_packages/16/time_entries',
  ]);
  assert.equal(calls.length, 1);
  assert.match(new URL(calls[0].url).pathname, /^\/tracker\/api\/v3\/projects\//);
});

test('OpenProject version references resolve display names by ID without selecting Labels', async () => {
  const { openProjectTextValue } = require('../models/lib/openProjectDurations.js');
  const first = '/api/v3/versions/8';
  const second = '/api/v3/versions/9';
  const unavailable = '/api/v3/versions/10';
  const { context, calls } = harness([
    { body: { total: 3, _embedded: { elements: [
      { ...wp(1, 'Assigned'), _links: { targetVersions: [{ href: first }, { href: second }],
        observedInVersions: [{ href: second }, { href: unavailable }] },
      _embedded: { targetVersions: [{ id: 8, name: 'Release' }] } },
      { ...wp(2, 'Legacy'), _links: { version: { href: second } } },
      { ...wp(3, 'Cleared'), _links: { targetVersions: [], version: { href: unavailable }, observedInVersions: [] } },
    ] } } },
    { body: { id: 9, _type: 'Version', name: 'Release', _links: { self: { href: second } } } },
    { status: 403 },
  ]);
  const raw = await context.fetchOpenProjectWorkPackages({ ...config,
    fields: ['targetVersionReferences', 'observedVersionReferences'] }, { token: 'fixture' });
  const [assigned, legacy, cleared] = raw._embedded.elements;
  assert.deepEqual(JSON.parse(openProjectTextValue(assigned, 'targetVersionReferences')),
    [{ href: first, title: 'Release' }, { href: second, title: 'Release' }]);
  assert.deepEqual(JSON.parse(openProjectTextValue(assigned, 'observedVersionReferences')),
    [{ href: unavailable }, { href: second, title: 'Release' }]);
  assert.deepEqual(JSON.parse(openProjectTextValue(legacy, 'targetVersionReferences')), [{ href: second, title: 'Release' }]);
  assert.equal(openProjectTextValue(cleared, 'targetVersionReferences'), '[]');
  assert.equal(openProjectTextValue(cleared, 'observedVersionReferences'), '[]');
  assert.deepEqual(calls.slice(1).map(call => new URL(call.url).pathname), [second, unavailable]);
});

test('OpenProject sprint write-back uses embedded identity and rejects a different same-title sprint', async () => {
  const { planOpenProjectSprintWriteBack } = require('../models/lib/listSyncWriteBack');
  const origin = 'https://openproject.example';
  const sprint = id => ({ state: 'planned', provenance: { system: 'openproject', projectId: origin, recordId: id } });
  const sprints = new Map([['before', sprint('7')], ['after', sprint('9')]]);
  const card = { scrum: { sprintId: 'after' }, syncLastSource: { sprint: 'before' } };
  const remote = { id: 41, lockVersion: 5, _links: { sprint: { title: 'Release' } },
    _embedded: { sprint: { id: 7, name: 'Release' } } };
  const desired = '/api/v3/sprints/9';
  assert.equal(planOpenProjectSprintWriteBack({ card, origin, sprints, remote }), desired);
  assert.equal(planOpenProjectSprintWriteBack({ card, origin, sprints, remote: { ...remote, _embedded: {} } }), undefined);
  const updated = { id: 41, _links: { sprint: { title: 'Release' } }, _embedded: { sprint: { id: 9, name: 'Release' } } };
  const form = { body: { _type: 'Form', _embedded: { payload: updated } } };
  const accepted = harness([form, { body: remote }, { body: updated }]);
  assert.equal(await accepted.context.updateOpenProjectWorkPackage(config, { token: 'fixture' }, remote,
    { sprint: desired }), undefined);
  assert.deepEqual(JSON.parse(accepted.calls[2].options.body), {
    lockVersion: 5, _links: { sprint: { href: desired } },
  });
  const changed = harness([form, { body: updated }]);
  assert.match(await changed.context.updateOpenProjectWorkPackage(config, { token: 'fixture' }, remote,
    { sprint: desired }), /sprint changed before write-back/);
  assert.equal(changed.calls.length, 2);
});

test('OpenProject version write-back checks embedded identity when assignment links supply only titles', async () => {
  const { sameCustomChoice } = await import('../models/lib/openProjectApiExport.js');
  const { planOpenProjectReleaseWriteBack } = require('../models/lib/listSyncWriteBack');
  const origin = 'https://openproject.example';
  const releases = ['7', '9'].map(recordId => ({
    _id: recordId, provenance: { system: 'openproject', projectId: origin, recordId },
  }));
  const card = { scrum: { releaseIds: ['9'] }, syncLastSource: { releases: ['7'] } };
  const remote = id => ({ id: 41, lockVersion: 5, _links: { targetVersions: [{ title: 'Release' }] },
    _embedded: { targetVersions: [{ id, name: 'Release' }] } });
  const before = remote(7);
  const updated = remote(9);
  const desired = ['/api/v3/versions/9'];
  assert.deepEqual(planOpenProjectReleaseWriteBack({ card, origin, releases, remote: before }), desired);
  assert.equal(planOpenProjectReleaseWriteBack({ card, origin, releases, remote: {
    ...before, _embedded: { targetVersions: [{ id: 7, name: 'Release' }, { id: 9, name: 'Release' }] },
  } }), undefined);
  const form = { body: { _type: 'Form', _embedded: { payload: updated } } };
  const accepted = harness([form, { body: before }, { body: updated }], { sameCustomChoice });
  assert.equal(await accepted.context.updateOpenProjectWorkPackage(config, { token: 'fixture' }, before,
    { targetVersions: desired }), undefined);
  assert.deepEqual(JSON.parse(accepted.calls[2].options.body), {
    lockVersion: 5, _links: { targetVersions: [{ href: desired[0] }] },
  });
  const changed = harness([form, { body: remote(8) }], { sameCustomChoice });
  assert.match(await changed.context.updateOpenProjectWorkPackage(config, { token: 'fixture' }, before,
    { targetVersions: desired }), /target versions changed before write-back/);
  assert.equal(changed.calls.length, 2);
});

test('OpenProject prefixed target version write-back still checks for concurrent edits', async () => {
  const { sameCustomChoice } = await import('../models/lib/openProjectApiExport.js');
  const source = { ...config, url: 'https://openproject.example/tracker' };
  const remote = (id, field = 'targetVersions') => {
    const link = { href: `/tracker/api/v3/versions/${id}` };
    return { id: 41, lockVersion: 5, _links: { [field]: field === 'version' ? link : [link] } };
  };
  const desired = ['/api/v3/versions/9'];
  for (const field of ['targetVersions', 'version']) {
    const before = remote(7, field);
    const updated = remote(9, field);
    const form = { body: { _type: 'Form', _embedded: { payload: updated } } };
    const accepted = harness([form, { body: before }, { body: updated }], { sameCustomChoice });
    assert.equal(await accepted.context.updateOpenProjectWorkPackage(source, { token: 'fixture' }, before,
      { targetVersions: desired }), undefined);
    const link = { href: desired[0] };
    assert.deepEqual(JSON.parse(accepted.calls[2].options.body), {
      lockVersion: 5, _links: { [field]: field === 'version' ? link : [link] },
    });
    const changed = harness([form, { body: remote(8, field) }], { sameCustomChoice });
    assert.match(await changed.context.updateOpenProjectWorkPackage(source, { token: 'fixture' }, before,
      { targetVersions: desired }), /target versions changed before write-back/);
    assert.equal(changed.calls.length, 2);
  }
});

test('OpenProject source label references resolve title by ID with card labels disabled', async () => {
  const { openProjectTextValue } = require('../models/lib/openProjectDurations.js');
  const href = '/api/v3/labels/9';
  const { context, calls } = harness([
    { body: { total: 1, _embedded: { elements: [
      { ...wp(1, 'Assigned'), _links: { labels: [{ href }] } },
    ] } } },
    { body: { id: 9, _type: 'Label', name: 'Source label', _links: { self: { href } } } },
  ]);
  const raw = await context.fetchOpenProjectWorkPackages({ ...config,
    fields: ['labelReferences'] }, { token: 'fixture' });
  assert.deepEqual(JSON.parse(openProjectTextValue(raw._embedded.elements[0], 'labelReferences')),
    [{ href, title: 'Source label' }]);
  assert.deepEqual(calls.slice(1).map(call => new URL(call.url).pathname), [href]);
});

test('OpenProject writes same-name native labels only when the mapped source IDs still match', async () => {
  const { planOpenProjectLabelWriteBack } = require('../models/lib/openProjectVersions');
  const board = new Map([['shared', 'OpenProject label: Shared'], ['new', 'OpenProject label: New']]);
  const existing = [1, 2].map(id => ({ href: '/api/v3/labels/' + id, title: 'Shared' }));
  const mapping = JSON.stringify(['ref', 'labelReferences', 'text']);
  const card = { syncLabelIds: ['shared'], labelIds: ['shared', 'new'], syncLastSource: {
    labelReferences: JSON.stringify(existing), labelReferencesMapping: mapping,
  } };
  const workPackage = { id: 41, lockVersion: 7, _links: { labels: existing } };
  assert.equal(planOpenProjectLabelWriteBack(card, board, workPackage), undefined);
  assert.equal(planOpenProjectLabelWriteBack(card, board, workPackage, 'different mapping'), undefined);
  const replaced = { _links: { labels: [existing[0], { ...existing[1], href: '/api/v3/labels/3' }] } };
  assert.equal(planOpenProjectLabelWriteBack(card, board, replaced, mapping), undefined);
  assert.deepEqual(planOpenProjectLabelWriteBack({ ...card, labelIds: [] }, board, workPackage, mapping), []);
  const labels = planOpenProjectLabelWriteBack(card, board, workPackage, mapping);
  assert.deepEqual(labels, [{ href: existing[0].href }, { href: existing[1].href }, { href: null, title: 'New' }]);
  const payload = { lockVersion: 7, _links: { labels } };
  const { context, calls } = harness([
    { body: { _type: 'Form', _embedded: { payload, validationErrors: {} } } },
    { body: workPackage },
    { body: { id: 41, _links: { labels: [...existing, { href: '/api/v3/labels/3', title: 'New' }] } } },
  ]);
  assert.equal(await context.updateOpenProjectWorkPackage(config, { token: 'fixture' }, workPackage, { labels }), undefined);
  assert.deepEqual(calls.map(call => call.options.method || 'GET'), ['POST', 'GET', 'PATCH']);
  assert.deepEqual(JSON.parse(calls.at(-1).options.body), payload);

  for (const id of [42, undefined]) {
    const unconfirmed = harness([
      { body: { _type: 'Form', _embedded: { payload, validationErrors: {} } } },
      { body: { ...workPackage, id } },
    ]);
    const warning = await unconfirmed.context.updateOpenProjectWorkPackage(config, { token: 'fixture' },
      workPackage, { labels, title: 'Local edit' });
    assert.match(warning, /did not confirm the identity of work package 41/);
    assert.deepEqual(unconfirmed.calls.map(call => call.options.method || 'GET'), ['POST', 'GET']);
  }
});

test('OpenProject imports agenda items linked directly or through meeting outcomes', async () => {
  const { readOpenProjectWorkPackageDetails } = await import('../models/lib/apiImport/openproject.js');
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const { openProjectTextValue } = require('../models/lib/openProjectDurations');
  const { syncTimeMappings, addSyncTimeEstimates } = require('../models/lib/listSyncTimeEstimates');
  const owner = '/api/v3/work_packages/7';
  const endpoint = owner + '/meeting_agenda_items';
  const prefix = '/openproject';
  const issue = { id: 7, subject: 'Agenda task', _links: { meetings: { href: prefix + '/work_packages/7/tabs/meetings' } } };
  const agenda = { _type: 'MeetingAgendaItem', id: 10, itemType: 'work_package', durationInMinutes: 15,
    notes: { format: 'markdown', raw: '**Agenda**', html: '<b>Agenda</b>' },
    _links: { self: { href: prefix + '/api/v3/meeting_agenda_items/10' },
      meeting: { href: prefix + '/api/v3/meetings/4', title: 'Planning' },
      workPackage: { href: prefix + owner } } };
  const outcome = { _type: 'MeetingOutcome', id: 11, kind: 'work_package', notes: { format: 'markdown', raw: 'Action' },
    _links: { self: { href: prefix + '/api/v3/meeting_outcomes/11' }, workPackage: { href: prefix + owner },
      agendaItem: { href: prefix + '/api/v3/meeting_agenda_items/12' } } };
  const outcomeAgenda = { ...agenda, id: 12, itemType: 'simple', _links: {
    meeting: agenda._links.meeting, self: outcome._links.agendaItem,
  }, _embedded: { outcomes: [outcome] } };
  const page = elements => ({ _type: 'Collection', total: elements.length, count: elements.length,
    _links: { self: { href: prefix + endpoint } }, _embedded: { elements } });
  let response = page([agenda, outcomeAgenda]);
  const origin = 'https://projects.example.test';
  const read = async (source = issue, requireComplete = true, base) => (await readOpenProjectWorkPackageDetails(async path => {
    if (!requireComplete && path === owner + '/activities_emoji_reactions') return page([]);
    assert.equal(path, endpoint);
    if (!response) throw Object.assign(new Error('Forbidden'), { status: 403 });
    return response;
  }, [source], [requireComplete ? 'meetingAgendaRecords' : 'custom-fields'], { requireComplete, servicePath: prefix, base }))[0];
  const row = await read();
  const saved = openProjectTextValue(row, 'meetingAgendaRecords');
  const [direct, indirect] = JSON.parse(saved);
  assert.deepEqual(direct.notes, { format: 'markdown', raw: '**Agenda**' });
  assert.equal(direct._links.workPackage.href, owner);
  assert.equal(indirect._embedded.outcomes[0]._links.workPackage.href, owner);
  assert.equal(indirect._embedded.outcomes[0]._links.agendaItem.href, '/api/v3/meeting_agenda_items/12');
  const name = 'OpenProject meeting agenda items';
  assert.equal(parseOpenProject([await read(issue, false)]).tasks[0].custom_fields[name], saved);
  assert.equal(parseOpenProject([row]).tasks[0].custom_fields[name], saved);
  assert.equal(parseOpenProject([row], ['dates']).tasks[0].custom_fields[name], undefined);
  const output = formatters.openproject({ items: [{ cardId: 'card', title: 'Agenda task', customFields: { [name]: saved } }] });
  assert.equal(parseOpenProject(output).tasks[0].custom_fields[name], saved);
  const mappings = syncTimeMappings({ type: 'openproject', fields: ['meetingAgendaRecords'] },
    [{ _id: 'agenda-field', name, type: 'text' }]);
  const value = row => addSyncTimeEstimates([{ externalId: '7' }], { _embedded: { elements: [row] } }, mappings)[0].meetingAgendaRecords;
  assert.equal(value(row), saved);
  const absolute = record => ({
    ...record, _links: Object.fromEntries(Object.entries(record._links)
      .map(([key, link]) => [key, { ...link, href: origin + link.href }])),
  });
  const absoluteResponse = absolute(page([absolute(agenda), {
    ...absolute(outcomeAgenda), _embedded: { outcomes: [absolute(outcome)] },
  }]));
  response = absoluteResponse;
  for (const requireComplete of [true, false]) {
    assert.equal(value(await read(absolute(issue), requireComplete, origin + prefix)), saved);
  }
  for (const service of ['https://foreign.example.test/openproject', origin + '/other']) {
    response = { ...absoluteResponse, _links: { self: { href: service + endpoint } } };
    assert.equal(value(await read(absolute(issue), true, origin + prefix)), undefined);
  }
  const foreign = { ...agenda, _links: { ...agenda._links, workPackage: { href: '/api/v3/work_packages/8' } } };
  for (const invalid of [null, { ...page([agenda]), total: 3 }, page([foreign]), page([agenda, agenda])]) {
    response = invalid;
    assert.equal(value(await read({ ...issue, meetingAgendaRecords: saved })), undefined);
  }
  response = page([]);
  assert.equal(value(await read()), '[]');
  assert.equal(value(await read({ id: 7, subject: 'Agenda task', meetingAgendaRecords: saved })), undefined);
});

test('OpenProject reads selected cost summaries without treating denied or incomplete reports as empty', async () => {
  const { readOpenProjectWorkPackageDetails } = await import('../models/lib/apiImport/openproject.js');
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const { openProjectTextValue } = require('../models/lib/openProjectDurations.js');
  const { addSyncTimeEstimates, syncTimeMappings } = require('../models/lib/listSyncTimeEstimates.js');
  const { planListSyncReconcile } = require('../models/lib/listSyncReconcile.js');
  const href = '/api/v3/work_packages/7/summarized_costs_by_type';
  const issue = { id: 7, subject: 'Costs', _links: { costsByType: { href } } };
  const costType = { _type: 'CostType', id: 8, name: 'Travel', unit: 'mile', unitPlural: 'miles', isDefault: false };
  const entry = { _type: 'AggregatedCostEntry', spentUnits: 1.25, budgetId: 8,
    _links: { costType: { href: '/api/v3/cost_types/8', title: 'Travel' }, staticPath: { href: '/budgets/8' } },
    _embedded: { costType: { ...costType, unrelated: true } } };
  const reads = [];
  let state = 'complete';
  const get = async path => {
    reads.push(path);
    if (state === 'denied') throw Object.assign(new Error('Forbidden'), { status: 403 });
    const elements = state === 'empty' ? [] : [entry];
    return { _type: 'Collection', total: state === 'incomplete' ? 2 : elements.length, count: elements.length,
      _links: { self: { href } }, _embedded: { elements } };
  };
  const read = async source => (await readOpenProjectWorkPackageDetails(get, [source], ['costSummaryRecords'],
    { requireComplete: true }))[0];
  const result = await read(issue);
  const field = 'OpenProject summarized costs by type';
  const summary = openProjectTextValue(result, 'costSummaryRecords');
  assert.deepEqual(JSON.parse(summary), [{ _type: entry._type, spentUnits: 1.25,
    _links: { costType: entry._links.costType }, _embedded: { costType } }]);
  const mismatchedType = { ...entry, _embedded: { costType: { ...costType, id: 9 } } };
  const mismatched = openProjectTextValue({ _embedded: { costsByType: [mismatchedType] } }, 'costSummaryRecords');
  assert.equal(JSON.parse(mismatched)[0]._embedded, undefined);
  assert.equal(parseOpenProject([result]).tasks[0].custom_fields[field], summary);
  const output = formatters.openproject({ items: [{ cardId: 'card', title: 'Costs', customFields: { [field]: summary } }] });
  assert.equal(parseOpenProject(output).tasks[0].custom_fields[field], summary);

  const mappings = syncTimeMappings({ type: 'openproject', fields: ['costSummaryRecords'] },
    [{ _id: 'cost-field', name: field, type: 'text' }]);
  assert.ok(mappings.costSummaryRecords);
  const existingCards = [{ _id: 'card', syncExternalId: '7', title: 'Costs', costSummaryRecords: summary }];
  const reconcile = current => planListSyncReconcile({ existingCards,
    externalTasks: addSyncTimeEstimates([{ externalId: '7', title: 'Costs' }],
      { _embedded: { elements: [current] } }, mappings),
  });
  for (state of ['denied', 'incomplete']) {
    const stale = await read({ ...issue, costSummaryRecords: summary, _embedded: { costsByType: [entry] } });
    assert.equal(openProjectTextValue(stale, 'costSummaryRecords'), undefined);
    assert.ok(reconcile(stale).toUpdate.every(update => !Object.hasOwn(update.changes, 'costSummaryRecords')));
  }
  state = 'empty';
  const empty = await read(issue);
  assert.equal(openProjectTextValue(empty, 'costSummaryRecords'), '[]');
  assert.equal(reconcile(empty).toUpdate[0].changes.costSummaryRecords, '[]');
  const foreign = { ...issue, _links: { costsByType: { href: href.replace('/7/', '/8/') } } };
  assert.equal(openProjectTextValue(await read(foreign), 'costSummaryRecords'), undefined);
  assert.deepEqual(reads, [href, href, href, href]);
});

test('OpenProject live cost-summary check compares distinct permissions without logging cost values', async () => {
  const { default: run } = await import('../releases/live-tests/openproject-cost-summary.mjs');
  const endpoint = '/api/v3/work_packages/7';
  const report = endpoint + '/summarized_costs_by_type';
  const env = {
    WEKAN_LIVE_OPENPROJECT_URL: 'https://openproject.example.test/op',
    WEKAN_LIVE_OPENPROJECT_TOKEN: 'full-secret',
    WEKAN_LIVE_OPENPROJECT_OWN_COST_TOKEN: 'own-secret',
    WEKAN_LIVE_OPENPROJECT_COST_WORK_PACKAGE: '7',
    WEKAN_LIVE_OPENPROJECT_EXPECTED_COSTS: '{"8":12.5,"9":6}',
    WEKAN_LIVE_OPENPROJECT_EXPECTED_OWN_COSTS: '{"8":3}',
  };
  const log = [];
  const readRequest = async (address, headers) => {
    const url = new URL(address);
    assert.equal(url.origin, 'https://openproject.example.test');
    assert.match(headers.Authorization, /^Basic /);
    const auth = Buffer.from(headers.Authorization.slice(6), 'base64').toString();
    if (url.pathname === '/op' + endpoint) {
      return { id: 7, subject: 'Costs', _links: { costsByType: { href: env.WEKAN_LIVE_OPENPROJECT_URL + report } } };
    }
    assert.equal(url.pathname, '/op' + report);
    const costs = auth === 'apikey:full-secret' ? { 8: 12.5, 9: 6 } : { 8: 3 };
    const elements = Object.entries(costs).map(([id, spentUnits]) => ({
      _type: 'AggregatedCostEntry', spentUnits, _links: { costType: { href: env.WEKAN_LIVE_OPENPROJECT_URL + '/api/v3/cost_types/' + id } },
      _embedded: { costType: { _type: 'CostType', id, unit: 'hour',
        _links: { self: { href: env.WEKAN_LIVE_OPENPROJECT_URL + '/api/v3/cost_types/' + id } } } },
    }));
    return { _type: 'Collection', total: elements.length, count: elements.length,
      _links: { self: { href: env.WEKAN_LIVE_OPENPROJECT_URL + report } }, _embedded: { elements } };
  };
  const options = { env, readRequest, log: message => log.push(message) };
  assert.equal(await run(options), 'passed');
  for (const prefix of ['https://foreign.example.test/op', 'https://openproject.example.test/other']) {
    await assert.rejects(run({ ...options, readRequest: async (...args) => {
      const result = await readRequest(...args);
      if (result._links.self) result._links.self.href = prefix + report;
      return result;
    } }), /cost summary was unavailable/);
  }
  assert.match(log.join('\n'), /List Sync reconciliation/);
  assert.doesNotMatch(log.join('\n'), /secret|12\.5|example\.test/);
  await assert.rejects(run({ ...options, env: { ...env, WEKAN_LIVE_OPENPROJECT_EXPECTED_OWN_COSTS: '{"8":5}' } }),
    /differ from the expected amounts/);
});

for (const type of ['String', 'Formattable']) {
  test('OpenProject writes only confirmed ' + type + ' comments and preserves concurrent edits', async () => {
    const format = raw => type === 'String' ? raw : { raw };
    const { sameScalarWorkValue } = await import('../models/lib/openProjectApiExport.js');
    const key = 'customComment9';
    const upstream = { id: 41, lockVersion: 7, [key]: format('Original') };
    for (const mode of ['edit', 'clear', 'required', 'read-only', 'changed', 'wrong type', 'rejected']) {
      const value = ['clear', 'required'].includes(mode) ? null : format('Reviewed');
      const property = { type: mode === 'wrong type' ? 'Integer' : type,
        writable: mode !== 'read-only', required: mode === 'required' };
      const form = { body: { _type: 'Form', _embedded: { schema: { [key]: property },
        payload: { [key]: value }, validationErrors: mode === 'rejected' ? { [key]: {} } : {} } } };
      const applies = ['edit', 'clear'].includes(mode);
      const patch = { lockVersion: 7, subject: 'Independent edit', ...(applies ? { [key]: value } : {}) };
      const current = mode === 'changed' ? { ...upstream, [key]: format('Concurrent') } : upstream;
      const { context, calls } = harness([form, ...(applies || mode === 'changed' ? [{ body: current }] : []),
        { body: { id: 41, ...patch } }], { sameScalarWorkValue });
      const warning = await context.updateOpenProjectWorkPackage(config, { token: 'fixture' }, upstream, {
        title: 'Independent edit', openProjectCustomFields: [{ key, type, value }],
      }, async () => true);
      assert.deepEqual(calls.filter(call => call.options.body).map(call => JSON.parse(call.options.body)), [
        { lockVersion: 7, subject: 'Independent edit', [key]: value }, patch,
      ], mode);
      assert.equal(Boolean(warning), !applies, mode);
    }
  });
}

test('OpenProject checks every linked selection against inline form choices before write-back', async () => {
  const { sameCustomChoice } = await import('../models/lib/openProjectApiExport.js');
  const source = { ...config, url: new URL('/tracker', config.url).href };
  const key = 'customField9';
  const upstream = { id: 41, lockVersion: 7, _links: { [key]: [] } };
  const type = '[]CustomOption';
  const selected = [8, 9].map(id => ({ href: '/api/v3/custom_options/' + id }));
  const links = selected.map(({ href }) => ({ href: source.url + href }));
  const embedded = links.map(self => ({ _links: { self } }));
  for (const [catalog, allowed] of [
    [{ _links: { allowedValues: links } }, true],
    [{ _embedded: { allowedValues: embedded } }, true],
    [{ _links: { allowedValues: [] } }, false],
    [{ _embedded: { allowedValues: embedded.slice(1) } }, false],
    [{ _links: { allowedValues: [links[0], { href: 'https://other.invalid' + selected[1].href }] } }, false],
  ]) {
    const form = { body: { _type: 'Form', _embedded: {
      schema: { [key]: { type, writable: true, location: '_links', ...catalog } },
      payload: { _links: { [key]: selected } },
    } } };
    const patch = { lockVersion: 7, subject: 'Independent', ...(allowed ? { _links: { [key]: selected } } : {}) };
    const { context, calls } = harness([form, ...(allowed ? [{ body: upstream }] : []),
      { body: { id: 41, ...patch } }], { sameCustomChoice });
    const warning = await context.updateOpenProjectWorkPackage(source, { token: 'fixture' }, upstream, {
      title: 'Independent', openProjectCustomFields: [{ key, type, value: selected, linked: true }],
    });
    assert.deepEqual(JSON.parse(calls.at(-1).options.body), patch);
    assert.equal(Boolean(warning), !allowed);
  }
});

test('OpenProject keeps the previous confirmed edit when a later form changes its restrictions', async () => {
  const { sameCustomChoice, sameScalarWorkValue } = await import('../models/lib/openProjectApiExport.js');
  const key = 'customField9';
  const type = 'CustomField::Hierarchy::Item';
  const choice = { href: '/api/v3/custom_field_items/12' };
  const upstream = { id: 41, lockVersion: 7, _links: { [key]: { href: null } }, customField14: 'Old' };
  const property = { type, writable: true, _links: { allowedValues: [choice] } };
  const form = (schema, payload) => ({ body: { _type: 'Form', _embedded: { schema, payload } } });
  const patch = { lockVersion: 7, _links: { [key]: choice } };
  for (const change of [{ writable: false }, { type: 'Version' }, { _links: { allowedValues: [] } }]) {
    const { context, calls } = harness([
      form({ [key]: property }, patch),
      form({ [key]: { ...property, ...change }, customField14: { type: 'String', writable: true } },
        { ...patch, customField14: 'New' }),
      { body: upstream }, { body: { id: 41, ...patch } },
    ], { sameCustomChoice, sameScalarWorkValue });
    const warning = await context.updateOpenProjectWorkPackage(config, { token: 'fixture' }, upstream, {
      openProjectCustomFields: [{ key, type, value: choice, linked: true },
        { key: 'customField14', type: 'String', value: 'New' }],
    });
    assert.deepEqual(JSON.parse(calls.at(-1).options.body), patch);
    assert.match(warning, /did not confirm the requested custom field customField14/);
  }
});

test('OpenProject write-back verifies linked hierarchy and version catalogs for the current project', async () => {
  const { sameCustomChoice } = await import('../models/lib/openProjectApiExport.js');
  const { readOpenProjectVersionChoices, readOpenProjectHierarchyChoices } = await import('../models/lib/apiImport/openproject.js');
  const source = { ...config, url: new URL('/tracker', config.url).href };
  const key = 'customField9';
  const upstream = { id: 41, lockVersion: 7, _links: { project: { href: '/api/v3/projects/5' }, [key]: { href: null } } };
  for (const [type, catalog, resource] of [
    ['CustomField::Hierarchy::Item', '/api/v3/custom_fields/9/items?project=5', 'custom_field_items'],
    ['Version', '/api/v3/workspaces/5/versions', 'versions'],
  ]) {
    const value = { href: '/api/v3/' + resource + '/8' };
    for (const mode of ['valid', 'missing', 'partial', 'duplicate', 'foreign', 'wrong project', 'wrong field', 'denied', 'clear', 'paged']) {
      if (['wrong field', 'paged'].includes(mode) && type === 'Version') continue;
      const paged = mode === 'paged';
      const allowed = paged || mode === 'valid' || mode === 'clear';
      const load = !['foreign', 'wrong project', 'wrong field', 'clear'].includes(mode);
      const href = mode === 'foreign' ? 'https://other.invalid' + catalog :
        source.url + (mode === 'wrong project' ? catalog.replace('5', '7')
          : mode === 'wrong field' ? catalog.replace('/9/', '/10/') : catalog);
      const selected = mode === 'clear' ? { href: null } : value;
      const property = { type, writable: true, required: false, _links: { allowedValues: { href } } };
      const form = { body: { _type: 'Form', _embedded: { schema: { [key]: property },
        payload: { _links: { [key]: selected } } } } };
      const row = { id: 8, name: 'Release', _links: { self: { href: source.url + value.href } } };
      const elements = mode === 'missing' ? [] : mode === 'duplicate' ? [row, row] : [row];
      const page = mode === 'denied' ? { status: 403 } : { body: { _type: 'Collection', total: elements.length,
        count: mode === 'partial' ? 2 : elements.length, _embedded: { elements } } };
      const pages = paged ? [7, 8].map((id, index) => ({ body: {
        _type: 'Collection', total: 2, count: 1, pageSize: 1, offset: index + 1,
        _embedded: { elements: [{ id, _links: { self: { href: source.url + '/api/v3/custom_field_items/' + id } } }] },
      } })) : [page];
      const patch = { lockVersion: 7, subject: 'Independent', ...(allowed ? { _links: { [key]: selected } } : {}) };
      const { context, calls } = harness([form, ...(load ? pages : []), ...(allowed ? [{ body: upstream }] : []),
        { body: { id: 41, ...patch } }], { sameCustomChoice, readOpenProjectVersionChoices, readOpenProjectHierarchyChoices });
      const warning = await context.updateOpenProjectWorkPackage(source, { token: 'fixture' }, upstream, {
        title: 'Independent', openProjectCustomFields: [{ key, type, value: selected, linked: true }],
      });
      assert.deepEqual(calls.map(call => call.url).filter(url => !url.includes('/work_packages/')),
        paged ? [source.url + catalog, source.url + catalog + '&offset=2&pageSize=1'] : load ? [source.url + catalog] : [], mode);
      assert.deepEqual(JSON.parse(calls.at(-1).options.body), patch, mode);
      assert.equal(Boolean(warning), !allowed, mode);
    }
  }
});

test('OpenProject rechecks the linked catalog before accepting a combined edit', async () => {
  const { sameCustomChoice, sameScalarWorkValue } = await import('../models/lib/openProjectApiExport.js');
  const { readOpenProjectVersionChoices } = await import('../models/lib/apiImport/openproject.js');
  const catalog = '/api/v3/workspaces/5/versions';
  const choice = { href: '/api/v3/versions/8' };
  const upstream = { id: 41, lockVersion: 7, customField14: 'Old',
    _links: { project: { href: '/api/v3/projects/5' }, customField9: { href: null } } };
  const property = { type: 'Version', writable: true, _links: { allowedValues: { href: catalog } } };
  const form = (payload, omitted = false) => ({ body: { _type: 'Form', _embedded: { payload, schema: {
    ...(omitted ? {} : { customField9: property }), customField14: { type: 'String', writable: true },
  } } } });
  const page = elements => ({ body: { _type: 'Collection', total: elements.length, _embedded: { elements } } });
  const version = { id: 8, name: 'Spring', _links: { self: choice } };
  const first = { lockVersion: 7, _links: { customField9: choice } };
  const both = { ...first, customField14: 'New' };
  for (const [removed, omitted] of [[true, false], [false, false], [true, true], [false, true]]) {
    const expected = removed ? first : both;
    const { context, calls } = harness([
      form(first), page([version]), form(both, omitted), page(removed ? [] : [version]),
      { body: upstream }, { body: { id: 41, ...expected } },
    ], { sameCustomChoice, sameScalarWorkValue, readOpenProjectVersionChoices });
    const warning = await context.updateOpenProjectWorkPackage(config, { token: 'fixture' }, upstream, {
      openProjectCustomFields: [{ key: 'customField9', type: 'Version', value: choice, linked: true },
        { key: 'customField14', type: 'String', value: 'New' }],
    });
    assert.equal(calls.filter(call => call.url.endsWith(catalog)).length, 2);
    assert.deepEqual(JSON.parse(calls.at(-1).options.body), expected);
    if (removed) assert.match(warning, /did not confirm the requested custom field customField14/);
    else assert.equal(warning, undefined);
  }
});

test('OpenProject withholds a paired comment if a submitted choice fails or changes concurrently', async () => {
  const { sameCustomChoice, sameScalarWorkValue } = await import('../models/lib/openProjectApiExport.js');
  const original = { href: '/api/v3/custom_options/1' };
  const choice = { href: '/api/v3/custom_options/2' };
  const upstream = { id: 41, lockVersion: 7, customComment9: 'Old', _links: { customField9: original } };
  const base = { lockVersion: 7, subject: 'Independent' };
  const first = { ...base, _links: { customField9: choice } };
  const both = { ...first, customComment9: 'For the new choice' };
  for (const mode of ['accepted', 'rejected', 'concurrent', 'added scalar', 'comment read-only']) {
    const schema = {
      customField9: { type: 'CustomOption', writable: mode !== 'rejected', _links: { allowedValues: [choice] } },
      customComment9: { type: 'String', writable: mode !== 'comment read-only' },
    };
    const form = payload => ({ body: { _type: 'Form', _embedded: { schema, payload } } });
    const current = mode === 'concurrent' ? { ...upstream, _links: { customField9: { href: null } } }
      : mode === 'added scalar' ? { ...upstream, customField9: 0 } : upstream;
    const patch = mode === 'accepted' ? both : mode === 'comment read-only' ? first : base;
    const { context, calls } = harness([
      form(first), ...(mode === 'rejected' ? [] : [form(both), { body: current }]),
      { body: { id: 41, ...patch } },
    ], { sameCustomChoice, sameScalarWorkValue });
    const warning = await context.updateOpenProjectWorkPackage(config, { token: 'fixture' }, upstream, {
      title: 'Independent', openProjectCustomFields: [
        { key: 'customComment9', type: 'String', value: both.customComment9 },
        { key: 'customField9', type: 'CustomOption', value: choice, linked: true },
      ],
    });
    assert.deepEqual(calls.filter(call => call.options.body).map(call => JSON.parse(call.options.body)),
      mode === 'rejected' ? [first, patch] : [first, both, patch], mode);
    assert.equal(Boolean(warning), mode !== 'accepted', mode);
  }
});

test('OpenProject rechecks the parent of a comment-only edit even at the same lock version', async () => {
  const { sameCustomChoice, sameScalarWorkValue } = await import('../models/lib/openProjectApiExport.js');
  const link = id => ({ href: '/api/v3/custom_options/' + id });
  for (const [before, after, accepted] of [
    [{}, {}, true],
    [{}, { customField9: 0 }, false],
    [{}, { customField9: null }, false],
    [{}, { _links: { customField9: link(1) } }, false],
    [{ customField9: 'A' }, { customField9: 'A', _links: { customField9: link(1) } }, false],
    [{ _links: { customField9: link(1) } }, { customField9: 'A', _links: { customField9: link(1) } }, false],
    [{ customField9: 0 }, { customField9: 1 }, false],
    [{ customField9: null }, {}, false],
    [{ customField9: { raw: 'A' } }, { customField9: { raw: 'A', html: '<p>A</p>' } }, true],
    [{ _links: { customField9: link(1) } }, { _links: { customField9: link(2) } }, false],
    [{ _links: { customField9: link(1) } }, {}, false],
    [{ _links: { customField9: [link(1), link(2)] } }, { _links: { customField9: [link(2), link(1)] } }, true],
    [{ _links: { customField9: [link(1), link(1)] } }, { _links: { customField9: [link(1), link(2)] } }, false],
    [{ _links: { customField9: [link(1), link(2)] } }, { _links: { customField9: [link(1), link(1)] } }, false],
    [{ _links: { customField9: [link(1), link(1)] } }, { _links: { customField9: [link(1), link(1)] } }, false],
    [{ _links: { customField9: [{}] } }, { _links: { customField9: [{}] } }, false],
    [{ _links: { customField9: [null] } }, { _links: { customField9: [null] } }, false],
    [{ _links: { customField9: {} } }, { _links: { customField9: {} } }, false],
    [{ _links: { customField9: [] } }, { _links: { customField9: [] } }, true],
    [{ _links: { customField9: null } }, { _links: { customField9: { href: null } } }, true],
  ]) {
    const original = { id: 41, lockVersion: 7, customComment9: 'Old' };
    const patch = { lockVersion: 7, subject: 'Independent', ...(accepted ? { customComment9: 'New' } : {}) };
    const { context, calls } = harness([
      { body: { _type: 'Form', _embedded: { schema: { customComment9: { type: 'String', writable: true } },
        payload: { customComment9: 'New' } } } },
      { body: { ...original, ...after } }, { body: { id: 41, ...patch } },
    ], { sameCustomChoice, sameScalarWorkValue });
    const warning = await context.updateOpenProjectWorkPackage(config, { token: 'fixture' }, { ...original, ...before }, {
      title: 'Independent', openProjectCustomFields: [{ key: 'customComment9', type: 'String', value: 'New' }],
    });
    assert.deepEqual(JSON.parse(calls.at(-1).options.body), patch);
    assert.equal(Boolean(warning), !accepted);
  }
});

test('OpenProject confirms each saved selection once after normalizing service paths', async () => {
  const { sameCustomChoice } = await import('../models/lib/openProjectApiExport.js');
  const source = { ...config, url: new URL('/tracker', config.url).href };
  const key = 'customField9';
  const type = '[]CustomOption';
  const selected = [8, 9].map(id => ({ href: '/api/v3/custom_options/' + id }));
  const upstream = { id: 41, lockVersion: 7, _links: { [key]: [] } };
  const patch = { lockVersion: 7, _links: { [key]: selected } };
  const form = { body: { _type: 'Form', _embedded: {
    schema: { [key]: { type, writable: true, location: '_links', _links: { allowedValues: selected } } },
    payload: patch,
  } } };
  for (const [first, confirmed] of [[selected[1], true], [selected[0], false], [null, false]]) {
    const saved = [first, { href: source.url + selected[0].href }];
    const { context, calls } = harness([form, { body: upstream },
      { body: { id: 41, _links: { [key]: saved } } }], { sameCustomChoice });
    const warning = await context.updateOpenProjectWorkPackage(source, { token: 'fixture' }, upstream, {
      openProjectCustomFields: [{ key, type, value: selected, linked: true }],
    });
    assert.deepEqual(JSON.parse(calls.at(-1).options.body), patch);
    if (confirmed) assert.equal(warning, undefined);
    else assert.match(warning, /did not confirm the update/);
  }
});

test('OpenProject compares comment parents by their confirmed timestamp and link types', async () => {
  const { sameScalarWorkValue } = await import('../models/lib/openProjectApiExport.js');
  const before = '2028-03-01T00:00:00.123456780Z';
  const equivalent = '2028-03-01T02:00:00.12345678+02:00';
  for (const [type, after, accepted, initial = before] of [
    ['Link', 'https://example.test/', true, 'https://EXAMPLE.test:443'],
    ['Link', 'https://example.test/new', false, 'https://example.test/old'],
    ['Link', 'https://example.test/', false, 'invalid'],
    ['String', 'https://example.test/', false, 'https://EXAMPLE.test:443'],
    ['DateTime', equivalent, true],
    ['DateTime', '2028-03-01T00:00:00.123456781Z', false],
    ['DateTime', null, false],
    ['String', equivalent, false],
    [undefined, equivalent, false],
  ]) {
    const original = { id: 41, lockVersion: 7, customField9: initial, customComment9: 'Old' };
    const schema = { customComment9: { type: 'String', writable: true },
      ...(type ? { customField9: { type, writable: false } } : {}) };
    const patch = { lockVersion: 7, subject: 'Independent', ...(accepted ? { customComment9: 'New' } : {}) };
    const { context, calls } = harness([
      { body: { _type: 'Form', _embedded: { schema, payload: { customComment9: 'New' } } } },
      { body: { ...original, customField9: after } }, { body: { id: 41, ...patch } },
    ], { sameScalarWorkValue });
    const warning = await context.updateOpenProjectWorkPackage(config, { token: 'fixture' }, original, {
      title: 'Independent', openProjectCustomFields: [{ key: 'customComment9', type: 'String', value: 'New' }],
    });
    assert.deepEqual(JSON.parse(calls.at(-1).options.body), patch, type);
    assert.equal(Boolean(warning), !accepted);
  }
});
