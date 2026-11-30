import assert from 'node:assert/strict';
import { Meteor } from 'meteor/meteor';
import { DDP } from 'meteor/ddp';
import { Random } from 'meteor/random';
import Boards from '/models/boards';
import Cards from '/models/cards';
import CardComments from '/models/cardComments';
import Lists from '/models/lists';
import Swimlanes from '/models/swimlanes';
import ListSyncCredentials from '/models/listSyncCredentials';
import ListSyncTargets from '/server/lib/listSyncTargets';
import { syncOneList } from '/server/listSync';

describe('List Sync Todoist comments', function () {
  this.timeout(60000);

  it('updates existing comments and preserves local comments', async function () {
    if (!Meteor.isAppTest) this.skip();
    const actor = Random.id(), boardId = Random.id(), listId = Random.id(), swimlaneId = Random.id();
    const context = { userId: actor, isSimulation: false, connection: null, setUserId() {}, unblock() {} };
    const as = work => DDP._CurrentMethodInvocation.withValue(context, work);
    const child = { id: 'T2', content: 'Valve', parent_id: 'T1',
      deadline: { date: '2028-03-04' }, due: { date: '2028-02-29T14:45:00Z' } };
    const comment = { id: 'C1', content: 'First version' };
    let projectComments = [{ id: 'PNote', content: 'Project kickoff' }];
    const fetchers = { todoistapi: async source => ({ project: { id: 'P1', name: 'Pumps' }, sections: [],
      ...(source.fields?.includes('comments') ? { projectComments } : {}),
      tasks: [{ id: 'T1', content: 'Pump', comments: [comment] }, child] }) };
    const run = () => as(async () => syncOneList(await Lists.findOneAsync(listId), { fetchers }));
    const card = id => Cards.rawCollection().findOne({ boardId, syncExternalId: id });
    try {
      await Meteor.users.rawCollection().insertOne({ _id: actor, username: `todoist-${actor}`, profile: {} });
      await Boards.rawCollection().insertOne({ _id: boardId, title: 'Pumps', permission: 'private', archived: false,
        members: [{ userId: actor, isAdmin: true, isActive: true }] });
      await Swimlanes.rawCollection().insertOne({ _id: swimlaneId, boardId, title: 'Lane', archived: false, sort: 0 });
      await Lists.rawCollection().insertOne({ _id: listId, boardId, swimlaneId, title: 'Issues', archived: false, sort: 0 });
      const configure = fields => as(() => Meteor.server.method_handlers.setListSyncSource.apply(context, [listId, {
        type: 'todoistapi', projectKey: 'P1', token: 'fixture', fields,
      }]));
      await configure(['comments', 'subtasks', 'startDate', 'dueDate']);

      const first = await run();
      assert.equal(first.error, undefined, JSON.stringify(first));
      assert.equal(first.details.comments, 2);
      const discussion = await card('todoist-project:P1');
      assert.equal(discussion.title, 'Pumps');
      const projectNote = await CardComments.rawCollection().findOne({ cardId: discussion._id, syncCommentId: 'PNote' });
      assert.equal(projectNote.text, 'Project kickoff');
      const pump = await card('T1');
      assert.equal(first.subtasksUpdated, 1);
      assert.deepEqual((await card('T2')).parentIds, [pump._id]);
      assert.equal((await card('T2')).dueAt.toISOString(), '2028-03-04T00:00:00.000Z');
      assert.equal((await card('T2')).startAt.toISOString(), '2028-02-29T14:45:00.000Z');
      child.deadline = null;
      assert.equal((await run()).updated, 1);
      assert.equal((await card('T2')).startAt ?? null, null);
      assert.equal((await card('T2')).dueAt.toISOString(), '2028-02-29T14:45:00.000Z');
      child.due = null;
      assert.equal((await run()).updated, 1);
      assert.equal((await card('T2')).dueAt ?? null, null);
      delete child.parent_id;
      assert.equal((await run()).subtasksUpdated, 0);
      assert.deepEqual((await card('T2')).parentIds, [pump._id]);
      child.parent_id = null;
      assert.equal((await run()).subtasksUpdated, 1);
      assert.deepEqual((await card('T2')).parentIds, []);
      const filter = { cardId: pump._id };
      const original = await CardComments.rawCollection().findOne({ ...filter, syncCommentId: 'C1' });
      assert.equal(original.text, 'First version');
      assert.equal((await run()).details.comments, 0);
      await CardComments.rawCollection().insertOne({ _id: Random.id(), ...filter, boardId, text: 'Local comment', userId: actor });
      comment.content = 'Updated version';
      projectComments[0].content = 'Revised kickoff';
      assert.equal((await run()).details.comments, 2);
      assert.equal((await CardComments.rawCollection().findOne({ _id: projectNote._id })).text, 'Revised kickoff');
      assert.equal((await CardComments.rawCollection().findOne({ _id: original._id })).text, 'Updated version');
      assert.deepEqual((await CardComments.rawCollection().find(filter).toArray()).map(row => row.text).sort(),
        ['Local comment', 'Updated version']);
      projectComments = [];
      assert.equal((await run()).archived, 0);
      await configure([]);
      assert.equal((await run()).archived, 0);
      assert.equal((await card('todoist-project:P1')).archived, false);
    } finally {
      await CardComments.rawCollection().deleteMany({ boardId });
      await ListSyncTargets.rawCollection().deleteMany({ listId });
      await ListSyncCredentials.rawCollection().deleteMany({ listId });
      await Cards.rawCollection().deleteMany({ boardId });
      await Lists.rawCollection().deleteOne({ _id: listId });
      await Swimlanes.rawCollection().deleteOne({ _id: swimlaneId });
      await Boards.rawCollection().deleteOne({ _id: boardId });
      await Meteor.users.rawCollection().deleteOne({ _id: actor });
    }
  });
});
