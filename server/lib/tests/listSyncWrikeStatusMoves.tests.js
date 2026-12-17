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
import { fetch as fetchSource, fetchForSync } from '/models/lib/apiImport/wrikeapi';
import { syncOneList } from '/server/listSync';

describe('Wrike mapped status List Sync', function () {
  this.timeout(60000);

  it('moves a descendant task between workflow statuses and keeps its other folder independent', async function () {
    if (!Meteor.isAppTest) this.skip();
    await checkMove(false);
  });

  it('applies a rename and date clears when an imported descendant moves before first Sync', async function () {
    if (!Meteor.isAppTest) this.skip();
    await checkMove(true);
  });

  async function checkMove(imported) {
    let [actor, boardId, lane, readyList, doneList, otherList] = Array.from({ length: 6 }, () => Random.id());
    const listIds = [otherList];
    const invocation = { userId: actor, isSimulation: false, connection: null, setUserId() {}, unblock() {} };
    const as = work => DDP._CurrentMethodInvocation.withValue(invocation, work);
    const folder = { id: 'release:folder', title: 'Release project' };
    const otherFolder = { id: 'other.folder', title: 'Other project' };
    const active = 'AAAAAAAAAAAAAAAA';
    const completed = 'BBBBBBBBBBBBBBBB';
    const parent = { id: 'parent', title: 'Release', status: 'Active', customStatusId: active, superTaskIds: [] };
    const task = { id: 'task', title: 'Release notes', status: 'Active', customStatusId: active,
      parentIds: ['descendant', otherFolder.id], superTaskIds: [parent.id] };
    const seed = { id: 'seed', title: 'Done', status: 'Completed', customStatusId: completed };
    const fields = ['title', 'dueComplete', 'subtasks', 'startDate', 'dueDate'];
    task.dates = { type: 'Planned', start: '2026-01-02', due: '2026-01-05' };
    let visible = true;
    const url = 'https://wrike.example.test';
    const request = async (address, options) => {
      const parsed = new URL(address);
      assert.equal(parsed.origin, url);
      assert.equal(options.headers.Authorization, 'Bearer fixture');
      const path = decodeURIComponent(parsed.pathname);
      for (const candidate of [folder, otherFolder]) {
        const resource = '/api/v4/folders/' + candidate.id;
        if (path === resource) return { kind: 'folders', data: [candidate] };
        if (path !== resource + '/tasks') continue;
        assert.equal(parsed.searchParams.get('descendants'), 'true');
        assert.equal(parsed.searchParams.get('subTasks'), 'true');
        if (!parsed.searchParams.has('customStatuses')) return { kind: 'tasks', data: [task, parent, seed] };
        const [status] = JSON.parse(parsed.searchParams.get('customStatuses'));
        const candidates = candidate === folder && !visible ? [parent] : [task, parent];
        if (imported && candidate === folder) candidates.push(seed);
        return { kind: 'tasks', data: candidates.filter(row => row.customStatusId === status) };
      }
      assert.fail('Unexpected Wrike endpoint');
    };
    const fetchers = { wrikeapi: (source, credential) => fetchForSync({ ...credential, url: source.url }, source.projectKey, request, source.fields) };
    const run = (listId, options = {}) => as(async () => syncOneList(await Lists.findOneAsync(listId), {
      fetchers, assertConflictAccess: async () => null, ...options,
    }));
    const rows = () => Cards.rawCollection().find({ boardId, listId: { $ne: otherList }, syncExternalId: task.id }).toArray();
    const card = id => Cards.rawCollection().findOne({ _id: id });
    try {
      await Meteor.users.rawCollection().insertOne({ _id: actor, username: 'wrike-' + actor, profile: {} });
      const call = (name, ...args) => as(() => Meteor.server.method_handlers[name].call(invocation, ...args));
      if (imported) {
        const snapshot = await fetchSource({ url, token: 'fixture' }, folder.id, request, fields);
        boardId = await call('importBoard', snapshot, { apiImportProject: folder.id, apiImportUrl: url }, 'wrikeapi', undefined);
        const lists = await Lists.rawCollection().find({ boardId }).toArray();
        readyList = lists.find(list => list.title === 'Active')._id;
        doneList = lists.find(list => list.title === 'Completed')._id;
        lane = lists[0].swimlaneId;
      } else {
        await Boards.rawCollection().insertOne({ _id: boardId, title: 'Status mappings', permission: 'private', archived: false,
          members: [{ userId: actor, isAdmin: true, isActive: true }] });
        await Swimlanes.rawCollection().insertOne({ _id: lane, boardId, title: 'Work', archived: false, sort: 0 });
      }
      listIds.push(readyList, doneList);
      for (const [listId, sourceFolder, status] of [
        [readyList, folder, active], [doneList, folder, completed], [otherList, otherFolder, active],
      ]) {
        if (!imported || listId === otherList) await Lists.rawCollection().insertOne({ _id: listId, boardId, swimlaneId: lane, title: listId, archived: false, sort: 0 });
        const projectKey = sourceFolder.id + '/' + status;
        if (imported && listId !== otherList) assert.equal((await call('listSyncImportSource', listId)).projectKey, projectKey);
        await call('setListSyncSource', listId, {
          type: 'wrikeapi', url, projectKey, token: 'fixture', fields,
        });
      }
      if (!imported) assert.equal((await run(readyList)).created, 2);
      assert.equal((await run(otherList)).created, 2);
      const otherCard = await Cards.rawCollection().findOne({ boardId, listId: otherList, syncExternalId: task.id });
      const [original] = await rows();
      assert.ok(original.parentId);
      if (!imported) assert.equal(original.syncParentId, original.parentId);
      assert.ok(original.startAt && original.dueAt);
      assert.equal(original.dueComplete, false);
      await Cards.rawCollection().updateOne({ _id: original._id }, { $set: { description: 'Local note' } });

      task.title = 'Updated release notes';
      task.dates = { type: 'Backlog' };
      task.customStatusId = completed;
      task.status = 'Completed';
      assert.equal((await run(readyList)).archived, 0);
      visible = false;
      assert.equal((await run(doneList)).moved, undefined);
      assert.equal((await card(original._id)).listId, readyList);

      visible = true;
      const preview = await run(doneList, { dryRun: true });
      assert.equal(preview.preview.created, 0);
      assert.equal(preview.preview.items.filter(row => row.fields.includes('list')).length, 1);
      const moved = await run(doneList);
      assert.equal(moved.moved, 1, JSON.stringify(moved));
      assert.equal(moved.created, 0);
      assert.equal((await rows()).length, 1);
      const result = await card(original._id);
      assert.equal(result.listId, doneList);
      assert.equal(result.syncSourceKey, JSON.stringify(['wrikeapi', url, folder.id + '/' + completed]));
      assert.equal(result.parentId, original.parentId);
      assert.equal(result.title, task.title);
      assert.ok(!result.startAt && !result.dueAt);
      assert.equal(result.description, 'Local note');
      assert.equal(result.dueComplete, true);
      assert.equal((await card(otherCard._id)).listId, otherList);
      assert.equal((await run(doneList)).moved, undefined);

      task.customStatusId = active;
      task.status = 'Active';
      const returned = await run(readyList, { scheduled: true });
      assert.equal(returned.moved, 1, JSON.stringify(returned));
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
  }
});
