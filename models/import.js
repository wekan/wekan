import { pruneImportDocument } from './lib/importParts';
import { validateImportSourceShape } from './lib/importSourceShape';
import { requireBoardMutation } from '/models/lib/boardMutationGuard';
import { Meteor } from 'meteor/meteor';
import { ReactiveCache } from '/imports/reactiveCache';
import { TrelloCreator } from './trelloCreator';
import { WekanCreator } from './wekanCreator';
import { CsvCreator } from './csvCreator';
import { JiraCreator } from './jiraCreator';
import { resumableApiImport } from './lib/apiImportServices';
import { KanboardCreator } from './kanboardCreator';
import { EXTERNAL_PARSERS } from './lib/externalParsers';
import { Exporter } from './exporter';
import { getMembersToMap } from './wekanmapper';
import { assertImportEnabled, getImportExportSecuritySettings } from './lib/importExportSecurity';
import { withDeadline } from './lib/withDeadline';
import { importDeadlineFor } from './lib/importDeadline';
import { isCsvMappingShape, mappingForSheet } from './lib/csvImportMapping';
const { isAttachmentAuthShape } = require('./lib/importAttachmentAuth');

// Hard deadline for a single board import, so a stalled/hung import can never leave the
// client's spinner running forever — the method returns a timeout error instead.
// Tunable via WEKAN_IMPORT_TIMEOUT_MS (0/invalid disables the deadline). It is the
// BASE: importBoard adds time per record of the file (models/lib/importDeadline.js,
// #6792), so a large import is not stopped halfway for being large.
function importDeadlineMs() {
  const ms = parseInt(process.env.WEKAN_IMPORT_TIMEOUT_MS, 10);
  return Number.isFinite(ms) ? ms : 120000;
}

function recordAnonymousImportAttempt(method, connection) {
  if (!Meteor.isServer) return;
  const { record } = require('/server/lib/securityLog');
  record({
    key: 'authn.import',
    action: 'blocked',
    source: 'ddp:' + method,
    ip: connection && connection.clientAddress,
    detail: 'Anonymous board import denied',
  });
}

function sanitizeImported(value, source, invocation, jiraImportPath) {
  if (!Meteor.isServer) return value;
  try {
    return require('/server/lib/secureTransfer').secureTransfer(value, {
      direction: 'import', source: `import:${source}`,
      jiraImportPath,
      userId: invocation && invocation.userId,
      ip: invocation && invocation.connection && invocation.connection.clientAddress,
    });
  } catch (error) {
    // #6792: a plain Error reached the import page as "Internal server
    // error", so a file over a size limit looked like a broken WeKan. The
    // page translates the error key; the reason names the limit.
    const message = String((error && error.message) || error);
    throw new Meteor.Error(/limit exceeded/.test(message) ? 'import-too-large' : 'invalid-import-format', message);
  }
}

// On Sandstorm an import replaces the board it was started from: the creators
// archive `currentBoard`. That id comes from the client, and nothing checked
// it, so anyone could archive any board by naming it. Only a board admin may
// have their board replaced; for anyone else the import still runs and simply
// leaves that board alone. No Problems record: a member who is not an admin
// reaches this by importing from a board page, which is ordinary use.
// CreateBleed (GHSA-qcfm-2g4w-wqcc): this file is shared with the client, and
// the guard reads server-only settings, so it is required on the server only.
async function assertMayCreateBoardOnServer(userId, source) {
  if (!Meteor.isServer) return;
  const { assertMayCreateBoard } = require('/server/lib/boardCreationGuard');
  await assertMayCreateBoard(userId, { source, type: 'board' });
}

async function assertAdminOnlyImportSource(userId, source) {
  if (!Meteor.isServer) return;
  const { importSource } = require('./lib/importSources');
  if (!importSource(source)?.adminOnly) return;
  const user = await Meteor.users.findOneAsync(userId, { fields: { isAdmin: 1, loginDisabled: 1 } });
  if (user?.isAdmin !== true || user.loginDisabled === true) {
    throw new Meteor.Error('error-notAuthorized');
  }
}

async function replaceableBoardId(userId, boardId) {
  if (!boardId || !userId) return undefined;
  const board = await ReactiveCache.getBoard(boardId);
  return board && board.hasAdmin(userId) ? boardId : undefined;
}

