'use strict';

import { adfPlainText } from './externalParsers.js';
import { importedCustomFieldName } from './importedTaskPlan.js';
import { isCalendarDate } from './listSyncIssueDueDates.js';
import { jiraWikiBaseUrl, jiraTextToMarkdown } from './jiraWikiMarkup.js';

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
//   worklogs      fields.worklog.worklogs: { seconds, day, author, authorName,
//                 note } - time entries of the card (JiraCreator)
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

import { JIRA_VOTES_FIELD, JIRA_WATCH_COUNT_FIELD, JIRA_COUNT_FIELDS, validJiraCount } from './jiraVotes.js';
export { JIRA_VOTES_FIELD };
import { JIRA_ENVIRONMENT_FIELD } from './jiraEnvironment.js';
import { JIRA_ESTIMATE_FIELDS } from './jiraTimeTracking.js';
export { JIRA_ENVIRONMENT_FIELD };
import { validJiraStatusCategory } from './jiraScrumMetadata.js';
import { JIRA_CREATOR_FIELD, JIRA_SYNC_PEOPLE_FIELDS, JIRA_RESOLUTION_FIELD, JIRA_STATUS_FIELD, JIRA_STATUS_CATEGORY_FIELD, validJiraResolution, JIRA_SYNC_TIMESTAMPS, validJiraResolutionTimestamp } from './jiraSyncTextFields.js';
export const JIRA_AFFECTED_VERSION_PREFIX = 'affects:';
export const reservedJiraCustomFieldNames = new Set([
  ...JIRA_ESTIMATE_FIELDS.map(field => field.name),
  ...Object.values(JIRA_SYNC_TIMESTAMPS).map(field => field.name),
  JIRA_ENVIRONMENT_FIELD, JIRA_WATCH_COUNT_FIELD, JIRA_VOTES_FIELD,
  JIRA_STATUS_FIELD, JIRA_STATUS_CATEGORY_FIELD, JIRA_RESOLUTION_FIELD, JIRA_CREATOR_FIELD,
]);

const jiraFieldPlugin = 'com.atlassian.jira.plugin.system.customfieldtypes:';
export const JIRA_PORTABLE_CUSTOM_FIELD_SCHEMAS = {
  date: { type: 'date', custom: jiraFieldPlugin + 'datepicker' },
  jiraDateTime: { type: 'datetime', custom: jiraFieldPlugin + 'datetime' },
  dropdown: { type: 'option', custom: jiraFieldPlugin + 'select' },
  dropdownMultiSelect: { type: 'array', items: 'option', custom: jiraFieldPlugin + 'multiselect' },
};

export function jiraIssueExtras(issue, { names = {}, schema = {}, importedKeys = new Set(), skipFields = [], markdown = false, includePeopleReferences = false } = {}) {
  const textOptions = { markdown, baseUrl: jiraWikiBaseUrl(issue) };
  const text = value => jiraTextToMarkdown(value, adfPlainText, textOptions);
  const fields = (issue && issue.fields) || {};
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

  const parentKey = fields.parent && fields.parent.key;
  if (parentKey && !importedKeys.has(parentKey)) {
    unsupported.push({ path: `${at}/parent`, reason: `parent ${parentKey} is not part of this import` });
  }
  const subtasks = (Array.isArray(fields.subtasks) ? fields.subtasks : [])
    .filter(sub => sub && !(sub.key && importedKeys.has(sub.key)))
    .map(sub => {
      const f = sub.fields || {};
      const title = [sub.key ? `[${sub.key}]` : null, f.summary].filter(Boolean).join(' ');
      const category = f.status && f.status.statusCategory && f.status.statusCategory.key;
      return { title, done: category === 'done' };
    })
    .filter(sub => sub.title);

  const custom = {};
  const customTypes = {};
  const peopleNames = new Set([JIRA_CREATOR_FIELD, ...Object.values(JIRA_SYNC_PEOPLE_FIELDS).map(field => field.name)]);
  // The source count remains useful when Jira hides voter identities.
  if (fields.votes && Number.isSafeInteger(fields.votes.votes) && fields.votes.votes > 0) custom[JIRA_VOTES_FIELD] = fields.votes.votes;
  const watchCount = JIRA_COUNT_FIELDS.jiraWatchCount.read(fields);
  if (validJiraCount(watchCount)) custom[JIRA_WATCH_COUNT_FIELD] = watchCount;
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
    const sourceValue = fields[key];
    const metadata = schema?.[key];
    const multiline = metadata?.type === 'string' &&
      metadata.custom === 'com.atlassian.jira.plugin.system.customfieldtypes:textarea';
    const typed = Object.entries(JIRA_PORTABLE_CUSTOM_FIELD_SCHEMAS).find(([, spec]) =>
      metadata?.type === spec.type && metadata.custom === spec.custom && (!spec.items || metadata.items === spec.items))?.[0];
    let value = multiline && typeof sourceValue === 'string'
      ? text(sourceValue) : jiraName(sourceValue, text);
    if (sourceValue?.value != null && sourceValue.child) {
      const child = jiraName(sourceValue.child, text);
      if (typeof value === 'string' && typeof child === 'string') value = [value, child];
    }
    if (typed === 'dropdownMultiSelect' && Array.isArray(sourceValue) && !sourceValue.length) value = [];
    if (typed === 'dropdown' && sourceValue === '') value = '';
    if (typed && sourceValue != null) {
      const valid = typed === 'date' ? isCalendarDate(sourceValue)
        : typed === 'jiraDateTime' ? validJiraResolutionTimestamp(sourceValue)
        : typed === 'dropdown' ? typeof value === 'string'
        : Array.isArray(sourceValue) && Array.isArray(value) && value.length === sourceValue.length &&
          value.every(option => typeof option === 'string' && option.trim());
      if (!valid) {
        unsupported.push({ path: `${at}/fields/${key}`, reason: 'Value does not match the Jira custom field schema.' });
        return;
      }
    }
    if (value === undefined || (value === '' && typed !== 'dropdown')) return;
    const name = displayName(key);
    if (!includePeopleReferences && peopleNames.has(name)) return;
    const useSourceId = nameCounts.get(importedCustomFieldName(name)) > 1 || (name !== key && customFieldKeys.has(name)) ||
      reservedJiraCustomFieldNames.has(name);
    const localName = useSourceId ? key : name;
    custom[localName] = value;
    if (typed) customTypes[localName] = typed === 'date' ? 'jiraDateOnly' : typed;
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
  (Array.isArray(fields.attachment) ? fields.attachment : []).forEach((file, i) => {
    if (file && typeof file.content === 'string' && /^https?:\/\//i.test(file.content)) {
      attachments.push({ name: String(file.filename || 'attachment'), url: file.content });
    } else {
      unsupported.push({ path: `${at}/attachment/${i}`, reason: 'an attachment with no download address' });
    }
  });
  return {
    attachments,
    watchers,
    voters,
    worklogs,
    remoteLinks,
    tags,
    comments,
    parentKey: parentKey && importedKeys.has(parentKey) ? parentKey : undefined,
    checklists: subtasks.length ? [{ title: 'Sub-tasks', items: subtasks }] : [],
    custom_fields: custom,
    ...(Object.keys(customTypes).length ? { custom_field_types: customTypes } : {}),
    unsupported,
  };
}

