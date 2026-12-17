'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

const credentials = { url: 'https://fizzy.example.test/42/', token: 'fixture' };
const board = { id: 'board1', name: 'Fizzy board' };
const columns = [{ id: 'qa', name: 'QA' }, { id: 'shipped', name: 'Shipped' }];
const origin = new URL(credentials.url).origin;

function requestFixture(changeNext = url => url.href) {
  const calls = [];
  const request = async (target, options) => {
    const url = new URL(target);
    calls.push(url);
    assert.equal(url.origin, origin);
    assert.equal(options.headers.Authorization, 'Bearer fixture');
    assert.equal(options.method, 'GET');
    if (url.pathname === '/42/boards') return { data: [board] };
    if (url.pathname === '/42/boards/board1') return board;
    if (url.pathname === '/42/boards/board1/columns') return { data: columns };
    assert.equal(url.pathname, '/42/cards');
    assert.deepEqual(url.searchParams.getAll('board_ids[]'), ['board1']);
    const state = url.searchParams.get('indexed_by');
    if (state === 'all' && !url.searchParams.has('page')) {
      const next = new URL(url);
      next.searchParams.set('page', '2');
      return { data: [{ id: 'cardA', title: 'Review', board, column: columns[0], description: '<b>**literal**</b>',
        tags: ['needs QA'], closed: false, created_at: '2026-10-01T10:00:00Z' }],
        link: `<${changeNext(next)}>; rel="next"` };
    }
    const card = state === 'all' ? { id: 'cardB', title: 'Write', board } :
      state === 'closed' ? { id: 'cardC', title: 'Ship', board, closed: true, column: columns[0] } :
        { id: 'cardD', title: 'Defer', board, postponed: true, closed: false };
    return { data: [card] };
  };
  return { request, calls };
}

test('Fizzy imports all visible card states and uses stable card IDs', async () => {
  const provider = await import('../models/lib/apiImport/fizzyapi.js');
  const { parseFizzyApi } = await import('../models/lib/fizzyApiFormat.js');
  const { request } = requestFixture();
  assert.deepEqual(await provider.list(credentials, request), [board]);
  const normalized = parseFizzyApi(await provider.fetch(credentials, board.id, request));
  assert.equal(normalized.board.name, board.name);
  assert.deepEqual(normalized.columns.map(column => column.title), ['Maybe?', 'QA', 'Shipped', 'Not now', 'Done']);
  assert.deepEqual(normalized.tasks.map(task => task.externalId), ['cardA', 'cardB', 'cardC', 'cardD']);
  assert.equal(normalized.tasks[0].description, '&lt;b&gt;\\*\\*literal\\*\\*&lt;/b&gt;');
  assert.deepEqual(normalized.tasks[0].tags, ['needs QA']);
  assert.equal(normalized.tasks[0].date_creation, '2026-10-01T10:00:00Z');
  assert.equal(normalized.tasks[0].dueComplete, false);
  assert.equal(normalized.tasks[1].dueComplete, undefined);
  assert.equal(normalized.tasks[2].dueComplete, true);
  assert.equal(normalized.tasks[2].column_name, 'Done');
});

test('Fizzy pagination rejects changes to the account, board filter or sequence', async () => {
  const provider = await import('../models/lib/apiImport/fizzyapi.js');
  for (const change of [
    url => { url.hostname = 'other.example.test'; return url.href; },
    url => { url.pathname = '/99/cards'; return url.href; },
    url => { url.searchParams.delete('board_ids[]'); return url.href; },
    url => { url.searchParams.append('board_ids[]', 'other'); return url.href; },
    url => { url.searchParams.set('page', '1'); return url.href; },
  ]) {
    const { request, calls } = requestFixture(change);
    await assert.rejects(() => provider.fetch(credentials, board.id, request), /Fizzy pagination/);
    assert.equal(calls.length, 3);
  }
  await assert.rejects(() => provider.list({ ...credentials, url: origin }, assert.fail), /account URL/);
});

