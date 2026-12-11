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
import { fetchForSync } from '/models/lib/apiImport/businessmapapi';
import { syncOneList } from '/server/listSync';

describe('List Sync Businessmap checklists', function () {
  this.timeout(60000);

  it('previews and persists Businessmap checklist edits and removals', async function () {
    if (!Meteor.isAppTest) this.skip();
    const actor = Random.id(), boardId = Random.id(), listId = Random.id(), swimlaneId = Random.id();
    const context = { userId: actor, isSimulation: false, connection: null, setUserId() {}, unblock() {} };
    const as = work => DDP._CurrentMethodInvocation.withValue(context, work);
    const credentials = { url: 'https://work.kanbanize.com', token: 'fixture' };
    const fields = ['title', 'checklists'];
    const due = '2028-03-15T17:45:00Z';
    let subtasks = [
      { subtask_id: 1, description: 'First', deadline: due, finished_at: null },
      { subtask_id: 2, description: 'Second', deadline: null, finished_at: null },
    ];
    let count = subtasks.length;
    const fetchers = { businessmapapi: () => fetchForSync(credentials, '12', async address => {
      const endpoint = new URL(address);
      if (endpoint.pathname.endsWith('/currentStructure')) return { data: { board_id: 12, name: 'Source' } };
      assert.equal(endpoint.pathname, '/api/v2/cards');
      assert.equal(endpoint.searchParams.get('expand'), 'subtasks');
      return { data: { pagination: { current_page: 1, all_pages: 1, results_per_page: 200 }, data: [
        { card_id: 21, board_id: 12, title: 'Synced', subtasks, finished_subtask_count: 0, unfinished_subtask_count: count },
      ] } };
    }, fields) };
    const run = (options = {}) => as(async () => syncOneList(await Lists.findOneAsync(listId), { fetchers, ...options }));
    const items = () => ChecklistItems.rawCollection().find({ boardId }).sort({ sort: 1 }).toArray();
    try {
      await Meteor.users.rawCollection().insertOne({ _id: actor, username: actor });
      await Boards.rawCollection().insertOne({ _id: boardId, title: 'Destination', permission: 'private', archived: false,
        members: [{ userId: actor, isAdmin: true, isActive: true }] });
      await Swimlanes.rawCollection().insertOne({ _id: swimlaneId, boardId, title: 'Lane', archived: false, sort: 0 });
      await Lists.rawCollection().insertOne({ _id: listId, boardId, swimlaneId, title: 'List', archived: false, sort: 0 });
      await as(() => Meteor.server.method_handlers.setListSyncSource.apply(context, [listId, {
        type: 'businessmapapi', projectKey: '12', ...credentials, fields,
      }]));

      const first = await run();
      assert.equal(first.error, undefined, JSON.stringify(first));
      const card = await Cards.rawCollection().findOne({ listId, syncExternalId: '21' });
      const [firstItem, secondItem] = await items();
      assert.deepEqual([firstItem.title, secondItem.title], ['First', 'Second']);
      assert.equal(firstItem.dueAt.toISOString(), new Date(due).toISOString());
      await ChecklistItems.rawCollection().updateOne({ _id: firstItem._id }, { $set: { title: 'Local title' } });
      await ChecklistItems.rawCollection().insertOne({ _id: Random.id(), boardId, cardId: card._id,
        checklistId: firstItem.checklistId, title: 'Local note', isFinished: false, sort: 9 });

      subtasks = [];
      assert.equal((await run()).error, undefined);
      assert.equal((await items()).length, 3);

      subtasks = [{ subtask_id: 1, description: 'Remote title', deadline: null, finished_at: due }];
      count = 1;
      const scope = { targetCard: { cardId: card._id, externalId: '21', sourceKey: card.syncSourceKey },
        assertConflictAccess: async () => null };
      const preview = await run({ ...scope, dryRun: true });
      assert.equal(preview.canApply, true);
      assert.deepEqual(preview.preview.items.map(item => item.fields), [['checklists']]);
      assert.equal((await items()).length, 3);
      const applied = await run(scope);
      assert.equal(applied.error, undefined, JSON.stringify(applied));
      const next = await items();
      assert.deepEqual(next.map(item => item.title), ['Local title', 'Local note']);
      assert.equal(next[0]._id, firstItem._id);
      assert.equal(next[0].isFinished, true);
      assert.equal(next[0].dueAt, undefined);
      assert.deepEqual((await run({ ...scope, dryRun: true })).preview.items, []);
    } finally {
      await ChecklistItems.rawCollection().deleteMany({ boardId });
      await Checklists.rawCollection().deleteMany({ boardId });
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
