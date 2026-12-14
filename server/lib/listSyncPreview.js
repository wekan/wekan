const { RELEASE_CATALOG_INTERNAL_FIELDS } = require('../../models/lib/listSyncPlanning');
const { OPENPROJECT_LABEL_COLLECTIONS } = require('../../models/lib/openProjectVersions');
const { MAPPED_FIELDS } = require('../../models/lib/listSyncTimeEstimates');
const { COMMENT_SYNC_SOURCES, DEPENDENCY_SYNC_SOURCES, SUBTASK_SYNC_SOURCES, DUE_DATE_SYNC_SOURCES, START_DATE_SYNC_SOURCES } = require('../../models/lib/apiSyncSources');
const { boardLabelIdsByName, openProjectLabelAliases, selectedIssueLabelNames, planIssueLabels, planIssueComments } = require('../../models/lib/listSyncIssueDetails');

function previewIssueLabels(tasks, type, boardLabels, cards = []) {
  const tasksByIssue = new Map(tasks.map(task => [String(task.externalId), task]));
  const byIssue = new Map([...tasksByIssue].map(([id, task]) => [id, selectedIssueLabelNames(task, type)]));
  const namesById = new Map((boardLabels || []).map(label => [label._id, label.name]));
  const byCard = new Map();
  for (const card of cards) {
    const task = tasksByIssue.get(String(card.syncExternalId));
    if (!task) continue;
    const previous = (card.syncLabelIds || []).map(id => namesById.get(id)).filter(Boolean);
    byCard.set(card._id, selectedIssueLabelNames(task, type, previous));
  }
  const byName = boardLabelIdsByName(boardLabels);
  const requested = [...byIssue.values(), ...byCard.values()].flatMap(names => names || []);
  const aliases = type === 'openproject' ? openProjectLabelAliases(requested, byName) : new Map();
  // Give not-yet-created labels distinct IDs for this comparison only.
  for (const name of requested) {
    const canonical = aliases.get(name) || name;
    if (!byName.has(canonical)) byName.set(canonical, Symbol());
    if (canonical !== name) byName.set(name, byName.get(canonical));
  }
  return { byIssue, byCard, byName };
}

function previewMirroredComments(tasks, cards, comments, sourceType) {
  const byIssue = new Map(tasks.map(task => [String(task.externalId), task]));
  const byCard = new Map();
  for (const comment of comments) {
    const rows = byCard.get(comment.cardId) || [];
    rows.push(comment);
    byCard.set(comment.cardId, rows);
  }
  const edited = new Set();
  for (const card of cards) {
    const task = byIssue.get(String(card.syncExternalId));
    if (!task) continue;
    const { insertComments, updateComments, removeComments } = planIssueComments(task, byCard.get(card._id), sourceType);
    if (insertComments.length || updateComments.length || removeComments.length) edited.add(card._id);
  }
  const added = new Set(tasks.filter(task => planIssueComments(task).insertComments.length).map(task => String(task.externalId)));
  return { edited, added };
}

function sameOpenProjectTimeEntries(card, { entries, omitted }) {
  return (card.openProjectTimeEntriesOmitted || 0) === omitted &&
    JSON.stringify(card.openProjectTimeEntries || []) === JSON.stringify(entries);
}

const SYNC_FIELDS = ['title', 'description', 'spentTime', 'estimate', ...MAPPED_FIELDS, 'dueDate', 'startDate', 'reminderDate', 'dueComplete'];
const hasValue = value => value !== undefined && value !== null && value !== '' &&
  (!Array.isArray(value) || value.length > 0);

// Describe the normalized fields actually available to this Sync run. No source
// values or credentials belong in omission diagnostics. Deep provider-specific
// schema auditing is separate from this normalized-field inventory.
function syncCoverage(parsed, source) {
  const selected = new Set(source.fields === undefined ? ['title', 'description'] : source.fields);
  const counts = new Map();
  for (const task of parsed.tasks) {
    for (const [field, value] of Object.entries(task)) {
      if (field === 'externalId' || field === 'googleTaskOrder' || field === 'plankaLabelState' || !hasValue(value)) continue;
      const parent = field === 'parent_ref' && SUBTASK_SYNC_SOURCES.includes(source.type);
      const sourceLabels = (field === 'tags' && ['jira', 'notionapi', 'redmineapi'].includes(source.type)) ||
        (field === 'redmineTrackerLabels' && source.type === 'redmineapi') ||
        (source.type === 'openproject' && (field === 'partialOpenProjectLabels' ||
          OPENPROJECT_LABEL_COLLECTIONS.some(collection => collection.field === field))) ||
        (field === 'microsoftTodoLabels' && source.type === 'mstodo') ||
        (field === 'plankaLabels' && source.type === 'planka');
      const hierarchy = source.type === 'openproject' && ['openProjectHierarchySelections', 'openProjectChoiceCatalogs', 'openProjectScalarSelections', 'openProjectChoiceFieldTypes'].includes(field);
      const reminder = source.type === 'mstodo' && field === 'date_reminder';
      const completion = ['notionapi', 'openproject', 'redmineapi'].includes(source.type) && field === 'due_complete';
      const part = completion ? 'dueComplete' : reminder ? 'reminderDate' : hierarchy ? 'openProjectHierarchy' : sourceLabels ? 'labels' : parent ? 'subtasks' : DUE_DATE_SYNC_SOURCES.includes(source.type) && field === 'date_due' ? 'dueDate'
        : START_DATE_SYNC_SOURCES.includes(source.type) && field === 'date_started' ? 'startDate' : field;
      const supported = SYNC_FIELDS.includes(part) || parent || sourceLabels || hierarchy ||
        (COMMENT_SYNC_SOURCES.includes(source.type) && field === 'comments') ||
        (['taiga', 'openproject'].includes(source.type) && field === 'attachments') ||
        (DEPENDENCY_SYNC_SOURCES.includes(source.type) && field === 'dependencies');
      if (supported && selected.has(part)) continue;
      const reason = supported ? 'excluded' : 'unmapped';
      const key = `${reason}:${field}`;
      const row = counts.get(key) || { field: field.slice(0, 200), reason, count: 0 };
      row.count++;
      counts.set(key, row);
    }
  }
  const rows = [...counts.values()].sort((a, b) => a.field.localeCompare(b.field));
  return { rows: rows.slice(0, 100), fields: rows.length,
    truncated: rows.length > 100,
    parserWarnings: Array.isArray(parsed.warnings) ? parsed.warnings.length : 0,
    parserUnsupported: Array.isArray(parsed.unsupported) ? parsed.unsupported.length : 0 };
}