test('Fizzy rejects cards from another board and repeated IDs before import or Sync', async () => {
  const provider = await import('../models/lib/apiImport/fizzyapi.js');
  for (const card of [
    { id: 'cardA', title: 'Repeated', board },
    { id: 'different', title: 'Other board', board: { id: 'other' } },
  ]) {
    const { request } = requestFixture();
    await assert.rejects(() => provider.fetch(credentials, board.id, (url, options) =>
      new URL(url).searchParams.has('page') ? { data: [card] } : request(url, options)), /out-of-board Fizzy card/);
  }
});

test('Fizzy reads step snapshots only when selected and distinguishes empty from unavailable', async () => {
  const { fetch } = await import('../models/lib/apiImport/fizzyapi.js');
  const { parseFizzyApi } = await import('../models/lib/fizzyApiFormat.js');
  const { request } = requestFixture();
  let detailReads = 0;
  let steps = [{ id: 'step1', content: 'Inspect', completed: false }];
  const card = { id: 'cardA', title: 'Review', board, number: 7 };
  const get = async (target, options) => {
    const url = new URL(target);
    if (url.pathname === '/42/cards') return { data: url.searchParams.get('indexed_by') === 'all' ? [card] : [] };
    if (url.pathname === '/42/cards/7') {
      detailReads += 1;
      if (steps === null) throw Object.assign(new Error('Unavailable'), { status: 403 });
      return { ...card, steps };
    }
    return request(target, options);
  };
  assert.equal(parseFizzyApi(await fetch(credentials, board.id, get, ['description'])).tasks[0].fizzySteps, undefined);
  assert.equal(detailReads, 0);
  const read = async () => parseFizzyApi(await fetch(credentials, board.id, get, ['checklists'])).tasks[0];
  const initial = await read();
  assert.deepEqual(initial.fizzySteps, [{ externalId: 'step1', title: 'Inspect', sort: 0, isFinished: false }]);
  assert.deepEqual(initial.checklists, [{ title: 'Steps', items: [{ title: 'Inspect', done: false }] }]);
  for (const bad of [undefined, null, [...steps, ...steps], [{ ...steps[0], completed: 'false' }]]) {
    steps = bad;
    assert.equal((await read()).fizzySteps, undefined);
  }
  steps = [];
  assert.deepEqual((await read()).fizzySteps, []);
});

test('Fizzy mirrors only complete comment snapshots from the intended card', async () => {
  const { fetch } = await import('../models/lib/apiImport/fizzyapi.js');
  const { parseFizzyApi } = await import('../models/lib/fizzyApiFormat.js');
  const { planIssueComments } = require('../models/lib/listSyncIssueDetails.js');
  const { request } = requestFixture();
  const card = { id: 'cardA', title: 'Review', board, number: 7 };
  const comment = { id: 'comment1', card: { id: card.id }, creator: { name: 'Author', email_address: 'private' },
    created_at: '2026-10-01T10:00:00Z', body: { plain_text: 'Reviewed', html: '<b>Reviewed</b>' } };
  let comments = [comment];
  let reads = 0;
  const get = async (target, options) => {
    const url = new URL(target);
    if (url.pathname === '/42/cards') return { data: url.searchParams.get('indexed_by') === 'all' ? [card] : [] };
    if (url.pathname === '/42/cards/7/comments') {
      reads += 1;
      if (!comments) throw Object.assign(new Error('Unavailable'), { status: 403 });
      return { data: comments };
    }
    return request(target, options);
  };
  await fetch(credentials, board.id, get, ['description']);
  assert.equal(reads, 0);
  const read = async () => parseFizzyApi(await fetch(credentials, board.id, get, ['comments'])).tasks[0];
  const mirrored = { _id: 'W1', text: 'Old', syncCommentId: 'fizzy:comment1' };
  const local = { _id: 'W2', text: 'Local' };
  assert.deepEqual((await read()).comments, [
    { externalId: 'fizzy:comment1', text: 'Reviewed', date: comment.created_at, author: 'Author' },
  ]);
  assert.deepEqual(planIssueComments(await read(), [mirrored, local], 'fizzyapi').updateComments,
    [{ _id: mirrored._id, text: 'Author: Reviewed' }]);
  for (const unreadable of [undefined, [comment, comment], [{ ...comment, card: { id: 'other' } }]]) {
    comments = unreadable;
    assert.equal((await read()).comments, undefined);
    assert.deepEqual(planIssueComments(await read(), [mirrored, local], 'fizzyapi').removeComments, []);
  }
  comments = [];
  assert.deepEqual(planIssueComments(await read(), [mirrored, local], 'fizzyapi').removeComments, [mirrored]);
});

