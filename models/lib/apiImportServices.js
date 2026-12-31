'use strict';

// Import from a service's API (decided 2026-10-14): Planka, Microsoft To Do,
// Microsoft OneNote and Teams (2026-11-21), KanbanFlow, Basecamp, Google Tasks
// and Google Keep. The member types what the service needs; server/apiImport.js lists what can be imported and
// fetches the chosen one with those credentials - used for that request and
// never stored - and the import page then imports the fetched JSON like a
// pasted export, through the service's parser (models/lib/<key>ApiFormat.js)
// and the generalized importer, members step and all.
//
// Each service's client is models/lib/apiImport/<key>.js, plain Node:
//   list(credentials, request)       -> [{ id, name }] what can be imported
//   fetch(credentials, id, request)  -> the JSON its parser reads
// `request(url, { method, headers, body })` resolves to the parsed JSON body
// and rejects with an Error carrying `.status` on a non-2xx answer; the
// server passes one that goes through the SSRF guard
// (server/lib/apiImportRequest.js), tests a fake, and the live tests
// (releases/live-tests/<key>-import.mjs) plain fetch.
//
// fields: what the import page asks for, in order. `secret` fields are
// password inputs, cleared once sent. `url` is the service's address for a
// self-hosted one; a hosted service's address is fixed in its client.

