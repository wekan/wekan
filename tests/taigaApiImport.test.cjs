'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

const credentials = { url: 'https://taiga.example.test/api/v1', token: 'test-token' };
const project = { id: 25, name: 'Pumps', transfer_token: 'remote-secret',
  us_statuses: [{ id: 3, name: 'In progress', order: 2 }],
  swimlanes: [{ id: 4, name: 'Field', order: 1 }] };

test('lists Taiga projects belonging to the signed-in user', async () => {
  const { list } = await import('../models/lib/apiImport/taiga.js');
  const paths = [];
  const items = await list(credentials, async (url, { method, headers }) => {
    assert.equal(method, 'GET');
    assert.equal(headers.Authorization, 'Bearer test-token');
    assert.equal(headers['x-disable-pagination'], 'True');
    const path = url.slice(credentials.url.length);
    paths.push(path);
    return path === '/users/me' ? { id: 4 } : [project, { id: 'bad', name: 'Ignored' }];
  });
  assert.deepEqual(paths, ['/users/me', '/projects?member=4']);
  assert.deepEqual(items, [{ id: '25', name: 'Pumps' }]);
});

test('maps Taiga REST work items to the existing parser and preserves story references', async () => {
  const { fetch } = await import('../models/lib/apiImport/taiga.js');
  const { parseTaiga } = await import('../models/lib/taigaFormat.js');
  const story = { id: 99, project: 25, ref: 61, subject: 'Pump', status: 3, swimlane: 4 };
  const doc = await fetch(credentials, '25', async url => {
    const path = url.slice(credentials.url.length);
    if (path === '/projects/25') return project;
    if (path === '/userstories?project=25') return [story];
    if (path === '/history/userstory/99') return [
      { id: '00aa1234-1234-1234-1234-123456789abc', comment: 'Seal checked', user: { username: 'ann', name: 'Ann' }, created_at: '2026-11-30T12:00:00Z' },
      { comment: 'Deleted comment', delete_comment_date: '2026-11-30T13:00:00Z' },
      { comment: 'Hidden comment', is_hidden: true },
      { comment: '' },
    ];
    if (path === '/history/task/104') return [];
    if (path === '/userstories/attachments?project=25&object_id=99') return [
      { id: 8, project: 25, object_id: 99, name: 'pump.txt', url: 'https://taiga.example.test/media?token=remote-secret',
        sha1: 'a'.repeat(40), modified_date: '2026-11-30T12:00:00Z' },
    ];
    if (path === '/tasks/attachments?project=25&object_id=104') return [];
    if (path === '/userstories/99') return { ...story, description: 'First inspection', responsible_token: 'remote-secret' };
    if (path === '/tasks?project=25') return [
      { id: 104, project: 25, ref: 62, subject: 'Check seal', user_story: 99, description: '' },
    ];
    if (path === '/issues?project=25' || path === '/epics?project=25') return [];
    assert.fail(path);
  });
  assert.doesNotMatch(JSON.stringify(doc), /remote-secret/);
  const parsed = parseTaiga(doc);
  assert.equal(parsed.tasks[0].ref, 'us-61');
  assert.equal(parsed.tasks[0].description, 'First inspection');
  assert.equal(parsed.tasks[0].swimlane_name, 'Field');
  assert.deepEqual(parsed.tasks[0].attachments, [{ path: 'userstories/attachments/8', name: 'pump.txt',
    sha1: 'a'.repeat(40), modified: '2026-11-30T12:00:00Z' }]);
  assert.equal(parsed.tasks[0].comments.length, 1);
  assert.deepEqual(parsed.tasks[0].comments[0], {
    text: 'Seal checked', author: 'ann', authorName: 'Ann', date: '2026-11-30T12:00:00.000Z',
    externalId: 'taiga:00aa1234-1234-1234-1234-123456789abc',
  });
  assert.equal(parsed.tasks[1].parent_ref, 'us-61');
});

