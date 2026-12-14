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
    const task = { id: '222222222222222222222222', idList: trelloList, name: 'Pump', desc: 'Old notes', closed: false, start: '2028-02-29T13:15:00.000Z', due: '2028-03-10T18:30:00.000Z' };
    const other = { id: '444444444444444444444444', idList: trelloList, name: 'Valve', desc: '', closed: false };
    const remoteCards = () => [...(missing ? [] : [{ ...task }]), { ...other }];
    const writes = [];
    let moved = false;
    let missing = false;
    let closedBeforeWrite = false;
    let expectedAuth = 'OAuth oauth_consumer_key="fixture-key", oauth_token="fixture"';
    const scopeKeys = [];
    const request = async (url, options) => {
      const { pathname } = new URL(url);
      assert.equal(options.headers.Authorization, expectedAuth);
      if (pathname === `/1/lists/${trelloList}`) return { name: 'Pumps' };
      if (pathname === `/1/lists/${trelloList}/cards`) return remoteCards();
      assert.equal(pathname, `/1/cards/${task.id}`);
      if (options.method === 'GET') return { ...task, ...(moved ? { idList: '333333333333333333333333' } : {}),
        ...(closedBeforeWrite ? { closed: true } : {}) };
      assert.equal(options.method, 'PUT');
      writes.push(options.body);
      Object.assign(task, options.body);
      return { ...task };
    };
    const fetchers = { trellolist: async () => ({
      trello: true, list: { id: trelloList, name: 'Pumps' }, cards: remoteCards(),
    }) };
    const run = (options = {}) => as(async () => syncOneList(await Lists.findOneAsync(listId), {
      fetchers, writeBackIo: { request }, ...options,
    }));
    const card = id => Cards.rawCollection().findOne({ boardId, syncExternalId: id });
    try {
      await Meteor.users.rawCollection().insertOne({ _id: actor, username: `trello-${actor}`, profile: {} });
      await Boards.rawCollection().insertOne({ _id: boardId, title: 'Pumps', permission: 'private', archived: false,
        members: [{ userId: actor, isAdmin: true, isActive: true }] });
      await Swimlanes.rawCollection().insertOne({ _id: swimlaneId, boardId, title: 'Lane', archived: false, sort: 0 });
      await Lists.rawCollection().insertOne({ _id: listId, boardId, swimlaneId, title: 'Issues', archived: false, sort: 0 });
      await as(() => Meteor.server.method_handlers.setListSyncSource.apply(context, [listId, {
        type: 'trellolist', projectKey: trelloList, token: 'fixture', username: 'fixture-key',
        fields: ['title', 'description', 'startDate', 'dueDate'], writeBack: true, writeBackState: true,
      }]));
      assert.equal((await run()).created, 2);
      const local = await card(task.id);
      assert.equal(local.startAt.toISOString(), task.start);
      assert.equal(local.dueAt.toISOString(), task.due);
      const newDue = '2028-03-11T19:45:00.000Z';
      await Cards.rawCollection().updateOne({ _id: local._id }, {
        $set: { title: 'New pump', description: '', dueAt: new Date(newDue) }, $unset: { startAt: '' },
      });
      moved = true;
      await run();
      assert.equal(writes.length, 0);
      moved = false;
      const unselected = await card(other.id);
      await Cards.rawCollection().updateOne({ _id: unselected._id }, { $set: { title: 'Unselected edit' } });
      const runCard = () => run({
        targetCard: { cardId: local._id, externalId: task.id, sourceKey: local.syncSourceKey },
        assertConflictAccess: async () => null,
      });
      assert.equal((await runCard()).error, undefined);
      assert.equal(other.name, 'Valve');
      assert.equal((await card(other.id)).title, 'Unselected edit');
      await Cards.rawCollection().updateOne({ _id: unselected._id }, { $set: { title: other.name } });
      const settings = await Lists.rawCollection().findOne({ _id: listId });
      assert.match(settings.syncWriteBackError, /Trello card changed while preparing write-back/);
      assert.deepEqual(writes, [{ name: 'New pump', desc: '', start: null, due: newDue }]);
      assert.deepEqual((await card(task.id)).syncLastSource, { title: 'New pump', description: '', startDate: '', dueDate: newDue });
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
      assert.equal((await runCard()).error, undefined);
      assert.deepEqual(writes[2], { closed: false });

      missing = true;
      assert.equal((await run()).archived, 1);
      missing = false;
      await run();
      assert.equal(writes.length, 3);

      await Lists.rawCollection().updateOne({ _id: listId }, { $unset: { syncSource: '' } });
      expectedAuth = 'OAuth oauth_consumer_key="scope-key", oauth_token="scope-token"';
      const archive = at => Cards.rawCollection().updateOne({ _id: local._id }, { $set: { archived: true, archivedAt: at } });
      const restore = () => Cards.rawCollection().updateOne({ _id: local._id }, { $set: { archived: false } });
      const oldArchive = new Date(Date.now() - 60000);
      for (const [type, id] of [['card', local._id], ['swimlane', swimlaneId]]) {
        await restore();
        const [settings] = await as(() => Meteor.server.method_handlers.getScopedSyncSettings.apply(context, [type, id]));
        scopeKeys.push(settings.key);
        await as(() => Meteor.server.method_handlers.setScopedSyncSettings.apply(context, [type, id, listId, {
          key: settings.key, version: settings.version, sourceKey: local.syncSourceKey, token: 'scope-token', username: 'scope-key',
          fields: ['title'], archiveCards: false, writeBack: true, trelloArchiveWriteBack: true,
        }]));
        const runScope = () => run({
          ...(type === 'card' ? { targetCard: { cardId: id, externalId: task.id, sourceKey: local.syncSourceKey } }
            : { targetSwimlane: { swimlaneId: id, sourceKey: local.syncSourceKey } }),
          assertConflictAccess: async () => null,
        });
        const before = writes.length;
        await archive(oldArchive);
        await runScope();
        assert.equal(writes.length, before);

        await archive(new Date());
        assert.equal(await as(() => Meteor.server.method_handlers.canRunScopedSync.call(context, type, id)), true);
        moved = true;
        assert.match((await runScope()).error, /Trello card changed/);
        moved = false;
        closedBeforeWrite = true;
        assert.match((await runScope()).error, /Trello card changed/);
        closedBeforeWrite = false;
        assert.equal(writes.length, before);
        assert.equal((await card(task.id)).syncClosedByWeKan, undefined);

        assert.equal((await runScope()).error, undefined);
        assert.equal((await runScope()).error, undefined);
        assert.equal((await card(task.id)).syncClosedByWeKan, true);
        await restore();
        assert.equal((await runScope()).error, undefined);
        assert.equal((await runScope()).error, undefined);
        assert.deepEqual(writes.slice(before), [{ closed: true }, { closed: false }]);
        assert.equal((await card(task.id)).syncClosedByWeKan, undefined);
        assert.equal(other.closed, false);
      }
    } finally {
      await Cards.rawDatabase().collection('scopedSyncSettings').deleteMany({ _id: { $in: scopeKeys } });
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
