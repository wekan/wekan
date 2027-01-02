'use strict';

// Is WRITABLE_PATH already the files root, or does WeKan append "files"?
//
// - Docker and dev (WRITABLE_PATH=/data or ..): WeKan appends /files, so
//   attachments are at /data/files/attachments.
// - Snap (WRITABLE_PATH=$SNAP_COMMON/files): already the files root.
// Portable releases default to files and reuse legacy wekan-files.
function isFilesRoot(base) {
  return /(?:^|[\\/])(?:wekan-)?files[\\/]*$/.test(String(base || ''));
}

module.exports = { isFilesRoot };
