import { placeImportedBoards, workspaceName } from '/server/lib/importWorkspace';
import { WebApp } from 'meteor/webapp';
const { declaredZipEntrySize, readZipEntryBounded, boundedZipEntryStream } = require('/server/lib/boundedZipEntry');
import { Meteor } from 'meteor/meteor';
import { DDP } from 'meteor/ddp';
import { TrelloCreator } from '/models/trelloCreator';
import { trackImport } from '/server/importRuns';
import { assertImportEnabled } from '/models/lib/importExportSecurity';
import { validateImportSourceShape } from '/models/lib/importSourceShape';
import { secureTransfer } from '/server/lib/secureTransfer';
import {
  resolveCreds,
  trelloAttachmentStreamer,
  inlineBoardBackground,
  inlineMemberAvatars,
  inlineStickers,
} from '/server/trelloApiImport';

// Server-side import of a Trello ".zip" package produced by the Trello Card
// Attachments Downloader. The browser POSTs the raw .zip over HTTP (not over the
// DDP WebSocket — embedding attachment bytes in a Meteor method overflows the
// WebSocket frame, kills the connection and makes Meteor retry forever). Here we
// write the upload to a temporary file, open the zip from there with zip-bomb
// guards, and stream each attachment from it into the Default storage - the
// guards count what streams, so nothing is held in memory but the board JSON.

// --- zip-bomb / abuse guards -------------------------------------------------
// The upload and what its entries inflate to are bounded by the largest
// import of Admin Panel / Settings / Security, or with none set by the free
// disk space (server/lib/importUpload.js, importDiskSpace.js) - no fixed cap.
const DEFAULT_TOTAL_UNCOMPRESSED = 1024 * 1024 * 1024; // when the free space cannot be measured
const MAX_ENTRIES = 5000; // maximum number of files inside the zip
const MAX_FILE_BYTES = 100 * 1024 * 1024; // 100 MB per extracted file

function parseCookies(req) {
  const out = {};
  const header = req.headers && req.headers.cookie;
  if (!header) return out;
  header.split(';').forEach(part => {
    const idx = part.indexOf('=');
    if (idx < 0) return;
    out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  });
  return out;
}

function extractLoginToken(req) {
  const authz = req.headers && (req.headers.authorization || req.headers.Authorization);
  if (authz && typeof authz === 'string') {
    const m = authz.match(/^Bearer\s+(.+)$/i);
    if (m && m[1]) return m[1].trim();
  }
  const xAuth = req.headers && (req.headers['x-auth-token'] || req.headers['X-Auth-Token']);
  if (xAuth && typeof xAuth === 'string') return xAuth.trim();
  const cookies = parseCookies(req);
  if (cookies.meteor_login_token) return cookies.meteor_login_token.trim();
  if (cookies.wekan_login_token) return cookies.wekan_login_token.trim();
  return null;
}

async function getUserIdFromToken(rawToken) {
  if (!rawToken || typeof rawToken !== 'string' || rawToken.length < 10) return null;
  try {
    const user = await require('/server/lib/activeUser').activeUserByToken(rawToken, 'importTrelloZip');
    return user ? user._id : null;
  } catch (e) {
    return null;
  }
}

// Reject zip entries with dangerous paths. Even though we never write using a
// zip entry's path (attachments are stored via writeAsync, which generates its
// own unique storage id, so nothing on disk is ever overwritten), we still
// refuse absolute paths, parent-directory traversal (`..`), backslashes,
// Windows drive letters and null bytes as defence-in-depth against a tampered
// or malicious .zip.
function isUnsafeEntryPath(p) {
  if (!p) return false;
  if (p.includes('\0')) return true;
  if (p.includes('\\')) return true; // backslash separators / Windows paths
  if (p.startsWith('/')) return true; // absolute path
  if (/^[a-zA-Z]:/.test(p)) return true; // drive letter (C:\…)
  if (p.split('/').some(seg => seg === '..')) return true; // parent traversal
  return false;
}

function sanitizeBoardDirName(name) {
  const forbidden = [
    '/', '\0', '!', '@', '#', '$', '%', '^', '&', '*', '(', ')', '-', '+', '=',
    '{', '}', '[', ']', ',', ';', "'", '"', '<', '>', '?', '`', '~', '|',
  ];
  let s = String(name || '');
  for (const c of forbidden) s = s.split(c).join('');
  return s.trim().toLowerCase();
}

