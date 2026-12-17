import assert from 'node:assert/strict';
import { DDP } from 'meteor/ddp';
import { Meteor } from 'meteor/meteor';
import { Random } from 'meteor/random';
import Boards from '/models/boards';
import Cards from '/models/cards';
import Lists from '/models/lists';
import Swimlanes from '/models/swimlanes';
import CustomFields from '/models/customFields';
import ListSyncCredentials from '/models/listSyncCredentials';
import ListSyncTargets from '/server/lib/listSyncTargets';
import { fetch as fetchMicrosoftList, fetchForSync, listSyncMsListsChoices } from '/models/lib/apiImport/mslistsapi';
import { syncOneList } from '/server/listSync';

const { apiSyncCredentials } = require('/models/lib/apiSyncSources');

describe('Microsoft Lists import and List Sync', function () {
  this.timeout(60000);

  it('syncs and writes back the imported card by item ID, then retains it when hidden', async function () {
    if (!Meteor.isAppTest) this.skip();
    const actor = Random.id();
    const invocation = { userId: actor, isSimulation: false, connection: null, setUserId() {}, unblock() {} };
    const as = work => DDP._CurrentMethodInvocation.withValue(invocation, work);
    const siteUrl = 'https://contoso.sharepoint.com/sites/Projects';
    const projectKey = '12345678-1234-1234-1234-123456789abc';
    const name = 'Microsoft Lists ' + actor;
    const metadata = { id: projectKey, displayName: name, list: { template: 'genericList' } };
    let items = [{ id: '1', eTag: '"revision,1"', fields: { Title: 'First task', Notes: null, Start: null, Due: '2026-12-14T06:00:00Z' } }];
    let writes = 0;
    let boardId;
    let listId;
    const request = async (address, options) => {
      const url = new URL(address);
      assert.equal(url.origin, 'https://graph.microsoft.com');
      assert.equal(options.headers.Authorization, 'Bearer fixture');
      if (url.pathname === '/v1.0/sites/contoso.sharepoint.com:/sites/Projects') return { id: 'site-id' };
      const listPath = '/v1.0/sites/site-id/lists/' + projectKey;
      if (url.pathname === listPath) return metadata;
      if (url.pathname === listPath + '/columns') return { value: [
        { name: 'Title', displayName: 'Title', text: {}, readOnly: false },
        { name: 'Notes', displayName: 'Description', text: {}, readOnly: false, required: false },
        { name: 'Start', displayName: 'Start date', dateTime: {}, readOnly: false, required: false },
        { name: 'Due', displayName: 'Due date', dateTime: {}, readOnly: false, required: false },
      ] };
      if (url.pathname === listPath + '/items/1/fields') {
        assert.equal(options.method, 'PATCH');
        assert.equal(options.headers['If-Match'], '"revision,2"');
        assert.deepEqual({ ...options.body }, {
          Title: 'Local rename', Notes: 'Local notes', Start: null, Due: '2026-12-17T09:00:00.000Z',
        });
        items = [{ ...items[0], eTag: '"revision,3"', fields: { ...items[0].fields, ...options.body } }];
        writes += 1;
        return items[0].fields;
      }
      assert.equal(url.pathname, listPath + '/items');
      return { value: items };
    };
    try {
      await Meteor.users.rawCollection().insertOne({ _id: actor, username: 'mslists-' + actor, profile: {} });
      const snapshot = await fetchMicrosoftList({ url: siteUrl, token: 'fixture' }, projectKey, request);
      boardId = await as(() => Meteor.server.method_handlers.importBoard.call(invocation, snapshot, {}, 'mslistsapi', undefined));
      const board = await Boards.rawCollection().findOne({ _id: boardId });
      assert.deepEqual(board.importSyncSource, { type: 'mslistsapi', url: siteUrl, projectKey });
      const imported = await Cards.rawCollection().findOne({ boardId });
      assert.equal(imported.title, 'First task');
      assert.equal(imported.syncExternalId, '1');
      assert.equal(imported.dueAt.toISOString(), '2026-12-14T06:00:00.000Z');
      listId = imported.listId;
      const mappings = await as(() => Meteor.server.method_handlers.configureBoardSync.call(invocation, boardId, {
        type: 'mslistsapi', url: siteUrl, projectKey: '', token: 'fixture', username: '',
      }, [{ listId, projectKey }]));
      assert.deepEqual(mappings, [{ listId, status: 'list-sync-enabled' }]);
      assert.equal((await Lists.rawCollection().findOne({ _id: listId })).syncSource.projectKey, projectKey);
      await as(() => Meteor.server.method_handlers.setListSyncSource.call(invocation, listId, {
        type: 'mslistsapi', url: siteUrl, projectKey, token: null, writeBack: true, fields: ['title', 'description', 'startDate', 'dueDate'],
      }));
      const sync = () => as(async () => syncOneList(await Lists.findOneAsync(listId), {
        writeBackIo: { request },
        fetchers: { mslistsapi: (source, credential) =>
          fetchMicrosoftList(apiSyncCredentials(source.type, source, credential), source.projectKey, request) },
      }));
      // The remote change precedes the very first Sync after import.
      items = [{ id: '1', eTag: '"revision,2"', fields: {
        Title: 'Renamed task', Notes: 'New notes', Start: '2026-12-15T08:30:00+02:00', Due: null,
      } }];
      const renamed = await sync();
      assert.equal(renamed.updated, 1, JSON.stringify(renamed));
      const current = await Cards.rawCollection().findOne({ _id: imported._id });
      assert.equal(current.title, 'Renamed task');
      assert.equal(current.description, 'New notes');
      assert.equal(current.startAt.toISOString(), '2026-12-15T06:30:00.000Z');
      assert.equal(current.dueAt, null);
      assert.equal(writes, 0);
      assert.equal(await Cards.rawCollection().countDocuments({ boardId }), 1);
      await Cards.rawCollection().updateOne({ _id: imported._id }, { $set: {
        title: 'Local rename', description: 'Local notes', startAt: null, dueAt: new Date('2026-12-17T09:00:00Z'),
      } });
      await sync();
      assert.equal(writes, 1);
      const saved = await Cards.rawCollection().findOne({ _id: imported._id });
      assert.equal(saved.syncLastSource.title, 'Local rename');
      assert.equal(saved.syncLastSource.description, 'Local notes');
      assert.equal(saved.syncLastSource.startDate, '');
      assert.equal(saved.syncLastSource.dueDate, '2026-12-17T09:00:00.000Z');
      const repeated = await sync();
      assert.equal(repeated.updated, 0, JSON.stringify(repeated));
      assert.equal(writes, 1);

      items = [];
      const restricted = await sync();
      assert.equal(restricted.archived, 0, JSON.stringify(restricted));
      assert.equal((await Cards.rawCollection().findOne({ _id: imported._id })).archived, false);
    } finally {
      if (listId) {
        await ListSyncTargets.rawCollection().deleteMany({ listId });
        await ListSyncCredentials.rawCollection().deleteMany({ listId });
      }
      if (boardId) {
        await CustomFields.rawCollection().deleteMany({ boardIds: boardId });
        await Cards.rawCollection().deleteMany({ boardId });
        await Lists.rawCollection().deleteMany({ boardId });
        await Swimlanes.rawCollection().deleteMany({ boardId });
        await Boards.rawCollection().deleteOne({ _id: boardId });
      }
      await Meteor.users.rawCollection().deleteOne({ _id: actor });
    }
  });

  it('moves an item between mapped choices and keeps its card and local data', async function () {
    if (!Meteor.isAppTest) this.skip();
    await checkChoiceMove(false);
  });

  it('moves a renamed Microsoft Lists item before first Sync using imported choices', async function () {
    if (!Meteor.isAppTest) this.skip();
    await checkChoiceMove(true);
  });

  async function checkChoiceMove(imported) {
    if (!Meteor.isAppTest) this.skip();
    let [actor, boardId, lane, readyList, doneList] = Array.from({ length: 5 }, () => Random.id());
    const listIds = [];
    const invocation = { userId: actor, isSimulation: false, connection: null, setUserId() {}, unblock() {} };
    const as = work => DDP._CurrentMethodInvocation.withValue(invocation, work);
    const url = 'https://contoso.sharepoint.com/sites/Projects';
    const projectKey = '12345678-1234-1234-1234-123456789abc';
    const item = { id: '1', fields: { Title: 'First task', Progress: 'Ready' } };
    let visible = true;
    const request = async address => {
      const target = new URL(address);
      assert.equal(target.origin, 'https://graph.microsoft.com');
      if (target.pathname === '/v1.0/sites/contoso.sharepoint.com:/sites/Projects') return { id: 'site-id' };
      const path = '/v1.0/sites/site-id/lists/' + projectKey;
      if (target.pathname === path) return { id: projectKey, displayName: 'Work', list: { template: 'genericList' } };
      if (target.pathname === path + '/columns') return { value: [
        { name: 'Title', displayName: 'Title', text: {} },
        { id: '00000000-0000-0000-0000-000000000001', name: 'Progress', displayName: 'Status',
          choice: { displayAs: 'dropDownMenu', choices: ['Ready', 'Done'] } },
      ] };
      assert.equal(target.pathname, path + '/items');
      return { value: visible ? [item] : [] };
    };
    const fetchers = { mslistsapi: (source, credential) =>
      fetchForSync(apiSyncCredentials(source.type, source, credential), source.projectKey, request) };
    const sync = listId => as(async () => syncOneList(await Lists.findOneAsync(listId), { fetchers }));
    const rows = () => Cards.rawCollection().find({ boardId, syncExternalId: item.id }).toArray();
    try {
      await Meteor.users.rawCollection().insertOne({ _id: actor, username: 'mslists-' + actor, profile: {} });
      if (imported) {
        const snapshot = await fetchMicrosoftList({ url, token: 'fixture' }, projectKey, request);
        boardId = await as(() => Meteor.server.method_handlers.importBoard.call(invocation, snapshot, {}, 'mslistsapi', undefined));
        const lists = await Lists.rawCollection().find({ boardId }).sort({ sort: 1 }).toArray();
        assert.deepEqual(lists.map(list => list.title), ['Ready', 'Done', '(empty)']);
        listIds.push(...lists.map(list => list._id));
        [readyList, doneList] = listIds;
      } else {
        listIds.push(readyList, doneList);
        await Boards.rawCollection().insertOne({ _id: boardId, title: 'Choice mappings', permission: 'private', archived: false,
          members: [{ userId: actor, isAdmin: true, isActive: true }] });
        await Swimlanes.rawCollection().insertOne({ _id: lane, boardId, title: 'Work', archived: false, sort: 0 });
        for (const listId of listIds) {
          await Lists.rawCollection().insertOne({ _id: listId, boardId, swimlaneId: lane, title: listId, archived: false, sort: 0 });
        }
      }
      const choices = await listSyncMsListsChoices({ url, token: 'fixture' }, projectKey, request);
      const mappings = listIds.map((listId, index) => ({ listId, projectKey: choices[index].id }));
      assert.deepEqual(await as(() => Meteor.server.method_handlers.configureBoardSync.call(invocation, boardId, {
        type: 'mslistsapi', url, projectKey: '', token: 'fixture', username: '',
      }, mappings)), listIds.map(listId => ({ listId, status: 'list-sync-enabled' })));
      if (!imported) assert.equal((await sync(readyList)).created, 1);
      const [original] = await rows();
      await Cards.rawCollection().updateOne({ _id: original._id }, { $set: { description: 'Local note' } });
      item.fields.Progress = 'Done';
      item.fields.Title = 'Renamed';
      visible = false;
      assert.equal((await sync(doneList)).created, 0);
      assert.equal((await rows())[0].listId, readyList);
      visible = true;
      assert.equal((await sync(readyList)).archived, 0);
      const moved = await sync(doneList);
      assert.equal(moved.moved, 1, JSON.stringify(moved));
      const [current, extra] = await rows();
      assert.equal(extra, undefined);
      assert.equal(current._id, original._id);
      assert.equal(current.listId, doneList);
      assert.equal(current.title, 'Renamed');
      assert.equal(current.description, 'Local note');
    } finally {
      await ListSyncTargets.rawCollection().deleteMany({ listId: { $in: listIds } });
      await ListSyncCredentials.rawCollection().deleteMany({ listId: { $in: listIds } });
      await CustomFields.rawCollection().deleteMany({ boardIds: boardId });
      await Cards.rawCollection().deleteMany({ boardId });
      await Lists.rawCollection().deleteMany({ boardId });
      await Swimlanes.rawCollection().deleteMany({ boardId });
      await Boards.rawCollection().deleteOne({ _id: boardId });
      await Meteor.users.rawCollection().deleteOne({ _id: actor });
    }
  }
});