function prepareSyncWrites(plan, baselines) {
  if (!plan) return;
  // A parser column label is descriptive. Mapped workflow moves are handled
  // separately from field updates.
  plan.toUpdate = plan.toUpdate.map(({ cardId, changes }) => {
    const { column_name, ...applied } = changes;
    return { cardId, changes: applied };
  }).filter(row => Object.keys(row.changes).length);
  const updates = new Map(plan.toUpdate.map(row => [row.cardId, row]));
  for (const [cardId, baseline] of baselines) {
    let update = updates.get(cardId);
    if (!update) { update = { cardId, changes: {} }; plan.toUpdate.push(update); }
    update.changes.syncLastSource = baseline;
  }
}

function describeSyncPreview({ plan, cards, coverage, blocked, listMoves = [], openProjectEntries, issueLabels, openProjectLabelWrites, mirroredComments, mirroredMembers, mirroredWatchers, checklistUpdates = [], subtaskUpdates = [], dependencyUpdates = [], taskOrderUpdates = [], voterUpdates = [], jiraCollectionUpdates = [], attachmentUpdates = [], repositoryDetailUpdates = [], hierarchy, releaseMetadataUpdates = [], sprintMetadataUpdates = [], sprintWriteBack = [] }) {
  const summary = { blocked, coverage, items: [], total: 0, truncated: false };
  if (blocked || !plan) return summary;
  const byId = new Map([...cards, ...listMoves].map(card => [card._id, card]));
  summary.created = plan.toCreate.length;
  const updates = new Map(plan.toUpdate.map(({ cardId, changes }) => [
    cardId, Object.keys(changes).filter(field => field !== 'scrumRevision'),
  ]));
  for (const card of listMoves) {
    updates.set(card._id, [...(updates.get(card._id) || []), 'list']);
  }
  if (openProjectEntries) {
    for (const card of cards) {
      const entries = openProjectEntries.get(String(card.syncExternalId));
      if (!entries || sameOpenProjectTimeEntries(card, entries)) continue;
      updates.set(card._id, [...(updates.get(card._id) || []), 'timeEntries']);
    }
  }
  if (issueLabels) {
    for (const card of cards) {
      const names = issueLabels.byCard.get(card._id);
      if (!names || !planIssueLabels(card, names, issueLabels.byName, true).labelIds) continue;
      updates.set(card._id, [...(updates.get(card._id) || []), 'labels']);
    }
  }
  for (const cardId of openProjectLabelWrites || []) {
    const fields = updates.get(cardId) || [];
    if (!fields.includes('labels')) updates.set(cardId, [...fields, 'labels']);
  }
  for (const cardId of mirroredComments?.edited || []) {
    updates.set(cardId, [...(updates.get(cardId) || []), 'comments']);
  }
  for (const cardId of mirroredMembers?.edited || []) {
    updates.set(cardId, [...(updates.get(cardId) || []), 'members']);
  }
  for (const cardId of mirroredWatchers?.edited || []) {
    updates.set(cardId, [...(updates.get(cardId) || []), 'openProjectWatchers']);
  }
  for (const cardId of dependencyUpdates) {
    updates.set(cardId, [...(updates.get(cardId) || []), 'dependencies']);
  }
  for (const cardId of subtaskUpdates) {
    updates.set(cardId, [...(updates.get(cardId) || []), 'subtasks']);
  }
  for (const cardId of taskOrderUpdates) {
    updates.set(cardId, [...(updates.get(cardId) || []), 'taskOrder']);
  }
  for (const cardId of voterUpdates) {
    updates.set(cardId, [...(updates.get(cardId) || []), 'jiraVoterIdentities']);
  }
  for (const cardId of repositoryDetailUpdates) {
    updates.set(cardId, [...(updates.get(cardId) || []), 'issueDetails']);
  }
  for (const cardId of attachmentUpdates) {
    updates.set(cardId, [...(updates.get(cardId) || []), 'attachments']);
  }
  for (const [cardId, field] of jiraCollectionUpdates) {
    updates.set(cardId, [...(updates.get(cardId) || []), field]);
  }
  for (const cardId of checklistUpdates) {
    updates.set(cardId, [...(updates.get(cardId) || []), 'checklists']);
  }
  for (const cardId of hierarchy?.updates || []) {
    updates.set(cardId, [...(updates.get(cardId) || []), 'openProjectHierarchy']);
  }
  if (hierarchy?.catalogsUpdated) summary.hierarchyCatalogsUpdated = hierarchy.catalogsUpdated;
  summary.updated = updates.size;
  summary.archived = plan.toArchive.length;
  const append = item => { summary.total++; if (summary.items.length < 100) summary.items.push(item); };
  for (const task of plan.toCreate) append({ action: 'create', externalId: String(task.externalId),
    title: (task.title || 'Imported item').slice(0, 500), fields: [
      ...SYNC_FIELDS.filter(field => task[field] !== undefined),
      ...(openProjectEntries?.get(String(task.externalId))?.entries.length ? ['timeEntries'] : []),
      ...(issueLabels?.byIssue.get(String(task.externalId))?.length ? ['labels'] : []),
      ...(mirroredComments?.added.has(String(task.externalId)) ? ['comments'] : []),
      ...(mirroredMembers?.added.has(String(task.externalId)) ? ['members'] : []),
      ...(mirroredWatchers?.added.has(String(task.externalId)) ? ['openProjectWatchers'] : []),
      ...(hierarchy?.creations.has(String(task.externalId)) ? ['openProjectHierarchy'] : []),
    ] });
  for (const [cardId, fields] of updates) {
    const card = byId.get(cardId);
    // A planning change is one item, `scrum`; its revision is bookkeeping.
    append({ action: 'update', externalId: String(card.syncExternalId), title: (card.title || '').slice(0, 500),
      fields, ...(openProjectLabelWrites?.has(cardId) ? { openProjectLabelWriteBack: true } : {}) });
  }
  for (const cardId of plan.toArchive) {
    const card = byId.get(cardId);
    append({ action: 'archive', externalId: String(card.syncExternalId), title: (card.title || '').slice(0, 500), fields: [] });
  }
  for (const { previous, changes } of sprintMetadataUpdates) {
    const fields = Object.keys(changes);
    if (fields.length) append({ action: 'update', sprintMetadata: true, title: previous.name,
      sprintName: changes.name, sprintGoalChanged: fields.includes('goal'), sprintStartChanged: fields.includes('plannedStart'),
      sprintEndChanged: fields.includes('plannedEnd'), fields });
  }
  for (const { record, change: { before, fields: changed } } of sprintWriteBack) {
    const fields = Object.keys(changed);
    append({ action: 'update', sprintMetadata: true, jiraSprintWriteBack: true, title: before.name || record.name,
      sprintName: changed.name, sprintGoalChanged: fields.includes('goal'), sprintStartChanged: fields.includes('plannedStart'),
      sprintEndChanged: fields.includes('plannedEnd'), fields });
  }
  for (const { name, metadata, rename, notes, dates, state } of releaseMetadataUpdates) {
    const title = (name || '').slice(0, 500);
    if (rename || notes !== undefined || dates || state) append({ action: 'update', releaseMetadata: true, title, releaseName: rename,
      releaseNotesChanged: notes !== undefined, releaseStartChanged: Object.hasOwn(dates || {}, 'plannedStart'),
      releaseEndChanged: Object.hasOwn(dates || {}, 'plannedEnd'),
      ...(state ? { releaseStateLabel: `scrum-state-${state}` } : {}),
      fields: [...(rename ? ['name'] : []), ...(notes !== undefined ? ['description'] : []), ...Object.keys(dates || {}),
        ...(state ? ['state'] : [])] });
    if (Object.keys(metadata).every(field => RELEASE_CATALOG_INTERNAL_FIELDS.includes(field))) continue;
    if (typeof metadata.jiraArchived === 'boolean') {
      append({ action: 'update', releaseArchive: true, jiraArchived: metadata.jiraArchived, title, fields: [] });
    } else {
      const { openProjectVersionLocked, openProjectVersionSharing } = metadata;
      append({ action: 'update', releaseMetadata: true, title, fields: [],
        ...(typeof openProjectVersionLocked === 'boolean'
          ? { versionLockChanged: true, versionLocked: openProjectVersionLocked } : {}),
        ...(openProjectVersionSharing ? { versionSharing: openProjectVersionSharing } : {}),
      });
    }
  }
  summary.truncated = summary.total > summary.items.length;
  return summary;
}
module.exports = { syncCoverage, prepareSyncWrites, describeSyncPreview, sameOpenProjectTimeEntries, previewIssueLabels, previewMirroredComments };