// Collect logical attachments (unique by Trello id) of a board.
function collectLogicalAttachments(data) {
  const logical = new Map();
  const collect = att => {
    if (!att) return;
    if (att.url && att.name === att.url) return; // attached link, not a file
    const id = att.id || att._id || att.fileName || att.name;
    if (!id) return;
    if (!logical.has(id)) {
      logical.set(id, { fileName: att.fileName || att.name, occ: [] });
    }
    logical.get(id).occ.push(att);
  };
  (data.cards || []).forEach(card => (card.attachments || []).forEach(collect));
  (data.actions || []).forEach(action => {
    if (action.type === 'addAttachmentToCard') {
      collect(action.data && action.data.attachment);
    }
  });
  return logical;
}

// Run a function with the given user as the current Meteor user so that
// Meteor.userId() inside the creator resolves correctly (same pattern as
// server/rulesHelper.js). HTTP handlers have no method invocation context.
function runAsUser(userId, fn) {
  if (
    DDP._CurrentMethodInvocation &&
    typeof DDP._CurrentMethodInvocation.withValue === 'function'
  ) {
    return DDP._CurrentMethodInvocation.withValue({ userId, isSimulation: false }, fn);
  }
  return fn();
}

// Import a single Trello board (from the .json file or the pasted textarea),
// honoring the member mapping the user chose in the map-members step. No
// attachment bytes are present here (a .json export has none); attachments come
// from the .zip path instead.
async function importSingleBoard(payload, userId) {
  let board = payload && payload.board;
  validateImportSourceShape('trello', board);
  board = secureTransfer(board, { direction: 'import', source: 'import:trello-http', userId });
  const membersMapping = (payload && payload.membersMapping) || {};
  // Who the file's people become: chosen users, placeholders or the person
  // importing (models/lib/importMembersMode.js).
  const membersMode = payload && payload.membersMode;

  // A .json export has no attachment bytes (and often no stickers). If the user
  // has saved Trello API credentials, use them to download the attachments,
  // board background image, member avatars and card stickers from Trello
  // (best-effort: a failed download must not abort the import).
  const creds = await resolveCreds(userId, '', '');
  // Attachments stream from Trello into storage as the creator reaches them.
  const attachmentStream = creds && creds.key && creds.token ? trelloAttachmentStreamer(creds.key, creds.token) : null;
  if (creds && creds.key && creds.token) {
    try {
      await inlineBoardBackground(board, creds.key, creds.token);
    } catch (e) {
      /* best-effort */
    }
    try {
      if (!['username', 'numbered'].includes(membersMode)) {
        await inlineMemberAvatars(board, membersMapping, creds.key, creds.token, userId);
      }
    } catch (e) {
      /* best-effort */
    }
    try {
      await inlineStickers(board, creds.key, creds.token);
    } catch (e) {
      /* best-effort */
    }
  }

  const creator = new TrelloCreator({ membersMapping, membersMode });
  if (attachmentStream) creator.attachmentStream = attachmentStream;
  const boardId = await runAsUser(userId, () => trackImport({ userId, source: 'trello-zip', creator,
    execute: () => creator.create(board, null) }).promise);
  return { boardIds: boardId ? [boardId] : [] };
}

