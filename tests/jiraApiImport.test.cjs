'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');

test('listing projects from a Jira Cloud board URL uses the site root', async () => {
  const { cleanApiImportCredentials } = require('../models/lib/apiImportServices.js');
  const { list } = await import('../models/lib/apiImport/jira.js');
  const site = 'https://team.atlassian.net';
  const credentials = { username: 'test@example.test', token: 'fixture' };
  const clean = url => cleanApiImportCredentials('jira', { ...credentials, url });
  const board = '/jira/software/projects/MBA/boards/1?filter=&groupBy=none';
  const projects = await list(clean(site + board), async (url, options) => {
    assert.equal(url, site + '/rest/api/3/project/search?startAt=0&maxResults=100');
    assert.equal(options.method, 'GET');
    assert.equal(options.headers.Authorization, 'Basic ' + Buffer.from('test@example.test:fixture').toString('base64'));
    return { startAt: 0, isLast: true, values: [{ key: 'MBA', name: 'Team board' }] };
  });
  assert.deepEqual(projects, [{ id: 'MBA', name: 'Team board' }]);
  assert.deepEqual(clean(site + '/browse/MBA-1#comments'), clean(site));
  assert.equal(clean('https://team.atlassian.net.example/jira/').url, 'https://team.atlassian.net.example/jira');
  assert.throws(() => clean('https://user:pass@team.atlassian.net/jira'), /url is not valid/);
  await list(clean('https://example.test/jira/'), async url => {
    assert.equal(url, 'https://example.test/jira/rest/api/2/project');
    return [];
  });
});

test('Jira project roles render once and only when present', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const jade = fs.readFileSync(path.join(__dirname, '../client/components/sidebar/sidebar.jade'), 'utf8');
  const home = jade.split("template(name='homeSidebar')")[1].split('\ntemplate(')[0];
  assert.equal((home.match(/details\.jira-project-roles\b/g) || []).length, 1);
  assert.match(home, /if roles\.length\s+details\.jira-project-roles\s+summary Jira · \{\{_ 'roles'\}\}\s+ul\s+each roles\s+li\(title="\{\{description\}\}"\) \{\{name\}\}/);
});

test('Jira Data Center verifies omitted security against an unchanged empty-level snapshot', async () => {
  const { verifyJiraDataCenterIssueSecurity } = await import('../models/lib/jiraImportVisibility.js');
  const updated = '2026-12-19T10:00:00.000+0000';
  const issues = Array.from({ length: 51 }, (_, index) => ({
    id: String(index + 1), key: `DEMO-${index + 1}`, fields: { updated },
  }));
  const requests = [];
  const get = async path => {
    const query = new URL(path, 'https://jira.example.test').searchParams;
    const jql = query.get('jql');
    assert.match(jql, /^key in \([A-Z0-9_,\-]+\) AND level IS EMPTY$/);
    const keys = jql.match(/\(([^)]+)\)/)[1].split(',');
    requests.push(keys);
    const rows = keys.map(key => issues.find(issue => issue.key === key));
    return { startAt: 0, total: rows.length, issues: rows };
  };
  const verified = await verifyJiraDataCenterIssueSecurity(get, issues);
  assert.deepEqual(requests.map(batch => batch.length), [50, 1]);
  assert.ok(verified.every(issue => issue.fields.security === null));
  assert.ok(issues.every(issue => !Object.hasOwn(issue.fields, 'security')));

  const first = issues[0];
  for (const result of [
    { startAt: 0, total: 0, issues: [] },
    { startAt: 1, total: 1, issues: [first] },
    { startAt: 0, total: 1, issues: [{ ...first, id: '99' }] },
    { startAt: 0, total: 1, issues: [{ ...first, fields: { updated: '2026-12-19T10:01:00.000+0000' } }] },
    { startAt: 0, total: 1, issues: [{ ...first, fields: { updated, security: { id: '1' } } }] },
  ]) {
    await assert.rejects(verifyJiraDataCenterIssueSecurity(async () => result, [first]), /visibility/);
  }
  await assert.rejects(verifyJiraDataCenterIssueSecurity(async () => assert.fail('Made request'),
    [{ ...first, fields: { security: false, updated } }]), /visibility/);
  await assert.rejects(verifyJiraDataCenterIssueSecurity(async () => assert.fail('Made request'),
    [{ ...first, fields: {} }]), /visibility/);
});

test('Jira Data Center import verifies omitted issue security before importing', async () => {
  const { fetch } = await import('../models/lib/apiImport/jira.js');
  const issue = { id: '17', key: 'DEMO-1', fields: {
    summary: 'Unrestricted', updated: '2026-12-19T10:00:00.000+0000',
  } };
  let visible = true;
  const request = async url => {
    const parsed = new URL(url);
    if (parsed.pathname.endsWith('/project/DEMO')) return { key: 'DEMO', name: 'Demo' };
    if (parsed.pathname.endsWith('/search')) {
      if (parsed.searchParams.get('jql').includes('level IS EMPTY')) {
        return { startAt: 0, total: visible ? 1 : 0, issues: visible ? [issue] : [] };
      }
      return { startAt: 0, total: 1, issues: [issue] };
    }
    return undefined;
  };
  const credentials = { url: 'https://jira.example.test', token: 'test-token' };
  const result = await fetch(credentials, 'DEMO', request, ['title']);
  assert.equal(result.issues[0].fields.security, null);
  visible = false;
  await assert.rejects(fetch(credentials, 'DEMO', request, ['title']), /visibility/);
});

for (const cloud of [true, false]) {
  test(`Jira ${cloud ? 'Cloud' : 'Data Center'} lists projects and reads all search pages`, async () => {
    const client = await import('../models/lib/apiImport/jira.js');
    const credentials = { url: cloud ? 'https://jira.atlassian.net' : 'https://example.test/jira',
      token: 'fake-token', ...(cloud ? { username: 'test@example.test' } : {}) };
    const insight = { totalIssueCount: 19, lastIssueUpdateTime: '2021-04-22T05:37:05.000+0000' };
    const request = async (url, { headers }) => {
      const { pathname, searchParams } = new URL(url);
      assert.ok(!url.includes(credentials.token));
      assert.equal(headers.Authorization, cloud
        ? 'Basic ' + Buffer.from('test@example.test:fake-token').toString('base64') : 'Bearer fake-token');
      const project = { key: 'DEMO', name: 'Demo' };
      if (pathname.endsWith('/project/search')) return { values: [project], isLast: true, startAt: 0 };
      if (pathname.endsWith('/project')) return [project];
      if (pathname.endsWith('/project/DEMO')) return {
        ...project, description: 'Project overview', ...(cloud ? { insight } : {}),
      };
      if (pathname.endsWith('/project/DEMO/workflowscheme')) return { id: 45, name: 'Team workflow' };
      if (pathname.endsWith('/project/DEMO/priorityscheme')) return { id: 46, optionIds: ['2'], defaultOptionId: '2' };
      if (pathname.endsWith('/api/2/priority')) return [{ id: '2', name: 'Normal' }];
      if (pathname.endsWith('/project/DEMO/notificationscheme')) return { id: 47, name: 'Notifications' };
      if (/\/project\/DEMO\/(?:avatars|issuesecuritylevelscheme|permissionscheme|classification-config|classification-level\/default|roledetails|role)$/.test(pathname)) return undefined;
      if (pathname.endsWith('/versions')) return [{ id: '32', name: 'Unassigned release' }];
      if (pathname.endsWith('/statuses')) return [{ statuses: [{ id: '18', name: 'Released', statusCategory: { key: 'done' } }] }];
      if (pathname.endsWith('/components')) return [{ id: '41', name: 'Unassigned component' }];
      if (pathname.endsWith('/agile/1.0/board')) {
        return { startAt: 0, isLast: true, values: [{ id: 8 }] };
      }
      if (pathname.endsWith('/board/8/sprint')) {
        return { startAt: 0, isLast: true, values: [{ id: 82, originBoardId: 8, name: 'Future sprint', state: 'future' }] };
      }
      if (pathname.endsWith('/remotelink')) return [{ object: { title: 'Build', url: 'https://ci.example.test/build' } }];
      if (pathname.endsWith('/changelog')) return { startAt: 0, total: 0, values: [] };
      if (pathname.endsWith('/watchers')) {
        if (pathname.includes('DEMO-2')) throw Object.assign(new Error('Forbidden'), { status: 403 });
        return { watchers: [{ accountId: 'person1', name: 'person1' }] };
      }
      if (pathname.endsWith('/votes')) {
        return pathname.includes('DEMO-1') ? { votes: 2, voters: [{ name: 'voter1' }] } : { votes: 2 };
      }
      assert.equal(searchParams.get('jql'), 'project = "DEMO" ORDER BY key ASC');
      assert.equal(searchParams.get('fields'), '*all');
      const next = searchParams.has('nextPageToken') || searchParams.get('startAt') === '1';
      const issues = [{ key: next ? 'DEMO-2' : 'DEMO-1', fields: { security: null, project, watches: { watchCount: 1 }, votes: { votes: 2 } } }];
      return cloud
        ? { issues, isLast: next, nextPageToken: 'cursor' }
        : { issues, startAt: next ? 1 : 0, total: 2 };
    };
    assert.deepEqual(await client.list(credentials, request), [{ id: 'DEMO', name: 'Demo' }]);
    const result = await client.fetch(credentials, 'DEMO', request);
    assert.deepEqual(result.jiraProjectVersions.map(row => row.name), ['Unassigned release']);
    assert.deepEqual(result.jiraProjectSprints.map(row => row.name), ['Future sprint']);
    assert.deepEqual(result.jiraProjectStatuses, [{ id: '18', name: 'Released', category: 'done' }]);
    assert.deepEqual(result.board, { name: 'Demo', description: 'Project overview', labels: ['Unassigned component'],
      projectIdentity: { key: 'DEMO', name: 'Demo', notificationScheme: { id: '47', name: 'Notifications' },
        ...(cloud ? { insight } : {
          workflowScheme: { id: '45', name: 'Team workflow' },
          prioritySchemeId: '46', priorities: [{ id: '2', name: 'Normal', isDefault: true }],
        }),
      },
    });
    assert.deepEqual(result.issues.map(issue => issue.key), ['DEMO-1', 'DEMO-2']);
    const { jiraIssueExtras } = await import('../models/lib/jiraIssueExtras.js');
    assert.deepEqual(jiraIssueExtras(result.issues[0]).watchers, ['person1']);
    assert.deepEqual(jiraIssueExtras(result.issues[1]).watchers, []);
    assert.deepEqual(jiraIssueExtras(result.issues[0]).voters, ['voter1']);
    assert.deepEqual(jiraIssueExtras(result.issues[1]).voters, []);
    assert.equal(jiraIssueExtras(result.issues[1]).custom_fields['Jira votes'], 2);
    assert.deepEqual(jiraIssueExtras(result.issues[0]).remoteLinks, [{ title: 'Build', url: 'https://ci.example.test/build' }]);
    await assert.rejects(client.fetch(credentials, 'DEMO" OR project=OTHER', () => assert.fail('Made request')), /Choose/);
  });
}

test('Jira rejects repeat search cursors and incomplete Data Center pages', async () => {
  const client = await import('../models/lib/apiImport/jira.js');
  await assert.rejects(client.fetch({ url: 'https://jira.atlassian.net', username: 'x', token: 'x' }, 'DEMO',
    async () => ({ issues: [], isLast: false, nextPageToken: 'same' })), /repeating/);
  await assert.rejects(client.fetch({ url: 'https://jira.example.test', token: 'x' }, 'DEMO',
    async () => ({ issues: [], startAt: 0, total: 1 })), /Incomplete/);
});

test('Jira Cloud and Data Center import reject a repeated issue ID under a different key', async () => {
  const { fetch } = await import('../models/lib/apiImport/jira.js');
  for (const url of ['https://team.atlassian.net', 'https://jira.example.test']) {
    let calls = 0;
    await assert.rejects(fetch({ url, username: 'test', token: 'test-token' }, 'DEMO', async () => {
      const first = calls++ === 0;
      return { issues: [{ id: first ? '42' : 42, key: first ? 'DEMO-1' : 'DEMO-2', fields: { security: null } }],
        startAt: first ? 0 : 1, total: 2, isLast: !first, nextPageToken: 'next' };
    }, ['title']), /Repeated Jira issue ID/);
    assert.equal(calls, 2);
  }
});

test('Jira follows truncated comments and worklogs only when selected', async () => {
  const client = await import('../models/lib/apiImport/jira.js');
  const credentials = { url: 'https://example.test', token: 'fixture' };
  const calls = [];
  const request = async url => {
    const { pathname, searchParams } = new URL(url);
    if (pathname.endsWith('/search')) return { total: 1, startAt: 0, issues: [{ key: 'DEMO-1', fields: {
      security: null,
      comment: { total: 2, comments: [{ id: '1' }] }, worklog: { total: 2, worklogs: [{ id: '1' }] },
      watches: { watchCount: 1 },
    } }] };
    if (pathname.endsWith('/project/DEMO') && !searchParams.has('expand')) {
      return { key: 'DEMO', projectTypeKey: 'software' };
    }
    if (pathname.endsWith('/project/DEMO')) throw Object.assign(new Error('Forbidden'), { status: 403 });
    if (pathname.endsWith('/versions') || pathname.endsWith('/statuses') || pathname.endsWith('/components') || pathname.endsWith('/agile/1.0/board')) {
      throw Object.assign(new Error('Forbidden'), { status: 403 });
    }
    if (pathname.endsWith('/watchers') || pathname.endsWith('/remotelink')) {
      calls.push(pathname.split('/').at(-1));
      throw Object.assign(new Error('Not found'), { status: 404 });
    }
    const key = pathname.endsWith('/comment') ? 'comments' : 'worklogs';
    calls.push(key);
    const offset = Number(searchParams.get('startAt'));
    return { total: 2, startAt: offset, [key]: [{ id: String(offset + 1) }] };
  };
  const full = await client.fetch(credentials, 'DEMO', request);
  assert.equal(full.issues[0].fields.comment.comments.length, 2);
  assert.equal(full.jiraProjectVersionsUnavailable, true);
  assert.equal(full.jiraProjectSprintsUnavailable, true);
  assert.equal(full.jiraProjectComponentsUnavailable, true);
  assert.equal(full.issues[0].fields.worklog.worklogs.length, 2);
  assert.deepEqual(calls, ['comments', 'comments', 'worklogs', 'worklogs', 'watchers', 'remotelink']);
  calls.length = 0;
  await client.fetch(credentials, 'DEMO', request, ['dates']);
  assert.deepEqual(calls, ['worklogs', 'worklogs']);
  calls.length = 0;
  await client.fetch(credentials, 'DEMO', request, ['comments']);
  assert.deepEqual(calls, ['comments', 'comments']);
});

test('Jira import rejects explicitly restricted records before creating a board', async () => {
  const { assertJiraImportVisibility, JiraImportVisibilityError, JIRA_VISIBILITY_ERROR } =
    await import('../models/lib/jiraImportVisibility.js');
  const { scopedExternalDocument } = await import('../models/lib/scopedExternalImport.js');
  const makeDocument = fields => ({ issues: [{ key: 'DEMO-1', fields: { summary: 'Issue', ...fields } }] });
  const publicDocument = makeDocument({ security: null,
    comment: { comments: [{ body: 'public', visibility: null, jsdPublic: true },
      { body: 'public', public: true }, { body: 'unspecified' }] },
    worklog: { worklogs: [{ timeSpentSeconds: 60, visibility: null }] } });
  assert.doesNotThrow(() => assertJiraImportVisibility(publicDocument));
  assert.equal(scopedExternalDocument(publicDocument).cards.length, 1);
  for (const fields of [
    { security: { id: '1' } },
    { comment: { comments: [{ visibility: { type: 'role', value: 'Developers' } }] } },
    { comment: { comments: [{ jsdPublic: false }] } },
    { comment: { comments: [{ public: false }] } },
    { comment: { comments: [{ jsdPublic: 'false' }] } },
    { comment: { comments: [{ jsdPublic: null }] } },
    { comment: { comments: [{ public: 'false' }] } },
    { comment: { comments: [{ public: 0 }] } },
    { worklog: { worklogs: [{ visibility: { type: 'group', value: 'team' } }] } },
  ]) {
    const document = makeDocument(fields);
    assert.throws(() => assertJiraImportVisibility(document), error =>
      error instanceof JiraImportVisibilityError && error.message === JIRA_VISIBILITY_ERROR);
    assert.throws(() => scopedExternalDocument(document), /cannot preserve their visibility/);
  }
});

test('Jira API import rejects restricted or unverifiable issues on every page', async () => {
  const { fetch } = await import('../models/lib/apiImport/jira.js');
  for (const cloud of [true, false]) {
    const credentials = { url: cloud ? 'https://test.atlassian.net' : 'https://example.test',
      token: 'fixture', ...(cloud ? { username: 'test@example.test' } : {}) };
    for (const security of [undefined, false, '', { id: '1' }]) {
      let calls = 0;
      await assert.rejects(fetch(credentials, 'DEMO', async () => {
        calls += 1;
        const fields = security === undefined ? {} : { security };
        return { issues: [{ key: 'DEMO-1', fields }],
          ...(cloud ? { isLast: true } : { startAt: 0, total: 1 }) };
      }, ['title']), /cannot preserve their visibility/);
      assert.equal(calls, 1);
    }
    let calls = 0;
    await assert.rejects(fetch(credentials, 'DEMO', async () => {
      const first = calls++ === 0;
      return { issues: [{ key: first ? 'DEMO-1' : 'DEMO-2',
        fields: { security: first ? null : { id: '1' } } }],
      ...(cloud ? { isLast: !first, nextPageToken: 'next' }
        : { startAt: first ? 0 : 1, total: 2 }) };
    }, ['title']), /cannot preserve their visibility/);
    assert.equal(calls, 2);
  }
});

