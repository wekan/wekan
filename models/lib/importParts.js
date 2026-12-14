'use strict';

// WHAT TO IMPORT, applied to the document before a creator sees it (#1173).
//
// The selection popup is one list, and on an export it says what goes out. On
// an IMPORT it says what comes in - and the honest way to make that true for
// every source is to take the parts out of the parsed document rather than to
// teach five creators (WeKan, Trello, Jira, CSV, Kanboard) a selection each.
// A creator that never sees a comment cannot import one.
//
// The keys are the ones a WeKan export writes, plus the names Trello and the
// Kanboard-shaped parsers use for the same things, because the pruning happens
// after parsing and before creation - the one point every source passes through.
//
// A section that is NOT in the selection is emptied, never deleted: the
// creators read `board.cards`, `board.checklists` and so on directly, and an
// undefined array is a crash where an empty one is "there were none".

import { JIRA_COMPUTED_TIME_FIELDS } from './jiraVotes.js';
import { OPENPROJECT_WORK_FIELDS, OPENPROJECT_DERIVED_DATES, OPENPROJECT_BOOLEAN_FIELDS, OPENPROJECT_ORIGIN_FIELDS, OPENPROJECT_COST_TOTAL_FIELDS, OPENPROJECT_REPOSITORY_FIELDS, openProjectTextValue } from './openProjectDurations.js';
const OPENPROJECT_CUSTOM_PROPERTIES = [
  ...OPENPROJECT_WORK_FIELDS.map(({ remote }) => remote),
  ...Object.keys(OPENPROJECT_DERIVED_DATES),
  ...Object.keys(OPENPROJECT_BOOLEAN_FIELDS),
  ...Object.keys(OPENPROJECT_ORIGIN_FIELDS),
  ...Object.keys(OPENPROJECT_COST_TOTAL_FIELDS),
  'storyPoints', 'duration', 'statusMetadata', 'customFieldObjects', 'displayId', 'parentDisplayId', 'position', 'wekanSourceBacklogPosition',
];

// selection key -> the arrays it covers, whatever the source calls them
const PART_ARRAYS = {
  comments: ['comments', 'cardComments', 'actions'],
  checklists: ['checklists', 'checklistItems'],
  attachments: ['attachments'],
  'custom-fields': ['customFields'],
  activities: ['activities'],
  subtasks: ['subtaskItems'],
};

