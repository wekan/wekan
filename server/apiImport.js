import { notionBulkCheckpointId, readNotionBulkCheckpoint, writeNotionBulkCheckpoint } from '/server/lib/notionBodyCheckpoints';
// Import from a service's API (models/lib/apiImportServices.js): the import
// page asks what can be imported, then fetches the chosen one; the JSON it
// gets back is imported like a pasted export, through importBoard. The
// credentials come with each call and are never logged. Project imports can
// opt in to retaining them on the server for List Sync setup.
import * as teamworkapi from '/models/lib/apiImport/teamworkapi';
import { Meteor } from 'meteor/meteor';
import { check, Match } from 'meteor/check';
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter';
import { assertImportEnabled } from '/models/lib/importExportSecurity';
import { fetchNotionImportBatches } from '/models/lib/notionImportBatches';
import { pruneImportDocument } from '/models/lib/importParts';
import { apiImportRequest } from '/server/lib/apiImportRequest';
import { ReactiveCache } from '/imports/reactiveCache';
import { MAX_PORTABLE_ATTACHMENT_BYTES } from '/models/lib/portableAttachments';
import { attachmentBytes } from '/server/lib/sandstormGrain';
import { liveAttachments } from '/models/lib/attachmentSoftDelete';
import { Exporter } from '/models/exporter';
import ScrumReleases from '/models/scrumReleases';
import ScrumSprints from '/models/scrumSprints';
import { cardReleaseIds } from '/models/lib/scrum';
import { externalExportScope, parseExportScope } from '/models/lib/exportFields';
import { anonymizeExportIdentities, assertExportEnabled, rewriteMentionsInText } from '/models/lib/importExportSecurity';
import { createOpenProjectWorkPackages, openProjectExportWorkFields, openProjectExportWorkValues, openProjectExportWorkSourceFields, openProjectExportLabelValues, openProjectExportPrincipalFields, openProjectExportScalarFields, openProjectExportChoiceFields, openProjectExportRelationSource, OPENPROJECT_RESPONSIBLE_FIELD, OPENPROJECT_AUTHOR_FIELD } from '/models/lib/openProjectApiExport';
import { openProjectActivity } from '/models/lib/externalExportFormatters';
import { createPlannerTasks, MAX_PLANNER_EXPORT_CARDS } from '/models/lib/plannerApiExport';
import { createJiraIssues, jiraExportCustomFields } from '/models/lib/jiraApiExport';
import { JiraImportVisibilityError, JIRA_VISIBILITY_ERROR } from '/models/lib/jiraImportVisibility';
import { JIRA_ENVIRONMENT_FIELD, jiraDescriptionWithoutLinks, jiraRemoteLinkRecords } from '/models/lib/jiraIssueExtras';
import { JIRA_RESOLUTION_FIELD, JIRA_STATUS_FIELD, JIRA_SYNC_PEOPLE_FIELDS } from '/models/lib/jiraSyncTextFields';
import { secureTransfer } from '/server/lib/secureTransfer';
import * as kanboard from '/models/lib/apiImport/kanboard';
import * as deck from '/models/lib/apiImport/deck';
import * as planeapi from '/models/lib/apiImport/planeapi';
import * as vikunjaapi from '/models/lib/apiImport/vikunjaapi';
import * as planka from '/models/lib/apiImport/planka';
import * as mstodo from '/models/lib/apiImport/mstodo';
import * as onenote from '/models/lib/apiImport/onenote';
import * as teams from '/models/lib/apiImport/teams';
import * as kanbanflow from '/models/lib/apiImport/kanbanflow';
import * as basecamp from '/models/lib/apiImport/basecamp';
import * as confluence from '/models/lib/apiImport/confluence';
import * as youtrackapi from '/models/lib/apiImport/youtrackapi';
import * as focalboardapi from '/models/lib/apiImport/focalboardapi';
import * as zenkit from '/models/lib/apiImport/zenkit';
import * as tasksorgcaldav from '/models/lib/apiImport/tasksorgcaldav';
import * as meistertaskapi from '/models/lib/apiImport/meistertaskapi';
import * as mslistsapi from '/models/lib/apiImport/mslistsapi';
import * as plannerapi from '/models/lib/apiImport/plannerapi';
import * as businessmapapi from '/models/lib/apiImport/businessmapapi';
import * as fizzyapi from '/models/lib/apiImport/fizzyapi';
import * as quireapi from '/models/lib/apiImport/quireapi';
import * as googletasks from '/models/lib/apiImport/googletasks';
import * as azuredevopsapi from '/models/lib/apiImport/azuredevopsapi';
import * as ticktickapi from '/models/lib/apiImport/ticktickapi';
import * as googlekeep from '/models/lib/apiImport/googlekeep';
import * as trellolist from '/models/lib/apiImport/trellolist';
import * as jira from '/models/lib/apiImport/jira';
import * as jirapostgres from '/models/lib/apiImport/jirapostgres';
import * as openproject from '/models/lib/apiImport/openproject';
import * as todoistapi from '/models/lib/apiImport/todoistapi';

import * as linearapi from '/models/lib/apiImport/linearapi';
import * as clickupapi from '/models/lib/apiImport/clickupapi';
import * as asana from '/models/lib/apiImport/asana';
import * as mondayapi from '/models/lib/apiImport/mondayapi';
import * as wrikeapi from '/models/lib/apiImport/wrikeapi';
import * as redmineapi from '/models/lib/apiImport/redmineapi';
import * as notionapi from '/models/lib/apiImport/notionapi';
import * as taiga from '/models/lib/apiImport/taiga';

const { resumableApiImport, apiImportService, boardApiImportService, cleanApiImportCredentials, DIRECT_API_EXPORT_SERVICES } = require('/models/lib/apiImportServices');

const CLIENTS = { confluence, tasksorgcaldav, youtrackapi, focalboardapi, zenkit, azuredevopsapi, planeapi, vikunjaapi, teamworkapi, kanboard, deck, planka, mstodo, onenote, teams, kanbanflow, basecamp, plannerapi, mslistsapi, businessmapapi, fizzyapi, quireapi, meistertaskapi, googletasks, googlekeep, ticktickapi, trellolist, todoistapi, openproject, redmineapi, wrikeapi, mondayapi, asana, clickupapi, linearapi, jira, jirapostgres, taiga, notionapi };
const MAX_ID_LENGTH = 200;

async function prepare(userId, service, credentials) {
  if (!userId) throw new Meteor.Error('error-notAuthorized');
  // Sandstorm reaches other sites only through Powerbox grants.
  if (Meteor.settings?.public?.sandstorm) throw new Meteor.Error('api-import-unavailable', 'Not available in Sandstorm.');
  await assertImportEnabled();
  if (service === 'tasksorgcaldav') await require('/server/lib/transferPolicy').assertTransfer('calendarImport', userId);
  const serviceInfo = apiImportService(service);
  if (!serviceInfo || !CLIENTS[service]) throw new Meteor.Error('api-import-unknown-service');
  if (serviceInfo.adminOnly) {
    const user = await Meteor.users.findOneAsync(userId, { fields: { isAdmin: 1, loginDisabled: 1 } });
    if (user?.isAdmin !== true || user.loginDisabled === true) throw new Meteor.Error('error-notAuthorized');
  }
  try { return cleanApiImportCredentials(service, credentials); }
  catch (error) { throw new Meteor.Error('api-import-credentials', error.message); }
}

