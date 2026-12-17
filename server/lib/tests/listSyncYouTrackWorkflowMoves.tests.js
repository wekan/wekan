import assert from 'node:assert/strict';
import { DDP } from 'meteor/ddp';
import { Meteor } from 'meteor/meteor';
import { Random } from 'meteor/random';
import Boards from '/models/boards';
import Cards from '/models/cards';
import CardComments from '/models/cardComments';
import Lists from '/models/lists';
import Swimlanes from '/models/swimlanes';
import ListSyncCredentials from '/models/listSyncCredentials';
import ListSyncTargets from '/server/lib/listSyncTargets';
import { fetch as fetchYouTrack, fetchForSync } from '/models/lib/apiImport/youtrackapi';
import { syncOneList } from '/server/listSync';

describe('YouTrack mapped workflow List Sync', function () {
  this.timeout(60000);

  it('applies changes since API import to the original issue and comment on first Sync', async function () {
    if (!Meteor.isAppTest) this.skip();
    const actor = Random.id();
    const invocation = { userId: actor, isSimulation: false, connection: null, setUserId() {}, unblock() {} };
    const as = work => DDP._CurrentMethodInvocation.withValue(invocation, work);
    const call = (name, ...args) => as(() => Meteor.server.method_handlers[name].call(invocation, ...args));
    const project = { id: '0-6', name: 'Release project' };
    const credentials = { url: 'https://issues.example.test', token: 'fixture' };
    const issue = { id: '2-7', summary: 'Release', description: '', resolved: null, commentsCount: 1,
      tags: [{ name: 'Planning' }], customFields: [{ $type: 'StateIssueCustomField', name: 'Workflow',
        projectCustomField: { id: '92-1' }, value: { id: '4-1', name: 'Ready' } }] };
    const comment = { id: '4-3', text: 'Original comment', created: 1773000000000, deleted: false,
      visibility: { $type: 'UnlimitedVisibility' } };
    const request = async address => {
      const url = new URL(address);
      if (url.pathname === '/api/admin/projects/0-6') return project;
      if (Number(url.searchParams.get('$skip'))) return [];
      if (url.pathname === '/api/admin/projects/0-6/issues') return [structuredClone(issue)];
      assert.equal(url.pathname, '/api/issues/2-7/comments');
      return [structuredClone(comment)];
    };
    const fields = ['title', 'description', 'dueComplete', 'labels', 'comments'];
    const snapshot = await fetchYouTrack(credentials, project.id, request, fields);
    let boardId, listId;
    try {
      await Meteor.users.rawCollection().insertOne({ _id: actor, username: 'yt-' + actor, profile: {} });
      boardId = await call('importBoard', snapshot, {
        apiImportProject: project.id, apiImportUrl: credentials.url,
      }, 'youtrackapi', undefined);
      const original = await Cards.rawCollection().findOne({ boardId, syncExternalId: issue.id });
      listId = original.listId;
      assert.equal(original.labelIds.length, 1);
      const local = { _id: Random.id(), name: 'Local', color: 'green' };
      await Boards.rawCollection().updateOne({ _id: boardId }, { $push: { labels: local } });
      await Cards.rawCollection().updateOne({ _id: original._id }, { $push: { labelIds: local._id } });
      const readComment = () => CardComments.rawCollection().findOne({ cardId: original._id, syncCommentId: 'youtrack:4-3' });
      const first = await readComment();
      assert.equal(first.text, comment.text);
      const source = await call('listSyncImportSource', listId);
      assert.equal(source.projectKey, '0-6/92-1/4-1');
      await call('setListSyncSource', listId, { type: 'youtrackapi', ...credentials, projectKey: source.projectKey, fields });
      const fetchers = { youtrackapi: config => fetchForSync(credentials, config.projectKey, request, fields) };
      const run = () => as(async () => syncOneList(await Lists.findOneAsync(listId), { fetchers }));
      issue.summary = 'Approved release';
      issue.description = 'Release notes';
      issue.resolved = 1773000000000;
      issue.tags = [{ name: 'Approved' }];
      comment.text = 'Edited comment';
      const result = await run();
      assert.equal(result.created, 0, JSON.stringify(result));
      const read = () => Cards.rawCollection().findOne({ _id: original._id });
      const current = await read();
      assert.equal(current.title, issue.summary);
      assert.equal(current.description, issue.description);
      assert.equal(current.dueComplete, true);
      const board = await Boards.rawCollection().findOne({ _id: boardId });
      assert.deepEqual(board.labels.filter(label => current.labelIds.includes(label._id)).map(label => label.name).sort(), ['Approved', 'Local']);
      const updated = await readComment();
      assert.equal(updated._id, first._id);
      assert.equal(updated.text, comment.text);
      issue.resolved = null;
      await run();
      assert.equal((await read()).dueComplete, false);
      await Cards.rawCollection().updateOne({ _id: original._id }, { $set: { title: 'Local title' } });
      issue.summary = 'Concurrent rename';
      const conflict = await run();
      assert.ok(conflict.conflicts?.some(row => row.field === 'title'), JSON.stringify(conflict));
      assert.equal((await read()).title, 'Local title');
      assert.equal(await Cards.rawCollection().countDocuments({ boardId }), 1);
      assert.equal(await CardComments.rawCollection().countDocuments({ boardId }), 1);
    } finally {
      if (listId) {
        await ListSyncTargets.rawCollection().deleteMany({ listId });
        await ListSyncCredentials.rawCollection().deleteMany({ listId });
      }
      if (boardId) {
        await CardComments.rawCollection().deleteMany({ boardId });
        await Cards.rawCollection().deleteMany({ boardId });
        await Lists.rawCollection().deleteMany({ boardId });
        await Swimlanes.rawCollection().deleteMany({ boardId });
        await Boards.rawCollection().deleteOne({ _id: boardId });
      }
      await Meteor.users.rawCollection().deleteOne({ _id: actor });
    }
  });

  it('moves cards by field and state ID, preserving separate workflow fields and restricted issues', async function () {
    if (!Meteor.isAppTest) this.skip();
    const [actor, boardId, lane, readyList, doneList, noStateList, qaList] = Array.from({ length: 7 }, () => Random.id());
    const listIds = [readyList, doneList, noStateList, qaList];
    const invocation = { userId: actor, isSimulation: false, connection: null, setUserId() {}, unblock() {} };
    const as = work => DDP._CurrentMethodInvocation.withValue(invocation, work);
    const project = { id: '0-6', name: 'Release project' };
    const state = (fieldId, name, value) => ({ $type: 'StateIssueCustomField', name, value,
      projectCustomField: { id: fieldId } });
    const ready = { id: '4-1', name: 'Ready' };
    const done = { id: '4-2', name: 'Ready' };
    const workflow = state('92-1', 'Workflow', ready);
    const qa = state('92-2', 'QA', ready);
    const moving = { id: '2-7', summary: 'Release', description: 'Remote text', resolved: null,
      commentsCount: 1, customFields: [workflow, qa], tags: [{ name: 'Planning' }] };
    const sentinel = { id: '2-8', summary: 'Other issue', resolved: null, commentsCount: 0,
      customFields: [state('92-1', 'Workflow', done)] };
    const comment = { id: '4-3', text: 'Original comment', created: 1773000000000, deleted: false,
      visibility: { $type: 'UnlimitedVisibility' } };
    const request = async (target, options) => {
      const url = new URL(target);
      assert.equal(options.method, 'GET');
      const skip = Number(url.searchParams.get('$skip'));
      if (url.pathname === '/api/admin/projects/0-6') return project;
      if (url.pathname === '/api/admin/projects/0-6/issues') {
        const issues = options.headers.Authorization === 'Bearer limited' ? [sentinel] : [moving, sentinel];
        return structuredClone(issues.slice(skip, skip + 1));
      }
      assert.equal(url.pathname, '/api/issues/2-7/comments');
      return skip ? [] : [structuredClone(comment)];
    };
    const fetchers = { youtrackapi: (source, credential) =>
      fetchForSync({ ...credential, url: source.url }, source.projectKey, request, source.fields) };
    const run = (listId, options = {}) => as(async () =>
      syncOneList(await Lists.findOneAsync(listId), { fetchers, assertConflictAccess: async () => null, ...options }));
    const rows = () => Cards.rawCollection().find({ boardId, syncExternalId: moving.id }).toArray();
    const save = (listId, key, token = 'full') => as(() =>
      Meteor.server.method_handlers.setListSyncSource.call(invocation, listId, {
        type: 'youtrackapi', url: 'https://issues.example.test', projectKey: project.id + '/' + key, token,
        fields: ['title', 'description', 'dueComplete', 'labels', 'comments'],
      }));
    try {
      await Meteor.users.rawCollection().insertOne({ _id: actor, username: 'youtrack-' + actor, profile: {} });
      await Boards.rawCollection().insertOne({ _id: boardId, title: 'Workflow mappings', permission: 'private', archived: false,
        members: [{ userId: actor, isAdmin: true, isActive: true }] });
      await Swimlanes.rawCollection().insertOne({ _id: lane, boardId, title: 'Work', archived: false, sort: 0 });
      for (const [listId, key] of [[readyList, '92-1/4-1'], [doneList, '92-1/4-2'], [noStateList, '92-1/~'], [qaList, '92-2/4-1']]) {
        await Lists.rawCollection().insertOne({ _id: listId, boardId, swimlaneId: lane, title: key, archived: false, sort: 0 });
        await save(listId, key);
      }
      assert.equal((await run(readyList)).created, 1);
      const [original] = await rows();
      assert.equal(original.listId, readyList);
      assert.equal((await run(qaList)).created, 1);
      const qaCard = (await rows()).find(card => card.listId === qaList);
      assert.ok(qaCard);
      assert.equal((await rows()).length, 2);
      const readCard = () => Cards.rawCollection().findOne({ _id: original._id });
      const readComment = cardId => CardComments.rawCollection().findOne({ cardId, syncCommentId: 'youtrack:4-3' });
      const originalComment = await readComment(original._id);
      assert.ok(originalComment);
      await Cards.rawCollection().updateOne({ _id: original._id }, { $set: { description: 'Local note' } });

      workflow.value = done;
      moving.summary = 'Release approved';
      moving.resolved = 1773000000000;
      moving.tags = [{ name: 'Approved' }];
      comment.text = 'Edited comment';
      await save(doneList, '92-1/4-2', 'limited');
      assert.equal((await run(doneList)).created, 1); // The limited token can still read the other issue.
      assert.equal((await readCard()).listId, readyList);
      assert.equal((await readCard()).archived, false);

      await save(doneList, '92-1/4-2');
      const preview = await run(doneList, { dryRun: true });
      assert.equal(preview.preview.created, 0);
      assert.ok(preview.preview.items.some(row => row.externalId === moving.id && row.fields.includes('list')));
      assert.equal((await readCard()).listId, readyList);
      const moved = await run(doneList);
      assert.equal(moved.moved, 1, JSON.stringify(moved));
      assert.equal(moved.created, 0);
      const checked = await readCard();
      assert.equal(checked.listId, doneList);
      assert.equal(checked.dueComplete, true);
      assert.equal(checked.description, 'Local note');
      assert.equal(checked.title, 'Release approved');
      const edited = await readComment(original._id);
      assert.equal(edited._id, originalComment._id);
      assert.equal(edited.text, 'Edited comment');
      const board = await Boards.rawCollection().findOne({ _id: boardId });
      assert.deepEqual(board.labels.filter(label => checked.labelIds.includes(label._id)).map(label => label.name), ['Approved']);
      assert.equal((await readComment(qaCard._id)).text, 'Original comment');

      delete workflow.value;
      assert.equal((await run(noStateList)).created, 0);
      assert.equal((await readCard()).listId, doneList);
      workflow.value = null;
      assert.equal((await run(noStateList)).moved, 1);
      assert.equal((await readCard()).listId, noStateList);

      workflow.value = ready;
      moving.resolved = null;
      const reopened = await run(readyList, { scheduled: true });
      assert.equal(reopened.moved, 1, JSON.stringify(reopened));
      assert.equal((await readCard()).dueComplete, false);
      assert.equal((await readCard()).listId, readyList);
      assert.deepEqual((await rows()).map(card => card._id).sort(), [original._id, qaCard._id].sort());
      assert.equal((await Cards.rawCollection().findOne({ _id: qaCard._id })).listId, qaList);
    } finally {
      await CardComments.rawCollection().deleteMany({ boardId });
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
