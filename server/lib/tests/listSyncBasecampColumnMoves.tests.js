import { withImportedFiles } from './withImportedFiles';
import assert from 'node:assert/strict';
import { DDP } from 'meteor/ddp';
import { Meteor } from 'meteor/meteor';
import { Random } from 'meteor/random';
import Boards from '/models/boards';
import Cards from '/models/cards';
import Attachments from '/models/attachments';
import Checklists from '/models/checklists';
import ChecklistItems from '/models/checklistItems';
import Lists from '/models/lists';
import Swimlanes from '/models/swimlanes';
import ListSyncCredentials from '/models/listSyncCredentials';
import ListSyncTargets from '/server/lib/listSyncTargets';
import { fetch as fetchSource, fetchForSync } from '/models/lib/apiImport/basecamp';
import { syncOneList } from '/server/listSync';

describe('Basecamp mapped column List Sync', function () {
  this.timeout(60000);

  it('moves a card without duplicating its checklist or copied file', async function () {
    if (!Meteor.isAppTest) this.skip();
    await checkMove(false);
  });

  it('keeps imported steps and copied files when a renamed card moves before first Sync', async function () {
    if (!Meteor.isAppTest) this.skip();
    await checkMove(true);
  });

  async function checkMove(imported) {
    const actor = Random.id();
    let boardId = Random.id();
    const listIds = [];
    const fields = ['title', 'dueDate', 'dueComplete', 'checklists', 'attachments'];
    const invocation = { userId: actor, isSimulation: false, connection: null, setUserId() {}, unblock() {} };
    const as = work => DDP._CurrentMethodInvocation.withValue(invocation, work);
    const project = { id: 77, name: 'Release project', dock: [{ id: 300, name: 'kanban_board', enabled: true }] };
    const ready = { id: 31, title: 'Review', type: 'Kanban::Column' };
    const done = { id: 32, title: 'Review', type: 'Kanban::DoneColumn' };
    const step = { id: 9, title: 'Remote step title', completed: false };
    const task = { id: 501, title: 'Release notes', parent: { id: ready.id }, bucket: { id: project.id },
      completed: false, due_on: '2027-01-02', steps: [step], comments_count: 0 };
    const url = 'https://3.basecampapi.com/999999999';
    task.comments_url = url + '/recordings/501/comments.json';
    const file = { id: 55, filename: 'Main.txt', byte_size: 12,
      download_url: 'https://storage.3.basecamp.com/999999999/blobs/opaque-55/download/Main.txt' };
    let visible = true;
    const request = async (address, options) => {
      const parsed = new URL(address);
      assert.equal(parsed.origin, 'https://3.basecampapi.com');
      assert.equal(options.headers.Authorization, 'Bearer fixture');
      const path = parsed.pathname.replace('/999999999/', '');
      if (path === 'projects/77.json') return project;
      if (path === 'card_tables/300.json') return { id: 300, title: 'Design', lists: [ready, done] };
      const match = /^card_tables[/]lists[/](31|32)[/]cards[.]json$/.exec(path);
      assert.ok(match, path);
      return visible && Number(match[1]) === task.parent.id && parsed.searchParams.get('page') === '1' ? [task] : [];
    };
    const { apiSyncCredentials } = require('/models/lib/apiSyncSources');
    const fetchers = { basecamp: (source, credential) =>
      fetchForSync(apiSyncCredentials(source.type, source, credential), source.projectKey, request, source.fields) };
    const run = (listId, options = {}) => as(async () => syncOneList(await Lists.findOneAsync(listId), {
      fetchers, assertConflictAccess: async () => null, ...options,
    }));
    const rows = () => Cards.rawCollection().find({ boardId, syncExternalId: String(task.id) }).toArray();
    const card = id => Cards.rawCollection().findOne({ _id: id });
    try {
      await Meteor.users.rawCollection().insertOne({ _id: actor, username: 'basecamp-' + actor, profile: {} });
      const call = (name, ...args) => as(() => Meteor.server.method_handlers[name].call(invocation, ...args));
      if (imported) {
        const attachmentAuth = { account: '999999999', token: 'fixture' };
        task.content_attachments = [file, file];
        const snapshot = await fetchSource(attachmentAuth, String(project.id), request, fields);
        boardId = await withImportedFiles(() =>
          call('importBoard', snapshot, { apiImportProject: String(project.id), attachmentAuth }, 'basecamp', undefined));
        const lists = await Lists.rawCollection().find({ boardId }).sort({ sort: 1 }).toArray();
        listIds.push(...lists.map(list => list._id));
      } else {
        const lane = Random.id();
        await Boards.rawCollection().insertOne({ _id: boardId, title: 'Column mappings', permission: 'private', archived: false,
          members: [{ userId: actor, isAdmin: true, isActive: true }] });
        await Swimlanes.rawCollection().insertOne({ _id: lane, boardId, title: 'Work', archived: false, sort: 0 });
        listIds.push(Random.id(), Random.id());
        for (const listId of listIds) {
          await Lists.rawCollection().insertOne({ _id: listId, boardId, swimlaneId: lane, title: listId, archived: false, sort: 0 });
        }
      }
      const [readyList, doneList] = listIds;
      for (const [listId, state] of [[readyList, ready.id], [doneList, done.id]]) {
        const projectKey = String(project.id) + '/' + state;
        if (imported) assert.equal((await call('listSyncImportSource', listId)).projectKey, projectKey);
        await call('setListSyncSource', listId, { type: 'basecamp', url, projectKey, token: 'fixture', fields });
      }
      if (!imported) assert.equal((await run(readyList)).created, 1);
      const [original] = await rows();
      const entrySelector = { cardId: original._id, boardId };
      const [originalEntry] = await ChecklistItems.rawCollection().find(entrySelector).toArray();
      assert.equal(originalEntry.title, step.title);
      await ChecklistItems.rawCollection().updateOne({ _id: originalEntry._id }, { $set: { title: 'Local checklist edit' } });
      await Cards.rawCollection().updateOne({ _id: original._id }, { $set: { description: 'Local note' } });

      if (!imported) await Attachments.collection.rawCollection().insertOne({ _id: Random.id(), meta: {
        ...entrySelector, syncUrl: 'basecamp:55', basecampSyncSourceKey: original.syncSourceKey,
        basecampSyncRevision: JSON.stringify([file.filename, file.byte_size, new URL(file.download_url).pathname]),
      } });
      const files = () => Attachments.collection.rawCollection().find({ 'meta.cardId': original._id }).toArray();
      const copies = await files();
      assert.equal(copies.length, 1);
      assert.equal(copies[0].meta.syncUrl, 'basecamp:55');
      assert.equal(copies[0].meta.basecampSyncSourceKey, original.syncSourceKey);
      task.content_attachments = [file];
      assert.ok(original.dueAt);
      assert.equal(original.dueComplete, false);
      task.title = 'Published release notes';
      task.due_on = null;
      done.title = 'Published';
      task.parent.id = done.id;
      task.completed = true;
      step.completed = true;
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
      assert.equal(moved.details.files, 0);
      assert.equal(moved.details.failedFiles, 0);
      assert.equal((await rows()).length, 1);
      const current = await card(original._id);
      assert.equal(current.listId, doneList);
      assert.equal(current.syncSourceKey, JSON.stringify(['basecamp', url, project.id + '/' + done.id]));
      assert.equal(current.description, 'Local note');
      assert.equal(current.title, task.title);
      assert.ok(!current.dueAt);
      assert.equal(current.dueComplete, true);
      const [updatedEntry] = await ChecklistItems.rawCollection().find(entrySelector).toArray();
      assert.equal(await ChecklistItems.rawCollection().countDocuments(entrySelector), 1);
      assert.equal(await Checklists.rawCollection().countDocuments(entrySelector), 1);
      assert.equal(updatedEntry._id, originalEntry._id);
      assert.equal(updatedEntry.title, 'Local checklist edit');
      assert.equal(updatedEntry.isFinished, true);
      const verified = await run(doneList, { dryRun: true });
      assert.ok(verified.preview.items.every(row => !row.fields.includes('attachments')));
      assert.equal((await run(doneList)).moved, undefined);
      assert.deepEqual((await files()).map(copy => copy._id), [copies[0]._id]);

      visible = false;
      assert.equal((await run(doneList)).archived, 0);
      assert.equal((await card(original._id)).listId, doneList);
    } finally {
      await ListSyncTargets.rawCollection().deleteMany({ listId: { $in: listIds } });
      await ListSyncCredentials.rawCollection().deleteMany({ listId: { $in: listIds } });
      await Attachments.collection.rawCollection().deleteMany({ 'meta.boardId': boardId });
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
