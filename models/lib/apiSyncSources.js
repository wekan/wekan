'use strict';

const { JIRA_COMPUTED_TIME_FIELDS } = require('./jiraVotes');

// List Sync provider directions and project lookup. The API import catalog
// supplies the names and lookup availability for services with an import client.
// The list's Sync settings hold the same things as for every source: the
// address (fixed for a hosted service, as GitHub's is), the "project" - here
// the id of what was chosen from the service's own list (the Sync popup's
// list button, apiImportList) - and the credential, server-only in
// ListSyncCredentials: the access token, or Planka's username and password.
// Each parser gives a task its id as `externalId`, which is how a re-fetched
// task finds its card (models/lib/listSyncReconcile.js).
//
// Pure, no Meteor: tests/apiSyncSources.test.cjs.

const { apiImportService } = require('./apiImportServices');

const SYNC_PROVIDERS = {
  jira: { writeBack: ['title', 'description', 'status', 'card-start', 'due-date', 'scrum-estimate', 'scrum-releases', 'scrum-sprint'] },
  github: { name: 'GitHub' },
  gitlab: { name: 'GitLab', writeBack: [] },
  gitea: { name: 'Gitea' },
  forgejo: { name: 'Forgejo' },
  openproject: { writeBack: ['title', 'description', 'card-start', 'due-date', 'due-complete',
    'sync-original-time', 'sync-remaining-time', 'scrum-estimate', 'type', 'billing-budget', 'scrum-releases', 'scrum-sprint'] },
  youtrackapi: { url: null, sign: 'urltoken', archiveMissing: false },
  focalboardapi: { url: null, sign: 'urltoken', archiveMissing: false },
  confluence: { url: null, sign: 'usertoken', archiveMissing: false },
  tasksorgcaldav: { url: null, sign: 'usertoken', archiveMissing: false },
  zenkit: { url: 'https://zenkit.com', sign: 'token', archiveMissing: false },
  mslistsapi: { url: null, sign: 'urltoken', archiveMissing: false,
    writeBack: ['title', 'description', 'card-start', 'due-date'] },
  plannerapi: { url: 'https://graph.microsoft.com', sign: 'token', archiveMissing: false,
    writeBack: ['title', 'description', 'due-complete', 'card-start', 'due-date'] },
  mstodo: { url: 'https://graph.microsoft.com', sign: 'token', writeBack: ['title', 'description', 'due-date', 'card-start'] },
  onenote: { url: 'https://graph.microsoft.com', sign: 'token' },
  // Keep lists the notes visible to the token. Losing access is not a deletion.
  googlekeep: { url: 'https://keep.googleapis.com', sign: 'token', archiveMissing: false },
  teams: { url: 'https://graph.microsoft.com', sign: 'token' },
  googletasks: { url: 'https://tasks.googleapis.com', sign: 'token', writeBack: ['title', 'description', 'due-date'] },
  azuredevopsapi: { url: null, sign: 'urltoken', archiveMissing: false },
  ticktickapi: { url: 'https://api.ticktick.com', sign: 'token', archiveMissing: false },
  todoistapi: { url: 'https://api.todoist.com', sign: 'token', writeBack: ['title', 'description', 'comments'] },
  teamworkapi: { url: null, sign: 'urltoken', writeBack: ['title', 'due-complete', 'estimate'] },
  basecamp: { url: null, sign: 'accounttoken', writeBack: ['title', 'due-date', 'due-complete'] },
  meistertaskapi: { url: 'https://www.meistertask.com', sign: 'token', archiveMissing: false, writeBack: ['title', 'description', 'due-date', 'due-complete'] },
  businessmapapi: { url: null, sign: 'urltoken', archiveMissing: false },
  fizzyapi: { url: null, sign: 'urltoken', archiveMissing: false },
  quireapi: { url: 'https://quire.io', sign: 'token', archiveMissing: false },
  kanbanflow: { url: 'https://kanbanflow.com', sign: 'token' },
  linearapi: { url: 'https://api.linear.app', sign: 'token' },
  clickupapi: { url: 'https://api.clickup.com', sign: 'token' },
  asana: { url: 'https://app.asana.com', sign: 'token' },
  mondayapi: { url: 'https://api.monday.com', sign: 'token' },
  wrikeapi: { url: null, sign: 'urltoken' },
  redmineapi: { url: null, sign: 'urltoken' },
  notionapi: { url: 'https://api.notion.com', sign: 'token' },
  taiga: { url: null, sign: 'urltoken' },
  planeapi: { url: null, sign: 'urltoken' },
  vikunjaapi: { url: null, sign: 'urltoken', writeBack: ['title', 'description', 'card-start', 'due-date', 'due-complete'] },
  kanboard: { url: null, sign: 'usertoken', writeBack: ['title', 'description'] },
  deck: { url: null, sign: 'usertoken' },
  planka: { url: null, sign: 'password', writeBack: ['title', 'description', 'due-date', 'due-complete', 'spent-time-hours', 'labels', 'comments', 'checklists'] },
  // The API key in the username field, the token as the credential.
  trellolist: { name: 'Trello', url: 'https://api.trello.com', sign: 'keytoken', writeBack: ['title', 'description'] },
};

