import { restorePortableAttachmentComment, restorePortableAttachmentLinks } from './lib/portableAttachments';
import { isPersonWipLimit } from '/models/lib/boardFlowPolicies';
import { LIST_COLORS, SWIMLANE_COLORS } from '/models/metadata/colors';
import { jiraIssueHistory } from '/models/lib/jiraIssueHistory';
import { membersMode, membersMappingFor } from '/models/lib/importMembersMode';
import { adfPlainText } from './lib/externalParsers';
import { jiraWikiBaseUrl, jiraTextToMarkdown, jiraTextIsMarkdown, linkImportedJiraAttachments, jiraWikiAttachmentNameKey } from './lib/jiraWikiMarkup';
import { Meteor } from 'meteor/meteor';
import { ReactiveCache } from '/imports/reactiveCache';
import Activities from '/models/activities';
import Boards from './boards';
import Cards from '/models/cards';
import CustomFields from '/models/customFields';
const { jiraTimeTracking, JIRA_ESTIMATE_FIELDS } = require('./lib/jiraTimeTracking');
const { jiraListOrder, jiraImportListName, jiraScrumMetadata, jiraScrumListCategories } = require('./lib/jiraScrumMetadata');
const { validateJiraEstimateMapping, jiraEstimateValue } = require('./lib/jiraEstimateMapping');
const { jiraProjectComponents, mapJiraComponentPeople } = require('./lib/jiraProjectComponents');
const { jiraScrumPlanning } = require('./lib/jiraScrumPlanning');
const { jiraProjectCategory } = require('./lib/jiraProjectCategory');
const { jiraProjectIdentity } = require('./lib/jiraProjectIdentity');
const { jiraProjectStatuses } = require('./lib/jiraProjectStatuses');
const { statusIdsByList, importedStatusHint, importedSyncCard } = require('./lib/importSyncMappings');
const { normalizeScrumTransfer } = require('./lib/scrumTransfer');
import Lists from '/models/lists';
import Swimlanes from '/models/swimlanes';
import Rules from '/models/rules';
import Triggers from '/models/triggers';
import Actions from '/models/actions';
import { plannedBoardFields, writeImportedEntity } from '/models/lib/importPipeline';
import {
  insertImportedChecklists,
  insertImportedComments,
  recordImportLosses,
} from '/models/lib/importedCardChildren';
import {
  importedBlockedFlow,
  importedBoardAppearance,
  importedChecklists,
  importedContainerColors,
  importedListLimits,
  importedListFlow,
  importedComment,
  threadImportedComments,
  importedCustomFieldValues,
  planImportedCustomFields,
} from '/models/lib/importedTaskPlan';
import { JIRA_VOTES_FIELD, jiraDescriptionWithLinks, jiraImportTitle, jiraIssueExtras, jiraPageWarnings, jiraPortableLabelColors, jiraPortableSwimlane, planJiraCustomFields } from '/models/lib/jiraIssueExtras';
import { getImportExportSecuritySettings } from '/models/lib/importExportSecurity';
import { jiraGetMembersToMap } from '/models/lib/jiraMembersMapper';
import { assertJiraImportVisibility } from '/models/lib/jiraImportVisibility';
import { normalizeDependency } from '/models/metadata/dependencies';
import { jiraIssueDependency, jiraIssueReferenceResolver } from './lib/jiraIssueDependencies';

// Creates a WeKan board from a Jira export.
//
// Jira has no single "board JSON" like Trello. This importer accepts the JSON
// produced by the Jira Cloud REST search API (or a hand-assembled equivalent):
//
//   {
//     "board":   { "name": "..." },              // optional
//     "issues":  [ { "key": "PROJ-1", "fields": {
//                     "summary", "description", "status": { "name" },
//                     "labels": [], "assignee": { "accountId"|"name"|"emailAddress" },
//                     "duedate", "created", "updated" } } ],
//     "automationRules": [ { "title", "trigger": {...}, "action": {...} } ]  // optional
//   }
//
// Issue statuses become lists (the Jira workflow columns), each issue becomes a
// card, Jira labels become board labels, and recognizable automation rules are
// mapped to WeKan rules (best effort).
// The sign-in an import was given for its attachment files
// (models/lib/importAttachmentAuth.js), beside the creator rather than on it.
const attachmentAuth = new WeakMap();

