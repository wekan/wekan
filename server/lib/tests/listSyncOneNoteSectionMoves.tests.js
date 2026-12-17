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
import { fetch as fetchNotebook, fetchForSync } from '/models/lib/apiImport/onenote';
import { syncOneList } from '/server/listSync';

describe('OneNote mapped section List Sync', function () {
  this.timeout(60000);

  it('moves the original page by Graph ID and treats a copy as a separate page', async function () {
    if (!Meteor.isAppTest) this.skip();
    await checkMove(false);
  });

  it('updates a renamed page moved before first Sync after notebook import', async function () {
    if (!Meteor.isAppTest) this.skip();
    await checkMove(true);
  });

  async function checkMove(imported) {
    const actor = Random.id();
    let boardId = Random.id();
    const listIds = [];
    const fields = ['title', 'description'];
    const invocation = { userId: actor, isSimulation: false, connection: null, setUserId() {}, unblock() {} };
    const as = work => DDP._CurrentMethodInvocation.withValue(invocation, work);
    const notebook = { id: 'nb!release', displayName: 'Release project' };
    const ready = { id: 'sec:review', displayName: 'Notes' };
    const done = { id: 'sec:done', displayName: 'Notes' };
    const moving = { id: 'page:release', title: 'Release notes', level: 0, order: 0 };
    const copy = { ...moving, id: 'page:copy', order: 1 };
    let section = ready.id;
    let visible = true;
    let copiedPage = false;
    const url = 'https://graph.microsoft.com';
    const collection = value => ({ value });
    const request = async (address, options) => {
      const parsed = new URL(address);
      assert.equal(parsed.origin, url);
      assert.equal(options.headers.Authorization, 'Bearer fixture');
      const path = decodeURIComponent(parsed.pathname).replace('/v1.0/me/onenote/', '');
      if (path === 'pages/' + moving.id + '/content' || path === 'pages/' + copy.id + '/content') {
        return '<html><body><p>Source note</p></body></html>';
      }
      if (path === 'notebooks') return collection([notebook]);
      if (path === 'notebooks/' + notebook.id + '/sections') return collection([ready]);
      if (path === 'notebooks/' + notebook.id + '/sectionGroups') return collection([{ id: 'level-one' }]);
      if (path === 'sectionGroups/level-one/sections') return collection([]);
      if (path === 'sectionGroups/level-one/sectionGroups') return collection([{ id: 'level-two' }]);
      if (path === 'sectionGroups/level-two/sections') return collection([done]);
      if (path === 'sectionGroups/level-two/sectionGroups') return collection([]);
      if (path === 'sections/' + ready.id + '/pages') return collection(visible && section === ready.id ? [moving] : []);
      assert.equal(path, 'sections/' + done.id + '/pages');
      if (!copiedPage) return collection([]);
      return collection(visible && section === done.id ? [moving, copy] : [copy]);
    };
    const fetchers = { onenote: (source, credential) => fetchForSync(credential, source.projectKey, request, source.fields) };
    const run = (listId, options = {}) => as(async () => syncOneList(await Lists.findOneAsync(listId), {
      fetchers, assertConflictAccess: async () => null, ...options,
    }));
    const rows = () => Cards.rawCollection().find({ boardId, syncExternalId: moving.id }).toArray();
    const card = id => Cards.rawCollection().findOne({ _id: id });
    try {
      await Meteor.users.rawCollection().insertOne({ _id: actor, username: 'onenote-' + actor, profile: {} });
      const call = (name, ...args) => as(() => Meteor.server.method_handlers[name].call(invocation, ...args));
      if (imported) {
        const snapshot = await fetchNotebook({ url, token: 'fixture' }, notebook.id, request);
        boardId = await call('importBoard', snapshot, { apiImportProject: notebook.id, apiImportUrl: url }, 'onenote', undefined);
        const lists = await Lists.rawCollection().find({ boardId }).sort({ sort: 1 }).toArray();
        listIds.push(...lists.map(list => list._id));
      } else {
        const lane = Random.id();
        await Boards.rawCollection().insertOne({ _id: boardId, title: 'Section mappings', permission: 'private', archived: false,
          members: [{ userId: actor, isAdmin: true, isActive: true }] });
        await Swimlanes.rawCollection().insertOne({ _id: lane, boardId, title: 'Work', archived: false, sort: 0 });
        listIds.push(Random.id(), Random.id());
        for (const listId of listIds) {
          await Lists.rawCollection().insertOne({ _id: listId, boardId, swimlaneId: lane, title: listId, archived: false, sort: 0 });
        }
      }
      const [readyList, doneList] = listIds;
      for (const [listId, state] of [[readyList, ready.id], [doneList, done.id]]) {
        const projectKey = notebook.id + '/' + state;
        if (imported) assert.equal((await call('listSyncImportSource', listId)).projectKey, projectKey);
        await call('setListSyncSource', listId, {
          type: 'onenote', url, projectKey, token: 'fixture',
          fields,
        });
      }
      if (!imported) {
        const initial = await run(readyList);
        assert.equal(initial.created, 1, JSON.stringify(initial));
      }
      const [original] = await rows();
      await Cards.rawCollection().updateOne({ _id: original._id }, { $set: { description: 'Local note' } });

      assert.equal(original.description, 'Source note');
      moving.title = 'Updated notes';
      copy.title = moving.title;
      copiedPage = true;
      done.displayName = 'Published';
      section = done.id;
      assert.equal((await run(readyList)).archived, 0);
      visible = false;
      assert.equal((await run(doneList)).created, 1);
      const copied = await Cards.rawCollection().findOne({ boardId, syncExternalId: copy.id });
      assert.notEqual(copied._id, original._id);
      assert.equal((await card(original._id)).listId, readyList);

      visible = true;
      const preview = await run(doneList, { dryRun: true });
      assert.equal(preview.preview.created, 0, JSON.stringify(preview));
      assert.ok(preview.preview.items.some(row => row.fields.includes('list')));
      assert.equal((await card(original._id)).listId, readyList);
      const moved = await run(doneList);
      assert.equal(moved.moved, 1, JSON.stringify(moved));
      assert.equal(moved.created, 0);
      assert.equal((await rows()).length, 1);
      const current = await card(original._id);
      assert.equal(current.listId, doneList);
      assert.equal(current.title, moving.title);
      assert.equal(copied.description, 'Source note');
      assert.equal(await Cards.rawCollection().countDocuments({ boardId }), 2);
      assert.deepEqual(JSON.parse(current.syncSourceKey), ['onenote', url, notebook.id + '/' + done.id]);
      assert.equal(current.description, 'Local note');
      assert.equal((await card(copied._id)).listId, doneList);
      assert.equal((await run(doneList)).moved, undefined);

      section = ready.id;
      const returned = await run(readyList, { scheduled: true });
      assert.equal(returned.moved, 1, JSON.stringify(returned));
      assert.equal((await card(original._id)).listId, readyList);
      assert.equal((await card(copied._id)).listId, doneList);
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
