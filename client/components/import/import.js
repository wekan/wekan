import { startPlankaTransfer, plankaProgress, controlPlankaTransfer } from '/client/lib/plankaTransfer';
import { restoreNotionImportProgress, saveNotionImportProgress } from '/client/lib/notionImportRecovery';
import { mergeNotionImportBatch, nextNotionImportCursor } from '/models/lib/notionImportBatches';
import { ReactiveCache } from '/imports/reactiveCache';
import { trelloGetMembersToMap } from './trelloMembersMapper';
import { FlowRouter } from 'meteor/ostrio:flow-router-extra';
import { wekanGetMembersToMap } from './wekanMembersMapper';
import { csvGetMembersToMap } from './csvMembersMapper';
import { jiraGetMembersToMap } from '/models/lib/jiraMembersMapper';
import getSlug from 'limax';
import { UserSearchIndex } from '/models/users';
import { Utils } from '/client/lib/utils';
import { productNameOrDefault } from '/models/lib/productName';
import { BOARD_EXPORT_FIELDS } from '/models/lib/exportFields';
import {
  selection as importSelection,
  selectedFields,
  readExportFile,
} from '/client/components/boards/exportScope';
import { pruneImportDocument } from '/models/lib/importParts';
import { importDeadlineFor } from '/models/lib/importDeadline';
import { readBulkImportFiles, expandFiles, documentForFile, isGeneralizedSource } from '/models/lib/importManyFiles';
import { IMPORT_SOURCES, importSource as importSourceSpec, acceptFor, isApiImport } from '/models/lib/importSources';
import { importProductKey, importMethods, isRadicale, radicaleTypes } from '/models/lib/importMethods';
import { intlLocaleFor } from '/client/lib/ganttLocale';
import { TAPi18n } from '/imports/i18n';
import TrelloImportJobs from '/models/trelloImportJobs';
import GithubImportJobs from '/models/githubImportJobs';
import { csvMappingData, startCsvMapping } from './csvMapping';
import { parseCsvImportText } from '/models/lib/csvImportMapping';
import { parseJiraMarkup } from '/models/lib/jiraHtmlImport';
import { isJiraCsv, parseJiraCsv } from '/models/lib/jiraCsvImport';

const { jiraEstimateCandidates, discoveredJiraEstimateMapping } = require('/models/lib/jiraEstimateMapping');
const { attachmentAuthFields, isAttachmentAuthShape } = require('/models/lib/importAttachmentAuth');

// The sign-in for an import's attachment files (models/lib/importAttachmentAuth.js),
// read from the page when Import is pressed and held only until that import
// is sent: the map-members step comes between, and the fields are gone by then.
// The token field is emptied at once.
function takeAttachmentAuth(tpl, importTpl) {
  importTpl.attachmentAuth = null;
  importTpl.apiImportProject = null;
  importTpl.rememberSyncCredential = false;
  const fetched = tpl.fetchedAttachmentAuth;
  tpl.fetchedAttachmentAuth = null;
  importTpl.syncProject = null;
  const source = tpl.selectedSource?.() || Session.get('importSource');
  if (fetched?.syncProject && fetched.service === source && !tpl.find('.js-import-file')?.files.length &&
      fetched.text === tpl.find('.js-import-json')?.value) {
    importTpl.syncProject = fetched.syncProject;
    return;
  }
  if (!attachmentAuthFields(source)) return;
  const field = cls => tpl.find(cls);
  const value = cls => (field(cls) ? field(cls).value.trim() : '');
  const auth = { url: value('.js-import-attachment-url'), username: value('.js-import-attachment-username'),
    token: value('.js-import-attachment-token') };
  if (field('.js-import-attachment-token')) field('.js-import-attachment-token').value = '';
  if (auth.token) importTpl.attachmentAuth = auth;
  else if (fetched && !field('.js-import-file')?.files.length &&
      fetched.text === field('.js-import-json')?.value) {
    importTpl.attachmentAuth = fetched.credentials;
    importTpl.apiImportProject = fetched.projectId;
    importTpl.rememberSyncCredential = fetched.rememberSyncCredential;
  }
}

// Sent with ONE import call, then forgotten.
function attachmentAuthData(importTpl) {
  if (importTpl.syncProject) {
    const project = importTpl.syncProject;
    importTpl.syncProject = null;
    return project;
  }
  const auth = importTpl.attachmentAuth;
  const project = importTpl.apiImportProject;
  const remember = importTpl.rememberSyncCredential;
  importTpl.attachmentAuth = null;
  importTpl.apiImportProject = null;
  importTpl.rememberSyncCredential = false;
  return auth ? { attachmentAuth: auth, ...(project ? { apiImportProject: project } : {}),
    ...(remember ? { rememberSyncCredential: true } : {}) } : {};
}

// The file streamed to the server for this import (postImportUpload), by its
// id; the preview of its people and the import itself both read it.
function uploadData(importTpl) {
  return importTpl.upload && importTpl.upload.uploadId
    ? { uploadId: importTpl.upload.uploadId, ...(importTpl.uploadExtras || {}) } : {};
}

// Helper to find the closest ancestor template instance by name
function findParentTemplateInstance(childTemplateInstance, parentTemplateName) {
  let view = childTemplateInstance.view;
  while (view) {
    if (view.name === `Template.${parentTemplateName}` && view.templateInstance) {
      return view.templateInstance();
    }
    view = view.parentView;
  }
  return null;
}

function _prepareAdditionalData(dataObject) {
  const importSource = Session.get('importSource');
  let membersToMap;
  switch (importSource) {
    case 'trello':
      membersToMap = trelloGetMembersToMap(dataObject);
      break;
    case 'wekan':
      membersToMap = wekanGetMembersToMap(dataObject);
      break;
    case 'csv':
      membersToMap = csvGetMembersToMap(dataObject);
      break;
    case 'jira':
      membersToMap = jiraGetMembersToMap(dataObject);
      break;
    default:
      // The generalized importer's sources get their people from the
      // server's parser instead (mapPeopleOrImport).
      membersToMap = [];
      break;
  }
  return membersToMap;
}

// All Trello file/text imports are run on the server over HTTP instead of the
// DDP `importBoard` method. This matters for correctness, not just size: Meteor
// automatically re-sends an unacknowledged method call on every reconnect, so if
// an import is heavy (or the connection hiccups) the WebSocket can enter an
// endless drop/retry loop (the "Invalid frame header" flicker). An HTTP request
// is never auto-retried, and a .zip's attachment bytes never touch the realtime
// connection at all. The body is either a .zip File (application/zip) or a JSON
// string { board, membersMapping } (application/json).
async function postTrelloImport(body, contentType, query) {
  const token =
    (window.localStorage && window.localStorage.getItem('Meteor.loginToken')) || '';
  const url = query ? `/import-trello?${new URLSearchParams(query)}` : '/import-trello';
  const resp = await fetch(url, {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'Content-Type': contentType,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body,
  });
  let result = {};
  try {
    result = await resp.json();
  } catch (e) {
    result = {};
  }
  if (!resp.ok || result.error) {
    throw new Error(result.error || 'import-trello-failed');
  }
  return result;
}

// A chosen file of the generalized importer's sources, streamed to the server
// a part at a time (server/routes/importUpload.js) rather than read here and
// sent whole through the importBoard method: the server writes it to its disk,
// checking the free space and the administrator's import limit, and importBoard
// reads it by the id answered here. Returns { uploadId, size }.
async function postImportUpload(source, file) {
  const token =
    (window.localStorage && window.localStorage.getItem('Meteor.loginToken')) || '';
  const resp = await fetch(`/api/import/upload/${encodeURIComponent(source)}`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/octet-stream',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: file,
  });
  let result = {};
  try {
    result = await resp.json();
  } catch (e) {
    result = {};
  }
  if (!resp.ok || result.error || !result.uploadId) throw new Error(result.error || 'import-upload-failed');
  return result;
}

// A WeKan .zip export (the document and its attachment files) imported as a
// NEW board: posted as it is to /api/import/zip?newBoard=1 (models/importZip.js),
// which opens it on the server under its limits. Returns the new board's id.
async function postWekanZipAsNewBoard(body, membersMode = 'placeholder', workspaceName = '') {
  const token =
    (window.localStorage && window.localStorage.getItem('Meteor.loginToken')) || '';
  const fields = selectedFields();
  const query = new URLSearchParams({ newBoard: '1', membersMode, workspaceName, ...(fields.length ? { fields: fields.join(',') } : {}) });
  const resp = await fetch(`/api/import/zip?${query.toString()}`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/zip',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body,
  });
  let result = {};
  try {
    result = await resp.json();
  } catch (e) {
    result = {};
  }
  if (!resp.ok || result.error || !result.boardId) {
    throw new Error(result.error || 'import-failed');
  }
  return result.boardId;
}

// A safe URL slug for an imported board. Trello exports name the board `name`,
// WeKan exports use `title`; getSlug (limax) throws on undefined, so guard it.
function boardSlug(data) {
  const raw = (data && (data.title || data.name)) || '';
  return (raw && getSlug(raw)) || 'imported-board';
}

// A WeKan export produced by a buggy older version (the `meta.boardId` exporter
// regression) contains empty swimlanes/lists/cards arrays. Importing it can only
// produce an empty board with a single Default swimlane, so detect that case and
// warn instead of silently creating an empty board.
function wekanExportIsEmpty(board) {
  const count = key => (Array.isArray(board && board[key]) ? board[key].length : 0);
  return count('swimlanes') === 0 && count('lists') === 0 && count('cards') === 0;
}

