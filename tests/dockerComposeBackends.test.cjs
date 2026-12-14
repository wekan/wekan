'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const compose = read('docker-compose.yml');

const profiles = {
  postgres: 'postgresql', mysql: 'mysql', mariadb: 'mariadb', hana: 'sap-hana',
  percona: 'percona', yugabytedb: 'yugabytedb', tidb: 'tidb', dolt: 'dolt',
  firebird: 'firebird', oracle: 'oracle', sqlserver: 'sqlserver',
  'postgres-documentdb': 'ferretdb2', ferretdb2: 'ferretdb2',
  wekandb: 'mongodb, multitenancy',
  'wekan-tenant1': 'multitenancy', 'wekan-tenant2': 'multitenancy',
};

test('one Compose file defines optional profiles and defaults to the full binary on SQLite', () => {
  assert.deepEqual(fs.readdirSync(root).filter(name => /^docker-compose.*\.yml$/.test(name)), ['docker-compose.yml']);
  assert.match(compose, /FERRETDB_BINARY: \$\{FERRETDB_BINARY:-ferretdb\}/);
  assert.match(compose, /FERRETDB_HANDLER: \$\{FERRETDB_HANDLER:-sqlite\}/);
  assert.match(compose, /WEKAN_MONGO_URL:-mongodb:\/\/ferretdb:27017\/wekan\?directConnection=true/);
  for (const [service, profile] of Object.entries(profiles)) {
    assert.ok(compose.includes(`  ${service}:\n    profiles: [${profile}]`), service);
  }
  assert.match(compose, /wekan_tenant1\?replicaSet=rs0/);
  assert.match(compose, /wekan_tenant2\?replicaSet=rs0/);
});

test('both Docker menus select presets from the same helper', () => {
  for (const file of ['build.sh', 'build.bat']) {
    assert.match(read(file), /bash releases\/docker-compose-backend.sh/);
  }
  const presets = read('releases/docker-compose-backend.sh');
  for (const profile of new Set(Object.values(profiles).flatMap(value => value.split(', ')))) {
    assert.match(presets, new RegExp(`\\b${profile}\\b`));
  }
  assert.match(presets, /-f docker-compose\.yml/);
});

test('the version examples include every tested version of Firebird and the new servers', () => {
  for (const image of [
    'firebirdsql/firebird:3', 'firebirdsql/firebird:4', 'firebirdsql/firebird:5',
    'percona/percona-server:8.0', 'percona/percona-server:8.4',
    'yugabytedb/yugabyte:2025.2.6.0-b111', 'yugabytedb/yugabyte:2026.1.3.2-b1',
    'mcr.microsoft.com/mssql/server:2019-latest', 'mcr.microsoft.com/mssql/server:2025-latest',
  ]) assert.ok(compose.includes(image), image);
});

test('Cosmos DB example connects directly over TLS with polling', () => {
  const block = compose.match(/^# Azure Cosmos DB for MongoDB \(RU\)[^\n]*\n([\s\S]*?)^# Multitenancy option/m);
  assert.ok(block, 'commented Cosmos DB example');
  const env = new Map(Array.from(block[1].matchAll(/^#   ([A-Z_]+)=(.*)$/gm),
    ([, key, value]) => [key, value.replace(/^'(.*)'$/, '$1')]));

  assert.equal(env.get('FERRETDB_REPLICAS'), '0');
  assert.equal(env.get('WEKAN_MONGO_OPLOG_URL'), '');
  assert.equal(env.get('WEKAN_REACTIVITY'), 'polling');
  const uri = new URL(env.get('WEKAN_MONGO_URL'));
  assert.equal(uri.protocol, 'mongodb:');
  assert.equal(uri.hostname.toLowerCase(), 'account.mongo.cosmos.azure.com');
  assert.equal(uri.port, '10255');
  assert.equal(uri.pathname, '/wekan');
  assert.equal(uri.searchParams.get('tls'), 'true');
  assert.equal(uri.searchParams.get('retryWrites'), 'false');
  assert.equal(uri.searchParams.get('appName'), '@ACCOUNT@');
});
