const assert = require('node:assert/strict');
const { test } = require('node:test');

test('List Sync mirrors owned dependencies while preserving locally created and styled links', async () => {
  const { planSyncedDependencies } = await import('../models/lib/listSyncDependencies.js');
  const ids = new Map([['pump', 'p'], ['valve', 'v'], ['seal', 's']]);
  const local = { cardId: 's', type: 'related-to', color: '#222222' };
  const card = { _id: 'p', cardDependencies: [local] };
  const upstream = [
    { ref: 'seal', type: 'related-to' },
    { ref: 'valve', type: 'blocks' },
    { ref: 'valve', type: 'blocks' },
    { ref: 'pump', type: 'blocks' },
    { ref: 'another-board', type: 'blocks' },
  ];
  const planned = planSyncedDependencies(card, upstream, ids);
  assert.deepEqual(planned.cardDependencies.map(edge => [edge.cardId, edge.type]), [['s', 'related-to'], ['v', 'blocks']]);
  assert.deepEqual(planned.syncDependencyKeys, [JSON.stringify(['v', 'blocks'])]);
  assert.equal(planSyncedDependencies({ ...card, ...planned }, upstream, ids), null);
  assert.deepEqual(planSyncedDependencies({ ...card, ...planned }, [], ids), {
    cardDependencies: [local], syncDependencyKeys: [],
  });

  const styled = { ...planned.cardDependencies[1], icon: 'star' };
  assert.deepEqual(planSyncedDependencies({
    ...card, ...planned, cardDependencies: [local, styled],
  }, [], ids), { cardDependencies: [local, styled], syncDependencyKeys: [] });
});
