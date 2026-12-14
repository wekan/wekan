import assert from 'node:assert/strict';
import { Meteor } from 'meteor/meteor';
import { DDP } from 'meteor/ddp';
import { Random } from 'meteor/random';
import Boards from '/models/boards';
import Cards from '/models/cards';
import Lists from '/models/lists';
import Swimlanes from '/models/swimlanes';
import ListSyncCredentials from '/models/listSyncCredentials';
import ListSyncTargets from '/server/lib/listSyncTargets';
import { syncOneList } from '/server/listSync';

describe('List Sync Microsoft To Do write-back', function () {
  this.timeout(60000);

  it('writes text to the correct list while keeping source links and text conflicts', async function () {
    if (!Meteor.isAppTest) this.skip();
    const actor = Random.id(), boardId = Random.id(), listId = Random.id(), swimlaneId = Random.id();
    const context = { userId: actor, isSimulation: false, connection: null, setUserId() {}, unblock() {} };
    const as = work => DDP._CurrentMethodInvocation.withValue(context, work);
    const link = 'Linked:\n- Source: https://example.invalid/pump';
    const task = { id: 'T1', title: 'Pump', body: { contentType: 'html', content: 'Old notes' },
      isReminderOn: false,
      dueDateTime: { dateTime: '2026-12-10T14:30:00', timeZone: 'UTC' },
      '@odata.etag': '"version-1"', status: 'notStarted', linkedResources: [
        { displayName: 'Source', webUrl: 'https://example.invalid/pump' },
      ] };
    const other = { id: 'T2', title: 'Valve', status: 'notStarted', isReminderOn: false, '@odata.etag': '"version-1"' };
    const remoteTasks = () => [...(task.removed ? [] : [{ ...task }]), { ...other }];
    const writes = [];
    let conflictOnCompletion = false;
    const request = async (url, options) => {
      const { pathname } = new URL(url);
      if (pathname.endsWith('/todo/lists')) return { value: [{ id: 'L1', displayName: 'Pumps' }] };
      if (pathname.endsWith('/lists/L1/tasks')) return { value: remoteTasks() };
      assert.equal(pathname, '/v1.0/me/todo/lists/L1/tasks/T1');
      assert.equal(options.method, 'PATCH');
      assert.equal(options.headers['If-Match'], '"version-1"');
      if (conflictOnCompletion && options.body.status === 'completed') {
        task.status = 'completed';
        throw Object.assign(new Error('Graph precondition failed'), { status: 412 });
      }
      writes.push(options.body);
      Object.assign(task, options.body);
      return { ...task };
    };
    const fetchers = { mstodo: async () => ({ mstodo: true, lists: [{ id: 'L1', displayName: 'Pumps', tasks: remoteTasks() }] }) };
    const run = (options = {}) => as(async () => syncOneList(await Lists.findOneAsync(listId), { fetchers, writeBackIo: { request }, ...options }));
    const card = id => Cards.rawCollection().findOne({ boardId, syncExternalId: id });
    const scopeKeys = [];
    try {
      await Meteor.users.rawCollection().insertOne({ _id: actor, username: `mstodo-${actor}`, profile: {} });
      await Boards.rawCollection().insertOne({ _id: boardId, title: 'Pumps', permission: 'private', archived: false,
        members: [{ userId: actor, isAdmin: true, isActive: true }] });
      await Swimlanes.rawCollection().insertOne({ _id: swimlaneId, boardId, title: 'Lane', archived: false, sort: 0 });
      await Lists.rawCollection().insertOne({ _id: listId, boardId, swimlaneId, title: 'Issues', archived: false, sort: 0 });
      await as(() => Meteor.server.method_handlers.setListSyncSource.apply(context, [listId, {
        type: 'mstodo', projectKey: 'L1', token: 'fixture', fields: ['title', 'description', 'dueDate', 'reminderDate'], writeBack: true, writeBackState: true,
      }]));
      assert.equal((await run()).created, 2);
      const local = await card('T1');
      assert.equal(local.dueAt.toISOString(), '2026-12-10T14:30:00.000Z');
      const description = `a < b & c\nnext line\n\n${link}`;
      await Cards.rawCollection().updateOne({ _id: local._id }, { $set: { title: 'New pump', description, dueAt: new Date('2026-12-11T16:45:00Z') } });
      const unselected = await card('T2');
      await Cards.rawCollection().updateOne({ _id: unselected._id }, { $set: { title: 'Unselected edit' } });
      await Cards.rawCollection().updateOne({ _id: local._id }, { $set: { reminderAt: new Date('2026-12-11T11:00:00Z') } });
      const runCard = () => run({
        targetCard: { cardId: local._id, externalId: local.syncExternalId, sourceKey: local.syncSourceKey },
        assertConflictAccess: async () => null,
      });
      const updated = await runCard();
      assert.equal(updated.error, undefined, JSON.stringify(updated));
      assert.equal(other.title, 'Valve');
      assert.equal((await card('T2')).title, 'Unselected edit');
      await Cards.rawCollection().updateOne({ _id: unselected._id }, { $set: { title: other.title } });
      assert.deepEqual(writes, [{ title: 'New pump', body: { contentType: 'html', content: 'a &lt; b &amp; c<br>next line' },
        dueDateTime: { dateTime: '2026-12-11T16:45:00.000', timeZone: 'UTC' }, isReminderOn: true,
        reminderDateTime: { dateTime: '2026-12-11T11:00:00.000', timeZone: 'UTC' } }]);
      assert.deepEqual((await card('T1')).syncLastSource, { title: 'New pump', description, dueDate: '2026-12-11T16:45:00.000Z', reminderDate: '2026-12-11T11:00:00.000Z' });
      assert.equal((await run()).error, undefined);
      assert.equal(writes.length, 1);
      await Boards.rawCollection().updateOne({ _id: boardId }, { $set: { syncEffectsEnabled: true } });
      task.isReminderOn = false;
      const clearedReminder = await runCard();
      assert.equal(clearedReminder.error, undefined, JSON.stringify(clearedReminder));
      assert.equal(clearedReminder.durable, true);
      assert.equal((await card('T1')).reminderAt ?? null, null);
      assert.equal((await card('T1')).syncLastSource.reminderDate, '');
      await Boards.rawCollection().updateOne({ _id: boardId }, { $set: { syncEffectsEnabled: false } });
      task.title = 'Microsoft edit';
      await Cards.rawCollection().updateOne({ _id: local._id }, { $set: { title: 'WeKan edit' } });
      assert.equal((await run()).conflicts[0].field, 'title');
      assert.equal(writes.length, 1);

      await Cards.rawCollection().updateOne({ _id: local._id }, { $set: { title: task.title } });
      task.dueDateTime = { dateTime: '2026-12-11T16:45:00', timeZone: 'Pacific Standard Time' };
      assert.equal((await run()).error, undefined);
      assert.equal((await card('T1')).dueAt.toISOString(), '2026-12-12T00:45:00.000Z');
      task.dueDateTime = { dateTime: '2026-11-01T01:30:00', timeZone: 'Pacific Standard Time' };
      assert.match((await run()).error, /invalid or ambiguous due date/);
      assert.equal((await card('T1')).dueAt.toISOString(), '2026-12-12T00:45:00.000Z');
      task.dueDateTime = null;
      const removed = await run();
      assert.equal(removed.error, undefined, JSON.stringify(removed));
      assert.equal((await card('T1')).dueAt ?? null, null);
      assert.equal((await card('T1')).syncLastSource.dueDate, '');

      task.status = 'waitingOnOthers';
      task.recurrence = { pattern: { type: 'daily' } };
      await Cards.rawCollection().updateOne({ _id: local._id }, {
        $set: { title: task.title, archived: true, archivedAt: new Date() },
      });
      await run();
      assert.equal(writes.length, 1);
      delete task.recurrence;
      await run();
      assert.deepEqual(writes[1], { status: 'completed' });
      assert.equal((await card('T1')).syncMsTodoPreviousStatus, 'waitingOnOthers');

      await Cards.rawCollection().updateOne({ _id: local._id }, { $set: { archived: false } });
      await run();
      assert.deepEqual(writes[2], { status: 'waitingOnOthers' });
      assert.equal((await card('T1')).syncMsTodoPreviousStatus, undefined);

      task.removed = true;
      assert.equal((await run()).archived, 1);
      const archived = await card('T1');
      assert.equal(archived.syncArchivedFromSourceAt.getTime(), archived.archivedAt.getTime());
      task.removed = false;
      await run();
      assert.equal(writes.length, 3);

      await Lists.rawCollection().updateOne({ _id: listId }, { $unset: { syncSource: '' } });
      await Cards.rawCollection().updateOne({ _id: local._id }, { $set: { archived: false } });
      task.categories = ['Existing'];
      task.importance = 'normal';
      other.categories = ['Ready'];
      const label = { _id: Random.id(), name: 'Ready', color: 'blue' };
      await Boards.rawCollection().updateOne({ _id: boardId }, { $push: { labels: label } });
      const [settings] = await as(() => Meteor.server.method_handlers.getScopedSyncSettings.apply(context, ['card', local._id]));
      scopeKeys.push(settings.key);
      await as(() => Meteor.server.method_handlers.setScopedSyncSettings.apply(context, ['card', local._id, listId, {
        key: settings.key, version: settings.version, sourceKey: local.syncSourceKey, token: 'fixture',
        fields: ['title', 'labels'], archiveCards: false, writeBack: true,
      }]));
      assert.equal((await runCard()).error, undefined);
      assert.equal(writes.length, 3);
      assert.deepEqual((await card('T1')).msTodoLabelBaseline.categories, ['Existing']);
      await Cards.rawCollection().updateOne({ _id: local._id }, { $set: { labelIds: [label._id] } });
      assert.equal((await runCard()).error, undefined);
      assert.deepEqual(writes.at(-1), { categories: ['Ready'] });
      assert.equal(writes.length, 4);
      assert.deepEqual((await card('T1')).msTodoLabelBaseline.categories, ['Ready']);
      assert.equal((await card('T2')).msTodoLabelBaseline, undefined);

      const runSwimlane = () => run({
        targetSwimlane: { swimlaneId, sourceKey: local.syncSourceKey },
        assertConflictAccess: async () => null,
      });
      const archive = at => Cards.rawCollection().updateOne({ _id: local._id }, { $set: { archived: true, archivedAt: at } });
      const restore = () => Cards.rawCollection().updateOne({ _id: local._id }, { $set: { archived: false } });
      const originalArchive = new Date(Date.now() - 60000);
      for (const [type, id, runScope] of [['card', local._id, runCard], ['swimlane', swimlaneId, runSwimlane]]) {
        const [current] = await as(() => Meteor.server.method_handlers.getScopedSyncSettings.apply(context, [type, id]));
        if (!scopeKeys.includes(current.key)) scopeKeys.push(current.key);
        await as(() => Meteor.server.method_handlers.setScopedSyncSettings.apply(context, [type, id, listId, {
          key: current.key, version: current.version, sourceKey: local.syncSourceKey, token: 'fixture',
          fields: ['title'], archiveCards: false, writeBack: true, msTodoCompletionWriteBack: true,
        }]));
        const before = writes.length;
        await archive(originalArchive);
        await runScope();
        assert.equal(writes.length, before);

        await archive(new Date());
        const canRun = () => as(() => Meteor.server.method_handlers.canRunScopedSync.call(context, type, id));
        assert.equal(await canRun(), true);
        task.recurrence = { pattern: { type: 'daily', interval: 1 }, range: { type: 'noEnd', startDate: '2026-12-10' } };
        assert.equal((await runScope()).error, undefined);
        assert.equal(writes.length, before);
        delete task.recurrence;
        const etag = task['@odata.etag'];
        delete task['@odata.etag'];
        assert.equal((await runScope()).error, undefined);
        assert.equal(writes.length, before);
        task['@odata.etag'] = etag;

        conflictOnCompletion = true;
        assert.match((await runScope()).error, /precondition failed/);
        conflictOnCompletion = false;
        assert.equal((await card('T1')).syncMsTodoPreviousStatus, undefined);
        await restore();
        assert.equal((await runScope()).error, undefined);
        assert.equal(task.status, 'completed');
        assert.equal(writes.length, before);

        const priorStatus = type === 'card' ? 'waitingOnOthers' : 'deferred';
        task.status = priorStatus;
        await archive(new Date());
        assert.equal((await runScope()).error, undefined);
        assert.equal((await runScope()).error, undefined);
        assert.equal((await card('T1')).syncMsTodoPreviousStatus, priorStatus);
        await restore();
        assert.equal((await runScope()).error, undefined);
        assert.equal((await runScope()).error, undefined);
        assert.deepEqual(writes.slice(before), [{ status: 'completed' }, { status: priorStatus }]);
        assert.equal((await card('T1')).syncMsTodoPreviousStatus, undefined);
        assert.equal(other.status, 'notStarted');
      }
    } finally {
      await Cards.rawDatabase().collection('scopedSyncSettings').deleteMany({ _id: { $in: scopeKeys } });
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
