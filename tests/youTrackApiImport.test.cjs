'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');

test('the board schema accepts the Sync source recorded by a YouTrack API import', async () => {
  const { readFileSync } = require('node:fs');
  const { join } = require('node:path');
  const { plannedApiImportSource } = require('../models/lib/listSyncSourceIdentity.js');
  const { plannedBoardFields } = await import('../models/lib/importPipeline.js');
  const importSyncSource = plannedApiImportSource('youtrackapi', 'https://issues.example.test/api', '0-6');
  const board = plannedBoardFields({ importRun: { boardId: 'board', runId: 'run' }, importSyncSource });
  assert.deepEqual(board.importSyncSource, { type: 'youtrackapi', url: 'https://issues.example.test', projectKey: '0-6' });
  const schema = readFileSync(join(__dirname, '../models/boards.js'), 'utf8');
  const allowed = schema.match(/'importSyncSource\.type':\s*\{[^}]*allowedValues:\s*\[([^\]]+)\]/);
  assert.ok(allowed, 'board import Sync source schema declares allowed providers');
  assert.ok(allowed[1].match(/'[^']+'/g).includes(`'${board.importSyncSource.type}'`));
});

test('YouTrack discovers projects, reads capped pages and preserves stable issue IDs', async () => {
  const { list, fetch, parseYouTrackApi } = await import('../models/lib/apiImport/youtrackapi.js');
  const { planListSyncReconcile } = await import('../models/lib/listSyncReconcile.js');
  const { selectedIssueLabelNames } = require('../models/lib/listSyncIssueDetails.js');
  const credentials = { url: 'https://issues.example.test/youtrack/api', token: 'fixture' };
  const project = { id: '0-6', name: 'Example', shortName: 'EX' };
  const first = { id: '2-7', idReadable: 'EX-1', summary: 'Initial title', commentsCount: 0, description: 'First issue', resolved: 1773000000000,
    tags: [{ name: 'Build' }], customFields: [{ $type: 'StateIssueCustomField', value: { name: 'Open' } }] };
  const second = { id: '2-8', idReadable: 'EX-2', summary: 'Second issue', commentsCount: 0, description: null, tags: [] };
  let records = [first, second];
  const request = async (target, options) => {
    const url = new URL(target);
    assert.equal(url.origin, 'https://issues.example.test');
    assert.equal(options.method, 'GET');
    assert.equal(options.headers.Authorization, 'Bearer fixture');
    const skip = Number(url.searchParams.get('$skip'));
    if (url.pathname === '/youtrack/api/admin/projects') return skip ? [] : [project];
    if (url.pathname === '/youtrack/api/admin/projects/0-6') return project;
    assert.equal(url.pathname, '/youtrack/api/admin/projects/0-6/issues');
    return records.slice(skip, skip + 1);
  };
  assert.deepEqual(await list(credentials, request), [{ id: '0-6', name: 'Example' }]);
  const imported = parseYouTrackApi(await fetch(credentials, '0-6', request));
  assert.deepEqual(imported.tasks.map(task => [task.externalId, task.column_name]), [['2-7', 'Open'], ['2-8', 'Issues']]);
  assert.deepEqual(selectedIssueLabelNames(imported.tasks[0], 'youtrackapi'), ['Build']);
  assert.deepEqual(selectedIssueLabelNames(imported.tasks[1], 'youtrackapi'), []);
  const { planImportedTask } = await import('../models/lib/importedTaskPlan.js');
  assert.equal(planImportedTask(imported.tasks[0], { source: 'youtrackapi' }).card.dueComplete, true);
  assert.equal(imported.tasks[1].dueComplete, undefined);
  records = [{ ...first, idReadable: 'NEW-900', summary: 'Renamed', resolved: null }, second];
  const updated = parseYouTrackApi(await fetch(credentials, '0-6', request));
  const plan = planListSyncReconcile({ externalTasks: updated.tasks,
    existingCards: imported.tasks.map(task => ({ ...task, _id: task.ref, syncExternalId: task.externalId })) });
  assert.deepEqual(plan.toCreate, []);
  assert.deepEqual(plan.toUpdate, [{ cardId: '2-7', changes: { title: 'Renamed', dueComplete: false } }]);
  records = [first, first];
  await assert.rejects(fetch(credentials, '0-6', request), /repeated YouTrack record/);
  await assert.rejects(fetch(credentials, '../outside', request), /project by its database ID/);
});

