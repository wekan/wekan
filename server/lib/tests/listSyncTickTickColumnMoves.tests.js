import assert from 'node:assert/strict';
import { DDP } from 'meteor/ddp';
import { Meteor } from 'meteor/meteor';
import { Random } from 'meteor/random';
import Boards from '/models/boards';
import Cards from '/models/cards';
import Lists from '/models/lists';
import Swimlanes from '/models/swimlanes';
import ListSyncCredentials from '/models/listSyncCredentials';
import ListSyncTargets from '/server/lib/listSyncTargets';
import { fetch as fetchTickTick, fetchForSync } from '/models/lib/apiImport/ticktickapi';
import { syncOneList } from '/server/listSync';

describe('TickTick mapped column List Sync', function () {
  this.timeout(60000);

  const project = { id: 'release-project', name: 'Release project' };
  const columns = [{ id: 'ready', name: 'Review' }, { id: 'done', name: 'Review' }];

  it('moves an imported task between same-name columns before the first Sync', async function () {
    if (!Meteor.isAppTest) this.skip();
    const actor = Random.id();
    const invocation = { userId: actor, isSimulation: false, connection: null, setUserId() {}, unblock() {} };
    const as = work => DDP._CurrentMethodInvocation.withValue(invocation, work);
    const call = (name, ...args) => as(() => Meteor.server.method_handlers[name].call(invocation, ...args));
    const moving = { id: 't1', projectId: project.id, title: 'Release', content: 'Notes', columnId: 'ready',
      status: 0, isAllDay: true, dueDate: '2026-12-17' };
    const unassigned = { id: 't2', projectId: project.id, title: 'Unassigned', columnId: null, status: 0 };
    const request = async () => structuredClone({ project, columns, tasks: [moving, unassigned] });
    const credentials = { token: 'fixture' };
    const snapshot = await fetchTickTick(credentials, project.id, request);
    const listIds = [];
    let boardId;
    try {
      await Meteor.users.rawCollection().insertOne({ _id: actor, username: 'ticktick-' + actor, profile: {} });
      boardId = await call('importBoard', snapshot, { apiImportProject: project.id }, 'ticktickapi', undefined);
      const read = id => Cards.rawCollection().findOne({ boardId, syncExternalId: id });
      const original = await read(moving.id);
      assert.equal(original.dueAt.toISOString(), '2026-12-17T00:00:00.000Z');
      const tasks = await Lists.findOneAsync({ boardId, title: 'Tasks' });
      const local = await Cards.rawCollection().findOne({ boardId, listId: tasks._id });
      assert.equal(local.title, unassigned.title);
      for (const [title, column] of [['Review', 'ready'], ['Review (2)', 'done']]) {
        const list = await Lists.findOneAsync({ boardId, title });
        listIds.push(list._id);
        const source = await call('listSyncImportSource', list._id);
        assert.equal(source.projectKey, project.id + '/' + column);
        await call('setListSyncSource', list._id, {
          type: 'ticktickapi', ...credentials, projectKey: source.projectKey,
          fields: ['title', 'description', 'dueDate', 'dueComplete'],
        });
      }
      assert.equal(original.listId, listIds[0]);
      await Cards.rawCollection().updateOne({ _id: original._id }, { $set: { description: 'Local note' } });
      Object.assign(moving, { title: 'Released', status: 2, dueDate: null, columnId: 'done' });
      const fetchers = { ticktickapi: source => fetchForSync(credentials, source.projectKey, request) };
      for (const listId of listIds) {
        const result = await as(async () => syncOneList(await Lists.findOneAsync(listId), {
          fetchers, assertConflictAccess: async () => null,
        }));
        assert.equal(result.created, 0, JSON.stringify(result));
      }
      const moved = await read(moving.id);
      assert.equal(moved._id, original._id);
      assert.equal(moved.listId, listIds[1]);
      assert.equal(moved.title, moving.title);
      assert.equal(moved.description, 'Local note');
      assert.equal(moved.dueComplete, true);
      assert.ok(!moved.dueAt);
      assert.equal((await Cards.rawCollection().findOne({ _id: local._id })).listId, tasks._id);
      listIds.push(tasks._id);
      await call('setListSyncSource', tasks._id, {
        type: 'ticktickapi', ...credentials, projectKey: project.id + '/~',
        fields: ['title', 'description', 'dueDate', 'dueComplete'],
      });
      const syncTasks = () => as(async () => syncOneList(await Lists.findOneAsync(tasks._id), {
        fetchers, assertConflictAccess: async () => null,
      }));
      unassigned.columnId = '';
      delete moving.columnId;
      await syncTasks();
      assert.equal((await read(moving.id)).listId, listIds[1]);
      moving.columnId = null;
      await syncTasks();
      const cleared = await read(moving.id);
      assert.equal(cleared._id, original._id);
      assert.equal(cleared.listId, tasks._id);
      assert.equal(cleared.description, 'Local note');
      assert.equal(await Cards.rawCollection().countDocuments({ boardId }), 2);
    } finally {
      if (boardId) {
        await ListSyncTargets.rawCollection().deleteMany({ listId: { $in: listIds } });
        await ListSyncCredentials.rawCollection().deleteMany({ listId: { $in: listIds } });
        await Cards.rawCollection().deleteMany({ boardId });
        await Lists.rawCollection().deleteMany({ boardId });
        await Swimlanes.rawCollection().deleteMany({ boardId });
        await Boards.rawCollection().deleteOne({ _id: boardId });
      }
      await Meteor.users.rawCollection().deleteOne({ _id: actor });
    }
  });

  it('moves an existing task only when its new column is confirmed', async function () {
    if (!Meteor.isAppTest) this.skip();
    const [actor, boardId, lane, readyList, doneList] = Array.from({ length: 5 }, () => Random.id());
    const listIds = [readyList, doneList];
    const invocation = { userId: actor, isSimulation: false, connection: null, setUserId() {}, unblock() {} };
    const as = work => DDP._CurrentMethodInvocation.withValue(invocation, work);
    const moving = { id: 't1', projectId: project.id, title: 'Release tasks', content: 'Source notes', columnId: 'ready', status: 0 };
    const stationary = { id: 't2', projectId: project.id, title: 'Unchanged task', columnId: 'ready', status: 0 };
    const unassigned = { id: 't3', projectId: project.id, title: 'Unassigned task', columnId: null, status: 0 };
    let tasks = [moving, stationary, unassigned];
    const request = async (address, options) => {
      assert.equal(address, 'https://api.ticktick.com/open/v1/project/release-project/data');
      assert.equal(options.headers.Authorization, 'Bearer fixture');
      return { project, columns, tasks };
    };
    const fetchers = { ticktickapi: (source, credential) => fetchForSync(credential, source.projectKey, request) };
    const run = (listId, options = {}) => as(async () => syncOneList(await Lists.findOneAsync(listId), {
      fetchers, assertConflictAccess: async () => null, ...options,
    }));
    const card = async id => {
      const rows = await Cards.rawCollection().find({ boardId, syncExternalId: id }).toArray();
      assert.equal(rows.length, 1, 'the project task has exactly one local card');
      return rows[0];
    };
    try {
      await Meteor.users.rawCollection().insertOne({ _id: actor, username: 'ticktick-' + actor, profile: {} });
      await Boards.rawCollection().insertOne({ _id: boardId, title: 'Column mappings', permission: 'private', archived: false,
        members: [{ userId: actor, isAdmin: true, isActive: true }] });
      await Swimlanes.rawCollection().insertOne({ _id: lane, boardId, title: 'Work', archived: false, sort: 0 });
      for (const [listId, column] of [[readyList, 'ready'], [doneList, 'done']]) {
        await Lists.rawCollection().insertOne({ _id: listId, boardId, swimlaneId: lane, title: column, archived: false, sort: 0 });
        await as(() => Meteor.server.method_handlers.setListSyncSource.call(invocation, listId, {
          type: 'ticktickapi', projectKey: project.id + '/' + column, token: 'fixture',
          fields: ['title', 'description', 'dueComplete'],
        }));
      }
      assert.equal((await run(readyList)).created, 2);
      assert.equal((await run(doneList)).created, 0);
      const original = await card(moving.id);
      assert.equal(original.dueComplete, false);
      await Cards.rawCollection().updateOne({ _id: original._id }, { $set: { description: 'Local note' } });

      moving.columnId = 'done';
      moving.status = 2;
      const preview = await run(doneList, { dryRun: true });
      assert.equal(preview.preview.created, 0);
      assert.equal(preview.preview.items.length, 1);
      assert.ok(preview.preview.items[0].fields.includes('list'));
      assert.ok(preview.preview.items[0].fields.includes('dueComplete'));
      assert.ok(!preview.preview.items[0].fields.includes('description'));
      assert.equal((await card(moving.id)).listId, readyList);
      const moved = await run(doneList);
      assert.equal(moved.error, undefined, JSON.stringify(moved));
      assert.equal(moved.created, 0);
      assert.equal(moved.moved, 1);
      const completed = await card(moving.id);
      assert.equal(completed._id, original._id);
      assert.equal(completed.listId, doneList);
      assert.equal(completed.dueComplete, true);
      assert.equal(completed.description, 'Local note');
      assert.equal((await run(readyList)).created, 0);
      assert.equal((await run(doneList)).moved, undefined);

      tasks = [stationary, unassigned];
      assert.equal((await run(doneList)).archived, 0);
      assert.equal((await card(moving.id)).listId, doneList);
      assert.equal((await card(moving.id)).archived, false);

      moving.columnId = null;
      tasks = [moving, stationary, unassigned];
      assert.equal((await run(readyList)).created, 0);
      assert.equal((await run(doneList)).archived, 0);
      assert.equal((await card(moving.id)).listId, doneList);
      assert.equal(await Cards.rawCollection().countDocuments({ boardId, syncExternalId: unassigned.id }), 0);

      moving.columnId = 'ready';
      moving.status = 0;
      const returned = await run(readyList, { scheduled: true });
      assert.equal(returned.moved, 1, JSON.stringify(returned));
      const reopened = await card(moving.id);
      assert.equal(reopened._id, original._id);
      assert.equal(reopened.listId, readyList);
      assert.equal(reopened.dueComplete, false);
      assert.equal(reopened.description, 'Local note');
    } finally {
      await ListSyncTargets.rawCollection().deleteMany({ listId: { $in: listIds } });
      await ListSyncCredentials.rawCollection().deleteMany({ listId: { $in: listIds } });
      await Cards.rawCollection().deleteMany({ boardId });
      await Lists.rawCollection().deleteMany({ boardId });
      await Swimlanes.rawCollection().deleteMany({ boardId });
      await Boards.rawCollection().deleteOne({ _id: boardId });
      await Meteor.users.rawCollection().deleteOne({ _id: actor });
    }
  });
});
