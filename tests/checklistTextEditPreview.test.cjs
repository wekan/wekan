'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const helpers = import('../models/lib/checklistTextEditPreview.js');

test('rename preview exposes replacement and metadata without changing the items', async () => {
  const { buildChecklistTextEditPreview } = await helpers;
  const items = [
    { _id: 'a', title: 'Report', sort: 0, isFinished: false, dueAt: new Date(0), assigneeId: 'user' },
    { _id: 'b', title: 'References', sort: 1, isFinished: false },
  ];
  const original = structuredClone(items);
  const preview = buildChecklistTextEditPreview(items, '[ ] Final report\n[ ] References');
  assert.deepEqual(preview.counts, { keep: 1, insert: 1, remove: 1 });
  assert.deepEqual(preview.removedItems, [{ _id: 'a', title: 'Report', hasDueDate: true, hasAssignee: true }]);
  assert.equal(preview.hasMetadataLoss, true);
  assert.deepEqual(preview.plan.remove, ['a']);
  assert.equal(Object.hasOwn(preview.plan.insert[0], 'dueAt'), false);
  assert.deepEqual(items, original);
});

test('reorder/check, duplicate titles, empty drafts and empty checklists keep the existing semantics', async () => {
  const { buildChecklistTextEditPreview } = await helpers;
  const items = [{ _id: 'a', title: 'Same', sort: 0 }, { _id: 'b', title: 'Same', sort: 1 }];
  const kept = buildChecklistTextEditPreview(items, '[x] Same\n[ ] Same');
  assert.deepEqual(kept.counts, { keep: 2, insert: 0, remove: 0 });
  assert.deepEqual(kept.plan.keep.map(item => item._id), ['a', 'b']);
  assert.equal(kept.hasMetadataLoss, false);
  const cleared = buildChecklistTextEditPreview(items, ' \n ');
  assert.deepEqual(cleared.counts, { keep: 0, insert: 0, remove: 2 });
  assert.equal(cleared.hasMetadataLoss, false);
  assert.deepEqual(buildChecklistTextEditPreview([], '').counts, { keep: 0, insert: 0, remove: 0 });
  const reordered = buildChecklistTextEditPreview([{ _id: 'a', title: 'A' }, { _id: 'b', title: 'B' }], '[x] B\n[ ] A');
  assert.deepEqual(reordered.plan.keep.map(item => item._id), ['b', 'a']);
  assert.deepEqual(reordered.counts, { keep: 2, insert: 0, remove: 0 });
});

test('snapshot notices relevant changes including metadata, state, order and container', async () => {
  const { checklistTextEditSnapshot } = await helpers;
  const item = { _id: 'a', title: 'A', sort: 0, isFinished: false, dueAt: new Date(0), assigneeId: 'u', cardId: 'c', checklistId: 'cl' };
  const original = checklistTextEditSnapshot([item]);
  assert.equal(checklistTextEditSnapshot([structuredClone(item)]), original);
  for (const change of [
    { title: 'B' }, { sort: 1 }, { isFinished: true }, { dueAt: new Date(1) },
    { assigneeId: 'v' }, { cardId: 'd' }, { checklistId: 'other' }, { linkedCardId: 'subtask' },
  ]) assert.notEqual(checklistTextEditSnapshot([{ ...item, ...change }]), original);
  assert.notEqual(checklistTextEditSnapshot([]), original);
  assert.notEqual(checklistTextEditSnapshot([item, { ...item, _id: 'b' }]), original);
});

async function editorHarness() {
  const imported = await helpers;
  const { checklistItemsToText } = await import('../models/lib/checklistItemsAsText.js');
  const source = fs.readFileSync(path.join(__dirname, '../client/components/cards/checklists.js'), 'utf8');
  const start = source.indexOf('Template.editChecklistItemsAsTextPopup.onCreated');
  const end = source.indexOf('Template.editChecklistItemForm.onRendered', start);
  assert.ok(start > 0 && end > start);
  const state = { items: [{ _id: 'a', title: 'A', sort: 0, isFinished: false, dueAt: new Date(0), assigneeId: 'u' }], writes: [], backs: 0 };
  const checklist = { _id: 'cl', cardId: 'card', items: () => state.items };
  const textarea = { value: '[ ] A', focus() {} };
  const tpl = { data: { checklist }, view: { isDestroyed: false }, find: selector => selector.startsWith('textarea') ? textarea : { focus() {} } };
  class ReactiveVar { constructor(value) { this.value = value; } get() { return this.value; } set(value) { this.value = value; } }
  const hooks = {};
  const template = { onCreated(fn) { hooks.created = fn; }, helpers(map) { hooks.helpers = map; }, onRendered() {}, events(map) { hooks.events = map; } };
  const record = async (kind, ...args) => {
    state.writes.push([kind, ...args]);
    if (state.wait) await state.wait;
    if (state.failure && (!state.failAt || state.writes.length === state.failAt)) throw state.failure;
    return kind === 'insert' ? 'new-id' : 1;
  };
  const context = vm.createContext({
    ...imported, checklistItemsToText, ReactiveVar,
    Template: { editChecklistItemsAsTextPopup: template, currentData: () => tpl.data, instance: () => tpl },
    Tracker: { afterFlush: fn => fn() }, autosize() {},
    Checklists: { findOne: () => state.deleted ? null : checklist },
    ChecklistItems: { updateAsync: (...args) => record('update', ...args), insertAsync: (...args) => record('insert', ...args), removeAsync: (...args) => record('remove', ...args) },
    Popup: { back: () => { state.backs += 1; } }, TAPi18n: { __: key => key }, errorMessage: error => error.message,
  });
  vm.runInContext(source.slice(start, end), context);
  hooks.created.call(tpl);
  const event = { preventDefault() {} };
  return { state, checklist, textarea, tpl, hooks,
    submit: () => hooks.events['submit .js-edit-checklist-items-as-text-form'](event, tpl),
    back: () => hooks.events['click .js-back-checklist-text-edit'](event, tpl),
    cancel: () => hooks.events['click .js-cancel-checklist-items-as-text'](event, tpl),
  };
}

