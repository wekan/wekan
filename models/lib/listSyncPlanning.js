'use strict';
// Planning Sync (2026-10-08): a synced issue's sprint and releases as the
// card's Scrum planning (models/lib/scrum.js), when the list's Sync settings
// opt into them and the board has Scrum enabled. Pure, so
// tests/listSyncPlanning.test.cjs runs it without Meteor; the server side,
// which reads and creates the board's records, is server/lib/listSyncPlanning.js.
//
// What each source gives, read from the same issue JSON the fetchers already
// return (server/lib/listSyncFetch.js):
//
//   Jira    the Sprint custom field (found by its schema, as the Jira import
//           finds it: models/lib/jiraScrumPlanning.js) -> sprint, and
//           `fixVersions` -> releases.
//   GitLab  `iteration` -> sprint, `milestone` -> one release.
//   GitHub, Gitea, Forgejo
//           `milestone` -> one release. They have no sprints.
//
// A source value is one of three things, and the difference is the point:
//   undefined  the source said nothing (the attribute is absent, malformed,
//              or names only a finished sprint): the card's planning stays.
//   null / []  the source says the issue has no sprint / no release: that is
//              a clear, applied only against a baseline (see planCardPlanning).
//   records    the sprint, or the releases, the issue is in.
const { createHash } = require('node:crypto');
const { parseJiraSprint, jiraSprintCatalog, jiraIssueSprint, jiraIssueSprintField, jiraIssueClosedSprints, jiraSprintIdsByName, jiraSprintHistoryIds, jiraPlanningFields, jiraVersionDateValue } = require('./jiraScrumPlanning');
const { cardReleaseIds, applyCardReleaseChange, MAX_CARD_RELEASES, RELEASE_FIELDS_BY_PROVIDER } = require('./scrum');
const { openProjectVersionLinks, openProjectEmbeddedVersions, openProjectIdsByTitle, openProjectPlanningAssignmentId, openProjectVersionMetadata } = require('./openProjectVersions');

const PLANNING_FIELDS = ['sprint', 'releases'];
// Which planning a source can carry. A field a source cannot carry is refused
// when the settings are saved, never silently ignored.
const { SOURCE_PLANNING } = require('./apiSyncSources');
const NAME_MAX = 200;

function invalid(message) {
  const error = new Error(message); error.code = 'sync-planning-invalid'; throw error;
}
// The planning fields a saved source selects, checked against what it can carry.
function syncPlanningFields(source) {
  const wanted = (source?.fields || []).filter(field => PLANNING_FIELDS.includes(field));
  const allowed = SOURCE_PLANNING[source?.type] || [];
  for (const field of wanted) {
    if (!allowed.includes(field)) invalid(`${source.type} issues have no ${field === 'sprint' ? 'sprint' : 'releases'} to sync.`);
  }
  return wanted;
}

// A date the source gave, or null when it gave none or one that is not a
// real calendar date (a malformed date never stops the record being made).
function sourceDate(value) {
  if (typeof value !== 'string' || !value || value === '<null>') return null;
  if (!/^\d{4}-\d\d-\d\d(?:[T ]\d\d:\d\d(?::\d\d(?:\.\d{1,9})?)?(?:Z|[+-]\d\d:?\d\d)?)?$/.test(value)) return null;
  const date = new Date(value.length === 10 ? `${value}T00:00:00.000Z` : value);
  if (!Number.isFinite(date.getTime())) return null;
  // 2026-02-30 parses as March 2nd: not the date the source meant.
  if (value.length === 10 && date.toISOString().slice(0, 10) !== value) return null;
  const year = date.getUTCFullYear();
  return year >= 1970 && year <= 9999 ? date : null;
}
const nameOf = value => (typeof value === 'string' ? value.trim().slice(0, NAME_MAX) : '');
const idOf = value => ((typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) ||
  (typeof value === 'string' && /^[A-Za-z0-9_.:-]{1,200}$/.test(value)) ? String(value) : '');
// Planned dates only in order; a reversed pair keeps the start alone.
function plannedDates(start, end) {
  const asDate = value => (value instanceof Date ? (Number.isFinite(value.getTime()) ? value : null) : sourceDate(value));
  const plannedStart = asDate(start), plannedEnd = asDate(end);
  return { ...(plannedStart ? { plannedStart } : {}),
    ...(plannedEnd && (!plannedStart || plannedEnd >= plannedStart) ? { plannedEnd } : {}) };
}
const text = value => (typeof value === 'string' ? value.slice(0, 10000) : '');

// One source sprint as a record: { kind, recordId, name, open, ...content }.
// `open` is false for a sprint the source has finished: it is never assigned.
function sprintRecord(recordId, name, open, fields) {
  return recordId && name ? { kind: 'sprint', recordId, name, open, ...fields } : null;
}
function releaseRecord(recordId, name, released, fields) {
  return recordId && name ? { kind: 'release', recordId, name, state: released ? 'released' : 'planned', ...fields } : null;
}

// Jira: the issue's sprint is its active sprint, otherwise the last future one
// listed (as the Jira import chooses). Only closed sprints: the source names no
// open sprint, which says nothing about the WeKan card - unchanged.
function jiraVersionRelease(version) {
  return version && typeof version === 'object' ? releaseRecord(idOf(version.id),
    nameOf(version.name), version.released === true, { notes: text(version.description),
      ...(typeof version.archived === 'boolean' ? { jiraArchived: version.archived } : {}),
      ...releaseDates(jiraVersionDateValue(version.startDate), jiraVersionDateValue(version.releaseDate), version.released === true) }) : null;
}

function jiraSprintPlanningRecord(sprint) {
  const open = sprint.state !== 'closed';
  const startedAt = sprint.activatedDate || sprint.startDate;
  return sprintRecord(sprint.id, sprint.name, open, { goal: sprint.goal,
    ...plannedDates(sprint.startDate, sprint.endDate),
    ...(!open && startedAt ? { startedAt } : {}),
    ...(!open && sprint.completeDate && (!startedAt || sprint.completeDate >= startedAt)
      ? { completedAt: sprint.completeDate } : {}) });
}

