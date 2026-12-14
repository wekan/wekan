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

describe('List Sync Google Tasks write-back', function () {
  this.timeout(60000);

  it('writes text to the correct list while keeping source links and text conflicts', async function () {
    if (!Meteor.isAppTest) this.skip();
    const actor = Random.id(), boardId = Random.id(), listId = Random.id(), swimlaneId = Random.id();
    const context = { userId: actor, isSimulation: false, connection: null, setUserId() {}, unblock() {} };
    const as = work => DDP._CurrentMethodInvocation.withValue(context, work);
    const link = 'Source: https://example.invalid/pump';
    const task = { id: 'T1', title: 'Pump', notes: 'Old notes', due: '2026-12-10T00:00:00Z', status: 'needsAction', position: '0001', etag: '"version-1"',
      links: [{ description: 'Source', link: 'https://example.invalid/pump' }] };
    const other = { id: 'T2', title: 'Valve', status: 'needsAction', position: '0002', etag: '"version-1"' };
    const remoteTasks = () => [...(task.deleted ? [] : [{ ...task }]), { ...other }];
    const writes = [];
    const moves = [];
    let rejectCompletion = false;
    const request = async (url, options) => {
      const { pathname, searchParams } = new URL(url);
      if (pathname.endsWith('/users/@me/lists/L1')) return { id: 'L1', title: 'Pumps' };
      if (pathname.endsWith('/lists/L1/tasks')) return { items: remoteTasks() };
      if (pathname === '/tasks/v1/lists/L1/tasks/T2/move') {
        assert.equal(options.method, 'POST');
        assert.equal(options.headers['If-Match'], '"version-1"');
        assert.equal(searchParams.has('previous'), false);
        moves.push(null);
        other.position = '0001';
        task.position = '0002';
        return { ...other };
      }
      if (pathname === '/tasks/v1/lists/L1/tasks/T1/move') {
        assert.equal(options.method, 'POST');
        assert.equal(options.headers['If-Match'], '"version-1"');
        const parent = searchParams.get('parent');
        moves.push(parent);
        if (parent) task.parent = parent;
        else delete task.parent;
        task.position = searchParams.get('previous') === 'T2' ? '0003' : '0001';
        return { ...task };
      }
      assert.equal(pathname, '/tasks/v1/lists/L1/tasks/T1');
      assert.equal(options.method, 'PATCH');
      assert.equal(options.headers['If-Match'], '"version-1"');
      if (rejectCompletion && options.body.status === 'completed') {
        task.status = 'completed';
        throw Object.assign(new Error('Google Tasks precondition failed'), { status: 412 });
      }
      writes.push(options.body);
      Object.assign(task, options.body);
      return { ...task };
    };
    const fetchers = { googletasks: async () => ({ googletasks: true, lists: [{ id: 'L1', title: 'Pumps', tasks: remoteTasks() }] }) };
    const run = (options = {}) => as(async () => syncOneList(await Lists.findOneAsync(listId), { fetchers, writeBackIo: { request }, ...options }));
    const card = id => Cards.rawCollection().findOne({ boardId, syncExternalId: id });
    const scopeKeys = [];
    try {
      await Meteor.users.rawCollection().insertOne({ _id: actor, username: `google-tasks-${actor}`, profile: {} });
      await Boards.rawCollection().insertOne({ _id: boardId, title: 'Pumps', permission: 'private', archived: false,
        members: [{ userId: actor, isAdmin: true, isActive: true }] });
      await Swimlanes.rawCollection().insertOne({ _id: swimlaneId, boardId, title: 'Lane', archived: false, sort: 0 });
      await Lists.rawCollection().insertOne({ _id: listId, boardId, swimlaneId, title: 'Issues', archived: false, sort: 0 });
      await as(() => Meteor.server.method_handlers.setListSyncSource.apply(context, [listId, {
        type: 'googletasks', projectKey: 'L1', token: 'fixture', fields: ['title', 'description', 'dueDate', 'subtasks', 'taskOrder'], writeBack: true, writeBackState: true,
      }]));
      assert.equal((await run()).created, 2);
      const local = await card('T1');
      assert.equal(local.dueAt.toISOString(), '2026-12-10T00:00:00.000Z');
      await Cards.rawCollection().updateOne({ _id: local._id }, { $set: { title: 'New pump', description: link, dueAt: new Date('2026-12-12T15:30:00Z') } });
      const unselected = await card('T2');
      await Cards.rawCollection().updateOne({ _id: unselected._id }, { $set: { title: 'Unselected edit' } });
      const runCard = (options = {}) => run({
        targetCard: { cardId: local._id, externalId: local.syncExternalId, sourceKey: local.syncSourceKey },
        assertConflictAccess: async () => null, ...options,
      });
      const updated = await runCard();
      assert.equal(other.title, 'Valve');
      assert.equal((await card('T2')).title, 'Unselected edit');
      await Cards.rawCollection().updateOne({ _id: unselected._id }, { $set: { title: other.title } });
      assert.equal(updated.error, undefined, JSON.stringify(updated));
      assert.deepEqual(writes, [{ title: 'New pump', notes: '', due: '2026-12-12T00:00:00Z' }]);
      assert.deepEqual((await card('T1')).syncLastSource, { title: 'New pump', description: link, dueDate: '2026-12-12' });
      assert.equal((await run()).error, undefined);
      assert.equal(writes.length, 1);
      task.parent = 'T2';
      const preview = await runCard({ dryRun: true });
      assert.equal(preview.canApply, true);
      assert.deepEqual(preview.preview.items.map(row => row.fields), [['subtasks']]);
      assert.equal((await card('T1')).parentId || '', '');
      const pulled = await runCard();
      assert.equal(pulled.error, undefined, JSON.stringify(pulled));
      assert.equal(pulled.updated, 1);
      assert.deepEqual((await card('T1')).parentIds, [unselected._id]);
      assert.equal((await card('T2')).parentId || '', '');
      await Cards.rawCollection().updateOne({ _id: local._id }, { $set: { parentId: '', parentIds: [] } });
      const pushed = await runCard();
      assert.equal(pushed.error, undefined, JSON.stringify(pushed));
      assert.deepEqual(moves, [null]);
      assert.equal(task.parent, undefined);
      assert.equal((await card('T1')).googleTaskParentBaseline.parent, '');
      task.position = '0003';
      const orderPreview = await runCard({ dryRun: true });
      assert.deepEqual(orderPreview.preview.items.map(row => row.fields), [['taskOrder']]);
      const anchorSort = (await card('T2')).sort;
      assert.ok((await card('T1')).sort < anchorSort);
      const pulledOrder = await runCard();
      assert.equal(pulledOrder.error, undefined, JSON.stringify(pulledOrder));
      assert.equal(pulledOrder.taskOrderUpdated, 1);
      assert.ok((await card('T1')).sort > anchorSort);
      assert.equal((await card('T2')).sort, anchorSort);

      // Agree on the new ordering before trying a local move.
      await run();
      await Cards.rawCollection().updateOne({ _id: local._id }, { $set: { sort: anchorSort - 1 } });
      const pushedOrder = await runCard();
      assert.equal(pushedOrder.error, undefined, JSON.stringify(pushedOrder));
      assert.deepEqual(moves, [null, null]);
      assert.equal(task.position, '0001');
      assert.equal((await card('T2')).sort, anchorSort);
      task.title = 'Google edit';
      await Cards.rawCollection().updateOne({ _id: local._id }, { $set: { title: 'WeKan edit' } });
      assert.equal((await run()).conflicts[0].field, 'title');
      assert.equal(writes.length, 1);

      await Cards.rawCollection().updateOne({ _id: local._id }, { $set: { title: task.title } });
      task.due = null;
      const cleared = await run();
      assert.equal(cleared.error, undefined, JSON.stringify(cleared));
      assert.equal((await card('T1')).dueAt ?? null, null);
      assert.equal((await card('T1')).syncLastSource.dueDate, '');

      await Cards.rawCollection().updateOne({ _id: local._id }, {
        $set: { title: task.title, archived: true, archivedAt: new Date() },
      });
      await run();
      assert.deepEqual(writes[1], { status: 'completed' });
      assert.equal((await card('T1')).syncClosedByWeKan, true);
      await Cards.rawCollection().updateOne({ _id: local._id }, { $set: { archived: false } });
      await run();
      assert.deepEqual(writes[2], { status: 'needsAction' });
      assert.equal((await card('T1')).syncClosedByWeKan, undefined);

      task.deleted = true;
      assert.equal((await run()).archived, 1);
      const archived = await card('T1');
      assert.equal(archived.syncArchivedFromSourceAt.getTime(), archived.archivedAt.getTime());
      task.deleted = false;
      await run();
      assert.equal(writes.length, 3);

      // Exercise the standalone scope with no parent list policy or sibling baselines.
      await Lists.rawCollection().updateOne({ _id: listId }, { $unset: { syncSource: '' } });
      await Cards.rawCollection().updateOne({ _id: local._id }, {
        $set: { archived: false, sort: 1 }, $unset: { googleTaskOrderBaseline: '', googleTaskParentBaseline: '' },
      });
      await Cards.rawCollection().updateOne({ _id: unselected._id }, {
        $set: { sort: 2 }, $unset: { googleTaskOrderBaseline: '', googleTaskParentBaseline: '' },
      });
      task.position = '0001';
      const enableScope = async (type, id) => {
        const [settings] = await as(() => Meteor.server.method_handlers.getScopedSyncSettings.apply(context, [type, id]));
        scopeKeys.push(settings.key);
        await as(() => Meteor.server.method_handlers.setScopedSyncSettings.apply(context, [type, id, listId, {
          key: settings.key, version: settings.version, sourceKey: local.syncSourceKey, token: 'fixture',
          fields: ['title', 'subtasks', 'taskOrder'], archiveCards: false, writeBack: true,
        }]));
      };
      await enableScope('card', local._id);
      assert.equal((await runCard()).error, undefined);
      const scoped = await card('T1');
      assert.ok(scoped.googleTaskOrderBaseline?.since);
      assert.ok(scoped.googleTaskParentBaseline?.since);
      assert.equal((await card('T2')).googleTaskOrderBaseline, undefined);
      assert.equal(moves.length, 2);
      await Cards.rawCollection().updateOne({ _id: local._id }, { $set: { sort: 3 } });
      assert.equal((await runCard()).error, undefined);
      assert.equal(moves.length, 3);
      assert.equal((await card('T2')).sort, 2);
      await Cards.rawCollection().updateOne({ _id: local._id }, { $set: { parentId: unselected._id, parentIds: [unselected._id] } });
      assert.equal((await runCard()).error, undefined);
      assert.equal(moves.at(-1), 'T2');
      assert.equal((await card('T1')).googleTaskParentBaseline.parent, 'T2');

      await enableScope('swimlane', swimlaneId);
      const runSwimlane = () => run({
        targetSwimlane: { swimlaneId, sourceKey: local.syncSourceKey },
        assertConflictAccess: async () => null,
      });
      const confirmedMoves = moves.length;
      assert.equal((await runSwimlane()).error, undefined);
      assert.equal(moves.length, confirmedMoves);
      assert.equal((await card('T1')).googleTaskParentBaseline.parent, 'T2');

      await Cards.rawCollection().updateOne({ _id: local._id }, { $set: { parentId: '', parentIds: [] } });
      assert.equal((await runSwimlane()).error, undefined);
      assert.equal(moves.length, confirmedMoves + 1);
      assert.equal(moves.at(-1), null);
      assert.equal(task.parent, undefined);

      const anchor = await card('T2');
      assert.ok(anchor.googleTaskOrderBaseline?.since);
      await Cards.rawCollection().updateOne({ _id: anchor._id }, { $set: { sort: (await card('T1')).sort - 1 } });
      assert.equal((await runSwimlane()).error, undefined);
      assert.equal(moves.length, confirmedMoves + 2);
      assert.equal(other.position, '0001');

      const setArchive = async (at, remote = false) => Cards.rawCollection().updateOne({ _id: local._id }, {
        $set: { archived: true, archivedAt: at, ...(remote ? { syncArchivedFromSourceAt: at } : {}) },
      });
      const restore = async () => Cards.rawCollection().updateOne({ _id: local._id }, { $set: { archived: false } });
      const originalArchive = new Date(Date.now() - 60000);
      for (const [type, id, runScope] of [['card', local._id, runCard], ['swimlane', swimlaneId, runSwimlane]]) {
        const canRun = () => as(() => Meteor.server.method_handlers.canRunScopedSync.call(context, type, id));
        await setArchive(originalArchive);
        await runScope();
        assert.equal(writes.length, 3);

        await restore();
        const [settings] = await as(() => Meteor.server.method_handlers.getScopedSyncSettings.apply(context, [type, id]));
        await as(() => Meteor.server.method_handlers.setScopedSyncSettings.apply(context, [type, id, listId, {
          key: settings.key, version: settings.version, fields: ['title', 'subtasks', 'taskOrder'],
          archiveCards: false, writeBack: true, googleTasksCompletionWriteBack: true,
        }]));
        await setArchive(originalArchive);
        await runScope();
        assert.equal(writes.length, 3);

        await setArchive(new Date(), true);
        await runScope();
        assert.equal(writes.length, 3);
        await Cards.rawCollection().updateOne({ _id: local._id }, { $unset: { syncArchivedFromSourceAt: '' } });
        await setArchive(new Date());
        assert.equal(await canRun(), true);
        const etag = task.etag;
        delete task.etag;
        assert.equal((await runScope()).error, undefined);
        assert.equal(writes.length, 3);
        assert.equal((await card('T1')).syncClosedByWeKan, undefined);
        task.etag = etag;
        rejectCompletion = true;
        assert.match((await runScope()).error, /precondition failed/);
        rejectCompletion = false;
        assert.equal((await card('T1')).syncClosedByWeKan, undefined);
        await restore();
        assert.equal((await runScope()).error, undefined);
        assert.equal(task.status, 'completed');
        assert.equal(writes.length, 3);

        task.status = 'needsAction';
        await setArchive(new Date());
        assert.equal((await runScope()).error, undefined);
        assert.equal((await runScope()).error, undefined);
        assert.equal(writes.length, 4);
        assert.deepEqual(writes.at(-1), { status: 'completed' });
        assert.equal((await card('T1')).syncClosedByWeKan, true);
        await restore();
        assert.equal((await runScope()).error, undefined);
        assert.equal((await runScope()).error, undefined);
        assert.equal(writes.length, 5);
        assert.deepEqual(writes.at(-1), { status: 'needsAction' });
        assert.equal((await card('T1')).syncClosedByWeKan, undefined);
        assert.equal(other.status, 'needsAction');
        writes.splice(3);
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
