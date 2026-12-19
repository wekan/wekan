'use strict';

import { availableForNamedMapping, reservedJiraCustomFieldNames } from './systemFieldMappings.js';
import { pairedExportName } from './openProjectFieldNames.js';
import { jiraCascadeChoice } from './jiraCascadingSelect.js';
import { jiraPortableFieldType } from './jiraCustomFieldTypes.js';
import { importedCustomFieldName, MAX_CUSTOM_FIELD_NAME } from './importedTaskPlan.js';
import openProjectVersions from './openProjectVersions.js';
import openProjectDurations from './openProjectDurations.js';
import { STORY_POINTS_FIELD } from './externalScrumPlanning.js';

const { OPENPROJECT_WORK_FIELDS, OPENPROJECT_DERIVED_DATES,
  OPENPROJECT_BOOLEAN_FIELDS, OPENPROJECT_TEXT_FIELDS, OPENPROJECT_MILESTONE_FIELD,
  OPENPROJECT_BACKLOG_POSITION_FIELD } = openProjectDurations;

// WHAT AN EXPORT CAN CONTAIN, in one place, for the server that builds it and
// the popup that offers it.
//
// #1173 asked to "print a board ... with params", and the card export already
// had the shape of the answer: a popup with a checkbox per section, and a
// `?fields=` the exporter reads. What it did not have was ONE list. The server's
// ALL_FIELDS lived in models/server/ExporterExcelCard.js and the popup's copy
// lived in client/components/cards/cardDetails.js under a comment saying "Must
// match ALL_FIELDS" - which is a comment, not a mechanism. A section added on
// one side and forgotten on the other is either a checkbox that does nothing or
// a section nobody can turn off.
//
// So both sides import this. `field` is what `?fields=` carries and what the
// exporters ask `hasField()` about; `label` is the i18n key the checkbox shows.
//
// ORDER MATTERS, and only at the end: a saved `?fields=labels,people,...` link
// names the sections it wants, so a new section is APPENDED. Reordering would
// not change what such a link asks for, but keeping the order is what makes the
// popup read the way the export does.

// One card, as the card export draws it - and, since #1173, as the board export
// draws every card in it.
const CARD_EXPORT_FIELDS = [
  { field: 'labels', label: 'labels' },
  { field: 'people', label: 'export-card-field-people' },
  { field: 'board-info', label: 'export-card-field-board-info' },
  { field: 'dates', label: 'export-card-field-dates' },
  { field: 'description', label: 'description' },
  { field: 'custom-fields', label: 'custom-fields' },
  { field: 'checklists', label: 'checklists' },
  { field: 'subtasks', label: 'export-card-subtasks' },
  { field: 'comments', label: 'comments' },
  { field: 'attachments', label: 'attachments' },
  { field: 'voting', label: 'voting' },
  { field: 'poker', label: 'poker-question' },
  { field: 'stickers', label: 'stickers' },
  { field: 'locations', label: 'location' },
  { field: 'dependencies', label: 'card-dependencies' },
  { field: 'sort', label: 'sort' },
];

// A board is its own header plus every card in it, so the board's list is the
// card's list with what only a board has in front of it. `board-header` is the
// board's own title, description, members and dates - not to be confused with
// `board-info`, which is the "which board / swimlane / list is this card in"
// block the CARD export shows.
const BOARD_EXPORT_FIELDS = [
  { field: 'board-header', label: 'board' },
  { field: 'activities', label: 'activities' },
  ...CARD_EXPORT_FIELDS,
  { field: 'scrum', label: 'scrum-settings' },
];

const CARD_EXPORT_FIELD_KEYS = CARD_EXPORT_FIELDS.map(entry => entry.field);
// `card-details` selects the card-style Excel renderer rather than the legacy
// streaming table. It is a layout choice drawn separately in the popup, but it
// still travels in `?fields=` and therefore MUST survive the route's allowlist.
// Leaving it out made validation silently strip it and routed every board,
// swimlane and list Excel export to the old table renderer.
const BOARD_EXPORT_FIELD_KEYS = [
  'card-details',
  ...BOARD_EXPORT_FIELDS.map(entry => entry.field),
];

// `?fields=a,b,c` -> the keys of it that exist, or null for "everything".
// Null rather than the full list, so a caller can tell "no selection" from "one
// section selected" - an empty selection is not an empty export.
function parseExportFields(value, allowed) {
  if (typeof value !== 'string' || !value.trim()) return null;
  const wanted = value.split(',').map(entry => entry.trim()).filter(Boolean);
  const kept = wanted.filter(entry => allowed.includes(entry));
  return kept.length > 0 ? kept : null;
}

