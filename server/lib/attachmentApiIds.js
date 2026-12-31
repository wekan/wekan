'use strict';

const { liveAttachments } = require('../../models/lib/attachmentSoftDelete');

// Both transports accept structured input. Never pass a request object to
// a lookup that accepts either a document ID or a database selector.
function validAttachmentIds(ids, source, userId, req) {
  if (ids.every(id => typeof id === 'string' && id.trim())) return true;
  // Missing fields can be ordinary client errors. Record structured IDs only.
  if (ids.some(id => id !== null && typeof id === 'object')) {
    try {
      require('/server/lib/securityLog').record({
        key: 'authz.attachment-selector', action: 'blocked', source, userId, req,
        detail: 'Structured value supplied as an attachment API identifier',
      });
    } catch (e) { /* logging must never break the guard */ }
  }
  return false;
}

// A second move or deletion during authorization invalidates the first
// request. Match the authorized file and its original location atomically.
function attachmentMoveSelector({ _id, meta }) {
  return liveAttachments({
    _id,
    'meta.boardId': meta.boardId,
    'meta.cardId': meta.cardId ?? null,
    'meta.listId': meta.listId ?? null,
    'meta.swimlaneId': meta.swimlaneId ?? null,
  });
}

module.exports = { validAttachmentIds, attachmentMoveSelector };
