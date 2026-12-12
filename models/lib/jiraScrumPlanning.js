'use strict';
const { jiraEstimateValue, jiraNumericHistoryId, jiraNumericHistoryNames } = require('./jiraEstimateMapping');
const { validJiraResolutionTimestamp } = require('./jiraSyncTextFields');
const { isCalendarDate } = require('./listSyncIssueDueDates');
// Jira sprints, fix versions, rank and epic links as WeKan Scrum planning data
// (docs/Features/Board-Header/Board-Views/Scrum/Scrum-Design.md:
// "Jira mappings use the supplied field schema and explicit user choices, not
// hard-coded customfield_* numbers ... report those gaps; do not claim
// complete Jira preservation").
//
// The planning fields are found by what the export says they are: the field
// schema (search with expand=schema: `schema[id].custom`) or, failing that,
// the field names (expand=names: `names[id]`). What the import makes:
//
//   * a FUTURE or ACTIVE Jira sprint becomes a planned WeKan sprint with its
//     goal and dates. An active sprint is reported as a loss: WeKan's started
//     sprint carries a commitment snapshot taken when it started, and issue
//     search JSON has none, so it is not invented. A CLOSED sprint is
//     reported and not imported, for the same reason (no close snapshot).
//   * a fix version becomes a release: released (with its date) or planned.
//     A card takes EVERY fix version as one of its releases (2026-10-08; it
//     used to keep the first and report the rest). Fix versions still become
//     version: labels too, as before.
//   * the card's sprint is its open (future or active) sprint, the last one
//     listed when there are several.
//   * the rank (Jira's LexoRank string) orders the backlog: backlogRank 1..n
//     in rank order.
//   * a legacy Epic Link names the card's epic: it becomes the card's parent
//     when the epic is imported too. Newer Jira uses `parent`, which the
//     importer already follows.
//
// The result is a native Scrum transfer (models/lib/scrumTransfer.js) keyed by
// Jira ids and issue keys, which the importer remaps and writes like a native
// import (server/lib/scrumTransferImport.js). Pure: tested by
// tests/jiraScrumPlanning.test.cjs.
const { jiraImportListName, jiraScrumMetadata } = require('./jiraScrumMetadata');
const { portableCardReleases } = require('./scrum');

const SCHEMA = {
  sprint: 'com.pyxis.greenhopper.jira:gh-sprint',
  rank: 'com.pyxis.greenhopper.jira:gh-lexo-rank',
  epicLink: 'com.pyxis.greenhopper.jira:gh-epic-link',
};
const NAMES = { sprint: ['sprint'], rank: ['rank'], epicLink: ['epic link'] };

// The planning fields' ids: by schema first, by name otherwise.
function jiraPlanningFields(data) {
  const schema = (data && !Array.isArray(data) && data.schema) || {};
  const names = (data && !Array.isArray(data) && data.names) || {};
  const found = {};
  for (const kind of Object.keys(SCHEMA)) {
    const bySchema = Object.keys(schema).find(id => schema[id] && schema[id].custom === SCHEMA[kind]);
    const byName = Object.keys(names).find(id => typeof names[id] === 'string' &&
      NAMES[kind].includes(names[id].trim().toLowerCase()));
    const id = bySchema || byName;
    if (id && /^customfield_\d+$/.test(id)) found[kind] = id;
  }
  return found;
}

// A sprint as Jira gives it: an object (Cloud, Server 8+) or the legacy
// toString form "com.atlassian.greenhopper.service.sprint.Sprint@1a2b[id=7,
// rapidViewId=1,state=ACTIVE,name=Sprint 7,startDate=...,endDate=...,...]".
function parseJiraSprint(value) {
  let raw = value;
  if (typeof value === 'string') {
    const body = /\[(.*)\]\s*$/.exec(value);
    if (!body) return null;
    raw = {};
    // Values may contain commas (names, goals): split on ",key=" only.
    for (const part of body[1].split(/,(?=[a-zA-Z]+=)/)) {
      const at = part.indexOf('=');
      if (at > 0) raw[part.slice(0, at)] = part.slice(at + 1);
    }
  }
  if (!raw || typeof raw !== 'object') return null;
  const id = raw.id === undefined || raw.id === null ? '' : String(raw.id);
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  const state = String(raw.state || '').toLowerCase();
  if (!/^\d+$/.test(id) || !name || !['future', 'active', 'closed'].includes(state)) return null;
  const when = text => {
    return isCalendarDate(text) || validJiraResolutionTimestamp(text) ? new Date(text) : null;
  };
  const goal = typeof raw.goal === 'string' && raw.goal !== '<null>' ? raw.goal : '';
  return { id, name: name.slice(0, 200), state, goal, startDate: when(raw.startDate), endDate: when(raw.endDate),
    activatedDate: when(raw.activatedDate), completeDate: when(raw.completeDate) };
}

function jiraSprintCatalog(values) {
  const catalog = new Map();
  for (const value of Array.isArray(values) ? values : []) {
    const sprint = parseJiraSprint(value);
    if (sprint) catalog.set(sprint.id, sprint);
  }
  return catalog;
}

function jiraIssueSprint(value, catalog) {
  const id = typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
  return parseJiraSprint(value) || (/^\d+$/.test(id) ? catalog?.get(id) : null);
}

// Jira Software responses can split the current sprint and closed memberships
// into named fields. Platform search and exports can use the custom field.
function jiraIssueSprintField(fields, customField) {
  return customField && Object.hasOwn(fields, customField) ? customField : 'sprint';
}

function jiraIssueClosedSprints(fields, catalog) {
  return (Array.isArray(fields.closedSprints) ? fields.closedSprints : [])
    .map(value => jiraIssueSprint(value, catalog)).filter(sprint => sprint?.state === 'closed');
}

function jiraHistoryFieldMatches(item, name, fieldId) {
  if (fieldId && typeof item?.fieldId === 'string' && item.fieldId) return item.fieldId === fieldId;
  const field = typeof item?.field === 'string' ? item.field.trim().toLowerCase() : undefined;
  return field === name || (fieldId === 'issuetype' && field === 'issuetype');
}

function jiraChangelogIncomplete(changelog) {
  if (changelog == null) return false;
  const { histories, startAt, total } = changelog;
  if (!Array.isArray(histories) || (startAt !== undefined && startAt !== 0) ||
      (total !== undefined && total !== histories.length)) return true;
  const ids = new Set();
  for (const history of histories) {
    if (!Number.isFinite(jiraEvidenceTimestamp(history?.created)) || !Array.isArray(history.items)) return true;
    if (history.id == null) continue;
    const id = String(history.id);
    if (ids.has(id)) return true;
    ids.add(id);
  }
  return false;
}

