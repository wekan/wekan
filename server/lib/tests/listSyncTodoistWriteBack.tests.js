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

describe('List Sync Todoist write-back', function () {
  this.timeout(60000);

  for (const scoped of [false, true]) it(`sends ${scoped ? 'section' : 'project'} edits once and preserves upstream conflicts`, async function () {
    if (!Meteor.isAppTest) this.skip();
    const actor = Random.id(), boardId = Random.id(), listId = Random.id(), swimlaneId = Random.id();
    const context = { userId: actor, isSimulation: false, connection: null, setUserId() {}, unblock() {} };
    const as = work => DDP._CurrentMethodInvocation.withValue(context, work);
    const task = { id: 'T1', project_id: 'P1', content: 'Pump', description: 'Old text',
      ...(scoped ? { section_id: 'S1' } : {}) };
    const sections = scoped ? [{ id: 'S1', project_id: 'P1', name: 'Review' }] : [];
    const projectKey = scoped ? 'P1/S1' : 'P1';
    let moveBeforeWrite = false;
    const project = { id: 'P1', name: 'Pumps' };
    const writes = [];
    const stateWrites = [];
    const occurrenceWrites = [];
    let scopeKey;
    task.checked = false;
    let completedAt;
    const notes = [{ id: 'P0', content: 'Project seed' }];
    const taskNotes = [];
    const commands = new Map();
    let loseReply = false;
    const request = async (url, options) => {
      const { pathname, searchParams } = new URL(url);
      if (pathname.endsWith('/projects/P1')) return project;
      if (pathname.endsWith('/sections')) return { results: sections, next_cursor: null };
      if (pathname.endsWith('/tasks')) {
        assert.equal(searchParams.get('section_id'), scoped ? 'S1' : null);
        return { results: task.checked ? [] : [{ ...task }], next_cursor: null };
      }
      if (pathname.endsWith('/sync')) {
        const [command] = JSON.parse(options.body.get('commands'));
        if (command.type === 'item_close') {
          assert.deepEqual(command.args, { id: 'T1' });
          occurrenceWrites.push(command.uuid);
          task.due.date = '2026-12-02';
          return { sync_status: { [command.uuid]: 'ok' } };
        }
        assert.equal(command.type, 'note_add');
        let id = commands.get(command.uuid);
        if (!id) {
          id = `N${commands.size + 1}`;
          commands.set(command.uuid, id);
          const target = command.args.project_id ? notes : taskNotes;
          target.push({ id, content: command.args.content });
        }
        if (loseReply) { loseReply = false; throw new Error('Reply lost after success'); }
        return { sync_status: { [command.uuid]: 'ok' }, temp_id_mapping: { [command.temp_id]: id } };
      }
      if (pathname.endsWith('/completed/by_completion_date')) {
        assert.equal(searchParams.get('section_id'), scoped ? 'S1' : null);
        return { items: task.checked ? [{ ...task, completed_at: completedAt }] : [], next_cursor: null };
      }
      if (pathname.endsWith('/T1/close') || pathname.endsWith('/T1/reopen')) {
        assert.equal(options.method, 'POST');
        task.checked = pathname.endsWith('/close');
        stateWrites.push(task.checked);
        if (task.checked) completedAt = new Date().toISOString();
        return null;
      }
      assert.equal(pathname, '/api/v1/tasks/T1');
      if (options.method === 'GET') {
        if (task.checked) throw Object.assign(new Error('Active task not found'), { status: 404 });
        return { ...task, ...(moveBeforeWrite ? { section_id: 'S2' } : {}) };
      }
      assert.equal(options.method, 'POST');
      writes.push(options.body);
      Object.assign(task, options.body);
      return { ...task };
    };
    const fetchers = { todoistapi: async source => ({
      project, sections, tasks: task.checked ? [] : [{ ...task, comments: taskNotes }],
      ...(!scoped && source.fields.includes('comments') ? { projectComments: notes } : {}),
    }) };
    const run = (options = {}) => as(async () => syncOneList(await Lists.findOneAsync(listId), { fetchers, writeBackIo: { request }, ...options }));
    const card = id => Cards.rawCollection().findOne({ boardId, syncExternalId: id });
    try {
      await Meteor.users.rawCollection().insertOne({ _id: actor, username: `todoist-${actor}`, profile: {} });
      await Boards.rawCollection().insertOne({ _id: boardId, title: 'Pumps', permission: 'private', archived: false,
        members: [{ userId: actor, isAdmin: true, isActive: true }] });
      await Swimlanes.rawCollection().insertOne({ _id: swimlaneId, boardId, title: 'Lane', archived: false, sort: 0 });
      await Lists.rawCollection().insertOne({ _id: listId, boardId, swimlaneId, title: 'Issues', archived: false, sort: 0 });
      await as(() => Meteor.server.method_handlers.setListSyncSource.apply(context, [listId, {
        type: 'todoistapi', projectKey, token: 'fixture', fields: ['title', 'description', 'comments'], writeBack: true, writeBackState: true,
      }]));
      assert.equal((await run()).created, scoped ? 1 : 2);
      const local = await card('T1');
      await Cards.rawCollection().updateOne({ _id: local._id }, { $set: { title: 'New title', description: '' } });
      const runCard = () => run({
        targetCard: { cardId: local._id, externalId: local.syncExternalId, sourceKey: local.syncSourceKey },
        assertConflictAccess: async () => null,
      });
      const updated = await runCard();
      assert.equal(updated.error, undefined, JSON.stringify(updated));
      assert.deepEqual(writes, [{ content: 'New title', description: '' }]);
      assert.deepEqual((await card('T1')).syncLastSource, { title: 'New title', description: '' });
      assert.equal((await run()).error, undefined);
      assert.equal(writes.length, 1);

      if (scoped) {
        moveBeforeWrite = true;
        await Cards.rawCollection().updateOne({ _id: local._id }, { $set: { title: 'After task moved' } });
        assert.match((await runCard()).error, /moved out of the selected section/);
        assert.equal(writes.length, 1);
        moveBeforeWrite = false;
        await Cards.rawCollection().updateOne({ _id: local._id }, { $set: { title: task.content } });
      }

      const discussion = await card('todoist-project:P1');
      if (scoped) assert.equal(discussion, null);
      const localNotes = [[local._id, 'Task question']];
      if (discussion) localNotes.push([discussion._id, 'Project question']);
      const ids = [];
      for (const [cardId, text] of localNotes) {
        const _id = Random.id();
        ids.push(_id);
        await CardComments.rawCollection().insertOne({ _id, boardId, cardId, text, userId: actor, createdAt: new Date() });
      }
      loseReply = true;
      assert.match((await runCard()).error, /Reply lost after success/);
      assert.equal(commands.size, 1);
      if (discussion) assert.equal((await CardComments.rawCollection().findOne({ _id: ids[1] })).todoistSendStartedAt, undefined);
      assert.equal(await CardComments.rawCollection().countDocuments({ boardId }), scoped ? 1 : 3);
      const retried = await run();
      assert.equal(retried.error, undefined, JSON.stringify(retried));
      assert.equal(commands.size, scoped ? 1 : 2);
      const synced = await CardComments.rawCollection().find({ _id: { $in: ids } }).toArray();
      assert.equal(synced.filter(row => row.syncCommentId && !row.todoistSendStartedAt).length, ids.length);
      assert.equal(await CardComments.rawCollection().countDocuments({ boardId }), scoped ? 1 : 3);
      assert.equal(taskNotes[0].content, 'Task question');
      if (discussion) assert.equal(notes[1].content, 'Project question');

      const expired = Random.id();
      await CardComments.rawCollection().insertOne({ _id: expired, boardId, cardId: local._id,
        text: 'Unconfirmed old delivery', userId: actor, createdAt: new Date(),
        todoistSendStartedAt: new Date(Date.now() - 15 * 86400000) });
      await run();
      assert.equal(commands.size, scoped ? 1 : 2);
      assert.match((await Lists.rawCollection().findOne({ _id: listId })).syncWriteBackError, /retry period has expired/);

      task.content = 'Todoist edit';
      await Cards.rawCollection().updateOne({ _id: local._id }, { $set: { title: 'WeKan edit' } });
      assert.equal((await run()).conflicts[0].field, 'title');
      assert.equal(writes.length, 1);

      // Use the current source title so the state operation is independent of the text conflict.
      await Cards.rawCollection().updateOne({ _id: local._id }, {
        $set: { title: task.content, archived: true, archivedAt: new Date() },
      });
      task.due = { is_recurring: true };
      await run();
      assert.deepEqual(stateWrites, []);
      task.due = { is_recurring: false };
      await run();
      assert.deepEqual(stateWrites, [true]);
      assert.equal((await card('T1')).syncClosedByWeKan, true);
      await Cards.rawCollection().updateOne({ _id: local._id }, { $set: { archived: false } });
      await run();
      assert.deepEqual(stateWrites, [true, false]);
      assert.equal((await card('T1')).syncClosedByWeKan, undefined);

      task.checked = true;
      await run();
      const archived = await card('T1');
      assert.equal(archived.archived, true);
      assert.equal(archived.syncArchivedFromSourceAt.getTime(), archived.archivedAt.getTime());
      task.checked = false;
      await run();
      assert.deepEqual(stateWrites, [true, false]);

      await Lists.rawCollection().updateOne({ _id: listId }, { $unset: { syncSource: '' } });
      await Cards.rawCollection().updateOne({ _id: local._id }, { $set: { archived: false } });
      task.due = { is_recurring: true, date: '2026-12-01' };
      const scopeType = scoped ? 'card' : 'swimlane';
      const scopeId = scoped ? local._id : swimlaneId;
      const [settings] = await as(() => Meteor.server.method_handlers.getScopedSyncSettings.apply(context, [scopeType, scopeId]));
      scopeKey = settings.key;
      await as(() => Meteor.server.method_handlers.setScopedSyncSettings.apply(context, [scopeType, scopeId, listId, {
        key: scopeKey, version: settings.version, sourceKey: local.syncSourceKey, token: 'fixture',
        fields: ['title'], archiveCards: false, writeBack: true, todoistOccurrenceWriteBack: true,
      }]));
      const runScope = () => scoped ? runCard() : run({
        targetSwimlane: { swimlaneId, sourceKey: local.syncSourceKey }, assertConflictAccess: async () => null,
      });
      assert.equal((await runScope()).error, undefined);
      assert.equal((await card('T1')).syncTodoistOccurrence.date, '2026-12-01');
      assert.deepEqual(occurrenceWrites, []);
      await Cards.rawCollection().updateOne({ _id: local._id }, { $set: { archived: true, archivedAt: new Date() } });
      assert.equal((await runScope()).error, undefined);
      const next = await card('T1');
      assert.equal(next.archived, false);
      assert.equal(next.syncTodoistOccurrence.date, '2026-12-02');
      assert.equal((await runScope()).error, undefined);
      assert.equal(occurrenceWrites.length, 1);
      assert.deepEqual(stateWrites, [true, false]);

      task.due = null;
      assert.equal((await runScope()).error, undefined);
      assert.equal((await card('T1')).syncTodoistOccurrence, undefined);
      const canRun = () => as(() => Meteor.server.method_handlers.canRunScopedSync.call(context, scopeType, scopeId));
      const oldArchive = new Date(Date.now() - 60000);
      await Cards.rawCollection().updateOne({ _id: local._id }, { $set: { archived: true, archivedAt: oldArchive } });
      if (scoped) await assert.rejects(canRun, { error: 'not-authorized' });
      await runScope();
      assert.deepEqual(stateWrites, [true, false]);

      await Cards.rawCollection().updateOne({ _id: local._id }, { $set: { archived: false } });
      const [current] = await as(() => Meteor.server.method_handlers.getScopedSyncSettings.apply(context, [scopeType, scopeId]));
      await as(() => Meteor.server.method_handlers.setScopedSyncSettings.apply(context, [scopeType, scopeId, listId, {
        key: scopeKey, version: current.version, fields: ['title'], archiveCards: false,
        writeBack: true, todoistCompletionWriteBack: true,
      }]));
      await Cards.rawCollection().updateOne({ _id: local._id }, { $set: { archived: true, archivedAt: oldArchive } });
      await runScope();
      assert.deepEqual(stateWrites, [true, false]);
      await Cards.rawCollection().updateOne({ _id: local._id }, { $set: { archivedAt: new Date() } });
      assert.equal(await canRun(), true);
      assert.equal((await runScope()).error, undefined);
      assert.equal((await runScope()).error, undefined);
      assert.deepEqual(stateWrites, [true, false, true]);
      assert.equal((await card('T1')).syncClosedByWeKan, true);

      await Cards.rawCollection().updateOne({ _id: local._id }, { $set: { archived: false } });
      const reopened = await runScope();
      assert.equal(reopened.error, undefined, JSON.stringify(reopened));
      assert.equal((await runScope()).error, undefined);
      assert.deepEqual(stateWrites, [true, false, true, false]);
      assert.equal((await card('T1')).syncClosedByWeKan, undefined);
    } finally {
      if (scopeKey) await Cards.rawDatabase().collection('scopedSyncSettings').deleteOne({ _id: scopeKey });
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
