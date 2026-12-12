import assert from 'node:assert/strict';
import { list, fetch as fetchBoard, fetchForSync, listSyncFocalboardColumns } from '../../models/lib/apiImport/focalboardapi.js';
import { parseFocalboardApi } from '../../models/lib/focalboardFormat.js';
import { planListSyncReconcile } from '../../models/lib/listSyncReconcile.js';

async function request(url, { method, headers }) {
  const response = await fetch(url, { method, headers, redirect: 'error', signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error('Focalboard answered HTTP ' + response.status);
  return response.json();
}

export default async function run({ log = console.log, readRequest = request, env = process.env } = {}) {
  const { WEKAN_LIVE_FOCALBOARD_URL: url, WEKAN_LIVE_FOCALBOARD_TOKEN: token,
    WEKAN_LIVE_FOCALBOARD_BOARD: boardId } = env;
  if (!url || !token || !boardId) {
    log('SKIP focalboardapi-import: set WEKAN_LIVE_FOCALBOARD_URL, WEKAN_LIVE_FOCALBOARD_TOKEN and WEKAN_LIVE_FOCALBOARD_BOARD');
    return 'skipped';
  }

  const credentials = { url, token };
  const boards = await list(credentials, readRequest);
  assert.ok(boards.some(board => board.id === boardId), 'The configured board must appear in board discovery');
  const data = await fetchBoard(credentials, boardId, readRequest);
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
  const choices = await listSyncFocalboardColumns(credentials, boardId, readRequest);
  const emptyColumn = choices.find(({ id }) => id.endsWith('/~'));
  assert.ok(emptyColumn, 'The board must have an unassigned column mapping');
  const [, propertyId] = emptyColumn.id.split('/');
  const activeIds = new Set(imported.map(task => task.externalId));
  const activeBlocks = data.blocks.filter(block => activeIds.has(block.id));
  const properties = data.board.cardProperties || [];
  const primary = properties.find(property => property.id === propertyId);
  const primaryNames = new Map(primary.options.map(option => [option.id, option.value]));
  const matches = (id, block) => {
    const [, fieldId, optionId] = id.split('/');
    const value = block.fields?.properties?.[fieldId];
    if (optionId === '~') return value == null || value === '' || (Array.isArray(value) && !value.length);
    return Array.isArray(value) ? value.includes(optionId) : value === optionId;
  };
  const populated = choices.filter(({ id }) => activeBlocks.some(block => matches(id, block)));
  const primaryOptions = populated.filter(({ id }) => id.split('/')[1] === propertyId && !id.endsWith('/~'));
  const nameOf = ({ id }) => primaryNames.get(id.split('/')[2]);
  const sameName = primaryOptions.find((choice, index) =>
    primaryOptions.slice(index + 1).some(other => nameOf(other) === nameOf(choice)));
  assert.ok(sameName, 'Use two columns with the same name and at least one card in each');
  const namesakes = primaryOptions.filter(choice => nameOf(choice) === nameOf(sameName));
  assert.equal(new Set(namesakes.map(({ name }) => name)).size, namesakes.length,
    'The picker must distinguish columns with the same source name');

  const secondary = populated.find(({ id }) => {
    const [, fieldId, optionId] = id.split('/');
    return fieldId !== propertyId && optionId !== '~' && activeBlocks.some(block => !matches(id, block));
  });
  assert.ok(secondary, 'Use a secondary select or multi-select value that matches only some cards');
  for (const { id } of [...namesakes, emptyColumn, secondary]) {
    const expected = activeBlocks.filter(block => matches(id, block)).map(block => block.id).sort();
    assert.ok(expected.length, 'Use a board with at least one unassigned card');
    const scoped = parseFocalboardApi(await fetchForSync(credentials, id, readRequest)).tasks;
    assert.deepEqual(scoped.map(task => task.externalId).sort(), expected,
      'The selected property and option must return only the matching cards from the stable board snapshot');
  }
  log('PASS focalboardapi-import: verified board discovery, field parsing, Sync planning and column mappings for ' + externalTasks.length + ' cards');
  return 'passed';
}
