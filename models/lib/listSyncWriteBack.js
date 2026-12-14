'use strict';
const { sameOpenProjectDuration } = require('./openProjectDurations');
const { openProjectSprintAssignment, openProjectVersionReferenceLinks } = require('./openProjectVersions');

// #2698: List Sync's write-back to GitLab (syncSource.writeBack). Before a
// GitLab list is synced, what members changed on its cards in WeKan goes to
// the issues, so the reconcile that follows finds GitLab already agreeing:
//
//   text      a title or description changed in WeKan while the issue still
//             has the text both sides last agreed on (syncLastSource) -
//             the same "local-only edit" the reconcile keeps. When both
//             changed, nothing is written: that stays a conflict to resolve.
//   close     a card archived in WeKan (after write-back was switched on)
//             whose issue is open closes the issue;
//   reopen    a card WeKan closed that is restored reopens its issue;
//   comments  a comment written in WeKan (after write-back was switched on)
//             becomes a note on the issue, and remembers the note's id
//             (syncCommentId), so the issue's comments sync does not bring
//             it back a second time.
//
// Pure and plain Node: server/lib/listSyncWriteBack.js reads, writes and
// fences; tests/listSyncWriteBack.test.cjs runs this with GitLab's shapes.

const { WRITE_BACK_SOURCES } = require('./apiSyncSources');
const MAX_WRITES_PER_RUN = 100;

// The footer models/lib/externalParsers.js parseGitlab appends to a card's
// description: "Source: <reference> <web_url>".
function gitlabDescriptionFooter(issue) {
  const reference = (issue && issue.references && issue.references.full) || (issue && issue.iid != null ? `#${issue.iid}` : null);
  return [reference ? `Source: ${reference}` : null, (issue && issue.web_url) || null].filter(Boolean).join(' ');
}
// The card description parseGitlab makes of an issue description.
function gitlabCardDescription(issue, description) {
  return [description || '', gitlabDescriptionFooter(issue)].filter(Boolean).join('\n\n').trim();
}
// The issue description a card description stands for: without the footer
// sync added. A member who removed the footer sends the text as it is.
function gitlabIssueDescription(issue, cardDescription) {
  const text = typeof cardDescription === 'string' ? cardDescription : '';
  const footer = gitlabDescriptionFooter(issue);
  if (!footer) return text;
  if (text === footer) return '';
  if (text.endsWith(`\n\n${footer}`)) return text.slice(0, -(footer.length + 2));
  return text;
}

const time = value => {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.getTime();
};

/**
 * What to write to GitLab this run.
 *   issues    GitLab's issues, as fetched now
 *   cards     the list's cards of this source:
 *             { _id, syncExternalId, title, description, archived, archivedAt, syncLastSource, syncClosedByWeKan }
 *   comments  their comments without a syncCommentId: { _id, cardId, text, createdAt }
 *   since     when write-back was switched on; nothing older is written
 * Returns { operations, skipped }: operations in order, at most
 * MAX_WRITES_PER_RUN, each { kind: 'text' | 'close' | 'reopen' | 'comment', cardId, iid, ... }.
 */
function planGitlabWriteBack({ issues, cards, comments = [], since, fields = ['title', 'description'], writeState = true, stateSince = since, restoreSince }) {
  const start = time(since);
  const stateStart = writeState ? time(stateSince) : null;
  const restoreStart = restoreSince === undefined ? null : time(restoreSince);
  const operations = [];
  let skipped = 0;
  const push = operation => { if (operations.length < MAX_WRITES_PER_RUN) operations.push(operation); else skipped += 1; };
  if (start === null) return { operations, skipped };
  const byIid = new Map();
  for (const issue of Array.isArray(issues) ? issues : []) {
    if (issue && Number.isSafeInteger(Number(issue.iid)) && Number(issue.iid) > 0) byIid.set(String(issue.iid), issue);
  }
  const cardById = new Map();
  for (const card of Array.isArray(cards) ? cards : []) {
    if (!card || !card.syncExternalId) continue;
    const issue = byIid.get(String(card.syncExternalId));
    if (!issue) continue;
    cardById.set(card._id, { card, issue });
    const iid = Number(issue.iid);
    const baseline = card.syncLastSource || {};
    if (!card.archived) {
      const set = {};
      const incomingTitle = issue.title || 'Imported issue';
      if (fields.includes('title') && typeof card.title === 'string' && card.title.trim() && Object.hasOwn(baseline, 'title') &&
          card.title !== baseline.title && incomingTitle === baseline.title) set.title = card.title;
      const incomingDescription = gitlabCardDescription(issue, issue.description);
      if (fields.includes('description') && typeof card.description === 'string' && Object.hasOwn(baseline, 'description') &&
          card.description !== baseline.description && incomingDescription === baseline.description) {
        set.description = gitlabIssueDescription(issue, card.description);
      }
      if (Object.keys(set).length) push({ kind: 'text', cardId: card._id, iid, set, card: { title: card.title, description: card.description } });
    }
    if (stateStart === null) continue;
    const archivedAt = time(card.archivedAt);
    if (card.archived === true && issue.state === 'opened' && archivedAt !== null && archivedAt >= stateStart &&
        archivedAt !== time(card.syncArchivedFromSourceAt)) {
      push({ kind: 'close', cardId: card._id, iid });
    } else if (card.archived !== true && issue.state === 'closed' && card.syncClosedByWeKan === true &&
        (restoreStart === null || (archivedAt !== null && archivedAt >= restoreStart))) {
      push({ kind: 'reopen', cardId: card._id, iid });
    }
  }
  for (const comment of [...(Array.isArray(comments) ? comments : [])].sort((a, b) => (time(a.createdAt) || 0) - (time(b.createdAt) || 0))) {
    const target = comment && cardById.get(comment.cardId);
    const created = comment && time(comment.createdAt);
    if (!target || comment.syncCommentId || created === null || created < start) continue;
    if (typeof comment.text !== 'string' || !comment.text.trim()) continue;
    push({ kind: 'comment', cardId: comment.cardId, iid: Number(target.issue.iid), commentId: comment._id, body: comment.text });
  }
  return { operations, skipped };
}