test('Fizzy exposes assignee names to import and keeps matching addresses on the Sync server', async () => {
  const { fetch, fetchForSync } = await import('../models/lib/apiImport/fizzyapi.js');
  const { parseFizzyApi } = await import('../models/lib/fizzyApiFormat.js');
  const { request } = requestFixture();
  const person = { id: 'person1', name: 'Fizzy member', email_address: ' ASSIGNEE@example.test ', active: true };
  const card = { id: 'cardA', title: 'Review', board, assignees: [person], has_more_assignees: false };
  const get = async (target, options) => {
    const url = new URL(target);
    if (url.pathname === '/42/cards') return { data: url.searchParams.get('indexed_by') === 'all' ? [card] : [] };
    if (url.pathname === '/42/boards/board1/accesses') throw Object.assign(new Error('Unavailable'), { status: 404 });
    return request(target, options);
  };
  const imported = await fetch(credentials, board.id, get, ['people']);
  assert.doesNotMatch(JSON.stringify(imported), /example\.test/);
  const task = parseFizzyApi(imported, ['people']).tasks[0];
  assert.deepEqual(task.assignees, ['fizzy:person1']);
  assert.deepEqual(task.assigneeNames, { 'fizzy:person1': 'Fizzy member' });
  assert.equal((await fetchForSync(credentials, board.id, get, ['title'])).memberSnapshots, undefined);
  const read = async () => (await fetchForSync(credentials, board.id, get, ['fizzyPeople'])).memberSnapshots.get(card.id);
  assert.deepEqual(await read(), { emails: ['assignee@example.test'], complete: true });
  card.has_more_assignees = true;
  assert.deepEqual(await read(), { emails: ['assignee@example.test'], complete: false });
  card.has_more_assignees = false;
  card.assignees = [{ ...person, email_address: null }];
  assert.deepEqual(await read(), { emails: [], complete: false });
  card.assignees = [person, { ...person, email_address: 'conflicting@example.test' },
    { ...person, id: 'person2', email_address: 'confirmed@example.test' }];
  assert.deepEqual(await read(), { emails: ['confirmed@example.test'], complete: false });
  card.assignees = [];
  assert.deepEqual(await read(), { emails: [], complete: true });
  delete card.assignees;
  assert.equal(await read(), undefined);
});