// Navigate to a freshly server-imported board. The HTTP import (unlike a DDP
// method) does not push the new board's documents to this client, so we first
// subscribe to the board and wait until its lists/swimlanes/cards are loaded
// into Minimongo — otherwise the board opens with an empty Swimlanes view until
// the page is reloaded. The subscription is left running so the data stays
// available when the board is reopened from All Boards in the same session. A
// timeout is the safety net in case the subscription never signals ready.
function goToImportedBoard(boardId, slug) {
  Session.set('importReport', null);
  let navigated = false;
  const go = () => {
    if (navigated) return;
    navigated = true;
    FlowRouter.go('board', { id: boardId, slug });
  };
  Meteor.subscribe('board', boardId, false, { onReady: go });
  Meteor.setTimeout(go, 5000);
}

// An import that completed with warnings stays on this page long enough to say
// what it could not bring over (server/methods/importReport.js); a clean one
// opens its board at once, as before.
function openOrReportImportedBoard(boardId, slug) {
  Meteor.call('importReportForBoard', boardId, (err, rows) => {
    if (!err && Array.isArray(rows) && rows.length) {
      Session.set('importReport', { boardId, slug, rows });
      return;
    }
    goToImportedBoard(boardId, slug);
  });
}

function chosenWorkspace() {
  return document.getElementById('import-workspace-name')?.value.trim() || '';
}

