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
import { fetchForSync } from '/models/lib/apiImport/redmineapi';
import { syncOneList } from '/server/listSync';

const { apiSyncCredentials } = require('/models/lib/apiSyncSources');

describe('Redmine mapped status List Sync', function () {
  this.timeout(60000);

  it('moves an issue while retaining its parent, dependency and local card data', async function () {
    if (!Meteor.isAppTest) this.skip();
    const [actor, boardId, lane, openList, closedList] = Array.from({ length: 5 }, () => Random.id());
    const listIds = [openList, closedList];
    const invocation = { userId: actor, isSimulation: false, connection: null, setUserId() {}, unblock() {} };
    const as = work => DDP._CurrentMethodInvocation.withValue(invocation, work);
    const url = 'https://redmine.example.test';
    const project = { id: 17, name: 'Release project' };
    const open = { id: 1, name: 'Review', is_closed: false };
    const closed = { id: 2, name: 'Reviewed', is_closed: true };
    const relation = { id: 1, issue_id: 32, issue_to_id: 31, relation_type: 'blocks' };
    const parent = { id: 31, subject: 'Release', project, status: open, relations: [relation] };
    const child = { id: 32, subject: 'Release notes', project, status: open, parent: { id: parent.id }, relations: [relation] };
    let visible = true;
    const request = async (address, options) => {
      const target = new URL(address);
      assert.equal(target.origin, url);
      assert.equal(options.headers['X-Redmine-API-Key'], 'fixture');
      if (target.pathname === '/projects/17.json') return { project };
      if (target.pathname === '/issue_statuses.json') return { issue_statuses: [open, closed] };
      assert.equal(target.pathname, '/issues.json');
      assert.equal(target.searchParams.get('project_id'), '17');
      assert.equal(target.searchParams.get('include'), 'relations');
      const issues = (visible ? [parent, child] : [parent]).filter(issue =>
        String(issue.status.id) === target.searchParams.get('status_id'));
      return { issues, offset: 0, total_count: issues.length };
    };
    const fetchers = { redmineapi: (source, credential) =>
      fetchForSync(apiSyncCredentials(source.type, source, credential), source.projectKey, request, source.fields) };
    const run = listId => as(async () => syncOneList(await Lists.findOneAsync(listId), { fetchers }));
    const byIssue = issue => Cards.rawCollection().findOne({ boardId, syncExternalId: String(issue.id) });
    try {
      await Meteor.users.rawCollection().insertOne({ _id: actor, username: 'redmine-' + actor, profile: {} });
      await Boards.rawCollection().insertOne({ _id: boardId, title: 'Status mappings', permission: 'private', archived: false,
        members: [{ userId: actor, isAdmin: true, isActive: true }] });
      await Swimlanes.rawCollection().insertOne({ _id: lane, boardId, title: 'Work', archived: false, sort: 0 });
      for (const [index, listId] of listIds.entries()) {
        await Lists.rawCollection().insertOne({ _id: listId, boardId, swimlaneId: lane, title: listId, archived: false, sort: 0 });
        const projectKey = project.id + '/' + [open.id, closed.id][index];
        await as(() => Meteor.server.method_handlers.setListSyncSource.call(invocation, listId, {
          type: 'redmineapi', url, projectKey, token: 'fixture', fields: ['title', 'dependencies', 'subtasks', 'dueComplete'],
        }));
      }
      assert.equal((await run(openList)).created, 2);
      const original = await byIssue(child);
      const parentCard = await byIssue(parent);
      assert.equal(original.syncParentId, parentCard._id);
      assert.deepEqual(original.cardDependencies.map(edge => edge.cardId), [parentCard._id]);
      await Cards.rawCollection().updateOne({ _id: original._id }, { $set: { description: 'Local note' } });
      child.status = closed;
      visible = false;
      assert.equal((await run(openList)).archived, 0);
      assert.equal((await run(closedList)).created, 0);
      assert.equal((await byIssue(child)).listId, openList);
      visible = true;
      const moved = await run(closedList);
      assert.equal(moved.moved, 1, JSON.stringify(moved));
      const current = await byIssue(child);
      assert.equal(await Cards.rawCollection().countDocuments({ boardId }), 2);
      assert.equal(current._id, original._id);
      assert.equal(current.listId, closedList);
      assert.equal(current.description, 'Local note');
      assert.equal(current.dueComplete, true);
      assert.equal(current.syncParentId, parentCard._id);
      assert.deepEqual(current.cardDependencies, original.cardDependencies);
      child.relations = [];
      await run(closedList);
      assert.deepEqual((await byIssue(child)).cardDependencies, []);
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