function catalogReleaseNotes(system, remote) {
  const description = remote?.description;
  if (description === null) return '';
  const value = system === 'openproject' && typeof description === 'object' ? description.raw : description;
  return typeof value === 'string' && value.length <= 10000 ? value : undefined;
}

const CATALOG_DATE_FIELDS = ['plannedStart', 'plannedEnd'];
const CATALOG_DATE_KEYS = {
  jira: { plannedStart: 'startDate', plannedEnd: 'releaseDate' },
  openproject: { plannedStart: 'startDate', plannedEnd: 'endDate' },
};

function catalogReleaseDates(system, remote) {
  return Object.fromEntries(Object.entries(CATALOG_DATE_KEYS[system]).map(([field, key]) => {
    const value = remote?.[key];
    const dateSet = system === 'jira' ? remote?.[key + 'Set'] : undefined;
    if ((dateSet === true && value === null) || (dateSet === false && value != null)) {
      return [field, undefined];
    }
    if (value === null || dateSet === false) return [field, null];
    const date = sourceDate(system === 'jira' ? jiraVersionDateValue(value) : value);
    return [field, date?.toISOString().slice(0, 10)];
  }));
}

function catalogReleaseState(system, remote) {
  if (system === 'jira' && typeof remote?.released === 'boolean') {
    return remote.released ? 'released' : 'planned';
  }
  if (system === 'openproject') {
    if (remote?.status === 'closed') return 'released';
    if (remote?.status === 'open') return 'planned';
  }
  return undefined;
}

function catalogReleaseProviderMetadata(system, remote) {
  if (system === 'jira') return { jiraArchived: typeof remote?.archived === 'boolean' ? remote.archived : undefined };
  const metadata = openProjectVersionMetadata(remote);
  // A closed version is finished. Unlocking is only an open/locked transition.
  return { ...metadata, openProjectVersionLocked: remote?.status === 'closed' ? undefined : metadata.openProjectVersionLocked };
}

function catalogReleaseRecord(system, record, version) {
  const dates = catalogReleaseDates(system, version);
  const planned = plannedDates(dates.plannedStart, dates.plannedEnd);
  return { ...record, plannedStart: planned.plannedStart, plannedEnd: planned.plannedEnd,
    fromCatalog: true, catalogNotes: catalogReleaseNotes(system, version), catalogDates: dates, catalogState: catalogReleaseState(system, version),
    catalogProviderMetadata: catalogReleaseProviderMetadata(system, version) };
}

const JIRA_SPRINT_FIELDS = { name: 'name', goal: 'goal', plannedStart: 'startDate', plannedEnd: 'endDate' };

function jiraSprintCatalogValues(row, sprint = parseJiraSprint(row)) {
  return {
    name: sprint?.name,
    goal: typeof row?.goal === 'string' ? sprint?.goal : undefined,
    plannedStart: row?.startDate === null ? null : sprint?.startDate?.toISOString(),
    plannedEnd: row?.endDate === null ? null : sprint?.endDate?.toISOString(),
  };
}

function sourceProjectPlanning(type, raw, fields) {
  if (type === 'openproject') {
    const { sprints = [], versions = [] } = raw?.openProjectPlanningCatalog || {};
    const records = [];
    if (fields.includes('sprint')) {
      for (const sprint of sprints) {
        const record = openProjectSprintRecord(String(sprint.id), sprint);
        if (record) {
          const catalogDates = Object.fromEntries([['plannedStart', 'startDate'], ['plannedEnd', 'finishDate']]
            .map(([field, key]) => [field, sprint[key] === null ? null : sourceDate(sprint[key])?.toISOString().slice(0, 10)]));
          records.push({ ...record, fromCatalog: true, catalogDates });
        }
      }
    }
    if (fields.includes('releases')) {
      for (const version of versions) {
        const record = openProjectReleaseRecord(String(version.id), version);
        if (record) records.push(catalogReleaseRecord(type, record, version));
      }
    }
    return records;
  }
  if (type !== 'jira') return [];
  const records = [];
  if (fields.includes('releases') && Array.isArray(raw?.jiraProjectVersions)) {
    for (const version of raw.jiraProjectVersions) {
      const record = jiraVersionRelease(version);
      if (record) records.push(catalogReleaseRecord(type, record, version));
    }
  }
  if (fields.includes('sprint') && Array.isArray(raw?.jiraProjectSprints)) {
    for (const value of raw.jiraProjectSprints) {
      const sprint = parseJiraSprint(value);
      if (!sprint) continue;
      const record = jiraSprintPlanningRecord(sprint);
      if (sprint.state === 'closed') {
        records.push(record);
        continue;
      }
      const { goal: catalogGoal, plannedStart, plannedEnd } = jiraSprintCatalogValues(value, sprint);
      records.push({ ...record, fromCatalog: true, catalogGoal, catalogDates: { plannedStart, plannedEnd } });
    }
  }
  return records;
}

