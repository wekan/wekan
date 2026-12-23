import { restoreNotionImportProgress, saveNotionImportProgress } from '/client/lib/notionImportRecovery';
import { fetchNotionImportBatches } from '/models/lib/notionImportBatches';
import { BOARD_API_IMPORT_SERVICES, DIRECT_API_EXPORT_SERVICES } from '/models/lib/apiImportServices';
import { documentForFile } from '/models/lib/importManyFiles';
import { cleanPart } from '/models/lib/exportFilename';
import { EXTERNAL_JSON_FILE_FORMATS, SCOPED_EXTERNAL_EXPORT_FORMATS, SCOPED_EXTERNAL_JSON_FORMATS, SCOPED_FILE_FORMATS, SINGLE_BOARD_STREAMING_FORMATS, externalExportScope, exportFileExtension, scopedImportFileFormat } from '/models/lib/exportFields';
import { isJiraCsv, parseJiraCsv } from '/models/lib/jiraCsvImport';
// ITS OWN TEMPLATE FIRST. This module is imported by sidebar.js, by
// cardDetails.js and by the import page, and any of them can be evaluated
// before client/features/boards.js gets to the .jade - at which point
// `Template.exportScopeBody` is undefined and `.helpers()` on it throws at
// module scope. That does not break this popup, it breaks THE WHOLE BUNDLE:
// evaluation stops, every template registered after it never registers, and
// the sign-in page comes up with "no template passwordInput found".
//
// A component whose .js is imported by other components cannot rely on the
// central import order in client/features/*.js. Importing the template here
// makes the order a fact rather than a hope; the module cache means the second
// import costs nothing.
import './exportScope.jade';
import { ReactiveDict } from 'meteor/reactive-dict';
import { startPlankaTransfer } from '/client/lib/plankaTransfer';
import { ReactiveVar } from 'meteor/reactive-var';
import { Template } from 'meteor/templating';
import { FlowRouter } from 'meteor/ostrio:flow-router-extra';
import { Meteor } from 'meteor/meteor';
import { Session } from 'meteor/session';
import { ReactiveCache } from '/imports/reactiveCache';
import { Utils } from '/client/lib/utils';
import { TAPi18n } from '/imports/i18n';
import { Accounts } from 'meteor/accounts-base';
import { BOARD_EXPORT_FIELDS } from '/models/lib/exportFields';
import { exportLocaleParams } from '/client/lib/exportLocale';

// The "what do you want in it" half of an export, for a board, a swimlane or a
// list (#1173 "Add Feature: Print Board with Params").
//
// One body, used by three popups. A board export, a swimlane export and a list
// export differ by ONE query parameter - which cards are in scope - so writing
// the checkbox list and the two download links three times would be three places
// for a section to go missing from. `exportScopeBody` is included by each popup
// with its own scope, and everything else is shared.
//
// The SELECTION is shared too, and deliberately: it is module-level, so ticking
// "no attachments, no comments" once applies to the next export as well, in the
// same session. Somebody printing a board rarely wants a different shape for
// each list of it.

const selection = new ReactiveDict();
BOARD_EXPORT_FIELDS.forEach(({ field }) => selection.set(field, true));

// `card-details` is what makes an export the card layout rather than the
// spreadsheet table; it starts on, like everything else.
selection.set('card-details', true);

function selectedFields() {
  return ['card-details', ...BOARD_EXPORT_FIELDS.map(({ field }) => field)]
    .filter((field, index, all) => all.indexOf(field) === index)
    .filter(field => selection.get(field));
}

// The scope a popup was opened with: {} for a board, {swimlaneId} or {listId}
// for the other two.
function currentScope(data = Template.currentData() || {}) {
  const scope = {};
  if (data.swimlaneId) scope.swimlaneId = data.swimlaneId;
  if (data.listId) scope.listId = data.listId;
  return scope;
}

// ONE url builder for every format and every scope. A second one would be a
// second place for a query parameter to go missing from - which is how the card
// popup's checkboxes ended up driving the Excel download and not the PDF.
// A CARD has export routes of its own - /lists/:listId/cards/:cardId/exportPDF
// and exportExcel - which produce the one card rather than a board document with
// one card in it. They are the same renderers underneath, so the popup uses them
// when it is a card being exported and the board routes otherwise, instead of
// there being two ways to ask for the same file.
function routeFor(path) {
  const data = Template.currentData() || {};
  if (!data.cardId || !data.listId) return path;
  if (path.endsWith('exportPDF')) {
    return '/api/boards/:boardId/lists/:listId/cards/:cardId/exportPDF';
  }
  if (path.endsWith('exportExcel')) {
    return '/api/boards/:boardId/lists/:listId/cards/:cardId/exportExcel';
  }
  return path;
}

function exportUrl(path, extra = {}) {
  const boardId = Session.get('currentBoard');
  const data = Template.currentData() || {};
  const route = routeFor(path);
  const format = path.split('/').at(-1);
  const externalCardScope = data.cardId && SCOPED_EXTERNAL_EXPORT_FORMATS.includes(format) ? { cardId: data.cardId } : {};
  const params = { boardId };
  if (route.includes(':listId')) params.listId = data.listId;
  if (route.includes(':cardId')) params.cardId = data.cardId;
  return FlowRouter.path(route, params, {
    authToken: Accounts._storedLoginToken(),
    fields: selectedFields().join(','),
    ...currentScope(),
    ...externalCardScope,
    ...exportLocaleParams(),
    ...extra,
  });
}

// The import half's state. Module-level like the selection, because the popup is
// destroyed and recreated as it is reopened and a half-finished import should
// still be able to say how it went.
const importState = new ReactiveDict();
importState.set('busy', false);
importState.set('error', '');
importState.set('done', '');

function isArchiveImport(file) {
  return scopedImportFileFormat(file.name)?.importTransport === 'archive';
}

