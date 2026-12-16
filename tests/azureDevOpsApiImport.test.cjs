'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

const project = { id: '00000000-0000-4000-8000-000000000001', name: 'Engineering' };
const credentials = { url: 'https://dev.azure.com/Example/', token: 'fixture' };
const asOf = '2026-12-11T09:10:11.000Z';
const items = Array.from({ length: 201 }, (_, index) => {
  const id = index + 10;
  return { id, fields: { 'System.Title': 'Item ' + id, 'System.TeamProject': project.name,
    'System.WorkItemType': 'Task', 'System.State': index ? 'Active' : 'Complete',
    ...(index === 0 ? { 'System.Description': '<p>Review <strong>this</strong></p>', 'System.Tags': 'Release; Review; Release',
      'Microsoft.VSTS.Scheduling.StartDate': '2026-12-10T00:00:00Z',
      'Microsoft.VSTS.Scheduling.DueDate': '2026-12-13T00:00:00Z',
      'Microsoft.VSTS.Scheduling.CompletedWork': 2.5 } : { 'System.Parent': 10 }),
  } };
});

test('Azure DevOps discovers projects and imports a pinned, reordered batch snapshot', async () => {
  const { list, fetch } = await import('../models/lib/apiImport/azuredevopsapi.js');
  const { parseAzureDevOpsApi } = await import('../models/lib/azureDevOpsApiFormat.js');
  const { planImportedTask } = await import('../models/lib/importedTaskPlan.js');
  const { apiSyncCredentials, apiSyncItemCount, listSyncProvider, CALENDAR_START_DATE_SOURCES, CALENDAR_DUE_DATE_SOURCES } = require('../models/lib/apiSyncSources.js');
  const { plannedApiImportSource, syncSourceKey } = require('../models/lib/listSyncSourceIdentity.js');
  const requests = [];
  const response = value => ({ value, count: value.length });
  const request = async (target, options) => {
    const url = new URL(target);
    requests.push({ path: url.pathname, method: options.method });
    assert.equal(url.origin, 'https://dev.azure.com');
    assert.equal(url.searchParams.get('api-version'), '7.1');
    assert.equal(options.headers.Authorization, 'Basic ' + Buffer.from(':fixture').toString('base64'));
    assert.doesNotMatch(target, /fixture/);
    if (url.pathname === '/example/_apis/projects') {
      return response(url.searchParams.get('$skip') === '0' ? [project] : []);
    }
    if (url.pathname === '/example/_apis/projects/' + project.id) return project;
    if (url.pathname.endsWith('/wiql')) {
      assert.equal(options.method, 'POST');
      assert.match(options.body.query, /\[System.TeamProject\] = @project/);
      return { asOf, workItems: items.map(({ id }) => ({ id, url: 'https://ignored.example/item' })) };
    }
    if (url.pathname.endsWith('/workitemsbatch')) {
      assert.equal(options.body.asOf, asOf);
      assert.equal(options.body.errorPolicy, 'Fail');
      assert.ok(options.body.ids.length <= 200);
      return response(items.filter(item => options.body.ids.includes(item.id)).reverse());
    }
    assert.ok(url.pathname.endsWith('/workitemtypes'));
    return response([{ name: 'Task', states: [
      { name: 'Active', category: 'InProgress' }, { name: 'Complete', category: 'Completed' },
      { name: 'Awaiting review' }, null,
    ] }]);
  };
  assert.deepEqual(await list(credentials, request), [project]);
  const source = plannedApiImportSource('azuredevopsapi', credentials.url, project.id);
  assert.equal(syncSourceKey(source), JSON.stringify(['azuredevopsapi', 'https://dev.azure.com/example', project.id]));
  const raw = await fetch(apiSyncCredentials(source.type, source, credentials), project.id, request);
  assert.equal(requests.filter(row => row.path.endsWith('/workitemsbatch')).length, 2);
  assert.equal(apiSyncItemCount(source.type, raw), 201);
  assert.deepEqual(raw.workItemTypes[0].states.at(-1), { name: 'Awaiting review' });
  assert.equal(listSyncProvider(source.type).archiveMissing, false);
  const { columns, tasks } = parseAzureDevOpsApi(raw);
  assert.deepEqual(columns, [{ title: 'Complete' }, { title: 'Active' }]);
  assert.deepEqual(tasks.map(task => task.externalId), items.map(item => String(item.id)));
  const [first, second] = tasks;
  assert.equal(first.description, 'Review this');
  assert.deepEqual(first.tags, ['Release', 'Review']);
  assert.equal(first.startDate, '2026-12-10');
  assert.equal(first.dueDate, '2026-12-13');
  assert.ok(CALENDAR_START_DATE_SOURCES.includes(source.type));
  assert.ok(CALENDAR_DUE_DATE_SOURCES.includes(source.type));
  assert.equal(first.dueComplete, true);
  assert.equal(first.spentTime, 2.5);
  assert.equal(second.dueComplete, false);
  assert.equal(second.parent_ref, first.ref);
  const { card } = planImportedTask(first, { source: source.type });
  assert.equal(card.dueComplete, true);
  assert.equal(card.spentTime, 2.5);
  const { planListSyncReconcile } = await import('../models/lib/listSyncReconcile.js');
  const updated = planListSyncReconcile({
    externalTasks: [{ ...first, title: 'Renamed in Azure DevOps' }],
    existingCards: [{ ...first, _id: 'local-card', syncExternalId: first.externalId }],
  });
  assert.deepEqual(updated, { toCreate: [], toArchive: [],
    toUpdate: [{ cardId: 'local-card', changes: { title: 'Renamed in Azure DevOps' } }],
  });
  const { default: runLive } = await import('../releases/live-tests/azuredevopsapi-import.mjs');
  const env = {
    WEKAN_LIVE_AZURE_DEVOPS_URL: credentials.url,
    WEKAN_LIVE_AZURE_DEVOPS_TOKEN: credentials.token,
    WEKAN_LIVE_AZURE_DEVOPS_PROJECT: project.id,
  };
  assert.equal(await runLive({ env, read: request, log() {} }), 'passed');
  const withoutMetadata = (target, options) => target.includes('/workitemtypes?') ? response([]) : request(target, options);
  await assert.rejects(() => runLive({ env, read: withoutMetadata, log() {} }), /No completed work item was recognized/);
});

