import { exportDay } from './exportFields.js';
import { jiraApiClient } from './apiImport/jira.js';
import { jiraCloudDescription, jiraDataCenterDescription } from './jiraDescriptionWriteBack.js';
import { jiraWikiToMarkdown } from './jiraWikiMarkup.js';

async function canCreateWithDueDate({ cloud, get }, projectKey, issueTypeId) {
  const base = `/rest/api/${cloud ? '3' : '2'}/issue/createmeta`;
  let offset = 0;
  for (let page = 0; page < 200; page += 1) {
    let result;
    try {
      result = await get(`${base}/${projectKey}/issuetypes/${issueTypeId}?startAt=${offset}&maxResults=100`);
    } catch (error) {
      if (cloud || offset !== 0 || error.status !== 404) throw error;
      const legacy = await get(`${base}?projectKeys=${projectKey}&issuetypeIds=${issueTypeId}&expand=projects.issuetypes.fields`);
      const project = legacy?.projects?.find(project => project.key === projectKey);
      const fields = project?.issuetypes?.find(type => type.id === issueTypeId)?.fields;
      if (!fields || typeof fields !== 'object' || Array.isArray(fields)) throw new Error('Invalid Jira create field metadata');
      return Object.hasOwn(fields, 'duedate');
    }
    const rows = cloud ? result?.fields : result?.values;
    const start = cloud ? result?.startAt : (result?.startAt ?? result?.start);
    if (!Array.isArray(rows) || start !== offset ||
        (!Number.isSafeInteger(result.total) && (cloud || typeof result.last !== 'boolean')) ||
        (Number.isSafeInteger(result.total) && result.total < offset + rows.length)) {
      throw new Error('Invalid Jira create field metadata');
    }
    if (rows.some(row => (row?.fieldId ?? row?.key ?? row?.schema?.system) === 'duedate')) return true;
    offset += rows.length;
    if (result.last === true || offset === result.total) return false;
    if (!rows.length) throw new Error('Incomplete Jira create field metadata');
  }
  throw new Error('Jira create field pagination did not finish');
}

export async function createJiraIssues(credentials, projectKey, issueTypeId, cards, request) {
  if (typeof projectKey !== 'string' || !/^[A-Z][A-Z0-9_]{0,99}$/i.test(projectKey)) throw new Error('Choose a Jira project');
  if (typeof issueTypeId !== 'string' || !/^[1-9]\d{0,15}$/.test(issueTypeId)) throw new Error('Choose a Jira issue type');
  const client = jiraApiClient(credentials, request);
  const { cloud, post } = client;
  const target = `/rest/api/${cloud ? '3' : '2'}/issue`;
  const requests = cards.map(({ cardId, title, description, dueAt }) => {
    const summary = typeof title === 'string' ? title.trim() : '';
    if (!summary) throw new Error('Each exported card needs a title');
    const fields = { project: { key: projectKey }, issuetype: { id: issueTypeId }, summary };
    if (typeof description === 'string' && description.trim()) {
      fields.description = cloud ? jiraCloudDescription(description, null)
        : jiraDataCenterDescription(description, null, jiraWikiToMarkdown);
    }
    const dueDate = exportDay(dueAt);
    if (dueDate) fields.duedate = dueDate;
    return { cardId, fields };
  });

  const writeDueDates = !requests.some(({ fields }) => fields.duedate) ||
    await canCreateWithDueDate(client, projectKey, issueTypeId);
  let skippedDueDates = 0;
  const created = [];
  for (const [index, { cardId, fields }] of requests.entries()) {
    const remaining = requests.length - index - 1;
    const skipDueDate = !writeDueDates && Boolean(fields.duedate);
    if (skipDueDate) delete fields.duedate;
    let result;
    try {
      result = await post(target, { fields });
    } catch (error) {
      // A creation with an unconfirmed response might already exist.
      const status = Number.isSafeInteger(error?.status) ? error.status : 0;
      const outcome = status >= 400 && status < 500 && status !== 408 ? 'rejected' : 'unknown';
      return { created, stoppedAt: cardId, outcome, status, remaining, ...(skippedDueDates ? { skippedDueDates } : {}) };
    }
    const key = result?.key;
    if (typeof key !== 'string' || !/^[A-Z][A-Z0-9_]{0,99}-[1-9]\d*$/i.test(key) ||
        key.slice(0, key.lastIndexOf('-')).toUpperCase() !== projectKey.toUpperCase()) {
      return { created, stoppedAt: cardId, outcome: 'unknown', status: 0, remaining, ...(skippedDueDates ? { skippedDueDates } : {}) };
    }
    created.push({ cardId, id: key });
    if (skipDueDate) skippedDueDates += 1;
  }
  return { created, remaining: 0, ...(skippedDueDates ? { skippedDueDates } : {}) };
}
