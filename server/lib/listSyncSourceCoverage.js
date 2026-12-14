// Source-side coverage for the parsers in models/lib/externalParsers.js.
// Unknown objects are reported at their first unmapped path, without traversing
// or copying their values. Known containers (for example Jira time tracking)
// are inspected so unused siblings cannot hide beside one mapped field.
// `sprint` and `releases`: Scrum planning (models/lib/listSyncPlanning.js).
const { JIRA_OPTION_MARKERS, jiraSyncFieldLabels } = require('../../models/lib/jiraLabelWriteBack');
const { JIRA_COMPUTED_TIME_FIELDS, readJiraComputedTime, validJiraCount } = require('../../models/lib/jiraVotes');
const { JIRA_SYNC_TEXT_FIELDS, JIRA_SYNC_TIMESTAMPS } = require('../../models/lib/jiraSyncTextFields');
const { jiraIssueHistory } = require('../../models/lib/jiraIssueHistory');
const { openProjectSyncAttachmentSnapshot } = require('../../models/lib/apiImport/openproject.js');
const { jiraPublicSyncAttachments } = require('../../models/lib/apiImport/jira.js');
const { OPENPROJECT_TEXT_FIELDS, OPENPROJECT_ORIGIN_FIELDS, OPENPROJECT_COST_TOTAL_FIELDS, OPENPROJECT_REPOSITORY_FIELDS, OPENPROJECT_VERSION_REFERENCE_FIELDS, isOpenProjectCustomFieldObjectRecord, openProjectTextValue } = require('../../models/lib/openProjectDurations');
const { validOpenProjectBacklogPosition } = require('../../models/lib/openProjectDurations');
const openProjectLinkedText = Object.keys(OPENPROJECT_TEXT_FIELDS).filter(field => OPENPROJECT_TEXT_FIELDS[field].linked);
const openProjectEmbeddedText = {
  meetingAgendaItems: 'meetingAgendaRecords', costsByType: 'costSummaryRecords', revisions: 'revisionRecords', fileLinks: 'fileLinkRecords', activityEmojiReactions: 'activityReactionRecords', customActions: 'customActionRecords',
  ...Object.fromEntries(Object.entries(OPENPROJECT_REPOSITORY_FIELDS).map(([field, { key }]) => [key, field])),
};

const WRITABLE_FIELDS = new Set(['title', 'description', 'spentTime', 'estimate', 'originalEstimate', 'remainingEstimate', 'progress',
  'derivedStartDate', 'derivedDueDate', 'derivedEstimatedTime', 'derivedRemainingTime', 'allocatedTime', 'derivedPercentageDone', 'position', 'lockVersion',
  'scheduleManually', 'ignoreNonWorkingDays', 'readonly', 'hasProjectAttributes', 'duration', 'createdAt', 'updatedAt', 'displayId', 'attachments', ...openProjectLinkedText, ...Object.values(openProjectEmbeddedText), ...Object.keys(OPENPROJECT_ORIGIN_FIELDS), ...Object.keys(OPENPROJECT_COST_TOTAL_FIELDS), ...Object.keys(OPENPROJECT_VERSION_REFERENCE_FIELDS),
  'customFieldObjects', 'sprint', 'releases', 'jiraHistory', 'jiraWebLinks', 'dueDate', 'dueComplete', 'startDate', 'dependencies', 'subtasks', 'labels', 'comments', 'jiraVotes', 'jiraWatchCount', 'repositoryPeople', 'parentDisplayId', ...Object.keys(JIRA_SYNC_TEXT_FIELDS), ...Object.keys(JIRA_COMPUTED_TIME_FIELDS), 'openProjectHierarchy']);
const { jiraPlanningFields, jiraIssueSprintField, jiraIssueClosedSprints } = require('../../models/lib/jiraScrumPlanning');
const { sourceProjectPlanning } = require('../../models/lib/listSyncPlanning');
const mapped = (target, converted = false) => ({ target, converted });
const unusedFallback = { reason: 'fallback' };
const present = value => value !== undefined && value !== null && value !== '' &&
  (!Array.isArray(value) || value.length > 0);

function jiraComputedTimeRules(fields, mappings) {
  const rules = {};
  for (const [field, spec] of Object.entries(JIRA_COMPUTED_TIME_FIELDS)) {
    if (!mappings[field]) continue;
    const value = readJiraComputedTime(fields, spec);
    const rule = value === null || validJiraCount(value, spec.max)
      ? { ...mapped(field), includeEmpty: true } : { reason: 'unmapped' };
    if (spec.sourcePart && fields[spec.sourceField] !== null) (rules[spec.sourceField] ??= {})[spec.sourcePart] = rule;
    else rules[spec.sourceField] = rule;
  }
  return rules;
}