// A Jira field's value at a moment, from the issue's change history
// (search with expand=changelog - documented): start from the value now and
// undo every change made after that moment, newest first. `undefined` when
// the issue carries no change history.
function jiraHistoryNewestFirst(issue) {
  const changelog = issue?.changelog;
  if (changelog == null || jiraChangelogIncomplete(changelog)) return undefined;
  const { histories } = changelog;
  // The Cloud changelog endpoint delivers oldest-first history. Undo ties
  // in reverse source order instead of relying on the timestamp alone.
  const oldestFirst = issue.changelog.oldestFirst === true;
  return histories
    .map((history, index) => ({ index, created: jiraEvidenceTimestamp(history.created), items: history.items }))
    .sort((a, b) => b.created - a.created || (oldestFirst ? b.index - a.index : a.index - b.index));
}

function jiraHistoryValueAt(histories, fieldName, at, current, numericNames, sourceFieldId) {
  if (!histories) return undefined;
  const matches = item => item && (fieldName.startsWith('customfield_')
    ? jiraNumericHistoryId(item, numericNames) === fieldName : jiraHistoryFieldMatches(item, fieldName, sourceFieldId));
  let value = current;
  for (const history of histories) {
    if (history.created <= at) {
      if (value !== undefined) break;
      // When the issue response omits a field, the nearest earlier change
      // supplies its value at the boundary, including an explicit clear.
      const item = history.items.findLast(matches);
      if (item) return { id: item.to, name: item.toString };
    } else {
      for (const item of history.items) {
        if (matches(item)) {
          // A missing previous value is an evidence gap. An explicit null
          // is a recorded clear and must not fall back to an older value.
          value = item.from === undefined && item.fromString === undefined
            ? undefined : { id: item.from, name: item.fromString };
        }
      }
    }
  }
  return value;
}

function jiraValueAt(issue, fieldName, at, current, numericNames, sourceFieldId) {
  return jiraHistoryValueAt(jiraHistoryNewestFirst(issue), fieldName, at, current, numericNames, sourceFieldId);
}
// The sprint ids a changelog value names ("12, 14").
const sprintIdsOf = value => new Set(String((value && value.id) || '').split(',').map(id => id.trim()).filter(id => /^\d+$/.test(id)));

function jiraSprintIdsByName(sprints, ids = new Map()) {
  for (const sprint of sprints) {
    if (!sprint || sprint.name.includes(',')) continue;
    if (!ids.has(sprint.name)) ids.set(sprint.name, sprint.id);
    else if (ids.get(sprint.name) !== sprint.id) ids.set(sprint.name, null);
  }
  return ids;
}

function jiraSprintMembershipIds(value, idsByName, onUnresolved) {
  if (value.id !== undefined && value.id !== null && String(value.id).trim()) return sprintIdsOf(value);
  const name = typeof value.name === 'string' ? value.name.trim() : '';
  if (!name) return [];
  const id = idsByName.get(name);
  if (!id) onUnresolved?.();
  return id ? [id] : [];
}

function jiraSprintHistoryIds(issue, fieldId, idsByName) {
  const ids = new Set();
  const histories = issue.changelog?.histories;
  if (issue.fields?.security !== null || issue.jiraHistoryUnavailable === true || !Array.isArray(histories)) return ids;
  for (const history of histories) {
    if (!Number.isFinite(jiraEvidenceTimestamp(history?.created)) || !Array.isArray(history.items)) continue;
    for (const item of history.items) {
      if (!jiraHistoryFieldMatches(item, 'sprint', fieldId)) continue;
      for (const value of [{ id: item.from, name: item.fromString }, { id: item.to, name: item.toString }]) {
        for (const id of jiraSprintMembershipIds(value, idsByName)) ids.add(id);
      }
    }
  }
  return ids;
}

const sprintId = id => `jira-sprint-${id}`;
const releaseId = id => `jira-version-${id}`;

// Jira project versions can contain epoch milliseconds instead of ISO dates.
function jiraVersionDateValue(value) {
  if (typeof value !== 'number') return value;
  if (!Number.isSafeInteger(value) || value < 0) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.getUTCFullYear() <= 9999 ? date.toISOString() : null;
}

// An explicit unset flag can stand in for an omitted date. When Jira supplies
// both parts, they must agree before the snapshot can change a saved date.
function jiraVersionDate(version, key) {
  const value = version?.[key];
  const dateSet = version?.[key + 'Set'];
  if ((dateSet === true && value === null) || (dateSet === false && value != null)) return undefined;
  if (value === null || dateSet === false) return null;
  return jiraVersionDateValue(value) ?? undefined;
}

function jiraSprintAuditEvent(row) {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return undefined;
  if (!Object.hasOwn(row, 'CATEGORY') && !Object.hasOwn(row, 'ENTITY_CLASS')) return row;
  if (row.CATEGORY !== 'SprintOpenClose' || row.ENTITY_CLASS !== 'SPRINT') return undefined;
  let data = row.DATA;
  if (typeof data === 'string') {
    if (data.length > 4096) return undefined;
    try {
      data = JSON.parse(data);
    } catch {
      return undefined;
    }
  }
  const time = typeof row.TIME === 'string' && /^\d{1,15}$/.test(row.TIME) ? Number(row.TIME) : row.TIME;
  return { sprintId: row.ENTITY_ID, operation: data?.operation, time };
}

function jiraSuppliedSprintBoundaries(auditRows, dataLake) {
  const { sprints: dataLakeRows, workspaceId } = dataLake || {};
  const events = new Map();
  const add = (id, operation, time) => {
    if (!id || !Number.isFinite(time)) return;
    if (!events.has(id)) events.set(id, { OPEN: new Set(), CLOSE: new Set() });
    events.get(id)[operation].add(time);
  };
  if (Array.isArray(auditRows) && auditRows.length <= 20000) {
    for (const value of auditRows) {
      const row = jiraSprintAuditEvent(value);
      if (!['OPEN', 'CLOSE'].includes(row?.operation) || !Number.isSafeInteger(row.time) ||
          !jiraVersionDateValue(row.time)) continue;
      add(jiraEvidenceId(row.sprintId), row.operation, row.time);
    }
  }
  if (Array.isArray(dataLakeRows) && dataLakeRows.length <= 20000) {
    for (const row of dataLakeRows) {
      if (row && Object.hasOwn(row, 'sprint_ref')) {
        if (typeof workspaceId !== 'string' || !workspaceId.trim() || row.workspace_id !== workspaceId) continue;
        const id = jiraEvidenceId(row.sprint_ref);
        add(id, 'OPEN', jiraEvidenceTimestamp(row.activated_at));
        add(id, 'CLOSE', jiraEvidenceTimestamp(row.completed_at));
      } else {
        const id = jiraEvidenceId(row?.sprintId);
        add(id, 'OPEN', jiraEvidenceTimestamp(row?.activatedAt));
        add(id, 'CLOSE', jiraEvidenceTimestamp(row?.completedAt));
      }
    }
  }
  return events;
}

