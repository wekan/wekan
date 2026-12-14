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
import { fetchForSync } from '/models/lib/apiImport/businessmapapi';
import { syncOneList } from '/server/listSync';

describe('Businessmap mapped column List Sync', function () {
  this.timeout(60000);

  it('moves by column ID across swimlanes and keeps parent and dependency links', async function () {
    if (!Meteor.isAppTest) this.skip();
    const [actor, boardId, lane, destinationLane, readyList, doneList] = Array.from({ length: 6 }, () => Random.id());
    const listIds = [readyList, doneList];
    const invocation = { userId: actor, isSimulation: false, connection: null, setUserId() {}, unblock() {} };
    const as = work => DDP._CurrentMethodInvocation.withValue(invocation, work);
    const board = { board_id: 12, name: 'Release project',
      columns: { 3: { name: 'Review' }, 4: { name: 'Review' } },
      lanes: { 5: { name: 'Engineering' }, 6: { name: 'Operations' } } };
    const parent = { card_id: 201, board_id: 12, column_id: 3, lane_id: 5,
      title: 'Release', section: 3, linked_cards: [] };
    const task = { card_id: 202, board_id: 12, column_id: 3, lane_id: 6, title: 'Release notes', section: 3,
      linked_cards: [{ card_id: 201, link_type: 'parent' }, { card_id: 201, link_type: 'predecessor' }] };
    let visible = true;
    const url = 'https://work.kanbanize.com';
    const request = async (address, options) => {
      const parsed = new URL(address);
      assert.equal(parsed.origin, url);
      assert.equal(options.headers.apikey, 'fixture');
      if (parsed.pathname === '/api/v2/boards/12/currentStructure') return { data: board };
      assert.equal(parsed.pathname, '/api/v2/cards');
      assert.equal(parsed.searchParams.get('board_ids'), '12');
      assert.equal(parsed.searchParams.get('state'), 'active');
      assert.equal(parsed.searchParams.get('expand'), 'linked_cards');
      return { data: { pagination: { current_page: 1, all_pages: 1, results_per_page: 200 },
        data: visible ? [parent, task] : [parent] } };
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
      await Boards.rawCollection().insertOne({ _id: boardId, title: 'State mappings', permission: 'private', archived: false,
        members: [{ userId: actor, isAdmin: true, isActive: true }] });
      await Swimlanes.rawCollection().insertOne({ _id: lane, boardId, title: 'Work', archived: false, sort: 0 });
      await Swimlanes.rawCollection().insertOne({ _id: destinationLane, boardId, title: 'Next', archived: false, sort: 1 });
      for (const [listId, column, swimlaneId] of [[readyList, 3, lane], [doneList, 4, destinationLane]]) {
        await Lists.rawCollection().insertOne({ _id: listId, boardId, swimlaneId, title: listId, archived: false, sort: 0 });
        const projectKey = board.board_id + '/' + column;
        await as(() => Meteor.server.method_handlers.setListSyncSource.call(invocation, listId, {
          type: 'businessmapapi', url, projectKey, token: 'fixture', fields: ['title', 'dueComplete', 'subtasks', 'dependencies'],
        }));
      }
      const initial = await run(readyList);
      assert.equal(initial.created, 2, JSON.stringify(initial));
      const [original] = await rows();
      assert.equal(original.dueComplete, false);
      assert.ok(original.syncParentId);
      assert.deepEqual(original.cardDependencies.map(edge => edge.cardId), [original.syncParentId]);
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
      assert.equal(current.swimlaneId, destinationLane);
      assert.equal(current.syncSourceKey, JSON.stringify(['businessmapapi', url, '12/4']));
      assert.equal(current.description, 'Local note');
      assert.equal(current.dueComplete, true);
      assert.equal(current.parentId, original.syncParentId);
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
      await Cards.rawCollection().deleteMany({ boardId });
      await Lists.rawCollection().deleteMany({ boardId });
      await Swimlanes.rawCollection().deleteMany({ boardId });
      await Boards.rawCollection().deleteOne({ _id: boardId });
      await Meteor.users.rawCollection().deleteOne({ _id: actor });
    }
  });
});