Meteor.methods({
  async importBoard(board, data, importSource, currentBoard) {
    // All check() calls must run BEFORE the first `await`: Meteor's
    // audit-argument-checks tracks checked arguments on the current async context,
    // and an early throw before checking them replaces the intended error with
    // "Did not check() all arguments". These checks validate types only; no parser,
    // feature lookup, creator or write is reached before authentication.
    // String is accepted alongside Object/Array for markdown-kanban text
    // imports (models/lib/externalParsers.js parseMarkdownKanban); the
    // 'markdown', 'todotxt', 'taskwarrior', 'focalboard', 'todoist', 'orgmode', 'leo' and 'opml' cases below are the only
    // ones that let a string through their own per-source check().
    check(board, Match.OneOf(Object, Array, String));
    check(data, Object);
    check(importSource, String);
    check(currentBoard, Match.Maybe(String));
    // The CSV/TSV and Excel imports' column mapping (models/lib/csvImportMapping.js):
    // its shape here, its column numbers against the file's header in the creator.
    check(data.csvMapping, Match.Maybe(Match.Where(isCsvMappingShape)));
    // The sign-in for the attachment files of a Jira, Deck, OpenProject, Asana
    // or GitLab import (models/lib/importAttachmentAuth.js): used for this
    // import's downloads. API imports can opt in to retaining the sign-in for
    // List Sync setup. Credentials are never logged.
    check(data.attachmentAuth, Match.Maybe(Match.Where(isAttachmentAuthShape)));
    check(data.apiImportProject, Match.Optional(String));
    check(data.workspaceName, Match.Optional(String));
    check(data.plankaTransferId, Match.Optional(String));
    check(data.plankaBatchId, Match.Optional(String));
    check(data.plankaBatchKey, Match.Optional(String));
    check(data.kanboardOperation, Match.Optional(String));
    check(data.kanboardBatchKey, Match.Optional(String));
    check(data.apiImportUrl, Match.Optional(String));
    check(data.rememberSyncCredential, Match.Optional(Boolean));
    // An upload streamed to the local disk (server/routes/importUpload.js):
    // the file is read from there instead of `board`.
    check(data.uploadId, Match.Maybe(Match.Where(id => typeof id === 'string' && /^[0-9a-f]{32}$/.test(id))));
    // Jira's estimate mapping, sent with the call when the file was uploaded.
    check(data.wekanScrumMapping, Match.Maybe(Match.ObjectIncluding({ estimateFieldId: String })));
    // ImportBleed (GHSA-qp32-wqxw-wq3h): this method reaches direct collection
    // writes, so authentication is rejected immediately after Meteor's mandatory
    // argument audit and before feature checks, parsing or creator construction.
    if (!this.userId) {
      recordAnonymousImportAttempt('importBoard', this.connection);
      throw new Meteor.Error('error-notAuthorized');
    }
    await assertAdminOnlyImportSource(this.userId, importSource);
    // Admin Panel / Features / Security: master switch to disable all import.
    await assertImportEnabled();
    if (Meteor.isServer && require('/models/lib/transferPolicy').importKind(importSource) === 'calendarImport') {
      await require('/server/lib/transferPolicy').assertTransfer('calendarImport', this.userId);
    }
    // CreateBleed: every import makes a new board - the UI's, and POST
    // /api/boards/import and /api/boards/import/:source, which call this.
    await assertMayCreateBoardOnServer(this.userId, 'method:importBoard');
    let uploadId = null;
    let uploadedFile;
    let whiteboard;
    if (data.uploadId) {
      if (!Meteor.isServer) return undefined;
      uploadId = data.uploadId;
      try {
        const Settings = require('/models/settings').default;
        uploadedFile = require('/server/lib/importUpload').takeUpload(uploadId, this.userId, importSource)?.file;
        const { WHITEBOARD_PDF, WHITEBOARD_SVG, uploadedImportValue } = require('/server/lib/importUploadSource');
        board = await uploadedImportValue(uploadId, this.userId, importSource, {
          setting: (await Settings.findOneAsync({}, { fields: { importMaxMegabytes: 1 } })) || {},
          spec: require('/models/lib/importSources').importSource(importSource),
        });
        if (board === WHITEBOARD_PDF || board === WHITEBOARD_SVG) {
          if (data.previewPeople === true) return [];
          whiteboard = importSource === 'confluence'
            ? await require('/server/lib/confluenceWhiteboard').readWhiteboard(uploadedFile)
            : await require('/server/lib/appleFreeform').readFreeform(uploadedFile, board === WHITEBOARD_SVG);
          board = { results: [] };
        }
      } catch (error) {
        throw new Meteor.Error(error.code || 'invalid-import-format', error.message);
      }
      if (importSource === 'jira' && data.wekanScrumMapping && board && typeof board === 'object' && !Array.isArray(board)) {
        board.wekanScrumMapping = { estimateFieldId: String(data.wekanScrumMapping.estimateFieldId),
          ...(typeof data.wekanScrumMapping.estimateUnit === 'string' ? { estimateUnit: data.wekanScrumMapping.estimateUnit } : {}) };
      }
      // The people of an uploaded Jira file, for the page's map-members step.
      if (data.previewPeople === true && importSource === 'jira') {
        return require('/models/lib/jiraMembersMapper').jiraGetMembersToMap(board);
      }
    }
    if (importSource === 'openproject') pruneImportDocument(board, data.importFields, importSource);
    try { validateImportSourceShape(importSource, board, { uploadedFile }); }
    catch (error) { throw new Meteor.Error('invalid-import-format', error.message); }
    if (importSource === 'rss' || importSource === 'lunduke') {
      if (!Meteor.isServer || data.previewPeople === true) return [];
      const feed = importSource === 'lunduke' ? require('./lib/lunduke').lundukeFeed(board) : board;
      if (!feed) throw new Meteor.Error('invalid-import-format');
      return require('/server/rssFeeds').importRss(this.userId, feed, data.workspaceName);
    }
    let creator;
    let linkedImportSource;
    // The boards of an Excel workbook: one per sheet that has a header.
    let excelBoards = null;
    // A .leo or OPML outline is XML: sanitizing the raw text would strip its
    // tags as markup. It is parsed first and the parsed tasks are sanitized
    // instead.
    // A Vikunja export is a zip, or the text of its data.json, whose HTML
    // descriptions sit inside JSON strings: sanitizing that text as markup
    // would break the JSON. It is parsed first as well.
    // So is a Notion export: a .zip whose pages are read on the server, or a
    // database CSV; the parsed board is sanitized. And a Plane export: a zip, a
    // workbook, or JSON or CSV text whose cells hold JSON.
    // So are mail (raw MIME, whose "Name <address>" would read as a tag), an
    // iCalendar, chat and note text, and the Slack and Google Takeout zips:
    // each is parsed first, and what was parsed is sanitized. So are Microsoft's:
    // Azure DevOps' "Name <address>" people, Project's XML, Outlook's and Teams'
    // bytes, Teams' and OneNote's HTML; and a Sandstorm grain, a .zip.
    const chatZip = (importSource === 'telegram' || importSource === 'discord') &&
      (typeof board?.zipBase64 === 'string' || typeof board?.zipFile === 'string');
    const parseFirst = chatZip || importSource === 'mail' || importSource === 'ical' || importSource === 'googletakeout' || importSource === 'slack' || importSource === 'mattermost' || importSource === 'rocketchat' || importSource === 'azuredevops' || importSource === 'msproject' || importSource === 'outlook' || importSource === 'teams' || importSource === 'onenote' || /^sandstorm[a-z]+$/.test(importSource) || importSource === 'whatsapp' || importSource === 'evernote' || importSource === 'leo' || importSource === 'opml' || importSource === 'vikunja' || importSource === 'fizzy' || importSource === 'notion' || importSource === 'plane';
    // Sync mappings also read the provider document after parsing. Keep
    // those reads on the same sanitized input that went to the parser.
    if (!parseFirst) board = sanitizeImported(board, importSource, this);
    let importedBoard = board;
    switch (importSource) {
      case 'trello':
        check(board, Object);
        creator = new TrelloCreator(data);
        break;
      case 'wekan':
        check(board, Object);
        creator = new WekanCreator(data);
        break;
      case 'csv':
        check(board, Array);
        creator = new CsvCreator(data);
        break;
      case 'jira':
      case 'jirapostgres':
        check(board, Object);
        creator = new JiraCreator(data);
        break;
      case 'zenkit': {
        const { plannedApiImportSource } = require('./lib/listSyncSourceIdentity');
        const source = Meteor.isServer && data.apiImportProject === board.list?.shortId &&
          Array.isArray(board.entries) && Array.isArray(board.elements)
          ? plannedApiImportSource(importSource, undefined, data.apiImportProject) : undefined;
        importedBoard = EXTERNAL_PARSERS.zenkit(importedBoard, {
          linkedZenkit: !!source,
          syncFields: source ? ['startDate', 'dueDate'] : [],
        });
        creator = new KanboardCreator(data, importSource);
        if (source) creator.importSyncSource = source;
        break;
      }
      case 'hackernews':
        if (!Meteor.isServer) return;
        if (!uploadedFile && Meteor.settings.public?.sandstorm) throw new Meteor.Error('error-notAuthorized');
        creator = new KanboardCreator(data, importSource);
        break;
      case 'kanboard':
        check(board, Object);
        // Resolve Kanboard's ids and nested subtasks/comments into the shared
        // task shape; the creator used to read only the handful of fields
        // that shape and Kanboard's API happen to spell the same way.
        importedBoard = EXTERNAL_PARSERS.kanboard(importedBoard);
        creator = new KanboardCreator(data, 'kanboard');
        break;
      case 'excel':
        // board = { excelBase64 }; every sheet with a header is a board
        // (server/lib/excelBoardWorkbook.js), read through the CSV creator.
        check(board, Object);
        if (!Meteor.isServer) return undefined;
        try {
          excelBoards = (await require('/server/lib/excelBoardWorkbook').readExcelBoards(importedBoard.excelBase64)).boards;
        } catch (error) {
          throw new Meteor.Error('invalid-import-format', error.message);
        }
        excelBoards = excelBoards.map(part => ({ ...part, rows: sanitizeImported(part.rows, 'excel-cells', this) }));
        importedBoard = excelBoards[0].rows;
        creator = new CsvCreator(data, { title: excelBoards[0].title });
        break;
      case 'markdown':
        // A markdown-kanban task list is plain text, not JSON - see
        // parseMarkdownKanban in models/lib/externalParsers.js.
        check(board, String);
        importedBoard = EXTERNAL_PARSERS.markdown(importedBoard);
        creator = new KanboardCreator(data, 'markdown');
        break;
      case 'todotxt':
        // todo.txt, one task per line - see models/lib/todoTxtFormat.js.
        check(board, String);
        try {
          importedBoard = EXTERNAL_PARSERS.todotxt(importedBoard);
        } catch (error) {
          throw new Meteor.Error('invalid-import-format', error.message);
        }
        creator = new KanboardCreator(data, 'todotxt');
        break;
      case 'taskwarrior':
        // Taskwarrior's `task export` JSON - see models/lib/taskwarriorFormat.js.
        // Sent as text: older versions write one object per line, not an array.
        check(board, String);
        try {
          importedBoard = EXTERNAL_PARSERS.taskwarrior(importedBoard);
        } catch (error) {
          throw new Meteor.Error('invalid-import-format', error.message);
        }
        creator = new KanboardCreator(data, 'taskwarrior');
        break;
      case 'focalboard':
        // A Focalboard board.jsonl - see models/lib/focalboardFormat.js. Sent
        // as text: one JSON object per line.
        check(board, String);
        try {
          importedBoard = EXTERNAL_PARSERS.focalboard(importedBoard);
        } catch (error) {
          throw new Meteor.Error('invalid-import-format', error.message);
        }
        creator = new KanboardCreator(data, 'focalboard');
        break;
      case 'todoist':
        // A Todoist project template (CSV) - see models/lib/todoistCsvFormat.js.
        check(board, String);
        try {
          importedBoard = EXTERNAL_PARSERS.todoist(importedBoard);
        } catch (error) {
          throw new Meteor.Error('invalid-import-format', error.message);
        }
        creator = new KanboardCreator(data, 'todoist');
        break;
      case 'meistertask':
        // A MeisterTask project CSV - see models/lib/meistertaskCsvFormat.js.
        check(board, String);
        try {
          importedBoard = EXTERNAL_PARSERS.meistertask(importedBoard);
        } catch (error) {
          throw new Meteor.Error('invalid-import-format', error.message);
        }
        creator = new KanboardCreator(data, 'meistertask');
        break;
      case 'obsidian':
        // An Obsidian Kanban plugin board - see models/lib/obsidianKanbanFormat.js.
        check(board, String);
        try {
          importedBoard = EXTERNAL_PARSERS.obsidian(importedBoard);
        } catch (error) {
          throw new Meteor.Error('invalid-import-format', error.message);
        }
        creator = new KanboardCreator(data, 'obsidian');
        break;
      case 'linear':
        // Linear's CSV export - see models/lib/linearCsvFormat.js.
        check(board, String);
        try {
          importedBoard = EXTERNAL_PARSERS.linear(importedBoard);
        } catch (error) {
          throw new Meteor.Error('invalid-import-format', error.message);
        }
        creator = new KanboardCreator(data, 'linear');
        break;
      case 'ticktick':
        // A TickTick backup CSV - see models/lib/ticktickCsvFormat.js.
        check(board, String);
        try {
          importedBoard = EXTERNAL_PARSERS.ticktick(importedBoard);
        } catch (error) {
          throw new Meteor.Error('invalid-import-format', error.message);
        }
        creator = new KanboardCreator(data, 'ticktick');
        break;
      case 'clickup':
        // A ClickUp task CSV - see models/lib/clickupCsvFormat.js.
        check(board, String);
        try {
          importedBoard = EXTERNAL_PARSERS.clickup(importedBoard);
        } catch (error) {
          throw new Meteor.Error('invalid-import-format', error.message);
        }
        creator = new KanboardCreator(data, 'clickup');
        break;
      case 'nullboard':
        // A Nullboard .nbx board file (JSON text) - see models/lib/nullboardFormat.js.
        check(board, String);
        try {
          importedBoard = EXTERNAL_PARSERS.nullboard(importedBoard);
        } catch (error) {
          throw new Meteor.Error('invalid-import-format', error.message);
        }
        creator = new KanboardCreator(data, 'nullboard');
        break;
      case 'pivotal':
        // A Pivotal Tracker stories CSV - see models/lib/pivotalCsvFormat.js.
        check(board, String);
        try {
          importedBoard = EXTERNAL_PARSERS.pivotal(importedBoard);
        } catch (error) {
          throw new Meteor.Error('invalid-import-format', error.message);
        }
        creator = new KanboardCreator(data, 'pivotal');
        break;
      case 'redmine':
        // Redmine's issues CSV - see models/lib/redmineCsvFormat.js.
        check(board, String);
        try {
          importedBoard = EXTERNAL_PARSERS.redmine(importedBoard);
        } catch (error) {
          throw new Meteor.Error('invalid-import-format', error.message);
        }
        creator = new KanboardCreator(data, 'redmine');
        break;
      case 'tasksorg':
        // A Tasks.org backup (JSON) - see models/lib/tasksorgFormat.js.
        check(board, Object);
        try {
          importedBoard = EXTERNAL_PARSERS.tasksorg(importedBoard);
        } catch (error) {
          throw new Meteor.Error('invalid-import-format', error.message);
        }
        creator = new KanboardCreator(data, 'tasksorg');
        break;
      case 'monday':
        // monday.com's "Export board to Excel" workbook - see
        // models/lib/mondayFormat.js. Like Planner, { excelBase64 }; the
        // parsed tasks are sanitized again below.
        check(board, Object);
        if (!Meteor.isServer) return undefined;
        try {
          importedBoard = await require('/server/lib/mondayWorkbook').readMondayWorkbook(importedBoard.excelBase64);
          importedBoard = EXTERNAL_PARSERS.monday(importedBoard);
        } catch (error) {
          throw new Meteor.Error('invalid-import-format', error.message);
        }
        importedBoard = sanitizeImported(importedBoard, 'monday', this);
        creator = new KanboardCreator(data, 'monday');
        break;
      case 'teamwork':
        // Teamwork.com's Excel task import template - see
        // models/lib/teamworkFormat.js. Like Planner, { excelBase64 }; the
        // parsed tasks are sanitized again below.
        check(board, Object);
        if (!Meteor.isServer) return undefined;
        try {
          importedBoard = await require('/server/lib/teamworkWorkbook').readTeamworkWorkbook(importedBoard.excelBase64);
          importedBoard = EXTERNAL_PARSERS.teamwork(importedBoard);
        } catch (error) {
          throw new Meteor.Error('invalid-import-format', error.message);
        }
        importedBoard = sanitizeImported(importedBoard, 'teamwork', this);
        creator = new KanboardCreator(data, 'teamwork');
        break;
      case 'superproductivity':
        // A Super Productivity backup (sp-backup_*.json), sent as text - see
        // models/lib/superProductivityFormat.js.
        check(board, String);
        try {
          importedBoard = EXTERNAL_PARSERS.superproductivity(importedBoard);
        } catch (error) {
          throw new Meteor.Error('invalid-import-format', error.message);
        }
        creator = new KanboardCreator(data, 'superproductivity');
        break;
      case 'taiga':
        // A Taiga project dump (one JSON object) - see models/lib/taigaFormat.js.
        check(board, Object);
        try {
          importedBoard = EXTERNAL_PARSERS.taiga(importedBoard);
        } catch (error) {
          throw new Meteor.Error('invalid-import-format', error.message);
        }
        creator = new KanboardCreator(data, 'taiga');
        break;
      case 'vikunja':
        // Vikunja's user data export - see models/lib/vikunjaFormat.js. The
        // import page sends the .zip as { zipBase64 }, or the text of its
        // data.json; server/lib/vikunjaArchive.js opens the zip under size
        // limits, and the parsed tasks are sanitized below.
        check(board, Match.OneOf(Object, String));
        if (!Meteor.isServer) return undefined;
        try {
          importedBoard = await require('/server/lib/vikunjaArchive').readVikunjaImport(importedBoard);
          importedBoard = EXTERNAL_PARSERS.vikunja(importedBoard);
        } catch (error) {
          throw new Meteor.Error('invalid-import-format', error.message);
        }
        importedBoard = sanitizeImported(importedBoard, 'vikunja', this);
        creator = new KanboardCreator(data, 'vikunja');
        break;
      case 'fizzy':
        // Fizzy's account export or personal data export - see
        // models/lib/fizzyFormat.js. server/lib/fizzyArchive.js opens the
        // .zip under size limits; the parsed tasks are sanitized below.
        check(board, Match.OneOf(Object, String));
        if (!Meteor.isServer) return undefined;
        try {
          if (importedBoard && typeof importedBoard === 'object'
            && (typeof importedBoard.zipFile === 'string' || typeof importedBoard.zipBase64 === 'string')) {
            importedBoard = await require('/server/lib/fizzyArchive').readFizzyExport(importedBoard);
          }
          importedBoard = EXTERNAL_PARSERS.fizzy(importedBoard);
        } catch (error) {
          throw new Meteor.Error('invalid-import-format', error.message);
        }
        importedBoard = sanitizeImported(importedBoard, 'fizzy', this);
        creator = new KanboardCreator(data, 'fizzy');
        break;
      case 'azuredevops':
      case 'mslists':
      case 'msproject':
        // Azure DevOps Boards CSV, Microsoft Lists CSV and Microsoft Project
        // XML - models/lib/azureDevOpsCsvFormat.js, msListsCsvFormat.js and
        // msProjectXmlFormat.js. Azure DevOps and Project are parsed first
        // (their people and XML), the parsed tasks sanitized below.
        check(board, String);
        try {
          importedBoard = EXTERNAL_PARSERS[importSource](importedBoard);
        } catch (error) {
          throw new Meteor.Error('invalid-import-format', error.message);
        }
        if (importSource !== 'mslists') importedBoard = sanitizeImported(importedBoard, importSource, this);
        creator = new KanboardCreator(data, importSource);
        break;
      case 'sandstormwekan':
      case 'sandstormprioritize':
      case 'sandstormyatl':
      case 'sandstormmutodo':
      case 'sandstormsandchat':
      case 'sandstormethercalc':
      case 'sandstormradicalecalendar':
      case 'sandstormradicalecontacts':
      case 'sandstormdavros':
      case 'sandstormhackercms':
      case 'sandstormgogs':
      case 'sandstormwordpress':
        // A Sandstorm grain backup (.zip) - server/lib/sandstormGrain.js reads
        // the app's data from it, models/lib/sandstorm/grainApps.js the board.
        check(board, Object);
        if (!Meteor.isServer) return undefined;
        try {
          importedBoard = await require('/server/lib/sandstormGrain').readSandstormGrainData(importedBoard, importSource);
          importedBoard = EXTERNAL_PARSERS[importSource](importedBoard);
        } catch (error) {
          throw new Meteor.Error('invalid-import-format', error.message);
        }
        importedBoard = sanitizeImported(importedBoard, importSource, this);
        creator = new KanboardCreator(data, importSource);
        break;
      case 'onenote':
      case 'teams':
        // OneNote and Teams: what server/apiImport.js fetched from Microsoft
        // Graph, or a file - models/lib/onenoteApiFormat.js and
        // chatExportFormats.js parseTeamsExport. A .zip and Teams' .tar are
        // opened on the server (server/lib/microsoftArchives.js).
        check(board, Match.OneOf(Object, Array, String));
        if (!Meteor.isServer) return undefined;
        try {
          const archives = require('/server/lib/microsoftArchives');
          if (importSource === 'teams') importedBoard = await archives.readTeamsExport(importedBoard);
          else importedBoard = await archives.readOnenoteExport(importedBoard);
          importedBoard = EXTERNAL_PARSERS[importSource](importedBoard);
        } catch (error) {
          throw new Meteor.Error('invalid-import-format', error.message);
        }
        importedBoard = sanitizeImported(importedBoard, importSource, this);
        creator = new KanboardCreator(data, importSource);
        break;
      case 'quire':
        // A Quire project CSV - see models/lib/quireCsvFormat.js.
        check(board, String);
        try {
          importedBoard = EXTERNAL_PARSERS.quire(importedBoard);
        } catch (error) {
          throw new Meteor.Error('invalid-import-format', error.message);
        }
        creator = new KanboardCreator(data, 'quire');
        break;
      case 'wrike':
        // Wrike's Excel import template - see models/lib/wrikeFormat.js. Like
        // Planner and monday.com, { excelBase64 }; the parsed tasks are
        // sanitized again below.
        check(board, Object);
        if (!Meteor.isServer) return undefined;
        try {
          importedBoard = await require('/server/lib/wrikeWorkbook').readWrikeWorkbook(importedBoard.excelBase64);
          importedBoard = EXTERNAL_PARSERS.wrike(importedBoard);
        } catch (error) {
          throw new Meteor.Error('invalid-import-format', error.message);
        }
        importedBoard = sanitizeImported(importedBoard, 'wrike', this);
        creator = new KanboardCreator(data, 'wrike');
        break;
      case 'businessmap':
        // A Businessmap (Kanbanize) Excel workbook - see
        // models/lib/businessmapFormat.js. Like monday.com, { excelBase64 };
        // the parsed tasks are sanitized again below.
        check(board, Object);
        if (!Meteor.isServer) return undefined;
        try {
          importedBoard = await require('/server/lib/businessmapWorkbook').readBusinessmapWorkbook(importedBoard.excelBase64);
          importedBoard = EXTERNAL_PARSERS.businessmap(importedBoard);
        } catch (error) {
          throw new Meteor.Error('invalid-import-format', error.message);
        }
        importedBoard = sanitizeImported(importedBoard, 'businessmap', this);
        creator = new KanboardCreator(data, 'businessmap');
        break;
      case 'notion':
        // Notion's Markdown & CSV export - see models/lib/notionFormat.js. The
        // import page sends the .zip as { zipBase64 }, or the text of one
        // database CSV; server/lib/notionArchive.js opens the zip under size
        // limits, and the parsed board is sanitized below.
        check(board, Match.OneOf(Object, String));
        if (!Meteor.isServer) return undefined;
        try {
          importedBoard = await require('/server/lib/notionArchive').readNotionImport(importedBoard);
          importedBoard = EXTERNAL_PARSERS.notion(importedBoard);
        } catch (error) {
          throw new Meteor.Error('invalid-import-format', error.message);
        }
        importedBoard = sanitizeImported(importedBoard, 'notion', this);
        creator = new KanboardCreator(data, 'notion');
        break;
      case 'plane':
        // Plane's issue export - see models/lib/planeFormat.js. The import
        // page sends the export .zip as { zipBase64 }, a workbook from it as
        // { xlsxBase64 }, or the text of its JSON or CSV file;
        // server/lib/planeArchive.js opens the zip and the workbook under size
        // limits, and the parsed tasks are sanitized below.
        check(board, Match.OneOf(Object, String));
        if (!Meteor.isServer) return undefined;
        try {
          importedBoard = await require('/server/lib/planeArchive').readPlaneImport(importedBoard);
          importedBoard = EXTERNAL_PARSERS.plane(importedBoard);
        } catch (error) {
          throw new Meteor.Error('invalid-import-format', error.message);
        }
        importedBoard = sanitizeImported(importedBoard, 'plane', this);
        creator = new KanboardCreator(data, 'plane');
        break;
      case 'planner':
        // Microsoft Planner's "Export plan to Excel" workbook - see
        // models/lib/plannerFormat.js. It arrives like the Excel import, as
        // { excelBase64 }; the cells are only text once the workbook is
        // opened, so the parsed tasks are sanitized again below.
        check(board, Object);
        if (!Meteor.isServer) return undefined;
        try {
          importedBoard = await require('/server/lib/plannerWorkbook').readPlannerWorkbook(importedBoard.excelBase64);
          importedBoard = EXTERNAL_PARSERS.planner(importedBoard);
        } catch (error) {
          throw new Meteor.Error('invalid-import-format', error.message);
        }
        importedBoard = sanitizeImported(importedBoard, 'planner', this);
        creator = new KanboardCreator(data, 'planner');
        break;
      case 'whiteboard':
      case 'applefreeform':
      case 'confluence':
        if (whiteboard) {
          const product = importSource === 'whiteboard' ? 'Whiteboard'
            : importSource === 'applefreeform' ? 'Apple Freeform' : 'Confluence';
          const title = product === 'Confluence' ? 'Confluence Whiteboard' : product;
          importedBoard = { board: { name: title }, columns: [{ title: product }],
            swimlanes: [{ name: 'Default' }], warnings: [], unsupported: [],
            tasks: [{ title, column_name: product, swimlane_name: 'Default' }] };
          creator = new KanboardCreator(data, importSource);
          creator.whiteboard = whiteboard;
          break;
        }
        // falls through
      case 'focalboardapi':
      case 'planka':
      case 'vikunjaapi':
      case 'planeapi':
      case 'mstodo':
      case 'kanbanflow':
      case 'teamworkapi':
      case 'basecamp':
      case 'plannerapi':
      case 'mslistsapi':
      case 'businessmapapi':
      case 'fizzyapi':
      case 'quireapi':
      case 'meistertaskapi':
      case 'googletasks':
      case 'todoistapi':
      case 'linearapi':
      case 'clickupapi':
      case 'notionapi':
      case 'redmineapi':
      case 'wrikeapi':
      case 'mondayapi':
      case 'azuredevopsapi':
      case 'ticktickapi':
      case 'googlekeep':
        // What server/apiImport.js fetched from the service's API (or that JSON
        // pasted) - see models/lib/<key>ApiFormat.js.
        check(board, Object);
        try {
          if (Meteor.isServer && importSource === 'basecamp' && data.apiImportProject &&
              data.apiImportProject === String(board.project?.id)) {
            const { attachmentSignIn } = require('./lib/importAttachmentAuth');
            const { plannedApiImportSource } = require('./lib/listSyncSourceIdentity');
            const base = attachmentSignIn(importSource, data.attachmentAuth)?.base;
            linkedImportSource = plannedApiImportSource(importSource, base, data.apiImportProject);
          }
          if (Meteor.isServer && importSource === 'confluence' && data.apiImportProject &&
              data.apiImportProject === (board.database ? `database-${board.database.id}` : board.space?.id) && data.apiImportUrl) {
            const { plannedApiImportSource } = require('./lib/listSyncSourceIdentity');
            linkedImportSource = plannedApiImportSource(importSource, data.apiImportUrl, data.apiImportProject);
          }
          if (Meteor.isServer && importSource === 'focalboardapi' && data.apiImportProject &&
              data.apiImportProject === board.board?.id && data.apiImportUrl) {
            const { plannedApiImportSource } = require('./lib/listSyncSourceIdentity');
            linkedImportSource = plannedApiImportSource(importSource, data.apiImportUrl, data.apiImportProject);
          }
          const options = linkedImportSource?.type === 'basecamp' ? { linkedBasecamp: true }
            : importSource === 'todoistapi' && data.apiImportProject && data.apiImportProject === board.project?.id
            ? { forSync: true, linkedImport: true } : undefined;
          const fields = linkedImportSource?.type === 'focalboardapi'
            ? { linkedImport: true, syncFields: ['comments', 'checklists'] } : data.importFields;
          importedBoard = EXTERNAL_PARSERS[importSource](importedBoard, fields, options);
        } catch (error) {
          throw new Meteor.Error('invalid-import-format', error.message);
        }
        creator = new KanboardCreator(data, importSource);
        break;
      case 'kanri':
        // Kanri's JSON export, one board or all data - see models/lib/kanriFormat.js.
        check(board, Object);
        try {
          importedBoard = EXTERNAL_PARSERS.kanri(importedBoard);
        } catch (error) {
          throw new Meteor.Error('invalid-import-format', error.message);
        }
        creator = new KanboardCreator(data, 'kanri');
        break;
      case 'orgmode':
        // An Org mode outline (Emacs, Orgzly, Beorg) - see models/lib/orgModeFormat.js.
        check(board, String);
        try {
          importedBoard = EXTERNAL_PARSERS.orgmode(importedBoard);
        } catch (error) {
          throw new Meteor.Error('invalid-import-format', error.message);
        }
        creator = new KanboardCreator(data, 'orgmode');
        break;
      case 'mail':
      case 'ical':
      case 'googletakeout':
      case 'slack':
      case 'mattermost':
      case 'whatsapp':
      case 'evernote':
      case 'telegram':
      case 'discord':
      case 'rocketchat':
      case 'outlook':
        // Mail, calendars, chats and notes - models/lib/mailFormat.js,
        // icalendarFormat.js, chatExportFormats.js, enexFormat.js and
        // googleTakeoutFormat.js. The zips and the MIME and XML decoders are
        // server-only (server/lib/chatArchives.js, mailImport.js, enexImport.js).
        check(board, Match.OneOf(Object, Array, String));
        if (!Meteor.isServer) return undefined;
        try {
          importedBoard = await require('/server/lib/messageImports').parseMessageImport(importSource, importedBoard);
        } catch (error) {
          throw new Meteor.Error('invalid-import-format', error.message);
        }
        importedBoard = sanitizeImported(importedBoard, importSource, this);
        creator = new KanboardCreator(data, importSource);
        break;
      case 'wordpress':
      case 'wordpressjson':
      case 'ghost':
      case 'blogger':
      case 'markdownsite':
      case 'htmlsite':
      case 'substack':
        // Websites and CMSes: read on the server (server/lib/websiteImport.js)
        // into pages and posts, a card each (models/lib/websiteFormat.js); a
        // site's .zip is opened there, with openZip's size limits.
        check(board, Match.OneOf(Object, Array, String));
        if (!Meteor.isServer) return undefined;
        try {
          importedBoard = await require('/server/lib/websiteImport').parseWebsiteImport(importSource, importedBoard);
        } catch (error) {
          throw new Meteor.Error('invalid-import-format', error.message);
        }
        importedBoard = sanitizeImported(importedBoard, importSource, this);
        creator = new KanboardCreator(data, importSource);
        break;
      case 'leo':
        // The Leo literate editor's outline - see models/lib/leoOutline.js.
        check(board, String);
        if (!Meteor.isServer) return undefined;
        try {
          importedBoard = require('/server/lib/leoImport').parseLeo(board);
        } catch (error) {
          throw new Meteor.Error('invalid-import-format', error.message);
        }
        importedBoard = sanitizeImported(importedBoard, 'leo', this);
        creator = new KanboardCreator(data, 'leo');
        break;
      case 'opml':
        // An OPML outline (Workflowy, Dynalist, OmniOutliner, Logseq) - see
        // models/lib/opmlOutline.js.
        check(board, String);
        if (!Meteor.isServer) return undefined;
        try {
          importedBoard = require('/server/lib/opmlImport').parseOpml(board);
        } catch (error) {
          throw new Meteor.Error('invalid-import-format', error.message);
        }
        importedBoard = sanitizeImported(importedBoard, 'opml', this);
        creator = new KanboardCreator(data, 'opml');
        break;
      default:
        // NextCloud Deck / OpenProject / GitHub / GitLab / Gitea / Forgejo:
        // normalize the platform's JSON to the common Kanboard shape and reuse
        // the Kanboard creator. Parse the SANITIZED copy: `board` is the raw
        // upload, and parsing it would store the markup and prototype keys the
        // boundary above removed - while Problems reports them as sanitized.
        if (EXTERNAL_PARSERS[importSource]) {
          check(board, Match.OneOf(Object, Array));
          importedBoard = EXTERNAL_PARSERS[importSource](importedBoard, importSource === 'openproject' ? data.importFields : undefined);
          creator = new KanboardCreator(data, importSource);
        }
        break;
    }
    // The upload has been read and parsed: it is not kept on the disk. (One
    // that failed to parse is removed by the hourly sweep.)
    // The people preview reads the same upload once more for the import itself.
    if (uploadId && importSource !== 'hackernews' && data.previewPeople !== true) await require('/server/lib/importUpload').removeUpload(uploadId);
    if (!creator) {
      throw new Meteor.Error('invalid-import-source', `Unknown import source: ${importSource}`);
    }

    // 1. check all parameters are ok from a syntax point of view
    //creator.check(board);

    // 2. check parameters are ok from a business point of view (exist &
    // authorized) nothing to check, everyone can import boards in their account

    // 3. create all elements, bounded by a hard deadline on the server so a hung
    // import (e.g. a database operation that never returns) surfaces a timeout error
    // to the client instead of spinning forever. The client also runs its own watchdog.
    // The import runs under a run record written before its first write
    // (server/importRuns.js), so one that stops halfway is listed in Admin
    // Panel -> Problems -> Recovery to keep or discard. When the deadline
    // answers the client, the writer is told to stop at its next stage.
    // The people of the file, for the import page's map-members step, read by
    // the same parser that imports it - nothing is created
    // (models/lib/importMembersMode.js importedPeople).
    if (data.previewPeople === true && creator instanceof KanboardCreator) {
      return creator.peopleForMapping(importedBoard);
    }
    const placeBoard = async (boardId, batch = false) => {
      if (!boardId || (!batch && !data.workspaceName)) return;
      const { placeImportedBoards, workspaceName } = require('/server/lib/importWorkspace');
      await placeImportedBoards(this.userId, [boardId], workspaceName(data.workspaceName, batch ? importSource : null));
    };
    if (data.workspaceName?.trim()) {
      await require('/server/lib/importWorkspace').placeImportedBoards(this.userId, [], data.workspaceName);
    }
    const createWithProfile = async (target, input, replaceId) => {
      if (data.workspaceName?.trim()) target.importWorkspaceName = data.workspaceName;
      const { featureProfileBoardTemplate, applyProfileDefaultsToExternalImport } = require('/server/lib/featureProfileBoardTemplate');
      const template = await featureProfileBoardTemplate(this.userId);
      if (template && target instanceof WekanCreator) target.featureProfileBoardTemplate = template;
      const boardId = await target.create(input, replaceId);
      if (template && boardId && !(target instanceof WekanCreator)) {
        await applyProfileDefaultsToExternalImport(boardId, template);
      }
      return boardId;
    };
    if (importSource === 'hackernews') {
      const { withStories } = require('/server/lib/hackerNewsImport');
      const execute = async job => {
        const replaceId = await replaceableBoardId(this.userId, currentBoard);
        creator.plankaTransfer = job;
        return withStories({
          file: uploadedFile, url: board.url, job,
          comments: !data.importFields?.length || data.importFields.includes('comments'),
          sanitize: value => sanitizeImported(value, importSource, this),
        }, async (parsed, rows) => {
          creator.hackerNewsComments = rows;
          pruneImportDocument(parsed, data.importFields, importSource);
          const id = await require('/server/importRuns').trackImport({
            userId: this.userId, source: importSource, creator,
            execute: () => createWithProfile(creator, parsed, replaceId),
          }).promise;
          await placeBoard(id);
          return id;
        });
      };
      try {
        return await (data.plankaTransferId
          ? require('/server/lib/plankaTransfer').run(this, data.plankaTransferId, execute) : execute());
      } catch (error) {
        if (error instanceof Meteor.Error) throw error;
        const reason = error.code ? String(error.code) : error.message;
        throw new Meteor.Error('hackernews-read-failed', reason);
      } finally {
        if (uploadId) await require('/server/lib/importUpload').removeUpload(uploadId);
      }
    }
    // "One board per project" (the import page's checkbox, or splitBy in the
    // REST body): a document of the generalized importer becomes one board per
    // swimlane (models/lib/importSplit.js) - a tool's export that holds several
    // projects then imports as several boards, as a Trello .zip does. Each part
    // is its own tracked import run with its own deadline; the first board's
    // id is returned, and every one is on All Boards.
    // A workbook with several boards - "Export all boards" writes one sheet
    // per board - imports each sheet as its own board, the same way: its own
    // run and deadline, the first board's id returned. The mapping the page
    // confirmed applies to the sheets with the first sheet's header.
    if (Meteor.isServer && excelBoards && excelBoards.length > 1) {
      let firstBoardId = null;
      for (let i = 0; i < excelBoards.length; i += 1) {
        const part = excelBoards[i];
        const partData = { ...data, csvMapping: mappingForSheet(data.csvMapping, excelBoards, i) };
        const partCreator = new CsvCreator(partData, { title: part.title });
        const tracked = require('/server/importRuns').trackImport({ userId: this.userId, source: importSource,
          creator: partCreator, execute: () => createWithProfile(partCreator, part.rows, null) });
        const boardId = await withDeadline(
          tracked.promise,
          importDeadlineFor(importDeadlineMs(), part.rows),
          () => { tracked.abort(); return new Meteor.Error('import-timeout', 'Import took too long and was aborted'); },
        );
        await placeBoard(boardId, true);
        if (!firstBoardId) firstBoardId = boardId;
      }
      return firstBoardId;
    }
    if (Meteor.isServer && data.splitBy === 'swimlane' && creator instanceof KanboardCreator) {
      const { splitBySwimlane } = require('./lib/importSplit');
      let parts;
      try {
        parts = splitBySwimlane(importedBoard);
      } catch (error) {
        throw new Meteor.Error('invalid-import-format', error.message);
      }
      if (parts.length > 1) {
        let firstBoardId = null;
        for (const part of parts) {
          const partCreator = new KanboardCreator(data, importSource);
          if (linkedImportSource) partCreator.importSyncSource = linkedImportSource;
          const tracked = require('/server/importRuns').trackImport({ userId: this.userId, source: importSource,
            creator: partCreator, execute: () => createWithProfile(partCreator, part, null) });
          const boardId = await withDeadline(
            tracked.promise,
            importDeadlineFor(importDeadlineMs(), part),
            () => { tracked.abort(); return new Meteor.Error('import-timeout', 'Import took too long and was aborted'); },
          );
          await placeBoard(boardId, true);
          if (!firstBoardId) firstBoardId = boardId;
        }
        return firstBoardId;
      }
    }
    if (Meteor.isServer) {
      if (linkedImportSource) creator.importSyncSource = linkedImportSource;
      const github = importSource === 'github' && require('/server/lib/githubImportContext').githubImportContext.getStore();
      if (github) {
        creator.importSyncSource = github.source;
        creator.githubJobId = github.jobId;
        creator.importWorkspaceName = github.workspaceName;
        creator.githubLegacy = github.legacy;
      }
      const projectId = importSource === 'businessmapapi' && Number.isSafeInteger(board.board?.board_id)
        ? String(board.board.board_id)
        : importSource === 'wrikeapi' ? board.folder?.id
        : importSource === 'teamworkapi' ? require('./lib/teamworkApiFormat').teamworkId(board.project?.id)
        : board.project?.id;
      const projectMatches = data.apiImportProject && data.apiImportProject === projectId;
      const projectSource = ['youtrackapi', 'azuredevopsapi', 'ticktickapi', 'todoistapi', 'planeapi', 'businessmapapi', 'wrikeapi', 'teamworkapi'].includes(importSource);
      const sourceUrl = projectSource ? data.apiImportUrl ?? data.attachmentAuth?.url : data.attachmentAuth?.url;
      if ((['jira', 'openproject'].includes(importSource) && sourceUrl && data.apiImportProject) ||
          (projectSource && projectMatches && (['ticktickapi', 'todoistapi'].includes(importSource) || sourceUrl))) {
        const { plannedApiImportSource } = require('./lib/listSyncSourceIdentity');
        creator.importSyncSource = plannedApiImportSource(importSource, sourceUrl, data.apiImportProject);
        if (creator.importSyncSource?.type === 'azuredevopsapi') {
          const { azureImportedStates } = require('./lib/apiImport/azuredevopsapi');
          importedBoard.importStatusIds = azureImportedStates(board, importedBoard.tasks);
        }
      }
      const containerId = importSource === 'linearapi' ? board.team?.id
        : importSource === 'mondayapi' ? board.board?.id
        : importSource === 'asana' ? board.project?.gid
        : importSource === 'clickupapi' ? String(board.list?.id ?? '')
        : importSource === 'notionapi' ? board.source?.id
        : importSource === 'plannerapi' ? board.plan?.id
        : importSource === 'quireapi' ? board.project?.oid
        : importSource === 'meistertaskapi' && Number.isSafeInteger(board.project?.id) ? String(board.project.id)
        : importSource === 'kanbanflow' ? board.board?._id : undefined;
      if (data.apiImportProject && data.apiImportProject === containerId) {
        const { plannedApiImportSource } = require('./lib/listSyncSourceIdentity');
        creator.importSyncSource = plannedApiImportSource(importSource, undefined, data.apiImportProject);
      }
      if (importSource === 'onenote' && data.apiImportProject && board.notebooks?.length === 1 &&
          board.notebooks[0]?.id === data.apiImportProject) {
        const { plannedApiImportSource } = require('./lib/listSyncSourceIdentity');
        const { oneNoteSectionMappings } = require('./lib/onenoteApiFormat');
        creator.importSyncSource = plannedApiImportSource(importSource, undefined, data.apiImportProject);
        importedBoard.importStatusIds = oneNoteSectionMappings(board.notebooks[0]);
      }
      if (importSource === 'vikunjaapi' && data.apiImportProject === String(board.project?.id) && data.apiImportUrl) {
        const { plannedApiImportSource } = require('./lib/listSyncSourceIdentity');
        creator.importSyncSource = plannedApiImportSource(importSource, data.apiImportUrl, data.apiImportProject);
      }
      if (importSource === 'taiga' && data.apiImportProject && board.syncProjectId === data.apiImportProject &&
          data.attachmentAuth?.url) {
        const { plannedApiImportSource } = require('./lib/listSyncSourceIdentity');
        creator.importSyncSource = plannedApiImportSource(importSource, data.attachmentAuth.url, data.apiImportProject);
      }
      if (importSource === 'kanboard' && data.apiImportProject && data.apiImportUrl) {
        const { plannedApiImportSource } = require('./lib/listSyncSourceIdentity');
        const { kanboardImportMapping } = require('./lib/apiImport/kanboard');
        const mapping = kanboardImportMapping(board, data.apiImportProject);
        if (mapping) {
          creator.importSyncSource = plannedApiImportSource(importSource, data.apiImportUrl, data.apiImportProject);
          importedBoard.importStatusIds = mapping.statusIds;
          const ids = new Set();
          for (const task of importedBoard.tasks) {
            if (!task.externalId || ids.has(task.externalId)) throw new Meteor.Error('invalid-import-format');
            ids.add(task.externalId);
          }
          for (const lane of importedBoard.swimlanes) {
            const id = board.swimlanes?.find(row => row.name === lane.name)?.id;
            if (/^[1-9]\d*$/.test(String(id))) lane.kanboardId = String(id);
          }
          importedBoard.tasks.forEach((task, index) => { task.column_index = mapping.taskColumns[index]; });
        }
      }
      if (importSource === 'planka' && data.apiImportProject && data.apiImportProject === String(board.planka.item.id)) {
        const { plannedApiImportSource } = require('./lib/listSyncSourceIdentity');
        creator.importSyncSource = plannedApiImportSource(importSource, data.apiImportUrl, data.apiImportProject);
        if (creator.importSyncSource) {
          const { addPlankaSyncChecklists } = require('./lib/plankaApiFormat');
          importedBoard.tasks = addPlankaSyncChecklists(board.planka, importedBoard.tasks);
        }
      }
      if (importSource === 'deck' && data.apiImportProject && data.apiImportProject === String(board.id)) {
        const { plannedApiImportSource } = require('./lib/listSyncSourceIdentity');
        creator.importSyncSource = plannedApiImportSource(importSource, data.attachmentAuth?.url, data.apiImportProject);
      }
      if (importSource === 'fizzyapi' && data.apiImportProject && data.apiImportProject === board.board?.id) {
        const { plannedApiImportSource } = require('./lib/listSyncSourceIdentity');
        creator.importSyncSource = plannedApiImportSource(importSource, data.attachmentAuth?.url, data.apiImportProject);
      }
      if (importSource === 'redmineapi' && data.attachmentAuth?.url &&
          data.apiImportProject === String(board.project?.id)) {
        const { plannedApiImportSource } = require('./lib/listSyncSourceIdentity');
        creator.importSyncSource = plannedApiImportSource(importSource, data.attachmentAuth.url, data.apiImportProject);
        if (creator.importSyncSource) {
          const { redmineImportedStatuses } = require('./lib/redmineApiFormat');
          importedBoard.importStatusIds = redmineImportedStatuses(board.issues);
        }
      }
      if (importSource === 'mslistsapi') {
        const { plannedApiImportSource } = require('./lib/listSyncSourceIdentity');
        creator.importSyncSource = plannedApiImportSource(importSource, board.siteUrl, board.id);
        if (creator.importSyncSource) {
          const { msListsImportMapping } = require('./lib/apiImport/mslistsapi');
          Object.assign(importedBoard, msListsImportMapping(board, importedBoard.tasks));
        }
      }
      const replaceId = await replaceableBoardId(this.userId, currentBoard);
      let tracked;
      const create = () => {
        tracked = require('/server/importRuns').trackImport({ userId: this.userId, source: importSource, creator,
          execute: () => createWithProfile(creator, importedBoard, replaceId) });
        return tracked.promise;
      };
      const begin = () => (github || importSource === 'kanboard' || resumableApiImport(importSource)) && creator.importSyncSource && !Meteor.settings.public?.sandstorm
        ? require('/server/lib/apiBoardReimport').importApiBoard(creator, this.userId, importedBoard, create)
        : create();
      const operation = creator.importSyncSource?.type === 'kanboard' && data.kanboardOperation;
      let boardId;
      if (resumableApiImport(importSource) && (data.plankaTransferId || data.plankaBatchId)) {
        const { run, lookup } = require('/server/lib/plankaTransfer');
        const execute = async job => {
          await job.checkpoint();
          creator.plankaTransfer = job;
          return begin();
        };
        if (data.plankaTransferId) {
          boardId = await run(this, data.plankaTransferId, execute);
        } else {
          const batch = lookup(this.userId, data.plankaBatchId);
          if (!batch?.batchKey || batch.batchKey !== data.plankaBatchKey) throw new Meteor.Error('error-notAuthorized');
          boardId = await execute(batch);
        }
      } else if (operation) {
        const { run, lookup } = require('/server/lib/kanboardOperation');
        const execute = async job => {
          creator.kanboardJob = job;
          await job.checkpoint();
          const id = await begin();
          if (job.cancelled) throw new Meteor.Error('cancelled');
          return id;
        };
        const batch = lookup(this.userId, operation);
        if (batch && (!batch.batchKey || batch.batchKey !== data.kanboardBatchKey)) throw new Meteor.Error('error-notAuthorized');
        boardId = await (batch ? execute(batch) : run(this, operation, execute));
      } else {
        boardId = await withDeadline(
          begin(),
          importDeadlineFor(importDeadlineMs(), importedBoard, importSource),
          () => { creator.importAborted = true; tracked?.abort(); return new Meteor.Error('import-timeout', 'Import took too long and was aborted'); },
        );
      }
      if (github) github.reused = !!creator.resumeBoard && !creator.githubOwnBoard;
      await placeBoard(boardId);
      if (boardId && importSource !== 'planka' && data.rememberSyncCredential && data.attachmentAuth && creator.importSyncSource) {
        const { rememberImportSyncCredential } = require('/server/lib/importSyncCredentials');
        await rememberImportSyncCredential(boardId, this.userId, creator.importSyncSource, data.attachmentAuth);
      }
      return boardId;
    }
    return await creator.create(importedBoard, await replaceableBoardId(this.userId, currentBoard));
  },
});