async function readExportFile(file) {
  if (isArchiveImport(file)) throw new Error('import-zip-must-stream-to-server');
  const { importTransport, scopedTextFormat } = scopedImportFileFormat(file.name) || {};
  if (importTransport === 'excel') return documentForFile('excel', file.name, new Uint8Array(await file.arrayBuffer()));
  if (importTransport === 'jira-xml') return documentForFile('jira', file.name, new Uint8Array(await file.arrayBuffer()));
  const text = await file.text();
  if (scopedTextFormat === 'csv' && /issue key/i.test(text.split(/\r?\n/, 1)[0]) && isJiraCsv(text)) return parseJiraCsv(text);
  const document = scopedTextFormat ? { scopedTextFormat, text } : JSON.parse(text);
  return Array.isArray(document) ? { scopedJsonRows: document } : document;
}

// A .json is small enough to travel as a document: it is parsed here and sent
// over DDP, which is the path the per-menu import has always used.
function importJsonDocument(doc, target, attachmentAuth, peopleOptions, fields) {
  const transfer = peopleOptions?.preview ? null : startPlankaTransfer(doc?.scopedApiSource);
  return new Promise((resolve, reject) => {
    Meteor.call('importScoped', target, doc, fields, attachmentAuth, peopleOptions,
      ...(transfer ? [transfer.id] : []), (err, res) => {
        transfer?.finish();
        if (err) reject(err);
        else resolve(res);
      });
  });
}

// POST the archive itself to /api/import/zip. `fetch` streams a File body, so
// the browser does not hold a copy either.
async function uploadZipImport(file, target) {
  const params = new URLSearchParams({
    authToken: Accounts._storedLoginToken() || '',
    boardId: target.boardId,
    fields: selectedFields().join(','),
  });
  for (const key of ['swimlaneId', 'listId', 'cardId', 'checklistId']) {
    if (target[key]) params.set(key, target[key]);
  }
  const response = await fetch(`/api/import/zip?${params.toString()}`, {
    method: 'POST',
    headers: { 'Content-Type': SCOPED_FILE_FORMATS.zip.mimeType },
    body: file,
  });
  const answer = await response.json().catch(() => ({}));
  if (!response.ok || !answer.ok) {
    throw new Error(answer.error || 'import-scoped-failed');
  }
  return answer.counts;
}

