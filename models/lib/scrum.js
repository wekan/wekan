// Canonical Scrum metadata. Pure validation is shared by methods and transfers.
const LIMIT = 10000;
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
function fail(message) { throw new Error(message); }
function object(value, keys) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype) fail('Expected a plain object');
  for (const key of Object.keys(value)) if (!keys.includes(key)) fail(`Unsupported field: ${key}`);
  return value;
}
function text(value, max = LIMIT) {
  if (typeof value !== 'string' || value.length > max || value.includes('\0')) fail('Invalid text');
  return value;
}
function id(value) { return value === null ? null : text(value, 200) || fail('Empty identifier'); }
function number(value) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1e12) fail('Invalid nonnegative number');
  return value;
}
function ids(value) {
  if (!Array.isArray(value) || value.length > 1000) fail('Invalid reference list');
  return [...new Set(value.map(v => { if (v === null) fail('Null reference'); return id(v); }))];
}
function choice(value, options) { if (!options.includes(value)) fail('Invalid option'); return value; }
function date(value) {
  if (value === null) return null;
  if (!(value instanceof Date) && (typeof value !== 'string' || !/^\d{4}-\d\d-\d\d(?:T\d\d:\d\d:\d\d(?:\.\d{1,3})?Z)?$/.test(value))) fail('Use an ISO UTC date');
  const result = new Date(value);
  if (!Number.isFinite(result.getTime())) fail('Invalid date');
  if (typeof value === 'string' && result.toISOString().slice(0, 10) !== value.slice(0, 10)) fail('Invalid calendar date');
  return result;
}
function normalize(value, definitions) {
  object(value, Object.keys(definitions));
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, definitions[key](item)]));
}
function revision(value) { if (!Number.isSafeInteger(value) || value < 0) fail('Invalid revision'); return value; }
const nullableNumber = value => value === null ? null : number(value);
function catalogHash(value) {
  if (typeof value !== 'string' || !/^[0-9a-f]{64}$/.test(value)) fail('Invalid Sync catalog baseline');
  return value;
}
const OPENPROJECT_VERSION_SHARING = ['none', 'descendants', 'hierarchy', 'tree', 'system'];
const PROVIDER_RELEASE_FIELDS = {
  jiraArchived: v => choice(v, [true, false]),
  openProjectVersionLocked: v => choice(v, [true, false]),
  openProjectVersionSharing: v => choice(v, OPENPROJECT_VERSION_SHARING),
};
const RELEASE_FIELDS_BY_PROVIDER = Object.assign(Object.create(null), {
  jira: ['jiraArchived'],
  openproject: ['openProjectVersionLocked', 'openProjectVersionSharing'],
});

function normalizeCatalogEdits(value) {
  return normalize(value, Object.fromEntries(Object.entries(PROVIDER_RELEASE_FIELDS)
    .map(([field, validate]) => [field, edit => normalize(edit, { before: validate, value: validate })])));
}

function editReleaseCatalog(provenance, state, edits) {
  const fields = RELEASE_FIELDS_BY_PROVIDER[provenance?.system];
  if (!fields || !provenance.projectId || !provenance.recordId) fail('Release has no linked provider version');
  const current = provenance.syncCatalogEdits || {};
  const next = { ...current };
  for (const [field, value] of Object.entries(object(edits, fields))) {
    const validate = PROVIDER_RELEASE_FIELDS[field];
    const observed = validate(provenance[field]);
    validate(value);
    if (value === observed) delete next[field];
    else if (current[field]?.value !== value) {
      if (field === 'openProjectVersionLocked' && state !== 'planned') fail('Only planned releases can change version locking');
      next[field] = { before: observed, value };
    }
  }
  return { ...provenance, syncCatalogEdits: next };
}