Meteor.methods({
  // #1173: import INTO the board that is open, beside the thing whose menu was
  // used - a swimlane below that swimlane, a list after that list, a card below
  // that card. The document is the same one the export writes, and `fields` is
  // the same selection popup; on this side it means what to BRING IN.
  async importScoped(target, doc, fields, attachmentAuth, peopleOptions, transferId) {
    check(transferId, Match.Optional(String));
    check(target, Object);
    check(target.boardId, String);
    check(target.swimlaneId, Match.Maybe(String));
    check(target.listId, Match.Maybe(String));
    check(target.cardId, Match.Maybe(String));
    check(target.checklistId, Match.Maybe(String));
    check(doc, Object);
    check(fields, Match.Maybe([String]));
    const { isAttachmentAuthShape } = require('./lib/importAttachmentAuth');
    check(attachmentAuth, Match.Maybe(Match.Where(isAttachmentAuthShape)));
    check(peopleOptions, Match.Maybe(Match.OneOf(Boolean, {
      preview: Match.Optional(Boolean),
      mapping: Match.Optional([{ source: String, userId: String }]),
    })));
    // Keep the scoped sibling explicit too. Board helpers are authorization
    // checks for an authenticated user; they are not an authentication guard.
    if (!this.userId) {
      recordAnonymousImportAttempt('importScoped', this.connection);
      throw new Meteor.Error('error-notAuthorized');
    }
    const userId = this.userId;
    await assertImportEnabled();

    const board = await ReactiveCache.getBoard(target.boardId);
    if (!board) throw new Meteor.Error('board-not-found', 'Board not found');
    requireBoardMutation(userId, board, 'importScoped', Meteor);
    if (peopleOptions && typeof peopleOptions === 'object' && !board.hasAdmin(userId)) {
      throw new Meteor.Error('error-notAuthorized');
    }
    if (doc._format && doc._format !== 'wekan-board-1.0.0') {
      throw new Meteor.Error('invalid-format', `Unknown export format: ${doc._format}`);
    }

    if (!Meteor.isServer) return null;
    const { ScopedImporter } = require('./server/scopedImporter');
    let parsedFile = null;
    try {
      if (typeof doc.excelBase64 === 'string') {
        const { readExcelBoards } = require('/server/lib/excelBoardWorkbook');
        const { importHeaderNames } = require('/server/lib/importHeaderNames');
        const { parseScopedExcel } = require('./lib/csvImportMapping');
        const translations = await importHeaderNames();
        parsedFile = { format: 'excel', document: parseScopedExcel(await readExcelBoards(doc.excelBase64, translations), translations) };
      } else if (typeof doc.text === 'string') {
        if (doc.scopedTextFormat === 'opml') parsedFile = { format: 'opml', document: require('/server/lib/opmlImport').parseOpml(doc.text) };
        if (doc.scopedTextFormat === 'leo') parsedFile = { format: 'leo', document: require('/server/lib/leoImport').parseLeo(doc.text) };
        if (doc.scopedTextFormat === 'csv') {
          const { importHeaderNames } = require('/server/lib/importHeaderNames');
          const { parseScopedCsv } = require('./lib/csvImportMapping');
          parsedFile = { format: 'csv', document: parseScopedCsv(doc.text, await importHeaderNames()) };
        }
      }
    } catch (error) {
      throw new Meteor.Error('invalid-import-format', error.message);
    }
    const { scopedExternalDocument, scopedJiraImportPath } = require('./lib/scopedExternalImport');
    const safeDoc = sanitizeImported(parsedFile?.document ?? doc, 'scoped', this,
      parsedFile ? undefined : scopedJiraImportPath(doc));
    const mappedUserId = peopleOptions === true && board.isActiveMember(userId) ? userId : undefined;
    const peopleMapping = peopleOptions?.mapping?.filter(row => board.isActiveMember(row.userId));
    let scopedDoc;
    try {
      const selected = field => !fields?.length || fields.includes(field);
      scopedDoc = scopedExternalDocument(safeDoc, {
        importFields: fields,
        parsedFileFormat: parsedFile?.format,
        includeScrum: selected('scrum'),
        includeSubtasks: selected('subtasks'),
        includeDependencies: selected('dependencies'),
        includePeople: selected('people'),
        anonymizePeople: selected('people') && (await getImportExportSecuritySettings()).anonymizeImportUsers,
        includeLabels: selected('labels'),
        includeCustomFields: selected('custom-fields'),
        includeDates: selected('dates'),
        mappedUserId,
        peopleMapping,
        previewPeople: peopleOptions?.preview === true,
        includeLists: !target.cardId,
      });
    }
    catch (error) { throw new Meteor.Error('invalid-import-format', error.message); }
    if (peopleOptions?.preview) return scopedDoc !== safeDoc ? scopedDoc.people || [] : [];
    const importer = new ScopedImporter(target, scopedDoc, {
      externalSource: scopedDoc !== safeDoc ? scopedDoc.externalSource : null,
      attachmentAuth,
      mappedUserId,
      peopleMapping,
      userId,
      fields,
      source: 'method:importScoped',
    });
    const runImport = async () => {
      const result = await importer.run();
      const scope = [target.boardId, target.swimlaneId, target.listId, target.cardId, target.checklistId]
        .filter(Boolean).join(':');
      await require('/server/lib/dataAccessLog').recordTransfer(userId, 'import-scoped', scope);
      return result;
    };
    if (transferId && scopedDoc.externalSource === 'kanboard' && scopedDoc !== safeDoc) {
      return require('/server/lib/kanboardOperation').run(this, transferId, job => {
        importer.kanboardJob = job;
        return runImport();
      });
    }
    if (transferId && resumableApiImport(scopedDoc.externalSource) && scopedDoc !== safeDoc) {
      return require('/server/lib/plankaTransfer').run(this, transferId, job => {
        importer.plankaTransfer = job;
        return runImport();
      });
    }
    return withDeadline(
      runImport(),
      importDeadlineFor(importDeadlineMs(), scopedDoc, scopedDoc.externalSource),
      () => new Meteor.Error('import-timeout', 'Import took too long and was aborted'),
    );
  },
});

