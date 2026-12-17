#!/usr/bin/env node
// Live test: the Microsoft OneNote import against Microsoft Graph. Read-only: it
// lists what the signed-in account can import, fetches the selected notebook (defaulting to the first) the way
// the import page does (models/lib/apiImport/onenote.js) and reads the result
// with WeKan's parser (models/lib/onenoteApiFormat.js). Nothing is written to
// Microsoft. Human-run, from build.sh / build.bat → Tests → Live tests, or
// directly:
//
//   WEKAN_LIVE_ONENOTE_TOKEN=... node releases/live-tests/onenote-import.mjs
//
//   WEKAN_LIVE_ONENOTE_TOKEN   a Microsoft Graph access token with Notes.Read
//                           (Graph Explorer → sign in → Access token)
//
// Exit 0: passed, 1: failed, 2: skipped (no token).
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

// As the contract in models/lib/apiImportServices.js: parsed JSON (the text
// itself when a text type was asked for), or an Error with .status. No
// redirects: the token stays with Graph.
async function request(url, { method = 'GET', headers = {}, body } = {}) {
  if (method !== 'GET' || body !== undefined) throw new Error('Expected a read-only Graph request.');
  try {
    const response = await fetch(url, { method, headers, redirect: 'error', signal: AbortSignal.timeout(30000) });
    if (response.ok) return /^text\//i.test(String(headers.Accept || '')) ? await response.text() : await response.json();
  } catch {
    // Network and JSON errors can contain private notebook data.
  }
  throw new Error('OneNote read failed. Check the Graph token and notebook access.');
}

export default async function run({ log = console.log, env = process.env, readRequest = request } = {}) {
  const token = env.WEKAN_LIVE_ONENOTE_TOKEN;
  if (!token) {
    log('SKIP onenote-import: no WEKAN_LIVE_ONENOTE_TOKEN (a Microsoft Graph token with Notes.Read)');
    return 'skipped';
  }
  const client = await import(pathToFileURL(path.join(ROOT, 'models/lib/apiImport/onenote.js')).href);
  const { parseOnenoteApi } = await import(pathToFileURL(path.join(ROOT, 'models/lib/onenoteApiFormat.js')).href);
  const check = (ok, what) => {
    if (!ok) throw new Error(`FAILED: ${what}`);
    log(`  ok - ${what}`);
  };

  log('onenote-import: https://graph.microsoft.com/v1.0');
  const credentials = { token };
  const items = await client.list(credentials, readRequest);
  const notebookId = env.WEKAN_LIVE_ONENOTE_NOTEBOOK?.trim() || items[0]?.id;
  const sectionId = env.WEKAN_LIVE_ONENOTE_SECTION?.trim();
  const pageId = env.WEKAN_LIVE_ONENOTE_PAGE?.trim();
  const copyId = env.WEKAN_LIVE_ONENOTE_COPY?.trim();
  check(items.some(item => item.id === notebookId), 'the notebook is visible in discovery');
  if (Boolean(sectionId) !== Boolean(pageId) || (copyId && (!pageId || copyId === pageId))) {
    throw new Error('Set section and page IDs together and use a distinct ID for the optional copy.');
  }
  const data = await client.fetch(credentials, notebookId, readRequest);
  const board = parseOnenoteApi(data);
  check(board.columns.length > 0 && board.tasks.length > 0, 'the notebook reads as a populated board');
  check(board.tasks.every(task => board.columns.some(column => column.title === task.column_name)), 'every card is in a list that exists');
  if (sectionId) {
    const target = notebookId + '/' + sectionId;
    const choices = await client.listSyncOneNoteSections(credentials, notebookId, readRequest);
    const choice = choices.find(item => item.id === target);
    check(choice && choices.filter(item => item.name === choice.name).length === 1,
      'the selected section has a unique mapping');
    const scoped = await client.fetchForSync(credentials, target, readRequest, ['title', 'description', 'subtasks']);
    const tasks = parseOnenoteApi(scoped, { forSync: true }).tasks;
    const imported = new Map(board.tasks.filter(task => task.column_name === choice.name)
      .map(task => [task.externalId, task]));
    check(imported.has(pageId), 'the original Graph page ID is in the expected section');
    if (copyId) check(imported.has(copyId), 'the copy has its own Graph ID in the expected section');
    check(tasks.length === imported.size && tasks.every(task => {
      const original = imported.get(task.externalId);
      return original && task.title === original.title && task.description === original.description &&
        task.parent_ref === (original.parent_ref ?? null);
    }), 'page IDs, titles, content and parent links agree in the notebook and section');
  }
  log('PASS onenote-import');
  return 'passed';
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  run().then(result => process.exit(result === 'skipped' ? 2 : 0), error => { console.error(error.message || error); process.exit(1); });
}
