'use strict';

// Where a single-file WeKan keeps everything that is not inside itself.
//
// Keep existing portable installations on their original data directory.
// An explicit WRITABLE_PATH still wins, as on every other platform.

const fs = require('node:fs');
const path = require('node:path');
const { isFilesRoot } = require('../../../models/lib/filesRoot.js');

const SUBDIRS = ['attachments', 'avatars', 'db', 'bin', 'backup', 'logs', 'run', 'versions'];

/**
 * @param {object} opts
 * @param {string} opts.exePath the single-file executable (process.execPath)
 * @param {object} [opts.env] process.env, or a fake one
 * @param {object} [opts.pathImpl] path or path.win32/path.posix, for tests
 */
function layout({ exePath, env = {}, pathImpl = path }) {
  const exeDir = pathImpl.dirname(pathImpl.resolve(exePath));
  const legacy = pathImpl.join(exeDir, 'wekan-files');
  const writable = env.WRITABLE_PATH
    ? pathImpl.resolve(exeDir, env.WRITABLE_PATH)
    : fs.existsSync(legacy) ? legacy : pathImpl.join(exeDir, 'files');
  // Same rule as WeKan itself and start-wekan.sh: a WRITABLE_PATH that is not
  // already a files root gets /files appended.
  const files = isFilesRoot(writable) ? writable : pathImpl.join(writable, 'files');
  const dirs = {};
  for (const name of SUBDIRS) dirs[name] = pathImpl.join(files, name);
  return {
    exePath: pathImpl.resolve(exePath),
    exeDir,
    writable,
    files,
    ...dirs,
    envFile: pathImpl.join(files, 'wekan.env'),
    pidFile: pathImpl.join(files, 'run', 'wekan.pid'),
    logFile: pathImpl.join(files, 'logs', 'wekan.log'),
  };
}

module.exports = { SUBDIRS, layout };
