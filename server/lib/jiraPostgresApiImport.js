'use strict';

function jiraPostgresConnectionConfig(env = process.env) {
  const connectionString = typeof env.JIRA_POSTGRESQL_URL === 'string'
    ? env.JIRA_POSTGRESQL_URL.trim() : '';
  const timezone = typeof env.JIRA_POSTGRESQL_TIMEZONE === 'string'
    ? env.JIRA_POSTGRESQL_TIMEZONE.trim() : '';
  const sslSetting = env.JIRA_POSTGRESQL_SSL;
  if (!connectionString || !timezone || timezone.length > 128 ||
      /[\x00-\x1f\x7f]/.test(timezone) ||
      (sslSetting !== undefined && !['true', 'false'].includes(sslSetting))) {
    throw new Error('Configure JIRA_POSTGRESQL_URL, JIRA_POSTGRESQL_TIMEZONE, and optional JIRA_POSTGRESQL_SSL.');
  }
  let url;
  try {
    url = new URL(connectionString);
  } catch {
    throw new Error('JIRA_POSTGRESQL_URL must be a PostgreSQL connection URL.');
  }
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname ||
      url.username === '' || url.password === '' || url.hash) {
    throw new Error('JIRA_POSTGRESQL_URL must include a PostgreSQL host and credentials.');
  }
  return { connectionString, timezone, ssl: sslSetting === 'true' };
}

async function list() {
  const config = jiraPostgresConnectionConfig();
  const { listJiraPostgresProjects } = require('/server/lib/jiraPostgresSnapshot');
  return listJiraPostgresProjects(config);
}

async function fetch(_credentials, projectKey) {
  const config = jiraPostgresConnectionConfig();
  const { readJiraPostgresProject } = require('/server/lib/jiraPostgresSnapshot');
  return readJiraPostgresProject(config, projectKey);
}

module.exports = { jiraPostgresConnectionConfig, list, fetch };
