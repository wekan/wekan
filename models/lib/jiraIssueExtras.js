import { jiraTextValue, validJiraSourceFieldName } from './jiraCustomFieldTypes.js';
import { jiraCascadeChoice } from './jiraCascadingSelect.js';
import { importedPortableAttachments } from './portableAttachments.js';
import cardKinds from './cardKinds.js';
import { jiraIssueReferenceKey } from './jiraIssueDependencies.js';
'use strict';

import { adfPlainText } from './externalParsers.js';
import { importedColor, importedCustomFieldName, isPortableStringTemplateValue, planImportedCustomFields } from './importedTaskPlan.js';
import { ALLOWED_COLORS } from '../../config/const.js';
import { RECURRENCES } from './recurrenceMap.js';
import { isCalendarDate } from './listSyncIssueDueDates.js';
import { jiraWikiAttachmentNameKey, jiraWikiBaseUrl, jiraTextIsMarkdown, jiraTextToMarkdown } from './jiraWikiMarkup.js';

import { jiraRemoteLinkRecord } from './jiraRemoteLinks.js';
export { jiraDescriptionWithLinks, jiraDescriptionWithoutLinks, jiraRemoteLinkRecords } from './jiraRemoteLinks.js';

// What a Jira Cloud REST v3 issue carries beyond the fields JiraCreator has
// always mapped (summary, ADF description, status, labels, assignee, reporter,
// dates, time tracking, estimates, issue type and links), decided without a
// database so it can be tested in plain Node.
//
//   tags          priority, components and fix versions, as board labels
//   comments      fields.comment.comments: ADF bodies as plain text, wiki
//                 markup ones (Server, Data Center, API v2) as Markdown
//   parentKey     fields.parent.key, linked when that issue is imported too
//   subtasks      fields.subtasks that are NOT imported: a checklist instead
//   custom_fields customfield_NNNNN values, named from the search response's
//                 `names` map (expand=names) when present
//   attachments   { name, url } to download (JiraCreator)
//   watchers      the watchers' keys: the issue's `watchers` (GET
//                 /issue/<key>/watchers, as OpenProject's Jira Migrator adds
//                 it) or fields.watches.watchers
//   worklogs      fields.worklog.worklogs: { seconds, day, started, author,
//                 authorName, note } - time entries of the card (JiraCreator)
//   remoteLinks   the issue's `remotelinks` (GET /issue/<key>/remotelink):
//                 { title, url }, web addresses only
//   unsupported   an attachment with no address, a parent outside the import,
//                 and worklog entries the export left out

function jiraName(value, formatDocument = adfPlainText) {
  if (value === null || value === undefined) return undefined;
  if (typeof value === 'string') return value || undefined;
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) {
    const parts = value.map(item => jiraName(item, formatDocument)).filter(v => v !== undefined && v !== '');
    return parts.length ? parts : undefined;
  }
  if (typeof value === 'object') {
    if (value.type === 'doc') return formatDocument(value) || undefined;
    const named = value.value ?? value.name ?? value.displayName ?? value.key;
    if (named !== undefined && named !== null && typeof named !== 'object') return named;
    if (value.child) return jiraName(value.child, formatDocument);
  }
  return undefined;
}

import { JIRA_VOTES_FIELD, JIRA_WATCH_COUNT_FIELD, JIRA_COUNT_FIELDS, JIRA_COMPUTED_TIME_FIELDS, readJiraComputedTime, validJiraCount } from './jiraVotes.js';
export { JIRA_VOTES_FIELD };
import { JIRA_ENVIRONMENT_FIELD } from './jiraEnvironment.js';
import { reservedJiraCustomFieldNames } from './systemFieldMappings.js';
export { JIRA_ENVIRONMENT_FIELD };
import { validJiraStatusCategory } from './jiraScrumMetadata.js';
import { JIRA_CREATOR_FIELD, JIRA_SYNC_PEOPLE_FIELDS, JIRA_RESOLUTION_FIELD, JIRA_STATUS_FIELD, JIRA_STATUS_CATEGORY_FIELD, validJiraResolution, JIRA_SYNC_TIMESTAMPS, validJiraResolutionTimestamp } from './jiraSyncTextFields.js';
export const JIRA_AFFECTED_VERSION_PREFIX = 'affects:';
export { reservedJiraCustomFieldNames };

