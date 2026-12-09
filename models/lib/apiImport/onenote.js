// Microsoft OneNote through Microsoft Graph (models/lib/apiImportServices.js):
// the member's notebooks, and one notebook's sections and pages with each
// page's HTML, as the JSON models/lib/onenoteApiFormat.js reads. Plain Node;
// `request` is passed in.
//
// The token is a Microsoft Graph access token with Notes.Read (Graph
// Explorer shows one). It goes only into the Authorization header of
// requests to graph.microsoft.com.
import { GRAPH, graphHeaders, graphAll } from './graph.js';

export const MAX_ONENOTE_REQUESTS = 5000;
export const MAX_ONENOTE_PAGES = 20000;
const id = value => encodeURIComponent(String(value));

export async function list(credentials, request) {
  const headers = graphHeaders(credentials);
  const notebooks = await graphAll(`${GRAPH}/me/onenote/notebooks`, headers, request, { pages: 0 },
    { what: 'OneNote notebooks', max: MAX_ONENOTE_REQUESTS });
  return notebooks.filter(n => n && typeof n.id === 'string' && n.id)
    .map(n => ({ id: n.id, name: String(n.displayName || n.id) }));
}

export async function fetch(credentials, notebookId, request) {
  return fetchNotebook(credentials, notebookId, request);
}

export async function fetchForSync(credentials, notebookId, request, fields) {
  return fetchNotebook(credentials, notebookId, request, fields || ['title', 'description']);
}

async function fetchNotebook(credentials, notebookId, request, syncFields) {
  const headers = graphHeaders(credentials);
  if (typeof notebookId !== 'string' || !notebookId) throw new Error('Choose what to import');
  const state = { pages: 0 };
  const limit = { max: MAX_ONENOTE_REQUESTS };
  const notebooks = await graphAll(`${GRAPH}/me/onenote/notebooks`, headers, request, state, { what: 'OneNote notebooks', ...limit });
  const notebook = notebooks.find(n => n && n.id === notebookId);
  if (!notebook) throw new Error('OneNote has no such notebook');
  const notebookPath = `${GRAPH}/me/onenote/notebooks/${id(notebookId)}`;
  const sectionsAt = path => graphAll(`${path}/sections`, headers, request, state, { what: 'OneNote sections', ...limit });
  const sections = await sectionsAt(notebookPath);
  const identity = (item, seen) => {
    const value = item?.id;
    if (typeof value !== 'string' || !value.trim() || value === '.' || value === '..' || seen.has(value)) {
      throw new Error('OneNote returned a missing or repeated identity');
    }
    seen.add(value);
  };
  if (syncFields) {
    const groupsAt = path => graphAll(`${path}/sectionGroups`, headers, request, state,
      { what: 'OneNote section groups', ...limit });
    const groups = await groupsAt(notebookPath);
    const groupIds = new Set();
    for (const group of groups) {
      identity(group, groupIds);
      const path = `${GRAPH}/me/onenote/sectionGroups/${id(group.id)}`;
      for (const section of await sectionsAt(path)) sections.push(section);
      for (const child of await groupsAt(path)) groups.push(child);
    }
    const sectionIds = new Set();
    for (const section of sections) identity(section, sectionIds);
  }
  const pageIds = new Set();
  const includeContent = !syncFields || syncFields.includes('description');
  let total = 0;
  const out = [];
  for (const section of sections.filter(s => s && typeof s.id === 'string')) {
    const query = '$select=id,title,level,order,createdDateTime' + (syncFields ? '&pagelevel=true' : '');
    const pages = await graphAll(`${GRAPH}/me/onenote/sections/${id(section.id)}/pages?${query}`,
      headers, request, state, { what: 'OneNote pages', ...limit });
    if (syncFields) for (const page of pages) identity(page, pageIds);
    total += pages.length;
    if (total > MAX_ONENOTE_PAGES) throw new Error(`OneNote has more than ${MAX_ONENOTE_PAGES} pages in this notebook`);
    const withContent = [];
    for (const page of pages.filter(p => p && typeof p.id === 'string')) {
      let content = '';
      if (includeContent) {
        state.pages += 1;
        if (state.pages > MAX_ONENOTE_REQUESTS) throw new Error(`more than ${MAX_ONENOTE_REQUESTS} requests to OneNote`);
        // The API request answers page HTML as a string.
        content = await request(`${GRAPH}/me/onenote/pages/${id(page.id)}/content`,
          { method: 'GET', headers: { ...headers, Accept: 'text/html' } });
        if (syncFields && typeof content !== 'string') throw new Error('OneNote did not return page content');
      }
      withContent.push({ id: page.id, title: String(page.title || ''), level: Number(page.level) || 0, order: Number(page.order) || 0,
        createdDateTime: page.createdDateTime || '', content: typeof content === 'string' ? content : '' });
    }
    out.push({ id: section.id, displayName: String(section.displayName || ''), pages: withContent });
  }
  return { onenote: true, notebooks: [{ id: notebook.id, displayName: String(notebook.displayName || ''), sections: out }] };
}
