import { Meteor } from 'meteor/meteor';
import { WebApp } from 'meteor/webapp';
import { createAuthMiddleware } from 'meteor/accounts-express';
import { ReactiveCache } from '/imports/reactiveCache';
import Attachments from '/models/attachments';
import Boards from '/models/boards';
import { generateUniversalAttachmentUrl } from '/models/lib/universalUrlGenerator';
import {
  findOrCreateHeaderLoginUser,
  isTrustedHeaderLoginSource,
} from '/server/lib/headerLoginAuth';
import { fileStoreStrategyFactory } from '/models/attachments.server';
import { moveToStorage } from '/models/lib/fileStoreStrategy';
import { STORAGE_NAME_FILESYSTEM, STORAGE_NAME_GRIDFS, STORAGE_NAME_S3 } from '/models/lib/fileStoreStrategy';
import AttachmentStorageSettings from '/models/attachmentStorageSettings';
import fs from 'fs';
import path from 'path';
import { ObjectId } from 'bson';
import { liveAttachments } from '/models/lib/attachmentSoftDelete';
import { softDeleteAttachment } from '/server/attachmentSoftDelete';
import {
  userHasBoardWriteAccess,
  maxBase64LengthForBytes,
  getApiTransferLimits,
} from '/server/lib/attachmentApiAccess';
import { assignedOnlyAttachmentScope, mayReadBoardAttachment, mayWriteCardAttachment, mayWriteInCardList } from '/server/lib/assignedOnlyAttachments';

const HARD_MAX_API_UPLOAD_BODY_BYTES = 96 * 1024 * 1024;

// Attachment API HTTP routes
// Helper function to authenticate API requests using X-User-Id and X-Auth-Token
async function authenticateApiRequest(req) {
  // Preferred path: accounts-express middleware populated authenticated user context.
  if (req?.userId) {
    const user = await require('/server/lib/activeUser').activeUserById(req.userId, 'attachment', req);
    if (!user) throw new Meteor.Error('unauthorized', 'Invalid credentials');
    return user._id;
  }

  // Optional header-login path for trusted upstream SSO proxies.
  const headerLoginUserId = await findOrCreateHeaderLoginUser(req);
  if (headerLoginUserId) {
    const user = await require('/server/lib/activeUser').activeUserById(headerLoginUserId, 'attachment', req);
    if (!user) throw new Meteor.Error('unauthorized', 'Invalid credentials');
    return user._id;
  }

  // Legacy path kept for backward compatibility.
  const userId = req.headers['x-user-id'];
  const authToken = req.headers['x-auth-token'];

  if (!userId || !authToken) {
    throw new Meteor.Error('unauthorized', 'Missing X-User-Id or X-Auth-Token headers');
  }

  const user = await require('/server/lib/activeUser').activeUserByToken(authToken, 'attachment', req);
  if (!user || user._id !== userId) {
    throw new Meteor.Error('unauthorized', 'Invalid credentials');
  }

  return userId;
}

// server/apiMiddleware.js runs express.json() for every path before these
// routes, so a JSON body has already been read when a route starts listening
// for it: the request's 'end' is over and never comes again, and the route
// waited until its own timeout (list-lock-attachments.e2e.js: copy and move
// never answered). Hand the parsed body to the route's own data/end listeners,
// so a body arrives the same way whichever middleware read it first.
function replayParsedBody(req) {
  if (req._body !== true && !req.readableEnded) return;
  const text = typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? {});
  process.nextTick(() => {
    req.emit('data', Buffer.from(text));
    req.emit('end');
  });
}

// Helper function to send JSON response
function sendJsonResponse(res, statusCode, data) {
  res.writeHead(statusCode, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(data));
}

// Helper function to send error response
function sendErrorResponse(res, statusCode, message) {
  sendJsonResponse(res, statusCode, { success: false, error: message });
}

// Returns true if the user may *write* to the board (add/change/remove
// attachments), mirroring Authentication.checkBoardWriteAccess: the canonical
// board write capability, or a global site admin. Read operations should keep
// using board.hasMember().
// A stored file as the API's raw answer: streamed, held to `maxBytes` as it
// flows, and served as a download that cannot run in this origin.
function sendRawFile(res, readStream, file, maxBytes) {
  const { limitStream } = require('/server/lib/importAttachmentStream');
  const { attachmentDisposition } = require('/models/lib/exportFilename');
  res.writeHead(200, {
    'Content-Type': file.type || 'application/octet-stream',
    'Content-Disposition': attachmentDisposition(file.name || 'attachment'),
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; sandbox",
    ...(Number.isFinite(file.size) ? { 'Content-Length': String(file.size) } : {}),
  });
  const body = limitStream(readStream, maxBytes);
  body.on('error', () => res.destroy());
  body.pipe(res);
}

// Upload attachment endpoint
const accountsExpressAuth = createAuthMiddleware();
WebApp.handlers.use('/api', function activeAccountsExpressAuth(req, res, next) {
  return accountsExpressAuth(req, res, error => {
    if (error) return next(error);
    if (!req.userId) return next();
    require('/server/lib/activeUser').activeUserById(req.userId, 'api-session', req)
      .then(user => {
        if (!user) return sendErrorResponse(res, 401, 'Invalid credentials');
        return next();
      }).catch(next);
  });
});

// The checks every card upload makes, JSON or raw: the card, board, swimlane
// and list belong together, the user may write to the board, and the board
// takes attachments. Returns { board, card } or { status, message }.
async function checkCardUploadTarget({ boardId, swimlaneId, listId, cardId }, userId) {
  const card = await ReactiveCache.getCard(cardId);
  if (!card) return { status: 404, message: 'Card not found' };
  const board = await ReactiveCache.getBoard(boardId);
  if (!board) return { status: 404, message: 'Board not found' };
  if (card.boardId !== boardId) return { status: 400, message: 'Card does not belong to the specified board' };
  if (card.swimlaneId !== swimlaneId) return { status: 400, message: 'Swimlane ID does not match the card\'s swimlane' };
  if (card.listId !== listId) return { status: 400, message: 'List ID does not match the card\'s list' };
  // Uploading requires write access, not just membership (read-only /
  // comment-only / worker members cannot add attachments).
  if (!(await userHasBoardWriteAccess(board, userId))) return { status: 403, message: 'You do not have permission to modify this card' };
  // UnassignedAttachBleed: and the card itself, for an assigned-only member.
  if (!mayWriteCardAttachment(board, userId, card, 'attachment-api:upload')) return { status: 403, message: 'You do not have permission to modify this card' };
  // ListLockAttachBleed: and the card's list, when it refuses the role.
  if (!(await mayWriteInCardList(board, userId, card, 'attachment-api:upload'))) return { status: 403, message: 'You do not have permission to modify this card' };
  if (!board.allowsAttachments) return { status: 403, message: 'Attachments are not allowed on this board' };
  return { board, card };
}

