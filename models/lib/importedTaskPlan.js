import { parseFieldValue } from './customFieldDecimal.js';
import { JIRA_PORTABLE_FIELD_TYPES, jiraChoiceSchema, jiraPortableFieldType, validJiraSourceFieldName } from './jiraCustomFieldTypes.js';
import cardKinds from './cardKinds.js';
import { ALLOWED_BOARD_COLORS } from '../../config/const.js';
import { MAX_BOARD_ANNOUNCEMENT } from './boardAnnouncement.js';
import { isValidCustomColors } from './themeCategories.js';
import { normalizePolicy } from './boardFlowPolicies.js';
import { OPENPROJECT_CHOICE_TYPES_BY_RESOURCE, isOpenProjectPrincipalPath, openProjectChoicePath, openProjectChoiceWeight, openProjectChoiceParent, openProjectChoiceText } from './openProjectVersions.js';
'use strict';

// What KanboardCreator writes for one normalized task, decided without a
// database so every external format's mapping can be tested in plain Node.
//
// The normalized task (see models/lib/externalParsers.js) carries, beyond the
// original title/description/column/swimlane/due/owner/tags:
//   date_started, date_end, date_creation   - dates (see importedDate)
//   archived                                - true for a closed/done-and-archived item
//   color                                   - a WeKan card color or a hex value
//   due_complete                            - true when the due date is marked done
//   spent_hours                             - time already spent, in hours
//   assignees: [source user key]            - more people besides the owner
//   checklists: [{ title, items: [{ title, done }] }]
//   comments:   [{ text, author, authorName, date }]
//   watchers:   [source user key]           - who follows the item
//   date_received                           - when it arrived (receivedAt)
//   blocked, blocked_reason                 - the card's Blocked flow field
//                                             (models/lib/cardFlow.js)
//   recurrence                              - 'daily', 'weekly' or 'monthly'
//                                             (models/lib/recurrenceMap.js)
//   email: { direction, from: { name, address }, to: [address], cc: [address],
//            subject, messageId, threadIds: [Message-ID], at }
//                                           - a mail message (mbox, .eml,
//            Google Takeout Mail): the card is then mail in Board View / Email
// Every one of them is optional; a task without them imports as before.

import { openProjectActivityDetailLengths, OPENPROJECT_TEXT_FIELDS } from './openProjectDurations.js';
import { RECURRENCES } from './recurrenceMap.js';
import { importedReactions } from './importedReactions.js';

const HEX6 = /^#?([0-9a-fA-F]{6})$/;

// A source date, or undefined when there is none. Kanboard sends unix seconds
// as a digit string and "0" for "no date"; a date that does not parse is
// dropped rather than stored as an Invalid Date.
export function importedDate(value) {
  if (value === undefined || value === null || value === '' || value === false) return undefined;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? undefined : new Date(value.getTime());
  if (typeof value === 'number' || /^\d+$/.test(String(value))) {
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 0) return undefined;
    // Seconds unless the number is already too large to be a seconds value
    // for any date before the year 5138.
    const date = new Date(n < 1e11 ? n * 1000 : n);
    return Number.isNaN(date.getTime()) ? undefined : date;
  }
  if (typeof value !== 'string') return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

// A card color WeKan's schema accepts: a palette name, or '#rrggbb'. Source
// hex values without the '#' (Nextcloud Deck's '0082c9') are accepted.
export function importedColor(value, allowedColors = []) {
  if (typeof value !== 'string' || !value) return undefined;
  const name = value.toLowerCase();
  if (allowedColors.includes(name)) return name;
  const hex = HEX6.exec(value);
  return hex ? `#${hex[1].toLowerCase()}` : undefined;
}

export function importedBoardAppearance(data, includeDescription) {
  const theme = ALLOWED_BOARD_COLORS.includes(data?.wekanBoardTheme?.color) ? data.wekanBoardTheme : undefined;
  const announcement = includeDescription ? data?.wekanAnnouncement : undefined;
  const body = typeof announcement?.body === 'string' ? announcement.body.trim() : undefined;
  return {
    ...(theme ? { color: theme.color,
      ...(isValidCustomColors(theme.color, theme.customColors) ? { customThemeColors: theme.customColors } : {}),
    } : {}),
    ...(body !== undefined && body.length <= MAX_BOARD_ANNOUNCEMENT
      ? { announcement: { body, enabled: announcement.enabled === true && body !== '',
        ...(OPENPROJECT_TEXT_FIELDS.updatedAt.valid(announcement.updatedAt) ? { updatedAt: announcement.updatedAt } : {}),
      } } : {}),
  };
}

export function importedListFlow(entries) {
  const flow = new Map();
  for (const entry of Array.isArray(entries) ? entries : []) {
    if (typeof entry?.title !== 'string' || !entry.title.trim()) continue;
    const settings = { ...(typeof entry.split === 'boolean' ? { split: entry.split } : {}) };
    try {
      const policy = normalizePolicy(entry.policy);
      if (policy) settings.policy = policy;
    } catch {
      // Ignore an invalid policy and retain the other settings.
    }
    flow.set(entry.title, settings);
  }
  return flow;
}

