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
import { fetchForSync } from '/models/lib/apiImport/zenkit';
import { syncOneList } from '/server/listSync';

const { apiSyncCredentials } = require('/models/lib/apiSyncSources');

describe('Zenkit mapped category List Sync', function () {
  this.timeout(60000);

  it('moves an entry within one field, preserving local data and an independent mapping', async function () {
    if (!Meteor.isAppTest) this.skip();
    const [actor, boardId, lane, readyList, doneList, emptyList, priorityList] =
      Array.from({ length: 7 }, () => Random.id());
    const listIds = [readyList, doneList, emptyList, priorityList];
    const invocation = { userId: actor, isSimulation: false, connection: null, setUserId() {}, unblock() {} };
    const as = work => DDP._CurrentMethodInvocation.withValue(invocation, work);
    const collection = { id: 31, shortId: 'collection-A', name: 'Release project' };
    const ready = { id: 1, name: 'Review' };
    const done = { id: 2, name: 'Review' };
    const categoryField = (uuid, name, categories) => ({
      uuid, name, elementcategory: 6, elementData: { predefinedCategories: categories },
    });
    const elements = [categoryField('progress', 'Progress', [ready, done]),
      categoryField('priority', 'Priority', [ready])];
    const item = { uuid: '00000000-0000-4000-8000-000000000001', listId: collection.id,
      displayString: 'Release notes', progress_categories_sort: [ready], priority_categories_sort: [ready] };
    let visible = true;
    const request = async (address, options) => {
      const url = new URL(address);
      assert.equal(url.origin, 'https://zenkit.com');
      assert.equal(options.headers['Zenkit-API-Key'], 'fixture');
      const path = '/api/v1/lists/' + collection.shortId;
      if (url.pathname === path) return collection;
      if (url.pathname === path + '/elements') return elements;
      assert.equal(url.pathname, path + '/entries/filter');
      return visible ? [item] : [];
    };
    const fetchers = { zenkit: (source, credential) =>
      fetchForSync(apiSyncCredentials(source.type, source, credential), source.projectKey, request) };
    const run = (listId, options = {}) => as(async () =>
      syncOneList(await Lists.findOneAsync(listId), { fetchers, ...options }));
    const rows = () => Cards.rawCollection().find({ boardId, syncExternalId: item.uuid }).toArray();
    const findIn = listId => Cards.rawCollection().findOne({ boardId, listId, syncExternalId: item.uuid });
    try {
      await Meteor.users.rawCollection().insertOne({ _id: actor, username: 'zenkit-' + actor, profile: {} });
      await Boards.rawCollection().insertOne({ _id: boardId, title: 'Category mappings', permission: 'private', archived: false,
        members: [{ userId: actor, isAdmin: true, isActive: true }] });
      await Swimlanes.rawCollection().insertOne({ _id: lane, boardId, title: 'Work', archived: false, sort: 0 });
      const categories = ['progress/1', 'progress/2', 'progress/~', 'priority/1'];
      const mappings = listIds.map((listId, index) => ({ listId, projectKey: collection.shortId + '/' + categories[index] }));
      for (const listId of listIds) {
        await Lists.rawCollection().insertOne({ _id: listId, boardId, swimlaneId: lane, title: listId, archived: false, sort: 0 });
      }
      assert.deepEqual(await as(() => Meteor.server.method_handlers.configureBoardSync.call(invocation, boardId, {
        type: 'zenkit', url: '', projectKey: '', token: 'fixture', username: '',
      }, mappings)), listIds.map(listId => ({ listId, status: 'list-sync-enabled' })));
      assert.equal((await run(readyList)).created, 1);
      assert.equal((await run(priorityList)).created, 1);
      const original = await findIn(readyList);
      const separate = await findIn(priorityList);
      await Cards.rawCollection().updateOne({ _id: original._id }, { $set: { description: 'Local note' } });

      item.progress_categories_sort = [ready, done];
      const ambiguous = await run(doneList, { dryRun: true });
      assert.ok(ambiguous.preview.items.every(row => !row.fields.includes('list')));
      item.progress_categories_sort = [done];
      visible = false;
      assert.equal((await run(doneList)).created, 0);
      assert.equal((await findIn(readyList))._id, original._id);
      visible = true;
      assert.equal((await run(readyList)).archived, 0);
      const moved = await run(doneList);
      assert.equal(moved.moved, 1, JSON.stringify(moved));
      assert.equal((await findIn(doneList))._id, original._id);
      assert.equal((await findIn(doneList)).description, 'Local note');

      item.progress_categories_sort = [];
      assert.equal((await run(emptyList)).moved, 1);
      assert.equal((await findIn(emptyList))._id, original._id);
      assert.equal((await findIn(priorityList))._id, separate._id);
      assert.equal((await rows()).length, 2);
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
