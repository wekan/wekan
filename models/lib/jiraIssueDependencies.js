function jiraIssueReferenceKey(reference) {
  return typeof reference?.key === 'string' && reference.key ? reference.key : undefined;
}

function jiraIssueId(value) {
  if (Number.isSafeInteger(value)) value = String(value);
  return typeof value === 'string' && /^[1-9]\d{0,19}$/.test(value) ? value : undefined;
}

function jiraIssueReferenceResolver(issues) {
  const keyById = new Map();
  const idByKey = new Map();
  for (const issue of issues) {
    const key = jiraIssueReferenceKey(issue);
    const id = jiraIssueId(issue?.id);
    if (!key || !id) continue;
    keyById.set(id, keyById.has(id) && keyById.get(id) !== key ? null : key);
    idByKey.set(key, idByKey.has(key) && idByKey.get(key) !== id ? null : id);
  }
  return reference => {
    const key = jiraIssueReferenceKey(reference);
    const id = jiraIssueId(reference?.id);
    if (!id) return key;
    const matchedKey = keyById.get(id);
    const exactKeyId = idByKey.get(key);
    if (matchedKey === null || (matchedKey !== undefined && idByKey.get(matchedKey) !== id) ||
        (exactKeyId !== undefined && exactKeyId !== id)) return undefined;
    return matchedKey || key;
  };
}

function jiraIssueDependency(link, resolveReference = jiraIssueReferenceKey) {
  const outward = Boolean(link?.outwardIssue);
  const ref = resolveReference(link?.outwardIssue || link?.inwardIssue);
  if (typeof ref !== 'string' || !ref) return undefined;
  const name = typeof link.type?.name === 'string' ? link.type.name.toLowerCase() : '';
  let type = 'related-to';
  if (name.includes('block')) type = outward ? 'blocks' : 'is-blocked-by';
  else if (name === 'duplicate' || name === 'duplicates') type = outward ? 'duplicates' : 'is-duplicated-by';
  else if (name === 'fixes') type = outward ? 'fixes' : 'is-fixed-by';
  return { ref, type };
}

function addJiraSyncDependencies(issues, tasks) {
  const outwardIds = new Set();
  const resolveReference = jiraIssueReferenceResolver(issues);
  for (const issue of issues) {
    const links = issue.fields?.issuelinks;
    if (!Array.isArray(links)) throw new Error('Jira did not return issue links for a synced issue.');
    for (const link of links) {
      if (!jiraIssueDependency(link, resolveReference)) throw new Error('Jira returned an invalid issue link.');
      if (link.outwardIssue && link.id != null) outwardIds.add(String(link.id));
    }
  }
  const dependencies = new Map(issues.map(issue => [issue.key, issue.fields.issuelinks
    .filter(link => link.outwardIssue || link.id == null || !outwardIds.has(String(link.id)))
    .map(link => jiraIssueDependency(link, resolveReference))]));
  return tasks.map(task => ({ ...task, dependencies: dependencies.get(task.externalId) }));
}

module.exports = { jiraIssueReferenceResolver, jiraIssueReferenceKey, jiraIssueDependency, addJiraSyncDependencies };
