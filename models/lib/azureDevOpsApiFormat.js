import issueDates from './listSyncIssueDueDates.js';
import emailToCard from './emailToCard.js';

const { isCalendarDate } = issueDates;
const { htmlToText } = emailToCard;

export function azureProjectId(value) {
  return typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value)
    ? value.toLowerCase() : undefined;
}

export function azureOrganizationUrl(value) {
  const match = /^https:\/\/dev\.azure\.com\/([a-z0-9](?:[a-z0-9-]{0,48}[a-z0-9])?)\/?$/i.exec(value || '');
  if (!match) throw new Error('Use an Azure DevOps organization URL on dev.azure.com.');
  return 'https://dev.azure.com/' + match[1].toLowerCase();
}

export function azureWorkItemId(value) {
  return Number.isInteger(value) && value > 0 && value <= 2147483647;
}

function calendarDate(value, imported, synced) {
  if (value === null || value === '') return { [synced]: '' };
  const date = typeof value === 'string' && value.slice(0, 10);
  return date && isCalendarDate(date) ? { [imported]: date, [synced]: date } : {};
}

export function parseAzureDevOpsApi(data) {
  const project = data?.project;
  if (!azureProjectId(project?.id) || typeof project.name !== 'string' || !project.name.trim() ||
      !Array.isArray(data.workItems) || data.workItems.length > 20000) throw new Error('Invalid Azure DevOps project snapshot.');
  const kinds = new Map((Array.isArray(data.workItemTypes) ? data.workItemTypes : []).map(type =>
    [type.name, new Map(type.states.map(state => [state.name, state.category]))]));
  const seen = new Set();
  const tasks = data.workItems.map(item => {
    const fields = item?.fields;
    const title = fields?.['System.Title'];
    if (!azureWorkItemId(item?.id) || seen.has(item.id) || typeof title !== 'string' || !title.trim() ||
        fields['System.TeamProject'] !== project.name) throw new Error('Invalid Azure DevOps work item.');
    seen.add(item.id);
    const kind = fields['System.WorkItemType'];
    const state = fields['System.State'];
    const category = kinds.get(kind)?.get(state);
    const complete = category === 'Completed' ? true : ['Proposed', 'InProgress', 'Resolved'].includes(category) ? false : undefined;
    const description = fields['System.Description'];
    const tags = fields['System.Tags'];
    const parent = fields['System.Parent'];
    const estimate = fields['Microsoft.VSTS.Scheduling.CompletedWork'];
    const dateCreated = fields['System.CreatedDate'];
    return {
      externalId: String(item.id), ref: String(item.id), title,
      column_name: typeof state === 'string' && state.trim() ? state : 'Default',
      swimlane_name: 'Default',
      ...(typeof description === 'string' || description === null
        ? { description: htmlToText(description || '').replace(/[\\`*_[\]~<>]/g, '\\$&') } : {}),
      ...(typeof tags === 'string' || tags === null
        ? { tags: [...new Set((tags || '').split(';').map(tag => tag.trim()).filter(Boolean))] } : {}),
      ...(azureWorkItemId(parent) && parent !== item.id ? { parent_ref: String(parent) } : {}),
      ...(Number.isFinite(estimate) && estimate >= 0 ? { spentTime: estimate, spent_hours: estimate } : {}),
      ...(typeof dateCreated === 'string' ? { date_creation: dateCreated } : {}),
      ...(complete !== undefined ? { dueComplete: complete, due_complete: complete } : {}),
      ...calendarDate(fields['Microsoft.VSTS.Scheduling.StartDate'], 'date_started', 'startDate'),
      ...calendarDate(fields['Microsoft.VSTS.Scheduling.DueDate'], 'date_due', 'dueDate'),
    };
  });
  return { board: { name: project.name }, columns: [...new Set(tasks.map(task => task.column_name))].map(title => ({ title })),
    swimlanes: [{ name: 'Default' }], tasks };
}
