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

for (const type of ['asana', 'clickupapi', 'linearapi']) describe(`List Sync ${type} subtasks`, function () {
  this.timeout(60000);

  it('mirrors parent changes, preserves local parents and defers an archive', async function () {
    if (!Meteor.isAppTest) this.skip();
    const actor = Random.id(), boardId = Random.id(), listId = Random.id(), swimlaneId = Random.id();
    const context = { userId: actor, isSimulation: false, connection: null, setUserId() {}, unblock() {} };
    const as = work => DDP._CurrentMethodInvocation.withValue(context, work);
    const asana = type === 'asana';
    const linear = type === 'linearapi';
    const clickup = type === 'clickupapi';
    const task = (id, name) => asana ? { gid: id, name } : linear ? { id, title: name } : { id, name };
    const parent = id => asana ? { gid: id } : linear ? { id } : id;
    const pump = task('21', 'Pump');
    const valve = { ...task('22', 'Valve'), parent: parent('21') };
    const seal = task('23', 'Seal');
    const start = new Date('2028-02-29T14:15:00Z'), due = new Date('2028-03-15T17:45:00Z');
    if (asana) Object.assign(valve, { start_at: null, start_on: '2028-02-29', due_at: due.toISOString(), due_on: null });
    if (clickup) Object.assign(valve, { start_date: String(start.getTime()), due_date: due.getTime() });
    if (linear) {
      pump.relations = [{ id: 'edge', type: 'blocks', issue: { id: pump.id }, relatedIssue: { id: seal.id } }];
      valve.dueDate = '2028-02-29';
    }
    let tasks = [pump, valve, seal];
    const fetchers = { [type]: async () => asana
      ? { project: { name: 'Pumps' }, data: tasks }
      : linear ? { team: { name: 'Pumps' }, issues: tasks } : { list: { id: '20', name: 'Pumps' }, tasks } };
    const run = () => as(async () => syncOneList(await Lists.findOneAsync(listId), { fetchers }));
    const card = id => Cards.rawCollection().findOne({ boardId, syncExternalId: id });
    try {
      await Meteor.users.rawCollection().insertOne({ _id: actor, username: `${type}-${actor}`, profile: {} });
      await Boards.rawCollection().insertOne({ _id: boardId, title: 'Pumps', permission: 'private', archived: false,
        members: [{ userId: actor, isAdmin: true, isActive: true }] });
      await Swimlanes.rawCollection().insertOne({ _id: swimlaneId, boardId, title: 'Lane', archived: false, sort: 0 });
      await Lists.rawCollection().insertOne({ _id: listId, boardId, swimlaneId, title: 'Issues', archived: false, sort: 0 });
      await as(() => Meteor.server.method_handlers.setListSyncSource.apply(context, [listId, {
        type, projectKey: linear ? '12ab0000-1234-1234-1234-123456789abc' : '20',
        token: 'fixture', fields: ['title', 'subtasks', ...(linear ? ['dependencies', 'dueDate'] : []), ...(asana || clickup ? ['startDate', 'dueDate'] : [])],
      }]));

      const first = await run();
      assert.equal(first.error, undefined, JSON.stringify(first));
      assert.equal(first.subtasksUpdated, 1);
      const pumpCard = await card('21');
      const valveCard = await card('22');
      const sealCard = await card('23');
      assert.deepEqual(valveCard.parentIds, [pumpCard._id]);
      if (linear) {
        assert.equal(first.dependenciesUpdated, 1);
        assert.equal(valveCard.dueAt.toISOString(), '2028-02-29T00:00:00.000Z');
        delete valve.dueDate;
        assert.equal((await run()).updated, 0);
        assert.equal((await card('22')).dueAt.toISOString(), '2028-02-29T00:00:00.000Z');
        valve.dueDate = null;
        assert.equal((await run()).updated, 1);
        assert.equal((await card('22')).dueAt ?? null, null);
        assert.deepEqual(pumpCard.cardDependencies.map(({ cardId, type }) => [cardId, type]), [[sealCard._id, 'blocks']]);
      }
      if (asana) {
        assert.equal(valveCard.startAt.toISOString(), '2028-02-29T00:00:00.000Z');
        assert.deepEqual(valveCard.dueAt, due);
        valve.start_on = null;
        delete valve.due_at;
        assert.equal((await run()).updated, 1);
        assert.equal((await card('22')).startAt ?? null, null);
        assert.deepEqual((await card('22')).dueAt, due);
      }
      if (clickup) {
        assert.deepEqual(valveCard.startAt, start);
        assert.deepEqual(valveCard.dueAt, due);
        valve.start_date = null;
        delete valve.due_date;
        assert.equal((await run()).updated, 1);
        const current = await card('22');
        assert.equal(current.startAt ?? null, null);
        assert.deepEqual(current.dueAt, due);
      }
      assert.equal((await run()).subtasksUpdated, 0);

      if (!asana) {
        delete valve.parent;
        assert.equal((await run()).subtasksUpdated, 0);
        assert.deepEqual((await card('22')).parentIds, [pumpCard._id]);
        valve.parent = null;
        assert.equal((await run()).subtasksUpdated, 1);
        assert.deepEqual((await card('22')).parentIds, []);
        valve.parent = parent('21');
        assert.equal((await run()).subtasksUpdated, 1);
      }

      // A change between two parents must also work with no local parent to retain.
      valve.parent = parent('23');
      assert.equal((await run()).subtasksUpdated, 1);
      assert.deepEqual((await card('22')).parentIds, [sealCard._id]);
      valve.parent = parent('21');
      assert.equal((await run()).subtasksUpdated, 1);

      const local = Random.id();
      await Cards.rawCollection().insertOne({ _id: local, title: 'Local parent', boardId, listId, swimlaneId });
      await Cards.rawCollection().updateOne({ _id: valveCard._id }, { $push: { parentIds: local } });
      valve.parent = parent('23');
      tasks = [valve, seal];
      const moved = await run();
      assert.equal(moved.subtasksUpdated, 1, JSON.stringify(moved));
      assert.deepEqual((await card('22')).parentIds, [local, sealCard._id]);
      assert.equal((await run()).archived, 1);
      assert.equal((await card('21')).archived, true);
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
