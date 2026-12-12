#!/usr/bin/env node
import { pathToFileURL } from 'node:url';
import { fetch as fetchBoard, fetchForSync, list, listSyncFizzyColumns } from '../../models/lib/apiImport/fizzyapi.js';
import { parseFizzyApi } from '../../models/lib/fizzyApiFormat.js';

async function request(url, { method, headers, pagination }) {
  const response = await fetch(url, { method, headers, redirect: 'error', signal: AbortSignal.timeout(30000) });
  if (!response.ok) {
    const error = new Error('Fizzy returned a failed response.');
    error.status = response.status;
    throw error;
  }
  const data = await response.json();
  return pagination === 'link' ? { data, link: response.headers.get('Link') } : data;
}

export default async function run({ log = console.log } = {}) {
  const url = process.env.WEKAN_LIVE_FIZZY_URL?.trim();
  const token = process.env.WEKAN_LIVE_FIZZY_TOKEN?.trim();
  const id = process.env.WEKAN_LIVE_FIZZY_BOARD?.trim();
  if (!url || !token || !id) {
    log('SKIP fizzyapi-import: set WEKAN_LIVE_FIZZY_URL, WEKAN_LIVE_FIZZY_TOKEN and WEKAN_LIVE_FIZZY_BOARD');
    return 'skipped';
  }
  const credentials = { url, token };
  const read = promise => promise.catch(() => {
    throw new Error('Fizzy could not read the configured board. Check the account URL and token access.');
  });
  const boards = await read(list(credentials, request));
  if (!boards.some(board => board.id === id)) throw new Error('Fizzy discovery did not return the configured board.');
  const fields = ['title', 'checklists', 'comments', 'people'];
  const snapshot = await read(fetchBoard(credentials, id, request, fields));
  const parsed = parseFizzyApi(snapshot, fields);
  if (!snapshot.tasks.some(card => card.closed === true) ||
      !snapshot.tasks.some(card => card.postponed === true) ||
      !snapshot.tasks.some(card => card.closed === false && card.postponed !== true && card.column?.id)) {
    throw new Error('Use a board with a closed card, a postponed card, and an open card assigned to a column.');
  }
  if (!parsed.tasks.some(card => card.fizzySteps?.length) ||
      !parsed.tasks.some(card => card.comments?.length) ||
      !parsed.tasks.some(card => card.assignees?.length)) {
    throw new Error('Use a board that returns at least one step, comment, and assignee.');
  }
  const column = snapshot.columns.find(column => snapshot.tasks.some(card => card.column?.id === column.id));
  const choices = await read(listSyncFizzyColumns(credentials, id, request));
  const target = column && id + '/' + column.id;
  if (!choices.some(choice => choice.id === target)) throw new Error('Column discovery did not return the populated column.');
  const scoped = await read(fetchForSync(credentials, target, request, ['title']));
  const matches = new Set(snapshot.tasks.filter(card => card.column?.id === column.id).map(card => card.id));
  if (scoped.tasks.length !== matches.size || scoped.tasks.some(card => !matches.has(card.id))) {
    throw new Error('The scoped read differed from the board snapshot. Retry with a stable board.');
  }
  log('PASS fizzyapi-import: verified card states, steps, comments, assignees and a column-scoped read');
  return 'passed';
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  run().then(result => { process.exitCode = result === 'skipped' ? 2 : 0; }, error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