export class JiraCreator {
  constructor(data) {
    this._nowDate = new Date();
    if (data && data.attachmentAuth) attachmentAuth.set(this, data.attachmentAuth);
    // Files that could not be downloaded, for the loss report.
    this.attachmentLosses = [];
    // Who the file's people become - chosen users, placeholders, or the
    // person importing - the same for every source (models/lib/importMembersMode.js).
    this.membersMode = membersMode(data);
    this.includePeople = !data?.importFields?.length || data.importFields.includes('people');
    this.includePeopleReferences = this.includePeople;
    this.includeDescription = !data?.importFields?.length || data.importFields.includes('description');
    this.includeLabels = !data?.importFields?.length || data.importFields.includes('labels');
    this.includeDates = !data?.importFields?.length || data.importFields.includes('dates');
    this.includeAttachments = !data?.importFields?.length || data.importFields.includes('attachments');
    this.includeChecklists = !data?.importFields?.length || data.importFields.includes('checklists');
    this.includeSubtasks = !data?.importFields?.length || data.importFields.includes('subtasks');
    this.includeDependencies = !data?.importFields?.length || data.importFields.includes('dependencies');
    this.includeCustomFields = !data?.importFields?.length || data.importFields.includes('custom-fields');
    this.includeProjectPlanning = !data?.importFields?.length || data.importFields.includes('scrum');
    this.includeComments = !data?.importFields?.length || data.importFields.includes('comments');
    this.members = membersMappingFor(data, () => Meteor.userId());
    // Imported names are data, including names such as "constructor".
    this.lists = Object.create(null);
    this.swimlanes = new Map();
    // #3392: Jira issue key -> new card id, for mapping issue links to
    // card-to-card dependencies ("Red Strings") after all cards are created.
    this.cardsByKey = Object.create(null);
    this.timeFields = {};
  }

  _now(dateString) {
    if (dateString) return new Date(dateString);
    if (!this._nowDate) this._nowDate = new Date();
    return this._nowDate;
  }

  _user(jiraUserId) {
    if (jiraUserId && this.members[jiraUserId]) return this.members[jiraUserId];
    return Meteor.userId();
  }

  _issues(data) {
    if (Array.isArray(data)) return data;
    return data.issues || [];
  }

  // Comments, sub-tasks, parent, custom fields and extra labels of one issue
  // (models/lib/jiraIssueExtras.js), computed once per issue.
  _extras(data, issue) {
    if (!this.extras) this.extras = new Map();
    if (!this.extras.has(issue)) {
      // #6792: the issue keys of the file, collected once. Rebuilding this
      // set for every issue made a large export quadratic.
      if (!this.importedKeys) this.importedKeys = new Set(this._issues(data).map(i => i && i.key).filter(Boolean));
      const importedKeys = this.importedKeys;
      this.resolveIssueReference ??= jiraIssueReferenceResolver(this._issues(data));
      const skipFields = [...(this.estimateMapping ? [this.estimateMapping.estimateFieldId] : []),
        ...(this.planning ? this.planning.skipFields : [])];
      this.extras.set(issue, jiraIssueExtras(issue, {
        names: data?.names ?? {}, schema: data?.schema, importedKeys, skipFields, resolveReference: this.resolveIssueReference,
        markdown: jiraTextIsMarkdown(data), textMarkdown: data?.jiraXmlExport === true, includePeopleReferences: this.includePeopleReferences, includeDates: this.includeDates,
      }));
    }
    return this.extras.get(issue);
  }