// EVERY format this popup offers, in one table, for every scope.
//
// It was two markups: the board popup wrote its own list of nineteen formats in
// sidebar.jade under four subheadings, and the swimlane / list / card popups
// wrote five in exportScope.jade - so "the export popup" meant two different
// menus with two different looks, and a format added to one was missing from
// the other. One table, rendered by one template, is the answer to both.
//
// `scopes: ['board']` marks a format that only makes sense for a whole board -
// the HTML archive, the dependency graph, and the exports
// written for another tool unless it has a scoped export. Everything else is
// offered wherever the popup is,
// because `exportUrl` already carries the scope: a swimlane, a list and a card
// each differ from a board by a query parameter, not by a route.
//
// An entry is either a LINK (`path`, downloaded straight from the API) or an
// ACTION (`action`, a class an event handler is bound to). Nothing else varies.
const BOARD_ONLY = ['board'];
const EXPORT_FORMAT_GROUPS = [
  {
    key: 'files',
    entries: [
      { key: 'pdf', icon: 'fa-file-pdf-o', label: 'PDF', path: 'exportPDF', ext: 'pdf' },
      { key: 'excel', icon: 'fa-file-excel-o', label: 'Excel', path: 'exportExcel', ext: 'xlsx' },
      { key: 'html', icon: 'fa-archive', label: 'HTML', action: 'html-export-board', scopes: BOARD_ONLY },
    ],
  },
  {
    key: 'calendar',
    heading: 'iCal',
    scopes: BOARD_ONLY,
    entries: [
      {
        key: 'ical',
        icon: 'fa-calendar',
        labelKey: 'export-ical-feed',
        path: 'calendar.ics',
        ext: 'ics',
      },
    ],
  },
  {
    key: 'dependencies',
    headingKey: 'card-dependencies',
    scopes: BOARD_ONLY,
    entries: [
      { key: 'dep-json', icon: 'fa-link', label: 'JSON', action: 'js-export-dependencies-json' },
      { key: 'dep-svg', icon: 'fa-link', label: 'SVG', action: 'js-export-dependencies-svg' },
    ],
  },
  {
    key: 'csv',
    heading: 'CSV',
    entries: [
      { key: 'csv', icon: 'fa-upload', label: '(,)', path: 'export/csv', ext: 'csv', query: { delimiter: ',' } },
      { key: 'scsv', icon: 'fa-upload', label: '(;)', path: 'export/csv', ext: 'csv', query: { delimiter: ';' } },
      { key: 'tsv', icon: 'fa-upload', label: 'TSV', path: 'export/csv', ext: 'csv', query: { delimiter: '\t' } },
      { key: 'jiracsv', icon: 'fa-file-text-o', label: 'Jira CSV', path: 'export/jiracsv', ext: 'csv' },
      { key: 'jiraexcelcsv', icon: 'fa-file-excel-o', label: 'Jira Excel CSV', path: 'export/jiraexcelcsv', ext: 'csv' },
    ],
  },
  {
    key: 'json',
    heading: 'JSON',
    entries: [
      { key: 'json', icon: 'fa-file-code-o', label: SCOPED_FILE_FORMATS.json.label, path: SCOPED_FILE_FORMATS.json.path, ext: 'json' },
      {
        key: 'json-no-attachments',
        icon: 'fa-file-code-o',
        labelKey: 'export-board-without-attachments',
        labelPrefix: 'JSON',
        path: SCOPED_FILE_FORMATS.json.path,
        ext: 'json',
        query: { attachments: 'false' },
      },
      {
        // Leave the board's archive behind, so a migration to another instance
        // starts clean instead of carrying every archived card/list/swimlane.
        key: 'json-no-archive',
        icon: 'fa-file-code-o',
        labelKey: 'export-board-without-archive',
        labelPrefix: 'JSON',
        path: SCOPED_FILE_FORMATS.json.path,
        ext: 'json',
        query: { archived: 'false' },
      },
      {
        key: 'zip',
        icon: 'fa-file-archive-o',
        labelKey: 'attachments',
        labelPrefix: '.zip',
        path: SCOPED_FILE_FORMATS.zip.path,
        ext: 'zip',
      },
      // Straight into Trello through its API (server/trelloApiExport.js), not
      // a file: an action that opens its own popup.
      { key: 'trello-api', icon: 'fa-trello', label: 'Trello', action: 'js-export-to-trello', scopes: BOARD_ONLY },
      // Trello's board.json with the cards' attachments as files, the .zip
      // the Trello import reads (server/lib/renderExternalExport.js streamTrelloZip).
      { key: 'trellozip', icon: 'fa-file-archive-o', labelKey: 'attachments', labelPrefix: 'Trello .zip', path: 'export/trellozip', ext: 'zip', scopes: BOARD_ONLY },
      { key: 'markdown', icon: 'fa-file-text-o', label: 'Markdown', path: 'export/markdown', ext: 'md' },
      { key: 'jiraxml', icon: 'fa-file-code-o', label: 'Jira (.xml)', path: 'export/jiraxml', ext: 'xml' },
      { key: 'jirahtml', icon: 'fa-file-code-o', label: 'Jira (.html)', path: 'export/jirahtml', ext: 'html' },
      { key: 'jiraword', icon: 'fa-file-word-o', label: 'Jira (.doc)', path: 'export/jiraword', ext: 'doc' },
      { key: 'jirarss', icon: 'fa-rss', label: 'Jira issues (.rss)', path: 'export/jirarss', ext: 'rss' },
      { key: 'jiracommentrss', icon: 'fa-rss', label: 'Jira comments (.rss)', path: 'export/jiracommentrss', ext: 'rss' },
      { key: 'leo', icon: 'fa-sitemap', label: 'Leo', path: 'export/leo', ext: 'leo' },
      { key: 'opml', icon: 'fa-indent', label: 'OPML', path: 'export/opml', ext: 'opml' },
      { key: 'orgmode', icon: 'fa-list-alt', label: 'Org mode', path: 'export/orgmode', ext: 'org' },
      { key: 'mbox', icon: 'fa-envelope-o', label: 'Mail (mbox)', path: 'export/mbox', ext: 'mbox' },
      { key: 'enex', icon: 'fa-sticky-note', label: 'Evernote (.enex)', path: 'export/enex', ext: 'enex' },
      { key: 'mattermost', icon: 'fa-comments', label: 'Mattermost', path: 'export/mattermost', ext: 'jsonl', scopes: BOARD_ONLY },
      { key: 'rocketchat', icon: 'fa-comments', label: 'Rocket.Chat', path: 'export/rocketchat', ext: 'zip', scopes: BOARD_ONLY },
      // Websites (docs/Features/Board-Sidebar/Board-Settings/Import-Export/Website/README.md).
      { key: 'wordpress', icon: 'fa-wordpress', label: 'WordPress (.xml)', path: 'export/wordpress', ext: 'xml', scopes: BOARD_ONLY },
      { key: 'wordpressjson', icon: 'fa-wordpress', label: 'WordPress REST API (.json)', path: 'export/wordpressjson', ext: 'json', scopes: BOARD_ONLY },
      { key: 'ghost', icon: 'fa-file-text-o', label: 'Ghost', path: 'export/ghost', ext: 'json', scopes: BOARD_ONLY },
      { key: 'blogger', icon: 'fa-rss', label: 'Blogger (.xml)', path: 'export/blogger', ext: 'xml', scopes: BOARD_ONLY },
      { key: 'markdownsite', icon: 'fa-file-code-o', label: 'Hugo, Jekyll, Eleventy, Astro (.zip)', path: 'export/markdownsite', ext: 'zip', scopes: BOARD_ONLY },
      { key: 'htmlsite', icon: 'fa-globe', label: 'HTML website (.zip)', path: 'export/htmlsite', ext: 'zip', scopes: BOARD_ONLY },
      { key: 'todotxt', icon: 'fa-list-ul', label: 'todo.txt', path: 'export/todotxt', ext: 'txt' },
      { key: 'focalboard', icon: 'fa-th-large', label: 'Focalboard', path: 'export/focalboard', ext: 'jsonl', scopes: BOARD_ONLY },
      { key: 'todoist', icon: 'fa-check-square-o', label: 'Todoist', path: 'export/todoist', ext: 'csv' },
      { key: 'planner', icon: 'fa-th-list', label: 'Microsoft Planner', path: 'export/planner', ext: 'xlsx' },
      { key: 'azuredevops', icon: 'fa-th-list', label: 'Azure DevOps Boards', path: 'export/azuredevops', ext: 'csv' },
      { key: 'mslists', icon: 'fa-list', label: 'Microsoft Lists', path: 'export/mslists', ext: 'csv' },
      { key: 'msproject', icon: 'fa-tasks', label: 'Microsoft Project (XML)', path: 'export/msproject', ext: 'xml', scopes: BOARD_ONLY },
      { key: 'outlook', icon: 'fa-envelope-o', label: 'Microsoft Outlook (.eml)', path: 'export/outlook', ext: 'zip', scopes: BOARD_ONLY },
      { key: 'teams', icon: 'fa-comments', label: 'Microsoft Teams', path: 'export/teams', ext: 'json', scopes: BOARD_ONLY },
      { key: 'onenote', icon: 'fa-book', label: 'Microsoft OneNote', path: 'export/onenote', ext: 'zip', scopes: BOARD_ONLY },
      // Sandstorm grain backups (.zip) Sandstorm restores (models/lib/sandstorm/grainApps.js).
      { key: 'sandstormprioritize', icon: 'fa-archive', label: 'Sandstorm Prioritize', path: 'export/sandstormprioritize', ext: 'zip', scopes: BOARD_ONLY },
      { key: 'sandstormyatl', icon: 'fa-archive', label: 'Sandstorm Yet Another TODO list', path: 'export/sandstormyatl', ext: 'zip', scopes: BOARD_ONLY },
      { key: 'sandstormmutodo', icon: 'fa-archive', label: 'Sandstorm μTodo', path: 'export/sandstormmutodo', ext: 'zip', scopes: BOARD_ONLY },
      { key: 'sandstormsandchat', icon: 'fa-archive', label: 'Sandstorm SandChat', path: 'export/sandstormsandchat', ext: 'zip', scopes: BOARD_ONLY },
      { key: 'sandstormethercalc', icon: 'fa-archive', label: 'Sandstorm EtherCalc', path: 'export/sandstormethercalc', ext: 'zip', scopes: BOARD_ONLY },
      { key: 'sandstormradicalecalendar', icon: 'fa-archive', label: 'Sandstorm Radicale calendar', path: 'export/sandstormradicalecalendar', ext: 'zip', scopes: BOARD_ONLY },
      { key: 'sandstormradicalecontacts', icon: 'fa-archive', label: 'Sandstorm Radicale address book', path: 'export/sandstormradicalecontacts', ext: 'zip', scopes: BOARD_ONLY },
      { key: 'sandstormdavros', icon: 'fa-archive', label: 'Sandstorm Davros', path: 'export/sandstormdavros', ext: 'zip', scopes: BOARD_ONLY },
      { key: 'sandstormhackercms', icon: 'fa-archive', label: 'Sandstorm Hacker CMS', path: 'export/sandstormhackercms', ext: 'zip', scopes: BOARD_ONLY },
      { key: 'meistertask', icon: 'fa-tasks', label: 'MeisterTask', path: 'export/meistertask', ext: 'csv' },
      { key: 'obsidian', icon: 'fa-diamond', label: 'Obsidian Kanban', path: 'export/obsidian', ext: 'md' },
      { key: 'linear', icon: 'fa-bars', label: 'Linear', path: 'export/linear', ext: 'csv' },
      { key: 'ticktick', icon: 'fa-check-circle-o', label: 'TickTick', path: 'export/ticktick', ext: 'csv' },
      { key: 'clickup', icon: 'fa-check-square', label: 'ClickUp', path: 'export/clickup', ext: 'csv' },
      { key: 'nullboard', icon: 'fa-sticky-note-o', label: 'Nullboard', path: 'export/nullboard', ext: 'nbx', scopes: BOARD_ONLY },
      { key: 'kanri', icon: 'fa-columns', label: 'Kanri', path: 'export/kanri', ext: 'json', scopes: BOARD_ONLY },
      { key: 'pivotal', icon: 'fa-flag', label: 'Pivotal Tracker', path: 'export/pivotal', ext: 'csv' },
      { key: 'redmine', icon: 'fa-bug', label: 'Redmine', path: 'export/redmine', ext: 'csv' },
      { key: 'tasksorg', icon: 'fa-check-circle-o', label: 'Tasks.org', path: 'export/tasksorg', ext: 'json', scopes: BOARD_ONLY },
      { key: 'monday', icon: 'fa-table', label: 'monday.com', path: 'export/monday', ext: 'xlsx' },
      { key: 'superproductivity', icon: 'fa-check-circle-o', label: 'Super Productivity', path: 'export/superproductivity', ext: 'json', scopes: BOARD_ONLY },
      { key: 'vikunja', icon: 'fa-file-archive-o', label: 'Vikunja', path: 'export/vikunja', ext: 'zip', scopes: BOARD_ONLY },
      { key: 'fizzy', icon: 'fa-file-archive-o', label: 'Fizzy', path: 'export/fizzy', ext: 'zip', scopes: BOARD_ONLY },
      { key: 'wrike', icon: 'fa-table', label: 'Wrike', path: 'export/wrike', ext: 'xlsx' },
      { key: 'wrikeworkflow', icon: 'fa-sitemap', label: 'Wrike workflow', path: 'export/wrikeworkflow', ext: 'json', scopes: BOARD_ONLY },
      { key: 'teamwork', icon: 'fa-table', label: 'Teamwork.com', path: 'export/teamwork', ext: 'xlsx' },
      { key: 'businessmap', icon: 'fa-table', label: 'Businessmap (Kanbanize)', path: 'export/businessmap', ext: 'xlsx' },
      { key: 'quire', icon: 'fa-sitemap', label: 'Quire', path: 'export/quire', ext: 'csv' },
      { key: 'notion', icon: 'fa-table', label: 'Notion', path: 'export/notion', ext: 'csv' },
      ...EXTERNAL_JSON_FILE_FORMATS.map(({ key, label, boardOnly }) => ({
        key, label, icon: key === 'taskwarrior' ? 'fa-terminal' : 'fa-upload', path: `export/${key}`, ext: 'json',
        ...(boardOnly ? { scopes: BOARD_ONLY } : {}),
      })),
    ],
  },
];

