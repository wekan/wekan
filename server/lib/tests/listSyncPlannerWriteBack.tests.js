import assert from 'node:assert/strict';
import { Meteor } from 'meteor/meteor';
import { DDP } from 'meteor/ddp';
import { Random } from 'meteor/random';
import Boards from '/models/boards';
import Cards from '/models/cards';
import Lists from '/models/lists';
import Swimlanes from '/models/swimlanes';
import ListSyncCredentials from '/models/listSyncCredentials';
import ListSyncRunReports from '/server/lib/listSyncRunReports';
import ListSyncTargets from '/server/lib/listSyncTargets';
import { fetchForSync } from '/models/lib/apiImport/plannerapi';
import { syncOneList } from '/server/listSync';

describe('List Sync Microsoft Planner write-back', function () {
  this.timeout(60000);

  it('writes Planner task fields with ETags and leaves conflicting edits for review', async function () {
    if (!Meteor.isAppTest) this.skip();
    const actor = Random.id(), boardId = Random.id(), listId = Random.id(), swimlaneId = Random.id();
    const context = { userId: actor, isSimulation: false, connection: null, setUserId() {}, unblock() {} };
    const as = work => DDP._CurrentMethodInvocation.withValue(context, work);
    const credentials = { token: 'fixture' };
    const fields = ['title', 'description', 'startDate', 'dueDate', 'dueComplete'];
    const task = { id: '21', planId: '20', title: 'Pump', percentComplete: 0,
      startDateTime: null, dueDateTime: null, hasDescription: true, '@odata.etag': 'W/"version-1"' };
    const details = { id: '21', description: 'Original', '@odata.etag': 'W/"details-1"' };
    const writes = [];
    const request = async (address, options) => {
      const url = new URL(address);
      if (url.pathname === '/v1.0/planner/plans/20') return { id: '20', title: 'Pumps' };
      if (url.pathname.endsWith('/buckets')) return { value: [] };
      if (url.pathname === '/v1.0/planner/plans/20/tasks') return { value: [{ ...task }] };
      if (url.pathname === '/v1.0/planner/tasks/21/details') {
        if (options.method === 'GET') return { ...details };
        assert.equal(options.method, 'PATCH');
        assert.equal(options.headers['If-Match'], details['@odata.etag']);
        writes.push(options.body);
        Object.assign(details, options.body);
        return;
      }
      assert.equal(url.pathname, '/v1.0/planner/tasks/21');
      if (options.method === 'GET') return { ...task };
      assert.equal(options.method, 'PATCH');
      assert.equal(options.headers['If-Match'], task['@odata.etag']);
      writes.push(options.body);
      Object.assign(task, options.body, { '@odata.etag': 'W/"version-' + (writes.length + 1) + '"' });
    };
    const fetchers = { plannerapi: () => fetchForSync(credentials, '20', request, fields) };
    const run = (options = {}) => as(async () => syncOneList(await Lists.findOneAsync(listId), {
      fetchers, writeBackIo: { request }, ...options,
    }));
    const card = () => Cards.rawCollection().findOne({ listId, syncExternalId: '21' });
    try {
      await Meteor.users.rawCollection().insertOne({ _id: actor, username: actor, profile: {} });
      await Boards.rawCollection().insertOne({ _id: boardId, title: 'Pumps', permission: 'private', archived: false,
        members: [{ userId: actor, isAdmin: true, isActive: true }] });
      await Swimlanes.rawCollection().insertOne({ _id: swimlaneId, boardId, title: 'Lane', archived: false, sort: 0 });
      await Lists.rawCollection().insertOne({ _id: listId, boardId, swimlaneId, title: 'Tasks', archived: false, sort: 0 });
      await as(() => Meteor.server.method_handlers.setListSyncSource.apply(context, [listId, {
        type: 'plannerapi', projectKey: '20', ...credentials, fields, writeBack: true,
      }]));
      assert.equal((await run()).created, 1);
      const local = await card();
      const due = '2028-04-04T15:00:00.000Z', start = '2028-04-01T09:00:00.000Z';
      await Cards.rawCollection().updateOne({ _id: local._id }, {
        $set: { title: 'New pump', description: 'Updated notes', startAt: new Date(start), dueAt: new Date(due), dueComplete: true },
      });
      const result = await run({
        targetCard: { cardId: local._id, externalId: '21', sourceKey: local.syncSourceKey },
        assertConflictAccess: async () => null,
      });
      assert.equal(result.error, undefined, JSON.stringify(result));
      assert.deepEqual(writes, [{ title: 'New pump', percentComplete: 100, startDateTime: start, dueDateTime: due },
        { description: 'Updated notes' }]);
      assert.deepEqual((await card()).syncLastSource, { title: 'New pump', description: 'Updated notes', dueDate: due, startDate: start, dueComplete: true });

      await Cards.rawCollection().updateOne({ _id: local._id }, { $unset: { dueAt: '' } });
      assert.equal((await run()).error, undefined);
      assert.equal(writes.length, 3);
      assert.deepEqual(writes[2], { dueDateTime: null });
      assert.equal(task.dueDateTime, null);

      task.title = 'Edited remotely';
      await Cards.rawCollection().updateOne({ _id: local._id }, { $set: { title: 'Edited locally' } });
      assert.equal((await run()).conflicts[0].field, 'title');
      assert.equal(writes.length, 3);
    } finally {
      await ListSyncRunReports.rawCollection().deleteMany({ listId });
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