function listSyncProvider(type) {
  if (!Object.hasOwn(SYNC_PROVIDERS, type)) return null;
  const provider = SYNC_PROVIDERS[type];
  const service = apiImportService(type);
  return { ...provider, name: provider.name || service.name, projectLookup: Boolean(service) };
}

const SYNC_CAPABLE_SOURCES = Object.keys(SYNC_PROVIDERS);
const WRITE_BACK_SOURCES = SYNC_CAPABLE_SOURCES.filter(type => SYNC_PROVIDERS[type].writeBack !== undefined);
const API_SYNC_SOURCES = Object.fromEntries(SYNC_CAPABLE_SOURCES.filter(type => SYNC_PROVIDERS[type].sign).map(type => {
  const { name, url, sign } = listSyncProvider(type);
  return [type, { name, url, sign }];
}));

const ISSUE_CALENDAR_DATE_SOURCES = ['jira', 'openproject', 'redmineapi', 'linearapi'];
const CALENDAR_DUE_DATE_SOURCES = [...ISSUE_CALENDAR_DATE_SOURCES, 'basecamp', 'googletasks', 'wrikeapi', 'mondayapi', 'teamworkapi', 'azuredevopsapi'];
const CALENDAR_START_DATE_SOURCES = ['jira', 'openproject', 'redmineapi', 'wrikeapi', 'mondayapi', 'basecamp', 'teamworkapi', 'azuredevopsapi'];
const START_DATE_SYNC_SOURCES = [...CALENDAR_START_DATE_SOURCES, 'tasksorgcaldav', 'focalboardapi', 'zenkit', 'planeapi', 'vikunjaapi', 'kanboard', 'trellolist', 'clickupapi', 'asana', 'todoistapi', 'mstodo', 'notionapi', 'quireapi', 'plannerapi', 'ticktickapi', 'mslistsapi'];
const DUE_DATE_SYNC_SOURCES = [...CALENDAR_DUE_DATE_SOURCES, 'tasksorgcaldav', 'focalboardapi', 'zenkit', 'planeapi', 'vikunjaapi', 'kanboard', 'deck', 'mstodo', 'trellolist', 'planka', 'clickupapi', 'asana', 'todoistapi', 'notionapi', 'quireapi', 'meistertaskapi', 'businessmapapi', 'plannerapi', 'ticktickapi', 'mslistsapi'];

const API_SYNC_TYPES = Object.keys(API_SYNC_SOURCES);

function isApiSyncSource(type) {
  return Object.prototype.hasOwnProperty.call(API_SYNC_SOURCES, type);
}

// The address of a hosted service; null for one the member gives (Planka).
function apiSyncFixedUrl(type) {
  return isApiSyncSource(type) ? API_SYNC_SOURCES[type].url : null;
}

function basecampSyncAccount(url) {
  const match = /^https:\/\/3\.basecampapi\.com\/([1-9]\d{0,19})\/?$/.exec(url || '');
  if (!match) throw new Error('Use https://3.basecampapi.com/ followed by the Basecamp account ID.');
  return match[1];
}

// What the service's client signs in with, from the list's Sync settings and
// its stored credential: { token } or Planka's { url, username, password }.
function apiSyncCredentials(type, syncSource, credential) {
  if (!isApiSyncSource(type)) throw new Error('Not a service Sync source.');
  const token = String((credential && credential.token) || '');
  if (!token) throw new Error('Save Sync settings with the service\'s sign-in before syncing.');
  if (API_SYNC_SOURCES[type].sign === 'accounttoken') return { token, account: basecampSyncAccount(syncSource?.url) };
  if (API_SYNC_SOURCES[type].sign === 'token') return { token };
  if (API_SYNC_SOURCES[type].sign === 'urltoken') return { url: syncSource?.url || '', token };
  const username = String((credential && credential.username) || '').trim();
  if (API_SYNC_SOURCES[type].sign === 'keytoken') {
    if (!username) throw new Error('Trello needs its API key in the Sync settings\' username field.');
    return { key: username, token };
  }
  if (API_SYNC_SOURCES[type].sign === 'usertoken') {
    if (!username) throw new Error(API_SYNC_SOURCES[type].name + ' needs its username in the Sync settings.');
    return { url: syncSource?.url || '', username, token };
  }
  if (!username) throw new Error('Planka needs its username in the Sync settings.');
  return { url: String((syncSource && syncSource.url) || ''), username, password: token };
}