test('Fizzy exposes only signed blobs from the configured account for attachment import', async () => {
  const { fetch } = await import('../models/lib/apiImport/fizzyapi.js');
  const { parseFizzyApi } = await import('../models/lib/fizzyApiFormat.js');
  const { attachmentRequest } = require('../models/lib/importAttachmentAuth');
  const { request } = requestFixture();
  const base = '/42/rails/active_storage/blobs/redirect/';
  const header = base + 'HeaderSigned/header.png';
  const description = base + 'DescriptionSigned/test%20file.pdf';
  const reply = base + 'CommentSigned/reply.txt';
  const card = { id: 'cardA', title: 'Review', board, number: 7, image_url: origin + header,
    description_html: `<action-text-attachment url="${description}"></action-text-attachment>
      <a class="attachment__link" href="${description}?disposition=attachment">Duplicate</a>
      <a class="attachment__link" href="https://elsewhere.example.test${description}">External site</a>
      <a class="attachment__link" href="/43/rails/active_storage/blobs/redirect/OtherSigned/other.txt">Different account</a>
      <a href="${base}LinkSigned/link.txt">Ordinary link</a>`,
  };
  const get = async (target, options) => {
    const url = new URL(target);
    if (url.pathname === '/42/cards') return { data: url.searchParams.get('indexed_by') === 'all' ? [card] : [] };
    if (url.pathname === '/42/cards/7/comments') return { data: [
      { id: 'comment1', card: { id: card.id }, body: { plain_text: '', html: `<a class="attachment__link" href="${reply}">Download</a>` } },
    ] };
    return request(target, options);
  };
  const raw = await fetch(credentials, board.id, get, ['attachments']);
  const parsed = parseFizzyApi(raw, ['attachments']).tasks[0];
  assert.deepEqual(parsed.attachments, [
    { path: header, name: 'header.png' }, { path: description, name: 'test file.pdf' }, { path: reply, name: 'reply.txt' },
  ]);
  assert.equal(raw.tasks[0].comments, undefined);
  for (const file of parsed.attachments) assert.deepEqual(attachmentRequest('fizzyapi', file, credentials),
    { url: origin + file.path, headers: { Authorization: 'Bearer fixture' }, then: 'fizzy' });
  assert.ok(attachmentRequest('fizzyapi', { path: base + 'HeaderSigned/..%2fother.txt' }, credentials).lost);
  assert.ok(attachmentRequest('fizzyapi', { path: 'https://other.example.test' + header }, credentials).lost);
});

test('Fizzy Sync deduplicates immutable blobs without persisting their signed paths', () => {
  const { planFizzyAttachments } = require('../server/lib/fizzySyncAttachments.js');
  const first = { path: '/42/rails/active_storage/blobs/redirect/SignedBlob/one.txt' };
  const duplicate = { path: '/42/rails/active_storage/blobs/proxy/SignedBlob/renamed.txt' };
  const foreign = { path: '/43/rails/active_storage/blobs/redirect/OtherBlob/file.txt' };
  const task = { attachments: [first, duplicate, foreign] };
  const plan = (saved = [], sourceKey = 'source') => planFizzyAttachments(task, saved, sourceKey, credentials.url);
  const transfers = plan();
  assert.equal(transfers.length, 1);
  assert.deepEqual(transfers[0].file, { path: first.path, name: 'one.txt' });
  assert.match(transfers[0].syncUrl, /^fizzy:[a-f0-9]{64}$/);
  const saved = [{ meta: { syncUrl: transfers[0].syncUrl } }];
  assert.deepEqual(plan(saved), []);
  assert.equal(plan(saved, 'other source').length, 1);
  assert.deepEqual(planFizzyAttachments({}, saved, 'source', credentials.url), []);
  const key = (board, column) => JSON.stringify(['fizzyapi', credentials.url.slice(0, -1), board + '/' + column]);
  const original = key('board1', 'qa');
  const current = key('board1', 'shipped');
  const originalFiles = plan([], original).map(({ syncUrl }) => ({ meta: { syncUrl } }));
  assert.deepEqual(planFizzyAttachments(task, originalFiles, current, credentials.url, original), []);
  assert.equal(planFizzyAttachments(task, originalFiles, key('board2', 'shipped'), credentials.url, original).length, 1);

});

test('Fizzy resolves only signed disk redirects within the configured account and origin', () => {
  const { fizzyDiskRedirect } = require('../models/lib/fizzyAttachmentPath');
  const disk = '/42/rails/active_storage/disk/DiskSigned/inspection.txt';
  assert.equal(fizzyDiskRedirect(disk, credentials.url), origin + disk);
  assert.equal(fizzyDiskRedirect(origin + disk, credentials.url), origin + disk);
  assert.equal(fizzyDiskRedirect(disk.replace('/42', ''), credentials.url), origin + disk.replace('/42', ''));
  for (const invalid of [
    null, '/42/cards/7', disk.replace('/42', '/43'), disk + '?preview=1',
    'https://other.example.test' + disk, disk.replace('/inspection.txt', '/a%2fb.txt'),
  ]) assert.equal(fizzyDiskRedirect(invalid, credentials.url), undefined);
});

