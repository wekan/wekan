'use strict';

const { createServer } = require('node:http');
const { test, expect } = require('../fixtures');
const { listenReachable } = require('../helpers/reachable-server.cjs');
const db = require('../helpers/db');
const BoardPage = require('../pages/BoardPage');

async function openSyncSettings(page) {
  await new BoardPage(page).openSidebar();
  await page.locator('.board-sidebar .js-open-board-menu').click();
  await page.locator('.js-open-board-sync').click();
  const form = page.locator('.js-configure-board-sync');
  await form.locator('xpath=..').locator('summary').click();
  return form;
}

async function fillLookupFields(form, values) {
  // Wait for Blaze to render the selected provider's fields before filling
  // them together. The credential inputs invalidate the lookup on input.
  for (const field of Object.keys(values)) await expect(form.locator('input[name="' + field + '"]')).toBeVisible();
  await form.evaluate((element, fields) => {
    for (const [field, value] of Object.entries(fields)) {
      element.elements[field].value = value;
      element.elements[field].dispatchEvent(new Event('input', { bubbles: true }));
    }
  }, values);
}

test('Board Settings looks up named GitLab milestones and syncs each chosen list', async ({ boardPage: page, board }) => {
  const repository = '/api/v4/projects/group%2Fproject';
  const milestones = [{ id: 17, iid: 1, title: 'First sprint' }, { id: 18, iid: 2, title: 'Second sprint' }];
  const issueRequests = [];
  const server = createServer((request, response) => {
    const { pathname } = new URL(request.url, 'http://localhost');
    if (request.headers['private-token'] !== 'fixture-token') return response.writeHead(401).end();
    const milestone = milestones.find(row => pathname === repository + '/milestones/' + row.id + '/issues');
    let body;
    if (milestone) {
      issueRequests.push(milestone.id);
      body = [{ id: milestone.id, iid: milestone.iid, title: milestone.title + ' issue', state: 'opened', milestone }];
    } else if (pathname === repository + '/milestones') body = milestones;
    else if (pathname === '/api/v4/projects') body = [{ path_with_namespace: 'group/project' }];
    else return response.writeHead(404).end();
    return response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
  });
  const base = await listenReachable(server);
  try {
    const form = await openSyncSettings(page);
    await form.locator('select[name="type"]').selectOption('gitlab');
    await expect(form.locator('input[name="lookupProject"]')).toBeVisible();
    await fillLookupFields(form, { url: base, token: 'fixture-token' });

    const lookup = form.locator('.js-board-sync-find-lists');
    await lookup.click();
    await expect(form.locator('#board-sync-lookup-projects option')).toHaveAttribute('value', 'group/project');
    await form.locator('input[name="lookupProject"]').fill('group/project');
    await lookup.click();

    for (const [index, milestone] of milestones.entries()) {
      const field = form.locator('input[data-list-id="' + board.listIds[index] + '"]');
      await expect(field).toHaveAttribute('list', 'board-sync-source-lists');
      const option = form.locator('#board-sync-source-lists option[label="' + milestone.title + '"]');
      await expect(option).toHaveAttribute('value', 'group/project@' + milestone.id);
      // Native datalist menus are outside Playwright's DOM. Fill the exact value
      // offered for the title to exercise the normal form submission.
      await field.fill(await option.getAttribute('value'));
    }
    await form.locator('button[type="submit"]').click();
    await expect.poll(() => board.listIds.slice(0, 2).map(_id => db.findOne('lists', { _id })?.syncSource?.filterId))
      .toEqual(['17', '18']);
    await page.locator('.js-run-board-sync').click();
    for (const [index, milestone] of milestones.entries()) {
      const listId = board.listIds[index];
      await expect.poll(() => db.findOne('cards', { listId, syncExternalId: String(milestone.iid) })?.title)
        .toBe(milestone.title + ' issue');
    }
    expect(new Set(issueRequests)).toEqual(new Set([17, 18]));
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

for (const type of ['jira', 'openproject']) {
  test('Board Settings finds ' + type + ' saved filters after switching from status mapping', async ({ boardPage: page, board }) => {
    const jira = type === 'jira';
    const project = jira ? 'DEMO' : '10';
    const status = { id: jira ? '17' : 17, name: 'Ready' };
    const queries = [{ id: '29', name: 'First sprint' }, { id: '30', name: 'Second sprint' }];
    const collection = elements => ({ _type: 'Collection', total: elements.length, count: elements.length, _embedded: { elements } });
    const endpoints = jira ? {
      '/rest/api/2/project/DEMO/statuses': [{ statuses: [status] }],
      '/rest/api/2/filter/favourite': queries,
    } : {
      '/api/v3/projects/10': { id: 10, identifier: 'demo' },
      '/api/v3/statuses': collection([{ ...status, _type: 'Status', _links: { self: { href: '/api/v3/statuses/17' } } }]),
      '/api/v3/queries': collection(queries.map(query => ({
        ...query, id: Number(query.id), _type: 'Query', _links: { project: { href: '/api/v3/projects/10' } },
      }))),
    };
    const server = createServer((request, response) => {
      const { pathname } = new URL(request.url, 'http://localhost');
      const body = endpoints[pathname];
      if (!body) return response.writeHead(404).end();
      return response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
    });
    const base = await listenReachable(server);
    try {
      const form = await openSyncSettings(page);
      await form.locator('select[name="type"]').selectOption(type);
      await fillLookupFields(form, { url: base, token: 'fixture-token', projectKey: project });
      const lookup = form.locator('.js-board-sync-find-lists');
      const suggestions = form.locator('#board-sync-source-lists option');
      await lookup.click();
      await expect(suggestions).toHaveAttribute('value', '17');
      await form.locator('select[name="syncMappingType"]').selectOption('filterId');
      await expect(suggestions).toHaveCount(0);
      await lookup.click();
      await expect(suggestions).toHaveCount(2);
      for (const [index, query] of queries.entries()) {
        const input = form.locator('input[data-list-id="' + board.listIds[index] + '"]');
        const option = form.locator('#board-sync-source-lists option[label="' + query.name + '"]');
        await expect(input).toHaveAttribute('list', 'board-sync-source-lists');
        await expect(option).toHaveAttribute('value', query.id);
        await input.fill(await option.getAttribute('value'));
      }
      await form.locator('button[type="submit"]').click();
      await expect.poll(() => board.listIds.slice(0, 2).map(_id => db.findOne('lists', { _id })?.syncSource?.filterId))
        .toEqual(['29', '30']);
    } finally {
      await new Promise(resolve => server.close(resolve));
    }
  });
}

test('Board Settings looks up Kanboard columns and syncs each chosen list', async ({ boardPage: page, board }) => {
  const { kanboardSyncFixture } = require('../helpers/kanboard-sync-fixture.cjs');
  const remote = await kanboardSyncFixture();
  try {
    const form = await openSyncSettings(page);
    await form.locator('select[name="type"]').selectOption('kanboard');
    await expect(form.locator('input[name="lookupProject"]')).toBeVisible();
    await fillLookupFields(form, { url: remote.url, username: 'operator', token: 'fixture' });
    const lookup = form.locator('.js-board-sync-find-lists');
    await lookup.click();
    await expect(form.locator('#board-sync-lookup-projects option')).toHaveAttribute('value', '8');
    await form.locator('input[name="lookupProject"]').fill('8');
    await lookup.click();
    for (const [index, column] of remote.columns.entries()) {
      const option = form.locator('#board-sync-source-lists option[label="' + column.title + '"]');
      await expect(option).toHaveAttribute('value', '8/' + column.id);
      await form.locator('input[data-list-id="' + board.listIds[index] + '"]').fill(await option.getAttribute('value'));
    }
    await form.locator('button[type="submit"]').click();
    await expect.poll(() => board.listIds.slice(0, 2).map(_id => db.findOne('lists', { _id })?.syncSource?.projectKey))
      .toEqual(['8/20', '8/21']);
    await page.locator('.js-run-board-sync').click();
    for (const task of remote.tasks) {
      const listId = board.listIds[remote.columns.findIndex(column => column.id === task.column_id)];
      await expect.poll(() => db.findOne('cards', { listId, syncExternalId: task.id })?.title).toBe(task.title);
    }
  } finally {
    await remote.close();
  }
});

for (const mode of ['manual', 'filter']) test('Board Settings looks up Vikunja buckets in ' + mode + ' views', async ({ boardPage: page, board }) => {
  const view = { id: 5, project_id: 12, title: 'Workflow', view_kind: 'kanban', bucket_configuration_mode: mode };
  const project = { id: 12, title: 'Project', views: [view] };
  const buckets = [
    { id: 20, title: 'Review', project_view_id: view.id },
    { id: 21, title: 'Done', project_view_id: view.id },
  ];
  const rules = buckets.map(bucket => ({ title: bucket.title, filter: { filter: 'priority = ' + (bucket.id - 19) } }));
  if (mode === 'filter') view.bucket_configuration = rules.slice();
  const tasks = buckets.map(bucket => ({
    id: bucket.id + 10, title: bucket.title + ' task', project_id: project.id, buckets: [bucket],
    description: '', done: false, labels: [], related_tasks: {},
  }));
  const server = createServer((request, response) => {
    const { pathname, searchParams } = new URL(request.url, 'http://localhost');
    if (request.headers.authorization !== 'Bearer fixture-token') return response.writeHead(401).end();
    let body;
    if (pathname === '/api/v1/projects') body = [project];
    else if (pathname === '/api/v1/projects/12') body = project;
    else if (pathname === '/api/v1/projects/12/views/5/buckets') body = buckets;
    else if (pathname === '/api/v1/projects/12/views/5/tasks' && searchParams.get('expand') === 'buckets') {
      body = tasks.filter(task => searchParams.get('filter') === 'bucket_id = ' + task.buckets[0].id);
    }
    else if (pathname === '/api/v2/projects/12/tasks') {
      const index = rules.findIndex(rule => searchParams.get('filter') === '(' + rule.filter.filter + ')');
      if (index < 0) return response.writeHead(400).end();
      body = { items: [tasks[index]], total: 1, total_pages: 1, page: 1, per_page: 50 };
    }
    else if (['/api/v1/tasks/30/comments', '/api/v1/tasks/31/comments'].includes(pathname)) body = [];
    if (!body) return response.writeHead(404).end();
    if (Array.isArray(body)) {
      response.setHeader('X-Pagination-Total-Pages', body.length ? '1' : '0');
      response.setHeader('X-Pagination-Result-Count', String(body.length));
    }
    return response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
  });
  const base = await listenReachable(server);
  try {
    const form = await openSyncSettings(page);
    await form.locator('select[name="type"]').selectOption('vikunjaapi');
    await fillLookupFields(form, { url: base, token: 'fixture-token', lookupProject: '12' });
    await form.locator('.js-board-sync-find-lists').click();
    const mappings = [];
    for (const [index, bucket] of buckets.entries()) {
      const option = form.locator('#board-sync-source-lists option[label="Workflow · ' + bucket.title + '"]');
      await expect(option).toHaveAttribute('value',
        mode === 'manual' ? '12/5/' + bucket.id : new RegExp('^12/5/rule-[a-f0-9]{64}$'));
      const key = await option.getAttribute('value');
      mappings.push(key);
      await form.locator('input[data-list-id="' + board.listIds[index] + '"]').fill(key);
    }
    await form.locator('button[type="submit"]').click();
    await expect.poll(() => board.listIds.slice(0, 2).map(_id => db.findOne('lists', { _id })?.syncSource?.projectKey))
      .toEqual(mappings);
    if (mode === 'filter') view.bucket_configuration.reverse();
    await page.locator('.js-run-board-sync').click();
    for (const [index, task] of tasks.entries()) {
      await expect.poll(() => db.findOne('cards', { listId: board.listIds[index], syncExternalId: String(task.id) })?.title)
        .toBe(task.title);
    }
    if (mode === 'filter') {
      view.bucket_configuration.push({ ...rules[0], title: 'Duplicate review' });
      await page.locator('.js-run-board-sync').click();
      await expect.poll(() => db.findOne('lists', { _id: board.listIds[0] })?.syncSource?.lastSyncError)
        .toContain('bucket rule is missing or ambiguous');
      expect(db.findOne('cards', { listId: board.listIds[0], syncExternalId: '30' })?.title).toBe(tasks[0].title);
    }
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test('Board Settings saves separate Azure DevOps work item types with the same state name', async ({ boardPage: page, board }) => {
  const { createHash } = require('node:crypto');
  const project = { id: '00000000-0000-4000-8000-000000000001', name: 'Engineering' };
  const types = ['Task', 'Bug'];
  const targets = types.map(type => ({
    id: project.id + '/' + createHash('sha256').update(JSON.stringify([type, 'Active'])).digest('hex'),
    name: type + ' · Active',
  }));
  // Discovery uses fixture responses. Submission still calls the app's DDP method.
  await page.evaluate(({ project, targets }) => {
    const call = Meteor.callAsync;
    window.azureLookup = [];
    Meteor.callAsync = function (method, ...args) {
      if (method === 'apiImportList' && args[0] === 'azuredevopsapi') return Promise.resolve([project]);
      if (method === 'listBoardSyncColumns' && args[1] === 'azuredevopsapi') {
        window.azureLookup.push(args.slice(0, 3));
        return Promise.resolve(targets);
      }
      return call.call(this, method, ...args);
    };
  }, { project, targets });
  const form = await openSyncSettings(page);
  await form.locator('select[name="type"]').selectOption('azuredevopsapi');
  await expect(form.locator('input[name="lookupProject"]')).toBeVisible();
  await fillLookupFields(form, { url: 'https://dev.azure.com/Example/', token: 'fixture' });
  const lookup = form.locator('.js-board-sync-find-lists');
  await lookup.click();
  await expect(form.locator('#board-sync-lookup-projects option')).toHaveAttribute('value', project.id);
  await form.locator('input[name="lookupProject"]').fill(project.id);
  await lookup.click();
  expect(await page.evaluate(() => window.azureLookup)).toEqual([[board.boardId, 'azuredevopsapi', project.id]]);
  for (const [index, target] of targets.entries()) {
    await expect(form.locator('#board-sync-source-lists option[label="' + target.name + '"]'))
      .toHaveAttribute('value', target.id);
    await form.locator('input[data-list-id="' + board.listIds[index] + '"]').fill(target.id);
  }
  await form.locator('button[type="submit"]').click();
  await expect.poll(() => board.listIds.slice(0, 2).map(_id => db.findOne('lists', { _id })?.syncSource?.projectKey))
    .toEqual(targets.map(({ id }) => id));
});

test('Board Settings looks up and saves Microsoft Lists choices by source column', async ({ boardPage: page, board }) => {
  const { listSyncMsListsChoices } = await import('../../../models/lib/apiImport/mslistsapi.js');
  const site = 'https://contoso.sharepoint.com/sites/Projects';
  const list = { id: '00000000-0000-4000-8000-000000000001', name: 'Release tasks' };
  const request = async address => {
    const { pathname } = new URL(address);
    if (pathname === '/v1.0/sites/contoso.sharepoint.com:/sites/Projects') return { id: 'test-site' };
    const path = '/v1.0/sites/test-site/lists/' + list.id;
    if (pathname === path) return { id: list.id, displayName: list.name, list: { template: 'genericList' } };
    expect(pathname).toBe(path + '/columns');
    return { value: [
      { id: '00000000-0000-4000-8000-000000000002', name: 'Progress', displayName: 'Status',
        choice: { displayAs: 'dropDownMenu', choices: ['Review', 'review'] } },
    ] };
  };
  const targets = await listSyncMsListsChoices({ url: site, token: 'fixture' }, list.id, request);
  // SharePoint discovery is fixture-backed. Mapping submission uses the real DDP method.
  await page.evaluate(({ list, targets }) => {
    const call = Meteor.callAsync;
    window.msListsLookups = [];
    Meteor.callAsync = function (method, ...args) {
      if (method === 'apiImportList' && args[0] === 'mslistsapi') return Promise.resolve([list]);
      if (method === 'listBoardSyncColumns' && args[1] === 'mslistsapi') {
        window.msListsLookups.push(args.slice(0, 3));
        return Promise.resolve(targets);
      }
      return call.call(this, method, ...args);
    };
  }, { list, targets });
  const form = await openSyncSettings(page);
  await form.locator('select[name="type"]').selectOption('mslistsapi');
  await fillLookupFields(form, { url: site, token: 'fixture' });
  const lookup = form.locator('.js-board-sync-find-lists');
  await lookup.click();
  await expect(form.locator('#board-sync-lookup-projects option')).toHaveAttribute('value', list.id);
  await form.locator('input[name="lookupProject"]').fill(list.id);
  await lookup.click();
  for (const [index, target] of targets.slice(0, 2).entries()) {
    await expect(form.locator('#board-sync-source-lists option[label="' + target.name + '"]'))
      .toHaveAttribute('value', target.id);
    await form.locator('input[data-list-id="' + board.listIds[index] + '"]').fill(target.id);
  }
  expect(await page.evaluate(() => window.msListsLookups)).toEqual([[board.boardId, 'mslistsapi', list.id]]);
  await expect(form.locator('#board-sync-source-lists option[label="Status / (empty)"]'))
    .toHaveAttribute('value', targets[2].id);
  await form.locator('button[type="submit"]').click();
  await expect.poll(() => board.listIds.slice(0, 2).map(_id => db.findOne('lists', { _id })?.syncSource?.projectKey))
    .toEqual(targets.slice(0, 2).map(({ id }) => id));
});