// Only the message - origin and status - reaches the page.
const failure = error => error?.error === 'cancelled' ? new Meteor.Error('cancelled') : new Meteor.Error('api-import-failed', String((error && error.message) || error).slice(0, 300));

async function prepareExportComments(boardId, records, user, enabled, readText = comment => comment.text) {
  const { notDeleted } = require('/models/lib/softDelete');
  const recordsByCard = new Map(records.map(record => [record.cardId, record]));
  const sourceComments = enabled && recordsByCard.size ? await ReactiveCache.getCardComments(
    notDeleted({ boardId, cardId: { $in: [...recordsByCard.keys()] } }),
    { sort: { createdAt: 1, _id: 1 }, fields: { cardId: 1, text: 1, openProjectJournal: 1, openProjectActivityDetailLengths: 1 } },
  ) : [];
  const comments = sourceComments.map(comment => ({ cardId: comment.cardId, text: readText(comment) }))
    .filter(comment => typeof comment.text === 'string' && comment.text.trim());
  const anonymized = await anonymizeExportIdentities({ boardId, cards: records, comments, language: user.profile?.language });
  for (const comment of comments) {
    const record = recordsByCard.get(comment.cardId);
    (record.comments ||= []).push({ text: comment.text });
  }
  return anonymized;
}

async function exportSprintReferences(boardId, cards, enabled, system, url) {
  const ids = enabled ? [...new Set(cards.map(card => card.scrum?.sprintId).filter(Boolean))] : [];
  if (!ids.length) return new Map();
  const sprints = await ScrumSprints.find({
    boardId, _id: { $in: ids }, state: { $in: ['planned', 'active'] }, scrumImportPending: { $exists: false },
  }, { fields: { name: 1, provenance: 1 } }).fetchAsync();
  return new Map(sprints.map(({ _id, name, provenance }) => {
    const id = provenance?.recordId;
    const sameServer = provenance?.system === system && provenance.projectId === url;
    return [_id, sameServer && /^[1-9]\d{0,15}$/.test(id) ? { id: String(id) } : { name }];
  }));
}

async function prepareExportAttachments(boardId, records, enabled) {
  if (!enabled || !records.length) return undefined;
  const byCard = new Map(records.map(record => [record.cardId, record]));
  const attachments = await ReactiveCache.getAttachments(liveAttachments({
    'meta.boardId': boardId, 'meta.cardId': { $in: [...byCard.keys()] },
  }), { fields: { _id: 1, name: 1, type: 1, 'meta.cardId': 1 } });
  for (const { _id, name, type, meta } of attachments) {
    const record = byCard.get(meta.cardId);
    if (record) (record.attachments ||= []).push({ id: _id, name, type });
  }
  return (cardId, id) => attachmentBytes(liveAttachments({
    _id: id, 'meta.boardId': boardId, 'meta.cardId': cardId,
  }), MAX_PORTABLE_ATTACHMENT_BYTES);
}

async function prepareExportTimeEntries(boardId, records) {
  if (!records.length) return;
  const byId = new Map(records.map(record => [record.cardId, record]));
  const TimeEntries = require('/models/timeEntries').default;
  const entries = await TimeEntries.find({ boardId, cardId: { $in: [...byId.keys()] },
    openProjectTimeRemovedAt: { $exists: false }, date: { $type: 'string' }, hours: { $gt: 0 } },
  { fields: { cardId: 1, date: 1, hours: 1, jiraStartedAt: 1 }, sort: { date: 1, _id: 1 } }).fetchAsync();
  for (const { cardId, date, hours, jiraStartedAt } of entries) {
    const record = byId.get(cardId);
    (record.timeEntries ||= []).push({ date, hours, ...(jiraStartedAt ? { jiraStartedAt } : {}) });
  }
}

async function prepareScopedApiExport(userId, service, boardId, scope, credentials) {
  if (!userId) throw new Meteor.Error('error-notAuthorized');
  if (Meteor.settings?.public?.sandstorm) throw new Meteor.Error('api-import-unavailable');
  const format = service === 'plannerapi' ? 'planner' : service === 'mslistsapi' ? 'mslists' : service;
  await assertExportEnabled(`export:${format}-api`);
  if (service === 'tasksorgcaldav') await require('/server/lib/transferPolicy').assertTransfer('calendarExport', userId);
  const cardScope = ['tasksorgcaldav', 'confluence'].includes(service) && !Object.hasOwn(scope, 'checklistId')
    ? parseExportScope(scope) : externalExportScope(format, scope);
  if (!cardScope || Object.keys(cardScope).length !== Object.keys(scope).length) {
    throw new Meteor.Error('invalid-export-scope');
  }
  const exporter = new Exporter(boardId, undefined, { scope: cardScope, excludeArchived: true });
  const user = await ReactiveCache.getUser(userId);
  if (!user || !(await exporter.canExport(user))) throw new Meteor.Error('error-notAuthorized');
  try {
    return { exporter, user, clean: cleanApiImportCredentials(service, credentials) };
  } catch (error) {
    throw new Meteor.Error('api-import-credentials', error.message);
  }
}

function apiProjectChoices(items) {
  return (Array.isArray(items) ? items : []).slice(0, 1000)
    .map(item => ({ id: String(item.id).slice(0, MAX_ID_LENGTH), name: String(item.name || item.id).slice(0, 300) }));
}

function kanboardRequest(job) {
  return Object.assign(async (url, options) => {
    const result = await apiImportRequest(url, { ...options, signal: job.controller.signal });
    await job.checkpoint();
    return result;
  }, { kanboardJob: job });
}