// The admin-configured default storage, which every API upload goes to.
async function apiUploadStorage() {
  try {
    const settings = await AttachmentStorageSettings.findOneAsync({});
    return settings ? settings.getDefaultStorage() : STORAGE_NAME_FILESYSTEM;
  } catch (error) {
    return STORAGE_NAME_FILESYSTEM;
  }
}

// Both upload formats store the attachment before the board can select it.
async function activateUploadedBackground(board, upload, userId) {
  // The upload hook removes rejected files and publishes only validated images.
  const attachment = await Attachments.collection.findOneAsync(liveAttachments({ _id: upload._id }));
  if (!attachment) return { status: 400, message: 'Background failed validation' };

  let failure = { status: 500, message: 'Failed to set board background' };
  if (attachment.meta.source === 'board-background') {
    try {
      // Check membership at write time in case the caller lost admin rights during upload.
      const selector = { _id: board._id };
      if (!(await ReactiveCache.getUser({ _id: userId, isAdmin: true }))) {
        selector.members = { $elemMatch: { userId, isActive: true, isAdmin: true } };
      }
      const prefix = new URL(Meteor.absoluteUrl()).pathname.replace(/\/$/, '');
      const backgroundImageURL = prefix + generateUniversalAttachmentUrl(attachment._id);
      const updated = await Boards.updateAsync(selector, {
        $set: { backgroundImageId: attachment._id, backgroundImageURL },
      });
      if (updated) return null;
      failure = { status: 403, message: 'Board admin required' };
    } catch (error) {
      console.error('Error setting board background:', error);
      // An update hook may have thrown after the board was saved.
      const updated = await ReactiveCache.getBoard(board._id);
      if (updated?.backgroundImageId === attachment._id) return null;
    }
  }
  await softDeleteAttachment({ userId, attachment });
  return failure;
}