Template.import.onCreated(function () {
  this.hackerNewsError = new ReactiveVar('');
  this.error = new ReactiveVar('');
  // A report belongs to the import that just finished, not to the next visit.
  Session.set('importReport', null);
  // #6506: import shows the "map members" step so imported members can be mapped to
  // EXISTING WeKan users (auto-suggested by username). It is OPTIONAL — a Skip button
  // (and the textarea "import without mapping" button) bypasses it. Whatever is not
  // mapped is brought in as a virtual (placeholder) user carrying its username / full
  // name — NOT collapsed onto the importing user — and a board admin can still map a
  // virtual member to an existing user later from the sidebar member-avatar popup.
  this.steps = ['importTextarea', 'importMapMembers'];
  this._currentStepIndex = new ReactiveVar(0);
  this.importedData = new ReactiveVar();
  this.membersToMap = new ReactiveVar([]);
  this.importSource = Session.get('importSource');
  // True while a Trello .zip package is being uploaded/imported server-side.
  this.zipImporting = new ReactiveVar(false);
  // "Import many boards": the file being imported, and what each file became.
  this.manyProgress = new ReactiveVar('');
  this.manyResults = new ReactiveVar(null);

  this.nextStep = () => {
    const nextStepIndex = this._currentStepIndex.get() + 1;
    if (nextStepIndex >= this.steps.length) {
      this.finishImport();
    } else {
      this._currentStepIndex.set(nextStepIndex);
    }
  };

  this.setError = (error) => {
    this.hackerNewsError.set('');
    this.error.set(error);
  };

  // When skipMapping is true, the "map members" step is bypassed and the board
  // is imported immediately with whatever (possibly empty) mapping exists, so
  // members can be mapped later. This works for wekan, trello, csv and jira.
  this.importData = async (evt, dataSource, skipMapping = false) => {
    evt.preventDefault();
    // Who the file's people become (models/lib/importMembersMode.js): the
    // page's choice, or placeholders when the import skips the people step.
    this.importSource = dataSource;
    this.manyResults.set(null);
    this.workspaceName = chosenWorkspace();
    this.membersMode = chosenMembersMode(skipMapping);
    this.trelloZipUploadId = null;
    // "Import many boards": files chosen there are imported, each as its own
    // board, instead of the single file or text above.
    const manyEl = this.find('.js-import-many-files');
    if (manyEl && manyEl.files && manyEl.files.length) {
      await this.importMany(dataSource, manyEl.files);
      return;
    }
    const advance = async () => {
      if (skipMapping || this.membersMode !== 'map') {
        await this.finishImport();
      } else {
        this.nextStep();
      }
    };
    // One way for every source (models/lib/importSources.js): the chosen
    // file, read as that source's import sends it (models/lib/importManyFiles.js
    // documentForFile, the same reader "Import many boards" uses), or else the
    // pasted text; then the few steps a source has of its own; then the people
    // step every source shares.
    const spec = importSourceSpec(dataSource) || {};
    this.setError('');
    // Trello's .zip package of many boards and their files has a route of its own.
    if (spec.package) {
      const zipEl = this.find('.js-import-zip-file');
      if (zipEl && zipEl.files && zipEl.files[0]) {
        await this.importTrelloZip(zipEl.files[0], this.membersMode === 'map' && !skipMapping);
        return;
      }
    }
    const fileEl = this.find('.js-import-file');
    const file = fileEl && fileEl.files && fileEl.files[0];
    let doc;
    try {
      if (file && spec.zipSend === 'own' && /\.zip$/i.test(file.name || '')) {
        // A WeKan .zip becomes a new board on the server, which unpacks it
        // and streams its attachments into storage.
        let boardId;
        try {
          boardId = await postWekanZipAsNewBoard(file, unattendedMode(this.membersMode), this.workspaceName);
        } catch (e) {
          this.setError((e && e.message) || 'import-failed');
          return;
        }
        Session.set('fromBoard', null);
        openOrReportImportedBoard(boardId, '');
        return;
      }
      this.upload = null;
      this.uploadExtras = null;
      if (dataSource === 'hackernews') {
        if (!file && !this.find('.js-hackernews-url')) {
          this.setError('import-file-label');
          return;
        }
        if (file) this.upload = await postImportUpload(dataSource, file);
        this.importedData.set(file ? {} : { url: this.find('.js-hackernews-url').value.trim() });
        this.membersMode = 'me';
        await this.finishImport();
        return;
      }
      const pastedTaiga = !file && dataSource === 'taiga' ? this.find('.js-import-json')?.value : '';
      const uploadFile = file || (pastedTaiga?.trim() ? new Blob([pastedTaiga], { type: 'application/json' }) : null);
      // Large Taiga dumps can also arrive as pasted JSON.
      if (uploadFile && (spec.creator === 'generalized' || dataSource === 'jira' || dataSource === 'csv')) {
        // Streamed to the server's disk, never read into this page whole.
        try {
          this.upload = await postImportUpload(dataSource, uploadFile);
        } catch (e) {
          this.setError((e && e.message) || 'import-upload-failed');
          return;
        }
        doc = {};
      } else if (file) {
        doc = documentForFile(dataSource, file.name || '', new Uint8Array(await file.arrayBuffer()));
      } else {
        const text = (this.find('.js-import-json') || {}).value || '';
        if (!text.trim()) {
          this.setError('error-json-malformed');
          return;
        }
        doc = dataSource === 'csv' ? parseCsvImportText(text)
          : dataSource === 'jira' && text.trimStart().startsWith('<') ? parseJiraMarkup(text)
            : dataSource === 'jira' && !/^[\[{]/.test(text.trimStart()) && isJiraCsv(text) ? parseJiraCsv(text)
            : spec.send === 'text' ? text : JSON.parse(text);
      }
    } catch (e) {
      this.setError(['hackernews', 'jira'].includes(dataSource) && e?.message ? e.message : 'error-json-malformed');
      return;
    }

    // CSV/TSV and Excel: which column is which field comes first
    // (csvMapping.js), the people after it for CSV.
    if (dataSource === 'csv') {
      // An uploaded file: its header, rows and people are read on the server.
      if (this.upload) {
        this.importedData.set([]);
        this.membersToMap.set([]);
        await startCsvMapping(this, { uploadId: this.upload.uploadId, membersStep: !skipMapping });
        return;
      }
      if (!Array.isArray(doc) || !doc.length) {
        this.setError('error-csv-schema');
        return;
      }
      this.importedData.set(doc);
      this.membersToMap.set(_prepareAdditionalData(doc));
      await startCsvMapping(this, { rows: doc, membersStep: !skipMapping });
      return;
    }
    if (dataSource === 'excel') {
      this.importedData.set(doc);
      this.membersToMap.set([]);
      await startCsvMapping(this, { excelBase64: doc.excelBase64 });
      return;
    }
    // A broken or old WeKan export with no board content is refused rather
    // than made into an empty board (see wekanExportIsEmpty).
    if (dataSource === 'wekan' && wekanExportIsEmpty(doc)) {
      this.setError('error-import-empty-board');
      return;
    }
    if (dataSource === 'jira') {
      const estimateFieldId = this.find('.js-jira-estimate-field')?.value.trim();
      if (estimateFieldId) doc.wekanScrumMapping = { estimateFieldId,
        estimateUnit: this.find('.js-jira-estimate-unit')?.value.trim() };
      // An uploaded file is read on the server: the mapping goes with the call.
      if (this.upload && doc.wekanScrumMapping) this.uploadExtras = { wekanScrumMapping: doc.wekanScrumMapping };
    }
    this.importedData.set(doc);
    // The people: the generalized importer's are read by the server's parser
    // (mapPeopleOrImport); WeKan, Trello and Jira read their own.
    if (spec.creator === 'generalized') {
      await this.mapPeopleOrImport(dataSource, skipMapping);
      return;
    }
    // An uploaded Jira file: its people from the server, read from the file.
    if (this.upload && dataSource === 'jira') {
      try {
        this.membersToMap.set(await Meteor.callAsync('importBoard', {}, { previewPeople: true, ...uploadData(this) }, 'jira', null));
      } catch (e) {
        this.setError((e && (e.reason || e.error)) || 'error-json-malformed');
        return;
      }
      await advance();
      return;
    }
    this.membersToMap.set(_prepareAdditionalData(doc));
    await advance();
  };

  // Upload a Trello .zip package to the server, which extracts it (with
  // zip-bomb / path-traversal guards), imports every board and streams each
  // attachment to the Default storage, then go to All Boards.
  // The people step for every source of the generalized importer: when the
  // person importing chose to pick existing users, the file's people are read
  // by the server's parser (importBoard with previewPeople - nothing is
  // created) and offered in the map-members step; otherwise it imports now.
  this.mapPeopleOrImport = async (source, skipMapping) => {
    this.membersToMap.set([]);
    if (skipMapping || this.membersMode !== 'map') {
      await this.finishImport();
      return;
    }
    let people = [];
    try {
      people = await Meteor.callAsync('importBoard', pruneImportDocument(this.importedData.get(), selectedFields()),
        { previewPeople: true, importFields: selectedFields(), ...uploadData(this) }, source, null);
    } catch (e) {
      this.setError((e && (e.reason || e.error)) || 'error-json-malformed');
      return;
    }
    const members = (Array.isArray(people) ? people : []).map(person => ({
      id: person.key, username: person.key, fullName: person.name, wekanId: null,
    }));
    if (!members.length) {
      await this.finishImport();
      return;
    }
    this.membersToMap.set(members);
    this.nextStep();
  };

  // "Import many boards" (models/lib/importManyFiles.js): every chosen file,
  // or every file of a chosen .zip that is not itself one export, imported as
  // its own board through the same path a single import of it takes, without
  // member mapping. One that fails does not stop the others; the page lists
  // what each file became.
  this.importMany = async (source, fileList) => {
    this.setError('');
    this.manyResults.set(null);
    const membersMode = batchMembersMode();
    const workspaceName = this.workspaceName || importSourceSpec(source)?.name || source;
    const { chosen, skipped: unreadable } = await readBulkImportFiles(Array.from(fileList));
    const { files, skipped } = expandFiles(source, chosen);
    const results = [...unreadable, ...skipped].map(reason => ({ name: reason, ok: false, error: '' }));
    const split = splitByProject(source);
    // One sign-in for the files of every board of this run.
    const auth = attachmentAuthData(this);
    for (let i = 0; i < files.length; i += 1) {
      const { name, bytes } = files[i];
      this.manyProgress.set(TAPi18n.__('import-many-progress', { done: i + 1, total: files.length, name }));
      try {
        let doc;
        if (source === 'wekan' && /\.zip$/i.test(name)) {
          // Unpacked on the server, with its attachment files.
          const boardId = await postWekanZipAsNewBoard(bytes, membersMode, workspaceName);
          results.push({ name, boardId, ok: true, error: '' });
          continue;
        }
        if (source === 'taiga' || source === 'confluence' || source === 'applefreeform' || source === 'whiteboard') {
          const upload = await postImportUpload(source, new File([bytes], name.split('/').pop()));
          const fields = selectedFields();
          const boardId = await Meteor.callAsync('importBoard', {}, {
            membersMapping: {}, membersMode, workspaceName, importFields: fields, uploadId: upload.uploadId,
            ...auth, ...(split ? { splitBy: 'swimlane' } : {}),
          }, source, null);
          results.push({ name, boardId, ok: !!boardId, error: boardId ? '' : TAPi18n.__('error-json-malformed') });
          continue;
        }
        if (source === 'wekan') {
          doc = await readExportFile(new File([bytes], name.split('/').pop()));
          if (wekanExportIsEmpty(doc)) throw new Error(TAPi18n.__('error-import-empty-board'));
        } else {
          doc = documentForFile(source, name, bytes);
        }
        let boardId;
        if (source === 'trello') {
          const result = await postTrelloImport(JSON.stringify({ board: doc, membersMapping: {}, membersMode, workspaceName }), 'application/json');
          boardId = (result.boardIds || [])[0];
        } else {
          boardId = await Meteor.callAsync('importBoard', pruneImportDocument(doc, selectedFields()),
            { membersMapping: {}, membersMode, workspaceName, importFields: selectedFields(), ...auth, ...(split ? { splitBy: 'swimlane' } : {}) }, source, null);
        }
        results.push({ name, boardId, ok: !!boardId, error: boardId ? '' : TAPi18n.__('error-json-malformed') });
      } catch (e) {
        results.push({ name, ok: false, error: String((e && (e.reason || e.error || e.message)) || e) });
      }
    }
    this.manyProgress.set('');
    this.manyResults.set(results);
  };

  this.importTrelloZip = async (zipFile, previewPeople) => {
    this.setError('');

    this.zipImporting.set(true);
    let result;
    try {
      result = await postTrelloImport(zipFile, 'application/zip', previewPeople
        ? { previewPeople: '1' } : { membersMode: unattendedMode(this.membersMode), workspaceName: this.workspaceName });
    } catch (e) {
      this.setError((e && e.message) || 'import-trello-failed');
      return;
    } finally {
      this.zipImporting.set(false);
    }
    if (previewPeople) {
      this.trelloZipUploadId = result.uploadId;
      this.membersToMap.set(trelloGetMembersToMap(result));
      if (result.members.length) this.nextStep();
      else await this.finishImport();
      return;
    }
    this.completeTrelloZip(result);
  };

  this.completeTrelloZip = result => {
    const boardIds = result.boardIds || [];
    if (!boardIds.length) {
      this.setError('import-trello-failed');
      return;
    }
    Session.set('fromBoard', null);
    if (boardIds.length === 1) {
      openOrReportImportedBoard(boardIds[0], '');
      return;
    }
    // Multiple imported boards are available together on All Boards.
    FlowRouter.go('home');
  };

  this.finishImport = async () => {
    // The member mapping step can replace the source form, including its workspace input.
    if (document.getElementById('import-workspace-name')) this.workspaceName = chosenWorkspace();
    // #6506: build the member mapping from the (optional) map-members step —
    // { importedMemberId: existingWekanUserId } for members the user mapped (or that
    // auto-matched by username). Members left unmapped, or skipped entirely, are sent
    // WITHOUT an entry: the server creator brings them in as virtual (placeholder)
    // users instead of collapsing them onto the importing user.
    const mappingById = {};
    (this.membersToMap.get() || []).forEach(member => {
      if (member && member.id && member.wekanId) {
        mappingById[member.id] = member.wekanId;
      }
    });
    const importedData = this.importedData.get();

    // Trello: import over HTTP (see postTrelloImport) so the realtime DDP
    // connection is never used for the board payload and can't enter the
    // drop/retry "Invalid frame header" flicker loop. Do NOT mutate the still-
    // mounted map-members template (e.g. clearing membersToMap) before
    // navigating away — that forces an empty re-render mid-teardown and can
    // throw "Can't select in removed DomRange". We navigate away, which
    // destroys the import templates.
    if (this.trelloZipUploadId) {
      if (this.zipImporting.get()) return;
      this.zipImporting.set(true);
      try {
        const result = await postTrelloImport(
          JSON.stringify({ uploadId: this.trelloZipUploadId, workspaceName: this.workspaceName, membersMapping: mappingById }),
          'application/json', { commitZip: '1' },
        );
        this.completeTrelloZip(result);
      } catch (e) {
        this._currentStepIndex.set(0);
        this.setError((e && e.message) || 'import-trello-failed');
      } finally {
        this.trelloZipUploadId = null;
        this.zipImporting.set(false);
      }
      return;
    }

    if (this.importSource === 'trello') {
      let result;
      try {
        result = await postTrelloImport(
          JSON.stringify({ board: importedData, workspaceName: this.workspaceName, membersMapping: mappingById, membersMode: this.membersMode || 'map' }),
          'application/json',
        );
      } catch (e) {
        this.setError((e && e.message) || 'import-trello-failed');
        return;
      }
      const boardId = (result.boardIds || [])[0];
      if (!boardId) {
        this.setError('import-trello-failed');
        return;
      }
      Session.set('fromBoard', null);
      openOrReportImportedBoard(boardId, boardSlug(importedData));
      return;
    }

    // wekan / csv: DDP import, guarded by a client-side watchdog so a stalled or
    // hung import can never leave the spinner running forever — if the method has not
    // answered in WEKAN_IMPORT_TIMEOUT_MS (default 2 min) plus the time each record
    // of the file is allowed (#6792, the same models/lib/importDeadline.js the
    // server's deadline uses) we surface a timeout error and clear the spinner.
    // The server bounds the import itself too (see importBoard).
    this.membersToMap.set([]);
    let settled = false;
    const importDocument = pruneImportDocument(importedData, selectedFields());
    // An uploaded file is not in the document: its size gives it time, two
    // seconds a megabyte on top of the usual deadline.
    const uploadMs = this.upload ? Math.ceil((this.upload.size || 0) / (1024 * 1024)) * 2000 : 0;
    const timeoutMs = importDeadlineFor(parseInt(window.WEKAN_IMPORT_TIMEOUT_MS, 10) || 120000, importDocument, this.importSource);
    if (plankaProgress.get()) return;
    const transfer = this.importSource === 'kanboard' && !this.syncProject
      ? null : startPlankaTransfer(this.importSource);
    const watchdog = !transfer && timeoutMs && Meteor.setTimeout(() => {
      if (settled) return;
      settled = true;
      this.setError('import-timeout');
    }, timeoutMs + uploadMs);
    // #1173: the parts the page's checkboxes did not tick are taken OUT of the
    // document here, before any creator sees it. A creator that never sees a
    // comment cannot import one, which is how one selection works for five
    // sources without teaching each of them a selection of its own.
    Meteor.call(
      'importBoard',
      importDocument,
      // The selection again, for the parts only a creator can leave out:
      // the Scrum planning external parsers find (models/kanboardCreator.js).
      { workspaceName: this.workspaceName, membersMapping: mappingById, importFields: selectedFields(), membersMode: this.membersMode || 'map', ...csvMappingData(this),
        ...attachmentAuthData(this), ...uploadData(this),
        ...(transfer?.service === 'kanboard' ? { kanboardOperation: transfer.id }
          : transfer ? { plankaTransferId: transfer.id } : {}),
        ...(splitByProject(this.importSource) ? { splitBy: 'swimlane' } : {}) },
      this.importSource,
      Session.get('fromBoard'),
      (err, res) => {
        transfer?.finish();
        if (settled) return; // already timed out
        settled = true;
        Meteor.clearTimeout(watchdog);
        if (err) {
          if (this.importSource === 'hackernews' && err.error === 'hackernews-read-failed') {
            this.hackerNewsError.set(err.reason);
            return;
          }
          this.setError(err.error === 'invalid-jira-visibility' ? err.reason : err.error);
        } else {
          Session.set('fromBoard', null);
            openOrReportImportedBoard(res, boardSlug(importedData));
        }
      },
    );
  };
});

const batchChoices = [
  { mode: 'numbered', label: 'inactive-member', example: '(alex → alex-1, alex-2, …)' },
  { mode: 'username', label: 'map-to-existing-user', active: true, example: '(alex → alex)' },
  { mode: 'me', label: 'import-members-mode-me' },
];

function batchMembersMode() {
  const mode = Session.get('importMembersMode');
  return batchChoices.some(choice => choice.mode === mode) ? mode : 'numbered';
}

Template.batchImportPeople.helpers({
  choices() {
    return batchChoices.map(choice => ({ ...choice, checked: choice.mode === batchMembersMode() }));
  },
});

Template.batchImportPeople.events({
  'change .js-batch-import-people'(event) {
    Session.set('importMembersMode', event.currentTarget.value);
  },
});

function unattendedMode(mode) {
  return batchChoices.some(choice => choice.mode === mode) ? mode : 'placeholder';
}

function chosenMembersMode(skipMapping) {
  const mode = Session.get('importMembersMode');
  if (skipMapping) return unattendedMode(mode);
  return mode === 'map' || !mode ? 'map' : unattendedMode(mode);
}

function splitByProject(source) {
  return !!Session.get('importSplitByProject') && isGeneralizedSource(source);
}

// #1173: every import source, in one list, so the page says what it can read
// instead of the answer living in a menu somewhere else. The list, its order
// and what each source takes are models/lib/importSources.js; the WeKan entry
// is named for the PRODUCT NAME this instance is branded with, because "a
// previous export of ..." should say the name the person sees at the top of
// their screen.

Template.import.helpers({
  hackerNewsError() {
    return Session.get('importSource') === 'hackernews' && Template.instance().hackerNewsError.get();
  },
  error() {
    return Template.instance().error;
  },
  manyProgress() {
    return Template.instance().manyProgress.get();
  },
  manyResults() {
    const rows = Template.instance().manyResults.get();
    return rows?.map(row => ({
      ...row,
      boardUrl: row.ok && row.boardId ? FlowRouter.path('board', { id: row.boardId, slug: 'board' }) : '',
    }));
  },
  importSources() {
    const setting = ReactiveCache.getCurrentSetting();
    const product = productNameOrDefault(setting && setting.productName);
    const current = importProductKey(Session.get('importSource'));
    const collator = new Intl.Collator(intlLocaleFor(TAPi18n.getLanguage()), { sensitivity: 'base', numeric: true });
    const { groupTools } = require('/models/lib/toolGroups');
    return groupTools(IMPORT_SOURCES
      .filter(source => !source.adminOnly || Meteor.user()?.isAdmin === true)
      .filter(source => importProductKey(source.key) === source.key)
      .map(source => ({
        key: source.key,
        name: source.product ? `${product} (JSON, .zip)`
          : isRadicale(source.key) ? 'Radicale'
          : source.key === 'whiteboard' ? TAPi18n.__('whiteboard') + ' (PDF, SVG)'
          : source.key === 'wordpress' ? 'WordPress' : source.name,
        selected: source.key === current,
      })), collator.compare).map(source => ({
      ...source,
      key: isRadicale(source.key) ? 'sandstormradicale' : source.key,
      groupHeading: source.groupStart
        ? (source.groupLabelKey ? TAPi18n.__(source.groupLabelKey) : source.groupLabel || product)
        : '',
    }));
  },
  hasImportSource() {
    return Boolean(Session.get('importSource'));
  },
  // The SAME selection the export popups use - one list, one meaning: on an
  // export it is what goes out, on an import it is what comes in.
  importParts() {
    return BOARD_EXPORT_FIELDS.map(({ field, label }) => ({
      field,
      label,
      checked: importSelection.get(field),
    }));
  },
  showImportParts() {
    return !!Session.get('importSource') && !['rss', 'lunduke'].includes(Session.get('importSource'));
  },
  currentTemplate() {
    if (['rss', 'lunduke'].includes(Session.get('importSource'))) return 'importRss';
    return Template.instance().steps[Template.instance()._currentStepIndex.get()];
  },
  zipImporting() {
    return Template.instance().zipImporting.get();
  },
  importReport() {
    return Session.get('importReport');
  },
});

Template.import.events({
  'click .js-import-many-open-board'(event) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    openOrReportImportedBoard(this.boardId, 'board');
  },
  'click .js-import-many-all-boards'(event) {
    event.preventDefault();
    FlowRouter.go('home');
  },
  'click .js-open-imported-board'(event) {
    event.preventDefault();
    const report = Session.get('importReport');
    if (report) goToImportedBoard(report.boardId, report.slug);
  },
  'click .js-select-import-source'(event) {
    event.preventDefault();
    const source = event.currentTarget.dataset.source;
    // The address still names the source, so an import page can be linked and
    // the back button works - the picker sets it rather than replacing it.
    FlowRouter.go(`/import/${source}`);
  },
  'click .js-import-part-toggle'(event) {
    event.preventDefault();
    const field = event.currentTarget.dataset.field;
    importSelection.set(field, !importSelection.get(field));
  },
});

Template.importTextarea.helpers({
  radicaleOptions() {
    const source = Session.get('importSource');
    if (!isRadicale(source)) return null;
    return radicaleTypes.map(type => ({ ...type, checked: type.key === source }));
  },
  methods() { return importMethods(Session.get('importSource')); },
  fileMode() { return Template.instance().method.get() === 'file'; },
  apiMode() { return Template.instance().method.get() === 'api'; },
  apiText() { return Template.instance().apiText.get(); },
  isTrelloApi() {
    return Session.get('importSource') === 'trello' && Template.instance().method.get() === 'api';
  },
  isGeneralizedImport() {
    return isGeneralizedSource(Template.instance().selectedSource());
  },
  membersModes() {
    const current = chosenMembersMode(false);
    return [
      { mode: 'map', label: 'import-members-mode-map' },
      { mode: 'placeholder', label: 'import-members-mode-placeholder' },
      ...batchChoices,
    ].map(entry => ({ ...entry, checked: entry.mode === current }));
  },
  splitByProject() {
    return !!Session.get('importSplitByProject');
  },
  instruction() {
    const importSource = Template.instance().selectedSource();
    const issueSourceConfig = {
      github: {
        sourceName: 'GitHub',
        endpoint: 'GET /repos/OWNER/REPO/issues',
      },
      gitlab: {
        sourceName: 'GitLab',
        endpoint: 'GET /projects/ID/issues',
      },
      gitea: {
        sourceName: 'Gitea',
        endpoint: 'GET /repos/OWNER/REPO/issues',
      },
      forgejo: {
        sourceName: 'Forgejo',
        endpoint: 'GET /repos/OWNER/REPO/issues',
      },
    };

    if (issueSourceConfig[importSource]) {
      const { sourceName, endpoint } = issueSourceConfig[importSource];
      return TAPi18n.__('import-board-instruction-issues', {
        sourceName,
        endpoint,
      });
    }

    // Sandstorm's apps share one instruction, naming the app (models/lib/importSources.js).
    const spec = importSourceSpec(importSource);
    if (spec && spec.instruction === 'sandstorm') {
      return TAPi18n.__('import-board-instruction-sandstorm', { app: spec.name.replace(/^Sandstorm /, '') });
    }
    if (spec?.instructionKey === 'api-import-desc' || importMethods(importSource)?.instruction) {
      return spec.files.join(', ');
    }
    return TAPi18n.__(`import-board-instruction-${importSource}`);
  },
  importPlaceHolder() {
    const importSource = Template.instance().selectedSource();
    if (importSource === 'csv') {
      return 'import-csv-placeholder';
    } else {
      return 'import-json-placeholder';
    }
  },
  isTrelloImport() {
    return Template.instance().selectedSource() === 'trello';
  },
  isGithubImport() {
    return Template.instance().selectedSource() === 'github' && Template.instance().method.get() === 'api';
  },
  // #1173: a previous export of this WeKan, as a .json or as a .zip.
  // What the one file chooser accepts for this source, and whether its
  // export can be pasted (models/lib/importSources.js).
  importAccept() { return acceptFor(Template.instance().selectedSource()); },
  importPaste() { return Boolean((importSourceSpec(Template.instance().selectedSource()) || {}).paste); },
  hackerNewsUrl() {
    return Session.get('importSource') === 'hackernews' && Template.instance().method.get() === 'api';
  },
  isFreeform() { return Template.instance().selectedSource() === 'applefreeform'; },
  isConfluenceFile() { return Template.instance().selectedSource() === 'confluence' && Template.instance().method.get() === 'file'; },
  isHackerNews() { return Session.get('importSource') === 'hackernews'; },
  isJiraImport() { return Session.get('importSource') === 'jira'; },
  // Jira, Deck, OpenProject, Asana and GitLab: the sign-in for the files.
  attachmentAuth() {
    const tpl = Template.instance();
    return tpl.method.get() === 'file' && attachmentAuthFields(tpl.selectedSource());
  },
  jiraMethod() {
    const mode = Template.instance().method.get();
    return { file: mode === 'file', cloud: mode === 'cloud', dc: mode === 'dc', postgres: mode === 'postgres' };
  },
  canImportJiraPostgres() { return Meteor.user()?.isAdmin === true; },
  jiraConnection() {
    const tpl = Template.instance();
    const mode = tpl.method.get();
    if (!mode || mode === 'file' || tpl.jiraPreview.get()) return [];
    if (mode === 'postgres' && Meteor.user()?.isAdmin !== true) return [];
    // Key by method so even the two REST forms get fresh inputs and results.
    return [{ _id: mode, service: mode === 'postgres' ? 'jirapostgres' : 'jira' }];
  },
  jiraPreview() { return Template.instance().jiraPreview.get(); },
  // Recreate file controls when the parser changes so a previously
  // selected file or attachment sign-in can never follow another format.
  importForms() {
    const tpl = Template.instance();
    const key = tpl.selectedSource();
    if (key === 'hackernews' || tpl.method.get() === 'file' || tpl.apiText.get() || tpl.jiraPreview.get() ||
        key === 'wordpressjson') return [{ _id: `${key}:${tpl.method.get()}` }];
    return [];
  },
  apiConnections() {
    const tpl = Template.instance();
    const key = tpl.selectedSource();
    if (tpl.method.get() !== 'api' || !isApiImport(key)) return [];
    return [{ _id: key, apiImport: key, apiInstruction: importMethods(key)?.instruction }];
  },
  // The numeric fields the pasted Jira export declares, to pick the estimate.
  jiraEstimateCandidates() { return Template.instance().jiraCandidates.get(); },
});

Template.importTextarea.onCreated(function () {
  this.jiraCandidates = new ReactiveVar([]);
  this.method = new ReactiveVar(null);
  this.jiraPreview = new ReactiveVar(null);
  this.apiText = new ReactiveVar('');
  this.fileFormat = new ReactiveVar(null);
  this.selectedSource = () => {
    const key = Session.get('importSource');
    const methods = importMethods(key);
    if (!methods) return key;
    if (this.method.get() === 'api') return methods.api;
    return this.fileFormat.get() || methods.product;
  };
  this.resetMethod = (mode, format = null) => {
    this.apiText.set('');
    this.fileFormat.set(format);
    this.fetchedAttachmentAuth = null;
    this.jiraPreview.set(null);
    this.jiraCandidates.set([]);
    this.method.set(mode);
  };
  this.autorun(() => {
    const key = Session.get('importSource');
    if (key === 'sandstormradicale') {
      this.resetMethod(null);
      return;
    }
    if (key === 'jira') {
      const postgresLink = FlowRouter.getQueryParam('method') === 'postgres' &&
        Meteor.user({ fields: { isAdmin: 1 } })?.isAdmin === true;
      this.resetMethod(postgresLink ? 'postgres' : null);
      return;
    }
    const methods = importMethods(key);
    // Keep old links such as /import/mondayapi working.
    this.resetMethod(!methods ? 'file' : methods.product === key ? null : 'api');
  });
});

Template.importTextarea.events({
  'change .import-method input, change .js-import-format, click .js-jira-back'(event, tpl) {
    const target = event.currentTarget;
    if (target.matches('.js-radicale-type')) FlowRouter.go(`/import/${target.value}`);
    else if (target.matches('.js-import-format')) tpl.resetMethod('file', target.value);
    else tpl.resetMethod(target.value || tpl.method.get());
    const parent = findParentTemplateInstance(tpl, 'import');
    parent.setError('');
    parent.manyResults.set(null);
  },
  'change .js-import-file, input .js-import-json'(event, tpl) {
    tpl.fetchedAttachmentAuth = null;
  },
  'input .js-import-json'(evt, tpl) {
    if (Session.get('importSource') !== 'jira') return;
    let data = null;
    try { data = JSON.parse(evt.currentTarget.value); } catch (e) { /* not complete yet */ }
    tpl.jiraCandidates.set(data ? jiraEstimateCandidates(data) : []);
    // The one story points field is what the import would choose anyway.
    const field = tpl.find('.js-jira-estimate-field');
    const discovered = data && discoveredJiraEstimateMapping(data);
    if (field && discovered && !field.value) {
      field.value = discovered.estimateFieldId;
      const unit = tpl.find('.js-jira-estimate-unit');
      if (unit && !unit.value) unit.value = discovered.estimateUnit;
    }
  },
  'click .js-import-members-mode'(evt) {
    evt.preventDefault();
    Session.set('importMembersMode', evt.currentTarget.getAttribute('data-mode'));
  },
  'click .js-import-split-toggle'(evt) {
    evt.preventDefault();
    Session.set('importSplitByProject', !Session.get('importSplitByProject'));
  },
  submit(evt, tpl) {
    const importTpl = findParentTemplateInstance(tpl, 'import');
    if (importTpl) {
      takeAttachmentAuth(tpl, importTpl);
      return importTpl.importData(evt, tpl.selectedSource());
    }
  },
  // Import immediately, skipping the "map members" step (members can be mapped
  // later). Works for wekan, trello and jira (and csv).
  'click .js-import-without-mapping'(evt, tpl) {
    const importTpl = findParentTemplateInstance(tpl, 'import');
    if (importTpl) {
      takeAttachmentAuth(tpl, importTpl);
      return importTpl.importData(evt, tpl.selectedSource(), true);
    }
  },
});

Template.importMapMembers.onCreated(function () {
  this.usersLoaded = new ReactiveVar(false);

  this.members = () => {
    const importTpl = findParentTemplateInstance(this, 'import');
    return importTpl ? importTpl.membersToMap.get() : [];
  };

  this._refreshMembers = (listOfMembers) => {
    const importTpl = findParentTemplateInstance(this, 'import');
    if (importTpl) {
      importTpl.membersToMap.set(listOfMembers);
    }
  };

  this.setMemberMapping = (memberId, wekanId) => {
    this._refreshMembers(this.members().map(member =>
      member.id === memberId ? { ...member, wekanId } : member));
  };

  this.autorun(() => {
    const handle = this.subscribe(
      'user-miniprofile',
      this.members().map(member => {
        return member.username;
      }),
    );
    Tracker.nonreactive(() => {
      Tracker.autorun(() => {
        if (
          handle.ready() &&
          !this.usersLoaded.get() &&
          this.members().length
        ) {
          this._refreshMembers(
            this.members().map(member => {
              if (!member.wekanId) {
                let user = ReactiveCache.getUser({ username: member.username });
                if (!user) {
                  user = ReactiveCache.getUser({ importUsernames: member.username });
                }
                if (user) {
                  member.wekanId = user._id;
                }
              }
              return member;
            }),
          );
        }
        this.usersLoaded.set(handle.ready());
      });
    });
  });
});

Template.importMapMembers.helpers({
  usersLoaded() {
    return Template.instance().usersLoaded;
  },
  members() {
    return Template.instance().members();
  },
});

Template.importMapMembers.events({
  submit(evt, tpl) {
    evt.preventDefault();
    const importTpl = findParentTemplateInstance(tpl, 'import');
    if (importTpl) {
      importTpl.nextStep();
    }
  },
  // Import now without finishing member mapping; only members already mapped
  // (if any) are applied, the rest can be mapped later.
  'click .js-import-skip-mapping'(evt, tpl) {
    evt.preventDefault();
    const importTpl = findParentTemplateInstance(tpl, 'import');
    if (importTpl) {
      importTpl.finishImport();
    }
  },
  'click .js-select-member'(evt, tpl) {
    const memberId = evt.currentTarget.dataset.memberId;
    if (!memberId) return;
    Popup.open('importMapMembersAdd', {
      dataContext: { selectUser: wekanId => tpl.setMemberMapping(memberId, wekanId) },
    })(evt);
  },
});

Template.importMapMembersAddPopup.onCreated(function () {
  this.searching = new ReactiveVar(false);
  this.searchResults = new ReactiveVar([]);
  this.noResults = new ReactiveVar(false);
});

Template.importMapMembersAddPopup.onRendered(function () {
  // Guard against the DOM range being gone (e.g. the popup was closed during a
  // re-render) — calling find/$ then throws "Can't select in removed DomRange".
  if (this.view && this.view.isDestroyed) return;
  const input = this.find('.js-search-member-input');
  if (input) input.focus();
});

Template.importMapMembersAddPopup.onDestroyed(function () {
  clearTimeout(this.searchTimeout);
  this.searchSubscription?.stop();
  this.searching.set(false);
});

function importPerformSearch(tpl, query) {
  tpl.searchSubscription?.stop();
  tpl.searchResults.set([]);
  tpl.noResults.set(false);

  const eligible = query.length >= 2 && query.length <= 128;
  tpl.searching.set(eligible);
  if (!eligible) return;

  tpl.searchSubscription = tpl.subscribe('user-search', query, {
    onReady() {
      if (tpl.view.isDestroyed || tpl.find('.js-search-member-input')?.value.trim() !== query) return;
      const results = UserSearchIndex.search(query, { limit: 20 }).fetch();
      tpl.searchResults.set(results);
      tpl.searching.set(false);
      tpl.noResults.set(results.length === 0);
    },
  });
}

// Map the currently-selected imported member to a WeKan user and close the popup.
function importMapToUser(tpl, wekanId) {
  tpl.data.selectUser(wekanId);
  Popup.back();
}

Template.importMapMembersAddPopup.events({
  'click .js-select-import'(event, tpl) {
    // Map to the WeKan user _id carried on the .js-select-import anchor's data-id.
    // Reading it from the anchor (event.currentTarget) is robust to the click
    // landing on a child node (the avatar or the name span), where
    // Template.currentData() is undefined and `.­_id` threw "Cannot read properties
    // of undefined (reading '_id')" (#6508). (`data-id` is set to {{_id}} in the
    // template; the earlier fix from `__originalId` to `_id` was correct but read
    // the wrong context.)
    const id = event.currentTarget.getAttribute('data-id');
    if (id) importMapToUser(tpl, id);
  },
  // Enter selects the first (highlighted) search result, so a name can be assigned
  // by keyboard without a mouse click.
  'keydown .js-search-member-input'(event, tpl) {
    if (event.keyCode === 13) {
      event.preventDefault();
      const results = tpl.searchResults.get();
      if (results && results.length) {
        importMapToUser(tpl, results[0]._id);
      }
    }
  },
  'input .js-search-member-input'(event, tpl) {
    const query = event.target.value.trim();

    if (tpl.searchTimeout) {
      clearTimeout(tpl.searchTimeout);
    }

    tpl.searchTimeout = setTimeout(() => {
      importPerformSearch(tpl, query);
    }, 300);
  },
});

Template.importMapMembersAddPopup.helpers({
  searchResults() {
    return Template.instance().searchResults.get();
  },
  searching() {
    return Template.instance().searching;
  },
  noResults() {
    return Template.instance().noResults;
  },
});

// ---------------------------------------------------------------------------
// Live Trello API import: key/token -> list workspaces & boards -> import
// selected boards (with attachments) server-side, placing each under a
// personal workspace named after its Trello workspace.
// ---------------------------------------------------------------------------

function flattenWorkspaceTree(nodes, depth = 0, acc = []) {
  (nodes || []).forEach(node => {
    acc.push({ id: node.id, label: `${'— '.repeat(depth)}${node.name}` });
    if (node.children && node.children.length) {
      flattenWorkspaceTree(node.children, depth + 1, acc);
    }
  });
  return acc;
}

// Build the copy-paste-friendly error text for a job: the error log plus a
// summary line per failed board.
function jobErrorText(job) {
  if (!job) return '';
  const lines = [];
  (job.errorLog || []).forEach(line => lines.push(line));
  return lines.join('\n');
}

Template.importTrelloApi.onCreated(function () {
  this.error = new ReactiveVar('');
  this.loading = new ReactiveVar(false);
  this.workspaces = new ReactiveVar([]);
  this.copied = new ReactiveVar(false);
  // Board selection state: map of trelloBoardId -> true. Tracked here (rather
  // than via DOM checkboxes) because the UI uses animated .materialCheckBox
  // elements, not native inputs.
  this.selectedBoards = new ReactiveVar({});
  // The import itself runs server-side as a persisted job; watch it reactively
  // so progress survives navigating away and back.
  this.subscribe('trelloImportJobs');
});

// Collect every board id across all listed workspaces.
function allBoardIds(workspaces) {
  const ids = {};
  (workspaces || []).forEach(ws => {
    (ws.boards || []).forEach(b => {
      ids[b.id] = true;
    });
  });
  return ids;
}

Template.importTrelloApi.helpers({
  error() {
    return Template.instance().error;
  },
  loading() {
    return Template.instance().loading;
  },
  copied() {
    return Template.instance().copied;
  },
  hasWorkspaces() {
    return Template.instance().workspaces.get().length > 0;
  },
  workspaceList() {
    return Template.instance().workspaces.get();
  },
  boardSelected() {
    return !!Template.instance().selectedBoards.get()[this.id];
  },
  workspaceSelected() {
    const sel = Template.instance().selectedBoards.get();
    const boards = this.boards || [];
    return boards.length > 0 && boards.every(b => sel[b.id]);
  },
  flatWorkspaceNodes() {
    const user = ReactiveCache.getCurrentUser();
    const tree = (user && user.profile && user.profile.boardWorkspacesTree) || [];
    return flattenWorkspaceTree(tree);
  },
  credsSaved() {
    const user = ReactiveCache.getCurrentUser();
    return !!(user && user.profile && user.profile.trelloApiSaved);
  },

  // --- current background job ---
  currentJob() {
    return TrelloImportJobs.findOne({}, { sort: { createdAt: -1 } });
  },
  jobIsRunning() {
    const job = TrelloImportJobs.findOne({}, { sort: { createdAt: -1 } });
    return job && job.status === 'running';
  },
  jobCanResume() {
    const job = TrelloImportJobs.findOne({}, { sort: { createdAt: -1 } });
    return job && (job.status === 'paused' || job.status === 'error');
  },
  jobIsFinished() {
    const job = TrelloImportJobs.findOne({}, { sort: { createdAt: -1 } });
    return job && (job.status === 'done' || job.status === 'cancelled');
  },
  canStartImport() {
    // Don't start a second import while one is active (running/paused/error),
    // which would create a hidden concurrent job.
    const job = TrelloImportJobs.findOne({}, { sort: { createdAt: -1 } });
    return !job || job.status === 'done' || job.status === 'cancelled';
  },
  jobProgressText() {
    const job = TrelloImportJobs.findOne({}, { sort: { createdAt: -1 } });
    if (!job) return '';
    return `${job.currentIndex} / ${job.total}`;
  },
  jobProgressPercent() {
    const job = TrelloImportJobs.findOne({}, { sort: { createdAt: -1 } });
    if (!job || !job.total) return 0;
    return Math.round((job.currentIndex / job.total) * 100);
  },
  jobResults() {
    const job = TrelloImportJobs.findOne({}, { sort: { createdAt: -1 } });
    return (job && job.results) || [];
  },
  jobHasErrors() {
    const job = TrelloImportJobs.findOne({}, { sort: { createdAt: -1 } });
    return !!(job && job.errorLog && job.errorLog.length);
  },
  jobErrorText() {
    return jobErrorText(TrelloImportJobs.findOne({}, { sort: { createdAt: -1 } }));
  },
});

Template.importTrelloApi.events({
  'click .js-trello-save-creds'(evt, tpl) {
    evt.preventDefault();
    const key = tpl.find('.js-trello-key').value.trim();
    const token = tpl.find('.js-trello-token').value.trim();
    if (!key || !token) {
      tpl.error.set('trello-api-credentials-required');
      return;
    }
    tpl.error.set('');
    Meteor.call('saveTrelloCredentials', key, token, err => {
      if (err) {
        tpl.error.set(err.reason || err.error || 'trello-api-error');
        return;
      }
      // Don't keep the token sitting in the browser; it now lives server-side.
      tpl.find('.js-trello-key').value = '';
      tpl.find('.js-trello-token').value = '';
    });
  },
  'click .js-trello-delete-creds'(evt, tpl) {
    evt.preventDefault();
    tpl.error.set('');
    Meteor.call('deleteTrelloCredentials', err => {
      if (err) tpl.error.set(err.reason || err.error || 'trello-api-error');
    });
    tpl.find('.js-trello-key').value = '';
    tpl.find('.js-trello-token').value = '';
  },
  'click .js-trello-list-workspaces'(evt, tpl) {
    evt.preventDefault();
    // key/token may be empty when saved credentials exist; the server falls
    // back to the saved ones and returns an error if neither is available.
    const key = tpl.find('.js-trello-key').value.trim();
    const token = tpl.find('.js-trello-token').value.trim();
    tpl.error.set('');
    tpl.loading.set(true);
    Meteor.call('trelloListWorkspaces', key, token, (err, res) => {
      tpl.loading.set(false);
      if (err) {
        tpl.error.set(err.reason || err.error || 'trello-api-error');
        tpl.workspaces.set([]);
        tpl.selectedBoards.set({});
      } else {
        const workspaces = res || [];
        tpl.workspaces.set(workspaces);
        // Preselect all boards by default.
        tpl.selectedBoards.set(allBoardIds(workspaces));
      }
    });
  },
  // Toggle a single board's animated checkbox.
  'click .js-toggle-board'(evt, tpl) {
    evt.preventDefault();
    const id = this.id;
    const sel = { ...tpl.selectedBoards.get() };
    if (sel[id]) {
      delete sel[id];
    } else {
      sel[id] = true;
    }
    tpl.selectedBoards.set(sel);
  },
  // Toggle all boards in a workspace: if all are selected, clear them; else
  // select them all.
  'click .js-toggle-workspace'(evt, tpl) {
    evt.preventDefault();
    const boards = this.boards || [];
    const sel = { ...tpl.selectedBoards.get() };
    const allSelected = boards.length > 0 && boards.every(b => sel[b.id]);
    boards.forEach(b => {
      if (allSelected) {
        delete sel[b.id];
      } else {
        sel[b.id] = true;
      }
    });
    tpl.selectedBoards.set(sel);
  },
  'click .js-trello-select-all'(evt, tpl) {
    evt.preventDefault();
    tpl.selectedBoards.set(allBoardIds(tpl.workspaces.get()));
  },
  'click .js-trello-unselect-all'(evt, tpl) {
    evt.preventDefault();
    tpl.selectedBoards.set({});
  },
  'click .js-trello-import-selected'(evt, tpl) {
    evt.preventDefault();
    const key = tpl.find('.js-trello-key').value.trim();
    const token = tpl.find('.js-trello-token').value.trim();
    const sel = tpl.selectedBoards.get();
    const boardIds = Object.keys(sel).filter(id => sel[id]);
    if (!boardIds.length) {
      tpl.error.set('trello-select-boards');
      return;
    }
    const parentEl = tpl.find('.js-trello-parent-workspace');
    const parentId = parentEl && parentEl.value ? parentEl.value : null;

    tpl.error.set('');
    // Start the server-side job; progress shows up via the subscription. The
    // user is free to navigate away and come back.
    Meteor.call('trelloStartImport', key, token, boardIds, parentId, batchMembersMode(), chosenWorkspace(), err => {
      if (err) {
        tpl.error.set(err.reason || err.error || 'trello-api-error');
      }
    });
  },
  'click .js-trello-resume'(evt, tpl) {
    evt.preventDefault();
    const job = TrelloImportJobs.findOne({}, { sort: { createdAt: -1 } });
    if (!job) return;
    const key = tpl.find('.js-trello-key').value.trim();
    const token = tpl.find('.js-trello-token').value.trim();
    if (!key || !token) {
      tpl.error.set('trello-api-credentials-required');
      return;
    }
    tpl.error.set('');
    Meteor.call('trelloResumeImport', job._id, key, token, err => {
      if (err) tpl.error.set(err.reason || err.error || 'trello-api-error');
    });
  },
  'click .js-trello-cancel'(evt, tpl) {
    evt.preventDefault();
    const job = TrelloImportJobs.findOne({}, { sort: { createdAt: -1 } });
    if (!job) return;
    Meteor.call('trelloCancelImport', job._id, false);
  },
  'click .js-trello-cancel-delete'(evt, tpl) {
    evt.preventDefault();
    const job = TrelloImportJobs.findOne({}, { sort: { createdAt: -1 } });
    if (!job) return;
    // eslint-disable-next-line no-alert
    if (!window.confirm(TAPi18n.__('trello-cancel-delete-confirm'))) return;
    Meteor.call('trelloCancelImport', job._id, true);
  },
  'click .js-trello-clear'(evt, tpl) {
    evt.preventDefault();
    const job = TrelloImportJobs.findOne({}, { sort: { createdAt: -1 } });
    if (!job) return;
    Meteor.call('trelloClearImportJob', job._id, false);
  },
  'click .js-trello-copy-errors'(evt, tpl) {
    evt.preventDefault();
    const job = TrelloImportJobs.findOne({}, { sort: { createdAt: -1 } });
    const text = jobErrorText(job);
    if (!text) return;
    const done = () => {
      tpl.copied.set(true);
      setTimeout(() => tpl.copied.set(false), 2000);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, () => {
        // Fall back to selecting the textarea so the user can copy manually.
        const ta = tpl.find('.js-trello-errors-text');
        if (ta) {
          ta.focus();
          ta.select();
        }
      });
    } else {
      const ta = tpl.find('.js-trello-errors-text');
      if (ta) {
        ta.focus();
        ta.select();
        try {
          document.execCommand('copy');
          done();
        } catch (e) {
          // user can copy manually from the selected textarea
        }
      }
    }
  },
});

