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
      dueDateTime: { dateTime: '2026-12-10T14:30:00', timeZone: 'UTC' },
      '@odata.etag': '"version-1"', status: 'notStarted', linkedResources: [
        { displayName: 'Source', webUrl: 'https://example.invalid/pump' },
      ] };
    const writes = [];
    const request = async (url, options) => {
      const { pathname } = new URL(url);
      if (pathname.endsWith('/todo/lists')) return { value: [{ id: 'L1', displayName: 'Pumps' }] };
      if (pathname.endsWith('/lists/L1/tasks')) return { value: task.removed ? [] : [{ ...task }] };
      assert.equal(pathname, '/v1.0/me/todo/lists/L1/tasks/T1');
      assert.equal(options.method, 'PATCH');
      assert.equal(options.headers['If-Match'], '"version-1"');
      writes.push(options.body);
      Object.assign(task, options.body);
      return { ...task };
    };
    const fetchers = { mstodo: async () => ({ mstodo: true, lists: [{ id: 'L1', displayName: 'Pumps', tasks: task.removed ? [] : [{ ...task }] }] }) };
    const run = () => as(async () => syncOneList(await Lists.findOneAsync(listId), { fetchers, writeBackIo: { request } }));
    const card = id => Cards.rawCollection().findOne({ boardId, syncExternalId: id });
    try {
      await Meteor.users.rawCollection().insertOne({ _id: actor, username: `mstodo-${actor}`, profile: {} });
      await Boards.rawCollection().insertOne({ _id: boardId, title: 'Pumps', permission: 'private', archived: false,
        members: [{ userId: actor, isAdmin: true, isActive: true }] });
      await Swimlanes.rawCollection().insertOne({ _id: swimlaneId, boardId, title: 'Lane', archived: false, sort: 0 });
      await Lists.rawCollection().insertOne({ _id: listId, boardId, swimlaneId, title: 'Issues', archived: false, sort: 0 });
      await as(() => Meteor.server.method_handlers.setListSyncSource.apply(context, [listId, {
        type: 'mstodo', projectKey: 'L1', token: 'fixture', fields: ['title', 'description', 'dueDate'], writeBack: true, writeBackState: true,
      }]));
      assert.equal((await run()).created, 1);
      const local = await card('T1');
      assert.equal(local.dueAt.toISOString(), '2026-12-10T14:30:00.000Z');
      const description = `a < b & c\nnext line\n\n${link}`;
      await Cards.rawCollection().updateOne({ _id: local._id }, { $set: { title: 'New pump', description, dueAt: new Date('2026-12-11T16:45:00Z') } });
      const updated = await run();
      assert.equal(updated.error, undefined, JSON.stringify(updated));
      assert.deepEqual(writes, [{ title: 'New pump', body: { contentType: 'html', content: 'a &lt; b &amp; c<br>next line' },
        dueDateTime: { dateTime: '2026-12-11T16:45:00.000', timeZone: 'UTC' } }]);
      assert.deepEqual((await card('T1')).syncLastSource, { title: 'New pump', description, dueDate: '2026-12-11T16:45:00.000Z' });
      assert.equal((await run()).error, undefined);
      assert.equal(writes.length, 1);
      task.title = 'Microsoft edit';
      await Cards.rawCollection().updateOne({ _id: local._id }, { $set: { title: 'WeKan edit' } });
      assert.equal((await run()).conflicts[0].field, 'title');
      assert.equal(writes.length, 1);

      await Cards.rawCollection().updateOne({ _id: local._id }, { $set: { title: task.title } });
      task.dueDateTime = { dateTime: '2026-12-11T16:45:00', timeZone: 'Pacific Standard Time' };
      assert.equal((await run()).error, undefined);
      assert.equal((await card('T1')).dueAt.toISOString(), '2026-12-12T00:45:00.000Z');
      task.dueDateTime = { dateTime: '2026-11-01T01:30:00', timeZone: 'Pacific Standard Time' };
      assert.match((await run()).error, /invalid or ambiguous due date/);
      assert.equal((await card('T1')).dueAt.toISOString(), '2026-12-12T00:45:00.000Z');
      task.dueDateTime = null;
      const removed = await run();
      assert.equal(removed.error, undefined, JSON.stringify(removed));
      assert.equal((await card('T1')).dueAt ?? null, null);
      assert.equal((await card('T1')).syncLastSource.dueDate, '');

      task.status = 'waitingOnOthers';
      task.recurrence = { pattern: { type: 'daily' } };
      await Cards.rawCollection().updateOne({ _id: local._id }, {
        $set: { title: task.title, archived: true, archivedAt: new Date() },
      });
      await run();
      assert.equal(writes.length, 1);
      delete task.recurrence;
      await run();
      assert.deepEqual(writes[1], { status: 'completed' });
      assert.equal((await card('T1')).syncMsTodoPreviousStatus, 'waitingOnOthers');

      await Cards.rawCollection().updateOne({ _id: local._id }, { $set: { archived: false } });
      await run();
      assert.deepEqual(writes[2], { status: 'waitingOnOthers' });
      assert.equal((await card('T1')).syncMsTodoPreviousStatus, undefined);

      task.removed = true;
      assert.equal((await run()).archived, 1);
      const archived = await card('T1');
      assert.equal(archived.syncArchivedFromSourceAt.getTime(), archived.archivedAt.getTime());
      task.removed = false;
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