function provenance(value) {
  const result = normalize(value, {
    system: v => text(v, 100), projectId: v => text(v, 500), recordId: v => text(v, 500),
    sourceTimestamp: date, unit: v => text(v, 80),
    ...PROVIDER_RELEASE_FIELDS,
    syncCatalogEdits: normalizeCatalogEdits,
    syncCatalogNameHash: catalogHash,
    syncCatalogGoalHash: catalogHash,
    syncCatalogNotesHash: catalogHash,
    syncCatalogStateHash: catalogHash,
    syncCatalogStartHash: catalogHash,
    syncCatalogEndHash: catalogHash,
  });
  return result;
}
const DEFAULT_SCRUM_SETTINGS = Object.freeze({
  enabled: false, productGoal: '', definitionOfDone: '', definitionOfReady: '', estimateSource: 'poker',
  // The meeting helpers (models/lib/scrumMeetings.js), on unless turned off.
  standupTimer: true, standupMinutes: 2, retrospectiveBoard: true,
  estimateCustomFieldId: null, estimateUnit: 'points', completionPolicy: 'dueComplete',
  productOwnerId: null, scrumMasterId: null, developerIds: [], workingDays: [1, 2, 3, 4, 5], visibility: {},
});
function normalizeScrumSettings(value) {
  return normalize(value, {
    visibility: v => normalize(v, Object.fromEntries([
      'cardSprint', 'cardPastSprints', 'cardRelease', 'cardIssueType', 'cardAcceptanceCriteria',
      'cardBacklogRank', 'minicardSprint', 'minicardPastSprints', 'minicardRelease', 'minicardIssueType',
      'minicardAcceptanceCriteria', 'minicardBacklogRank', 'listCategory', 'swimlaneSprint', 'swimlaneRelease', 'swimlanePurpose',
    ].map(key => [key, flag => { if (typeof flag !== 'boolean') fail('Invalid visibility flag'); return flag; }]))),
    enabled: v => { if (typeof v !== 'boolean') fail('Invalid enabled flag'); return v; },
    productGoal: text, definitionOfDone: text, definitionOfReady: text,
    standupTimer: v => { if (typeof v !== 'boolean') fail('Invalid standup flag'); return v; },
    standupMinutes: v => { if (!Number.isInteger(v) || v < 1 || v > 15) fail('Invalid standup minutes'); return v; },
    retrospectiveBoard: v => { if (typeof v !== 'boolean') fail('Invalid retrospective flag'); return v; },
    estimateSource: v => choice(v, ['poker', 'customField']), estimateCustomFieldId: id,
    estimateUnit: v => text(v, 80).trim() || fail('Estimate unit is required'),
    completionPolicy: v => choice(v, ['dueComplete', 'doneLists']),
    productOwnerId: id, scrumMasterId: id, developerIds: ids,
    workingDays: v => {
      if (!Array.isArray(v) || !v.length || v.length > 7) fail('Invalid working days');
      return [...new Set(v.map(day => choice(day, [1, 2, 3, 4, 5, 6, 7])))];
    },
  });
}
function normalizeScrumMetadata(kind, value) {
  const definitions = {
    card: { sprintId: id, pastSprintIds: ids, backlogRank: nullableNumber, releaseId: id,
      releaseIds: v => { const list = ids(v); if (list.length > MAX_CARD_RELEASES) fail('Too many releases'); return list; },
      issueType: v => text(v, 100), acceptanceCriteria: text },
    list: { category: v => choice(v, ['backlog', 'todo', 'doing', 'done']) },
    swimlane: { sprintId: id, releaseId: id, purpose: v => text(v, 1000) },
  };
  if (!definitions[kind]) fail('Invalid metadata kind');
  return normalize(value, definitions[kind]);
}
// A card's releases (2026-10-08). A card used to have one release,
// `scrum.releaseId`; it now has a list, `scrum.releaseIds`. Nothing is migrated
// in bulk: a card written before keeps `releaseId` alone and is read as a list
// of that one release, and every write from here on stores the list AND keeps
// `releaseId` as its first entry, so an older reader (a downgraded server, an
// older importer, a REST client) still sees a release it knows. Reading both
// fields, and always the same way, is what makes mixed data safe:
//   - `releaseIds` is the list when it is an array;
//   - `releaseId`, when set and not already in it, is one more release, read
//     FIRST - it is what an older writer that knew only that field last set.
// Duplicates collapse, and the result is the same however often it is read or
// written back (cardReleaseIds(withCardReleaseIds(x, cardReleaseIds(x))) is
// cardReleaseIds(x)).
const MAX_CARD_RELEASES = 100;
const releaseIdString = value => typeof value === 'string' && value !== '';
function cardReleaseIds(scrum) {
  if (!scrum || typeof scrum !== 'object') return [];
  const list = Array.isArray(scrum.releaseIds) ? scrum.releaseIds.filter(releaseIdString) : [];
  return [...new Set([...(releaseIdString(scrum.releaseId) ? [scrum.releaseId] : []), ...list])];
}
// The sprint and release IDs a record's shown Scrum fields name that a cached
// list of names (`state.sprints`, `state.releases`: [{ _id, name }]) does not
// have. The card and minicard fields (client/components/boards/scrum/
// scrumFields.js) read names from a cache keyed by the board's settings
// revision, and creating a sprint or a release does not change that revision:
// a card put into a release created after the cache was filled showed
// "Release:" with no name. An ID the cache does not know means the cache is
// stale, so the caller asks again. `fields` are the shown fields: 'sprintId',
// 'pastSprintIds', 'releaseIds' (a card's list, its legacy releaseId read
// too) and 'releaseId' (a swimlane's one).
function unknownScrumNameIds(scrum, fields, state) {
  if (!state || !scrum || typeof scrum !== 'object') return [];
  const known = list => new Set((Array.isArray(list) ? list : []).map(row => row && row._id));
  const sprints = known(state.sprints); const releases = known(state.releases);
  const missing = new Set();
  const check = (ids, names) => { for (const id of ids) if (releaseIdString(id) && !names.has(id)) missing.add(id); };
  for (const field of fields || []) {
    if (field === 'sprintId') check([scrum.sprintId], sprints);
    else if (field === 'pastSprintIds') check(Array.isArray(scrum.pastSprintIds) ? scrum.pastSprintIds : [], sprints);
    else if (field === 'releaseIds') check(cardReleaseIds(scrum), releases);
    else if (field === 'releaseId') check([scrum.releaseId], releases);
  }
  return [...missing].sort();
}
const hasReleaseFields = scrum => !!scrum && typeof scrum === 'object' && (own(scrum, 'releaseId') || own(scrum, 'releaseIds'));
// The stored form: both fields, the list deduplicated, `releaseId` its first.
function withCardReleaseIds(scrum, releaseIds) {
  const list = [...new Set((releaseIds || []).filter(releaseIdString))];
  return { ...(scrum || {}), releaseId: list[0] ?? null, releaseIds: list };
}
// What one metadata write does to the releases, from the fields it names
// (`changes` already through normalizeScrumMetadata):
//   - `releaseIds` replaces the list; a `releaseId` sent with it must be its
//     first entry (or null with an empty list), never a contradiction;
//   - `releaseId` alone is an older caller's single release: null clears the
//     releases, an id becomes the FIRST release and the others stay - the
//     release that caller showed was the first one, and it cannot see the rest;
//   - neither: the releases stay as they were, in the stored form.
function applyCardReleaseChange(before, changes) {
  const merged = { ...(before || {}), ...changes };
  let list;
  if (own(changes, 'releaseIds')) {
    list = changes.releaseIds;
    if (own(changes, 'releaseId') && changes.releaseId !== (list[0] ?? null)) fail('releaseId must be the first of releaseIds');
  } else if (own(changes, 'releaseId')) {
    list = changes.releaseId === null ? [] : [changes.releaseId, ...cardReleaseIds(before).slice(1)];
  } else {
    if (!hasReleaseFields(before)) return merged;
    list = cardReleaseIds(before);
  }
  return withCardReleaseIds(merged, list);
}
// For files other WeKan versions read (the native Scrum transfer, Jira's
// import plan): one release is written as `releaseId` alone, exactly as before,
// so an older importer still reads it; only a card with several carries
// `releaseIds`, which an older importer refuses as an unknown field instead of
// silently keeping one of them.
function portableCardReleases(scrum) {
  if (!hasReleaseFields(scrum)) return scrum;
  const list = cardReleaseIds(scrum);
  const result = { ...scrum };
  delete result.releaseId; delete result.releaseIds;
  if (list.length) result.releaseId = list[0];
  if (list.length > 1) result.releaseIds = list;
  return result;
}
function normalizeScrumRecord(kind, value) {
  const common = { name: v => text(v, 200).trim() || fail('Name is required'), goal: text,
    plannedStart: date, plannedEnd: date, provenance };
  const definitions = {
    sprint: { ...common, capacity: nullableNumber, capacityUnit: v => text(v, 80) },
    release: { ...common, notes: text, releasedAt: date, state: v => choice(v, ['planned', 'released', 'cancelled']) },
    event: { sprintId: id, kind: v => choice(v, ['planning', 'daily', 'review', 'retrospective']),
      name: common.name, startsAt: date, timeboxMinutes: v => { number(v); if (v > 10080) fail('Timebox too long'); return v; },
      notes: text, followUpCardIds: ids, provenance },
  };
  if (!definitions[kind]) fail('Invalid record kind');
  const result = normalize(value, definitions[kind]);
  if (result.plannedStart && result.plannedEnd && result.plannedStart > result.plannedEnd) fail('Start must precede end');
  return result;
}
function getCardEstimate(card, settings = DEFAULT_SCRUM_SETTINGS) {
  const value = settings.estimateSource === 'customField'
    ? (card.customFields || []).find(field => field._id === settings.estimateCustomFieldId)?.value
    : card.poker?.estimation;
  if (typeof value === 'number') return Number.isFinite(value) && value >= 0 ? value : null;
  if (typeof value === 'string' && /^\d+(?:\.\d+)?$/.test(value)) {
    const n = Number(value); return Number.isFinite(n) ? n : null;
  }
  return null;
}
function isScrumCardDone(card, settings, lists = []) {
  return settings.completionPolicy === 'doneLists'
    ? lists.some(list => list._id === card.listId && list.scrum?.category === 'done')
    : card.dueComplete === true;
}
function sprintSnapshot(cards, settings, lists, at = new Date()) {
  // No card or list cap (maintainer decision of 2026-10-03): the rows are
  // stored in chunks (server/lib/scrumSnapshotStore.js), never in one document.
  const doneLists = settings.completionPolicy === 'doneLists'
    ? new Set(lists.filter(list => list.scrum?.category === 'done').map(list => list._id)) : null;
  const rows = cards.map(card => ({ cardId: card._id, estimate: getCardEstimate(card, settings),
    done: doneLists ? doneLists.has(card.listId) : card.dueComplete === true, archived: card.archived === true, listId: card.listId }));
  return { at, unit: settings.estimateUnit, estimateSource: settings.estimateSource,
    workingDays: [...(settings.workingDays || DEFAULT_SCRUM_SETTINGS.workingDays)],
    estimateCustomFieldId: settings.estimateCustomFieldId, completionPolicy: settings.completionPolicy,
    cards: rows, missingEstimates: rows.filter(row => row.estimate === null).length,
    totalEstimate: rows.reduce((sum, row) => sum + (row.estimate ?? 0), 0) };
}
function scrumRevisionSelector(doc) {
  return own(doc, 'scrumRevision') ? { scrumRevision: doc.scrumRevision } : { scrumRevision: { $exists: false } };
}
module.exports = { DEFAULT_SCRUM_SETTINGS, normalizeScrumSettings, normalizeScrumMetadata,
  normalizeScrumRecord, editReleaseCatalog, OPENPROJECT_VERSION_SHARING, RELEASE_FIELDS_BY_PROVIDER, getCardEstimate, isScrumCardDone, sprintSnapshot, scrumRevisionSelector,
  validateScrumRevision: revision, cardReleaseIds, withCardReleaseIds, applyCardReleaseChange,
  portableCardReleases, unknownScrumNameIds, MAX_CARD_RELEASES };