test('Fizzy recovers capped assignees through individual board-scoped card filters', async () => {
  const { fetch, fetchForSync } = await import('../models/lib/apiImport/fizzyapi.js');
  const { request } = requestFixture();
  const first = { id: 'visible', name: 'Visible', active: true, has_access: true };
  const hidden = { id: 'hidden', name: 'Hidden', email_address: 'hidden@example.test', active: true, has_access: true };
  const unrelated = { id: 'other', name: 'Other', active: true, has_access: false };
  const card = { id: 'cardA', title: 'Review', board, assignees: [first], has_more_assignees: true };
  const path = '/42/boards/board1/accesses';
  let wrongBoard = false;
  let duplicateAccess = false;
  let addressChanged = false;
  let directoryHidesAddress = false;
  let lookups = 0;
  const get = async (target, options) => {
    const url = new URL(target);
    if (url.pathname === path) {
      return url.searchParams.has('page')
        ? { data: { board_id: board.id, users: [directoryHidesAddress ? { ...hidden, email_address: null } : hidden, unrelated] } }
        : { data: { board_id: board.id, users: duplicateAccess ? [first, { ...hidden, has_access: false }] : [first] }, link: `<${path}?page=2>; rel="next"` };
    }
    if (url.pathname === '/42/cards') {
      if (!url.searchParams.has('assignee_ids[]')) return { data: url.searchParams.get('indexed_by') === 'all' ? [card] : [] };
      lookups++;
      assert.deepEqual(url.searchParams.getAll('assignee_ids[]'), [hidden.id]);
      assert.deepEqual(url.searchParams.getAll('card_ids[]'), [card.id]);
      assert.deepEqual(url.searchParams.getAll('board_ids[]'), [board.id]);
      return { data: [{ ...card, ...(wrongBoard ? { board: { id: 'wrong' } } : {}),
        ...(addressChanged ? { assignees: [{ ...hidden, email_address: 'changed@example.test' }] } : {}) }] };
    }
    return request(target, options);
  };
  const imported = await fetch(credentials, board.id, get, ['people']);
  assert.deepEqual(imported.tasks[0].assignees, [
    { id: first.id, name: first.name }, { id: hidden.id, name: hidden.name },
  ]);
  assert.doesNotMatch(JSON.stringify(imported), /hidden@example/);
  const synced = await fetchForSync(credentials, board.id, get, ['fizzyPeople']);
  assert.deepEqual(synced.memberSnapshots.get(card.id), { emails: [hidden.email_address], complete: false });
  addressChanged = true;
  const changedAddress = await fetchForSync(credentials, board.id, get, ['fizzyPeople']);
  assert.deepEqual(changedAddress.memberSnapshots.get(card.id), { emails: [], complete: false });
  directoryHidesAddress = true;
  const visibleAddress = await fetchForSync(credentials, board.id, get, ['fizzyPeople']);
  assert.deepEqual(visibleAddress.memberSnapshots.get(card.id), { emails: ['changed@example.test'], complete: false });
  directoryHidesAddress = false;
  addressChanged = false;
  wrongBoard = true;
  await assert.rejects(() => fetchForSync(credentials, board.id, get, ['fizzyPeople']), /filtered assignee response/);
  duplicateAccess = true;
  const before = lookups;
  const ambiguous = await fetchForSync(credentials, board.id, get, ['fizzyPeople']);
  assert.deepEqual(ambiguous.memberSnapshots.get(card.id), { emails: [], complete: false });
  assert.equal(lookups, before);
});

