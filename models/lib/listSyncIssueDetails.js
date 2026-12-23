'use strict';
const { OPENPROJECT_LABEL_COLLECTIONS, OPENPROJECT_LABEL_PREFIX } = require('./openProjectVersions');
const { assigneeEmailSnapshots } = require('./notionSyncMembers');

// List sync, "Comments, labels, state and files" (syncSource.issueDetails):
// what a GitHub / GitLab / Gitea / Forgejo sync brings beyond the title and
// description - so a board synced from a repository is that repository's
// issue tracker in Board View / Version Control. Off by default; turned on per
// list in the Sync popup.
//
// The approach is git-bug's (bridge/github, bridge/gitlab) and Gitea's
// migrations (services/migrations/github.go, gitlab.go, gitea_downloader.go):
// list the issues with every state, then their comments - repository-wide in
// one paged call where the API has one (GitHub's and Gitea's
// /issues/comments), per issue where it does not (GitLab's notes) - and key
// everything by the tracker's own id, so a second run changes only what
// changed upstream.
//
// What sync OWNS is what it wrote, and only that is ever changed or removed:
//   labels      the board labels named like the issue's labels (made when
//               missing); a label sync added and the issue no longer has is
//               taken off (card.syncLabelIds), a label added in WeKan is kept
//   state       card.syncIssueState, 'open' or 'closed' - the card stays in its
//               list, the Version Control view reads the state from it
//   comments    one card comment per upstream comment (syncCommentId), its
//               text updated when edited upstream; comments written in WeKan
//               are never touched
//   files       each issue file once (meta.syncUrl), downloaded through the
//               SSRF guard into Admin Panel / Attachments / Default Storage
//
// Pure, no Meteor: tests/listSyncIssueDetails.test.cjs. The server side is
// server/lib/listSyncIssueDetails.js.

const { openProjectActivityDetailLengths } = require('./openProjectDurations');
const { confirmedJiraDeliveries } = require('./jiraCommentDelivery');
const ISSUE_DETAIL_SOURCES = ['github', 'gitlab', 'gitea', 'forgejo'];

// Tags the parsers add that are not the issue's labels.
const NOT_LABELS = /^(assignee|state_reason|type):/i;

// Downloads per run, so one sync of a large repository can not hold the
// server for hours; the rest come on the next run.
const MAX_DOWNLOADS_PER_RUN = 100;

const LABEL_COLORS = ['green', 'yellow', 'orange', 'red', 'purple', 'blue', 'sky', 'lime', 'pink', 'black',
  'silver', 'peachpuff', 'crimson', 'plum', 'darkgreen', 'slateblue', 'magenta', 'gold', 'navy', 'gray',
  'saddlebrown', 'paleturquoise', 'mistyrose', 'indigo'];

/** The issue's own labels, from a parsed task's tags (milestones included). */
function issueLabelNames(task) {
  const seen = new Set();
  return (Array.isArray(task && task.tags) ? task.tags : [])
    .map(t => String(typeof t === 'string' ? t : (t && t.name) || '').trim())
    .filter(name => name && !NOT_LABELS.test(name) && !seen.has(name) && seen.add(name));
}

function jiraIssueLabelNames(task) {
  return task.tags.map(name => name.trim());
}

function selectedIssueLabelNames(task, type, previous = []) {
  if (type === 'jira') {
    const labels = jiraIssueLabelNames(task);
    const derived = task.jiraFieldLabels || {};
    for (const prefix of ['priority:', 'component:', 'version:', 'affects:']) {
      labels.push(...(derived[prefix]?.map(name => prefix + name) ?? previous.filter(name => name.startsWith(prefix))));
    }
    return [...new Set(labels)];
  }
  if (type === 'openproject') {
    const partial = task.partialOpenProjectLabels;
    if (!OPENPROJECT_LABEL_COLLECTIONS.some(({ field }) => Array.isArray(task[field]) || partial?.[field]?.length)) return undefined;
    return OPENPROJECT_LABEL_COLLECTIONS.flatMap(({ field, prefix }) =>
      task[field] || [...new Set([...(partial?.[field] || []), ...previous.filter(name => name.startsWith(prefix))])]);
  }
  if (type === 'mstodo') return task.microsoftTodoLabels;
  if (type === 'planka') return task.plankaLabels;
  if (type === 'zenkit') return task.zenkitLabels;
  if (type === 'youtrackapi') return task.youtrackLabels;
  if (type === 'focalboardapi') return task.focalboardLabels;
  if (type === 'teamworkapi') return task.teamworkLabels;
  if (type === 'redmineapi') return task.redmineTrackerLabels;
  if (['meistertaskapi', 'businessmapapi'].includes(type)) {
    return Array.isArray(task.tags) ? task.tags.map(tag => typeof tag === 'string' ? tag : tag.name) : undefined;
  }
  if (['linearapi', 'notionapi', 'quireapi', 'plannerapi', 'fizzyapi', 'azuredevopsapi'].includes(type)) return Array.isArray(task.tags) ? task.tags : undefined;
  return jiraIssueLabelNames(task);
}