test('Jira API import verifies Service Management comments are explicitly public', async () => {
  const { fetch } = await import('../models/lib/apiImport/jira.js');
  for (const cloud of [false, true]) {
    const credentials = { url: cloud ? 'https://test.atlassian.net' : 'https://example.test',
      token: 'fixture', ...(cloud ? { username: 'test@example.test' } : {}) };
    const run = async (project, comments, pages) => fetch(credentials, 'DESK', async address => {
      const { pathname, searchParams } = new URL(address);
      if (pathname.endsWith('/search') || pathname.endsWith('/search/jql')) {
        return { issues: [{ key: 'DESK-1', fields: { security: null,
          comment: { comments, total: comments.length } } }],
        ...(cloud ? { isLast: true } : { startAt: 0, total: 1 }) };
      }
      if (pathname.endsWith('/project/DESK')) {
        if (project instanceof Error) throw project;
        return project;
      }
      if (pathname === '/rest/servicedeskapi/request/DESK-1/comment') {
        assert.equal(searchParams.get('public'), 'true');
        assert.equal(searchParams.get('internal'), 'false');
        const page = pages[Number(searchParams.get('start'))];
        if (page instanceof Error) throw page;
        return page;
      }
      if (pathname.endsWith('/changelog')) return { startAt: 0, total: 0, values: [] };
      throw new Error(`Unexpected Jira request: ${pathname}`);
    }, ['comments']);
    const project = { key: 'DESK', projectTypeKey: 'service_desk' };
    const rows = [{ id: '1', body: 'Public' }, { id: '2', body: 'Other' }];
    const pages = {
      0: { start: 0, isLastPage: false, values: [{ id: '1', public: true }] },
      1: { start: 1, isLastPage: true, values: [{ id: '2', public: true }] },
    };
    assert.equal((await run(project, rows, pages)).issues[0].fields.comment.comments.length, 2);
    for (const rejectedPages of [
      { ...pages, 1: { start: 1, isLastPage: true, values: [{ id: '2', public: false }] } },
      { ...pages, 1: { start: 1, isLastPage: true, values: [{ id: '2' }] } },
      { ...pages, 1: { start: 1, isLastPage: true, values: [{ id: '2', public: true, visibility: { type: 'role' } }] } },
      { ...pages, 1: { start: 1, isLastPage: true, values: [{ id: '2', public: true, jsdPublic: false }] } },
      { ...pages, 1: { start: 1, isLastPage: true, values: [{ id: '2', public: true, jsdPublic: 'false' }] } },
      { 0: { start: 0, isLastPage: true, values: [{ id: '1', public: true }] } },
    ]) await assert.rejects(run(project, rows, rejectedPages), /visibility could not be verified/);
    await assert.rejects(run(project, [{ body: 'No ID' }], pages), /visibility could not be verified/);
    await assert.rejects(run({ key: 'DESK' }, rows, pages), /visibility could not be verified/);
    await assert.rejects(run({ key: 'OTHER', projectTypeKey: 'service_desk' }, rows, pages),
      /visibility could not be verified/);
    await assert.rejects(run(Object.assign(new Error('Forbidden'), { status: 403 }), rows, pages),
      /visibility could not be verified/);
    await assert.rejects(run(project, rows, { 0: Object.assign(new Error('Not found'), { status: 404 }) }),
      /visibility could not be verified/);
    assert.equal((await run({ key: 'DESK', projectTypeKey: 'software' }, rows, {}))
      .issues[0].fields.comment.comments.length, 2);
  }
});

test('Jira comment import accepts only a verified former Data Center project key', async () => {
  const { fetch } = await import('../models/lib/apiImport/jira.js');
  const credentials = { url: 'https://example.test', token: 'fixture' };
  const run = expanded => fetch(credentials, 'OLD', async address => {
    const { pathname, searchParams } = new URL(address);
    if (pathname.endsWith('/search')) return { startAt: 0, total: 1, issues: [{
      key: 'NEW-1', fields: { security: null, comment: { comments: [{ id: '1' }] } },
    }] };
    if (pathname.endsWith('/project/OLD')) return searchParams.has('expand') ? expanded
      : { key: 'NEW', id: '84', projectTypeKey: 'software' };
    throw new Error(`Unexpected Jira request: ${pathname}`);
  }, ['comments']);
  const expanded = { key: 'NEW', id: '84', projectTypeKey: 'software', projectKeys: ['NEW', 'OLD'] };
  assert.equal((await run(expanded)).issues[0].fields.comment.comments[0].id, '1');
  await assert.rejects(run({ ...expanded, id: '85' }), /visibility could not be verified/);
  await assert.rejects(run({ ...expanded, projectKeys: ['NEW'] }), /visibility could not be verified/);
});

test('Jira API import checks restricted comments and worklogs on later detail pages', async () => {
  const client = await import('../models/lib/apiImport/jira.js');
  for (const cloud of [false, true]) {
    for (const field of ['comment', 'worklog']) {
      const key = field === 'comment' ? 'comments' : 'worklogs';
      const credentials = { url: cloud ? 'https://test.atlassian.net' : 'https://example.test',
        token: 'fixture', ...(cloud ? { username: 'test@example.test' } : {}) };
      const seen = [];
      const request = async address => {
        const { pathname, searchParams } = new URL(address);
        if (pathname.endsWith('/search') || pathname.endsWith('/search/jql')) {
          const issue = { key: 'DEMO-1', fields: { security: null,
            [field]: { total: 2, [key]: [{ id: '1' }] } } };
          return cloud ? { issues: [issue], isLast: true }
            : { issues: [issue], total: 1, startAt: 0 };
        }
        assert.ok(pathname.endsWith('/' + field));
        const startAt = Number(searchParams.get('startAt'));
        seen.push(startAt);
        return { total: 2, startAt, [key]: [{ id: String(startAt + 1),
          ...(startAt ? { visibility: { type: 'role', value: 'Developers' } } : {}) }] };
      };
      await assert.rejects(client.fetch(credentials, 'DEMO', request, [field === 'comment' ? 'comments' : 'dates']),
        /cannot preserve their visibility/);
      assert.deepEqual(seen, [0, 1]);
    }
  }
});

test('Jira import retrieves omitted worklogs when the issue reports spent time', async () => {
  const client = await import('../models/lib/apiImport/jira.js');
  const { parseJira } = await import('../models/lib/externalParsers.js');
  const { jiraIssueExtras } = await import('../models/lib/jiraIssueExtras.js');
  const calls = [];
  const request = async url => {
    const { pathname, searchParams } = new URL(url);
    if (pathname.endsWith('/search')) {
      const fields = [
        { timetracking: { timeSpentSeconds: 1800 } },
        { timespent: 3600, worklog: null },
        { timespent: 0 },
        { timespent: 3600, worklog: { total: 0, worklogs: [] } },
      ];
      return { total: fields.length, startAt: 0,
        issues: fields.map((row, i) => ({ key: 'DEMO-' + (i + 1), fields: { security: null, summary: 'Issue', ...row } })) };
    }
    if (pathname.endsWith('/worklog')) {
      calls.push(pathname);
      assert.equal(searchParams.get('startAt'), '0');
      if (pathname.includes('DEMO-1')) return { startAt: 0, total: 1,
        worklogs: [{ id: '1', timeSpentSeconds: 1800, started: '2026-12-01T10:00:00.000+0000' }] };
    }
    throw Object.assign(new Error('Forbidden'), { status: 403 });
  };
  const raw = await client.fetch({ url: 'https://example.test', token: 'fixture' }, 'DEMO', request, ['dates']);
  assert.deepEqual(calls, ['/rest/api/2/issue/DEMO-1/worklog', '/rest/api/2/issue/DEMO-2/worklog']);
  const [booked, denied] = raw.issues.map(issue => jiraIssueExtras(issue));
  assert.equal(booked.worklogs[0].day, '2026-12-01');
  assert.equal(booked.worklogs[0].seconds, 1800);
  assert.equal(parseJira(raw).tasks[1].spentTime, 1);
  assert.equal(denied.worklogs.length, 0);
});

test('Jira Sync paginates public comments and checks project, issue and comment scope', async () => {
  const { readJiraSyncComments } = await import('../models/lib/apiImport/jira.js');
  const { parseJira } = await import('../models/lib/externalParsers.js');
  const issues = [
    { key: 'DEMO-1', fields: { security: null } },
  ];
  const calls = [];
  const get = async path => {
    calls.push(path);
    if (path === '/rest/api/3/project/DEMO') return { key: 'DEMO', projectTypeKey: 'software' };
    const { pathname, searchParams } = new URL(path, 'https://example.test');
    assert.equal(pathname, '/rest/api/3/issue/DEMO-1/comment');
    const startAt = Number(searchParams.get('startAt'));
    const comments = startAt === 0 ? [{ id: '101', body: { type: 'doc', content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'Public note' }] },
    ] }, author: { displayName: 'Alice' }, created: '2026-11-30T00:00:00Z' }] : [
      { id: '102', body: 'Private', visibility: { type: 'role' } },
      { id: '103', body: 'Internal', jsdPublic: false },
      { id: '104', body: 'Internal', public: false },
      { id: '105', body: 'Unknown', jsdPublic: 'false' },
      { id: '106', body: 'Unknown', visibility: false },
    ];
    return { startAt, total: 6, comments };
  };
  const synced = parseJira(await readJiraSyncComments(get, 3, 'DEMO', { issues }));
  assert.equal(calls.length, 3);
  assert.deepEqual(synced.tasks[0].comments, [{
    externalId: 'jira:101', text: 'Public note', authorName: 'Alice', date: '2026-11-30T00:00:00Z',
  }]);
  for (const fields of [{ security: { id: '1000' } }, {}, { security: false }, { security: '' }]) {
    await assert.rejects(readJiraSyncComments(
      () => assert.fail('Visibility must be checked before Jira requests'),
      3, 'DEMO', { issues: [...issues, { key: 'DEMO-2', fields }] },
    ), /cannot preserve their visibility/);
  }
  await assert.rejects(readJiraSyncComments(async () => ({ key: 'DEMO', projectTypeKey: 'unknown' }),
    3, 'DEMO', { issues }), /Software, Business or Service Management/);
  await assert.rejects(readJiraSyncComments(get, 3, 'DEMO', { issues: [{ key: 'OTHER-1', fields: { security: null } }] }), /Unexpected/);
  await assert.rejects(readJiraSyncComments(async path => path.includes('/project/')
    ? { key: 'DEMO', projectTypeKey: 'business' }
    : { startAt: 0, total: 1, comments: [{ id: 'bad' }] }, 2, 'DEMO', { issues }), /Invalid Jira comment ID/);
});

test('Jira Cloud confirms a pending comment only through a unique delivery marker', async () => {
  const { readJiraSyncComments } = await import('../models/lib/apiImport/jira.js');
  const { parseJira } = await import('../models/lib/externalParsers.js');
  const { planIssueComments } = require('../models/lib/listSyncIssueDetails.js');
  const id = '12345678-1234-4123-8123-123456789012';
  const publicRemote = { id: '93', body: 'The comment', properties: [{ key: 'wekan.comment.delivery', value: { id } }] };
  const result = await readJiraSyncComments(async path => {
    if (path.includes('/project/')) return { key: 'DEMO', projectTypeKey: 'business' };
    assert.equal(new URL(path, 'https://example.test').searchParams.get('expand'), 'properties');
    return { startAt: 0, total: 1, comments: [publicRemote] };
  }, 3, 'DEMO', { issues: [{ key: 'DEMO-1', fields: { security: null } }] }, true);
  const [task] = parseJira(result).tasks;
  const local = { _id: 'local', jiraCommentDeliveryId: id };
  const duplicate = { _id: 'copy', syncCommentId: 'jira:93' };
  assert.deepEqual(planIssueComments(task, [local, duplicate], 'jira'), {
    insertComments: [], updateComments: [], removeComments: [duplicate],
    confirmedDeliveries: [{ comment: local, remoteId: 'jira:93' }],
  });
  task.comments.push({ ...task.comments[0], externalId: 'jira:94' });
  assert.equal(planIssueComments(task, [local], 'jira').confirmedDeliveries, undefined);
});

test('Jira Sync reads only explicitly public Service Management request comments', async () => {
  const { readJiraSyncComments } = await import('../models/lib/apiImport/jira.js');
  const { parseJira } = await import('../models/lib/externalParsers.js');
  const scope = { issues: [{ key: 'DESK-1', fields: { security: null } }] };
  const getProject = { key: 'DESK', projectTypeKey: 'service_desk' };
  const get = async path => {
    if (path === '/rest/api/3/project/DESK') return getProject;
    const { pathname, searchParams } = new URL(path, 'https://example.test');
    assert.equal(pathname, '/rest/servicedeskapi/request/DESK-1/comment');
    assert.equal(searchParams.get('public'), 'true');
    assert.equal(searchParams.get('internal'), 'false');
    const start = Number(searchParams.get('start'));
    if (start === 0) return {
      start, isLastPage: false,
      values: [{ id: '101', public: false, body: 'Internal' }, { id: '102', body: 'Unknown' }],
      _links: { next: 'https://example.test/private' },
    };
    assert.equal(start, 2);
    return { start, isLastPage: true, values: [{ id: '103', public: true, body: 'Customer reply',
      created: { iso8601: '2026-11-30T00:00:00Z' } },
    { id: '104', public: true, jsdPublic: 'false', body: 'Unknown' }] };
  };
  const result = parseJira(await readJiraSyncComments(get, 3, 'DESK', scope));
  assert.deepEqual(result.tasks[0].comments, [{
    externalId: 'jira:103', text: 'Customer reply', authorName: undefined, date: '2026-11-30T00:00:00Z',
  }]);
  const missing = Object.assign(new Error('Not found'), { status: 404 });
  const mixed = await readJiraSyncComments(async path => {
    if (path.includes('/request/DESK-2/')) throw missing;
    return get(path);
  }, 3, 'DESK', { issues: [...scope.issues, { key: 'DESK-2', fields: { security: null } }] });
  assert.equal(parseJira(mixed).tasks[1].comments, undefined);
  await assert.rejects(readJiraSyncComments(async path => {
    if (path.includes('start=2')) throw missing;
    return get(path);
  }, 3, 'DESK', scope), error => error === missing);
  await assert.rejects(readJiraSyncComments(async path => path.includes('/project/') ? getProject :
    { start: 0, isLastPage: false, values: [] }, 2, 'DESK', scope), /Incomplete/);
});

test('Jira voter lookup distinguishes an empty vote from unavailable identities', async () => {
  const { readJiraIssueVoters } = await import('../models/lib/jiraIssueVoters.js');
  const lookup = get => readJiraIssueVoters(get, 3, 'DEMO-1');
  assert.deepEqual(await lookup(async path => {
    assert.equal(path, '/rest/api/3/issue/DEMO-1/votes');
    return { votes: 0, voters: [] };
  }), []);
  assert.equal(await lookup(async () => ({ votes: 2 })), undefined);
  for (const status of [403, 404]) {
    assert.equal(await lookup(async () => { throw Object.assign(new Error('Unavailable'), { status }); }), undefined);
  }
  await assert.rejects(lookup(async () => { throw Object.assign(new Error('Rate limited'), { status: 429 }); }), /Rate limited/);
});

test('Jira voter snapshot accepts only complete lists with distinct identities', async () => {
  const { readJiraVoterSnapshot } = await import('../models/lib/jiraIssueVoters.js');
  const lookup = result => readJiraVoterSnapshot(async () => result, 2, 'DEMO-1');
  const voters = [{ accountId: 'id-1' }, { name: 'voter2' }];
  assert.deepEqual(await lookup({ votes: 2, voters }), voters);
  assert.deepEqual(await lookup({ votes: 0, voters: [] }), []);
  for (const result of [{ votes: 0 }, { votes: 3, voters }, { voters }, { votes: 2, voters: [voters[0], voters[0]] },
    { votes: 1, voters: [{ displayName: 'Name' }] }]) {
    assert.equal(await lookup(result), undefined);
  }
});

test('Jira voter sync checks issue scope before requesting unrestricted snapshots', async () => {
  const { readJiraSyncVoters } = await import('../models/lib/jiraIssueVoters.js');
  const issue = { key: 'DEMO-1', fields: {} };
  const makeRequest = async path => {
    assert.equal(path, '/rest/api/3/issue/DEMO-1/votes');
    return { votes: 1, voters: [{ accountId: 'voter' }] };
  };
  assert.deepEqual(await readJiraSyncVoters(makeRequest, 3, 'DEMO',
    [issue, { key: 'DEMO-2', fields: { security: { id: '1' } } }]),
  new Map([['DEMO-1', [{ accountId: 'voter' }]]]));
  for (const bad of [{ key: 'OTHER-1' }, { key: 'demo-1' }, { key: 'DEMO-2/../DEMO-1' }]) {
    await assert.rejects(readJiraSyncVoters(() => assert.fail('Made request'), 3, 'DEMO', [issue, bad]), /Unexpected Jira voter/);
  }
});

test('Jira voter sync maps only unambiguous active members', async () => {
  const { jiraSyncVoterMembers } = await import('../models/lib/jiraSyncVoterMembers.js');
  const members = ['a', 'b', 'c', 'd'].map(userId => ({ userId, isActive: userId !== 'd' }));
  const users = [
    { _id: 'a', username: 'alice', emails: [{ address: 'alice@example.test', verified: true }] },
    { _id: 'b', username: 'bob', emails: [{ address: 'shared@example.test', verified: true }] },
    { _id: 'c', username: 'carol', emails: [{ address: 'shared@example.test', verified: true },
      { address: 'unverified@example.test' }] },
    { _id: 'd', username: 'disabled', emails: [{ address: 'disabled@example.test', verified: true }] },
    { _id: 'e', username: 'nonmember' },
  ];
  const unmappable = [{ displayName: 'alice' }, { accountId: 'alice' }, { emailAddress: 'unverified@example.test' },
    { emailAddress: 'shared@example.test' }, { name: 'disabled' }, { name: 'nonmember' }];
  assert.deepEqual(jiraSyncVoterMembers(unmappable, members, users, false), []);
  assert.deepEqual(jiraSyncVoterMembers([{ name: 'alice', emailAddress: 'shared@example.test' }], members, users, false), []);
  assert.deepEqual(jiraSyncVoterMembers([{ name: 'alice' }, { emailAddress: 'ALICE@example.test' }, { name: 'bob' }],
    members, users, false), ['a', 'b']);
  assert.deepEqual(jiraSyncVoterMembers([{ name: 'bob' }, { accountId: 'cloud-id', emailAddress: 'ALICE@example.test' }],
    members, users, true), ['a']);
});

