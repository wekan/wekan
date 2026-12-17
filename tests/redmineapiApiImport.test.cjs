const { test } = require('node:test');
const assert = require('node:assert/strict');

test('Redmine lists projects and reads all issue pages for the selected project', async () => {
  const { list, fetch: fetchProject, fetchForSync } = await import('../models/lib/apiImport/redmineapi.js');
  const { parseRedmineApi } = await import('../models/lib/redmineApiFormat.js');
  const credentials = { url: 'https://redmine.example/tracker', token: 'private-token' };
  const request = async (url, { headers }, includes = 'relations,attachments') => {
    const { pathname, searchParams, origin } = new URL(url);
    assert.equal(origin, 'https://redmine.example');
    assert.ok(!url.includes(credentials.token));
    assert.equal(headers['X-Redmine-API-Key'], credentials.token);
    const offset = Number(searchParams.get('offset'));
    if (pathname === '/tracker/projects.json') {
      return { offset, total_count: 2, projects: [{ id: offset + 5, name: 'Pumps' }] };
    }
    if (pathname === '/tracker/projects/5.json') return { project: { id: 5, name: 'Pumps' } };
    if (pathname.startsWith('/tracker/issues/')) {
      assert.equal(includes, 'relations,attachments', 'no journal request in a field-limited fetch');
      assert.equal(searchParams.get('include'), 'journals');
      return { issue: { id: Number(pathname.match(/(\d+)\.json$/)[1]), project: { id: 5 }, journals: [
        { notes: 'Public note', private_notes: false, user: { name: 'Pat' }, created_on: '2026-01-01T12:00:00Z' },
        { notes: 'Private note', private_notes: true, details: [{ property: 'attr', name: 'subject', new_value: 'Private change' }] },
        { notes: 'Unclassified note' },
        { notes: '', private_notes: false, details: [{ property: 'attr', name: 'subject', old_value: 'Pump', new_value: 'Valve' }] },
      ] } };
    }
    assert.equal(pathname, '/tracker/issues.json');
    assert.equal(searchParams.get('project_id'), '5');
    assert.equal(searchParams.get('status_id'), '*');
    assert.equal(searchParams.get('include'), includes);
    assert.equal(searchParams.get('subproject_id'), '!*');
    const relation = { issue_id: 10, issue_to_id: 11, relation_type: 'blocks' };
    return { offset, total_count: 2, issues: [{ id: 10 + offset, project: { id: 5 },
      ...(includes === 'relations' ? { relations: [relation] } : {}),
      subject: 'Valve', status: { name: 'Resolved' }, done_ratio: 100, spent_hours: 2,
      attachments: [{ filename: 'report.txt', content_url: 'https://redmine.example/tracker/attachments/download/3/report.txt' }] }] };
  };
  assert.deepEqual(await list(credentials, request), [{ id: '5', name: 'Pumps' }, { id: '6', name: 'Pumps' }]);
  const parsed = parseRedmineApi(await fetchProject(credentials, '5', request));
  assert.deepEqual(parsed.board, { name: 'Pumps' });
  assert.deepEqual(parsed.tasks.map(card => card.externalId), ['10', '11']);
  assert.deepEqual(parsed.tasks[0].custom_fields, { '% Done': 100 });
  assert.equal(parsed.tasks[0].spent_hours, 2);
  assert.deepEqual(parsed.tasks[0].attachments, [
    { name: 'report.txt', url: 'https://redmine.example/tracker/attachments/download/3/report.txt' },
  ]);
  assert.deepEqual(parsed.tasks[0].comments, [
    { text: 'Public note', author: 'Pat', date: '2026-01-01T12:00:00Z' },
    { text: 'Redmine journal\n\n    "attr" "subject": "Pump" → "Valve"', author: undefined, date: undefined },
  ]);
  const selected = parseRedmineApi(await fetchProject(credentials, '5', (url, opts) => request(url, opts, null), ['description']), ['description']);
  assert.deepEqual(selected.tasks[0].custom_fields, {});
  assert.equal(selected.tasks[0].spent_hours, undefined);
  assert.equal(selected.tasks[0].attachments, undefined);
  const synced = await fetchForSync(credentials, '5', (url, opts) => request(url, opts, null));
  assert.ok(synced.issues.every(issue => !issue.comments));
  const withRelations = await fetchForSync(credentials, '5', (url, opts) => request(url, opts, 'relations'), ['dependencies']);
  assert.deepEqual(parseRedmineApi(withRelations).tasks[0].dependencies, [{ ref: '11', type: 'blocks' }]);
  assert.equal(parseRedmineApi(withRelations).tasks[1].dependencies, undefined);
  await assert.rejects(fetchForSync(credentials, '5', async (url, opts) => {
    const page = await request(url, opts, 'relations');
    if (page.issues) delete page.issues[0].relations;
    return page;
  }, ['dependencies']), /incomplete issue relations/);
  await assert.rejects(fetchProject(credentials, '../5', request), /Invalid Redmine project/);
  await assert.rejects(list(credentials, async () => ({ offset: 0, total_count: 1, projects: [] })), /incomplete/);
  await assert.rejects(fetchProject(credentials, '5', async url => url.includes('/projects/')
    ? { project: { id: 5, name: 'Pumps' } }
    : { offset: 0, total_count: 1, issues: [{ id: 7, subject: 'Other', project: { id: 6 } }] }), /outside the selected project/);
});