function openProjectLabelAliases(names, boardLabelsByName) {
  const preferred = new Map();
  for (const name of boardLabelsByName.keys()) {
    if (name.startsWith(OPENPROJECT_LABEL_PREFIX) && !preferred.has(name.toLowerCase())) {
      preferred.set(name.toLowerCase(), name);
    }
  }
  const aliases = new Map();
  for (const name of names) {
    if (!name.startsWith(OPENPROJECT_LABEL_PREFIX) || boardLabelsByName.has(name)) continue;
    const key = name.toLowerCase();
    if (!preferred.has(key)) preferred.set(key, name);
    const canonical = preferred.get(key);
    if (name !== canonical) aliases.set(name, canonical);
  }
  return aliases;
}

function boardLabelIdsByName(labels) {
  return new Map((labels || []).filter(label => label?.name).map(label => [label.name, label._id]));
}

/** A stable colour for a label sync has to create, the same every run. */
function labelColor(name) {
  let hash = 0;
  for (const ch of String(name)) hash = ((hash * 31) + ch.codePointAt(0)) >>> 0;
  return LABEL_COLORS[hash % LABEL_COLORS.length];
}

function issueStateOf(task) {
  return task && task.column_name === 'Closed' ? 'closed' : 'open';
}

/** A comment's text as the card shows it: the upstream author leads it. */
function commentText(comment) {
  const body = String((comment && comment.text) || '').trim();
  const author = String((comment && (comment.authorName || comment.author)) || '').trim();
  return author ? `${author}: ${body}` : body;
}

/**
 * The changes for one card.
 *   card            { _id, labelIds, syncLabelIds, syncIssueState }
 *   task            the parsed issue: { tags, column_name, comments, attachments }
 *   labelIdByName   Map name -> board label id (after missing ones were made)
 *   comments        the card's synced comments: [{ _id, syncCommentId, text }]
 *   fileUrls        Set of the urls already attached (meta.syncUrl)
 * Returns { set, insertComments, updateComments, files }.
 */
function planIssueLabels(card, names, labelIdByName, preserveLocalOwnership = false) {
  const set = {};
  const wanted = [...new Set(names.map(name => labelIdByName.get(name)).filter(Boolean))];
  const owned = Array.isArray(card.syncLabelIds) ? card.syncLabelIds : [];
  const current = Array.isArray(card.labelIds) ? card.labelIds : [];
  // Keep every label WeKan added; replace only what sync owns.
  const local = current.filter(id => !owned.includes(id));
  const labelIds = [...new Set([...local, ...wanted])];
  if (labelIds.length !== current.length || labelIds.some(id => !current.includes(id))) set.labelIds = labelIds;
  const nextOwned = preserveLocalOwnership ? wanted.filter(id => !local.includes(id)) : wanted;
  if (nextOwned.length !== owned.length || nextOwned.some(id => !owned.includes(id))) set.syncLabelIds = nextOwned;
  return set;
}

