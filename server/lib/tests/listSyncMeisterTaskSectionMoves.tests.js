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
import { fetchForSync } from '/models/lib/apiImport/meistertaskapi';
import { syncOneList } from '/server/listSync';

describe('MeisterTask mapped section List Sync', function () {
  this.timeout(60000);

  it('moves a subtask independently and keeps the existing parent and write-back link', async function () {
    if (!Meteor.isAppTest) this.skip();
    const [actor, boardId, lane, readyList, doneList] = Array.from({ length: 5 }, () => Random.id());
    const listIds = [readyList, doneList];
    const invocation = { userId: actor, isSimulation: false, connection: null, setUserId() {}, unblock() {} };
    const as = work => DDP._CurrentMethodInvocation.withValue(invocation, work);
    const project = { id: 100, name: 'Release project' };
    const ready = { id: 101, name: 'Review', project_id: project.id };
    const done = { id: 102, name: 'Review', project_id: project.id };
    const parent = { id: 103, name: 'Release notes', section_id: ready.id, project_id: project.id, status: 1 };
    const child = { id: 104, name: 'Review notices', section_id: ready.id, project_id: project.id, status: 1 };
    let visible = true;
    const writes = [];
    const url = 'https://www.meistertask.com';
    const request = async (address, options) => {
      const parsed = new URL(address);
      assert.equal(parsed.origin, url);
      assert.equal(options.headers.Authorization, 'Bearer fixture');
      if (parsed.pathname === '/api/tasks/104') {
        if (options.method === 'PUT') {
          writes.push({ section: child.section_id, ...options.body });
          child.name = options.body.name;
        } else {
          assert.equal(options.method, 'GET');
        }
        return { ...child };
      }
      assert.equal(options.method, 'GET');
      if (parsed.pathname === '/api/projects/100') return project;
      if (parsed.pathname === '/api/tasks/103/subtasks') {
        if (!visible) return [];
        const { section_id, ...partial } = child;
        return [partial];
      }
      if (parsed.pathname === '/api/tasks/104/subtasks') return [];
      if (parsed.searchParams.get('page') !== '1') return [];
      if (parsed.pathname === '/api/projects/100/sections') return [ready, done];
      assert.equal(parsed.pathname, '/api/projects/100/tasks');
      const status = { open: 1, completed: 2, completed_archived: 18 }[parsed.searchParams.get('status')];
      return (visible ? [parent, child] : [parent]).filter(task => task.status === status);
    };
    const fetchers = { meistertaskapi: (source, credential) => fetchForSync(credential, source.projectKey, request, source.fields) };
    const run = (listId, options = {}) => as(async () => syncOneList(await Lists.findOneAsync(listId), {
      fetchers, writeBackIo: { request }, assertConflictAccess: async () => null, ...options,
    }));
    const rows = () => Cards.rawCollection().find({ boardId, syncExternalId: { $in: ['103', '104'] } }).toArray();
    const card = id => Cards.rawCollection().findOne({ _id: id });
    try {
      await Meteor.users.rawCollection().insertOne({ _id: actor, username: 'meistertaskapi-' + actor, profile: {} });
      await Boards.rawCollection().insertOne({ _id: boardId, title: 'Task list mappings', permission: 'private', archived: false,
        members: [{ userId: actor, isAdmin: true, isActive: true }] });
      await Swimlanes.rawCollection().insertOne({ _id: lane, boardId, title: 'Work', archived: false, sort: 0 });
      for (const [listId, state] of [[readyList, ready.id], [doneList, done.id]]) {
        await Lists.rawCollection().insertOne({ _id: listId, boardId, swimlaneId: lane, title: listId, archived: false, sort: 0 });
        const projectKey = project.id + '/' + state;
        await as(() => Meteor.server.method_handlers.setListSyncSource.call(invocation, listId, {
          type: 'meistertaskapi', url, projectKey, token: 'fixture', fields: ['title', 'dueComplete', 'subtasks'], writeBack: true,
        }));
      }
      const initial = await run(readyList);
      assert.equal(initial.created, 2, JSON.stringify(initial));
      const originals = await rows();
      const originalParent = originals.find(row => row.syncExternalId === '103');
      const originalChild = originals.find(row => row.syncExternalId === '104');
      assert.equal(originalChild.parentId, originalParent._id);
      await Cards.rawCollection().updateOne({ _id: originalChild._id }, { $set: { description: 'Local note' } });

      done.name = 'Published';
      child.section_id = done.id;
      child.status = 2;
      assert.equal((await run(readyList)).archived, 0);
      assert.equal((await card(originalChild._id)).listId, readyList);
      visible = false;
      assert.equal((await run(doneList)).created, 0);
      assert.equal((await card(originalChild._id)).listId, readyList);
      assert.deepEqual(writes, []);

      visible = true;
      const preview = await run(doneList, { dryRun: true });
      assert.equal(preview.preview.created, 0);
      assert.equal(preview.preview.items.filter(row => row.fields.includes('list')).length, 1);
      const moved = await run(doneList);
      assert.equal(moved.moved, 1, JSON.stringify(moved));
      assert.equal(moved.created, 0);
      assert.equal((await rows()).length, 2);
      const movedChild = await card(originalChild._id);
      assert.equal(movedChild.listId, doneList);
      assert.equal(movedChild.dueComplete, true);
      assert.equal(movedChild.parentId, originalParent._id);
      assert.equal(movedChild.description, 'Local note');
      assert.equal(movedChild.syncSourceKey, JSON.stringify(['meistertaskapi', url, project.id + '/' + done.id]));
      assert.equal((await card(originalParent._id)).listId, readyList);
      assert.deepEqual(writes, []);

      await Cards.rawCollection().updateOne({ _id: originalChild._id }, { $set: { title: 'Local title' } });
      await run(readyList);
      assert.deepEqual(writes, []);
      const written = await run(doneList);
      assert.equal(written.error, undefined, JSON.stringify(written));
      assert.deepEqual(writes, [{ section: done.id, name: 'Local title' }]);
      assert.equal(child.name, 'Local title');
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
  });
});