test('refuses other-project rows and invalid IDs before reading item details', async () => {
  const { fetch } = await import('../models/lib/apiImport/taiga.js');
  await assert.rejects(fetch(credentials, '../25', () => assert.fail('Unexpected request')), /Choose a Taiga project/);
  await assert.rejects(fetch(credentials, '25', async url => {
    const path = url.slice(credentials.url.length);
    if (path === '/projects/25') return project;
    if (path === '/userstories?project=25') return [{ id: 90, project: 26, ref: 7 }];
    assert.match(path, /^\/(tasks|issues|epics)\?project=25$/);
    return [];
  }), /Invalid or oversized Taiga work item list/);
});

test('Taiga Sync requests comment history only when selected and refuses incomplete history', async () => {
  const { fetchForSync } = await import('../models/lib/apiImport/taiga.js');
  const request = async url => {
    const path = url.slice(credentials.url.length);
    if (path === '/projects/25') return project;
    if (path === '/userstories?project=25') return [{ id: 99, project: 25, ref: 61, description: '' }];
    if (path.startsWith('/history/')) return { results: [] };
    return [];
  };
  const doc = await fetchForSync(credentials, '25', request, ['title']);
  assert.equal(doc.user_stories[0].history, undefined);
  await assert.rejects(fetchForSync(credentials, '25', request, ['comments']), /Invalid Taiga comment history/);
});

test('Taiga attachment references cannot give the access token to another URL', () => {
  const { attachmentRequest } = require('../models/lib/importAttachmentAuth');
  assert.deepEqual(attachmentRequest('taiga', { path: 'userstories/attachments/8' }, credentials), {
    url: 'https://taiga.example.test/api/v1/userstories/attachments/8',
    headers: { Authorization: 'Bearer test-token' }, maxRedirects: 0, then: 'taiga',
  });
  assert.match(attachmentRequest('taiga', { path: 'https://other.example/file' }, credentials).lost, /invalid/);
});

test('Taiga Sync rejects duplicate attachment IDs before it can apply changes', async () => {
  const { fetchForSync } = await import('../models/lib/apiImport/taiga.js');
  const story = { id: 99, project: 25, ref: 61, description: '' };
  const file = { id: 8, project: 25, object_id: 99, name: 'pump.txt' };
  const request = async url => {
    const path = url.slice(credentials.url.length);
    if (path === '/projects/25') return project;
    if (path === '/userstories?project=25') return [story];
    if (path === '/userstories/attachments?project=25&object_id=99') return [file, { ...file }];
    return [];
  };
  await assert.rejects(fetchForSync(credentials, '25', request, ['attachments']), /Repeated Taiga attachment ID/);
});

test('Taiga resolves assigned users from the selected project and keeps incomplete identities', async () => {
  const { fetchForSync } = await import('../models/lib/apiImport/taiga.js');
  const calls = [];
  const story = { id: 11, ref: 1, project: 25, subject: 'Pump', description: '' };
  let members = [
    { project: 25, user: 20, user_email: 'member@example.test' },
    { project: 25, user: 21, email: 'invitation@example.test' },
  ];
  const request = async address => {
    const path = address.slice(credentials.url.length);
    calls.push(path);
    if (path === '/projects/25') return project;
    if (path === '/memberships?project=25') return members;
    if (path === '/userstories?project=25') return [
      { ...story, assigned_users: [20, 21], assigned_to: 20 },
      { ...story, id: 12, ref: 2, assigned_to: null },
      { ...story, id: 13, ref: 3 },
    ];
    return [];
  };
  await fetchForSync(credentials, '25', request, ['title']);
  assert.ok(!calls.includes('/memberships?project=25'));
  const selected = await fetchForSync(credentials, '25', request, ['taigaPeople']);
  assert.deepEqual(selected.memberSnapshots, new Map([
    ['us-1', { emails: ['member@example.test'], complete: false }],
    ['us-2', { emails: [], complete: true }],
  ]));
  members = [{ project: 26, user: 20, user_email: 'other@example.test' }];
  await assert.rejects(fetchForSync(credentials, '25', request, ['taigaPeople']), /project membership list/);
});

