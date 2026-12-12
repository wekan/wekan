#!/usr/bin/env node
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { list, fetch as fetchCollection, fetchForSync, listSyncZenkitStages, zenkitStageElement } from '../../models/lib/apiImport/zenkit.js';
import { parseZenkit } from '../../models/lib/externalParsers.js';
import { validateListSyncTasks } from '../../models/lib/listSyncReconcile.js';

async function request(url, { method, headers, body }) {
  const response = await fetch(url, {
    method,
    headers: { ...headers, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
    redirect: 'error',
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw new Error(`Zenkit answered HTTP ${response.status}`);
  return response.json();
}

export default async function run({ log = console.log, readRequest = request, env = process.env } = {}) {
  const token = env.WEKAN_LIVE_ZENKIT_TOKEN;
  const collection = env.WEKAN_LIVE_ZENKIT_COLLECTION;
  if (!token || !collection) {
    log('SKIP zenkit-import: set WEKAN_LIVE_ZENKIT_TOKEN and WEKAN_LIVE_ZENKIT_COLLECTION');
    return 'skipped';
  }

  let pages = 0;
  const read = (url, options) => {
    if (options.method === 'POST') pages += 1;
    return readRequest(url, options);
  };

  const credentials = { token };
  const collections = await list(credentials, read);
  assert.ok(collections.some(({ id }) => id === collection), 'The configured collection must appear in the API list');
  const data = await fetchCollection(credentials, collection, read);
  assert.ok(pages > 1 && data.entries.length > 100, 'Use a collection with more than 100 entries');
  const imported = parseZenkit(data);
  const syncFields = ['dueDate', 'startDate', 'labels', 'subtasks', 'dependencies'];
  const synced = parseZenkit(data, { syncFields });
  validateListSyncTasks(synced.tasks);
  assert.ok(synced.tasks.length > 100, 'The fixture must have more than 100 active entries');
  assert.ok(imported.tasks.length === synced.tasks.length &&
    imported.tasks.every((task, index) => task.externalId === synced.tasks[index].externalId),
  'Import and Sync must identify the same active entries');
  const byId = new Map(imported.tasks.map(task => [task.externalId, task]));
  const parents = synced.tasks.filter(task => task.parent_ref && byId.has(task.parent_ref));
  assert.ok(parents.length && parents.every(task => task.parent_ref === byId.get(task.externalId).parent_ref),
    'Use a collection with an active parent and child whose link survives Sync parsing');
  const dependencies = synced.tasks.filter(task => task.dependencies?.length);
  assert.ok(dependencies.length && dependencies.every(task =>
    task.dependencies.every(link => byId.has(link.ref) && byId.get(task.externalId).dependencies?.some(
      importedLink => importedLink.ref === link.ref && importedLink.type === link.type))),
  'Use a collection with a dependency between two active entries');
  assert.ok(synced.tasks.some(task => task.zenkitLabels?.length && task.dueDate),
    'Use a collection with an active entry that has a label and a due date');
  const stage = zenkitStageElement(data.elements);
  const choices = await listSyncZenkitStages(credentials, collection, readRequest);
  const active = data.entries.filter(entry => byId.has(entry.uuid));
  const matches = (entry, field, id) => {
    const categories = entry[field + '_categories_sort'];
    return Array.isArray(categories) && (id === '~'
      ? !categories.length : categories.some(category => category?.id === Number(id)));
  };
  assert.ok(stage && Array.isArray(stage.elementData?.predefinedCategories),
    'Use a collection with a Stage field and predefined categories');
  const populated = stage.elementData.predefinedCategories.filter(category =>
    active.some(entry => matches(entry, stage.uuid, String(category.id))));
  const sameName = populated.find((category, index) =>
    populated.slice(index + 1).some(other => other.name.trim() === category.name.trim()));
  assert.ok(sameName, 'Use two same-name stages with at least one entry in each');
  const namesakes = populated.filter(category => category.name.trim() === sameName.name.trim())
    .map(category => [stage.uuid, String(category.id)]);
  const namesakeKeys = namesakes.map(target => [collection, ...target].join('/'));
  assert.equal(new Set(choices.filter(choice => namesakeKeys.includes(choice.id)).map(choice => choice.name)).size,
    namesakes.length, 'Same-name stages must have distinct picker labels');

  const secondary = choices.find(({ id: key }) => {
    const [, field, id] = key.split('/');
    return field !== stage.uuid && id !== '~' &&
      active.some(entry => matches(entry, field, id)) && active.some(entry => !matches(entry, field, id));
  });
  assert.ok(secondary, 'Use a secondary category that matches only some active entries');
  const targets = [...namesakes, [stage.uuid, '~'], secondary.id.split('/').slice(1)];
  for (const [field, id] of targets) {
    const key = [collection, field, id].join('/');
    assert.ok(choices.some(choice => choice.id === key), 'The category must be discoverable by ID');
    const expected = active.filter(entry => matches(entry, field, id)).map(entry => entry.uuid).sort();
    assert.ok(expected.length, 'Use a collection with at least one explicitly empty stage');
    const scoped = await fetchForSync(credentials, key, readRequest);
    const parsed = parseZenkit(scoped, { syncFields, stageTarget: scoped.stageTarget });
    validateListSyncTasks(parsed.tasks);
    assert.deepEqual(parsed.tasks.map(task => task.externalId).sort(), expected,
      'The selected category must match the complete collection snapshot');
  }
  log(`PASS zenkit-import: ${pages} pages and ${synced.tasks.length} active entries with stable IDs, dates, labels, task links and stage mappings`);
  return 'passed';
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  run().then(result => process.exit(result === 'skipped' ? 2 : 0), error => {
    console.error(error.message || error);
    process.exit(1);
  });
}
