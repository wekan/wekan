function jiraIssueDependency(link) {
  const outward = Boolean(link?.outwardIssue);
  const ref = (link?.outwardIssue || link?.inwardIssue)?.key;
  if (typeof ref !== 'string' || !ref) return undefined;
  const name = typeof link.type?.name === 'string' ? link.type.name.toLowerCase() : '';
  let type = 'related-to';
  if (name.includes('block')) type = outward ? 'blocks' : 'is-blocked-by';
  else if (name === 'duplicate' || name === 'duplicates') type = outward ? 'duplicates' : 'is-duplicated-by';
  return { ref, type };
}

function addJiraSyncDependencies(issues, tasks) {
  const outwardIds = new Set();
  for (const issue of issues) {
    const links = issue.fields?.issuelinks;
    if (!Array.isArray(links)) throw new Error('Jira did not return issue links for a synced issue.');
    for (const link of links) {
      if (!jiraIssueDependency(link)) throw new Error('Jira returned an invalid issue link.');
      if (link.outwardIssue && link.id != null) outwardIds.add(String(link.id));
    }
  }
  const dependencies = new Map(issues.map(issue => [issue.key, issue.fields.issuelinks
    .filter(link => link.outwardIssue || link.id == null || !outwardIds.has(String(link.id)))
    .map(jiraIssueDependency)]));
  return tasks.map(task => ({ ...task, dependencies: dependencies.get(task.externalId) }));
}

module.exports = { jiraIssueDependency, addJiraSyncDependencies };