test('YouTrack imports unrestricted discussion and updates it by comment ID', async () => {
  const { fetch, fetchForSync, parseYouTrackApi } = await import('../models/lib/apiImport/youtrackapi.js');
  const { planImportedTask } = await import('../models/lib/importedTaskPlan.js');
  const { planIssueComments } = require('../models/lib/listSyncIssueDetails.js');
  const { listSyncFields } = require('../models/lib/apiSyncSources.js');
  const credentials = { url: 'https://issues.example.test', token: 'fixture' };
  const visible = { id: '4-3', text: 'Original', deleted: false, created: 1773000000000,
    author: { name: 'Jane Doe', login: 'jane' }, visibility: { $type: 'UnlimitedVisibility' } };
  let comments = [visible, { ...visible, id: '4-4', visibility: { $type: 'LimitedVisibility' } },
    { ...visible, id: '4-5', deleted: true }, { ...visible, id: '4-6', visibility: null }];
  const commentOffsets = [];
  const request = async target => {
    const url = new URL(target);
    if (url.pathname === '/api/admin/projects/0-6') return { id: '0-6', name: 'Example' };
    const skip = Number(url.searchParams.get('$skip'));
    if (url.pathname === '/api/admin/projects/0-6/issues') {
      return skip ? [] : [{ id: '2-7', summary: 'Issue', commentsCount: comments.length }];
    }
    assert.equal(url.pathname, '/api/issues/2-7/comments');
    assert.match(url.searchParams.get('fields'), /visibility\(\$type\)/);
    commentOffsets.push(skip);
    return comments.slice(skip, skip + 1);
  };

  assert.ok(listSyncFields('youtrackapi').includes('comments'));
  assert.equal(parseYouTrackApi(await fetchForSync(credentials, '0-6', request, ['title'])).tasks[0].comments, undefined);
  assert.deepEqual(commentOffsets, []);
  const { plannedApiImportSource, syncSourceKey } = require('../models/lib/listSyncSourceIdentity.js');
  const { importedSyncCard } = require('../models/lib/importSyncMappings.js');
  const doc = await fetch(credentials, '0-6', request);
  assert.deepEqual(doc.issues[0].comments, [visible]);
  const [task] = parseYouTrackApi(doc).tasks;
  const source = plannedApiImportSource('youtrackapi', credentials.url + '/api', doc.project.id);
  const mappedCard = importedSyncCard(source, task.externalId);
  assert.equal(mappedCard.syncExternalId, '2-7');
  assert.equal(mappedCard.syncSourceKey, syncSourceKey({ type: 'youtrackapi', url: credentials.url, projectKey: '0-6' }));
  assert.deepEqual(commentOffsets, [0, 1, 2, 3, 4]);
  const [imported] = planImportedTask(task, { source: 'youtrackapi' }).comments;
  assert.equal(imported.text, 'Jane Doe: Original');
  assert.equal(imported.createdAt.getTime(), visible.created);
  assert.equal(imported.syncCommentId, 'youtrack:4-3');
  assert.equal(task.comments.length, 1);

  comments = [{ ...visible, text: 'Edited' }];
  const [updated] = parseYouTrackApi(await fetchForSync(credentials, '0-6', request, ['comments'])).tasks;
  const local = [{ ...imported, _id: 'imported' }, { _id: 'local', text: 'Local note' },
    { _id: 'missing', syncCommentId: 'youtrack:4-9', text: 'Previously available' }];
  assert.deepEqual(planIssueComments(updated, local, 'youtrackapi'), {
    insertComments: [], updateComments: [{ _id: 'imported', text: 'Jane Doe: Edited' }], removeComments: [],
  });
  assert.equal(planIssueComments(updated).insertComments[0].syncCommentId, 'youtrack:4-3');
  comments = [visible, visible];
  await assert.rejects(fetchForSync(credentials, '0-6', request, ['comments']), /repeated YouTrack record/);
});

test('YouTrack live checker requires a second issue page and a restricted view', async () => {
  const { default: run } = await import('../releases/live-tests/youtrackapi-import.mjs');
  const log = () => {};
  const env = {
    WEKAN_LIVE_YOUTRACK_URL: 'https://issues.example.test',
    WEKAN_LIVE_YOUTRACK_PROJECT: '0-6',
    WEKAN_LIVE_YOUTRACK_TOKEN: 'full',
    WEKAN_LIVE_YOUTRACK_LIMITED_TOKEN: 'limited',
  };
  const project = { id: '0-6', name: 'Example' };
  const state = (fieldId, name, value) => ({ $type: 'StateIssueCustomField', name, value,
    projectCustomField: { id: fieldId } });
  const issues = [
    { id: '2-7', summary: 'Resolved issue', resolved: 1773000000000, tags: [{ name: 'Tag' }], commentsCount: 1,
      customFields: [state('92-1', 'Workflow', { id: '4-1', name: 'Ready' }), state('92-2', 'QA', null)] },
    { id: '2-8', summary: 'Unresolved issue', resolved: null, commentsCount: 0,
      customFields: [state('92-2', 'QA', { id: '4-2', name: 'Ready' })] },
  ];
  let limitedView = true;
  let pageSize = 1;
  const readRequest = async (target, options) => {
    const url = new URL(target);
    const skip = Number(url.searchParams.get('$skip'));
    assert.equal(options.method, 'GET');
    if (url.pathname === '/api/admin/projects') return skip ? [] : [project];
    if (url.pathname === '/api/admin/projects/0-6') return project;
    if (url.pathname === '/api/admin/projects/0-6/issues') {
      const visible = limitedView && options.headers.Authorization === 'Bearer limited' ? issues.slice(0, 1) : issues;
      return visible.slice(skip, skip + pageSize).map(issue => ({ ...issue }));
    }
    assert.equal(url.pathname, '/api/issues/2-7/comments');
    return skip ? [] : [{ id: '4-3', text: 'Comment', deleted: false, visibility: { $type: 'UnlimitedVisibility' } }];
  };
  assert.equal(await run({ log, readRequest, env: {} }), 'skipped');
  assert.equal(await run({ log, readRequest, env }), 'passed');
  const previous = issues[1].customFields[0].value.name;
  issues[1].customFields[0].value.name = 'Waiting';
  await assert.rejects(run({ log, readRequest, env }), /same state name/);
  issues[1].customFields[0].value.name = previous;
  limitedView = false;
  await assert.rejects(run({ log, readRequest, env }), /limited token/);
  pageSize = 2;
  await assert.rejects(run({ log, readRequest, env }), /two nonempty API pages/);
});