function jiraIssuePlanning(issue, fields, sprintField, sprintCatalog, sprintHistoryIdsByName) {
  const result = {};
  const f = issue.fields || {};
  if (fields.includes('sprint')) {
    const field = jiraIssueSprintField(f, sprintField);
    const value = f[field];
    const past = jiraIssueClosedSprints(f, sprintCatalog);
    if (Object.hasOwn(f, field)) {
      const listed = value === null ? [] : Array.isArray(value) ? value : [value];
      const parsed = listed.map(value => jiraIssueSprint(value, sprintCatalog));
      if (value === null || (Array.isArray(value) && value.length === 0)) result.sprint = null;
      else if (parsed.every(Boolean)) {
        const open = parsed.filter(sprint => sprint.state !== 'closed');
        const chosen = open.find(sprint => sprint.state === 'active') || open[open.length - 1];
        if (chosen) result.sprint = jiraSprintPlanningRecord(chosen);
        past.push(...parsed.filter(sprint => sprint.state === 'closed'));
      }
      // A sprint value in an unknown form is never a clear.
    }
    if (sprintHistoryIdsByName) {
      for (const id of jiraSprintHistoryIds(issue, sprintField, sprintHistoryIdsByName)) {
        const sprint = sprintCatalog.get(id);
        if (sprint?.state === 'closed') past.push(sprint);
      }
    }
    const records = new Map(past.filter(sprint => sprint.id !== result.sprint?.recordId)
      .map(sprint => [sprint.id, jiraSprintPlanningRecord(sprint)]));
    if (records.size) result.pastSprints = [...records.values()];
  }
  if (fields.includes('releases') && Object.hasOwn(f, 'fixVersions')) {
    const versions = f.fixVersions;
    if (versions === null) result.releases = [];
    else if (Array.isArray(versions)) {
      const records = versions.map(jiraVersionRelease);
      if (records.every(Boolean)) result.releases = dedupe(records);
    }
  }
  return result;
}
function releaseDates(start, end, released) {
  const dates = plannedDates(start, end);
  return { ...dates, ...(released && dates.plannedEnd ? { releasedAt: dates.plannedEnd } : {}) };
}
const dedupe = records => [...new Map(records.map(record => [record.recordId, record])).values()].slice(0, MAX_CARD_RELEASES);

// GitLab: `iteration` (Premium) and `milestone`. An iteration's state is 1
// upcoming, 2 current, 3 closed (Iterations API); an automatic cadence's
// iteration may have no title, so it is named by its dates.
function gitlabIssuePlanning(issue, fields) {
  const result = {};
  if (fields.includes('sprint') && Object.hasOwn(issue, 'iteration')) {
    const iteration = issue.iteration;
    if (iteration === null) result.sprint = null;
    else if (iteration && typeof iteration === 'object') {
      const recordId = idOf(iteration.id);
      const dates = plannedDates(iteration.start_date, iteration.due_date);
      const name = nameOf(iteration.title) || (dates.plannedStart
        ? `Iteration ${dates.plannedStart.toISOString().slice(0, 10)}${dates.plannedEnd ? ` - ${dates.plannedEnd.toISOString().slice(0, 10)}` : ''}`
        : (idOf(iteration.iid) ? `Iteration ${idOf(iteration.iid)}` : ''));
      // A closed iteration names no sprint the card can be in: unchanged.
      if (iteration.state !== 3 && iteration.state !== 'closed') {
        const record = sprintRecord(recordId, name, true, { goal: text(iteration.description), ...dates });
        if (record) result.sprint = record;
      }
    }
  }
  if (fields.includes('releases') && Object.hasOwn(issue, 'milestone')) {
    const record = milestoneRecord(issue.milestone, 'start_date', 'due_date', ['closed']);
    if (record !== undefined) result.releases = record;
  }
  return result;
}
// A milestone as the issue's releases: [] for none, undefined when malformed.
// A closed milestone is a released one.
function milestoneRecord(milestone, startKey, endKey, closedStates, closedAtKey = null) {
  if (milestone === null) return [];
  if (!milestone || typeof milestone !== 'object') return undefined;
  const released = closedStates.includes(milestone.state);
  const dates = plannedDates(startKey && milestone[startKey], milestone[endKey]);
  const closedAt = closedAtKey ? sourceDate(milestone[closedAtKey]) : null;
  const record = releaseRecord(idOf(milestone.id), nameOf(milestone.title), released, { notes: text(milestone.description),
    ...dates, ...(released && (closedAt || dates.plannedEnd) ? { releasedAt: closedAt || dates.plannedEnd } : {}) });
  return record ? [record] : undefined;
}
function issuesPlanning(issue, fields) {
  const result = {};
  if (fields.includes('releases') && Object.hasOwn(issue, 'milestone')) {
    const record = milestoneRecord(issue.milestone, null, 'due_on', ['closed'], 'closed_at');
    if (record !== undefined) result.releases = record;
  }
  return result;
}

function openProjectReleaseRecord(id, record, title) {
  return releaseRecord(id, nameOf(record?.name || title), record?.status === 'closed', {
    notes: text(record?.description?.raw ?? record?.description),
    ...plannedDates(record?.startDate, record?.endDate),
    ...openProjectVersionMetadata(record),
  });
}

function openProjectSprintRecord(id, record, title) {
  const state = record?._links?.status?.href;
  if (typeof state === 'string' && state.endsWith(':completed')) return null;
  return sprintRecord(id, nameOf(record?.name || title), true, {
    goal: text(record?.description?.raw ?? record?.description),
    ...plannedDates(record?.startDate, record?.finishDate),
  });
}

function openProjectReleases(issue, records, idsByTitle) {
  const links = openProjectVersionLinks(issue);
  if (!links) return undefined;
  const releases = new Map();
  for (const link of links) {
    const id = openProjectPlanningAssignmentId(issue, link, 'version', idsByTitle);
    if (!id) return undefined;
    const record = records.get(id);
    const release = openProjectReleaseRecord(id, record, link.title);
    // A partial list must not clear existing assignments in WeKan.
    if (!release) return undefined;
    releases.set(id, release);
    if (releases.size > MAX_CARD_RELEASES) return undefined;
  }
  return [...releases.values()];
}

function openProjectIssuePlanning(issue, fields, records, idsByTitle) {
  const out = {};
  if (fields.includes('releases')) {
    const releases = openProjectReleases(issue, records.version, idsByTitle.version);
    if (releases) out.releases = releases;
  }
  if (!fields.includes('sprint')) return out;
  const link = issue._links?.sprint;
  if (link === null || link?.href === null) return { ...out, sprint: null };
  const id = openProjectPlanningAssignmentId(issue, link, 'sprint', idsByTitle.sprint);
  if (!id) return out;
  const record = records.sprint.get(id);
  const sprint = openProjectSprintRecord(id, record, link.title);
  return sprint ? { ...out, sprint } : out;
}