// WHICH cards an export is about: the whole board, or one swimlane, list, card
// or checklist. Four ids, read the same way by every export route (JSON, .zip,
// PDF, Excel) so a menu that sends `listId` means the same thing to all of them.
// External JSON formats offered by the card, list and swimlane file menus.
function scopedGitlabIssues(document) {
  const issues = document.scopedJsonRows ?? document.issues;
  return Array.isArray(issues) && issues.length > 0 && issues.every(issue =>
    typeof issue?.title === 'string' && (Number.isSafeInteger(issue.iid) ||
      (Number.isSafeInteger(issue.id) && !Object.hasOwn(issue, 'number') && !Object.hasOwn(issue, 'body'))) &&
    ['opened', 'closed'].includes(issue.state)) ? issues : null;
}

function scopedGithubIssues(document) {
  const issues = document.scopedJsonRows ?? document.issues;
  return Array.isArray(issues) && issues.length > 0 && issues.every(issue =>
    typeof issue?.title === 'string' && !Number.isSafeInteger(issue.iid) && ['open', 'closed'].includes(issue.state) &&
    (Number.isSafeInteger(issue.number) || (Object.hasOwn(issue, 'body') && Array.isArray(issue.labels)))) ? issues : null;
}

// The menu uses this order for downloads. Import matchers are present only for
// formats the same menu can read. The forge formats share GitHub's matcher.
const EXTERNAL_JSON_FILE_FORMATS = [
  { key: 'trello', label: 'Trello', boardOnly: true },
  { key: 'github', label: 'GitHub', importLabel: 'GitHub / Gitea / Forgejo', matches: document => Boolean(scopedGithubIssues(document)) },
  { key: 'gitlab', label: 'GitLab', matches: document => Boolean(scopedGitlabIssues(document)) },
  { key: 'gitea', label: 'Gitea' },
  { key: 'forgejo', label: 'Forgejo' },
  { key: 'jira', label: 'Jira', matches: document => Object.hasOwn(document, 'issues') },
  { key: 'openproject', label: 'OpenProject', matches: document =>
    Object.hasOwn(document._embedded || {}, 'elements') || Object.hasOwn(document, 'elements') },
  { key: 'deck', label: 'Nextcloud Deck', matches: document =>
    Object.hasOwn(document.board || {}, 'stacks') || Object.hasOwn(document, 'stacks') },
  { key: 'kanboard', label: 'Kanboard', matches: document =>
    Array.isArray(document.tasks) && (Array.isArray(document.columns) || Array.isArray(document.swimlanes)) },
  { key: 'taiga', label: 'Taiga', matches: document => Array.isArray(document.user_stories) },
  { key: 'asana', label: 'Asana', matches: document => Array.isArray(document.data) && document.data.length > 0 &&
    document.data.every(task => typeof task?.gid === 'string' && typeof task.name === 'string') },
  { key: 'zenkit', label: 'Zenkit', matches: document => Array.isArray(document.stages) && Array.isArray(document.items) &&
    document.items.every(item => item && (typeof item.title === 'string' || typeof item.name === 'string')) },
  { key: 'taskwarrior', label: 'Taskwarrior', matches: document => Array.isArray(document.scopedJsonRows) &&
    document.scopedJsonRows.length > 0 && document.scopedJsonRows.every(task =>
      typeof task?.uuid === 'string' && typeof task.status === 'string' && typeof task.description === 'string') },
];
const SCOPED_EXTERNAL_JSON_FORMATS = EXTERNAL_JSON_FILE_FORMATS.filter(format => format.matches);
const SCOPED_FILE_FORMATS = {
  json: { label: 'JSON', path: 'export', mimeType: 'application/json',
    providers: ['WeKan', ...SCOPED_EXTERNAL_JSON_FORMATS.map(({ label, importLabel }) => importLabel || label)],
    externalExports: EXTERNAL_JSON_FILE_FORMATS.filter(format => !format.boardOnly).map(format => format.key) },
  xml: { label: 'XML', mimeType: 'application/xml', providers: ['Jira issue navigator and RSS'], importTransport: 'jira-xml',
    externalExports: ['jiraxml'] },
  rss: { label: 'RSS', mimeType: 'application/rss+xml', providers: ['Jira issue and comment feeds'], importTransport: 'jira-xml',
    externalExports: ['jirarss', 'jiracommentrss'] },
  html: { label: 'HTML', mimeType: 'text/html', providers: ['Jira issue navigator'], importTransport: 'jira-xml',
    externalExports: ['jirahtml'] },
  htm: { label: 'HTML', mimeType: 'text/html', providers: ['Jira issue navigator'], importTransport: 'jira-xml' },
  doc: { label: 'Word', mimeType: 'application/msword', providers: ['Jira Word HTML'], importTransport: 'jira-xml',
    externalExports: ['jiraword'] },
  zip: { label: 'ZIP', path: 'exportZip', mimeType: 'application/zip',
    providers: ['WeKan'], importTransport: 'archive' },
  md: { label: 'Markdown', mimeType: 'text/markdown', providers: ['Markdown Kanban', 'Obsidian Kanban'],
    scopedTextFormat: 'markdown', externalExports: ['markdown', 'obsidian'] },
  org: { label: 'Org mode', mimeType: 'text/x-org', providers: ['Org mode'],
    scopedTextFormat: 'orgmode', externalExports: ['orgmode'] },
  txt: { label: 'todo.txt', mimeType: 'text/plain', providers: ['todo.txt'],
    scopedTextFormat: 'todotxt', externalExports: ['todotxt'] },
  opml: { label: 'OPML', mimeType: 'text/x-opml', providers: ['OPML'],
    scopedTextFormat: 'opml', externalExports: ['opml'] },
  leo: { label: 'Leo', mimeType: 'application/xml', providers: ['Leo'],
    scopedTextFormat: 'leo', externalExports: ['leo'] },
  csv: { label: 'CSV', mimeType: 'text/csv', providers: ['WeKan'], scopedTextFormat: 'csv',
    externalExports: ['csv', 'scsv', 'jiracsv', 'jiraexcelcsv', 'todoist', 'meistertask', 'linear', 'ticktick', 'clickup', 'pivotal',
      'redmine', 'quire', 'notion', 'mslists', 'azuredevops'] },
  tsv: { label: 'TSV', mimeType: 'text/tab-separated-values', providers: ['WeKan'],
    scopedTextFormat: 'csv', externalExports: ['tsv'] },
  xlsx: { label: 'Excel', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    providers: ['WeKan'], importTransport: 'excel', externalExports: ['planner', 'monday', 'businessmap', 'teamwork', 'wrike'] },
  mbox: { externalExports: ['mbox'] },
  enex: { externalExports: ['enex'] },
};

