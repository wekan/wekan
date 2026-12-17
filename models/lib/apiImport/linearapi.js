import { distinctTaskListTitles } from '../taskListTitles.js';
const API = 'https://api.linear.app/graphql';
const MAX_PAGES = 200;
const PAGE_INFO = 'pageInfo { hasNextPage endCursor }';
const TEAMS = `query Teams($after: String) {
  teams(first: 50, after: $after) { nodes { id name key } ${PAGE_INFO} }
}`;
const isLinearId = value => typeof value === 'string' && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(value);
const TEAM_STATES = `query TeamStates($teamId: String!, $after: String) {
  team(id: $teamId) {
    id name
    states(first: 50, after: $after) { nodes { id name } ${PAGE_INFO} }
  }
}`;
const issuesQuery = (includeEmail, scoped) => `query TeamIssues($teamId: String!, $after: String${scoped ? ', $stateId: ID!' : ''}) {
  team(id: $teamId) {
    id name
    issues(first: 50, after: $after${scoped ? ', filter: { state: { id: { eq: $stateId } } }' : ''}) {
      nodes {
        id identifier title description createdAt startedAt completedAt canceledAt dueDate
        estimate priorityLabel project { name }
        cycle { id name number description startsAt endsAt completedAt isActive isPast }
        projectMilestone { id name description status targetDate }
        state { id name } assignee { name${includeEmail ? ' email' : ''} } creator { name } parent { id }
        labels(first: 50) { nodes { name } ${PAGE_INFO} }
      }
      ${PAGE_INFO}
    }
  }
}`;

const COMMENTS = `query IssueComments($issueId: String!, $after: String) {
  issue(id: $issueId) {
    id
    comments(first: 50, after: $after) {
      nodes { id body createdAt parentId user { name } }
      ${PAGE_INFO}
    }
  }
}`;

const ATTACHMENTS = `query IssueAttachments($issueId: String!, $after: String) {
  issue(id: $issueId) {
    id
    attachments(first: 50, after: $after) { nodes { id title url } ${PAGE_INFO} }
  }
}`;

const relationQuery = field => `query IssueRelations($issueId: String!, $after: String) {
  issue(id: $issueId) {
    id
    ${field}(first: 50, after: $after) {
      nodes { id type issue { id } relatedIssue { id } }
      ${PAGE_INFO}
    }
  }
}`;
const ISSUE_DETAILS = [
  ['comments', COMMENTS, 'comments'],
  ['attachments', ATTACHMENTS, 'attachments'],
  ['relations', relationQuery('relations'), 'dependencies'],
  ['inverseRelations', relationQuery('inverseRelations'), 'dependencies'],
];

async function requestPages({ token }, request, query, variables, select) {
  const results = [];
  const ids = new Set();
  const cursors = new Set();
  let after = null;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const response = await request(API, {
      method: 'POST', headers: { Authorization: token }, body: { query, variables: { ...variables, after } },
    });
    if (!response?.data || response.errors?.length) throw new Error('Linear returned an unsuccessful GraphQL response');
    const result = select(response.data);
    if (!Array.isArray(result?.nodes) || typeof result.pageInfo?.hasNextPage !== 'boolean') {
      throw new Error('Invalid Linear page');
    }
    for (const row of result.nodes) {
      if (typeof row?.id !== 'string' || !row.id || ids.has(row.id)) throw new Error('Invalid or repeated Linear record ID');
      ids.add(row.id);
      results.push(row);
    }
    if (!result.pageInfo.hasNextPage) return results;
    after = result.pageInfo.endCursor;
    if (typeof after !== 'string' || !after || after.length > 4096 || cursors.has(after)) {
      throw new Error('Linear pagination did not finish');
    }
    cursors.add(after);
  }
  throw new Error('Linear pagination limit exceeded');
}