  async createBoard(data) {
    const title =
      (data.board && data.board.name) ||
      (this._issues(data)[0] &&
        this._issues(data)[0].fields &&
        this._issues(data)[0].fields.project &&
        this._issues(data)[0].fields.project.name) ||
      `Imported Jira Board ${this._now()}`;

    const projectCategory = this.includeDescription && jiraProjectCategory(data.board?.projectCategory);
    const projectIdentity = this.includeDescription && jiraProjectIdentity(data.board?.projectIdentity);
    const projectStatuses = this.includeProjectPlanning ? jiraProjectStatuses(data.jiraProjectStatuses) : [];
    const appearance = jiraTextIsMarkdown(data) ? importedBoardAppearance(data, this.includeDescription) : {};
    const { announcement, ...theme } = appearance;
    const boardToCreate = {
      ...(projectCategory ? { jiraProjectCategory: projectCategory } : {}),
      ...(projectIdentity ? { jiraProjectIdentity: projectIdentity } : {}),
      ...(projectStatuses.length ? { jiraProjectStatuses: projectStatuses } : {}),
      ...(jiraTextIsMarkdown(data) ? {
        ...(typeof data.wekanAllowsListPolicies === 'boolean' ? { allowsListPolicies: data.wekanAllowsListPolicies } : {}),
        ...(typeof data.wekanAllowsSplitLists === 'boolean' ? { allowsSplitLists: data.wekanAllowsSplitLists } : {}),
        ...(isPersonWipLimit(data.wekanPersonWipLimit) ? { personWipLimit: data.wekanPersonWipLimit } : {}),
      } : {}),
      ...(jiraTextIsMarkdown(data) && this._issues(data).some(issue => issue?.wekanBlocked === true)
        ? { allowsBlockedOnCard: true, allowsBlockedOnMinicard: true } : {}),
      ...plannedBoardFields(this),
      ...(this.includeDescription && typeof data.board?.description === 'string' && data.board.description.trim()
        ? { description: data.board.description } : {}),
      archived: false,
      color: 'belize',
      ...theme,
      ...(announcement ? { announcement: {
        ...announcement, updatedAt: announcement.updatedAt ? new Date(announcement.updatedAt) : this._now(),
      } } : {}),
      createdAt: this._now(),
      labels: [],
      members: [
        {
          userId: Meteor.userId(),
          wekanId: Meteor.userId(),
          isActive: true,
          isAdmin: true,
          isNoComments: false,
          isCommentOnly: false,
          swimlaneId: false,
        },
      ],
      modifiedAt: this._now(),
      permission: 'private',
      slug: 'board',
      stars: 0,
      title,
    };
    for (const userId of this.peoplePlaceholderIds || []) {
      boardToCreate.members.push({ userId, wekanId: userId, isActive: false, isAdmin: false,
        isNoComments: false, isCommentOnly: false, swimlaneId: false });
    }

    // Jira labels, priorities, components and fix versions => board labels.
    const labelNames = new Set(this.includeLabels && Array.isArray(data.board?.labels)
      ? data.board.labels.filter(name => typeof name === 'string' && name.trim()).map(name => name.trim()) : []);
    for (const issue of this.includeLabels ? this._issues(data) : []) {
      const labels = (issue.fields && issue.fields.labels) || [];
      labels.forEach(l => labelNames.add(l));
      this._extras(data, issue).tags.forEach(t => labelNames.add(t));
    }
    const components = jiraProjectComponents(this.includeLabels ? data.jiraProjectComponents : []);
    if (this.includePeople && this.membersMode === 'map' && Array.isArray(data.jiraProjectComponents)) {
      const handled = new Set();
      for (const record of data.jiraProjectComponents) {
        const name = typeof record?.name === 'string' ? record.name.trim() : '';
        if (!components.has(name) || handled.has(name)) continue;
        handled.add(name);
        Object.assign(components.get(name), mapJiraComponentPeople(record, this.members, 'jira'));
      }
    }
    for (const name of components.keys()) labelNames.add(name);
    const labelColors = this.includeLabels ? jiraPortableLabelColors(data) : new Map();
    for (const name of labelNames) {
      const component = components.get(name);
      boardToCreate.labels.push({ _id: Random.id(6), color: labelColors.get(name) || 'black', name,
        ...(component && Object.keys(component).length ? { jiraComponent: component } : {}) });
    }

    const boardId = await Boards.direct.insertAsync(boardToCreate);
    await Activities.direct.insertAsync({
      activityType: 'importBoard',
      boardId,
      createdAt: this._now(),
      source: { id: boardId, system: 'Jira' },
      userId: this._user(),
    });
    return boardId;
  }

  async createSwimlanes(data, boardId) {
    const markdown = jiraTextIsMarkdown(data);
    const titles = new Set(markdown && Array.isArray(data.wekanSwimlanes)
      ? data.wekanSwimlanes.map(jiraPortableSwimlane).filter(Boolean) : []);
    for (const issue of this._issues(data)) {
      titles.add((markdown && jiraPortableSwimlane(issue.wekanSwimlane)) || 'Default');
    }
    if (!titles.size) titles.add('Default');
    const colors = importedContainerColors(markdown && data.wekanSwimlaneColors, SWIMLANE_COLORS);
    let sort = 1;
    for (const title of titles) {
      const id = await Swimlanes.direct.insertAsync({ archived: false, boardId, createdAt: this._now(), title, sort, ...colors.get(title) });
      this.swimlanes.set(title, id);
      sort += 1;
    }
  }

