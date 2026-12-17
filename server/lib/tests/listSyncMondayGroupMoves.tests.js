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
import { fetch as fetchSource, fetchForSync } from '/models/lib/apiImport/mondayapi';
import { syncOneList } from '/server/listSync';

describe('monday.com mapped group List Sync', function () {
  this.timeout(60000);

  it('moves items and subitems together after confirming their new group', async function () {
    if (!Meteor.isAppTest) this.skip();
    await checkMove(false);
  });

  it('moves a renamed imported item and subitem from the second page on first Sync', async function () {
    if (!Meteor.isAppTest) this.skip();
    await checkMove(true);
  });

  async function checkMove(imported) {
    const actor = Random.id();
    let boardId = Random.id();
    const listIds = [];
    const fields = ['title', 'subtasks', 'startDate', 'dueDate', 'dueComplete'];
    const invocation = { userId: actor, isSimulation: false, connection: null, setUserId() {}, unblock() {} };
    const as = work => DDP._CurrentMethodInvocation.withValue(invocation, work);
    const board = { id: '90', name: 'Release project' };
    const ready = { id: 'review', title: 'Review' };
    const done = { id: 'published', title: 'Review' };
    const item = { id: '91', group: { id: ready.id }, name: 'Release notes', subitems: [
      { id: '92', name: 'Review notices', parent_item: { id: '91' } },
    ] };
    const stationary = { id: '93', group: { id: done.id }, name: 'Another item' };
    board.columns = [
      { id: 'start', type: 'date', title: 'Start date' },
      { id: 'due', type: 'date', title: 'Due date' },
      { id: 'status', type: 'status', title: 'Status' },
    ];
    item.column_values = [
      { id: 'start', date: '2027-01-02' }, { id: 'due', date: '2027-01-03' }, { id: 'status', is_done: false },
    ];
    let visible = true;
    const url = 'https://api.monday.com';
    const request = async (address, options) => {
      assert.equal(address, url + '/v2');
      assert.equal(options.headers.Authorization, 'fixture');
      const { query, variables } = options.body;
      if (query.startsWith('query WeKanNextItems')) {
        assert.equal(variables.cursor, 'destination-page-2');
        return { data: { next_items_page: { cursor: null, items: visible ? [item] : [] } } };
      }
      assert.equal(variables.ids[0], board.id);
      const group = variables.group;
      if (!group) {
        const items_page = { cursor: 'destination-page-2', items: [stationary] };
        return { data: { boards: [{ ...board, groups: [ready, done], items_page }] } };
      }
      const items = group === done.id ? [stationary] : visible && item.group.id === group ? [item] : [];
      const cursor = group === done.id && item.group.id === done.id ? 'destination-page-2' : null;
      const selectedGroups = [{ id: group, archived: false, deleted: false, items_page: { cursor, items } }];
      return { data: { boards: [{ ...board, groups: [ready, done], selectedGroups }] } };
    };
    const fetchers = { mondayapi: (source, credential) => fetchForSync(credential, source.projectKey, request, source.fields) };
    const run = (listId, options = {}) => as(async () => syncOneList(await Lists.findOneAsync(listId), {
      fetchers, assertConflictAccess: async () => null, ...options,
    }));
    const rows = () => Cards.rawCollection().find({ boardId, syncExternalId: { $in: [item.id, item.subitems[0].id] } }).toArray();
    const card = id => Cards.rawCollection().findOne({ _id: id });
    try {
      await Meteor.users.rawCollection().insertOne({ _id: actor, username: 'monday-' + actor, profile: {} });
      const call = (name, ...args) => as(() => Meteor.server.method_handlers[name].call(invocation, ...args));
      if (imported) {
        const snapshot = await fetchSource({ token: 'fixture' }, board.id, request, fields);
        boardId = await call('importBoard', snapshot, { apiImportProject: board.id, apiImportUrl: url }, 'mondayapi', undefined);
        const lists = await Lists.rawCollection().find({ boardId }).sort({ sort: 1 }).toArray();
        listIds.push(...lists.map(list => list._id));
      } else {
        const lane = Random.id();
        await Boards.rawCollection().insertOne({ _id: boardId, title: 'Group mappings', permission: 'private', archived: false,
          members: [{ userId: actor, isAdmin: true, isActive: true }] });
        await Swimlanes.rawCollection().insertOne({ _id: lane, boardId, title: 'Work', archived: false, sort: 0 });
        listIds.push(Random.id(), Random.id());
        for (const listId of listIds) {
          await Lists.rawCollection().insertOne({ _id: listId, boardId, swimlaneId: lane, title: listId, archived: false, sort: 0 });
        }
      }
      const [readyList, doneList] = listIds;
      for (const [listId, state] of [[readyList, ready.id], [doneList, done.id]]) {
        const projectKey = board.id + '/' + state;
        if (imported) assert.equal((await call('listSyncImportSource', listId)).projectKey, projectKey);
        await call('setListSyncSource', listId, { type: 'mondayapi', url, projectKey, token: 'fixture', fields });
      }
      if (!imported) {
        assert.equal((await run(readyList)).created, 2);
        assert.equal((await run(doneList)).created, 1);
      }
      const originals = await rows();
      const original = originals.find(row => row.syncExternalId === item.id);
      const child = originals.find(row => row.syncExternalId === item.subitems[0].id);
      assert.equal(child.parentId, original._id);
      await Cards.rawCollection().updateOne({ _id: child._id }, { $set: { description: 'Local note' } });

      assert.ok(original.startAt && original.dueAt);
      assert.equal(original.dueComplete, false);
      item.name = 'Published notes';
      item.subitems[0].name = 'Published notices';
      item.column_values = [
        { id: 'start', date: null }, { id: 'due', date: null }, { id: 'status', is_done: true },
      ];
      done.title = 'Published';
      item.group.id = done.id;
      assert.equal((await run(readyList)).archived, 0);
      visible = false;
      assert.equal((await run(doneList)).moved, undefined);
      assert.ok((await rows()).every(row => row.listId === readyList && !row.archived));

      visible = true;
      const preview = await run(doneList, { dryRun: true });
      assert.equal(preview.preview.created, 0);
      assert.equal(preview.preview.items.filter(row => row.fields.includes('list')).length, 2);
      assert.ok((await rows()).every(row => row.listId === readyList));
      const moved = await run(doneList);
      assert.equal(moved.moved, 2, JSON.stringify(moved));
      assert.equal(moved.created, 0);
      assert.equal((await rows()).length, 2);
      assert.ok((await rows()).every(row => row.listId === doneList &&
        row.syncSourceKey === JSON.stringify(['mondayapi', url, board.id + '/' + done.id])));
      assert.equal((await card(child._id)).parentId, original._id);
      const updated = await card(original._id);
      assert.equal(updated.title, item.name);
      assert.ok(!updated.startAt && !updated.dueAt);
      assert.equal(updated.dueComplete, true);
      assert.equal((await card(child._id)).title, item.subitems[0].name);
      assert.equal((await card(child._id)).description, 'Local note');
      assert.equal((await run(doneList)).moved, undefined);

      item.group.id = ready.id;
      const returned = await run(readyList, { scheduled: true });
      assert.equal(returned.moved, 2, JSON.stringify(returned));
      assert.ok((await rows()).every(row => row.listId === readyList));
      assert.equal((await card(child._id)).parentId, original._id);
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
