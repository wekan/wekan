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
import { fetchForSync } from '/models/lib/apiImport/vikunjaapi';
import { syncOneList } from '/server/listSync';

const { apiSyncCredentials } = require('/models/lib/apiSyncSources');

describe('Vikunja mapped bucket List Sync', function () {
  this.timeout(60000);

  it('moves a task across manual buckets and preserves its parent, dependency and write-back', async function () {
    if (!Meteor.isAppTest) this.skip();
    const [actor, boardId, lane, readyList, doneList] = Array.from({ length: 5 }, () => Random.id());
    const listIds = [readyList, doneList];
    const invocation = { userId: actor, isSimulation: false, connection: null, setUserId() {}, unblock() {} };
    const as = work => DDP._CurrentMethodInvocation.withValue(invocation, work);
    const url = 'https://vikunja.example.test';
    const project = { id: 12, title: 'Release project',
      views: [{ id: 5, project_id: 12, title: 'Workflow', view_kind: 'kanban', bucket_configuration_mode: 'manual' }] };
    const ready = { id: 20, project_view_id: 5, title: 'Review' };
    const done = { id: 21, project_view_id: 5, title: 'Review' };
    const parent = { id: 31, project_id: 12, title: 'Release', buckets: [ready], related_tasks: {
      subtask: [{ id: 30 }], blocked: [{ id: 30 }],
    } };
    const task = { id: 30, project_id: 12, title: 'Release notes', buckets: [ready], related_tasks: {
      parenttask: [{ id: 31 }], blocking: [{ id: 31 }],
    } };
    let visible = true;
    const writes = [];
    const request = async (address, options) => {
      const target = new URL(address);
      assert.equal(target.origin, url);
      assert.equal(options.headers.Authorization, 'Bearer fixture');
      if (target.pathname === '/api/v1/projects/12') return project;
      if (target.pathname === '/api/v1/projects/12/views/5/buckets') return [ready, done];
      if (target.pathname === '/api/v2/tasks/30') {
        assert.equal(task.buckets[0].id, done.id);
        if (options.method === 'GET') return { ...task };
        assert.equal(options.method, 'PATCH');
        assert.equal(options.jsonPatch, true);
        const change = options.body.find(row => row.op === 'replace' && row.path === '/title');
        assert.ok(change);
        writes.push(change.value);
        task.title = change.value;
        return { ...task };
      }
      assert.equal(target.pathname, '/api/v1/projects/12/views/5/tasks');
      assert.equal(target.searchParams.get('expand'), 'buckets');
      const items = (visible ? [task, parent] : [parent]).filter(item =>
        target.searchParams.get('filter') === 'bucket_id = ' + item.buckets[0].id);
      return { data: items, totalPages: 1, resultCount: items.length };
    };
    const fetchers = { vikunjaapi: (source, credential) =>
      fetchForSync(apiSyncCredentials(source.type, source, credential), source.projectKey, request, source.fields) };
    const run = listId => as(async () => syncOneList(await Lists.findOneAsync(listId), {
      fetchers, writeBackIo: { request },
    }));
    const byTask = item => Cards.rawCollection().findOne({ boardId, syncExternalId: String(item.id) });
    try {
      await Meteor.users.rawCollection().insertOne({ _id: actor, username: 'vikunja-' + actor, profile: {} });
      await Boards.rawCollection().insertOne({ _id: boardId, title: 'Bucket mappings', permission: 'private', archived: false,
        members: [{ userId: actor, isAdmin: true, isActive: true }] });
      await Swimlanes.rawCollection().insertOne({ _id: lane, boardId, title: 'Work', archived: false, sort: 0 });
      for (const [index, listId] of listIds.entries()) {
        await Lists.rawCollection().insertOne({ _id: listId, boardId, swimlaneId: lane, title: listId, archived: false, sort: 0 });
        const projectKey = project.id + '/5/' + [ready.id, done.id][index];
        await as(() => Meteor.server.method_handlers.setListSyncSource.call(invocation, listId, {
          type: 'vikunjaapi', url, projectKey, token: 'fixture', fields: ['title', 'dependencies', 'subtasks'], writeBack: true,
        }));
      }
      assert.equal((await run(readyList)).created, 2);
      const original = await byTask(task);
      const parentCard = await byTask(parent);
      assert.equal(original.syncParentId, parentCard._id);
      assert.deepEqual(original.cardDependencies.map(edge => edge.cardId), [parentCard._id]);
      await Cards.rawCollection().updateOne({ _id: original._id }, { $set: { description: 'Local note' } });

      task.buckets = [done];
      visible = false;
      assert.equal((await run(readyList)).archived, 0);
      assert.equal((await run(doneList)).created, 0);
      assert.equal((await byTask(task)).listId, readyList);
      visible = true;
      const moved = await run(doneList);
      assert.equal(moved.moved, 1, JSON.stringify(moved));
      const current = await byTask(task);
      assert.equal(await Cards.rawCollection().countDocuments({ boardId }), 2);
      assert.equal(current._id, original._id);
      assert.equal(current.listId, doneList);
      assert.equal(current.description, 'Local note');
      assert.equal(current.syncParentId, parentCard._id);
      assert.deepEqual(current.cardDependencies, original.cardDependencies);
      await run(readyList);
      assert.deepEqual((await byTask(parent)).cardDependencies || [], []);

      await Cards.rawCollection().updateOne({ _id: original._id }, { $set: { title: 'Local rename' } });
      await run(doneList);
      assert.deepEqual(writes, ['Local rename']);
      assert.equal((await byTask(task)).syncLastSource.title, 'Local rename');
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
