#!/usr/bin/env node
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { list, fetch as fetchCollection } from '../../models/lib/apiImport/zenkit.js';
import { parseZenkit } from '../../models/lib/externalParsers.js';
import { validateListSyncTasks } from '../../models/lib/listSyncReconcile.js';

export default async function run({ log = console.log } = {}) {
  const token = process.env.WEKAN_LIVE_ZENKIT_TOKEN;
  const collection = process.env.WEKAN_LIVE_ZENKIT_COLLECTION;
  if (!token || !collection) {
    log('SKIP zenkit-import: set WEKAN_LIVE_ZENKIT_TOKEN and WEKAN_LIVE_ZENKIT_COLLECTION');
    return 'skipped';
  }

  let pages = 0;
  async function request(url, { method, headers, body }) {
    const response = await fetch(url, {
      method,
      headers: { ...headers, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      redirect: 'error',
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok) throw new Error(`Zenkit answered HTTP ${response.status}`);
    if (method === 'POST') pages += 1;
    return response.json();
  }

  const credentials = { token };
  const collections = await list(credentials, request);
  assert.ok(collections.some(({ id }) => id === collection), 'The configured collection must appear in the API list');
  const data = await fetchCollection(credentials, collection, request);
  assert.ok(pages > 1 && data.entries.length > 100, 'Use a collection with more than 100 entries');
  const imported = parseZenkit(data);
  const synced = parseZenkit(data, { syncFields: ['dueDate', 'startDate', 'labels'] });
  validateListSyncTasks(synced.tasks);
  assert.ok(synced.tasks.length > 100, 'The fixture must have more than 100 active entries');
  assert.ok(imported.tasks.length === synced.tasks.length &&
    imported.tasks.every((task, index) => task.externalId === synced.tasks[index].externalId),
  'Import and Sync must identify the same active entries');
  log(`PASS zenkit-import: ${pages} pages and ${synced.tasks.length} active entries with stable IDs`);
  return 'passed';
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  run().then(result => process.exit(result === 'skipped' ? 2 : 0), error => {
    console.error(error.message || error);
    process.exit(1);
  });
}