const SCOPED_EXTERNAL_EXPORT_EXTENSIONS = Object.fromEntries(Object.entries(SCOPED_FILE_FORMATS)
  .flatMap(([extension, { externalExports = [] }]) => externalExports.map(key => [key, extension])));
const SCOPED_EXTERNAL_EXPORT_FORMATS = Object.keys(SCOPED_EXTERNAL_EXPORT_EXTENSIONS);

function scopedImportFileFormat(name) {
  const extension = String(name || '').toLowerCase().split('.').at(-1);
  return Object.hasOwn(SCOPED_FILE_FORMATS, extension) ? SCOPED_FILE_FORMATS[extension] : undefined;
}

// File extensions for the external board downloads and bulk archive entries.
const EXPORT_FILE_EXTENSIONS = {
  wekan: 'json', trellozip: 'zip', focalboard: 'jsonl', nullboard: 'nbx',
  superproductivity: 'json', vikunja: 'zip', fizzy: 'zip', mattermost: 'jsonl', rocketchat: 'zip',
  wordpress: 'xml', wordpressjson: 'json', ghost: 'json', blogger: 'xml', markdownsite: 'zip', htmlsite: 'zip',
  sandstormprioritize: 'zip', sandstormyatl: 'zip', sandstormmutodo: 'zip', sandstormsandchat: 'zip', sandstormethercalc: 'zip', sandstormradicalecalendar: 'zip', sandstormradicalecontacts: 'zip', sandstormdavros: 'zip', sandstormhackercms: 'zip',
  msproject: 'xml', jiraxml: 'xml', outlook: 'zip', onenote: 'zip', teams: 'json',
};
const exportFileExtension = format =>
  SCOPED_EXTERNAL_EXPORT_EXTENSIONS[format] || EXPORT_FILE_EXTENSIONS[format] || 'json';