// Read and import every board in the zip file, returning { boardIds, errors }.
async function importZipFile(zipPath, userId, membersMode, maxUncompressed = DEFAULT_TOTAL_UNCOMPRESSED, { preview, membersMapping } = {}) {
  const MAX_TOTAL_UNCOMPRESSED = maxUncompressed;
  const unzipper = require('unzipper');
  const zip = await unzipper.Open.file(zipPath);

  // Enumerate entries and apply zip-bomb guards before decompressing anything.
  const jsonEntries = [];
  const fileEntries = [];
  let entryCount = 0;
  let totalUncompressed = 0;
  let unsafePath = false;
  for (const entry of zip.files) {
    const relativePath = entry.path;
    if (entry.type !== 'File') continue;
    if (isUnsafeEntryPath(relativePath)) {
      unsafePath = true;
      continue;
    }
    entryCount += 1;
    const declared = declaredZipEntrySize(entry);
    totalUncompressed += declared;
    const parts = relativePath.split('/');
    const base = parts.pop();
    if (/\.json$/i.test(base)) {
      jsonEntries.push({ base, entry, declared });
    } else {
      fileEntries.push({ base, dirSegs: parts, entry, declared, used: false });
    }
  }
  if (unsafePath) throw new Error('import-trello-zip-unsafe-path');
  if (entryCount > MAX_ENTRIES) throw new Error('import-trello-zip-too-many-files');
  if (totalUncompressed > MAX_TOTAL_UNCOMPRESSED) {
    throw new Error('import-trello-zip-too-large');
  }
  if ([...jsonEntries, ...fileEntries].some(e => e.declared > MAX_FILE_BYTES)) {
    throw new Error('import-trello-zip-file-too-large');
  }

  // What actually inflates is counted against the same total the declared
  // sizes were checked against (ZipBombBleed).
  const inflated = { remaining: MAX_TOTAL_UNCOMPRESSED };
  // Parse JSON files that look like Trello board exports.
  const boards = [];
  for (const je of jsonEntries) {
    let data;
    try {
      data = JSON.parse((await readZipEntryBounded(je.entry, MAX_FILE_BYTES, inflated)).toString('utf8'));
    } catch (e) {
      continue;
    }
    if (!data || typeof data !== 'object') continue;
    if (!data.name || !(data.cards || data.lists || data.actions)) continue;
    validateImportSourceShape('trello', data);
    boards.push(secureTransfer(data, { direction: 'import', source: 'import:trello-zip', userId }));
  }

  if (!boards.length) throw new Error('import-trello-zip-no-boards');
  if (preview) {
    const people = new Map();
    for (const board of boards) {
      for (const member of Array.isArray(board.members) ? board.members : []) {
        if (typeof member?.id !== 'string' || !member.id || people.has(member.id)) continue;
        people.set(member.id, {
          id: member.id,
          username: typeof member.username === 'string' ? member.username : '',
          fullName: typeof member.fullName === 'string' ? member.fullName : '',
        });
      }
    }
    return { members: [...people.values()] };
  }

  // Match each board's attachments from its board-name subfolder. Each is
  // pointed at its zip entry, which TrelloCreator streams into storage through
  // the same per-file and total bounds the JSON files were read with.
  const entryByKey = new Map();
  for (const data of boards) {
    const sanitized = sanitizeBoardDirName(data.name);
    let scoped = fileEntries.filter(
      e =>
        !e.used &&
        (e.dirSegs.some(seg => sanitizeBoardDirName(seg) === sanitized) ||
          sanitizeBoardDirName(e.base).startsWith(`${sanitized}_`)),
    );
    if (scoped.length === 0 && boards.length === 1) {
      scoped = fileEntries.filter(e => !e.used);
    }
    const findEntryFor = fileName => {
      if (!fileName) return null;
      let cand = scoped.find(e => !e.used && e.base === fileName);
      if (!cand) cand = scoped.find(e => !e.used && e.base.endsWith(`_${fileName}`));
      if (!cand) cand = scoped.find(e => !e.used && e.base.endsWith(fileName));
      return cand || null;
    };
    const linkEntry = (info, candidate) => {
      candidate.used = true;
      const key = `e${entryByKey.size}`;
      entryByKey.set(key, candidate);
      info.occ.forEach(att => {
        att.zipEntryKey = key;
        if (!att.bytes) att.bytes = candidate.declared;
      });
    };
    const unmatched = [];
    // Reserve identity-prefixed entries before any filename-only match.
    for (const [id, info] of collectLogicalAttachments(data)) {
      const expected = `${id}_${info.fileName}`;
      const candidate = info.fileName && scoped.find(entry => !entry.used && entry.base === expected);
      if (candidate) linkEntry(info, candidate);
      else unmatched.push(info);
    }
    for (const info of unmatched) {
      const candidate = findEntryFor(info.fileName);
      if (candidate) linkEntry(info, candidate);
    }
  }

  // Create each board with the uploader as the current user so ownership,
  // activities and attachment writes are attributed correctly.
  const boardIds = [];
  const errors = [];
  for (const board of boards) {
    try {
      const creator = new TrelloCreator({ membersMode, ...(membersMapping ? { membersMapping } : {}) });
      creator.attachmentStream = att => {
        const cand = att && att.zipEntryKey && entryByKey.get(att.zipEntryKey);
        return cand ? boundedZipEntryStream(cand.entry, MAX_FILE_BYTES, inflated) : null;
      };
      const boardId = await runAsUser(userId, () => trackImport({ userId, source: 'trello-zip', creator,
        execute: () => creator.create(board, null) }).promise);
      if (boardId) boardIds.push(boardId);
    } catch (e) {
      // Also in the server log: the client shows only the message, and a
      // board that failed half way left nothing else to go on.
      console.error('[import-trello-zip] board import failed:', board.name, e);
      errors.push({ board: board.name, error: e?.reason || e?.message || 'import-failed' });
    }
  }
  return { boardIds, errors };
}

