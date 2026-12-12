#!/usr/bin/env node
import { pathToFileURL } from 'node:url';
import { fetchForSync, list } from '../../models/lib/apiImport/trellolist.js';

async function request(url, options) {
  const response = await fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(30000) });
  if (!response.ok) {
    const error = new Error('Trello returned a failed response.');
    error.status = response.status;
    throw error;
  }
  return response.json();
}

export default async function run({ log = console.log } = {}) {
  const key = process.env.WEKAN_LIVE_TRELLO_KEY?.trim();
  const token = process.env.WEKAN_LIVE_TRELLO_TOKEN?.trim();
  const id = process.env.WEKAN_LIVE_TRELLO_LIST?.trim().toLowerCase();
  if (!key || !token || !id) {
    log('SKIP trello-members: set WEKAN_LIVE_TRELLO_KEY, WEKAN_LIVE_TRELLO_TOKEN and WEKAN_LIVE_TRELLO_LIST');
    return 'skipped';
  }
  const credentials = { key, token };
  const read = promise => promise.catch(() => {
    throw new Error('Trello could not read the configured list. Check the key, token and list access.');
  });
  const lists = await read(list(credentials, request));
  if (!lists.some(item => item.id === id)) throw new Error('Trello discovery did not return the configured open list.');
  let owner;
  const snapshot = await read(fetchForSync(credentials, id, async (url, options) => {
    const value = await request(url, options);
    if (new URL(url).pathname === '/1/members/me') owner = value;
    return value;
  }, ['trelloPeople']));
  const email = owner?.email?.trim().toLowerCase();
  if (!owner?.id || !email) throw new Error('Use a token with account scope and a task assigned to the token owner.');
  const active = snapshot.cards.filter(card => !card.closed && snapshot.memberSnapshots.has(card.id));
  const ownerOnly = active.find(card => card.idMembers.length === 1 && card.idMembers[0] === owner.id);
  const otherOnly = active.find(card => card.idMembers.length > 0 && !card.idMembers.includes(owner.id));
  const unassigned = active.find(card => card.idMembers.length === 0);
  if (!ownerOnly || !otherOnly || !unassigned) {
    throw new Error('Use a list with owner-only, other-member-only and unassigned cards.');
  }
  const own = snapshot.memberSnapshots.get(ownerOnly.id);
  const other = snapshot.memberSnapshots.get(otherOnly.id);
  const empty = snapshot.memberSnapshots.get(unassigned.id);
  if (!own.complete || own.emails.length !== 1 || own.emails[0] !== email ||
      other.complete || other.emails.length || !empty.complete || empty.emails.length) {
    throw new Error('Trello member Sync did not distinguish visible, unavailable and empty assignments.');
  }
  log('PASS trello-members: verified visible owner, unavailable members and explicit unassignment');
  return 'passed';
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  run().then(result => { process.exitCode = result === 'skipped' ? 2 : 0; }, error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
