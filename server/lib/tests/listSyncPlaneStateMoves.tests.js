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
import { fetch as fetchPlane, fetchForSync } from '/models/lib/apiImport/planeapi';
import { syncOneList } from '/server/listSync';

describe('Plane mapped state List Sync', function () {
  this.timeout(60000);

  function planeFixture(as) {
    const project = { id: '00000000-0000-0000-0000-000000000001', name: 'Release project' };
    const ready = { id: '00000000-0000-0000-0000-000000000002', name: 'Review', group: 'started' };
    const done = { id: '00000000-0000-0000-0000-000000000003', name: 'Review', group: 'completed' };
    const task = { id: '00000000-0000-0000-0000-000000000004', project_id: project.id,
      name: 'Release notes', state_id: ready.id, parent_id: '00000000-0000-0000-0000-000000000005', description_html: '<p>Source notes</p>', completed_at: null };
    const parent = { id: task.parent_id, project_id: project.id, state_id: ready.id, name: 'Release', parent_id: null };
    const view = { visible: true };
    const url = 'https://plane.example.test/service/our-team';
    const request = async (address, options) => {
      const parsed = new URL(address);
      const projectPath = '/service/api/v2/workspaces/our-team/projects/' + project.id + '/';
      assert.equal(options.headers['X-Api-Key'], 'fixture');
      if (parsed.pathname === projectPath) return project;
      if (parsed.pathname === projectPath + 'states/') return { data: [ready, done], has_more: false };
      assert.equal(parsed.pathname, projectPath + 'work-items/');
      const state = parsed.searchParams.get('state_id');
      return { data: (view.visible ? [task, parent] : [parent]).filter(item => !state || item.state_id === state), has_more: false };
    };
    const fetchers = { planeapi: (source, credential) => fetchForSync({ ...credential, url: source.url }, source.projectKey, request, source.fields) };
    const run = (listId, options = {}) => as(async () => syncOneList(await Lists.findOneAsync(listId), {
      fetchers, assertConflictAccess: async () => null, ...options,
    }));
    return { project, ready, done, task, parent, view, url, request, run };
  }

  it('moves an imported work item after a state rename before the first Sync', async function () {
    if (!Meteor.isAppTest) this.skip();
    const actor = Random.id();
    const invocation = { userId: actor, isSimulation: false, connection: null, setUserId() {}, unblock() {} };
    const as = work => DDP._CurrentMethodInvocation.withValue(invocation, work);
    const call = (name, ...args) => as(() => Meteor.server.method_handlers[name].call(invocation, ...args));
    const { project, ready, done, task, parent, view, url, request, run } = planeFixture(as);
    const label = { id: '00000000-0000-0000-0000-000000000006', name: 'Planning' };
    Object.assign(task, { target_date: '2027-01-03', labels: [label], label_ids: [label.id] });
    const snapshot = await fetchPlane({ url, token: 'fixture' }, project.id, request);
    const listIds = [];
    let boardId;
    try {
      await Meteor.users.rawCollection().insertOne({ _id: actor, username: 'plane-' + actor, profile: {} });
      boardId = await call('importBoard', snapshot, { apiImportProject: project.id, apiImportUrl: url }, 'planeapi', undefined);
      const read = id => Cards.rawCollection().findOne({ boardId, syncExternalId: id });
      const original = await read(task.id);
      const parentCard = await read(parent.id);
      assert.equal(original.parentId, parentCard._id);
      assert.equal(original.labelIds.length, 1);
      assert.equal(original.dueAt.toISOString(), '2027-01-03T00:00:00.000Z');
      const lists = await Lists.rawCollection().find({ boardId }).sort({ sort: 1 }).toArray();
      for (const [index, state] of [ready, done].entries()) {
        const listId = lists[index]._id;
        listIds.push(listId);
        const source = await call('listSyncImportSource', listId);
        assert.equal(source.projectKey, project.id + '/' + state.id);
        await call('setListSyncSource', listId, {
          type: 'planeapi', url, projectKey: source.projectKey, token: 'fixture',
          fields: ['title', 'description', 'dueDate', 'dueComplete', 'labels', 'subtasks'],
        });
      }
      const [origin, destination] = listIds;
      assert.equal(original.listId, origin);
      await Cards.rawCollection().updateOne({ _id: original._id }, { $set: { description: 'Local note' } });
      done.name = 'Published';
      Object.assign(task, { name: 'Published notes', state_id: done.id, target_date: null,
        completed_at: '2027-01-02T18:00:00Z', labels: [], label_ids: [] });
      assert.equal((await run(origin)).archived, 0);
      view.visible = false;
      assert.equal((await run(destination)).created, 0);
      assert.equal((await read(task.id)).listId, origin);
      view.visible = true;
      const result = await run(destination);
      assert.equal(result.moved, 1, JSON.stringify(result));
      const moved = await read(task.id);
      assert.equal(moved._id, original._id);
      assert.equal(moved.parentId, parentCard._id);
      assert.equal(moved.listId, destination);
      assert.equal(moved.title, task.name);
      assert.equal(moved.description, 'Local note');
      assert.equal(moved.dueComplete, true);
      assert.ok(!moved.dueAt);
      assert.deepEqual(moved.labelIds, []);
      assert.equal(await Cards.rawCollection().countDocuments({ boardId }), 2);
    } finally {
      if (boardId) {
        await ListSyncTargets.rawCollection().deleteMany({ listId: { $in: listIds } });
        await ListSyncCredentials.rawCollection().deleteMany({ listId: { $in: listIds } });
        await Cards.rawCollection().deleteMany({ boardId });
        await Lists.rawCollection().deleteMany({ boardId });
        await Swimlanes.rawCollection().deleteMany({ boardId });
        await Boards.rawCollection().deleteOne({ _id: boardId });
      }
      await Meteor.users.rawCollection().deleteOne({ _id: actor });
    }
  });

  it('moves cards across state keys and keeps the whole-project projection independent', async function () {
    if (!Meteor.isAppTest) this.skip();
    const [actor, boardId, lane, readyList, doneList, projectList] = Array.from({ length: 6 }, () => Random.id());
    const listIds = [readyList, doneList, projectList];
    const invocation = { userId: actor, isSimulation: false, connection: null, setUserId() {}, unblock() {} };
    const as = work => DDP._CurrentMethodInvocation.withValue(invocation, work);
    const { project, ready, done, task, view, url, run } = planeFixture(as);
    const rows = () => Cards.rawCollection().find({ boardId, syncExternalId: task.id }).toArray();
    const card = id => Cards.rawCollection().findOne({ _id: id });
    try {
      await Meteor.users.rawCollection().insertOne({ _id: actor, username: 'plane-' + actor, profile: {} });
      await Boards.rawCollection().insertOne({ _id: boardId, title: 'State mappings', permission: 'private', archived: false,
        members: [{ userId: actor, isAdmin: true, isActive: true }] });
      await Swimlanes.rawCollection().insertOne({ _id: lane, boardId, title: 'Work', archived: false, sort: 0 });
      for (const [listId, state] of [[readyList, ready.id], [doneList, done.id], [projectList, null]]) {
        await Lists.rawCollection().insertOne({ _id: listId, boardId, swimlaneId: lane, title: listId, archived: false, sort: 0 });
        const projectKey = state ? project.id + '/' + state : project.id;
        await as(() => Meteor.server.method_handlers.setListSyncSource.call(invocation, listId, {
          type: 'planeapi', url, projectKey, token: 'fixture', fields: ['title', 'description', 'dueComplete', 'subtasks'],
        }));
      }
      const initial = await run(readyList);
      assert.equal(initial.created, 2, JSON.stringify(initial));
      assert.equal((await run(projectList)).created, 2);
      const linked = await rows();
      const original = linked.find(row => row.listId === readyList);
      const wholeProject = linked.find(row => row.listId === projectList);
      assert.deepEqual(JSON.parse(original.syncSourceKey), ['planeapi', url, project.id + '/' + ready.id]);
      await Cards.rawCollection().updateOne({ _id: original._id }, { $set: { description: 'Local note' } });

      done.name = 'Published';
      assert.ok(original.syncParentId);
      task.state_id = done.id;
      task.completed_at = '2026-12-01T10:00:00Z';
      assert.equal((await run(readyList)).archived, 0);
      view.visible = false;
      assert.equal((await run(doneList)).created, 0);
      assert.equal((await card(original._id)).listId, readyList);

      view.visible = true;
      const preview = await run(doneList, { dryRun: true });
      assert.equal(preview.preview.created, 0);
      assert.ok(preview.preview.items.some(row => row.fields.includes('list')));
      assert.equal((await card(original._id)).listId, readyList);
      const moved = await run(doneList);
      assert.equal(moved.moved, 1, JSON.stringify(moved));
      assert.equal(moved.created, 0);
      assert.equal((await rows()).length, 2);
      const completed = await card(original._id);
      assert.equal(completed.listId, doneList);
      assert.deepEqual(JSON.parse(completed.syncSourceKey), ['planeapi', url, project.id + '/' + done.id]);
      assert.equal(completed.description, 'Local note');
      assert.equal(completed.syncParentId, original.syncParentId);
      assert.equal(completed.parentId, original.syncParentId);
      assert.equal(completed.dueComplete, true);
      assert.equal((await card(wholeProject._id)).listId, projectList);
      assert.equal((await run(doneList)).moved, undefined);

      task.state_id = ready.id;
      task.completed_at = null;
      const reopened = await run(readyList, { scheduled: true });
      assert.equal(reopened.moved, 1, JSON.stringify(reopened));
      assert.equal((await card(original._id)).listId, readyList);
      assert.equal((await card(original._id)).dueComplete, false);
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