const ZIP_PREVIEW_SOURCE = 'trello-zip-preview';
const committingPreviews = new Set();

async function trelloZipLimits(file) {
  const Settings = require('/models/settings').default;
  const { importLimitBytes, roomFor } = require('/server/lib/importDiskSpace');
  const limit = importLimitBytes(await Settings.findOneAsync({}, { fields: { importMaxMegabytes: 1 } }));
  if (!file) return limit;
  const room = await roomFor(require('path').dirname(file));
  return limit || (Number.isFinite(room) ? room : DEFAULT_TOTAL_UNCOMPRESSED);
}

async function commitZipPreview(payload, userId) {
  const { takeUpload, removeUpload } = require('/server/lib/importUpload');
  const uploadId = payload?.uploadId;
  const upload = takeUpload(uploadId, userId, ZIP_PREVIEW_SOURCE);
  if (!upload || committingPreviews.has(uploadId)) throw new Error('import-upload-failed');
  committingPreviews.add(uploadId);
  try {
    return await importZipFile(upload.file, userId, 'map', await trelloZipLimits(upload.file), {
      membersMapping: payload.membersMapping,
    });
  } finally {
    await removeUpload(uploadId);
    committingPreviews.delete(uploadId);
  }
}

Meteor.startup(() => {
  WebApp.handlers.use('/import-trello', async (req, res) => {
    const sendJson = (code, obj) => {
      res.writeHead(code, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(obj));
    };

    if (req.method !== 'POST') {
      sendJson(405, { error: 'method-not-allowed' });
      return;
    }

    const userId = await getUserIdFromToken(extractLoginToken(req));
    if (!userId) {
      sendJson(401, { error: 'error-notAuthorized' });
      return;
    }

    try { await assertImportEnabled(userId); }
    catch (error) {
      sendJson(403, { error: error.error || 'import-disabled' });
      return;
    }

    const contentType = String(
      (req.headers && req.headers['content-type']) || '',
    ).toLowerCase();

    // Single board (.json file or pasted JSON). The global body-parser
    // middleware (server/apiMiddleware.js) has already consumed and parsed the
    // application/json body into req.body, so the request stream is finished —
    // we must read req.body here rather than stream it (streaming would hang
    // forever waiting for an 'end' that never fires).
    if (contentType.includes('application/json')) {
      try {
        const payload = req.body || {};
        const result = req.query?.commitZip === '1'
          ? await commitZipPreview(payload, userId) : await importSingleBoard(payload, userId);
        await placeImportedBoards(userId, result.boardIds, workspaceName(payload.workspaceName, req.query?.commitZip === '1' ? 'trello' : null));
        sendJson(200, result);
      } catch (e) {
        sendJson(400, { error: e?.reason || e?.message || 'import-trello-failed' });
      }
      return;
    }

    // A .zip package: the body-parser does not touch application/zip, so the
    // raw stream is intact. It is written to a temporary file as it arrives,
    // under the same compressed-upload cap, and opened from there.
    const { receiveUpload, removeUpload } = require('/server/lib/importUpload');
    const limit = await trelloZipLimits();
    const membersMode = req.query?.membersMode || '';
    const preview = req.query?.previewPeople === '1';
    let retained = false;
    let upload;
    try {
      upload = await receiveUpload(req, { userId, source: preview ? ZIP_PREVIEW_SOURCE : 'trello', limit });
    } catch (e) {
      const code = e && e.code;
      sendJson(code === 'import-too-large' ? 413 : code === 'import-disk-full' ? 507 : 400,
        { error: code === 'import-too-large' ? 'import-trello-zip-too-large' : code || 'import-trello-zip-read-failed' });
      return;
    }
    try {
      const result = await importZipFile(upload.file, userId, membersMode, await trelloZipLimits(upload.file), { preview });
      if (!preview) await placeImportedBoards(userId, result.boardIds, workspaceName(req.query?.workspaceName, 'trello'));
      sendJson(200, preview ? { ...result, uploadId: upload.uploadId } : result);
      retained = preview;
    } catch (e) {
      sendJson(400, { error: (e && e.message) || 'import-trello-zip-failed' });
    } finally {
      if (!retained) await removeUpload(upload.uploadId);
    }
  });
});
