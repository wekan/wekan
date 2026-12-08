'use strict';

const JIRA_ENVIRONMENT_FIELD = 'Jira environment';
const MAX_JIRA_ENVIRONMENT_LENGTH = 10000;
const validJiraEnvironment = value => typeof value === 'string' && value.length <= MAX_JIRA_ENVIRONMENT_LENGTH;

module.exports = { JIRA_ENVIRONMENT_FIELD, MAX_JIRA_ENVIRONMENT_LENGTH, validJiraEnvironment };