// How many items a fetched document holds, for the Sync report.
function apiSyncItemCount(type, raw) {
  if (!raw || typeof raw !== 'object') return 0;
  if (type === 'confluence') return Array.isArray(raw.results) ? raw.results.length : 0;
  if (type === 'mstodo' || type === 'googletasks') {
    return (Array.isArray(raw.lists) ? raw.lists : [])
      .reduce((n, list) => n + (list && Array.isArray(list.tasks) ? list.tasks.length : 0), 0);
  }
  if (type === 'focalboardapi') return Array.isArray(raw.blocks) ? raw.blocks.filter(block =>
    block?.type === 'card' && typeof block.id === 'string' && !(Number(block.deleteAt) > 0) && block.fields?.isTemplate !== true).length : 0;
  if (type === 'tasksorgcaldav') return Array.isArray(raw.calendarData) ? raw.calendarData.length : 0;
  if (type === 'zenkit') return Array.isArray(raw.entries) ? raw.entries.length : 0;
  if (type === 'googlekeep') return Array.isArray(raw.notes) ? raw.notes.length : 0;
  if (type === 'teams') return Array.isArray(raw.chats) ? raw.chats.length : 0;
  if (type === 'onenote') return (raw.notebooks || []).reduce((total, notebook) =>
    total + (notebook.sections || []).reduce((count, section) => count + (section.pages || []).length, 0), 0);
  if (type === 'mslistsapi') return Array.isArray(raw.items) ? raw.items.length : 0;
  if (type === 'teamworkapi') return Array.isArray(raw.tasks) ? raw.tasks.length : 0;
  if (['kanboard', 'vikunjaapi', 'planeapi', 'fizzyapi', 'quireapi', 'meistertaskapi', 'businessmapapi', 'plannerapi'].includes(type)) return Array.isArray(raw.tasks) ? raw.tasks.length : 0;
  if (type === 'azuredevopsapi') return Array.isArray(raw.workItems) ? raw.workItems.length : 0;
  if (type === 'deck') return (raw.stacks || []).reduce((count, stack) =>
    count + (stack.cards || []).length, 0);
  if (type === 'basecamp') {
    return (raw.cardTables || []).reduce((count, table) =>
      count + (table.lists || []).reduce((total, list) => total + (list.cards || []).length, 0), 0) +
      (raw.todolists || []).reduce((count, list) => count + (list.todos || []).length, 0);
  }
  if (['kanbanflow', 'todoistapi', 'ticktickapi'].includes(type)) {
    return (Array.isArray(raw.tasks) ? raw.tasks.length : 0);
  }
  if (['clickupapi', 'wrikeapi'].includes(type)) return Array.isArray(raw.tasks) ? raw.tasks.length : 0;
  if (type === 'mondayapi') return Array.isArray(raw.items) ? raw.items.reduce((sum, item) =>
    sum + 1 + (Array.isArray(item?.subitems) ? item.subitems.length : 0), 0) : 0;
  if (type === 'asana') return Array.isArray(raw.data) ? raw.data.length : 0;
  if (['linearapi', 'youtrackapi'].includes(type)) return Array.isArray(raw.issues) ? raw.issues.length : 0;
  if (type === 'redmineapi') return Array.isArray(raw.issues) ? raw.issues.length : 0;
  if (type === 'notionapi') return Array.isArray(raw.pages) ? raw.pages.length : 0;
  if (type === 'taiga') {
    return ['user_stories', 'tasks', 'issues', 'epics']
      .reduce((count, key) => count + (Array.isArray(raw[key]) ? raw[key].length : 0), 0);
  }
  if (type === 'trellolist') {
    return Array.isArray(raw.cards) ? raw.cards.length : 0;
  }
  if (type === 'planka') {
    const cards = raw.planka && raw.planka.included && raw.planka.included.cards;
    return Array.isArray(cards) ? cards.length : 0;
  }
  return 0;
}

const DEPENDENCY_SYNC_SOURCES = ['zenkit', 'vikunjaapi', 'linearapi', 'redmineapi', 'openproject', 'jira', 'notionapi', 'quireapi', 'businessmapapi'];