export function importedListLimits(entries) {
  const limits = new Map();
  for (const entry of Array.isArray(entries) ? entries : []) {
    if (typeof entry?.title !== 'string' || !entry.title.trim() ||
        !Number.isSafeInteger(entry.value) || entry.value < 1 ||
        typeof entry.enabled !== 'boolean' || typeof entry.soft !== 'boolean') continue;
    limits.set(entry.title, { wipLimit: { value: entry.value, enabled: entry.enabled, soft: entry.soft } });
  }
  return limits;
}

export function importedContainerColors(entries, allowedColors, includeInheritance = false) {
  const settings = new Map();
  for (const entry of Array.isArray(entries) ? entries : []) {
    if (typeof entry?.title !== 'string' || !entry.title.trim()) continue;
    const color = importedColor(entry.color, allowedColors);
    const inherit = includeInheritance && typeof entry.cardsUseListColor === 'boolean';
    if (color || inherit) settings.set(entry.title, { ...(color ? { color } : {}),
      ...(inherit ? { cardsUseListColor: entry.cardsUseListColor } : {}) });
  }
  return settings;
}

function text(value) {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '';
}

// The card's `email` (models/cards.js) from an imported message, with only
// the keys Board View / Email reads, each a plain value of bounded size: an
// address without spaces or angle brackets, at most MAX_IMPORTED_RECIPIENTS
// of them, a subject and ids of bounded length. A message without a usable
// sender or subject still imports as a card; it is just not mail.
export const MAX_IMPORTED_RECIPIENTS = 50;
const IMPORTED_ADDRESS = /^[^\s@<>(),;:"\\[\]]{1,64}@[A-Za-z0-9.-]{1,253}$/;
const bounded = (value, max) => text(value).replace(/[\r\n]+/g, ' ').trim().slice(0, max);
const importedAddress = value => {
  const address = bounded(value, 320).toLowerCase();
  return IMPORTED_ADDRESS.test(address) ? address : '';
};
const importedAddresses = values => [...new Set((Array.isArray(values) ? values : [])
  .map(importedAddress).filter(Boolean))].slice(0, MAX_IMPORTED_RECIPIENTS);
export function importedEmail(email) {
  if (!email || typeof email !== 'object') return undefined;
  const fromAddress = importedAddress(email.from && email.from.address);
  if (!fromAddress) return undefined;
  const at = importedDate(email.at);
  // A Message-ID as email to card stores it: "<id@host>" (a parser leaves the
  // brackets off, so the sanitizer does not take it for a tag).
  const messageIdOf = value => {
    const id = bounded(value, 996).replace(/^<|>$/g, '').trim();
    return id && !/[\s<>]/.test(id) ? `<${id}>` : '';
  };
  const messageId = messageIdOf(email.messageId);
  const threadIds = [...new Set([messageId, ...(Array.isArray(email.threadIds) ? email.threadIds : [])]
    .map(messageIdOf).filter(Boolean))].slice(0, 200);
  return {
    direction: email.direction === 'out' ? 'out' : 'in',
    from: { name: bounded(email.from.name, 200), address: fromAddress },
    to: importedAddresses(email.to),
    cc: importedAddresses(email.cc),
    subject: bounded(email.subject, 255),
    ...(messageId ? { messageId } : {}),
    threadIds,
    ...(at ? { at } : {}),
  };
}

export function importedBlockedFlow(blocked, reason) {
  if (blocked !== true) return null;
  const blockedReason = text(reason).trim().slice(0, 1000);
  return { blocked: true, ...(blockedReason ? { blockedReason } : {}) };
}

// A comment is attributed to the mapped WeKan user when the source author was
// mapped. Otherwise it is posted by the importing user, and the source
// author's name leads the text so who wrote it is not lost.
export function importedComment(comment, members = {}) {
  const body = text(comment && comment.text).trim();
  if (!body) return null;
  // `author` is the key members are mapped by; `authorName`, when the source
  // has one (Jira's account id vs display name), is what a reader sees.
  const author = text(comment.author).trim();
  const shown = text(comment.authorName).trim() || author;
  const userId = (author && members[author]) || null;
  // Reactions of a chat message (models/lib/importedReactions.js).
  const { reactions, unknown, unmapped } = importedReactions(comment.reactions, members);
  const detailLengths = openProjectActivityDetailLengths(comment.openProjectActivityDetails);
  return {
    text: userId || !shown ? body : `${shown}: ${body}`,
    userId,
    createdAt: importedDate(comment.date),
    ...(detailLengths.length ? { openProjectActivityDetailLengths: detailLengths } : {}),
    ...(comment.openProjectJournal ? { openProjectJournal: comment.openProjectJournal } : {}),
    ...(reactions.length ? { reactions } : {}),
    ...(unknown ? { reactionsUnknown: unknown } : {}),
    ...(unmapped ? { reactionsUnmapped: unmapped } : {}),
    ...(text(comment.ref) ? { ref: text(comment.ref) } : {}),
    ...(text(comment.reply_to) ? { replyTo: text(comment.reply_to) } : {}),
  };
}

// A chat's replies as WeKan's: a comment with `replyTo` (the `ref` of the
// message it answers, on the same card) gets `parentIndex`, the index of the
// top-level comment it belongs under - one level of threading, as WeKan has
// (models/cardComments.js resolveParentId): a reply to a reply goes under the
// first one's parent. A reply whose message is not on the card stays a
// comment of its own, marked "↳ " so a reader still sees it answers one.
export function threadImportedComments(comments) {
  const indexOf = new Map();
  const out = (Array.isArray(comments) ? comments : []).map(comment => ({ ...comment }));
  out.forEach((comment, index) => {
    const parent = comment.replyTo && indexOf.has(comment.replyTo) ? indexOf.get(comment.replyTo) : undefined;
    if (parent !== undefined && parent !== index) {
      comment.parentIndex = out[parent].parentIndex !== undefined ? out[parent].parentIndex : parent;
    } else if (comment.replyTo && !/^↳ /.test(comment.text)) {
      comment.text = `↳ ${comment.text}`;
    }
    if (comment.ref && !indexOf.has(comment.ref)) indexOf.set(comment.ref, index);
    delete comment.replyTo;
    delete comment.ref;
  });
  return out;
}

// An item may carry `due` (a date) and `assignee` (a source user key): a
// WeKan checklist item has a due date and an assignee too.
export function importedChecklists(checklists, members = {}, source) {
  if (!Array.isArray(checklists)) return [];
  return checklists
    .map((checklist, index) => ({
      title: text(checklist && checklist.title).trim() || 'Checklist',
      sort: index,
      items: (Array.isArray(checklist && checklist.items) ? checklist.items : [])
        .map(item => {
          const due = importedDate(item && item.due);
          const assignee = item && (typeof item.assignee === 'string' || typeof item.assignee === 'number') ? members[item.assignee] : undefined;
          return { title: text(item && item.title).trim(), isFinished: Boolean(item && item.done),
            ...(source === 'planka' && item?.linkedCard ? { linkedCard: item.linkedCard } : {}),
            ...(due ? { dueAt: due } : {}), ...(assignee ? { assigneeId: assignee } : {}) };
        })
        .filter(item => item.title)
        .map((item, sort) => ({ ...item, sort })),
    }))
    .filter(checklist => source === 'planka' || checklist.items.length);
}

// `boardMemberIds` are the new board's members. A source watcher becomes a
// card watcher only when mapped to one of them: watching grants no access,
// but a watcher outside a private board must not receive its notifications.
export function planImportedTask(task, { members = {}, allowedColors = [], boardMemberIds = [], source, now } = {}) {
  const card = {
    title: text(task.title) || 'Imported task',
    description: text(task.description),
    archived: task.archived === true,
  };
  if (task.requested_by) card.requestedBy = String(task.requested_by);
  if (task.assigned_by) card.assignedBy = String(task.assigned_by);
  const dates = {
    dueAt: task.date_due,
    startAt: task.date_started,
    reminderAt: task.date_reminder,
    endAt: task.date_end,
    createdAt: task.date_creation,
    modifiedAt: task.date_modified,
    receivedAt: task.date_received,
  };
  for (const [field, value] of Object.entries(dates)) {
    const date = importedDate(value);
    if (date) card[field] = date;
  }
  const color = importedColor(task.color, allowedColors);
  if (color) card.color = color;
  const email = importedEmail(task.email);
  if (email) card.email = email;
  if (['youtrackapi', 'azuredevopsapi', 'ticktickapi', 'openproject', 'redmineapi', 'fizzyapi', 'quireapi', 'meistertaskapi', 'businessmapapi', 'plannerapi', 'basecamp', 'planeapi'].includes(source) && typeof task.due_complete === 'boolean') card.dueComplete = task.due_complete;
  else if (task.due_complete === true && card.dueAt) card.dueComplete = true;
  // Blocked, with its reason: the card's Blocked flow field.
  const blockedFlow = importedBlockedFlow(task.blocked, task.blocked_reason);
  if (blockedFlow) card.flow = blockedFlow;
  // A repeating source task repeats here too. Its last occurrence counts as
  // now: from its creation date, the recurrence job would make a copy of
  // every imported card at once.
  if (RECURRENCES.includes(task.recurrence)) {
    card.recurrenceInterval = task.recurrence;
    card.lastRecurrenceAt = now instanceof Date ? new Date(now.getTime()) : new Date();
  }
  const spent = Number(task.spent_hours);
  if (task.spent_hours !== undefined && task.spent_hours !== null && Number.isFinite(spent) && spent > 0) {
    card.spentTime = spent;
  }
  // The owner first, then any further assignees (Deck, GitHub and Asana can
  // have several); only source identities that were mapped become members.
  const keys = [task.owner_id || task.owner_username || task.owner_name]
    .concat(Array.isArray(task.assignees) ? task.assignees : []);
  const memberIds = [...new Set(keys
    .filter(key => (typeof key === 'string' && key) || (typeof key === 'number' && Number.isFinite(key)))
    .map(key => members[key])
    .filter(Boolean))];
  if (source === 'openproject' && task.owner_username) {
    const assigneeId = members[task.owner_username];
    if (boardMemberIds.includes(assigneeId)) card.assignees = [assigneeId];
  }
  const watcherKeys = (Array.isArray(task.watchers) ? task.watchers : [])
    .filter(key => (typeof key === 'string' && key) || (typeof key === 'number' && Number.isFinite(key)));
  const watcherIds = [...new Set(watcherKeys.map(key => members[key]).filter(id => id && boardMemberIds.includes(id)))];
  return {
    card,
    memberIds,
    watcherIds,
    unwatchedCount: watcherKeys.length - watcherKeys.filter(key => watcherIds.includes(members[key])).length,
    checklists: importedChecklists(task.checklists, members, source),
    comments: threadImportedComments((Array.isArray(task.comments) ? task.comments : [])
      .map(comment => {
        const imported = importedComment(comment, members);
        if (imported && typeof comment.externalId === 'string' &&
            ((source === 'github' && /^[1-9]\d{0,19}$/.test(comment.externalId)) ||
             (source === 'taiga' && /^taiga:[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(comment.externalId)) ||
             (source === 'redmineapi' && /^redmine:[1-9]\d{0,14}$/.test(comment.externalId)) ||
             (source === 'kanboard' && /^kanboard:[1-9]\d{0,15}$/.test(comment.externalId)) ||
             (source === 'youtrackapi' && /^youtrack:\d{1,15}-\d{1,15}$/.test(comment.externalId)) ||
             (source === 'quireapi' && /^quire:[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$/.test(comment.externalId)) ||
             (source === 'vikunjaapi' && /^vikunja:[1-9]\d{0,14}$/.test(comment.externalId)) ||
             (source === 'focalboardapi' && /^focalboard:[A-Za-z0-9_-]{1,100}$/.test(comment.externalId)) ||
             (source === 'planka' && /^planka:[A-Za-z0-9_-]{1,64}$/.test(comment.externalId)) ||
             (source === 'fizzyapi' && /^fizzy:[a-z0-9]{1,64}$/i.test(comment.externalId)) ||
             (source === 'basecamp' && /^basecamp:[1-9]\d{0,19}$/.test(comment.externalId)) ||
             (source === 'businessmapapi' && /^businessmap:[1-9]\d{0,15}$/.test(comment.externalId)))) {
          imported.syncCommentId = comment.externalId;
        }
        if (imported && source === 'openproject' && Number.isSafeInteger(comment.externalId) && comment.externalId > 0) {
          imported.syncCommentId = String(comment.externalId);
        }
        return imported;
      })
      .filter(Boolean)),
  };
}

// The board labels for the tasks' tags, one per name. A tag is a name, or
// { name, color } when the source has label colors (Kanri); the first color
// seen for a name wins, and a tag without a usable color is black, as before.
export function planImportedLabels(tasks, allowedColors = []) {
  const labels = new Map();
  (Array.isArray(tasks) ? tasks : []).forEach(task => {
    (Array.isArray(task && task.tags) ? task.tags : []).forEach(tag => {
      const name = typeof tag === 'string' ? tag : tag && tag.name;
      if (!name || labels.has(name)) return;
      labels.set(name, importedColor(tag && tag.color, allowedColors) || 'black');
    });
  });
  return [...labels.entries()].map(([name, color]) => ({ name, color }));
}

// --- Board-level relationships ------------------------------------------------
// Tasks may carry, besides the fields above:
//   ref                               - the source's id for this item
//   parent_ref                        - the ref of its parent item
//   dependencies: [{ ref, type }]     - links to other items; type is a WeKan
//                                       dependency type (blocks, is-blocked-by,
//                                       related-to, ...)
//   custom_fields: { name: value }    - values of source custom fields
// Relationships resolve only between items of the same import, after every
// card exists; a reference to anything else is reported, never guessed.

export const MAX_IMPORTED_CUSTOM_FIELDS = 50;
export const MAX_CUSTOM_FIELD_NAME = 100;

export function importedCustomFieldName(name) {
  return String(name).trim().slice(0, MAX_CUSTOM_FIELD_NAME);
}
export const MAX_CUSTOM_FIELD_TEXT = 10000;
export const MAX_OPENPROJECT_TEXT = 65536;
const DEPENDENCY_TYPES = ['related-to', 'blocks', 'is-blocked-by', 'fixes', 'is-fixed-by', 'duplicates', 'is-duplicated-by'];

const openProjectScalarTypes = new Map([
  ['Integer', { fieldType: 'number', valueType: 'number' }],
  ['Float', { fieldType: 'number', valueType: 'number' }],
  ['Boolean', { fieldType: 'checkbox', valueType: 'boolean' }],
  ['String', { fieldType: 'text', valueType: 'string' }],
]);

function explicitImportScalarType(hint, value) {
  if (value === null) {
    const jiraType = JIRA_PORTABLE_FIELD_TYPES.get(hint);
    if (jiraType === 'date' || jiraType === 'text') return jiraType;
    if (hint === 'openProjectDuration') return 'text';
    if (['date', 'openProjectDate', 'openProjectDerivedDate', 'DateTime'].includes(hint)) return 'date';
    if (['openProjectLink', 'openProjectFormattable'].includes(hint)) return 'text';
    return openProjectScalarTypes.get(hint)?.fieldType || (hint === 'number' ? 'number' : undefined);
  }
  if (value === '' && ['String', 'openProjectFormattable', 'jiraRichText', 'jiraSingleLine'].includes(hint)) return 'text';
  return undefined;
}

function customFieldValue(value, hint) {
  if (typeof value === 'string' && value && (hint === 'String' || hint === 'openProjectFormattable')) {
    return value.length <= MAX_OPENPROJECT_TEXT ? value : undefined;
  }
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value === 'boolean') return value;
  if (Array.isArray(value)) {
    const parts = value.map(customFieldValue).filter(v => v !== undefined).map(String);
    return parts.length ? parts.join(', ').slice(0, MAX_CUSTOM_FIELD_TEXT) : undefined;
  }
  if (typeof value === 'object') {
    const named = value.name || value.title || value.value || value.display_value;
    return customFieldValue(typeof named === 'object' ? undefined : named);
  }
  return String(value).slice(0, MAX_CUSTOM_FIELD_TEXT);
}

function isEmptyDropdownValue(type, value) {
  const localType = JIRA_PORTABLE_FIELD_TYPES.get(type) || type;
  return localType === 'dropdown' ? value === ''
    : localType === 'dropdownMultiSelect' && Array.isArray(value) && value.length === 0;
}

// One WeKan custom field per distinct source field name, typed from the values
// actually present: all numbers -> number, all booleans -> checkbox, else text.
export const PORTABLE_CUSTOM_FIELD_TYPES = ['text', 'number', 'date', 'checkbox', 'dropdown', 'dropdownMultiSelect', 'currency', 'stringtemplate'];
export const SCOPED_PORTABLE_CUSTOM_FIELD_TYPES = ['currency', 'stringtemplate'];
const PORTABLE_FIELD_DISPLAY_FLAGS = [
  'showOnCard', 'automaticallyOnCard', 'alwaysOnCard', 'showLabelOnMiniCard', 'showSumAtTopOfList',
];

export function portableCurrencyCode(value) {
  return typeof value === 'string' && /^[A-Z]{3}$/.test(value) ? value : undefined;
}

export function portableStringTemplateSettings(settings) {
  return Object.fromEntries(['stringtemplateFormat', 'stringtemplateSeparator'].map(key =>
    [key, typeof settings?.[key] === 'string' ? settings[key].slice(0, MAX_CUSTOM_FIELD_TEXT) : '']));
}

export function isPortableStringTemplateValue(value) {
  return Array.isArray(value) && value.every(item => typeof item === 'string');
}

export function portableCustomFieldDisplay(field) {
  const display = Object.fromEntries(PORTABLE_FIELD_DISPLAY_FLAGS.filter(key => typeof field[key] === 'boolean')
    .map(key => [key, field[key]]));
  if (Number.isFinite(field.sort)) display.sort = field.sort;
  const kinds = cardKinds.cleanCardKinds(field.cardKinds);
  if (kinds.length) display.cardKinds = kinds;
  return display;
}

export function planImportedCustomFields(tasks, dropdownCatalogs, { allowLinkedCatalogs = false, fieldDefinitions, jira = false } = {}) {
  const values = new Map();
  const fieldHints = new Map();
  const unsupported = [];
  (Array.isArray(tasks) ? tasks : []).forEach(task => {
    const fields = task && task.custom_fields;
    if (!fields || typeof fields !== 'object' || Array.isArray(fields)) return;
    const catalogs = task.openProjectChoiceCatalogs || {};
    const names = new Set([...Object.keys(fields), ...Object.keys(catalogs)]);
    for (const rawName of names) {
      const rawValue = fields[rawName];
      const catalog = catalogs[rawName];
      const hasCatalog = Array.isArray(catalog?.choices) && catalog.choices.length > 0;
      const name = importedCustomFieldName(rawName);
      const value = customFieldValue(rawValue, task.custom_field_types?.[rawName]);
      const hint = task.custom_field_types?.[rawName] || (hasCatalog ? catalog.type : undefined);
      const emptyChoice = isEmptyDropdownValue(hint, rawValue);
      const stringTemplate = hint === 'stringtemplate' && isPortableStringTemplateValue(rawValue);
      if (!name || (value === undefined && !hasCatalog && !emptyChoice && !stringTemplate && !explicitImportScalarType(hint, rawValue))) continue;
      if (!values.has(name)) {
        if (values.size >= MAX_IMPORTED_CUSTOM_FIELDS) {
          if (!unsupported.some(u => u.path === '/custom_fields')) {
            unsupported.push({ path: '/custom_fields', reason: `more than ${MAX_IMPORTED_CUSTOM_FIELDS} custom fields; the rest are not imported` });
          }
          continue;
        }
        values.set(name, []);
      }
      if (value !== undefined) values.get(name).push(value);
      if (!fieldHints.has(name)) fieldHints.set(name, []);
      fieldHints.get(name).push({ hint, rawValue, choiceLinks: task.custom_field_choice_links?.[rawName], catalog: hasCatalog ? catalog.choices : undefined, commentKey: task.openProjectCommentKeys?.[rawName],
        pairName: task.openProjectPairNames?.[rawName],
        emptyChoiceResource: emptyChoice ? task.openProjectChoiceFieldTypes?.[rawName]?.resource : undefined });
    }
  });
  const fields = [...values.entries()].map(([name, list]) => {
    const hints = fieldHints.get(name);
    if (hints.every(({ hint, rawValue }) => hint === 'openProjectDate' && (rawValue === null || importedDate(rawValue)))) {
      return { name, type: 'date', settings: { openProjectDateOnly: true } };
    }
    if (hints.every(({ hint, rawValue }) => hint === 'openProjectDerivedDate' && (rawValue === null || importedDate(rawValue)))) {
      return { name, type: 'date', settings: { openProjectDerivedDate: true } };
    }
    if (hints.every(({ hint, rawValue }) => hint === 'jiraDateOnly' && (rawValue === null || importedDate(rawValue)))) {
      return { name, type: 'date', settings: { jiraDateOnly: true } };
    }
    const jiraTextKind = hints[0].hint;
    if (JIRA_PORTABLE_FIELD_TYPES.get(jiraTextKind) === 'text' &&
        hints.every(({ hint, rawValue }) => hint === jiraTextKind && (rawValue === null || typeof rawValue === 'string'))) {
      return { name, type: 'text', settings: { [jiraTextKind]: true } };
    }
    if (hints.every(({ hint, rawValue }) => hint === 'jiraDateTime' && (rawValue === null || importedDate(rawValue)))) {
      return { name, type: 'date', settings: { jiraDateTime: true } };
    }
    if (hints.every(({ hint, rawValue }) => hint === 'date' && (rawValue === null || importedDate(rawValue)))) {
      return { name, type: 'date' };
    }
    if (hints.every(({ hint, rawValue }) => hint === 'DateTime' && (rawValue === null || importedDate(rawValue)))) {
      return { name, type: 'date', settings: { openProjectScalarType: 'DateTime' } };
    }
    if (hints.every(({ hint, rawValue }) => hint === 'openProjectFormattable' && (rawValue === null || typeof rawValue === 'string'))) {
      return { name, type: 'text', settings: { openProjectFormattable: true } };
    }
    if (hints.some(({ hint }) => hint === 'openProjectDuration') &&
        hints.every(({ rawValue }) => rawValue === null || typeof rawValue === 'string')) return { name, type: 'text' };
    if (hints.every(({ hint, rawValue }) => hint === 'openProjectLink' && (rawValue === null || typeof rawValue === 'string'))) {
      return { name, type: 'text', settings: { openProjectLink: true } };
    }
    const type = hints[0].hint;
    if (['number', 'currency'].includes(type) && hints.every(({ hint, rawValue }) =>
      hint === type && (rawValue === null || parseFieldValue(rawValue) !== null))) {
      return { name, type: 'number' };
    }
    const scalar = openProjectScalarTypes.get(type);
    if (scalar && hints.every(({ hint, rawValue }) =>
      hint === type && (typeof rawValue === scalar.valueType || rawValue === null))) {
      return { name, type: scalar.fieldType, settings: { openProjectScalarType: type } };
    }
    const dropdownType = JIRA_PORTABLE_FIELD_TYPES.get(type) || type;
    if (['dropdown', 'dropdownMultiSelect'].includes(dropdownType) && hints.every(({ hint, rawValue }) =>
      hint === type && (rawValue == null || (dropdownType === 'dropdown' ? typeof rawValue === 'string' :
        Array.isArray(rawValue) && rawValue.every(value => typeof value === 'string'))))) {
      const choices = new Map();
      for (const { rawValue, choiceLinks } of hints) {
        for (const choice of importedDropdownChoices(rawValue, choiceLinks)) {
          const key = dropdownChoiceKey(choice);
          const previous = choices.get(key);
          choices.set(key, { ...choice, weight: choice.weight === undefined ? previous?.weight : choice.weight, parent: choice.parent ?? previous?.parent,
            label: choice.label ?? previous?.label, short: choice.short ?? previous?.short });
        }
      }
      const knownHrefs = new Set([...choices.values()].map(choice => choice.href).filter(Boolean));
      const catalogs = new Set(hints.map(({ catalog }) => catalog).filter(Boolean));
      for (const catalog of catalogs) {
        for (const entry of catalog) {
          const [choice] = importedDropdownChoices(entry?.title, [entry]);
          if (choice?.href && !knownHrefs.has(choice.href)) {
            knownHrefs.add(choice.href);
            choices.set(dropdownChoiceKey(choice), choice);
          }
        }
      }
      const emptyChoiceResource = hints[0].emptyChoiceResource;
      const preserveResource = !choices.size && ['principals', 'versions', 'custom_field_items', 'custom_options'].includes(emptyChoiceResource) &&
        hints.every(hint => hint.emptyChoiceResource === emptyChoiceResource);
      return { name, type: dropdownType,
        settings: { ...(type !== dropdownType ? { [type]: true } : {}), ...(preserveResource ? { openProjectEmptyChoiceResource: emptyChoiceResource } : {}),
        dropdownItems: [...choices.values()].map(({ title, href, weight, parent, label, short }, index) => ({
        _id: String(index + 1), name: title, ...(href ? { openProjectHref: href } : {}),
        ...(weight === null ? { openProjectUnweighted: true } : weight !== undefined ? { openProjectWeight: weight } : {}),
        ...(parent ? { openProjectParentHref: parent } : {}),
        ...(label ? { openProjectLabel: label } : {}), ...(short ? { openProjectShort: short } : {}),
      })) } };
    }
    if (type === 'stringtemplate') return { name, type: 'text' };
    return { name, type: list.every(v => typeof v === 'number') ? 'number'
      : list.every(v => typeof v === 'boolean') ? 'checkbox' : 'text' };
  });
  for (const field of fields) {
    const keys = new Set(fieldHints.get(field.name).map(({ commentKey }) => commentKey).filter(Boolean));
    const [key] = keys;
    if (keys.size === 1 && typeof key === 'string' && /^custom(?:Field|Comment)[1-9]\d{0,15}$/.test(key)) {
      field.settings = { ...field.settings, openProjectCommentKey: key };
      const names = new Set(fieldHints.get(field.name).map(hint => hint.pairName).filter(Boolean));
      const [name] = names;
      if (names.size === 1 && typeof name === 'string' && name === importedCustomFieldName(name)) {
        field.settings.openProjectPairName = name;
      }
    }
  }
  const plan = applyDropdownCatalogs({ fields, unsupported }, dropdownCatalogs, allowLinkedCatalogs);
  const definitions = new Map(plan.fields.map(field => [field.name, field]));
  for (const entry of Array.isArray(fieldDefinitions) ? fieldDefinitions : []) {
    const name = importedCustomFieldName(entry?.name);
    if (!name || !PORTABLE_CUSTOM_FIELD_TYPES.includes(entry.type)) continue;
    const currencyCode = entry.type === 'currency' ? portableCurrencyCode(entry.currencyCode) : undefined;
    if (entry.type === 'currency' && !currencyCode) continue;
    let field = definitions.get(name);
    if (!field && plan.fields.length < MAX_IMPORTED_CUSTOM_FIELDS) {
      field = { name, type: entry.type,
        ...(['dropdown', 'dropdownMultiSelect'].includes(entry.type) ? { settings: { dropdownItems: [] } } : {}) };
      plan.fields.push(field);
      definitions.set(name, field);
    }
    if (currencyCode && field && ['number', 'currency'].includes(field.type)) {
      field.type = 'currency';
      field.settings = { currencyCode };
    }
    if (entry.type === 'stringtemplate' && field &&
        (field.type === 'stringtemplate' || field.type === 'text' && fieldHints.get(name)?.every(({ hint, rawValue }) =>
          hint === 'stringtemplate' && isPortableStringTemplateValue(rawValue)))) {
      field.type = 'stringtemplate';
      field.settings = portableStringTemplateSettings(entry);
    }
    if (!field || field.type !== entry.type) continue;
    // Never reinterpret linked OpenProject resources as title-only Jira choices.
    const choice = allowLinkedCatalogs && jiraChoiceSchema(entry.jiraFieldType, field.type);
    const resource = field.settings?.openProjectEmptyChoiceResource;
    const portableChoice = choice && !field.settings?.dropdownItems?.some(item => item.openProjectHref) &&
      (!resource || OPENPROJECT_CHOICE_TYPES_BY_RESOURCE[resource] === choice);
    if ((jira || portableChoice) && validJiraSourceFieldName(entry.jiraSourceFieldName)) {
      field.settings = { ...field.settings, jiraSourceFieldName: entry.jiraSourceFieldName };
    }
    const jiraFieldType = entry.jiraFieldType;
    if ((jira || portableChoice) && JIRA_PORTABLE_FIELD_TYPES.get(jiraFieldType) === field.type && !jiraPortableFieldType(field)) {
      field.settings = { ...field.settings, [jiraFieldType]: true };
    }
    const display = portableCustomFieldDisplay(entry);
    if (Object.keys(display).length) field.display = display;
  }
  return plan;
}

function applyDropdownCatalogs(plan, catalogs, allowLinkedCatalogs) {
  if (!Array.isArray(catalogs)) return plan;
  const fields = new Map(plan.fields.map(field => [field.name, field]));
  for (const entry of catalogs) {
    if (!['dropdown', 'dropdownMultiSelect'].includes(entry?.type) || !Array.isArray(entry.options)) continue;
    const name = importedCustomFieldName(entry.name);
    const field = fields.get(name);
    if (!name || (field && field.type !== entry.type) || (!field && fields.size >= MAX_IMPORTED_CUSTOM_FIELDS)) continue;
    const items = new Map();
    for (const option of entry.options) {
      if (typeof option === 'string') {
        if (option.trim()) items.set(dropdownChoiceKey({ title: option }), { name: option });
        continue;
      }
      if (!allowLinkedCatalogs) continue;
      const [choice] = importedDropdownChoices(option?.title, [option]);
      if (!choice?.href || isOpenProjectPrincipalPath(choice.href)) continue;
      const { title, href, weight, parent, label, short } = choice;
      items.set(dropdownChoiceKey(choice), { name: title, openProjectHref: href,
        ...(weight === null ? { openProjectUnweighted: true } : weight !== undefined ? { openProjectWeight: weight } : {}),
        ...(parent ? { openProjectParentHref: parent } : {}),
        ...(label ? { openProjectLabel: label } : {}), ...(short ? { openProjectShort: short } : {}),
      });
    }
    if (!items.size) continue;
    for (const item of field?.settings?.dropdownItems || []) {
      const key = dropdownChoiceKey({ title: item.name, href: item.openProjectHref });
      items.set(key, { ...items.get(key), ...item });
    }
    fields.set(name, { name, type: entry.type, settings: {
      ...field?.settings,
      dropdownItems: [...items.values()].map((item, index) => ({ ...item, _id: String(index + 1) })),
    } });
  }
  return { ...plan, fields: [...fields.values()] };
}

function importedDropdownChoices(rawValue, links) {
  const values = Array.isArray(rawValue) ? rawValue : [rawValue];
  return values.map((title, index) => {
    const link = Array.isArray(links) ? links[index] : undefined;
    const href = link?.title === title ? openProjectChoicePath(link?.href) : undefined;
    return { title, href, weight: href?.startsWith('/api/v3/custom_field_items/') && link?.weight === null
      ? null : openProjectChoiceWeight(href, link?.weight), parent: openProjectChoiceParent(href, link?.parent),
      label: openProjectChoiceText(href, link?.label), short: openProjectChoiceText(href, link?.short) };
  }).filter(({ title }) => typeof title === 'string' && title);
}

function dropdownChoiceKey({ title, href }) {
  return JSON.stringify([title, href]);
}

// The [{ name, value }] a card stores for its task, given the planned fields.
export function importedCustomFieldValues(task, fields) {
  const source = task && task.custom_fields;
  if (!source || typeof source !== 'object' || Array.isArray(source)) return [];
  const byName = new Map(fields.map(field => [field.name, field]));
  const out = [];
  for (const [rawName, rawValue] of Object.entries(source)) {
    const field = byName.get(importedCustomFieldName(rawName));
    let value = customFieldValue(rawValue, task.custom_field_types?.[rawName]);
    if (!field) continue;
    const hint = task.custom_field_types?.[rawName];
    if (explicitImportScalarType(hint, rawValue) === field.type || (isEmptyDropdownValue(hint, rawValue) &&
      (hint === field.type || hint === jiraPortableFieldType(field)))) {
      out.push({ name: field.name, value: rawValue });
      continue;
    }
    if (field.type === 'stringtemplate') {
      if (hint === 'stringtemplate' && isPortableStringTemplateValue(rawValue)) {
        out.push({ name: field.name, value: rawValue });
      }
      continue;
    }
    if (field.type === 'currency' || field.type === 'number') {
      value = parseFieldValue(rawValue);
      if (value === null) continue;
    }
    if (value === undefined) continue;
    if (field.type === 'text') value = String(value);
    if (field.type === 'date') value = importedDate(rawValue);
    if (field.type === 'dropdown' || field.type === 'dropdownMultiSelect') {
      const items = new Map(field.settings.dropdownItems.map(item =>
        [dropdownChoiceKey({ title: item.name, href: item.openProjectHref }), item._id]));
      const ids = importedDropdownChoices(rawValue, task.custom_field_choice_links?.[rawName])
        .map(choice => items.get(dropdownChoiceKey(choice)))
        .filter(Boolean);
      value = field.type === 'dropdown' ? ids[0] : Array.isArray(rawValue) ? [...new Set(ids)] : undefined;
    }
    if (value === undefined) continue;
    out.push({ name: field.name, value });
  }
  return out;
}

// Parent and dependency links between tasks, as task indexes.
export function planImportedLinks(tasks) {
  const list = Array.isArray(tasks) ? tasks : [];
  const byRef = new Map();
  const unsupported = [];
  list.forEach((task, index) => {
    const ref = task && task.ref;
    if (ref === undefined || ref === null || ref === '') return;
    if (byRef.has(String(ref))) {
      unsupported.push({ path: `/tasks/${index}/ref`, reason: 'duplicate source id; links resolve to the first item' });
      return;
    }
    byRef.set(String(ref), index);
  });
  const parents = [];
  const dependencies = [];
  list.forEach((task, index) => {
    if (!task) return;
    if (task.parent_ref !== undefined && task.parent_ref !== null && task.parent_ref !== '') {
      const parent = byRef.get(String(task.parent_ref));
      if (parent === undefined) {
        unsupported.push({ path: `/tasks/${index}/parent_ref`, reason: 'parent is not part of this import' });
      } else if (parent === index || createsCycle(list, byRef, index, parent)) {
        unsupported.push({ path: `/tasks/${index}/parent_ref`, reason: 'parent link would form a cycle' });
      } else {
        parents.push({ index, parent });
      }
    }
    const deps = [];
    (Array.isArray(task.dependencies) ? task.dependencies : []).forEach(dep => {
      const target = dep && byRef.get(String(dep.ref));
      if (target === undefined) {
        unsupported.push({ path: `/tasks/${index}/dependencies`, reason: 'linked item is not part of this import' });
        return;
      }
      if (target === index || deps.some(d => d.target === target)) return;
      deps.push({ target, type: DEPENDENCY_TYPES.includes(dep.type) ? dep.type : 'related-to' });
    });
    if (deps.length) dependencies.push({ index, deps });
  });
  return { parents, dependencies, unsupported };
}

function createsCycle(list, byRef, index, parent) {
  const seen = new Set([index]);
  let current = parent;
  while (current !== undefined) {
    if (seen.has(current)) return true;
    seen.add(current);
    const ref = list[current] && list[current].parent_ref;
    current = ref === undefined || ref === null || ref === '' ? undefined : byRef.get(String(ref));
  }
  return false;
}
