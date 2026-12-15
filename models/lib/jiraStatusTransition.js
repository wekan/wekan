import { jiraResolutionOption, validJiraResolution } from './jiraSyncTextFields.js';

export async function applyJiraStatusTransition({ get, post, issuePath, projectKey, issue, name, resolution, requireCurrentResolution, issueTypeId, stillCurrent }) {
  const id = String(issue?.id);
  const old = issue?.fields?.status;
  const validId = value => /^[1-9]\d{0,19}$/.test(String(value));
  const unchanged = { status: false, resolution: false };
  if (!validId(id) || !validId(old?.id) || !validJiraResolution(name) || name === old.name) return unchanged;

  const path = issuePath + '/transitions';
  const read = withResolution => get(issuePath + '?fields=status,project' +
    (withResolution ? ',resolution' : '') + (issueTypeId ? ',issuetype' : ''));
  const sameIssue = current => String(current?.id) === id && current.key === issue.key &&
    current.fields?.project?.key?.toUpperCase() === projectKey.toUpperCase();
  let submitted = false;
  try {
    const body = await get(path + '?expand=transitions.fields');
    const matches = Array.isArray(body?.transitions) && body.transitions.filter(transition =>
      transition?.to?.name === name && validId(transition.to.id) && validId(transition.id) &&
      transition.isAvailable !== false && transition.isConditional !== true);
    if (!matches || matches.length !== 1) return unchanged;
    const [target] = matches;
    if (!target.fields || typeof target.fields !== 'object' || Array.isArray(target.fields)) return unchanged;
    const metadata = target.fields.resolution;
    const canSetResolution = Array.isArray(metadata?.operations) && metadata.operations.includes('set');
    const resolutionOption = canSetResolution
      ? (resolution === null && metadata.required === false ? null : jiraResolutionOption(resolution, metadata.allowedValues))
      : undefined;
    if (Object.entries(target.fields).some(([field, spec]) => spec?.required !== false &&
        (field !== 'resolution' || !resolutionOption))) return unchanged;

    // Workflows may clear Resolution as a post-function without listing it on the transition screen.
    const checkResolution = resolutionOption !== undefined || resolution === null;
    const verifyResolution = checkResolution && requireCurrentResolution;
    const current = await read(verifyResolution);
    if (verifyResolution) {
      const previous = issue.fields?.resolution;
      const latest = current?.fields?.resolution;
      const unchangedResolution = previous === null ? latest === null : previous && latest &&
        previous.id === latest.id && previous.name === latest.name;
      if (!unchangedResolution) return unchanged;
    }
    if (!sameIssue(current) || String(current.fields?.status?.id) !== String(old.id) ||
        current.fields?.status?.name !== old.name || (issueTypeId && current.fields?.issuetype?.id !== issueTypeId) ||
        !await stillCurrent()) return unchanged;
    await post(path, { transition: { id: String(target.id) },
      ...(resolutionOption !== undefined ? { fields: { resolution: resolutionOption } } : {}) }, 204);
    submitted = true;

    const saved = await read(checkResolution);
    if (!sameIssue(saved) || String(saved.fields?.status?.id) !== String(target.to.id) ||
        saved.fields?.status?.name !== name || (issueTypeId && saved.fields?.issuetype?.id !== issueTypeId)) {
      const error = new Error('Jira did not confirm the workflow transition.');
      error.code = 'jira-transition-unconfirmed';
      throw error;
    }
    return { status: true, resolution: resolution === null ? saved.fields?.resolution === null
      : Boolean(resolutionOption && String(saved.fields?.resolution?.id) === resolutionOption.id) };
  } catch (error) {
    if (!submitted && [400, 403, 404, 409, 422].includes(error.status)) return unchanged;
    throw error;
  }
}
