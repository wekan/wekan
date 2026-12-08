const API = 'https://api.linear.app/graphql';
const MAX_PAGES = 200;
const PAGE_INFO = 'pageInfo { hasNextPage endCursor }';
const TEAMS = `query Teams($after: String) {
  teams(first: 50, after: $after) { nodes { id name key } ${PAGE_INFO} }
}`;
const issuesQuery = includeEmail => `query TeamIssues($teamId: String!, $after: String) {
  team(id: $teamId) {
    id name
    issues(first: 50, after: $after) {
      nodes {
        id identifier title description createdAt startedAt completedAt canceledAt dueDate
        estimate priorityLabel project { name }
        cycle { id name number description startsAt endsAt completedAt isActive isPast }
        projectMilestone { id name description status targetDate }
        state { name } assignee { name${includeEmail ? ' email' : ''} } creator { name } parent { id }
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

export async function fetch(credentials, id, request, fields) {
  if (typeof id !== 'string' || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id)) {
    throw new Error('Invalid Linear team ID');
  }
  let team;
  const issues = await requestPages(credentials, request, issuesQuery(fields?.includes('linearPeople')), { teamId: id }, data => {
    if (data.team?.id !== id || typeof data.team.name !== 'string') throw new Error('Linear did not return the selected team');
    team = { id, name: data.team.name };
    return data.team.issues;
  });
  if (issues.some(issue => typeof issue.title !== 'string' || !issue.title.trim())) throw new Error('Linear returned an unnamed issue');
  const details = ISSUE_DETAILS.filter(([, , part]) => !fields?.length || fields.includes(part));
  if (details.length) await readIssueDetails(credentials, request, issues, details);
  return { team, issues };
}

export function fetchForSync(credentials, id, request, fields) {
  const selected = ['title', 'description'];
  if (fields?.includes('dependencies')) selected.push('dependencies');
  if (fields?.includes('linearPeople')) selected.push('linearPeople');
  return fetch(credentials, id, request, selected);
}
