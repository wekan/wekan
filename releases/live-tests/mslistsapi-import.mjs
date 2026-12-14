import { list, fetch as fetchList } from '../../models/lib/apiImport/mslistsapi.js';
import { parseMsListsApi } from '../../models/lib/msListsApiFormat.js';
import { planListSyncReconcile } from '../../models/lib/listSyncReconcile.js';

export default async function run({ log = console.log } = {}) {
  const { WEKAN_LIVE_MSLISTS_URL: url, WEKAN_LIVE_MSLISTS_TOKEN: token,
    WEKAN_LIVE_MSLISTS_LIST: id } = process.env;
  if (!url || !token || !id) {
    log('SKIP mslistsapi-import: SharePoint site, token and list ID are required.');
    return 'skipped';
  }
  let itemPages = 0;
  async function request(address, { method, headers }) {
    const response = await fetch(address, { method, headers, redirect: 'error', signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw new Error('Microsoft Graph answered HTTP ' + response.status);
    if (new URL(address).pathname.endsWith('/items')) itemPages += 1;
    return response.json();
  }
  const credentials = { url, token };
  const discovered = await list(credentials, request);
  if (!discovered.some(row => row.id.toLowerCase() === id.toLowerCase())) {
    throw new Error('The selected list did not appear in site discovery.');
  }
  const document = await fetchList(credentials, id, request);
  if (itemPages < 2) throw new Error('Choose a Microsoft List that spans at least two item pages.');
  const imported = parseMsListsApi(document);
  const externalTasks = parseMsListsApi(document, { forSync: true }).tasks;
  const existingCards = imported.tasks.map(task => ({
    _id: 'card-' + task.externalId, syncExternalId: task.externalId,
    title: task.title, description: task.description, startDate: task.startDate, dueDate: task.dueDate,
  }));
  const plan = planListSyncReconcile({ externalTasks, existingCards });
  if (plan.toCreate.length || plan.toArchive.length) {
    throw new Error('Import and List Sync assigned different item IDs.');
  }
  log('PASS mslistsapi-import: paginated discovery, import and List Sync item IDs.');
  return 'passed';
}