// Bulk exports use a workbook or a ZIP with one file per board.
const massExportFilename = format => format === 'excel' ? 'wekan-boards.xlsx' : `wekan-boards-${format}.zip`;

// These formats need the single-board streaming download route.
const SINGLE_BOARD_STREAMING_FORMATS = ['trellozip'];
const EXPORT_SCOPE_KEYS = ['swimlaneId', 'listId', 'cardId', 'checklistId'];

// A Mongo id is [A-Za-z0-9] and short; anything else is not one, and a query
// parameter is not a place to trust.
const isId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(value);

function parseExportScope(query) {
  const scope = {};
  for (const key of EXPORT_SCOPE_KEYS) {
    const value = query && query[key];
    const syncedCard = key === 'cardId' && typeof value === 'string' &&
      /^sync-(?:replacement-)?[a-f0-9]{64}$/.test(value);
    if (isId(value) || syncedCard) scope[key] = value;
  }
  return scope;
}

// A scope sent for an external format must be supported. Rejecting invalid
// scopes prevents a scoped request from falling back to a full-board export.
function externalExportScope(format, query = {}) {
  const requested = EXPORT_SCOPE_KEYS.filter(key => Object.hasOwn(query, key));
  if (!requested.length) return {};
  if (!SCOPED_EXTERNAL_EXPORT_FORMATS.includes(format) || requested.includes('checklistId')) return null;
  const scope = parseExportScope(query);
  return requested.every(key => Object.hasOwn(scope, key)) ? scope : null;
}

// WHICH SELECTION KEY EACH CSV COLUMN BELONGS TO.
//
// A CSV is one row per card, so the selection lands on COLUMNS: unticking
// Comments cannot remove a column a CSV never had, and unticking People removes
// five. A column that is not named here is always exported - the title and the
// archived flag are what a row IS, not a part of it.
//
// The keys are the untranslated ones the header row is built from, in the order
// it builds them, so the same mask filters the header and every row and the two
// cannot drift apart.
const CSV_COLUMN_PARTS = {
  description: 'description',
  list: 'board-info',
  swimlane: 'board-info',
  owner: 'people',
  'requested-by': 'people',
  'assigned-by': 'people',
  members: 'people',
  assignee: 'people',
  labels: 'labels',
  'card-start': 'dates',
  'card-due': 'dates',
  'card-end': 'dates',
  'overtime-hours': 'dates',
  'spent-time-hours': 'dates',
  createdAt: 'dates',
  'last-modified-at': 'dates',
  'last-activity': 'dates',
  voting: 'voting',
};

// true for every column that stays, given the selection. `customFieldCount`
// columns follow the fixed ones and all belong to `custom-fields`.
function csvColumnMask(columnKeys, customFieldCount, fields) {
  const wanted = fields && fields.length ? new Set(fields) : null;
  const keep = key => wanted === null || !CSV_COLUMN_PARTS[key]
    || wanted.has(CSV_COLUMN_PARTS[key]);
  const mask = columnKeys.map(keep);
  const customWanted = wanted === null || wanted.has('custom-fields');
  for (let i = 0; i < customFieldCount; i += 1) mask.push(customWanted);
  return mask;
}

const applyMask = (row, mask) => row.filter((value, index) => mask[index] !== false);

const nativeOpenProjectFieldTypes = new Map([
  ...OPENPROJECT_WORK_FIELDS.map(({ name }) => [name, 'number']),
  ...Object.values(OPENPROJECT_DERIVED_DATES).map(name => [name, 'date']),
  ...Object.values(OPENPROJECT_BOOLEAN_FIELDS).map(name => [name, 'checkbox']),
  ...Object.values(OPENPROJECT_TEXT_FIELDS).map(({ name }) => [name, 'text']),
  [OPENPROJECT_MILESTONE_FIELD, 'checkbox'], [OPENPROJECT_BACKLOG_POSITION_FIELD, 'number'], [STORY_POINTS_FIELD, 'number'],
]);