const LABEL_SYNC_SOURCES = ['kanboard', 'linearapi', 'youtrackapi', 'focalboardapi', 'zenkit', 'azuredevopsapi', 'planeapi', 'vikunjaapi', 'jira', 'openproject', 'mstodo', 'planka', 'notionapi', 'teamworkapi', 'redmineapi', 'fizzyapi', 'quireapi', 'meistertaskapi', 'businessmapapi', 'plannerapi'];
const COMMENT_SYNC_SOURCES = ['kanboard', 'youtrackapi', 'focalboardapi', 'basecamp', 'fizzyapi', 'businessmapapi', 'quireapi', 'meistertaskapi', 'teams', 'vikunjaapi', 'planka', 'taiga', 'todoistapi', 'openproject', 'redmineapi', 'jira'];
const SUBTASK_SYNC_SOURCES = ['tasksorgcaldav', 'zenkit', 'azuredevopsapi', 'onenote', 'planeapi', 'vikunjaapi', 'taiga', 'asana', 'openproject', 'jira', 'clickupapi', 'linearapi', 'redmineapi', 'todoistapi', 'googletasks', 'wrikeapi', 'mondayapi', 'teamworkapi', 'quireapi', 'meistertaskapi', 'businessmapapi'];

const SOURCE_PLANNING = {
  jira: ['sprint', 'releases'], gitlab: ['sprint', 'releases'], openproject: ['sprint', 'releases'],
  github: ['releases'], gitea: ['releases'], forgejo: ['releases'],
};

const { OPENPROJECT_READ_ONLY_WORK_NAMES, OPENPROJECT_DERIVED_DATES, OPENPROJECT_BOOLEAN_FIELDS, OPENPROJECT_TEXT_FIELDS } = require('./openProjectDurations');

