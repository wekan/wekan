'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const vm = require('node:vm');

const source = readFileSync(require.resolve('../client/components/history/historyTable.js'), 'utf8');
const summary = source.slice(source.indexOf('function summaryValue('), source.indexOf('function attachmentForRow('));

async function render(admin = false) {
  const fields = await import('../models/lib/customFieldsWD.js');
  const ReactiveCache = {
    getBoard: id => ({ hasAdmin: user => id === 'board' && user === 'viewer' && admin }),
    getCustomFields(selector) {
      assert.equal(selector.boardIds.$in[0], 'board');
      return [
        { _id: 'p', name: 'Priority', type: 'dropdown', settings: {
          dropdownItems: [{ _id: 'h', name: 'High' }],
        } },
        { _id: 's', name: 'Score', adminOnly: true },
        { _id: 'done', name: 'Done' },
        { _id: 'notes', name: 'Notes' },
      ];
    },
  };
  return vm.runInNewContext(summary + '\nsummarise', {
    ...fields, ReactiveCache, Meteor: { userId: () => 'viewer' },
  });
}

const snapshot = {
  field: 'customFields',
  value: [
    { _id: 'p', value: 'h' }, { _id: 's', value: 0 },
    { _id: 'done', value: false }, { _id: 'notes', value: null },
    { _id: 'deleted', value: 'unavailable' },
  ],
};

test('History shows stored values with visible field and option names', async () => {
  const summarise = await render();
  assert.equal(summarise({ boardId: 'board', newContent: snapshot }),
    'Done: false; Notes: —; Priority: High');
  assert.equal(summarise({ newContent: snapshot }), '—');
  const asAdmin = await render(true);
  assert.equal(asAdmin({ boardId: 'board', previousContent: snapshot }),
    'Done: false; Notes: —; Priority: High; Score: 0');
});

test('other history arrays keep simple values and render structured entries', async () => {
  const summarise = await render();
  assert.equal(summarise({ newContent: { value: ['a', 'b', { count: 2 }] } }),
    'a, b, {"count":2}');
});