test('Taiga Board Sync maps status IDs separately for each work-item type', async () => {
  const { fetchForSync, listSyncTaigaStatuses } = await import('../models/lib/apiImport/taiga.js');
  const status = { id: 3, name: 'In progress' };
  const fullProject = { ...project, us_statuses: [status], task_statuses: [status],
    issue_statuses: [status], epic_statuses: [status] };
  const resources = ['userstories', 'tasks', 'issues', 'epics'];
  const output = ['user_stories', 'tasks', 'issues', 'epics'];
  const request = async address => {
    const url = new URL(address);
    if (url.pathname.endsWith('/projects/25')) return fullProject;
    const resource = url.pathname.split('/').at(-1);
    const index = resources.indexOf(resource);
    assert.ok(index >= 0, url.pathname);
    assert.equal(url.searchParams.get('project'), '25');
    const item = { id: index + 10, ref: index + 100, project: 25, subject: resource,
      status: 3, description: '' };
    return [item, { ...item, id: item.id + 100, ref: item.ref + 100, status: 4 }];
  };
  assert.deepEqual((await listSyncTaigaStatuses(credentials, '25', request)).map(row => row.id),
    resources.map(resource => '25/' + resource + '/3'));
  for (const [index, resource] of resources.entries()) {
    const doc = await fetchForSync(credentials, '25/' + resource + '/3', request);
    assert.deepEqual(output.map(key => doc[key].length), output.map((_, pos) => Number(pos === index)));
    assert.equal(doc[output[index]][0].ref, index + 100);
  }
  const whole = await fetchForSync(credentials, '25', request);
  assert.deepEqual(output.map(key => whole[key].length), [2, 2, 2, 2]);
  await assert.rejects(() => fetchForSync(credentials, '25/tasks/4', request), /did not confirm the selected status/);
  await assert.rejects(() => fetchForSync(credentials, '25/files/3', request), /Choose a Taiga project/);
});

test('Taiga mapped reads distinguish cleared parents from parents outside the visible result', async () => {
  const { fetchForSync } = await import('../models/lib/apiImport/taiga.js');
  const { parseTaiga } = await import('../models/lib/taigaFormat.js');
  const fullProject = { ...project, task_statuses: [{ id: 5, name: 'Ready' }] };
  const story = { id: 101, ref: 61, project: 25, subject: 'Story', status: 3, description: '',
    epics: [{ id: 102, project: { id: 25 } }] };
  const task = { id: 103, ref: 63, project: 25, subject: 'Task', status: 5, description: '', user_story: story.id };
  const epic = { id: 102, ref: 62, project: 25, subject: 'Epic', status: 7, description: '' };
  let epics = [epic];
  const request = async address => {
    const path = new URL(address).pathname;
    if (path.endsWith('/projects/25')) return fullProject;
    if (path.endsWith('/userstories')) return [story];
    if (path.endsWith('/tasks')) return [task];
    if (path.endsWith('/epics')) return epics;
    assert.ok(path.endsWith('/issues'));
    return [];
  };
  const parentOf = async scope => parseTaiga(await fetchForSync(credentials, scope, request, ['subtasks'])).tasks[0].parent_ref;
  assert.equal(await parentOf('25/userstories/3'), 'epic-62');
  assert.equal(await parentOf('25/tasks/5'), 'us-61');
  epics = [];
  task.user_story = 404;
  assert.equal(await parentOf('25/userstories/3'), undefined);
  assert.equal(await parentOf('25/tasks/5'), undefined);
  story.epics = [];
  task.user_story = null;
  assert.equal(await parentOf('25/userstories/3'), null);
  assert.equal(await parentOf('25/tasks/5'), null);
});
