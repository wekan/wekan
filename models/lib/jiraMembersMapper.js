import { jiraTextIsMarkdown } from './jiraWikiMarkup.js';
import { jiraComponentPeople } from './jiraProjectComponents.js';

// Extract the distinct people of a Jira export so the import "map members"
// step can map each Jira user to a WeKan user. Shared: the page reads it from a
// pasted document, the server (models/import.js) from an uploaded file.
//
// The assignee, and also the reporter, the creator, each comment's author,
// the watchers and the worklog authors:
// a comment is written as its mapped author (models/lib/importedTaskPlan.js
// importedComment), so an author who assigned nothing has to be offered too.
// A person is keyed as JiraCreator looks them up - Cloud's accountId, Server's
// and Data Center's username (`name`), or the email address.
function jiraUserKey(user) {
  return user && (user.accountId || user.name || user.emailAddress);
}

export function jiraGetMembersToMap(data, { includeLogin = false } = {}) {
  const issues = Array.isArray(data) ? data : (data && data.issues) || [];
  const byId = Object.create(null);
  const add = user => {
    const id = jiraUserKey(user);
    if (!id || byId[id]) return;
    byId[id] = {
      id,
      username: user.name || user.displayName || id,
      ...(includeLogin ? { login: user.name || '' } : {}),
      fullName: user.displayName || user.name || id,
      wekanId: null,
    };
  };
  const portable = jiraTextIsMarkdown(data);
  issues.forEach(issue => {
    const fields = (issue && issue.fields) || {};
    add(fields.assignee);
    add(fields.reporter);
    add(fields.creator);
    if (portable && Array.isArray(issue?.wekanChecklists)) {
      for (const checklist of issue.wekanChecklists) {
        if (!Array.isArray(checklist?.items)) continue;
        for (const item of checklist.items) {
          if (typeof item?.assignee === 'string' && item.assignee.trim()) add({ name: item.assignee });
        }
      }
    }
    const comments = fields.comment && Array.isArray(fields.comment.comments) ? fields.comment.comments : [];
    for (const comment of comments) {
      add(comment?.author);
      if (!portable || !Array.isArray(comment?.wekanReactions)) continue;
      for (const reaction of comment.wekanReactions) {
        if (!Array.isArray(reaction?.authors)) continue;
        for (const name of reaction.authors) if (typeof name === 'string' && name.trim()) add({ name });
      }
    }
    // Watchers and worklog authors, whom the import also maps
    // (models/lib/jiraIssueExtras.js).
    const watchers = Array.isArray(issue && issue.watchers) ? issue.watchers
      : (issue && issue.watchers && Array.isArray(issue.watchers.watchers) ? issue.watchers.watchers
        : (fields.watches && Array.isArray(fields.watches.watchers) ? fields.watches.watchers : []));
    watchers.forEach(add);
    if (Array.isArray(fields.votes?.voters)) fields.votes.voters.forEach(add);
    const worklogs = fields.worklog && Array.isArray(fields.worklog.worklogs) ? fields.worklog.worklogs : [];
    worklogs.forEach(worklog => add(worklog && worklog.author));
  });
  if (Array.isArray(data?.jiraProjectComponents)) {
    for (const component of data.jiraProjectComponents) {
      for (const [, person] of jiraComponentPeople(component)) add(person);
    }
  }
  return Object.values(byId);
}
