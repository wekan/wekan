'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

test('each adapter stays reachable from exactly one product, regardless of registry order', async () => {
  const { importMethods, importProductKey, radicaleTypes } = await import('../models/lib/importMethods.js');
  const { IMPORT_SOURCES, isApiImport } = await import('../models/lib/importSources.js');
  const { toolGroupOf } = require('../models/lib/toolGroups.js');
  const keys = new Set(IMPORT_SOURCES.map(s => s.key));
  for (const type of radicaleTypes) {
    assert.ok(keys.has(type.key));
    assert.equal(importProductKey(type.key), importProductKey('sandstormradicale'));
    assert.equal(toolGroupOf(type.key), 'sandstorm');
    assert.equal(importMethods(type.key), null);
  }
  for (const key of keys) {
    const product = importProductKey(key);
    assert.ok(keys.has(product), key);
    assert.equal(toolGroupOf(key), toolGroupOf(product), key);
    assert.equal(importProductKey(product), product);
    if (product === 'jira' || radicaleTypes.some(type => type.key === key)) continue;
    const methods = importMethods(key);
    if (isApiImport(key)) assert.equal(methods.api, key);
    if (key !== product) {
      assert.deepEqual(methods, importMethods(product));
      assert.equal(methods.api, key);
      if (isApiImport(key)) assert.deepEqual(methods.formats.map(f => f.key), [product, key]);
    }
  }
  for (const product of ['monday', 'teamwork', 'businessmap', 'focalboard', 'planner', 'mslists', 'notion',
    'plane', 'redmine', 'todoist', 'azuredevops', 'linear', 'meistertask', 'clickup', 'fizzy',
    'quire', 'ticktick', 'vikunja', 'wrike']) {
    assert.equal(importProductKey(product + 'api'), product);
  }
  assert.equal(importProductKey('tasksorgcaldav'), 'tasksorg');
  assert.equal(importMethods('tasksorg').apiLabel, 'CalDAV');
  assert.equal(importProductKey('wordpressjson'), 'wordpress');
  assert.equal(importMethods('wordpress').apiLabel, 'REST API (.json)');
  assert.equal(importProductKey('youtrackapi'), 'youtrackapi');
  for (const product of ['github', 'trello', 'asana', 'openproject', 'kanboard', 'teams']) {
    assert.equal(importMethods(product).api, product);
  }
  for (const product of ['csv', 'excel', 'gitlab', 'markdown', 'sandstormwordpress']) {
    assert.equal(importMethods(product), null);
  }
});
