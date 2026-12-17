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
import { fetch as fetchSource, fetchForSync } from '/models/lib/apiImport/clickupapi';
import { syncOneList } from '/server/listSync';

describe('ClickUp mapped status List Sync', function () {
  this.timeout(60000);

  it('moves home-list tasks across statuses and excludes shared tasks from another home list', async function () {
    if (!Meteor.isAppTest) this.skip();
    await checkMove(false);
  });

  it('closes a renamed imported task while keeping another workflow visible only in the whole list', async function () {
    if (!Meteor.isAppTest) this.skip();
    await checkMove(true);
  });

  async function checkMove(imported) {
    const actor = Random.id();
    let boardId = Random.id();
    const listIds = [];
    const fields = ['title', 'description', 'subtasks', 'startDate', 'dueDate'];
    const invocation = { userId: actor, isSimulation: false, connection: null, setUserId() {}, unblock() {} };
    const as = work => DDP._CurrentMethodInvocation.withValue(invocation, work);
    const list = { id: '100', name: 'Release project' };
    const ready = { id: 'p100_review', status: 'Review' };
    const done = { id: 'p100_done', status: 'Review', type: 'closed' };
    list.statuses = [ready, done];
    const parent = { id: 'parent', list: { id: list.id }, status: ready, name: 'Release', parent: null };
    const task = { id: 'task', list: { id: list.id }, status: ready, name: 'Release notes',
      parent: parent.id, markdown_description: 'Source notes' };
    const shared = { id: 'shared', list: { id: '200' }, status: done, name: 'Shared task' };
    const closed = { id: 'closed', list: { id: list.id }, status: done, name: 'Previous release' };
    task.start_date = '1800000000000';
    task.due_date = '1800086400000';
    if (imported) shared.status = { id: 'p200_review', status: 'Review' };
    let visible = true;
    const url = 'https://api.clickup.com';
    const request = async (address, options) => {
      const parsed = new URL(address);
      assert.equal(parsed.origin, url);
      assert.equal(options.headers.Authorization, 'Bearer fixture');
      if (parsed.pathname === '/api/v2/list/100') return list;
      assert.equal(parsed.pathname, '/api/v2/list/100/task');
      assert.equal(parsed.searchParams.get('include_closed'), 'true');
      if (imported && parsed.searchParams.get('include_timl') === 'true') {
        return { tasks: [parent, task, closed, shared], last_page: true };
      }
      assert.equal(parsed.searchParams.get('include_timl'), 'false');
      // Keep one shared task in the fixture to exercise defensive checking
      // of the returned home-list ID in addition to the request filter.
      const tasks = visible ? [parent, task, shared] : [parent, shared];
      if (imported) tasks.push(closed);
      return { tasks, last_page: true };
    };
    const fetchers = { clickupapi: (source, credential) => fetchForSync(credential, source.projectKey, request) };
    const run = (listId, options = {}) => as(async () => syncOneList(await Lists.findOneAsync(listId), {
      fetchers, assertConflictAccess: async () => null, ...options,
    }));
    const rows = () => Cards.rawCollection().find({ boardId, syncExternalId: task.id }).toArray();
    const card = id => Cards.rawCollection().findOne({ _id: id });
    try {
      await Meteor.users.rawCollection().insertOne({ _id: actor, username: 'clickup-' + actor, profile: {} });
      const call = (name, ...args) => as(() => Meteor.server.method_handlers[name].call(invocation, ...args));
      if (imported) {
        const snapshot = await fetchSource({ token: 'fixture' }, list.id, request, fields);
        boardId = await call('importBoard', snapshot, { apiImportProject: list.id, apiImportUrl: url }, 'clickupapi', undefined);
        const lists = await Lists.rawCollection().find({ boardId }).sort({ sort: 1 }).toArray();
        listIds.push(...lists.map(list => list._id));
      } else {
        const lane = Random.id();
        await Boards.rawCollection().insertOne({ _id: boardId, title: 'Status mappings', permission: 'private', archived: false,
          members: [{ userId: actor, isAdmin: true, isActive: true }] });
        await Swimlanes.rawCollection().insertOne({ _id: lane, boardId, title: 'Work', archived: false, sort: 0 });
        listIds.push(Random.id(), Random.id());
        for (const listId of listIds) {
          await Lists.rawCollection().insertOne({ _id: listId, boardId, swimlaneId: lane, title: listId, archived: false, sort: 0 });
        }
      }
      const [readyList, doneList] = listIds;
      for (const [listId, state] of [[readyList, ready.id], [doneList, done.id]]) {
        const projectKey = list.id + '/' + state;
        if (imported) assert.equal((await call('listSyncImportSource', listId)).projectKey, projectKey);
        await call('setListSyncSource', listId, { type: 'clickupapi', url, projectKey, token: 'fixture', fields });
      }
      if (!imported) assert.equal((await run(readyList)).created, 2);
      const sharedCard = () => Cards.rawCollection().findOne({ boardId, syncExternalId: shared.id });
      const sharedBefore = await sharedCard();
      if (imported) {
        assert.equal(sharedBefore.listId, listIds[2]);
        assert.equal((await fetchForSync({ token: 'fixture' }, list.id, request)).tasks.some(row => row.id === shared.id), true);
      }
      const linked = await rows();
      const original = linked.find(row => row.listId === readyList);
      assert.deepEqual(JSON.parse(original.syncSourceKey), ['clickupapi', url, list.id + '/' + ready.id]);
      await Cards.rawCollection().updateOne({ _id: original._id }, { $set: { description: 'Local note' } });

      done.status = 'Published';
      assert.ok(original.parentId);
      assert.ok(original.startAt && original.dueAt);
      if (!imported) assert.equal(original.syncParentId, original.parentId);
      task.name = 'Published notes';
      task.start_date = null;
      task.due_date = null;
      task.status = done;
      assert.equal((await run(readyList)).archived, 0);
      visible = false;
      assert.equal((await run(doneList)).created, 0);
      assert.equal((await card(original._id)).listId, readyList);

      visible = true;
      const preview = await run(doneList, { dryRun: true });
      assert.equal(preview.preview.created, 0);
      assert.ok(preview.preview.items.some(row => row.fields.includes('list')));
      assert.equal((await card(original._id)).listId, readyList);
      const moved = await run(doneList);
      assert.equal(moved.moved, 1, JSON.stringify(moved));
      assert.equal(moved.created, 0);
      assert.equal((await rows()).length, 1);
      const completed = await card(original._id);
      assert.equal(completed.listId, doneList);
      assert.deepEqual(JSON.parse(completed.syncSourceKey), ['clickupapi', url, list.id + '/' + done.id]);
      assert.equal(completed.description, 'Local note');
      assert.equal(completed.title, task.name);
      assert.ok(!completed.startAt && !completed.dueAt);
      if (!imported) assert.equal(completed.syncParentId, original.syncParentId);
      assert.equal(completed.parentId, original.parentId);
      assert.deepEqual(await sharedCard(), sharedBefore);
      assert.equal(await Cards.rawCollection().countDocuments({ boardId, syncExternalId: shared.id }), imported ? 1 : 0);
      assert.equal((await run(doneList)).moved, undefined);

      task.status = ready;
      const reopened = await run(readyList, { scheduled: true });
      assert.equal(reopened.moved, 1, JSON.stringify(reopened));
      assert.equal((await card(original._id)).listId, readyList);
      assert.equal((await card(original._id)).parentId, original.parentId);
    } finally {
      await ListSyncTargets.rawCollection().deleteMany({ listId: { $in: listIds } });
      await ListSyncCredentials.rawCollection().deleteMany({ listId: { $in: listIds } });
      await Cards.rawCollection().deleteMany({ boardId });
      await Lists.rawCollection().deleteMany({ boardId });
      await Swimlanes.rawCollection().deleteMany({ boardId });
      await Boards.rawCollection().deleteOne({ _id: boardId });
      await Meteor.users.rawCollection().deleteOne({ _id: actor });
    }
  }
});
