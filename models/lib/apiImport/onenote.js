// Microsoft OneNote through Microsoft Graph (models/lib/apiImportServices.js):
// the member's notebooks, and one notebook's sections and pages with each
// page's HTML, as the JSON models/lib/onenoteApiFormat.js reads. Plain Node;
// `request` is passed in.
//
// The token is a Microsoft Graph access token with Notes.Read (Graph
// Explorer shows one). It goes only into the Authorization header of
// requests to graph.microsoft.com.
import sourceIdentity from '../listSyncSourceIdentity.js';
import { distinctTaskListTitles } from '../taskListTitles.js';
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

const { validOneNoteMappingId: mappingId } = sourceIdentity;

export async function listSyncOneNoteSections(credentials, notebookId, request) {
  if (!mappingId(notebookId)) throw new Error('Choose a OneNote notebook');
  const { sections, titles } = await readNotebookSections(notebookId, graphHeaders(credentials), request, { pages: 0 });
  return sections.filter(section => mappingId(section.id))
    .map(section => ({ id: notebookId + '/' + section.id, name: titles.get(section.id) }));
}

export async function fetchForSync(credentials, target, request, fields) {
  const [notebookId, sectionId, extra] = String(target || '').split('/');
  if (extra !== undefined || (sectionId !== undefined && (!mappingId(notebookId) || !mappingId(sectionId)))) {
    throw new Error('Choose a OneNote notebook or notebook/section');
  }
  return fetchNotebook(credentials, notebookId, request, fields || ['title', 'description'], sectionId);
}

function checkIdentity(item, seen) {
  const value = item?.id;
  if (typeof value !== 'string' || !value.trim() || value === '.' || value === '..' || seen.has(value)) {
    throw new Error('OneNote returned a missing or repeated identity');
  }
  seen.add(value);
}

async function readNotebookSections(notebookId, headers, request, state) {
  if (typeof notebookId !== 'string' || !notebookId) throw new Error('Choose what to import');
  const limit = { max: MAX_ONENOTE_REQUESTS };
  const notebooks = await graphAll(`${GRAPH}/me/onenote/notebooks`, headers, request, state, { what: 'OneNote notebooks', ...limit });
  const notebook = notebooks.find(n => n && n.id === notebookId);
  if (!notebook) throw new Error('OneNote has no such notebook');
  const notebookPath = `${GRAPH}/me/onenote/notebooks/${id(notebookId)}`;
  const sectionsAt = path => graphAll(`${path}/sections`, headers, request, state, { what: 'OneNote sections', ...limit });
  const sections = await sectionsAt(notebookPath);
  const groupsAt = path => graphAll(`${path}/sectionGroups`, headers, request, state,
    { what: 'OneNote section groups', ...limit });
  const groups = await groupsAt(notebookPath);
  const groupIds = new Set();
  for (const group of groups) {
    checkIdentity(group, groupIds);
    const path = `${GRAPH}/me/onenote/sectionGroups/${id(group.id)}`;
    for (const section of await sectionsAt(path)) sections.push(section);
    for (const child of await groupsAt(path)) groups.push(child);
  }
  const sectionIds = new Set();
  for (const section of sections) checkIdentity(section, sectionIds);
  const titles = distinctTaskListTitles(new Map(sections.map(section =>
    [section.id, String(section.displayName || '').trim() || section.id])));
  return { notebook, sections, titles };
}

async function fetchNotebook(credentials, notebookId, request, syncFields, sectionId) {
  const headers = graphHeaders(credentials);
  const state = { pages: 0 };
  const limit = { max: MAX_ONENOTE_REQUESTS };
  const { notebook, sections, titles } = await readNotebookSections(notebookId, headers, request, state);
  const selectedSections = sectionId ? sections.filter(section => section.id === sectionId) : sections;
  if (sectionId && !selectedSections.length) throw new Error('OneNote did not confirm the selected section');
  const pageIds = new Set();
  const includeContent = !syncFields || syncFields.includes('description');
  let total = 0;
  const out = [];
  for (const section of selectedSections.filter(s => s && typeof s.id === 'string')) {
    const query = '$select=id,title,level,order,createdDateTime&pagelevel=true';
    const pages = await graphAll(`${GRAPH}/me/onenote/sections/${id(section.id)}/pages?${query}`,
      headers, request, state, { what: 'OneNote pages', ...limit });
    for (const page of pages) checkIdentity(page, pageIds);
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
    out.push({ id: section.id, displayName: titles.get(section.id), pages: withContent });
  }
  return { onenote: true, notebooks: [{ id: notebook.id, displayName: String(notebook.displayName || ''), sections: out }] };
}
