'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { parseChecklistSchedule, parseDueAt, checklistWithItems, cardWithChecklists } = require('../server/lib/checklistDeadlines');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
assert.deepEqual(parseDueAt({}), {});
assert.deepEqual(parseDueAt({ dueAt: null }), { dueAt: null });
for (const value of ['', '2026-02-30T12:00:00Z', 'bad', 0, {}, '2026-09-15']) assert.ok(parseDueAt({ dueAt: value }).error);
const date = '2026-09-15T12:30:00Z';
assert.equal(parseDueAt({ dueAt: date }).dueAt.toISOString(), '2026-09-15T12:30:00.000Z');
assert.equal(parseDueAt({ dueAt: '2026-09-15T14:30:00+02:00' }).dueAt.toISOString(), '2026-09-15T12:30:00.000Z');
(async () => {
 const cache = { getChecklists: async () => [{ _id: 'check', cardId: 'card', dueAt: new Date(date) }], getChecklistItems: async selector => {
  assert.equal(selector.cardId, 'card');
  return [{ _id: 'item', title: 'Item', dueAt: new Date(date), isFinished: false }];
 } };
 const card = { _id: 'card' };
 const result = await cardWithChecklists(card, cache);
 assert.equal(result.checklists[0].dueAt.toISOString(), new Date(date).toISOString());
 assert.equal(result.checklists[0].items[0].dueAt.toISOString(), new Date(date).toISOString());
 assert.equal(card.checklists, undefined, 'serialization does not mutate cached card');
 assert.equal((await checklistWithItems({ _id: 'check', cardId: 'card' }, cache)).dueAt, null);
 const src = read('server/models/checklists.js');
 const start = src.indexOf('WebApp.handlers.post(');
 const saved = { _id: 'check', dueAt: new Date(date) };
 const inserted = [];
 let post;
 const copySource = read('models/lib/checklistTemplateCopy.js');
 const firstAppendSort = vm.runInNewContext(copySource.slice(copySource.indexOf('function firstAppendSort'), copySource.indexOf('export {')) + '\nfirstAppendSort');
 const end = src.indexOf('WebApp.handlers.delete(', start);
 let handler; let updates = []; let response; let denied = false; let wrongCard = false;
 vm.runInNewContext(src.slice(start, end), {
  WebApp: { handlers: { post: (_, fn) => { post = fn; }, put: (route, fn) => { handler = fn; } } }, parseChecklistSchedule, firstAppendSort,
  Authentication: { checkBoardWriteAccess: async () => { if (denied) throw Error('denied'); } },
  ReactiveCache: { getCard: async () => wrongCard ? null : card, getChecklist: async () => saved,
   getChecklists: async (selector, options) => {
    assert.equal(selector.cardId, 'card');
    assert.equal(options.sort.sort, -1);
    assert.equal(options.limit, 1);
    return inserted.slice(-1);
   }, getBoard: async () => ({ _id: 'board' }) },
  // ListLockBleed's list check: tests/listPermissions.test.cjs pins it; here the list allows.
  assertListNotRefused: async () => {},
  Checklists: { insertAsync: async doc => { inserted.push(doc); return 'new'; }, direct: { updateAsync: async (...args) => updates.push(args) } },
  sendJsonResult: (res, data) => { response = data; },
 });
 const req = body => ({ userId: 'user', params: { boardId: 'board', cardId: 'card', checklistId: 'check' }, body });
 await handler(req({ dueAt: date }), {});
 assert.equal(response.code, 200); assert.equal(updates[0][1].$set.dueAt.toISOString(), new Date(date).toISOString());
 assert.equal(updates[0][1].$set.title, undefined);
 await handler(req({ dueAt: null }), {}); assert.equal(updates[1][1].$unset.dueAt, '');
 const later = '2026-09-16T12:30:00Z';
 for (const body of [{ startAt: later }, { startAt: '2026-09-15T12:30:00' }, { sort: null }, { sort: '1' }]) {
  await handler(req(body), {});
  assert.equal(response.code, 400);
 }
 assert.equal(updates.length, 2);
 await handler(req({ startAt: later, dueAt: null, sort: 0 }), {});
 assert.equal(updates[2][1].$set.startAt.getTime(), Date.parse(later));
 assert.equal(updates[2][1].$set.sort, 0);
 assert.equal(updates[2][1].$unset.dueAt, '');
 saved.startAt = new Date(date);
 await handler(req({ dueAt: '2026-09-15T13:00:00+02:00' }), {});
 assert.equal(response.code, 400);
 await handler(req({ startAt: null }), {});
 assert.equal(updates[3][1].$unset.startAt, '');
 await handler(req({ sort: -1.5 }), {});
 assert.equal(updates[4][1].$set.sort, -1.5);
 for (const body of [{ startAt: later, dueAt: date }, { sort: Infinity }, { startAt: 'bad' }]) {
  await post(req(body), {});
  assert.equal(response.code, 400);
 }
 assert.equal(inserted.length, 0);
 for (const body of [{}, { sort: 4.5, startAt: date, dueAt: date }, {}]) {
  await post(req({ title: 'Steps', ...body }), {});
  assert.equal(response.code, 200);
 }
 assert.deepEqual(inserted.map(doc => doc.sort), [0, 4.5, 5.5]);
 assert.equal(inserted[1].startAt.getTime(), Date.parse(date));
 assert.equal(result.checklists[0].startAt, null);
 const count = updates.length;
 for (const body of [{ dueAt: 'bad' }, {}, { title: '' }]) { await handler(req(body), {}); assert.equal(response.code, 400); }
 assert.equal(updates.length, count);
 wrongCard = true; await handler(req({ dueAt: date }), {}); assert.equal(response.code, 404); assert.equal(updates.length, count);
 wrongCard = false; denied = true; await assert.rejects(handler(req({ dueAt: date }), {}), /denied/); assert.equal(updates.length, count);
 const itemSource = read('server/models/checklistItems.js');
 const itemStart = itemSource.indexOf('const checklistWrites =');
 const itemEnd = itemSource.indexOf('WebApp.handlers.delete(', itemStart);
 let itemHandler; const itemUpdates = []; let itemResponse;
 vm.runInNewContext(itemSource.slice(itemStart, itemEnd), {
  WebApp: { handlers: { put: (route, fn) => { itemHandler = fn; } } }, parseDueAt,
  Authentication: { checkBoardWriteAccess: async () => {} },
  ReactiveCache: { getChecklistItem: async () => ({ _id: 'item', cardId: 'card', checklistId: 'check' }), getCard: async () => ({ _id: 'card', boardId: 'board' }), getBoard: async () => ({ _id: 'board' }) },
  assertListNotRefused: async () => {},
  ChecklistItems: { direct: { updateAsync: async (...args) => itemUpdates.push(args) } },
  sendJsonResult: (res, data) => { itemResponse = data; },
 });
 const itemReq = body => ({ ...req(body), params: { ...req(body).params, itemId: 'item' } });
 await itemHandler(itemReq({ dueAt: date }), {});
 assert.equal(itemResponse.code, 200); assert.equal(itemUpdates[0][1].$set.dueAt.toISOString(), new Date(date).toISOString());
 await itemHandler(itemReq({ dueAt: null }), {}); assert.equal(itemUpdates[1][1].$unset.dueAt, '');
 await itemHandler(itemReq({ dueAt: 'bad', title: 'Must not save' }), {});
 assert.equal(itemResponse.code, 400); assert.equal(itemUpdates.length, 2);
 await itemHandler({ ...itemReq({ dueAt: date }), params: { ...itemReq({}).params, checklistId: 'other' } }, {});
 assert.equal(itemResponse.code, 404); assert.equal(itemUpdates.length, 2);
 await itemHandler(itemReq({ title: '  ', isFinished: true, dueAt: null }), {});
 assert.equal(itemResponse.code, 400);
 assert.equal(itemUpdates.length, 2, 'a rejected edit must not clear the deadline');
 await itemHandler(itemReq({ title: 'New', isFinished: 'unchecked', dueAt: null }), {});
 assert.equal(itemResponse.code, 200);
 assert.equal(itemUpdates.length, 3, 'all fields change in one update');
 const modifier = itemUpdates[2][1];
 assert.equal(modifier.$set.title, 'New');
 assert.equal(modifier.$set.isFinished, false);
 assert.equal(modifier.$unset.dueAt, '');
 const model = read('models/checklists.js'); const field = model.match(/dueAt:\s*{[^}]*}/)[0]; assert.match(field, /type: Date/); assert.match(field, /optional: true/); assert.doesNotMatch(field, /defaultValue/);
 const jade = read('client/components/cards/checklists.jade'); assert.match(jade, /\+checklistDueDate\(checklist=checklist canModifyCard=canModifyCard\)/);
 assert.match(jade, /template\(name="editChecklistDueDatePopup"\)\n  \+editDateForm/);
 const client = read('client/components/cards/checklists.js');
 // Run the two picker callbacks against a checklist with an existing range.
 const register = vm.runInNewContext(client.slice(client.indexOf('function registerChecklistDate('),
   client.indexOf("registerChecklistDate('start',")) + '\nregisterChecklistDate', {
  Template: { currentData: () => saved },
  ReactiveCache: { getChecklist: () => saved },
  ReactiveVar: class { set(value) { this.value = value; } },
  datePickerHelpers: () => ({}), isValidDate: () => true,
 });
 for (const kind of ['start', 'due']) {
  const calls = [];
  const stub = { events() {}, onCreated() {}, helpers() {} };
  const picker = { ...stub, onRendered() {}, onCreated(fn) { fn.call(this); } };
  register(kind, stub, stub, picker);
  const target = kind === 'start' ? 'Start' : 'Due';
  saved['set' + target] = value => calls.push(value);
  saved['unset' + target] = () => calls.push(null);
  const invalid = new Date(Date.parse(date) + (kind === 'start' ? 1000 : -1000));
  assert.equal(picker.datePicker.storeDate(invalid, saved), false);
  assert.equal(picker.datePicker.error.value, 'invalid-date');
  picker.datePicker.storeDate(saved.startAt, saved);
  picker.datePicker.deleteDate(saved);
  assert.deepEqual(calls, [saved.startAt, null]);
 }
 assert.match(jade, /\+checklistStartDate\(.*\n.*if checklist.getDue\n.*checklist-date-arrow →\n.*if checklist.getDue\n.*\+checklistDueDate\(/);
 console.log('Checklist deadlines: parse/set/clear/read, invalid input, authorization, card ownership, and shared UI wiring verified');
})().catch(error => { console.error(error); process.exitCode = 1; });
