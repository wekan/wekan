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
import { fetchForSync } from '/models/lib/apiImport/notionapi';
import { syncOneList } from '/server/listSync';

describe('Notion mapped state List Sync', function () {
  this.timeout(60000);

  it('moves pages by encoded status ID and preserves relations in both directions', async function () {
    if (!Meteor.isAppTest) this.skip();
    const [actor, boardId, lane, readyList, doneList] = Array.from({ length: 5 }, () => Random.id());
    const listIds = [readyList, doneList];
    const invocation = { userId: actor, isSimulation: false, connection: null, setUserId() {}, unblock() {} };
    const as = work => DDP._CurrentMethodInvocation.withValue(invocation, work);
    const id = '00000000-0000-0000-0000-000000000001';
    const ready = { id: 'to/do', name: 'Review' };
    const done = { id: 'published%next', name: 'Review' };
    const source = { object: 'data_source', id, title: [{ plain_text: 'Release project' }], properties: {
      Name: { type: 'title' },
      Status: { type: 'status', status: { options: [ready, done] } },
      Links: { type: 'relation', relation: { data_source_id: id } },
    } };
    const movingId = '00000000-0000-0000-0000-000000000002';
    const stationaryId = '00000000-0000-0000-0000-000000000003';
    const page = (pageId, title, related) => ({ object: 'page', id: pageId, parent: { data_source_id: id }, properties: {
      Name: { title: [{ plain_text: title }] }, Status: { status: ready },
      Links: { relation: [{ id: related }] },
    } });
    const moving = page(movingId, 'Release notes', stationaryId);
    const stationary = page(stationaryId, 'Release', movingId);
    let visible = true;
    const url = 'https://api.notion.com';
    const request = async (address, options) => {
      const parsed = new URL(address);
      assert.equal(parsed.origin, url);
      assert.equal(options.headers.Authorization, 'Bearer fixture');
      if (parsed.pathname === '/v1/data_sources/' + id) return source;
      assert.equal(parsed.pathname, '/v1/data_sources/' + id + '/query');
      return { results: visible ? [moving, stationary] : [stationary], has_more: false };
    };
    const fetchers = { notionapi: (source, credential) => fetchForSync(credential, source.projectKey, request, source.fields) };
    const run = (listId, options = {}) => as(async () => syncOneList(await Lists.findOneAsync(listId), {
      fetchers, assertConflictAccess: async () => null, ...options,
    }));
    const rows = () => Cards.rawCollection().find({ boardId, syncExternalId: movingId }).toArray();
    const card = id => Cards.rawCollection().findOne({ _id: id });
    try {
      await Meteor.users.rawCollection().insertOne({ _id: actor, username: 'notion-' + actor, profile: {} });
      await Boards.rawCollection().insertOne({ _id: boardId, title: 'State mappings', permission: 'private', archived: false,
        members: [{ userId: actor, isAdmin: true, isActive: true }] });
      await Swimlanes.rawCollection().insertOne({ _id: lane, boardId, title: 'Work', archived: false, sort: 0 });
      for (const [listId, state] of [[readyList, ready.id], [doneList, done.id]]) {
        await Lists.rawCollection().insertOne({ _id: listId, boardId, swimlaneId: lane, title: listId, archived: false, sort: 0 });
        const projectKey = id + '/' + encodeURIComponent(state);
        await as(() => Meteor.server.method_handlers.setListSyncSource.call(invocation, listId, {
          type: 'notionapi', url, projectKey, token: 'fixture', fields: ['title', 'dependencies'],
        }));
      }
      const initial = await run(readyList);
      assert.equal(initial.created, 2, JSON.stringify(initial));
      const [original] = await rows();
      const neighbor = await Cards.rawCollection().findOne({ boardId, syncExternalId: stationaryId });
      assert.deepEqual(original.cardDependencies.map(edge => edge.cardId), [neighbor._id]);
      assert.deepEqual(neighbor.cardDependencies.map(edge => edge.cardId), [original._id]);
      await Cards.rawCollection().updateOne({ _id: original._id }, { $set: { description: 'Local note' } });

      done.name = 'Published';
      moving.properties.Status = { status: { ...done, name: 'Old name' } };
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
      const current = await card(original._id);
      assert.equal(current.listId, doneList);
      assert.deepEqual(JSON.parse(current.syncSourceKey), ['notionapi', url, id + '/published%25next']);
      assert.equal(current.description, 'Local note');
      assert.deepEqual(current.cardDependencies, original.cardDependencies);
      assert.equal((await run(doneList)).moved, undefined);
      assert.equal((await run(readyList)).created, 0);
      assert.deepEqual((await card(neighbor._id)).cardDependencies, neighbor.cardDependencies);

      moving.properties.Status = { status: ready };
      const returned = await run(readyList, { scheduled: true });
      assert.equal(returned.moved, 1, JSON.stringify(returned));
      assert.equal((await card(original._id)).listId, readyList);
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