// The planning attributes as Sync reads them once selected; otherwise what the
// one-time import does with them (a tag), as before.
function issueRules(type, issue, estimateMapping, timeMappings, selected = new Set(), sprintField = null, markdown = false, jiraStartDateFieldId) {
  const planning = (field, otherwise) => (selected.has(field) ? mapped(field, true) : otherwise);
  if (type === 'openproject') {
    // What parseOpenProject reads of a work package (models/lib/externalParsers.js).
    const link = target => mapped(target, true);
    const hasTargets = Object.hasOwn(issue._links || {}, 'targetVersions');
    const versions = planning('releases', link('tags'));
    const categories = timeMappings.category
      ? openProjectTextValue(issue, 'category', { allowSingleCategoryCollection: true })
      : undefined;
    const categoryCollection = timeMappings.category
      ? { ...(categories === undefined ? { reason: 'unmapped' } : link('category')), includeEmpty: true }
      : planning('labels', link('tags'));
    const embeddedText = Object.fromEntries(Object.entries(openProjectEmbeddedText).map(([key, field]) => {
      const value = openProjectTextValue(issue, field);
      return [key, value === undefined ? { reason: 'unmapped' }
        : { ...mapped(timeMappings[field] ? field : 'custom_fields', true), includeEmpty: value === '[]' }];
    }));
    const customProperties = Object.fromEntries(Object.keys(issue)
      .filter(key => /^custom(?:Field|Comment)\d+$/.test(key))
      .map(key => [key, mapped('custom_fields')]));
    const customLinks = Object.fromEntries(Object.keys(issue._links || {})
      .filter(key => /^customField\d+$/.test(key))
      .map(key => [key, link('custom_fields')]));
    const linkedText = Object.fromEntries(openProjectLinkedText.map(field => {
      const { sourceHrefProperty, sourceLink, sameWorkPackage, valid } = OPENPROJECT_TEXT_FIELDS[field];
      const key = sameWorkPackage ? sourceLink : field;
      const value = sourceHrefProperty && !sameWorkPackage ? issue._links?.[key]?.href ?? undefined : openProjectTextValue(issue, field);
      if (value !== null && !valid(value)) return [key, { reason: 'unmapped' }];
      if (!timeMappings[field]) return [key, link(field === 'status' ? 'column_name' : 'custom_fields')];
      return [key, { ...link(field), includeEmpty: value === null || Array.isArray(issue._links?.[key]) }];
    }));
    const sourceReferences = Object.fromEntries(Object.entries(OPENPROJECT_TEXT_FIELDS)
      .filter(([, spec]) => spec.sourceHrefProperty)
      .map(([field, { sourceHrefProperty, sourceLink, preferSourceHref, nullableSourceLink, valid }]) => {
        const value = openProjectTextValue(issue, field);
        const live = issue._links?.[sourceLink || field];
        const cleared = nullableSourceLink && value === null;
        const liveClear = nullableSourceLink && (live === null || live?.href === null);
        const rule = !preferSourceHref && (valid(live?.href) || liveClear) ? unusedFallback
          : cleared || valid(value) ? { ...link(timeMappings[field] ? field : 'custom_fields'), includeEmpty: cleared }
            : { reason: 'unmapped' };
        return [sourceHrefProperty, rule];
      }));
    const metadataReferences = Object.fromEntries(['projectPhase', 'projectPhaseDefinition', 'author', 'reporter'].flatMap(field => {
      const reference = field + 'Reference';
      const value = issue._links?.[field];
      const href = value?.href;
      if (!timeMappings[reference] || !selected.has(reference)) return [];
      if (value === null) return [[field, { ...link(reference), includeEmpty: true }]];
      if (href !== null && !OPENPROJECT_TEXT_FIELDS[reference].valid(href)) return [];
      const rule = field === 'projectPhase' && !timeMappings[field] ? planning('labels', link('tags')) : linkedText[field];
      return [[field, { href: { ...link(reference), includeEmpty: href === null }, title: rule }]];
    }));
    const parentIdentifier = openProjectTextValue(issue, 'parentDisplayId');
    const parentDisplayId = { ...mapped(timeMappings.parentDisplayId ? 'parentDisplayId' : 'custom_fields'),
      includeEmpty: Boolean(timeMappings.parentDisplayId && parentIdentifier === null) };
    const parentPath = openProjectTextValue(issue, 'parentReference');
    const mirrorParentPath = timeMappings.parentReference && selected.has('parentReference') && !selected.has('subtasks') &&
      !Object.hasOwn(issue, 'wekanSourceParent') && parentPath !== undefined;
    const parentHref = { ...link(mirrorParentPath ? 'parentReference' : 'subtasks'),
      includeEmpty: issue._links?.parent === null || issue._links?.parent?.href === null };
    const hasSourcePosition = issue.wekanSourceBacklogPosition === null || validOpenProjectBacklogPosition(issue.wekanSourceBacklogPosition);
    return { ...customProperties, id: mapped('externalId'), subject: mapped('title'),
      parentDisplayId: parentIdentifier === null || OPENPROJECT_TEXT_FIELDS.parentDisplayId.valid(parentIdentifier)
        ? parentDisplayId : { reason: 'unmapped' },
      ...sourceReferences,
      openProjectStatusClosed: mapped('dueComplete', true),
      statusMetadata: mapped(timeMappings.statusMetadata ? 'statusMetadata' : 'custom_fields'),
      ...Object.fromEntries(['status', 'type'].map(field => {
        const { valid } = OPENPROJECT_TEXT_FIELDS[field];
        const link = issue._links?.[field];
        const usesLocalName = link !== null && link?.href !== null && !valid(link?.title) && valid(issue[field]);
        return [field, usesLocalName ? linkedText[field] : unusedFallback];
      })),
      description: { raw: mapped('description'), html: issue.description && issue.description.raw ? unusedFallback : mapped('description', true) },
      dueDate: Object.hasOwn(issue, 'date') ? unusedFallback : mapped('dueDate', true),
      date: mapped('dueDate', true), startDate: mapped('startDate', true), createdAt: mapped(timeMappings.createdAt ? 'createdAt' : 'date_creation'),
      spentTime: mapped('spentTime', true), estimatedTime: mapped(timeMappings.originalEstimate ? 'originalEstimate' : 'custom_fields', true),
      remainingTime: mapped(timeMappings.remainingEstimate ? 'remainingEstimate' : 'custom_fields', true),
      percentageDone: { ...mapped(timeMappings.progress ? 'progress' : 'custom_fields'),
        includeEmpty: Boolean(timeMappings.progress && issue.percentageDone === null) },
      scheduleManually: mapped(timeMappings.scheduleManually ? 'scheduleManually' : 'custom_fields'),
      ignoreNonWorkingDays: mapped(timeMappings.ignoreNonWorkingDays ? 'ignoreNonWorkingDays' : 'custom_fields'),
      updatedAt: mapped(timeMappings.updatedAt ? 'updatedAt' : 'date_modified'),
      displayId: mapped(timeMappings.displayId ? 'displayId' : 'custom_fields'),
      ...Object.fromEntries(Object.entries(OPENPROJECT_ORIGIN_FIELDS).map(([field, { valid }]) => {
        const target = timeMappings[field] ? field : 'custom_fields';
        if (issue[field] === null && timeMappings[field]) return [field, { ...mapped(target), includeEmpty: true }];
        return [field, valid(issue[field]) ? mapped(target) : { reason: 'unmapped' }];
      })),
      ...Object.fromEntries(Object.keys(OPENPROJECT_COST_TOTAL_FIELDS).map(field => [
        field, openProjectTextValue(issue, field) !== undefined
          ? mapped(timeMappings[field] ? field : 'custom_fields') : { reason: 'unmapped' },
      ])),
      duration: { ...mapped(timeMappings.duration ? 'duration' : 'custom_fields'),
        includeEmpty: Boolean(timeMappings.duration && issue.duration === null) },
      readonly: mapped(timeMappings.readonly ? 'readonly' : 'custom_fields'),
      hasProjectAttributes: mapped(timeMappings.hasProjectAttributes ? 'hasProjectAttributes' : 'custom_fields'),
      derivedStartDate: { ...mapped(timeMappings.derivedStartDate ? 'derivedStartDate' : 'custom_fields', true),
        includeEmpty: Boolean(timeMappings.derivedStartDate && issue.derivedStartDate === null) },
      derivedDueDate: { ...mapped(timeMappings.derivedDueDate ? 'derivedDueDate' : 'custom_fields', true),
        includeEmpty: Boolean(timeMappings.derivedDueDate && issue.derivedDueDate === null) },
      allocatedTime: { ...mapped(timeMappings.allocatedTime ? 'allocatedTime' : 'custom_fields', true),
        includeEmpty: Boolean(timeMappings.allocatedTime && issue.allocatedTime === null) },
      derivedEstimatedTime: { ...mapped(timeMappings.derivedEstimatedTime ? 'derivedEstimatedTime' : 'custom_fields', true),
        includeEmpty: Boolean(timeMappings.derivedEstimatedTime && issue.derivedEstimatedTime === null) },
      derivedRemainingTime: { ...mapped(timeMappings.derivedRemainingTime ? 'derivedRemainingTime' : 'custom_fields', true),
        includeEmpty: Boolean(timeMappings.derivedRemainingTime && issue.derivedRemainingTime === null) },
      derivedPercentageDone: { ...mapped(timeMappings.derivedPercentageDone ? 'derivedPercentageDone' : 'custom_fields'),
        includeEmpty: Boolean(timeMappings.derivedPercentageDone && issue.derivedPercentageDone === null) },
      lockVersion: { ...mapped(timeMappings.lockVersion ? 'lockVersion' : 'custom_fields'),
        includeEmpty: Boolean(timeMappings.lockVersion && issue.lockVersion === null) },
      position: hasSourcePosition ? unusedFallback : {
        ...mapped(timeMappings.position ? 'position' : null), includeEmpty: Boolean(timeMappings.position && issue.position === null),
      },
      wekanSourceBacklogPosition: hasSourcePosition ? {
        ...mapped(timeMappings.position ? 'position' : 'custom_fields', true), includeEmpty: true,
      } : undefined,
      storyPoints: { ...mapped(estimateMapping?.provider === 'openproject' ? 'estimate' : 'custom_fields'),
        includeEmpty: estimateMapping?.provider === 'openproject' && issue.storyPoints === null },
      costSummaryRecords: openProjectTextValue(issue, 'costSummaryRecords') === undefined ? { reason: 'unmapped' }
        : { ...mapped(timeMappings.costSummaryRecords ? 'costSummaryRecords' : 'custom_fields', true), includeEmpty: true },
      relationRecords: timeMappings.relationRecords ? mapped('relationRecords', true) : mapped('custom_fields'),
      _embedded: {
        revisionsUnavailable: unusedFallback,
        costsByTypeUnavailable: unusedFallback,
        meetingAgendaItemsUnavailable: unusedFallback,
        relationsUnavailable: unusedFallback,
        attachments: openProjectSyncAttachmentSnapshot(issue._embedded?.attachments, issue.id) === undefined
          ? { reason: 'unmapped' } : { ...mapped('attachments', true), includeEmpty: true },
        relations: timeMappings.relationRecords && selected.has('relationRecords') &&
            !selected.has('dependencies') && openProjectTextValue(issue, 'relationRecords') !== undefined
          ? { ...mapped('relationRecords', true), includeEmpty: true } : mapped('dependencies', true),
        ...embeddedText,
      },
      _links: { ...customLinks, ...linkedText,
        github_pull_requests: Object.hasOwn(issue._links || {}, 'repositoryMergeRequests') ||
            embeddedText.repositoryMergeRequests.reason !== 'unmapped'
          ? unusedFallback : !selected.has('repositoryMergeRequestRecords') ? link('repositoryMergeRequestRecords') : undefined,
        ...(timeMappings.projectReference && OPENPROJECT_TEXT_FIELDS.projectReference.valid(issue._links?.project?.href)
          ? { project: { href: link('projectReference'), title: linkedText.project } } : {}),
        assignee: linkedText.assignee?.reason === 'unmapped' ? link('owner_username') : linkedText.assignee,
        responsible: linkedText.responsible?.reason === 'unmapped' ? link('assignees') : linkedText.responsible,
        author: timeMappings.author ? linkedText.author : link('requested_by'), priority: timeMappings.priority ? linkedText.priority : planning('labels', link('tags')), category: Object.hasOwn(issue._links || {}, 'categories') ? unusedFallback
          : timeMappings.category ? linkedText.category : planning('labels', link('tags')),
        version: hasTargets ? unusedFallback : versions,
        ...(Array.isArray(issue._links?.targetVersions) ? { targetVersions: versions } : {}),
        projectPhase: timeMappings.projectPhase ? linkedText.projectPhase : planning('labels', link('tags')), observedInVersions: planning('labels', link('tags')), labels: planning('labels', link('tags')), categories: categoryCollection,
        ...metadataReferences, sprint: planning('sprint', undefined), parent: Object.hasOwn(issue._links?.parent || {}, 'displayId') ? {
          href: parentHref,
          displayId: Object.hasOwn(issue, 'parentDisplayId') ? unusedFallback
            : OPENPROJECT_TEXT_FIELDS.parentDisplayId.valid(parentIdentifier) ? parentDisplayId : { reason: 'unmapped' },
        } : parentHref } };
  }
  if (type === 'jira') {
    const fields = issue.fields || {};
    const labelValues = jiraSyncFieldLabels(fields);
    const optionLabels = Object.fromEntries(Object.entries({ priority: 'priority:', ...JIRA_OPTION_MARKERS })
      .filter(([, prefix]) => Object.hasOwn(labelValues, prefix))
      .map(([field]) => [field, { ...mapped('labels', true), includeEmpty: true }]));
    const resolutionRule = (field, value) => value === null
      ? { ...mapped(field, true), includeEmpty: true }
      : JIRA_SYNC_TEXT_FIELDS[field].valid(value) ? mapped(field, true) : { reason: 'unmapped' };
    const timeRules = {}, trackingRules = { timeSpentSeconds: mapped('spentTime', true) };
    for (const [field, mapping] of Object.entries(timeMappings)) {
      if (['jiraVotes', 'jiraWatchCount'].includes(field) || Object.hasOwn(JIRA_SYNC_TEXT_FIELDS, field)) continue;
      timeRules[mapping.flat] = Object.hasOwn(fields.timetracking || {}, mapping.nested) ? unusedFallback : mapped(field, true);
      trackingRules[mapping.nested] = mapped(field, true);
    }
    return { key: mapped('externalId'), syncComments: mapped('comments', true),
      jiraRemoteLinks: { ...mapped('jiraWebLinks', true), includeEmpty: true },
      jiraWebLinksUnavailable: mapped('externalId'), fields: {
      ...(estimateMapping ? { [estimateMapping.estimateFieldId]: mapped('estimate') } : {}),
      summary: mapped('title'), issuelinks: mapped('dependencies', true), parent: mapped('subtasks', true),
      // ADF (Cloud v3) and wiki markup (Server, Data Center, v2) are both
      // converted; only WeKan's own Markdown export is read as it is.
      description: mapped('description', typeof fields.description === 'object' || !markdown),
      status: timeMappings.jiraStatusCategory && fields.status !== null ? {
        name: mapped(timeMappings.jiraStatus ? 'jiraStatus' : 'column_name'),
        statusCategory: fields.status?.statusCategory === null ? resolutionRule('jiraStatusCategory', null)
          : { key: resolutionRule('jiraStatusCategory', fields.status?.statusCategory?.key) },
      } : timeMappings.jiraStatus && fields.status === null ? resolutionRule('jiraStatus', null)
        : timeMappings.jiraStatusCategory && fields.status === null ? resolutionRule('jiraStatusCategory', null)
          : timeMappings.jiraStatus && JIRA_SYNC_TEXT_FIELDS.jiraStatus.valid(fields.status?.name)
            ? mapped('jiraStatus') : mapped('column_name'),
      labels: mapped('labels'), ...optionLabels,
      comment: Array.isArray(issue.syncComments) ? unusedFallback : selected.has('comments') ? undefined : mapped('comments'),
      ...(selected.has('comments') ? { security: mapped('externalId') } : {}),
      duedate: mapped('dueDate', true),
      ...(jiraStartDateFieldId ? { [jiraStartDateFieldId]: mapped('startDate', true) } : {}),
      assignee: timeMappings.jiraAssignee ? { ...mapped('jiraAssignee', true), includeEmpty: true } : mapped('owner_username'),
      ...(timeMappings.jiraCreator ? { creator: {
        ...resolutionRule('jiraCreator', fields.creator?.displayName),
      } } : {}),
      reporter: timeMappings.jiraReporter ? { ...mapped('jiraReporter', true), includeEmpty: true } : mapped('requested_by'),
      timespent: fields.timetracking?.timeSpentSeconds == null ? mapped('spentTime', true) : unusedFallback,
      ...timeRules, timetracking: trackingRules,
      ...jiraComputedTimeRules(fields, timeMappings),
      ...(timeMappings.jiraEnvironment ? { environment: { ...mapped('jiraEnvironment', true), includeEmpty: true } } : {}),
      ...Object.fromEntries(Object.entries(JIRA_SYNC_TIMESTAMPS).filter(([field]) => timeMappings[field])
        .map(([field, { sourceField }]) => [sourceField, resolutionRule(field, fields[sourceField])])),
      ...(timeMappings.jiraResolution ? { resolution: resolutionRule('jiraResolution', fields.resolution === null ? null : fields.resolution?.name) } : {}),
      ...(timeMappings.jiraIssueType ? { issuetype: mapped('jiraIssueType', true) } : {}),
      ...(timeMappings.jiraWatchCount ? { watches: { watchCount: mapped('jiraWatchCount') }, watcher: { watchCount: mapped('jiraWatchCount') } } : {}),
      ...(timeMappings.jiraVotes ? { votes: { votes: mapped('jiraVotes') } } : {}),
      ...(selected.has('releases') ? { fixVersions: mapped('releases', true) } : {}),
      ...(selected.has('sprint') ? {
        [jiraIssueSprintField(fields, sprintField)]: mapped('sprint', true),
        ...(jiraIssueClosedSprints(fields).length ? { closedSprints: mapped('sprint', true) } : {}),
      } : {}),
    } };
  }
  if (type === 'gitlab') {
    // #2698: everything parseGitlab now carries. `epic` stays unmapped (group
    // level) and is reported by the parser's own loss report too.
    return { iid: mapped('externalId'), id: issue.iid == null ? mapped('externalId') : unusedFallback,
      title: mapped('title'), description: mapped('description'), state: mapped('column_name'),
      due_date: mapped('date_due'), milestone: planning('releases', mapped('tags')),
      iteration: planning('sprint', mapped('tags')),
      issue_type: mapped('tags'), confidential: mapped('tags'),
      assignee: Array.isArray(issue.assignees) && issue.assignees.length ? unusedFallback : mapped('owner_username'),
      assignees: selected.has('repositoryPeople') ? { ...mapped('repositoryPeople', true), includeEmpty: true }
        : mapped('owner_username'), author: mapped('requested_by'), labels: mapped('tags'),
      references: mapped('description', true), web_url: mapped('description', true),
      created_at: mapped('date_creation'), closed_at: mapped('date_end'),
      // The estimate Sync reads, when one is mapped (models/lib/listSyncEstimate.js).
      weight: estimateMapping?.estimateFieldId === 'weight' ? mapped('estimate') : mapped('custom_fields'),
      time_stats: estimateMapping?.estimateFieldId === 'time_estimate' ? mapped('estimate', true)
        : mapped('custom_fields', true),
      task_completion_status: mapped('custom_fields', true), notes: mapped('comments', true),
      user_notes_count: issue.notes ? unusedFallback : mapped('unsupported'), links: mapped('dependencies', true) };
  }
  // GitHub, Gitea and Forgejo all use parseIssuesArray.
  return { number: mapped('externalId'), id: issue.number == null ? mapped('externalId') : unusedFallback,
    title: mapped('title'), body: mapped('description'),
    description: issue.body ? unusedFallback : mapped('description'),
    html_url: mapped('description', true), url: issue.html_url ? unusedFallback : mapped('description', true),
    comments_data: mapped('description', true),
    state: mapped('column_name'), state_reason: mapped('tags'), labels: mapped('tags'),
    assignee: mapped('owner_username'),
    assignees: selected.has('repositoryPeople') ? { ...mapped('repositoryPeople', true), includeEmpty: true } : mapped('tags'),
    user: mapped('requested_by'), author: mapped('requested_by'),
    milestone: planning('releases', mapped('tags')), due_date: mapped('date_due') };
}