// --- A whole GitHub organization (server/githubOrgImport.js) ---------------

const ORG_PARTS = [
  { key: 'issues', labelKey: 'github-org-import-issues', fixed: true },
  { key: 'releases', labelKey: 'github-org-import-releases' },
  { key: 'releaseFiles', labelKey: 'github-org-import-release-files', off: true },
  { key: 'actions', labelKey: 'github-org-import-actions' },
  { key: 'wiki', labelKey: 'github-org-import-wiki' },
];

function currentOrgJob() {
  return GithubImportJobs.findOne({ userId: Meteor.userId() }, { sort: { createdAt: -1 } });
}

Template.importGithubOrg.onCreated(function () {
  this.rememberToken = new ReactiveVar(false);
  this.error = new ReactiveVar('');
  this.subscribe('githubImportJobs');
});

Template.importGithubOrg.helpers({
  rememberToken() { return Template.instance().rememberToken; },
  error() { return Template.instance().error; },
  orgParts() { return ORG_PARTS.map(p => ({ ...p, checked: !p.off })); },
  currentJob() {
    const job = currentOrgJob();
    return job && { ...job, percent: job.total ? Math.round((job.currentIndex * 100) / job.total) : 0 };
  },
  jobIsRunning() { const job = currentOrgJob(); return !!(job && job.status === 'running'); },
  jobCanResume() { const job = currentOrgJob(); return !!(job && ['paused', 'error'].includes(job.status)); },
  jobResults() {
    const job = currentOrgJob();
    return ((job && job.results) || []).map(r => ({ ...r, boardUrl: r.boardId ? FlowRouter.path('board', { id: r.boardId, slug: 'board' }) : '#',
      issues: r.issues || 0, releases: r.releases || 0, rules: r.rules || 0, wikiPages: r.wikiPages || 0 }));
  },
});