  async createLists(data, boardId) {
    const portable = jiraTextIsMarkdown(data);
    const categories = jiraScrumListCategories(this._issues(data), portable,
      this.includeProjectPlanning ? data.wekanListCategories : undefined);
    let sort = 0;
    const statusNames = new Set(portable && Array.isArray(data.wekanLists)
      ? data.wekanLists.filter(name => typeof name === 'string' && name.trim()) : []);
    for (const issue of this._issues(data)) statusNames.add(jiraImportListName(issue, portable));
    const activeStatuses = new Set(this._issues(data).filter(issue => !jiraTextIsMarkdown(data) || issue.wekanArchived !== true)
      .map(issue => jiraImportListName(issue, portable)));
    const archived = new Set(Array.isArray(data?.wekanArchivedSprintSnapshotLists)
      ? data.wekanArchivedSprintSnapshotLists.filter(name => !activeStatuses.has(name)) : []);
    for (const name of this.planning?.historicalListNames || []) statusNames.add(name);
    for (const name of this.planning?.reconstructedHistoricalListNames || []) archived.add(name);
    const colors = importedContainerColors(portable && data.wekanListColors, LIST_COLORS, true);
    const limits = importedListLimits(portable && data.wekanListLimits);
    const flow = importedListFlow(portable && data.wekanListFlow);
    const importedStatuses = this.importSyncSource && !portable
      ? statusIdsByList(this._issues(data).map(issue =>
        [jiraImportListName(issue, false), issue.fields?.status?.id]))
      : new Map();
    for (const statusName of jiraListOrder(statusNames, categories, portable)) {
      const listId = await Lists.direct.insertAsync({
        archived: archived.has(statusName),
        boardId,
        createdAt: this._now(),
        title: statusName,
        ...importedStatusHint(this.importSyncSource, importedStatuses.get(statusName)),
        ...colors.get(statusName),
        ...limits.get(statusName),
        ...flow.get(statusName),
        ...(categories.has(statusName) ? { scrum: { category: categories.get(statusName) }, scrumRevision: 1 } : {}),
        sort,
      });
      this.lists[statusName] = listId;
      sort += 1;
    }
  }

  async createTimeFields(data, boardId) {
    // Mapped estimates belong to Scrum planning, including historical snapshots.
    if (this.estimateMapping) {
      const { estimateFieldId, estimateUnit } = this.estimateMapping;
      this.estimateFieldId = await CustomFields.direct.insertAsync({
        boardIds: [boardId], name: `Jira estimate (${estimateUnit})`, type: 'number',
        settings: { jiraEstimateFieldId: estimateFieldId, jiraEstimateUnit: estimateUnit },
        showOnCard: false, automaticallyOnCard: false, alwaysOnCard: false, showLabelOnMiniCard: false,
      });
      await Boards.direct.updateAsync(boardId, { $set: { scrum: { estimateSource: 'customField',
        estimateCustomFieldId: this.estimateFieldId, estimateUnit }, scrumRevision: 1 } });
    }
    if (!this.includeCustomFields) return;
    const values = this._issues(data).map(issue => jiraTimeTracking(issue.fields));
    for (const field of JIRA_ESTIMATE_FIELDS) {
      if (!values.some(value => value[field.key] !== undefined)) continue;
      this.timeFields[field.key] = await CustomFields.direct.insertAsync({
        boardIds: [boardId], name: field.name, type: 'number', settings: { jiraTimeField: field.key },
        showOnCard: false, automaticallyOnCard: false, alwaysOnCard: false,
        showLabelOnMiniCard: false,
      });
    }
  }

