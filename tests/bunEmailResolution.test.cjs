'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, 'releases/bun', name), 'utf8');

test('Bun JIT and AOT resolve Meteor email imports through the Nodemailer export map', () => {
  const patch = read('meteor-3.6.patch').replace(/^\+/gm, '');
  const resolver = patch.slice(patch.indexOf('  function resolveInDirs('), patch.indexOf('\n  }', patch.indexOf('  function resolveInDirs(')) + 4);
  const resolve = Function('createRequire', 'path', resolver + '\nreturn resolveInDirs;')(createRequire, path);
  const aot = read('aot-entry.mjs').match(/function resolveRequest[\s\S]*?\n\}/)[0];
  const files = [];
  const add = Function('createRequire', 'path', 'server', 'addFile', aot + '\nreturn resolveRequest;')(
    createRequire, path, root, file => files.push(file));
  for (const name of ['mail-composer', 'well-known']) {
    const file = 'nodemailer/dist/cjs/' + name + '/index.js';
    const target = require.resolve('nodemailer/lib/' + name);
    assert.equal(resolve(file, [root]), target);
    assert.equal(typeof require(target), 'function');
    assert.equal(add('.', file), true);
    assert.equal(files.at(-1), target);
  }
  assert.ok(!resolve('nodemailer/dist/cjs/unknown/index.js', [root]));
});
