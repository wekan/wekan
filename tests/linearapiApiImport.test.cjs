'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');

test('Linear reads team pages and rejects partial GraphQL responses', async () => {
  const { list, fetch } = await import('../models/lib/apiImport/linearapi.js');
  const { parseLinearApi } = await import('../models/lib/linearApiFormat.js');
  const id = '12ab0000-1234-1234-1234-123456789abc';
  const credentials = { token: 'linear-fixture' };
  const calls = [];
  const request = async (url, { headers, method, body }) => {
    assert.equal(url, 'https://api.linear.app/graphql');
    assert.equal(headers.Authorization, credentials.token);
    assert.equal(method, 'POST');
    assert.ok(!JSON.stringify(body).includes(credentials.token));
    calls.push(body.variables);
    if (body.query.includes('query Teams')) {
      return { data: { teams: { nodes: [{ id, name: 'Pumps', key: 'PMP' }], pageInfo: { hasNextPage: false } } } };
    }
    assert.equal(body.variables.teamId, id);
    assert.match(body.query, /cycle \{ id .* startsAt endsAt completedAt isActive isPast \}/);
    assert.match(body.query, /projectMilestone \{ id .* status targetDate \}/);
    const issue = body.variables.after === 'more'
      ? { id: 'valve', title: 'Open valve', parent: { id: 'pump' } }
      : { id: 'pump', title: 'Check pump', state: { name: 'Inspection' }, labels: { nodes: [{ name: 'Safety' }] } };
    return { data: { team: { id, name: 'Pumps', issues: {
      nodes: [issue], pageInfo: { hasNextPage: !body.variables.after, endCursor: 'more' },
    } } } };
  };
  assert.deepEqual(await list(credentials, request), [{ id, name: 'Pumps (PMP)' }]);
  const parsed = parseLinearApi(await fetch(credentials, id, request, ['description', 'labels', 'subtasks']));
  assert.deepEqual(calls.slice(1), [{ teamId: id, after: null }, { teamId: id, after: 'more' }]);
  assert.deepEqual(parsed.tasks.map(task => task.externalId), ['pump', 'valve']);
  assert.deepEqual(parsed.tasks[0].tags, ['Safety']);
  assert.equal(parsed.tasks[0].column_name, 'Inspection');
  assert.equal(parsed.tasks[1].parent_ref, 'pump');
  await assert.rejects(fetch(credentials, id, async (...args) => ({
    ...await request(...args), errors: [{ message: 'Private error' }],
  })), /unsuccessful GraphQL response/);
  await assert.rejects(fetch(credentials, 'wrong', request), /Invalid Linear team ID/);
});

test('Linear reads all issue comment pages and preserves replies', async () => {
  const { fetch, fetchForSync } = await import('../models/lib/apiImport/linearapi.js');
  const { parseLinearApi } = await import('../models/lib/linearApiFormat.js');
  const id = '12ab0000-1234-1234-1234-123456789abc';
  const credentials = { token: 'fixture' };
  const requests = [];
  const request = async (_url, { body }) => {
    if (!body.query.includes('query IssueComments')) {
      return { data: { team: { id, name: 'Pumps', issues: {
        nodes: [{ id: 'pump', title: 'Check pump' }], pageInfo: { hasNextPage: false },
      } } } };
    }
    requests.push(body.variables);
    const more = !body.variables.after;
    return { data: { issue: { id: 'pump', comments: {
      nodes: more ? [{ id: 'reply', parentId: 'root', body: 'Thanks' }]
        : [{ id: 'root', body: 'Ready', user: { name: 'Pat' }, createdAt: '2026-11-01T12:00:00Z' }],
      pageInfo: { hasNextPage: more, endCursor: 'older' },
    } } } };
  };
  const parsed = parseLinearApi(await fetch(credentials, id, request, ['comments']), ['comments']);
  assert.deepEqual(parsed.tasks[0].comments, [
    { ref: 'root', text: 'Ready', date: '2026-11-01T12:00:00Z', author: 'Pat' },
    { ref: 'reply', text: 'Thanks', reply_to: 'root', date: undefined, author: undefined },
  ]);
  assert.deepEqual(requests, [{ issueId: 'pump', after: null }, { issueId: 'pump', after: 'older' }]);
  await fetchForSync(credentials, id, request);
  await fetch(credentials, id, request, ['description']);
  assert.equal(requests.length, 2);
});

