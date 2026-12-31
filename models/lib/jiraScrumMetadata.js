'use strict';

const { normalizeScrumMetadata, cardReleaseIds } = require('./scrum');
const categories = new Map([['new', 'todo'], ['indeterminate', 'doing'], ['done', 'done']]);
const validJiraStatusCategory = value => categories.has(value);
const jiraCategories = new Map([...categories].map(([key, value]) => [value, key]));

function jiraScrumMetadata(fields = {}) {
  const card = {};
  if (fields.issuetype?.name !== undefined && fields.issuetype.name !== null) {
    Object.assign(card, normalizeScrumMetadata('card', { issueType: fields.issuetype.name }));
  }
  const category = categories.get(fields.status?.statusCategory?.key);
  return { card, list: category ? { category } : {} };
}

// Jira statuses are grouped into lists by name by the existing importer.
// Check the whole file before writes so two categories cannot silently merge.
function jiraImportListName(issue, portable) {
  const title = portable && issue?.wekanListName;
  return typeof title === 'string' && title.trim() ? title : issue?.fields?.status?.name || 'Imported';
}

function jiraScrumListCategories(issues, portable = false, listCategories) {
  const result = new Map();
  const mixed = new Set();
  for (const issue of issues) {
    const fields = issue.fields || {};
    const { list } = jiraScrumMetadata(fields);
    if (!list.category) continue;
    const name = jiraImportListName(issue, portable);
    if (mixed.has(name)) continue;
    if (result.has(name) && result.get(name) !== list.category) {
      if (!portable) throw new Error('Jira statuses with the same name have conflicting Scrum categories');
      // A WeKan list can contain issues from several Jira status categories.
      result.delete(name);
      mixed.add(name);
      continue;
    }
    result.set(name, list.category);
  }
  if (portable && Array.isArray(listCategories)) {
    for (const entry of listCategories) {
      if (typeof entry?.title !== 'string' || !entry.title.trim()) continue;
      if (entry.category === null) result.delete(entry.title);
      else if (jiraCategories.has(entry.category)) result.set(entry.title, entry.category);
    }
  }
  return result;
}

// Search results arrive in issue order. Keep the order within each
// category and preserve explicit list positions in WeKan round trips.
function jiraListOrder(names, listCategories, portable) {
  const order = [...names];
  if (portable) return order;
  const rank = new Map([['todo', 0], ['doing', 1], ['done', 2]]);
  const position = name => rank.get(listCategories.get(name)) ?? 3;
  return order.sort((a, b) => position(a) - position(b));
}

// A release as the Jira fix version the importer reads back
// (models/lib/jiraScrumPlanning.js): its Jira id when it came from Jira, its
// WeKan id otherwise; released or not; its planned end as the release date.
function jiraFixVersion(release) {
  const jiraId = release.provenance?.system === 'jira' && release.provenance.recordId;
  const start = release.plannedStart && new Date(release.plannedStart);
  const end = release.plannedEnd || release.releasedAt;
  const date = end && Number.isFinite(new Date(end).getTime()) ? new Date(end).toISOString().slice(0, 10) : null;
  const local = !jiraId && {
    recordId: release.provenance?.system === 'wekan' && release.provenance.recordId
      ? release.provenance.recordId : String(release._id),
    state: release.state,
    ...Object.fromEntries(['plannedStart', 'plannedEnd', 'releasedAt'].flatMap(field => {
      const value = release[field] && new Date(release[field]);
      return value && Number.isFinite(value.getTime()) ? [[field, value.toISOString()]] : [];
    })),
  };
  return { id: jiraId ? String(jiraId) : `wekan-${release._id}`, name: release.name, released: release.state === 'released',
    ...(local ? { wekanRelease: local } : {}),
    ...(jiraId && typeof release.provenance.jiraArchived === 'boolean' ? { archived: release.provenance.jiraArchived } : {}),
    ...(start && Number.isFinite(start.getTime()) ? { startDate: start.toISOString().slice(0, 10) } : {}),
    ...(date ? { releaseDate: date } : {}), ...(release.notes ? { description: release.notes } : {}) };
}

// `releases` is a Map of the board's releases by id: each of the card's
// releases on that board is one fix version, in the card's order. A release
// that is not the board's, or no longer exists, is left out.
function jiraScrumMetadataExport(card, list, wanted = null, releases = null) {
  if (wanted && !wanted.has('scrum')) return {};
  const issueType = card.scrum?.issueType;
  const category = jiraCategories.get(list?.scrum?.category);
  const fixVersions = releases ? cardReleaseIds(card.scrum).map(id => releases.get(id))
    .filter(release => release && release.boardId === card.boardId && typeof release.name === 'string' && release.name.trim())
    .map(jiraFixVersion) : [];
  return {
    ...(typeof issueType === 'string' && issueType ? { issuetype: { name: issueType } } : {}),
    ...(category ? { statusCategory: { key: category } } : {}),
    ...(fixVersions.length ? { fixVersions } : {}),
  };
}

module.exports = { jiraListOrder, jiraImportListName, validJiraStatusCategory, jiraScrumMetadata, jiraScrumListCategories, jiraScrumMetadataExport, jiraFixVersion };