// Is this popup a whole board, or a swimlane / list / card inside one?
function isBoardScope() {
  const data = Template.currentData() || {};
  // checklistId too: the checklist popup is a scope of its own, and a scope
  // that is not named here would be read as "a whole board" and offered the
  // HTML archive, the dependency graph and the CSV columns of one.
  return !data.swimlaneId && !data.listId && !data.cardId && !data.checklistId;
}

function entryApplies(entry) {
  if (SCOPED_EXTERNAL_EXPORT_FORMATS.includes(entry.key)) {
    const { cardId, listId, swimlaneId, checklistId } = Template.currentData() || {};
    const scope = Object.fromEntries(Object.entries({ cardId, listId, swimlaneId, checklistId }).filter(([, id]) => id));
    return externalExportScope(entry.key, scope) !== null;
  }
  return !entry.scopes || entry.scopes.includes('board') === isBoardScope();
}

// The table above, resolved for the scope this popup was opened with: each entry
// carries its URL; the response supplies its localized, scope-aware filename.
// A group whose every entry is out of scope is dropped, heading and all.
function resolvedFormatGroups() {
  const ownerName = cleanPart(Template.currentData()?.title, 'WeKan');
  return EXPORT_FORMAT_GROUPS
    .filter(group => !group.scopes || group.scopes.includes('board') === isBoardScope())
    .map(group => ({
      key: group.key,
      heading: group.headingKey ? TAPi18n.__(group.headingKey) : group.heading || '',
      entries: group.entries.filter(entryApplies).map(entry => ({
        ...entry,
        label: entry.labelKey
          ? (entry.labelPrefix
            ? `${entry.labelPrefix} (${TAPi18n.__(entry.labelKey)})`
            : TAPi18n.__(entry.labelKey))
          : entry.label,
        downloadName: /^export\/[a-z]+$/.test(entry.path || '') && entry.path !== 'export/csv'
          ? `${ownerName}-${entry.key}.${exportFileExtension(entry.key)}` : '',
        url: entry.path ? exportUrl(`/api/boards/:boardId/${entry.path}`, entry.query || {}) : '',
      })),
    }))
    .filter(group => group.entries.length)
    // The other tools' formats under headings by kind (models/lib/toolGroups.js),
    // the same groups as the Import page; WeKan's own JSON keeps "JSON", and
    // a company with several products is headed by the company's name.
    .flatMap(group => {
      if (group.key !== 'json') return [group];
      const { groupTools } = require('/models/lib/toolGroups');
      const parts = [];
      for (const entry of groupTools(group.entries)) {
        if (entry.groupStart) {
          parts.push({ key: `json-${entry.group}`, heading: entry.groupLabelKey ? TAPi18n.__(entry.groupLabelKey) : entry.groupLabel || group.heading, entries: [] });
        }
        parts[parts.length - 1].entries.push(entry);
      }
      return parts;
    });
}