test('Linear reads attachment pages and separates hosted files from integration links', async () => {
  const { fetch, fetchForSync } = await import('../models/lib/apiImport/linearapi.js');
  const { parseLinearApi } = await import('../models/lib/linearApiFormat.js');
  const id = '12ab0000-1234-1234-1234-123456789abc';
  const url = 'https://uploads.linear.app/team/file/report.txt';
  const linked = 'https://other.example/pull/42';
  const pages = [];
  const request = async (_api, { body }) => {
    if (!body.query.includes('query IssueAttachments')) {
      return { data: { team: { id, name: 'Pumps', issues: {
        nodes: [{ id: 'pump', title: 'Check pump', description: `[Report](${url})` }], pageInfo: { hasNextPage: false },
      } } } };
    }
    pages.push(body.variables.after);
    const more = !body.variables.after;
    return { data: { issue: { id: 'pump', attachments: {
      nodes: more ? [{ id: 'file', title: 'Report.txt', url }] : [{ id: 'pr', title: 'Pull request', url: linked }],
      pageInfo: { hasNextPage: more, endCursor: 'next' },
    } } } };
  };
  const credentials = { token: 'fixture' };
  const parsed = parseLinearApi(await fetch(credentials, id, request, ['attachments']), ['attachments']);
  assert.deepEqual(parsed.tasks[0].attachments, [{ name: 'Report.txt', url }]);
  assert.equal(parsed.tasks[0].description, linked);
  assert.deepEqual(pages, [null, 'next']);
  await fetchForSync(credentials, id, request);
  assert.deepEqual(pages, [null, 'next']);
});

test('Linear reads relation pages and preserves direction without duplicating inverse records', async () => {
  const { fetch, fetchForSync } = await import('../models/lib/apiImport/linearapi.js');
  const { parseLinearApi } = await import('../models/lib/linearApiFormat.js');
  const id = '12ab0000-1234-1234-1234-123456789abc';
  const block = { id: 'block', type: 'blocks', issue: { id: 'pump' }, relatedIssue: { id: 'valve' } };
  const outside = { id: 'outside', type: 'related', issue: { id: 'other-team' }, relatedIssue: { id: 'valve' } };
  const calls = [];
  const request = async (_url, { body }) => {
    if (!body.query.includes('query IssueRelations')) {
      return { data: { team: { id, name: 'Pumps', issues: {
        nodes: [{ id: 'pump', title: 'Check pump' }, { id: 'valve', title: 'Open valve' }],
        pageInfo: { hasNextPage: false },
      } } } };
    }
    const { issueId, after } = body.variables;
    const key = body.query.includes('inverseRelations(') ? 'inverseRelations' : 'relations';
    calls.push([issueId, key, after]);
    const more = issueId === 'valve' && key === 'inverseRelations' && !after;
    const nodes = issueId === 'pump' && key === 'relations' ? [block] : more ? [block] : after ? [outside] : [];
    return { data: { issue: { id: issueId, [key]: {
      nodes, pageInfo: { hasNextPage: more, endCursor: 'next' },
    } } } };
  };
  const credentials = { token: 'fixture' };
  const result = parseLinearApi(await fetch(credentials, id, request, ['dependencies']), ['dependencies']);
  assert.deepEqual(result.tasks[0].dependencies, [{ ref: 'valve', type: 'blocks' }]);
  assert.equal(result.tasks[1].dependencies, undefined);
  assert.equal(result.unsupported.length, 1);
  assert.ok(calls.some(call => call[0] === 'valve' && call[1] === 'inverseRelations' && call[2] === 'next'));
  const count = calls.length;
  await fetchForSync(credentials, id, request);
  assert.equal(calls.length, count);
  const synced = await fetchForSync(credentials, id, request, ['dependencies']);
  assert.equal(calls.length, count * 2);
  assert.deepEqual(parseLinearApi(synced).tasks[0].dependencies, [{ ref: 'valve', type: 'blocks' }]);
});

test('Linear API import preserves issue planning metadata and cancellation', async () => {
  const { parseLinearApi } = await import('../models/lib/linearApiFormat.js');
  const { planImportedCustomFields } = await import('../models/lib/importedTaskPlan.js');
  const canceledAt = '2026-11-01T12:00:00Z';
  const document = { team: { name: 'Pumps' }, issues: [
    { id: 'pump', title: 'Check pump', estimate: 0, priorityLabel: 'Urgent', canceledAt,
      project: { name: 'Pumps' }, cycle: { number: 12 }, projectMilestone: { name: 'Pilot' }, creator: { name: 'Pat' } },
    { id: 'valve', title: 'Open valve', estimate: null, priorityLabel: 'No priority' },
  ] };
  const { tasks } = parseLinearApi(document);
  assert.deepEqual(tasks[0].custom_fields, {
    Estimate: 0, Priority: 'Urgent', Project: 'Pumps', Cycle: 'Cycle 12', 'Project Milestone': 'Pilot', Canceled: true,
  });
  assert.deepEqual(tasks[1].custom_fields, {});
  assert.equal(tasks[0].date_end, canceledAt);
  assert.equal(tasks[0].requested_by, 'Pat');
  const { fields } = planImportedCustomFields(tasks);
  assert.equal(fields.find(field => field.name === 'Estimate').type, 'number');
  assert.equal(fields.find(field => field.name === 'Canceled').type, 'checkbox');
  const selected = parseLinearApi(document, ['description']).tasks[0];
  assert.equal(selected.custom_fields, undefined);
  assert.equal(selected.date_end, undefined);
});