  async createCards(data, boardId) {
    const board = await ReactiveCache.getBoard(boardId);
    const issues = this._issues(data);
    const extras = issues.map(issue => this._extras(data, issue));
    const fieldPlan = this.includeCustomFields ? planJiraCustomFields(extras, data).fields : [];
    const fieldIds = {};
    for (const field of fieldPlan) {
      fieldIds[field.name] = await writeImportedEntity(CustomFields, {
        boardIds: [boardId], name: field.name, type: field.type, settings: field.settings || {},
        showOnCard: false, automaticallyOnCard: false, alwaysOnCard: false,
        showLabelOnMiniCard: false, ...field.display, createdAt: this._now(),
      });
    }
    const labelColors = this.includeLabels ? jiraPortableLabelColors(data) : new Map();
    for (let index = 0; index < issues.length; index += 1) {
      const issue = issues[index];
      const extra = extras[index];
      const fields = issue.fields || {};
      const statusName = jiraImportListName(issue, jiraTextIsMarkdown(data));
      const cardToCreate = {
        archived: (jiraTextIsMarkdown(data) || data.jiraPostgresExport === true) && issue.wekanArchived === true,
        boardId,
        dateLastActivity: this._now(),
        // ADF from Cloud's API v3; wiki markup from Server, Data Center and v2.
        description: this.includeDescription ? jiraTextToMarkdown(fields.description, adfPlainText,
          { markdown: jiraTextIsMarkdown(data) || data?.jiraXmlExport === true, baseUrl: jiraWikiBaseUrl(issue) }) : '',
        listId: this.lists[statusName],
        swimlaneId: this.swimlanes.get((jiraTextIsMarkdown(data) && jiraPortableSwimlane(issue.wekanSwimlane)) || 'Default'),
        // Search order, which is the JQL's ORDER BY.
        sort: index,
        title: jiraImportTitle(issue, jiraTextIsMarkdown(data)),
        ...(jiraTextIsMarkdown(data) ? {} : importedSyncCard(this.importSyncSource, issue.key)),
        userId: this._user(),
        labelIds: [],
      };
      // A generated link footer must not appear to be a local edit eligible
      // for write-back. Leave those descriptions for normal first-read review.
      if (cardToCreate.syncSourceType === 'jira') {
        cardToCreate.syncLastSource = {
          title: cardToCreate.title,
          ...(this.includeDescription && !extra.remoteLinks.length && Object.hasOwn(fields, 'description')
            ? { description: cardToCreate.description } : {}),
        };
      }
      if (extra.cardKind) cardToCreate.cardKind = extra.cardKind;
      if (extra.color) cardToCreate.color = extra.color;
      const blockedFlow = importedBlockedFlow(extra.blocked, extra.blocked_reason);
      if (blockedFlow) cardToCreate.flow = blockedFlow;
      if (extra.splitDone && cardToCreate.listId) {
        cardToCreate.flow = { ...cardToCreate.flow, splitDoneListId: cardToCreate.listId };
      }
      // The issue's web links (GET /issue/<key>/remotelink), under its text.
      if (this.includeDescription && extra.remoteLinks.length) {
        cardToCreate.description = jiraDescriptionWithLinks(cardToCreate.description, extra.remoteLinks);
        cardToCreate.jiraRemoteLinks = extra.remoteLinks;
      }
      // Watchers who are mapped to WeKan users.
      const watchers = [...new Set(extra.watchers.map(key => this.members[key]).filter(Boolean))];
      if (this.includePeople && watchers.length) cardToCreate.watchers = watchers;
      if (this.includePeople && this.membersMode !== 'me') {
        const voters = [...new Set(extra.voters.filter(key => Object.hasOwn(this.members, key))
          .map(key => this.members[key]))];
        if (voters.length) cardToCreate.vote = { question: JIRA_VOTES_FIELD, positive: voters, public: true, end: this._now() };
      }
      if (this.includeComments) {
        const history = jiraIssueHistory(issue);
        if (history?.length) {
          cardToCreate.jiraIssueHistory = this.includePeople ? history : history.map(({ author, ...event }) => event);
        }
      }
      const time = jiraTimeTracking(fields);
      const { card: scrum } = jiraScrumMetadata(fields);
      if (Object.keys(scrum).length) {
        cardToCreate.scrum = scrum;
        cardToCreate.scrumRevision = 1;
      }
      if (this.includeDates) {
        for (const [field, value] of Object.entries(extra.cardDates || {})) cardToCreate[field] = new Date(value);
        if (extra.recurrence) {
          cardToCreate.recurrenceInterval = extra.recurrence;
          cardToCreate.lastRecurrenceAt = this._now();
        }
        if (time.spent !== undefined) cardToCreate.spentTime = time.spent;
        else if (extra.worklogs.length) cardToCreate.spentTime = extra.worklogs.reduce((sum, w) => sum + w.seconds, 0) / 3600;
        if (fields.created) cardToCreate.createdAt = this._now(fields.created);
        if (fields.duedate) cardToCreate.dueAt = this._now(fields.duedate);
        if (typeof extra.dueComplete === 'boolean') cardToCreate.dueComplete = extra.dueComplete;
        if (fields.updated) cardToCreate.modifiedAt = this._now(fields.updated);
      }
      cardToCreate.customFields = JIRA_ESTIMATE_FIELDS
        .filter(field => time[field.key] !== undefined && this.timeFields[field.key])
        .map(field => ({ _id: this.timeFields[field.key], value: time[field.key] }));
      const estimate = jiraEstimateValue(fields, this.estimateMapping);
      if (estimate !== undefined) cardToCreate.customFields.push({ _id: this.estimateFieldId, value: estimate });
      importedCustomFieldValues(extra, fieldPlan)
        .forEach(({ name, value }) => cardToCreate.customFields.push({ _id: fieldIds[name], value }));
      // Jira's REPORTER is WeKan's "Requested By": the person who asked for the
      // work, as opposed to the assignee who does it. It is a free-text field
      // here, so it takes the display name rather than needing a mapped user -
      // which is what makes it survive an import from a Jira nobody on this
      // board has an account on.
      const reporter = fields.reporter;
      if (this.includePeople && reporter) {
        cardToCreate.requestedBy = reporter.displayName || reporter.name
          || reporter.emailAddress || reporter.accountId || '';
      }

      // Labels.
      for (const labelName of this.includeLabels ? new Set([...(fields.labels || []), ...extra.tags]) : []) {
        const label = board.getLabel(labelName, labelColors.get(labelName) || 'black');
        if (label) cardToCreate.labelIds.push(label._id);
      }
      // Assignee => member (when mapped).
      const assignee = fields.assignee;
      if (this.includePeople && assignee) {
        const key = assignee.accountId || assignee.name || assignee.emailAddress;
        if (key && this.members[key]) {
          cardToCreate.members = [this.members[key]];
        }
      }
      const cardId = await writeImportedEntity(Cards, cardToCreate, {
        preserveModifiedAt: true,
        preserveEmptyStrings: !!cardToCreate.syncLastSource,
      });
      if (issue.key) this.cardsByKey[issue.key] = cardId;
      if (this.includeChecklists) await insertImportedChecklists(importedChecklists(extra.checklists, this.members), { boardId, cardId, now: this._now() });
      const files = await this.createAttachments(this.includeAttachments ? extra.attachments : [], {
        boardId, cardId, key: issue.key || String(index),
      });
      // !name.png! of the markup: the imported file of that name.
      const { generateUniversalAttachmentUrl } = require('/models/lib/universalUrlGenerator');
      const urls = Object.fromEntries(Object.entries(files).flatMap(([name, id]) => id ? [[name, generateUniversalAttachmentUrl(id)]] : []));
      const linkOptions = { baseUrl: jiraWikiBaseUrl(issue) };
      if (this.includeComments) {
        const comments = extra.comments.map(c => importedComment(c, this.members)).filter(Boolean)
          .map(comment => {
            const restored = restorePortableAttachmentComment(comment, urls);
            return { ...restored, text: linkImportedJiraAttachments(restored.text, urls, linkOptions) };
          });
        await insertImportedComments(threadImportedComments(comments), { boardId, cardId, now: this._now(), importerId: this._user() });
      }
      if (this.includeDates) await this.createTimeEntries(extra.worklogs, { boardId, cardId, spentTime: cardToCreate.spentTime });
      if (Object.keys(urls).length) {
        const description = linkImportedJiraAttachments(restorePortableAttachmentLinks(cardToCreate.description, urls), urls, linkOptions);
        if (description !== cardToCreate.description) {
          // Rewritten attachment URLs are generated locally, not user edits.
          await Cards.direct.updateAsync(cardId, {
            $set: { description },
            ...(cardToCreate.syncLastSource ? { $unset: { 'syncLastSource.description': 1 } } : {}),
          }, { getAutoValues: false });
        }
      }
    }
    // Sub-tasks and child issues imported together keep their parent; a
    // legacy Epic Link names the card's epic the same way.
    for (let index = 0; index < issues.length; index += 1) {
      const parentKey = (this.includeSubtasks ? extras[index].parentKey : undefined)
        || (this.includeProjectPlanning ? this.planning?.epicParents[issues[index].key] : undefined);
      const parentId = parentKey && this.cardsByKey[parentKey];
      const cardId = this.cardsByKey[issues[index].key];
      if (parentId && cardId && parentId !== cardId) {
        await Cards.direct.updateAsync(cardId, { $set: { parentId } }, { getAutoValues: false });
      }
    }
  }

