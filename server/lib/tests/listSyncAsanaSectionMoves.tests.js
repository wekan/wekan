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
import { fetchForSync } from '/models/lib/apiImport/asana';
import { syncOneList } from '/server/listSync';

describe('Asana mapped section List Sync', function () {
  this.timeout(60000);

  it('moves tasks with inherited subtasks and keeps another project independent', async function () {
    if (!Meteor.isAppTest) this.skip();
    const [actor, boardId, lane, readyList, doneList, otherList] = Array.from({ length: 6 }, () => Random.id());
    const listIds = [readyList, doneList, otherList];
    const invocation = { userId: actor, isSimulation: false, connection: null, setUserId() {}, unblock() {} };
    const as = work => DDP._CurrentMethodInvocation.withValue(invocation, work);
    const project = { gid: '90', name: 'Release project' };
    const otherProject = { gid: '80', name: 'Other project' };
    const ready = { gid: '901', name: 'Review' };
    const done = { gid: '902', name: 'Review' };
    const otherSection = { gid: '801', name: 'Review' };
    const membership = (project, section) => ({ project: { gid: project.gid }, section: { ...section } });
    const child = { gid: '92', name: 'Review notices', memberships: [], parent: { gid: '91' }, num_subtasks: 0 };
    const task = { gid: '91', name: 'Release notes', memberships: [
      membership(project, ready), membership(otherProject, otherSection),
    ], num_subtasks: 1, completed: false };
    let visible = true;
    const url = 'https://app.asana.com';
    const page = data => ({ data: structuredClone(data), next_page: null });
    const request = async (address, options) => {
      const parsed = new URL(address);
      assert.equal(parsed.origin, url);
      assert.equal(options.headers.Authorization, 'Bearer fixture');
      const path = parsed.pathname;
      if (path === '/api/1.0/tasks/91/subtasks') return page([child]);
      const [, id, resource] = /projects\/(90|80)(?:\/(sections|tasks))?$/.exec(path) || [];
      assert.ok(id);
      const isPrimary = id === project.gid;
      if (resource === 'sections') return page(isPrimary ? [ready, done] : [otherSection]);
      if (resource === 'tasks') return page(isPrimary && !visible ? [] : [task]);
      return { data: isPrimary ? project : otherProject };
    };
    const fetchers = { asana: (source, credential) => fetchForSync(credential, source.projectKey, request, source.fields) };
    const run = (listId, options = {}) => as(async () => syncOneList(await Lists.findOneAsync(listId), {
      fetchers, assertConflictAccess: async () => null, ...options,
    }));
    const rows = () => Cards.rawCollection().find({ boardId, listId: { $ne: otherList },
      syncExternalId: { $in: [task.gid, child.gid] } }).toArray();
    const card = id => Cards.rawCollection().findOne({ _id: id });
    try {
      await Meteor.users.rawCollection().insertOne({ _id: actor, username: 'asana-' + actor, profile: {} });
      await Boards.rawCollection().insertOne({ _id: boardId, title: 'Section mappings', permission: 'private', archived: false,
        members: [{ userId: actor, isAdmin: true, isActive: true }] });
      await Swimlanes.rawCollection().insertOne({ _id: lane, boardId, title: 'Work', archived: false, sort: 0 });
      for (const [listId, sourceProject, section] of [
        [readyList, project, ready], [doneList, project, done], [otherList, otherProject, otherSection],
      ]) {
        await Lists.rawCollection().insertOne({ _id: listId, boardId, swimlaneId: lane, title: listId, archived: false, sort: 0 });
        const projectKey = sourceProject.gid + '/' + section.gid;
        await as(() => Meteor.server.method_handlers.setListSyncSource.call(invocation, listId, {
          type: 'asana', url, projectKey, token: 'fixture', fields: ['title', 'subtasks'],
        }));
      }
      const initial = await run(readyList);
      assert.equal(initial.created, 2, JSON.stringify(initial));
      assert.equal((await run(otherList)).created, 2);
      const otherCard = await Cards.rawCollection().findOne({ boardId, listId: otherList, syncExternalId: task.gid });
      const originals = await rows();
      const original = originals.find(row => row.syncExternalId === task.gid);
      const originalChild = originals.find(row => row.syncExternalId === child.gid);
      assert.equal(originalChild.parentId, original._id);
      await Cards.rawCollection().updateOne({ _id: originalChild._id }, { $set: { description: 'Local note' } });

      done.name = 'Published';
      task.memberships[0] = membership(project, done);
      assert.equal((await run(readyList)).archived, 0);
      visible = false;
      assert.equal((await run(doneList)).moved, undefined);
      assert.ok((await rows()).every(row => row.listId === readyList && !row.archived));

      visible = true;
      const preview = await run(doneList, { dryRun: true });
      assert.equal(preview.preview.created, 0);
      assert.equal(preview.preview.items.filter(row => row.fields.includes('list')).length, 2);
      assert.ok((await rows()).every(row => row.listId === readyList));
      const moved = await run(doneList);
      assert.equal(moved.moved, 2, JSON.stringify(moved));
      assert.equal(moved.created, 0);
      assert.deepEqual((await rows()).map(row => row._id).sort(), originals.map(row => row._id).sort());
      assert.ok((await rows()).every(row => row.listId === doneList &&
        row.syncSourceKey === JSON.stringify(['asana', url, project.gid + '/' + done.gid])));
      assert.equal((await card(originalChild._id)).parentId, original._id);
      assert.equal((await card(originalChild._id)).description, 'Local note');
      assert.equal((await card(otherCard._id)).listId, otherList);
      assert.equal((await run(doneList)).moved, undefined);

      task.memberships[0] = membership(project, ready);
      const returned = await run(readyList, { scheduled: true });
      assert.equal(returned.moved, 2, JSON.stringify(returned));
      assert.ok((await rows()).every(row => row.listId === readyList));
      assert.equal((await card(originalChild._id)).parentId, original._id);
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