test('Redmine imports directed relations once and reports omitted relation details', async () => {
  const { parseRedmineApi } = await import('../models/lib/redmineApiFormat.js');
  const blocks = { issue_id: 2, issue_to_id: 1, relation_type: 'blocks' };
  const precedes = { issue_id: 2, issue_to_id: 3, relation_type: 'precedes', delay: 4 };
  const outside = { issue_id: 2, issue_to_id: 9, relation_type: 'relates' };
  const document = { project: { name: 'Pumps' }, issues: [
    { id: 1, subject: 'First', relations: [blocks] },
    { id: 2, subject: 'Second', relations: [blocks, precedes, outside] },
    { id: 3, subject: 'Third', relations: [precedes] },
  ] };
  const result = parseRedmineApi(document);
  assert.equal(result.tasks[0].dependencies, undefined);
  assert.deepEqual(result.tasks[1].dependencies, [{ ref: '1', type: 'blocks' }, { ref: '3', type: 'related-to' }]);
  assert.equal(result.unsupported.length, 2);
  assert.ok(parseRedmineApi(document, ['description']).tasks.every(task => !task.dependencies));
});

test('Redmine Sync uses only visible profiles for recognized public issue assignments', async () => {
  const { fetchForSync } = await import('../models/lib/apiImport/redmineapi.js');
  const credentials = { url: 'https://redmine.example/tracker', token: 'private-token' };
  const publicIssue = { project: { id: 5 }, subject: 'Valve', is_private: false };
  const issues = [
    { ...publicIssue, id: 10, assigned_to: { id: 20 } },
    { ...publicIssue, id: 11, assigned_to: { id: 20 } },
    { ...publicIssue, id: 12, assigned_to: { id: 21 } },
    { ...publicIssue, id: 13, assigned_to: { id: 22 } },
    { ...publicIssue, id: 14, assigned_to: { id: 23 } },
    { ...publicIssue, id: 15, assigned_to: { id: 24 } },
    { ...publicIssue, id: 16 },
    { ...publicIssue, id: 17, is_private: true, assigned_to: { id: 25 } },
    { ...publicIssue, id: 18, is_private: undefined, assigned_to: { id: 26 } },
    { ...publicIssue, id: 19, assigned_to: { id: '../27' } },
  ];
  const profiles = new Map([
    [20, { id: 20, mail: ' Pat@Example.Test ', status: 1, api_key: 'private-profile-key' }],
    [21, { id: 21 }],
    [22, { id: 30, mail: 'other@example.test' }],
    [23, { id: 23, mail: 'locked@example.test', status: 3 }],
  ]);
  const lookups = [];
  const request = async (url, { headers }) => {
    const { origin, pathname } = new URL(url);
    assert.equal(origin, 'https://redmine.example');
    assert.equal(headers['X-Redmine-API-Key'], credentials.token);
    if (pathname === '/tracker/projects/5.json') return { project: { id: 5, name: 'Pumps' } };
    if (pathname === '/tracker/issues.json') return { issues, offset: 0, total_count: issues.length };
    const id = Number(pathname.match(/^\/tracker\/users\/(\d+)\.json$/)?.[1]);
    lookups.push(id);
    if (!profiles.has(id)) throw Object.assign(new Error('Unavailable'), { status: 404 });
    return { user: profiles.get(id) };
  };
  assert.equal((await fetchForSync(credentials, '5', request, ['title'])).memberSnapshots, undefined);
  assert.deepEqual(lookups, []);

  const result = await fetchForSync(credentials, '5', request, ['redminePeople']);
  assert.deepEqual(lookups, [20, 21, 22, 23, 24]);
  assert.deepEqual(result.memberSnapshots, new Map([
    ['10', { emails: ['pat@example.test'], complete: true }],
    ['11', { emails: ['pat@example.test'], complete: true }],
    ...['12', '13', '14', '15'].map(id => [id, { emails: [], complete: false }]),
    ['16', { emails: [], complete: true }],
    ['17', { emails: [], complete: true }],
    ['19', { emails: [], complete: false }],
  ]));
  assert.deepEqual(result.issues, issues);
});

