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

describe('List Sync Microsoft To Do write-back', function () {
  this.timeout(60000);

  it('writes text to the correct list while keeping source links and text conflicts', async function () {
    if (!Meteor.isAppTest) this.skip();
    const actor = Random.id(), boardId = Random.id(), listId = Random.id(), swimlaneId = Random.id();
    const context = { userId: actor, isSimulation: false, connection: null, setUserId() {}, unblock() {} };
    const as = work => DDP._CurrentMethodInvocation.withValue(context, work);
    const link = 'Linked:\n- Source: https://example.invalid/pump';
    const task = { id: 'T1', title: 'Pump', body: { contentType: 'html', content: 'Old notes' },
      '@odata.etag': '"version-1"', status: 'notStarted', linkedResources: [
        { displayName: 'Source', webUrl: 'https://example.invalid/pump' },
      ] };
    const writes = [];
    const request = async (url, options) => {
      const { pathname } = new URL(url);
      if (pathname.endsWith('/todo/lists')) return { value: [{ id: 'L1', displayName: 'Pumps' }] };
      if (pathname.endsWith('/lists/L1/tasks')) return { value: [{ ...task }] };
      assert.equal(pathname, '/v1.0/me/todo/lists/L1/tasks/T1');
      assert.equal(options.method, 'PATCH');
      assert.equal(options.headers['If-Match'], '"version-1"');
      writes.push(options.body);
      Object.assign(task, options.body);
      return { ...task };
    };
    const fetchers = { mstodo: async () => ({ mstodo: true, lists: [{ id: 'L1', displayName: 'Pumps', tasks: [{ ...task }] }] }) };
    const run = () => as(async () => syncOneList(await Lists.findOneAsync(listId), { fetchers, writeBackIo: { request } }));
    const card = id => Cards.rawCollection().findOne({ boardId, syncExternalId: id });
    try {
      await Meteor.users.rawCollection().insertOne({ _id: actor, username: `mstodo-${actor}`, profile: {} });
      await Boards.rawCollection().insertOne({ _id: boardId, title: 'Pumps', permission: 'private', archived: false,
        members: [{ userId: actor, isAdmin: true, isActive: true }] });
      await Swimlanes.rawCollection().insertOne({ _id: swimlaneId, boardId, title: 'Lane', archived: false, sort: 0 });
      await Lists.rawCollection().insertOne({ _id: listId, boardId, swimlaneId, title: 'Issues', archived: false, sort: 0 });
      await as(() => Meteor.server.method_handlers.setListSyncSource.apply(context, [listId, {
        type: 'mstodo', projectKey: 'L1', token: 'fixture', fields: ['title', 'description'], writeBack: true,
      }]));
      assert.equal((await run()).created, 1);
      const local = await card('T1');
      const description = `a < b & c\nnext line\n\n${link}`;
      await Cards.rawCollection().updateOne({ _id: local._id }, { $set: { title: 'New pump', description } });
      const updated = await run();
      assert.equal(updated.error, undefined, JSON.stringify(updated));
      assert.deepEqual(writes, [{ title: 'New pump', body: { contentType: 'html', content: 'a &lt; b &amp; c<br>next line' } }]);
      assert.deepEqual((await card('T1')).syncLastSource, { title: 'New pump', description });
      assert.equal((await run()).error, undefined);
      assert.equal(writes.length, 1);
      task.title = 'Microsoft edit';
      await Cards.rawCollection().updateOne({ _id: local._id }, { $set: { title: 'WeKan edit' } });
      assert.equal((await run()).conflicts[0].field, 'title');
      assert.equal(writes.length, 1);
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