// A release can be sent only with exact source provenance and a remote
// assignment that agrees with the last acknowledged baseline.
function planReleaseAssignmentWriteBack({ card, origin, releases, system, upstream }) {
  const { cardReleaseIds } = require('./scrum');
  const baseline = card.syncLastSource?.releases;
  if (!Array.isArray(baseline) || !Array.isArray(upstream) || card.archived) return;
  const byId = new Map(releases.map(row => [row._id, row.provenance]));
  const remoteIds = ids => ids.map(id => {
    const provenance = byId.get(id);
    return provenance?.system === system && provenance.projectId === origin &&
      /^[1-9]\d{0,15}$/.test(provenance.recordId)
      ? String(provenance.recordId) : undefined;
  });
  const expected = remoteIds(baseline);
  const desired = remoteIds(cardReleaseIds(card.scrum));
  const same = (left, right) => left.length === right.length && left.every(id => right.includes(id));
  if ([...expected, ...desired, ...upstream].some(id => !id) ||
      new Set(desired).size !== desired.length || new Set(expected).size !== expected.length ||
      !same(expected, upstream) || same(desired, upstream)) return;
  return desired;
}

function planOpenProjectReleaseWriteBack({ card, origin, releases, remote }) {
  const upstream = openProjectVersionReferenceLinks(remote)?.map(link => link.href.split('/').at(-1));
  return planReleaseAssignmentWriteBack({ card, origin, releases, system: 'openproject', upstream })
    ?.map(id => '/api/v3/versions/' + id);
}

function planJiraReleaseWriteBack({ card, origin, releases, remote }) {
  const versions = remote?.fields?.fixVersions;
  const upstream = Array.isArray(versions) ? versions.map(version => String(version?.id ?? '')) : undefined;
  return planReleaseAssignmentWriteBack({ card, origin, releases, system: 'jira', upstream })
    ?.map(id => ({ id }));
}

function planOpenProjectSprintWriteBack({ card, origin, sprints, remote }) {
  const baseline = card.syncLastSource?.sprint;
  if (typeof baseline !== 'string' || card.archived) return;
  const local = card.scrum?.sprintId || '';
  if (local === baseline) return;
  const hrefFor = id => {
    if (!id) return null;
    const sprint = sprints.get(id);
    const provenance = sprint?.provenance;
    if (provenance?.system !== 'openproject' || provenance.projectId !== origin ||
        !/^[1-9]\d{0,15}$/.test(provenance.recordId)) return;
    return '/api/v3/sprints/' + provenance.recordId;
  };
  if (local && !['planned', 'active'].includes(sprints.get(local)?.state)) return;
  const before = hrefFor(baseline);
  const desired = hrefFor(local);
  if (before === undefined || desired === undefined || before === desired ||
      openProjectSprintAssignment(remote) !== before) return;
  return desired;
}

