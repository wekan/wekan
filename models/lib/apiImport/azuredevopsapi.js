import { createHash } from 'node:crypto';
import { azureOrganizationUrl, azureProjectId, azureSyncTarget, azureWorkItemId, azureWorkItemTypes, azureApiTimestamp, azureWorkflowName } from '../azureDevOpsApiFormat.js';

const MAX_PROJECTS = 10000;
const MAX_WORK_ITEMS = 20000;
const BATCH_SIZE = 200;
const fields = [
  'System.Title', 'System.TeamProject', 'System.WorkItemType', 'System.State', 'System.Description',
  'System.Tags', 'System.Parent', 'System.CreatedDate', 'Microsoft.VSTS.Scheduling.StartDate',
  'Microsoft.VSTS.Scheduling.DueDate', 'Microsoft.VSTS.Scheduling.CompletedWork',
];

function client(credentials, request) {
  const root = azureOrganizationUrl(credentials.url);
  if (typeof credentials.token !== 'string' || !credentials.token) throw new Error('Provide an Azure DevOps personal access token.');
  const headers = { Authorization: 'Basic ' + Buffer.from(':' + credentials.token).toString('base64'),
    Accept: 'application/json', 'Content-Type': 'application/json' };
  return (path, params = {}, body) => request(root + '/' + path + '?' + new URLSearchParams({ 'api-version': '7.1', ...params }),
    { method: body === undefined ? 'GET' : 'POST', headers, ...(body === undefined ? {} : { body }) });
}

function projectRecord(project) {
  const id = azureProjectId(project?.id);
  if (!id || typeof project.name !== 'string' || !project.name.trim()) throw new Error('Invalid Azure DevOps project.');
  return { id, name: project.name };
}

function resultRows(result, limit, label) {
  if (!Array.isArray(result?.value) || result.value.length > limit ||
      (result.count !== undefined && result.count !== result.value.length)) throw new Error('Invalid Azure DevOps ' + label + '.');
  return result.value;
}

export async function list(credentials, request) {
  const send = client(credentials, request);
  const projects = new Map();
  for (let offset = 0; offset <= MAX_PROJECTS;) {
    const response = await send('_apis/projects', { '$top': '100', '$skip': String(offset), stateFilter: 'wellFormed' });
    const rows = resultRows(response, 100, 'project list');
    if (!rows.length) return [...projects.values()];
    for (const row of rows) {
      const project = projectRecord(row);
      if (projects.has(project.id)) throw new Error('Repeated Azure DevOps project.');
      projects.set(project.id, project);
    }
    offset += rows.length;
  }
  throw new Error('Azure DevOps organization has too many projects.');
}