const jiraFieldPlugin = 'com.atlassian.jira.plugin.system.customfieldtypes:';
export function jiraCustomFieldSchemaMatches(metadata, schema) {
  return metadata?.type === schema.type && (!schema.items || metadata.items === schema.items) &&
    metadata.custom === schema.custom;
}

export function validJiraCustomUrl(value) {
  if (typeof value !== 'string' || value.length > 255 || !/^https?:\/\//i.test(value) ||
      /[\s\x00-\x1f\x7f<>"\\]/.test(value)) return false;
  try {
    const url = new URL(value);
    return Boolean(url.hostname && !url.username && !url.password);
  } catch {
    return false;
  }
}

export const JIRA_PORTABLE_CUSTOM_FIELD_SCHEMAS = {
  number: { type: 'number', custom: jiraFieldPlugin + 'float' },
  jiraProject: { type: 'project', custom: jiraFieldPlugin + 'project' },
  jiraVersion: { type: 'version', custom: jiraFieldPlugin + 'version' },
  jiraVersions: { type: 'array', items: 'version', custom: jiraFieldPlugin + 'multiversion' },
  jiraRadio: { type: 'option', custom: jiraFieldPlugin + 'radiobuttons' },
  jiraCheckboxes: { type: 'array', items: 'option', custom: jiraFieldPlugin + 'multicheckboxes' },
  jiraCascade: { type: 'option-with-child', custom: jiraFieldPlugin + 'cascadingselect' },
  jiraLabels: { type: 'array', items: 'string', custom: jiraFieldPlugin + 'labels' },
  jiraSingleLine: { type: 'string', custom: jiraFieldPlugin + 'textfield' },
  jiraRichText: { type: 'string', custom: jiraFieldPlugin + 'textarea' },
  jiraUrl: { type: 'string', custom: jiraFieldPlugin + 'url' },
  date: { type: 'date', custom: jiraFieldPlugin + 'datepicker' },
  jiraDateTime: { type: 'datetime', custom: jiraFieldPlugin + 'datetime' },
  dropdown: { type: 'option', custom: jiraFieldPlugin + 'select' },
  dropdownMultiSelect: { type: 'array', items: 'option', custom: jiraFieldPlugin + 'multiselect' },
  stringtemplate: { type: 'array', items: 'string', custom: 'wekan:stringtemplate' },
};

export function planJiraCustomFields(tasks, data) {
  const portable = jiraTextIsMarkdown(data);
  const plan = planImportedCustomFields(tasks, portable ? data.wekanDropdownCatalogs : undefined, {
    fieldDefinitions: portable ? data.wekanCustomFieldDefinitions : undefined, jira: portable,
  });
  for (const field of plan.fields) {
    // When the source title collided on import, the field's local name is
    // the source ID. Keep the title for destination name matching.
    const sourceName = data?.names?.[field.name];
    if (/^customfield_\d+$/.test(field.name) && typeof sourceName === 'string' && !field.settings?.jiraSourceFieldName) {
      const title = sourceName.trim();
      if (validJiraSourceFieldName(title) && !reservedJiraCustomFieldNames.has(title)) {
        field.settings = { ...field.settings, jiraSourceFieldName: title };
      }
    }
  }
  return plan;
}

export function jiraPortableLabelColors(data) {
  const colors = new Map();
  if (!jiraTextIsMarkdown(data) || !Array.isArray(data.wekanLabelColors)) return colors;
  for (const label of data.wekanLabelColors) {
    const name = typeof label?.name === 'string' ? label.name.trim() : '';
    const color = importedColor(label?.color, ALLOWED_COLORS);
    if (name && color && !colors.has(name)) colors.set(name, color);
  }
  return colors;
}

export function jiraImportTitle(issue, portable) {
  const key = portable && /^WEKAN-[1-9]\d*$/.test(issue.key) ? null : issue.key;
  return [key ? `[${key}]` : null, issue.fields?.summary].filter(Boolean).join(' ') || 'Imported issue';
}

export function jiraPortableSwimlane(title) {
  return typeof title === 'string' && title.trim() ? title : undefined;
}

export function jiraIssueExtras(issue, { names = {}, schema = {}, importedKeys = new Set(), skipFields = [], markdown = false, textMarkdown = false, includePeopleReferences = false, includeDates = true, resolveReference = jiraIssueReferenceKey } = {}) {
  const textOptions = { markdown: markdown || textMarkdown, baseUrl: jiraWikiBaseUrl(issue) };
  const text = value => jiraTextToMarkdown(value, adfPlainText, textOptions);
  const fields = (issue && issue.fields) || {};
  const color = markdown ? importedColor(issue?.wekanCardColor, ALLOWED_COLORS) : undefined;
  const portableDates = markdown && includeDates ? issue?.wekanCardDates : undefined;
  const cardDates = Object.fromEntries(['startAt', 'receivedAt', 'endAt', 'reminderAt']
    .filter(field => validJiraResolutionTimestamp(portableDates?.[field]))
    .map(field => [field, portableDates[field]]));
  const recurrence = RECURRENCES.includes(portableDates?.recurrence) ? portableDates.recurrence : undefined;
  const at = `/issues/${issue && issue.key ? issue.key : '?'}`;
  const tags = [];
  const priority = fields.priority && jiraName(fields.priority);
  if (priority) tags.push(`priority:${priority}`);
  for (const component of Array.isArray(fields.components) ? fields.components : []) {
    const name = jiraName(component);
    if (name) tags.push(String(name), `component:${name}`);
  }
  (Array.isArray(fields.fixVersions) ? fields.fixVersions : []).forEach(v => { const n = jiraName(v); if (n) tags.push(`version:${n}`); });
  // Affected versions, as OpenProject's "observed in" versions.
  (Array.isArray(fields.versions) ? fields.versions : []).forEach(v => { const n = jiraName(v); if (n) tags.push(`${JIRA_AFFECTED_VERSION_PREFIX}${n}`); });

  const comments = ((fields.comment && Array.isArray(fields.comment.comments)) ? fields.comment.comments : [])
    .filter(Boolean)
    .map(c => ({
      text: text(c.body),
      author: c.author && (c.author.accountId || c.author.name || c.author.emailAddress),
      authorName: c.author && (c.author.displayName || c.author.name),
      date: c.created,
      ...(markdown && typeof (c.wekanCommentId ?? c.id) === 'string' ? { ref: c.wekanCommentId ?? c.id } : {}),
      ...(markdown && typeof c.wekanParentId === 'string' ? { reply_to: c.wekanParentId } : {}),
      ...(markdown && includePeopleReferences && Array.isArray(c.wekanReactions) ? { reactions: c.wekanReactions } : {}),
    }));

  const unsupported = [];

  const userKey = user => user && (user.accountId || user.name || user.emailAddress);
  const watcherList = Array.isArray(issue && issue.watchers) ? issue.watchers
    : (Array.isArray(issue && issue.watchers && issue.watchers.watchers) ? issue.watchers.watchers
      : (fields.watches && Array.isArray(fields.watches.watchers) ? fields.watches.watchers : []));
  const watchers = [...new Set(watcherList.map(userKey).filter(Boolean))];
  const voters = [...new Set((Array.isArray(fields.votes?.voters) ? fields.votes.voters : [])
    .map(userKey).filter(key => typeof key === 'string' && key))];

  const worklog = fields.worklog && typeof fields.worklog === 'object' ? fields.worklog : null;
  const worklogs = (worklog && Array.isArray(worklog.worklogs) ? worklog.worklogs : [])
    .filter(w => w && Number.isSafeInteger(w.timeSpentSeconds) && w.timeSpentSeconds > 0)
    .map(w => {
      const started = typeof w.started === 'string' ? w.started.slice(0, 10) : '';
      return {
        seconds: w.timeSpentSeconds,
        day: /^\d{4}-\d\d-\d\d$/.test(started) ? started : null,
        ...(validJiraResolutionTimestamp(w.started) ? { started: w.started } : {}),
        author: userKey(w.author),
        authorName: w.author && (w.author.displayName || w.author.name),
        note: text(w.comment).slice(0, 500),
      };
    });
  const worklogTotal = worklog && Number(worklog.total);
  if (Number.isFinite(worklogTotal) && worklogTotal > worklogs.length) {
    unsupported.push({ path: `${at}/worklog`, reason: `${worklogTotal - worklogs.length} worklog entries are not in the export; the issue's total time spent is kept` });
  }

  const linkList = Array.isArray(issue && issue.remotelinks) ? issue.remotelinks
    : (Array.isArray(issue && issue.remoteLinks) ? issue.remoteLinks : []);
  const remoteLinks = linkList.flatMap((link, index) => {
    const record = jiraRemoteLinkRecord(link?.object, link?.relationship);
    if (record) return [record];
    unsupported.push({ path: `${at}/remotelinks/${index}`, reason: 'Invalid Jira web link.' });
    return [];
  });

  const parentKey = resolveReference(fields.parent);
  if (parentKey && !importedKeys.has(parentKey)) {
    unsupported.push({ path: `${at}/parent`, reason: `parent ${parentKey} is not part of this import` });
  }
  const subtasks = (Array.isArray(fields.subtasks) ? fields.subtasks : [])
    .filter(sub => sub && !importedKeys.has(resolveReference(sub)))
    .map(sub => {
      const f = sub.fields || {};
      const title = [sub.key ? `[${sub.key}]` : null, f.summary].filter(Boolean).join(' ');
      const category = f.status && f.status.statusCategory && f.status.statusCategory.key;
      return { title, done: category === 'done' };
    })
    .filter(sub => sub.title);

  // WeKan JSON also includes Jira-shaped subtasks for readers that do not
  // understand its checklist structure.
  const portableChecklists = markdown && Array.isArray(issue?.wekanChecklists)
    ? issue.wekanChecklists.filter(checklist => typeof checklist?.title === 'string' && Array.isArray(checklist.items))
      .map(checklist => ({
        title: checklist.title,
        items: checklist.items.filter(item => typeof item?.title === 'string' && item.title.trim())
          .map(({ title, done, due, assignee }) => ({
            title, done: done === true,
            ...(includeDates && typeof due === 'string' ? { due } : {}),
            ...(includePeopleReferences && typeof assignee === 'string' && assignee.trim() ? { assignee } : {}),
          })),
      })).filter(checklist => checklist.items.length)
    : [];
  const checklists = portableChecklists.length ? portableChecklists
    : subtasks.length ? [{ title: 'Sub-tasks', items: subtasks }] : [];

  const custom = {};
  const customTypes = {};
  const peopleNames = new Set([JIRA_CREATOR_FIELD, ...Object.values(JIRA_SYNC_PEOPLE_FIELDS).map(field => field.name)]);
  // The source count remains useful when Jira hides voter identities.
  if (fields.votes && Number.isSafeInteger(fields.votes.votes) && fields.votes.votes > 0) custom[JIRA_VOTES_FIELD] = fields.votes.votes;
  const watchCount = JIRA_COUNT_FIELDS.jiraWatchCount.read(fields);
  if (validJiraCount(watchCount)) custom[JIRA_WATCH_COUNT_FIELD] = watchCount;
  for (const spec of Object.values(JIRA_COMPUTED_TIME_FIELDS)) {
    const value = readJiraComputedTime(fields, spec);
    if (validJiraCount(value, spec.max)) custom[spec.name] = value;
  }
  const skip = new Set(skipFields);
  const environment = text(fields.environment);
  const resolution = fields.resolution?.name;
  const status = fields.status?.name;
  const statusCategory = fields.status?.statusCategory?.key;
  const hasStatusCategory = validJiraStatusCategory(statusCategory);
  const timestamps = Object.fromEntries(Object.values(JIRA_SYNC_TIMESTAMPS)
    .filter(({ sourceField }) => validJiraResolutionTimestamp(fields[sourceField]))
    .map(({ name, sourceField }) => [name, fields[sourceField]]));
  const customFieldKeys = new Set([...Object.keys(names), ...Object.keys(fields)]
    .filter(key => /^customfield_\d+$/.test(key) && !skip.has(key)));
  const displayName = key => typeof names[key] === 'string' && names[key].trim() ? names[key].trim() : key;
  const nameCounts = new Map();
  for (const key of customFieldKeys) {
    const name = importedCustomFieldName(displayName(key));
    nameCounts.set(name, (nameCounts.get(name) || 0) + 1);
  }
  Object.keys(fields).filter(key => customFieldKeys.has(key)).forEach(key => {
    const metadata = schema?.[key];
    const typed = Object.entries(JIRA_PORTABLE_CUSTOM_FIELD_SCHEMAS).find(([, spec]) =>
      jiraCustomFieldSchemaMatches(metadata, spec))?.[0];
    const sourceValue = jiraTextValue(typed, fields[key]);
    let value;
    if (sourceValue === null && ['number', 'date', 'jiraDateTime', 'jiraUrl', 'jiraSingleLine'].includes(typed)) {
      value = null;
    } else if (typed === 'jiraSingleLine' && sourceValue === '') {
      value = '';
    } else if (typed === 'jiraRichText') {
      if (sourceValue === null || typeof sourceValue === 'string' || sourceValue?.type === 'doc') {
        value = text(sourceValue);
      }
    } else {
      value = jiraName(sourceValue, text);
    }
    if (typed === 'stringtemplate' && markdown && isPortableStringTemplateValue(sourceValue)) value = sourceValue;
    if (sourceValue?.value != null && sourceValue.child) {
      const child = jiraName(sourceValue.child, text);
      if (typeof value === 'string' && typeof child === 'string') value = [value, child];
    }
    // Only keys present in the issue are visited. Preserve an explicit
    // empty selection without manufacturing clears for omitted fields.
    if (['dropdownMultiSelect', 'jiraCheckboxes'].includes(typed) && (sourceValue === null ||
        (Array.isArray(sourceValue) && !sourceValue.length))) value = [];
    if (typed === 'jiraProject') {
      // Project IDs and keys are site-specific. Resolve the name on the destination.
      value = sourceValue === null ? '' : sourceValue?.name;
      if (sourceValue !== null && (typeof value !== 'string' || !value || value !== value.trim() ||
          /[\x00-\x1f\x7f]/.test(value))) {
        unsupported.push({ path: `${at}/fields/${key}`, reason: 'Invalid Jira project selection.' });
        return;
      }
    }
    if (typed === 'jiraVersion' || typed === 'jiraVersions') {
      const multi = typed === 'jiraVersions';
      const rows = sourceValue === null ? [] : multi ? sourceValue : [sourceValue];
      const versions = Array.isArray(rows) && rows.map(row => row?.name);
      if (!versions || versions.some(name => typeof name !== 'string' || !name.trim() || name !== name.trim()) ||
          new Set(versions).size !== versions.length) {
        unsupported.push({ path: `${at}/fields/${key}`, reason: 'Invalid Jira version selection.' });
        return;
      }
      value = multi ? versions : versions[0] || '';
    }
    if (typed === 'jiraCascade') value = jiraCascadeChoice(sourceValue);
    if (typed === 'jiraLabels') value = sourceValue === null ? [] : sourceValue;
    if (['dropdown', 'jiraRadio'].includes(typed) && (sourceValue === null || sourceValue === '')) value = '';
    if (typed && sourceValue != null) {
      const valid = typed === 'stringtemplate' ? markdown && isPortableStringTemplateValue(sourceValue)
        : typed === 'number' ? Number.isFinite(sourceValue)
        : typed === 'date' ? isCalendarDate(sourceValue)
        : typed === 'jiraDateTime' ? validJiraResolutionTimestamp(sourceValue)
        : typed === 'jiraUrl' ? validJiraCustomUrl(sourceValue)
        : typed === 'jiraSingleLine' ? typeof sourceValue === 'string'
        : ['dropdown', 'jiraRadio', 'jiraProject', 'jiraVersion', 'jiraCascade', 'jiraRichText'].includes(typed) ? typeof value === 'string'
        : typed === 'jiraLabels' ? Array.isArray(sourceValue) && sourceValue.every(label => typeof label === 'string' && label.trim())
        : Array.isArray(sourceValue) && Array.isArray(value) && value.length === sourceValue.length &&
          value.every(option => typeof option === 'string' && option.trim());
      if (!valid) {
        unsupported.push({ path: `${at}/fields/${key}`, reason: 'Value does not match the Jira custom field schema.' });
        return;
      }
    }
    if (value === undefined || (value === '' && !['dropdown', 'jiraRadio', 'jiraProject', 'jiraVersion', 'jiraCascade', 'jiraRichText', 'jiraSingleLine'].includes(typed))) return;
    const name = displayName(key);
    if (!includePeopleReferences && peopleNames.has(name)) return;
    const useSourceId = nameCounts.get(importedCustomFieldName(name)) > 1 || (name !== key && customFieldKeys.has(name)) ||
      reservedJiraCustomFieldNames.has(name);
    const localName = useSourceId ? key : name;
    custom[localName] = value;
    if (typed) customTypes[localName] = typed === 'date' ? 'jiraDateOnly'
      : typed === 'dropdown' ? 'jiraSelect'
      : typed === 'dropdownMultiSelect' ? 'jiraMultiSelect' : typed;
  });

  if (environment.trim()) custom[JIRA_ENVIRONMENT_FIELD] = environment;
  if (validJiraResolution(status)) custom[JIRA_STATUS_FIELD] = status;
  if (hasStatusCategory) custom[JIRA_STATUS_CATEGORY_FIELD] = statusCategory;
  if (validJiraResolution(resolution)) custom[JIRA_RESOLUTION_FIELD] = resolution;
  Object.assign(custom, timestamps);
  if (includePeopleReferences) {
    const creator = fields.creator?.displayName;
    if (validJiraResolution(creator)) custom[JIRA_CREATOR_FIELD] = creator;
    for (const { remote, name, valid } of Object.values(JIRA_SYNC_PEOPLE_FIELDS)) {
      const person = fields[remote];
      // Jira JSON produced by WeKan uses local usernames in these links.
      // Its source references are carried separately as named custom fields.
      if (markdown) {
        if (!valid(custom[name])) delete custom[name];
        continue;
      }
      const id = person?.accountId || person?.name;
      if (valid(id)) custom[name] = id;
      else if (!valid(custom[name])) delete custom[name];
    }
  }

  // Each attachment's `content` is Jira's documented download address
  // (/rest/api/3/attachment/content/<id>); JiraCreator downloads it with the
  // sign-in the import page asks for (models/lib/importAttachmentAuth.js).
  const attachments = [];
  const attachmentRows = Array.isArray(fields.attachment) ? fields.attachment : [];
  const attachmentNames = new Map();
  for (const file of attachmentRows) {
    if (!file) continue;
    const name = String(file.filename || 'attachment');
    const key = jiraWikiAttachmentNameKey(name) ?? name;
    attachmentNames.set(key, (attachmentNames.get(key) || 0) + 1);
  }
  attachmentRows.forEach((file, i) => {
    if (file && typeof file.content === 'string' && /^https?:\/\//i.test(file.content)) {
      const name = String(file.filename || 'attachment');
      const key = jiraWikiAttachmentNameKey(name) ?? name;
      attachments.push({ name, url: file.content, ...(attachmentNames.get(key) > 1 ? { ambiguousName: true } : {}) });
    } else {
      unsupported.push({ path: `${at}/attachment/${i}`, reason: 'an attachment with no download address' });
    }
  });
  return {
    attachments: markdown ? [...attachments, ...importedPortableAttachments(issue.wekanAttachments, at + '/wekanAttachments', unsupported)] : attachments,
    watchers,
    voters,
    worklogs,
    remoteLinks,
    tags,
    comments,
    parentKey: parentKey && importedKeys.has(parentKey) ? parentKey : undefined,
    checklists,
    ...(color ? { color } : {}),
    ...(markdown && cardKinds.cleanCardKind(issue?.wekanCardKind) ? { cardKind: issue.wekanCardKind } : {}),
    ...(markdown && issue?.wekanSplitDone === true ? { splitDone: true } : {}),
    ...(Object.keys(cardDates).length ? { cardDates } : {}),
    ...(markdown && includeDates && typeof issue?.wekanDueComplete === 'boolean'
      ? { dueComplete: issue.wekanDueComplete } : {}),
    ...(recurrence ? { recurrence } : {}),
    ...(markdown && issue?.wekanBlocked === true ? {
      blocked: true,
      ...(typeof issue.wekanBlockedReason === 'string' ? { blocked_reason: issue.wekanBlockedReason } : {}),
    } : {}),
    custom_fields: custom,
    ...(Object.keys(customTypes).length ? { custom_field_types: customTypes } : {}),
    unsupported,
  };
}

// A search response is one page. Enhanced search (/search/jql) ends with
// isLast; the classic one reports startAt/total. Say when pages are missing.
export function jiraPageWarnings(data) {
  if (!data || Array.isArray(data)) return [];
  const warnings = data.jiraProjectDetailsUnavailable === true
    ? [{ path: '/board', reason: 'Jira project details were temporarily unavailable.' }] : [];
  if (data.jiraPostgresExport === true) {
    warnings.push({ path: '/postgresql', reason: 'Jira database imports bypass Jira permissions; project role definitions are reference-only, and most project configuration, role memberships, some custom field types and attachment bytes are not imported.' });
    if (data.jiraPostgresRestrictedIssues || data.jiraPostgresRestrictedComments || data.jiraPostgresRestrictedWorklogs) {
      warnings.push({ path: '/postgresql/security', priority: true, reason: `${data.jiraPostgresRestrictedIssues || 0} issue(s), ${data.jiraPostgresRestrictedComments || 0} comment(s) and ${data.jiraPostgresRestrictedWorklogs || 0} worklog(s) were omitted because their Jira visibility restrictions cannot be enforced in WeKan. For affected issues, time spent includes only imported unrestricted worklogs and the remaining estimate is omitted.` });
    }
  }
  if (data.jiraCsvExport === true) {
    warnings.push({ path: '/csv', reason: 'Jira CSV is not a full backup; timezone-free dates remain as text and missing fields cannot be imported.' });
    if (data.jiraCsvMissingSummary === true) warnings.push({ path: '/csv/summary', reason: 'The Summary column was absent; issue keys are used as card titles.' });
  }
  if (data.jiraHtmlExport === true) {
    warnings.push({ path: '/html', reason: 'Jira HTML is a partial view, not a backup; only visible fields are imported and omitted data cannot be recovered.' });
    if (data.jiraHtmlMissingSummary === true) warnings.push({ path: '/html/summary', reason: 'The Summary column was absent; issue keys are used as card titles.' });
  }
  if (data.jiraRssExport) {
    const page = data.jiraRssPage;
    warnings.push({ path: '/rss', reason: `Jira ${data.jiraRssExport} RSS is a partial view, not a backup; fields and attachment bytes absent from the feed cannot be imported.` });
    if (data.jiraRssExport === 'comments') warnings.push({ path: '/rss/comments', reason: 'Comment feeds create cards from issue titles; they do not merge comments into existing cards.' });
    if (page?.startAt > 0) warnings.push({ path: '/rss/startAt', reason: `${page.startAt} feed item(s) are on earlier result pages; only this file was imported` });
    if (page?.total > page?.startAt + page?.count) warnings.push({ path: '/rss/total', reason: `${page.total - page.startAt - page.count} feed item(s) are on later result pages; only this file was imported` });
  } else if (data.jiraXmlExport === true && !data.jiraHtmlExport) {
    warnings.push({ path: '/xml', reason: 'Jira issue-navigator XML is not a full backup; issue history and other fields absent from the export cannot be imported.' });
  }
  const issues = Array.isArray(data.issues) ? data.issues.length : 0;
  const offset = Number(data.startAt);
  const startAt = Number.isSafeInteger(offset) && offset > 0 ? offset : 0;
  if (startAt) {
    warnings.push({ path: '/startAt', reason: `${startAt} issue(s) are on earlier result pages; only this file was imported` });
  }
  if (data.isLast === false || (typeof data.nextPageToken === 'string' && data.nextPageToken && data.isLast !== true)) {
    warnings.push({ path: '/nextPageToken', reason: 'more result pages exist; only the pages in this file were imported' });
  }
  const total = Number(data.total);
  if (Number.isFinite(total) && total > startAt + issues) {
    warnings.push({ path: '/total', reason: `${total - startAt - issues} issue(s) are on later result pages; only this file was imported` });
  }
  return warnings;
}