// A closed sprint is history. Unknown or multiple open assignments are
// ambiguous and cannot be used as evidence for a write.
function jiraOpenSprintId(fields, fieldId, catalog) {
  const { jiraIssueSprint } = require('./jiraScrumPlanning');
  const value = fields?.[fieldId];
  if (value === null) return '';
  const entries = Array.isArray(value) ? value : [value];
  const parsed = entries.map(row => jiraIssueSprint(row, catalog));
  if (parsed.some(row => !row)) return undefined;
  const ids = [...new Set(parsed.filter(row => row.state !== 'closed').map(row => row.id))];
  return ids.length <= 1 ? ids[0] || '' : undefined;
}

function planJiraSprintWriteBack({ card, origin, sprints, remote, fieldId, catalog }) {
  const baseline = card.syncLastSource?.sprint;
  if (typeof baseline !== 'string' || card.archived) return;
  const local = card.scrum?.sprintId || '';
  if (local === baseline) return;
  const idFor = id => {
    if (!id) return '';
    const provenance = sprints.get(id)?.provenance;
    return provenance?.system === 'jira' && provenance.projectId === origin &&
      /^[1-9]\d{0,15}$/.test(provenance.recordId) ? String(provenance.recordId) : undefined;
  };
  const expected = idFor(baseline);
  const desired = idFor(local);
  if (expected === undefined || desired === undefined || expected === desired ||
      jiraOpenSprintId(remote.fields, fieldId, catalog) !== expected) return;
  if (local && (!['planned', 'active'].includes(sprints.get(local)?.state) ||
      !['future', 'active'].includes(catalog.get(desired)?.state))) return;
  return { expected, desired, local };
}

function planTodoistTextWriteBack(options) {
  return planTaskTextWriteBack(options)
    .map(({ card, body }) => ({ card, body: {
      ...(body.title !== undefined ? { content: body.title } : {}),
      ...(body.description !== undefined ? { description: body.description } : {}),
    } }));
}

function planTaskTextWriteBack({ tasks, cards, fields, timeMappings = {} }) {
  const selected = new Set(fields || ['title', 'description']);
  const byId = new Map(tasks.map(task => [task.externalId, task]));
  const matched = cards.filter(card => byId.has(card.syncExternalId));
  if (new Set(matched.map(card => card.syncExternalId)).size !== matched.length) {
    throw new Error('Duplicate local task Sync identity');
  }
  const writes = [];
  for (const card of matched) {
    if (card.archived || writes.length >= MAX_WRITES_PER_RUN) continue;
    const task = byId.get(card.syncExternalId);
    const baseline = card.syncLastSource || {};
    const body = {};
    for (const local of ['title', 'description', 'dueDate', 'startDate', 'reminderDate', 'dueComplete']) {
      if (selected.has(local) && Object.hasOwn(baseline, local) && task[local] === baseline[local] &&
          typeof card[local] === (local === 'dueComplete' ? 'boolean' : 'string') && card[local] !== baseline[local] &&
          (local !== 'title' || card.title.trim())) body[local] = card[local];
    }
    if (selected.has('spentTime') && Number.isFinite(task.spentTime) && task.spentTime === baseline.spentTime &&
        Number.isFinite(card.spentTime) && card.spentTime >= 0 && card.spentTime !== baseline.spentTime) {
      body.spentTime = card.spentTime;
    }
    for (const [field, mapping] of Object.entries(timeMappings)) {
      const same = field === 'duration' ? sameOpenProjectDuration : (a, b) => a === b;
      if (selected.has(field) && Object.hasOwn(baseline, field) &&
          baseline[`${field}Mapping`] === mapping.identity && same(task[field], baseline[field]) &&
          card[field] !== undefined && (mapping.unit !== 'boolean' || typeof card[field] === 'boolean') &&
          !same(card[field], baseline[field])) body[field] = card[field];
    }
    if (Object.keys(body).length) writes.push({ card, body });
  }
  return writes;
}

// The GitLab request for one operation: [method, path below the project, body].
function gitlabRequest(operation) {
  const issue = `issues/${Number(operation.iid)}`;
  switch (operation.kind) {
    case 'text': return ['PUT', issue, { ...operation.set }];
    case 'close': return ['PUT', issue, { state_event: 'close' }];
    case 'reopen': return ['PUT', issue, { state_event: 'reopen' }];
    case 'comment': return ['POST', `${issue}/notes`, { body: operation.body }];
    default: throw new Error('Unknown write-back operation');
  }
}

module.exports = {
  WRITE_BACK_SOURCES, MAX_WRITES_PER_RUN, planOpenProjectReleaseWriteBack, planOpenProjectSprintWriteBack, planJiraReleaseWriteBack, planJiraSprintWriteBack, jiraOpenSprintId,
  gitlabDescriptionFooter, gitlabCardDescription, gitlabIssueDescription, planGitlabWriteBack, gitlabRequest, planTodoistTextWriteBack, planTaskTextWriteBack,
};