function applyJiraSuppliedSprintBoundaries(sprint, events) {
  if (!events || sprint.state === 'future' || events.OPEN.size > 1 || events.CLOSE.size > 1 ||
      (sprint.state === 'active' && events.CLOSE.size)) return;
  const [opened] = events.OPEN;
  const [closed] = events.CLOSE;
  if (opened > closed) return;
  const activated = sprint.activatedDate ?? (opened === undefined ? null : new Date(opened));
  const completed = sprint.completeDate ?? (closed === undefined ? null : new Date(closed));
  if (activated && completed && activated > completed) return;
  sprint.activatedDate = activated;
  if (sprint.state === 'closed') sprint.completeDate = completed;
}

function jiraEvidenceTimestamp(value) {
  const normalized = typeof value === 'string' ? value.replace(/t/i, 'T').replace(/z$/i, 'Z') : value;
  return validJiraResolutionTimestamp(normalized) ? Date.parse(normalized) : NaN;
}

function jiraEvidenceId(value) {
  const id = Number.isSafeInteger(value) ? String(value) : value;
  return typeof id === 'string' && /^[1-9]\d{0,15}$/.test(id) ? id : undefined;
}

function jiraSprintBoardColumns(values) {
  const boundaries = new Map();
  if (!Array.isArray(values) || values.length > 20000) return boundaries;
  for (const row of values) {
    const id = jiraEvidenceId(row?.sprintId);
    const at = jiraEvidenceTimestamp(row?.at);
    const columns = row?.columns;
    if (!id || !Number.isFinite(at) || !Array.isArray(columns) || columns.length > 100) continue;
    if (!columns.every(column => Array.isArray(column) && column.length <= 1000)) continue;
    const mapped = columns.map(column => column.map(jiraEvidenceId));
    const ids = mapped.flat();
    if (!ids.length || ids.some(id => !id) || new Set(ids).size !== ids.length) continue;
    const done = new Set(mapped.at(-1));
    const key = id + '/' + at;
    const previous = boundaries.get(key);
    if (previous === undefined) {
      boundaries.set(key, new Map(ids.map(id => [id, done.has(id)])));
    } else if (previous && (previous.size !== ids.length || ids.some(id => previous.get(id) !== done.has(id)))) {
      boundaries.set(key, null);
    }
  }
  return boundaries;
}

function jiraDataLakeSprintHistory(data, issues, estimateFieldId) {
  const members = new Map();
  const statuses = new Map();
  const byKey = new Map(issues.filter(issue => issue.fields?.security === null).map(issue => [issue.key, issue]));
  const workspaceId = data?.workspaceId;
  const byRef = new Map();
  if (typeof workspaceId === 'string' && workspaceId.trim()) {
    for (const issue of issues) {
      const ref = jiraEvidenceId(issue.id);
      if (ref) byRef.set(ref, byRef.has(ref) ? null : issue);
    }
  }
  const issueForRow = (row, warehouseRow) => {
    if (!warehouseRow) return byKey.get(row?.issueKey);
    if (row.workspace_id !== workspaceId) return undefined;
    const issue = byRef.get(jiraEvidenceId(row.issue_ref));
    return issue?.fields?.security === null ? issue : undefined;
  };
  if (Array.isArray(data?.membership) && data.membership.length <= 20000) {
    for (const row of data.membership) {
      const warehouseRow = row && Object.hasOwn(row, 'action_at');
      const issue = issueForRow(row, warehouseRow);
      const id = jiraEvidenceId(warehouseRow ? row.sprint_ref : row?.sprintId);
      const at = jiraEvidenceTimestamp(warehouseRow ? row.action_at : row?.at);
      if (!issue || !id || !Number.isFinite(at) ||
          !['added', 'removed'].includes(row.action)) continue;
      if (!members.has(issue)) members.set(issue, new Map());
      const sprints = members.get(issue);
      if (!sprints.has(id)) sprints.set(id, new Map());
      const events = sprints.get(id);
      const added = row.action === 'added';
      events.set(at, !events.has(at) || events.get(at) === added ? added : null);
    }
    for (const sprints of members.values()) {
      for (const [id, events] of sprints) sprints.set(id, [...events].sort(([a], [b]) => b - a));
    }
  }
  if (Array.isArray(data?.statuses) && data.statuses.length <= 20000) {
    for (const row of data.statuses) {
      const warehouseRow = row && Object.hasOwn(row, 'started_at');
      const issue = issueForRow(row, warehouseRow);
      const start = jiraEvidenceTimestamp(warehouseRow ? row.started_at : row?.start);
      const endValue = warehouseRow ? row.ended_at : row?.end;
      const end = endValue === null ? Infinity : jiraEvidenceTimestamp(endValue);
      const categoryName = warehouseRow ? row.status_category : row?.category;
      const category = typeof categoryName === 'string'
        ? { 'to do': 'new', 'in progress': 'indeterminate', done: 'done' }[categoryName.toLowerCase()]
        : undefined;
      const status = warehouseRow ? row.status : row?.name;
      const name = typeof status === 'string' ? status.trim() : '';
      if (!issue || !Number.isFinite(start) || !(end > start) ||
          !['new', 'indeterminate', 'done'].includes(category) ||
          !name || name.length > 200 || /[\x00-\x1f\x7f]/.test(name)) continue;
      if (!statuses.has(issue)) statuses.set(issue, []);
      statuses.get(issue).push({ start, end, category, name, id: jiraEvidenceId(warehouseRow ? row.status_ref : row.statusId) });
    }
  }
  const estimates = new Map();
  if (estimateFieldId && Array.isArray(data?.estimates) && data.estimates.length <= 20000) {
    for (const row of data.estimates) {
      const warehouseRow = row && Object.hasOwn(row, 'started_at');
      const issue = issueForRow(row, warehouseRow);
      const fieldId = warehouseRow ? row.field_ref : row?.fieldId;
      if (!issue || fieldId !== estimateFieldId) continue;
      const start = jiraEvidenceTimestamp(warehouseRow ? row.started_at : row.start);
      const endValue = warehouseRow ? row.ended_at : row.end;
      const end = endValue === null ? Infinity : jiraEvidenceTimestamp(endValue);
      let value = row.value;
      if (warehouseRow && typeof value === 'string' && /^\d+(?:\.\d+)?$/.test(value)) {
        value = Number(value);
      }
      if (!Number.isFinite(start) || !(end > start) ||
          (value !== null && (!Number.isFinite(value) || value < 0 || value > 1e12))) continue;
      if (!estimates.has(issue)) estimates.set(issue, []);
      estimates.get(issue).push({ start, end, value });
    }
  }
  return { members, statuses, estimates };
}

