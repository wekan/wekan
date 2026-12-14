import issueDates from './listSyncIssueDueDates.js';
import emailToCard from './emailToCard.js';

const { isCalendarDate } = issueDates;
const { htmlToText } = emailToCard;

export function azureProjectId(value) {
  return typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value)
    ? value.toLowerCase() : undefined;
}

export function azureSyncTarget(value) {
  if (typeof value !== 'string') return undefined;
  const [project, state, extra] = value.split('/');
  const id = azureProjectId(project);
  if (!id || extra !== undefined || (state !== undefined && !/^[a-f0-9]{64}$/i.test(state))) return undefined;
  return state === undefined ? id : id + '/' + state.toLowerCase();
}

export function azureOrganizationUrl(value) {
  const match = /^https:\/\/dev\.azure\.com\/([a-z0-9](?:[a-z0-9-]{0,48}[a-z0-9])?)\/?$/i.exec(value || '');
  if (!match) throw new Error('Use an Azure DevOps organization URL on dev.azure.com.');
  return 'https://dev.azure.com/' + match[1].toLowerCase();
}

export function azureWorkItemId(value) {
  return Number.isInteger(value) && value > 0 && value <= 2147483647;
}

export function azureApiTimestamp(value) {
  return typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/.test(value) &&
    isCalendarDate(value.slice(0, 10)) && Number.isFinite(Date.parse(value));
}

function calendarDate(value, imported, synced) {
  if (value === null || value === '') return { [synced]: '' };
  if (!isCalendarDate(value) && !azureApiTimestamp(value)) return {};
  const date = value.slice(0, 10);
  return { [imported]: date, [synced]: date };
}

export function azureWorkflowName(value) {
  return typeof value === 'string' && value.trim() ? value : undefined;
}

export function azureWorkItemTypes(rows) {
  const types = new Map();
  if (!Array.isArray(rows) || rows.length > 500) return types;
  for (const row of rows) {
    if (!azureWorkflowName(row?.name)) continue;
    if (types.has(row.name)) {
      // An ambiguous type must not change completion on an existing card.
      types.set(row.name, new Map());
      continue;
    }
    const states = new Map();
    if (Array.isArray(row.states) && row.states.length <= 200) {
      for (const state of row.states) {
        if (!azureWorkflowName(state?.name)) continue;
        const category = typeof state.category === 'string' ? state.category : undefined;
        states.set(state.name, states.has(state.name) && states.get(state.name) !== category ? undefined : category);
      }
    }
    types.set(row.name, states);
  }
  return types;
}

function importColumnTitles(workItems) {
  const typesByState = new Map();
  let needsDefault = false;
  for (const item of workItems) {
    const state = azureWorkflowName(item?.fields?.['System.State']);
    if (!state) {
      needsDefault = true;
      continue;
    }
    const types = typesByState.get(state) || new Set();
    types.add(azureWorkflowName(item.fields['System.WorkItemType']) || '');
    typesByState.set(state, types);
  }

  // Reserve literal state names before allocating labels for shared states.
  // Sort the pairs so response order cannot change their assigned labels.
  const used = new Set(typesByState.keys());
  const allocate = title => {
    let candidate = title;
    for (let suffix = 2; used.has(candidate); suffix += 1) candidate = `${title} (${suffix})`;
    used.add(candidate);
    return candidate;
  };
  const shared = new Map();
  for (const state of [...typesByState.keys()].sort()) {
    const types = typesByState.get(state);
    if (types.size < 2) continue;
    shared.set(state, new Map([...types].sort().map(type => [
      type, allocate(`${type || 'Unknown work item type'} · ${state}`),
    ])));
  }
  return { shared, fallback: needsDefault ? allocate('Default') : 'Default' };
}

export function parseAzureDevOpsApi(data) {
  const project = data?.project;
  if (!azureProjectId(project?.id) || typeof project.name !== 'string' || !project.name.trim() ||
      !Array.isArray(data.workItems) || data.workItems.length > 20000) throw new Error('Invalid Azure DevOps project snapshot.');
  const kinds = azureWorkItemTypes(data.workItemTypes);
  const { shared, fallback } = importColumnTitles(data.workItems);
  const seen = new Set();
  const tasks = data.workItems.map(item => {
    const fields = item?.fields;
    const title = fields?.['System.Title'];
    if (!azureWorkItemId(item?.id) || seen.has(item.id) || typeof title !== 'string' || !title.trim() ||
        fields['System.TeamProject'] !== project.name) throw new Error('Invalid Azure DevOps work item.');
    seen.add(item.id);
    const kind = azureWorkflowName(fields['System.WorkItemType']);
    const state = azureWorkflowName(fields['System.State']);
    const category = kinds.get(kind)?.get(state);
    const complete = category === 'Completed' ? true : ['Proposed', 'InProgress', 'Resolved'].includes(category) ? false : undefined;
    const description = fields['System.Description'];
    const tags = fields['System.Tags'];
    const parent = fields['System.Parent'];
    const estimate = fields['Microsoft.VSTS.Scheduling.CompletedWork'];
    const dateCreated = fields['System.CreatedDate'];
    return {
      externalId: String(item.id), ref: String(item.id), title,
      column_name: shared.get(state)?.get(kind || '') || state || fallback,
      swimlane_name: 'Default',
      ...(typeof description === 'string' || description === null
        ? { description: htmlToText(description || '').replace(/[\\`*_[\]~<>]/g, '\\$&') } : {}),
      ...(typeof tags === 'string' || tags === null
        ? { tags: [...new Set((tags || '').split(';').map(tag => tag.trim()).filter(Boolean))] } : {}),
      ...(azureWorkItemId(parent) && parent !== item.id ? { parent_ref: String(parent) } : {}),
      ...(Number.isFinite(estimate) && estimate >= 0 ? { spentTime: estimate, spent_hours: estimate } : {}),
      ...(azureApiTimestamp(dateCreated) ? { date_creation: dateCreated } : {}),
      ...(complete !== undefined ? { dueComplete: complete, due_complete: complete } : {}),
      ...calendarDate(fields['Microsoft.VSTS.Scheduling.StartDate'], 'date_started', 'startDate'),
      ...calendarDate(fields['Microsoft.VSTS.Scheduling.DueDate'], 'date_due', 'dueDate'),
    };
  });
  return { board: { name: project.name }, columns: [...new Set(tasks.map(task => task.column_name))].map(title => ({ title })),
    swimlanes: [{ name: 'Default' }], tasks };
}