function pruneOpenProject(doc, wanted) {
  if (!wanted.has('description')) delete doc.description;
  const embedded = doc._embedded;
  const rows = Array.isArray(doc) ? doc : embedded?.elements || doc.elements;
  if (!Array.isArray(rows)) return;
  if (!wanted.has('dates')) {
    if (embedded) delete embedded.timeEntries;
    delete doc.timeEntriesUnavailable;
    delete doc.timeEntriesSkipped;
  }
  if (!wanted.has('custom-fields')) {
    if (embedded) {
      delete embedded.schemas;
      delete embedded.customFieldItems;
      delete embedded.customFieldCatalogs;
    }
    delete doc.customFieldWeightsUnavailable;
    delete doc.customFieldCatalogsUnavailable;
  }
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const details = row._embedded;
    if (!wanted.has('description')) delete row.description;
    if (!wanted.has('subtasks') && row._links && typeof row._links === 'object') {
      if (wanted.has('custom-fields')) {
        const parentDisplayId = openProjectTextValue(row, 'parentDisplayId');
        if (parentDisplayId !== undefined) row.parentDisplayId = parentDisplayId;
        const parentReference = openProjectTextValue(row, 'parentReference');
        if (parentReference !== undefined) row.wekanSourceParent = parentReference;
      }
      delete row._links.parent;
    }
    if (!wanted.has('comments') && details) delete details.activities;
    if (!wanted.has('attachments')) {
      if (details) delete details.attachments;
      delete row.wekanAttachments;
    }
    if (!wanted.has('dependencies')) {
      if (details) {
        delete details.relations;
        delete details.relationsUnavailable;
      }
      delete row.relationRecords;
    }
    if (!wanted.has('people')) {
      delete row.wekanSourceAuthor;
      delete row.wekanSourceReporter;
      if (details) delete details.watchers;
      if (wanted.has('custom-fields')) {
        const path = openProjectTextValue(row, 'watchersReference');
        if (path !== undefined) row.wekanSourceWatchers = path;
      }
      if (row._links && typeof row._links === 'object') {
        for (const role of ['assignee', 'responsible', 'author', 'reporter', 'watchers', 'allocatedPrincipals']) delete row._links[role];
      }
    }
    if (!wanted.has('dates')) {
      for (const key of ['startDate', 'dueDate', 'due_date', 'date', 'createdAt', 'updatedAt', 'spentTime', 'wekanDueComplete', 'openProjectStatusClosed']) delete row[key];
      if (details) delete details.timeEntries;
    }
    if (!wanted.has('custom-fields')) {
      if (details) {
        delete details.schema;
        delete details.revisions;
        delete details.revisionsUnavailable;
        delete details.costsByType;
        delete details.costsByTypeUnavailable;
        delete details.meetingAgendaItems;
        delete details.meetingAgendaItemsUnavailable;
        delete details.activityEmojiReactions;
        delete details.activityEmojiReactionsUnavailable;
        delete details.fileLinks;
        delete details.fileLinksUnavailable;
        for (const { key } of Object.values(OPENPROJECT_REPOSITORY_FIELDS)) {
          delete details[key];
          delete details[key + 'Unavailable'];
        }
      }
      for (const values of [row, row._links]) {
        for (const key of Object.keys(values || {})) if (/^custom(?:Field\d+(?:Errors)?|Comment\d+)$/.test(key)) delete values[key];
      }
      for (const key of OPENPROJECT_CUSTOM_PROPERTIES) delete row[key];
      delete row.wekanSourceSchema;
      delete row.wekanSourceWorkPackage;
      delete row.wekanSourceMarkdown;
      delete row.wekanSourceFileLinks;
      delete row.categoryReferences;
      delete row.labelReferences;
      delete row.targetVersionReferences;
      delete row.observedVersionReferences;
      delete row.wekanSourceRelations;
      delete row.wekanSourceActivities;
      delete row.wekanSourceWatchers;
      delete row.wekanSourceTimeEntries;
      delete row.wekanSourceAttachments;
      delete row.wekanSourceAvailableWatchers;
      delete row.wekanSourceAvailableRelationCandidates;
      delete row.wekanSourceCostsByType;
      delete row.costSummaryRecords;
      delete row.meetingAgendaRecords;
      delete row.wekanSourceRevisions;
      delete row.wekanSourceWorkspace;
      delete row.wekanSourceType;
      delete row.wekanSourceStatus;
      delete row.wekanSourcePriority;
      delete row.wekanSourceBudget;
      delete row.wekanSourceProjectPhase;
      delete row.wekanSourceProjectPhaseDefinition;
      delete row.wekanSourceParent;
      if (row._links && typeof row._links === 'object') {
        if (row._links.project && typeof row._links.project === 'object') delete row._links.project.href;
        if (row._links.type && typeof row._links.type === 'object') delete row._links.type.href;
        if (row._links.status && typeof row._links.status === 'object') delete row._links.status.href;
        if (row._links.priority && typeof row._links.priority === 'object') delete row._links.priority.href;
        for (const category of [row._links.category, ...(Array.isArray(row._links.categories) ? row._links.categories : [])]) {
          if (typeof category?.href === 'string') delete category.href;
        }
        delete row._links.schema;
        delete row._links.budget;
        delete row._links.projectPhaseDefinition;
        const phase = row._links.projectPhase;
        if (phase && typeof phase === 'object' && phase.href !== null) delete phase.href;
        if (row._links.parent && typeof row._links.parent === 'object') delete row._links.parent.displayId;
        delete row._links.self;
        delete row._links.markdown;
        delete row._links.fileLinks;
        for (const { key } of Object.values(OPENPROJECT_REPOSITORY_FIELDS)) delete row._links[key];
        delete row._links.relations;
        delete row._links.activities;
        delete row._links.watchers;
        delete row._links.timeEntries;
        delete row._links.attachments;
        delete row._links.availableWatchers;
        delete row._links.availableRelationCandidates;
        delete row._links.costsByType;
        delete row._links.revisions;
        delete row._links.ancestors;
        delete row._links.children;
        delete row._links.customActions;
      }
    }
  }
}