test('Jira Cloud history follows complete pages only for unrestricted issues in scope', async () => {
  const { readJiraCloudIssueHistories } = await import('../models/lib/apiImport/jira.js');
  const changelog = { startAt: 0, total: 2, histories: [{ id: 'truncated' }] };
  const issues = [{ key: 'DEMO-1', fields: { security: null }, changelog },
    { key: 'DEMO-2', fields: { security: { id: '1' } }, changelog }];
  const paths = [];
  const result = await readJiraCloudIssueHistories(async path => {
    paths.push(path);
    const startAt = Number(new URL(path, 'https://example.test').searchParams.get('startAt'));
    return { startAt, total: 2, values: [{ id: String(startAt + 1) }] };
  }, 'DEMO', issues);
  assert.deepEqual(paths, [
    '/rest/api/3/issue/DEMO-1/changelog?startAt=0&maxResults=100',
    '/rest/api/3/issue/DEMO-1/changelog?startAt=1&maxResults=100',
  ]);
  assert.deepEqual(result[0].changelog.histories, [{ id: '1' }, { id: '2' }]);
  assert.equal(result[0].changelog.oldestFirst, true);
  assert.equal(result[1].changelog, undefined);
  await assert.rejects(readJiraCloudIssueHistories(() => assert.fail('Made request'), 'DEMO',
    [issues[0], { key: 'OTHER-1' }]), /Unexpected Jira history/);
  const unavailable = await readJiraCloudIssueHistories(async () => { throw Object.assign(new Error('Forbidden'), { status: 403 }); }, 'DEMO', issues);
  assert.equal(unavailable[0].changelog, undefined);
  assert.equal(unavailable[0].jiraHistoryUnavailable, true);
  assert.equal(result[1].jiraHistoryUnavailable, true);
});

test('Jira Cloud history leaves an interrupted changelog unknown and reads other issues', async () => {
  const { readJiraCloudIssueHistories } = await import('../models/lib/apiImport/jira.js');
  const issues = ['DEMO-1', 'DEMO-2'].map(key => ({ key, fields: { security: null } }));
  for (const status of [408, 503, 429]) {
    const read = () => readJiraCloudIssueHistories(async path => {
      const { pathname, searchParams } = new URL(path, 'https://example.test');
      if (pathname.includes('DEMO-2')) return { startAt: 0, total: 1, values: [{ id: '3' }] };
      if (searchParams.get('startAt') === '0') return { startAt: 0, total: 2, values: [{ id: '1' }] };
      throw Object.assign(new Error('Changelog HTTP ' + status), { status });
    }, 'DEMO', issues);
    if (status === 429) {
      await assert.rejects(read, /Changelog HTTP 429/);
    } else {
      const [unavailable, complete] = await read();
      assert.equal(unavailable.jiraHistoryUnavailable, true);
      assert.equal(unavailable.changelog, undefined);
      assert.deepEqual(complete.changelog.histories, [{ id: '3' }]);
    }
  }
});

test('Jira API import includes complete history in all-fields and Comments imports, and limits Scrum-only history', async () => {
  const { fetch } = await import('../models/lib/apiImport/jira.js');
  const event = { id: '32', created: '2026-09-10T10:00:00Z', author: { displayName: 'Private history author' },
    items: [{ field: 'Statut', fieldId: 'status', fromString: 'To Do', toString: 'Done' }, { field: 'summary', fromString: 'Previous title' }, { field: 'Itération', fieldId: 'customfield_44', from: '7', to: '8', toString: 'Sprint 8' }, { field: 'Résolution', fieldId: 'resolution', from: '10000', fromString: 'Fixed' }, { fieldId: 'issuetype', from: '4', to: '5' }, { fieldId: 'customfield_12', fromString: '3.5' }] };
  for (const cloud of [true, false]) {
    const credentials = { url: cloud ? 'https://demo.atlassian.net' : 'https://jira.example.test', username: 'admin', token: 'test' };
    const sourceEvent = cloud ? event : { ...event, items: [...event.items.slice(0, -1),
      { field: 'Story points', fieldtype: 'custom', fromString: '3.5' }] };
    for (const fields of [undefined, [], ['comments'], ['scrum'], ['dates']]) {
      const full = !fields?.length || fields.includes('comments');
      const scrumOnly = fields?.includes('scrum');
      const expected = full || scrumOnly;
      let historyRequests = 0;
      const result = await fetch(credentials, 'DEMO', async url => {
        const { pathname, searchParams } = new URL(url);
        if (pathname.endsWith('/statuses')) {
          assert.ok(!fields?.length || scrumOnly);
          return [{ statuses: [{ id: '18', name: 'Released', statusCategory: { key: 'done' } }] }];
        }
        if (/\/project\/DEMO\/(?:avatars|issuesecuritylevelscheme|permissionscheme|notificationscheme|classification-config|classification-level\/default|roledetails|role|workflowscheme|priorityscheme)$/.test(pathname)) return undefined;
        if (pathname.endsWith('/project/DEMO')) return { key: 'DEMO' };
        if (pathname.endsWith('/versions') || pathname.endsWith('/components')) return [];
        if (pathname.endsWith('/agile/1.0/board')) return { startAt: 0, isLast: true, values: [] };
        if (pathname.endsWith('/remotelink')) return [];
        if (pathname.endsWith('/changelog')) {
          historyRequests += 1;
          return { startAt: 0, total: 1, values: [sourceEvent] };
        }
        // Restricted issues are rejected by import; the history reader's
        // separate test above still checks that it never fetches their history.
        const issues = [{ key: 'DEMO-1', fields: { security: null } }];
        const schema = { customfield_12: { type: 'number' }, customfield_44: { custom: 'com.pyxis.greenhopper.jira:gh-sprint' } };
        const names = { customfield_12: 'Story points' };
        if (cloud) return { issues, schema, names, isLast: true };
        assert.equal(searchParams.get('expand'), expected ? 'names,schema,changelog' : 'names,schema');
        if (expected) for (const issue of issues) issue.changelog = { startAt: 0, total: 1, histories: [sourceEvent] };
        return { issues, schema, names, startAt: 0, total: issues.length };
      }, fields);
      assert.deepEqual(result.issues[0].changelog?.histories, full ? [sourceEvent] : scrumOnly ? [{ created: event.created,
        items: [{ field: 'status', from: undefined, fromString: 'To Do', toString: 'Done' }, { field: 'sprint', from: '7', fromString: undefined, to: '8', toString: 'Sprint 8' }, { field: 'resolution', from: '10000', fromString: 'Fixed' }, { fieldId: 'issuetype', from: '4', fromString: undefined, to: '5' }, { fieldId: 'customfield_12', from: undefined, fromString: '3.5' }] }] : undefined);
      assert.equal(result.issues[0].changelog?.oldestFirst, cloud && expected ? true : undefined);
      assert.deepEqual(result.jiraProjectStatuses, !fields?.length || scrumOnly ? [{ id: '18', category: 'done', name: 'Released' }] : undefined);
      assert.equal(historyRequests, cloud && expected ? 1 : 0);
    }
  }
});

test('Jira Data Center import recovers truncated history from the same issue snapshot', async () => {
  const { fetch } = await import('../models/lib/apiImport/jira.js');
  const credentials = { url: 'https://jira.example.test', token: 'fixture' };
  const fields = { security: null, updated: '2026-09-10T10:00:00Z', project: { key: 'DEMO' } };
  const histories = [{ id: '1' }, { id: '2' }];
  const issue = { id: '10', key: 'DEMO-1', fields, changelog: { startAt: 0, total: 2, histories: histories.slice(0, 1) } };
  const detail = { ...issue, changelog: { ...issue.changelog, histories } };
  for (const [reply, expected, searchIssue = issue] of [
    [detail, true],
    [{ ...detail, fields: { ...fields, updated: '2026-09-10T12:00:00.000+0200' } }, true],
    [{ ...detail, fields: { ...fields, updated: '2026-09-10T10:00:00.000001Z' } }, false],
    [{ ...detail, fields: { ...fields, updated: '2026-09-10' } }, false],
    [detail, true, { ...issue, changelog: undefined }],
    [{ ...detail, changelog: { startAt: 0, total: 1, histories: histories.slice(0, 1) } }, false],
    [{ ...detail, fields: { ...fields, updated: '2026-09-11T00:00:00Z' } }, false],
    [{ ...detail, fields: { ...fields, security: { id: 'private' } } }, false],
    [{ ...detail, fields: { ...fields, project: { key: 'OTHER' } } }, false],
    [{ ...detail, changelog: issue.changelog }, false],
    [403, false],
    [503, false],
  ]) {
    let detailsRead = 0;
    const result = await fetch(credentials, 'DEMO', async url => {
      const { pathname, searchParams } = new URL(url);
      if (pathname.endsWith('/search')) return { issues: [searchIssue], startAt: 0, total: 1 };
      assert.equal(pathname, '/rest/api/2/issue/DEMO-1');
      assert.equal(searchParams.get('expand'), 'changelog');
      detailsRead += 1;
      if (typeof reply === 'number') throw Object.assign(new Error('History unavailable'), { status: reply });
      return reply;
    }, ['comments']);
    assert.equal(detailsRead, 1);
    assert.deepEqual(result.issues[0].changelog?.histories, expected ? histories : undefined);
    assert.equal(result.issues[0].jiraHistoryUnavailable, expected ? undefined : true);
  }
});

test('Recovered Data Center history establishes the Jira sprint opening and closing snapshots', async () => {
  const { fetch } = await import('../models/lib/apiImport/jira.js');
  const { jiraScrumPlanning } = require('../models/lib/jiraScrumPlanning');
  const sprint = { id: 8, name: 'Sprint 8', state: 'closed',
    startDate: '2028-04-04T00:00:00Z', completeDate: '2028-04-12T00:00:00Z' };
  const doing = { id: '2', name: 'Doing', statusCategory: { key: 'indeterminate' } };
  const released = { id: '4', name: 'Released', statusCategory: { key: 'done' } };
  const change = (id, day, from, to) => ({ id, created: `2028-04-${day}T00:00:00Z`,
    items: [{ field: 'status', from: from.id, fromString: from.name, to: to.id, toString: to.name }],
  });
  const histories = [change('1', '08', doing, released), change('2', '13', released, doing)];
  const issue = { id: '10', key: 'DEMO-1', fields: {
    security: null, created: '2028-04-01T00:00:00Z', updated: '2028-04-13T00:00:00Z',
    project: { key: 'DEMO' }, customfield_1: [sprint], status: doing,
  }, changelog: { startAt: 0, total: 2, histories: histories.slice(0, 1) } };
  const credentials = { url: 'https://jira.example.test', token: 'fixture' };
  for (const available of [true, false]) {
    const data = await fetch(credentials, 'DEMO', async url => {
      const path = new URL(url).pathname;
      if (path.endsWith('/search')) return { issues: [issue], total: 1, startAt: 0, names: { customfield_1: 'Sprint' } };
      if (path.endsWith('/issue/DEMO-1')) {
        if (!available) throw Object.assign(new Error('Forbidden'), { status: 403 });
        return { ...issue, changelog: { ...issue.changelog, histories } };
      }
      if (path.endsWith('/versions')) return [];
      if (path.endsWith('/agile/1.0/board')) return { startAt: 0, isLast: true, values: [] };
      assert.equal(path, '/rest/api/2/project/DEMO/statuses');
      return [{ statuses: [doing, released] }];
    }, ['scrum']);
    const { startSnapshot, closeSnapshot } = jiraScrumPlanning(data).transfer.sprints[0];
    if (available) {
      assert.deepEqual(startSnapshot.cards.map(({ cardId, listId, done }) => [cardId, listId, done]), [['DEMO-1', 'Doing', false]]);
      assert.deepEqual(closeSnapshot.cards.map(({ cardId, listId, done }) => [cardId, listId, done]), [['DEMO-1', 'Released', true]]);
      assert.equal(startSnapshot.partial && closeSnapshot.partial, true);
    } else {
      assert.deepEqual(startSnapshot.cards, []);
      assert.deepEqual(closeSnapshot.cards, []);
      assert.equal(startSnapshot.partial && closeSnapshot.partial, true);
    }
  }
});

test('Jira Cloud component import follows a paginated Compass catalog', async () => {
  const { fetch } = await import('../models/lib/apiImport/jira.js');
  const credentials = { url: 'https://jira.atlassian.net', username: 'name@example.com', token: 'test' };
  const calls = [];
  const result = await fetch(credentials, 'DEMO', async url => {
    const { pathname, searchParams } = new URL(url);
    if (pathname.endsWith('/search/jql')) return { issues: [], isLast: true };
    calls.push(pathname);
    if (pathname.endsWith('/components')) return { startAt: 0, isLast: false,
      values: [{ id: '18', name: 'Platform', description: 'Shared services' }] };
    assert.ok(pathname.endsWith('/component'));
    assert.equal(searchParams.get('startAt'), '1');
    return { startAt: 1, isLast: true, values: [{ id: '19', name: 'Operations' }] };
  }, ['labels']);
  assert.deepEqual(calls, ['/rest/api/3/project/DEMO/components', '/rest/api/3/project/DEMO/component']);
  assert.deepEqual(result.board.labels, ['Platform', 'Operations']);
  assert.deepEqual(result.jiraProjectComponents, [
    { id: '18', name: 'Platform', description: 'Shared services' },
    { id: '19', name: 'Operations' },
  ]);
});

test('Jira Cloud project versions fall back to the paginated catalog', async () => {
  const { readJiraProjectVersions } = await import('../models/lib/apiImport/jira.js');
  for (const repeated of [false, true]) {
    const calls = [];
    const read = readJiraProjectVersions(async path => {
      calls.push(path);
      if (path.endsWith('/versions')) throw Object.assign(new Error('Unavailable'), { status: 404 });
      const startAt = Number(new URL(path, 'https://jira.example.test').searchParams.get('startAt'));
      return { startAt, isLast: startAt === 1, values: [{ id: repeated ? '1' : String(startAt + 1), name: 'Release' }] };
    }, true, 'DEMO');
    if (repeated) await assert.rejects(read, /repeated Jira project version ID/);
    else assert.deepEqual((await read).map(row => row.id), ['1', '2']);
    assert.deepEqual(calls, [
      '/rest/api/3/project/DEMO/versions',
      '/rest/api/3/project/DEMO/version?startAt=0&maxResults=100',
      '/rest/api/3/project/DEMO/version?startAt=1&maxResults=100',
    ]);
  }
});

test('Jira project versions include releases with no issue assignments when Scrum is selected', async () => {
  const client = await import('../models/lib/apiImport/jira.js');
  const { jiraScrumPlanning } = require('../models/lib/jiraScrumPlanning');
  const versions = [
    { id: '1', name: 'Current release', description: 'Project notes', startDate: '2028-01-01', releaseDate: '2028-02-01' },
    { id: '2', name: 'Unassigned release', released: true, releaseDate: '2028-03-01' },
  ];
  for (const cloud of [true, false]) {
    const credentials = cloud ? { url: 'https://jira.atlassian.net', username: 'test@example.test', token: 'test' }
      : { url: 'https://jira.example.test/jira', token: 'test' };
    let versionRequests = 0;
    let denied = false;
    const request = async url => {
      const { pathname } = new URL(url);
      if (pathname.endsWith('/changelog')) return { startAt: 0, total: 0, values: [] };
      if (pathname.endsWith('/agile/1.0/board')) return { startAt: 0, isLast: true, values: [] };
      if (pathname.endsWith('/versions')) {
        assert.ok(pathname.endsWith(`/rest/api/${cloud ? 3 : 2}/project/DEMO/versions`));
        versionRequests += 1;
        if (denied) throw Object.assign(new Error('Forbidden'), { status: 403 });
        return versions;
      }
      return { isLast: true, startAt: 0, total: 1, issues: [
        { key: 'DEMO-1', fields: { security: null, fixVersions: [{ id: '1', name: 'Current release' }] } },
      ] };
    };
    const document = await client.fetch(credentials, 'DEMO', request, ['scrum']);
    const { transfer } = jiraScrumPlanning(document);
    assert.deepEqual(transfer.releases.map(release => release.name), ['Current release', 'Unassigned release']);
    assert.equal(transfer.releases[0].notes, 'Project notes');
    assert.equal(transfer.releases[0].plannedStart.toISOString(), '2028-01-01T00:00:00.000Z');
    assert.equal(transfer.releases[1].state, 'released');
    assert.deepEqual(transfer.cards[0].scrum, { releaseId: 'jira-version-1' });
    await client.fetch(credentials, 'DEMO', request, ['dates']);
    assert.equal(versionRequests, 1);
    denied = true;
    const fallback = jiraScrumPlanning(await client.fetch(credentials, 'DEMO', request, ['scrum']));
    assert.deepEqual(fallback.transfer.releases.map(release => release.name), ['Current release']);
    assert.ok(fallback.losses.some(loss => loss.path === 'jiraProjectVersions'));
  }
});

test('Jira imports component names independently of issue assignments when Labels is selected', async () => {
  const client = await import('../models/lib/apiImport/jira.js');
  for (const cloud of [true, false]) {
    const credentials = cloud ? { url: 'https://jira.atlassian.net', username: 'test@example.test', token: 'test' }
      : { url: 'https://jira.example.test/jira', token: 'test' };
    let denied = false;
    let componentCalls = 0;
    const request = async url => {
      const { pathname } = new URL(url);
      if (pathname.endsWith('/components')) {
        assert.ok(pathname.endsWith(`/rest/api/${cloud ? 3 : 2}/project/DEMO/components`));
        componentCalls += 1;
        if (denied) throw Object.assign(new Error('Forbidden'), { status: 403 });
        return [{ id: '18', name: 'API', description: 'Public API', assigneeType: 'COMPONENT_LEAD',
          realAssigneeType: 'PROJECT_LEAD', isAssigneeTypeValid: false, lead: { displayName: ' Component Lead ', emailAddress: 'omitted@example.test', accountId: 'private' },
          assignee: { displayName: 'Default Assignee', name: 'private' }, realAssignee: { displayName: 'Effective Assignee' } },
          { id: 19, name: 'Unassigned', assigneeType: 'UNKNOWN', isAssigneeTypeValid: 'false' }, { name: 'API' }, { name: ' ' }];
      }
      return { isLast: true, startAt: 0, total: 0, issues: [] };
    };
    const document = await client.fetch(credentials, 'DEMO', request, ['labels']);
    assert.deepEqual(document.board.labels, ['API', 'Unassigned']);
    assert.deepEqual(document.jiraProjectComponents, [
      { id: '18', name: 'API', description: 'Public API', assigneeType: 'COMPONENT_LEAD',
        realAssigneeType: 'PROJECT_LEAD', isAssigneeTypeValid: false, leadDisplayName: 'Component Lead',
        assigneeDisplayName: 'Default Assignee', realAssigneeDisplayName: 'Effective Assignee' }, { id: '19', name: 'Unassigned' },
    ]);
    const withPeople = await client.fetch(credentials, 'DEMO', request, ['labels', 'people']);
    assert.deepEqual(withPeople.jiraProjectComponents[0].lead, { accountId: 'private', displayName: 'Component Lead' });
    assert.deepEqual(withPeople.jiraProjectComponents[0].assignee, { name: 'private', displayName: 'Default Assignee' });
    const { jiraGetMembersToMap } = await import('../models/lib/jiraMembersMapper.js');
    assert.deepEqual(jiraGetMembersToMap(withPeople).map(person => person.id), ['private']);
    assert.equal((await client.fetch(credentials, 'DEMO', request, ['dates'])).board, undefined);
    assert.equal(componentCalls, 2);
    denied = true;
    assert.equal((await client.fetch(credentials, 'DEMO', request, ['labels'])).jiraProjectComponentsUnavailable, true);
  }
});

