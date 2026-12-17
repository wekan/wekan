'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');

const credentials = { token: 'fixture' };
const project = { id: 8, name: 'Release notes' };
const section = { id: 20, name: 'Review', project_id: 8 };
const open = { id: 30, name: 'Read changelog', project_id: 8, section_id: 20, status: 1,
  due: '2028-04-04T17:00:00+02:00', tracked_time: 1800, notes: 'Review the draft.' };
const completed = { id: 31, name: 'Tag release', project_id: 8, section_id: 20, status: 2, due: null };

test('MeisterTask reads paginated projects and only tasks from the chosen project', async () => {
  const { fetch, list } = await import('../models/lib/apiImport/meistertaskapi.js');
  const requests = [];
  const request = async (address, options) => {
    const url = new URL(address);
    assert.equal(url.origin, 'https://www.meistertask.com');
    assert.equal(options.headers.Authorization, 'Bearer fixture');
    requests.push(url);
    if (url.pathname === '/api/projects/8') return project;
    if (url.pathname === '/api/projects/7') return { ...project, id: 9 };
    assert.equal(url.searchParams.get('sort'), 'id');
    if (url.searchParams.get('page') !== '1') return [];
    if (url.pathname === '/api/projects') return [project, { id: 9, name: 'Other' }];
    if (url.pathname === '/api/projects/8/sections') return [section];
    assert.equal(url.pathname, '/api/projects/8/tasks');
    switch (url.searchParams.get('status')) {
      case 'open': return [open];
      case 'completed': return [completed];
      case 'completed_archived': return [{ ...completed, id: 32, status: 18 }];
      default: assert.fail('Missing status');
    }
  };
  assert.deepEqual(await list(credentials, request), [{ id: '8', name: 'Release notes' }, { id: '9', name: 'Other' }]);
  const raw = await fetch(credentials, '8', request, ['title']);
  assert.deepEqual(raw.sections, [section]);
  assert.deepEqual(raw.tasks.map(task => task.id), [30, 31, 32]);
  assert.ok(requests.some(url => url.searchParams.get('page') === '2'));
  await assert.rejects(() => fetch(credentials, '7', request), /did not confirm/);
  await assert.rejects(() => fetch(credentials, '8', async (address, options) => {
    const url = new URL(address);
    if (url.pathname === '/api/projects/8/tasks' && url.searchParams.get('page') === '1') {
      return [{ ...open, project_id: 9 }];
    }
    return request(address, options);
  }, ['title']), /Invalid MeisterTask project task/);
  await assert.rejects(() => fetch(credentials, '../8', request), /Choose/);
  await assert.rejects(() => list(credentials, async () => [project]), /repeated/);
});

test('MeisterTask preserves task identity, due times, completion, and logged hours', async () => {
  const { parseMeisterTaskApi } = await import('../models/lib/meisterTaskApiFormat.js');
  const { planImportedTask } = await import('../models/lib/importedTaskPlan.js');
  const tasks = parseMeisterTaskApi({ project, sections: [section], tasks: [open, completed] }).tasks;
  assert.equal(tasks[0].externalId, '30');
  assert.equal(tasks[0].column_name, 'Review');
  assert.equal(tasks[0].description, 'Review the draft.');
  assert.equal(tasks[0].dueDate, '2028-04-04T15:00:00.000Z');
  assert.equal(tasks[1].dueDate, '');
  assert.equal(planImportedTask(tasks[0], { source: 'meistertaskapi' }).card.spentTime, 0.5);
  assert.equal(planImportedTask(tasks[1], { source: 'meistertaskapi' }).card.dueComplete, true);
  const renamed = parseMeisterTaskApi({ project, sections: [section], tasks: [{ ...open, name: 'Renamed' }] }).tasks[0];
  assert.equal(renamed.externalId, tasks[0].externalId);
});