Template.importGithubOrg.events({
  'change .js-github-org-remember'(event, tpl) {
    tpl.rememberToken.set(event.currentTarget.checked);
  },
  'submit .js-github-org-form'(event, tpl) {
    event.preventDefault();
    tpl.error.set('');
    const input = {
      membersMode: batchMembersMode(),
      workspaceName: chosenWorkspace(),
      owner: String(tpl.$('.js-github-org-owner').val() || ''),
      parts: tpl.$('.js-github-org-part:checked').toArray().map(el => el.value),
      includeForks: tpl.$('.js-github-org-forks').is(':checked'),
    };
    const token = String(tpl.$('.js-github-org-token').val() || '');
    if (token) input.token = token;
    if (token) input.rememberToken = tpl.rememberToken.get();
    Meteor.call('githubOrgStartImport', input, (error) => {
      if (error) tpl.error.set(String(error.error || error.reason || 'error'));
      // The token is not kept on the page once it was handed to the server.
      tpl.$('.js-github-org-token').val('');
    });
  },
  'click .js-github-org-cancel'() {
    const job = currentOrgJob();
    if (job) Meteor.call('githubOrgCancelImport', job._id);
  },
  'click .js-github-org-resume'(event, tpl) {
    const job = currentOrgJob();
    const token = String(tpl.$('.js-github-org-token').val() || '');
    if (job) Meteor.call('githubOrgResumeImport', job._id, token || undefined, tpl.rememberToken.get(), (error) => {
      if (error) tpl.error.set(String(error.error || error.reason || 'error'));
      tpl.$('.js-github-org-token').val('');
    });
  },
  'click .js-github-org-clear'() {
    const job = currentOrgJob();
    if (job) Meteor.call('githubOrgClearImport', job._id);
  },
});