test('Azure DevOps refuses foreign or incomplete work item batches', async () => {
  const { fetch } = await import('../models/lib/apiImport/azuredevopsapi.js');
  for (const invalid of ['foreign', 'missing', 'duplicate', 'wrong-project', 'invalid-query', 'invalid-as-of']) {
    await assert.rejects(() => fetch(credentials, project.id, async target => {
      if (target.includes('/_apis/projects/')) return invalid === 'wrong-project' ? { ...project, id: project.id.replace(/1$/, '2') } : project;
      if (target.includes('/wiql?')) return { asOf: invalid === 'invalid-as-of' ? '2026-12-11' : asOf, workItems: [{ id: invalid === 'invalid-query' ? 0 : 10 }] };
      if (target.includes('/workitemsbatch?')) {
        const [item] = items;
        if (invalid === 'foreign') return { value: [{ ...item, fields: { ...item.fields, 'System.TeamProject': 'Other' } }] };
        return { value: invalid === 'missing' ? [] : [item, item] };
      }
      assert.fail('Made additional requests after an invalid response.');
    }), /Azure DevOps/);
  }
  await assert.rejects(() => fetch({ ...credentials, url: 'https://unrelated.example/Example' }, project.id, () => {
    assert.fail('Sent a credential to an unexpected host.');
  }), /organization URL/);
});

test('Azure DevOps skips malformed scheduling timestamps and keeps explicit clears', async () => {
  const { parseAzureDevOpsApi } = await import('../models/lib/azureDevOpsApiFormat.js');
  const first = items[0];
  const parse = (start, due) => parseAzureDevOpsApi({ project, workItems: [{
    ...first, fields: { ...first.fields,
      'Microsoft.VSTS.Scheduling.StartDate': start,
      'Microsoft.VSTS.Scheduling.DueDate': due,
    },
  }] }).tasks[0];
  const unknown = parse('2026-12-10garbage', '2026-12-13T24:00:00Z');
  assert.equal(unknown.startDate, undefined);
  assert.equal(unknown.dueDate, undefined);
  const known = parse('2026-12-10T23:00:00-03:00', null);
  assert.equal(known.startDate, '2026-12-10');
  assert.equal(known.dueDate, '');
});

