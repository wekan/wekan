const MAX_PAGES = 200;
const MAX_ISSUES = 20000;

function client({ url, username, token }, request) {
  const cloud = new URL(url).hostname.endsWith('.atlassian.net');
  if (cloud && !username) throw new Error('Jira Cloud requires the account email');
  const Authorization = username
    ? `Basic ${Buffer.from(`${username}:${token}`).toString('base64')}` : `Bearer ${token}`;
  return { cloud, get: path => request(url + path, { method: 'GET', headers: { Authorization, Accept: 'application/json' } }) };
}

export async function list(credentials, request) {
  const { cloud, get } = client(credentials, request);
  const projects = [];
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const result = await get(cloud ? `/rest/api/3/project/search?startAt=${projects.length}&maxResults=100` : '/rest/api/2/project');
    const rows = cloud ? result?.values : result;
    if (!Array.isArray(rows)) throw new Error('Invalid Jira project list');
    projects.push(...rows);
    if (!cloud || result.isLast === true || projects.length >= result.total) {
      return projects.filter(project => typeof project?.key === 'string')
        .map(project => ({ id: project.key, name: project.name || project.key }));
    }
    if (!rows.length || result.startAt !== projects.length - rows.length) throw new Error('Invalid Jira project pagination');
  }
  throw new Error('Jira project pagination did not finish');
}

export async function fetch(credentials, id, request) {
  if (typeof id !== 'string' || !/^[A-Z][A-Z0-9_]{0,99}$/i.test(id)) throw new Error('Choose a Jira project');
  const { cloud, get } = client(credentials, request);
  const issues = [];
  const tokens = new Set();
  const ids = new Set();
  const query = new URLSearchParams({ jql: `project = "${id}" ORDER BY key ASC`, maxResults: '100',
    fields: '*all', expand: 'names,schema' });
  const path = cloud ? '/rest/api/3/search/jql' : '/rest/api/2/search';
  let total, names, schema;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    if (!cloud) query.set('startAt', String(issues.length));
    const response = await get(`${path}?${query}`);
    if (!Array.isArray(response?.issues)) throw new Error('Invalid Jira issue page');
    if (!cloud) {
      if (response.startAt !== issues.length || !Number.isSafeInteger(response.total) ||
          response.total < 0 || response.total > MAX_ISSUES || (total !== undefined && total !== response.total)) {
        throw new Error('Invalid Jira issue pagination');
      }
      total = response.total;
    }
    names ??= response.names;
    schema ??= response.schema;
    for (const issue of response.issues) {
      if (typeof issue?.key !== 'string' || !issue.key || ids.has(issue.key)) throw new Error('Invalid or repeated Jira issue');
      ids.add(issue.key);
      issues.push(issue);
      if (issues.length > MAX_ISSUES) throw new Error('Jira issue limit exceeded');
    }
    if (!cloud) {
      if (issues.length === total) return { issues, names, schema };
      if (issues.length > total || !response.issues.length) throw new Error('Incomplete Jira issue pagination');
      continue;
    }
    if (response.isLast === true) return { issues, names, schema };
    const token = response.nextPageToken;
    if (typeof token !== 'string' || !token || token.length > 10000 || tokens.has(token)) {
      throw new Error('Incomplete or repeating Jira Cloud pagination');
    }
    tokens.add(token);
    query.set('nextPageToken', token);
  }
  throw new Error('Jira issue pagination did not finish');
}
