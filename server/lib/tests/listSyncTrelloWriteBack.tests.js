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

describe('List Sync Trello write-back', function () {
  this.timeout(60000);

  it('writes text to the correct list while keeping source links and text conflicts', async function () {
    if (!Meteor.isAppTest) this.skip();
    const actor = Random.id(), boardId = Random.id(), listId = Random.id(), swimlaneId = Random.id();
    const context = { userId: actor, isSimulation: false, connection: null, setUserId() {}, unblock() {} };
    const as = work => DDP._CurrentMethodInvocation.withValue(context, work);
    const trelloList = '111111111111111111111111';
    const task = { id: '222222222222222222222222', idList: trelloList, name: 'Pump', desc: 'Old notes', closed: false };
    const writes = [];
    let moved = false;
    let missing = false;
    const request = async (url, options) => {
      const { pathname } = new URL(url);
      assert.match(options.headers.Authorization, /oauth_consumer_key="fixture-key"/);
      if (pathname === `/1/lists/${trelloList}`) return { name: 'Pumps' };
      if (pathname === `/1/lists/${trelloList}/cards`) return missing ? [] : [{ ...task }];
      assert.equal(pathname, `/1/cards/${task.id}`);
      if (options.method === 'GET') return { ...task, ...(moved ? { idList: '333333333333333333333333' } : {}) };
      assert.equal(options.method, 'PUT');
      writes.push(options.body);
      Object.assign(task, options.body);
      return { ...task };
    };
    const fetchers = { trellolist: async () => ({
      trello: true, list: { id: trelloList, name: 'Pumps' }, cards: missing ? [] : [{ ...task }],
    }) };
    const run = () => as(async () => syncOneList(await Lists.findOneAsync(listId), { fetchers, writeBackIo: { request } }));
    const card = id => Cards.rawCollection().findOne({ boardId, syncExternalId: id });
    try {
      await Meteor.users.rawCollection().insertOne({ _id: actor, username: `trello-${actor}`, profile: {} });
      await Boards.rawCollection().insertOne({ _id: boardId, title: 'Pumps', permission: 'private', archived: false,
        members: [{ userId: actor, isAdmin: true, isActive: true }] });
      await Swimlanes.rawCollection().insertOne({ _id: swimlaneId, boardId, title: 'Lane', archived: false, sort: 0 });
      await Lists.rawCollection().insertOne({ _id: listId, boardId, swimlaneId, title: 'Issues', archived: false, sort: 0 });
      await as(() => Meteor.server.method_handlers.setListSyncSource.apply(context, [listId, {
        type: 'trellolist', projectKey: trelloList, token: 'fixture', username: 'fixture-key',
        fields: ['title', 'description'], writeBack: true, writeBackState: true,
      }]));
      assert.equal((await run()).created, 1);
      const local = await card(task.id);
      await Cards.rawCollection().updateOne({ _id: local._id }, { $set: { title: 'New pump', description: '' } });
      moved = true;
      await run();
      assert.equal(writes.length, 0);
      moved = false;
      assert.equal((await run()).error, undefined);
      const settings = await Lists.rawCollection().findOne({ _id: listId });
      assert.equal(settings.syncWriteBackError, undefined, settings.syncWriteBackError);
      assert.deepEqual(writes, [{ name: 'New pump', desc: '' }]);
      assert.deepEqual((await card(task.id)).syncLastSource, { title: 'New pump', description: '' });
      await run();
      assert.equal(writes.length, 1);

      task.name = 'Trello edit';
      await Cards.rawCollection().updateOne({ _id: local._id }, { $set: { title: 'WeKan edit' } });
      assert.equal((await run()).conflicts[0].field, 'title');
      assert.equal(writes.length, 1);
      await Cards.rawCollection().updateOne({ _id: local._id }, {
        $set: { title: task.name, archived: true, archivedAt: new Date() },
      });
      await run();
      assert.deepEqual(writes[1], { closed: true });
      await Cards.rawCollection().updateOne({ _id: local._id }, { $set: { archived: false } });
      await run();
      assert.deepEqual(writes[2], { closed: false });

      missing = true;
      assert.equal((await run()).archived, 1);
      missing = false;
      await run();
      assert.equal(writes.length, 3);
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
