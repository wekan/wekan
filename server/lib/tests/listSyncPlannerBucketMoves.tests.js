import assert from 'node:assert/strict';
import { DDP } from 'meteor/ddp';
import { Meteor } from 'meteor/meteor';
import { Random } from 'meteor/random';
import Boards from '/models/boards';
import Cards from '/models/cards';
import Checklists from '/models/checklists';
import ChecklistItems from '/models/checklistItems';
import Lists from '/models/lists';
import Swimlanes from '/models/swimlanes';
import ListSyncCredentials from '/models/listSyncCredentials';
import ListSyncTargets from '/server/lib/listSyncTargets';
import { fetch as fetchPlanner, fetchForSync } from '/models/lib/apiImport/plannerapi';
import { syncOneList } from '/server/listSync';

describe('Planner mapped bucket List Sync', function () {
  this.timeout(60000);

  it('keeps checklist identity through a bucket move and writes back through the destination', async function () {
    if (!Meteor.isAppTest) this.skip();
    await checkMove(false);
  });

  it('updates a task moved between same-name buckets before first Sync after import', async function () {
    if (!Meteor.isAppTest) this.skip();
    await checkMove(true);
  });

  it('keeps the imported card when a task without a bucket is assigned before first Sync', async function () {
    if (!Meteor.isAppTest) this.skip();
    await checkMove(true, 'fromNull');
  });

  it('moves a task into the null bucket mapping and writes back through it', async function () {
    if (!Meteor.isAppTest) this.skip();
    await checkMove(false, 'toNull');
  });

  async function checkMove(imported, direction) {
    const actor = Random.id();
    let boardId = Random.id();
    const listIds = [];
    const fields = ['title', 'dueComplete', 'checklists', 'dueDate', 'labels'];
    const invocation = { userId: actor, isSimulation: false, connection: null, setUserId() {}, unblock() {} };
    const as = work => DDP._CurrentMethodInvocation.withValue(invocation, work);
    const plan = { id: 'release-plan', title: 'Release project' };
    const ready = { id: 'ready', name: 'Review', planId: plan.id };
    const done = { id: 'done', name: 'Review', planId: plan.id };
    const origin = direction === 'fromNull' ? null : ready.id;
    const destination = direction === 'toNull' ? null : done.id;
    const task = { id: 'release-task', title: 'Release notes', bucketId: origin, planId: plan.id,
      dueDateTime: '2027-01-03T11:00:00Z', appliedCategories: { category1: true },
      percentComplete: 0, checklistItemCount: 1, hasDescription: false, '@odata.etag': 'W/"v1"' };
    const entry = { title: 'Remote checklist title', isChecked: false, orderHint: '!' };
    let visible = true;
    let detailsVisible = true;
    const writes = [];
    const url = 'https://graph.microsoft.com';
    const request = async (address, options) => {
      const parsed = new URL(address);
      assert.equal(parsed.origin, url);
      assert.equal(options.headers.Authorization, 'Bearer fixture');
      const path = parsed.pathname.replace('/v1.0/planner/', '');
      if (path === 'plans/' + plan.id) return plan;
      if (path === 'plans/' + plan.id + '/details') return { id: plan.id, categoryDescriptions: { category1: 'Planning' } };
      if (path === 'plans/' + plan.id + '/buckets') {
        if (origin === null) return { value: [done] };
        return parsed.searchParams.has('$skiptoken') ? { value: [done] }
          : { value: [ready], '@odata.nextLink': address + '?$skiptoken=next' };
      }
      if (path === 'plans/' + plan.id + '/tasks') return { value: visible ? [task] : [] };
      if (path === 'tasks/' + task.id + '/details') {
        if (!detailsVisible) throw Object.assign(new Error('Forbidden'), { status: 403 });
        return { id: task.id, checklist: { item: entry } };
      }
      assert.equal(path, 'tasks/' + task.id);
      if (options.method === 'PATCH') {
        assert.equal(options.headers['If-Match'], task['@odata.etag']);
        writes.push({ bucketId: task.bucketId, ...options.body });
        Object.assign(task, options.body);
        task['@odata.etag'] = 'W/"v3"';
      } else {
        assert.equal(options.method, 'GET');
      }
      return { ...task };
    };
    const fetchers = { plannerapi: (source, credential) => fetchForSync(credential, source.projectKey, request, source.fields) };
    const run = (listId, options = {}) => as(async () => syncOneList(await Lists.findOneAsync(listId), {
      fetchers, writeBackIo: { request }, assertConflictAccess: async () => null, ...options,
    }));
    const rows = () => Cards.rawCollection().find({ boardId, syncExternalId: task.id }).toArray();
    const card = id => Cards.rawCollection().findOne({ _id: id });
    try {
      await Meteor.users.rawCollection().insertOne({ _id: actor, username: 'plannerapi-' + actor, profile: {} });
      const call = (name, ...args) => as(() => Meteor.server.method_handlers[name].call(invocation, ...args));
      if (imported) {
        const snapshot = await fetchPlanner({ url, token: 'fixture' }, String(plan.id), request, fields);
        boardId = await call('importBoard', snapshot, { apiImportProject: String(plan.id), apiImportUrl: url }, 'plannerapi', undefined);
        const lists = await Lists.rawCollection().find({ boardId }).sort({ sort: 1 }).toArray();
        listIds.push(...lists.map(list => list._id));
      } else {
        const lane = Random.id();
        await Boards.rawCollection().insertOne({ _id: boardId, title: 'Bucket mappings', permission: 'private', archived: false,
          members: [{ userId: actor, isAdmin: true, isActive: true }] });
        await Swimlanes.rawCollection().insertOne({ _id: lane, boardId, title: 'Work', archived: false, sort: 0 });
        listIds.push(Random.id(), Random.id());
        for (const listId of listIds) {
          await Lists.rawCollection().insertOne({ _id: listId, boardId, swimlaneId: lane, title: listId, archived: false, sort: 0 });
        }
      }
      const [readyList, doneList] = origin === null ? [...listIds].reverse() : listIds;
      for (const [listId, state] of [[readyList, origin ?? '~'], [doneList, destination ?? '~']]) {
        const projectKey = plan.id + '/' + state;
        if (imported) assert.equal((await call('listSyncImportSource', listId)).projectKey, projectKey);
        await call('setListSyncSource', listId, {
          type: 'plannerapi', url, projectKey, token: 'fixture',
          fields, writeBack: true,
        });
      }
      if (!imported) {
        const initial = await run(readyList);
        assert.equal(initial.created, 1, JSON.stringify(initial));
      }
      const [original] = await rows();
      const entrySelector = { cardId: original._id, boardId };
      const [originalEntry] = await ChecklistItems.rawCollection().find(entrySelector).toArray();
      assert.equal(originalEntry.title, entry.title);
      await ChecklistItems.rawCollection().updateOne({ _id: originalEntry._id }, { $set: { title: 'Local checklist edit' } });
      await Cards.rawCollection().updateOne({ _id: original._id }, { $set: { description: 'Local note' } });

      assert.equal(original.labelIds.length, 1);
      assert.equal(original.dueAt.toISOString(), '2027-01-03T11:00:00.000Z');
      task.title = 'Published notes';
      task.dueDateTime = null;
      task.appliedCategories = {};
      done.name = 'Published';
      task.bucketId = destination;
      task.percentComplete = 100;
      task['@odata.etag'] = 'W/"v2"';
      entry.isChecked = true;
      assert.equal((await run(readyList)).archived, 0);
      visible = false;
      assert.equal((await run(doneList)).created, 0);
      assert.equal((await card(original._id)).listId, readyList);

      visible = true;
      const preview = await run(doneList, { dryRun: true });
      assert.equal(preview.preview.created, 0);
      assert.ok(preview.preview.items.some(row => row.fields.includes('list')));
      const moved = await run(doneList);
      assert.equal(moved.moved, 1, JSON.stringify(moved));
      assert.equal(moved.created, 0);
      assert.equal((await rows()).length, 1);
      const current = await card(original._id);
      assert.equal(current.listId, doneList);
      assert.equal(current.syncSourceKey, JSON.stringify(['plannerapi', url, plan.id + '/' + (destination ?? '~')]));
      assert.equal(current.description, 'Local note');
      assert.equal(current.title, task.title);
      assert.equal(current.dueComplete, true);
      assert.ok(!current.dueAt);
      assert.deepEqual(current.labelIds, []);
      const [updatedEntry] = await ChecklistItems.rawCollection().find(entrySelector).toArray();
      assert.equal(await ChecklistItems.rawCollection().countDocuments(entrySelector), 1);
      assert.equal(await Checklists.rawCollection().countDocuments(entrySelector), 1);
      assert.equal(updatedEntry._id, originalEntry._id);
      assert.equal(updatedEntry.title, 'Local checklist edit');
      assert.equal(updatedEntry.isFinished, true);
      assert.deepEqual(writes, []);

      detailsVisible = false;
      const restricted = await run(doneList);
      assert.equal(restricted.error, undefined, JSON.stringify(restricted));
      const retained = await ChecklistItems.rawCollection().findOne({ _id: originalEntry._id });
      assert.equal(retained.title, 'Local checklist edit');
      assert.equal(retained.isFinished, true);
      detailsVisible = true;

      await Cards.rawCollection().updateOne({ _id: original._id }, { $set: { title: 'Local title' } });
      await run(readyList);
      assert.deepEqual(writes, []);
      const written = await run(doneList);
      assert.equal(written.error, undefined, JSON.stringify(written));
      assert.deepEqual(writes, [{ bucketId: destination, title: 'Local title' }]);
      assert.equal((await run(doneList)).moved, undefined);
    } finally {
      await ListSyncTargets.rawCollection().deleteMany({ listId: { $in: listIds } });
      await ListSyncCredentials.rawCollection().deleteMany({ listId: { $in: listIds } });
      await ChecklistItems.rawCollection().deleteMany({ boardId });
      await Checklists.rawCollection().deleteMany({ boardId });
      await Cards.rawCollection().deleteMany({ boardId });
      await Lists.rawCollection().deleteMany({ boardId });
      await Swimlanes.rawCollection().deleteMany({ boardId });
      await Boards.rawCollection().deleteOne({ _id: boardId });
      await Meteor.users.rawCollection().deleteOne({ _id: actor });
    }
  }
});