function pruneImportDocument(doc, fields, source) {
  // No selection is "everything", the same rule every exporter follows.
  if (!doc || typeof doc !== 'object' || !Array.isArray(fields) || fields.length === 0) {
    return doc;
  }
  const wanted = new Set(fields);
  if (source === 'openproject') pruneOpenProject(doc, wanted);
  if ((source === 'basecamp' || doc.basecamp === true) && (!wanted.has('attachments') || !wanted.has('checklists'))) {
    const cards = (Array.isArray(doc.cardTables) ? doc.cardTables : [])
      .flatMap(table => Array.isArray(table?.lists) ? table.lists : [])
      .flatMap(list => Array.isArray(list?.cards) ? list.cards : []);
    const todos = (Array.isArray(doc.todolists) ? doc.todolists : [])
      .flatMap(list => Array.isArray(list?.todos) ? list.todos : []);
    for (const item of [...cards, ...todos]) {
      if (!item || typeof item !== 'object') continue;
      if (!wanted.has('checklists')) {
        delete item.steps;
        delete item.subtasks_count;
        delete item.subtasks_completed_count;
        delete item.subtasks_url;
      }
      if (wanted.has('attachments')) continue;
      for (const row of [item, ...(Array.isArray(item.comments) ? item.comments : [])]) {
        if (!row || typeof row !== 'object') continue;
        delete row.content_attachments;
        delete row.description_attachments;
      }
    }
  }
  if (!wanted.has('description') && (source === 'jira' || Array.isArray(doc.issues))) {
    delete doc.jiraProjectDetailsUnavailable;
    if (doc.board && typeof doc.board === 'object') {
      delete doc.board.description;
      delete doc.board.projectCategory;
      delete doc.board.projectIdentity;
    }
  }
  if (!wanted.has('scrum') || !wanted.has('custom-fields')) delete doc.wekanScrumMapping;
  if (!wanted.has('scrum')) {
    delete doc.jiraProjectVersions;
    delete doc.jiraProjectVersionsUnavailable;
    delete doc.jiraProjectSprints;
    delete doc.jiraSprintAuditEvents;
    delete doc.jiraDataLakeSprintHistory;
    delete doc.jiraSprintBoardColumns;
    delete doc.jiraProjectStatuses;
    delete doc.jiraProjectSprintsUnavailable;
    delete doc.wekanLocalSprintIds;
    delete doc.wekanSprintSnapshotLists;
    delete doc.wekanArchivedSprintSnapshotLists;
  }
  // Jira time tracking is nested in issues rather than top-level customFields.
  // Prune both supported representations so fallback fields cannot restore a
  // value the user explicitly excluded in the existing import selector.
  for (const issue of Array.isArray(doc.issues) ? doc.issues : []) {
    const values = issue?.fields;
    if (!values || typeof values !== 'object') continue;
    const tracking = values.timetracking;
    if (!wanted.has('scrum')) {
      delete values.issuetype;
      if (values.status && typeof values.status === 'object') delete values.status.statusCategory;
    }
    if (!wanted.has('custom-fields')) {
      delete values.environment;
      delete values.timeoriginalestimate;
      delete values.timeestimate;
      for (const { sourceField } of Object.values(JIRA_COMPUTED_TIME_FIELDS)) delete values[sourceField];
      if (tracking && typeof tracking === 'object') {
        delete tracking.originalEstimateSeconds;
        delete tracking.remainingEstimateSeconds;
        delete tracking.originalEstimate;
        delete tracking.remainingEstimate;
      }
    }
    // Jira's attachments are per issue, not a top-level array.
    if (!wanted.has('attachments')) {
      delete values.attachment;
      delete issue.wekanAttachments;
    }
    if (!wanted.has('people') && values.votes && typeof values.votes === 'object') delete values.votes.voters;
    if (!wanted.has('dates')) {
      delete values.timespent;
      if (tracking && typeof tracking === 'object') {
        delete tracking.timeSpentSeconds;
        delete tracking.timeSpent;
      }
    }
  }
  if (!wanted.has('scrum')) {
    delete doc.scrumTransfer;
    delete doc.scrumTransferLosses;
    for (const row of [doc, ...(doc.cards || []), ...(doc.lists || []), ...(doc.swimlanes || [])]) {
      delete row.scrum;
      delete row.scrumRevision;
      delete row.scrumImportLosses;
    }
  }
  // An array is only emptied when its key is a KNOWN part that was not chosen -
  // an unknown key is somebody else's data and is left alone.
  for (const [key, arrays] of Object.entries(PART_ARRAYS)) {
    if (wanted.has(key)) continue;
    for (const name of arrays) {
      if (Array.isArray(doc[name])) doc[name] = [];
    }
  }
  return doc;
}

export { pruneImportDocument, PART_ARRAYS };