function distinctJsonFieldNames(definitions, priority, reserved) {
  const groups = new Map();
  for (const field of definitions) {
    const name = importedCustomFieldName(field.name);
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(field);
  }
  const used = new Set(groups.keys());
  const names = new Map();
  for (const name of [...groups.keys()].sort()) {
    const fields = groups.get(name).sort((a, b) => priority(a, name) - priority(b, name) || a._id.localeCompare(b._id));
    // A reserved label can be consumed as a system value even when
    // the board has no corresponding system field.
    const keepFirst = !reserved?.has(name) || availableForNamedMapping(fields[0]);
    if (keepFirst) names.set(fields[0]._id, fields[0].name);
    let ordinal = 2;
    for (const field of fields.slice(keepFirst ? 1 : 0)) {
      let candidate;
      do {
        const suffix = ` (${ordinal++})`;
        candidate = name.slice(0, MAX_CUSTOM_FIELD_NAME - suffix.length) + suffix;
      } while (used.has(candidate));
      used.add(candidate);
      names.set(field._id, candidate);
    }
  }
  return names;
}

export function openProjectJsonFieldNames(definitions) {
  return distinctJsonFieldNames(definitions, (field, name) => {
    if (!availableForNamedMapping(field)) return 2;
    return field.name === name && field.type === nativeOpenProjectFieldTypes.get(name) ? 0 : 1;
  });
}

export function jiraJsonFieldNames(definitions) {
  return distinctJsonFieldNames(definitions, (field, name) => {
    if (reservedJiraCustomFieldNames.has(name) && !availableForNamedMapping(field)) return 2;
    return Number(field.adminOnly === true);
  }, reservedJiraCustomFieldNames);
}

export function planExportDependencies(cards, createdByCard) {
  const links = new Map();
  let skippedDependencies = 0;
  for (const card of cards) {
    for (const relation of Array.isArray(card.cardDependencies) ? card.cardDependencies : []) {
      let from = createdByCard.get(card.cardId);
      let to = createdByCard.get(relation?.cardId);
      let type = relation?.type;
      if (type === 'is-blocked-by' || type === 'is-duplicated-by') {
        [from, to] = [to, from];
        type = type === 'is-blocked-by' ? 'blocks' : 'duplicates';
      }
      if (type === 'related-to') {
        type = 'relates';
        if (from > to) [from, to] = [to, from];
      }
      if (!from || !to || from === to || !['relates', 'blocks', 'duplicates'].includes(type)) {
        skippedDependencies++;
        continue;
      }
      links.set(`${from}:${to}:${type}`, { from, to, type });
    }
  }
  return { links, skippedDependencies };
}

export function exportDay(value) {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : undefined;
}

export {
  CSV_COLUMN_PARTS,
  csvColumnMask,
  applyMask,
  SCOPED_EXTERNAL_EXPORT_FORMATS,
  EXTERNAL_JSON_FILE_FORMATS,
  SCOPED_EXTERNAL_JSON_FORMATS,
  SCOPED_FILE_FORMATS,
  scopedImportFileFormat,
  scopedGithubIssues,
  scopedGitlabIssues,
  SINGLE_BOARD_STREAMING_FORMATS,
  externalExportScope,
  exportFileExtension,
  massExportFilename,
  EXPORT_SCOPE_KEYS,
  parseExportScope,
  CARD_EXPORT_FIELDS,
  BOARD_EXPORT_FIELDS,
  CARD_EXPORT_FIELD_KEYS,
  BOARD_EXPORT_FIELD_KEYS,
  parseExportFields,
};

// Keep imported calendar days and instants distinct across destinations.
// Unmarked WeKan dates retain each destination's existing default.
export function jiraExportDateType(settings) {
  if (settings?.jiraDateOnly) return 'jiraDateOnly';
  if (settings?.jiraDateTime || settings?.openProjectScalarType === 'DateTime') return 'jiraDateTime';
  if (settings?.openProjectDateOnly) return 'jiraDateOnly';
}

export function openProjectExportNumberType(settings) {
  // A Jira estimate can be fractional. Keep it a custom number even
  // when its name matches a built-in OpenProject work duration.
  if (settings?.openProjectScalarType) return settings.openProjectScalarType;
  if (settings?.jiraTimeField || settings?.jiraEstimateFieldId) return 'Float';
}

export function openProjectExportDateType(settings) {
  if (settings?.openProjectDerivedDate) return 'openProjectDerivedDate';
  if (settings?.openProjectDateOnly) return 'openProjectDate';
  if (settings?.openProjectScalarType === 'DateTime') return 'DateTime';
  if (settings?.jiraDateOnly) return 'openProjectDate';
  return settings?.jiraDateTime ? 'DateTime' : 'date';
}

