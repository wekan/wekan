const assert = require('node:assert/strict');
const { test } = require('node:test');
const { planGoogleTaskOrder } = require('../models/lib/googleTaskOrder');

const card = (id, sort, extra = {}) => ({ _id: id, syncExternalId: id, syncSourceKey: 'key', swimlaneId: 'lane', sort, ...extra });
const task = (id, position, extra = {}) => ({ externalId: id, googleTaskOrder: { listId: 'L1', parent: '', position, ...extra } });

test('Google Tasks reuses sibling slots without changing the order of local cards or other groups', () => {
  const cards = [
    card('second', 1), card('local', 2, { syncSourceKey: 'other' }), card('first', 3),
    card('child', 4), card('other-list', 5), card('other-lane', 0, { swimlaneId: 'other' }),
  ];
  const tasks = [task('second', '0020'), task('first', '0010'), task('child', '0001', { parent: 'first' }),
    task('other-list', '0000', { listId: 'L2' }), task('other-lane', '0000')];
  assert.deepEqual(planGoogleTaskOrder(cards, tasks, 'key').map(({ card, sort }) => [card._id, sort]),
    [['first', 1], ['second', 3]]);
});

test('Google Tasks establishes distinct positions for new cards that share the same sort value', () => {
  const cards = [card('first', -1), card('second', -1)];
  const tasks = [task('first', '0020'), task('second', '0010')];
  const changes = planGoogleTaskOrder(cards, tasks, 'key');
  assert.deepEqual(changes.map(({ card, sort }) => [card._id, sort]), [['second', -2]]);
  changes.forEach(change => { change.card.sort = change.sort; });
  assert.deepEqual(planGoogleTaskOrder(cards, tasks, 'key'), []);
});
