const JIRA_VOTES_FIELD = 'Jira votes';

const JIRA_WATCH_COUNT_FIELD = 'Jira watcher count';
const JIRA_COMPUTED_TIME_FIELDS = {
  jiraAggregateOriginalEstimate: { name: 'Jira aggregate original estimate (seconds)', sourceField: 'aggregatetimeoriginalestimate' },
  jiraAggregateRemainingEstimate: { name: 'Jira aggregate remaining estimate (seconds)', sourceField: 'aggregatetimeestimate' },
  jiraAggregateTimeSpent: { name: 'Jira aggregate time spent (seconds)', sourceField: 'aggregatetimespent' },
  jiraProgressElapsed: { name: 'Jira progress elapsed (seconds)', sourceField: 'progress', sourcePart: 'progress' },
  jiraProgressTotal: { name: 'Jira progress total (seconds)', sourceField: 'progress', sourcePart: 'total' },
  jiraProgressPercent: { name: 'Jira progress (%)', sourceField: 'progress', sourcePart: 'percent', max: 100 },
  jiraAggregateProgressElapsed: { name: 'Jira aggregate progress elapsed (seconds)', sourceField: 'aggregateprogress', sourcePart: 'progress' },
  jiraAggregateProgressTotal: { name: 'Jira aggregate progress total (seconds)', sourceField: 'aggregateprogress', sourcePart: 'total' },
  jiraAggregateProgressPercent: { name: 'Jira aggregate progress (%)', sourceField: 'aggregateprogress', sourcePart: 'percent', max: 100 },
};

function readJiraComputedTime(fields, { sourceField, sourcePart }) {
  const value = fields[sourceField];
  return sourcePart && value != null ? value[sourcePart] : value;
}

const JIRA_COUNT_FIELDS = {
  jiraVotes: { name: JIRA_VOTES_FIELD, read: fields => fields.votes?.votes },
  jiraWatchCount: { name: JIRA_WATCH_COUNT_FIELD, read: fields => (fields.watches ?? fields.watcher)?.watchCount },
  ...Object.fromEntries(Object.entries(JIRA_COMPUTED_TIME_FIELDS)
    .map(([field, spec]) => [field, { name: spec.name, read: fields => readJiraComputedTime(fields, spec) }])),
};

function validJiraCount(value, max = 1e12) {
  return Number.isSafeInteger(value) && value >= 0 && value <= max;
}

module.exports = { JIRA_VOTES_FIELD, JIRA_WATCH_COUNT_FIELD, JIRA_COUNT_FIELDS, JIRA_COMPUTED_TIME_FIELDS, readJiraComputedTime, validJiraCount };
