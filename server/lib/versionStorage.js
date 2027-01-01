const fs = require('fs');
const path = require('path');
const { computeStoragePaths } = require('../../models/lib/attachmentStoragePath');

// Do not infer the live database from old files left by a migration. The
// launcher knows whether it started SQLite and which directory it passed.
function versionStorage(env, databaseName, isFile = file => fs.statSync(file, { throwIfNoEntry: false })?.isFile()) {
  const paths = computeStoragePaths(env.WRITABLE_PATH);
  const storage = {
    writablePath: path.resolve(paths.writablePath),
    attachments: path.resolve(paths.attachments),
    avatars: path.resolve(paths.avatars),
  };
  const dir = env.WEKAN_LOCAL_SQLITE_DIR || env.WEKAN_FERRETDB_SQLITE_DIR ||
    env.FERRETDB_SQLITE_DIR || env.WEKAN_SQLITE_DIR;
  if (dir && typeof databaseName === 'string' && /^[a-zA-Z0-9_-]+$/.test(databaseName)) {
    const file = path.resolve(dir, databaseName + '.sqlite');
    try {
      if (isFile(file)) storage.sqlite = file;
    } catch { /* The database may be in another container. */ }
  }
  return storage;
}

module.exports = { versionStorage };
