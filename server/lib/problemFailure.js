'use strict';

const codes = new Set(['file-audit-failed', 'archive-changed', 'archive-referenced', 'original-missing', 'corrupt-backup',
  'ordinary-board-too-large', 'attachment-unavailable', 'wrong-board', 'not-authorized', 'already-running',
  'export-disabled', 'import-disabled', 'lost-claim', 'restore-conflict', 'ENOENT', 'EACCES', 'EPERM',
  'ETIMEDOUT', 'ECONNRESET', 'ECONNREFUSED', 'EIO', 'EMFILE', 'EROFS', 'ENOMEM', 'SQLITE_BUSY',
  'CHANGED', 'OUTSIDE_ROOT', 'UNSUPPORTED_STORAGE', 'STORAGE_NOT_CONFIGURED', 'NO_READ_STREAM',
  'STREAM_CLOSED', 'READ_TIMEOUT', 'ELOOP', 'ENOTDIR', 'EISDIR', 'ENFILE', 'ESTALE', 'ACCESS_DENIED',
  'database-timeout', 'database-access-denied', 'database-unavailable', 'database-network',
  'ERR_SQLITE_ERROR', 'ERR_STREAM_PREMATURE_CLOSE', 'ERR_BUFFER_TOO_LARGE', 'ERR_STRING_TOO_LONG', 'ERR_UNKNOWN_BUILTIN_MODULE']);

// Error strings often contain documents, filenames or full connection URLs.
// Inspect them locally but only return a known classification to the reports.
function failureReason(error) {
  for (let e = error, depth = 0; e && depth < 5; e = e.cause, depth++) {
    if (['ENOSPC', 'EDQUOT', 'SQLITE_FULL', 'OutOfDiskSpace'].includes(e.code) ||
        e.codeName === 'OutOfDiskSpace' || e.errcode === 13 ||
        /no space left on device|disk (?:quota exceeded|is full)|out of disk space|not enough disk space|database or disk is full/i.test(e.message)) {
      return e.code === 'EDQUOT' ? 'EDQUOT' : 'ENOSPC';
    }
    if ([400, 401, 403, 404, 409, 429, 500, 503].includes(e.error)) return 'Meteor-' + e.error;
    if (e.code === 11000) return 'duplicate-id';
    if (e.code === 13 || e.code === 18) return 'database-access-denied';
    if (e.code === 50) return 'database-timeout';
    for (const code of [e.code, e.error, e.message]) if (codes.has(code)) return code;
    if (e.name === 'MongoServerSelectionError') return 'database-unavailable';
    if (e.name === 'MongoNetworkError') return 'database-network';
    if (e.name === 'MongoServerError' && Number.isInteger(e.code)) return 'MongoDB-' + e.code;
  }
  return 'unknown-error';
}
module.exports = { failureReason };