test('Redmine tracker labels follow the Labels selection and preserve assignments on omission', async () => {
  const { parseRedmineApi } = await import('../models/lib/redmineApiFormat.js');
  const { selectedIssueLabelNames, planIssueLabels } = require('../models/lib/listSyncIssueDetails');
  const { listSyncFields } = require('../models/lib/apiSyncSources');
  const parse = (tracker, fields) => parseRedmineApi({
    project: { name: 'Demo' }, issues: [{ id: 1, subject: 'Issue', tracker }],
  }, fields).tasks[0];
  assert.ok(listSyncFields('redmineapi').includes('labels'));
  assert.deepEqual(parse({ name: 'Feature' }).tags, ['Feature']);
  assert.equal(selectedIssueLabelNames(parse({ name: 'Feature' }, ['title']), 'redmineapi'), undefined);
  assert.equal(selectedIssueLabelNames(parse(undefined, ['labels']), 'redmineapi'), undefined);
  const names = selectedIssueLabelNames(parse({ name: ' Bug ' }, ['labels']), 'redmineapi');
  assert.deepEqual(names, ['Bug']);
  const card = { labelIds: ['local', 'feature'], syncLabelIds: ['feature'] };
  assert.deepEqual(planIssueLabels(card, names, new Map([['Bug', 'bug']]), true),
    { labelIds: ['local', 'bug'], syncLabelIds: ['bug'] });
});

test('Redmine completion resolves status IDs and keeps unknown statuses undefined', async () => {
  const { fetchForSync } = await import('../models/lib/apiImport/redmineapi.js');
  const { parseRedmineApi } = await import('../models/lib/redmineApiFormat.js');
  const credentials = { url: 'https://redmine.example', token: 'fixture' };
  const project = { id: 7, name: 'Board' };
  const issues = [1, 2, 3].map(id => ({
    id, subject: 'Issue ' + id, project, status: { id, name: 'Same display name' },
  }));
  const statuses = [{ id: 1, is_closed: false }, { id: 2, is_closed: true }];
  for (const [mode, fields, expected] of [
    ['available', ['dueComplete'], [false, true, undefined]],
    ['forbidden', ['dueComplete'], [undefined, undefined, undefined]],
    ['unavailable', ['dueComplete'], [undefined, undefined, undefined]],
    ['duplicate', ['dueComplete'], [undefined, undefined, undefined]],
    ['unselected', ['title'], [undefined, undefined, undefined]],
  ]) {
    const raw = await fetchForSync(credentials, '7', async (url, { headers }) => {
      assert.equal(headers['X-Redmine-API-Key'], 'fixture');
      switch (new URL(url).pathname) {
        case '/projects/7.json': return { project };
        case '/issues.json': return { issues, offset: 0, total_count: issues.length };
        case '/issue_statuses.json':
          assert.notEqual(mode, 'unselected');
          if (mode === 'forbidden') throw Object.assign(new Error('Forbidden'), { status: 403 });
          if (mode === 'unavailable') throw Object.assign(new Error('Service unavailable'), { status: 503 });
          return { issue_statuses: mode === 'duplicate' ? [...statuses, { id: 2, is_closed: false }] : statuses };
        default: assert.fail('Unexpected Redmine endpoint');
      }
    }, fields);
    const tasks = parseRedmineApi(raw).tasks;
    assert.deepEqual(tasks.map(task => task.dueComplete), expected);
    assert.deepEqual(tasks.map(task => task.title), ['Issue 1', 'Issue 2', 'Issue 3']);
  }
});

