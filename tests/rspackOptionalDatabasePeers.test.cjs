'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { rspack } = require('@rspack/core');
const config = require('../rspack.config.js');
const root = path.resolve(__dirname, '..');

test('only missing optional peers in the database drivers are quiet on the server', () => {
  const warning = (file, name) => ({
    module: { resource: path.join(root, 'node_modules', file) },
    message: `Module not found: Can't resolve '${name}'`,
  });
  const mongo = 'mongodb/lib/deps.js';
  const pg = 'pg/lib/native/client.js';
  for (const isRun of [true, false]) {
    const { ignoreWarnings } = config({ isServer: true, isRun });
    const ignored = w => ignoreWarnings.some(filter => filter(w));
    assert.ok(ignored(warning(mongo, '@mongodb-js/zstd')));
    assert.ok(ignored(warning(pg, 'pg-native')));
    assert.ok(!ignored(warning(mongo, 'bson')));
    assert.ok(!ignored(warning(pg, '@mongodb-js/zstd')));
    assert.ok(!ignored(warning('other/lib/deps.js', '@mongodb-js/zstd')));
    assert.ok(!ignored({ ...warning(mongo, 'snappy'), message: 'Unexpected compilation warning' }));
    assert.ok(!ignored({ message: "Module not found: Can't resolve 'snappy'" }));
    assert.equal(config({ isClient: true, isRun }).ignoreWarnings, undefined);
  }
});

test('Rspack builds both drivers and still warns on an unrelated missing dependency', async () => {
  const tmp = path.join(root, '.tools/tmp');
  fs.mkdirSync(tmp, { recursive: true });
  const dir = fs.mkdtempSync(path.join(tmp, 'rspack-db-'));
  const { externals, resolve, ignoreWarnings } = config({ isServer: true, isRun: true });
  let compiler;
  try {
    const entry = path.join(dir, 'entry.js');
    fs.writeFileSync(entry, `require('mongodb'); require('pg');
      try { require('wekan-fixture-missing-package'); } catch {}`);
    compiler = rspack({
      context: root, mode: 'development', target: 'node', entry, output: { path: dir },
      externals, resolve, ignoreWarnings,
    });
    const stats = await new Promise((resolveBuild, reject) => {
      compiler.run((err, result) => err ? reject(err) : resolveBuild(result));
    });
    const result = stats.toJson({ all: false, warnings: true, errors: true });
    assert.deepEqual(result.errors, []);
    assert.deepEqual(result.warnings.map(w => w.message.match(/Can't resolve '([^']+)'/)?.[1] || w.message),
      ['wekan-fixture-missing-package']);
  } finally {
    if (compiler) await new Promise(done => compiler.close(done));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
