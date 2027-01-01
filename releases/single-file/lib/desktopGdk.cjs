'use strict';

const fs = require('node:fs');
const path = require('node:path');

// Recovery builds may embed a 14.29 ZIP. After extraction a real symlink
// is safe to use since no ZIP writer can turn it into another copy of GDK.
module.exports = function linkDesktopGdk(dir) {
  const libs = path.join(dir, 'desktop-libs');
  const name = 'libgdk-x11-2.0.so';
  const alias = path.join(libs, name);
  if (!fs.existsSync(libs) || fs.existsSync(alias)) return;
  const version = fs.readdirSync(libs).find(file => file.startsWith(name + '.'));
  if (!version) return;
  fs.symlinkSync(version, alias);
};
