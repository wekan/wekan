const JIRA_VOTES_FIELD = 'Jira votes';

const JIRA_WATCH_COUNT_FIELD = 'Jira watcher count';
const JIRA_AGGREGATE_TIME_FIELDS = {
  jiraAggregateOriginalEstimate: { name: 'Jira aggregate original estimate (seconds)', sourceField: 'aggregatetimeoriginalestimate' },
  jiraAggregateRemainingEstimate: { name: 'Jira aggregate remaining estimate (seconds)', sourceField: 'aggregatetimeestimate' },
  jiraAggregateTimeSpent: { name: 'Jira aggregate time spent (seconds)', sourceField: 'aggregatetimespent' },
};

const JIRA_COUNT_FIELDS = {
  jiraVotes: { name: JIRA_VOTES_FIELD, read: fields => fields.votes?.votes },
  jiraWatchCount: { name: JIRA_WATCH_COUNT_FIELD, read: fields => (fields.watches ?? fields.watcher)?.watchCount },
  ...Object.fromEntries(Object.entries(JIRA_AGGREGATE_TIME_FIELDS)
    .map(([field, { name, sourceField }]) => [field, { name, read: fields => fields[sourceField] }])),
};

function validJiraCount(value) {
  return Number.isSafeInteger(value) && value >= 0 && value <= 1e12;
}

module.exports = { JIRA_VOTES_FIELD, JIRA_WATCH_COUNT_FIELD, JIRA_COUNT_FIELDS, JIRA_AGGREGATE_TIME_FIELDS, validJiraCount };