test('MeisterTask discovers nested subtasks and distinguishes complete from partial hierarchy', async () => {
  const { fetch } = await import('../models/lib/apiImport/meistertaskapi.js');
  const { parseMeisterTaskApi } = await import('../models/lib/meisterTaskApiFormat.js');
  const nested = { ...completed, id: 32, name: 'Nested task' };
  const lookup = (blocked, cyclic = false) => async address => {
    const url = new URL(address);
    switch (url.pathname) {
      case '/api/tasks/30/subtasks': return [completed];
      case '/api/tasks/31/subtasks': return [nested];
      case '/api/tasks/32/subtasks':
        if (blocked) throw Object.assign(new Error('Forbidden'), { status: 403 });
        return cyclic ? [open] : [];
      default: break;
    }
    if (url.pathname === '/api/projects/8') return project;
    if (url.searchParams.get('page') !== '1') return [];
    if (url.pathname === '/api/projects/8/sections') return [section];
    return url.searchParams.get('status') === 'open' ? [open] : [];
  };
  for (const blocked of [false, true]) {
    const raw = await fetch(credentials, '8', lookup(blocked), ['subtasks']);
    const parsed = parseMeisterTaskApi(raw);
    assert.deepEqual(parsed.tasks.map(task => [task.externalId, task.parent_ref]), [
      ['30', blocked ? undefined : null], ['31', '30'], ['32', '31'],
    ]);
    assert.equal(Boolean(parsed.warnings?.length), blocked);
  }
  await assert.rejects(() => fetch(credentials, '8', lookup(false, true), ['subtasks']), /Cyclic/);
});

test('MeisterTask preserves direct labels and stable comments while distinguishing unavailable records', async () => {
  const { fetch } = await import('../models/lib/apiImport/meistertaskapi.js');
  const { parseMeisterTaskApi } = await import('../models/lib/meisterTaskApiFormat.js');
  const { planIssueComments, selectedIssueLabelNames } = require('../models/lib/listSyncIssueDetails');
  const request = async address => {
    const url = new URL(address);
    if (url.pathname === '/api/tasks/30/labels') return [{ id: 8, project_id: 8, name: 'Release', color: '47CC8A' }];
    if (url.pathname === '/api/tasks/31/labels') return [];
    if (url.pathname === '/api/tasks/31/comments') throw Object.assign(new Error('Forbidden'), { status: 403 });
    if (url.pathname === '/api/projects/8') return project;
    if (url.searchParams.get('page') !== '1') return [];
    if (url.pathname === '/api/projects/8/sections') return [section];
    if (url.pathname === '/api/tasks/30/comments') {
      return [{ id: 9, task_id: 30, text: '**Reviewed**', created_at: '2028-04-04T10:00:00Z' }];
    }
    assert.equal(url.pathname, '/api/projects/8/tasks');
    const status = url.searchParams.get('status');
    return status === 'open' ? [open] : status === 'completed' ? [completed] : [];
  };
  const raw = await fetch(credentials, '8', request, ['comments', 'labels']);
  const { tasks, warnings } = parseMeisterTaskApi(raw);
  assert.deepEqual(selectedIssueLabelNames(tasks[0], 'meistertaskapi'), ['Release']);
  const { planImportedLabels } = await import('../models/lib/importedTaskPlan.js');
  assert.deepEqual(planImportedLabels(tasks), [{ name: 'Release', color: '#47cc8a' }]);
  assert.deepEqual(selectedIssueLabelNames(tasks[1], 'meistertaskapi'), []);
  assert.equal(tasks[1].comments, undefined);
  assert.equal(warnings.length, 1);
  assert.deepEqual(tasks[0].comments, [{
    externalId: 'meistertask:9', text: '**Reviewed**', date: '2028-04-04T10:00:00.000Z',
  }]);
  const plan = planIssueComments(tasks[0], [{ _id: 'Existing', syncCommentId: 'meistertask:9', text: 'Old' }], 'meistertaskapi');
  assert.equal(plan.insertComments.length, 0);
  assert.equal(plan.updateComments[0].text, '**Reviewed**');
});

