#!/usr/bin/env node
// Live test: the Basecamp import against the real Basecamp API, read-only.
// Human-run, from build.sh / build.bat → Tests → Live tests, or directly:
//
//   node releases/live-tests/basecamp-import.mjs
//
// It lists the account's projects with WeKan's own client
// (models/lib/apiImport/basecamp.js), fetches the selected or first project and reads it with
// WeKan's parser (models/lib/basecampApiFormat.js). Nothing is written.
//
//   WEKAN_LIVE_BASECAMP_ACCOUNT   the account id (the number in the Basecamp address)
//   WEKAN_LIVE_BASECAMP_TOKEN     an OAuth 2 access token for that account
//   WEKAN_LIVE_BASECAMP_PROJECT   optional project ID
//   WEKAN_LIVE_BASECAMP_REQUIRE_BOTH_TOOLS=1 requires cards and to-dos
//   WEKAN_LIVE_BASECAMP_COMPARE_SYNC=1 compares a separate project Sync read
//   WEKAN_LIVE_BASECAMP_SYNC_MAPPING   optional column ID or todos/<list ID>
//   WEKAN_LIVE_BASECAMP_ATTACHMENT_TASK   optional task ID whose attachment metadata is compared
//   WEKAN_LIVE_BASECAMP_COMMENT_TASK   optional task ID whose discussion is compared
//   WEKAN_LIVE_BASECAMP_CHECKLIST_TASK   optional task ID whose checklist is compared
//   WEKAN_LIVE_BASECAMP_MEMBER_TASK   optional task ID whose assignee visibility is checked
//   WEKAN_LIVE_BASECAMP_MEMBER_VISIBILITY   visible, partial (mixed), or empty
//
// Exit 0: passed, 1: failed, 2: skipped (no account or token here).
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

// As the import page's request contract: the parsed JSON, or an Error with
// `.status`. No redirects, so the token never follows one elsewhere.
async function requestJson(url, { method = 'GET', headers = {}, body } = {}) {
  const response = await fetch(url, { method, headers, body, redirect: 'error', signal: AbortSignal.timeout(30000) });
  const text = await response.text();
  if (!response.ok) {
    const error = new Error(`${method} ${new URL(url).pathname}: HTTP ${response.status}`);
    error.status = response.status;
    throw error;
  }
  return text ? JSON.parse(text) : null;
}

