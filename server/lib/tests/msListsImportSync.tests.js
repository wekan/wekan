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
import { fetch as fetchMicrosoftList } from '/models/lib/apiImport/mslistsapi';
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
    let items = [{ id: '1', eTag: '"revision,1"', fields: { Title: 'First task', Due: '2026-12-14T06:00:00Z' } }];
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
        { name: 'Due', displayName: 'Due date', dateTime: {}, readOnly: false, required: false },
      ] };
      if (url.pathname === listPath + '/items/1/fields') {
        assert.equal(options.method, 'PATCH');
        assert.equal(options.headers['If-Match'], '"revision,2"');
        assert.equal(options.body.Title, 'Local rename');
        assert.equal(Object.keys(options.body).length, 1);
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
        type: 'mslistsapi', url: siteUrl, projectKey, token: null, writeBack: true, fields: ['title', 'dueDate'],
      }));
      const sync = () => as(async () => syncOneList(await Lists.findOneAsync(listId), {
        writeBackIo: { request },
        fetchers: { mslistsapi: (source, credential) =>
          fetchMicrosoftList(apiSyncCredentials(source.type, source, credential), source.projectKey, request) },
      }));
      assert.equal((await sync()).created, 0);
      items = [{ id: '1', eTag: '"revision,2"', fields: { Title: 'Renamed task', Due: null } }];
      const renamed = await sync();
      assert.equal(renamed.updated, 1, JSON.stringify(renamed));
      const current = await Cards.rawCollection().findOne({ _id: imported._id });
      assert.equal(current.title, 'Renamed task');
      assert.equal(current.dueAt, null);
      assert.equal(await Cards.rawCollection().countDocuments({ boardId }), 1);
      await Cards.rawCollection().updateOne({ _id: imported._id }, { $set: { title: 'Local rename' } });
      await sync();
      assert.equal(writes, 1);
      assert.equal((await Cards.rawCollection().findOne({ _id: imported._id })).syncLastSource.title, 'Local rename');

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
});