// Import writes to the board, so unlike export it is offered only to somebody
// who may change it. A named function rather than a helper body, because the
// menus that offer the Import row have to ask the same question - four copies of
// four permission checks is how one of them ends up offering a row that then
// refuses to do anything.
//
// It asks the write capability, as the server does when the import runs. It used
// to test `!user.isWorker && ...` - the helper functions themselves, which are
// always truthy - so the Import row was offered to nobody.
function canImportIntoBoard() {
  return Boolean(ReactiveCache.getCurrentUser() && Utils.currentUserCan('write'));
}
Template.registerHelper('canImportIntoBoard', canImportIntoBoard);

const scopeHelpers = {
  canImport() {
    return canImportIntoBoard();
  },
  // Which half of the popup this is. One body, two modes: EXPORT shows the
  // formats to download, IMPORT shows the file to read - and both keep the
  // "what to include" pane, because that selection means the same thing in
  // both directions (#1173).
  isImportMode() {
    const data = Template.currentData() || {};
    return data.mode === 'import';
  },
  importBusy() { return importState.get('busy'); },
  importError() { return importState.get('error'); },
  importDone() { return importState.get('done'); },
  scopedImportFileLabels() {
    return Object.values(SCOPED_FILE_FORMATS).filter(format => format.providers)
      .map(({ label, providers }) => `${label} (${providers.join(', ')})`).join(', ');
  },
  scopedImportFileAccept() {
    return Object.entries(SCOPED_FILE_FORMATS)
      .flatMap(([extension, { mimeType }]) => mimeType ? [`.${extension}`, mimeType] : []).join(',');
  },
  scopedJsonFormatNames() { return SCOPED_EXTERNAL_JSON_FORMATS.map(({ label, importLabel }) => importLabel || label).join(', '); },
  exportFields() {
    return BOARD_EXPORT_FIELDS.map(({ field, label }) => ({
      field,
      label,
      checked: selection.get(field),
    }));
  },
  cardDetailsChecked() {
    return selection.get('card-details');
  },
  // Every format, resolved for this popup's scope - see EXPORT_FORMAT_GROUPS.
  // #5870's "JSON without the base64 attachment data" is one of them, offered
  // wherever an export is offered rather than only on the board menu.
  formatGroups() {
    return resolvedFormatGroups();
  },
};

// One helper object, registered on both halves: the checkbox list is its own
// template so the layout can put it in a pane, and it asks the same questions.
Template.exportScopeBody.helpers(scopeHelpers);
Template.exportScopeBody.onCreated(function () {
  this.people = new ReactiveDict();
  this.apiService = new ReactiveVar(null);
});

function scopedImportTarget(data) {
  return { boardId: Session.get('currentBoard'), ...currentScope(data), ...(data.cardId ? { cardId: data.cardId } : {}) };
}

async function applyScopedDocument(template, doc, target, attachmentAuth, peopleMode, fields) {
  template.pendingImport = null;
  template.people.set('rows', []);
  if (peopleMode === 'review') {
    const rows = await importJsonDocument(doc, target, null, { preview: true }, fields);
    if (template.view.isDestroyed) return;
    if (rows.length) {
      template.pendingImport = { doc, target, attachmentAuth, fields };
      template.people.set('rows', rows);
      return;
    }
  }
  showImportCounts(await importJsonDocument(doc, target, attachmentAuth, peopleMode === 'me', fields));
}