test('Redmine API imports completion with Dates even on issues without a due date', async () => {
  const { fetch } = await import('../models/lib/apiImport/redmineapi.js');
  const { parseRedmineApi } = await import('../models/lib/redmineApiFormat.js');
  const { planImportedTask } = await import('../models/lib/importedTaskPlan.js');
  const { scopedExternalDocument } = await import('../models/lib/scopedExternalImport.js');
  const project = { id: 7, name: 'Board' };
  const issues = [1, 2].map(id => ({
    id, subject: 'Issue ' + id, project, status: { id, name: 'Status ' + id },
  }));
  let statusReads = 0;
  const request = async url => {
    switch (new URL(url).pathname) {
      case '/projects/7.json': return { project };
      case '/issues.json': return { issues, offset: 0, total_count: issues.length };
      case '/issue_statuses.json':
        statusReads++;
        return { issue_statuses: [{ id: 1, is_closed: true }, { id: 2, is_closed: false }] };
      default: assert.fail('Unexpected Redmine endpoint');
    }
  };
  const credentials = { url: 'https://redmine.example', token: 'fixture' };
  const raw = await fetch(credentials, '7', request, ['dates']);
  const parsed = parseRedmineApi(raw, ['dates']);
  assert.deepEqual(parsed.tasks.map(task => planImportedTask(task, { source: 'redmineapi' }).card.dueComplete), [true, false]);
  assert.deepEqual(parseRedmineApi(raw, ['title']).tasks.map(task => task.dueComplete), [undefined, undefined]);
  const wrapped = { scopedApiSource: 'redmineapi', scopedApiDocument: raw };
  assert.deepEqual(scopedExternalDocument(wrapped).cards.map(card => card.dueComplete), [true, false]);
  assert.ok(scopedExternalDocument(wrapped, { includeDates: false }).cards.every(card => !Object.hasOwn(card, 'dueComplete')));
  const unknown = { ...wrapped, scopedApiDocument: { ...raw, issueStatuses: [] } };
  assert.ok(scopedExternalDocument(unknown).cards.every(card => !Object.hasOwn(card, 'dueComplete')));
  await fetch(credentials, '7', request, ['title']);
  assert.equal(statusReads, 1);
});

test('Redmine Board Sync looks up stable status IDs and scopes the issue request', async () => {
  const { fetchForSync, listSyncRedmineStatuses } = await import('../models/lib/apiImport/redmineapi.js');
  const credentials = { url: 'https://redmine.example/tracker', token: 'fixture' };
  const statuses = [{ id: 2, name: 'Review', is_closed: false }, { id: 3, name: 'Closed', is_closed: true }];
  let statusReads = 0;
  let outOfScope = false;
  const request = async address => {
    const url = new URL(address);
    if (url.pathname.endsWith('/projects/5.json')) return { project: { id: 5, name: 'Project' } };
    if (url.pathname.endsWith('/enumerations/issue_priorities.json')) throw Object.assign(new Error(), { status: 403 });
    if (url.pathname.endsWith('/issue_statuses.json')) {
      statusReads++;
      return { issue_statuses: statuses };
    }
    assert.ok(url.pathname.endsWith('/issues.json'));
    assert.equal(url.searchParams.get('project_id'), '5');
    assert.equal(url.searchParams.get('subproject_id'), '!*');
    const target = url.searchParams.get('status_id');
    assert.ok(['*', '2', '3'].includes(target));
    const selected = statuses.filter(status => target === '*' || String(status.id) === target);
    return { offset: 0, total_count: selected.length,
      issues: selected.map(status => ({ id: status.id + 10, project: { id: 5 }, subject: status.name,
        status: outOfScope ? statuses[0] : status })) };
  };
  assert.deepEqual(await listSyncRedmineStatuses(credentials, '5', request),
    [{ id: '5/2', name: 'Review' }, { id: '5/3', name: 'Closed' }]);
  statusReads = 0;
  const closed = await fetchForSync(credentials, '5/3', request, ['dueComplete']);
  assert.deepEqual(closed.issues.map(issue => issue.id), [13]);
  assert.equal(closed.issueStatuses.find(status => status.id === 3).is_closed, true);
  assert.equal(statusReads, 1);
  assert.equal((await fetchForSync(credentials, '5', request)).issues.length, 2);
  await assert.rejects(() => fetchForSync(credentials, '5/4', request), /did not confirm the selected status/);
  outOfScope = true;
  await assert.rejects(() => fetchForSync(credentials, '5/3', request), /outside the selected status/);
});

