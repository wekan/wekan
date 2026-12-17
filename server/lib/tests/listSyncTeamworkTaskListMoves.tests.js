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
import { fetch as fetchTeamwork, fetchForSync } from '/models/lib/apiImport/teamworkapi';
import { syncOneList } from '/server/listSync';

describe('Teamwork mapped task list Sync', function () {
  this.timeout(60000);

  it('moves linked tasks and routes later write-back through their new list', async function () {
    if (!Meteor.isAppTest) this.skip();
    await checkMove(false);
  });

  it('merges a move and rename before first Sync after API import', async function () {
    if (!Meteor.isAppTest) this.skip();
    await checkMove(true);
  });

  async function checkMove(imported) {
    const actor = Random.id();
    let boardId = Random.id();
    const listIds = [];
    const invocation = { userId: actor, isSimulation: false, connection: null, setUserId() {}, unblock() {} };
    const as = work => DDP._CurrentMethodInvocation.withValue(invocation, work);
    const project = { id: 100, name: 'Release project' };
    const ready = { id: 101, name: 'Review', projectId: project.id };
    const done = { id: 102, name: 'Review', projectId: project.id };
    const parent = { id: 103, name: 'Release notes', tasklistId: ready.id, projectId: project.id, completed: false, parentTaskId: null };
    const child = { id: 104, name: 'Review notices', tasklistId: ready.id, projectId: project.id, completed: false, parentTaskId: parent.id };
    Object.assign(parent, { dueDate: '2027-01-03', tagIds: [9] });
    child.description = 'Source note';
    let visible = true;
    const writes = [];
    const url = 'https://teamwork.example.test';
    const page = (key, rows) => ({ [key]: rows, meta: { page: { pageOffset: 0, hasMore: false } } });
    const request = async (address, options) => {
      const parsed = new URL(address);
      assert.equal(parsed.origin, url);
      assert.equal(options.headers.Authorization, 'Basic ' + Buffer.from('fixture:').toString('base64'));
      const path = parsed.pathname.replace('/projects/api/v3/', '');
      if (path === 'projects/100.json') return { project };
      if (path === 'tasklists.json') return page('tasklists', [ready, done]);
      if (path === 'tasks/103.json') {
        if (options.method === 'PATCH') {
          writes.push({ taskList: parent.tasklistId, ...options.body.task });
          parent.name = options.body.task.name;
        } else {
          assert.equal(options.method, 'GET');
        }
        return { task: parent };
      }
      assert.equal(path, 'projects/100/tasks.json');
      assert.equal(options.method, 'GET');
      const listId = Number(parsed.searchParams.get('tasklistIds'));
      assert.ok([0, ready.id, done.id].includes(listId));
      assert.equal(parsed.searchParams.get('getSubTasks'), 'true');
      return {
        ...page('tasks', visible ? [parent, child].filter(row => !listId || row.tasklistId === listId) : []),
        included: { tags: { 9: { id: 9, name: 'Planning' } } },
      };
    };
    const fetchers = { teamworkapi: (source, credential) =>
      fetchForSync({ ...credential, url: source.url }, source.projectKey, request, source.fields) };
    const run = (listId, options = {}) => as(async () => syncOneList(await Lists.findOneAsync(listId), {
      fetchers, writeBackIo: { request }, assertConflictAccess: async () => null, ...options,
    }));
    const rows = () => Cards.rawCollection().find({ boardId, syncExternalId: { $in: ['103', '104'] } }).toArray();
    const card = id => Cards.rawCollection().findOne({ _id: id });
    try {
      await Meteor.users.rawCollection().insertOne({ _id: actor, username: 'teamworkapi-' + actor, profile: {} });
      const call = (name, ...args) => as(() => Meteor.server.method_handlers[name].call(invocation, ...args));
      if (imported) {
        const snapshot = await fetchTeamwork({ url, token: 'fixture' }, String(project.id), request);
        boardId = await call('importBoard', snapshot, { apiImportProject: String(project.id), apiImportUrl: url }, 'teamworkapi', undefined);
        const lists = await Lists.rawCollection().find({ boardId }).sort({ sort: 1 }).toArray();
        listIds.push(...lists.map(list => list._id));
      } else {
        const lane = Random.id();
        await Boards.rawCollection().insertOne({ _id: boardId, title: 'Task list mappings', permission: 'private', archived: false,
          members: [{ userId: actor, isAdmin: true, isActive: true }] });
        await Swimlanes.rawCollection().insertOne({ _id: lane, boardId, title: 'Work', archived: false, sort: 0 });
        listIds.push(Random.id(), Random.id());
        for (const listId of listIds) {
          await Lists.rawCollection().insertOne({ _id: listId, boardId, swimlaneId: lane, title: listId, archived: false, sort: 0 });
        }
      }
      const [readyList, doneList] = listIds;
      for (const [listId, state] of [[readyList, ready.id], [doneList, done.id]]) {
        const projectKey = project.id + '/' + state;
        if (imported) assert.equal((await call('listSyncImportSource', listId)).projectKey, projectKey);
        await call('setListSyncSource', listId, {
          type: 'teamworkapi', url, projectKey, token: 'fixture',
          fields: ['title', 'dueComplete', 'subtasks', 'description', 'dueDate', 'labels'], writeBack: true,
        });
      }
      if (!imported) {
        const initial = await run(readyList);
        assert.equal(initial.created, 2, JSON.stringify(initial));
      }
      const originals = await rows();
      const originalParent = originals.find(row => row.syncExternalId === '103');
      const originalChild = originals.find(row => row.syncExternalId === '104');
      assert.equal(originalChild.parentId, originalParent._id);
      await Cards.rawCollection().updateOne({ _id: originalChild._id }, { $set: { description: 'Local note' } });

      assert.equal(originalParent.labelIds.length, 1);
      assert.equal(originalParent.dueAt.toISOString(), '2027-01-03T00:00:00.000Z');
      Object.assign(parent, { name: 'Published notes', dueDate: null, tagIds: [] });
      done.name = 'Published';
      parent.tasklistId = child.tasklistId = done.id;
      parent.completed = true;
      const origin = await run(readyList);
      assert.equal(origin.archived, 0, JSON.stringify(origin));
      visible = false;
      const hidden = await run(doneList);
      assert.equal(hidden.created, 0, JSON.stringify(hidden));
      assert.ok((await rows()).every(row => row.listId === readyList && !row.archived));
      assert.deepEqual(writes, []);

      visible = true;
      const preview = await run(doneList, { dryRun: true });
      assert.equal(preview.preview.created, 0, JSON.stringify(preview));
      assert.equal(preview.preview.items.filter(row => row.fields.includes('list')).length, 2);
      const moved = await run(doneList);
      assert.equal(moved.moved, 2, JSON.stringify(moved));
      assert.equal(moved.created, 0);
      assert.equal((await rows()).length, 2);
      const updated = await card(originalParent._id);
      assert.equal(updated.title, 'Published notes');
      assert.equal(updated.dueComplete, true);
      assert.ok(!updated.dueAt);
      assert.deepEqual(updated.labelIds, []);
      assert.equal((await card(originalChild._id)).parentId, originalParent._id);
      assert.equal((await card(originalChild._id)).description, 'Local note');
      assert.ok((await rows()).every(row => row.listId === doneList &&
        row.syncSourceKey === JSON.stringify(['teamworkapi', url, project.id + '/' + done.id])));
      assert.deepEqual(writes, []);

      await Cards.rawCollection().updateOne({ _id: originalParent._id },
        { $set: { title: 'Local title', dateLastActivity: new Date(Date.now() + 1000) } });
      await run(readyList);
      assert.deepEqual(writes, []);
      const written = await run(doneList);
      assert.equal(written.error, undefined, JSON.stringify(written));
      assert.deepEqual(writes, [{ taskList: done.id, name: 'Local title' }]);
      assert.equal(parent.name, 'Local title');
      assert.equal((await run(doneList)).moved, undefined);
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