async function fetchProject(credentials, id, request, includeTypes = false) {
  const projectId = azureProjectId(id);
  if (!projectId) throw new Error('Choose an Azure DevOps project.');
  const send = client(credentials, request);
  const project = projectRecord(await send('_apis/projects/' + projectId));
  if (project.id !== projectId) throw new Error('Azure DevOps did not confirm the requested project.');
  const prefix = projectId + '/_apis/wit/';
  const query = await send(prefix + 'wiql', { '$top': String(MAX_WORK_ITEMS) }, {
    query: 'SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project ORDER BY [System.Id]',
  });
  const ids = Array.isArray(query?.workItems) ? query.workItems.map(item => item?.id) : undefined;
  if (!ids || ids.length >= MAX_WORK_ITEMS || ids.some(id => !azureWorkItemId(id)) || new Set(ids).size !== ids.length ||
      !azureApiTimestamp(query.asOf)) {
    throw new Error('Azure DevOps did not return a complete work item query below the import limit.');
  }
  const workItems = [];
  for (let offset = 0; offset < ids.length; offset += BATCH_SIZE) {
    const batch = ids.slice(offset, offset + BATCH_SIZE);
    const requested = new Set(batch);
    const result = await send(prefix + 'workitemsbatch', {}, { ids: batch, fields, asOf: query.asOf, errorPolicy: 'Fail' });
    const rows = resultRows(result, batch.length, 'work item batch');
    const byId = new Map();
    for (const item of rows) {
      if (!requested.has(item?.id) || byId.has(item.id) || item.fields?.['System.TeamProject'] !== project.name ||
          typeof item.fields['System.Title'] !== 'string' || !item.fields['System.Title'].trim()) {
        throw new Error('Invalid Azure DevOps work item batch.');
      }
      byId.set(item.id, { id: item.id, fields: Object.fromEntries(fields.filter(key => Object.hasOwn(item.fields, key))
        .map(key => [key, item.fields[key]])) });
    }
    if (byId.size !== batch.length) throw new Error('Azure DevOps did not return all requested work items.');
    workItems.push(...batch.map(id => byId.get(id)));
  }
  let workItemTypes = [];
  if (workItems.length || includeTypes) {
    try {
      const types = azureWorkItemTypes(resultRows(await send(prefix + 'workitemtypes'), 500, 'work item type list'));
      workItemTypes = [...types].map(([name, states]) => ({ name,
        states: [...states].map(([name, category]) => ({ name, ...(category !== undefined ? { category } : {}) })),
      }));
    } catch (error) {
      if (![403, 404].includes(error.status)) throw error;
      workItemTypes = [];
    }
  }
  return { project, workItems, workItemTypes };
}

export function fetch(credentials, id, request) {
  return fetchProject(credentials, id, request);
}

export function azureStateKey(type, state) {
  return createHash('sha256').update(JSON.stringify([type, state])).digest('hex');
}

// Match the parser's disambiguated list titles by work item ID. A title
// alone cannot identify a state shared by several work item types.
export function azureImportedStates(snapshot, tasks) {
  const types = azureWorkItemTypes(snapshot.workItemTypes);
  const fieldsById = new Map(snapshot.workItems.map(item => [String(item.id), item.fields]));
  const states = new Map();
  for (const task of tasks) {
    const fields = fieldsById.get(task.externalId);
    const type = fields?.['System.WorkItemType'];
    const state = fields?.['System.State'];
    if (types.get(type)?.has(state)) states.set(task.column_name, azureStateKey(type, state));
  }
  return Object.fromEntries(states);
}

export async function listSyncAzureStates(credentials, id, request) {
  const projectId = azureProjectId(id);
  if (!projectId) throw new Error('Choose an Azure DevOps project by ID.');
  const send = client(credentials, request);
  const types = azureWorkItemTypes(resultRows(await send(projectId + '/_apis/wit/workitemtypes'), 500, 'work item type list'));
  return [...types].flatMap(([type, states]) => [...states.keys()].map(state => ({
    id: projectId + '/' + azureStateKey(type, state),
    name: type + ' · ' + state,
  })));
}

export async function fetchForSync(credentials, id, request) {
  const target = azureSyncTarget(id);
  if (!target) throw new Error('Choose an Azure DevOps project or work item state.');
  const [projectId, state] = target.split('/');
  const snapshot = await fetchProject(credentials, projectId, request, Boolean(state));
  if (!state) return snapshot;
  const types = azureWorkItemTypes(snapshot.workItemTypes);
  const match = [...types].flatMap(([type, states]) => [...states.keys()].map(name => [type, name]))
    .find(([type, name]) => azureStateKey(type, name) === state);
  if (!match) throw new Error('Azure DevOps did not confirm the requested work item state.');
  if (snapshot.workItems.some(({ fields }) =>
    !azureWorkflowName(fields['System.WorkItemType']) || !azureWorkflowName(fields['System.State']))) {
    throw new Error('Azure DevOps returned work items without a type or state in the scoped snapshot.');
  }
  const [type, name] = match;
  const workItems = snapshot.workItems.filter(({ fields }) =>
    fields['System.WorkItemType'] === type && fields['System.State'] === name);
  return { ...snapshot, workItems };
}