// `estimate` is { sourceId, unit } when the import maps an estimate field
// (models/lib/jiraEstimateMapping.js), so the board's Scrum settings keep it.
function jiraScrumPlanning(data, { estimate = null, includeProjectPlanning = true, sourceUrl } = {}) {
  const issues = (Array.isArray(data) ? data : (data && data.issues) || []).filter(issue => issue && issue.key);
  const fields = jiraPlanningFields(data);
  const sprintCatalog = jiraSprintCatalog(includeProjectPlanning ? data?.jiraProjectSprints : undefined);
  const keys = new Set(issues.map(issue => issue.key));
  const sprints = new Map(), releases = new Map(), losses = [], cards = [], epicParents = {};
  // Closed sprints, rebuilt from the issues (closedSprintRecords below).
  const closed = new Map();
  const mergeSprintRecords = (preferred, fallback, clearGoal = false) => ({
    ...preferred,
    goal: clearGoal ? '' : preferred.goal || fallback?.goal || '',
    startDate: preferred.startDate || fallback?.startDate,
    endDate: preferred.endDate || fallback?.endDate,
    activatedDate: preferred.activatedDate || fallback?.activatedDate,
    completeDate: preferred.completeDate || fallback?.completeDate,
  });
  const rememberSprint = sprint => {
    const previous = closed.get(sprint.id) || sprints.get(sprint.id);
    const preferNew = !previous || (previous.state !== 'closed' &&
      (sprint.state === 'closed' || (sprint.state === 'active' && previous.state === 'future')));
    const record = preferNew ? mergeSprintRecords(sprint, previous) : mergeSprintRecords(previous, sprint);
    if (record.state === 'closed') closed.set(record.id, record);
    sprints.set(record.id, record.state === 'closed' ? null : record);
  };
  const lost = (path, reason) => losses.push({ path, reason });
  const unavailableHistory = issues.filter(issue =>
    issue.jiraHistoryUnavailable === true || jiraChangelogIncomplete(issue.changelog)).length;
  if (unavailableHistory) {
    lost('issues/changelog', `Jira changelogs unavailable or incomplete for imported issues (count: ${unavailableHistory}). Snapshots omit boundaries that cannot be established from the available issue data.`);
  }
  const localRelease = version => {
    const local = data?.wekanTextFormat === 'markdown' && typeof version.id === 'string' &&
      /^wekan-[A-Za-z0-9_-]{1,160}$/.test(version.id) && version.wekanRelease;
    if (!local || typeof local.recordId !== 'string' || !local.recordId.trim() || local.recordId.length > 500 ||
        local.recordId.includes('\0') || !['planned', 'released', 'cancelled'].includes(local.state)) return undefined;
    const dates = Object.fromEntries(['plannedStart', 'plannedEnd', 'releasedAt'].flatMap(field => {
      const raw = local[field];
      const date = typeof raw === 'string' ? new Date(raw) : null;
      return date && Number.isFinite(date.getTime()) && date.toISOString() === raw ? [[field, date]] : [];
    }));
    if (dates.plannedStart && dates.plannedEnd && dates.plannedStart > dates.plannedEnd) delete dates.plannedStart;
    return { ...dates, state: local.state, provenance: { system: 'wekan', recordId: local.recordId } };
  };
  const addRelease = version => {
    const id = String(version.id);
    if (releases.has(id)) return;
    const releaseDate = jiraVersionDate(version, 'releaseDate');
    const startDate = jiraVersionDate(version, 'startDate');
    const date = typeof releaseDate === 'string' && Number.isFinite(new Date(releaseDate).getTime())
      ? new Date(releaseDate) : null;
    const start = typeof startDate === 'string' && Number.isFinite(new Date(startDate).getTime())
      ? new Date(startDate) : null;
    const local = localRelease(version);
    const jira = {
      state: version.released === true ? 'released' : 'planned',
      ...(start && (!date || start <= date) ? { plannedStart: start } : {}),
      ...(date ? { plannedEnd: date } : {}), ...(date && version.released === true ? { releasedAt: date } : {}),
      provenance: { system: 'jira', recordId: id, ...(sourceUrl ? { projectId: sourceUrl } : {}),
        ...(typeof version.archived === 'boolean' ? { jiraArchived: version.archived } : {}) },
    };
    releases.set(id, { _id: releaseId(id), name: version.name.trim().slice(0, 200),
      notes: typeof version.description === 'string' ? version.description : '', ...(local || jira) });
  };
  if (includeProjectPlanning && data?.jiraProjectVersionsUnavailable === true) {
    lost('jiraProjectVersions', 'Jira did not allow reading project versions. Versions attached to imported issues are still included.');
  }
  if (includeProjectPlanning && Array.isArray(data?.jiraProjectVersions)) {
    for (const version of data.jiraProjectVersions) {
      if (version && (/^[1-9]\d{0,15}$/.test(String(version.id)) || localRelease(version)) &&
          typeof version.name === 'string' && version.name.trim()) addRelease(version);
    }
  }
  const ranks = [];
  const currentSprintsByIssue = new Map();
  issues.forEach((issue, index) => {
    const f = issue.fields || {};
    const at = `issues[${index}]`;
    const scrum = { ...jiraScrumMetadata(f).card };
    // Sprints.
    const field = jiraIssueSprintField(f, fields.sprint);
    const value = f[field];
    const listed = Array.isArray(value) ? value : value == null ? [] : [value];
    const currentSprints = [];
    const sprintIds = new Set();
    currentSprintsByIssue.set(issue, currentSprints);
    let open = null;
    const parsed = listed.map(value => jiraIssueSprint(value, sprintCatalog));
    if (parsed.some(sprint => !sprint)) lost(`${at}/${field}`, 'a sprint value Jira gave in an unknown form');
    for (const sprint of [...parsed.filter(Boolean), ...jiraIssueClosedSprints(f, sprintCatalog)]) {
      rememberSprint(sprint);
      if (sprintIds.has(sprint.id)) continue;
      sprintIds.add(sprint.id);
      currentSprints.push(sprint);
      if (sprint.state === 'closed') {
        if (!scrum.pastSprintIds) scrum.pastSprintIds = [];
        scrum.pastSprintIds.push(sprintId(sprint.id));
        continue;
      }
      open = sprint;
    }
    if (open) scrum.sprintId = sprintId(open.id);
    // WeKan's Jira export keeps past links separate from the Sprint field,
    // where a recovered link would otherwise look like current membership.
    for (const value of Array.isArray(issue.wekanPastSprints) ? issue.wekanPastSprints : []) {
      const sprint = parseJiraSprint(value);
      if (sprint?.state !== 'closed') continue;
      rememberSprint(sprint);
      if (!scrum.pastSprintIds) scrum.pastSprintIds = [];
      scrum.pastSprintIds.push(sprintId(sprint.id));
    }
    // Fix versions.
    const versions = (Array.isArray(f.fixVersions) ? f.fixVersions : [])
      .filter(version => version && version.id !== undefined && typeof version.name === 'string' && version.name.trim());
    // Every fix version is one of the card's releases (2026-10-08; a card has
    // several now, models/lib/scrum.js cardReleaseIds), in Jira's order, the
    // same version listed twice counted once.
    const cardReleases = [];
    versions.forEach(version => {
      const id = String(version.id);
      addRelease(version);
      cardReleases.push(releaseId(id));
    });
    // The file's portable form: one release as `releaseId` alone, several
    // with `releaseIds` beside it.
    Object.assign(scrum, portableCardReleases({ releaseIds: cardReleases }));
    // Rank.
    const rank = fields.rank ? f[fields.rank] : undefined;
    if (typeof rank === 'string' && rank) ranks.push({ index, rank });
    // Epic link.
    const epic = fields.epicLink ? f[fields.epicLink] : undefined;
    if (typeof epic === 'string' && epic) {
      if (keys.has(epic) && epic !== issue.key) epicParents[issue.key] = epic;
      else if (!keys.has(epic)) lost(`${at}/${fields.epicLink}`, `epic ${epic} is not part of this import`);
    }
    cards.push({ _id: issue.key, scrum });
  });
  if (includeProjectPlanning && data?.jiraProjectSprintsUnavailable === true) {
    lost('jiraProjectSprints', 'Some Jira board sprints could not be read. Sprints attached to imported issues are still included.');
  }
  if (includeProjectPlanning && Array.isArray(data?.jiraProjectSprints)) {
    for (const value of data.jiraProjectSprints) {
      const sprint = parseJiraSprint(value);
      if (!sprint) continue;
      const previous = closed.get(sprint.id) || sprints.get(sprint.id);
      const record = mergeSprintRecords(sprint, previous, value?.goal === '');
      if (sprint.state === 'closed') {
        closed.set(sprint.id, record);
        sprints.set(sprint.id, null);
        continue;
      }
      if (closed.has(sprint.id)) continue;
      sprints.set(sprint.id, record);
    }
  }
  const dataLakeInput = includeProjectPlanning ? data?.jiraDataLakeSprintHistory : undefined;
  const supplied = jiraSuppliedSprintBoundaries(
    includeProjectPlanning ? data?.jiraSprintAuditEvents : undefined, dataLakeInput);
  for (const [id, events] of supplied) {
    const sprint = closed.get(id) || sprints.get(id);
    if (sprint) applyJiraSuppliedSprintBoundaries(sprint, events);
  }
  // Rank: LexoRank strings order lexicographically.
  ranks.sort((a, b) => (a.rank < b.rank ? -1 : a.rank > b.rank ? 1 : a.index - b.index))
    .forEach(({ index }, i) => { cards[index].scrum.backlogRank = i + 1; });
  const planned = [...sprints.values()].filter(Boolean).map(sprint => ({ _id: sprintId(sprint.id), name: sprint.name,
    goal: sprint.goal, state: 'planned', ...(sprint.startDate ? { plannedStart: sprint.startDate } : {}),
    ...(sprint.endDate && (!sprint.startDate || sprint.endDate >= sprint.startDate) ? { plannedEnd: sprint.endDate } : {}),
    provenance: { system: 'jira', recordId: sprint.id } }));
  const settings = { ...(planned.length || releases.size || closed.size ? { enabled: true } : {}),
    ...(estimate ? { estimateSource: 'customField', estimateCustomFieldId: estimate.sourceId, estimateUnit: estimate.unit } : {}) };
  const snapshots = new Map((includeProjectPlanning && Array.isArray(data?.wekanSprintSnapshots) ? data.wekanSprintSnapshots : [])
    .map(row => [String(row?.id), row]));
  const metadataOnly = new Set([...snapshots].filter(([, row]) => row?.metadataOnly === true &&
    !row.startSnapshot && !row.closeSnapshot).map(([id]) => id));
  const active = new Map([...sprints].filter(([, sprint]) => sprint?.state === 'active' && !closed.has(sprint.id)));
  const dataLake = jiraDataLakeSprintHistory(dataLakeInput, issues, estimate?.mapping?.estimateFieldId);
  const boardColumns = jiraSprintBoardColumns(includeProjectPlanning ? data?.jiraSprintBoardColumns : undefined);
  const records = closedSprintRecords({ closed, active, sprints, issues, currentSprintsByIssue, fields, settings, estimate, lost, metadataOnly, dataLake, boardColumns,
    projectStatuses: data?.jiraProjectStatuses, projectIssueTypes: data?.board?.projectIdentity?.issueTypes,
    numericNames: estimate ? jiraNumericHistoryNames(data) : undefined });
  const done = records.filter(record => record.state === 'closed');
  const started = records.filter(record => record.state === 'active');
  const startedById = new Map(started.map(record => [record._id, record]));
  const portable = data?.wekanTextFormat === 'markdown';
  const statuses = new Set(issues.map(issue => jiraImportListName(issue, portable)));
  if (portable && Array.isArray(data.wekanLists)) {
    for (const name of data.wekanLists) if (typeof name === 'string' && name.trim()) statuses.add(name);
  }
  const historicalListNames = new Set();
  if (snapshots.size) {
    const exportedLists = new Set(Array.isArray(data.wekanSprintSnapshotLists)
      ? data.wekanSprintSnapshotLists.filter(name => typeof name === 'string' && name.trim() && name.length <= 200 && !name.includes('\0'))
      : []);
    const matchesImport = (snapshot, at) => at && Array.isArray(snapshot?.cards) &&
      new Date(snapshot.at).getTime() === at.getTime() &&
      snapshot.cards.every(card => keys.has(card?.cardId) && (statuses.has(card?.listId) || exportedLists.has(card?.listId))) &&
      (snapshot.estimateSource !== 'customField' || snapshot.estimateCustomFieldId === estimate?.sourceId);
    const keepHistoricalLists = snapshot => {
      for (const { listId } of snapshot.cards) if (!statuses.has(listId)) historicalListNames.add(listId);
      return snapshot;
    };
    const removeReconstructionLoss = id => {
      const lossIndex = losses.findIndex(loss => loss.path === `sprint/${id}`);
      if (lossIndex !== -1) losses.splice(lossIndex, 1);
    };
    for (const sprint of done) {
      const id = sprint.provenance.recordId;
      const row = snapshots.get(id);
      if (!row) continue;
      const restoreStart = matchesImport(row.startSnapshot, sprint.startedAt);
      const restoreClose = matchesImport(row.closeSnapshot, sprint.completedAt);
      if (restoreStart) sprint.startSnapshot = keepHistoricalLists(row.startSnapshot);
      if (restoreClose) sprint.closeSnapshot = keepHistoricalLists(row.closeSnapshot);
      if (restoreStart && restoreClose) removeReconstructionLoss(id);
    }
    for (const plannedSprint of planned) {
      const id = plannedSprint.provenance.recordId;
      const source = active.get(id);
      const startedAt = source?.activatedDate || source?.startDate;
      const saved = snapshots.get(id)?.startSnapshot;
      if (!matchesImport(saved, startedAt)) continue;
      const startSnapshot = keepHistoricalLists(saved);
      const reconstructed = startedById.get(plannedSprint._id);
      if (reconstructed) {
        reconstructed.startSnapshot = startSnapshot;
        removeReconstructionLoss(id);
      } else {
        const record = { ...plannedSprint, state: 'active', startedAt, startSnapshot };
        started.push(record);
        startedById.set(record._id, record);
      }
    }
  }
  for (const sprint of active.values()) {
    if (!startedById.has(sprintId(sprint.id))) {
      lost(`sprint/${sprint.id}`, `active sprint "${sprint.name}" is imported as planned: Jira did not provide a commitment snapshot`);
    }
  }
  const importedClosed = new Set(done.map(sprint => sprint._id));
  const historicalSprintsByCard = new Map();
  for (const sprint of done) {
    for (const snapshot of [sprint.startSnapshot, sprint.closeSnapshot]) {
      for (const { cardId } of snapshot?.cards || []) {
        if (!historicalSprintsByCard.has(cardId)) historicalSprintsByCard.set(cardId, new Set());
        historicalSprintsByCard.get(cardId).add(sprint._id);
      }
    }
  }
  for (const card of cards) {
    const past = (card.scrum.pastSprintIds || []).filter(id => importedClosed.has(id));
    if (importedClosed.has(card.scrum.sprintId)) {
      past.push(card.scrum.sprintId);
      delete card.scrum.sprintId;
    }
    const historical = historicalSprintsByCard.get(card._id) || [];
    const ids = [...new Set([...past, ...historical])];
    if (ids.length) card.scrum.pastSprintIds = ids;
    else delete card.scrum.pastSprintIds;
  }
  const any = planned.length > 0 || done.length > 0 || releases.size > 0 || ranks.length > 0;
  const exportedLocal = new Map(includeProjectPlanning && data?.wekanTextFormat === 'markdown' &&
    Array.isArray(data.wekanLocalSprintIds) ? data.wekanLocalSprintIds.flatMap(row =>
      typeof row?.id === 'string' && /^\d+$/.test(row.id) && typeof row.recordId === 'string' &&
      row.recordId.trim() && row.recordId.length <= 500 && !row.recordId.includes('\0')
        ? [[row.id, row.recordId]] : []) : []);
  const reconstructedHistoricalListNames = new Set();
  const sprintRecords = [...planned.filter(sprint => !startedById.has(sprint._id)), ...started, ...done];
  for (const sprint of sprintRecords) {
    const recordId = exportedLocal.get(sprint.provenance.recordId);
    if (recordId) sprint.provenance = { system: 'wekan', recordId };
    for (const snapshot of [sprint.startSnapshot, sprint.closeSnapshot]) {
      for (const { listId } of snapshot?.cards || []) {
        if (!statuses.has(listId) && !historicalListNames.has(listId)) reconstructedHistoricalListNames.add(listId);
      }
    }
  }
  const transfer = any ? { format: 'wekan-scrum-2', settings, sprints: sprintRecords, releases: [...releases.values()],
    events: [], cards: cards.filter(card => Object.keys(card.scrum).length), lists: [], swimlanes: [] } : null;
  return { fields, transfer, losses, epicParents,
    historicalListNames: [...historicalListNames, ...reconstructedHistoricalListNames],
    reconstructedHistoricalListNames: [...reconstructedHistoricalListNames],
    // The importer leaves these out of its generic custom fields: they are
    // planning data now.
    skipFields: [fields.sprint, fields.rank, fields.epicLink].filter(Boolean) };
}