// --- Fetch from a service's API (server/apiImport.js) -----------------------
// Clear secret fields after fetch. A file sign-in lives only until the
// fetched document is edited, replaced or sent to importBoard.
const { apiImportService, cleanApiImportCredentials } = require('/models/lib/apiImportServices');

Template.plankaTransfer.helpers({
  transfer() { return plankaProgress.get(); },
});
Template.plankaTransfer.events({
  'click .js-planka-pause'() { controlPlankaTransfer('pause'); },
  'click .js-planka-resume'() { controlPlankaTransfer('resume'); },
  'click .js-planka-retry'() { controlPlankaTransfer('retry'); },
  'click .js-planka-cancel'() { controlPlankaTransfer('cancel'); },
});

Template.apiImportFetch.onCreated(function () {
  this.items = new ReactiveVar([]);
  this.busy = new ReactiveVar(false);
  this.message = new ReactiveVar('');
});

Template.apiImportFetch.helpers({
  fields() {
    const { service, jiraMode } = Template.currentData();
    const fields = apiImportService(service)?.fields || [];
    if (service === 'confluence') return fields.map(field =>
      field.name === 'username' ? { ...field, label: 'email' } : field);
    if (!jiraMode) return fields;
    return fields.map(field => {
      if (field.name === 'username') return jiraMode === 'cloud'
        ? { ...field, label: 'email', required: true }
        : { ...field, optionalUsername: true };
      if (field.name === 'token') return { ...field, cloudToken: jiraMode === 'cloud', passwordOrToken: jiraMode === 'dc' };
      return field;
    });
  },
  plankaBoards() { return !Template.currentData().scopedImport && Template.currentData().service === 'planka'; },
  batch() { return !Template.currentData().scopedImport && apiImportService(Template.currentData().service)?.batch; },
  notice() { return apiImportService(Template.currentData().service)?.notice || ''; },
  rememberSyncAvailable() { return !Template.currentData().scopedImport && ['jira', 'openproject', 'confluence'].includes(Template.currentData().service); },
  items() { return Template.instance().items.get(); },
  busy() { return Template.instance().busy.get(); },
  message() { return Template.instance().message.get(); },
});

