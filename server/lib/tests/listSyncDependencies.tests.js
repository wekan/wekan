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
    const run = () => as(async () => syncOneList(await Lists.findOneAsync(listId), { fetchers }));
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
      assert.equal((await run()).dependenciesUpdated, 1);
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
