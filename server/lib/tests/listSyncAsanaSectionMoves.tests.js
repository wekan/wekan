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
import { fetch as fetchSource, fetchForSync } from '/models/lib/apiImport/asana';
import { syncOneList } from '/server/listSync';

describe('Asana mapped section List Sync', function () {
  this.timeout(60000);

  it('moves tasks with inherited subtasks and keeps another project independent', async function () {
    if (!Meteor.isAppTest) this.skip();
    await checkMove(false);
  });

  it('moves an imported task and inherited subtask after renames and date clears before first Sync', async function () {
    if (!Meteor.isAppTest) this.skip();
    await checkMove(true);
  });

  async function checkMove(imported) {
    let [actor, boardId, lane, readyList, doneList, otherList] = Array.from({ length: 6 }, () => Random.id());
    let unsectionedList = Random.id();
    const listIds = [otherList];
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
    const fields = ['title', 'description', 'startDate', 'dueDate', 'subtasks'];
    const seed = { gid: '93', name: 'Published release', memberships: [membership(project, done)], num_subtasks: 0 };
    const unsectioned = { gid: '94', name: 'No section', memberships: [
      { project: { gid: project.gid }, section: null },
    ], num_subtasks: 0 };
    task.start_on = '2027-01-02';
    task.due_at = '2027-01-03T10:00:00Z';
    child.notes = 'Source note';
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
      if (resource === 'tasks') {
        if (isPrimary && !visible) return page([]);
        return page(imported && isPrimary ? [task, seed, unsectioned] : [task]);
      }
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
      const call = (name, ...args) => as(() => Meteor.server.method_handlers[name].call(invocation, ...args));
      if (imported) {
        const snapshot = await fetchSource({ token: 'fixture' }, project.gid, request, ['description', 'dates', 'subtasks']);
        boardId = await call('importBoard', snapshot, { apiImportProject: project.gid, apiImportUrl: url }, 'asana', undefined);
        const lists = await Lists.rawCollection().find({ boardId }).sort({ sort: 1 }).toArray();
        readyList = lists[0]._id;
        doneList = lists[1]._id;
        unsectionedList = lists.find(list => list.title === 'In Progress')._id;
        lane = lists[0].swimlaneId;
      } else {
        await Boards.rawCollection().insertOne({ _id: boardId, title: 'Section mappings', permission: 'private', archived: false,
          members: [{ userId: actor, isAdmin: true, isActive: true }] });
        await Swimlanes.rawCollection().insertOne({ _id: lane, boardId, title: 'Work', archived: false, sort: 0 });
      }
      listIds.push(readyList, doneList, unsectionedList);
      for (const [listId, sourceProject, section] of [
        [readyList, project, ready], [doneList, project, done], [unsectionedList, project, { gid: '~' }], [otherList, otherProject, otherSection],
      ]) {
        if (!imported || listId === otherList) await Lists.rawCollection().insertOne({ _id: listId, boardId, swimlaneId: lane, title: listId, archived: false, sort: 0 });
        const projectKey = sourceProject.gid + '/' + section.gid;
        if (imported && listId !== otherList) assert.equal((await call('listSyncImportSource', listId)).projectKey, projectKey);
        await call('setListSyncSource', listId, { type: 'asana', url, projectKey, token: 'fixture', fields });
      }
      if (!imported) assert.equal((await run(readyList)).created, 2);
      assert.equal((await run(otherList)).created, 2);
      const otherCard = await Cards.rawCollection().findOne({ boardId, listId: otherList, syncExternalId: task.gid });
      const originals = await rows();
      const original = originals.find(row => row.syncExternalId === task.gid);
      const originalChild = originals.find(row => row.syncExternalId === child.gid);
      assert.equal(originalChild.parentId, original._id);
      await Cards.rawCollection().updateOne({ _id: originalChild._id }, { $set: { description: 'Local note' } });

      assert.ok(original.startAt && original.dueAt);
      task.start_on = task.start_at = task.due_on = task.due_at = null;
      task.name = 'Published notes';
      child.name = 'Published notices';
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
      const updated = await card(original._id);
      assert.equal(updated.title, task.name);
      assert.ok(!updated.startAt && !updated.dueAt);
      assert.equal((await card(originalChild._id)).title, child.name);
      assert.deepEqual(await card(otherCard._id), otherCard);
      assert.equal((await run(doneList)).moved, undefined);

      task.memberships[0] = membership(project, ready);
      const returned = await run(readyList, { scheduled: true });
      assert.equal(returned.moved, 2, JSON.stringify(returned));
      assert.ok((await rows()).every(row => row.listId === readyList));
      assert.equal((await card(originalChild._id)).parentId, original._id);
      task.memberships[0].section = null;
      await run(readyList);
      assert.equal((await run(unsectionedList)).moved, 2);
      assert.equal((await card(original._id)).listId, unsectionedList);
      assert.equal((await card(originalChild._id)).listId, unsectionedList);
      assert.equal((await card(originalChild._id)).description, 'Local note');
      assert.equal((await card(originalChild._id)).parentId, original._id);
      task.memberships[0] = membership(project, done);
      await run(unsectionedList);
      assert.equal((await run(doneList)).moved, 2);
      assert.deepEqual(await card(otherCard._id), otherCard);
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