  // #3392: best-effort mapping of Jira issue links to card-to-card dependencies
  // ("Red Strings"). Jira link type names are matched loosely: "blocks" maps to
  // blocks / is-blocked-by; "Duplicate" maps to duplicates / is-duplicated-by.
  // Other configured link names retain the existing related-to fallback.
  async createDependencies(data) {
    const issues = this._issues(data);
    const resolveReference = this.resolveIssueReference ?? jiraIssueReferenceResolver(issues);
    for (const issue of issues) {
      const fromId = this.cardsByKey[issue.key];
      if (!fromId) continue;
      const links = (issue.fields || {}).issuelinks || [];
      const deps = [];
      for (const link of links) {
        const dependency = jiraIssueDependency(link, resolveReference);
        if (!dependency) continue;
        const { ref: targetKey, type: depType } = dependency;
        const toId = this.cardsByKey[targetKey];
        if (!toId || toId === fromId) continue;
        if (deps.find(d => d.cardId === toId)) continue;
        deps.push(normalizeDependency({ cardId: toId, type: depType }));
      }
      if (deps.length) {
        await Cards.direct.updateAsync(fromId, {
          $set: { cardDependencies: deps },
        }, { getAutoValues: false });
      }
    }
  }

  // Best-effort: import automation rules that already use, or closely resemble,
  // the WeKan { title, trigger, action } shape. Jira's native automation export
  // is proprietary; rules that cannot be mapped are skipped.
  async createRules(data, boardId) {
    const rules = data.automationRules || [];
    let imported = 0;
    for (const r of rules) {
      if (!r || !r.trigger || !r.action) continue;
      const triggerId = await Triggers.insertAsync({ ...r.trigger, boardId });
      const actionId = await Actions.insertAsync({ ...r.action, boardId });
      await Rules.insertAsync({
        title: r.title || 'Imported Jira rule',
        triggerId,
        actionId,
        boardId,
      });
      imported += 1;
    }
    return imported;
  }