test('Fizzy live check verifies incomplete assignees and attachments in a mapped column', async () => {
  const { default: run } = await import('../releases/live-tests/fizzyapi-import.mjs');
  const { request } = requestFixture();
  const people = Array.from({ length: 6 }, (_, index) => ({
    id: 'user' + index, name: 'User ' + index, active: true, email_address: 'user' + index + '@example.test',
  }));
  const card = { id: 'cardA', title: 'Review', board, column: columns[0], closed: false,
    number: 1, assignees: people.slice(0, 5), has_more_assignees: true };
  const env = {
    WEKAN_LIVE_FIZZY_URL: credentials.url, WEKAN_LIVE_FIZZY_TOKEN: credentials.token,
    WEKAN_LIVE_FIZZY_BOARD: board.id, WEKAN_LIVE_FIZZY_VERIFY_CAPPED_ASSIGNEES: '1',
  };
  let canReadSixth = true;
  let attachmentReads = 0;
  let changeAttachment = false;
  const readRequest = async (target, options) => {
    const url = new URL(target);
    if (url.pathname === '/42/boards/board1/accesses') {
      return { data: { board_id: board.id, all_access: true, users: canReadSixth ? people : people.slice(0, 5) } };
    }
    if (url.pathname === '/42/cards/1') return { ...card, steps: [{ id: 'step1', content: 'Review', completed: false }] };
    if (url.pathname === '/42/cards/1/comments') {
      attachmentReads += 1;
      const blob = changeAttachment && attachmentReads === 2 ? 'ChangedBlob' : 'OriginalBlob';
      return { data: [{ id: 'comment1', card: { id: card.id }, body: { plain_text: 'Checked',
        html: '<action-text-attachment url="/rails/active_storage/blobs/redirect/' + blob +
          '/review.txt"></action-text-attachment>' } }] };
    }
    if (url.pathname === '/42/cards' && url.searchParams.has('assignee_ids[]')) return { data: [card] };
    const result = await request(target, options);
    if (url.pathname === '/42/cards') return { ...result, data: result.data.map(item => item.id === card.id ? card : item) };
    return result;
  };
  assert.equal(await run({ env, readRequest, log() {} }), 'passed');
  env.WEKAN_LIVE_FIZZY_ATTACHMENT_CARD = card.id;
  assert.equal(await run({ env, readRequest, log() {} }), 'passed');
  const withColumn = async (target, options) => {
    const result = await readRequest(target, options);
    if (new URL(target).pathname !== '/42/cards') return result;
    return { ...result, data: result.data.map(item => item.id === 'cardB'
      ? { ...item, closed: false, column: columns[1] } : item) };
  };
  card.column = null;
  assert.equal(await run({ env, readRequest: withColumn, log() {} }), 'passed');
  delete card.column;
  await assert.rejects(() => run({ env, readRequest: withColumn, log() {} }), /attached Fizzy card/);
  card.column = columns[0];
  attachmentReads = 0;
  changeAttachment = true;
  await assert.rejects(() => run({ env, readRequest, log() {} }), /differed from the board attachment inventory/);
  canReadSixth = false;
  await assert.rejects(() => run({ env, readRequest, log() {} }), /more than five visible assignees/);
});

test('Fizzy board Sync looks up named columns and scopes cards by stable column ID', async () => {
  const { fetchForSync, listSyncFizzyColumns } = await import('../models/lib/apiImport/fizzyapi.js');
  const { request, calls } = requestFixture();
  assert.deepEqual(await listSyncFizzyColumns(credentials, board.id, request),
    [...columns.map(({ id, name }) => ({ id: board.id + '/' + id, name })), { id: 'board1/~', name: 'column=null' }]);
  assert.equal(calls.length, 2);
  assert.deepEqual((await fetchForSync(credentials, 'board1/qa', request)).tasks.map(card => card.id), ['cardA', 'cardC']);
  assert.deepEqual((await fetchForSync(credentials, 'board1/shipped', request)).tasks, []);
  assert.equal((await fetchForSync(credentials, 'board1', request)).tasks.length, 4);
  await assert.rejects(() => fetchForSync(credentials, 'board1/missing', request), /did not confirm the column/);
  await assert.rejects(() => fetchForSync(credentials, 'board1/qa/extra', request), /Choose a Fizzy board/);
});