Template.exportScopeBody.helpers({
  directApiExportServices() {
    if (Meteor.settings.public?.sandstorm || Template.currentData()?.checklistId) return [];
    const target = scopedImportTarget(Template.currentData() || {});
    return DIRECT_API_EXPORT_SERVICES.map(service => ({ ...service, target }));
  },
  scopedApiServices() {
    return Meteor.settings.public?.sandstorm ? [] : BOARD_API_IMPORT_SERVICES
      .filter(service => !service.adminOnly);
  },
  scopedApiImportSelection() {
    const template = Template.instance();
    const choice = template.apiService.get();
    if (!choice) return [];
    const { service, target } = choice;
    return [{ _id: service, service, scopedImport: async ({ id, credentials, fields }) => {
      if (importState.get('busy')) return;
      const peopleMode = template.find('.js-scoped-import-people-mode')?.value;
      const { token = service === 'planka' ? credentials.password : undefined, url = '', username = '' } = credentials;
      const attachmentAuth = token ? { token, url, username } : null;
      importState.set('error', '');
      importState.set('done', '');
      importState.set('busy', true);
      try {
        let doc;
        let checkpointKey;
        if (service === 'notionapi') {
          checkpointKey = JSON.stringify([Meteor.userId(), id, fields, target]);
          const remembered = template.notionImportProgress;
          const progress = remembered?.key === checkpointKey && remembered.token === token
            ? remembered.progress : await restoreNotionImportProgress(checkpointKey, token);
          if (template.view.isDestroyed) return;
          let complete = false;
          doc = await fetchNotionImportBatches(cursor => Meteor.callAsync('apiImportFetch', service, credentials, id, fields, cursor), 8, {
            progress,
            onProgress: async next => {
              complete = next.cursor === null;
              template.notionImportProgress = { key: checkpointKey, token, progress: next };
              await saveNotionImportProgress(checkpointKey, token, next);
            },
          });
          if (!complete) throw new Error(TAPi18n.__('history-request-retry'));
        } else {
          const transfer = startPlankaTransfer(service);
          try {
            doc = await Meteor.callAsync('apiImportFetch', service, credentials, id, fields, ...(transfer ? [null, transfer.id] : []));
          } finally { transfer?.finish(); }
        }
        if (!template.view.isDestroyed) {
          await applyScopedDocument(template, { scopedApiSource: service, scopedApiDocument: doc }, target, attachmentAuth, peopleMode, fields);
          if (checkpointKey) {
            template.notionImportProgress = null;
            await saveNotionImportProgress(checkpointKey, token, null);
          }
        }
      } finally {
        importState.set('busy', false);
      }
    } }];
  },
  canMapImportedPeople() {
    return Boolean(ReactiveCache.getBoard(Session.get('currentBoard'))?.hasAdmin(Meteor.userId()));
  },
  importedPeople() { return Template.instance().people.get('rows'); },
  importMemberChoices() {
    const board = ReactiveCache.getBoard(Session.get('currentBoard'));
    return (board?.members || []).filter(member => member.isActive).map(({ userId }) => {
      const user = ReactiveCache.getUser(userId);
      return { userId, name: user?.profile?.fullname || user?.username || userId };
    });
  },
});
Template.exportScopeSelect.helpers(scopeHelpers);

// THE TOGGLES, BOUND ON THE DOCUMENT - and deliberately not as a template event
// map.
//
// #6586 comment 5308548585: "I can't select/deselect those arrows here", and
// then "clicking a checked option, like labels, does not uncheck it". The
// handlers were a `Template.exportScopeBody.events({...})` map, and a click on a
// row did nothing. Registering the same map on `exportScopeSelect` as well - the
// template that actually draws the rows - did not help either: the fix was
// built, shipped in both the release and the development bundle, and the list
// still could not be changed.
//
// What IS known, from the built bundle: the templates are registered, their
// helpers run (the rows render, with their labels and their state), and both
// event maps are attached. The click simply never arrives. This list is drawn
// inside five different popups, each rendered by Popup into its own Blaze view
// tree, so rather than keep guessing which link in that chain drops the event,
// the toggle is bound where nothing can: one delegated handler on the document,
// the same mechanism client/lib/escapeActions.js uses to catch clicks inside
// popups.
//
// ONE binding, not one per template - two would toggle twice and cancel out,
// which is the same "nothing happens" from a different direction.
//
// The display stays reactive through `selection`, which is what draws the
// checkbox, so nothing here touches the DOM by hand.
function toggleSelection(field) {
  if (!field) return;
  selection.set(field, !selection.get(field));
}

// A NATIVE listener, in the CAPTURE phase, and no jQuery.
//
// Capture, because it runs on the way DOWN to the row: a `stopPropagation()`
// anywhere between the row and the document - which is one of the things that
// could have been eating this click - cannot prevent it. And native, because a
// `window.jQuery` that turned out to be undefined would fail silently, which is
// indistinguishable from the bug being fixed.
Meteor.startup(() => {
  if (typeof document === 'undefined') return;
  document.addEventListener('click', event => {
    const target = event.target && event.target.closest
      ? event.target.closest('.js-export-field-toggle, .js-export-card-details-toggle')
      : null;
    if (!target) return;
    // The popup stays open: choosing five sections should not be five reopens.
    event.preventDefault();
    toggleSelection(target.classList.contains('js-export-card-details-toggle')
      ? 'card-details'
      : (target.dataset && target.dataset.field));
  }, true);
});

function showImportCounts(counts) {
  importState.set('done', Object.entries(counts || {})
    .filter(([, n]) => n > 0)
    .map(([what, n]) => `${n} ${what}`)
    .join(', ') || '0');
}