// Every issue's planning, by the external id its task carries
// (models/lib/externalParsers.js): Jira's key, GitLab's iid, the number
// otherwise. `fields` are the selected planning fields.
function sourcePlanning(type, raw, fields, { includeJiraHistory = false } = {}) {
  const result = new Map();
  if (!fields.length) return result;
  const embedded = raw?._embedded;
  const openProject = type === 'openproject';
  const issues = Array.isArray(raw) ? raw : (openProject ? embedded?.elements : raw?.issues) || [];
  const catalog = raw?.openProjectPlanningCatalog || raw?.openProjectPlanningLookup;
  const records = openProject ? {
    sprint: new Map([...(catalog?.sprints || []), ...(embedded?.sprints || [])].map(record => [String(record.id), record])),
    version: new Map([...(catalog?.versions || []), ...(embedded?.versions || [])].map(record => [String(record.id), record])),
  } : null;
  if (records) {
    for (const issue of issues) {
      for (const version of openProjectEmbeddedVersions(issue)) {
        const id = idOf(version?.id);
        if (id && !records.version.has(id)) records.version.set(id, version);
      }
      const sprint = issue?._embedded?.sprint;
      const id = idOf(sprint?.id);
      if (id && !records.sprint.has(id)) records.sprint.set(id, sprint);
    }
  }
  const idsByTitle = records && {
    sprint: openProjectIdsByTitle(records.sprint),
    version: openProjectIdsByTitle(records.version),
  };
  const sprintField = type === 'jira' ? jiraPlanningFields(raw).sprint : null;
  const sprintCatalog = type === 'jira' && fields.includes('sprint') ? jiraSprintCatalog(raw?.jiraProjectSprints) : null;
  const sprintHistoryIdsByName = includeJiraHistory && sprintCatalog?.size ? jiraSprintIdsByName(sprintCatalog.values()) : null;
  for (const issue of issues) {
    if (!issue || typeof issue !== 'object') continue;
    let id, planning;
    if (type === 'jira') { id = issue.key; planning = jiraIssuePlanning(issue, fields, sprintField, sprintCatalog, sprintHistoryIdsByName); }
    else if (type === 'gitlab') { id = issue.iid ?? issue.id; planning = gitlabIssuePlanning(issue, fields); }
    else if (openProject) { id = issue.id; planning = openProjectIssuePlanning(issue, fields, records, idsByTitle); }
    else { if (issue.pull_request) continue; id = issue.number ?? issue.id; planning = issuesPlanning(issue, fields); }
    if (id === undefined || id === null) continue;
    if (Object.keys(planning).length) result.set(String(id), planning);
  }
  return result;
}

// --- The board's records ------------------------------------------------------
const recordKey = (kind, recordId) => `${kind}:${recordId}`;
// A record Sync makes has an id derived from where it came from, so a retried
// or replayed run names the same record and never makes a second one.
function syncRecordId({ boardId, kind, system, origin, recordId }) {
  return `sync-${kind}-${createHash('sha256').update(JSON.stringify([boardId, kind, system, origin, recordId])).digest('hex').slice(0, 24)}`;
}
const catalogHash = value => createHash('sha256').update(value ?? '', 'utf16le').digest('hex');
const RELEASE_CATALOG_BASELINES = { name: 'syncCatalogNameHash', notes: 'syncCatalogNotesHash', state: 'syncCatalogStateHash',
  plannedStart: 'syncCatalogStartHash', plannedEnd: 'syncCatalogEndHash' };
const RELEASE_CATALOG_INTERNAL_FIELDS = [...Object.values(RELEASE_CATALOG_BASELINES), 'syncCatalogEdits'];

function localCatalogField(release, field) {
  const value = release[field];
  if (field === 'state') return value === 'planned' || value === 'released' ? value : undefined;
  if (!CATALOG_DATE_FIELDS.includes(field)) return value ?? (field === 'notes' ? '' : undefined);
  if (value == null) return null;
  if (!(value instanceof Date) || !Number.isFinite(value.getTime())) return undefined;
  const iso = value.toISOString();
  return /^\d{4}-\d\d-\d\dT00:00:00\.000Z$/.test(iso) ? iso.slice(0, 10) : undefined;
}

function catalogDateRangeValid(destination, changes) {
  if (CATALOG_DATE_FIELDS.every(field => !Object.hasOwn(changes, field))) return true;
  const { plannedStart, plannedEnd } = { ...destination, ...changes };
  if (plannedStart === null || plannedEnd === null) return true;
  return typeof plannedStart === 'string' && typeof plannedEnd === 'string' && plannedStart <= plannedEnd;
}

function planCatalogReleaseEdit(release, remote, system, origin) {
  const provenance = release?.provenance;
  if (!remote || provenance?.system !== system || provenance.projectId !== origin ||
      provenance.recordId !== String(remote.id)) return;
  const before = {};
  const fields = {};
  const incoming = { name: nameOf(remote.name) || undefined, notes: catalogReleaseNotes(system, remote),
    state: catalogReleaseState(system, remote), ...catalogReleaseDates(system, remote) };
  for (const [field, baseline] of Object.entries(RELEASE_CATALOG_BASELINES)) {
    const local = localCatalogField(release, field);
    const value = incoming[field];
    const valid = CATALOG_DATE_FIELDS.includes(field)
      ? local !== undefined
      : typeof local === 'string' && (field === 'name' ? !!local && local === nameOf(local) : local.length <= 10000);
    if (!valid || value === undefined || local === value || provenance[baseline] !== catalogHash(value)) continue;
    before[field] = value;
    fields[field] = local;
  }
  if (!catalogDateRangeValid(incoming, fields)) {
    for (const field of CATALOG_DATE_FIELDS) {
      delete before[field];
      delete fields[field];
    }
  }
  const providerMetadata = catalogReleaseProviderMetadata(system, remote);
  for (const field of RELEASE_FIELDS_BY_PROVIDER[system]) {
    const edit = provenance.syncCatalogEdits?.[field];
    if (!edit || providerMetadata[field] === undefined || providerMetadata[field] !== edit.before ||
        providerMetadata[field] === edit.value) continue;
    if (field === 'openProjectVersionLocked' && (release.state !== 'planned' || fields.state !== undefined)) continue;
    before[field] = edit.before;
    fields[field] = edit.value;
  }
  if (Object.keys(fields).length) return { before, fields };
}