test('Fizzy uses the board column name when cards omit it or report an old name', async () => {
  const { fetch, fetchForSync } = await import('../models/lib/apiImport/fizzyapi.js');
  const { parseFizzyApi } = await import('../models/lib/fizzyApiFormat.js');
  const original = { id: 'qa', name: 'Ready for review' };
  const destination = { id: 'shipped', name: 'Shipped' };
  let assignment = { id: original.id };
  const request = async address => {
    const url = new URL(address);
    if (url.pathname === '/42/boards/board1') return board;
    if (url.pathname === '/42/boards/board1/columns') return { data: [original, destination] };
    assert.equal(url.pathname, '/42/cards');
    return { data: url.searchParams.get('indexed_by') === 'all'
      ? [{ id: 'cardA', title: 'Review', board, column: assignment, closed: false }] : [] };
  };
  const snapshot = await fetch(credentials, board.id, request, ['title']);
  assert.deepEqual(snapshot.tasks[0].column, original);
  assert.equal(parseFizzyApi(snapshot).tasks[0].column_name, original.name);
  assignment = { id: original.id, name: 'Old name' };
  assert.deepEqual((await fetchForSync(credentials, 'board1/qa', request)).tasks[0].column, original);
  assignment = { id: destination.id };
  assert.deepEqual((await fetchForSync(credentials, 'board1/qa', request)).tasks, []);
  const moved = (await fetchForSync(credentials, 'board1/shipped', request)).tasks[0];
  assert.equal(moved.id, 'cardA');
  assert.deepEqual(moved.column, destination);
});

test('Fizzy keeps card-reported columns separate from same-name board columns', async () => {
  const { parseFizzyApi } = await import('../models/lib/fizzyApiFormat.js');
  const current = { id: 'listed', name: 'Review' };
  const unlisted = { id: 'unlisted', name: 'Review' };
  const snapshot = { board, columns: [current], tasks: [
    { id: 'first', title: 'Listed', column: current },
    { id: 'second', title: 'Unlisted', column: unlisted },
    { id: 'closed', title: 'Closed', column: { id: 'old', name: 'Old' }, closed: true },
  ] };
  const imported = parseFizzyApi(snapshot);
  assert.deepEqual(imported.importStatusIds, { Review: 'listed' });
  assert.deepEqual(imported.tasks.map(card => card.column_name), ['Review', 'Review (2)', 'Done']);
  assert.deepEqual(imported.columns.map(column => column.title), ['Review', 'Review (2)', 'Done']);
  snapshot.tasks.push({ id: 'third', title: 'Conflicting', column: { ...unlisted, name: 'Different' } });
  assert.deepEqual(parseFizzyApi(snapshot).tasks.map(card => card.column_name), ['Review', 'Maybe?', 'Done', 'Maybe?']);
});

test('Fizzy API import keeps same-name columns and workflow lists distinct', async () => {
  const { parseFizzyApi } = await import('../models/lib/fizzyApiFormat.js');
  const columns = [
    { id: 'a', name: 'Review' }, { id: 'b', name: 'Review' }, { id: 'c', name: 'Review (2)' },
    { id: 'd', name: 'Done' }, { id: 'e', name: 'Maybe?' }, { id: 'f', name: 'Not now' },
  ];
  const tasks = columns.map(column => ({ id: column.id, title: column.id, column }));
  tasks.push({ id: 'closed', title: 'Closed card', column: columns[3], closed: true },
    { id: 'postponed', title: 'Postponed card', column: columns[5], postponed: true },
    { id: 'triage', title: 'Unassigned card' });
  const result = parseFizzyApi({ board, columns, tasks });
  assert.deepEqual(result.importStatusIds, {
    Review: 'a', 'Review (3)': 'b', 'Review (2)': 'c',
    'Done (2)': 'd', 'Maybe? (2)': 'e', 'Not now (2)': 'f',
  });
  assert.deepEqual(result.tasks.map(card => card.column_name), [
    'Review', 'Review (3)', 'Review (2)', 'Done (2)', 'Maybe? (2)', 'Not now (2)', 'Done', 'Not now', 'Maybe?',
  ]);
  assert.deepEqual(result.columns.map(column => column.title), [
    'Maybe?', 'Review', 'Review (3)', 'Review (2)', 'Done (2)', 'Maybe? (2)', 'Not now (2)', 'Not now', 'Done',
  ]);
});

