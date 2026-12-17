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

export default async function run({ log = console.log, readRequest = request, env = process.env } = {}) {
  const url = env.WEKAN_LIVE_FIZZY_URL?.trim();
  const token = env.WEKAN_LIVE_FIZZY_TOKEN?.trim();
  const id = env.WEKAN_LIVE_FIZZY_BOARD?.trim();
  if (!url || !token || !id) {
    log('SKIP fizzyapi-import: set WEKAN_LIVE_FIZZY_URL, WEKAN_LIVE_FIZZY_TOKEN and WEKAN_LIVE_FIZZY_BOARD');
    return 'skipped';
  }
  const credentials = { url, token };
  const read = promise => promise.catch(() => {
    throw new Error('Fizzy could not read the configured board. Check the account URL and token access.');
  });
  const boards = await read(list(credentials, readRequest));
  if (!boards.some(board => board.id === id)) throw new Error('Fizzy discovery did not return the configured board.');
  const fields = ['title', 'checklists', 'comments', 'people'];
  const attachmentCardId = env.WEKAN_LIVE_FIZZY_ATTACHMENT_CARD?.trim();
  if (attachmentCardId) fields.push('attachments');
  const verifyCapped = env.WEKAN_LIVE_FIZZY_VERIFY_CAPPED_ASSIGNEES === '1';
  const snapshot = await read(verifyCapped
    ? fetchForSync(credentials, id, readRequest, [...fields, 'fizzyPeople'])
    : fetchBoard(credentials, id, readRequest, fields));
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
  if (verifyCapped && !parsed.tasks.some(card => {
    const assignment = snapshot.memberSnapshots?.get(card.externalId);
    return card.assignees?.length > 5 && assignment?.complete === false && assignment.emails.length > 5;
  })) {
    throw new Error('Use a card with more than five visible assignees and confirm that the token can read board access and assignee filters.');
  }
  if (verifyCapped) log('  ok - capped assignees are discovered while the member snapshot remains incomplete');
  const attachmentCard = attachmentCardId && snapshot.tasks.find(card => card.id === attachmentCardId);
  if (attachmentCardId && ((attachmentCard?.column !== null && !attachmentCard?.column?.id) ||
      !parsed.tasks.find(task => task.externalId === attachmentCardId)?.attachments?.length)) {
    throw new Error('Use an attached Fizzy card in a mapped column of the configured board.');
  }
  const columnId = attachmentCard
    ? (attachmentCard.column === null ? '~' : attachmentCard.column.id)
    : snapshot.columns.find(column => snapshot.tasks.some(card => card.column?.id === column.id))?.id;
  const choices = await read(listSyncFizzyColumns(credentials, id, readRequest));
  const target = id + '/' + columnId;
  if (!choices.some(choice => choice.id === target)) throw new Error('Column discovery did not return the populated column.');
  const scoped = await read(fetchForSync(credentials, target, readRequest, attachmentCardId ? ['title', 'attachments'] : ['title']));
  const matches = new Set(snapshot.tasks.filter(card => columnId === '~' ? card.column === null : card.column?.id === columnId).map(card => card.id));
  if (scoped.tasks.length !== matches.size || scoped.tasks.some(card => !matches.has(card.id))) {
    throw new Error('The scoped read differed from the board snapshot. Retry with a stable board.');
  }
  if (attachmentCard) {
    const scopedCard = scoped.tasks.find(card => card.id === attachmentCardId);
    const paths = card => (card?.attachments || []).map(file => file.path).sort();
    const expected = paths(attachmentCard);
    const actual = paths(scopedCard);
    if (expected.length !== actual.length || expected.some((path, index) => path !== actual[index])) {
      throw new Error('The scoped read differed from the board attachment inventory. Retry with a stable card.');
    }
    log('  ok - board and mapped column reads returned the same attachment inventory');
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