const MIRRORED_COMMENT_IDS = {
  kanboard: /^kanboard:[1-9]\d{0,15}$/,
  basecamp: /^basecamp:[1-9]\d{0,19}$/,
  fizzyapi: /^fizzy:[a-z0-9]{1,64}$/i,
  businessmapapi: /^businessmap:[1-9]\d{0,15}$/,
  meistertaskapi: /^meistertask:[1-9]\d{0,15}$/,
  teams: /^teams:[A-Za-z0-9_-]{1,128}(?::[A-Za-z0-9_-]{1,128})?$/,
  planka: /^planka:[A-Za-z0-9_-]{1,64}$/,
  taiga: /^taiga:[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i,
  jira: /^jira:[1-9]\d*$/,
  redmineapi: /^redmine:[1-9]\d*$/,
  vikunjaapi: /^vikunja:[1-9]\d{0,14}$/,
  openproject: /^[1-9]\d*$/,
};

function planIssueComments(task, comments = [], sourceType) {
  const byId = new Map(comments.filter(c => c && c.syncCommentId).map(c => [String(c.syncCommentId), c]));
  const sentField = { jira: 'jiraSentCommentId', openproject: 'openProjectSentCommentId', planka: 'plankaSentCommentId' }[sourceType];
  const sent = new Set(sentField ? comments.map(comment => comment?.[sentField]).filter(Boolean) : []);
  const confirmedDeliveries = sourceType === 'jira' ? confirmedJiraDeliveries(task.comments, comments) : [];
  confirmedDeliveries.forEach(({ remoteId }) => sent.add(remoteId));
  const insertComments = [];
  const updateComments = [];
  for (const comment of Array.isArray(task.comments) ? task.comments : []) {
    if (!comment || comment.externalId === undefined || comment.externalId === null || sent.has(String(comment.externalId))) continue;
    const text = commentText(comment);
    if (!text) continue;
    const existing = byId.get(String(comment.externalId));
    // A member directory outage must not remove the author already shown on a synced comment.
    if (sourceType === 'meistertaskapi' && existing && comment.authorUnavailable) continue;
    const detailLengths = sourceType === 'openproject' ? openProjectActivityDetailLengths(comment.openProjectActivityDetails) : [];
    const detailsChanged = sourceType === 'openproject' &&
      JSON.stringify(existing?.openProjectActivityDetailLengths || []) !== JSON.stringify(detailLengths);
    const details = detailLengths.length || detailsChanged ? { openProjectActivityDetailLengths: detailLengths } : {};
    const journal = sourceType === 'openproject' ? comment.openProjectJournal : undefined;
    const priorJournal = existing?.openProjectJournal;
    const journalChanged = sourceType === 'openproject' && (
      !!priorJournal !== !!journal || priorJournal?.id !== journal?.id || priorJournal?.author !== journal?.author ||
      (priorJournal?.comment || '') !== (journal?.comment || '') ||
      JSON.stringify(priorJournal?.details || []) !== JSON.stringify(journal?.details || [])
    );
    if (!existing) insertComments.push({ syncCommentId: String(comment.externalId), text, date: comment.date, ...details,
      ...(journal ? { openProjectJournal: journal } : {}) });
    else if (existing.text !== text || detailsChanged || journalChanged) updateComments.push({ _id: existing._id, text, ...details,
      ...(journalChanged ? { openProjectJournal: journal || null } : {}) });
  }

  const owned = MIRRORED_COMMENT_IDS[sourceType];
  let removeComments = [];
  if (owned && Array.isArray(task.comments)) {
    const visibleIds = new Set(task.comments.map(comment => String(comment.externalId)));
    removeComments = comments.filter(comment => owned.test(comment?.syncCommentId) &&
      (!visibleIds.has(comment.syncCommentId) || sent.has(comment.syncCommentId)));
  }
  return { insertComments, updateComments, removeComments, ...(confirmedDeliveries.length ? { confirmedDeliveries } : {}) };
}

function planIssueDetails({ card, task, labelIdByName, comments = [], fileUrls = new Set() }) {
  const set = planIssueLabels(card, issueLabelNames(task), labelIdByName);
  const state = issueStateOf(task);
  if (card.syncIssueState !== state) set.syncIssueState = state;

  const { insertComments, updateComments } = planIssueComments(task, comments);

  const files = (Array.isArray(task.attachments) ? task.attachments : [])
    .filter(f => f && typeof f.url === 'string' && !fileUrls.has(f.url));
  return { set, insertComments, updateComments, files };
}

// --- Fetch helpers --------------------------------------------------------

/**
 * Give each issue its comments, from one repository-wide comment list
 * (GitHub and Gitea: each comment names its issue by `issue_url`).
 */
const repositoryUserId = value => {
  const id = typeof value === 'string' || Number.isSafeInteger(value) ? String(value) : '';
  return /^[1-9]\d{0,19}$/.test(id) ? id : undefined;
};
const repositoryLogin = value => typeof value === 'string' && /^[a-z0-9_][a-z0-9._-]{0,99}$/i.test(value)
  ? value : undefined;

async function repositoryMemberSnapshots(issues, provider, readProfile) {
  const gitlab = provider === 'gitlab';
  const byLogin = provider === 'gitea' || provider === 'forgejo';
  const assignments = [];
  const users = new Map();
  for (const issue of issues) {
    if (!issue || (!gitlab && issue.pull_request)) continue;
    const id = repositoryUserId((gitlab ? issue.iid : issue.number) ?? issue.id);
    if (!id) continue;
    if (gitlab && issue.confidential === true) {
      assignments.push({ id, assignees: [] });
      continue;
    }
    if ((gitlab && issue.confidential !== false) || !Array.isArray(issue.assignees)) continue;
    const assignees = issue.assignees.map(user => {
      const userId = repositoryUserId(user?.id);
      const identity = byLogin ? repositoryLogin(user?.login) : userId;
      if (!userId || !identity) return undefined;
      // Conflicting logins must not choose one profile for both identities.
      if (users.has(userId) && users.get(userId) !== identity) users.set(userId, null);
      else users.set(userId, identity);
      return userId;
    });
    assignments.push({ id, assignees });
  }
  const profiles = new Map();
  const wanted = [...users];
  for (let offset = 0; offset < wanted.length; offset += 6) {
    await Promise.all(wanted.slice(offset, offset + 6).map(async ([id, identity]) => {
      if (!identity) return;
      let profile;
      try {
        profile = await readProfile(identity);
      } catch (error) {
        if (!error?.rateLimited && (error?.status === 403 || error?.status === 404)) return;
        throw error;
      }
      if (repositoryUserId(profile?.id) !== id || profile.bot === true ||
          profile.type === 'Bot' || profile.active === false || profile.prohibit_login === true) return;
      profiles.set(id, { email: gitlab ? profile.public_email : profile.email });
    }));
  }
  return assigneeEmailSnapshots(assignments, 'id', issue => issue.assignees.map(id => profiles.get(id)));
}

function attachRepositoryComments(issues, comments) {
  const byNumber = new Map();
  for (const c of Array.isArray(comments) ? comments : []) {
    const m = c && typeof c.issue_url === 'string' && /\/issues\/(\d+)$/.exec(c.issue_url);
    if (!m) continue;
    if (!byNumber.has(m[1])) byNumber.set(m[1], []);
    byNumber.get(m[1]).push(c);
  }
  return (Array.isArray(issues) ? issues : []).map(issue => (issue && issue.number != null
    ? { ...issue, comments_data: byNumber.get(String(issue.number)) || [] } : issue));
}

/**
 * How long to wait before asking again after an API refused for its rate
 * limit, in ms, or null when the answer was not a rate limit. GitHub answers
 * 403 or 429 with x-ratelimit-remaining: 0 and x-ratelimit-reset (epoch
 * seconds), or Retry-After (seconds) for its secondary limit; GitLab and
 * Gitea answer 429 with Retry-After or RateLimit-Reset.
 */
function rateLimitWait(status, headers, nowMs = Date.now()) {
  if (status !== 403 && status !== 429) return null;
  const get = name => (headers && typeof headers.get === 'function' ? headers.get(name) : headers && headers[name]);
  const retryAfter = get('retry-after');
  if (retryAfter != null && /^\d+$/.test(String(retryAfter).trim())) return Number(retryAfter) * 1000;
  const remaining = get('x-ratelimit-remaining');
  const reset = get('x-ratelimit-reset') || get('ratelimit-reset');
  if ((status === 429 || String(remaining) === '0') && reset != null && /^\d+$/.test(String(reset).trim())) {
    const n = Number(reset);
    // Epoch seconds (GitHub) or seconds from now (the RateLimit-Reset draft).
    const at = n > 1e9 ? n * 1000 : nowMs + n * 1000;
    return Math.max(0, at - nowMs);
  }
  return status === 429 ? 60 * 1000 : null;
}

function taigaAttachmentRevision(file) {
  return JSON.stringify([file.name, file.sha1 || '', file.modified || '']);
}

function planMirroredAttachments(task, files, sourceKey, provider = 'taiga') {
  const sourceKeyField = provider + 'SyncSourceKey';
  const revisionField = provider + 'SyncRevision';
  const attachments = Array.isArray(task?.attachments) ? task.attachments : [];
  const paths = new Set(attachments.map(file => file.path));
  const owned = files.filter(({ meta }) => meta?.[sourceKeyField] === sourceKey ||
    (provider === 'taiga' && !meta?.[sourceKeyField] && meta?.source === 'import' && paths.has(meta.syncUrl)));
  const transfers = attachments.map(file => {
    const prior = owned.filter(old => old.meta.syncUrl === file.path);
    const revision = ['openProject', 'basecamp', 'jira'].includes(provider) ? file.revision : taigaAttachmentRevision(file);
    return { file, prior, revision, current: prior.find(old => old.meta[revisionField] === revision) };
  });
  const retained = new Set(transfers.map(({ current }) => current?._id));
  const removeStale = provider !== 'jira' && Array.isArray(task?.attachments) &&
    (provider !== 'basecamp' || task.basecampAttachmentsComplete === true);
  const changed = transfers.some(transfer => !transfer.current) ||
    (removeStale && owned.some(old => !retained.has(old._id)));
  return { owned, transfers, changed, removeStale, sourceKeyField, revisionField };
}

module.exports = {
  planMirroredAttachments,
  taigaAttachmentRevision,
  ISSUE_DETAIL_SOURCES,
  MAX_DOWNLOADS_PER_RUN,
  issueLabelNames,
  jiraIssueLabelNames,
  selectedIssueLabelNames,
  boardLabelIdsByName,
  openProjectLabelAliases,
  labelColor,
  issueStateOf,
  commentText,
  planIssueDetails,
  planIssueComments,
  MIRRORED_COMMENT_IDS,
  planIssueLabels,
  attachRepositoryComments,
  repositoryMemberSnapshots,
  rateLimitWait,
};