const API_IMPORT_SERVICES = [
  { key: 'confluence', name: 'Confluence', batch: true,
    directExport: { listMethod: 'apiExportListConfluence', writeMethod: 'apiExportConfluence', fields: ['description', 'subtasks'] },
    fields: [
      { name: 'url', label: 'api-import-url', required: true },
      { name: 'username', label: 'api-import-username', required: true },
      { name: 'token', label: 'api-import-token', secret: true, required: true },
    ] },
  { key: 'tasksorgcaldav', name: 'Tasks.org (CalDAV)',
    directExport: { listMethod: 'apiExportListTasksOrgCalDav', writeMethod: 'apiExportTasksOrgCalDav',
      fields: ['description', 'dates', 'subtasks'] },
    fields: [
    { name: 'url', label: 'api-import-url', required: true },
    { name: 'username', label: 'api-import-username', required: true },
    { name: 'token', label: 'api-import-password', secret: true, required: true },
  ] },
  { key: 'youtrackapi', name: 'YouTrack', fields: [
    { name: 'url', label: 'api-import-url', required: true },
    { name: 'token', label: 'api-import-token', secret: true, required: true },
  ] },
  { key: 'focalboardapi', name: 'Focalboard', batch: true, fields: [
    { name: 'url', label: 'api-import-url', required: true },
    { name: 'token', label: 'api-import-token', secret: true, required: true },
  ] },
  { key: 'zenkit', name: 'Zenkit', fields: [
    { name: 'token', label: 'api-import-token', secret: true, required: true },
  ] },
  { key: 'azuredevopsapi', name: 'Azure DevOps Boards', fields: [
    { name: 'url', label: 'api-import-url', required: true },
    { name: 'token', label: 'api-import-token', secret: true, required: true },
  ] },
  { key: 'planeapi', name: 'Plane', batch: true, fields: [
    { name: 'url', label: 'api-import-url', required: true },
    { name: 'token', label: 'api-import-token', secret: true, required: true },
  ] },
  { key: 'vikunjaapi', name: 'Vikunja', batch: true, fields: [
    { name: 'url', label: 'api-import-url', required: true },
    { name: 'token', label: 'api-import-token', secret: true, required: true },
  ] },
  { key: 'kanboard', name: 'Kanboard', batch: true, fields: [
    { name: 'url', label: 'api-import-url', required: true },
    { name: 'username', label: 'api-import-username', required: true },
    { name: 'token', label: 'api-import-token', secret: true, required: true },
  ] },
  { key: 'deck', name: 'Nextcloud Deck', batch: true, fields: [
    { name: 'url', label: 'api-import-url', required: true },
    { name: 'username', label: 'api-import-username', required: true },
    { name: 'token', label: 'api-import-password', secret: true, required: true },
  ] },
  { key: 'planka', name: 'Planka', batch: true, fields: [
    { name: 'url', label: 'api-import-url', required: true },
    { name: 'username', label: 'api-import-username', required: true },
    { name: 'password', label: 'api-import-password', secret: true, required: true },
  ] },
  { key: 'mslistsapi', name: 'Microsoft Lists',
    directExport: { listMethod: 'apiExportListMicrosoftLists', writeMethod: 'apiExportMicrosoftLists',
      fields: ['description', 'dates'] },
    fields: [
    { name: 'url', label: 'api-import-url', required: true },
    { name: 'token', label: 'api-import-token', secret: true, required: true },
  ] },
  { key: 'plannerapi', name: 'Microsoft Planner',
    directExport: { listMethod: 'apiExportListPlanner', writeMethod: 'apiExportPlanner', buckets: true,
      fields: ['description', 'dates', 'checklists'] },
    fields: [
    { name: 'token', label: 'api-import-token', secret: true, required: true },
  ] },
  { key: 'mstodo', name: 'Microsoft To Do', fields: [
    { name: 'token', label: 'api-import-token', secret: true, required: true },
  ] },
  { key: 'onenote', name: 'Microsoft OneNote', fields: [
    { name: 'token', label: 'api-import-token', secret: true, required: true },
  ] },
  { key: 'teams', name: 'Microsoft Teams', fields: [
    { name: 'token', label: 'api-import-token', secret: true, required: true },
  ] },
  { key: 'kanbanflow', name: 'KanbanFlow', fields: [
    { name: 'token', label: 'api-import-token', secret: true, required: true },
  ] },
  { key: 'teamworkapi', name: 'Teamwork', batch: true, fields: [
    { name: 'url', label: 'api-import-url', required: true },
    { name: 'token', label: 'api-import-token', secret: true, required: true },
  ] },
  { key: 'basecamp', name: 'Basecamp', fields: [
    { name: 'account', label: 'api-import-account', required: true },
    { name: 'token', label: 'api-import-token', secret: true, required: true },
  ] },
  { key: 'googletasks', name: 'Google Tasks', fields: [
    { name: 'token', label: 'api-import-token', secret: true, required: true },
  ] },
  { key: 'meistertaskapi', name: 'MeisterTask', fields: [
    { name: 'token', label: 'api-import-token', secret: true, required: true },
  ] },
  { key: 'businessmapapi', name: 'Businessmap', fields: [
    { name: 'url', label: 'api-import-url', required: true },
    { name: 'token', label: 'api-import-token', secret: true, required: true },
  ] },
  { key: 'fizzyapi', name: 'Fizzy', batch: true, fields: [
    { name: 'url', label: 'api-import-url', required: true },
    { name: 'token', label: 'api-import-token', secret: true, required: true },
  ] },
  { key: 'quireapi', name: 'Quire', fields: [
    { name: 'token', label: 'api-import-token', secret: true, required: true },
  ] },
  { key: 'googlekeep', name: 'Google Keep', fields: [
    { name: 'token', label: 'api-import-token', secret: true, required: true },
  ] },
  { key: 'ticktickapi', name: 'TickTick', fields: [
    { name: 'token', label: 'api-import-token', secret: true, required: true },
  ] },
  { key: 'todoistapi', name: 'Todoist', fields: [
    { name: 'token', label: 'api-import-token', secret: true, required: true },
  ] },
  { key: 'openproject', name: 'OpenProject', batch: true,
    directExport: {
      listMethod: 'apiExportListOpenProject',
      writeMethod: 'apiExportOpenProject',
      createVersions: true,
      preserveVersionSharing: true,
      timeEntryActivity: true,
      fields: ['description', 'dates', 'labels', 'people', 'comments', 'attachments', 'custom-fields', 'subtasks', 'dependencies', 'scrum'],
    },
    fields: [
    { name: 'url', label: 'api-import-url', required: true },
    { name: 'token', label: 'api-import-token', secret: true, required: true },
  ] },
  { key: 'mondayapi', name: 'monday.com', batch: true, fields: [
    { name: 'token', label: 'api-import-token', secret: true, required: true },
  ] },
  { key: 'wrikeapi', name: 'Wrike', batch: true, fields: [
    { name: 'url', label: 'api-import-url', required: true },
    { name: 'token', label: 'api-import-token', secret: true, required: true },
  ] },
  { key: 'redmineapi', name: 'Redmine', batch: true, fields: [
    { name: 'url', label: 'api-import-url', required: true },
    { name: 'token', label: 'api-import-token', secret: true, required: true },
  ] },
  { key: 'asana', name: 'Asana', batch: true, fields: [
    { name: 'token', label: 'api-import-token', secret: true, required: true },
  ] },
  { key: 'clickupapi', name: 'ClickUp', batch: true, fields: [
    { name: 'token', label: 'api-import-token', secret: true, required: true },
  ] },
  { key: 'linearapi', name: 'Linear', batch: true, fields: [
    { name: 'token', label: 'api-import-token', secret: true, required: true },
  ] },
  { key: 'jira', name: 'Jira', batch: true,
    directExport: {
      listMethod: 'apiExportListJira',
      writeMethod: 'apiExportJira',
      updateProjectCategory: true,
      issueTypes: true,
      createVersions: true,
      fields: ['description', 'dates', 'labels', 'people', 'comments', 'attachments', 'custom-fields', 'subtasks', 'dependencies', 'scrum'],
    },
    fields: [
    { name: 'url', label: 'api-import-url', required: true },
    { name: 'username', label: 'api-import-username' },
    { name: 'token', label: 'api-import-token', secret: true, required: true },
  ] },
  { key: 'jirapostgres', name: 'Jira PostgreSQL (Data Center 12.0.0)', batch: true,
    adminOnly: true, importSource: 'jira',
    notice: 'Reads Jira Data Center 12.0.0 through a server-configured read-only PostgreSQL account. This bypasses Jira permissions; restricted issues and comments are omitted, and attachment bytes are not copied.',
    fields: [] },
  { key: 'notionapi', name: 'Notion (API)', batch: true, fields: [
    { name: 'token', label: 'api-import-token', secret: true, required: true },
  ] },
  { key: 'taiga', name: 'Taiga', batch: true, fields: [
    { name: 'url', label: 'api-import-url', required: true },
    { name: 'token', label: 'api-import-token', secret: true, required: true },
  ] },
  // One list of a Trello board, for List Sync only (models/lib/apiSyncSources.js):
  // the Sync popup lists what there is with apiImportList; it is no import of
  // the import page - a whole board is imported by server/trelloApiImport.js.
  { key: 'trellolist', name: 'Trello (one list)', syncOnly: true, fields: [
    { name: 'key', label: 'trello-api-key', required: true },
    { name: 'token', label: 'trello-api-token', secret: true, required: true },
  ] },
];