  // The planning data, written as a native Scrum import is: sprints and
  // releases under new ids, each card's sprint, release and backlog rank, and
  // the board's Scrum settings (server/lib/scrumTransferImport.js).
  async createScrumPlanning(boardId) {
    if (!this.planning || !this.planning.transfer) return;
    const { importScrumTransfer } = require('/server/lib/scrumTransferImport');
    // Lists by status name: a closed sprint's snapshot rows name the list of
    // each issue's status then (jiraScrumPlanning.js closedSprintRecords).
    await importScrumTransfer({ cards: this.cardsByKey, lists: this.lists, swimlanes: {}, members: {},
      customFields: this.estimateFieldId ? { 'jira-estimate': this.estimateFieldId } : {} },
    { scrumTransfer: this.planning.transfer }, boardId);
  }

  // The issue's files, from Jira's attachment content address: through the
  // import's SSRF guard (every hop validated, the sign-in dropped on Jira's
  // redirect to its media store) and written like every upload, into Admin
  // Panel / Attachments / Default Storage. One that cannot be fetched is a
  // loss of the import, never fatal.
  async createAttachments(attachments, { boardId, cardId, key }) {
    const files = Object.create(null);
    if (!Meteor.isServer || !Array.isArray(attachments) || !attachments.length) return files;
    const Attachments = require('/models/attachments').default;
    const { downloadImportAttachment } = require('/models/lib/importAttachmentDownload');
    // Count source filenames before downloads so a partial import cannot make
    // an ambiguous wiki reference appear to identify the surviving copy.
    const names = new Map();
    const urls = new Map();
    for (const { name, ambiguousName, url } of attachments) {
      const filename = jiraWikiAttachmentNameKey(name);
      if (filename) names.set(filename, (names.get(filename) || 0) + (ambiguousName ? 2 : 1));
      if (url) urls.set(url, (urls.get(url) || 0) + 1);
    }
    for (const att of attachments) {
      const lost = reason => this.attachmentLosses.push({ path: `/issues/${key}/attachment`, reason: `${att.name}: ${reason}` });
      try {
        const downloaded = await downloadImportAttachment('jira', att, attachmentAuth.get(this));
        if (downloaded.lost) {
          lost(downloaded.lost);
          continue;
        }
        const fileRef = await Attachments.writeAsync(downloaded.buffer, {
          fileName: att.name || 'attachment',
          type: downloaded.type || 'application/octet-stream',
          userId: this._user(),
          meta: { boardId, cardId, source: 'import' },
        }, true);
        if (!fileRef?._id) continue;
        if (att.reference) files[att.reference] = fileRef._id;
        if (urls.get(att.url) === 1) files[att.url] = fileRef._id;
        const filename = jiraWikiAttachmentNameKey(att.name);
        if (names.get(filename) === 1) files[att.name] = fileRef._id;
      } catch (error) {
        lost(`download failed (${(error && error.message) || error})`);
      }
    }
    return files;
  }

  // Jira's worklog entries as the card's time entries (models/timeEntries.js):
  // the day, who logged it when mapped, and its comment. Time spent that the
  // entries do not account for (an export with only some of them) is one
  // undated entry, as server/timeEntries.js keeps time spent before entries.
  async createTimeEntries(worklogs, { boardId, cardId, spentTime }) {
    if (!Meteor.isServer || !Array.isArray(worklogs) || !worklogs.length) return;
    const TimeEntries = require('/models/timeEntries').default;
    const { jiraTimeEntries } = require('/models/lib/jiraTimeEntries');
    for (const entry of jiraTimeEntries(worklogs, this.members, spentTime)) {
      await TimeEntries.insertAsync({ ...entry, cardId, boardId });
    }
  }