function reconcileCatalogRelease(record, existing, metadata) {
  const changes = {};
  if (!record.fromCatalog) return changes;
  const pending = existing.provenance.syncCatalogEdits;
  if (pending) {
    const remaining = Object.fromEntries(Object.entries(pending)
      .filter(([field, edit]) => record.catalogProviderMetadata[field] !== edit.value));
    if (Object.keys(remaining).length !== Object.keys(pending).length) metadata.syncCatalogEdits = remaining;
  }

  const incoming = { name: record.name, notes: record.catalogNotes, state: record.catalogState, ...record.catalogDates };
  for (const [field, baseline] of Object.entries(RELEASE_CATALOG_BASELINES)) {
    const value = incoming[field];
    const local = localCatalogField(existing, field);
    if (value === undefined || local === undefined) continue;
    const hash = catalogHash(value);
    const previous = existing.provenance[baseline];
    if (hash === previous || (local !== value && previous !== catalogHash(local))) continue;
    metadata[baseline] = hash;
    if (local !== value) changes[field] = value;
  }
  const localDates = Object.fromEntries(CATALOG_DATE_FIELDS.map(field => [field, localCatalogField(existing, field)]));
  if (!catalogDateRangeValid(localDates, changes)) {
    for (const field of CATALOG_DATE_FIELDS) {
      delete changes[field];
      delete metadata[RELEASE_CATALOG_BASELINES[field]];
    }
  }
  return changes;
}

function localSprintCatalogField(record, field, system) {
  if (field === 'goal') return record.goal ?? '';
  if (system === 'jira' && CATALOG_DATE_FIELDS.includes(field)) {
    const value = record[field];
    if (value == null) return null;
    return value instanceof Date && Number.isFinite(value.getTime()) ? value.toISOString() : undefined;
  }
  return localCatalogField(record, field);
}

function sprintCatalogBaseline(field) {
  return field === 'goal' ? 'syncCatalogGoalHash' : RELEASE_CATALOG_BASELINES[field];
}

function planJiraCatalogSprintEdit(sprint, remote, origin) {
  const provenance = sprint?.provenance;
  if (sprint?.state !== 'planned' || remote?.state !== 'future' || provenance?.system !== 'jira' ||
      provenance.projectId !== origin || provenance.recordId !== String(remote.id)) return undefined;
  const incoming = jiraSprintCatalogValues(remote);
  const fields = {};
  const before = {};
  for (const field of Object.keys(JIRA_SPRINT_FIELDS)) {
    const local = localSprintCatalogField(sprint, field, 'jira');
    const remoteValue = incoming[field];
    // Jira's partial sprint update documents date values, but does not document clears.
    if (typeof local !== 'string' || (field === 'name' && (!local || local !== nameOf(local))) ||
        (field === 'goal' && local.length > 10000) || remoteValue === undefined || local === remoteValue ||
        provenance[sprintCatalogBaseline(field)] !== catalogHash(remoteValue)) continue;
    fields[field] = local;
    before[field] = remoteValue;
  }
  if (!catalogDateRangeValid(incoming, fields)) {
    for (const field of CATALOG_DATE_FIELDS) {
      delete fields[field];
      delete before[field];
    }
  } else if (CATALOG_DATE_FIELDS.some(field => Object.hasOwn(fields, field))) {
    for (const field of CATALOG_DATE_FIELDS) {
      if (incoming[field] !== undefined) before[field] = incoming[field];
    }
  }
  return Object.keys(fields).length ? { before, fields } : undefined;
}

function planJiraCatalogSprintEdits(raw, sprints, origin) {
  const catalog = raw?.jiraProjectSprints;
  if (raw?.jiraProjectSprintsUnavailable || !Array.isArray(catalog)) return [];
  const byId = new Map(catalog.map(row => [String(row.id), row]));
  if (byId.size !== catalog.length) return [];
  const linked = sprints.filter(sprint => sprint.provenance?.system === 'jira' &&
    sprint.provenance.projectId === origin && byId.has(sprint.provenance.recordId));
  const counts = new Map();
  for (const sprint of linked) {
    const id = sprint.provenance.recordId;
    counts.set(id, (counts.get(id) || 0) + 1);
  }
  return linked.flatMap(record => {
    const id = record.provenance.recordId;
    if (counts.get(id) !== 1) return [];
    const row = byId.get(id);
    const change = planJiraCatalogSprintEdit(record, row, origin);
    return change ? [{ record, row, change }] : [];
  });
}