export async function list(credentials, request) {
  const teams = await requestPages(credentials, request, TEAMS, {}, data => data.teams);
  return teams.map(team => ({ id: team.id, name: team.key ? `${team.name} (${team.key})` : team.name }));
}

async function readIssueDetails(credentials, request, issues, fields) {
  const concurrency = 6;
  for (let offset = 0; offset < issues.length; offset += concurrency) {
    await Promise.all(issues.slice(offset, offset + concurrency).map(async issue => {
      for (const [key, query] of fields) {
        issue[key] = await requestPages(credentials, request, query, { issueId: issue.id }, data => {
          if (data.issue?.id !== issue.id) throw new Error('Linear did not return the selected issue');
          return data.issue[key];
        });
      }
    }));
  }
}

function confirmTeam(team, id) {
  if (team?.id !== id || typeof team.name !== 'string') throw new Error('Linear did not return the selected team');
  return team;
}

export async function listSyncLinearStates(credentials, id, request) {
  if (!isLinearId(id)) throw new Error('Invalid Linear team ID');
  const states = await requestPages(credentials, request, TEAM_STATES, { teamId: id }, data =>
    confirmTeam(data.team, id).states);
  if (states.some(state => !isLinearId(state.id) || typeof state.name !== 'string' || !state.name.trim())) {
    throw new Error('Linear returned an invalid workflow state');
  }
  const titles = distinctTaskListTitles(new Map(states.map(state => [state.id, state.name.trim()])));
  return [...titles].map(([key, name]) => ({ id: id + '/' + key, name }));
}

export async function fetch(credentials, id, request, fields) {
  return fetchTeam(credentials, id, request, fields);
}

async function fetchTeam(credentials, id, request, fields, stateId) {
  if (!isLinearId(id)) throw new Error('Invalid Linear team ID');
  const selectedState = stateId && (await listSyncLinearStates(credentials, id, request))
    .find(state => state.id === id + '/' + stateId);
  if (stateId && !selectedState) throw new Error('Linear did not confirm the selected workflow state');
  const variables = { teamId: id, ...(stateId ? { stateId } : {}) };
  let team;
  const issues = await requestPages(credentials, request, issuesQuery(fields?.includes('linearPeople'), !!stateId), variables, data => {
    const selectedTeam = confirmTeam(data.team, id);
    team = { id, name: selectedTeam.name };
    return selectedTeam.issues;
  });
  if (stateId && issues.some(issue => issue.state?.id !== stateId)) {
    throw new Error('Linear returned an issue outside the selected workflow state');
  }
  if (issues.some(issue => typeof issue.title !== 'string' || !issue.title.trim())) throw new Error('Linear returned an unnamed issue');
  const details = ISSUE_DETAILS.filter(([, , part]) => !fields?.length || fields.includes(part));
  if (details.length) await readIssueDetails(credentials, request, issues, details);
  return { team, issues: selectedState
    ? issues.map(issue => ({ ...issue, state: { ...issue.state, name: selectedState.name } })) : issues };
}

export async function fetchForSync(credentials, target, request, fields) {
  const [id, stateId, extra] = String(target || '').split('/');
  if (extra !== undefined || (stateId !== undefined && !isLinearId(stateId))) {
    throw new Error('Choose a Linear team or team/state');
  }
  const selected = ['title', 'description'];
  if (fields?.includes('dependencies')) selected.push('dependencies');
  if (fields?.includes('linearPeople')) selected.push('linearPeople');
  const snapshot = await fetchTeam(credentials, id, request, selected, stateId);
  if (fields?.includes('labels')) {
    // Only an explicitly complete connection can confirm label removals.
    snapshot.issues = snapshot.issues.map(issue => {
      const { labels, ...withoutLabels } = issue;
      return labels?.pageInfo?.hasNextPage === false && Array.isArray(labels.nodes) &&
        labels.nodes.every(label => typeof label?.name === 'string' && label.name.trim())
        ? issue : withoutLabels;
    });
  }
  return snapshot;
}
