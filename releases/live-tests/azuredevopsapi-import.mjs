#!/usr/bin/env node
import { pathToFileURL } from 'node:url';
import { fetch as fetchProject, list } from '../../models/lib/apiImport/azuredevopsapi.js';
import { azureProjectId, parseAzureDevOpsApi } from '../../models/lib/azureDevOpsApiFormat.js';

// Azure DevOps uses read-only POSTs for WIQL and batched work item reads.
async function request(url, { method, headers, body }) {
  const response = await fetch(url, {
    method, headers, redirect: 'error', signal: AbortSignal.timeout(30000),
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!response.ok) {
    const error = new Error('Azure DevOps returned HTTP ' + response.status);
    error.status = response.status;
    throw error;
  }
  return response.json();
}

export default async function run({ log = console.log } = {}) {
  const url = process.env.WEKAN_LIVE_AZURE_DEVOPS_URL?.trim();
  const token = process.env.WEKAN_LIVE_AZURE_DEVOPS_TOKEN?.trim();
  const project = process.env.WEKAN_LIVE_AZURE_DEVOPS_PROJECT?.trim();
  if (!url || !token || !project) {
    log('SKIP azuredevopsapi-import: set WEKAN_LIVE_AZURE_DEVOPS_URL, WEKAN_LIVE_AZURE_DEVOPS_TOKEN and WEKAN_LIVE_AZURE_DEVOPS_PROJECT');
    return 'skipped';
  }
  const id = azureProjectId(project);
  if (!id) throw new Error('Set WEKAN_LIVE_AZURE_DEVOPS_PROJECT to the project UUID.');
  const credentials = { url, token };
  const projects = await list(credentials, request).catch(() => {
    throw new Error('Azure DevOps could not list projects. Check the organization URL and project read permission.');
  });
  if (!projects.some(project => project.id === id)) {
    throw new Error('The configured project was not returned by discovery.');
  }
  let board;
  try {
    board = parseAzureDevOpsApi(await fetchProject(credentials, id, request));
  } catch {
    throw new Error('Azure DevOps could not read and parse the configured project. Check work item read permission and project size.');
  }
  if (!board.tasks.length) throw new Error('Use a project containing at least one work item.');
  const columns = new Set(board.columns.map(column => column.title));
  if (board.tasks.some(task => !columns.has(task.column_name))) {
    throw new Error('An imported work item has no workflow-state list.');
  }
  log('PASS azuredevopsapi-import: project discovered, work items read and parsed into workflow-state lists');
  return 'passed';
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  run().then(result => { process.exitCode = result === 'skipped' ? 2 : 0; }, error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