test('Azure DevOps preserves known states when other workflow metadata is incomplete', async () => {
  const { azureWorkItemTypes, parseAzureDevOpsApi } = await import('../models/lib/azureDevOpsApiFormat.js');
  const workItemTypes = [null, { name: 'No state metadata' }, { name: 'Task', states: [
    { name: 'Complete', category: 'Completed' },
    { name: 'Active', category: 'InProgress' },
    { name: 'Active', category: 'Completed' },
    { name: 'Awaiting review' },
    null,
  ] }, { name: 'Duplicate', states: [{ name: 'Active', category: 'Completed' }] },
  { name: 'Duplicate', states: [{ name: 'Active', category: 'InProgress' }] }];
  assert.deepEqual([...azureWorkItemTypes(workItemTypes).get('Task')], [
    ['Complete', 'Completed'], ['Active', undefined], ['Awaiting review', undefined],
  ]);
  assert.equal(azureWorkItemTypes(workItemTypes).get('Duplicate').size, 0);
  const { tasks } = parseAzureDevOpsApi({ project, workItems: items.slice(0, 2), workItemTypes });
  assert.equal(tasks[0].dueComplete, true);
  assert.equal(tasks[1].column_name, 'Active');
  assert.equal(Object.hasOwn(tasks[1], 'dueComplete'), false);
});

test('Azure DevOps API import gives shared states distinct, stable list names', async () => {
  const { parseAzureDevOpsApi } = await import('../models/lib/azureDevOpsApiFormat.js');
  const item = (id, type, state) => ({
    id, fields: { 'System.Title': 'Item ' + id, 'System.TeamProject': project.name,
      'System.WorkItemType': type, 'System.State': state },
  });
  const workItems = [
    item(1, 'Bug', 'Active'), item(2, 'Task', 'Active'), item(3, 'Task', 'Active'),
    item(4, 'Bug', 'Task · Active'), item(5, 'Bug', 'Default'), item(6),
  ];
  const workItemTypes = [
    { name: 'Bug', states: [{ name: 'Active', category: 'InProgress' }] },
    { name: 'Task', states: [{ name: 'Active', category: 'Completed' }] },
  ];
  const { tasks, columns } = parseAzureDevOpsApi({ project, workItems, workItemTypes });
  const names = ['Bug · Active', 'Task · Active (2)', 'Task · Active (2)', 'Task · Active', 'Default', 'Default (2)'];
  assert.deepEqual(tasks.map(task => task.column_name), names);
  assert.deepEqual(columns.map(column => column.title), [...new Set(names)]);
  assert.deepEqual(tasks.slice(0, 3).map(task => task.dueComplete), [false, true, true]);
  const reversed = parseAzureDevOpsApi({ project, workItems: [...workItems].reverse(), workItemTypes });
  assert.deepEqual(reversed.tasks.map(task => task.column_name), [...names].reverse());
  const { azureImportedStates, azureStateKey } = await import('../models/lib/apiImport/azuredevopsapi.js');
  const expected = {
    'Bug · Active': azureStateKey('Bug', 'Active'),
    'Task · Active (2)': azureStateKey('Task', 'Active'),
  };
  const snapshot = { workItems, workItemTypes };
  assert.deepEqual(azureImportedStates(snapshot, tasks), expected);
  assert.deepEqual(azureImportedStates(snapshot, reversed.tasks), expected);
  assert.deepEqual(azureImportedStates({ workItems }, tasks), {});
  assert.deepEqual(azureImportedStates({ workItems, workItemTypes: [...workItemTypes, workItemTypes[0]] }, tasks),
    { 'Task · Active (2)': expected['Task · Active (2)'] });
});

