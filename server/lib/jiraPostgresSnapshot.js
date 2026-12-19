'use strict';

const { Client } = require('pg');

const MAX_ISSUES = 20000;
const MAX_ROWS = 200000;
const MAX_BYTES = 64 * 1024 * 1024;
const MAX_ROW_BYTES = 1024 * 1024;
const PAGE_SIZE = 32;

const PROJECT_KEY = /^[A-Za-z][A-Za-z0-9_]{0,99}$/;

async function pages(client, query, project, budget, limit = MAX_ROWS) {
  const rows = [];
  for (let offset = 0; offset <= limit; offset += PAGE_SIZE) {
    const result = await client.query(
      `SELECT CASE WHEN octet_length(row_to_json(t)::text) <= $4
        THEN row_to_json(t)::text ELSE NULL END AS record FROM (${query}) t`,
      [project, PAGE_SIZE, offset, MAX_ROW_BYTES],
    );
    for (const { record } of result.rows) {
      if (record === null) throw new Error('A Jira database record exceeds the import limit.');
      budget.bytes += Buffer.byteLength(record);
      if (budget.bytes > MAX_BYTES || ++budget.rows > MAX_ROWS || rows.length >= limit) {
        throw new Error('Jira database import exceeds the resource limit.');
      }
      rows.push(JSON.parse(record));
    }
    if (result.rows.length < PAGE_SIZE) return rows;
  }
  throw new Error('Jira database import exceeds the row limit.');
}

async function count(client, query, project) {
  const result = await client.query(query, [project]);
  const value = Number(result.rows[0]?.count);
  if (!Number.isSafeInteger(value) || value < 0) throw new Error('Invalid Jira database count.');
  return value;
}

async function withSnapshot(config, read) {
  if (!config || typeof config.connectionString !== 'string' || !config.connectionString ||
      typeof config.timezone !== 'string' || !config.timezone) {
    throw new Error('Configure the Jira database connection and its timestamp timezone.');
  }
  const client = new Client({
    connectionString: config.connectionString,
    ssl: config.ssl === true,
    connectionTimeoutMillis: 10000,
    statement_timeout: 30000,
    query_timeout: 35000,
    application_name: 'wekan-jira-import',
  });
  await client.connect();
  try {
    const role = await client.query(`
      SELECT r.rolsuper, r.rolcreatedb, r.rolcreaterole, r.rolreplication, r.rolbypassrls,
        current_setting('default_transaction_read_only') AS read_only,
        EXISTS (SELECT 1 FROM pg_catalog.pg_auth_members m
          WHERE pg_has_role(r.oid, m.roleid, 'MEMBER')) AS has_memberships,
        EXISTS (
          SELECT 1 FROM pg_catalog.pg_class c
          JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
          WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
            AND n.nspname NOT LIKE 'pg_toast%'
            AND CASE WHEN c.relkind IN ('r', 'p', 'v', 'm', 'f')
              THEN has_table_privilege(c.oid, 'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
              ELSE false END
        ) OR EXISTS (
          SELECT 1 FROM pg_catalog.pg_namespace n
          WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
            AND n.nspname NOT LIKE 'pg_toast%'
            AND has_schema_privilege(n.oid, 'CREATE')
        ) OR EXISTS (
          SELECT 1 FROM pg_catalog.pg_class c
          JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
          WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
            AND n.nspname NOT LIKE 'pg_toast%'
            AND CASE WHEN c.relkind = 'S' THEN has_sequence_privilege(c.oid, 'USAGE,UPDATE') ELSE false END
        ) AS can_write
      FROM pg_catalog.pg_roles r WHERE r.rolname = current_user`);
    const account = role.rows[0];
    if (!account || account.rolsuper || account.rolcreatedb || account.rolcreaterole ||
        account.rolreplication || account.rolbypassrls || account.has_memberships ||
        account.read_only !== 'on' || account.can_write) {
      throw new Error('Jira database account must be read-only and unprivileged.');
    }
    await client.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    await client.query("SELECT set_config('search_path', 'pg_catalog,public', true), set_config('TimeZone', $1, true)", [config.timezone]);
    const version = await client.query(`
      SELECT s.propertyvalue FROM public.propertyentry e
      JOIN public.propertystring s ON s.id = e.id WHERE e.property_key = 'jira.version'`);
    if (version.rows.length !== 1 || version.rows[0].propertyvalue !== '12.0.0') {
      throw new Error('Unsupported Jira database version.');
    }
    const timestamps = await client.query(`
      SELECT table_name, column_name, data_type FROM information_schema.columns
      WHERE table_schema = 'public' AND (table_name, column_name) IN (
        ('jiraissue', 'created'), ('jiraissue', 'updated'), ('jiraissue', 'duedate'),
        ('jiraaction', 'created'), ('worklog', 'startdate'), ('changegroup', 'created'),
        ('customfieldvalue', 'datevalue')
      )`);
    if (timestamps.rows.length !== 7 || timestamps.rows.some(row => row.data_type !== 'timestamp with time zone')) {
      throw new Error('Unsupported Jira database timestamp schema.');
    }
    const result = await read(client);
    await client.query('COMMIT');
    return result;
  } finally {
    await client.end();
  }
}