// A closed Jira sprint as a closed WeKan sprint (2026-10-15). Jira's sprint
// report - what was committed at the start - has no documented API, so the
// snapshots are rebuilt from the issues themselves, from documented data:
//   committed at the start  the issues whose Sprint field named the sprint
//                           at its start date, from each issue's change
//                           history; without one, the issues naming it now;
//   at the close            the issues naming it at its completion, each
//                           done when its status was in Jira's Done category
//                           then (its change history), or - without one -
//                           when it was resolved by then;
//   the list                the issue's status at that moment, or its status
//                           now when that status has no list on the board.
// Every snapshot is marked `partial`: a rebuilt one cannot know an issue added
// and removed again between two history entries. Without a usable timeline
// only the sprint metadata is imported.
function closedSprintRecords({ closed, sprints, issues, currentSprintsByIssue, fields, settings, estimate, lost, projectStatuses, projectIssueTypes, numericNames, metadataOnly = new Set(), active = new Map(), dataLake = { members: new Map(), statuses: new Map(), estimates: new Map() }, boardColumns = new Map() }) {
  if (!closed.size && !active.size) return [];
  const sprintByName = jiraSprintIdsByName(closed.values());
  jiraSprintIdsByName(sprints.values(), sprintByName);
  for (const current of currentSprintsByIssue.values()) jiraSprintIdsByName(current, sprintByName);
  const unresolvedSprintNames = new Set();
  const membershipIds = (issue, value) =>
    jiraSprintMembershipIds(value, sprintByName, () => unresolvedSprintNames.add(issue.key));
  // Index current membership and sprint changes once before taking snapshots.
  // Destination values can recover membership when the Sprint field is omitted.
  const candidatesBySprint = new Map([...closed.keys(), ...active.keys()].map(id => [id, []]));
  // An issue can contribute to several boundaries and fields. Order its
  // changelog once, using the same tie order for every historical value.
  const historyByIssue = new Map();
  const sprintChangesByIssue = new Map();
  // Current fields can establish a boundary only if Jira reports no
  // issue update after it. Restricted issues stay out of this fallback.
  const updatedWithoutHistory = new Map();
  const membershipOnly = new Set();
  for (const issue of issues) {
    if (!issue.fields) continue;
    const externalMembership = dataLake.members.get(issue);
    const historyUnavailable = issue.jiraHistoryUnavailable === true;
    const history = historyUnavailable ? undefined : jiraHistoryNewestFirst(issue);
    if (!history) {
      const { created, updated, security } = issue.fields;
      const createdAt = jiraEvidenceTimestamp(created);
      const updatedAt = jiraEvidenceTimestamp(updated);
      if (security === null && Number.isFinite(createdAt) && Number.isFinite(updatedAt) && updatedAt >= createdAt) {
        updatedWithoutHistory.set(issue, updatedAt);
      } else if (historyUnavailable || issue.changelog != null) {
        if (!externalMembership) continue;
        membershipOnly.add(issue);
      }
    }
    const ids = new Set([
      ...(membershipOnly.has(issue) ? [] : currentSprintsByIssue.get(issue).map(sprint => sprint.id)),
      ...(externalMembership?.keys() || []),
    ]);
    // Jira's closedSprints lists past memberships. Its presence does not
    // establish the current Sprint value when Jira omitted that field.
    const hasCurrent = Object.hasOwn(issue.fields, jiraIssueSprintField(issue.fields, fields.sprint));
    const histories = updatedWithoutHistory.has(issue) ? [] : history;
    const changes = [];
    for (const history of histories || []) {
      for (const item of history.items) {
        if (!jiraHistoryFieldMatches(item, 'sprint', fields.sprint)) continue;
        for (const id of membershipIds(issue, { id: item.from, name: item.fromString })) ids.add(id);
        if (!hasCurrent) {
          changes.push({ at: history.created, item });
          for (const id of membershipIds(issue, { id: item.to, name: item.toString })) ids.add(id);
        }
      }
    }
    for (const id of ids) {
      if (!candidatesBySprint.has(id)) continue;
      candidatesBySprint.get(id).push(issue);
      historyByIssue.set(issue, histories);
      if (changes.length) sprintChangesByIssue.set(issue, changes);
    }
  }
  const valueAt = (issue, field, at, current, numericFields, fieldId) =>
    jiraHistoryValueAt(historyByIssue.get(issue), field, at, current, numericFields, fieldId);
  const doneById = new Map();
  const doneByTypeAndId = new Map();
  const doneByName = new Map();
  const collectEvidence = (map, key, value) => {
    map.set(key, !map.has(key) || map.get(key) === value ? value : null);
  };
  const collectStatus = (id, category) => {
    if (!/^\d{1,16}$/.test(id) || !['new', 'indeterminate', 'done'].includes(category)) return;
    collectEvidence(doneById, id, category === 'done');
  };
  const issueTypeByName = new Map();
  const collectIssueType = (id, name) => {
    if (/^\d{1,16}$/.test(id) && typeof name === 'string' && name.trim() && name.length <= 256) {
      collectEvidence(issueTypeByName, name.trim(), id);
    }
  };
  if (Array.isArray(projectIssueTypes)) {
    for (const type of projectIssueTypes) collectIssueType(String(type?.id ?? ''), type?.name);
  }
  const statusListById = new Map();
  const statusListByTypeAndId = new Map();
  const validHistoricalList = name => typeof name === 'string' && name.trim() && name.length <= 200 && !name.includes('\0');
  const collectList = (id, name) => {
    if (!/^\d{1,16}$/.test(id) || !validHistoricalList(name)) return;
    collectEvidence(statusListById, id, name);
  };
  for (const status of Array.isArray(projectStatuses) ? projectStatuses : []) {
    const id = String(status?.id ?? '');
    collectStatus(id, status?.category);
    const issueTypeId = String(status?.issueTypeId ?? '');
    collectIssueType(issueTypeId, status?.issueTypeName);
    if (/^\d{1,16}$/.test(issueTypeId) && /^\d{1,16}$/.test(id)) {
      const typedStatus = `${issueTypeId}/${id}`;
      if (['new', 'indeterminate', 'done'].includes(status.category)) {
        collectEvidence(doneByTypeAndId, typedStatus, status.category === 'done');
      }
      if (validHistoricalList(status.name)) collectEvidence(statusListByTypeAndId, typedStatus, status.name);
    }
    collectList(id, status?.name);
    if (/^\d{1,16}$/.test(id) && typeof status?.name === 'string' && status.name &&
        ['new', 'indeterminate', 'done'].includes(status.category)) {
      collectEvidence(doneByName, status.name, status.category === 'done');
    }
  }
  for (const issue of issues) {
    const status = issue.fields?.status;
    const id = String(status?.id ?? '');
    collectStatus(id, status?.statusCategory?.key);
    const category = status?.statusCategory?.key;
    if (status?.name && ['new', 'indeterminate', 'done'].includes(category)) {
      collectEvidence(doneByName, status.name, category === 'done');
    }
    collectList(id, status?.name);
  }
  const estimateOf = (issue, at) => {
    if (!estimate?.mapping) return null;
    const observed = dataLake.estimates.get(issue)?.filter(row => row.start <= at && at < row.end);
    if (observed?.length && observed.every(row => row.value === observed[0].value)) return observed[0].value;
    if (membershipOnly.has(issue) || updatedWithoutHistory.get(issue) > at) return null;
    const field = estimate.mapping.estimateFieldId;
    const current = jiraEstimateValue(issue.fields, estimate.mapping);
    const previous = valueAt(issue, field, at, Object.hasOwn(issue.fields, field) ? { name: current } : undefined, numericNames);
    const raw = historyByIssue.get(issue) === undefined ? current : previous?.name ?? previous?.id;
    const value = typeof raw === 'string' && /^\d+(?:\.\d+)?$/.test(raw.trim()) ? Number(raw) : raw;
    return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1e12 ? value : null;
  };
  const records = [];
  for (const sprint of [...closed.values(), ...active.values()]) {
    const startedAt = sprint.activatedDate || sprint.startDate;
    const planned = {
      ...(sprint.startDate ? { plannedStart: sprint.startDate } : {}),
      ...(sprint.endDate && (!sprint.startDate || sprint.endDate >= sprint.startDate) ? { plannedEnd: sprint.endDate } : {}),
    };
    const completedAt = sprint.completeDate && (!startedAt || sprint.completeDate >= startedAt)
      ? sprint.completeDate : null;
    const dataLakeMembershipAt = (issue, at) =>
      dataLake.members.get(issue)?.get(sprint.id)?.find(([time]) => time <= at)?.[1];
    const inSprintAt = (issue, at) => {
      const created = issue.fields.created;
      if (jiraEvidenceTimestamp(created) > at) return false;
      const membership = dataLakeMembershipAt(issue, at);
      if (typeof membership === 'boolean') return membership;
      if (membershipOnly.has(issue) || updatedWithoutHistory.get(issue) > at) return false;
      const changes = sprintChangesByIssue.get(issue);
      let value;
      if (changes) {
        const previous = changes.find(change => change.at <= at);
        // Without a current field, the closest transition at or before the
        // boundary supplies its resulting membership. Before the first
        // recorded transition only its previous value is available.
        const earliest = changes[changes.length - 1];
        value = previous ? { id: previous.item.to, name: previous.item.toString }
          : { id: earliest?.item.from, name: earliest?.item.fromString };
      } else {
        const current = { id: currentSprintsByIssue.get(issue).map(sprint => sprint.id).join(',') };
        value = historyByIssue.get(issue) === undefined ? current
          : valueAt(issue, 'sprint', at, current, undefined, fields.sprint);
      }
      if (!value) return false;
      for (const id of membershipIds(issue, value)) {
        if (id === sprint.id) return true;
      }
      return false;
    };
    const row = (issue, at) => {
      const updatedAfterBoundary = updatedWithoutHistory.get(issue) > at;
      const currentStatus = updatedAfterBoundary ? undefined : issue.fields.status;
      const current = currentStatus?.name || 'Imported';
      const boardDone = boardColumns.get(sprint.id + '/' + Number(at));
      const observed = dataLake.statuses.get(issue)?.filter(row => row.start <= at && at < row.end);
      if (observed?.length && observed.every(row => row.name === observed[0].name && row.category === observed[0].category)) {
        const { name, category } = observed[0];
        const ids = new Set(observed.map(row => row.id).filter(Boolean));
        const [id] = ids;
        const done = ids.size === 1 ? boardDone?.get(id) : undefined;
        return { cardId: issue.key, listId: name, estimate: estimateOf(issue, at),
          done: done ?? (category === 'done'), archived: false };
      }
      const unchangedAtBoundary = updatedWithoutHistory.get(issue) <= at;
      const observedCategory = unchangedAtBoundary ? currentStatus?.statusCategory?.key : undefined;
      const then = valueAt(issue, 'status', at,
        currentStatus ? { id: currentStatus.id, name: currentStatus.name } : undefined, undefined, 'status');
      const historicalId = String(then?.id ?? '');
      let isDone;
      const { statuscategorychangedate: categoryChangedAt, created } = issue.fields;
      const categoryChanged = validJiraResolutionTimestamp(categoryChangedAt) ? Date.parse(categoryChangedAt) : NaN;
      const createdAt = jiraEvidenceTimestamp(created);
      // The category can be known even when there is no evidence for the
      // exact historical status within that category.
      const currentCategory = !issue.fields.security && Number.isFinite(categoryChanged) &&
        categoryChanged <= at && !(categoryChanged < createdAt) ? issue.fields.status?.statusCategory?.key : undefined;
      const issueType = issue.fields.issuetype;
      const historicalType = (doneByTypeAndId.size || statusListByTypeAndId.size) && historicalId
        ? valueAt(issue, 'issue type', at, issueType ? { id: issueType.id, name: issueType.name } : undefined, undefined, 'issuetype')
        : undefined;
      const typeId = historicalType?.id == null && typeof historicalType?.name === 'string'
        ? issueTypeByName.get(historicalType.name.trim()) : historicalType?.id;
      const typedStatus = typeId == null ? undefined : `${typeId}/${historicalId}`;
      const typedList = statusListByTypeAndId.get(typedStatus);
      const knownList = typedList !== undefined ? typedList : statusListById.get(historicalId);
      const status = unchangedAtBoundary && validHistoricalList(currentStatus?.name)
        ? currentStatus.name : knownList || (validHistoricalList(then?.name) ? then.name : current);
      const doneForType = doneByTypeAndId.get(typedStatus);
      const historicalDone = doneForType ?? doneById.get(historicalId) ?? doneByName.get(then?.name);
      const boundaryCategory = observedCategory ?? currentCategory;
      // A timestamped category on the issue is evidence about the boundary.
      // The project's status catalog describes the workflow at import time.
      const mappedDone = boardDone?.get(historicalId);
      if (typeof mappedDone === 'boolean') isDone = mappedDone;
      else if (['new', 'indeterminate', 'done'].includes(boundaryCategory)) isDone = boundaryCategory === 'done';
      else if (typeof historicalDone === 'boolean') isDone = historicalDone;
      else {
        const currentResolution = unchangedAtBoundary ? issue.fields.resolution : undefined;
        const resolution = currentResolution === null ? { id: null } : currentResolution ??
          valueAt(issue, 'resolution', at, undefined, undefined, 'resolution');
        if (resolution?.id !== undefined) isDone = Boolean(String(resolution.id ?? '').trim());
        else if (typeof resolution?.name === 'string') {
          const name = resolution.name.trim();
          isDone = Boolean(name && name.toLowerCase() !== 'unresolved');
        } else isDone = jiraEvidenceTimestamp(issue.fields.resolutiondate) <= at;
      }
      return { cardId: issue.key, listId: status, estimate: estimateOf(issue, at), done: isDone, archived: false };
    };
    const snapshot = (at, members) => {
      const cards = members.map(issue => row(issue, at));
      return { at, unit: estimate ? estimate.unit : settings.estimateUnit || 'points',
        estimateSource: estimate ? 'customField' : 'poker', estimateCustomFieldId: estimate ? estimate.sourceId : null,
        completionPolicy: 'dueComplete', cards, missingEstimates: cards.filter(c => c.estimate === null).length,
        totalEstimate: cards.reduce((sum, c) => sum + (c.estimate ?? 0), 0), partial: true };
    };
    const candidates = candidatesBySprint.get(sprint.id);
    if (sprint.state === 'active') {
      if (!startedAt) continue;
      const committed = candidates.filter(issue => issue.fields.security === null &&
        (historyByIssue.get(issue) || dataLakeMembershipAt(issue, startedAt) === true) && inSprintAt(issue, startedAt));
      if (!committed.length) continue;
      records.push({ _id: sprintId(sprint.id), name: sprint.name, goal: sprint.goal, state: 'active',
        ...planned, startedAt, startSnapshot: snapshot(startedAt, committed),
        provenance: { system: 'jira', recordId: sprint.id } });
      lost(`sprint/${sprint.id}`, `active sprint "${sprint.name}" is imported with a partial commitment snapshot rebuilt from the issues`);
      continue;
    }
    const takeSnapshot = at => at ? snapshot(at, candidates.filter(issue => inSprintAt(issue, at))) : undefined;
    const omitSnapshots = metadataOnly.has(sprint.id);
    const startSnapshot = omitSnapshots ? undefined : takeSnapshot(startedAt);
    const closeSnapshot = omitSnapshots ? undefined : takeSnapshot(completedAt);
    records.push({ _id: sprintId(sprint.id), name: sprint.name, goal: sprint.goal, state: 'closed',
      ...planned,
      ...(startedAt ? { startedAt } : {}),
      ...(startSnapshot ? { startSnapshot } : {}),
      ...(completedAt ? { completedAt } : {}),
      ...(closeSnapshot ? { closeSnapshot } : {}),
      provenance: { system: 'jira', recordId: sprint.id } });
    let history;
    if (omitSnapshots) history = 'is imported without snapshots because the WeKan export has only its metadata';
    else if (!startSnapshot && !closeSnapshot) history = 'is imported without snapshots: Jira gives no usable start or completion date';
    else if (!closeSnapshot) history = 'is imported with a partial commitment snapshot: Jira gives no usable completion date';
    else if (!startSnapshot) history = 'is imported with a partial close snapshot: Jira gives no usable start date';
    else history = startSnapshot.cards.length || closeSnapshot.cards.length
      ? "is imported with its commitment and close rebuilt from the issues (partial): Jira's sprint report has no documented API"
      : 'is imported with partial snapshots: no imported issues establish its commitment or close';
    lost(`sprint/${sprint.id}`, `closed sprint "${sprint.name}" ${history}`);
  }
  if (unresolvedSprintNames.size) {
    lost('issues/changelog/sprint', `Some Jira sprint names could not be matched to a single sprint (affected issues: ${unresolvedSprintNames.size}). Their historical membership remains partial.`);
  }
  return records;
}

module.exports = { jiraHistoryFieldMatches, jiraVersionDate, jiraPlanningFields, parseJiraSprint, jiraSprintCatalog, jiraIssueSprint, jiraIssueSprintField, jiraIssueClosedSprints, jiraSprintIdsByName, jiraSprintHistoryIds, jiraScrumPlanning, jiraValueAt, closedSprintRecords, JIRA_PLANNING_SCHEMA: SCHEMA };