test('Azure DevOps List Sync maps the same state name separately for each work item type', async () => {
  const { fetchForSync, listSyncAzureStates } = await import('../models/lib/apiImport/azuredevopsapi.js');
  const { normalizeSyncSource, syncSourceKey } = require('../models/lib/listSyncSourceIdentity.js');
  const active = { name: 'Active', category: 'InProgress' };
  const types = [
    { name: 'Task', states: [active, { name: 'Empty state', category: 'Proposed' }, { name: 'Complete', category: 'Completed' }] },
    { name: 'Bug', states: [active] },
  ];
  const workItems = [
    items[1],
    { ...items[2], fields: { ...items[2].fields, 'System.WorkItemType': 'Bug' } },
    items[0],
  ];
  const request = async address => {
    const path = new URL(address).pathname;
    if (path.endsWith('/projects')) return { value: new URL(address).searchParams.get('$skip') === '0' ? [project] : [] };
    if (path.endsWith('/projects/' + project.id)) return project;
    if (path.endsWith('/wiql')) return { asOf, workItems };
    if (path.endsWith('/workitemsbatch')) return { value: workItems };
    if (path.endsWith('/workitemtypes')) return { value: types };
    assert.fail('Unexpected Azure DevOps request: ' + path);
  };
  const [task, empty, , bug] = await listSyncAzureStates(credentials, project.id, request);
  assert.deepEqual([task.name, empty.name, bug.name], ['Task · Active', 'Task · Empty state', 'Bug · Active']);
  assert.notEqual(task.id, bug.id);
  for (const [target, expected] of [[task, [workItems[0]]], [bug, [workItems[1]]], [empty, []]]) {
    assert.deepEqual((await fetchForSync(credentials, target.id, request)).workItems, expected);
    const source = { type: 'azuredevopsapi', url: credentials.url, projectKey: target.id.toUpperCase() };
    assert.equal(normalizeSyncSource(source).projectKey, target.id);
    assert.equal(syncSourceKey(source), syncSourceKey({ ...source, projectKey: project.id }));
  }
  assert.deepEqual((await fetchForSync(credentials, project.id, request)).workItems, workItems);
  for (const classification of ['System.WorkItemType', 'System.State']) {
    const incomplete = async address => {
      if (!address.includes('/workitemsbatch?')) return request(address);
      const fields = { ...workItems[1].fields };
      delete fields[classification];
      return { value: [workItems[0], { ...workItems[1], fields }, workItems[2]] };
    };
    assert.equal((await fetchForSync(credentials, project.id, incomplete)).workItems.length, 3);
    await assert.rejects(() => fetchForSync(credentials, task.id, incomplete), /without a type or state/);
  }
  await assert.rejects(() => fetchForSync(credentials, project.id + '/' + '0'.repeat(64), request), /did not confirm/);
  await assert.rejects(() => fetchForSync(credentials, project.id + '/bogus', () => assert.fail('Unexpected request')), /Choose an Azure DevOps/);

  const { default: runLive } = await import('../releases/live-tests/azuredevopsapi-import.mjs');
  const logs = [];
  const env = {
    WEKAN_LIVE_AZURE_DEVOPS_URL: credentials.url,
    WEKAN_LIVE_AZURE_DEVOPS_TOKEN: credentials.token,
    WEKAN_LIVE_AZURE_DEVOPS_PROJECT: project.id,
    WEKAN_LIVE_AZURE_DEVOPS_REQUIRE_SHARED_STATE: '1',
  };
  assert.equal(await runLive({ read: request, log: message => logs.push(message), env }), 'passed');
  assert.match(logs[0], /same state name under two work item types/);
  let batches = 0;
  const changed = async address => {
    const response = await request(address);
    if (!new URL(address).pathname.endsWith('/workitemsbatch') || ++batches === 1) return response;
    return { value: response.value.map(item => ({
      ...item, fields: { ...item.fields, 'System.Tags': 'Changed' },
    })) };
  };
  await assert.rejects(runLive({ read: changed, log() {}, env }), /different dates, completion or tags/);
});