WebApp.handlers.use('/api/attachment/upload', async (req, res, next) => {
    if (req.method !== 'POST') {
      return next();
    }

    // Set timeout to prevent hanging connections
    const timeout = setTimeout(() => {
      if (!res.headersSent) {
        sendErrorResponse(res, 408, 'Request timeout');
      }
    }, 30000); // 30 second timeout

    try {
      const userId = await authenticateApiRequest(req);
      const {
        apiUploadBlocked,
        effectiveApiUploadMaxBytes,
      } = await getApiTransferLimits();

      if (apiUploadBlocked) {
        clearTimeout(timeout);
        return sendErrorResponse(res, 403, 'API uploads are disabled by administrator');
      }

      // A raw upload: the request body is the file itself - any Content-Type
      // but JSON - and its card is named in the query. It streams into storage
      // as it arrives, never held in memory or turned into base64, so its size
      // is limited only by the API upload limit, checked against
      // Content-Length before reading and counted as the bytes flow.
      if (!/application\/json/i.test(String(req.headers['content-type'] || ''))) {
        clearTimeout(timeout);
        const query = req.query || {};
        const target = {
          boardId: String(query.boardId || ''), swimlaneId: String(query.swimlaneId || ''),
          listId: String(query.listId || ''), cardId: String(query.cardId || ''),
        };
        const fileName = String(query.fileName || '').slice(0, 255);
        if (!target.boardId || !target.swimlaneId || !target.listId || !target.cardId || !fileName) {
          return sendErrorResponse(res, 400, 'Missing required parameters');
        }
        const declared = parseInt(req.headers['content-length'], 10);
        if (Number.isFinite(declared) && declared > effectiveApiUploadMaxBytes) {
          return sendErrorResponse(res, 413, 'Attachment exceeds API upload limit');
        }
        const checked = await checkCardUploadTarget(target, userId);
        if (checked.status) return sendErrorResponse(res, checked.status, checked.message);
        const targetStorage = await apiUploadStorage();
        const { limitStream } = require('/server/lib/importAttachmentStream');
        const { addAttachmentFromStream } = require('/models/lib/fileStoreStrategy');
        const type = String(query.fileType || req.headers['content-type'] || 'application/octet-stream').slice(0, 255);
        let fileRef;
        try {
          fileRef = await addAttachmentFromStream(limitStream(req, effectiveApiUploadMaxBytes), {
            fileName, type, userId,
            meta: { ...target, fileId: new ObjectId().toString(), source: 'api', storageBackend: targetStorage },
          }, fileStoreStrategyFactory);
        } catch (error) {
          if (error && error.message === 'import-attachment-too-large') {
            return sendErrorResponse(res, 413, 'Attachment exceeds API upload limit');
          }
          console.error('API raw attachment upload error:', error);
          return sendErrorResponse(res, 500, 'Failed to upload attachment');
        }
        if (targetStorage !== STORAGE_NAME_FILESYSTEM) {
          Meteor.defer(() => {
            try {
              moveToStorage(fileRef, targetStorage, fileStoreStrategyFactory);
            } catch (error) {
              console.error('Error moving attachment to target storage:', error);
            }
          });
        }
        return sendJsonResponse(res, 200, {
          success: true,
          attachmentId: fileRef._id,
          fileName,
          fileSize: fileRef.size,
          storageBackend: targetStorage,
          message: 'Attachment uploaded successfully',
        });
      }

      let body = '';
      let bodyBytes = 0;
      let bodyComplete = false;

      req.on('data', chunk => {
        if (bodyComplete) {
          return;
        }

        bodyBytes += chunk.length || 0;
        if (bodyBytes > HARD_MAX_API_UPLOAD_BODY_BYTES) {
          bodyComplete = true;
          clearTimeout(timeout);
          if (!res.headersSent) {
            sendErrorResponse(res, 413, 'Request payload exceeds server safety limit');
          }
          req.destroy();
          return;
        }

        body += chunk.toString();
      });

      replayParsedBody(req);
      req.on('end', async () => {
        if (bodyComplete) return; // Already processed
        bodyComplete = true;
        clearTimeout(timeout);

        try {
          const data = JSON.parse(body);
          const { boardId, swimlaneId, listId, cardId, fileData, fileName, fileType } = data;

          // Validate parameters
          if (!boardId || !swimlaneId || !listId || !cardId || !fileData || !fileName) {
            return sendErrorResponse(res, 400, 'Missing required parameters');
          }

          if (typeof fileData !== 'string') {
            return sendErrorResponse(res, 400, 'Invalid fileData format');
          }

          const maxBase64Length = maxBase64LengthForBytes(effectiveApiUploadMaxBytes);
          if (fileData.length > maxBase64Length) {
            return sendErrorResponse(res, 413, 'Attachment exceeds API upload limit');
          }

          const checked = await checkCardUploadTarget({ boardId, swimlaneId, listId, cardId }, userId);
          if (checked.status) return sendErrorResponse(res, checked.status, checked.message);

          // Always use admin-configured default storage backend for API uploads.
          const targetStorage = await apiUploadStorage();

          // Validate storage backend
          if (![STORAGE_NAME_FILESYSTEM, STORAGE_NAME_GRIDFS, STORAGE_NAME_S3].includes(targetStorage)) {
            return sendErrorResponse(res, 400, 'Invalid storage backend');
          }

          // Create file object from base64 data
          const fileBuffer = Buffer.from(fileData, 'base64');
          if (fileBuffer.length > effectiveApiUploadMaxBytes) {
            return sendErrorResponse(res, 413, 'Attachment exceeds API upload limit');
          }
          // Create attachment metadata
          const fileId = new ObjectId().toString();
          const meta = {
            boardId: boardId,
            swimlaneId: swimlaneId,
            listId: listId,
            cardId: cardId,
            fileId: fileId,
            source: 'api',
            storageBackend: targetStorage
          };

          // Create attachment. Meteor-Files has insertAsync only on the client;
          // on the server this JSON branch answered 500 "Attachments.insertAsync
          // is not a function". writeAsync stores the bytes, and its after-upload
          // hook validates the file and moves it to the default storage, which
          // is targetStorage.
          const uploader = await Attachments.writeAsync(fileBuffer, {
            fileName, type: fileType || 'application/octet-stream', userId, meta,
          }, true);

          if (uploader) {
            sendJsonResponse(res, 200, {
              success: true,
              attachmentId: uploader._id,
              fileName: fileName,
              fileSize: fileBuffer.length,
              storageBackend: targetStorage,
              message: 'Attachment uploaded successfully'
            });
          } else {
            sendErrorResponse(res, 500, 'Failed to upload attachment');
          }
        } catch (error) {
          console.error('API attachment upload error:', error);
          sendErrorResponse(res, 500, error.message);
        }
      });

      req.on('error', (error) => {
        clearTimeout(timeout);
        if (!res.headersSent) {
          console.error('Request error:', error);
          sendErrorResponse(res, 400, 'Request error');
        }
      });
    } catch (error) {
      clearTimeout(timeout);
      sendErrorResponse(res, 401, error.message);
    }
  });

  // Upload a board BACKGROUND image (board-level, no card). This is the
  // background counterpart of /api/attachment/upload: it stores a board-level
  // attachment and sets it as the board's active background. Board-admin gated.
  WebApp.handlers.use('/api/attachment/upload-background', async (req, res, next) => {
    if (req.method !== 'POST') {
      return next();
    }
    const timeout = setTimeout(() => {
      if (!res.headersSent) sendErrorResponse(res, 408, 'Request timeout');
    }, 30000);
    try {
      const userId = await authenticateApiRequest(req);
      const { apiUploadBlocked, effectiveApiUploadMaxBytes } = await getApiTransferLimits();
      if (apiUploadBlocked) {
        clearTimeout(timeout);
        return sendErrorResponse(res, 403, 'API uploads are disabled by administrator');
      }

      // A raw upload, as /api/attachment/upload takes one: the body is the
      // image itself, the board is named in the query, and it streams into
      // storage within the API upload limit.
      if (!/application\/json/i.test(String(req.headers['content-type'] || ''))) {
        clearTimeout(timeout);
        const query = req.query || {};
        const boardId = String(query.boardId || '');
        const fileName = String(query.fileName || '').slice(0, 255);
        if (!boardId || !fileName) return sendErrorResponse(res, 400, 'Missing required parameters');
        const declared = parseInt(req.headers['content-length'], 10);
        if (Number.isFinite(declared) && declared > effectiveApiUploadMaxBytes) {
          return sendErrorResponse(res, 413, 'Background exceeds API upload limit');
        }
        const board = await ReactiveCache.getBoard(boardId);
        if (!board) return sendErrorResponse(res, 404, 'Board not found');
        // Managing backgrounds is board-admin (or global admin) gated.
        const isAdmin = (board.hasAdmin && board.hasAdmin(userId)) ||
          !!(await ReactiveCache.getUser({ _id: userId, isAdmin: true }));
        if (!isAdmin) return sendErrorResponse(res, 403, 'Board admin required');
        const targetStorage = await apiUploadStorage();
        const { limitStream } = require('/server/lib/importAttachmentStream');
        const { addAttachmentFromStream } = require('/models/lib/fileStoreStrategy');
        let fileRef;
        try {
          fileRef = await addAttachmentFromStream(limitStream(req, effectiveApiUploadMaxBytes), {
            fileName, userId,
            type: String(query.fileType || req.headers['content-type'] || 'image/png').slice(0, 255),
            meta: { boardId, fileId: new ObjectId().toString(), source: 'pending-board-background', storageBackend: targetStorage },
          }, fileStoreStrategyFactory);
        } catch (error) {
          if (error && error.message === 'import-attachment-too-large') {
            return sendErrorResponse(res, 413, 'Background exceeds API upload limit');
          }
          console.error('API raw background upload error:', error);
          return sendErrorResponse(res, 500, 'Failed to upload background');
        }
        const failure = await activateUploadedBackground(board, fileRef, userId);
        if (failure) return sendErrorResponse(res, failure.status, failure.message);
        const updated = await ReactiveCache.getBoard(boardId);
        return sendJsonResponse(res, 200, {
          success: true,
          attachmentId: fileRef._id,
          fileName,
          fileSize: fileRef.size,
          storageBackend: targetStorage,
          backgroundImageURL: updated ? updated.backgroundImageURL : '',
          message: 'Board background uploaded successfully',
        });
      }

      let body = '';
      let bodyBytes = 0;
      let bodyComplete = false;
      req.on('data', chunk => {
        if (bodyComplete) return;
        bodyBytes += chunk.length || 0;
        if (bodyBytes > HARD_MAX_API_UPLOAD_BODY_BYTES) {
          bodyComplete = true;
          clearTimeout(timeout);
          if (!res.headersSent) sendErrorResponse(res, 413, 'Request payload exceeds server safety limit');
          req.destroy();
          return;
        }
        body += chunk.toString();
      });

      replayParsedBody(req);
      req.on('end', async () => {
        if (bodyComplete) return;
        bodyComplete = true;
        clearTimeout(timeout);
        try {
          const data = JSON.parse(body);
          const { boardId, fileData, fileName, fileType } = data;
          if (typeof boardId !== 'string' || !boardId.trim() || !fileData || !fileName) {
            return sendErrorResponse(res, 400, 'Missing required parameters');
          }
          if (typeof fileData !== 'string') {
            return sendErrorResponse(res, 400, 'Invalid fileData format');
          }
          if (fileData.length > maxBase64LengthForBytes(effectiveApiUploadMaxBytes)) {
            return sendErrorResponse(res, 413, 'Background exceeds API upload limit');
          }
          const board = await ReactiveCache.getBoard(boardId);
          if (!board) {
            return sendErrorResponse(res, 404, 'Board not found');
          }
          // Managing backgrounds is board-admin (or global admin) gated.
          const isAdmin =
            (board.hasAdmin && board.hasAdmin(userId)) ||
            !!(await ReactiveCache.getUser({ _id: userId, isAdmin: true }));
          if (!isAdmin) {
            return sendErrorResponse(res, 403, 'Board admin required');
          }

          let targetStorage = STORAGE_NAME_FILESYSTEM;
          try {
            const settings = await AttachmentStorageSettings.findOneAsync({});
            targetStorage = settings ? settings.getDefaultStorage() : STORAGE_NAME_FILESYSTEM;
          } catch (error) {
            targetStorage = STORAGE_NAME_FILESYSTEM;
          }
          if (![STORAGE_NAME_FILESYSTEM, STORAGE_NAME_GRIDFS, STORAGE_NAME_S3].includes(targetStorage)) {
            return sendErrorResponse(res, 400, 'Invalid storage backend');
          }

          const fileBuffer = Buffer.from(fileData, 'base64');
          if (fileBuffer.length > effectiveApiUploadMaxBytes) {
            return sendErrorResponse(res, 413, 'Background exceeds API upload limit');
          }
          const fileId = new ObjectId().toString();
          const meta = { boardId, fileId, source: 'pending-board-background', storageBackend: targetStorage };
          // writeAsync, not the client-only insertAsync; its after-upload hook
          // validates the image and moves it to the default storage.
          const uploader = await Attachments.writeAsync(fileBuffer, {
            fileName, type: fileType || 'image/png', userId, meta,
          }, true);
          if (!uploader) {
            return sendErrorResponse(res, 500, 'Failed to upload background');
          }
          const failure = await activateUploadedBackground(board, uploader, userId);
          if (failure) return sendErrorResponse(res, failure.status, failure.message);
          const updated = await ReactiveCache.getBoard(boardId);
          sendJsonResponse(res, 200, {
            success: true,
            attachmentId: uploader._id,
            fileName,
            fileSize: fileBuffer.length,
            storageBackend: targetStorage,
            backgroundImageURL: updated ? updated.backgroundImageURL : '',
            message: 'Board background uploaded successfully',
          });
        } catch (error) {
          console.error('API board background upload error:', error);
          sendErrorResponse(res, 500, error.message);
        }
      });

      req.on('error', (error) => {
        clearTimeout(timeout);
        if (!res.headersSent) sendErrorResponse(res, 400, 'Request error');
      });
    } catch (error) {
      clearTimeout(timeout);
      sendErrorResponse(res, 401, error.message);
    }
  });

  // Download a board's current BACKGROUND image (board members), as base64.
  WebApp.handlers.use('/api/attachment/download-background/:boardId', async (req, res, next) => {
    if (req.method !== 'GET') {
      return next();
    }
    try {
      const userId = await authenticateApiRequest(req);
      const { apiDownloadBlocked, effectiveApiDownloadMaxBytes } = await getApiTransferLimits();
      if (apiDownloadBlocked) {
        return sendErrorResponse(res, 403, 'API downloads are disabled by administrator');
      }
      const board = await ReactiveCache.getBoard(req.params.boardId);
      if (!board || !board.hasMember(userId)) {
        return sendErrorResponse(res, 403, 'You do not have permission to access this board');
      }
      const attachmentId = board.backgroundImageId;
      if (!attachmentId) {
        return sendErrorResponse(res, 404, 'Board has no background image set');
      }
      const attachment = await ReactiveCache.getAttachment(attachmentId);
      if (!attachment) {
        return sendErrorResponse(res, 404, 'Background attachment not found');
      }
      // BackgroundBleed: only this board's own attachment is its background.
      if (!require('/models/lib/boardBackgroundOwnership').isOwnBoardBackground(board, attachment)) {
        try {
          require('/server/lib/securityLog').record({
            key: 'authz.background', action: 'blocked', source: 'rest:download-background', userId: userId,
            detail: 'A board background pointed at an attachment of another board.',
          });
        } catch (e) { /* logging must never break the guard */ }
        return sendErrorResponse(res, 404, 'Background attachment not found');
      }
      const strategy = fileStoreStrategyFactory.getFileStrategy(attachment, 'original');
      const readStream = strategy.getReadStream();
      if (!readStream) {
        return sendErrorResponse(res, 404, 'File not found in storage');
      }
      if (Number.isFinite(attachment.size) && attachment.size > effectiveApiDownloadMaxBytes) {
        return sendErrorResponse(res, 413, 'Background exceeds API download limit');
      }
      // ?raw=1: the image itself, streamed, as /api/attachment/download does.
      if (req.query && req.query.raw === '1') {
        sendRawFile(res, readStream, attachment, effectiveApiDownloadMaxBytes);
        return;
      }
      const chunks = [];
      let totalBytes = 0;
      let responseSent = false;
      const fail = (statusCode, message) => {
        if (responseSent || res.headersSent) return;
        responseSent = true;
        try { readStream.destroy(); } catch (e) { /* ignore */ }
        sendErrorResponse(res, statusCode, message);
      };
      readStream.on('data', (chunk) => {
        totalBytes += chunk.length || 0;
        if (totalBytes > effectiveApiDownloadMaxBytes) {
          fail(413, 'Background exceeds API download limit');
          return;
        }
        chunks.push(chunk);
      });
      readStream.on('end', () => {
        if (responseSent || res.headersSent) return;
        responseSent = true;
        const fileBuffer = Buffer.concat(chunks);
        sendJsonResponse(res, 200, {
          success: true,
          attachmentId,
          fileName: attachment.name,
          fileSize: attachment.size,
          fileType: attachment.type,
          base64Data: fileBuffer.toString('base64'),
          backgroundImageURL: board.backgroundImageURL || '',
          storageBackend: strategy.getStorageName(),
        });
      });
      readStream.on('error', (error) => {
        console.error('Background download error:', error);
        sendErrorResponse(res, 500, error.message);
      });
    } catch (error) {
      sendErrorResponse(res, 401, error.message);
    }
  });

  // Download attachment endpoint
  WebApp.handlers.use('/api/attachment/download/:attachmentId', async (req, res, next) => {
    if (req.method !== 'GET') {
      return next();
    }

    try {
      const userId = await authenticateApiRequest(req);
      const {
        apiDownloadBlocked,
        effectiveApiDownloadMaxBytes,
      } = await getApiTransferLimits();

      if (apiDownloadBlocked) {
        return sendErrorResponse(res, 403, 'API downloads are disabled by administrator');
      }
      const attachmentId = req.params.attachmentId;

      // Get attachment
      const attachment = await ReactiveCache.getAttachment(attachmentId);
      if (!attachment) {
        return sendErrorResponse(res, 404, 'Attachment not found');
      }

      // Check permissions
      const board = await ReactiveCache.getBoard(attachment.meta.boardId);
      if (!board || !board.hasMember(userId) || !(await mayReadBoardAttachment(board, userId, attachment))) {
        return sendErrorResponse(res, 403, 'You do not have permission to access this attachment');
      }

      // Get file strategy
      const strategy = fileStoreStrategyFactory.getFileStrategy(attachment, 'original');
      const readStream = strategy.getReadStream();

      if (!readStream) {
        return sendErrorResponse(res, 404, 'File not found in storage');
      }

      if (Number.isFinite(attachment.size) && attachment.size > effectiveApiDownloadMaxBytes) {
        return sendErrorResponse(res, 413, 'Attachment exceeds API download limit');
      }

      // ?raw=1: the file itself, streamed from storage as it is read - never
      // held in memory or turned into base64 - after the same checks, and held
      // to the same API download limit as the bytes flow.
      if (req.query && req.query.raw === '1') {
        sendRawFile(res, readStream, attachment, effectiveApiDownloadMaxBytes);
        return;
      }

      // Read file data
      const chunks = [];
      let totalBytes = 0;
      let responseSent = false;

      const fail = (statusCode, message) => {
        if (responseSent || res.headersSent) {
          return;
        }
        responseSent = true;
        try {
          readStream.destroy();
        } catch (destroyError) {
          // Ignore destroy errors.
        }
        sendErrorResponse(res, statusCode, message);
      };

      readStream.on('data', (chunk) => {
        totalBytes += chunk.length || 0;
        if (totalBytes > effectiveApiDownloadMaxBytes) {
          fail(413, 'Attachment exceeds API download limit');
          return;
        }
        chunks.push(chunk);
      });

      readStream.on('end', () => {
        if (responseSent || res.headersSent) {
          return;
        }
        responseSent = true;
        const fileBuffer = Buffer.concat(chunks);
        const base64Data = fileBuffer.toString('base64');

        sendJsonResponse(res, 200, {
          success: true,
          attachmentId: attachmentId,
          fileName: attachment.name,
          fileSize: attachment.size,
          fileType: attachment.type,
          base64Data: base64Data,
          storageBackend: strategy.getStorageName()
        });
      });

      readStream.on('error', (error) => {
        console.error('Download error:', error);
        sendErrorResponse(res, 500, error.message);
      });
    } catch (error) {
      sendErrorResponse(res, 401, error.message);
    }
  });

  // List attachments endpoint
  const handleAttachmentList = async (req, res, next) => {
    if (req.method !== 'GET') {
      return next();
    }

    try {
      const userId = await authenticateApiRequest(req);
      const boardId = req.params.boardId;
      const swimlaneId = req.params.swimlaneId;
      const listId = req.params.listId;
      const cardId = req.params.cardId;

      // Check permissions
      const board = await ReactiveCache.getBoard(boardId);
      if (!board || !board.hasMember(userId)) {
        return sendErrorResponse(res, 403, 'You do not have permission to access this board');
      }

      const scope = await assignedOnlyAttachmentScope(board, userId);
      const location = {};
      if (swimlaneId && swimlaneId !== 'null') location.swimlaneId = swimlaneId;
      if (listId && listId !== 'null') location.listId = listId;
      let query = { 'meta.boardId': boardId };

      if (cardId && cardId !== 'null') {
        const card = await ReactiveCache.getCard(cardId);
        if (!card || card.boardId !== boardId) {
          return sendErrorResponse(res, 404, 'Card not found or does not belong to the specified board');
        }
        if ((location.swimlaneId && card.swimlaneId !== location.swimlaneId) ||
            (location.listId && card.listId !== location.listId)) {
          return sendJsonResponse(res, 200, { success: true, attachments: [], count: 0 });
        }
        query['meta.cardId'] = cardId;
      } else if (location.swimlaneId || location.listId) {
        // Imported card attachments can have just boardId and cardId.
        const cards = await ReactiveCache.getCards({ boardId, ...location }, { fields: { _id: 1 } });
        const withoutCard = { 'meta.cardId': null };
        if (location.swimlaneId) withoutCard['meta.swimlaneId'] = location.swimlaneId;
        if (location.listId) withoutCard['meta.listId'] = location.listId;
        query.$or = [{ 'meta.cardId': { $in: cards.map(card => card._id) } }, withoutCard];
      }

      if (scope) query = { $and: [query, scope] };
      const attachments = await ReactiveCache.getAttachments(liveAttachments(query));

      // The CollectionFS fallback looks up files by card ID alone.
      const attachmentList = attachments.filter(file => file.meta?.boardId === boardId).map(attachment => {
        const strategy = fileStoreStrategyFactory.getFileStrategy(attachment, 'original');
        return {
          attachmentId: attachment._id,
          fileName: attachment.name,
          fileSize: attachment.size,
          fileType: attachment.type,
          storageBackend: strategy.getStorageName(),
          boardId: attachment.meta.boardId,
          swimlaneId: attachment.meta.swimlaneId,
          listId: attachment.meta.listId,
          cardId: attachment.meta.cardId,
          createdAt: attachment.uploadedAt,
          isImage: attachment.isImage
        };
      });

      sendJsonResponse(res, 200, {
        success: true,
        attachments: attachmentList,
        count: attachmentList.length
      });
    } catch (error) {
      sendErrorResponse(res, 401, error.message);
    }
  };

  WebApp.handlers.get('/api/attachment/list/:boardId', handleAttachmentList);
  WebApp.handlers.get('/api/attachment/list/:boardId/:swimlaneId', handleAttachmentList);
  WebApp.handlers.get('/api/attachment/list/:boardId/:swimlaneId/:listId', handleAttachmentList);
  WebApp.handlers.get('/api/attachment/list/:boardId/:swimlaneId/:listId/:cardId', handleAttachmentList);
