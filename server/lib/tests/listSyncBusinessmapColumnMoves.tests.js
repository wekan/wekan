import assert from 'node:assert/strict';
import { DDP } from 'meteor/ddp';
import { Meteor } from 'meteor/meteor';
import { Random } from 'meteor/random';
import Boards from '/models/boards';
import Cards from '/models/cards';
import Checklists from '/models/checklists';
import ChecklistItems from '/models/checklistItems';
import Lists from '/models/lists';
import Swimlanes from '/models/swimlanes';
import ListSyncCredentials from '/models/listSyncCredentials';
import ListSyncTargets from '/server/lib/listSyncTargets';
import { fetch as fetchBoard, fetchForSync } from '/models/lib/apiImport/businessmapapi';
import { syncOneList } from '/server/listSync';

describe('Businessmap mapped column List Sync', function () {
  this.timeout(60000);

  it('moves by column ID across swimlanes and keeps parent and dependency links', async function () {
    if (!Meteor.isAppTest) this.skip();
    await checkMove(false);
  });

  it('updates an imported card and its checklist across swimlanes on first Sync', async function () {
    if (!Meteor.isAppTest) this.skip();
    await checkMove(true);
  });

  async function checkMove(imported) {
    const actor = Random.id();
    let boardId = Random.id();
    let destinationLane = Random.id();
    const listIds = [];
    const fields = ['title', 'dueComplete', 'subtasks', 'dependencies', 'checklists', 'labels', 'dueDate'];
    const invocation = { userId: actor, isSimulation: false, connection: null, setUserId() {}, unblock() {} };
    const as = work => DDP._CurrentMethodInvocation.withValue(invocation, work);
    const board = { board_id: 12, name: 'Release project',
      columns: { 3: { name: 'Review' }, 4: { name: 'Review' }, 7: { name: 'Backlog' } },
      lanes: { 5: { name: 'Engineering' }, 6: { name: 'Operations' } } };
    const parent = { card_id: 201, board_id: 12, column_id: 3, lane_id: 5,
      title: 'Release', section: 3, linked_cards: [] };
    const task = { card_id: 202, board_id: 12, column_id: 3, lane_id: 6, title: 'Release notes', section: 3,
      linked_cards: [{ card_id: 201, link_type: 'parent' }, { card_id: 201, link_type: 'predecessor' }] };
    const item = { subtask_id: 21, description: 'Check draft', finished_at: null, position: 0 };
    Object.assign(task, { subtasks: [item], tag_ids: [29], deadline: '2027-01-03T11:00:00+02:00' });
    const firstPage = [parent, ...Array.from({ length: 199 }, (_, index) => ({
      ...parent, card_id: index + 1, title: 'Backlog ' + index, column_id: 7,
    }))];
    let visible = true;
    const url = 'https://work.kanbanize.com';
    const request = async (address, options) => {
      const parsed = new URL(address);
      assert.equal(parsed.origin, url);
      assert.equal(options.headers.apikey, 'fixture');
      if (parsed.pathname === '/api/v2/boards/12/currentStructure') return { data: board };
      if (parsed.pathname === '/api/v2/tags') return { data: [{ tag_id: 29, label: 'Customer' }] };
      assert.equal(parsed.pathname, '/api/v2/cards');
      assert.equal(parsed.searchParams.get('board_ids'), '12');
      assert.equal(parsed.searchParams.get('expand'), 'tag_ids,subtasks,linked_cards');
      const archived = parsed.searchParams.get('state') === 'archived';
      const page = Number(parsed.searchParams.get('page'));
      return { data: { pagination: { current_page: page, all_pages: archived ? 0 : visible ? 2 : 1, results_per_page: 200 },
        data: archived ? [] : page === 1 ? firstPage : [task] } };
    };
    const fetchers = { businessmapapi: (source, credential) =>
      fetchForSync({ ...credential, url: source.url }, source.projectKey, request, source.fields) };
    const run = (listId, options = {}) => as(async () => syncOneList(await Lists.findOneAsync(listId), {
      fetchers, assertConflictAccess: async () => null, ...options,
    }));
    const rows = () => Cards.rawCollection().find({ boardId, syncExternalId: String(task.card_id) }).toArray();
    const card = id => Cards.rawCollection().findOne({ _id: id });
    try {
      await Meteor.users.rawCollection().insertOne({ _id: actor, username: 'businessmap-' + actor, profile: {} });
      const call = (name, ...args) => as(() => Meteor.server.method_handlers[name].call(invocation, ...args));
      if (imported) {
        const snapshot = await fetchBoard({ url, token: 'fixture' }, '12', request, fields);
        boardId = await call('importBoard', snapshot, { apiImportProject: '12', apiImportUrl: url }, 'businessmapapi', undefined);
        const lists = await Lists.rawCollection().find({ boardId }).sort({ sort: 1 }).toArray();
        listIds.push(...lists.map(list => list._id));
        destinationLane = (await Swimlanes.rawCollection().findOne({ boardId, title: 'Engineering' }))._id;
        await Lists.rawCollection().updateOne({ _id: listIds[1] }, { $set: { swimlaneId: destinationLane } });
      } else {
        const lane = Random.id();
        await Boards.rawCollection().insertOne({ _id: boardId, title: 'State mappings', permission: 'private', archived: false,
          members: [{ userId: actor, isAdmin: true, isActive: true }] });
        for (const [sort, swimlaneId] of [lane, destinationLane].entries()) {
          const listId = Random.id();
          listIds.push(listId);
          await Swimlanes.rawCollection().insertOne({ _id: swimlaneId, boardId, title: swimlaneId, archived: false, sort });
          await Lists.rawCollection().insertOne({ _id: listId, boardId, swimlaneId, title: listId, archived: false, sort });
        }
      }
      const [readyList, doneList] = listIds;
      for (const [listId, column] of [[readyList, 3], [doneList, 4]]) {
        const projectKey = board.board_id + '/' + column;
        if (imported) assert.equal((await call('listSyncImportSource', listId)).projectKey, projectKey);
        await call('setListSyncSource', listId, { type: 'businessmapapi', url, projectKey, token: 'fixture', fields });
      }
      if (!imported) {
        const initial = await run(readyList);
        assert.equal(initial.created, 2, JSON.stringify(initial));
      }
      const [original] = await rows();
      assert.equal(original.dueComplete, false);
      assert.ok(original.parentId);
      if (!imported) assert.equal(original.syncParentId, original.parentId);
      assert.notEqual(original.swimlaneId, destinationLane);
      assert.equal(original.dueAt.toISOString(), '2027-01-03T09:00:00.000Z');
      assert.equal(original.labelIds.length, 1);
      const selector = { boardId, cardId: original._id };
      const entry = await ChecklistItems.rawCollection().findOne(selector);
      await ChecklistItems.rawCollection().updateOne({ _id: entry._id }, { $set: { title: 'Local edit' } });
      item.finished_at = '2027-01-02T10:00:00Z';
      Object.assign(task, { title: 'Published notes', deadline: null, tag_ids: [] });
      assert.deepEqual(original.cardDependencies.map(edge => edge.cardId), [original.parentId]);
      await Cards.rawCollection().updateOne({ _id: original._id }, { $set: { description: 'Local note' } });

      board.columns[4].name = 'Published';
      task.column_id = 4;
      task.lane_id = 5;
      task.section = 4;
      assert.equal((await run(readyList)).archived, 0);
      visible = false;
      assert.equal((await run(doneList)).created, 0);
      assert.equal((await card(original._id)).listId, readyList);

      visible = true;
      const preview = await run(doneList, { dryRun: true });
      assert.equal(preview.preview.created, 0);
      assert.ok(preview.preview.items.some(row => row.fields.includes('list')));
      const moved = await run(doneList);
      assert.equal(moved.moved, 1, JSON.stringify(moved));
      assert.equal(moved.created, 0);
      assert.equal((await rows()).length, 1);
      const current = await card(original._id);
      assert.equal(current.listId, doneList);
      assert.equal(current.title, task.title);
      assert.ok(!current.dueAt);
      assert.deepEqual(current.labelIds, []);
      assert.equal(await ChecklistItems.rawCollection().countDocuments(selector), 1);
      const updated = await ChecklistItems.rawCollection().findOne({ _id: entry._id });
      assert.equal(updated.title, 'Local edit');
      assert.equal(updated.isFinished, true);
      assert.equal(current.swimlaneId, destinationLane);
      assert.equal(current.syncSourceKey, JSON.stringify(['businessmapapi', url, '12/4']));
      assert.equal(current.description, 'Local note');
      assert.equal(current.dueComplete, true);
      assert.equal(current.parentId, original.parentId);
      assert.deepEqual(current.cardDependencies, original.cardDependencies);
      assert.equal((await run(doneList)).moved, undefined);

      task.column_id = 3;
      task.section = 3;
      const returned = await run(readyList, { scheduled: true });
      assert.equal(returned.moved, 1, JSON.stringify(returned));
      assert.equal((await card(original._id)).listId, readyList);
      assert.equal((await card(original._id)).dueComplete, false);
      assert.deepEqual((await card(original._id)).cardDependencies, original.cardDependencies);
    } finally {
      await ListSyncTargets.rawCollection().deleteMany({ listId: { $in: listIds } });
      await ListSyncCredentials.rawCollection().deleteMany({ listId: { $in: listIds } });
      await Checklists.rawCollection().deleteMany({ boardId });
      await ChecklistItems.rawCollection().deleteMany({ boardId });
      await Cards.rawCollection().deleteMany({ boardId });
      await Lists.rawCollection().deleteMany({ boardId });
      await Swimlanes.rawCollection().deleteMany({ boardId });
      await Boards.rawCollection().deleteOne({ _id: boardId });
      await Meteor.users.rawCollection().deleteOne({ _id: actor });
    }
  }
});