Meteor.methods({
  async cloneBoard(sourceBoardId, currentBoardId) {
    check(sourceBoardId, String);
    check(currentBoardId, Match.Maybe(String));

    // Cloning reads a board (like export) and creates a new one (like import), so
    // it is gated by the disable-all-import master switch (and, via Exporter.build,
    // the disable-all-export switch).
    await assertImportEnabled();

    // Authorization: a caller may only clone (which reads the entire board)
    // a source board they are allowed to see. Without this check any
    // authenticated user could clone an arbitrary private board by ID.
    // We reuse the same guard the REST export route uses (canExport ->
    // board.isVisibleBy), since cloning exposes the same data as an export.
    if (!this.userId) {
      throw new Meteor.Error('error-notAuthorized');
    }
    // CreateBleed: a clone is a new board.
    await assertMayCreateBoardOnServer(this.userId, 'method:cloneBoard');
    // The board's export without its file data: the attachments' rows only.
    // Their files are streamed from the source board's own storage into the
    // copy as the importer reaches them, one at a time, instead of every file
    // of the board riding in the document as base64.
    const exporter = new Exporter(sourceBoardId, undefined, { excludeAttachments: true });
    const user = await ReactiveCache.getUser(this.userId);
    if (!user || !(await exporter.canExport(user))) {
      throw new Meteor.Error('error-notAuthorized');
    }

    const data = await exporter.build();
    const additionalData = {};

    //get the members to map
    // getMembersToMap is async: without the await this was a Promise, whose
    // .forEach below threw, so every clone stopped here.
    const membersMapping = await getMembersToMap(data);

    //now mirror the mapping done in finishImport in client/components/import/import.js:
    if (membersMapping) {
      const mappingById = {};
      membersMapping.forEach(member => {
        if (member.wekanId) {
          mappingById[member.id] = member.wekanId;
        }
      });
      additionalData.membersMapping = mappingById;
    }

    const creator = new WekanCreator(additionalData);
    if (Meteor.isServer) {
      // The source files, found once: the importer asks for a stream as it
      // reaches each attachment row.
      const Attachments = require('/models/attachments').default;
      const { fileStoreStrategyFactory } = require('/models/attachments.server');
      const sources = new Map((await Attachments.collection.find({ 'meta.boardId': sourceBoardId }).fetchAsync())
        .map(fileObj => [fileObj._id, fileObj]));
      creator.attachmentStream = attachment => {
        const fileObj = attachment && sources.get(attachment._id);
        if (!fileObj) return null;
        try {
          return fileStoreStrategyFactory.getFileStrategy(fileObj, 'original').getReadStream() || null;
        } catch (e) {
          return null;
        }
      };
    }
    //data.title = `${data.title  } - ${  TAPi18n.__('copyCardPopup-title')}`;
    data.title = `${data.title}`;
    const replaceId = await replaceableBoardId(this.userId, currentBoardId);
    if (Meteor.isServer) {
      // A copy writes a board the way an import does, and stops the same way.
      return await require('/server/importRuns').trackImport({ userId: this.userId, source: 'clone', creator,
        execute: () => creator.create(data, replaceId) }).promise;
    }
    return await creator.create(data, replaceId);
  },
});