function reconcileCatalogSprint(record, existing, system) {
  if (!record.fromCatalog || existing.state !== 'planned') return undefined;
  const previous = { name: existing.name, plannedStart: existing.plannedStart, plannedEnd: existing.plannedEnd,
    ...(record.catalogGoal === undefined ? {} : { goal: existing.goal }) };
  const incoming = { name: record.name, goal: record.catalogGoal, ...record.catalogDates };
  const metadata = {};
  const changes = {};
  for (const field of Object.keys(previous)) {
    const value = incoming[field];
    const local = localSprintCatalogField(existing, field, system);
    if (value === undefined || local === undefined) continue;
    const baseline = sprintCatalogBaseline(field);
    const hash = catalogHash(value);
    const old = existing.provenance[baseline];
    if (old === hash || (value !== local && old !== catalogHash(local))) continue;
    metadata[baseline] = hash;
    if (value !== local) changes[field] = value;
  }
  const localDates = Object.fromEntries(CATALOG_DATE_FIELDS.map(field => [field, localSprintCatalogField(existing, field, system)]));
  if (!catalogDateRangeValid(localDates, changes)) {
    for (const field of CATALOG_DATE_FIELDS) {
      delete changes[field];
      delete metadata[RELEASE_CATALOG_BASELINES[field]];
    }
  }
  if (Object.keys(metadata).length) return { _id: existing._id, provenance: existing.provenance, previous, metadata, changes };
}

const fold = name => (typeof name === 'string' ? name.trim().toLowerCase() : '');
const sameOrigin = (provenance, system, origin) => !!provenance && provenance.system === system &&
  (provenance.projectId === origin || provenance.projectId === undefined || provenance.projectId === null);
// A sprint can take work while planned or active (server/scrum.js).
const OPEN_SPRINT = new Set(['planned', 'active']);

// Find each source record on THIS board: by its external id first, then by
// name; otherwise plan to create it. `existing` is { sprints, releases } as
// read for the board; a record of any other board is never used, even if it
// was handed in. Returns { resolved: Map(key -> { _id, kind, state }),
// create: [{ kind, document }] } - `document` without the server-owned
// revision, timestamps and incarnation.
function resolvePlanningRecords({ boardId, system, origin, records, existing }) {
  if (typeof boardId !== 'string' || !boardId) invalid('A board is required.');
  const resolved = new Map(), create = [];
  const releaseMetadataUpdates = [];
  const sprintMetadataUpdates = [];
  const pools = {
    sprint: (existing?.sprints || []).filter(row => row && row.boardId === boardId && typeof row._id === 'string'),
    release: (existing?.releases || []).filter(row => row && row.boardId === boardId && typeof row._id === 'string'),
  };
  for (const pool of Object.values(pools)) pool.sort((a, b) => (a._id < b._id ? -1 : a._id > b._id ? 1 : 0));
  const idsByName = new Map();
  for (const record of records) {
    if (record.kind === 'sprint' && record.open === false) continue;
    const key = recordKey(record.kind, fold(record.name));
    const previous = idsByName.get(key);
    idsByName.set(key, previous === undefined || previous === record.recordId ? record.recordId : null);
  }
  for (const record of records) {
    const key = recordKey(record.kind, record.recordId);
    if (resolved.has(key)) continue;
    const pool = pools[record.kind];
    const byId = pool.find(row => sameOrigin(row.provenance, system, origin) && row.provenance.recordId === record.recordId);
    // A name match must identify one source record and one eligible local record.
    const name = fold(record.name);
    const matches = !byId && name && idsByName.get(recordKey(record.kind, name)) === record.recordId
      ? pool.filter(row => fold(row.name) === name &&
        !(sameOrigin(row.provenance, system, origin) && row.provenance.recordId !== record.recordId) &&
        (record.kind !== 'sprint' || (record.open && OPEN_SPRINT.has(row.state || 'planned'))))
      : [];
    const found = byId || (matches.length === 1 ? matches[0] : null);
    const metadata = record.kind !== 'release' ? {} : Object.fromEntries(
      (RELEASE_FIELDS_BY_PROVIDER[system] || [])
        .filter(field => record[field] !== undefined)
        .map(field => [field, record[field]]));
    if (found) {
      if (byId && origin && byId.provenance.projectId === origin && record.kind === 'sprint') {
        const update = reconcileCatalogSprint(record, byId, system);
        if (update) sprintMetadataUpdates.push(update);
      } else if (byId && origin && byId.provenance.projectId === origin && record.kind === 'release') {
        const changes = Object.fromEntries(Object.entries(metadata)
          .filter(([field, value]) => value !== byId.provenance[field]));
        const catalogFields = reconcileCatalogRelease(record, byId, changes);
        const dateFields = CATALOG_DATE_FIELDS.filter(field => Object.hasOwn(catalogFields, field));
        if (Object.keys(changes).length) {
          releaseMetadataUpdates.push({ _id: byId._id, name: byId.name, provenance: byId.provenance, metadata: changes,
            ...(catalogFields.name ? { rename: catalogFields.name } : {}),
            ...(catalogFields.state ? { state: catalogFields.state, previousState: byId.state } : {}),
            ...(Object.hasOwn(catalogFields, 'notes') ? { notes: catalogFields.notes, previousNotes: byId.notes } : {}),
            ...(dateFields.length ? {
              dates: Object.fromEntries(dateFields.map(field => [field, catalogFields[field]])),
              previousDates: Object.fromEntries(CATALOG_DATE_FIELDS.map(field => [field, byId[field]])),
            } : {}) });
        }
      }
      resolved.set(key, { _id: found._id, kind: record.kind, state: found.state || 'planned' });
      continue;
    }
    const _id = syncRecordId({ boardId, kind: record.kind, system, origin, recordId: record.recordId });
    const provenance = { system, projectId: origin, recordId: record.recordId, ...metadata,
      ...(record.fromCatalog ? { syncCatalogNameHash: catalogHash(record.name),
        ...(record.catalogState === undefined ? {} : { syncCatalogStateHash: catalogHash(record.catalogState) }),
        ...(record.catalogGoal === undefined ? {} : { syncCatalogGoalHash: catalogHash(record.catalogGoal) }),
        ...(record.catalogNotes === undefined ? {} : { syncCatalogNotesHash: catalogHash(record.catalogNotes) }),
        ...Object.fromEntries(CATALOG_DATE_FIELDS.filter(field => record.catalogDates?.[field] !== undefined &&
          (record.kind === 'sprint' ? localSprintCatalogField(record, field, system) : localCatalogField(record, field)) === record.catalogDates[field])
          .map(field => [RELEASE_CATALOG_BASELINES[field], catalogHash(record.catalogDates[field])])) } : {}) };
    const document = record.kind === 'sprint'
      ? { _id, boardId, name: record.name, goal: record.goal || '', state: record.open === false ? 'closed' : 'planned', provenance,
        ...(record.startedAt ? { startedAt: record.startedAt } : {}),
        ...(record.completedAt ? { completedAt: record.completedAt } : {}),
        ...(record.plannedStart ? { plannedStart: record.plannedStart } : {}),
        ...(record.plannedEnd ? { plannedEnd: record.plannedEnd } : {}) }
      : { _id, boardId, name: record.name, notes: record.notes || '', state: record.state, provenance,
        ...(record.plannedStart ? { plannedStart: record.plannedStart } : {}),
        ...(record.plannedEnd ? { plannedEnd: record.plannedEnd } : {}),
        ...(record.releasedAt ? { releasedAt: record.releasedAt } : {}) };
    create.push({ kind: record.kind, document });
    // A new historical sprint or release keeps its source state.
    resolved.set(key, { _id, kind: record.kind, state: document.state, created: true });
  }
  return { resolved, create, releaseMetadataUpdates, sprintMetadataUpdates };
}
// The source records an issue planning names, for resolvePlanningRecords.
function planningRecords(planningByIssue) {
  const records = [];
  for (const planning of planningByIssue.values()) {
    if (planning.sprint) records.push(planning.sprint);
    for (const sprint of planning.pastSprints || []) records.push(sprint);
    for (const release of planning.releases || []) records.push(release);
  }
  return records;
}
// An issue's planning in this board's record ids: sprintId (an id, null, or
// undefined) and releaseIds (ids, or undefined). A finished WeKan sprint is
// never assigned, so it reads as "the source said nothing".
function localPlanning(planning, resolved) {
  if (!planning) return {};
  const result = {};
  if (planning.sprint === null) result.sprintId = null;
  else if (planning.sprint) {
    const found = resolved.get(recordKey('sprint', planning.sprint.recordId));
    if (found && OPEN_SPRINT.has(found.state)) result.sprintId = found._id;
  }
  if (planning.pastSprints) {
    const ids = planning.pastSprints.flatMap(sprint => {
      const found = resolved.get(recordKey('sprint', sprint.recordId));
      return found?.state === 'closed' ? [found._id] : [];
    });
    if (ids.length) result.pastSprintIds = [...new Set(ids)].slice(0, 1000);
  }
  if (Array.isArray(planning.releases)) {
    const ids = planning.releases.map(release => resolved.get(recordKey('release', release.recordId))?._id);
    if (ids.every(Boolean)) result.releaseIds = [...new Set(ids)];
  }
  return result;
}

