import { GRAPH, graphAll, graphHeaders } from './graph.js';

const MAX_PAGES = 1000;
const MAX_ITEMS = 50000;
const LIST_ID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function siteEndpoint(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || !url.hostname.endsWith('.sharepoint.com') ||
      url.username || url.password || url.port || url.search || url.hash) {
    throw new Error('Use the HTTPS address of a SharePoint site.');
  }
  const path = url.pathname.replace(/\/+$/, '');
  return GRAPH + '/sites/' + url.hostname + (path ? ':' + path : '');
}

async function listEndpoint(credentials, headers, request) {
  const site = await request(siteEndpoint(credentials.url), { method: 'GET', headers });
  if (typeof site?.id !== 'string' || !site.id || site.id.length > 240) {
    throw new Error('Microsoft Graph did not return a SharePoint site ID.');
  }
  return GRAPH + '/sites/' + encodeURIComponent(site.id) + '/lists';
}

export async function list(credentials, request) {
  const headers = graphHeaders(credentials);
  const endpoint = await listEndpoint(credentials, headers, request);
  const lists = await graphAll(endpoint + '?$select=id,displayName,list,system', headers, request,
    { pages: 0 }, { what: 'Microsoft Lists', max: MAX_PAGES, maxItems: MAX_ITEMS });
  return lists.filter(row => row?.list?.template === 'genericList' && !row.system &&
    typeof row.id === 'string' && LIST_ID.test(row.id) && typeof row.displayName === 'string' && row.displayName)
    .map(row => ({ id: row.id, name: row.displayName }));
}

export async function fetch(credentials, id, request) {
  if (typeof id !== 'string' || !LIST_ID.test(id)) throw new Error('Choose a Microsoft List by its ID.');
  const headers = graphHeaders(credentials);
  const endpoint = (await listEndpoint(credentials, headers, request)) + '/' + id.toLowerCase();
  const metadata = await request(endpoint + '?$select=id,displayName,list', { method: 'GET', headers });
  if (typeof metadata?.id !== 'string' || metadata.id.toLowerCase() !== id.toLowerCase() ||
      typeof metadata.displayName !== 'string' || !metadata.displayName || metadata.list?.template !== 'genericList') {
    throw new Error('Microsoft Graph did not return the selected Microsoft List.');
  }
  const state = { pages: 0 };
  const columns = await graphAll(endpoint + '/columns', headers, request, state,
    { what: 'Microsoft List columns', max: MAX_PAGES, maxItems: 2000 });
  const items = await graphAll(endpoint + '/items?$expand=fields', headers, request, state,
    { what: 'Microsoft List items', max: MAX_PAGES, maxItems: MAX_ITEMS });
  return { msListsApi: true, name: metadata.displayName, id: id.toLowerCase(), siteUrl: credentials.url, columns, items };
}