test('MeisterTask uses project member names for assignments and comments without copying email', async () => {
  const { fetch } = await import('../models/lib/apiImport/meistertaskapi.js');
  const { parseMeisterTaskApi } = await import('../models/lib/meisterTaskApiFormat.js');
  const raw = await fetch(credentials, '8', async address => {
    const url = new URL(address);
    if (url.pathname === '/api/projects/8/persons') {
      return [
        { id: 7, firstname: 'Casey', lastname: 'Smith', email: 'private@example.test' },
        { id: 9, firstname: 'Casey', lastname: 'Smith', email: 'private2@example.test' },
        { id: 10, firstname: 'Unrelated' },
      ];
    }
    if (url.pathname === '/api/projects/8') return project;
    if (url.searchParams.get('page') !== '1') return [];
    if (url.pathname === '/api/projects/8/sections') return [section];
    if (url.pathname === '/api/tasks/30/comments') return [{ id: 42, task_id: 30, person_id: 9, text: 'Ready.' }];
    return url.searchParams.get('status') === 'open' ? [{ ...open, assigned_to_id: 7 }] : [];
  }, ['people', 'comments']);
  assert.doesNotMatch(JSON.stringify(raw), /private|Unrelated/);
  const [task] = parseMeisterTaskApi(raw).tasks;
  assert.equal(task.owner_username, 'Casey Smith (MeisterTask #7)');
  assert.equal(task.comments[0].author, 'Casey Smith (MeisterTask #9)');
  assert.equal(task.comments[0].authorName, 'Casey Smith');
});

test('MeisterTask Sync keeps existing attribution during an author lookup outage', async () => {
  const { parseMeisterTaskApi } = await import('../models/lib/meisterTaskApiFormat.js');
  const { planIssueComments } = require('../models/lib/listSyncIssueDetails');
  const source = { project, sections: [section], tasks: [{ ...open, comments: [
    { id: 9, person_id: 7, text: 'Updated notes.' },
    { id: 10, person_id: 7, text: 'New comment.' },
  ] }] };
  const existing = [{ _id: 'Existing', syncCommentId: 'meistertask:9', text: 'Casey: Original notes.' }];
  const [unavailable] = parseMeisterTaskApi(source).tasks;
  const partial = planIssueComments(unavailable, existing, 'meistertaskapi');
  assert.deepEqual(partial.updateComments, []);
  assert.deepEqual(partial.removeComments, []);
  assert.equal(partial.insertComments[0].text, 'New comment.');
  const [available] = parseMeisterTaskApi({ ...source, people: [{ id: 7, name: 'Casey' }] }).tasks;
  const complete = planIssueComments(available, existing, 'meistertaskapi');
  assert.deepEqual(complete.updateComments, [{ _id: 'Existing', text: 'Casey: Updated notes.' }]);
});

test('MeisterTask imports finished intervals as entries on their local calendar day', async () => {
  const { fetch } = await import('../models/lib/apiImport/meistertaskapi.js');
  const { parseMeisterTaskApi } = await import('../models/lib/meisterTaskApiFormat.js');
  const { jiraTimeEntries } = require('../models/lib/jiraTimeEntries');
  const raw = await fetch(credentials, '8', async address => {
    const url = new URL(address);
    if (url.pathname === '/api/projects/8/work_intervals') {
      assert.equal(url.searchParams.get('finished'), 'true');
      const interval = { id: 8, task_id: 30, project_id: 8, person_id: 7,
        started_at: '2028-04-04T23:30:00-03:00', finished_at: '2028-04-05T00:00:00-03:00' };
      return [interval, { ...interval, id: 9, task_id: 99 }, { ...interval, id: 10, finished_at: null }];
    }
    if (url.pathname === '/api/projects/8/persons') return [{ id: 7, firstname: 'Casey' }];
    if (url.pathname === '/api/projects/8') return project;
    if (url.searchParams.get('page') !== '1') return [];
    if (url.pathname === '/api/projects/8/sections') return [section];
    return url.searchParams.get('status') === 'open' ? [open] : [];
  }, ['dates', 'people']);
  const [task] = parseMeisterTaskApi(raw).tasks;
  assert.equal(task.spentTime, 0.5);
  assert.deepEqual(jiraTimeEntries(task.worklogs, { Casey: 'user' }, task.spentTime),
    [{ date: '2028-04-04', hours: 0.5, source: 'manual', userId: 'user' }]);
  assert.equal(parseMeisterTaskApi(raw, ['description']).tasks[0].worklogs, undefined);
  assert.equal(parseMeisterTaskApi(raw, ['dates']).tasks[0].worklogs[0].author, undefined);
});