async function listJiraPostgresProjects(config) {
  return withSnapshot(config, async client => {
    const budget = { rows: 0, bytes: 0 };
    const projects = await pages(client, `SELECT p.pkey AS key, p.pname AS name
      FROM public.project p WHERE $1::text IS NULL OR p.pkey = $1
      ORDER BY p.id LIMIT $2 OFFSET $3`, null, budget, 1000);
    if (projects.some(project => !PROJECT_KEY.test(project.key) || typeof project.name !== 'string')) {
      throw new Error('Invalid Jira database project.');
    }
    return projects.map(({ key, name }) => ({ id: key, name }));
  });
}

async function readJiraPostgresProject(config, project) {
  if (typeof project !== 'string' || !PROJECT_KEY.test(project)) throw new Error('Invalid Jira project key.');
  return withSnapshot(config, async client => {
    const budget = { rows: 0, bytes: 0 };
    const restrictedIssues = await count(client, `
      SELECT count(*)::text AS count FROM public.jiraissue i
      JOIN public.project p ON p.id = i.project
      WHERE p.pkey = $1 AND i.security IS NOT NULL`, project);
    const restrictedComments = await count(client, `
      SELECT count(*)::text AS count FROM public.jiraaction a
      JOIN public.jiraissue i ON i.id = a.issueid
      JOIN public.project p ON p.id = i.project
      WHERE p.pkey = $1 AND a.actiontype = 'comment'
        AND (a.actionlevel IS NOT NULL OR a.rolelevel IS NOT NULL)`, project);
    const restrictedWorklogs = await count(client, `
      SELECT count(*)::text AS count FROM public.worklog w
      JOIN public.jiraissue i ON i.id = w.issueid
      JOIN public.project p ON p.id = i.project
      WHERE p.pkey = $1 AND i.security IS NULL
        AND (w.grouplevel IS NOT NULL OR w.rolelevel IS NOT NULL)`, project);
    const projects = await pages(client, `SELECT p.id::text AS id, p.pkey AS key, p.pname AS name,
      p.description, p.url, p.projecttype AS "projectTypeKey"
      FROM public.project p WHERE p.pkey = $1 ORDER BY p.id LIMIT $2 OFFSET $3`, project, budget, 1);
    if (projects.length !== 1) throw new Error('Jira project was not found.');
    if (!['software', 'business'].includes(projects[0].projectTypeKey)) {
      throw new Error('Jira database import cannot verify comment visibility for this project type.');
    }
    const roles = await pages(client, `SELECT r.id::text AS id, r.name, r.description
      FROM public.projectrole r
      WHERE EXISTS (SELECT 1 FROM public.project p WHERE p.pkey = $1)
      ORDER BY r.id LIMIT $2 OFFSET $3`, project, budget, 1000);
    const issueRows = await pages(client, `
      SELECT i.id::text AS id, p.pkey || '-' || i.issuenum AS key, i.summary, i.description, i.environment,
        i.created, i.updated,
        i.duedate::date::text AS duedate, i.timeoriginalestimate, i.timeestimate, i.timespent,
        EXISTS (SELECT 1 FROM public.worklog w WHERE w.issueid = i.id
          AND (w.grouplevel IS NOT NULL OR w.rolelevel IS NOT NULL)) AS "hasRestrictedWorklogs",
        i.reporter, i.assignee, i.creator, i.security::text AS security, i.archived,
        i.votes, i.watches, s.id AS statusid, s.pname AS status, t.id AS issuetypeid, t.pname AS issuetype,
        pr.id AS priorityid, pr.pname AS priority, r.id AS resolutionid, r.pname AS resolution
      FROM public.jiraissue i JOIN public.project p ON p.id = i.project
      LEFT JOIN public.issuestatus s ON s.id = i.issuestatus
      LEFT JOIN public.issuetype t ON t.id = i.issuetype
      LEFT JOIN public.priority pr ON pr.id = i.priority
      LEFT JOIN public.resolution r ON r.id = i.resolution
      WHERE p.pkey = $1 AND i.security IS NULL ORDER BY i.id LIMIT $2 OFFSET $3`, project, budget, MAX_ISSUES);
    const issues = issueRows.map(row => ({
      id: row.id, key: row.key, ...(row.archived === 'Y' ? { wekanArchived: true } : {}),
      fields: {
        summary: row.summary, description: row.description, environment: row.environment,
        project: { key: project, name: projects[0].name },
        status: row.status ? { id: row.statusid, name: row.status } : null,
        issuetype: row.issuetype ? { id: row.issuetypeid, name: row.issuetype } : null,
        priority: row.priority ? { id: row.priorityid, name: row.priority } : null,
        resolution: row.resolution ? { id: row.resolutionid, name: row.resolution } : null,
        security: row.security ? { id: row.security } : null,
        reporter: row.reporter ? { name: row.reporter } : null,
        assignee: row.assignee ? { name: row.assignee } : null,
        creator: row.creator ? { name: row.creator } : null,
        created: row.created, updated: row.updated, duedate: row.duedate,
        timeoriginalestimate: row.timeoriginalestimate,
        timeestimate: row.hasRestrictedWorklogs ? null : row.timeestimate,
        timespent: row.hasRestrictedWorklogs ? 0 : row.timespent,
        votes: { votes: row.votes }, watches: { watchCount: row.watches },
        labels: [], components: [], fixVersions: [], versions: [], issuelinks: [],
        comment: { comments: [] }, worklog: { worklogs: [] }, attachment: [],
      },
    }));
    const byId = new Map(issues.map(issue => [issue.id, issue]));
    const issue = row => {
      const item = byId.get(row.issue);
      if (!item) throw new Error('Jira database references an unknown issue.');
      return item;
    };
    const related = async sql => pages(client, sql, project, budget);
    const labels = await related(`SELECT l.issue::text AS issue, l.label FROM public.label l
      JOIN public.jiraissue i ON i.id = l.issue JOIN public.project p ON p.id = i.project
      WHERE p.pkey = $1 AND i.security IS NULL AND l.fieldid IS NULL ORDER BY l.id LIMIT $2 OFFSET $3`);
    for (const row of labels) issue(row).fields.labels.push(row.label);
    const comments = await related(`SELECT a.issueid::text AS issue, a.id::text AS id, a.author, a.actionbody AS body,
      a.actionlevel, a.rolelevel,
      a.created
      FROM public.jiraaction a JOIN public.jiraissue i ON i.id = a.issueid
      JOIN public.project p ON p.id = i.project
      WHERE p.pkey = $1 AND i.security IS NULL AND a.actiontype = 'comment'
        AND a.actionlevel IS NULL AND a.rolelevel IS NULL ORDER BY a.id LIMIT $2 OFFSET $3`);
    for (const row of comments) issue(row).fields.comment.comments.push({
      id: row.id, body: row.body, author: row.author ? { name: row.author } : null, created: row.created,
    });
    const worklogs = await related(`SELECT w.issueid::text AS issue, w.author, w.worklogbody AS body, w.timeworked,
      w.startdate AS started
      FROM public.worklog w JOIN public.jiraissue i ON i.id = w.issueid
      JOIN public.project p ON p.id = i.project
      WHERE p.pkey = $1 AND i.security IS NULL
        AND w.grouplevel IS NULL AND w.rolelevel IS NULL ORDER BY w.id LIMIT $2 OFFSET $3`);
    for (const row of worklogs) issue(row).fields.worklog.worklogs.push({
      author: row.author ? { name: row.author } : null, comment: row.body, started: row.started, timeSpentSeconds: row.timeworked,
    });
    const { MAX_HOURS } = require('../../models/lib/timeEntries');
    for (const row of issueRows) {
      if (!row.hasRestrictedWorklogs) continue;
      const fields = byId.get(row.id).fields;
      const seconds = fields.worklog.worklogs.reduce((sum, worklog) => {
        const value = worklog.timeSpentSeconds;
        return Number.isSafeInteger(value) && value > 0 && value / 3600 <= MAX_HOURS ? sum + value : sum;
      }, 0);
      if (!Number.isSafeInteger(seconds)) throw new Error('Jira public worklog total exceeds the supported range.');
      fields.timespent = seconds;
    }
    const names = {};
    const custom = await related(`SELECT v.issue::text AS issue, v.customfield::text AS field, c.cfname AS name,
      v.numbervalue, v.textvalue, v.stringvalue, v.datevalue::text AS datevalue, o.customvalue AS option
      FROM public.customfieldvalue v JOIN public.customfield c ON c.id = v.customfield
      JOIN public.jiraissue i ON i.id = v.issue JOIN public.project p ON p.id = i.project
      LEFT JOIN public.customfieldoption o ON o.id::text = v.stringvalue AND o.customfield = v.customfield
      WHERE p.pkey = $1 AND i.security IS NULL ORDER BY v.id LIMIT $2 OFFSET $3`);
    for (const row of custom) {
      const key = `customfield_${row.field}`;
      names[key] = row.name;
      const value = row.option ?? row.textvalue ?? row.stringvalue ?? row.numbervalue ?? row.datevalue;
      const fields = issue(row).fields;
      if (!Object.hasOwn(fields, key)) fields[key] = value;
      else fields[key] = [...(Array.isArray(fields[key]) ? fields[key] : [fields[key]]), value];
    }
    const associations = await related(`SELECT a.source_node_id::text AS issue, a.association_type,
      c.cname AS component, v.vname AS version
      FROM public.nodeassociation a JOIN public.jiraissue i ON i.id = a.source_node_id
      JOIN public.project p ON p.id = i.project
      LEFT JOIN public.component c ON a.sink_node_entity = 'Component' AND c.id = a.sink_node_id
      LEFT JOIN public.projectversion v ON a.sink_node_entity = 'Version' AND v.id = a.sink_node_id
      WHERE p.pkey = $1 AND a.source_node_entity = 'Issue'
        AND i.security IS NULL
        AND a.association_type IN ('IssueComponent', 'IssueFixVersion', 'IssueVersion')
      ORDER BY a.source_node_id, a.association_type, a.sequence, a.sink_node_id LIMIT $2 OFFSET $3`);
    for (const row of associations) {
      const field = { IssueComponent: 'components', IssueFixVersion: 'fixVersions', IssueVersion: 'versions' }[row.association_type];
      const name = row.component ?? row.version;
      if (typeof name !== 'string' || !name) throw new Error('Invalid Jira database association.');
      issue(row).fields[field].push({ name });
    }
    const people = await related(`SELECT a.sink_node_id::text AS issue, a.association_type,
      COALESCE(u.user_key, a.source_name) AS person
      FROM public.userassociation a JOIN public.jiraissue i ON i.id = a.sink_node_id
      JOIN public.project p ON p.id = i.project
      LEFT JOIN public.app_user u ON u.lower_user_name = lower(a.source_name)
      WHERE p.pkey = $1 AND i.security IS NULL AND a.sink_node_entity = 'Issue'
        AND a.association_type IN ('WatchIssue', 'VoteIssue')
      ORDER BY a.sink_node_id, a.association_type, a.source_name LIMIT $2 OFFSET $3`);
    for (const row of people) {
      const target = issue(row);
      if (row.association_type === 'WatchIssue') (target.watchers ||= []).push({ name: row.person });
      else (target.fields.votes.voters ||= []).push({ name: row.person });
    }
    const links = await related(`SELECT l.id::text AS id, l.source::text AS source, l.destination::text AS destination,
      sp.pkey || '-' || s.issuenum AS sourcekey, dp.pkey || '-' || d.issuenum AS destinationkey,
      t.linkname, t.pstyle
      FROM public.issuelink l JOIN public.issuelinktype t ON t.id = l.linktype
      JOIN public.jiraissue s ON s.id = l.source JOIN public.project sp ON sp.id = s.project
      JOIN public.jiraissue d ON d.id = l.destination JOIN public.project dp ON dp.id = d.project
      WHERE (sp.pkey = $1 OR dp.pkey = $1) AND s.security IS NULL AND d.security IS NULL
      ORDER BY l.id LIMIT $2 OFFSET $3`);
    for (const row of links) {
      const source = byId.get(row.source), destination = byId.get(row.destination);
      if (row.pstyle === 'jira_subtask') {
        if (destination) destination.fields.parent = { id: row.source, key: row.sourcekey };
        if (source) (source.fields.subtasks ||= []).push({ id: row.destination, key: row.destinationkey });
      } else {
        if (source) source.fields.issuelinks.push({ id: row.id, type: { name: row.linkname },
          outwardIssue: { id: row.destination, key: row.destinationkey } });
        if (destination) destination.fields.issuelinks.push({ id: row.id, type: { name: row.linkname },
          inwardIssue: { id: row.source, key: row.sourcekey } });
      }
    }
    const remoteLinks = await related(`SELECT l.issueid::text AS issue, l.title, l.url, l.relationship
      FROM public.remotelink l JOIN public.jiraissue i ON i.id = l.issueid
      JOIN public.project p ON p.id = i.project
      WHERE p.pkey = $1 AND i.security IS NULL ORDER BY l.id LIMIT $2 OFFSET $3`);
    for (const row of remoteLinks) (issue(row).remotelinks ||= []).push({
      object: { title: row.title, url: row.url }, relationship: row.relationship,
    });
    const attachments = await related(`SELECT a.issueid::text AS issue, a.id::text AS id, a.filename, a.mimetype, a.filesize
      FROM public.fileattachment a JOIN public.jiraissue i ON i.id = a.issueid
      JOIN public.project p ON p.id = i.project
      WHERE p.pkey = $1 AND i.security IS NULL ORDER BY a.id LIMIT $2 OFFSET $3`);
    for (const row of attachments) issue(row).fields.attachment.push({
      id: row.id, filename: row.filename, mimeType: row.mimetype, size: row.filesize,
    });
    const histories = await related(`SELECT g.issueid::text AS issue, g.id::text AS id, g.author,
      g.created,
      c.id::text AS itemid, c.field, c.fieldtype, c.oldvalue, c.oldstring, c.newvalue, c.newstring
      FROM public.changegroup g JOIN public.changeitem c ON c.groupid = g.id
      JOIN public.jiraissue i ON i.id = g.issueid JOIN public.project p ON p.id = i.project
      WHERE p.pkey = $1 AND i.security IS NULL ORDER BY g.id, c.id LIMIT $2 OFFSET $3`);
    const groups = new Map();
    for (const row of histories) {
      let history = groups.get(row.id);
      if (!history) {
        history = { id: row.id, created: row.created, author: row.author ? { name: row.author } : null, items: [] };
        groups.set(row.id, history);
        const target = issue(row);
        (target.changelog ||= { histories: [], oldestFirst: true }).histories.push(history);
      }
      history.items.push({ field: row.field, fieldtype: row.fieldtype, from: row.oldvalue,
        fromString: row.oldstring, to: row.newvalue, toString: row.newstring });
    }
    return { board: {
      name: projects[0].name,
      description: projects[0].description,
      projectIdentity: {
        id: projects[0].id,
        key: projects[0].key,
        name: projects[0].name,
        projectTypeKey: projects[0].projectTypeKey,
        url: projects[0].url,
        roles,
      },
    }, issues, names, jiraPostgresExport: true,
      jiraPostgresRestrictedIssues: restrictedIssues,
      jiraPostgresRestrictedComments: restrictedComments,
      jiraPostgresRestrictedWorklogs: restrictedWorklogs };
  });
}

module.exports = { listJiraPostgresProjects, readJiraPostgresProject };
