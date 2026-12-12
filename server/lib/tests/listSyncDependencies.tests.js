import assert from 'node:assert/strict';
import { Meteor } from 'meteor/meteor';
import { DDP } from 'meteor/ddp';
import { Random } from 'meteor/random';
import Boards from '/models/boards';
import Cards from '/models/cards';
import Lists from '/models/lists';
import Swimlanes from '/models/swimlanes';
import ListSyncCredentials from '/models/listSyncCredentials';
import ListSyncTargets from '/server/lib/listSyncTargets';
import { syncOneList } from '/server/listSync';
import { syncDependencies } from '/server/lib/listSyncDependencies';
import { syncSourceKey } from '/models/lib/listSyncSourceIdentity';

describe('List Sync Linear dependencies', function () {
  this.timeout(60000);

  it('links newly synced cards and removes only links owned by Sync', async function () {
    if (!Meteor.isAppTest) this.skip();
    const actor = Random.id(), boardId = Random.id(), listId = Random.id(), swimlaneId = Random.id();
    const context = { userId: actor, isSimulation: false, connection: null, setUserId() {}, unblock() {} };
    const as = work => DDP._CurrentMethodInvocation.withValue(context, work);
    const relation = { id: 'block', type: 'blocks', issue: { id: 'pump' }, relatedIssue: { id: 'valve' } };
    const pump = { id: 'pump', title: 'Pump', relations: [relation] };
    const valve = { id: 'valve', title: 'Valve', inverseRelations: [relation] };
    const fetchers = { linearapi: async () => ({ team: { name: 'Pumps' }, issues: [pump, valve] }) };
    const run = (options = {}) => as(async () => syncOneList(await Lists.findOneAsync(listId), { fetchers, ...options }));
    const card = id => Cards.rawCollection().findOne({ boardId, syncExternalId: id });
    try {
      await Meteor.users.rawCollection().insertOne({ _id: actor, username: `linear-${actor}`, profile: {} });
      await Boards.rawCollection().insertOne({ _id: boardId, title: 'Pumps', permission: 'private', archived: false,
        members: [{ userId: actor, isAdmin: true, isActive: true }] });
      await Swimlanes.rawCollection().insertOne({ _id: swimlaneId, boardId, title: 'Lane', archived: false, sort: 0 });
      await Lists.rawCollection().insertOne({ _id: listId, boardId, swimlaneId, title: 'Issues', archived: false, sort: 0 });
      await as(() => Meteor.server.method_handlers.setListSyncSource.apply(context, [listId, {
        type: 'linearapi', projectKey: '12ab0000-1234-1234-1234-123456789abc',
        token: 'fixture', fields: ['title', 'dependencies'],
      }]));

      const first = await run();
      assert.equal(first.error, undefined, JSON.stringify(first));
      assert.equal(first.dependenciesUpdated, 1);
      const source = await card('pump');
      const target = await card('valve');
      assert.deepEqual(source.cardDependencies.map(({ cardId, type }) => [cardId, type]), [[target._id, 'blocks']]);
      assert.equal((await run()).dependenciesUpdated, 0);

      const local = { cardId: target._id, type: 'related-to', color: '#222222', icon: 'star' };
      await Cards.rawCollection().updateOne({ _id: source._id }, { $push: { cardDependencies: local } });
      pump.relations = [];
      valve.inverseRelations = [];
      const options = { targetCard: { cardId: source._id, externalId: source.syncExternalId, sourceKey: source.syncSourceKey },
        assertConflictAccess: async () => null };
      const preview = await run({ ...options, dryRun: true });
      assert.equal(preview.canApply, true);
      assert.deepEqual(preview.preview.items.map(item => item.fields), [['dependencies']]);
      assert.equal((await card('pump')).cardDependencies.length, 2);
      assert.equal((await run(options)).dependenciesUpdated, 1);
      assert.deepEqual((await card('pump')).cardDependencies, [local]);
    } finally {
      await ListSyncTargets.rawCollection().deleteMany({ listId });
      await ListSyncCredentials.rawCollection().deleteMany({ listId });
      await Cards.rawCollection().deleteMany({ boardId });
      await Lists.rawCollection().deleteOne({ _id: listId });
      await Swimlanes.rawCollection().deleteOne({ _id: swimlaneId });
      await Boards.rawCollection().deleteOne({ _id: boardId });
      await Meteor.users.rawCollection().deleteOne({ _id: actor });
    }
  });
});

describe('List Sync Notion dependencies', function () {
  it('resolves cross-source targets for selected cards without changing other cards', async function () {
    if (!Meteor.isAppTest) this.skip();
    const boardId = Random.id(), listId = Random.id(), targetListId = Random.id();
    const selected = Random.id(), unselected = Random.id(), target = Random.id();
    const sourceId = '00aa1234-1234-1234-1234-123456789ab1';
    const targetSourceId = '00aa1234-1234-1234-1234-123456789ab2';
    const sourceKey = syncSourceKey({ type: 'notionapi', projectKey: sourceId + '/review' });
    const targetSourceKey = syncSourceKey({ type: 'notionapi', projectKey: targetSourceId + '/done' });
    const source = { boardId, listId, syncSourceType: 'notionapi', syncSourceKey: sourceKey, archived: false };
    const relation = { ref: 'related-page', type: 'related-to', notionSourceId: targetSourceId, notionPageId: 'target-page' };
    const options = { list: { boardId, _id: listId, syncSource: { type: 'notionapi' } }, sourceKey,
      tasks: [{ externalId: 'picked', dependencies: [relation] }, { externalId: 'other', dependencies: [relation] }],
      cardScope: { _id: selected, deletedAt: null, archived: false },
      notionCrossSources: true, requireComplete: true, assertCurrent: async () => {} };
    try {
      await Cards.rawCollection().insertMany([
        { ...source, _id: selected, syncExternalId: 'picked' },
        { ...source, _id: unselected, syncExternalId: 'other' },
        { ...source, _id: target, listId: targetListId, syncSourceKey: targetSourceKey, syncExternalId: 'target-page' },
      ]);
      assert.equal(await syncDependencies({ ...options, dryRun: true }), 1);
      assert.equal((await Cards.rawCollection().findOne({ _id: selected })).cardDependencies, undefined);
      assert.equal(await syncDependencies(options), 1);
      assert.equal((await Cards.rawCollection().findOne({ _id: selected })).cardDependencies[0].cardId, target);
      assert.equal((await Cards.rawCollection().findOne({ _id: unselected })).cardDependencies, undefined);
      options.tasks[0].dependencies = undefined;
      assert.equal(await syncDependencies(options), 0);
      assert.equal((await Cards.rawCollection().findOne({ _id: selected })).cardDependencies[0].cardId, target);
    } finally {
      await Cards.rawCollection().deleteMany({ boardId });
    }
  });
});
