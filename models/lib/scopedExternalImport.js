import { jiraChoiceSchema } from './jiraCustomFieldTypes.js';
import { ALLOWED_COLORS } from '../../config/const.js';
import { boardApiImportService } from './apiImportServices.js';
import { validateImportSourceShape } from './importSourceShape.js';
import { jiraEstimateValue, validateJiraEstimateMapping } from './jiraEstimateMapping.js';
import { jiraComponentPeople, jiraProjectComponents } from './jiraProjectComponents.js';
import { EXTERNAL_PARSERS, parseAsana, parseGithub, parseGitlab, parseJira, parseKanboard, parseMarkdownKanban, parseNextcloudDeck, parseOpenProject, parseZenkit } from './externalParsers.js';
import { isObsidianKanban, parseObsidianKanban } from './obsidianKanbanFormat.js';
import { parseOrgMode } from './orgModeFormat.js';
import { parseTaskwarrior } from './taskwarriorFormat.js';
import { parseTaiga } from './taigaFormat.js';
import { parseTodoTxt } from './todoTxtFormat.js';
import { jiraDescriptionWithLinks, jiraIssueExtras, jiraPageWarnings, jiraPortableLabelColors, planJiraCustomFields } from './jiraIssueExtras.js';
import { jiraIssueDependency, jiraIssueReferenceResolver } from './jiraIssueDependencies.js';
import { jiraTimeTracking, JIRA_ESTIMATE_FIELDS } from './jiraTimeTracking.js';
import { jiraScrumListCategories, jiraScrumMetadata } from './jiraScrumMetadata.js';
import { jiraScrumPlanning } from './jiraScrumPlanning.js';
import { taskCardId } from './externalScrumPlanning.js';
import { normalizeScrumTransfer } from './scrumTransfer.js';
import { scopedGithubIssues, scopedGitlabIssues, SCOPED_EXTERNAL_JSON_FORMATS } from './exportFields.js';
import { importedPeople, membersMappingFor } from './importMembersMode.js';
import { importedReactions } from './importedReactions.js';
import { jiraTextIsMarkdown } from './jiraWikiMarkup.js';
import { assertJiraImportVisibility } from './jiraImportVisibility.js';
import { importedBlockedFlow, importedContainerColors, importedChecklists, importedComment, importedDate, importedCustomFieldValues, importedListLimits, importedListFlow, planImportedCustomFields, planImportedLinks, SCOPED_PORTABLE_CUSTOM_FIELD_TYPES } from './importedTaskPlan.js';

function jiraTasks(document, includeScrum, planning, estimateMapping, includePeopleReferences, includeDates) {
  const issues = document.issues;
  if (!Array.isArray(issues) || !issues.every(issue => issue && typeof issue.key === 'string' &&
      issue.fields && typeof issue.fields.summary === 'string')) throw new Error('Invalid Jira issue collection');
  const resolveReference = jiraIssueReferenceResolver(issues);
  const tasks = parseJira(document, { resolveReference }).tasks;
  const importedKeys = new Set(issues.map(issue => issue.key));
  return tasks.map((task, index) => {
    const issue = issues[index];
    const extra = jiraIssueExtras(issue, { importedKeys, resolveReference, names: document.names ?? {}, schema: document.schema, markdown: jiraTextIsMarkdown(document), textMarkdown: document.jiraXmlExport === true, includePeopleReferences, includeDates,
      skipFields: [...(planning?.skipFields || []), ...(estimateMapping ? [estimateMapping.estimateFieldId] : [])] });
    const time = jiraTimeTracking(issue.fields);
    const estimates = JIRA_ESTIMATE_FIELDS
      .filter(field => time[field.key] !== undefined)
      .map(field => [field.name, time[field.key]]);
    return {
      ...task,
      jiraEstimate: jiraEstimateValue(issue.fields, estimateMapping),
      ref: issue.key,
      ...(includeScrum ? { scrum: jiraScrumMetadata(issue.fields).card } : {}),
      description: jiraDescriptionWithLinks(task.description, extra.remoteLinks),
      jiraRemoteLinks: extra.remoteLinks,
      color: extra.color,
      blocked: extra.blocked,
      blocked_reason: extra.blocked_reason,
      cardKind: extra.cardKind,
      splitDone: extra.splitDone,
      date_started: extra.cardDates?.startAt ?? task.date_started,
      date_received: extra.cardDates?.receivedAt,
      date_end: extra.cardDates?.endAt,
      date_reminder: extra.cardDates?.reminderAt,
      recurrence: extra.recurrence,
      due_complete: extra.dueComplete,
      comments: extra.comments,
      attachments: extra.attachments,
      watchers: extra.watchers,
      requested_by: task.requested_by || issue.fields.reporter?.accountId,
      tags: [...(Array.isArray(task.tags) ? task.tags : []), ...extra.tags],
      custom_fields: { ...extra.custom_fields, ...Object.fromEntries(estimates) },
      custom_field_types: extra.custom_field_types,
      worklogs: extra.worklogs,
      unsupported: extra.unsupported.flatMap(({ path, reason }) => {
        const field = path.slice(`/issues/${issue.key || '?'}`.length);
        // The shared link planner reports missing parents with the other links.
        return field === '/parent' ? [] : [{ path: `/issues/${index}${field}`, reason }];
      }),
      parent_ref: task.parent_ref || (planning && Object.hasOwn(planning.epicParents, issue.key)
        ? planning.epicParents[issue.key] : undefined),
      checklists: extra.checklists,
      date_creation: issue.fields.created,
      date_modified: issue.fields.updated,
      dependencies: (Array.isArray(issue.fields.issuelinks) ? issue.fields.issuelinks : [])
        .map(link => jiraIssueDependency(link, resolveReference)).filter(Boolean),
    };
  });
}