// --- One card -----------------------------------------------------------------
// The card's planning after this run, compared with the last planning Sync
// applied (the baseline, `syncLastSource.sprint` and `.releases`, in this
// board's record ids; '' is "no sprint"):
//   - the source changed since the baseline, or there is none: the source's
//     value is applied - except that a clear (no sprint, no release) is applied
//     only against a baseline, so a first Sync never empties local planning;
//   - the source did not change: the card keeps what it has, so a local edit
//     stays until the source changes that issue's planning.
// Releases merge as sets: the releases the source removed since the baseline
// leave the card, the ones it added join it, and a release only WeKan gave the
// card stays. Running it again on its own result changes nothing.
// `card` is { scrum, scrumRevision, syncLastSource } (missing for a new card).
// Returns { changes: { scrum, scrumRevision } | null, baseline }.
function planCardPlanning({ card = {}, incoming = {}, fields }) {
  const scrum = card.scrum && typeof card.scrum === 'object' ? card.scrum : {};
  const previous = card.syncLastSource && typeof card.syncLastSource === 'object' ? card.syncLastSource : {};
  const baseline = {};
  const metadata = {};
  if (fields.includes('sprint') && Object.hasOwn(incoming, 'sprintId') && incoming.sprintId !== undefined) {
    const local = typeof scrum.sprintId === 'string' ? scrum.sprintId : '';
    const source = incoming.sprintId || '';
    const known = typeof previous.sprint === 'string';
    if (source === local) baseline.sprint = source;
    else if (known && previous.sprint === source) baseline.sprint = source;
    else if (!known && source === '') baseline.sprint = '';
    else { metadata.sprintId = source || null; baseline.sprint = source; }
  }
  if (fields.includes('releases') && Array.isArray(incoming.releaseIds)) {
    const local = cardReleaseIds(scrum);
    const source = incoming.releaseIds;
    const known = Array.isArray(previous.releases) ? previous.releases : null;
    let next;
    if (known) {
      const removed = new Set(known.filter(id => !source.includes(id)));
      const added = source.filter(id => !known.includes(id));
      next = [...local.filter(id => !removed.has(id)), ...added.filter(id => !local.includes(id))];
    } else next = [...local, ...source.filter(id => !local.includes(id))];
    next = next.slice(0, MAX_CARD_RELEASES);
    if (JSON.stringify(next) !== JSON.stringify(local)) metadata.releaseIds = next;
    baseline.releases = [...source];
  }
  if (fields.includes('sprint') && Array.isArray(incoming.pastSprintIds)) {
    const past = Array.isArray(scrum.pastSprintIds) ? scrum.pastSprintIds : [];
    const movingFrom = metadata.sprintId !== undefined && scrum.sprintId && scrum.sprintId !== metadata.sprintId;
    const existing = movingFrom ? [...new Set([...past, scrum.sprintId])] : past;
    const current = metadata.sprintId === undefined ? scrum.sprintId : metadata.sprintId;
    const added = incoming.pastSprintIds.filter(id => id !== current && !existing.includes(id))
      .slice(0, Math.max(0, 1000 - existing.length));
    if (added.length) {
      metadata.pastSprintIds = [...existing, ...added];
      baseline.pastSprints = added;
    }
  }
  if (!Object.keys(metadata).length) return { changes: null, baseline };
  let after = applyCardReleaseChange(scrum, metadata);
  if (Object.hasOwn(metadata, 'sprintId')) {
    after = { ...after, sprintId: metadata.sprintId };
    // Historical membership, as a manual change records it (server/scrum.js).
    if (scrum.sprintId && scrum.sprintId !== metadata.sprintId) {
      after.pastSprintIds = [...new Set([...(Array.isArray(scrum.pastSprintIds) ? scrum.pastSprintIds : []), scrum.sprintId])];
    }
  }
  if (metadata.pastSprintIds) after.pastSprintIds = metadata.pastSprintIds;
  const revision = Number.isSafeInteger(card.scrumRevision) && card.scrumRevision >= 0 ? card.scrumRevision : 0;
  return { changes: { scrum: after, scrumRevision: revision + 1 }, baseline };
}

