import { jiraApiClient } from './apiImport/jira.js';
import { jiraCloudDescription, jiraDataCenterDescription } from './jiraDescriptionWriteBack.js';
import { jiraWikiToMarkdown } from './jiraWikiMarkup.js';

export async function createJiraIssues(credentials, projectKey, issueTypeId, cards, request) {
  if (typeof projectKey !== 'string' || !/^[A-Z][A-Z0-9_]{0,99}$/i.test(projectKey)) throw new Error('Choose a Jira project');
  if (typeof issueTypeId !== 'string' || !/^[1-9]\d{0,15}$/.test(issueTypeId)) throw new Error('Choose a Jira issue type');
  const { cloud, post } = jiraApiClient(credentials, request);
  const target = `/rest/api/${cloud ? '3' : '2'}/issue`;
  const requests = cards.map(({ cardId, title, description }) => {
    const summary = typeof title === 'string' ? title.trim() : '';
    if (!summary) throw new Error('Each exported card needs a title');
    const fields = { project: { key: projectKey }, issuetype: { id: issueTypeId }, summary };
    if (typeof description === 'string' && description.trim()) {
      fields.description = cloud ? jiraCloudDescription(description, null)
        : jiraDataCenterDescription(description, null, jiraWikiToMarkdown);
    }
    return { cardId, fields };
  });

  const created = [];
  for (const [index, { cardId, fields }] of requests.entries()) {
    const remaining = requests.length - index - 1;
    let result;
    try {
      result = await post(target, { fields });
    } catch (error) {
      // A creation with an unconfirmed response might already exist.
      const status = Number.isSafeInteger(error?.status) ? error.status : 0;
      const outcome = status >= 400 && status < 500 && status !== 408 ? 'rejected' : 'unknown';
      return { created, stoppedAt: cardId, outcome, status, remaining };
    }
    const key = result?.key;
    if (typeof key !== 'string' || !/^[A-Z][A-Z0-9_]{0,99}-[1-9]\d*$/i.test(key) ||
        key.slice(0, key.lastIndexOf('-')).toUpperCase() !== projectKey.toUpperCase()) {
      return { created, stoppedAt: cardId, outcome: 'unknown', status: 0, remaining };
    }
    created.push({ cardId, id: key });
  }
  return { created, remaining: 0 };
}