function apiImportCredentials(tpl) {
  const credentials = {};
  tpl.$('.js-api-import-field').each((index, element) => {
    if (element.value) credentials[element.dataset.name] = element.value;
  });
  return credentials;
}

function apiImportFailed(tpl, error) {
  tpl.busy.set(false);
  tpl.message.set(`${TAPi18n.__('api-import-failed')}: ${(error && (error.reason || error.error)) || error}`);
}

function selectedApiProjects(tpl) {
  const select = tpl.find('.js-api-import-item');
  if (select) return [...select.selectedOptions];
  return tpl.findAll('.js-planka-board:checked').map(input => ({
    value: input.value, text: input.parentElement.textContent.trim(),
  }));
}

Template.apiImportFetch.events({
  'click .js-api-import-list'(event, tpl) {
    event.preventDefault();
    tpl.busy.set(true);
    tpl.message.set('');
    const transfer = startPlankaTransfer(Template.currentData().service);
    Meteor.call('apiImportList', Template.currentData().service, apiImportCredentials(tpl), ...(transfer ? [transfer.id] : []), (error, items) => {
      transfer?.finish();
      if (tpl.view.isDestroyed) return;
      if (error) return apiImportFailed(tpl, error);
      tpl.busy.set(false);
      tpl.items.set(items || []);
      if (!(items || []).length) tpl.message.set(TAPi18n.__('api-import-nothing'));
      return undefined;
    });
  },
  'click .js-api-import-select-all'(event, tpl) {
    for (const option of tpl.findAll('.js-api-import-item option')) option.selected = true;
    for (const input of tpl.findAll('.js-planka-board')) input.checked = true;
  },
  async 'click .js-api-import-projects'(event, tpl) {
    event.preventDefault();
    const selected = selectedApiProjects(tpl);
    if (!selected.length || tpl.busy.get()) return;
    const parent = findParentTemplateInstance(tpl, 'import');
    if (!parent) return;
    const service = Template.currentData().service;
    const credentials = apiImportCredentials(tpl);
    tpl.busy.set(true);
    tpl.message.set('');
    parent.setError('');
    parent.manyResults.set(null);
    parent.manyProgress.set(TAPi18n.__('import-many-boards'));
    tpl.$('.js-api-import-field[type="password"]').val('');
    const transfer = startPlankaTransfer(service);
    try {
      const result = await Meteor.applyAsync('apiImportProjects',
        [service, credentials, selected.map(option => option.value), selectedFields(), batchMembersMode(),
          !!tpl.find('.js-api-import-remember-sync')?.checked, transfer?.id ?? null, chosenWorkspace()],
        { noRetry: true, returnServerResultPromise: true });
      if (tpl.view.isDestroyed) return;
      const names = new Map(selected.map(option => [option.value, option.text]));
      const completed = new Set(result.filter(row => row.ok).map(row => row.id));
      tpl.items.set(tpl.items.get().filter(item => !completed.has(item.id)));
      parent.manyResults.set(result.map(row => ({
        name: names.get(row.id), boardId: row.boardId, ok: row.ok, error: row.ok ? '' : row.reason || TAPi18n.__(row.error || 'error-json-malformed'),
      })));
    } catch (error) {
      if (!tpl.view.isDestroyed) apiImportFailed(tpl, error);
    } finally {
      transfer?.finish();
      parent.manyProgress.set('');
      tpl.busy.set(false);
    }
  },
  async 'click .js-api-import-fetch'(event, tpl) {
    event.preventDefault();
    const selected = selectedApiProjects(tpl);
    if (selected.length !== 1 || tpl.busy.get()) return;
    const id = selected[0].value;
    tpl.busy.set(true);
    tpl.message.set('');
    const service = Template.currentData().service;
    const credentials = apiImportCredentials(tpl);
    const { scopedImport } = Template.currentData();
    if (scopedImport) {
      const fields = selectedFields();
      tpl.$('.js-api-import-field[type="password"]').val('');
      try {
        await scopedImport({ id, credentials, fields });
      } catch (error) {
        if (!tpl.view.isDestroyed) apiImportFailed(tpl, error);
      } finally {
        if (!tpl.view.isDestroyed) tpl.busy.set(false);
      }
      return;
    }
    findParentTemplateInstance(tpl, 'import')?.setError('');
    const parent = findParentTemplateInstance(tpl, 'importTextarea');
    const rememberSyncCredential = !!tpl.find('.js-api-import-remember-sync')?.checked;
    if (parent) {
      parent.fetchedAttachmentAuth = null;
      parent.apiText.set('');
    }
    const fields = selectedFields();
    const applyFetchedDocument = (error, data) => {
      if (tpl.view.isDestroyed) return;
      if (error) return apiImportFailed(tpl, error);
      tpl.busy.set(false);
      tpl.$('.js-api-import-field[type="password"]').val('');
      if (parent && (service === 'jira' || service === 'jirapostgres')) {
        // Keep credentials outside reactive template data. Only the matching
        // read-only preview can consume them, once, in takeAttachmentAuth.
        const text = JSON.stringify(data);
        if (service === 'jira') {
          parent.fetchedAttachmentAuth = {
            text, credentials: cleanApiImportCredentials(service, credentials), projectId: id, rememberSyncCredential,
          };
        }
        parent.jiraCandidates.set(jiraEstimateCandidates(data));
        parent.jiraPreview.set({ name: selected[0].text, text, mapping: discoveredJiraEstimateMapping(data) });
        return;
      }
      if (parent) {
        const text = JSON.stringify(data);
        parent.apiText.set(text);
        if (['confluence', 'youtrackapi', 'azuredevopsapi', 'ticktickapi', 'todoistapi', 'planeapi', 'mondayapi', 'clickupapi', 'kanbanflow', 'meistertaskapi', 'plannerapi', 'onenote', 'notionapi', 'quireapi', 'businessmapapi', 'wrikeapi', 'teamworkapi', 'planka', 'kanboard', 'zenkit', 'focalboardapi', 'vikunjaapi'].includes(service)) {
          // These providers only need the selected project and server for Sync.
          const syncProject = { apiImportProject: id, apiImportUrl: credentials.url || '' };
          if (service === 'confluence' && rememberSyncCredential) {
            syncProject.rememberSyncCredential = true;
            syncProject.attachmentAuth = cleanApiImportCredentials(service, credentials);
          }
          if (service === 'vikunjaapi' && data.tasks?.some(task => task.attachments?.length)) {
            syncProject.attachmentAuth = { url: credentials.url, token: credentials.token };
          }
          if (service === 'kanboard' && data.tasks?.some(task => task.kanboardFiles?.length)) {
            syncProject.attachmentAuth = { url: credentials.url, username: credentials.username, token: credentials.token };
          }
          if (service === 'planka' && (!fields?.length || fields.includes('attachments')) &&
              (data.background || data.planka?.included?.attachments?.some(file => file.type !== 'link'))) {
            syncProject.attachmentAuth = { url: credentials.url, username: credentials.username, token: credentials.password };
          }
          parent.fetchedAttachmentAuth = { text, service, syncProject };
        } else if ((apiImportService(service)?.batch || attachmentAuthFields(service)) && credentials.token && isAttachmentAuthShape(credentials)) {
          // This credential is for the fetched document only, through the
          // upcoming import. Editing or replacing the document drops it.
          parent.fetchedAttachmentAuth = { text, credentials, projectId: id, rememberSyncCredential };
        }
      }
      tpl.message.set(TAPi18n.__('api-import-fetched'));
      return undefined;
    };
    if (service !== 'notionapi') {
      const transfer = startPlankaTransfer(service);
      Meteor.call('apiImportFetch', service, credentials, id, fields, ...(transfer ? [null, transfer.id] : []), (error, data) => {
        transfer?.finish();
        applyFetchedDocument(error, data);
      });
      return;
    }
    const key = JSON.stringify([Meteor.userId(), id, fields]);
    try {
      const remembered = tpl.notionImportProgress;
      let progress = remembered?.key === key && remembered.token === credentials.token
        ? remembered.progress : await restoreNotionImportProgress(key, credentials.token);
      if (tpl.view.isDestroyed) return;
      progress ||= { cursor: '', document: null };
      for (let batch = 0; batch < 8; batch += 1) {
        const response = await Meteor.applyAsync('apiImportFetch',
          [service, credentials, id, fields, progress.cursor], { noRetry: true });
        if (tpl.view.isDestroyed) return;
        const document = mergeNotionImportBatch(progress.document, response);
        const cursor = nextNotionImportCursor(progress.document, response, progress.cursor);
        if (cursor === null) {
          tpl.notionImportProgress = null;
          await saveNotionImportProgress(key, credentials.token, null);
          if (tpl.view.isDestroyed) return;
          applyFetchedDocument(null, document);
          return;
        }
        const checkpoint = { document, cursor };
        tpl.notionImportProgress = { key, token: credentials.token, progress: checkpoint };
        await saveNotionImportProgress(key, credentials.token, checkpoint);
        if (tpl.view.isDestroyed) return;
        if (cursor === progress.cursor) break;
        progress = checkpoint;
      }
      applyFetchedDocument(null, tpl.notionImportProgress.progress.document);
    } catch (error) {
      if (!tpl.view.isDestroyed) applyFetchedDocument(error);
    }
  },
});

