import { parseJira, parseOpenProject } from './externalParsers.js';
import { jiraIssueExtras } from './jiraIssueExtras.js';
import { jiraIssueDependency } from './jiraIssueDependencies.js';
import { jiraTextIsMarkdown } from './jiraWikiMarkup.js';
import { importedChecklists, importedComment, importedDate } from './importedTaskPlan.js';

function jiraTasks(document) {
  const issues = document.issues;
  if (!Array.isArray(issues) || !issues.every(issue => issue && typeof issue.key === 'string' &&
      issue.fields && typeof issue.fields.summary === 'string')) throw new Error('Invalid Jira issue collection');
  const tasks = parseJira(document).tasks;
  const importedKeys = new Set(issues.map(issue => issue.key));
  return tasks.map((task, index) => {
    const issue = issues[index];
    const extra = jiraIssueExtras(issue, { importedKeys, markdown: jiraTextIsMarkdown(document) });
    return {
      ...task,
      comments: extra.comments,
      checklists: extra.checklists,
      date_creation: issue.fields.created,
      dependencies: (Array.isArray(issue.fields.issuelinks) ? issue.fields.issuelinks : [])
        .map(jiraIssueDependency).filter(Boolean),
    };
  });
}

function openProjectTasks(document) {
  const rows = document._embedded?.elements ?? document.elements;
  if (!Array.isArray(rows) || !rows.every(row => row && (Number.isSafeInteger(row.id) || typeof row.id === 'string') &&
      typeof row.subject === 'string')) throw new Error('Invalid OpenProject work package collection');
  return parseOpenProject(document).tasks;
}

// The scoped importer creates new IDs and applies the selected fields. These
// references are local to this document, never IDs taken from the target board.
export function scopedExternalDocument(document) {
  if (document._format || Array.isArray(document.cards)) return document;
  const jira = Object.hasOwn(document, 'issues');
  if (!jira && !Object.hasOwn(document._embedded || {}, 'elements') && !Object.hasOwn(document, 'elements')) {
    throw new Error('Unknown scoped import document');
  }
  const tasks = jira ? jiraTasks(document) : openProjectTasks(document);
  const references = new Map();
  for (const [index, task] of tasks.entries()) {
    const key = String(task.ref ?? task.externalId ?? '');
    if (key && !references.has(key)) references.set(key, `card-${index + 1}`);
  }
  const lists = new Map();
  const cards = [];
  const comments = [];
  const checklists = [];
  const checklistItems = [];
  for (const [index, task] of tasks.entries()) {
    const title = task.column_name;
    if (!lists.has(title)) lists.set(title, { _id: `list-${lists.size + 1}`, title, swimlaneId: 'lane-1' });
    const cardId = `card-${index + 1}`;
    cards.push({
      _id: cardId, title: task.title, description: task.description,
      listId: lists.get(title)._id, swimlaneId: 'lane-1', parentId: references.get(String(task.parent_ref ?? '')),
      cardDependencies: (task.dependencies || []).map(dep => ({ cardId: references.get(String(dep.ref)), type: dep.type }))
        .filter(dep => dep.cardId),
      createdAt: importedDate(task.date_creation), startAt: importedDate(task.date_started), dueAt: importedDate(task.date_due),
      spentTime: task.spentTime, requestedBy: task.requested_by,
    });
    for (const comment of task.comments || []) {
      const note = importedComment(comment);
      if (note) comments.push({ ...note, cardId });
    }
    for (const checklist of importedChecklists(task.checklists)) {
      const checklistId = `checklist-${checklists.length + 1}`;
      checklists.push({ _id: checklistId, cardId, title: checklist.title, sort: checklist.sort });
      checklistItems.push(...checklist.items.map(item => ({ ...item, cardId, checklistId })));
    }
  }
  return { cards, lists: [...lists.values()], comments, checklists, checklistItems,
    swimlanes: cards.length ? [{ _id: 'lane-1', title: 'Default' }] : [] };
}