function jiraRemoteLinkRecord(object, relationship) {
  const url = object?.url;
  if (typeof url !== 'string' || !/^https?:\/\//i.test(url) || url.length > 4096 || /[\s\x00-\x1f\x7f<>\\]/u.test(url)) return undefined;
  try {
    const parsed = new URL(url);
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) return undefined;
  } catch {
    return undefined;
  }
  const clean = (value, limit) => typeof value === 'string'
    ? value.replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, limit) : '';
  const summary = clean(object.summary, 1000);
  const relation = clean(relationship, 255);
  return { url, title: clean(object.title, 255) || url,
    ...(summary ? { summary } : {}), ...(relation ? { relationship: relation } : {}) };
}

export function jiraRemoteLinkRecords(records) {
  return Array.isArray(records) ? records.flatMap(record => {
    const link = jiraRemoteLinkRecord(record, record?.relationship);
    return link ? [link] : [];
  }) : [];
}

function jiraLinksFooter(remoteLinks) {
  const links = remoteLinks.map(({ title, url }) => {
    const label = title.replace(/[\[\]\\]/g, ' ').trim() || 'Link';
    const target = /[()]/.test(url) ? '<' + url + '>' : url;
    return `- [${label}](${target})`;
  }).join('\n');
  return `**Links**\n\n${links}`;
}

export function jiraDescriptionWithoutLinks(description, remoteLinks) {
  if (typeof description !== 'string' || !remoteLinks.length) return description;
  const footer = jiraLinksFooter(remoteLinks);
  if (description === footer) return '';
  const suffix = '\n\n' + footer;
  return description.endsWith(suffix) ? description.slice(0, -suffix.length) : description;
}

export function jiraDescriptionWithLinks(description, remoteLinks) {
  if (!remoteLinks.length) return description;
  return [jiraDescriptionWithoutLinks(description, remoteLinks), jiraLinksFooter(remoteLinks)].filter(Boolean).join('\n\n');
}

// A search response is one page. Enhanced search (/search/jql) ends with
// isLast; the classic one reports startAt/total. Say when pages are missing.
export function jiraPageWarnings(data) {
  if (!data || Array.isArray(data)) return [];
  const warnings = data.jiraProjectDetailsUnavailable === true
    ? [{ path: '/board', reason: 'Jira project details were temporarily unavailable.' }] : [];
  const issues = Array.isArray(data.issues) ? data.issues.length : 0;
  if (data.isLast === false || (typeof data.nextPageToken === 'string' && data.nextPageToken && data.isLast !== true)) {
    return [...warnings, { path: '/nextPageToken', reason: 'more result pages exist; only the pages in this file were imported' }];
  }
  const total = Number(data.total);
  const startAt = Number(data.startAt) || 0;
  if (Number.isFinite(total) && total > startAt + issues) {
    return [...warnings, { path: '/total', reason: `${total - startAt - issues} issue(s) are on other result pages; only this file was imported` }];
  }
  return warnings;
}