export default async function run({ log = console.log, env = process.env, request = requestJson } = {}) {
  const account = (env.WEKAN_LIVE_BASECAMP_ACCOUNT || '').trim();
  const token = env.WEKAN_LIVE_BASECAMP_TOKEN || '';
  const projectId = (env.WEKAN_LIVE_BASECAMP_PROJECT || '').trim();
  const requireBothTools = env.WEKAN_LIVE_BASECAMP_REQUIRE_BOTH_TOOLS === '1';
  const mapping = (env.WEKAN_LIVE_BASECAMP_SYNC_MAPPING || '').trim();
  const attachmentTask = (env.WEKAN_LIVE_BASECAMP_ATTACHMENT_TASK || '').trim();
  const memberTask = (env.WEKAN_LIVE_BASECAMP_MEMBER_TASK || '').trim();
  const memberVisibility = (env.WEKAN_LIVE_BASECAMP_MEMBER_VISIBILITY || 'visible').trim();
  const checklistTask = (env.WEKAN_LIVE_BASECAMP_CHECKLIST_TASK || '').trim();
  const commentTask = (env.WEKAN_LIVE_BASECAMP_COMMENT_TASK || '').trim();
  const compareSync = Boolean(mapping || attachmentTask || memberTask || checklistTask || commentTask) || env.WEKAN_LIVE_BASECAMP_COMPARE_SYNC === '1';
  if (!account || !token) {
    log('SKIP basecamp-import: set WEKAN_LIVE_BASECAMP_ACCOUNT and WEKAN_LIVE_BASECAMP_TOKEN');
    return 'skipped';
  }
  const check = (ok, what) => {
    if (!ok) throw new Error(`FAILED: ${what}`);
    log(`  ok - ${what}`);
  };
  if (mapping) check(/^(?:todos\/)?[1-9]\d{0,19}$/.test(mapping), 'the mapping is a column ID or todos/<list ID>');
  if (attachmentTask) check(/^[1-9]\d{0,19}$/.test(attachmentTask), 'the attachment task is a numeric ID');
  if (checklistTask) check(/^[1-9]\d{0,19}$/.test(checklistTask), 'the checklist task is a numeric ID');
  if (commentTask) check(/^[1-9]\d{0,19}$/.test(commentTask), 'the comment task is a numeric ID');
  if (memberTask) {
    check(/^[1-9]\d{0,19}$/.test(memberTask), 'the assignee task is a numeric ID');
    check(['visible', 'partial', 'empty'].includes(memberVisibility), 'the expected assignee visibility is configured');
  }
  const client = await import(pathToFileURL(path.join(ROOT, 'models/lib/apiImport/basecamp.js')).href);
  const { parseBasecampApi } = await import(pathToFileURL(path.join(ROOT, 'models/lib/basecampApiFormat.js')).href);
  const credentials = { account, token };

  // Nothing from the login is logged, not even the account id (CodeQL #586).
  log('basecamp-import: the configured account');
  const projects = await client.list(credentials, request);
  check(Array.isArray(projects) && projects.length > 0, `the account lists projects (${projects.length})`);
  const selected = projectId ? projects.find(project => String(project.id) === projectId) : projects[0];
  check(selected, 'the selected project is visible');
  const data = await client.fetch(credentials, selected.id, request);
  check(data.basecamp === true && String(data.project.id) === String(selected.id), 'the selected project is fetched');
  if (requireBothTools) {
    check(data.cardTables.some(table => table.lists.some(list => list.cards.length > 0)), 'a card table contains cards');
    check(data.todolists.some(list => list.todos.length > 0), 'a to-do list contains to-dos');
  }
  let board;
  try {
    board = parseBasecampApi(data);
  } catch (error) {
    // A project with neither a card table nor to-do lists has nothing to import.
    check(!compareSync && /no card table and no to-do lists/.test(error.message), `an empty project is refused clearly (${error.message})`);
    log('PASS basecamp-import');
    return 'passed';
  }
  check(board.board.name === (String(data.project.name || '').trim() || 'Imported Basecamp project'), 'the board is named after the project');
  check(board.swimlanes.length >= 1, `${board.swimlanes.length} swimlanes, ${board.columns.length} lists, ${board.tasks.length} cards`);
  check(board.tasks.every(task => board.columns.some(column => column.title === task.column_name)), 'every card has its list');
  if (compareSync) {
    let expected = board.tasks;
    if (mapping) {
      const [kind, listId] = mapping.split('/');
      const matches = listId
        ? data.todolists.filter(list => String(list.id) === listId)
        : data.cardTables.flatMap(table => table.lists).filter(list => String(list.id) === kind);
      check(matches.length === 1, 'the selected mapping exists once in the imported project');
      const items = listId ? matches[0].todos : matches[0].cards;
      const ids = new Set(items.map(item => String(item.id)));
      expected = board.tasks.filter(task => ids.has(task.externalId));
      check(items.length === expected.length && ids.size === items.length, 'the mapped import items have unique task IDs');
    }
    check(expected.length > 0, 'there are tasks to compare with List Sync');
    const syncTarget = mapping ? selected.id + '/' + mapping : selected.id;
    const fields = [];
    if (attachmentTask) fields.push('attachments');
    if (memberTask) fields.push('basecampPeople');
    if (checklistTask) fields.push('checklists');
    if (commentTask) fields.push('comments');
    const syncData = await client.fetchForSync(credentials, syncTarget, request, fields);
    const sync = parseBasecampApi(syncData);
    const byId = new Map(sync.tasks.map(task => [task.externalId, task]));
    const importIds = new Set(expected.map(task => task.externalId));
    check(!importIds.has(undefined) && !byId.has(undefined) && importIds.size === expected.length &&
      byId.size === sync.tasks.length && importIds.size === byId.size && [...importIds].every(id => byId.has(id)),
    'import and List Sync report the same unique task IDs');
    check(expected.every(task => {
      const current = byId.get(task.externalId);
      return current.title === task.title && current.startDate === task.startDate && current.dueDate === task.dueDate &&
        (current.dueComplete === true) === (task.due_complete === true);
    }), 'import and List Sync agree on titles, dates and completion');
    if (attachmentTask) {
      const imported = expected.find(task => task.externalId === attachmentTask);
      const synced = byId.get(attachmentTask);
      check(imported && synced, 'the attachment task appears in both reads');
      check(synced.basecampAttachmentsComplete === true, 'List Sync reports a complete attachment inventory for the task');
      check(imported.attachments?.length > 0, 'the selected task has imported attachments');
      const revisions = new Map((synced.attachments || []).map(file => [file.externalId, file.revision]));
      check(imported.attachments.length === revisions.size &&
        imported.attachments.every(file => revisions.get(file.externalId) === file.revision),
      'import and List Sync agree on attachment IDs and metadata');
    }
    if (commentTask) {
      const imported = expected.find(task => task.externalId === commentTask)?.comments;
      const synced = byId.get(commentTask)?.comments;
      check(imported?.length > 0 && synced?.length > 0, 'both reads provide comments for the selected task');
      const contents = comments => comments.map(comment => JSON.stringify([comment.text, comment.date])).sort();
      const left = contents(imported);
      const right = contents(synced);
      check(left.length === right.length && left.every((comment, index) => comment === right[index]),
        'import and List Sync agree on comment text and dates');
    }
    if (checklistTask) {
      const imported = expected.find(task => task.externalId === checklistTask)?.checklists?.[0]?.items;
      const synced = byId.get(checklistTask)?.basecampSteps;
      check(imported?.length > 0 && Array.isArray(synced), 'both reads provide a checklist for the selected task');
      const ordered = [...synced].sort((a, b) => a.sort - b.sort);
      check(imported.length === ordered.length && imported.every((item, index) => {
        const step = ordered[index];
        return item.title === step.title && item.done === step.isFinished && (item.due ?? null) === (step.dueAt ?? null);
      }), 'import and List Sync agree on checklist order, completion and due dates');
    }
    if (memberTask) {
      check(byId.has(memberTask), 'the assignee task appears in the List Sync read');
      const snapshot = syncData.memberSnapshots?.get(memberTask);
      check(snapshot, 'List Sync reports assignee visibility for the task');
      const expectedVisibility = snapshot.complete ? (snapshot.emails.length ? 'visible' : 'empty')
        : (snapshot.emails.length ? 'partial' : undefined);
      check(expectedVisibility === memberVisibility, 'List Sync reports the expected assignee visibility');
    }
  }
  log('PASS basecamp-import');
  return 'passed';
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  run().then(result => process.exit(result === 'skipped' ? 2 : 0), error => { console.error(error.message || error); process.exit(1); });
}