function openProjectTasks(document, importFields) {
  const rows = document._embedded?.elements ?? document.elements;
  if (!Array.isArray(rows) || !rows.every(row => row && (Number.isSafeInteger(row.id) || typeof row.id === 'string') &&
      typeof row.subject === 'string')) throw new Error('Invalid OpenProject work package collection');
  return parseOpenProject(document, importFields);
}

function deckTasks(document) {
  const stacks = document.board?.stacks ?? document.stacks;
  if (!Array.isArray(stacks) || !stacks.every(stack => stack && typeof stack.title === 'string' &&
      (stack.cards === undefined || (Array.isArray(stack.cards) &&
        stack.cards.every(card => card && typeof card.title === 'string'))))) {
    throw new Error('Invalid Nextcloud Deck stack collection');
  }
  return parseNextcloudDeck(document);
}

function kanboardTasks(document) {
  if (!document.tasks.every(task => task && typeof task.title === 'string') ||
      ['columns', 'swimlanes', 'categories'].some(key =>
        Array.isArray(document[key]) && document[key].some(row => !row || typeof row !== 'object'))) {
    throw new Error('Invalid Kanboard task collection');
  }
  return parseKanboard(document);
}

function githubTasks(document) {
  const issues = scopedGithubIssues(document);
  if (issues.some(issue => issue.labels != null &&
      (!Array.isArray(issue.labels) || issue.labels.some(label => typeof label !== 'string' && typeof label?.name !== 'string')))) {
    throw new Error('Invalid issue labels in GitHub, Gitea or Forgejo collection');
  }
  const parsed = parseGithub(issues);
  if (!parsed.tasks.length) throw new Error('File import contains no cards');
  return parsed;
}

function gitlabTasks(document) {
  const issues = scopedGitlabIssues(document);
  const projects = new Set(issues.map(issue => issue.project_id).filter(id => id != null));
  if (projects.size > 1 || new Set(issues.map(issue => issue.iid ?? issue.id)).size !== issues.length ||
      issues.some(issue => issue.labels != null && !Array.isArray(issue.labels))) {
    throw new Error('Invalid GitLab collection: expected unique issues from one project');
  }
  // GitLab issue numbers are local to a project, including in its linked issues.
  const [projectId] = projects;
  const unsupported = [];
  const parsed = parseGitlab(issues.map((issue, index) => ({
    ...issue,
    links: Array.isArray(issue.links) ? issue.links.filter((link, linkIndex) => {
      if (projectId == null || link?.project_id == null || link.project_id === projectId) return true;
      unsupported.push({ path: `/${index}/links/${linkIndex}`, reason: 'Linked issue is in another GitLab project.' });
      return false;
    }) : issue.links,
  })));
  parsed.unsupported.push(...unsupported);
  return parsed;
}

const scopedTextParsers = { markdown: parseMarkdownKanban, orgmode: parseOrgMode, todotxt: parseTodoTxt, obsidian: parseObsidianKanban };
const scopedParsers = { deck: deckTasks, github: githubTasks, gitlab: gitlabTasks, kanboard: kanboardTasks, openproject: openProjectTasks, taiga: parseTaiga,
  asana: parseAsana, zenkit: parseZenkit, taskwarrior: document => parseTaskwarrior(document.scopedJsonRows),
  googletasks: document => EXTERNAL_PARSERS.googletasks(document, { syncSubtasks: true }) };