// Board attachments endpoint (legacy)
WebApp.handlers.use('/api/boards/:boardId/attachments', async (req, res, next) => {
  if (req.method !== 'GET') {
    return next();
  }
  try {
    const userId = await authenticateApiRequest(req);
    const boardId = req.params.boardId;
    const board = await ReactiveCache.getBoard(boardId);
    if (!board || !board.hasMember(userId)) {
      return sendErrorResponse(res, 403, 'You do not have permission to access this board');
    }
    const scope = await assignedOnlyAttachmentScope(board, userId);
    const query = scope ? liveAttachments({ $and: [{ 'meta.boardId': boardId }, scope] }) : liveAttachments({ 'meta.boardId': boardId });
    const attachments = await ReactiveCache.getAttachments(query);
    const attachmentList = attachments.map(attachment => {
      const strategy = fileStoreStrategyFactory.getFileStrategy(attachment, 'original');
      return {
        attachmentId: attachment._id,
        fileName: attachment.name,
        fileSize: attachment.size,
        fileType: attachment.type,
        storageBackend: strategy.getStorageName(),
        boardId: attachment.meta.boardId,
        swimlaneId: attachment.meta.swimlaneId,
        listId: attachment.meta.listId,
        cardId: attachment.meta.cardId,
        createdAt: attachment.uploadedAt,
        isImage: attachment.isImage
      };
    });
    sendJsonResponse(res, 200, { success: true, attachments: attachmentList, count: attachmentList.length });
  } catch (error) {
    sendErrorResponse(res, 401, error.message);
  }
});

  // Copy attachment endpoint
  WebApp.handlers.use('/api/attachment/copy', async (req, res, next) => {
    if (req.method !== 'POST') {
      return next();
    }

    const timeout = setTimeout(() => {
      if (!res.headersSent) {
        sendErrorResponse(res, 408, 'Request timeout');
      }
    }, 30000);

    try {
      const userId = await authenticateApiRequest(req);

      // A copy creates a new attachment, so honour the admin API upload limits.
      const {
        apiUploadBlocked,
        effectiveApiUploadMaxBytes,
      } = await getApiTransferLimits();

      if (apiUploadBlocked) {
        clearTimeout(timeout);
        return sendErrorResponse(res, 403, 'API uploads are disabled by administrator');
      }

      let body = '';
      let bodyComplete = false;

      req.on('data', chunk => {
        body += chunk.toString();
        if (body.length > 10 * 1024 * 1024) { // 10MB limit for metadata
          req.connection.destroy();
          clearTimeout(timeout);
        }
      });

      replayParsedBody(req);
      req.on('end', async () => {
        if (bodyComplete) return;
        bodyComplete = true;
        clearTimeout(timeout);

        try {
          const data = JSON.parse(body);
          const { attachmentId, targetBoardId, targetSwimlaneId, targetListId, targetCardId } = data;

          // Get source attachment
          const sourceAttachment = await ReactiveCache.getAttachment(attachmentId);
          if (!sourceAttachment) {
            return sendErrorResponse(res, 404, 'Source attachment not found');
          }

          // Check source permissions (reading the source needs membership)
          const sourceBoard = await ReactiveCache.getBoard(sourceAttachment.meta.boardId);
          if (!sourceBoard || !sourceBoard.hasMember(userId)) {
            return sendErrorResponse(res, 403, 'You do not have permission to access the source attachment');
          }
          // AssignedBleed copy sibling: an assigned-only member copies only
          // from cards assigned to them (2026-10-02).
          const sourceCard = sourceAttachment.meta.cardId ? await ReactiveCache.getCard(sourceAttachment.meta.cardId) : null;
          if (!require('/models/lib/boardCardScope').mayCopyFromBoard(sourceBoard, userId, sourceCard)) {
            return sendErrorResponse(res, 403, 'You do not have permission to access the source attachment');
          }

          // Check target permissions: writing the copy needs write access.
          const targetBoard = await ReactiveCache.getBoard(targetBoardId);
          if (!targetBoard || !(await userHasBoardWriteAccess(targetBoard, userId))) {
            return sendErrorResponse(res, 403, 'You do not have permission to modify the target card');
          }

          // Verify that the target card belongs to the target board
          const targetCard = await ReactiveCache.getCard(targetCardId);
          if (!targetCard) {
            return sendErrorResponse(res, 404, 'Target card not found');
          }

          if (targetCard.boardId !== targetBoardId) {
            return sendErrorResponse(res, 400, 'Target card does not belong to the specified board');
          }
          // UnassignedAttachBleed: an assigned-only member writes only onto a
          // card assigned to them.
          if (!mayWriteCardAttachment(targetBoard, userId, targetCard, 'attachment-api:copy') ||
              // ListLockAttachBleed: and the target card's list.
              !(await mayWriteInCardList(targetBoard, userId, targetCard, 'attachment-api:copy'))) {
            return sendErrorResponse(res, 403, 'You do not have permission to modify the target card');
          }

          // Verify that the target swimlaneId and listId match the card's actual swimlane and list
          if (targetCard.swimlaneId !== targetSwimlaneId) {
            return sendErrorResponse(res, 400, 'Target swimlane ID does not match the card\'s swimlane');
          }

          if (targetCard.listId !== targetListId) {
            return sendErrorResponse(res, 400, 'Target list ID does not match the card\'s list');
          }

          // Check if target board allows attachments
          if (!targetBoard.allowsAttachments) {
            return sendErrorResponse(res, 403, 'Attachments are not allowed on the target board');
          }

          // #6745: refuse a source over the limit BEFORE reading it, and stop
          // reading as soon as the bytes read pass the limit. The whole file used
          // to be read into memory first and only then compared with the limit,
          // so a copy of a 2 GB file held 2 GB of server memory to refuse it.
          if (Number(sourceAttachment.size) > effectiveApiUploadMaxBytes) {
            return sendErrorResponse(res, 413, 'Attachment exceeds API upload limit');
          }
          // Get source file strategy
          const sourceStrategy = fileStoreStrategyFactory.getFileStrategy(sourceAttachment, 'original');
          const readStream = sourceStrategy.getReadStream();

          if (!readStream) {
            return sendErrorResponse(res, 404, 'Source file not found in storage');
          }

          // Read source file data
          const chunks = [];
          let bytesRead = 0;
          let tooLarge = false;
          readStream.on('data', (chunk) => {
            if (tooLarge) return;
            bytesRead += chunk.length;
            if (bytesRead > effectiveApiUploadMaxBytes) {
              tooLarge = true;
              chunks.length = 0;
              readStream.destroy();
              sendErrorResponse(res, 413, 'Attachment exceeds API upload limit');
              return;
            }
            chunks.push(chunk);
          });

          readStream.on('end', async () => {
            try {
              const fileBuffer = Buffer.concat(chunks);
              if (fileBuffer.length > effectiveApiUploadMaxBytes) {
                return sendErrorResponse(res, 413, 'Attachment exceeds API upload limit');
              }
              // Create new attachment metadata
              const fileId = new ObjectId().toString();
              const meta = {
                boardId: targetBoardId,
                swimlaneId: targetSwimlaneId,
                listId: targetListId,
                cardId: targetCardId,
                fileId: fileId,
                source: 'api-copy',
                copyFrom: attachmentId,
                copyStorage: sourceStrategy.getStorageName()
              };

              // Create new attachment: writeAsync, not the client-only
              // insertAsync; the after-upload hook stores it in copyStorage.
              const uploader = await Attachments.writeAsync(fileBuffer, {
                fileName: sourceAttachment.name, type: sourceAttachment.type, userId, meta,
              }, true);

              if (uploader) {
                sendJsonResponse(res, 200, {
                  success: true,
                  sourceAttachmentId: attachmentId,
                  newAttachmentId: uploader._id,
                  fileName: sourceAttachment.name,
                  fileSize: sourceAttachment.size,
                  message: 'Attachment copied successfully'
                });
              } else {
                sendErrorResponse(res, 500, 'Failed to copy attachment');
              }
            } catch (error) {
              sendErrorResponse(res, 500, error.message);
            }
          });

          readStream.on('error', (error) => {
            sendErrorResponse(res, 500, error.message);
          });
        } catch (error) {
          console.error('API attachment copy error:', error);
          sendErrorResponse(res, 500, error.message);
        }
      });

      req.on('error', (error) => {
        clearTimeout(timeout);
        if (!res.headersSent) {
          console.error('Request error:', error);
          sendErrorResponse(res, 400, 'Request error');
        }
      });
    } catch (error) {
      clearTimeout(timeout);
      sendErrorResponse(res, 401, error.message);
    }
  });

  // Move attachment endpoint
  WebApp.handlers.use('/api/attachment/move', async (req, res, next) => {
    if (req.method !== 'POST') {
      return next();
    }

    const timeout = setTimeout(() => {
      if (!res.headersSent) {
        sendErrorResponse(res, 408, 'Request timeout');
      }
    }, 30000);

    try {
      const userId = await authenticateApiRequest(req);

      let body = '';
      let bodyComplete = false;

      req.on('data', chunk => {
        body += chunk.toString();
        if (body.length > 10 * 1024 * 1024) {
          req.connection.destroy();
          clearTimeout(timeout);
        }
      });

      replayParsedBody(req);
      req.on('end', async () => {
        if (bodyComplete) return;
        bodyComplete = true;
        clearTimeout(timeout);

        try {
          const data = JSON.parse(body);
          const { attachmentId, targetBoardId, targetSwimlaneId, targetListId, targetCardId } = data;

          // Get source attachment
          const sourceAttachment = await ReactiveCache.getAttachment(attachmentId);
          if (!sourceAttachment) {
            return sendErrorResponse(res, 404, 'Source attachment not found');
          }

          // Check source permissions: a move removes the attachment from the
          // source board, so it requires write access there.
          const sourceBoard = await ReactiveCache.getBoard(sourceAttachment.meta.boardId);
          if (!sourceBoard || !(await userHasBoardWriteAccess(sourceBoard, userId)) ||
              // GHSA-r4gm-mjj9-g3x8: only a file the caller may read is moved.
              !(await mayReadBoardAttachment(sourceBoard, userId, sourceAttachment, 'attachment-api:move'))) {
            return sendErrorResponse(res, 403, 'You do not have permission to access the source attachment');
          }
          // ListLockAttachBleed: a move takes the file off its card, which its
          // list may refuse the caller's role.
          const moveSourceCard = sourceAttachment.meta.cardId ? await ReactiveCache.getCard(sourceAttachment.meta.cardId) : null;
          if (!(await mayWriteInCardList(sourceBoard, userId, moveSourceCard, 'attachment-api:move'))) {
            return sendErrorResponse(res, 403, 'You do not have permission to access the source attachment');
          }

          // Check target permissions: a move adds the attachment to the target
          // board, so it requires write access there too.
          const targetBoard = await ReactiveCache.getBoard(targetBoardId);
          if (!targetBoard || !(await userHasBoardWriteAccess(targetBoard, userId))) {
            return sendErrorResponse(res, 403, 'You do not have permission to modify the target card');
          }

          // Verify that the target card belongs to the target board
          const targetCard = await ReactiveCache.getCard(targetCardId);
          if (!targetCard) {
            return sendErrorResponse(res, 404, 'Target card not found');
          }

          if (targetCard.boardId !== targetBoardId) {
            return sendErrorResponse(res, 400, 'Target card does not belong to the specified board');
          }
          // UnassignedAttachBleed: an assigned-only member writes only onto a
          // card assigned to them.
          if (!mayWriteCardAttachment(targetBoard, userId, targetCard, 'attachment-api:move') ||
              // ListLockAttachBleed: and the target card's list.
              !(await mayWriteInCardList(targetBoard, userId, targetCard, 'attachment-api:move'))) {
            return sendErrorResponse(res, 403, 'You do not have permission to modify the target card');
          }

          // Verify that the target swimlaneId and listId match the card's actual swimlane and list
          if (targetCard.swimlaneId !== targetSwimlaneId) {
            return sendErrorResponse(res, 400, 'Target swimlane ID does not match the card\'s swimlane');
          }

          if (targetCard.listId !== targetListId) {
            return sendErrorResponse(res, 400, 'Target list ID does not match the card\'s list');
          }

          // Check if target board allows attachments
          if (!targetBoard.allowsAttachments) {
            return sendErrorResponse(res, 403, 'Attachments are not allowed on the target board');
          }

          // Update attachment metadata
          await Attachments.updateAsync(attachmentId, {
            $set: {
              'meta.boardId': targetBoardId,
              'meta.swimlaneId': targetSwimlaneId,
              'meta.listId': targetListId,
              'meta.cardId': targetCardId,
              'meta.source': 'api-move',
              'meta.movedAt': new Date()
            }
          });

          sendJsonResponse(res, 200, {
            success: true,
            attachmentId: attachmentId,
            fileName: sourceAttachment.name,
            fileSize: sourceAttachment.size,
            sourceBoardId: sourceAttachment.meta.boardId,
            targetBoardId: targetBoardId,
            message: 'Attachment moved successfully'
          });
        } catch (error) {
          console.error('API attachment move error:', error);
          sendErrorResponse(res, 500, error.message);
        }
      });

      req.on('error', (error) => {
        clearTimeout(timeout);
        if (!res.headersSent) {
          console.error('Request error:', error);
          sendErrorResponse(res, 400, 'Request error');
        }
      });
    } catch (error) {
      clearTimeout(timeout);
      sendErrorResponse(res, 401, error.message);
    }
  });

  // Delete attachment endpoint
  WebApp.handlers.use('/api/attachment/delete/:attachmentId', async (req, res, next) => {
    if (req.method !== 'DELETE') {
      return next();
    }

    try {
      const userId = await authenticateApiRequest(req);
      const attachmentId = req.params.attachmentId;

      // Get attachment
      const attachment = await ReactiveCache.getAttachment(attachmentId);
      if (!attachment) {
        return sendErrorResponse(res, 404, 'Attachment not found');
      }

      // Check permissions: deleting requires write access, not just membership.
      const board = await ReactiveCache.getBoard(attachment.meta.boardId);
      if (!board || !(await userHasBoardWriteAccess(board, userId))) {
        return sendErrorResponse(res, 403, 'You do not have permission to delete this attachment');
      }
      // UnassignedAttachBleed: board write access is not the card's. An
      // assigned-only member deletes only from a card assigned to them.
      const card = attachment.meta.cardId ? await ReactiveCache.getCard(attachment.meta.cardId) : null;
      if (!mayWriteCardAttachment(board, userId, card, 'attachment-api:delete') ||
          // ListLockAttachBleed: and the card's list, when it refuses the role.
          !(await mayWriteInCardList(board, userId, card, 'attachment-api:delete'))) {
        return sendErrorResponse(res, 403, 'You do not have permission to delete this attachment');
      }

      // A soft delete (History.md §12.3): the file stays, the card history
      // shows who deleted it and restores it. No API call hard-deletes.
      await softDeleteAttachment({ userId, attachment });

      sendJsonResponse(res, 200, {
        success: true,
        attachmentId: attachmentId,
        fileName: attachment.name,
        message: 'Attachment deleted successfully'
      });
    } catch (error) {
      sendErrorResponse(res, 401, error.message);
    }
  });

  // Get attachment info endpoint
  WebApp.handlers.use('/api/attachment/info/:attachmentId', async (req, res, next) => {
    if (req.method !== 'GET') {
      return next();
    }

    try {
      const userId = await authenticateApiRequest(req);
      const attachmentId = req.params.attachmentId;

      // Get attachment
      const attachment = await ReactiveCache.getAttachment(attachmentId);
      if (!attachment) {
        return sendErrorResponse(res, 404, 'Attachment not found');
      }

      // Check permissions
      const board = await ReactiveCache.getBoard(attachment.meta.boardId);
      if (!board || !board.hasMember(userId) || !(await mayReadBoardAttachment(board, userId, attachment))) {
        return sendErrorResponse(res, 403, 'You do not have permission to access this attachment');
      }

      const strategy = fileStoreStrategyFactory.getFileStrategy(attachment, 'original');

      sendJsonResponse(res, 200, {
        success: true,
        attachmentId: attachment._id,
        fileName: attachment.name,
        fileSize: attachment.size,
        fileType: attachment.type,
        storageBackend: strategy.getStorageName(),
        boardId: attachment.meta.boardId,
        swimlaneId: attachment.meta.swimlaneId,
        listId: attachment.meta.listId,
        cardId: attachment.meta.cardId,
        createdAt: attachment.uploadedAt,
        isImage: attachment.isImage,
        versions: Object.keys(attachment.versions).map(versionName => ({
          versionName: versionName,
          storage: attachment.versions[versionName].storage,
          size: attachment.versions[versionName].size,
          type: attachment.versions[versionName].type
        }))
      });
    } catch (error) {
      sendErrorResponse(res, 401, error.message);
    }
  });

export {
  authenticateApiRequest,
  findOrCreateHeaderLoginUser,
  isTrustedHeaderLoginSource,
};