test('YouTrack workflow targets distinguish state IDs, field IDs and explicit empty values', async () => {
  const { fetchForSync, listSyncYouTrackStates, parseYouTrackApi } = await import('../models/lib/apiImport/youtrackapi.js');
  const { normalizeSyncSource, syncSourceKey } = require('../models/lib/listSyncSourceIdentity.js');
  const credentials = { url: 'https://issues.example.test', token: 'fixture' };
  const state = (fieldId, name, value) => ({ $type: 'StateIssueCustomField', name, value,
    projectCustomField: { id: fieldId } });
  const a = { id: '4-1', name: 'Ready' };
  const b = { id: '4-2', name: 'Ready' };
  const issue = (id, field) => ({ id, summary: id, commentsCount: 0, customFields: [field] });
  const issues = [
    issue('2-1', state('92-1', 'Workflow', a)),
    issue('2-2', state('92-1', 'Workflow', b)),
    issue('2-3', state('92-2', 'QA', a)),
    issue('2-4', state('92-1', 'Workflow', null)),
    issue('2-5', state('92-1', 'Workflow', undefined)),
  ];
  const parse = rows => parseYouTrackApi({ project: { id: '0-6', name: 'Test' }, issues: rows });
  const imported = parse(issues);
  assert.equal(new Set(imported.tasks.slice(0, 3).map(task => task.column_name)).size, 3);
  assert.deepEqual(imported.tasks.map(task => imported.importStatusIds[task.column_name]),
    ['92-1/4-1', '92-1/4-2', '92-2/4-1', '92-1/~', undefined]);
  const ambiguous = issue('2-6', state('92-1', 'Workflow', a));
  ambiguous.customFields.push(state('92-2', 'QA', null));
  assert.deepEqual(parse([ambiguous, issues[0]]).importStatusIds, {});
  const request = async (target, options) => {
    const url = new URL(target);
    assert.equal(options.method, 'GET');
    if (url.pathname === '/api/admin/projects/0-6') return { id: '0-6', name: 'Test' };
    assert.equal(url.pathname, '/api/admin/projects/0-6/issues');
    const skip = Number(url.searchParams.get('$skip'));
    return issues.slice(skip, skip + 2).map(row => ({ ...row }));
  };
  assert.deepEqual(await listSyncYouTrackStates(credentials, '0-6', request), [
    { id: '0-6/92-1/4-1', name: 'Workflow · Ready (92-1/4-1)' },
    { id: '0-6/92-1/4-2', name: 'Workflow · Ready (92-1/4-2)' },
    { id: '0-6/92-2/4-1', name: 'QA · Ready' },
    { id: '0-6/92-1/~', name: 'Workflow · ∅' },
  ]);
  a.name = 'Renamed';
  for (const [target, selected] of [['92-1/4-1', '2-1'], ['92-1/4-2', '2-2'], ['92-2/4-1', '2-3'], ['92-1/~', '2-4']]) {
    const { issues: matched } = await fetchForSync(credentials, '0-6/' + target, request, ['title']);
    assert.deepEqual(matched.map(row => row.id), [selected]);
  }
  const project = { type: 'youtrackapi', url: credentials.url + '/api', projectKey: '0-6' };
  const mapped = { ...project, projectKey: '0-6/92-1/4-1' };
  assert.equal(normalizeSyncSource(mapped).projectKey, mapped.projectKey);
  assert.equal(syncSourceKey(mapped), syncSourceKey(project));
  assert.notEqual(syncSourceKey({ ...mapped, projectKey: '0-7/92-1/4-1' }), syncSourceKey(project));
  await assert.rejects(fetchForSync(credentials, '0-6/92-1/../4-1', request), /workflow state/);
  issues[0].customFields.push(state('92-1', 'Workflow', b));
  await assert.rejects(fetchForSync(credentials, '0-6/92-1/4-1', request), /repeated workflow field/);
  await assert.rejects(fetchForSync(credentials, '0-6/92-1/4-2', request), /repeated workflow field/);
  assert.deepEqual((await fetchForSync(credentials, '0-6/92-2/4-1', request)).issues.map(row => row.id), ['2-3']);
});
