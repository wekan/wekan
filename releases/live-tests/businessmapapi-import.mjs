import { isDeepStrictEqual } from 'node:util';
import { fetch as fetchBoard, fetchForSync, list, listSyncBusinessmapColumns } from '../../models/lib/apiImport/businessmapapi.js';
import { parseBusinessmapApi } from '../../models/lib/businessmapApiFormat.js';
import { validateListSyncTasks } from '../../models/lib/listSyncReconcile.js';

async function readOnly(url, { method, headers }) {
  if (method !== 'GET') throw new Error('Expected a read-only request.');
  try {
    const response = await fetch(url, { headers, redirect: 'error', signal: AbortSignal.timeout(30000) });
    if (response.ok) return await response.json();
  } catch {
    // Network and JSON errors may contain private account data.
  }
  throw new Error('Businessmap read failed. Check board access and API credentials.');
}

export default async function run({ env = process.env, request = readOnly, log = console.log } = {}) {
  const url = env.WEKAN_LIVE_BUSINESSMAP_URL?.trim();
  const token = env.WEKAN_LIVE_BUSINESSMAP_TOKEN?.trim();
  const id = env.WEKAN_LIVE_BUSINESSMAP_BOARD?.trim();
  if (!url || !token || !id) {
    log('SKIP businessmapapi-import: set WEKAN_LIVE_BUSINESSMAP_URL, WEKAN_LIVE_BUSINESSMAP_TOKEN and WEKAN_LIVE_BUSINESSMAP_BOARD');
    return 'skipped';
  }
  const credentials = { url, token };
  const fields = ['title', 'dueDate', 'dueComplete', 'labels', 'checklists', 'subtasks', 'dependencies', 'comments'];
  const boards = await list(credentials, request);
  if (!boards.some(board => board.id === id)) throw new Error('The board was missing from Businessmap discovery.');
  let pages = 0;
  const snapshot = await fetchBoard(credentials, id, (address, options) => {
    if (new URL(address).searchParams.get('state') === 'active') pages++;
    return request(address, options);
  }, fields);
  const imported = parseBusinessmapApi(snapshot, fields);
  const active = imported.tasks.filter(task => !task.archived);
  validateListSyncTasks(active);
  if (pages < 2 || !imported.tasks.some(task => task.archived) ||
      new Set(active.map(task => task.swimlane_name)).size < 2 ||
      !active.some(task => task.dueComplete) || !active.some(task => task.tags?.length) ||
      !active.some(task => task.comments?.some(comment => comment.text)) ||
      !active.some(task => task.businessmapSubtasks?.length) || !active.some(task => task.parent_ref) ||
      !active.some(task => task.dependencies?.length)) {
    throw new Error('Use a multipage board with multiple lanes, archived and completed cards, tags, comments, subtasks, parents and dependencies.');
  }
  const groups = new Map();
  const columns = new Map();
  for (const card of snapshot.tasks) {
    if (card.archived) continue;
    const column = String(card.column_id);
    const name = snapshot.board.columns?.[column]?.name?.trim();
    if (!name) throw new Error('An active Businessmap card has no named column.');
    if (!columns.has(column)) {
      const ids = new Set();
      columns.set(column, ids);
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name).push({ key: id + '/' + column, ids });
    }
    columns.get(column).add(String(card.card_id));
  }
  const pair = [...groups.values()].find(group => group.length >= 2)?.slice(0, 2);
  if (!pair) throw new Error('Use two populated columns sharing a name.');
  const choices = await listSyncBusinessmapColumns(credentials, id, request);
  const names = pair.map(({ key }) => choices.find(choice => choice.id === key)?.name);
  if (!names.every(Boolean) || names[0] === names[1]) throw new Error('Column mappings are missing or ambiguous.');
  const byId = new Map(active.map(task => [task.externalId, task]));
  for (const { key, ids } of pair) {
    const scoped = parseBusinessmapApi(await fetchForSync(credentials, key, request, fields), fields);
    validateListSyncTasks(scoped.tasks);
    if (scoped.tasks.length !== ids.size || scoped.tasks.some(task => {
      const original = byId.get(task.externalId);
      // A column read cannot establish a parent outside that column.
      return !original || !ids.has(task.externalId) ||
        (ids.has(original.parent_ref) && task.parent_ref !== original.parent_ref) ||
        ['title', 'swimlane_name', 'dueDate', 'dueComplete', 'tags', 'comments', 'businessmapSubtasks', 'dependencies']
          .some(field => !isDeepStrictEqual(task[field], original[field]));
    })) throw new Error('Businessmap column data differs from the board import. Check visibility and concurrent edits.');
  }
  log('PASS businessmapapi-import: both mapped columns agree with the board import.');
  return 'passed';
}