test('Jira Scrum import reads owned sprints across Agile pages and reports missing history', async () => {
  const client = await import('../models/lib/apiImport/jira.js');
  const { jiraScrumPlanning } = require('../models/lib/jiraScrumPlanning');
  const credentials = { url: 'https://jira.example.test/jira', token: 'test' };
  const request = async url => {
    const { pathname, searchParams } = new URL(url);
    const startAt = Number(searchParams.get('startAt'));
    if (pathname.endsWith('/versions')) return [];
    if (pathname.endsWith('/board')) {
      assert.equal(searchParams.get('projectKeyOrId'), 'DEMO');
      assert.equal(searchParams.get('type'), 'scrum');
      return { startAt, isLast: startAt === 1, total: startAt + 1, values: [{ id: startAt + 1 }] };
    }
    if (pathname.endsWith('/board/2/sprint')) throw Object.assign(new Error('Forbidden'), { status: 403 });
    if (pathname.endsWith('/board/1/sprint')) {
      return { startAt, isLast: startAt === 2, values: startAt === 0
        ? [{ id: 21, originBoardId: 1, name: 'Unassigned future', state: 'future' },
          { id: 22, originBoardId: 99, name: 'Foreign sprint', state: 'future' }]
        : [{ id: 23, originBoardId: 1, name: 'Closed without issues', state: 'closed' }] };
    }
    return { startAt: 0, total: 0, issues: [] };
  };
  const document = await client.fetch(credentials, 'DEMO', request, ['scrum']);
  assert.deepEqual(document.jiraProjectSprints.map(sprint => sprint.id), [21, 23]);
  const { transfer, losses } = jiraScrumPlanning(document);
  assert.deepEqual(transfer.sprints.map(({ name, state }) => [name, state]), [['Unassigned future', 'planned'], ['Closed without issues', 'closed']]);
  assert.deepEqual(losses.map(loss => loss.path), ['jiraProjectSprints', 'sprint/23']);
  assert.equal(jiraScrumPlanning(document, { includeProjectPlanning: false }).transfer, null);
});

test('Jira Agile project sprint import rejects repeated IDs and still reads legacy pages with totals', async () => {
  const { readJiraProjectSprints } = await import('../models/lib/apiImport/jira.js');
  const get = repeat => async value => {
    const { pathname, searchParams } = new URL(value, 'https://jira.example.test');
    const startAt = Number(searchParams.get('startAt'));
    if (pathname.endsWith('/board')) return { startAt, total: 1, values: [{ id: 1 }] };
    assert.equal(pathname, '/rest/agile/1.0/board/1/sprint');
    return { startAt, total: 2, values: [{ id: repeat ? 14 : 14 + startAt, originBoardId: 1 }] };
  };
  assert.deepEqual((await readJiraProjectSprints(get(false), 'DEMO')).jiraProjectSprints.map(sprint => sprint.id), [14, 15]);
  await assert.rejects(() => readJiraProjectSprints(get(true), 'DEMO'), /repeated Jira Agile record ID/);
});

test('Jira reports an Agile catalog requiring sign-in as unavailable', async () => {
  const { readJiraProjectSprints } = await import('../models/lib/apiImport/jira.js');
  const unauthorized = () => { throw Object.assign(new Error('Sign-in required'), { status: 401 }); };
  assert.deepEqual(await readJiraProjectSprints(unauthorized, 'DEMO'), {
    jiraProjectSprintsUnavailable: true,
  });
  const partial = async value => {
    const { pathname } = new URL(value, 'https://jira.example.test');
    if (pathname.endsWith('/board')) {
      return { startAt: 0, isLast: true, values: [{ id: 1 }, { id: 2 }] };
    }
    if (pathname.endsWith('/1/sprint')) unauthorized();
    return { startAt: 0, isLast: true, values: [{ id: 14, originBoardId: 2 }] };
  };
  assert.deepEqual(await readJiraProjectSprints(partial, 'DEMO'), {
    jiraProjectSprints: [{ id: 14, originBoardId: 2 }],
    jiraProjectSprintsUnavailable: true,
  });
});

test('Jira excludes sprints reported as owned by more than one board', async () => {
  const { readJiraProjectSprints } = await import('../models/lib/apiImport/jira.js');
  const get = async value => {
    const { pathname } = new URL(value, 'https://jira.example.test');
    if (pathname.endsWith('/board')) {
      return { startAt: 0, isLast: true, values: [{ id: 1 }, { id: 2 }, { id: 3 }] };
    }
    const board = Number(pathname.split('/').at(-2));
    return { startAt: 0, isLast: true, values: [
      { id: 14, originBoardId: board }, { id: 20 + board, originBoardId: board },
    ] };
  };
  const result = await readJiraProjectSprints(get, 'DEMO');
  assert.equal(result.jiraProjectSprintsUnavailable, true);
  assert.deepEqual(result.jiraProjectSprints.map(sprint => sprint.id), [21, 22, 23]);
});

test('Jira Cloud project picker follows the final page marker and checks every page', async () => {
  const { list } = await import('../models/lib/apiImport/jira.js');
  const credentials = { url: 'https://example.atlassian.net', username: 'test@example.test', token: 'fixture' };
  const makeRequest = failure => async value => {
    const url = new URL(value);
    assert.equal(url.pathname, '/rest/api/3/project/search');
    const startAt = Number(url.searchParams.get('startAt'));
    if (!startAt) return { startAt: 0, total: 1, isLast: false, values: [{ key: 'FIRST' }] };
    assert.equal(startAt, 1);
    return { startAt: failure === 'offset' ? 0 : startAt, total: 2, isLast: true,
      values: [{ key: failure === 'repeat' ? 'first' : 'SECOND', name: 'Second project' }] };
  };
  assert.deepEqual(await list(credentials, makeRequest()), [
    { id: 'FIRST', name: 'FIRST' }, { id: 'SECOND', name: 'Second project' },
  ]);
  await assert.rejects(() => list(credentials, makeRequest('offset')), /project pagination/);
  await assert.rejects(() => list(credentials, makeRequest('repeat')), /repeated Jira project key/);
  assert.deepEqual(await list(credentials, async () => ({ startAt: 0, total: 0, values: [] })), []);
});

test('Jira Data Center does not trust a history count with missing or repeated records', async () => {
  const { completeJiraDataCenterHistories } = await import('../models/lib/apiImport/jira.js');
  const issue = { key: 'DEMO-1', fields: { security: null } };
  const withHistory = histories => ({ ...issue, changelog: { startAt: 0, total: histories.length, histories } });
  const complete = withHistory([{ id: '1' }, { id: 2 }]);
  assert.deepEqual(completeJiraDataCenterHistories([complete, withHistory([{ id: '1' }, { id: 1 }]),
    withHistory([{}]), { ...complete, changelog: { ...complete.changelog, total: 3 } }]),
  [complete, ...Array.from({ length: 3 }, () => ({ ...issue, jiraHistoryUnavailable: true }))]);
});

test('Jira imports project descriptions and categories only when selected and from the requested project', async () => {
  const { fetch } = await import('../models/lib/apiImport/jira.js');
  const { pruneImportDocument } = await import('../models/lib/importParts.js');
  const credentials = { url: 'https://example.test', token: 'fixture' };
  const path = '/rest/api/2/project/DEMO';
  const projectCategory = { id: '36', name: 'Research', description: 'Internal programs' };
  const projectIdentity = { key: 'DEMO', id: '10010', projectTypeKey: 'software',
    name: 'Jira project', style: 'CLASSIC', simplified: false,
    assigneeType: 'UNASSIGNED', leadDisplayName: 'Casey Patel', url: 'https://projects.example.test/demo',
    insight: { totalIssueCount: 0, lastIssueUpdateTime: '2021-04-22T05:37:05.000+0000' },
    issueTypes: [{ id: '7', name: 'Initiative', description: 'Portfolio objectives', subtask: false, hierarchyLevel: 2, avatarId: '10324',
      entityId: '9d7dd6f7-e8b6-4247-954b-7b2c9b2a5ba2', scope: { type: 'PROJECT', project: { id: '10010' } } },
      { id: '9', name: 'Subtask', subtask: true, hierarchyLevel: -1 }] };
  for (const [fields, mode] of [[['description'], 'match'], [['description'], 'wrong'], [['description'], 'denied'], [['dates'], 'excluded']]) {
    const calls = [];
    const result = await fetch(credentials, 'DEMO', async url => {
      const pathname = new URL(url).pathname;
      calls.push(pathname);
      if (pathname.endsWith('/search')) return { total: 0, startAt: 0, issues: [] };
      assert.equal(pathname, path);
      if (mode === 'denied') throw Object.assign(new Error('Forbidden'), { status: 403 });
      const { leadDisplayName, ...details } = projectIdentity;
      return { ...details, insight: { ...details.insight, extra: true }, lead: { displayName: leadDisplayName, emailAddress: 'private@example.test', accountId: 'private-key' }, id: 10010, key: mode === 'wrong' ? 'OTHER' : 'DEMO', name: 'Jira project', description: 'Project notes',
        issueTypes: [
          { ...projectIdentity.issueTypes[0], avatarId: 10324, iconUrl: 'https://example.test/secure/viewavatar', scope: { type: 'PROJECT', project: { id: 10010, self: 'ignored' } } },
          { ...projectIdentity.issueTypes[1], avatarId: -1, entityId: 'invalid', scope: { type: 'PROJECT', project: { id: -1 } } },
          { id: '7', name: 'Duplicate' }, { id: 'unsafe', name: 'Invalid' },
        ],
        projectCategory: { ...projectCategory, self: 'https://example.test/api/category' } };
    }, fields);
    assert.deepEqual(result.board, mode === 'match' ? { name: 'Jira project', description: 'Project notes', projectCategory, projectIdentity } : undefined);
    assert.equal(calls.includes(path), mode !== 'excluded');
    if (mode === 'match') assert.deepEqual(pruneImportDocument(result, ['dates'], 'jira').board, { name: 'Jira project' });
  }
});


test('Jira project identity falls back to matching search data when project details are unavailable', async () => {
  const { fetch } = await import('../models/lib/apiImport/jira.js');
  const credentials = { url: 'https://example.test', token: 'fixture' };
  const project = { key: 'DEMO', id: '10010', projectTypeKey: 'software', name: 'Jira project' };
  for (const [source, expected] of [
    [project, { name: project.name, projectIdentity: project }],
    [{ ...project, key: 'OTHER' }, undefined],
  ]) {
    const result = await fetch(credentials, 'DEMO', async url => {
      const path = new URL(url).pathname;
      if (path.endsWith('/search')) return { total: 1, startAt: 0,
        issues: [{ key: 'DEMO-1', remotelinks: [], fields: { security: null, project: source } }] };
      assert.equal(path, '/rest/api/2/project/DEMO');
      throw Object.assign(new Error('Forbidden'), { status: 403 });
    }, ['description']);
    assert.deepEqual(result.board, expected);
  }
});


test('Jira issue import survives a temporary project metadata failure and reports it', async () => {
  const { fetch } = await import('../models/lib/apiImport/jira.js');
  const { pruneImportDocument } = await import('../models/lib/importParts.js');
  const { jiraPageWarnings } = await import('../models/lib/jiraIssueExtras.js');
  const credentials = { url: 'https://example.test', token: 'fixture' };
  const project = { key: 'DEMO', id: '84', name: 'Search name' };
  const issue = { key: 'DEMO-1', remotelinks: [], fields: { security: null, project, summary: 'Available issue' } };
  const read = status => fetch(credentials, 'DEMO', async url => {
    const path = new URL(url).pathname;
    if (path.endsWith('/search')) return { total: 1, startAt: 0, issues: [issue] };
    assert.equal(path, '/rest/api/2/project/DEMO');
    throw Object.assign(new Error('Project details returned HTTP ' + status), { status });
  }, ['description']);
  const result = await read(503);
  assert.deepEqual(result.issues, [issue]);
  assert.deepEqual(result.board.projectIdentity, project);
  assert.deepEqual(jiraPageWarnings(result), [{ path: '/board', reason: 'Jira project details were temporarily unavailable.' }]);
  assert.deepEqual(jiraPageWarnings(pruneImportDocument(result, ['dates'], 'jira')), []);
  await assert.rejects(() => read(429), /HTTP 429/);
});

test('Jira project import fills sparse details from matching issue records', async () => {
  const { fetch } = await import('../models/lib/apiImport/jira.js');
  const credentials = { url: 'https://example.test', token: 'fixture' };
  const embedded = { key: 'DEMO', id: '84', name: 'Search name', projectTypeKey: 'software',
    projectCategory: { name: 'Research' }, lead: { displayName: 'Earlier lead' } };
  const readBoard = async (details, project = embedded) => (await fetch(credentials, 'DEMO', async url => {
    const path = new URL(url).pathname;
    if (path.endsWith('/search')) return { total: 1, startAt: 0,
      issues: [{ key: 'DEMO-1', remotelinks: [], fields: { security: null, project } }] };
    assert.equal(path, '/rest/api/2/project/DEMO');
    return { key: 'DEMO', ...details };
  }, ['description'])).board;
  assert.deepEqual(await readBoard({ id: 84, name: 'Current name', description: 'Overview' }), {
    name: 'Current name', description: 'Overview', projectCategory: { name: 'Research' },
    projectIdentity: { key: 'DEMO', id: '84', name: 'Current name', projectTypeKey: 'software', leadDisplayName: 'Earlier lead' },
  });
  const lifecycle = {
    archived: true, archivedDate: '2024-01-02T10:00:00Z',
    deleted: true, deletedDate: '2024-01-03T10:00:00Z',
    retentionTillDate: '2024-02-02T10:00:00Z', isPrivate: true,
  };
  const stale = { ...embedded, ...lifecycle, archivedBy: { accountId: 'private' }, deletedBy: { emailAddress: 'secret' } };
  const base = { key: 'DEMO', id: '84', name: 'Search name', projectTypeKey: 'software', leadDisplayName: 'Earlier lead' };
  assert.deepEqual((await readBoard({ id: 84 }, stale)).projectIdentity, { ...base, ...lifecycle });
  const restored = { archived: false, deleted: false, isPrivate: false };
  assert.deepEqual((await readBoard({ id: 84, ...restored }, stale)).projectIdentity, { ...base, ...restored });
  assert.equal((await readBoard({ id: 84, projectCategory: null })).projectCategory, undefined);
  assert.equal((await readBoard({ id: 84, lead: null })).projectIdentity.leadDisplayName, undefined);
  assert.equal((await readBoard({ id: 84, lead: { displayName: 'Current lead' } })).projectIdentity.leadDisplayName, 'Current lead');
  assert.deepEqual(await readBoard({ id: 92, description: 'Unrelated project', lead: { displayName: 'Unrelated lead' } }), {
    name: 'Search name', projectCategory: { name: 'Research' },
    projectIdentity: { key: 'DEMO', id: '84', name: 'Search name', projectTypeKey: 'software',
      leadDisplayName: 'Earlier lead' },
  });
});

test('Jira reads a project lead when search returns other project metadata only', async () => {
  const { fetch } = await import('../models/lib/apiImport/jira.js');
  const credentials = { url: 'https://example.test', token: 'fixture' };
  const project = { key: 'DEMO', id: '84', description: 'Overview', projectCategory: null, issueTypes: [] };
  const board = (await fetch(credentials, 'DEMO', async url => {
    const path = new URL(url).pathname;
    if (path.endsWith('/search')) return { total: 1, startAt: 0,
      issues: [{ key: 'DEMO-1', remotelinks: [], fields: { security: null, project } }] };
    assert.equal(path, '/rest/api/2/project/DEMO');
    return { ...project, lead: { displayName: 'Casey Patel' } };
  }, ['description'])).board;
  assert.equal(board.projectIdentity.leadDisplayName, 'Casey Patel');
});

test('Jira Data Center imports previous project keys from the project expansion', async () => {
  const { fetch } = await import('../models/lib/apiImport/jira.js');
  const credentials = { url: 'https://example.test', token: 'fixture' };
  const project = { key: 'DEMO', id: '84', description: 'Overview', projectCategory: null, issueTypes: [], lead: null };
  const board = (await fetch(credentials, 'DEMO', async url => {
    const { pathname, searchParams } = new URL(url);
    if (pathname.endsWith('/search')) return { total: 1, startAt: 0,
      issues: [{ key: 'DEMO-1', remotelinks: [], fields: { security: null, project } }] };
    assert.equal(pathname, '/rest/api/2/project/DEMO');
    assert.equal(searchParams.get('expand'), 'projectKeys');
    return { ...project, projectKeys: ['DEMO', 'older', 'OLDER', 'OLD_2', ' A ', 42] };
  }, ['description'])).board;
  assert.deepEqual(board.projectIdentity.previousKeys, ['OLDER', 'OLD_2']);
});