Template.exportScopeBody.events({
  'change .js-scoped-import-api-service'(event, template) {
    const service = event.currentTarget.value;
    template.apiService.set(service ? { service, target: scopedImportTarget(Template.currentData() || {}) } : null);
  },
  async 'change .js-import-file'(event, template) {
    const file = event.currentTarget.files && event.currentTarget.files[0];
    if (!file) return;
    if (importState.get('busy')) {
      event.currentTarget.value = '';
      return;
    }
    template.pendingImport = null;
    template.people.set('rows', []);
    const target = scopedImportTarget(Template.currentData() || {});

    importState.set('error', '');
    importState.set('done', '');
    importState.set('busy', true);
    const tokenField = template.find('.js-scoped-import-token');
    const token = tokenField?.value;
    const peopleMode = template.find('.js-scoped-import-people-mode')?.value;
    const fields = selectedFields();
    if (tokenField) tokenField.value = '';
    const attachmentAuth = token ? {
      url: template.find('.js-scoped-import-url')?.value.trim() || '',
      username: template.find('.js-scoped-import-username')?.value.trim() || '',
      token,
    } : null;
    try {
      if (isArchiveImport(file)) {
        // A .zip goes to the server AS A FILE. Unpacking it here and sending
        // base64 over DDP is what made a large archive expensive: 2 GB of
        // attachments became 2.7 GB in one message. The route streams it to
        // disk, reads the archive's directory, and pipes one attachment at a
        // time into storage.
        showImportCounts(await uploadZipImport(file, target));
        return;
      }
      const doc = await readExportFile(file);
      await applyScopedDocument(template, doc, target, attachmentAuth, peopleMode, fields);
    } catch (error) {
      const message = error && error.message === 'import-not-wekan-export'
        ? 'import-not-wekan-export'
        : 'import-scoped-failed';
      importState.set('error', message);
      // The reason, for somebody reading the console - the popup has room for a
      // sentence, not for a stack.
      console.error('scoped import failed', error);
    } finally {
      importState.set('busy', false);
      event.currentTarget.value = '';
    }
  },
  async 'submit .js-scoped-import-people'(event, template) {
    event.preventDefault();
    const pending = template.pendingImport;
    if (!pending || importState.get('busy')) return;
    const mapping = [...event.currentTarget.querySelectorAll('select[data-source]')]
      .filter(select => select.value)
      .map(select => ({ source: select.dataset.source, userId: select.value }));
    template.pendingImport = null;
    template.people.set('rows', []);
    importState.set('busy', true);
    try {
      showImportCounts(await importJsonDocument(pending.doc, pending.target, pending.attachmentAuth, { mapping }, pending.fields));
    } catch (error) {
      importState.set('error', 'import-scoped-failed');
      console.error('scoped import failed', error);
    } finally {
      importState.set('busy', false);
    }
  },
  'click .js-cancel-scoped-import-people'(event, template) {
    event.preventDefault();
    template.pendingImport = null;
    template.people.set('rows', []);
  },
});

// "Export all boards" (server/routes/exportAllBoards.js): the formats of this
// menu that can be written for many boards at once - WeKan JSON, CSV/TSV,
// Excel (one workbook, a sheet per board) and every tool format - with the
// menu's own labels. PDF, HTML, iCalendar and the dependency graph are
// documents of one board and are not among them.
function massExportFormats() {
  const out = [{ key: 'wekan', label: 'JSON' }];
  EXPORT_FORMAT_GROUPS.forEach(group => group.entries.forEach(entry => {
    if (entry.key === 'excel') out.push({ key: 'excel', label: 'Excel' });
    else if (['csv', 'scsv', 'tsv'].includes(entry.key)) out.push({ key: entry.key, label: entry.key === 'tsv' ? 'TSV' : `CSV ${entry.label}` });
    else if (/^export\/[a-z]+$/.test(entry.path || '') && entry.path !== 'export/csv') {
      const key = entry.path.slice(7);
      if (!SINGLE_BOARD_STREAMING_FORMATS.includes(key)) out.push({ key, label: entry.label });
    }
  }));
  return out;
}

// The download of "Export all boards" in `format`; with `boardIds`, only those.
function massExportUrl(format, boardIds) {
  const params = new URLSearchParams({ authToken: Accounts._storedLoginToken() || '' });
  if (Array.isArray(boardIds) && boardIds.length) params.set('boardIds', boardIds.join(','));
  return `/api/export-all-boards/${format}?${params.toString()}`;
}

// `exportUrlFor` is what the board popup uses to build the same URLs with the
// same selection - one query string, built in one place, whichever popup asks.
export {
  selectedFields,
  selection,
  readExportFile,
  massExportFormats,
  massExportUrl,
  exportUrl as exportUrlFor,
};


Template.directApiExport.onCreated(function () {
  this.state = new ReactiveDict();
});

