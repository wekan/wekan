'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { minVersion, gte } = require('semver');
const migration = require('../releases/package.json');
const application = require('../package-lock.json');

test('standalone migration installs a MongoDB driver with the SRV validation patch', () => {
  const minimum = minVersion(migration.dependencies.mongodb);
  // GHSA-qmhq-mh7j-xr7c affects versions before 7.8.0.
  assert.ok(minimum && gte(minimum, '7.8.0'), String(minimum));
  assert.ok(gte(application.packages['node_modules/mongodb'].version, '7.8.0'));
});