test('Redmine import suggests only unambiguous project status mappings', async () => {
  const { redmineImportedStatuses } = await import('../models/lib/redmineApiFormat.js');
  const { plannedApiImportSource } = require('../models/lib/listSyncSourceIdentity');
  const statuses = [
    ['Active', 1], ['Active', '1'], ['Closed', 2], ['Closed', 3],
    ['Old', 4], ['Renamed', 4], ['Mixed', 5], ['Mixed', undefined],
    ['', 6], ['Too long', '1234567890123456'],
  ];
  assert.deepEqual(redmineImportedStatuses(statuses.map(([name, id]) => ({ status: { name, id } }))),
    { Active: '1' });
  const url = 'https://redmine.example/tracker';
  const type = 'redmineapi';
  assert.deepEqual(plannedApiImportSource(type, url + '/', '4'), { type, url, projectKey: '4' });
  for (const id of ['4/1', '04', '0', '1234567890123456', 4]) {
    assert.equal(plannedApiImportSource(type, url, id), undefined);
  }
  assert.equal(plannedApiImportSource(type, url + '?key=secret', '4'), undefined);
});

test('Redmine tracker mappings verify the project catalog, page scope and sibling keys', async () => {
  const { fetchForSync, listSyncRedmineStatuses } = await import('../models/lib/apiImport/redmineapi.js');
  const { syncSourceKey, mappedListSourceKeyPattern } = require('../models/lib/listSyncSourceIdentity');
  const credentials = { url: 'https://redmine.example', token: 'fixture' };
  const key = projectKey => syncSourceKey({ type: 'redmineapi', url: credentials.url, projectKey });
  const siblings = new RegExp(mappedListSourceKeyPattern(key('5/tracker-7')));
  assert.ok(siblings.test(key('5/tracker-8')));
  for (const other of ['5', '5/7', '6/tracker-8']) assert.ok(!siblings.test(key(other)));
  assert.ok(!new RegExp(mappedListSourceKeyPattern(key('5/7'))).test(key('5/tracker-7')));
  let trackers = [{ id: 7, name: 'Bug' }];
  let tracker = trackers[0];
  const request = async address => {
    const url = new URL(address);
    if (url.pathname === '/projects/5.json') {
      assert.equal(url.searchParams.get('include'), 'trackers');
      return { project: { id: 5, name: 'Project', trackers } };
    }
    if (url.pathname === '/enumerations/issue_priorities.json') return { issue_priorities: [] };
    if (url.pathname === '/issue_statuses.json') return { issue_statuses: [{ id: 7, name: 'Review' }] };
    assert.equal(url.pathname, '/issues.json');
    assert.equal(url.searchParams.get('tracker_id'), '7');
    assert.equal(url.searchParams.get('status_id'), '*');
    assert.equal(url.searchParams.get('subproject_id'), '!*');
    return { offset: 0, total_count: 1, issues: [{ id: 12, project: { id: 5 }, subject: 'Fix', tracker }] };
  };
  assert.deepEqual(await listSyncRedmineStatuses(credentials, '5', request),
    [{ id: '5/7', name: 'Review' }, { id: '5/tracker-7', name: 'Bug (tracker-7)' }]);
  const sync = () => fetchForSync(credentials, '5/tracker-7', request);
  assert.equal((await sync()).syncTrackerId, '7');
  for (tracker of [undefined, { id: 8 }, { id: [7] }]) await assert.rejects(sync, /outside the selected tracker/);
  trackers.push(trackers[0]);
  await assert.rejects(sync, /invalid tracker catalog/);
  trackers = [];
  await assert.rejects(sync, /did not confirm the selected tracker/);
  for (const bad of ['5/tracker-', '5/tracker-0', '5/tracker-1/2']) {
    assert.throws(() => key(bad));
    await assert.rejects(fetchForSync(credentials, bad, request), /Choose a Redmine/);
  }
});