test('Linear API maps cycle and milestone IDs to native planning and reports unavailable history', async () => {
  const { parseLinearApi } = await import('../models/lib/linearApiFormat.js');
  const active = { id: 'cycle-active', name: 'Winter', isActive: true, isPast: false,
    startsAt: '2026-12-01T12:00:00Z', endsAt: '2026-12-15T12:00:00Z', description: 'Inspect pumps' };
  const milestone = { id: 'pilot', name: 'Pilot', status: 'done', targetDate: '2026-12-18', description: 'Field tests' };
  const data = { team: { name: 'Pumps' }, issues: [
    { id: 'p', title: 'Inspect pump', cycle: active, projectMilestone: milestone },
    { id: 's', title: 'Inspect seal', cycle: active, projectMilestone: milestone },
    { id: 'v', title: 'Open valve', cycle: { id: 'past', number: 4, isPast: true } },
  ] };
  const { scrumTransfer, scrumLosses } = parseLinearApi(data, ['scrum']);
  assert.deepEqual(scrumTransfer.sprints.map(sprint => [sprint.name, sprint.state, sprint.goal]), [
    ['Winter', 'planned', 'Inspect pumps'],
  ]);
  assert.equal(scrumTransfer.sprints[0].plannedStart.toISOString(), '2026-12-01T12:00:00.000Z');
  assert.deepEqual(scrumTransfer.releases.map(release => [release.name, release.state, release.notes]), [
    ['Pilot', 'released', 'Field tests'],
  ]);
  assert.equal(scrumTransfer.releases[0].releasedAt, undefined);
  assert.deepEqual(scrumTransfer.cards, [0, 1].map(index => ({
    _id: `task-${index}`,
    scrum: { sprintId: scrumTransfer.sprints[0]._id, releaseId: scrumTransfer.releases[0]._id },
  })));
  assert.deepEqual(scrumTransfer.events, []);
  assert.equal(scrumLosses.length, 3);
  assert.match(scrumLosses[0].reason, /commitment snapshot/);
  assert.match(scrumLosses[1].reason, /without a release date/);
  assert.match(scrumLosses[2].reason, /close snapshot/);
  const excluded = parseLinearApi(data, ['custom-fields']);
  assert.equal(excluded.scrumTransfer, undefined);
  assert.equal(excluded.scrumLosses, undefined);
});

test('Linear requests assignee email only for member Sync and retains dependency options', async () => {
  const { fetchForSync } = await import('../models/lib/apiImport/linearapi.js');
  const id = '12ab0000-1234-1234-1234-123456789abc';
  const queries = [];
  const pageInfo = { hasNextPage: false };
  const request = async (_url, { body }) => {
    queries.push(body.query);
    if (body.query.includes('TeamIssues')) return { data: { team: { id, name: 'Pumps',
      issues: { nodes: [{ id: 'pump', title: 'Pump', assignee: { email: 'member@example.test' } }], pageInfo },
    } } };
    return { data: { issue: { id: 'pump',
      relations: { nodes: [], pageInfo }, inverseRelations: { nodes: [], pageInfo },
    } } };
  };
  await fetchForSync({ token: 'test' }, id, request, ['title']);
  const result = await fetchForSync({ token: 'test' }, id, request, ['title', 'linearPeople', 'dependencies']);
  assert.match(queries[0], /assignee \{ name \}/);
  assert.match(queries[1], /assignee \{ name email \}/);
  assert.equal(queries.length, 4);
  assert.equal(result.issues[0].assignee.email, 'member@example.test');
});

