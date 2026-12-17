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
import { fetch as fetchSource, fetchForSync } from '/models/lib/apiImport/fizzyapi';
import { syncOneList } from '/server/listSync';

describe('Fizzy mapped column List Sync', function () {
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
    const fields = ['title', 'labels', 'dueComplete', 'checklists', 'attachments'];
    const invocation = { userId: actor, isSimulation: false, connection: null, setUserId() {}, unblock() {} };
    const as = work => DDP._CurrentMethodInvocation.withValue(invocation, work);
    const board = { id: 'releaseboard', name: 'Release project' };
    const ready = { id: 'ready', name: 'Review' };
    const done = { id: 'done', name: 'Review' };
    const task = { id: 'releasetask', title: 'Release notes', column: ready, board, number: 12, closed: false, tags: ['Release'] };
    const step = { id: 'step1', content: 'Remote step title', completed: false };
    const path = '/42/rails/active_storage/blobs/redirect/SignedBlob/one.txt';
    const url = 'https://fizzy.example.test/42';
    let visible = true;
    const request = async (address, options) => {
      const parsed = new URL(address);
      assert.equal(parsed.origin, 'https://fizzy.example.test');
      assert.equal(options.headers.Authorization, 'Bearer fixture');
      if (parsed.pathname === '/42/boards/releaseboard') return board;
      if (parsed.pathname === '/42/boards/releaseboard/columns') return { data: [ready, done] };
      if (parsed.pathname === '/42/cards/12') return { ...task, steps: [step] };
      if (parsed.pathname === '/42/cards/12/comments') return { data: [] };
      assert.equal(parsed.pathname, '/42/cards');
      const state = parsed.searchParams.get('indexed_by');
      return { data: visible && state === (task.closed ? 'closed' : 'all') ? [task] : [] };
    };
    const fetchers = { fizzyapi: (source, credential) =>
      fetchForSync({ ...credential, url: source.url }, source.projectKey, request, source.fields) };
    const run = (listId, options = {}) => as(async () => syncOneList(await Lists.findOneAsync(listId), {
      fetchers, assertConflictAccess: async () => null, ...options,
    }));
    const rows = () => Cards.rawCollection().find({ boardId, syncExternalId: task.id }).toArray();
    const card = id => Cards.rawCollection().findOne({ _id: id });
    try {
      await Meteor.users.rawCollection().insertOne({ _id: actor, username: 'fizzyapi-' + actor, profile: {} });
      const call = (name, ...args) => as(() => Meteor.server.method_handlers[name].call(invocation, ...args));
      if (imported) {
        const attachmentAuth = { url, token: 'fixture' };
        task.description_html = '<a class="attachment__link" href="' + path + '">Attachment</a>';
        const snapshot = await fetchSource(attachmentAuth, board.id, request, fields);
        boardId = await withImportedFiles(() =>
          call('importBoard', snapshot, { apiImportProject: board.id, attachmentAuth }, 'fizzyapi', undefined));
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
      const unassignedList = Random.id();
      listIds.push(unassignedList);
      const { swimlaneId } = await Lists.findOneAsync(readyList);
      await Lists.rawCollection().insertOne({ _id: unassignedList, boardId, swimlaneId,
        title: 'Unassigned', archived: false, sort: 2 });
      for (const [listId, state] of [[readyList, ready.id], [doneList, done.id], [unassignedList, '~']]) {
        const projectKey = board.id + '/' + state;
        if (imported && listId !== unassignedList) assert.equal((await call('listSyncImportSource', listId)).projectKey, projectKey);
        await call('setListSyncSource', listId, { type: 'fizzyapi', url, projectKey, token: 'fixture', fields });
      }
      if (!imported) assert.equal((await run(readyList)).created, 1);
      const [original] = await rows();
      const entrySelector = { cardId: original._id, boardId };
      const [originalEntry] = await ChecklistItems.rawCollection().find(entrySelector).toArray();
      assert.equal(originalEntry.title, step.content);
      await ChecklistItems.rawCollection().updateOne({ _id: originalEntry._id }, { $set: { title: 'Local checklist edit' } });
      await Cards.rawCollection().updateOne({ _id: original._id }, { $set: { description: 'Local note' } });

      const { planFizzyAttachments } = require('/server/lib/fizzySyncAttachments');
      const [transfer] = planFizzyAttachments({ attachments: [{ path }] }, [], original.syncSourceKey, url);
      if (!imported) await Attachments.collection.rawCollection().insertOne({ _id: Random.id(), meta: { ...entrySelector, syncUrl: transfer.syncUrl } });
      task.description_html = '<a class="attachment__link" href="' + path + '">Attachment</a>';
      const copied = await Attachments.collection.rawCollection().findOne({ 'meta.cardId': original._id });
      assert.equal(copied?.meta.syncUrl, transfer.syncUrl);
      assert.equal(original.labelIds.length, 1);
      task.title = 'Published notes';
      task.tags = [];
      done.name = 'Published';
      task.column = done;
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
      assert.equal(current.syncSourceKey, JSON.stringify(['fizzyapi', url, board.id + '/' + done.id]));
      assert.equal(current.description, 'Local note');
      assert.equal(current.title, task.title);
      assert.deepEqual(current.labelIds, []);
      assert.equal(current.dueComplete, false);
      const [updatedEntry] = await ChecklistItems.rawCollection().find(entrySelector).toArray();
      assert.equal(await ChecklistItems.rawCollection().countDocuments(entrySelector), 1);
      assert.equal(await Checklists.rawCollection().countDocuments(entrySelector), 1);
      assert.equal(updatedEntry._id, originalEntry._id);
      assert.equal(updatedEntry.title, 'Local checklist edit');
      assert.equal(updatedEntry.isFinished, true);
      const verified = await run(doneList, { dryRun: true });
      assert.ok(verified.preview.items.every(row => !row.fields.includes('attachments')));
      assert.equal((await run(doneList)).moved, undefined);

      const files = await Attachments.collection.rawCollection().find({ 'meta.cardId': original._id }).toArray();
      assert.deepEqual(files.map(file => file._id), [copied._id]);
      task.closed = true;
      delete task.column;
      assert.equal((await run(doneList)).archived, 0);
      assert.equal((await run(unassignedList)).moved, undefined);
      assert.equal((await card(original._id)).listId, doneList);
      task.column = null;
      assert.equal((await run(unassignedList)).moved, 1);
      const unassigned = await card(original._id);
      assert.equal(unassigned.listId, unassignedList);
      assert.equal(unassigned.dueComplete, true);
      assert.equal(unassigned.description, 'Local note');
      task.closed = false;
      task.column = ready;
      await run(unassignedList);
      assert.equal((await run(readyList)).moved, 1);
      assert.equal((await card(original._id)).listId, readyList);
      const [returnedStep] = await ChecklistItems.rawCollection().find(entrySelector).toArray();
      assert.equal(returnedStep._id, originalEntry._id);
      assert.equal(returnedStep.title, 'Local checklist edit');
      const returnedFiles = await Attachments.collection.rawCollection().find({ 'meta.cardId': original._id }).toArray();
      assert.deepEqual(returnedFiles.map(file => file._id), [copied._id]);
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