test('MeisterTask member Sync matches verified email and retains assignments when addresses are unavailable', async () => {
  const { fetch, fetchForSync } = await import('../models/lib/apiImport/meistertaskapi.js');
  const { planSyncMembers } = require('../models/lib/notionSyncMembers');
  const read = exposeEmail => async address => {
    const url = new URL(address);
    if (url.pathname === '/api/projects/8/persons') {
      return [{ id: 7, firstname: 'Casey', email: exposeEmail ? 'CASEY@example.test' : 'c***@example.test' }];
    }
    if (url.pathname === '/api/projects/8') return project;
    if (url.searchParams.get('page') !== '1') return [];
    if (url.pathname === '/api/projects/8/sections') return [section];
    return url.searchParams.get('status') === 'open' ? [
      { ...open, assigned_to_id: 7 }, { ...open, id: 31, assigned_to_id: 0 }, { ...open, id: 32 },
    ] : [];
  };
  const imported = await fetch(credentials, '8', read(true), ['people', 'meistertaskPeople']);
  assert.equal(imported.memberSnapshots, undefined);
  assert.doesNotMatch(JSON.stringify(imported), /example\.test/);
  const known = (await fetchForSync(credentials, '8', read(true), ['meistertaskPeople'])).memberSnapshots;
  const redacted = (await fetchForSync(credentials, '8', read(false), ['meistertaskPeople'])).memberSnapshots;
  assert.deepEqual(known.get('30'), { complete: true, emails: ['casey@example.test'] });
  assert.deepEqual(redacted.get('30'), { complete: false, emails: [] });
  assert.deepEqual(known.get('31'), { complete: true, emails: [] });
  assert.equal(known.get('32'), undefined);
  const membersByEmail = new Map([['casey@example.test', new Set(['matched'])]]);
  const ownership = 'meistertaskSyncedMemberIds';
  const card = { members: ['local', 'owned'], [ownership]: ['owned'] };
  assert.deepEqual(planSyncMembers(card, known.get('30'), membersByEmail, ownership), {
    members: ['local', 'matched'], [ownership]: ['matched'],
  });
  assert.equal(planSyncMembers(card, redacted.get('30'), membersByEmail, ownership), null);
  assert.deepEqual(planSyncMembers(card, known.get('31'), membersByEmail, ownership), {
    members: ['local'], [ownership]: [],
  });
});

test('MeisterTask writes only confirmed local changes to the task in its source project', async () => {
  const { updateTask } = await import('../models/lib/apiImport/meistertaskapi.js');
  const previous = { ...open, updated_at: '2028-04-04T10:00:00Z' };
  const writes = [];
  const request = async (url, options) => {
    assert.equal(url, 'https://www.meistertask.com/api/tasks/30');
    if (options.method === 'GET') return previous;
    assert.equal(options.method, 'PUT');
    writes.push(options.body);
    return { ...previous, ...options.body, notes: null };
  };
  assert.equal(await updateTask(credentials, '8', previous, request,
    { title: 'Reviewed', description: '', dueComplete: true }, async () => true), true);
  assert.deepEqual(writes, [{ name: 'Reviewed', notes: '', status: 2 }]);
  assert.equal(await updateTask(credentials, '8', previous, request, { dueComplete: false }, async () => false), false);
  assert.equal(writes.length, 1);
  assert.equal(await updateTask(credentials, '8', previous, async (_url, { method }) => {
    assert.equal(method, 'GET');
    return { ...previous, updated_at: '2028-04-04T10:05:00Z' };
  }, { title: 'Conflict' }, async () => true), false);
  assert.equal(await updateTask(credentials, '8', previous, async (_url, { method }) => {
    assert.equal(method, 'GET');
    return { ...previous, project_id: 9 };
  }, { title: 'Wrong project' }, async () => true), false);
  await assert.rejects(() => updateTask(credentials, '8', previous, async () => previous,
    { dueComplete: true }, async () => true), /did not confirm/);
});