test('Jira import through a former project key uses only verified current project metadata', async () => {
  const { fetch } = await import('../models/lib/apiImport/jira.js');
  const credentials = { url: 'https://example.test', token: 'fixture' };
  const current = { key: 'NEW', id: '84', description: 'Current overview' };
  const readBoard = async (embedded, details) => (await fetch(credentials, 'OLD', async url => {
    const { pathname, searchParams } = new URL(url);
    if (pathname.endsWith('/search')) return { total: embedded.length, startAt: 0,
      issues: embedded.map((project, index) => ({ key: 'NEW-' + (index + 1), remotelinks: [], fields: { security: null, project } })) };
    assert.equal(pathname, '/rest/api/2/project/OLD');
    assert.equal(searchParams.get('expand'), 'projectKeys');
    return details;
  }, ['description'])).board;
  const details = { key: 'NEW', id: '84', projectKeys: ['NEW', 'OLD'], name: 'Current board' };
  assert.deepEqual(await readBoard([current], details), {
    description: 'Current overview', name: 'Current board',
    projectIdentity: { key: 'NEW', id: '84', name: 'Current board', previousKeys: ['OLD'] },
  });
  assert.equal((await readBoard([], details)).projectIdentity.key, 'NEW');
  assert.equal((await readBoard([current], { ...details, id: '92' }))?.projectIdentity, undefined);
  assert.equal((await readBoard([current, { key: 'OTHER', id: '92' }], details))?.projectIdentity, undefined);
  assert.equal((await readBoard([current], { ...details, projectKeys: ['NEW'] }))?.projectIdentity, undefined);
});

test('Jira Data Center imports role details through confirmed project and role IDs', async () => {
  const { fetch } = await import('../models/lib/apiImport/jira.js');
  const credentials = { url: 'https://example.test', token: 'fixture' };
  const roles = {
    Reviewers: 'https://example.test/jira/rest/api/2/project/84/role/11',
    Builders: '/rest/api/2/project/DEMO/role/12',
    Maintainers: '/rest/api/2/project/84/role/15',
    Other: '/rest/api/2/project/OTHER/role/13',
    AbsoluteWithCredentials: 'https://user:pass@example.test/rest/api/2/project/84/role/14',
  };
  for (const available of [true, false]) {
    const calls = [];
    const result = await fetch(credentials, 'DEMO', async url => {
      const { pathname } = new URL(url);
      calls.push(pathname);
      if (pathname.endsWith('/search')) return { total: 0, startAt: 0, issues: [] };
      if (pathname.endsWith('/project/DEMO')) return { key: 'DEMO', id: '84' };
      if (pathname === '/rest/api/2/project/84/notificationscheme') return undefined;
      if (pathname === '/rest/api/2/project/84/permissionscheme') return undefined;
      if (pathname === '/rest/api/2/project/84/issuesecuritylevelscheme') return undefined;
      if (pathname === '/rest/api/2/project/84/role') {
        if (!available) throw Object.assign(new Error('Forbidden'), { status: 403 });
        return roles;
      }
      if (pathname === '/rest/api/2/project/84/role/11') return {
        id: 11, name: 'Reviewers', description: 'Reviews changes', actors: [{ name: 'private' }],
        self: '/rest/api/2/project/DEMO/role/11',
      };
      if (pathname === '/rest/api/2/project/84/role/15') {
        throw Object.assign(new Error('Forbidden'), { status: 403 });
      }
      assert.equal(pathname, '/rest/api/2/project/84/role/12');
      return { id: 12, name: 'Builders', description: 'Wrong project', self: '/rest/api/2/project/OTHER/role/12' };
    }, ['description', 'people']);
    assert.equal(calls.length, available ? 9 : 6);
    assert.deepEqual(result.board.projectIdentity.roles, available ? [
      { id: '11', name: 'Reviewers', description: 'Reviews changes' }, { id: '12', name: 'Builders' },
      { id: '15', name: 'Maintainers' },
    ] : undefined);
  }
});