test('Redmine priority mappings check active priorities, issue scope and sibling lists', async () => {
  const { fetchForSync, listSyncRedmineStatuses } = await import('../models/lib/apiImport/redmineapi.js');
  const { syncSourceKey, mappedListSourceKeyPattern } = require('../models/lib/listSyncSourceIdentity');
  const credentials = { url: 'https://redmine.example', token: 'fixture' };
  const key = projectKey => syncSourceKey({ type: 'redmineapi', url: credentials.url, projectKey });
  const siblings = new RegExp(mappedListSourceKeyPattern(key('5/priority-7')));
  assert.ok(siblings.test(key('5/priority-8')));
  for (const other of ['5', '5/7', '5/tracker-8', '6/priority-8']) assert.ok(!siblings.test(key(other)));
  let priority = { id: 7 };
  const priorities = [{ id: 7, name: 'High' }, { id: 8, name: 'Old', active: false }];
  const request = async address => {
    const url = new URL(address);
    if (url.pathname === '/projects/5.json') return { project: { id: 5, name: 'Demo' } };
    if (url.pathname === '/issue_statuses.json') return { issue_statuses: [] };
    if (url.pathname === '/enumerations/issue_priorities.json') return { issue_priorities: priorities };
    assert.equal(url.pathname, '/issues.json');
    assert.equal(url.searchParams.get('priority_id'), '7');
    assert.equal(url.searchParams.get('status_id'), '*');
    assert.equal(url.searchParams.get('subproject_id'), '!*');
    return { offset: 0, total_count: 1, issues: [{ id: 12, project: { id: 5 }, subject: 'Fix', priority }] };
  };
  assert.deepEqual(await listSyncRedmineStatuses(credentials, '5', request),
    [{ id: '5/priority-7', name: 'High (priority-7)' }]);
  const sync = () => fetchForSync(credentials, '5/priority-7', request);
  assert.equal((await sync()).syncPriorityId, '7');
  for (priority of [undefined, { id: 8 }, { id: [7] }]) await assert.rejects(sync, /outside the selected priority/);
  await assert.rejects(fetchForSync(credentials, '5/priority-8', request), /did not confirm the selected priority/);
  priorities.push(priorities[0]);
  await assert.rejects(sync, /invalid priority catalog/);
  for (const bad of ['5/priority-', '5/priority-0', '5/priority-1/2']) {
    assert.throws(() => key(bad));
    await assert.rejects(fetchForSync(credentials, bad, request), /Choose a Redmine/);
  }
});

test('Redmine priority outages leave independent mappings available without widening priority Sync', async () => {
  const { fetchForSync, listSyncRedmineStatuses } = await import('../models/lib/apiImport/redmineapi.js');
  const credentials = { url: 'https://redmine.example', token: 'fixture' };
  let status;
  const request = async address => {
    const path = new URL(address).pathname;
    if (path === '/projects/5.json') return { project: { id: 5, name: 'Demo', trackers: [{ id: 7, name: 'Bug' }] } };
    if (path === '/issue_statuses.json') return { issue_statuses: [{ id: 1, name: 'Open' }] };
    assert.equal(path, '/enumerations/issue_priorities.json');
    if (status) throw Object.assign(new Error('Priority lookup failed'), { status });
    return { issue_priorities: [{ id: 4, name: 'High', active: 'false' }] };
  };
  const lookup = () => listSyncRedmineStatuses(credentials, '5', request);
  const sync = () => fetchForSync(credentials, '5/priority-4', request);
  for (status of [403, 404, 408, 429, 503, undefined]) {
    assert.deepEqual((await lookup()).map(row => row.id), ['5/1', '5/tracker-7']);
    await assert.rejects(sync, status ? /Priority lookup failed/ : /did not confirm the selected priority/);
  }
  status = 401;
  await assert.rejects(lookup, /Priority lookup failed/);
});