function listSyncFields(type) {
  if (!SYNC_CAPABLE_SOURCES.includes(type)) return [];
  const planning = SOURCE_PLANNING[type] || [];
  if (type === 'onenote') return ['title', 'description', 'subtasks'];
  if (type === 'meistertaskapi') return ['title', 'description', 'dueDate', 'dueComplete', 'spentTime', 'subtasks', 'comments', 'labels', 'meistertaskPeople'];
  if (type === 'mslistsapi') return ['title', 'description', 'startDate', 'dueDate'];
  if (type === 'plannerapi') return ['title', 'description', 'startDate', 'dueDate', 'dueComplete', 'labels', 'plannerPeople', 'checklists'];
  if (type === 'businessmapapi') return ['title', 'description', 'dueDate', 'dueComplete', 'labels', 'comments', 'checklists', 'businessmapPeople', 'subtasks', 'dependencies'];
  if (type === 'fizzyapi') return ['title', 'description', 'dueComplete', 'labels', 'checklists', 'comments', 'fizzyPeople', 'attachments'];
  if (type === 'quireapi') return ['title', 'description', 'startDate', 'dueDate', 'dueComplete', 'spentTime', 'subtasks', 'dependencies', 'labels', 'comments'];
  if (type === 'teamworkapi') return ['title', 'description', 'startDate', 'dueDate', 'dueComplete', 'subtasks', 'estimate', 'labels', 'teamworkPeople'];
  if (type === 'azuredevopsapi') return ['title', 'description', 'startDate', 'dueDate', 'dueComplete', 'spentTime', 'labels', 'subtasks'];
  if (type === 'ticktickapi') return ['title', 'description', 'startDate', 'dueDate', 'dueComplete'];
  if (type === 'kanboard') return ['title', 'description', 'startDate', 'dueDate', 'dueComplete', 'spentTime', 'labels', 'comments', 'checklists', 'custom-fields', 'kanboardPeople'];
  if (type === 'deck') return ['title', 'description', 'dueDate', 'dueComplete', 'deckPeople'];
  if (type === 'planeapi') return ['title', 'description', 'startDate', 'dueDate', 'dueComplete', 'labels', 'subtasks', 'planePeople'];
  if (type === 'vikunjaapi') return ['title', 'description', 'startDate', 'dueDate', 'dueComplete', 'labels', 'subtasks', 'dependencies', 'comments'];
  if (type === 'jira') return ['title', 'description', 'dueDate', 'startDate', 'spentTime', 'estimate',
    'originalEstimate', 'remainingEstimate', 'jiraVotes', 'jiraWatchCount', ...Object.keys(JIRA_COMPUTED_TIME_FIELDS), 'jiraStatus', 'jiraStatusCategory', 'jiraResolution', 'jiraResolutionTimestamp', 'jiraCreatedTimestamp', 'jiraUpdatedTimestamp', 'jiraStatusCategoryChangedTimestamp', 'jiraEnvironment', 'jiraIssueType', 'jiraAssignee', 'jiraReporter', 'jiraCreator', 'jiraPeople', 'jiraVoterIdentities', 'jiraHistory', 'jiraWebLinks', ...planning, 'dependencies', 'subtasks', 'comments', 'labels', 'attachments'];
  if (type === 'openproject') return ['title', 'description', 'dueDate', 'dueComplete', 'startDate', 'spentTime', ...planning,
    'dependencies', 'subtasks', 'comments', 'attachments', 'labels', 'timeEntries', 'openProjectPeople', 'openProjectResponsiblePeople', 'openProjectWatchers', 'openProjectHierarchy', 'originalEstimate', 'remainingEstimate', 'progress',
    ...Object.keys(OPENPROJECT_READ_ONLY_WORK_NAMES), ...Object.keys(OPENPROJECT_DERIVED_DATES), ...Object.keys(OPENPROJECT_BOOLEAN_FIELDS), ...Object.keys(OPENPROJECT_TEXT_FIELDS), 'openProjectMilestone', 'position', 'estimate'];
  return [
    'title', 'description',
    ...(['gitlab', 'notionapi'].includes(type) ? ['estimate'] : []),
    ...planning,
    ...(DEPENDENCY_SYNC_SOURCES.includes(type) ? ['dependencies'] : []),
    ...(SUBTASK_SYNC_SOURCES.includes(type) ? ['subtasks'] : []),
    ...(COMMENT_SYNC_SOURCES.includes(type) ? ['comments'] : []),
    ...(type === 'taiga' ? ['attachments', 'taigaPeople'] : []),
    ...(type === 'redmineapi' ? ['redminePeople'] : []),
    ...(type === 'basecamp' ? ['basecampPeople', 'checklists', 'attachments'] : []),
    ...(type === 'todoistapi' ? ['todoistPeople'] : []),
    ...(type === 'kanbanflow' ? ['kanbanflowPeople'] : []),
    ...(LABEL_SYNC_SOURCES.includes(type) ? ['labels'] : []),
    ...(type === 'trellolist' ? ['startDate', 'dueDate', 'trelloPeople'] : [
      ...(DUE_DATE_SYNC_SOURCES.includes(type) ? ['dueDate'] : []),
      ...(START_DATE_SYNC_SOURCES.includes(type) ? ['startDate'] : []),
    ]),
    ...(['tasksorgcaldav', 'youtrackapi', 'planka', 'notionapi', 'wrikeapi', 'mondayapi', 'redmineapi', 'basecamp'].includes(type) ? ['dueComplete'] : []),
    ...(type === 'notionapi' ? ['notionPeople'] : []),
    ...(type === 'asana' ? ['asanaPeople'] : []),
    ...(type === 'clickupapi' ? ['clickupPeople'] : []),
    ...(type === 'linearapi' ? ['linearPeople'] : []),
    ...(type === 'wrikeapi' ? ['wrikePeople'] : []),
    ...(type === 'mondayapi' ? ['mondayPeople'] : []),
    ...(['github', 'gitlab', 'gitea', 'forgejo'].includes(type) ? ['repositoryPeople'] : []),
    ...(['planka', 'notionapi'].includes(type) ? ['spentTime'] : []),
    ...(type === 'planka' ? ['checklists', 'plankaPeople'] : []),
    ...(type === 'focalboardapi' ? ['checklists'] : []),
    ...(type === 'mstodo' ? ['reminderDate'] : []),
    ...(type === 'googletasks' ? ['taskOrder'] : []),
  ];
}

const LIST_SYNC_FIELDS = [...new Set(SYNC_CAPABLE_SOURCES.flatMap(listSyncFields))];

const todoistDiscussionId = projectId => `todoist-project:${projectId}`;

module.exports = { listSyncProvider, SYNC_CAPABLE_SOURCES, WRITE_BACK_SOURCES, SOURCE_PLANNING, LIST_SYNC_FIELDS, listSyncFields, LABEL_SYNC_SOURCES, COMMENT_SYNC_SOURCES, ISSUE_CALENDAR_DATE_SOURCES, CALENDAR_START_DATE_SOURCES, START_DATE_SYNC_SOURCES, CALENDAR_DUE_DATE_SOURCES, DUE_DATE_SYNC_SOURCES, todoistDiscussionId, DEPENDENCY_SYNC_SOURCES, SUBTASK_SYNC_SOURCES, API_SYNC_SOURCES, API_SYNC_TYPES, isApiSyncSource, apiSyncFixedUrl, apiSyncCredentials, basecampSyncAccount, apiSyncItemCount };