Template.directApiExport.helpers({
  credentialFields() {
    return Template.currentData().fields.map(field => ({
      ...field,
      type: field.secret ? 'password' : (field.name === 'url' ? 'url' : 'text'),
      showEmail: field.name === 'username',
    }));
  },
  exportBusy() { return Template.instance().state.get('busy'); },
  exportProjects() { return Template.instance().state.get('projects'); },
  exportMessage() { return Template.instance().state.get('message'); },
  exportResult() { return Template.instance().state.get('result'); },
  dependencyResult(result) {
    if (typeof result?.createdDependencies !== 'number') return '';
    const counts = [`${TAPi18n.__('completed')} ${result.createdDependencies}`];
    if (result.skippedDependencies) counts.push(`${TAPi18n.__('sync-report-skipped')} ${result.skippedDependencies}`);
    const failure = result.dependencyFailure;
    if (failure) {
      counts.push(failure.outcome === 'unknown' ? TAPi18n.__('flow-unknown') : `${TAPi18n.__('error')} ${failure.status}`);
      if (failure.remaining) counts.push(`${TAPi18n.__('pending')} ${failure.remaining}`);
    }
    return `${TAPi18n.__('card-dependencies')}: ${counts.join(' · ')}`;
  },
  exportUnknown() { return Template.instance().state.get('result')?.outcome === 'unknown'; },
  exportBuckets() { return Template.instance().state.get('buckets'); },
  showTimeEntryActivity() {
    return Template.currentData().directExport.timeEntryActivity && selection.get('dates');
  },
  issueTypesOrBuckets() {
    const { directExport } = Template.currentData();
    return directExport.issueTypes || directExport.buckets;
  },
  issueTypes() { return (Template.instance().state.get('issueTypes') || []).filter(type => !type.subtask); },
  subtaskTypes() {
    return !Template.currentData().target.cardId && selection.get('subtasks')
      ? (Template.instance().state.get('issueTypes') || []).filter(type => type.subtask)
      : [];
  },
  canUpdateProjectCategory() {
    const { directExport, target } = Template.currentData();
    const board = Utils.getCurrentBoard();
    return directExport.updateProjectCategory && !target.cardId && !target.listId && !target.swimlaneId &&
      board?.jiraProjectCategory?.name && board.hasAdmin(Meteor.userId());
  },
  projectCategoryResult(outcome) {
    const status = { updated: 'completed', unchanged: 'completed', skipped: 'sync-report-skipped', unknown: 'flow-unknown' }[outcome];
    return status ? `${TAPi18n.__('event-category')} — ${TAPi18n.__(status)}` : '';
  },
  createVersionsSelected() { return Template.instance().state.get('createVersions'); },
  canSubmitExport() {
    const { directExport } = Template.currentData();
    if (directExport.buckets) return Boolean(Template.instance().state.get('buckets')?.length);
    return !directExport.issueTypes || Template.instance().state.get('issueTypes')?.some(type => !type.subtask);
  },
});

function directExportCredentials(form, fields) {
  return Object.fromEntries(fields.map(({ name }) => [name, form.elements.namedItem(name).value])
    .filter(([, value]) => value !== ''));
}

async function runDirectExportRequest(template, request, onFailure = 'error') {
  const { state } = template;
  state.set({ busy: true, message: '', result: null });
  try {
    const update = await request();
    if (!template.view.isDestroyed) state.set(update);
  } catch (error) {
    if (!template.view.isDestroyed) {
      state.set('message', error.error === 'invocation-failed' ? onFailure : 'error');
    }
  } finally {
    if (!template.view.isDestroyed) state.set('busy', false);
  }
}

Template.directApiExport.events({
  'change input[name="createVersions"]'(event, template) {
    template.state.set('createVersions', event.currentTarget.checked);
  },
  'input input:not([type="checkbox"]):not([name="timeEntryActivity"])'(event, template) {
    template.state.set({ projects: [], issueTypes: [], buckets: [], createVersions: false });
  },
  async 'change select[name=project]'(event, template) {
    const { fields: credentialFields, directExport, target: { boardId, ...scope } } = Template.currentData();
    if ((!directExport.issueTypes && !directExport.buckets) || template.state.get('busy')) return;
    const category = event.currentTarget.form.elements.namedItem('updateProjectCategory');
    if (category) category.checked = false;
    const project = event.currentTarget.value;
    template.state.set({ issueTypes: [], buckets: [] });
    if (!project) {
      template.state.set('message', '');
      return;
    }
    const credentials = directExportCredentials(event.currentTarget.form, credentialFields);
    await runDirectExportRequest(template, async () => {
      const options = await Meteor.callAsync(directExport.listMethod, boardId, scope, credentials, project);
      return { [directExport.buckets ? 'buckets' : 'issueTypes']: options, message: options.length ? '' : 'no-results' };
    });
  },
  async 'submit form'(event, template) {
    event.preventDefault();
    if (template.state.get('busy')) return;
    const form = event.currentTarget;
    const submitter = event.submitter || event.originalEvent?.submitter;
    const { fields: credentialFields, directExport, target: { boardId, ...scope } } = Template.currentData();
    const credentials = directExportCredentials(form, credentialFields);
    if (submitter?.value !== 'export') {
      template.state.set({ projects: [], issueTypes: [], buckets: [], createVersions: false });
      await runDirectExportRequest(template, async () => {
        const projects = await Meteor.callAsync(directExport.listMethod, boardId, scope, credentials);
        return { projects, message: projects.length ? '' : 'no-results' };
      });
      return;
    }

    const projectId = form.elements.namedItem('project')?.value;
    const issueType = form.elements.namedItem('issueType')?.value;
    const bucket = form.elements.namedItem('bucket')?.value;
    const subtaskType = form.elements.namedItem('subtaskType')?.value;
    const createVersions = Boolean(form.elements.namedItem('createVersions')?.checked);
    const preserveVersionSharing = Boolean(form.elements.namedItem('preserveVersionSharing')?.checked);
    if (!projectId || (directExport.issueTypes && !issueType) || (directExport.buckets && !bucket)) return;
    for (const { name, secret } of credentialFields) {
      if (secret) form.elements.namedItem(name).value = '';
    }
    template.state.set({ projects: [], issueTypes: [], buckets: [], createVersions: false });
    const fields = ['title', ...selectedFields().filter(field => directExport.fields.includes(field))];
    const args = [boardId, scope, credentials, projectId, ...(directExport.issueTypes ? [issueType] : []), ...(directExport.buckets ? [bucket] : []), fields];
    if (directExport.issueTypes && (subtaskType || directExport.createVersions)) args.push(subtaskType || '');
    if (directExport.createVersions) args.push(createVersions);
    if (directExport.updateProjectCategory) args.push(Boolean(form.elements.namedItem('updateProjectCategory')?.checked));
    if (directExport.preserveVersionSharing) args.push(preserveVersionSharing);
    if (directExport.timeEntryActivity) args.push(form.elements.namedItem('timeEntryActivity')?.value || '');
    await runDirectExportRequest(template, async () => {
      const result = await Meteor.applyAsync(directExport.writeMethod, args, {
        noRetry: true,
        returnServerResultPromise: true,
      });
      return { result };
    }, 'flow-unknown');
  },
});