test('MeisterTask imports confirmed hosted attachment links without recording signed external URLs in notes', async () => {
  const { fetch, fetchForSync } = await import('../models/lib/apiImport/meistertaskapi.js');
  const { parseMeisterTaskApi } = await import('../models/lib/meisterTaskApiFormat.js');
  const link = 'https://meistertask.com/attachments/9/download?s=original';
  let attachmentRequests = 0;
  const request = async address => {
    const url = new URL(address);
    if (url.pathname === '/api/projects/8') return project;
    if (url.pathname === '/api/tasks/30/attachments') {
      attachmentRequests += 1;
      return [
        { id: 9, task_id: 30, source: 3, url: link.replace('https:', 'http:') },
        { id: 10, task_id: 30, source: 3, url: 'https://meistertask.com/attachments/10/download?token=secret' },
        { id: 11, task_id: 30, source: 6, url: 'https://other.invalid/private?token=secret' },
      ];
    }
    if (url.searchParams.get('page') !== '1') return [];
    if (url.pathname === '/api/projects/8/sections') return [section];
    return url.searchParams.get('status') === 'open' ? [open] : [];
  };
  const raw = await fetch(credentials, '8', request, ['description', 'attachments']);
  assert.doesNotMatch(JSON.stringify(raw), /other.invalid|secret/);
  const parsed = parseMeisterTaskApi(raw);
  assert.equal(parsed.tasks[0].description, 'Review the draft.\n\n' + link);
  assert.equal(parsed.warnings.length, 1);
  assert.equal(parseMeisterTaskApi(raw, ['description']).tasks[0].description, 'Review the draft.');
  const { scopedExternalDocument } = await import('../models/lib/scopedExternalImport.js');
  const scope = { scopedApiSource: 'meistertaskapi', scopedApiDocument: raw };
  assert.equal(scopedExternalDocument(scope, { importFields: ['description'] }).cards[0].description, 'Review the draft.');
  assert.equal(scopedExternalDocument(scope, { importFields: ['description', 'attachments'] }).cards[0].description,
    'Review the draft.\n\n' + link);
  const sync = await fetchForSync(credentials, '8', request, ['description']);
  assert.equal(parseMeisterTaskApi(sync).tasks[0].description, 'Review the draft.');
  assert.equal(attachmentRequests, 1);
});

test('MeisterTask section lookup and Sync use section IDs and preserve project Sync', async () => {
  const { fetchForSync, listSyncMeisterTaskSections, updateTask } = await import('../models/lib/apiImport/meistertaskapi.js');
  const { parseMeisterTaskApi } = await import('../models/lib/meisterTaskApiFormat.js');
  const secondSection = { ...section, id: 21 };
  const moved = { ...open, id: 35, section_id: 21 };
  let children = [];
  const request = async address => {
    const url = new URL(address);
    if (url.pathname === '/api/projects/8') return project;
    if (url.pathname === '/api/tasks/30/subtasks') return children;
    if (url.searchParams.get('page') !== '1') return [];
    if (url.pathname === '/api/projects/8/sections') return [section, secondSection];
    assert.equal(url.pathname, '/api/projects/8/tasks');
    return url.searchParams.get('status') === 'open' ? [open, moved] : [];
  };
  assert.deepEqual(await listSyncMeisterTaskSections(credentials, '8', request),
    [{ id: '8/20', name: 'Review (20)' }, { id: '8/21', name: 'Review (21)' }]);
  assert.deepEqual((await fetchForSync(credentials, '8/20', request)).tasks.map(task => task.id), [30]);
  assert.deepEqual((await fetchForSync(credentials, '8/21', request)).tasks.map(task => task.id), [35]);
  children = [
    { ...moved, section_id: undefined },
    { ...moved, id: 36, project_id: 9, section_id: 20 },
    { ...moved, id: 37, section_id: undefined },
  ];
  const scoped = await fetchForSync(credentials, '8/20', request, ['subtasks']);
  assert.deepEqual(scoped.tasks.map(task => task.id), [30]);
  assert.equal(Object.hasOwn(scoped.tasks[0], 'parentId'), false);
  children = [{ ...moved, section_id: 20 }];
  await assert.rejects(() => fetchForSync(credentials, '8/20', request, ['subtasks']), /inconsistent subtask sections/);
  const whole = await fetchForSync(credentials, '8', request);
  const parsed = parseMeisterTaskApi(whole);
  assert.deepEqual(parsed.tasks.map(task => [task.externalId, task.column_name]),
    [['30', 'Review (20)'], ['35', 'Review (21)']]);
  await assert.rejects(() => fetchForSync(credentials, '8/22', request), /did not confirm the section/);
  await assert.rejects(() => fetchForSync(credentials, '8/9007199254740992', request), /Choose/);
  const changed = await updateTask(credentials, '8', open, async (address, options) => {
    assert.equal(options.method, 'GET');
    return { ...open, section_id: 21 };
  }, { title: 'Updated title' }, () => true);
  assert.equal(changed, false);
});

