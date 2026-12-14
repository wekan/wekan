import {
  fetch as fetchProject, fetchForSync, isPlaneId, list, listSyncPlaneStates,
} from '../../models/lib/apiImport/planeapi.js';
import { parsePlaneApi } from '../../models/lib/planeApiFormat.js';

async function request(url, { method, headers }) {
  const response = await fetch(url, { method, headers, redirect: 'error', signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw Object.assign(new Error('Plane answered HTTP ' + response.status), { status: response.status });
  return response.json();
}

export default async function run({ log = console.log, readRequest = request, env = process.env } = {}) {
  const required = ['URL', 'TOKEN', 'LIMITED_TOKEN', 'PROJECT', 'WORK_ITEM', 'STATE', 'OTHER_STATE']
    .map(name => 'WEKAN_LIVE_PLANE_' + name);
  const values = required.map(name => env[name]?.trim());
  if (values.some(value => !value)) {
    log('SKIP planeapi-import: set ' + required.join(', '));
    return 'skipped';
  }
  const [url, token, limitedToken, project, item, state, otherState] = values;
  if (![project, item, state, otherState].every(isPlaneId) || state === otherState || token === limitedToken) {
    throw new Error('Supply Plane UUIDs, two distinct states, and two tokens with different visibility.');
  }

  const workspace = URL.parse(url);
  if (!workspace || workspace.protocol !== 'https:' || workspace.username || workspace.password || workspace.search || workspace.hash) {
    throw new Error('Set WEKAN_LIVE_PLANE_URL to an HTTPS workspace URL.');
  }
  const workspacePath = workspace.pathname.replace(/[/]+$/, '');
  const boundary = workspacePath.lastIndexOf('/');
  const expected = workspacePath.slice(0, boundary) + '/api/v2/workspaces/' +
    workspacePath.slice(boundary + 1) + '/projects/';
  const readV2 = (address, options) => {
    const target = new URL(address);
    if (target.origin !== workspace.origin || !target.pathname.startsWith(expected) || options.method !== 'GET') {
      throw new Error('The Plane check requires read access to the configured API v2 workspace.');
    }
    return readRequest(address, options);
  };

  const credentials = { url, token };
  const projects = await list(credentials, readV2);
  if (!projects.some(row => row.id === project)) throw new Error('Plane discovery did not return the configured active project.');
  const snapshot = await fetchProject(credentials, project, readV2, ['title']);
  const imported = parsePlaneApi(snapshot);
  const choices = new Map((await listSyncPlaneStates(credentials, project, readV2)).map(choice => [choice.id, choice.name]));
  const target = id => project + '/' + id;
  const byId = new Map(snapshot.tasks.map(row => [row.id, row]));
  const importedItem = imported.tasks.find(row => row.externalId === item);
  if (byId.get(item)?.state_id !== state || !importedItem || importedItem.column_name !== choices.get(target(state))) {
    throw new Error('The work item must import into the expected current state. Confirm its state ID and retry.');
  }
  for (const id of [state, otherState]) {
    if (!choices.has(target(id))) throw new Error('Plane did not return both configured workflow states.');
    const scoped = await fetchForSync(credentials, target(id), readV2, ['title']);
    const expectedIds = new Set(snapshot.tasks.filter(row => row.state_id === id).map(row => row.id));
    if (scoped.tasks.length !== expectedIds.size || scoped.tasks.some(row => !expectedIds.has(row.id))) {
      throw new Error('The scoped read differs from the project snapshot. Retry with a stable project.');
    }
  }

  const limited = await fetchForSync({ url, token: limitedToken }, target(state), readV2, ['title']);
  if (!limited.tasks.length || limited.tasks.some(row => row.id === item || byId.get(row.id)?.state_id !== state)) {
    throw new Error('The limited token must see a work item in the current state while the selected work item remains hidden.');
  }
  log('PASS planeapi-import: checked project import, both state mappings, and limited visibility');
  return 'passed';
}