function scopedTextSource(document) {
  const format = document.scopedTextFormat;
  if (typeof document.text !== 'string' || typeof format !== 'string') return undefined;
  if (format === 'markdown' && isObsidianKanban(document.text)) return 'obsidian';
  return Object.hasOwn(scopedTextParsers, format) ? format : undefined;
}

function scopedJsonSource(document) {
  return SCOPED_EXTERNAL_JSON_FORMATS.find(format => format.matches(document))?.key;
}

export function scopedJiraImportPath(document) {
  if (document.scopedApiSource !== undefined) {
    return document.scopedApiSource === 'jira' ? '/scopedApiDocument' : undefined;
  }
  if (document._format || Array.isArray(document.cards) || scopedTextSource(document)) return undefined;
  return scopedJsonSource(document) === 'jira' ? '' : undefined;
}

// The scoped importer creates new IDs and applies the selected fields. These
// references are local to this document, never IDs taken from the target board.
export function scopedExternalDocument(document, { includeScrum = true, includeLists = true,
  includeSubtasks = true, includeDependencies = true, includePeople = true, mappedUserId, peopleMapping,
  previewPeople = false, includeDates = true, includeLabels = true, includeCustomFields = true, anonymizePeople = false, parsedFileFormat, importFields } = {}) {
  const apiSource = document.scopedApiSource;
  if (apiSource !== undefined) {
    document = document.scopedApiDocument;
    if (typeof apiSource !== 'string' || !boardApiImportService(apiSource) ||
        !document || Array.isArray(document) || typeof document !== 'object') {
      throw new Error('Unsupported scoped API import');
    }
    validateImportSourceShape(apiSource, document);
  } else if (document._format || Array.isArray(document.cards)) return document;
  const textFormat = !apiSource && scopedTextSource(document);
  const parseText = textFormat && scopedTextParsers[textFormat];
  const sourceKey = apiSource || parsedFileFormat || textFormat || scopedJsonSource(document);
  if (!sourceKey) throw new Error('Unknown scoped import document');
  const jira = sourceKey === 'jira';
  if (jira) assertJiraImportVisibility(document);
  const estimateMapping = jira && includeScrum && includeCustomFields && Array.isArray(document.issues)
    ? validateJiraEstimateMapping(document) : null;
  const estimate = estimateMapping ? { sourceId: 'jira-estimate', unit: estimateMapping.estimateUnit, mapping: estimateMapping } : null;
  const planning = jira && includeScrum && Array.isArray(document.issues) ? jiraScrumPlanning(document, { estimate }) : null;
  const parser = scopedParsers[sourceKey] || (apiSource && EXTERNAL_PARSERS[sourceKey]);
  const parsed = jira ? null : parsedFileFormat ? document : parseText ? parseText(document.text)
    : parser(document, ['openproject', 'meistertaskapi', 'businessmapapi', 'plannerapi', 'fizzyapi'].includes(sourceKey) ? importFields : undefined);
  if (apiSource && !(jira ? document.issues.length : parsed.tasks.length)) throw new Error('API import contains no cards');
  if (!apiSource && (parseText || parsedFileFormat) && !parsed.tasks.length) throw new Error('File import contains no cards');
  const tasks = jira ? jiraTasks(document, includeScrum, planning, estimateMapping, includePeople && !anonymizePeople, includeDates) : parsed.tasks;
  const componentPeople = new Map();
  if (jira && includeLabels && includePeople && Array.isArray(document.jiraProjectComponents)) {
    const used = new Set(tasks.flatMap(task => task.tags.map(tag => {
      const name = typeof tag === 'string' ? tag : tag?.name;
      return typeof name === 'string' ? name.trim() : '';
    })));
    for (const component of document.jiraProjectComponents) {
      const name = typeof component?.name === 'string' ? component.name.trim() : '';
      if (used.has(name) && !componentPeople.has(name)) componentPeople.set(name, jiraComponentPeople(component));
    }
  }
  if (previewPeople) {
    if (!includePeople) return { people: [] };
    const previewReactions = ['jira', 'openproject'].includes(sourceKey) && !anonymizePeople &&
      (!importFields?.length || importFields.includes('comments'));
    const people = new Map(importedPeople(tasks.map(task => ({
      ...task, comments: previewReactions ? (task.comments || []).map(comment => ({ reactions: comment?.reactions })) : [],
    })), { includeWorklogs: includeDates })
      .map(person => [person.key, person]));
    for (const roles of componentPeople.values()) {
      for (const [, person] of roles) {
        const key = person.accountId || person.name;
        if (!people.has(key)) people.set(key, { key, name: person.displayName || key });
      }
    }
    return { people: [...people.values()] };
  }
  const transfer = includeScrum && (jira ? planning?.transfer : parsed.scrumTransfer);
  const categories = jira && includeScrum && includeLists
    ? jiraScrumListCategories(document.issues, jiraTextIsMarkdown(document), document.wekanListCategories) : new Map();
  const references = new Map();
  for (const [index, task] of tasks.entries()) {
    const key = String(task.ref ?? task.externalId ?? '');
    if (key && !references.has(key)) references.set(key, jira ? `card-${index + 1}` : taskCardId(index));
  }
  const lists = new Map();
  if (sourceKey === 'kanboard' && includeLists) {
    for (const column of parsed.columns) {
      if (!column.title || lists.has(column.title)) continue;
      const limit = column.task_limit;
      lists.set(column.title, { _id: `list-${lists.size + 1}`, title: column.title,
        ...(Number.isSafeInteger(limit) && limit > 0 ? { wipLimit: limit } : {}),
      });
    }
  }
  if (sourceKey === 'openproject' && includeLists && Array.isArray(document.wekanLists)) {
    const exportedListNames = new Set(document.wekanLists);
    for (const column of parsed.columns) {
      if (!exportedListNames.has(column.title)) continue;
      lists.set(column.title, { ...column, _id: `list-${lists.size + 1}` });
    }
  }
  if (jira && includeLists && jiraTextIsMarkdown(document) && Array.isArray(document.wekanLists)) {
    const colors = importedContainerColors(document.wekanListColors, ALLOWED_COLORS, true);
    const limits = importedListLimits(document.wekanListLimits);
    const flow = importedListFlow(document.wekanListFlow);
    for (const title of document.wekanLists) {
      if (typeof title !== 'string' || !title.trim() || lists.has(title)) continue;
      const category = categories.get(title);
      lists.set(title, { _id: `list-${lists.size + 1}`, title, ...colors.get(title), ...limits.get(title), ...flow.get(title), ...(category ? { scrum: { category } } : {}) });
    }
  }
  const swimlanes = new Map();
  if (sourceKey === 'kanboard' && includeLists && document.swimlanes?.length) {
    for (const { name } of parsed.swimlanes) {
      if (!name || swimlanes.has(name)) continue;
      swimlanes.set(name, { _id: `lane-${swimlanes.size + 1}`, title: name });
    }
  }
  if (sourceKey === 'openproject' && includeLists && Array.isArray(document.wekanSwimlanes)) {
    const exportedLaneNames = new Set(document.wekanSwimlanes);
    for (const { name, color } of parsed.swimlanes) {
      if (!exportedLaneNames.has(name)) continue;
      swimlanes.set(name, { _id: `lane-${swimlanes.size + 1}`, title: name, ...(color ? { color } : {}) });
    }
  }
  if (jira && includeLists && jiraTextIsMarkdown(document) && Array.isArray(document.wekanSwimlanes)) {
    const colors = importedContainerColors(document.wekanSwimlaneColors, ALLOWED_COLORS);
    for (const title of document.wekanSwimlanes) {
      if (typeof title !== 'string' || !title.trim() || swimlanes.has(title)) continue;
      swimlanes.set(title, { _id: `lane-${swimlanes.size + 1}`, title, ...colors.get(title) });
    }
  }
  const labels = new Map();
  const jiraLabelColors = jira && includeLabels ? jiraPortableLabelColors(document) : new Map();
  const components = jiraProjectComponents(jira ? document.jiraProjectComponents : []);
  const fieldSources = parsed?.openProjectChoiceCatalogs
    ? [...tasks, { custom_fields: {}, openProjectChoiceCatalogs: parsed.openProjectChoiceCatalogs }]
    : tasks;
  const { fields, unsupported: fieldLosses } = jira && includeCustomFields
    ? planJiraCustomFields(fieldSources, document) : planImportedCustomFields(fieldSources, parsed?.portableDropdownCatalogs, {
      allowLinkedCatalogs: sourceKey === 'openproject',
      fieldDefinitions: includeCustomFields && Array.isArray(parsed?.portableFieldDefinitions)
        ? parsed.portableFieldDefinitions.filter(field => SCOPED_PORTABLE_CUSTOM_FIELD_TYPES.includes(field?.type) ||
          (sourceKey === 'openproject' && jiraChoiceSchema(field?.jiraFieldType, field?.type) &&
            tasks.some(task => Object.hasOwn(task.custom_fields || {}, field.name)))) : undefined,
    });
  const warnings = jira ? jiraPageWarnings(document) : parsed.warnings || [];
  const links = planImportedLinks(tasks.map(task => ({
    ref: task.ref,
    parent_ref: includeSubtasks ? task.parent_ref : undefined,
    dependencies: includeDependencies ? task.dependencies : [],
  })));
  const parents = new Map(links.parents.map(({ index, parent }) => [index, parent]));
  const dependencies = new Map(links.dependencies.map(({ index, deps }) => [index, deps]));
  const cardIdAt = index => jira ? `card-${index + 1}` : taskCardId(index);
  const plankaIds = sourceKey === 'planka' && new Map(tasks.map((task, i) => [task.externalId, cardIdAt(i)]));
  const unsupported = [
    ...fieldLosses,
    ...links.unsupported,
    ...(jira ? tasks.flatMap(task => task.unsupported) : parsed.unsupported || []),
  ];
  const customFields = fields.map((field, index) => ({ ...field, _id: `field-${index + 1}` }));
  if (estimate) customFields.push({ _id: estimate.sourceId, name: `Jira estimate (${estimate.unit})`, type: 'number',
    settings: { jiraEstimateFieldId: estimateMapping.estimateFieldId, jiraEstimateUnit: estimate.unit } });
  const fieldIds = new Map(customFields.filter(field => field._id !== estimate?.sourceId).map(field => [field.name, field._id]));
  const cards = [];
  const comments = [];
  const attachments = [];
  const checklists = [];
  const checklistItems = [];
  const memberId = includePeople ? mappedUserId : undefined;
  const members = memberId ? membersMappingFor({ membersMode: 'me' }, () => memberId) : {};
  const mapping = new Map((includePeople ? peopleMapping || [] : []).map(row => [row.source, row.userId]));
  const resolve = source => memberId || mapping.get(String(source).trim());
  const checklistMembers = memberId ? members : Object.fromEntries(mapping);
  for (const [index, task] of tasks.entries()) {
    const assignees = [task.owner_id || task.owner_username || task.owner_name, ...(task.assignees || [])].filter(Boolean);
    const watchers = task.watchers || [];
    if (includePeople) {
      if (assignees.some(source => !resolve(source))) unsupported.push({
        path: `/tasks/${index}/assignees`, reason: 'Assignees require a mapping to members of the destination board.',
      });
      if (watchers.some(source => !resolve(source))) unsupported.push({
        path: `/tasks/${index}/watchers`, reason: 'Watchers require a mapping to members of the destination board.',
      });
    }
    const title = task.column_name || 'Imported';
    const lane = task.swimlane_name || 'Default';
    if (!swimlanes.has(lane)) swimlanes.set(lane, { _id: `lane-${swimlanes.size + 1}`, title: lane });
    if (!lists.has(title)) {
      const category = categories.get(title);
      lists.set(title, {
        _id: `list-${lists.size + 1}`, title, swimlaneId: swimlanes.get(lane)._id,
        ...(category ? { scrum: { category } } : {}),
      });
    }
    const cardId = cardIdAt(index);
    const labelIds = [];
    for (const tag of includeLabels && Array.isArray(task.tags) ? task.tags : []) {
      const value = typeof tag === 'string' ? tag : tag?.name;
      const name = typeof value === 'string' ? value.trim() : '';
      if (!name) continue;
      if (!labels.has(name)) labels.set(name, { _id: `label-${labels.size + 1}`, name,
        ...(components.has(name) ? {
          jiraComponent: components.get(name),
          jiraComponentUserIds: Object.fromEntries((componentPeople.get(name) || []).flatMap(([role, person]) => {
            const userId = resolve(person.accountId || person.name);
            return userId ? [[role + 'UserId', userId]] : [];
          })),
        } : {}),
        color: typeof tag === 'object' && typeof tag.color === 'string' && /^[0-9a-f]{6}$/i.test(tag.color)
          ? `#${tag.color}` : tag?.color ?? jiraLabelColors.get(name) });
      labelIds.push(labels.get(name)._id);
    }
    const openProjectAssignee = sourceKey === 'openproject' && task.owner_username
      ? resolve(task.owner_username) : undefined;
    const statusCompletion = ['jira', 'openproject', 'redmineapi', 'fizzyapi', 'quireapi', 'meistertaskapi', 'businessmapapi', 'plannerapi'].includes(sourceKey);
    const dueComplete = statusCompletion ? (includeDates ? task.due_complete : undefined) : task.due_complete === true;
    cards.push({
      _id: cardId, title: task.title, description: task.description, labelIds,
      customFields: [...importedCustomFieldValues(task, fields).map(field => ({ _id: fieldIds.get(field.name), value: field.value })),
        ...(estimate && task.jiraEstimate !== undefined ? [{ _id: estimate.sourceId, value: task.jiraEstimate }] : [])],
      listId: lists.get(title)._id, swimlaneId: swimlanes.get(lane)._id,
      parentId: parents.has(index) ? cardIdAt(parents.get(index)) : undefined,
      cardDependencies: (dependencies.get(index) || []).map(dep => ({ cardId: cardIdAt(dep.target), type: dep.type })),
      receivedAt: importedDate(task.date_received), createdAt: importedDate(task.date_creation), startAt: importedDate(task.date_started), dueAt: importedDate(task.date_due),
      modifiedAt: importedDate(task.date_modified), reminderAt: importedDate(task.date_reminder),
      endAt: importedDate(task.date_end),
      ...(typeof dueComplete === 'boolean' ? { dueComplete } : {}),
      archived: task.archived === true,
      spentTime: task.spentTime ?? (Number(task.spent_hours) > 0 && Number.isFinite(Number(task.spent_hours))
        ? Number(task.spent_hours) : undefined),
      flow: importedBlockedFlow(task.blocked, task.blocked_reason),
      ...(['jira', 'openproject'].includes(sourceKey) && task.cardKind ? { cardKind: task.cardKind } : {}),
      ...(['jira', 'openproject'].includes(sourceKey) && task.splitDone === true ? { splitDone: true } : {}),
      color: task.color, recurrenceInterval: task.recurrence, worklogs: task.worklogs, requestedBy: task.requested_by,
      assignedBy: task.assigned_by, isOvertime: task.isOvertime,
      members: [...new Set(assignees.map(resolve).filter(Boolean))],
      ...(openProjectAssignee ? { assignees: [openProjectAssignee] } : {}),
      watchers: [...new Set(watchers.map(resolve).filter(Boolean))],
      scrum: task.scrum,
      ...(jira && task.jiraRemoteLinks?.length ? { jiraRemoteLinks: task.jiraRemoteLinks } : {}),
      ...(jira && task.jiraHistory?.length ? {
        jiraIssueHistory: includePeople ? task.jiraHistory : task.jiraHistory.map(({ author, ...event }) => event),
      } : {}),
    });
    for (const attachment of task.attachments || []) attachments.push({ ...attachment, cardId });
    for (const comment of task.comments || []) {
      const note = importedComment({ ...comment, reactions: undefined,
        ...(!includePeople ? { author: undefined, authorName: undefined } : {}),
      }, members);
      if (!note) continue;
      const reactions = includePeople && !anonymizePeople && ['jira', 'openproject'].includes(sourceKey)
        ? importedReactions(comment?.reactions, checklistMembers).reactions : [];
      comments.push({ ...note, ...(reactions.length ? { reactions } : {}), cardId });
    }
    for (const checklist of importedChecklists(task.checklists, checklistMembers, sourceKey)) {
      const checklistId = `checklist-${checklists.length + 1}`;
      checklists.push({ _id: checklistId, cardId, title: checklist.title, sort: checklist.sort });
      checklistItems.push(...checklist.items.map(({ linkedCard, ...item }) => ({ ...item, cardId, checklistId,
        ...(linkedCard && plankaIds.get(linkedCard) ? { linkedCardId: plankaIds.get(linkedCard) } : {}) })));
    }
  }
  return { externalSource: sourceKey, cards, attachments, labels: [...labels.values()], customFields, lists: [...lists.values()], comments, checklists, checklistItems,
    importWarnings: warnings, importUnsupported: unsupported,
    ...(includeScrum ? { scrumPlanningLossCount: (jira ? planning.losses : parsed.scrumLosses || []).length } : {}),
    ...(transfer ? { scrumTransfer: normalizeScrumTransfer(transfer), scrumCardRefs: jira ? references : null } : {}),
    swimlanes: [...swimlanes.values()] };
}
