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
import { syncOneList } from '/server/listSync';

describe('Jira and OpenProject mapped status List Sync', function () {
  this.timeout(60000);

  for (const type of ['jira', 'openproject']) {
    it('moves a ' + type + ' card after a confirmed status change', async function () {
      if (!Meteor.isAppTest) this.skip();
      const [actor, boardId, lane, readyList, doneList, queryList] = Array.from({ length: 6 }, () => Random.id());
      const listIds = [readyList, doneList, queryList];
      const invocation = { userId: actor, isSimulation: false, connection: null, setUserId() {}, unblock() {} };
      const as = work => DDP._CurrentMethodInvocation.withValue(invocation, work);
      const projectKey = type === 'jira' ? 'P' : '17';
      let visible = true;
      let statusId = '11';
      let title = 'Prepare release';
      const fetchers = { [type]: async source => {
        const matches = visible && (!source.statusId || source.statusId === statusId);
        if (type === 'jira') {
          const issues = matches ? [{ id: '51', key: 'P-51', fields: {
            summary: title, description: '', status: { id: statusId, name: 'Review' },
          } }] : [];
          return { startAt: 0, total: issues.length, issues };
        }
        const elements = matches ? [{ id: 51, subject: title, _links: {
          status: { href: '/api/v3/statuses/' + statusId, title: 'Review' },
        } }] : [];
        return { _embedded: { elements } };
      } };
      const run = (listId, options) => as(async () =>
        syncOneList(await Lists.findOneAsync(listId), { fetchers, ...options }));
      const row = listId => Cards.rawCollection().findOne({ boardId, listId });
      try {
        await Meteor.users.rawCollection().insertOne({ _id: actor, username: type + '-' + actor, profile: {} });
        await Boards.rawCollection().insertOne({ _id: boardId, title: 'Status mappings', permission: 'private', archived: false,
          members: [{ userId: actor, isAdmin: true, isActive: true }] });
        await Swimlanes.rawCollection().insertOne({ _id: lane, boardId, title: 'Work', archived: false, sort: 0 });
        const filters = [{ statusId: '11' }, { statusId: '12' }, { filterId: '21' }];
        for (const [index, listId] of listIds.entries()) {
          await Lists.rawCollection().insertOne({ _id: listId, boardId, swimlaneId: lane, title: listId, archived: false, sort: 0 });
          await as(() => Meteor.server.method_handlers.setListSyncSource.call(invocation, listId, {
            type, url: 'https://' + type + '.example.test', projectKey, token: 'token', fields: ['title'], ...filters[index],
          }));
        }

        assert.equal((await run(readyList)).created, 1);
        assert.equal((await run(queryList)).created, 1);
        const original = await row(readyList);
        const query = await row(queryList);
        await Cards.rawCollection().updateOne({ _id: original._id }, { $set: { description: 'Local note' } });
        visible = false;
        assert.equal((await run(readyList)).archived, 0);
        assert.equal((await run(doneList)).created, 0);
        assert.equal((await row(readyList)).archived, false);

        visible = true;
        statusId = '12';
        title = 'Publish release';
        assert.equal((await run(readyList)).archived, 0);
        await run(doneList, { dryRun: true });
        assert.equal((await row(readyList))._id, original._id);
        assert.equal(await row(doneList), null);
        const result = await run(doneList);
        assert.equal(result.moved, 1, JSON.stringify(result));
        assert.equal(result.created, 0);
        assert.equal(await row(readyList), null);
        const current = await row(doneList);
        assert.equal(current._id, original._id);
        assert.equal(current.description, 'Local note');
        assert.match(current.title, /Publish release/);
        assert.equal((await row(queryList))._id, query._id);
        assert.equal(await Cards.rawCollection().countDocuments({ boardId }), 2);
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
  }
});
