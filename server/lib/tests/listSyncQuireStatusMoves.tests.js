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
import { fetchForSync } from '/models/lib/apiImport/quireapi';
import { syncOneList } from '/server/listSync';

describe('Quire mapped status List Sync', function () {
  this.timeout(60000);

  it('moves a subtask between completed statuses and keeps its dependency and discussion', async function () {
    if (!Meteor.isAppTest) this.skip();
    const [actor, boardId, lane, firstList, secondList, openList] = Array.from({ length: 6 }, () => Random.id());
    const listIds = [firstList, secondList, openList];
    const invocation = { userId: actor, isSimulation: false, connection: null, setUserId() {}, unblock() {} };
    const as = work => DDP._CurrentMethodInvocation.withValue(invocation, work);
    const project = { oid: 'release.project', id: 'release-notes', name: 'Release project', rootCount: 1 };
    const first = { value: 100, name: 'Completed' };
    const second = { value: 101, name: 'Canceled' };
    const open = { value: 0, name: 'Open' };
    const parent = { id: 8, oid: 'parent', name: 'Release', status: first, childCount: 1 };
    const task = { id: 12, oid: 'task', name: 'Release notes', status: first, childCount: 0,
      predecessorRefs: [{ oid: parent.oid }], successorRefs: [] };
    const comment = { oid: 'comment1', description: 'Source note', owner: { oid: task.oid } };
    let visible = true;
    const url = 'https://quire.io';
    const request = async (address, options) => {
      const parsed = new URL(address);
      assert.equal(parsed.origin, url);
      assert.equal(options.headers.Authorization, 'Bearer fixture');
      if (parsed.pathname === '/api/project/' + project.oid) return project;
      if (parsed.pathname === '/api/status/list/' + project.oid) return [first, second, open];
      if (parsed.pathname === '/api/task/list/id/release-notes') return [parent];
      if (parsed.pathname === '/api/task/list/id/release-notes/8') return visible ? [task] : [];
      if (parsed.pathname === '/api/comment/list/id/release-notes/8') return [];
      assert.equal(parsed.pathname, '/api/comment/list/id/release-notes/12');
      return [comment];
    };
    const fetchers = { quireapi: (source, credential) => fetchForSync(credential, source.projectKey, request, source.fields) };
    const run = (listId, options = {}) => as(async () => syncOneList(await Lists.findOneAsync(listId), {
      fetchers, assertConflictAccess: async () => null, ...options,
    }));
    const rows = () => Cards.rawCollection().find({ boardId, syncExternalId: task.oid }).toArray();
    const card = id => Cards.rawCollection().findOne({ _id: id });
    try {
      await Meteor.users.rawCollection().insertOne({ _id: actor, username: 'quire-' + actor, profile: {} });
      await Boards.rawCollection().insertOne({ _id: boardId, title: 'State mappings', permission: 'private', archived: false,
        members: [{ userId: actor, isAdmin: true, isActive: true }] });
      await Swimlanes.rawCollection().insertOne({ _id: lane, boardId, title: 'Work', archived: false, sort: 0 });
      for (const [listId, status] of [[firstList, first], [secondList, second], [openList, open]]) {
        await Lists.rawCollection().insertOne({ _id: listId, boardId, swimlaneId: lane, title: listId, archived: false, sort: 0 });
        const projectKey = project.oid + '/' + status.value;
        await as(() => Meteor.server.method_handlers.setListSyncSource.call(invocation, listId, {
          type: 'quireapi', url, projectKey, token: 'fixture', fields: ['title', 'dueComplete', 'subtasks', 'dependencies', 'comments'],
        }));
      }
      const initial = await run(firstList);
      assert.equal(initial.created, 2, JSON.stringify(initial));
      const [original] = await rows();
      assert.equal(original.dueComplete, true);
      assert.ok(original.syncParentId);
      assert.deepEqual(original.cardDependencies.map(edge => edge.cardId), [original.syncParentId]);
      const recordedComment = await CardComments.rawCollection().findOne({ cardId: original._id, syncCommentId: 'quire:comment1' });
      assert.ok(recordedComment);
      await Cards.rawCollection().updateOne({ _id: original._id }, { $set: { description: 'Local note' } });

      second.name = 'Archived';
      task.status = second;
      assert.equal((await run(firstList)).archived, 0);
      visible = false;
      assert.equal((await run(secondList)).created, 0);
      assert.equal((await card(original._id)).listId, firstList);

      visible = true;
      comment.description = 'Updated source note';
      const preview = await run(secondList, { dryRun: true });
      assert.equal(preview.preview.created, 0);
      assert.ok(preview.preview.items.some(row => row.fields.includes('list')));
      const moved = await run(secondList);
      assert.equal(moved.moved, 1, JSON.stringify(moved));
      assert.equal(moved.created, 0);
      assert.equal((await rows()).length, 1);
      const current = await card(original._id);
      assert.equal(current.listId, secondList);
      assert.equal(current.syncSourceKey, JSON.stringify(['quireapi', url, project.oid + '/101']));
      assert.equal(current.description, 'Local note');
      assert.equal(current.dueComplete, true);
      assert.equal(current.parentId, original.syncParentId);
      assert.deepEqual(current.cardDependencies, original.cardDependencies);
      assert.equal((await CardComments.rawCollection().findOne({ _id: recordedComment._id })).text, comment.description);
      assert.equal((await run(secondList)).moved, undefined);

      task.status = open;
      const reopened = await run(openList, { scheduled: true });
      assert.equal(reopened.moved, 1, JSON.stringify(reopened));
      assert.equal((await card(original._id)).listId, openList);
      assert.equal((await card(original._id)).dueComplete, false);
      assert.deepEqual((await card(original._id)).cardDependencies, original.cardDependencies);
    } finally {
      await ListSyncTargets.rawCollection().deleteMany({ listId: { $in: listIds } });
      await ListSyncCredentials.rawCollection().deleteMany({ listId: { $in: listIds } });
      await CardComments.rawCollection().deleteMany({ boardId });
      await Cards.rawCollection().deleteMany({ boardId });
      await Lists.rawCollection().deleteMany({ boardId });
      await Swimlanes.rawCollection().deleteMany({ boardId });
      await Boards.rawCollection().deleteOne({ _id: boardId });
      await Meteor.users.rawCollection().deleteOne({ _id: actor });
    }
  });
});