// --- The saved step -----------------------------------------------------------
// The card scrum keys Sync may change; every other key must stay as it was.
const SYNC_SCRUM_KEYS = ['sprintId', 'pastSprintIds', 'releaseId', 'releaseIds'];
const plain = value => !!value && typeof value === 'object' && !Array.isArray(value) &&
  [Object.prototype, null].includes(Object.getPrototypeOf(value));
const idList = value => Array.isArray(value) && value.length <= 1000 && value.every(id => typeof id === 'string' && id);
// A card's scrum object as a saved step may carry it.
function validStepScrum(scrum) {
  if (!plain(scrum)) return false;
  // The sprint, and the legacy first release (models/lib/scrum.js): an id or null.
  for (const key of ['sprintId', 'releaseId']) {
    if (Object.hasOwn(scrum, key) && scrum[key] !== null && (typeof scrum[key] !== 'string' || !scrum[key])) return false;
  }
  if (Object.hasOwn(scrum, 'releaseIds') && (!idList(scrum.releaseIds) || scrum.releaseIds.length > MAX_CARD_RELEASES)) return false;
  if (Object.hasOwn(scrum, 'pastSprintIds') && !idList(scrum.pastSprintIds)) return false;
  return true;
}
// The baseline values a step may record.
function validPlanningBaseline(key, value) {
  if (key === 'sprint') return typeof value === 'string' && value.length <= 200;
  return idList(value) && (key === 'pastSprints' || value.length <= MAX_CARD_RELEASES);
}
// A planning change in a saved step: only Sync's keys change, the revision
// moves on by one with it (and only with it), and the baseline says the
// change came from the planning mapping. Throws a code string, as the journal does.
function validatePlanningChange(step, fail) {
  const before = step.before || {}, after = step.after;
  const beforeScrum = before.scrum === undefined ? {} : before.scrum;
  const afterScrum = after.scrum === undefined ? {} : after.scrum;
  const encode = value => JSON.stringify(value === undefined ? null : value);
  const changedKeys = [...new Set([...Object.keys(beforeScrum), ...Object.keys(afterScrum)])]
    .filter(key => encode(beforeScrum[key]) !== encode(afterScrum[key]));
  const scrumChanged = changedKeys.length > 0 || (step.kind === 'create' && Object.hasOwn(after, 'scrum'));
  if (step.kind === 'create') {
    if (Object.hasOwn(after, 'scrumRevision') !== Object.hasOwn(after, 'scrum')) fail('invalid-sync-operation-planning');
    if (Object.hasOwn(after, 'scrumRevision') && after.scrumRevision !== 1) fail('invalid-sync-operation-planning');
  } else {
    const revision = value => (value === undefined ? 0 : value);
    const expected = scrumChanged ? revision(before.scrumRevision) + 1 : revision(before.scrumRevision);
    if (revision(after.scrumRevision) !== expected) fail('invalid-sync-operation-planning');
  }
  if (!scrumChanged) return;
  if (changedKeys.some(key => !SYNC_SCRUM_KEYS.includes(key))) fail('sync-operation-unmapped-planning-change');
  const source = after.syncLastSource || {};
  if (!Object.hasOwn(source, 'sprint') && !Object.hasOwn(source, 'pastSprints') && !Object.hasOwn(source, 'releases')) fail('invalid-sync-operation-planning');
  if (changedKeys.includes('sprintId') && !Object.hasOwn(source, 'sprint')) fail('invalid-sync-operation-planning');
  if (changedKeys.includes('pastSprintIds') && !Object.hasOwn(source, 'sprint') &&
      !Object.hasOwn(source, 'pastSprints')) fail('invalid-sync-operation-planning');
  if (changedKeys.some(key => key === 'releaseId' || key === 'releaseIds') && !Object.hasOwn(source, 'releases')) fail('invalid-sync-operation-planning');
  if (Object.hasOwn(afterScrum, 'releaseIds') && (afterScrum.releaseIds[0] ?? null) !== (afterScrum.releaseId ?? null)) {
    fail('invalid-sync-operation-planning');
  }
}

module.exports = { planJiraCatalogSprintEdits, planJiraCatalogSprintEdit, jiraSprintCatalogValues, JIRA_SPRINT_FIELDS, planCatalogReleaseEdit, catalogReleaseNotes, catalogReleaseState, catalogReleaseDates, catalogDateRangeValid, CATALOG_DATE_KEYS, catalogReleaseProviderMetadata, RELEASE_CATALOG_INTERNAL_FIELDS, PLANNING_FIELDS, SOURCE_PLANNING, syncPlanningFields, sourceDate, sourcePlanning,
  syncRecordId, resolvePlanningRecords, planningRecords, localPlanning, planCardPlanning, sourceProjectPlanning,
  SYNC_SCRUM_KEYS, validStepScrum, validPlanningBaseline, validatePlanningChange };
