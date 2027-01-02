'use strict';

const fs = require('fs');
const path = require('path');
const { filesRootFrom } = require('../../models/lib/backupPaths');

function dataRoot(env = process.env) {
  if (!env.WRITABLE_PATH) throw new Error('WRITABLE_PATH is required');
  return filesRootFrom(path.resolve(env.WRITABLE_PATH));
}

// Check each existing component before creating children. The configured
// volume itself can be a mount or a link chosen by the operator.
function dataPath(relative, env = process.env) {
  const root = dataRoot(env);
  const target = path.resolve(root, relative);
  const rel = path.relative(root, target);
  if (!rel || rel.split(path.sep)[0] === '..' || path.isAbsolute(rel)) {
    throw new Error('Expected a subdirectory of ' + root);
  }
  let current = root;
  for (const part of rel.split(path.sep)) {
    current = path.join(current, part);
    if (fs.lstatSync(current, { throwIfNoEntry: false })?.isSymbolicLink()) {
      throw new Error('Refusing linked data path ' + current);
    }
  }
  return target;
}

function configureTemp(env = process.env) {
  const dir = dataPath('tmp', env);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  fs.accessSync(dir, fs.constants.W_OK);
  env.TEMP = env.TMP = env.TMPDIR = dir;
}

module.exports = { dataRoot, dataPath, configureTemp };