test('Linear Board Sync maps team workflow states by ID', async () => {
  const { fetchForSync, listSyncLinearStates } = await import('../models/lib/apiImport/linearapi.js');
  const { parseLinearApi } = await import('../models/lib/linearApiFormat.js');
  const id = '12ab0000-1234-1234-1234-123456789abc';
  const review = '12ab0001-1234-1234-1234-123456789abc';
  const done = '12ab0002-1234-1234-1234-123456789abc';
  const issue = { id: 'issue-1', title: 'Review', state: { id: review, name: 'Old name' } };
  const page = (nodes, next = null) => ({ nodes, pageInfo: { hasNextPage: !!next, endCursor: next } });
  let wrongState = false;
  const request = async (_url, { body }) => {
    assert.equal(body.variables.teamId, id);
    if (body.query.includes('TeamStates')) {
      const states = body.variables.after
        ? page([{ id: done, name: 'Ready' }])
        : page([{ id: review, name: 'Ready' }], 'next-state');
      return { data: { team: { id, name: 'Team', states } } };
    }
    assert.equal(body.variables.stateId, review);
    assert.match(body.query, /filter: \{ state: \{ id: \{ eq: \$stateId \}/);
    return { data: { team: { id, name: 'Team', issues: page([wrongState
      ? { ...issue, state: { id: done, name: 'Ready' } } : issue]) } } };
  };
  const credentials = { token: 'fixture' };
  assert.deepEqual(await listSyncLinearStates(credentials, id, request), [
    { id: id + '/' + review, name: 'Ready (' + review + ')' }, { id: id + '/' + done, name: 'Ready (' + done + ')' },
  ]);
  const scoped = await fetchForSync(credentials, id + '/' + review, request);
  assert.deepEqual(scoped.issues, [{ ...issue, state: { id: review, name: 'Ready (' + review + ')' } }]);
  const parsed = parseLinearApi({ team: scoped.team, issues: [
    { ...issue, state: { id: review, name: 'Ready' } }, { ...issue, id: 'issue-2', state: { id: done, name: 'Ready' } },
  ] });
  assert.deepEqual(parsed.tasks.map(task => task.column_name), ['Ready (' + review + ')', 'Ready (' + done + ')']);
  wrongState = true;
  await assert.rejects(() => fetchForSync(credentials, id + '/' + review, request), /outside the selected workflow state/);
  await assert.rejects(() => fetchForSync(credentials, id + '/' + id, request), /did not confirm the selected workflow state/);
});

test('Linear import maps duplicate workflow names by ID and leaves mixed lists unmapped', async () => {
  const { parseLinearApi } = await import('../models/lib/linearApiFormat.js');
  const { plannedApiImportSource } = require('../models/lib/listSyncSourceIdentity.js');
  const team = { id: '12345678-1234-1234-1234-123456789abc', name: 'Team' };
  const first = '22345678-1234-1234-1234-123456789abc';
  const second = '32345678-1234-1234-1234-123456789abc';
  const parse = states => parseLinearApi({ team, issues: states.map((state, index) =>
    ({ id: String(index), title: 'Issue', state })) });
  const ready = { id: first, name: 'Ready' };
  const result = parse([ready, { id: second, name: 'Ready' }, ready]);
  assert.equal(result.columns.length, 2);
  assert.deepEqual(result.tasks.map(task => result.importStatusIds[task.column_name]), [first, second, first]);
  assert.deepEqual(parse([ready, { name: 'Ready' }]).importStatusIds, {});
  assert.deepEqual(parse([{ id: first, name: 'Issues' }, null]).importStatusIds, {});
  assert.deepEqual(parse([{ id: 'bad', name: 'Invalid' }]).importStatusIds, {});
  const source = plannedApiImportSource('linearapi', 'https://other.example.test', team.id);
  assert.equal(source.url, 'https://api.linear.app');
  assert.equal(source.projectKey, team.id);
  for (const invalid of ['team', team.id + '/' + first, null]) {
    assert.equal(plannedApiImportSource('linearapi', undefined, invalid), undefined);
  }
});

test('Linear Sync clears labels only for complete label connections', async () => {
  const { fetchForSync } = await import('../models/lib/apiImport/linearapi.js');
  const { parseLinearApi } = await import('../models/lib/linearApiFormat.js');
  const { selectedIssueLabelNames } = require('../models/lib/listSyncIssueDetails.js');
  const id = '12ab0000-1234-1234-1234-123456789abc';
  const page = nodes => ({ nodes, pageInfo: { hasNextPage: false } });
  const labels = [page([]), page([{ name: 'Release' }]), undefined, { nodes: [] },
    { nodes: [{ name: 'Partial' }], pageInfo: { hasNextPage: true } }, page([null])];
  const issues = page(labels.map((value, index) => ({
    id: id.slice(0, -1) + index, title: 'Task ' + index, labels: value,
  })));
  const request = async () => ({ data: { team: { id, name: 'Release', issues } } });
  const snapshot = await fetchForSync({ token: 'fixture' }, id, request, ['labels']);
  const { tasks } = parseLinearApi(snapshot);
  assert.deepEqual(tasks.map(task => selectedIssueLabelNames(task, 'linearapi')),
    [[], ['Release'], undefined, undefined, undefined, undefined]);
});
