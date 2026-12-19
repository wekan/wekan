'use strict';

const assert = require('node:assert/strict');
const Module = require('node:module');

let scenario;
const clients = [];
class FakeClient {
  constructor(options) {
    this.options = options;
    this.queries = [];
    clients.push(this);
  }
  async connect() {}
  async end() { this.closed = true; }
  async query(sql, params) {
    this.queries.push({ sql, params });
    if (sql.includes('FROM pg_catalog.pg_roles r')) {
      return { rows: [{ read_only: 'on', ...scenario.role }] };
    }
    if (sql.includes('SELECT count(*)::text AS count')) {
      const kind = sql.includes('public.jiraaction') ? 'comments'
        : sql.includes('public.worklog') ? 'worklogs' : 'issues';
      return { rows: [{ count: String(scenario.counts?.[kind] || 0) }] };
    }
    if (sql.includes("e.property_key = 'jira.version'")) {
      return { rows: [{ propertyvalue: scenario.version || '12.0.0' }] };
    }
    if (sql.includes('FROM information_schema.columns')) {
      return { rows: Array.from({ length: 7 }, () => ({
        data_type: scenario.timestampType || 'timestamp with time zone',
      })) };
    }
    if (sql.startsWith('SELECT CASE WHEN octet_length')) {
      const rows = scenario.rows?.(sql, params) || [];
      return { rows: rows.map(row => {
        const record = row === null ? null : JSON.stringify(row);
        return { record: record && Buffer.byteLength(record) <= params[3] ? record : null };
      }) };
    }
    return { rows: [] };
  }
}

const load = Module._load;
Module._load = function (request, parent, isMain) {
  return request === 'pg' ? { Client: FakeClient } : load.call(this, request, parent, isMain);
};
const { listJiraPostgresProjects, readJiraPostgresProject } = require('../server/lib/jiraPostgresSnapshot');
Module._load = load;

const config = { connectionString: 'postgresql://test:test@localhost/jira', timezone: 'UTC', ssl: true };