test('MeisterTask import suggests only unambiguous project and section mappings', async () => {
  const { parseMeisterTaskApi } = await import('../models/lib/meisterTaskApiFormat.js');
  const { plannedApiImportSource } = require('../models/lib/listSyncSourceIdentity');
  const plan = key => plannedApiImportSource('meistertaskapi', undefined, key);
  assert.deepEqual(plan('8'), { type: 'meistertaskapi', url: 'https://www.meistertask.com', projectKey: '8' });
  for (const key of ['8/20', '0', '9007199254740992', 8]) assert.equal(plan(key), undefined);
  const sections = [section, { ...section, id: 21 }];
  const parse = tasks => parseMeisterTaskApi({ project, sections, tasks });
  assert.deepEqual(parse([open]).importStatusIds, { 'Review (20)': '20', 'Review (21)': '21' });
  const unconfirmed = { ...completed, section_id: 99, section_name: 'Review (20)' };
  assert.deepEqual(parse([open, unconfirmed]).importStatusIds, { 'Review (21)': '21' });
});

test('MeisterTask live comparison reads both same-name sections and detects a changed subtask', async () => {
  const { default: run } = await import('../releases/live-tests/meistertaskapi-import.mjs');
  const env = { WEKAN_LIVE_MEISTERTASK_TOKEN: 'fixture', WEKAN_LIVE_MEISTERTASK_PROJECT: '8' };
  const nested = { ...open, id: 32, section_id: 21, name: 'Sign off' };
  let changed = false;
  let scans = 0;
  const request = async (address, options) => {
    const url = new URL(address);
    assert.equal(url.origin, 'https://www.meistertask.com');
    assert.equal(options.method, 'GET');
    assert.equal(options.headers.Authorization, 'Bearer fixture');
    if (Number(url.searchParams.get('page')) > 1) return [];
    switch (url.pathname) {
      case '/api/projects': return [project, { id: 9, name: 'Another project' }];
      case '/api/projects/8': return project;
      case '/api/projects/8/sections': return [section, { ...section, id: 21 }];
      case '/api/projects/8/tasks':
        if (url.searchParams.get('status') === 'completed') return [completed];
        if (url.searchParams.get('status') !== 'open') return [];
        scans++;
        return [open, changed && scans === 3 ? { ...nested, name: 'Edited' } : nested];
      case '/api/tasks/30/subtasks': return [completed];
      case '/api/tasks/31/subtasks': return [nested];
      case '/api/tasks/32/subtasks': return [];
      case '/api/tasks/30/labels': return [{ id: 5, project_id: 8, name: 'Review' }];
      case '/api/tasks/30/comments': return [{ id: 6, task_id: 30, text: 'Ready' }];
      case '/api/projects/8/work_intervals': return [{ id: 7, task_id: 30, project_id: 8,
        started_at: '2027-01-03T11:00:00Z', finished_at: '2027-01-03T12:00:00Z' }];
      default:
        assert.match(url.pathname, /^\/api\/tasks\/3[12]\/(labels|comments)$/);
        return [];
    }
  };
  const log = line => assert.doesNotMatch(line, /fixture|Sign off/);
  assert.equal(await run({ env: {}, request, log }), 'skipped');
  assert.equal(await run({ env, request, log }), 'passed');
  assert.equal(scans, 3);
  scans = 0;
  changed = true;
  await assert.rejects(run({ env, request, log }), /differs from the project import/);
});
