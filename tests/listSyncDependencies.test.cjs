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

  const styled = { ...planned.cardDependencies[1], color: '#334455', icon: 'flag' };
  assert.deepEqual(planSyncedDependencies({
    ...card, ...planned, cardDependencies: [local, styled],
  }, [], ids), { cardDependencies: [local, styled], syncDependencyKeys: [] });
});

test('List Sync resolves Notion cross-source relations and Quire references to retained cards', async () => {
  const { registerHooks } = require('node:module');
  const { pathToFileURL } = require('node:url');
  const { resolve } = require('node:path');
  const { syncSourceKey } = require('../models/lib/listSyncSourceIdentity.js');
  const sourceId = '00aa1234-1234-1234-1234-123456789ab1';
  const pageId = '00aa1234-1234-1234-1234-123456789ab2';
  const otherKey = syncSourceKey({ type: 'notionapi', projectKey: sourceId });
  const doc = { _id: 'local', syncExternalId: 'original' };
  const writes = [];
  let candidates = [{ _id: 'matching', syncExternalId: pageId, syncSourceKey: otherKey }];
  globalThis.testNotionDependencyCards = {
    find(selector) {
      assert.equal(selector.boardId, 'board');
      if (selector.listId) return { fetchAsync: async () => [doc] };
      if (selector._id) {
        assert.deepEqual(selector._id, { $in: ['matching'] });
        return { fetchAsync: async () => [candidates[0]] };
      }
      assert.equal(selector.syncSourceType, 'notionapi');
      assert.deepEqual(selector.$or[0], { syncSourceKey: { $in: [otherKey] } });
      assert.match(otherKey.slice(0, -2) + '/review"]', new RegExp(selector.$or[1].syncSourceKey.$regex));
      assert.deepEqual(selector.syncExternalId, { $in: [pageId] });
      return { fetchAsync: async () => candidates };
    },
    async updateAsync(selector, update) {
      writes.push(update.$set);
      Object.assign(doc, update.$set);
      return 1;
    },
  };
  const hook = registerHooks({
    resolve(specifier, context, next) {
      if (specifier === '/models/cards') return {
        url: 'data:text/javascript,export default globalThis.testNotionDependencyCards;', shortCircuit: true,
      };
      if (specifier.startsWith('/models/')) return {
        url: pathToFileURL(resolve(__dirname, '..', specifier.slice(1) + '.js')).href, shortCircuit: true,
      };
      return next(specifier, context);
    },
  });
  try {
    const { syncDependencies } = await import('../server/lib/listSyncDependencies.js');
    const options = { list: { boardId: 'board', _id: 'list' }, sourceKey: 'local-source', notionCrossSources: true,
      tasks: [{ externalId: 'original', dependencies: [{
        ref: JSON.stringify([sourceId, pageId]), notionSourceId: sourceId, notionPageId: pageId, type: 'related-to',
      }] }], assertCurrent: async () => {} };
    assert.equal(await syncDependencies(options), 1);
    assert.deepEqual(writes[0].cardDependencies.map(edge => edge.cardId), ['matching']);
    candidates = [...candidates, { ...candidates[0], _id: 'duplicate' }];
    assert.equal(await syncDependencies(options), 0);
    assert.equal(writes.length, 1);
    options.tasks[0].dependencies = [];
    options.tasks[0].checkedRelationSourceIds = [];
    assert.equal(await syncDependencies(options), 0);
    assert.deepEqual(doc.cardDependencies.map(edge => edge.cardId), ['matching']);
    options.tasks[0].checkedRelationSourceIds = [sourceId];
    assert.equal(await syncDependencies(options), 1);
    assert.deepEqual(doc.cardDependencies, []);

    const statusKey = syncSourceKey({ type: 'notionapi', projectKey: sourceId + '/review' });
    const targetKey = syncSourceKey({ type: 'notionapi', projectKey: sourceId + '/done' });
    const unrelatedKey = syncSourceKey({ type: 'notionapi', projectKey: pageId + '/done' });
    const target = { _id: 'matching', syncExternalId: pageId, syncSourceKey: targetKey };
    const scoped = {
      ...options, sourceKey: statusKey,
      list: { ...options.list, syncSource: { type: 'notionapi' } },
      tasks: [{ externalId: 'original', dependencies: [{ ref: pageId, type: 'related-to' }] }],
      cardScope: { _id: 'local' },
    };
    globalThis.testNotionDependencyCards.find = selector => {
      assert.equal(selector.boardId, 'board');
      if (selector.listId) return { fetchAsync: async () => [doc] };
      if (selector._id) return { fetchAsync: async () => [target] };
      if (!selector.syncExternalId) {
        assert.deepEqual(selector.$or, [{ _id: 'matching', syncExternalId: pageId, syncSourceKey: targetKey }]);
        return { countAsync: async () => 1 };
      }
      assert.equal(selector.deletedAt, null);
      const pattern = new RegExp(selector.$or[1].syncSourceKey.$regex);
      assert.match(targetKey, pattern);
      assert.doesNotMatch(unrelatedKey, pattern);
      return { fetchAsync: async () => [target, { ...target, _id: 'unrelated', syncSourceKey: unrelatedKey }] };
    };
    assert.equal(await syncDependencies(scoped), 1);
    assert.deepEqual(doc.cardDependencies.map(({ cardId }) => cardId), ['matching']);
    scoped.tasks[0].dependencies = undefined;
    assert.equal(await syncDependencies({ ...scoped, requireComplete: true }), 0);
    scoped.tasks[0].dependencies = [];
    assert.equal(await syncDependencies(scoped), 1);
    assert.deepEqual(doc.cardDependencies, []);

    const quireTarget = { _id: 'target', syncExternalId: 'target-oid' };
    globalThis.testNotionDependencyCards.find = selector => {
      assert.equal(selector.boardId, 'board');
      assert.equal(selector.listId, 'list');
      if (selector.syncSourceType) {
        assert.equal(selector.syncSourceType, 'quireapi');
        assert.equal(selector.deletedAt, null);
        assert.deepEqual(selector.syncExternalId.$in, ['original', 'target-oid']);
        return { fetchAsync: async () => [doc, quireTarget] };
      }
      assert.deepEqual(selector.syncExternalId.$in, ['original']);
      return { fetchAsync: async () => [doc] };
    };
    const quire = {
      ...options, list: { ...options.list, syncSource: { type: 'quireapi' } },
      notionCrossSources: false,
      tasks: [{ externalId: 'original', dependencies: [{ ref: 'target-oid', type: 'blocks' }] }],
    };
    assert.equal(await syncDependencies(quire), 1);
    assert.deepEqual(doc.cardDependencies.map(({ cardId }) => cardId), ['target']);
    assert.equal(await syncDependencies(quire), 0);

    const zenkitSource = projectKey => syncSourceKey({ type: 'zenkit', projectKey });
    const zenkitTarget = { _id: 'zenkit-target', syncExternalId: 'target-oid',
      syncSourceKey: zenkitSource('collection/status/2') };
    let visible = true;
    globalThis.testNotionDependencyCards.find = selector => {
      assert.equal(selector.boardId, 'board');
      if (selector.listId) return { fetchAsync: async () => [doc] };
      if (selector.$or) {
        assert.deepEqual(selector.$or, [zenkitTarget]);
        return { countAsync: async () => 1 };
      }
      const pattern = new RegExp(selector.syncSourceKey.$regex);
      assert.match(zenkitTarget.syncSourceKey, pattern);
      assert.match(zenkitSource('collection/status/~'), pattern);
      assert.doesNotMatch(zenkitSource('collection-other/status/2'), pattern);
      assert.doesNotMatch(zenkitSource('collection'), pattern);
      return { fetchAsync: async () => visible ? [zenkitTarget] : [] };
    };
    const zenkit = { ...quire, sourceKey: zenkitSource('collection/status/1'),
      list: { ...quire.list, syncSource: { type: 'zenkit' } } };
    assert.equal(await syncDependencies(zenkit), 1);
    assert.deepEqual(doc.cardDependencies.map(({ cardId }) => cardId), ['zenkit-target']);
    visible = false;
    assert.equal(await syncDependencies(zenkit), 0);
    zenkit.tasks[0].dependencies = [];
    assert.equal(await syncDependencies(zenkit), 1);
    assert.deepEqual(doc.cardDependencies, []);
  } finally {
    hook.deregister();
    delete globalThis.testNotionDependencyCards;
  }
});