const { feeds: lundukeFeeds } = require('/models/lib/lunduke');
const isLunduke = () => Session.get('importSource') === 'lunduke';

Template.importRss.onCreated(function () {
  this.busy = new ReactiveVar(false);
  this.failure = new ReactiveVar('');
  this.subscriptions = new ReactiveVar([]);
  this.refresh = async () => {
    try {
      const rows = await Meteor.callAsync('rssSubscriptions');
      this.subscriptions.set(rows.map(row => ({ ...row, label: new URL(row.url).hostname + ' · ' +
        (row.lastSync ? new Date(row.lastSync).toLocaleString() : 'RSS') })));
    } catch (_) {
      this.failure.set(TAPi18n.__('server-error'));
    }
  };
  this.refresh();
});

Template.importRss.helpers({
  busy() { return Template.instance().busy.get(); },
  failure() { return Template.instance().failure.get(); },
  isLunduke,
  feedName() { return isLunduke() ? 'News.Lunduke.com' : 'RSS'; },
  lundukeTopics() { return lundukeFeeds.slice(1); },
  subscriptions() {
    const rows = Template.instance().subscriptions.get();
    if (!isLunduke()) return rows;
    return rows.flatMap(row => {
      const feed = lundukeFeeds.find(item => item.url === row.url);
      if (!feed) return [];
      return [{ ...row, category: feed.category,
        label: (feed.name || TAPi18n.__('shop-all-categories')) + ' · ' + row.label }];
    });
  },
});

Template.importRss.events({
  'click .js-rss-edit'(event, tpl) {
    const input = tpl.find(isLunduke() ? '#lunduke-category' : '#rss-url');
    input.value = isLunduke() ? this.category : this.url;
    tpl.find('#rss-interval').value = this.interval;
    if (!isLunduke()) tpl.find('#rss-media').checked = this.media;
    tpl.find('#rss-notify').checked = this.notify;
    input.focus();
  },
  async 'click .js-rss-stop'(event, tpl) {
    try {
      await Meteor.callAsync('stopRss', this._id);
      await tpl.refresh();
    } catch (_) {
      tpl.failure.set(TAPi18n.__('server-error'));
    }
  },
  async 'submit .js-rss-import'(event, tpl) {
    event.preventDefault();
    if (tpl.busy.get()) return;
    tpl.busy.set(true);
    tpl.failure.set('');
    try {
      const source = isLunduke() ? 'lunduke' : 'rss';
      const feed = isLunduke() ? { category: tpl.find('#lunduke-category').value }
        : { url: tpl.find('#rss-url').value.trim(), media: tpl.find('#rss-media').checked };
      feed.interval = Number(tpl.find('#rss-interval').value);
      feed.notify = tpl.find('#rss-notify').checked;
      const boardId = await Meteor.callAsync('importBoard', feed, { workspaceName: chosenWorkspace() }, source, null);
      goToImportedBoard(boardId, 'board');
    } catch (error) {
      tpl.failure.set(error.reason || TAPi18n.__('server-error'));
      await tpl.refresh();
    } finally {
      tpl.busy.set(false);
    }
  },
});