test('Fizzy Board Sync identifies duplicate column names with their stable IDs', async () => {
  const { listSyncFizzyColumns } = await import('../models/lib/apiImport/fizzyapi.js');
  const sameName = 'Review '.repeat(50).trim();
  const request = async address => {
    const { pathname } = new URL(address);
    if (pathname === '/42/boards/board1') return board;
    assert.equal(pathname, '/42/boards/board1/columns');
    return { data: [
      { id: 'qa', name: sameName }, { id: 'review', name: sameName }, { id: 'done', name: 'Done' },
    ] };
  };
  const choices = await listSyncFizzyColumns(credentials, board.id, request);
  assert.deepEqual(choices.map(choice => choice.id), ['board1/qa', 'board1/review', 'board1/done', 'board1/~']);
  assert.ok(choices[0].name.endsWith(' (qa)'));
  assert.ok(choices[1].name.endsWith(' (review)'));
  assert.equal(choices[0].name.length, 300);
  assert.equal(choices[1].name.length, 300);
  assert.equal(choices[2].name, 'Done');
});

test('Fizzy Sync suggestions require a numeric account path and a single board ID', () => {
  const { plannedApiImportSource } = require('../models/lib/listSyncSourceIdentity');
  const plan = (url, id = board.id) => plannedApiImportSource('fizzyapi', url, id);
  assert.deepEqual(plan(credentials.url), { type: 'fizzyapi', url: origin + '/42', projectKey: board.id });
  for (const url of [undefined, origin, origin + '/abc', origin + '/42/extra', origin + '/42?token=x']) {
    assert.equal(plan(url), undefined);
  }
  for (const id of ['', 'board1/qa', 'a'.repeat(65), 42]) assert.equal(plan(credentials.url, id), undefined);
});

test('Fizzy maps explicit null columns across pages and states without claiming omitted data', async () => {
  const { fetchForSync, listSyncFizzyColumns } = await import('../models/lib/apiImport/fizzyapi.js');
  const { normalizeSyncSource, mappedListSourceKeyPattern, syncSourceKey } = require('../models/lib/listSyncSourceIdentity.js');
  const key = projectKey => syncSourceKey(normalizeSyncSource({ type: 'fizzyapi', url: credentials.url, projectKey }));
  assert.match(key('board1/~'), new RegExp(mappedListSourceKeyPattern(key('board1/qa'))));
  assert.match(key('board1/qa'), new RegExp(mappedListSourceKeyPattern(key('board1/~'))));
  assert.doesNotMatch(key('board2/qa'), new RegExp(mappedListSourceKeyPattern(key('board1/~'))));
  assert.throws(() => key('board1/~~'));
  const { request } = requestFixture();
  const read = async (address, options) => {
    const result = await request(address, options);
    const { pathname } = new URL(address);
    if (pathname.endsWith('/columns')) return { data: [...result.data, { id: 'real', name: 'column=null' }] };
    if (pathname !== '/42/cards') return result;
    return { ...result, data: result.data.map(item => item.id === 'cardA' ? { ...item, column: {} }
      : item.id === 'cardD' ? item : { ...item, column: null }) };
  };
  const choices = await listSyncFizzyColumns(credentials, board.id, read);
  assert.equal(new Set(choices.map(choice => choice.name)).size, choices.length);
  const data = await fetchForSync(credentials, 'board1/~', read);
  assert.deepEqual(data.tasks.map(card => [card.id, card.column]), [['cardB', null], ['cardC', null]]);
  assert.deepEqual((await fetchForSync(credentials, 'board1/qa', read)).tasks, []);
  await assert.rejects(() => fetchForSync(credentials, 'board1/~~', read), /Choose a Fizzy board/);
});
