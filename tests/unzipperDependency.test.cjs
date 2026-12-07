'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const excel = require('../npm-packages/exceljs/package.json');
const root = require('../package.json');
const excelLock = require('../npm-packages/exceljs/package-lock.json');
const rootLock = require('../package-lock.json');

test('both installations of vendored ExcelJS request the same patched unzipper range', () => {
  const range = root.dependencies.unzipper;
  assert.match(range, /^\^0\.12\.(?:[5-9]|[1-9]\d+)$/);
  assert.equal(excel.dependencies.unzipper, range);
  assert.equal(excelLock.packages[''].dependencies.unzipper, range);
  assert.equal(rootLock.packages['npm-packages/exceljs'].dependencies.unzipper, range);
});

test('neither lockfile resolves an affected unzipper version', () => {
  for (const lock of [rootLock, excelLock]) {
    assert.ok(lock.packages['node_modules/unzipper']);
    for (const [location, pkg] of Object.entries(lock.packages)) {
      if (location.endsWith('node_modules/unzipper')) {
        const [major, minor, patch] = pkg.version.split('.').map(Number);
        assert.ok(major > 0 || minor > 12 || (minor === 12 && patch >= 4),
          `${location} resolves vulnerable unzipper ${pkg.version}`);
      }
    }
  }
});