// Mixed catalogs can retain their labels in JSON but cannot safely target
// either an ordinary Jira select or a version picker in a live project.
export function openProjectVersionCatalog(settings) {
  const items = settings?.dropdownItems || [];
  const version = item => openProjectVersions.openProjectChoicePath(item.openProjectHref)?.startsWith('/api/v3/versions/');
  if (!items.some(version) && settings?.openProjectEmptyChoiceResource !== 'versions') return;
  return items.every(version) ? 'versions' : 'mixed';
}

// Undefined means an unrelated field. Null means a hierarchy that Jira
// cannot represent safely, even if a plain select has the same title.
export function jiraHierarchyChoices(field) {
  if (!['dropdown', 'dropdownMultiSelect'].includes(field.type) || jiraPortableFieldType(field)) return;
  const items = field.settings?.dropdownItems || [];
  const path = href => openProjectVersions.openProjectChoicePath(href);
  const hierarchy = item => path(item.openProjectHref)?.startsWith('/api/v3/custom_field_items/');
  if (!items.some(hierarchy) && field.settings?.openProjectEmptyChoiceResource !== 'custom_field_items') return;
  if (field.type !== 'dropdown' || !items.every(hierarchy)) return null;
  const byPath = new Map(items.map(item => [path(item.openProjectHref), item]));
  if (byPath.size !== items.length) return null;
  const choices = new Map();
  const names = new Set();
  for (const item of items) {
    const parent = byPath.get(path(item.openProjectParentHref));
    if (item.openProjectParentHref != null && (!parent || parent.openProjectParentHref != null)) return null;
    const root = parent || item;
    const choice = jiraCascadeChoice({ value: root.openProjectLabel ?? root.name,
      ...(parent ? { child: { value: item.openProjectLabel ?? item.name } } : {}) });
    if (!choice || names.has(choice) || choices.has(item._id)) return null;
    names.add(choice);
    choices.set(item._id, choice);
  }
  return choices;
}

// Jira has no corresponding slot for an OpenProject field comment.
// Restore a shared name only while the generated suffix is still intact.
// A selection must resolve to one option. The empty string clears a single choice.
export function exportDropdownOptions(field) {
  const items = field.settings?.dropdownItems ?? [];
  if (!Array.isArray(items)) return undefined;
  const options = new Map();
  for (const item of items) {
    if (typeof item?._id !== 'string' || !item._id || options.has(item._id)) return undefined;
    options.set(item._id, item);
  }
  return options;
}

// Missing choices must not turn into new labels when JSON is imported again.
export function openProjectSelectedOptions(options, type, value) {
  if (!options) return;
  const ids = type === 'dropdown' ? value === '' ? [] : [value] : value;
  if (!Array.isArray(ids) || new Set(ids).size !== ids.length) return;
  const selected = ids.map(id => options.get(id));
  if (selected.every(item => typeof item?.name === 'string' && item.name.trim())) return selected;
}

export function jiraExportDefinition(field) {
  if ((field?.type === 'dropdown' || field?.type === 'dropdownMultiSelect') &&
      !exportDropdownOptions(field)) return undefined;
  const key = field?.settings?.openProjectCommentKey;
  if (!key) return field;
  if (!/^customField[1-9]\d{0,15}$/.test(key)) return undefined;
  const name = pairedExportName(field);
  return name === field.name ? field : { ...field, name };
}

export function jiraExportFieldType(field, hierarchy = jiraHierarchyChoices(field)) {
  if (hierarchy) return 'jiraCascade';
  if (field.type === 'date') return jiraExportDateType(field.settings);
  const native = jiraPortableFieldType(field);
  if (!native && ['dropdown', 'dropdownMultiSelect'].includes(field.type) &&
      openProjectVersionCatalog(field.settings) === 'versions') {
    return field.type === 'dropdown' ? 'jiraVersion' : 'jiraVersions';
  }
  if (native || field.type !== 'text' || !jiraExportDefinition(field)) return native;
  if (field.settings?.openProjectLink) return 'jiraUrl';
  if (field.settings?.openProjectFormattable) return 'jiraRichText';
  if (field.settings?.openProjectScalarType === 'String') return 'jiraSingleLine';
}

export function openProjectExportTextType(field) {
  if (field.type !== 'text') return;
  const settings = field.settings;
  if (settings?.openProjectLink || settings?.jiraUrl) return 'openProjectLink';
  if (settings?.openProjectFormattable || settings?.jiraRichText) return 'openProjectFormattable';
  if (settings?.openProjectScalarType === 'String' || settings?.jiraSingleLine) return 'String';
}
