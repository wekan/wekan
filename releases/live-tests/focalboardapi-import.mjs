import assert from 'node:assert/strict';
import { list, fetch as fetchBoard } from '../../models/lib/apiImport/focalboardapi.js';
import { parseFocalboardApi } from '../../models/lib/focalboardFormat.js';
import { planListSyncReconcile } from '../../models/lib/listSyncReconcile.js';

export default async function run({ log = console.log } = {}) {
  const { WEKAN_LIVE_FOCALBOARD_URL: url, WEKAN_LIVE_FOCALBOARD_TOKEN: token,
    WEKAN_LIVE_FOCALBOARD_BOARD: boardId } = process.env;
  if (!url || !token || !boardId) {
    log('SKIP focalboardapi-import: set WEKAN_LIVE_FOCALBOARD_URL, WEKAN_LIVE_FOCALBOARD_TOKEN and WEKAN_LIVE_FOCALBOARD_BOARD');
    return 'skipped';
  }

  async function request(url, { method, headers }) {
    const response = await fetch(url, { method, headers, redirect: 'error', signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw new Error('Focalboard answered HTTP ' + response.status);
    return response.json();
  }

  const credentials = { url, token };
  const boards = await list(credentials, request);
  assert.ok(boards.some(board => board.id === boardId), 'The configured board must appear in board discovery');
  const data = await fetchBoard(credentials, boardId, request);
  const imported = parseFocalboardApi(data).tasks;
  const externalTasks = parseFocalboardApi(data, {
    syncFields: ['startDate', 'dueDate', 'labels', 'checklists'],
  }).tasks;
  assert.ok(externalTasks.some(task => task.dueDate && task.focalboardLabels?.length &&
    task.focalboardChecklist?.some(item => item.isFinished)),
  'Use a board with a card containing a date, a select label and a completed checkbox');
  assert.ok(imported.length === externalTasks.length &&
    imported.every((task, index) => task.externalId === externalTasks[index].externalId),
  'Import and Sync must identify the same active cards');

  const [task] = externalTasks;
  const existingCards = [{ _id: 'existing-card', syncExternalId: task.externalId, title: task.title + ' (previous)' }];
  const plan = planListSyncReconcile({ externalTasks, existingCards });
  assert.equal(plan.toCreate.length, externalTasks.length - 1);
  assert.equal(plan.toUpdate.length, 1);
  assert.equal(plan.toUpdate[0].cardId, existingCards[0]._id);
  assert.ok(plan.toUpdate[0].changes.title === task.title, 'Sync must plan a title update on the matching card');
  log('PASS focalboardapi-import: verified board discovery, field parsing and Sync planning for ' + externalTasks.length + ' cards');
  return 'passed';
}
