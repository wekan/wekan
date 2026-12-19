'use strict';

const assert = require('node:assert/strict');
const Module = require('node:module');

const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === '/server/lib/jiraPostgresSnapshot') {
    return {
      listJiraPostgresProjects: async config => {
        assert.equal(config.timezone, 'Europe/Helsinki');
        return [{ id: 'TEST', name: 'Test Project' }];
      },
      readJiraPostgresProject: async (config, projectKey) => {
        assert.equal(config.timezone, 'Europe/Helsinki');
        if (!/^[A-Za-z][A-Za-z0-9_]{0,99}$/.test(projectKey)) {
          throw new Error('Invalid Jira project key.');
        }
        return { board: { name: projectKey }, issues: [] };
      },
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};

const { jiraPostgresConnectionConfig, list, fetch } =
  require('../server/lib/jiraPostgresApiImport.js');

const config = {
  JIRA_POSTGRESQL_URL: 'postgresql://wekan_reader:example-password@jira-db:5432/jira',
  JIRA_POSTGRESQL_TIMEZONE: 'Europe/Helsinki',
};

assert.deepEqual(jiraPostgresConnectionConfig(config), {
  connectionString: config.JIRA_POSTGRESQL_URL,
  timezone: 'Europe/Helsinki',
  ssl: false,
});
assert.equal(jiraPostgresConnectionConfig({ ...config, JIRA_POSTGRESQL_SSL: 'true' }).ssl, true);
for (const env of [
  {},
  { ...config, JIRA_POSTGRESQL_TIMEZONE: 'UTC\nSET ROLE superuser' },
  { ...config, JIRA_POSTGRESQL_SSL: 'yes' },
  { ...config, JIRA_POSTGRESQL_URL: 'https://example.test' },
  { ...config, JIRA_POSTGRESQL_URL: 'postgresql://@jira-db:5432/jira' },
]) {
  assert.throws(() => jiraPostgresConnectionConfig(env), /Configure|must/);
}

const previous = {
  url: process.env.JIRA_POSTGRESQL_URL,
  timezone: process.env.JIRA_POSTGRESQL_TIMEZONE,
  ssl: process.env.JIRA_POSTGRESQL_SSL,
};
delete process.env.JIRA_POSTGRESQL_URL;
delete process.env.JIRA_POSTGRESQL_TIMEZONE;
delete process.env.JIRA_POSTGRESQL_SSL;

async function main() {
  await assert.rejects(list(), /Configure JIRA_POSTGRESQL_URL/);
  Object.assign(process.env, config);
  assert.deepEqual(await list(), [{ id: 'TEST', name: 'Test Project' }]);
  await assert.rejects(fetch({}, "ABC' OR true --"), /Invalid Jira project key/);
  assert.deepEqual(await fetch({}, 'TEST'), { board: { name: 'TEST' }, issues: [] });
  console.log('Jira PostgreSQL API import tests passed');
}

main().finally(() => {
  Module._load = originalLoad;
  for (const [key, value] of Object.entries({
    JIRA_POSTGRESQL_URL: previous.url,
    JIRA_POSTGRESQL_TIMEZONE: previous.timezone,
    JIRA_POSTGRESQL_SSL: previous.ssl,
  })) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