function describeSyncSourceCoverage(type, raw, fields, estimateMapping = null, timeMappings = {}, openProjectDetails) {
  // The services of models/lib/apiSyncSources.js: their parsers report what
  // they leave out themselves (the import's loss report); here only the count.
  const apiSync = require('../../models/lib/apiSyncSources');
  if (apiSync.isApiSyncSource(type)) {
    return { rows: [], occurrences: 0, omittedOccurrences: 0, excludedItems: 0,
      sourceItems: apiSync.apiSyncItemCount(type, raw), truncated: false };
  }
  if (!['jira', 'github', 'gitlab', 'gitea', 'forgejo', 'openproject'].includes(type)) throw new Error('Unsupported Sync coverage source.');
  const markdown = !!raw && !Array.isArray(raw) && raw.wekanTextFormat === 'markdown';
  const selected = new Set(fields === undefined ? ['title', 'description'] : fields);
  const rows = new Map();
  let occurrences = 0, omittedOccurrences = 0, excludedItems = 0, shortenedPaths = false;
  const add = (path, reason, target, count = 1) => {
    if (count <= 0) return;
    occurrences += count;
    const key = `${reason}:${target || ''}:${path}`;
    let row = rows.get(key);
    if (!row) {
      if (rows.size >= 100) { omittedOccurrences += count; return; }
      row = { path, reason, ...(target ? { target } : {}), count: 0 };
      rows.set(key, row);
    }
    row.count += count;
  };
  const childPath = (parent, key) => {
    // Bound strings before escaping, too. An arbitrary source key must not
    // expand the diagnostic payload without limit. JSON Pointer escaping
    // distinguishes literal slashes/tildes from container boundaries.
    if (key.length > 80) shortenedPaths = true;
    return `${parent}/${key.slice(0, 80).replace(/~/g, '~0').replace(/\//g, '~1')}${key.length > 80 ? '…' : ''}`;
  };
  const inspect = (value, rules, parent) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      if (present(value)) add(parent, 'unmapped');
      return;
    }
    for (const key of Object.keys(value)) {
      const entry = value[key];
      const rule = Object.hasOwn(rules, key) ? rules[key] : null;
      if (!present(entry) && !rule?.includeEmpty && rule?.target !== 'openProjectHierarchy') continue;
      const path = childPath(parent, key);
      if (!rule) { add(path, 'unmapped'); continue; }
      if (rule.reason) { add(path, rule.reason); continue; }
      if (!rule.target) { inspect(entry, rule, path); continue; }
      if (rule.target === 'externalId') continue;
      if (!WRITABLE_FIELDS.has(rule.target)) add(path, 'unmapped', rule.target);
      else if (!selected.has(rule.target)) add(path, 'excluded', rule.target);
      else if (rule.converted) add(path, 'converted', rule.target);
    }
  };
  const workPackages = type === 'openproject' && !Array.isArray(raw);
  const issues = Array.isArray(raw) ? raw
    : (workPackages ? (raw._embedded && raw._embedded.elements) || [] : raw.issues);
  const sprintField = type === 'jira' ? jiraPlanningFields(raw).sprint || null : null;
  const issuePath = Array.isArray(raw) ? '/*' : (workPackages ? '/_embedded/elements/*' : '/issues/*');
  const workPackageTasks = new Map((openProjectDetails?.tasks || []).map(task => [String(task.externalId), task]));
  const commentCounts = selected.has('comments') && openProjectDetails?.tasks
    ? new Map([...workPackageTasks].map(([id, task]) => [
      id, (task.comments || []).filter(comment => comment.externalId !== undefined).length,
    ])) : undefined;
  for (const [index, issue] of issues.entries()) {
    if (['github', 'gitea', 'forgejo'].includes(type) && issue.pull_request) {
      excludedItems++;
      add(issuePath, 'excluded-item');
      continue;
    }
    const rules = issueRules(type, issue, estimateMapping, timeMappings, selected, sprintField, markdown, raw.jiraStartDateFieldId);
    if (type === 'jira') {
      const attachmentRows = issue.fields?.attachment;
      if (Array.isArray(attachmentRows) && raw.jiraPublicAttachmentSource) {
        const candidates = jiraPublicSyncAttachments(attachmentRows, raw.jiraPublicAttachmentSource);
        if (!attachmentRows.length || candidates?.length) {
          rules.fields.attachment = { ...mapped('attachments', true), includeEmpty: true };
        }
      }
      if (selected.has('jiraWebLinks') && !Array.isArray(issue.jiraRemoteLinks)) {
        add(issuePath + '/jiraRemoteLinks', 'unmapped', 'jiraWebLinks');
      }
      rules.jiraHistoryUnavailable = mapped('externalId');
      if (selected.has('jiraHistory') && jiraIssueHistory(issue, { forSync: true }) === undefined) {
        add(issuePath + '/changelog', 'unmapped', 'jiraHistory');
        rules.changelog = mapped('externalId');
      } else {
        rules.changelog = mapped('jiraHistory', true);
      }
    }
    if (workPackages) {
      const plan = openProjectDetails?.planningByIssue?.get(String(issue.id));
      for (const [key, field] of [
        ['sprint', 'sprint'],
        [Object.hasOwn(issue._links || {}, 'targetVersions') ? 'targetVersions' : 'version', 'releases'],
      ]) {
        if (!selected.has(field)) continue;
        rules._links[key] = plan && Object.hasOwn(plan, field)
          ? { ...mapped(field, true), includeEmpty: true }
          : { reason: 'unmapped' };
      }
      const task = workPackageTasks.get(String(issue.id));
      if (task && selected.has('labels')) {
        const links = issue._links || {};
        const target = Object.hasOwn(links, 'targetVersions') ? 'targetVersions' : 'version';
        for (const [key, field] of [
          ['observedInVersions', 'observedVersionLabels'],
          ['labels', 'openProjectLabels'],
          ['categories', 'openProjectCategoryLabels'],
          ...(!selected.has('releases') ? [[target, 'openProjectTargetVersionLabels']] : []),
        ]) {
          if (!Object.hasOwn(links, key)) continue;
          if (key === 'categories' && timeMappings.category && selected.has('category')) {
            add(issuePath + '/_links/categories', rules._links.categories.reason || 'converted', 'category');
          }
          if (Array.isArray(task[field])) {
            rules._links[key] = { ...mapped('labels', true), includeEmpty: true };
          } else {
            rules._links[key] = { reason: 'unmapped' };
            if (task.partialOpenProjectLabels?.[field]?.length) add(issuePath + '/_links/' + key, 'converted', 'labels');
          }
        }
      }
      for (const key of openProjectDetails?.scalarFieldKeys?.get(index) || []) {
        rules[key] = { ...mapped('openProjectHierarchy'), includeEmpty: true };
      }
      for (const key of openProjectDetails?.hierarchyLinkKeys?.get(index) || []) {
        rules._links[key] = mapped('openProjectHierarchy', true);
      }
    }
    if (type === 'openproject') {
      if (timeMappings.customFieldObjects) {
        const records = openProjectTextValue(issue, 'customFieldObjects');
        if (records !== undefined) {
          const recordKeys = Object.keys(JSON.parse(records));
          const sourceKeys = recordKeys.filter(key => isOpenProjectCustomFieldObjectRecord(key, issue[key]));
          for (const key of sourceKeys) rules[key] = mapped('customFieldObjects', true);
          if (Object.hasOwn(issue, 'customFieldObjects') && (!recordKeys.length || sourceKeys.length < recordKeys.length)) {
            rules.customFieldObjects = mapped('customFieldObjects', true);
          }
        }
      }
      for (const [field, { link }] of Object.entries({ ...OPENPROJECT_VERSION_REFERENCE_FIELDS,
        labelReferences: { link: 'labels' },
      })) {
        const value = openProjectTextValue(issue, field);
        if (Object.hasOwn(issue, field)) {
          rules[field] = value === undefined ? { reason: 'unmapped' }
            : mapped(timeMappings[field] ? field : 'custom_fields', true);
          continue;
        }
        const links = issue._links || {};
        const key = link === 'targetVersions' && !Object.hasOwn(links, link) ? 'version' : link;
        if (timeMappings[field] && selected.has(field) && Object.hasOwn(links, key)) {
          add(issuePath + '/_links/' + key, value === undefined ? 'unmapped' : 'converted', field);
        }
      }
    }
    if (workPackages && selected.has('attachments') && !Object.hasOwn(issue._embedded || {}, 'attachments')) {
      add(issuePath + '/_embedded/attachments', 'unmapped', 'attachments');
    }
    if (workPackages && commentCounts) {
      const activities = issue._embedded?.activities;
      const rows = Array.isArray(activities) ? activities : activities?.elements;
      if (Array.isArray(rows)) {
        const mirrored = commentCounts.get(String(issue.id)) || 0;
        const path = `${issuePath}/_embedded/activities`;
        add(path, 'converted', 'comments', mirrored);
        add(path, 'excluded-item', 'comments', rows.length - mirrored);
        rules._embedded.activities = mapped('externalId');
      }
    }
    inspect(issue, rules, issuePath);
  }
  if (workPackages) {
    const timeEntries = openProjectDetails?.timeEntries;
    if (timeEntries) {
      const mirrored = [...timeEntries.values()].reduce((count, data) => count + data.entries.length, 0);
      add('/timeEntries', 'converted', 'timeEntries', mirrored);
      add('/timeEntries', 'excluded-item', 'timeEntries', raw.timeEntries.length - mirrored);
    }
    // The collection's counters are transport state (server/lib/listSyncFetch.js).
    inspect(raw, { _type: mapped('externalId'), total: mapped('externalId'), count: mapped('externalId'),
      pageSize: mapped('externalId'), offset: mapped('externalId'), _embedded: { elements: mapped('externalId') },
      openProjectPlanningLookup: mapped('externalId'),
      ...(timeEntries ? { timeEntries: mapped('externalId') } : {}) }, '');
  } else if (!Array.isArray(raw)) {
    // Pagination counters/tokens are transport state, not issue data. Other
    // envelope extensions remain visible in the report.
    const envelope = { issues: mapped('externalId'), startAt: mapped('externalId'),
      maxResults: mapped('externalId'), total: mapped('externalId'), isLast: mapped('externalId'),
      nextPageToken: mapped('externalId'), board: { name: mapped('board.name') },
      // WeKan's own Jira export saying its text is Markdown (jiraWikiMarkup.js).
      wekanTextFormat: mapped('externalId'), jiraStartDateFieldId: mapped('externalId'),
      // Which field is the Sprint (server/lib/listSyncFetch.js), not issue data.
      ...(sprintField ? { schema: mapped('externalId') } : {}) };
    if (type === 'jira') {
      const planning = sourceProjectPlanning('jira', raw, ['sprint', 'releases']);
      for (const [key, field, total, converted] of [
        ['jiraProjectComponents', 'labels', raw.jiraProjectComponents?.size, raw.jiraProjectComponents?.size],
        ['jiraProjectVersions', 'releases', raw.jiraProjectVersions?.length, planning.filter(record => record.kind === 'release').length],
        ['jiraProjectSprints', 'sprint', raw.jiraProjectSprints?.length, planning.filter(record => record.kind === 'sprint').length],
      ]) {
        const path = '/' + key;
        const unavailable = key + 'Unavailable';
        envelope[key] = envelope[unavailable] = mapped('externalId');
        if (selected.has(field)) {
          add(path, 'converted', field, converted || 0);
          add(path, 'unmapped', field, (total || 0) - (converted || 0));
          if (raw[unavailable] === true) add(path, 'unmapped', field);
        } else {
          add(path, 'excluded', field, total || 0);
        }
      }
    }
    inspect(raw, envelope, '');
  }
  return { rows: [...rows.values()].sort((a, b) => a.path.localeCompare(b.path) || a.reason.localeCompare(b.reason)),
    occurrences, omittedOccurrences, excludedItems, sourceItems: issues.length,
    truncated: omittedOccurrences > 0 || shortenedPaths };
}
module.exports = { describeSyncSourceCoverage };