Meteor.methods({
  kanboardImportControl(id, action) {
    check(id, String);
    check(action, Match.OneOf('status', 'pause', 'resume', 'retry', 'cancel'));
    if (!this.userId) throw new Meteor.Error('error-notAuthorized');
    return require('/server/lib/kanboardOperation').lookup(this.userId, id)?.control(action) || null;
  },

  plankaTransferControl(id, action) {
    check(id, String);
    check(action, Match.OneOf('status', 'pause', 'resume', 'retry', 'cancel'));
    const job = require('/server/lib/plankaTransfer').lookup(this.userId, id);
    return job?.control(action) || null;
  },

  async apiImportList(service, credentials, transferId) {
    check(transferId, Match.Optional(String));
    check(service, String);
    check(credentials, Match.Any);
    const clean = await prepare(this.userId, service, credentials);
    try {
      if (service === 'kanboard' && transferId) {
        return await require('/server/lib/kanboardOperation').run(this, transferId, async job =>
          apiProjectChoices(await CLIENTS[service].list(clean, kanboardRequest(job))));
      }
      const items = resumableApiImport(service) && transferId
        ? await require('/server/lib/plankaTransfer').run(this, transferId,
          job => CLIENTS[service].list(clean, job.request(apiImportRequest)))
        : await CLIENTS[service].list(clean, apiImportRequest);
      return apiProjectChoices(items);
    } catch (error) { throw failure(error); }
  },

  async apiImportProjects(service, credentials, ids, fields, membersMode, rememberSyncCredential, transferId, workspaceName) {
    check(workspaceName, Match.Optional(String));
    check(transferId, Match.Optional(Match.OneOf(String, null)));
    check(service, String);
    check(credentials, Match.Any);
    check(ids, [String]);
    check(fields, Match.Optional([String]));
    check(membersMode, Match.OneOf('me', 'placeholder', 'username', 'numbered'));
    check(rememberSyncCredential, Match.Optional(Boolean));
    const clean = await prepare(this.userId, service, credentials);
    if (!boardApiImportService(service)?.batch) throw new Meteor.Error('api-import-unknown-service');
    if (!ids.length || ids.length > 1000 || ids.some(id => !id || id.length > MAX_ID_LENGTH)) {
      throw new Meteor.Error('api-import-failed', 'Choose what to import.');
    }

    let transfer;
    const importProjects = async (fetchProject, plankaToken, job) => {
      const result = [];
      for (const id of new Set(ids)) {
        await job?.checkpoint();
        await transfer?.checkpoint();
        try {
          let document;
          let checkpointId;
          if (service === 'notionapi') {
            checkpointId = notionBulkCheckpointId(this.userId, id, fields, clean.token);
            const progress = await readNotionBulkCheckpoint(checkpointId);
            let lastCursor = progress?.cursor || '';
            let complete = false;
            let stalled = false;
            let saved = false;
            document = await fetchNotionImportBatches(cursor => CLIENTS[service].fetch(clean, id, apiImportRequest, fields,
              { importBodyAfter: cursor }), 8, {
              progress,
              onProgress: async checkpoint => {
                complete = checkpoint.cursor === null;
                stalled = !complete && checkpoint.cursor === lastCursor;
                lastCursor = checkpoint.cursor;
                if (!complete) saved = await writeNotionBulkCheckpoint(checkpointId, checkpoint);
              },
            });
            if (!complete) {
              result.push({ id, ok: false, error: stalled || saved ? 'history-request-retry' : 'import-too-large' });
              continue;
            }
          } else {
            document = await fetchProject(id);
          }
          const importSource = boardApiImportService(service)?.importSource || service;
          const boardId = await Meteor.callAsync('importBoard', pruneImportDocument(document, fields),
            { membersMapping: {}, membersMode, importFields: fields, apiImportProject: id,
              workspaceName: workspaceName?.trim() || boardApiImportService(service).name,
              ...(transfer ? { plankaBatchId: transferId, plankaBatchKey: transfer.batchKey } : {}),
              ...(['planka', 'kanboard', 'vikunjaapi', 'focalboardapi', 'confluence'].includes(service) ? { apiImportUrl: clean.url } : { attachmentAuth: clean }),
              ...(service === 'confluence' && rememberSyncCredential ? { attachmentAuth: clean } : {}),
              ...(job ? { kanboardOperation: transferId, kanboardBatchKey: job.batchKey } : {}),
              ...(service === 'vikunjaapi' && document.tasks?.some(task => task.attachments?.length)
                ? { attachmentAuth: clean } : {}),
              ...(service === 'kanboard' && document.tasks?.some(task => task.kanboardFiles?.length)
                ? { attachmentAuth: clean } : {}),
              ...(service === 'planka' && plankaToken ? { attachmentAuth: { url: clean.url, token: plankaToken } } : {}),
              ...(rememberSyncCredential && service !== 'planka' ? { rememberSyncCredential } : {}) }, importSource, null);
          if (boardId && checkpointId) {
            // A cleanup error must not tell the client to retry a created board.
            await writeNotionBulkCheckpoint(checkpointId, null).catch(() => undefined);
          }
          result.push({ id, ok: Boolean(boardId), ...(boardId ? { boardId } : {}) });
        } catch (error) {
          if (job?.cancelled) throw new Meteor.Error('cancelled');
          // Request details can contain private data; only the fixed visibility
          // message is safe to return alongside an error code.
          const visibilityError = service === 'jira' && (error instanceof JiraImportVisibilityError ||
            (error instanceof Meteor.Error && error.error === 'invalid-jira-visibility'));
          result.push({ id, ok: false, error: error instanceof Meteor.Error ? error.error : 'api-import-failed',
            ...(visibilityError ? { reason: JIRA_VISIBILITY_ERROR } : {}) });
        }
      }
      return result;
    };
    if (service === 'planka') {
      try {
        if (transferId) return await require('/server/lib/plankaTransfer').run(this, transferId, job => {
          transfer = job;
          transfer.batchKey = require('node:crypto').randomUUID();
          return planka.withBoardSession(clean, job.request(apiImportRequest), importProjects);
        });
        return await planka.withBoardSession(clean, apiImportRequest, importProjects);
      } catch (error) { throw failure(error); }
    }
    if (service === 'kanboard' && transferId) {
      return require('/server/lib/kanboardOperation').run(this, transferId, job => {
        job.batchKey = require('node:crypto').randomUUID();
        return importProjects(id => CLIENTS[service].fetch(clean, id, kanboardRequest(job), fields), null, job);
      });
    }
    if (transferId && resumableApiImport(service)) {
      return require('/server/lib/plankaTransfer').run(this, transferId, job => {
        transfer = job;
        transfer.batchKey = require('node:crypto').randomUUID();
        return importProjects(id => CLIENTS[service].fetch(clean, id, job.request(apiImportRequest), fields));
      });
    }
    return importProjects(id => CLIENTS[service].fetch(clean, id, apiImportRequest, fields));
  },

  async apiExportListConfluence(boardId, scope, credentials) {
    check(boardId, String);
    check(scope, Object);
    check(credentials, Match.Any);
    const { clean } = await prepareScopedApiExport(this.userId, 'confluence', boardId, scope, credentials);
    try {
      return apiProjectChoices(await confluence.list({ ...clean, url: new URL(clean.url).origin }, apiImportRequest));
    } catch (error) {
      throw failure(error);
    }
  },

  async apiExportConfluence(boardId, scope, credentials, spaceId, fields) {
    check(boardId, String);
    check(scope, Object);
    check(credentials, Match.Any);
    check(spaceId, String);
    check(fields, [String]);
    const { exporter, user, clean } = await prepareScopedApiExport(this.userId, 'confluence', boardId, scope, credentials);
    const select = { _id: 1, title: 1 };
    if (fields.includes('description')) select.description = 1;
    if (fields.includes('subtasks')) select.parentId = 1;
    const cards = await ReactiveCache.getCards(await exporter._scopedCardSelector(boardId), {
      fields: select,
      sort: { sort: 1, _id: 1 }, limit: confluence.MAX_EXPORT_CARDS + 1,
    });
    const records = cards.map(({ _id, title, description, parentId }) =>
      ({ cardId: _id, title, description, parentId }));
    await anonymizeExportIdentities({ boardId, cards: records, language: user.profile?.language });
    const safeRecords = secureTransfer(records, { direction: 'export', source: 'export:confluence-api' });
    const canSend = async cardId => {
      await assertExportEnabled('export:confluence-api');
      if (!await exporter.canExport(user)) return false;
      const currentScope = await exporter._scopedCardSelector(boardId);
      return Boolean(await ReactiveCache.getCard({ $and: [currentScope, { _id: cardId }] }, { fields: { _id: 1 } }));
    };
    try {
      const result = await confluence.createPages(clean, spaceId, safeRecords, apiImportRequest, canSend);
      await require('/server/lib/dataAccessLog').recordTransfer(this.userId, 'api-confluence', boardId);
      return result;
    } catch (error) {
      throw new Meteor.Error('api-export-failed', error.message);
    }
  },

  async apiExportListTasksOrgCalDav(boardId, scope, credentials) {
    check(boardId, String);
    check(scope, Object);
    check(credentials, Match.Any);
    const { clean } = await prepareScopedApiExport(this.userId, 'tasksorgcaldav', boardId, scope, credentials);
    try {
      return apiProjectChoices(await tasksorgcaldav.list(clean));
    } catch (error) {
      throw failure(error);
    }
  },

  async apiExportTasksOrgCalDav(boardId, scope, credentials, collectionId, fields) {
    check(boardId, String);
    check(scope, Object);
    check(credentials, Match.Any);
    check(collectionId, String);
    check(fields, [String]);
    const { exporter, user, clean } = await prepareScopedApiExport(this.userId, 'tasksorgcaldav', boardId, scope, credentials);
    const select = { _id: 1, title: 1 };
    if (fields.includes('description')) select.description = 1;
    if (fields.includes('dates')) Object.assign(select, { startAt: 1, dueAt: 1, dueComplete: 1, endAt: 1 });
    if (fields.includes('subtasks')) select.parentId = 1;
    const selector = await exporter._scopedCardSelector(boardId);
    const cards = await ReactiveCache.getCards(selector, {
      fields: select, sort: { sort: 1, _id: 1 }, limit: tasksorgcaldav.MAX_CALDAV_EXPORT_CARDS + 1,
    });
    const records = cards.map(({ _id, title, description, startAt, dueAt, dueComplete, endAt, parentId }) =>
      ({ cardId: _id, title, description, startAt, dueAt, dueComplete, endAt, parentId }));
    await anonymizeExportIdentities({ boardId, cards: records, language: user.profile?.language });
    const safeRecords = secureTransfer(records, { direction: 'export', source: 'export:tasksorgcaldav-api' });
    const canSend = async cardId => {
      try {
        await assertExportEnabled('export:tasksorgcaldav-api');
        if (!await exporter.canExport(user)) return false;
        const currentScope = await exporter._scopedCardSelector(boardId);
        return Boolean(await ReactiveCache.getCard({ $and: [currentScope, { _id: cardId }] }, { fields: { _id: 1 } }));
      } catch (error) {
        if (error instanceof Meteor.Error) return false;
        throw error;
      }
    };
    try {
      const result = await tasksorgcaldav.createTasks(clean, collectionId, safeRecords, apiImportRequest, canSend);
      await require('/server/lib/dataAccessLog').recordTransfer(this.userId, 'api-caldav', boardId);
      return result;
    } catch (error) {
      throw new Meteor.Error('api-export-failed', error.message);
    }
  },

  async apiExportListMicrosoftLists(boardId, scope, credentials) {
    check(boardId, String);
    check(scope, Object);
    check(credentials, Match.Any);
    const { clean } = await prepareScopedApiExport(this.userId, 'mslistsapi', boardId, scope, credentials);
    try {
      return apiProjectChoices(await mslistsapi.list(clean, apiImportRequest));
    } catch (error) {
      throw failure(error);
    }
  },

  async apiExportMicrosoftLists(boardId, scope, credentials, projectId, fields) {
    check(boardId, String);
    check(scope, Object);
    check(credentials, Match.Any);
    check(projectId, String);
    check(fields, [String]);
    const { exporter, user, clean } = await prepareScopedApiExport(this.userId, 'mslistsapi', boardId, scope, credentials);
    const includeDescription = fields.includes('description');
    const includeDates = fields.includes('dates');
    const selector = await exporter._scopedCardSelector(boardId);
    const cards = await ReactiveCache.getCards(selector, {
      fields: { _id: 1, title: 1, ...(includeDescription ? { description: 1 } : {}),
        ...(includeDates ? { startAt: 1, dueAt: 1 } : {}) },
      sort: { sort: 1, _id: 1 }, limit: mslistsapi.MAX_MS_LISTS_EXPORT_CARDS + 1,
    });
    const records = cards.map(({ _id, title, description, startAt, dueAt }) => ({
      cardId: _id, title, ...(includeDescription ? { description } : {}),
      ...(includeDates ? { startAt, dueAt } : {}),
    }));
    await anonymizeExportIdentities({ boardId, cards: records, language: user.profile?.language });
    const safeRecords = secureTransfer(records, { direction: 'export', source: 'export:mslists-api' });
    const canSend = async cardId => {
      try {
        await assertExportEnabled('export:mslists-api');
        const currentExporter = new Exporter(boardId, undefined, { scope, excludeArchived: true });
        if (!await currentExporter.canExport(user)) return false;
        const currentScope = await currentExporter._scopedCardSelector(boardId);
        return Boolean(await ReactiveCache.getCard({ $and: [currentScope, { _id: cardId }] }, { fields: { _id: 1 } }));
      } catch (error) {
        if (error instanceof Meteor.Error) return false;
        throw error;
      }
    };
    try {
      const result = await mslistsapi.createItems(clean, projectId, safeRecords, apiImportRequest, canSend);
      await require('/server/lib/dataAccessLog').recordTransfer(this.userId, 'api-mslists', boardId);
      return result;
    } catch (error) {
      throw new Meteor.Error('api-export-failed', error.message);
    }
  },

  async apiExportListPlanner(boardId, scope, credentials, planId) {
    check(boardId, String);
    check(scope, Object);
    check(credentials, Match.Any);
    check(planId, Match.Optional(String));
    const { clean } = await prepareScopedApiExport(this.userId, 'plannerapi', boardId, scope, credentials);
    try {
      return apiProjectChoices(planId === undefined
        ? await plannerapi.list(clean, apiImportRequest)
        : await plannerapi.listPlannerBuckets(clean, planId, apiImportRequest));
    } catch (error) {
      throw failure(error);
    }
  },

  async apiExportPlanner(boardId, scope, credentials, planId, bucketId, fields) {
    check(boardId, String);
    check(scope, Object);
    check(credentials, Match.Any);
    check(planId, String);
    check(bucketId, String);
    check(fields, [String]);
    const { exporter, user, clean } = await prepareScopedApiExport(this.userId, 'plannerapi', boardId, scope, credentials);
    const includeDescription = fields.includes('description');
    const includeDates = fields.includes('dates');
    const selector = await exporter._scopedCardSelector(boardId);
    const cards = await ReactiveCache.getCards(selector, {
      fields: { _id: 1, title: 1, ...(includeDescription ? { description: 1 } : {}),
        ...(includeDates ? { startAt: 1, dueAt: 1, dueComplete: 1 } : {}) },
      sort: { sort: 1, _id: 1 }, limit: MAX_PLANNER_EXPORT_CARDS + 1,
    });
    const records = cards.map(({ _id, title, description, startAt, dueAt, dueComplete }) => ({
      cardId: _id, title, ...(includeDescription ? { description } : {}),
      ...(includeDates ? { startAt, dueAt, dueComplete } : {}),
    }));
    if (fields.includes('checklists') && records.length && records.length <= MAX_PLANNER_EXPORT_CARDS) {
      const byCard = new Map(records.map(record => {
        record.checklistItems = [];
        return [record.cardId, record];
      }));
      const cardIds = [...byCard.keys()];
      const checklists = await ReactiveCache.getChecklists({ cardId: { $in: cardIds },
        $or: [{ boardId }, { boardId: { $exists: false } }] },
      { fields: { _id: 1, cardId: 1 }, sort: { sort: 1, _id: 1 } });
      const byChecklist = new Map(checklists.map(checklist => [checklist._id, []]));
      const items = await ReactiveCache.getChecklistItems({ checklistId: { $in: [...byChecklist.keys()] },
        cardId: { $in: cardIds }, $or: [{ boardId }, { boardId: { $exists: false } }] },
      { fields: { checklistId: 1, cardId: 1, title: 1, isFinished: 1 }, sort: { sort: 1, _id: 1 } });
      for (const item of items) byChecklist.get(item.checklistId)?.push(item);
      for (const checklist of checklists) {
        const record = byCard.get(checklist.cardId);
        for (const { cardId, title, isFinished } of byChecklist.get(checklist._id)) {
          if (cardId === checklist.cardId) record.checklistItems.push({ title, isFinished });
        }
      }
    }
    const identities = await anonymizeExportIdentities({ boardId, cards: records, language: user.profile?.language });
    if (identities) {
      for (const record of records) {
        for (const item of record.checklistItems ?? []) {
          item.title = rewriteMentionsInText(item.title, identities.byUsername);
        }
      }
    }
    const safeRecords = secureTransfer(records, { direction: 'export', source: 'export:planner-api' });
    const canSend = async cardId => {
      try {
        await assertExportEnabled('export:planner-api');
        const currentExporter = new Exporter(boardId, undefined, { scope, excludeArchived: true });
        if (!await currentExporter.canExport(user)) return false;
        const currentScope = await currentExporter._scopedCardSelector(boardId);
        return Boolean(await ReactiveCache.getCard({ $and: [currentScope, { _id: cardId }] }, { fields: { _id: 1 } }));
      } catch (error) {
        if (error instanceof Meteor.Error) return false;
        throw error;
      }
    };
    try {
      const result = await createPlannerTasks(clean, planId, bucketId, safeRecords, apiImportRequest, canSend);
      await require('/server/lib/dataAccessLog').recordTransfer(this.userId, 'api-planner', boardId);
      return result;
    } catch (error) {
      throw new Meteor.Error('api-export-failed', error.message);
    }
  },

  async apiExportListOpenProject(boardId, scope, credentials) {
    check(boardId, String);
    check(scope, Object);
    check(credentials, Match.Any);
    const { clean } = await prepareScopedApiExport(this.userId, 'openproject', boardId, scope, credentials);
    try {
      return apiProjectChoices(await openproject.list(clean, apiImportRequest));
    } catch (error) {
      throw failure(error);
    }
  },

  async apiExportListJira(boardId, scope, credentials, projectKey) {
    check(boardId, String);
    check(scope, Object);
    check(credentials, Match.Any);
    check(projectKey, Match.Optional(String));
    const { clean } = await prepareScopedApiExport(this.userId, 'jira', boardId, scope, credentials);
    try {
      const items = projectKey === undefined
        ? await jira.list(clean, apiImportRequest)
        : await jira.listCreateIssueTypes(clean, projectKey, apiImportRequest, true);
      return apiProjectChoices(items).map((item, index) => items[index].subtask ? { ...item, subtask: true } : item);
    } catch (error) {
      throw failure(error);
    }
  },

  async apiExportOpenProject(boardId, scope, credentials, projectId, fields, createVersions, preserveVersionSharing, timeEntryActivity) {
    check(boardId, String);
    check(scope, Object);
    check(credentials, Match.Any);
    check(projectId, String);
    check(fields, Match.Optional([String]));
    check(createVersions, Match.Optional(Boolean));
    check(preserveVersionSharing, Match.Optional(Boolean));
    check(timeEntryActivity, Match.Optional(String));
    if (timeEntryActivity && !/^[1-9]\d{0,15}$/.test(timeEntryActivity)) {
      throw new Meteor.Error('api-export-failed', 'Invalid OpenProject time entry activity ID');
    }
    const { exporter, user, clean } = await prepareScopedApiExport(this.userId, 'openproject', boardId, scope, credentials);
    const includeDescription = !fields?.length || fields.includes('description');
    const includeDates = !fields?.length || fields.includes('dates');
    const includeSubtasks = !fields?.length || fields.includes('subtasks');
    const includeDependencies = !fields?.length || fields.includes('dependencies');
    const includeWorkFields = fields?.includes('custom-fields');
    const includePeople = fields?.includes('people');
    const includeComments = fields?.includes('comments');
    const includePrincipalFields = includeWorkFields && includePeople;
    const includeReleases = fields?.includes('scrum');
    const definitionTypes = includeWorkFields ? ['number', 'text', 'checkbox', 'date'] : ['text'];
    if (includeWorkFields) definitionTypes.push('dropdown', 'dropdownMultiSelect');
    const definitions = includeWorkFields || includePeople || includeDates
      ? await ReactiveCache.getCustomFields({ boardIds: boardId, type: { $in: definitionTypes } })
      : [];
    const workMappings = openProjectExportWorkFields(definitions, { dates: includeDates, customFields: includeWorkFields });
    const workSourceFields = openProjectExportWorkSourceFields(workMappings);
    const workSourceProjection = Object.fromEntries(workSourceFields.flatMap(field => [
      [`syncLastSource.${field}`, 1], [`syncLastSource.${field}Mapping`, 1],
    ]));
    const peopleMappings = new Map();
    if (includePeople) {
      for (const [remote, name] of [['responsibleName', OPENPROJECT_RESPONSIBLE_FIELD], ['authorName', OPENPROJECT_AUTHOR_FIELD]]) {
        const candidates = definitions.filter(field => field.type === 'text' && field.name === name);
        if (candidates.length === 1 && !candidates[0].adminOnly) peopleMappings.set(remote, candidates[0]._id);
      }
    }
    const includeLabels = fields?.includes('labels');
    const board = includeLabels ? await ReactiveCache.getBoard(boardId) : null;
    const labelsById = new Map((board?.labels || []).map(({ _id, name }) => [_id, name]));
    const selector = await exporter._scopedCardSelector(boardId);
    const cards = await ReactiveCache.getCards(selector, {
      fields: { _id: 1, title: 1, ...(includeDescription ? { description: 1 } : {}),
        ...(includeDates ? { startAt: 1, dueAt: 1, dueComplete: 1, spentTime: 1 } : {}), ...(includeSubtasks ? { parentId: 1, parentIds: 1 } : {}),
        ...(includeDependencies ? { cardDependencies: 1 } : {}),
        ...(includeDependencies && includeWorkFields ? { syncSourceType: 1, syncSourceKey: 1, syncExternalId: 1 } : {}),
        ...(includeWorkFields || workMappings.size || peopleMappings.size ? { customFields: 1 } : {}),
        ...(workSourceFields.length ? { syncSourceType: 1, syncSourceKey: 1, ...workSourceProjection } : {}),
        ...(includeLabels ? { labelIds: 1 } : {}), ...(includePeople ? { assignees: 1, watchers: 1 } : {}),
        ...(includeReleases ? { scrum: 1 } : {}) },
      sort: { sort: 1, _id: 1 },
    });
    const sprintReferences = await exportSprintReferences(boardId, cards, includeReleases, 'openproject', clean.url);
    const releaseIds = includeReleases ? [...new Set(cards.flatMap(card => cardReleaseIds(card.scrum)))] : [];
    const includeReleaseCatalog = includeReleases && createVersions && Object.keys(scope).length === 0;
    const releases = includeReleaseCatalog || releaseIds.length ? await ScrumReleases.find({
      boardId, ...(!includeReleaseCatalog ? { _id: { $in: releaseIds } } : {}),
      state: { $in: ['planned', 'released'] }, scrumImportPending: { $exists: false },
    }, { fields: { name: 1, state: 1, notes: 1, plannedStart: 1, plannedEnd: 1, provenance: 1 } }).fetchAsync() : [];
    const releaseVersions = new Map(releases.map(({ _id, name, provenance }) => {
      const recordId = provenance?.recordId;
      const sameServer = provenance?.system === 'openproject' && provenance.projectId === clean.url;
      return [_id, sameServer && /^[1-9]\d{0,15}$/.test(recordId)
        ? { href: `/api/v3/versions/${recordId}` } : name];
    }));
    const records = cards.map(card => {
      const labels = openProjectExportLabelValues(card.labelIds?.map(id => labelsById.get(id)));
      return {
        cardId: card._id, title: card.title, description: card.description, startAt: card.startAt, dueAt: card.dueAt, dueComplete: card.dueComplete,
        spentTime: card.spentTime, parentId: card.parentId, parentIds: card.parentIds, cardDependencies: card.cardDependencies,
        ...(includeReleases && card.scrum?.sprintId ? { sprint: sprintReferences.get(card.scrum.sprintId) || {} } : {}),
        ...(includeDependencies && includeWorkFields ? { relationSource: openProjectExportRelationSource(card, definitions) } : {}),
        ...(includeWorkFields ? { scalarFields: openProjectExportScalarFields(card, definitions),
          choiceFields: openProjectExportChoiceFields(card, definitions) } : {}),
        ...(workMappings.size || includeLabels || releaseVersions.size ? { workFields: {
          ...labels,
          ...openProjectExportWorkValues(card, workMappings, clean.url, includeLabels ? labels : undefined),
          ...(includeReleases && cardReleaseIds(card.scrum).length ? {
            targetVersions: [...new Set(cardReleaseIds(card.scrum).map(id => releaseVersions.get(id)).filter(Boolean))],
          } : {}),
        } } : {}),
      };
    });
    if (fields?.includes('dates')) await prepareExportTimeEntries(boardId, records);
    const readAttachment = await prepareExportAttachments(boardId, records, fields?.includes('attachments'));
    const anonymized = await prepareExportComments(boardId, records, user, includeComments,
      comment => openProjectActivity(comment).comment.raw);
    if (includePeople && !anonymized) {
      // OpenProject supports one assignee. Preserve an unambiguous assignment
      // and leave multi-person cards unassigned.
      const assignments = cards.map(card => [...new Set(card.assignees || [])]);
      const watchers = cards.map(card => [...new Set(Array.isArray(card.watchers) ? card.watchers : [])]);
      const ids = [...new Set([
        ...assignments.filter(ids => ids.length === 1).map(([id]) => id),
        ...watchers.flat(),
      ])];
      const users = ids.length ? await ReactiveCache.getUsers({ _id: { $in: ids } }, {
        fields: { username: 1, 'profile.fullname': 1 },
      }) : [];
      const people = new Map(users.map(user => [user._id, {
        login: user.username,
        name: user.profile?.fullname || user.username,
      }]));
      assignments.forEach((ids, index) => {
        if (ids.length) records[index].assigneeName = ids.length === 1 ? people.get(ids[0])?.name || '' : '';
        const login = ids.length === 1 ? people.get(ids[0])?.login : undefined;
        if (login) records[index].assigneeLogin = login;
        if (watchers[index].length) records[index].watcherPeople = watchers[index].map(id => people.get(id) || {});
        Object.assign(records[index], openProjectExportWorkValues(cards[index], peopleMappings));
        if (includePrincipalFields) records[index].principalFields = openProjectExportPrincipalFields(cards[index], definitions);
      });
    }
    const safeRecords = secureTransfer(records, { direction: 'export', source: 'export:openproject-api' });
    try {
      const releaseCandidates = createVersions ? releases.filter(release =>
        typeof releaseVersions.get(release._id) === 'string').map(({ name, state, provenance, notes, plannedStart, plannedEnd }) => ({
        name, status: state === 'released' ? 'closed' : (provenance?.openProjectVersionLocked ? 'locked' : 'open'),
        ...(preserveVersionSharing && provenance?.system === 'openproject' ? { sharing: provenance.openProjectVersionSharing } : {}),
        ...(includeDescription ? { notes: rewriteMentionsInText(notes, anonymized?.byUsername) } : {}),
        ...(includeDates ? { plannedStart, plannedEnd } : {}),
      })) : [];
      const result = await createOpenProjectWorkPackages(clean, projectId, safeRecords, apiImportRequest, {
        timeEntryActivity,
        readAttachment, attachmentSourceUrl: Meteor.absoluteUrl(),
        releaseCandidates: secureTransfer(releaseCandidates, { direction: 'export', source: 'export:openproject-api' }),
      });
      await require('/server/lib/dataAccessLog').recordTransfer(this.userId, 'api-openproject', boardId);
      return result;
    } catch (error) {
      throw new Meteor.Error('api-export-failed', error.message);
    }
  },

  async apiExportJira(boardId, scope, credentials, projectKey, issueTypeId, fields, subtaskTypeId, createVersions, updateProjectCategory) {
    check(boardId, String);
    check(scope, Object);
    check(credentials, Match.Any);
    check(projectKey, String);
    check(issueTypeId, String);
    check(fields, Match.Optional([String]));
    check(subtaskTypeId, Match.Optional(String));
    check(createVersions, Match.Optional(Boolean));
    check(updateProjectCategory, Match.Optional(Boolean));
    const { exporter, user, clean } = await prepareScopedApiExport(this.userId, 'jira', boardId, scope, credentials);
    if (updateProjectCategory && (Object.keys(scope).length || !(await ReactiveCache.getBoard(boardId))?.hasAdmin(this.userId))) {
      throw new Meteor.Error('error-notAuthorized');
    }
    const includeDescription = !fields?.length || fields.includes('description');
    const includeDates = fields?.includes('dates');
    const includeLabels = fields?.includes('labels');
    const includeCustomFields = fields?.includes('custom-fields');
    const includePeople = fields?.includes('people');
    const peopleFields = includePeople ? Object.values(JIRA_SYNC_PEOPLE_FIELDS) : [];
    const { jiraTimeTrackingExport } = require('/models/lib/jiraTimeTracking');
    const jiraCustomDefinitions = includeCustomFields ? await ReactiveCache.getCustomFields({
      boardIds: boardId, type: { $in: ['number', 'text', 'date', 'dropdown', 'dropdownMultiSelect'] }, adminOnly: { $ne: true },
    }) : [];
    const jiraCustomDefinitionsById = new Map(jiraCustomDefinitions.map(field => [field._id, field]));
    const timeFields = jiraCustomDefinitions.filter(field => field.type === 'number');
    const textNames = [
      ...(includeCustomFields ? [JIRA_ENVIRONMENT_FIELD, JIRA_RESOLUTION_FIELD, JIRA_STATUS_FIELD] : []),
      ...peopleFields.map(field => field.name),
    ];
    const textFields = textNames.length ? await ReactiveCache.getCustomFields({
      boardIds: boardId, name: { $in: textNames },
      type: 'text', adminOnly: { $ne: true },
    }) : [];
    const { namedSystemFieldId } = require('/models/lib/systemFieldMappings');
    const fieldId = name => namedSystemFieldId(textFields, name);
    const environmentId = fieldId(JIRA_ENVIRONMENT_FIELD);
    const { jiraMappedTextExportValue } = require('/models/lib/listSyncTimeEstimates');
    const resolutionId = fieldId(JIRA_RESOLUTION_FIELD);
    const workflowStatusId = fieldId(JIRA_STATUS_FIELD);
    const estimateSelection = new Set(['custom-fields']);
    const { jiraEstimateExportMapping, jiraEstimateExportValue } = require('/models/lib/jiraEstimateMapping');
    const estimateMapping = jiraEstimateExportMapping(timeFields, new Set(fields || []));
    const includeDependencies = fields?.includes('dependencies');
    const includeSubtasks = fields?.includes('subtasks');
    const includeReleases = fields?.includes('scrum');
    const board = includeLabels ? await ReactiveCache.getBoard(boardId) : null;
    const labelsById = new Map((board?.labels || []).map(({ _id, name }) => [_id, name]));
    const cards = await ReactiveCache.getCards(await exporter._scopedCardSelector(boardId), {
      fields: { _id: 1, title: 1, ...(includeDescription ? { description: 1, jiraRemoteLinks: 1 } : {}),
        ...(includeDates ? { startAt: 1, dueAt: 1, spentTime: 1 } : {}), ...(includeLabels ? { labelIds: 1 } : {}),
        ...(textNames.length || includeCustomFields ? { customFields: 1 } : {}),
        ...(environmentId ? { syncSourceType: 1, 'syncLastSource.jiraEnvironment': 1, 'syncLastSource.jiraEnvironmentMapping': 1 } : {}),
        ...(resolutionId ? { syncSourceType: 1, 'syncLastSource.jiraResolution': 1, 'syncLastSource.jiraResolutionMapping': 1 } : {}),
        ...(includePeople ? { syncSourceType: 1, 'syncLastSource.jiraAssignee': 1, 'syncLastSource.jiraAssigneeMapping': 1 } : {}),
        ...(includeDependencies ? { cardDependencies: 1 } : {}),
        ...(includeSubtasks ? { parentId: 1, parentIds: 1 } : {}), ...(includeReleases ? { scrum: 1 } : {}) },
      sort: { sort: 1, _id: 1 },
    });
    const sprintReferences = await exportSprintReferences(boardId, cards, includeReleases, 'jira', clean.url);
    const releaseIds = includeReleases ? [...new Set(cards.flatMap(card => cardReleaseIds(card.scrum)))] : [];
    const includeReleaseCatalog = includeReleases && createVersions && Object.keys(scope).length === 0;
    const releases = includeReleaseCatalog || releaseIds.length ? await ScrumReleases.find({
      boardId, ...(!includeReleaseCatalog ? { _id: { $in: releaseIds } } : {}),
      state: { $in: ['planned', 'released'] }, scrumImportPending: { $exists: false },
    }, { fields: { name: 1, state: 1, notes: 1, plannedStart: 1, plannedEnd: 1, releasedAt: 1, provenance: 1 } }).fetchAsync() : [];
    const jiraVersions = new Map(releases.map(({ _id, name, provenance }) => {
      const id = provenance?.recordId;
      return [_id, provenance?.system === 'jira' && provenance.projectId === clean.url && /^[1-9]\d{0,15}$/.test(id)
        ? { id } : name];
    }));
    const records = cards.map(({ _id, title, description, startAt, dueAt, spentTime, labelIds, customFields, cardDependencies, parentId, parentIds, scrum, syncSourceType, syncLastSource }) => ({
      cardId: _id, title, description, startAt, dueAt, spentTime, cardDependencies, parentId, parentIds,
      ...(includeReleases && scrum?.sprintId ? { sprint: sprintReferences.get(scrum.sprintId) || {} } : {}),
      ...(includeCustomFields ? {
        timetracking: jiraTimeTrackingExport({ customFields }, timeFields, estimateSelection),
        customFieldValues: jiraExportCustomFields({ customFields }, jiraCustomDefinitionsById, estimateMapping?.estimateFieldId),
      } : {}),
      ...(estimateMapping?.estimateUnit === 'points'
        ? { storyPoints: jiraEstimateExportValue({ customFields }, estimateMapping)[estimateMapping.estimateFieldId] } : {}),
      ...(environmentId ? { environment: jiraMappedTextExportValue({ customFields, syncSourceType, syncLastSource }, environmentId, 'jiraEnvironment') } : {}),
      ...(resolutionId ? { resolution: jiraMappedTextExportValue({ customFields, syncSourceType, syncLastSource }, resolutionId, 'jiraResolution') } : {}),
      ...(workflowStatusId ? { workflowStatus: customFields?.find(field => field._id === workflowStatusId)?.value } : {}),
      ...(includeReleases && cardReleaseIds(scrum).length
        ? { fixVersions: cardReleaseIds(scrum).map(id => jiraVersions.get(id) ?? null) } : {}),
      labelNames: labelIds?.map(id => labelsById.get(id)).filter(name => typeof name === 'string'),
    }));
    if (includeDates) await prepareExportTimeEntries(boardId, records);
    const readAttachment = await prepareExportAttachments(boardId, records, fields?.includes('attachments'));
    const anonymized = await prepareExportComments(boardId, records, user, fields?.includes('comments'));
    if (anonymized) {
      for (const record of records) {
        for (const field of record.customFieldValues ?? []) {
          if (field.type === 'text') field.value = rewriteMentionsInText(field.value, anonymized.byUsername);
        }
      }
    }
    if (includeDescription && !anonymized) {
      cards.forEach((card, index) => {
        if (!card.jiraRemoteLinks?.length) return;
        records[index].jiraRemoteLinks = card.jiraRemoteLinks;
        records[index].description = jiraDescriptionWithoutLinks(records[index].description, jiraRemoteLinkRecords(card.jiraRemoteLinks));
      });
    }
    if (includePeople && !anonymized) {
      const peopleMappings = peopleFields.map(({ name, remote }) => [remote, fieldId(name)]).filter(([, id]) => id);
      cards.forEach((card, index) => {
        for (const [remote, id] of peopleMappings) {
          if (remote === 'assignee') {
            const value = jiraMappedTextExportValue(card, id, 'jiraAssignee');
            if (value === null || typeof value === 'string') records[index].assignee = value;
          } else {
            const values = card.customFields?.filter(field => field._id === id) || [];
            if (values.length === 1 && typeof values[0].value === 'string') records[index][remote] = values[0].value;
          }
        }
      });
    }
    const safeRecords = secureTransfer(records, {
      direction: 'export', source: 'export:jira-api', jiraCloud: jira.jiraApiClient(clean, apiImportRequest).cloud,
    });
    try {
      const candidates = createVersions ? releases.filter(release =>
        typeof jiraVersions.get(release._id) === 'string').map(({ name, state, provenance, notes, plannedStart, plannedEnd, releasedAt }) => ({
        name, released: state === 'released', archived: provenance?.system === 'jira' && provenance.jiraArchived === true,
        ...(includeDescription ? { notes: rewriteMentionsInText(notes, anonymized?.byUsername) } : {}),
        ...(includeDates ? { plannedStart, releaseDate: releasedAt || plannedEnd } : {}),
      })) : [];
      const releaseCandidates = secureTransfer(candidates, { direction: 'export', source: 'export:jira-api' });
      const getProjectCategory = updateProjectCategory ? async () => {
        const currentBoard = await ReactiveCache.getBoard(boardId);
        return currentBoard?.hasAdmin(this.userId) ? currentBoard.jiraProjectCategory?.name : undefined;
      } : undefined;
      const result = await createJiraIssues(clean, projectKey, issueTypeId, safeRecords, apiImportRequest,
        includeSubtasks ? subtaskTypeId : undefined, { releaseCandidates, getProjectCategory, readAttachment, attachmentSourceUrl: Meteor.absoluteUrl() });
      await require('/server/lib/dataAccessLog').recordTransfer(this.userId, 'api-jira', boardId);
      return result;
    } catch (error) {
      throw new Meteor.Error('api-export-failed', error.message);
    }
  },

  async apiImportFetch(service, credentials, id, fields, notionBodyAfter, transferId) {
    check(transferId, Match.Optional(String));
    check(service, String);
    check(credentials, Match.Any);
    check(id, String);
    check(fields, Match.Optional([String]));
    const clean = await prepare(this.userId, service, credentials);
    // A List Sync source only (a Trello list): synced, never imported from here.
    if (!boardApiImportService(service)) throw new Meteor.Error('api-import-unknown-service');
    if ((service === 'kanboard' || resumableApiImport(service)) && transferId && notionBodyAfter === null) {
      check(notionBodyAfter, null);
      notionBodyAfter = undefined;
    }
    check(notionBodyAfter, Match.Optional(String));
    if (notionBodyAfter !== undefined && (service !== 'notionapi' ||
        (notionBodyAfter !== '' && !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(notionBodyAfter)))) {
      throw new Meteor.Error('api-import-failed', 'Invalid Notion import cursor.');
    }
    if (!id || id.length > MAX_ID_LENGTH) throw new Meteor.Error('api-import-failed', 'Choose what to import.');
    try {
      if (resumableApiImport(service) && transferId) return await require('/server/lib/plankaTransfer').run(this, transferId,
        job => CLIENTS[service].fetch(clean, id, job.request(apiImportRequest), fields));
      if (service === 'kanboard' && transferId) {
        return await require('/server/lib/kanboardOperation').run(this, transferId, job =>
          CLIENTS[service].fetch(clean, id, kanboardRequest(job), fields));
      }
      return await CLIENTS[service].fetch(clean, id, apiImportRequest, fields, { importBodyAfter: notionBodyAfter });
    } catch (error) { throw failure(error); }
  },
});

DDPRateLimiter.addRule({ type: 'method', name: 'plankaTransferControl', connectionId: () => true }, 120, 60000);
DDPRateLimiter.addRule({ type: 'method', name: 'kanboardImportControl', connectionId: () => true }, 120, 60000);

// Each call makes requests to another site with the member's credentials.
DDPRateLimiter.addRule({ type: 'method', name: name => ['apiImportList', 'apiImportFetch'].includes(name),
  connectionId: () => true }, 10, 60000);

DDPRateLimiter.addRule({ type: 'method', name: 'apiImportProjects', userId: id => Boolean(id) }, 2, 60000);

DDPRateLimiter.addRule({ type: 'method', name: name => DIRECT_API_EXPORT_SERVICES.some(service => service.directExport.writeMethod === name), userId: id => Boolean(id) }, 2, 60000);

DDPRateLimiter.addRule({ type: 'method', name: name => DIRECT_API_EXPORT_SERVICES.some(service => service.directExport.listMethod === name), userId: id => Boolean(id) }, 10, 60000);
