// A successful response may omit voters when the credential cannot view them.
// Keep that distinct from an explicitly empty list.
async function readVotes(get, apiVersion, issueIdOrKey) {
  try {
    return await get(`/rest/api/${apiVersion}/issue/${encodeURIComponent(issueIdOrKey)}/votes`);
  } catch (error) {
    if (![403, 404].includes(error.status)) throw error;
  }
}

export async function readJiraIssueVoters(get, apiVersion, issueIdOrKey) {
  const result = await readVotes(get, apiVersion, issueIdOrKey);
  return Array.isArray(result?.voters) ? result.voters : undefined;
}

// A mirror may remove voters, so it needs a complete, internally consistent
// snapshot. Search totals can be stale by the time the detail request returns.
export async function readJiraVoterSnapshot(get, apiVersion, issueIdOrKey) {
  const result = await readVotes(get, apiVersion, issueIdOrKey);
  if (!Number.isSafeInteger(result?.votes) || result.votes < 0) return undefined;
  if (!Array.isArray(result.voters) || result.voters.length !== result.votes) return undefined;
  const keys = result.voters.map(user => user?.accountId || user?.name || user?.emailAddress);
  if (keys.some(key => typeof key !== 'string' || !key.trim()) || new Set(keys).size !== keys.length) return undefined;
  return result.voters;
}

// Validate the entire search scope before making any voter detail requests.
export async function readJiraSyncVoters(get, apiVersion, projectKey, issues) {
  if (typeof projectKey !== 'string' || !/^[A-Z][A-Z0-9_]{0,99}$/i.test(projectKey)) {
    throw new Error('Invalid Jira project key');
  }
  const prefix = projectKey.toUpperCase() + '-';
  const keys = new Set();
  for (const { key } of issues) {
    if (typeof key !== 'string' || !key.toUpperCase().startsWith(prefix) ||
        !/^[1-9]\d*$/.test(key.slice(prefix.length)) || keys.has(key.toUpperCase())) {
      throw new Error('Unexpected Jira voter source issue');
    }
    keys.add(key.toUpperCase());
  }

  const snapshots = new Map();
  for (const issue of issues) {
    if (issue.fields?.security) continue;
    const voters = await readJiraVoterSnapshot(get, apiVersion, issue.key);
    if (voters !== undefined) snapshots.set(issue.key, voters);
  }
  return snapshots;
}
