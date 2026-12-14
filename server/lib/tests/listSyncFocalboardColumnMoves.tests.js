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
import { fetchForSync } from '/models/lib/apiImport/focalboardapi';
import { syncOneList } from '/server/listSync';

const { apiSyncCredentials } = require('/models/lib/apiSyncSources');

describe('Focalboard mapped column List Sync', function () {
  this.timeout(60000);

  it('moves a card by property and option ID and retains its checklist item identity', async function () {
    if (!Meteor.isAppTest) this.skip();
    const [actor, boardId, lane, readyList, doneList, emptyList] = Array.from({ length: 6 }, () => Random.id());
    const listIds = [readyList, doneList, emptyList];
    const invocation = { userId: actor, isSimulation: false, connection: null, setUserId() {}, unblock() {} };
    const as = work => DDP._CurrentMethodInvocation.withValue(invocation, work);
    const url = 'https://boards.example.test';
    const board = { id: 'release', title: 'Release project', cardProperties: [
      { id: 'status', name: 'Status', type: 'select', options: [
        { id: 'ready', value: 'Review' }, { id: 'done', value: 'Review' },
      ] },
    ] };
    const card = { id: 'work', boardId: board.id, parentId: board.id, type: 'card', title: 'Release notes',
      fields: { properties: { status: 'ready' }, contentOrder: ['check'] } };
    const checkbox = { id: 'check', boardId: board.id, parentId: card.id, type: 'checkbox', title: 'Verify',
      fields: { value: false } };
    let visible = true;
    const request = async (address, options) => {
      const target = new URL(address);
      assert.equal(target.origin, url);
      assert.equal(options.headers.Authorization, 'Bearer fixture');
      const path = '/api/v2/boards/' + board.id;
      if (target.pathname === path) return board;
      assert.equal(target.pathname + target.search, path + '/blocks?all=true');
      return visible ? [card, checkbox] : [];
    };
    const fetchers = { focalboardapi: (source, credential) =>
      fetchForSync(apiSyncCredentials(source.type, source, credential), source.projectKey, request) };
    const run = listId => as(async () => syncOneList(await Lists.findOneAsync(listId), { fetchers }));
    const rows = () => Cards.rawCollection().find({ boardId, syncExternalId: card.id }).toArray();
    try {
      await Meteor.users.rawCollection().insertOne({ _id: actor, username: 'focalboard-' + actor, profile: {} });
      await Boards.rawCollection().insertOne({ _id: boardId, title: 'Column mappings', permission: 'private', archived: false,
        members: [{ userId: actor, isAdmin: true, isActive: true }] });
      await Swimlanes.rawCollection().insertOne({ _id: lane, boardId, title: 'Work', archived: false, sort: 0 });
      for (const [index, listId] of listIds.entries()) {
        await Lists.rawCollection().insertOne({ _id: listId, boardId, swimlaneId: lane, title: listId, archived: false, sort: 0 });
        const projectKey = board.id + '/status/' + ['ready', 'done', '~'][index];
        await as(() => Meteor.server.method_handlers.setListSyncSource.call(invocation, listId, {
          type: 'focalboardapi', url, projectKey, token: 'fixture', fields: ['title', 'checklists'],
        }));
      }
      assert.equal((await run(readyList)).created, 1);
      const [original] = await rows();
      const entrySelector = { cardId: original._id, boardId };
      const entry = await ChecklistItems.rawCollection().findOne(entrySelector);
      assert.equal(entry.title, 'Verify');
      await ChecklistItems.rawCollection().updateOne({ _id: entry._id }, { $set: { title: 'Local checklist edit' } });
      card.fields.properties.status = 'done';
      checkbox.fields.value = true;
      visible = false;
      assert.equal((await run(doneList)).created, 0);
      assert.equal((await rows())[0].listId, readyList);
      visible = true;
      const moved = await run(doneList);
      assert.equal(moved.moved, 1, JSON.stringify(moved));
      const [current] = await rows();
      assert.equal((await rows()).length, 1);
      assert.equal(current._id, original._id);
      assert.equal(current.listId, doneList);
      const updated = await ChecklistItems.rawCollection().findOne(entrySelector);
      assert.equal(await ChecklistItems.rawCollection().countDocuments(entrySelector), 1);
      assert.equal(updated._id, entry._id);
      assert.equal(updated.title, 'Local checklist edit');
      assert.equal(updated.isFinished, true);

      delete card.fields.properties.status;
      assert.equal((await run(emptyList)).moved, 1);
      assert.equal((await rows())[0].listId, emptyList);
    } finally {
      await ListSyncTargets.rawCollection().deleteMany({ listId: { $in: listIds } });
      await ListSyncCredentials.rawCollection().deleteMany({ listId: { $in: listIds } });
      await ChecklistItems.rawCollection().deleteMany({ boardId });
      await Checklists.rawCollection().deleteMany({ boardId });
      await Cards.rawCollection().deleteMany({ boardId });
      await Lists.rawCollection().deleteMany({ boardId });
      await Swimlanes.rawCollection().deleteMany({ boardId });
      await Boards.rawCollection().deleteOne({ _id: boardId });
      await Meteor.users.rawCollection().deleteOne({ _id: actor });
    }
  });
});