async function main() {
  scenario = { rows: () => [{ key: 'ABC', name: 'Project' }] };
  assert.deepEqual(await listJiraPostgresProjects(config), [{ id: 'ABC', name: 'Project' }]);
  let client = clients.at(-1);
  assert.equal(client.options.ssl, true);
  assert.ok(client.queries.some(q => q.sql === 'BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY'));
  assert.ok(client.queries.some(q => q.sql === 'COMMIT'));
  assert.ok(client.closed);

  scenario = { rows: (sql, params) => params[2] === 0
    ? Array.from({ length: 32 }, (_, i) => ({ key: `P${i}`, name: `Project ${i}` }))
    : [{ key: 'LAST', name: 'Last project' }] };
  assert.equal((await listJiraPostgresProjects(config)).length, 33);
  assert.deepEqual(clients.at(-1).queries.filter(q => q.sql.startsWith('SELECT CASE'))
    .map(q => q.params[2]), [0, 32]);

  for (const role of [{ can_write: true }, { rolsuper: true }, { has_memberships: true }, { read_only: 'off' }]) {
    scenario = { role };
    await assert.rejects(listJiraPostgresProjects(config), /read-only and unprivileged/);
    assert.ok(clients.at(-1).closed);
    assert.ok(!clients.at(-1).queries.some(q => q.sql.startsWith('BEGIN')));
  }
  scenario = { version: '11.0.0' };
  await assert.rejects(listJiraPostgresProjects(config), /Unsupported Jira database version/);
  assert.ok(clients.at(-1).closed);
  assert.ok(!clients.at(-1).queries.some(q => q.sql === 'COMMIT'));
  scenario = { timestampType: 'timestamp without time zone' };
  await assert.rejects(listJiraPostgresProjects(config), /Unsupported Jira database timestamp schema/);
  assert.ok(clients.at(-1).closed);

  scenario = { rows: () => [null] };
  await assert.rejects(listJiraPostgresProjects(config), /record exceeds/);
  assert.ok(clients.at(-1).closed);
  scenario = { rows: () => [{ key: 'ABC', name: 'x'.repeat(1024 * 1024) }] };
  await assert.rejects(listJiraPostgresProjects(config), /resource limit|record exceeds/);

  await assert.rejects(readJiraPostgresProject(config, "ABC' OR true --"), /Invalid Jira project key/);
  scenario = { rows: sql => sql.includes('FROM public.projectrole r') ? []
    : sql.includes('FROM public.project p WHERE p.pkey')
      ? [{ key: 'ABC', name: 'Empty project', projectTypeKey: 'software' }] : [] };
  const project = await readJiraPostgresProject(config, 'ABC');
  assert.equal(project.board.name, 'Empty project');
  assert.deepEqual(project.issues, []);
  client = clients.at(-1);
  const pageQueries = client.queries.filter(q => q.sql.startsWith('SELECT CASE WHEN octet_length'));
  assert.ok(pageQueries.length > 1);
  assert.ok(pageQueries.every(q => q.params[0] === 'ABC' && !q.sql.includes("'ABC'")));
  assert.ok(pageQueries.every(q => !q.sql.includes('AT TIME ZONE')));

  for (const projectTypeKey of ['service_desk', undefined]) {
    scenario = { rows: sql => sql.includes('FROM public.project p WHERE p.pkey')
      ? [{ key: 'ABC', name: 'Example', projectTypeKey }] : [] };
    await assert.rejects(readJiraPostgresProject(config, 'ABC'), /cannot verify comment visibility/);
    assert.ok(!clients.at(-1).queries.some(q => q.sql.includes('FROM public.jiraaction a') &&
      !q.sql.includes('SELECT count(*)::text AS count')));
  }

  scenario = { counts: { issues: 1, comments: 1, worklogs: 2 }, rows: sql => {
    if (sql.includes('FROM public.projectrole r')) return [{
      id: '2', name: 'Developers', description: 'Project developers',
    }];
    if (sql.includes('FROM public.project p WHERE p.pkey')) return [{
      id: '84', key: 'ABC', name: 'Example', description: 'Project description',
      projectTypeKey: 'software', url: 'https://jira.example.test/projects/ABC',
    }];
    if (sql.includes('FROM public.jiraissue i JOIN public.project p')) return [{
      id: '1', key: 'ABC-1', summary: 'Task', status: 'Doing', archived: 'Y', security: null,
      timespent: 10800, timeestimate: 7200, timeoriginalestimate: 14400, hasRestrictedWorklogs: true,
    }, {
      id: '4', key: 'ABC-4', summary: 'Restricted task', status: 'Doing', security: '7',
    }, {
      id: '6', key: 'ABC-6', summary: 'Unrestricted task', security: null,
      timespent: 7200, timeestimate: 3600, timeoriginalestimate: 10800, hasRestrictedWorklogs: false,
    }, {
      id: '7', key: 'ABC-7', summary: 'No public worklogs', security: null,
      timespent: 3600, timeestimate: 7200, hasRestrictedWorklogs: true,
    }].filter(row => !sql.includes('i.security IS NULL') || row.security === null);
    if (sql.includes('FROM public.label l')) return [{ issue: '1', label: 'release' }];
    if (sql.includes('FROM public.jiraaction a')) return [{
      issue: '1', id: '2', author: 'alice', body: 'Public comment', actionlevel: null, rolelevel: null,
      created: '2026-01-01T12:00:00Z',
    }, {
      issue: '1', id: '5', author: 'alice', body: 'Restricted comment', actionlevel: 'team',
      created: '2026-01-01T12:00:00Z',
    }].filter(row => !sql.includes('a.actionlevel IS NULL') || (!row.actionlevel && !row.rolelevel));
    if (sql.includes('FROM public.worklog w')) return [{
      issue: '1', author: 'alice', body: 'Public work', started: '2026-01-01T12:00:00Z',
      timeworked: 3600, grouplevel: null, rolelevel: null,
    }, {
      issue: '1', author: 'bob', body: 'Group-only work', timeworked: 3600, grouplevel: 'team', rolelevel: null,
    }, {
      issue: '1', author: 'carol', body: 'Role-only work', timeworked: 3600, grouplevel: null, rolelevel: 10000,
    }].filter(row => !sql.includes('w.grouplevel IS NULL AND w.rolelevel IS NULL')
      || (row.grouplevel === null && row.rolelevel === null));
    if (sql.includes('FROM public.fileattachment a')) return [{
      issue: '1', id: '3', filename: 'report.txt', mimetype: 'text/plain', filesize: 10,
    }];
    return [];
  } };
  const mapped = await readJiraPostgresProject(config, 'ABC');
  assert.equal(mapped.board.description, 'Project description');
  assert.equal(mapped.board.projectIdentity.id, '84');
  assert.equal(mapped.board.projectIdentity.projectTypeKey, 'software');
  assert.deepEqual(mapped.board.projectIdentity.roles, [{
    id: '2', name: 'Developers', description: 'Project developers',
  }]);
  assert.equal(mapped.issues[0].wekanArchived, true);
  assert.deepEqual(mapped.issues.map(row => row.key), ['ABC-1', 'ABC-6', 'ABC-7']);
  assert.deepEqual(mapped.issues[0].fields.labels, ['release']);
  assert.equal(mapped.issues[0].fields.comment.comments[0].body, 'Public comment');
  assert.deepEqual(mapped.issues[0].fields.worklog.worklogs, [{
    author: { name: 'alice' }, comment: 'Public work', started: '2026-01-01T12:00:00Z',
    timeSpentSeconds: 3600,
  }]);
  assert.equal(mapped.issues[0].fields.timespent, 3600);
  assert.equal(mapped.issues[0].fields.timeestimate, null);
  assert.equal(mapped.issues[0].fields.timeoriginalestimate, 14400);
  assert.equal(mapped.issues[1].fields.timespent, 7200);
  assert.equal(mapped.issues[1].fields.timeestimate, 3600);
  assert.equal(mapped.issues[2].fields.timespent, 0);
  assert.equal(mapped.issues[2].fields.timeestimate, null);
  const { jiraTimeTracking } = require('../models/lib/jiraTimeTracking');
  assert.deepEqual(jiraTimeTracking(mapped.issues[0].fields), { original: 4, spent: 1 });
  assert.deepEqual(jiraTimeTracking(mapped.issues[2].fields), { spent: 0 });
  assert.equal(mapped.issues[0].fields.attachment[0].filename, 'report.txt');
  assert.equal(mapped.jiraPostgresRestrictedIssues, 1);
  assert.equal(mapped.jiraPostgresRestrictedComments, 1);
  assert.equal(mapped.jiraPostgresRestrictedWorklogs, 2);
  client = clients.at(-1);
  const restrictedWorklogCount = client.queries.find(q =>
    q.sql.includes('SELECT count(*)::text AS count') && q.sql.includes('FROM public.worklog w'));
  assert.match(restrictedWorklogCount.sql, /i\.security IS NULL/);
  assert.match(restrictedWorklogCount.sql, /w\.grouplevel IS NOT NULL OR w\.rolelevel IS NOT NULL/);
  assert.ok(client.queries.some(q => q.sql.includes('AS "hasRestrictedWorklogs"') &&
    q.sql.includes('w.issueid = i.id') && q.sql.includes('w.grouplevel IS NOT NULL OR w.rolelevel IS NOT NULL')));
  assert.ok(client.queries.some(q => q.sql.includes('i.security IS NULL')));
  assert.ok(client.queries.some(q => q.sql.includes('a.actionlevel IS NULL')));
  assert.ok(!client.queries.some(q => /projectroleactor|audit_log|audit_item|cwd_user/i.test(q.sql)));
  console.log('Jira PostgreSQL snapshot tests passed');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
