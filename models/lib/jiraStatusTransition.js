import { validJiraResolution } from './jiraSyncTextFields.js';

export async function applyJiraStatusTransition({ get, post, issuePath, projectKey, issue, name, stillCurrent }) {
  const id = String(issue?.id);
  const old = issue?.fields?.status;
  const validId = value => /^[1-9]\d{0,19}$/.test(String(value));
  if (!validId(id) || !validId(old?.id) || !validJiraResolution(name) || name === old.name) return false;

  const path = issuePath + '/transitions';
  const read = () => get(issuePath + '?fields=status,project');
  const sameIssue = current => String(current?.id) === id && current.key === issue.key &&
    current.fields?.project?.key?.toUpperCase() === projectKey.toUpperCase();
  let submitted = false;
  try {
    const body = await get(path + '?expand=transitions.fields');
    const matches = Array.isArray(body?.transitions) && body.transitions.filter(transition =>
      transition?.to?.name === name && validId(transition.to.id) && validId(transition.id) &&
      transition.isAvailable !== false && transition.isConditional !== true);
    if (!matches || matches.length !== 1) return false;
    const [target] = matches;
    if (!target.fields || typeof target.fields !== 'object' || Array.isArray(target.fields) ||
        Object.values(target.fields).some(field => field?.required !== false)) return false;

    const current = await read();
    if (!sameIssue(current) || String(current.fields?.status?.id) !== String(old.id) ||
        current.fields?.status?.name !== old.name || !await stillCurrent()) return false;
    await post(path, { transition: { id: String(target.id) } }, 204);
    submitted = true;

    const saved = await read();
    if (!sameIssue(saved) || String(saved.fields?.status?.id) !== String(target.to.id) ||
        saved.fields?.status?.name !== name) throw new Error('Jira did not confirm the workflow transition.');
    return true;
  } catch (error) {
    if (!submitted && [400, 403, 404, 409, 422].includes(error.status)) return false;
    throw error;
  }
}