// These adapters retain project and item identities through import and Sync.
const resumableApiImport = key => ['confluence', 'planka', 'redmineapi', 'deck', 'vikunjaapi', 'focalboardapi',
  'openproject', 'taiga', 'fizzyapi', 'planeapi'].includes(key);

const MAX_FIELD_LENGTH = 4096;
const apiImportService = key => API_IMPORT_SERVICES.find(service => service.key === key) || null;

// Listing can also serve List Sync. Only services with a board import may
// fetch a document for the Add Board import page.
const BOARD_API_IMPORT_SERVICES = API_IMPORT_SERVICES.filter(service => !service.syncOnly);
const DIRECT_API_EXPORT_SERVICES = BOARD_API_IMPORT_SERVICES.filter(service => service.directExport);
const boardApiImportService = key => BOARD_API_IMPORT_SERVICES.find(service => service.key === key) || null;

// The credentials a call may carry: the service's own fields, strings, each
// required one present. Throws on anything else, so a method never forwards
// an unexpected value to a client.
function cleanApiImportCredentials(key, input) {
  const service = apiImportService(key);
  if (!service) throw new Error('Unknown import service');
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Credentials are required');
  const allowed = new Set(service.fields.map(field => field.name));
  for (const name of Object.keys(input)) if (!allowed.has(name)) throw new Error(`Unexpected credential field ${name}`);
  const clean = {};
  for (const field of service.fields) {
    const value = input[field.name];
    if (value === undefined || value === null || value === '') {
      if (field.required) throw new Error(`${field.name} is required`);
      continue;
    }
    if (typeof value !== 'string' || value.length > MAX_FIELD_LENGTH) throw new Error(`${field.name} is not valid`);
    clean[field.name] = field.secret ? value : value.trim();
  }
  if (clean.url !== undefined) {
    if (key === 'confluence') {
      const { confluenceOrigin, databaseId } = require('./confluenceCloud');
      const id = databaseId(clean.url);
      clean.url = confluenceOrigin(clean.url) + (id ? '/wiki/database/' + id : '');
      return clean;
    }
    let parsed;
    try { parsed = new URL(clean.url); } catch (error) { throw new Error('url is not valid'); }
    if (!['https:', 'http:'].includes(parsed.protocol) || parsed.username || parsed.password) throw new Error('url is not valid');
    // Jira Cloud board and issue links point inside the web UI. The REST
    // API starts at the site root. Data Center may be installed under /jira.
    clean.url = key === 'jira' && parsed.hostname.endsWith('.atlassian.net')
      ? parsed.origin
      : `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}`;
  }
  return clean;
}

module.exports = { resumableApiImport, API_IMPORT_SERVICES, BOARD_API_IMPORT_SERVICES, DIRECT_API_EXPORT_SERVICES, MAX_FIELD_LENGTH, apiImportService, boardApiImportService, cleanApiImportCredentials };