  async create(board, currentBoardId) {
    try { assertJiraImportVisibility(board); }
    catch (error) { throw new Meteor.Error('invalid-jira-visibility', error.message); }
    if (Meteor.isServer && (await getImportExportSecuritySettings()).anonymizeImportUsers) this.includePeopleReferences = false;
    // Validate before archiving a Sandstorm board or creating any documents.
    try { this.estimateMapping = this.includeProjectPlanning ? validateJiraEstimateMapping(board) : null; }
    catch (error) { throw new Meteor.Error('invalid-jira-estimate', error.message); }
    try { jiraScrumListCategories(this._issues(board), jiraTextIsMarkdown(board)); }
    catch (error) { throw new Meteor.Error('invalid-jira-scrum', error.message); }
    for (const issue of this._issues(board)) {
      try { jiraTimeTracking(issue.fields); }
      catch (error) { throw new Meteor.Error('invalid-jira-time', error.message); }
    }
    // Sprints, fix versions, rank and epic links (models/lib/jiraScrumPlanning.js),
    // checked as a native Scrum transfer before anything is written.
    try {
      this.planning = jiraScrumPlanning(board, { estimate: this.estimateMapping
        ? { sourceId: 'jira-estimate', unit: this.estimateMapping.estimateUnit, mapping: this.estimateMapping } : null,
      includeProjectPlanning: this.includeProjectPlanning, sourceUrl: this.importSyncSource?.url });
      if (this.planning.transfer) normalizeScrumTransfer(this.planning.transfer);
    } catch (error) { throw new Meteor.Error('invalid-jira-scrum', error.message); }
    if (Meteor.isServer && this.includePeople && this.membersMode !== 'me') {
      const keys = new Set(this._issues(board).flatMap(issue => {
        const { voters, checklists, comments } = this._extras(board, issue);
        const reactionAuthors = this.includeComments ? comments.flatMap(comment => (comment.reactions || [])
          .flatMap(reaction => Array.isArray(reaction?.authors) ? reaction.authors.filter(author => typeof author === 'string') : [])) : [];
        const people = [...voters, ...reactionAuthors];
        return this.includeChecklists
          ? [...people, ...checklists.flatMap(checklist => checklist.items.map(item => item.assignee).filter(Boolean))]
          : people;
      }));
      const automatic = ['username', 'numbered'].includes(this.membersMode);
      if (automatic || keys.size) {
        const people = jiraGetMembersToMap(board, { includeLogin: true }).filter(person => automatic || keys.has(person.id))
          .map(person => ({ key: person.id, name: person.username, username: person.login }));
        const { createImportPlaceholders } = require('/server/lib/importPlaceholderUsers');
        this.peoplePlaceholderIds = await createImportPlaceholders(people, this.members, { source: 'jira', mode: this.membersMode });
      }
    }
    const isSandstorm =
      Meteor.settings && Meteor.settings.public && Meteor.settings.public.sandstorm;
    if (isSandstorm && currentBoardId) {
      const currentBoard = await ReactiveCache.getBoard(currentBoardId);
      await currentBoard.archive();
    }
    const boardId = await this.createBoard(board);
    await this.createSwimlanes(board, boardId);
    await this.createLists(board, boardId);
    if (jiraTextIsMarkdown(board) && Array.isArray(board.wekanLists) && board.wekanLists.includes(board.wekanCommitmentList)) {
      const commitmentListId = this.lists[board.wekanCommitmentList];
      if (commitmentListId) await Boards.updateAsync(boardId, { $set: { commitmentListId } });
    }
    await this.createTimeFields(board, boardId);
    await this.createCards(board, boardId);
    if (this.includeDependencies) await this.createDependencies(board);
    await this.createScrumPlanning(boardId);
    await this.createRules(board, boardId);
    const issues = this._issues(board);
    await recordImportLosses({
      source: 'jira',
      warnings: [...jiraPageWarnings(board), ...(this.includeLabels && board.jiraProjectComponentsUnavailable === true
        ? [{ path: 'board/labels', reason: 'Jira did not allow reading project components.' }] : [])],
      unsupported: [
        ...issues.flatMap(issue => this._extras(board, issue).unsupported),
        ...this.planning.losses,
        ...this.attachmentLosses,
        ...planImportedCustomFields(issues.map(issue => this._extras(board, issue))).unsupported,
      ],
      boardId,
      boardTitle: (board.board && board.board.name) || undefined,
      userId: Meteor.userId(),
    });
    return boardId;
  }
}