test('real form handlers preview and return/cancel without any mutation or draft loss', async () => {
  const h = await editorHarness();
  h.textarea.value = '[ ] Renamed';
  await h.submit();
  assert.equal(h.tpl.review.get().counts.remove, 1);
  assert.equal(h.state.writes.length, 0);
  h.back();
  assert.equal(h.tpl.review.get(), null);
  assert.equal(h.textarea.value, '[ ] Renamed');
  await h.submit();
  h.cancel();
  assert.equal(h.state.backs, 1);
  assert.equal(h.state.writes.length, 0);
  h.state.items[0].title = 'Changed remotely';
  assert.equal(h.hooks.helpers.checklistItemsAsText(), '[ ] A', 'reactive item changes do not replace the original draft');
});

test('confirmation awaits operations, applies only once and preserves the reviewed plan', async () => {
  const h = await editorHarness();
  h.textarea.value = '[ ] Renamed';
  await h.submit();
  let release;
  h.state.wait = new Promise(resolve => { release = resolve; });
  const applying = h.submit();
  assert.equal(h.tpl.saving.get(), true);
  await h.submit();
  h.back();
  h.cancel();
  assert.equal(h.state.backs, 0);
  assert.equal(h.state.writes.length, 1);
  release();
  await applying;
  assert.deepEqual(h.state.writes.map(write => write[0]), ['insert', 'remove']);
  assert.equal(h.state.writes[1][1], 'a');
  assert.equal(h.state.backs, 1);
  assert.equal(h.tpl.saving.get(), false);
});

test('stale metadata, a moved checklist or changed draft each require another review without writes', async () => {
  for (const change of [h => { h.state.items[0].assigneeId = 'other'; }, h => { h.checklist.cardId = 'other-card'; }, h => { h.textarea.value = '[ ] Another draft'; }]) {
    const h = await editorHarness();
    h.textarea.value = '[ ] Renamed';
    await h.submit();
    change(h);
    await h.submit();
    assert.equal(h.state.writes.length, 0);
    assert.equal(h.tpl.editorError.get(), 'checklist-text-stale');
    await h.submit();
    assert.equal(h.state.backs, 1);
  }
});

test('missing checklist and rejected writes do not close or silently retry the editor', async () => {
  const gone = await editorHarness();
  await gone.submit();
  gone.state.deleted = true;
  await gone.submit();
  assert.equal(gone.state.writes.length, 0);
  assert.equal(gone.tpl.editorError.get(), 'checklist-text-unavailable');
  const failed = await editorHarness();
  failed.textarea.value = '[ ] Renamed';
  await failed.submit();
  failed.state.failure = new Error('permission denied');
  await failed.submit();
  assert.equal(failed.state.backs, 0);
  assert.equal(failed.tpl.saving.get(), false);
  assert.equal(failed.tpl.review.get(), null);
  assert.equal(failed.textarea.value, '[ ] Renamed');
  assert.match(failed.tpl.editorError.get(), /checklist-text-apply-failed.*permission denied/);
  await failed.submit();
  assert.equal(failed.state.writes.length, 1, 'retry first rebuilds a review, not an insertion');
});

test('preview renders titles as escaped text and remains gated by confirmation', () => {
  const jade = fs.readFileSync(path.join(__dirname, '../client/components/cards/checklists.jade'), 'utf8');
  const popup = jade.slice(jade.indexOf('template(name="editChecklistItemsAsTextPopup")'), jade.indexOf('template(name="checklistDueDate")'));
  assert.match(popup, /span= title/);
  assert.doesNotMatch(popup, /!=\s*title|\{\{\{.*title/);
  assert.match(popup, /readonly=isReviewing/);
  assert.match(popup, /js-confirm-checklist-text-edit.*disabled=isSaving/);
  assert.match(popup, /role="alert"/);
});

test('partial failure stops later writes and explicitly requires a new review', async () => {
  const h = await editorHarness();
  h.state.items.push({ _id: 'b', title: 'B', sort: 1, isFinished: false });
  h.textarea.value = '[x] B\n[ ] Replacement';
  await h.submit();
  h.state.failure = new Error('insert failed');
  h.state.failAt = 2;
  await h.submit();
  assert.deepEqual(h.state.writes.map(write => write[0]), ['update', 'insert']);
  assert.equal(h.state.backs, 0);
  assert.equal(h.tpl.review.get(), null);
  assert.equal(h.tpl.saving.get(), false);
  assert.match(h.tpl.editorError.get(), /checklist-text-apply-failed/);
  assert.equal(h.textarea.value, '[x] B\n[ ] Replacement');
});