test('Jira project identity keeps valid management settings and ignores invalid values', async () => {
  const { jiraProjectIdentity } = require('../models/lib/jiraProjectIdentity.js');
  assert.deepEqual(jiraProjectIdentity({ key: 'DEMO', style: 'NEXT_GEN', simplified: true, name: 'Source name' }),
    { key: 'DEMO', style: 'NEXT_GEN', simplified: true, name: 'Source name' });
  assert.deepEqual(jiraProjectIdentity({ key: 'DEMO', style: 'next gen', simplified: 'false', name: 'invalid\nname', leadDisplayName: 'invalid\nlead' }),
    { key: 'DEMO' });
  assert.deepEqual(jiraProjectIdentity({ key: 'DEMO', isPrivate: 1, archived: 'true',
    archivedDate: '2024-01-02T10:00:00Z', deleted: true, deletedDate: 'invalid',
    retentionTillDate: '2023-02-29T10:00:00Z' }), { key: 'DEMO', deleted: true });
  for (const totalIssueCount of [-1, 1.5, '2', Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    const insight = { totalIssueCount, lastIssueUpdateTime: '2021-02-29T05:37:05Z' };
    assert.deepEqual(jiraProjectIdentity({ key: 'DEMO', insight }), { key: 'DEMO' });
  }
  for (const url of ['https://user:password@projects.example.test/', 'javascript:example()', '/demo', 'https://']) {
    assert.deepEqual(jiraProjectIdentity({ key: 'DEMO', url, assigneeType: 'INVALID' }), { key: 'DEMO' });
  }
});


test('Jira status catalog retains distinct evidence and strips malformed records', () => {
  const { jiraProjectStatuses } = require('../models/lib/jiraProjectStatuses');
  assert.deepEqual(jiraProjectStatuses([
    { id: 18, category: 'done', name: 'Released', description: 'Release shipped', self: 'ignored' },
    { id: '18', category: 'done', name: 'Released', description: 'Release shipped' },
    { id: '18', category: 'new', name: 'Reopened' },
    { id: 'x', category: 'done' },
    { id: '3', category: 'bad' },
  ]), [
    { id: '18', category: 'done', name: 'Released', description: 'Release shipped' },
    { id: '18', category: 'new', name: 'Reopened' },
  ]);
});


test('Jira Scrum import reads workflow statuses in an empty project', async () => {
  const { fetch } = await import('../models/lib/apiImport/jira.js');
  const credentials = { url: 'https://example.test', token: 'fixture' };
  const result = await fetch(credentials, 'DEMO', async url => {
    const path = new URL(url).pathname;
    if (path.endsWith('/search')) return { total: 0, startAt: 0, issues: [] };
    if (path.endsWith('/versions')) return [];
    if (path.endsWith('/board')) return { isLast: true, startAt: 0, values: [] };
    assert.equal(path, '/rest/api/2/project/DEMO/statuses');
    return [
      { id: '4', name: 'Bug', statuses: [{ id: '18', name: 'Released', description: 'Release shipped', statusCategory: { key: 'done', name: 'Done' } }] },
      { id: 5, name: 'Task', statuses: [{ id: '18', name: 'Released', statusCategory: { key: 'done' } }] },
    ];
  }, ['scrum']);
  assert.deepEqual(result.issues, []);
  assert.deepEqual(result.jiraProjectStatuses, [
    { id: '18', category: 'done', name: 'Released', issueTypeId: '4', issueTypeName: 'Bug', description: 'Release shipped', categoryName: 'Done' },
    { id: '18', category: 'done', name: 'Released', issueTypeId: '5', issueTypeName: 'Task' },
  ]);
});

test('Jira Cloud import preserves the confirmed company-managed issue type scheme', async () => {
  const { fetch } = await import('../models/lib/apiImport/jira.js');
  const credentials = { url: 'https://jira.atlassian.net', username: 'admin@example.test', token: 'fixture' };
  const expected = { id: '99', name: 'Engineering issue types', description: 'Project scheme',
    defaultIssueTypeId: '7', isDefault: false };
  for (const mode of ['match', 'mapping-denied', 'mapping-foreign', 'mapping-repeat',
    'other-project', 'denied', 'partial', 'duplicate', 'team-managed', 'not-selected', 'embedded', 'embedded-denied', 'embedded-mismatch', 'count-mismatch']) {
    let calls = 0;
    const result = await fetch(credentials, 'DEMO', async address => {
      const url = new URL(address);
      if (url.pathname.endsWith('/search/jql')) return { issues: [], isLast: true };
      if (url.pathname.endsWith('/versions') || url.pathname.endsWith('/statuses')) return [];
      if (url.pathname.endsWith('/board')) return { values: [], startAt: 0, isLast: true };
      if (url.pathname === '/rest/api/3/project/DEMO') return {
        key: 'DEMO', id: '84', name: 'Engineering', simplified: mode === 'team-managed',
        ...(mode.startsWith('embedded') ? { issueTypeScheme: expected } : {}),
      };
      if (url.pathname === '/rest/api/3/project/84/avatars') return undefined;
      if (url.pathname === '/rest/api/3/project/84/hierarchy') return undefined;
      if (url.pathname === '/rest/api/3/issuetypescheme/mapping') {
        assert.equal(url.searchParams.get('issueTypeSchemeId'), expected.id);
        const startAt = Number(url.searchParams.get('startAt'));
        assert.ok([0, 1].includes(startAt));
        if (mode === 'mapping-denied' && startAt) throw Object.assign(new Error('Forbidden'), { status: 403 });
        return { isLast: startAt === 1, startAt, total: 2, values: [{
          issueTypeSchemeId: mode === 'mapping-foreign' && startAt ? '100' : expected.id,
          issueTypeId: startAt && mode !== 'mapping-repeat' ? '9' : '7',
        }] };
      }
      if (url.pathname === '/rest/api/3/workflowscheme/project') return { values: [] };
      if (url.pathname === '/rest/api/3/priority/search') throw Object.assign(new Error('Forbidden'), { status: 403 });
      assert.equal(url.pathname, '/rest/api/3/issuetypescheme/project');
      assert.deepEqual(url.searchParams.getAll('projectId'), ['84']);
      calls++;
      if (['denied', 'embedded-denied'].includes(mode)) throw Object.assign(new Error('Forbidden'), { status: 403 });
      const row = { projectIds: [mode === 'other-project' ? '123' : 84], issueTypeScheme: {
        ...expected, ...(mode === 'embedded-mismatch' ? { id: '100' } : {}), extra: 'ignored',
      } };
      return { isLast: mode !== 'partial', startAt: 0, total: mode === 'count-mismatch' ? 2 : 1,
        values: mode === 'duplicate' ? [row, row] : [row] };
    }, mode === 'not-selected' ? ['description'] : ['description', 'scrum']);
    assert.equal(calls, ['team-managed', 'not-selected'].includes(mode) ? 0 : 1, mode);
    const scheme = ['match', 'embedded'].includes(mode) ? { ...expected, issueTypeIds: ['7', '9'] }
      : (mode.startsWith('mapping-') || mode.startsWith('embedded-')) ? expected : undefined;
    assert.deepEqual(result.board.projectIdentity.issueTypeScheme, scheme, mode);
  }
});

test('Jira Cloud imports the project screen scheme and complete issue type mappings', async () => {
  const { fetch } = await import('../models/lib/apiImport/jira.js');
  const credentials = { url: 'https://jira.atlassian.net', username: 'admin@example.test', token: 'fixture' };
  const expected = { id: '98', name: 'Engineering screens', description: 'Project screens' };
  const first = { issueTypeId: 'default', screenSchemeId: '10' };
  const second = { issueTypeId: '7', screenSchemeId: '11' };
  const root = '/rest/api/3/issuetypescreenscheme';
  for (const mode of ['complete', 'tabs-denied', 'fields-denied', 'wrong-screen', 'denied', 'wrong-project', 'mapping-denied', 'wrong-scheme', 'duplicate', 'team-managed', 'not-selected', 'embedded-header', 'embedded-mappings', 'embedded-mismatch', 'embedded-screens', 'embedded-missing-screen', 'embedded-complete']) {
    const offsets = [];
    const embeddedScreens = ['embedded-screens', 'embedded-missing-screen', 'embedded-complete'].includes(mode);
    const detailMode = embeddedScreens || ['complete', 'tabs-denied', 'fields-denied', 'wrong-screen', 'embedded-header', 'embedded-mappings', 'embedded-screens'].includes(mode);
    const screenSchemes = [
      { id: '10', name: 'Default scheme', screens: { default: '101' } },
      { id: '11', name: 'Review scheme', screens: { default: '101', edit: '102' } },
    ];
    const screens = [{ id: '101', name: 'General' }, { id: '102', name: 'Review' }];
    const fields = [{ id: 'summary', name: 'Summary' }, { id: 'customfield_51', name: 'Risk' }];
    let associations = 0;
    const result = await fetch(credentials, 'DEMO', async address => {
      const url = new URL(address);
      if (url.pathname.endsWith('/search/jql')) return { issues: [], isLast: true };
      if (url.pathname === '/rest/api/3/project/DEMO') return {
        key: 'DEMO', id: '84', name: 'Engineering', simplified: mode === 'team-managed',
        ...(mode.startsWith('embedded') ? { issueTypeScreenScheme: {
          ...expected, ...(mode === 'embedded-mappings' || embeddedScreens ? { issueTypeMappings: [first, second] } : {}),
          ...(embeddedScreens ? { screenSchemes,
            screens: [{ ...screens[0], tabs: [{ id: '9', name: 'Overview',
              ...(mode === 'embedded-screens' ? {} : { fields }),
            }] }, ...(mode === 'embedded-missing-screen' ? [] : [
              mode === 'embedded-complete' ? { ...screens[1], tabs: [] } : screens[1],
            ])],
          } : {}),
        } } : {}),
      };
      if (url.pathname === '/rest/api/3/config/fieldschemes') return undefined;
      if (url.pathname === '/rest/api/3/fieldconfigurationscheme/project') return undefined;
      if (url.pathname === root + '/project') {
        associations++;
        assert.deepEqual(url.searchParams.getAll('projectId'), ['84']);
        if (mode === 'denied') throw Object.assign(new Error('Forbidden'), { status: 403 });
        return { isLast: true, startAt: 0, total: 1, values: [{
          projectIds: [mode === 'wrong-project' ? '85' : '84'], issueTypeScreenScheme: { ...expected, ...(mode === 'embedded-mismatch' ? { id: '99' } : {}), extra: 'ignored' },
        }] };
      }
      if (url.pathname === '/rest/api/3/screenscheme') {
        assert.ok(detailMode && !embeddedScreens);
        assert.deepEqual(url.searchParams.getAll('id'), ['10', '11']);
        const offset = Number(url.searchParams.get('startAt'));
        const scheme = screenSchemes[offset];
        return { isLast: offset === 1, startAt: offset, total: 2, values: [{ ...scheme, id: Number(scheme.id) }] };
      }
      if (url.pathname === '/rest/api/3/screens') {
        if (mode === 'embedded-missing-screen') {
          assert.deepEqual(url.searchParams.getAll('id'), ['102']);
          return { isLast: true, startAt: 0, total: 1, values: [screens[1]] };
        }
        assert.equal(embeddedScreens, false);
        assert.deepEqual(url.searchParams.getAll('id'), ['101', '102']);
        return { isLast: true, startAt: 0, total: 2, values: mode === 'wrong-screen'
          ? [...screens.slice(0, 1), { ...screens[1], id: 100 }] : screens };
      }
      if (/^\/rest\/api\/3\/screens\/10[12]\/tabs$/.test(url.pathname)) {
        assert.equal(url.searchParams.get('projectKey'), 'DEMO');
        assert.notEqual(mode, 'embedded-complete');
        if (embeddedScreens) assert.ok(url.pathname.includes('/102/'));
        if (mode === 'tabs-denied') throw Object.assign(new Error('Forbidden'), { status: 403 });
        return url.pathname.includes('/101/') ? [{ id: 9, name: 'Overview' }] : [];
      }
      if (url.pathname === '/rest/api/3/screens/101/tabs/9/fields') {
        if (embeddedScreens) assert.equal(mode, 'embedded-screens');
        assert.equal(url.searchParams.get('projectKey'), 'DEMO');
        if (mode === 'fields-denied') throw Object.assign(new Error('Forbidden'), { status: 403 });
        return fields;
      }
      assert.equal(url.pathname, root + '/mapping');
      assert.deepEqual(url.searchParams.getAll('issueTypeScreenSchemeId'), ['98']);
      const offset = Number(url.searchParams.get('startAt'));
      offsets.push(offset);
      if (offset && mode === 'mapping-denied') throw Object.assign(new Error('Forbidden'), { status: 403 });
      return { isLast: offset === 1, startAt: offset, total: 2, values: [{
        ...(offset && mode !== 'duplicate' ? second : first),
        issueTypeScreenSchemeId: offset && mode === 'wrong-scheme' ? '99' : '98',
      }] };
    }, mode === 'not-selected' ? ['description'] : ['description', 'custom-fields']);
    assert.equal(associations, embeddedScreens || ['team-managed', 'not-selected', 'embedded-mappings'].includes(mode) ? 0 : 1, mode);
    assert.deepEqual(offsets, (detailMode && !embeddedScreens && mode !== 'embedded-mappings') ||
      ['mapping-denied', 'wrong-scheme', 'duplicate'].includes(mode) ? [0, 1] : [], mode);
    const scheme = detailMode ? { ...expected, issueTypeMappings: [first, second], screenSchemes,
      ...(mode === 'wrong-screen' ? {} : { screens: mode === 'tabs-denied' ? screens : [
        { ...screens[0], tabs: [{ id: '9', name: 'Overview', ...(mode === 'fields-denied' ? {} : { fields }) }] },
        { ...screens[1], tabs: [] },
      ] }),
    }
      : ['mapping-denied', 'wrong-scheme', 'duplicate', 'embedded-mismatch'].includes(mode) ? expected : undefined;
    assert.deepEqual(result.board.projectIdentity.issueTypeScreenScheme, scheme, mode);
  }
});

test('Jira project scheme JSON preserves only distinct valid issue type IDs', () => {
  const { jiraProjectIdentity } = require('../models/lib/jiraProjectIdentity.js');
  const scheme = { id: '99', name: 'Engineering' };
  const read = issueTypeIds => jiraProjectIdentity({ key: 'DEMO',
    issueTypeScheme: { ...scheme, issueTypeIds } }).issueTypeScheme;
  assert.deepEqual(read([]), { ...scheme, issueTypeIds: [] });
  assert.deepEqual(read(['7', '9']), { ...scheme, issueTypeIds: ['7', '9'] });
  for (const invalid of [['7', '7'], ['7', 'invalid'], ['7', null], '7']) {
    assert.deepEqual(read(invalid), scheme);
  }
});

test('Jira Cloud imports project role definitions and falls back when details are unavailable', async () => {
  const { fetch } = await import('../models/lib/apiImport/jira.js');
  const credentials = { url: 'https://jira.atlassian.net', username: 'admin@example.test', token: 'fixture' };
  const expected = { id: '20', name: 'Reviewers', description: 'Reviews changes',
    type: 'DEFAULT', admin: false, default: true, roleConfigurable: true, translatedName: 'Reviewing group' };
  const base = '/rest/api/3/project/84';
  const observers = { id: '22', name: 'Observers' };
  for (const mode of ['details', 'forbidden', 'foreign-project', 'wrong-role', 'embedded',
    'embedded-partial', 'embedded-empty-details', 'empty-details']) {
    const calls = [];
    const result = await fetch(credentials, 'DEMO', async address => {
      const { pathname } = new URL(address);
      if (pathname === '/rest/api/3/project/84/notificationscheme') return undefined;
      if (pathname === '/rest/api/3/project/84/permissionscheme') return undefined;
      if (pathname === '/rest/api/3/project/84/issuesecuritylevelscheme') return undefined;
      if (pathname === base + '/classification-config' || pathname === base + '/classification-level/default') return undefined;
      if (pathname.endsWith('/search/jql')) return { issues: [], isLast: true };
      if (pathname === '/rest/api/3/project/DEMO') return {
        key: 'DEMO', id: '84', ...(mode.startsWith('embedded') ? { roles: {
          Reviewers: base + '/role/20',
          ...(mode === 'embedded-partial' ? { Observers: base + '/role/22' } : {}),
        } } : {}),
      };
      calls.push(pathname);
      if (pathname === base + '/role') return { Reviewers: base + '/role/20' };
      assert.equal(pathname, base + '/roledetails');
      if (['forbidden', 'embedded'].includes(mode)) throw Object.assign(new Error('Forbidden'), { status: 403 });
      if (mode.endsWith('empty-details')) return [];
      return [{ ...expected, id: 20,
        self: `/rest/api/3/project/${mode === 'foreign-project' ? 'OTHER' : 'DEMO'}/role/${mode === 'wrong-role' ? 21 : 20}`,
        actors: [{ name: 'private user' }],
      }];
    }, ['description', 'people']);
    assert.deepEqual(result.board.projectIdentity.roles,
      mode === 'embedded-partial' ? [expected, observers] : [mode === 'details' ? expected : { id: '20', name: 'Reviewers' }], mode);
    assert.deepEqual(calls, [base + '/roledetails', ...(mode === 'details' || mode.startsWith('embedded') ? [] : [base + '/role'])]);
  }
});

test('Jira Cloud and Data Center import only the requested project’s active workflow scheme', async () => {
  const { fetch } = await import('../models/lib/apiImport/jira.js');
  const scheme = { name: 'Engineering workflow', description: 'Project configuration', defaultWorkflow: 'Default workflow',
    issueTypeMappings: { 7: 'Delivery workflow' }, lastModifiedUser: { name: 'private' } };
  const header = { id: '42', name: scheme.name, description: scheme.description };
  for (const [cloud, mode] of [[true, 'match'], [true, 'other'], [true, 'default'],
    [true, 'embedded'], [true, 'embedded-mismatch'], [false, 'embedded'], [false, 'embedded-denied'],
    [false, 'match'], [false, 'draft'], [false, 'denied']]) {
    const version = cloud ? 3 : 2;
    const base = `/rest/api/${version}`;
    const credentials = { url: cloud ? 'https://jira.atlassian.net' : 'https://jira.example.test',
      username: 'admin@example.test', token: 'fixture' };
    const result = await fetch(credentials, 'DEMO', async address => {
      const url = new URL(address);
      if (url.pathname === base + '/search/jql') return { issues: [], isLast: true };
      if (url.pathname === base + '/search') return { issues: [], startAt: 0, total: 0 };
      if (url.pathname.endsWith('/versions') || url.pathname.endsWith('/statuses')) return [];
      if (url.pathname.endsWith('/board')) return { values: [], startAt: 0, isLast: true };
      if (url.pathname === base + '/project/DEMO') return { key: 'DEMO', id: '84', name: 'Engineering',
        ...(mode.startsWith('embedded') ? { workflowScheme: header } : {}) };
      if (url.pathname === base + '/project/84/avatars') return undefined;
      if (url.pathname === base + '/issuetypescheme/project') return { values: [], startAt: 0, isLast: true };
      if (url.pathname === base + '/priority/search' || url.pathname === base + '/project/84/priorityscheme') {
        throw Object.assign(new Error('Forbidden'), { status: 403 });
      }
      const data = { ...scheme, ...(mode !== 'default' ? { id: mode === 'embedded-mismatch' ? 43 : 42 } : {}), draft: mode === 'draft' };
      if (cloud) {
        assert.equal(url.pathname, base + '/workflowscheme/project');
        assert.equal(url.searchParams.get('projectId'), '84');
        return { values: [{ projectIds: [mode === 'other' ? '123' : 84], workflowScheme: data }] };
      }
      assert.equal(url.pathname, base + '/project/84/workflowscheme');
      if (['denied', 'embedded-denied'].includes(mode)) throw Object.assign(new Error('Forbidden'), { status: 403 });
      return data;
    }, ['description', 'scrum']);
    const { lastModifiedUser, ...fields } = scheme;
    assert.deepEqual(result.board.projectIdentity.workflowScheme, ['match', 'default', 'embedded'].includes(mode) ? {
      ...fields, ...(mode === 'default' ? {} : { id: '42' }),
      issueTypeMappings: [{ issueTypeId: '7', workflow: 'Delivery workflow' }],
    } : mode.startsWith('embedded') ? header : undefined, mode);
  }
});

test('Jira project priority import preserves scoped Cloud pages and Data Center scheme order', async () => {
  const { fetch } = await import('../models/lib/apiImport/jira.js');
  const urgency = { id: '1', name: 'Urgent', description: 'Requires immediate action', statusColor: '#ff0000' };
  const normal = { id: '2', name: 'Normal' };
  for (const [cloud, mode] of [
    [true, 'match'], [true, 'partial'], [true, 'embedded'], [true, 'embedded-partial'],
    [false, 'match'], [false, 'catalog-denied'], [false, 'embedded'], [false, 'embedded-catalog-denied'],
    [false, 'embedded-mismatch'], [false, 'default-outside-scheme'],
  ]) {
    const base = `/rest/api/${cloud ? 3 : 2}`;
    const credentials = { url: cloud ? 'https://jira.atlassian.net' : 'https://jira.example.test',
      username: 'admin@example.test', token: 'fixture' };
    const embedded = mode.startsWith('embedded') ? [{ id: '2', name: 'Existing name' }, { id: '1' }] : undefined;
    const restrictedScheme = mode === 'embedded-mismatch' ? '50' : '51';
    const result = await fetch(credentials, 'DEMO', async address => {
      const url = new URL(address);
      if (url.pathname === base + '/search/jql') return { issues: [], isLast: true, names: { priority: 'Issue priority' } };
      if (url.pathname === base + '/search') return { issues: [], startAt: 0, total: 0 };
      if (url.pathname.endsWith('/versions') || url.pathname.endsWith('/statuses')) return [];
      if (url.pathname.endsWith('/board')) return { values: [], startAt: 0, isLast: true };
      if (url.pathname === base + '/project/DEMO') return { key: 'DEMO', id: '84', name: 'Engineering',
        ...(embedded ? { priorities: embedded, ...(!cloud ? { prioritySchemeId: restrictedScheme } : {}) } : {}) };
      if (url.pathname === base + '/project/84/avatars') return undefined;
      if (url.pathname === base + '/issuetypescheme/project' || url.pathname === base + '/workflowscheme/project' ||
          url.pathname === base + '/project/84/workflowscheme') throw Object.assign(new Error('Forbidden'), { status: 403 });
      if (cloud) {
        assert.equal(url.pathname, base + '/priority/search');
        assert.equal(url.searchParams.get('projectId'), '84');
        const offset = Number(url.searchParams.get('startAt'));
        assert.ok([0, 1].includes(offset));
        if (offset && ['partial', 'embedded-partial'].includes(mode)) throw Object.assign(new Error('Forbidden'), { status: 403 });
        return { values: [offset ? { ...normal, isDefault: true } : { ...urgency, iconUrl: 'ignored' }],
          startAt: offset, total: 2, isLast: offset === 1 };
      }
      if (url.pathname === base + '/project/84/priorityscheme') return {
        id: 51, name: 'Engineering priorities', optionIds: ['2', '1'],
        defaultOptionId: mode === 'default-outside-scheme' ? '3' : '2',
      };
      assert.equal(url.pathname, base + '/priority');
      if (['catalog-denied', 'embedded-catalog-denied'].includes(mode)) throw Object.assign(new Error('Forbidden'), { status: 403 });
      return [{ ...urgency, isDefault: true }, normal, { id: '3', name: 'Other scheme' }];
    }, ['description', 'scrum']);
    const { priorities, priorityCatalogName, prioritySchemeId } = result.board.projectIdentity;
    assert.deepEqual(priorities, cloud ? (['partial', 'embedded-partial'].includes(mode) ? embedded : [urgency, { ...normal, isDefault: true }])
      : mode === 'embedded-mismatch' ? embedded
        : mode === 'default-outside-scheme' ? [normal, urgency]
        : ['catalog-denied', 'embedded-catalog-denied'].includes(mode) ? [
          { ...(embedded?.[0] || { id: '2' }), isDefault: true }, { id: '1', isDefault: false },
        ] : [{ ...normal, isDefault: true }, { ...urgency, isDefault: false }]);
    if (!cloud) {
      assert.equal(priorityCatalogName, mode === 'embedded-mismatch' ? undefined : 'Engineering priorities');
      assert.equal(prioritySchemeId, restrictedScheme);
    }
  }
});

test('Jira project detail headers preserve embedded records for the same scheme', async () => {
  const { fetch } = await import('../models/lib/apiImport/jira.js');
  const credentials = { url: 'https://jira.atlassian.net', username: 'admin@example.test', token: 'fixture' };
  const association = { issueTypeId: 'default', screenSchemeId: '20' };
  const embedded = {
    issueTypeScheme: { id: '98', name: 'Work types', issueTypeIds: ['7'] },
    issueTypeScreenScheme: { id: '99', name: 'Screens', issueTypeMappings: [association],
      screenSchemes: [{ id: '20', name: 'Operations', screens: { default: '21' } }],
      screens: [{ id: '21', name: 'Submit', tabs: [] }] },
    fieldScheme: { id: '100', name: 'Fields', fieldsCount: 1, fields: [{ id: 'summary' }] },
    fieldConfigurationScheme: { id: '101', name: 'Legacy fields',
      issueTypeMappings: [{ issueTypeId: 'default', fieldConfigurationId: '31' }],
      configurations: [{ id: '31', fields: [{ id: 'summary', isRequired: true }] }] },
    workflowScheme: { id: '102', name: 'Workflow', defaultWorkflow: 'Default workflow',
      issueTypeMappings: [{ issueTypeId: '7', workflow: 'Review' }] },
    issueSecurityScheme: { id: '103', name: 'Security', defaultLevelId: '41',
      levels: [{ id: '41', name: 'Internal' }] },
    permissionScheme: { id: '104', name: 'Permission',
      grants: [{ id: '51', permission: 'BROWSE_PROJECTS', holderType: 'projectRole' }] },
    notificationScheme: { id: '105', name: 'Notification',
      events: [{ id: '61', name: 'Updated', recipientTypes: ['ProjectRole'] }] },
  };
  for (const mode of ['same', 'other', 'changed-count']) {
    const details = Object.fromEntries(Object.entries(embedded).map(([field, scheme]) => [
      field, { id: mode === 'other' ? '199' : scheme.id, name: scheme.name + ' updated' },
    ]));
    if (mode === 'changed-count') details.fieldScheme.fieldsCount = 2;
    const metadataReads = [];
    const result = await fetch(credentials, 'DEMO', async address => {
      const { pathname } = new URL(address);
      if (pathname.endsWith('/changelog')) return { startAt: 0, total: 0, values: [] };
      if (pathname.endsWith('/search/jql')) return { issues: [{ id: '1', key: 'DEMO-1',
        fields: { security: null, summary: 'Issue', project: { id: '84', key: 'DEMO', ...embedded } },
      }], isLast: true };
      if (pathname.endsWith('/project/DEMO')) return { id: '84', key: 'DEMO', ...details };
      if (pathname.endsWith('/board')) return { values: [], startAt: 0, isLast: true };
      if (pathname.endsWith('/versions') || pathname.endsWith('/statuses')) return [];
      if (/\/(issuetypescheme|issuetypescreenscheme|config\/fieldschemes)(?:\/|$)/.test(pathname)) {
        metadataReads.push(pathname);
      }
      return undefined;
    }, ['description', 'custom-fields', 'people', 'scrum']);
    const { issueTypeScheme, issueTypeScreenScheme, fieldScheme } = result.board.projectIdentity;
    assert.deepEqual(issueTypeScheme, mode === 'other' ? details.issueTypeScheme
      : { ...embedded.issueTypeScheme, ...details.issueTypeScheme });
    assert.deepEqual(issueTypeScreenScheme, mode === 'other' ? details.issueTypeScreenScheme
      : { ...embedded.issueTypeScreenScheme, ...details.issueTypeScreenScheme });
    assert.deepEqual(fieldScheme, mode === 'same' ? { ...embedded.fieldScheme, ...details.fieldScheme } : details.fieldScheme);
    for (const key of ['fieldConfigurationScheme', 'workflowScheme', 'issueSecurityScheme', 'permissionScheme', 'notificationScheme']) {
      assert.deepEqual(result.board.projectIdentity[key], mode === 'other' ? details[key]
        : { ...embedded[key], ...details[key] }, key);
    }
    if (mode === 'same') assert.deepEqual(metadataReads, []);
  }
});

test('Jira Cloud retains only a field scheme confirmed for the imported project', async () => {
  const { fetch } = await import('../models/lib/apiImport/jira.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const { jiraProjectIdentity } = require('../models/lib/jiraProjectIdentity.js');
  const credentials = { url: 'https://jira.atlassian.net', username: 'admin@example.test', token: 'fixture' };
  const expected = { id: '98', name: 'Engineering fields', description: 'Project fields', fieldsCount: 2, isDefault: false };
  const fields = [
    { fieldId: 'customfield_51', allowedOperations: ['REMOVE', 'CHANGE_REQUIRED', 'REMOVE'], parameters: { description: 'Risk', isRequired: false, rendererType: 'jira-text-renderer' },
      restrictedToWorkTypes: [7], workTypeParameters: [{ workTypeId: '7', isRequired: true }] },
    { fieldId: 'summary', allowedOperations: ['not a Jira operation'] },
  ];
  for (const mode of ['matched', 'denied', 'wrong-project', 'incomplete', 'team-managed', 'not-selected',
    'denied-details', 'duplicate-field', 'count-mismatch', 'embedded', 'embedded-denied', 'embedded-mismatch']) {
    let calls = 0;
    const offsets = [];
    const result = await fetch(credentials, 'DEMO', async address => {
      const url = new URL(address);
      if (url.pathname.endsWith('/search/jql')) return { issues: [], isLast: true };
      if (url.pathname === '/rest/api/3/project/DEMO') return {
        key: 'DEMO', id: '84', name: 'Engineering', simplified: mode === 'team-managed',
        ...(mode.startsWith('embedded') ? { fieldScheme: expected } : {}),
      };
      if (url.pathname === '/rest/api/3/config/fieldschemes/98/fields') {
        const offset = Number(url.searchParams.get('startAt'));
        offsets.push(offset);
        if (mode === 'denied-details') throw Object.assign(new Error('Forbidden'), { status: 403 });
        return { isLast: offset === 1, startAt: offset, total: mode === 'count-mismatch' ? 3 : 2,
          values: [fields[mode === 'duplicate-field' ? 0 : offset]] };
      }
      if (url.pathname !== '/rest/api/3/config/fieldschemes') return undefined;
      calls++;
      assert.equal(url.searchParams.get('projectId'), '84');
      if (['denied', 'embedded-denied'].includes(mode)) throw Object.assign(new Error('Forbidden'), { status: 403 });
      return { isLast: mode !== 'incomplete', startAt: 0, total: 1, values: [{
        ...expected, id: mode === 'embedded-mismatch' ? 99 : 98, matchedFilters: { projectIds: [mode === 'wrong-project' ? 85 : 84] },
        links: { associations: 'https://example.test/ignore' },
      }] };
    }, mode === 'not-selected' ? ['description'] : ['description', 'custom-fields']);
    assert.equal(calls, ['team-managed', 'not-selected'].includes(mode) ? 0 : 1, mode);
    const identity = result.board.projectIdentity;
    const complete = ['matched', 'embedded'].includes(mode);
    const header = ['denied-details', 'duplicate-field', 'count-mismatch', 'embedded-denied', 'embedded-mismatch'].includes(mode);
    assert.deepEqual(offsets, complete || mode === 'duplicate-field' ? [0, 1]
      : ['denied-details', 'count-mismatch'].includes(mode) ? [0] : [], mode);
    const expectedFields = [
      { id: 'customfield_51', allowedOperations: ['REMOVE', 'CHANGE_REQUIRED'], restrictedToWorkTypes: ['7'], parameters: fields[0].parameters,
        workTypeParameters: fields[0].workTypeParameters },
      { id: 'summary' },
    ];
    assert.deepEqual(identity.fieldScheme, complete ? { ...expected, fields: expectedFields }
      : header ? expected : undefined, mode);
    assert.deepEqual(jiraProjectIdentity(JSON.parse(JSON.stringify(identity))), identity, mode);
    const exported = formatters.jira({ board: { title: 'Board' }, items: [], jiraProjectIdentity: identity });
    assert.deepEqual(JSON.parse(JSON.stringify(exported)).board.projectIdentity, identity, mode);
  }
});

test('Jira project import preserves notification events without recipient identities', async () => {
  const { fetch } = await import('../models/lib/apiImport/jira.js');
  const { jiraProjectIdentity } = require('../models/lib/jiraProjectIdentity.js');
  const header = { id: '45', name: 'Engineering notifications', description: 'Project notifications' };
  for (const mode of ['cloud', 'data-center', 'data-center-events', 'denied', 'not-selected',
    'embedded', 'embedded-denied', 'embedded-mismatch', 'embedded-empty']) {
    const cloud = !mode.startsWith('data-center');
    const root = '/rest/api/' + (cloud ? '3' : '2');
    const credentials = { url: cloud ? 'https://jira.atlassian.net' : 'https://jira.example.test',
      username: 'admin@example.test', token: 'fixture' };
    let calls = 0;
    const result = await fetch(credentials, 'DEMO', async address => {
      const url = new URL(address);
      if (url.pathname === root + '/search/jql') return { issues: [], isLast: true };
      if (url.pathname === root + '/search') return { issues: [], startAt: 0, total: 0 };
      if (url.pathname === root + '/project/DEMO') return { key: 'DEMO', id: '84',
        ...(mode.startsWith('embedded') ? { notificationScheme: {
          ...header, ...(mode === 'embedded-empty' ? { events: [] } : {}),
        } } : {}) };
      if (url.pathname !== root + '/project/84/notificationscheme') return undefined;
      calls++;
      assert.equal(url.searchParams.get('expand'), cloud ? 'notificationSchemeEvents' : null);
      if (['denied', 'embedded-denied'].includes(mode)) throw Object.assign(new Error('Forbidden'), { status: 403 });
      return { ...header, id: mode === 'embedded-mismatch' ? 46 : 45,
        ...(cloud || mode === 'data-center-events' ? { notificationSchemeEvents: [{
          event: { id: 1, name: 'Issue created', description: 'New issue' },
          notifications: [
            { notificationType: 'EmailAddress', emailAddress: 'private@example.test' },
            { notificationType: 'User', recipient: 'private-account' },
            { notificationType: 'User', recipient: 'another-account' },
            { notificationType: 'ProjectRole', projectRole: { actors: [{ name: 'private actor' }] } },
          ],
        }] } : {}) };
    }, mode === 'not-selected' ? ['description'] : ['description', 'people']);
    const identity = result.board.projectIdentity;
    assert.equal(calls, ['not-selected', 'embedded-empty'].includes(mode) ? 0 : 1, mode);
    assert.deepEqual(identity.notificationScheme, ['cloud', 'embedded', 'data-center-events'].includes(mode) ? { ...header, events: [
      { id: '1', name: 'Issue created', description: 'New issue',
        recipientTypes: ['EmailAddress', 'User', 'ProjectRole'] },
    ] } : mode === 'embedded-empty' ? { ...header, events: [] }
      : ['data-center', 'embedded-denied', 'embedded-mismatch'].includes(mode) ? header : undefined, mode);
    assert.deepEqual(jiraProjectIdentity(JSON.parse(JSON.stringify(identity))), identity, mode);
  }
});

test('Jira project import preserves assigned permission schemes and redacts grant identities', async () => {
  const { fetch } = await import('../models/lib/apiImport/jira.js');
  const { jiraProjectIdentity } = require('../models/lib/jiraProjectIdentity.js');
  const header = { id: '45', name: 'Engineering permissions', description: 'Project permissions' };
  for (const mode of ['cloud', 'data-center', 'denied', 'duplicate', 'not-selected', 'embedded', 'embedded-denied', 'embedded-mismatch', 'embedded-empty']) {
    const cloud = mode !== 'data-center';
    const root = '/rest/api/' + (cloud ? '3' : '2');
    const credentials = { url: cloud ? 'https://jira.atlassian.net' : 'https://jira.example.test',
      username: 'admin@example.test', token: 'fixture' };
    let calls = 0;
    const result = await fetch(credentials, 'DEMO', async address => {
      const url = new URL(address);
      if (url.pathname === root + '/search/jql') return { issues: [], isLast: true };
      if (url.pathname === root + '/search') return { issues: [], startAt: 0, total: 0 };
      if (url.pathname === root + '/project/DEMO') return { key: 'DEMO', id: '84',
        ...(mode.startsWith('embedded') ? { permissionScheme: {
          ...header, ...(mode === 'embedded-empty' ? { grants: [] } : {}),
        } } : {}) };
      if (url.pathname !== root + '/project/84/permissionscheme') return undefined;
      calls++;
      assert.equal(url.searchParams.get('expand'), 'permissions');
      if (['denied', 'embedded-denied'].includes(mode)) throw Object.assign(new Error('Forbidden'), { status: 403 });
      return { id: mode === 'embedded-mismatch' ? 46 : 45, name: 'Engineering permissions', description: 'Project permissions', permissions: [
        { id: 1, permission: 'BROWSE_PROJECTS', holder: { type: 'projectRole', parameter: 'private-role' } },
        { id: mode === 'duplicate' ? 1 : 2, permission: 'EDIT_ISSUES', holder: {
          type: 'user', parameter: 'private-account', user: { emailAddress: 'private@example.test' },
        } },
      ] };
    }, mode === 'not-selected' ? ['description'] : ['description', 'people']);
    const identity = result.board.projectIdentity;
    assert.equal(calls, ['not-selected', 'embedded-empty'].includes(mode) ? 0 : 1, mode);
    assert.deepEqual(identity.permissionScheme, ['cloud', 'data-center', 'embedded'].includes(mode) ? { ...header, grants: [
      { id: '1', permission: 'BROWSE_PROJECTS', holderType: 'projectRole' },
      { id: '2', permission: 'EDIT_ISSUES', holderType: 'user' },
    ] } : mode === 'embedded-empty' ? { ...header, grants: [] }
      : ['duplicate', 'embedded-denied', 'embedded-mismatch'].includes(mode) ? header : undefined, mode);
    assert.deepEqual(jiraProjectIdentity(JSON.parse(JSON.stringify(identity))), identity, mode);
  }
});

test('Jira Cloud imports the verified hierarchy of a team-managed project', async () => {
  const { fetch } = await import('../models/lib/apiImport/jira.js');
  const { jiraProjectIdentity } = require('../models/lib/jiraProjectIdentity.js');
  const credentials = { url: 'https://jira.atlassian.net', username: 'admin@example.test', token: 'fixture' };
  const expected = [
    { level: 1, name: 'Epic', issueTypes: [{ id: '7', name: 'Delivery epic', avatarId: '10324' }] },
    { level: 0, name: 'Base', issueTypes: [{ id: '9', name: 'Story' }] },
    { level: -1, name: 'Subtask', issueTypes: [] },
  ];
  for (const mode of ['matched', 'style', 'wrong-project', 'duplicate', 'denied', 'classic', 'not-selected']) {
    let calls = 0;
    const result = await fetch(credentials, 'DEMO', async address => {
      const url = new URL(address);
      if (url.pathname.endsWith('/search/jql')) return { issues: [], isLast: true };
      if (url.pathname.endsWith('/versions') || url.pathname.endsWith('/statuses')) return [];
      if (url.pathname.endsWith('/board')) return { values: [], startAt: 0, isLast: true };
      if (url.pathname === '/rest/api/3/project/DEMO') return {
        key: 'DEMO', id: '84',
        ...(mode === 'style' ? { style: 'NEXT_GEN' } : { simplified: mode !== 'classic' }),
      };
      if (url.pathname !== '/rest/api/3/project/84/hierarchy') return undefined;
      calls++;
      if (mode === 'denied') throw Object.assign(new Error('Forbidden'), { status: 403 });
      return { projectId: mode === 'wrong-project' ? 85 : 84, hierarchy: [
        { ...expected[0], issueTypes: [{ name: 'Delivery epic', id: 7, avatarId: 10324 }] },
        { ...expected[1], issueTypes: [{ name: 'Story', id: mode === 'duplicate' ? 7 : 9 }] },
        expected[2],
      ] };
    }, mode === 'not-selected' ? ['description'] : ['description', 'scrum']);
    assert.equal(calls, ['classic', 'not-selected'].includes(mode) ? 0 : 1, mode);
    const identity = result.board.projectIdentity;
    assert.deepEqual(identity.hierarchy, ['matched', 'style'].includes(mode) ? expected : undefined, mode);
    assert.deepEqual(jiraProjectIdentity(JSON.parse(JSON.stringify(identity))), identity, mode);
  }
});

test('Jira Cloud software import preserves project feature states and dependencies', async () => {
  const { fetch } = await import('../models/lib/apiImport/jira.js');
  const { jiraProjectIdentity } = require('../models/lib/jiraProjectIdentity.js');
  const credentials = { url: 'https://jira.atlassian.net', username: 'admin@example.test', token: 'fixture' };
  const expected = [{ id: 'jsw.classic.backlog', name: 'Backlog', description: 'Plan work',
    state: 'DISABLED', prerequisites: ['jsw.classic.board'], toggleLocked: false }];
  for (const mode of ['matched', 'foreign', 'duplicate', 'denied', 'business', 'not-selected']) {
    let calls = 0;
    const result = await fetch(credentials, 'DEMO', async address => {
      const url = new URL(address);
      if (url.pathname.endsWith('/search/jql')) return { issues: [], isLast: true };
      if (url.pathname.endsWith('/versions') || url.pathname.endsWith('/statuses')) return [];
      if (url.pathname.endsWith('/board')) return { values: [], startAt: 0, isLast: true };
      if (url.pathname === '/rest/api/3/project/DEMO') return {
        key: 'DEMO', id: '84', projectTypeKey: mode === 'business' ? 'business' : 'software',
      };
      if (url.pathname !== '/rest/api/3/project/84/features') return undefined;
      calls++;
      if (mode === 'denied') throw Object.assign(new Error('Forbidden'), { status: 403 });
      const row = { projectId: mode === 'foreign' ? 85 : 84, feature: 'jsw.classic.backlog',
        localisedName: 'Backlog', localisedDescription: 'Plan work', state: 'DISABLED',
        prerequisites: ['jsw.classic.board'], toggleLocked: false, imageUri: 'https://example.test/ignore.svg' };
      return { features: mode === 'duplicate' ? [row, row] : [row] };
    }, mode === 'not-selected' ? ['description'] : ['description', 'scrum']);
    assert.equal(calls, ['business', 'not-selected'].includes(mode) ? 0 : 1, mode);
    const identity = result.board.projectIdentity;
    assert.deepEqual(identity.features, mode === 'matched' ? expected : undefined, mode);
    assert.deepEqual(jiraProjectIdentity(JSON.parse(JSON.stringify(identity))), identity, mode);
  }
});

test('Jira project import preserves issue security level definitions without membership', async () => {
  const { fetch } = await import('../models/lib/apiImport/jira.js');
  const { jiraProjectIdentity } = require('../models/lib/jiraProjectIdentity.js');
  const level = { id: '21', name: 'Reporter Only', description: 'Limited visibility' };
  const expected = { id: '45', name: 'Project issue security', defaultLevelId: '21' };
  for (const mode of ['cloud', 'data-center', 'denied', 'duplicate', 'not-selected', 'embedded', 'embedded-denied', 'embedded-mismatch', 'embedded-empty']) {
    const cloud = mode !== 'data-center';
    const root = '/rest/api/' + (cloud ? '3' : '2');
    const credentials = { url: cloud ? 'https://jira.atlassian.net' : 'https://jira.example.test',
      username: 'admin@example.test', token: 'fixture' };
    let calls = 0;
    const result = await fetch(credentials, 'DEMO', async address => {
      const url = new URL(address);
      if (url.pathname === root + '/search/jql') return { issues: [], isLast: true };
      if (url.pathname === root + '/search') return { issues: [], startAt: 0, total: 0 };
      if (url.pathname === root + '/project/DEMO') return { key: 'DEMO', id: '84',
        ...(mode.startsWith('embedded') ? { issueSecurityScheme: {
          ...expected, ...(mode === 'embedded-empty' ? { levels: [] } : {}),
        } } : {}) };
      if (url.pathname !== root + '/project/84/issuesecuritylevelscheme') return undefined;
      calls++;
      if (['denied', 'embedded-denied'].includes(mode)) throw Object.assign(new Error('Forbidden'), { status: 403 });
      return { id: mode === 'embedded-mismatch' ? 46 : 45, name: expected.name, defaultSecurityLevelId: 21,
        levels: [{ ...level, members: [{ accountId: 'private-account' }] },
          ...(mode === 'duplicate' ? [level] : [])] };
    }, mode === 'not-selected' ? ['description'] : ['description', 'people']);
    assert.equal(calls, ['not-selected', 'embedded-empty'].includes(mode) ? 0 : 1, mode);
    const identity = result.board.projectIdentity;
    assert.deepEqual(identity.issueSecurityScheme, ['cloud', 'data-center', 'embedded'].includes(mode) ? { ...expected, levels: [level] }
      : mode === 'embedded-empty' ? { ...expected, levels: [] }
      : ['duplicate', 'embedded-denied', 'embedded-mismatch'].includes(mode) ? expected : undefined, mode);
    assert.deepEqual(jiraProjectIdentity(JSON.parse(JSON.stringify(identity))), identity, mode);
  }
});

test('Jira Cloud imports issues and available roles when optional project schemes reject the read', async () => {
  const { fetch } = await import('../models/lib/apiImport/jira.js');
  const credentials = { url: 'https://jira.atlassian.net', username: 'admin@example.test', token: 'fixture' };
  const path = '/rest/api/3/project/84';
  const unavailable = new Map([
    [path + '/issuesecuritylevelscheme', 400],
    [path + '/permissionscheme', 403],
    [path + '/notificationscheme', 404],
    [path + '/roledetails', 400],
  ]);
  const seen = new Set();
  const result = await fetch(credentials, 'DEMO', async address => {
    const { pathname } = new URL(address);
    if (unavailable.has(pathname)) {
      seen.add(pathname);
      throw Object.assign(new Error('Unavailable metadata'), { status: unavailable.get(pathname) });
    }
    if (pathname.endsWith('/search/jql')) return { issues: [{
      id: '106', key: 'DEMO-1', fields: { security: null, summary: 'Imported issue', project: { id: '84', key: 'DEMO' } },
    }], isLast: true };
    if (pathname === '/rest/api/3/project/DEMO') return { id: '84', key: 'DEMO', name: 'Engineering' };
    if (pathname === path + '/role') return { Reviewers: path + '/role/20' };
    return undefined;
  }, ['description', 'people']);
  assert.deepEqual(seen, new Set(unavailable.keys()));
  assert.deepEqual(result.issues.map(issue => issue.key), ['DEMO-1']);
  assert.deepEqual(result.board.projectIdentity, {
    id: '84', key: 'DEMO', name: 'Engineering', roles: [{ id: '20', name: 'Reviewers' }],
  });
});

test('Jira Cloud preserves project classification metadata and keeps issues when a read is denied', async () => {
  const { fetch } = await import('../models/lib/apiImport/jira.js');
  const { jiraProjectIdentity } = require('../models/lib/jiraProjectIdentity.js');
  const credentials = { url: 'https://jira.atlassian.net', username: 'admin@example.test', token: 'fixture' };
  const level = { id: 'ari:cloud:platform::classification-tag/5bfa70f7-4af1-44f5-9e12-1ce185f15a38',
    name: 'Restricted', rank: 1, status: 'published', color: 'RED',
    description: 'Restricted data', guideline: 'Use only for project work.',
    guidelineADF: JSON.stringify({ type: 'doc', version: 1, content: [{ type: 'paragraph',
      content: [{ type: 'text', text: 'Use only for project work.', marks: [{ type: 'strong' }] }] }] }) };
  const orgLevel = { id: 'ari:cloud:platform::classification-tag/a82d653e-1035-4aa2-b9de-4265511fd487', name: 'Confidential' };
  for (const mode of ['available', 'denied', 'duplicate', 'not-selected', 'fallback', 'unset',
    'partial', 'partial-invalid', 'partial-denied', 'partial-unset', 'embedded', 'embedded-denied', 'embedded-unset']) {
    let calls = 0;
    let fallbackCalls = 0;
    const result = await fetch(credentials, 'DEMO', async address => {
      const { pathname } = new URL(address);
      if (pathname.endsWith('/search/jql')) return { issues: [{ id: '106', key: 'DEMO-1',
        fields: { security: null, summary: 'Imported issue', project: { id: '84', key: 'DEMO' } } }], isLast: true };
      if (pathname === '/rest/api/3/project/DEMO') return { id: '84', key: 'DEMO',
        ...(mode.startsWith('embedded') ? { classification: { defaultClassificationLevel: level } } : {}) };
      if (pathname === '/rest/api/3/project/84/classification-level/default') {
        fallbackCalls++;
        if (['denied', 'partial-denied'].includes(mode)) throw Object.assign(new Error('Forbidden'), { status: 403 });
        return { classification: { ...level, extra: true } };
      }
      if (pathname !== '/rest/api/3/project/84/classification-config') return undefined;
      calls++;
      if (['denied', 'embedded-denied'].includes(mode)) throw Object.assign(new Error('Forbidden'), { status: 403 });
      if (mode === 'fallback') throw Object.assign(new Error('Unavailable'), { status: 404 });
      if (['unset', 'embedded-unset'].includes(mode)) return { defaultClassificationLevel: null };
      if (mode.startsWith('partial')) return {
        classificationLevels: [level], organizationClassificationLevel: orgLevel, containerOverride: 'ANY',
        ...(mode === 'partial-invalid' ? { defaultClassificationLevel: { id: 'invalid' } } : {}),
        ...(mode === 'partial-unset' ? { defaultClassificationLevel: null } : {}),
      };
      return { classificationLevels: [{ ...level, extra: true }, ...(mode === 'duplicate' ? [level] : [])],
        containerOverride: 'ANY', ...(mode === 'embedded' ? {} : { defaultClassificationLevel: level }),
        organizationClassificationLevel: { ...orgLevel, guidelineADF: 'invalid JSON' } };
    }, mode === 'not-selected' ? ['description'] : ['description', 'people']);
    assert.equal(calls, mode === 'not-selected' ? 0 : 1, mode);
    assert.equal(fallbackCalls, ['fallback', 'denied', 'partial', 'partial-invalid', 'partial-denied'].includes(mode) ? 1 : 0, mode);
    assert.deepEqual(result.issues.map(issue => issue.key), ['DEMO-1']);
    const { projectIdentity } = result.board;
    assert.deepEqual(projectIdentity.classification, (['available', 'duplicate', 'embedded'].includes(mode) || mode.startsWith('partial')) ? {
      ...(mode === 'duplicate' ? {} : { classificationLevels: [level] }),
      ...(['partial-denied', 'partial-unset'].includes(mode) ? {} : { defaultClassificationLevel: level }),
      containerOverride: 'ANY', organizationClassificationLevel: orgLevel,
    } : ['fallback', 'embedded-denied'].includes(mode) ? { defaultClassificationLevel: level } : undefined, mode);
    assert.deepEqual(jiraProjectIdentity(JSON.parse(JSON.stringify(projectIdentity))), projectIdentity, mode);
  }
});

test('Jira project metadata preserves avatar records from Cloud and Data Center', async () => {
  const { fetch } = await import('../models/lib/apiImport/jira.js');
  const { jiraProjectIdentity } = require('../models/lib/jiraProjectIdentity.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const system = { id: 101, isSystemAvatar: true, isSelected: false, isDeletable: false };
  const custom = { id: '102', isSystemAvatar: false, selected: true, isDeletable: true,
    urls: { '48x48': 'https://images.example.test/private?token=sample' }, owner: 'private' };
  const expected = {
    system: [{ id: '101', isSelected: false, isDeletable: false }],
    custom: [{ id: '102', isSelected: true, isDeletable: true }],
  };
  for (const [url, version] of [['https://example.atlassian.net', '3'], ['https://jira.example.test/jira', '2']]) {
    const base = '/rest/api/' + version;
    for (const mode of ['matched', 'denied', 'duplicate', 'contradictory', 'multiple-selected', 'not-selected', 'system-only', 'embedded-partial', 'embedded-denied']) {
      let avatarReads = 0;
      const result = await fetch({ url, username: 'admin@example.test', token: 'fixture' }, 'DEMO',
        async (address, options) => {
          assert.equal(options.method, 'GET');
          const path = new URL(address).pathname;
          if (path === (new URL(url).pathname.replace(/\/$/, '') + base + '/project/84/avatars')) {
            avatarReads++;
            if (mode === 'system-only') return { system: [system] };
            if (mode === 'embedded-partial') return { custom: [custom] };
            if (['denied', 'embedded-denied'].includes(mode)) throw Object.assign(new Error('Forbidden'), { status: 403 });
            return { system: [{ ...system, isSelected: mode === 'multiple-selected' }], custom: [{
              ...custom, ...(mode === 'duplicate' ? { id: '101' } : {}),
              ...(mode === 'contradictory' ? { isSystemAvatar: true } : {}),
            }] };
          }
          if (path.endsWith('/search/jql')) return { issues: [], isLast: true };
          if (path.endsWith('/search')) return { issues: [], startAt: 0, total: 0 };
          if (path.endsWith('/project/DEMO')) return { key: 'DEMO', id: '84', name: 'Demo',
            ...(mode.startsWith('embedded') ? { avatars: { system: [system] } } : {}) };
          if (path.endsWith('/board')) return { values: [], startAt: 0, isLast: true };
          if (path.endsWith('/versions') || path.endsWith('/statuses')) return [];
          return undefined;
        }, mode === 'not-selected' ? ['description'] : ['description', 'scrum']);
      const identity = result.board.projectIdentity;
      assert.equal(avatarReads, mode === 'not-selected' ? 0 : 1);
      assert.deepEqual(identity.avatars, ['matched', 'embedded-partial'].includes(mode) ? expected
        : ['system-only', 'embedded-denied'].includes(mode) ? { system: expected.system } : undefined);
      const exported = formatters.jira({ board: { title: 'Board' }, items: [], jiraProjectIdentity: identity });
      assert.deepEqual(jiraProjectIdentity(exported.board.projectIdentity), identity);
      assert.doesNotMatch(JSON.stringify(exported), /private|token=|images\.example/);
    }
  }
});

test('Jira Cloud falls back to the confirmed legacy field configuration scheme', async () => {
  const { fetch } = await import('../models/lib/apiImport/jira.js');
  const { jiraProjectIdentity } = require('../models/lib/jiraProjectIdentity.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const credentials = { url: 'https://jira.atlassian.net', username: 'admin@example.test', token: 'fixture' };
  const root = '/rest/api/3/fieldconfigurationscheme';
  const base = { id: '98', name: 'Legacy configuration', description: 'Project configuration' };
  const mapping = { fieldConfigurationSchemeId: '98', issueTypeId: 'default', fieldConfigurationId: '51' };
  const field = { id: 'description', isHidden: false, isRequired: true, renderer: 'wiki-renderer', description: 'Enter details' };
  const partialEmbedded = { ...base,
    issueTypeMappings: [{ issueTypeId: 'default', fieldConfigurationId: '51' }, { issueTypeId: '7', fieldConfigurationId: '52' }],
    configurations: [{ id: '51', fields: [field] }],
  };
  for (const mode of ['mapped', 'default', 'wrong-project', 'wrong-scheme', 'denied', 'removed', 'partial', 'modern', 'embedded', 'embedded-denied', 'embedded-mismatch', 'embedded-default', 'embedded-partial']) {
    const calls = [];
    const result = await fetch(credentials, 'DEMO', async address => {
      const url = new URL(address);
      const { pathname, searchParams } = url;
      if (pathname.endsWith('/search/jql')) return { issues: [], isLast: true };
      if (pathname === '/rest/api/3/project/DEMO') return { key: 'DEMO', id: '84', name: 'Demo',
        ...(mode.startsWith('embedded') ? {
          fieldConfigurationScheme: mode === 'embedded-default' ? { isDefault: true }
            : mode === 'embedded-partial' ? partialEmbedded : base,
        } : {}) };
      if (pathname === '/rest/api/3/config/fieldschemes' && mode === 'modern') {
        return { total: 1, startAt: 0, isLast: true, values: [{
          id: '99', name: 'Modern', fieldsCount: 0, matchedFilters: { projectIds: ['84'] },
        }] };
      }
      if (!pathname.startsWith(root) && !pathname.startsWith('/rest/api/3/fieldconfiguration/')) return undefined;
      calls.push(pathname);
      if (pathname === root + '/project') {
        assert.equal(searchParams.get('projectId'), '84');
        if (['denied', 'removed', 'embedded-denied'].includes(mode)) throw Object.assign(new Error('Unavailable'), { status: mode === 'removed' ? 410 : 403 });
        return { startAt: 0, total: 1, isLast: true, values: [{ projectIds: [mode === 'wrong-project' ? '85' : '84'],
          ...(mode === 'default' ? {} : { fieldConfigurationScheme: mode === 'embedded-mismatch' ? { ...base, id: '99' } : base }) }] };
      }
      if (pathname === root + '/mapping') {
        assert.equal(searchParams.get('fieldConfigurationSchemeId'), '98');
        const offset = Number(searchParams.get('startAt'));
        assert.ok([0, 1].includes(offset));
        const values = offset ? [{ ...mapping, issueTypeId: '7',
          fieldConfigurationId: mode === 'embedded-partial' ? '52' : '51', fieldConfigurationSchemeId: mode === 'wrong-scheme' ? '100' : '98' }] : [mapping];
        return { startAt: offset, total: 2, isLast: offset === 1, values };
      }
      assert.equal(pathname, '/rest/api/3/fieldconfiguration/' + (mode === 'embedded-partial' ? '52' : '51') + '/fields');
      return { values: [{ ...field, self: 'ignored' }], startAt: 0, isLast: true, total: mode === 'partial' ? 2 : 1 };
    }, ['description', 'custom-fields']);
    const identity = result.board.projectIdentity;
    assert.equal(calls.length, ['modern', 'embedded-default'].includes(mode) ? 0 : ['partial', 'mapped', 'embedded', 'embedded-partial'].includes(mode) ? 4 : mode === 'wrong-scheme' ? 3 : 1, mode);
    const expected = ['default', 'embedded-default'].includes(mode) ? { isDefault: true }
      : ['wrong-scheme', 'embedded-denied', 'embedded-mismatch'].includes(mode) ? base
      : mode === 'embedded-partial' ? { ...partialEmbedded,
        configurations: [...partialEmbedded.configurations, { id: '52', fields: [field] }],
      } : ['mapped', 'partial', 'embedded'].includes(mode) ? { ...base,
        issueTypeMappings: [{ issueTypeId: 'default', fieldConfigurationId: '51' }, { issueTypeId: '7', fieldConfigurationId: '51' }],
        ...(mode !== 'partial' ? { configurations: [{ id: '51', fields: [field] }] } : {}),
      } : undefined;
    assert.deepEqual(identity.fieldConfigurationScheme, expected, mode);
    const exported = formatters.jira({ board: { title: 'Board' }, items: [], jiraProjectIdentity: identity });
    assert.deepEqual(jiraProjectIdentity(exported.board.projectIdentity), identity);
  }
});

test('the live Jira metadata checker verifies avatars, Cloud classification and both Cloud field scheme APIs', async t => {
  const { default: run } = await import('../releases/live-tests/jira-project-metadata.mjs');
  const level = { id: 'ari:cloud:platform::classification-tag/5bfa70f7-4af1-44f5-9e12-1ce185f15a38', name: 'Restricted' };
  const secrets = ['WEKAN_LIVE_JIRA_URL', 'WEKAN_LIVE_JIRA_TOKEN', 'WEKAN_LIVE_JIRA_PROJECT', 'WEKAN_LIVE_JIRA_USERNAME',
    'WEKAN_LIVE_JIRA_FIELD_SCHEME'];
  const original = Object.fromEntries(secrets.map(name => [name, process.env[name]]));
  t.after(() => {
    for (const [name, value] of Object.entries(original)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });
  for (const name of secrets) delete process.env[name];
  assert.equal(await run({ log() {}, read: () => assert.fail('requested Jira without credentials') }), 'skipped');

  for (const [site, expectedCloud] of [['https://example.atlassian.net', true], ['https://jira.example.test/jira', false]]) {
    Object.assign(process.env, {
      WEKAN_LIVE_JIRA_URL: site, WEKAN_LIVE_JIRA_TOKEN: 'fixture', WEKAN_LIVE_JIRA_USERNAME: 'example@example.test',
      WEKAN_LIVE_JIRA_PROJECT: 'DEMO',
    });
    let checkedCloud = false;
    const runFixture = (selected, hasDefault = true) => run({
      log(message) { assert.doesNotMatch(message, /DEMO|fixture|example/); },
      async read(address, { method }) {
        assert.equal(method, 'GET');
        const { pathname } = new URL(address);
        const mode = process.env.WEKAN_LIVE_JIRA_FIELD_SCHEME;
        const page = values => ({ startAt: 0, total: values.length, isLast: true, values });
        if (mode === 'modern' && pathname.endsWith('/config/fieldschemes')) {
          return page([{ id: '98', name: 'Modern', fieldsCount: 1, matchedFilters: { projectIds: ['84'] } }]);
        }
        if (pathname.endsWith('/config/fieldschemes/98/fields')) {
          return page([{ fieldId: 'customfield_10', restrictedToWorkTypes: ['7'],
            workTypeParameters: [{ workTypeId: '7', ...(hasDefault ? { isRequired: false } : {}) }] }]);
        }
        if (mode === 'legacy' && pathname.endsWith('/fieldconfigurationscheme/project')) {
          return page([{ projectIds: ['84'], fieldConfigurationScheme: { id: '99', name: 'Legacy' } }]);
        }
        if (pathname.endsWith('/fieldconfigurationscheme/mapping')) {
          return page([{ fieldConfigurationSchemeId: '99', issueTypeId: '7', fieldConfigurationId: '51' }]);
        }
        if (pathname.endsWith('/fieldconfiguration/51/fields')) {
          return page([{ id: 'description', ...(hasDefault ? { isRequired: false } : {}) }]);
        }
        if (pathname.endsWith('/search/jql')) return { issues: [], isLast: true };
        if (pathname.endsWith('/search')) return { issues: [], startAt: 0, total: 0 };
        if (pathname.endsWith('/project/DEMO')) return { key: 'DEMO', id: '84', name: 'Demo' };
        if (pathname.endsWith('/avatars')) return { system: [], custom: [{ id: '15', isSelected: selected }] };
        if (pathname.endsWith('/classification-config')) {
          checkedCloud = true;
          return { classificationLevels: [level], defaultClassificationLevel: hasDefault ? level : null,
            organizationClassificationLevel: level };
        }
        if (pathname.endsWith('/board')) return { values: [], startAt: 0, isLast: true };
        if (pathname.endsWith('/versions') || pathname.endsWith('/statuses')) return [];
        return undefined;
      },
    });
    assert.equal(await runFixture(true), 'passed');
    assert.equal(checkedCloud, expectedCloud);
    await assert.rejects(runFixture(false), /selected custom avatar/);
    if (expectedCloud) {
      await assert.rejects(runFixture(true, false), /project default/);
      for (const mode of ['modern', 'legacy']) {
        process.env.WEKAN_LIVE_JIRA_FIELD_SCHEME = mode;
        assert.equal(await runFixture(false), 'passed');
        await assert.rejects(runFixture(false, false), /field scheme did not preserve/);
      }
      delete process.env.WEKAN_LIVE_JIRA_FIELD_SCHEME;
    }
  }
});

test('Jira Cloud attachment visibility check requires anonymous public content and denies the restricted control', async () => {
  const { default: run } = await import('../releases/live-tests/jira-cloud-attachment-visibility.mjs');
  const env = {
    WEKAN_LIVE_JIRA_URL: 'https://fixture.atlassian.net',
    WEKAN_LIVE_JIRA_USERNAME: 'maintainer@example.test',
    WEKAN_LIVE_JIRA_TOKEN: 'fixture-secret',
    WEKAN_LIVE_JIRA_ATTACHMENT_ISSUE: 'APP-7',
    WEKAN_LIVE_JIRA_PUBLIC_ATTACHMENT: '17',
    WEKAN_LIVE_JIRA_RESTRICTED_ATTACHMENT: '18',
  };
  const log = [];
  let anonymousRestricted = { status: 404 };
  let projectStatus = 403;
  let publicStatus = 200;
  let privateStatus = 404;
  const readRequest = async (address, headers, json) => {
    const url = new URL(address);
    assert.equal(url.origin, env.WEKAN_LIVE_JIRA_URL);
    if (json) {
      if (url.pathname === '/rest/api/3/project/HIDDEN') {
        return headers.Authorization ? { status: 200, data: { key: 'HIDDEN' } } : { status: projectStatus };
      }
      if (url.pathname === '/rest/api/3/issue/HIDDEN-3') {
        return headers.Authorization ? { status: 200, data: { key: 'HIDDEN-3',
          fields: { attachment: [{ id: '19', size: 31 }] } } } : { status: 404 };
      }
      assert.equal(url.pathname, '/rest/api/3/issue/APP-7');
      if (!headers.Authorization) return { status: publicStatus, data: { key: 'APP-7' } };
      return { status: 200, data: { key: 'APP-7', fields: { attachment: [
        { id: '17', size: 23 }, { id: '18', size: 25 },
      ] } } };
    }
    assert.equal(url.searchParams.get('redirect'), 'false');
    assert.equal(headers.Range, 'bytes=0-0');
    if (url.pathname === '/rest/api/3/attachment/content/17') return { status: 206, range: 'bytes 0-0/23' };
    if (url.pathname === '/rest/api/3/attachment/content/19') {
      return headers.Authorization ? { status: 206, range: 'bytes 0-0/31' } : { status: privateStatus };
    }
    assert.equal(url.pathname, '/rest/api/3/attachment/content/18');
    return headers.Authorization ? { status: 206, range: 'bytes 0-0/25' } : anonymousRestricted;
  };
  const options = { env, readRequest, log: message => log.push(message) };
  assert.equal(await run(options), 'passed');
  anonymousRestricted = { status: 206, range: 'bytes 0-0/25' };
  await assert.rejects(run(options), /deny an anonymous read/);
  anonymousRestricted = { status: 303 };
  await assert.rejects(run(options), /without redirecting/);
  anonymousRestricted = { status: 403 };
  publicStatus = 404;
  await assert.rejects(run(options), /issue visibility/);
  publicStatus = 200;
  env.WEKAN_LIVE_JIRA_PRIVATE_ISSUE = 'HIDDEN-3';
  await assert.rejects(run(options), /another project/);
  env.WEKAN_LIVE_JIRA_PRIVATE_ATTACHMENT = '19';
  assert.equal(await run(options), 'passed');
  projectStatus = 200;
  await assert.rejects(run(options), /private project/);
  projectStatus = 404;
  privateStatus = 303;
  await assert.rejects(run(options), /without redirecting/);
  privateStatus = 206;
  await assert.rejects(run(options), /deny an anonymous read/);
  assert.doesNotMatch(log.join('\n'), /fixture|maintainer|APP-7|HIDDEN/);
});

test('Jira List Sync plans public-only attachment downloads and retains existing copies', async () => {
  const { parseJira } = await import('../models/lib/externalParsers.js');
  const { jiraPublicSyncAttachments } = await import('../models/lib/apiImport/jira.js');
  const { planMirroredAttachments } = require('../models/lib/listSyncIssueDetails');
  const cloud = 'https://jira.atlassian.net';
  const dc = 'https://jira.example.test/company';
  const valid = { id: '84', filename: 'Example.png', size: 39, content: dc + '/secure/attachment/84/Example.png' };
  const unrelated = { ...valid, id: '85', content: 'https://unrelated.example.test/secure/attachment/85/Example.png' };
  const oversize = { ...valid, id: '86', size: 32 * 1024 * 1024 + 1 };
  const attachments = jiraPublicSyncAttachments([valid, unrelated, oversize], dc);
  assert.deepEqual(attachments.map(file => file.url), [valid.content]);
  const raw = { jiraPublicAttachmentSource: cloud, issues: [{ key: 'DEMO-1', fields: { attachment: [valid] } }] };
  assert.equal(parseJira(raw).tasks[0].attachments, undefined);
  const [task] = parseJira(raw, { forSync: true }).tasks;
  assert.equal(task.attachments[0].url, cloud + '/rest/api/3/attachment/content/84?redirect=false');
  const first = planMirroredAttachments(task, [], 'source', 'jira');
  assert.equal(first.transfers.length, 1);
  assert.equal(first.removeStale, false);
  const old = [{ _id: 'file', meta: { syncUrl: 'jira:84', jiraSyncSourceKey: 'source', jiraSyncRevision: first.transfers[0].revision } }];
  assert.equal(planMirroredAttachments(task, old, 'source', 'jira').changed, false);
  assert.equal(planMirroredAttachments({ attachments: [] }, old, 'source', 'jira').changed, false);
});
