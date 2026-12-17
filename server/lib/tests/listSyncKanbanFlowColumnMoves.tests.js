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
import { fetch as fetchBoard, fetchForSync } from '/models/lib/apiImport/kanbanflow';
import { syncOneList } from '/server/listSync';

const { apiSyncCredentials } = require('/models/lib/apiSyncSources');

describe('KanbanFlow mapped column List Sync', function () {
  this.timeout(60000);

  it('moves a renamed imported task from a continuation page on first Sync', async function () {
    if (!Meteor.isAppTest) this.skip();
    const actor = Random.id();
    const invocation = { userId: actor, isSimulation: false, connection: null, setUserId() {}, unblock() {} };
    const as = work => DDP._CurrentMethodInvocation.withValue(invocation, work);
    const call = (name, ...args) => as(() => Meteor.server.method_handlers[name].call(invocation, ...args));
    const board = { _id: 'release', name: 'Release project',
      columns: [{ uniqueId: 'ready', name: 'Review' }, { uniqueId: 'done', name: 'Review' }],
      swimlanes: [{ uniqueId: 'a', name: 'Alpha' }, { uniqueId: 'b', name: 'Beta' }] };
    const task = { _id: 'work', name: 'Release notes', description: '' };
    let moved = false;
    let pages = 0;
    const request = async address => {
      const { pathname, searchParams } = new URL(address);
      if (pathname === '/api/v1/board') return board;
      if (pathname === '/api/v1/users' || pathname.endsWith('/comments')) return [];
      assert.equal(pathname, '/api/v1/tasks');
      if (searchParams.has('startTaskId')) {
        assert.equal(searchParams.get('columnId'), 'done');
        assert.equal(searchParams.get('swimlaneId'), 'b');
        assert.equal(searchParams.get('startTaskId'), task._id);
        pages++;
        return [{ columnId: 'done', swimlaneId: 'b', tasks: [{ ...task }] }];
      }
      return [
        { columnId: 'ready', swimlaneId: 'b', tasks: moved ? [] : [{ ...task }] },
        { columnId: 'done', swimlaneId: 'a', tasks: [{ _id: 'other', name: 'Other lane' }] },
        { columnId: 'done', swimlaneId: 'b', tasks: [{ _id: 'first', name: 'First page' }],
          tasksLimited: moved, nextTaskId: task._id },
      ];
    };
    const snapshot = await fetchBoard({ token: 'fixture' }, board._id, request);
    let boardId;
    const listIds = [];
    try {
      await Meteor.users.rawCollection().insertOne({ _id: actor, username: 'kf-' + actor, profile: {} });
      boardId = await call('importBoard', snapshot, { apiImportProject: board._id }, 'kanbanflow', undefined);
      const lists = await Lists.rawCollection().find({ boardId }).toArray();
      const mappings = board.columns.map(({ uniqueId }) => {
        const listId = lists.find(row => row.importSyncStatus?.statusId === uniqueId)._id;
        listIds.push(listId);
        return { listId, projectKey: board._id + '/' + uniqueId };
      });
      const results = await call('configureBoardSync', boardId, {
        type: 'kanbanflow', url: '', projectKey: '', token: 'fixture', username: '',
      }, mappings);
      assert.deepEqual(results, listIds.map(listId => ({ listId, status: 'list-sync-enabled' })));
      const original = await Cards.rawCollection().findOne({ boardId, syncExternalId: task._id });
      assert.equal(original.listId, listIds[0]);
      const scope = { boardId, cardId: original._id };
      const checklistId = Random.id();
      await Checklists.rawCollection().insertOne({ ...scope, _id: checklistId, title: 'Local checklist', sort: 0 });
      await ChecklistItems.rawCollection().insertOne({ ...scope, _id: Random.id(), checklistId, title: 'Local step', sort: 0, isFinished: true });
      moved = true;
      task.name = 'Published notes';
      task.description = 'Updated upstream';
      const fetchers = { kanbanflow: (source, credential) =>
        fetchForSync(apiSyncCredentials(source.type, source, credential), source.projectKey, request, source.fields) };
      const run = listId => as(async () => syncOneList(await Lists.findOneAsync(listId), { fetchers }));
      const origin = await run(listIds[0]);
      assert.equal(origin.archived, 0, JSON.stringify(origin));
      assert.equal(pages, 0);
      const destination = await run(listIds[1]);
      assert.equal(destination.moved, 1, JSON.stringify(destination));
      assert.equal(pages, 1);
      const current = await Cards.rawCollection().findOne({ _id: original._id });
      assert.equal(current.listId, listIds[1]);
      assert.equal(current.title, task.name);
      assert.equal(current.description, task.description);
      assert.equal(current.swimlaneId, original.swimlaneId);
      assert.equal(await Cards.rawCollection().countDocuments({ boardId }), 3);
      assert.equal(await ChecklistItems.rawCollection().countDocuments({ ...scope, checklistId, isFinished: true }), 1);
    } finally {
      await ListSyncTargets.rawCollection().deleteMany({ listId: { $in: listIds } });
      await ListSyncCredentials.rawCollection().deleteMany({ listId: { $in: listIds } });
      if (boardId) {
        for (const collection of [ChecklistItems, Checklists, Cards, Lists, Swimlanes]) {
          await collection.rawCollection().deleteMany({ boardId });
        }
        await Boards.rawCollection().deleteOne({ _id: boardId });
      }
      await Meteor.users.rawCollection().deleteOne({ _id: actor });
    }
  });

  it('moves a task by board and column ID while keeping its local checklist', async function () {
    if (!Meteor.isAppTest) this.skip();
    const [actor, boardId, lane, readyList, doneList] = Array.from({ length: 5 }, () => Random.id());
    const listIds = [readyList, doneList];
    const invocation = { userId: actor, isSimulation: false, connection: null, setUserId() {}, unblock() {} };
    const as = work => DDP._CurrentMethodInvocation.withValue(invocation, work);
    const columns = [{ uniqueId: 'ready', name: 'Review' }, { uniqueId: 'done', name: 'Review' }];
    const board = { _id: 'release', name: 'Release project', columns };
    const task = { _id: 'work', name: 'Release notes', columnId: 'ready', description: '' };
    let visible = true;
    const request = async (address, options) => {
      const target = new URL(address);
      assert.equal(target.origin, 'https://kanbanflow.com');
      assert.equal(options.headers.Authorization, 'Basic ' + Buffer.from('apiToken:fixture').toString('base64'));
      if (target.pathname === '/api/v1/board') return board;
      if (target.pathname === '/api/v1/users' || target.pathname === '/api/v1/tasks/work/comments') return [];
      assert.equal(target.pathname, '/api/v1/tasks');
      return columns.map(({ uniqueId }) => ({
        columnId: uniqueId, tasksLimited: false, tasks: visible && task.columnId === uniqueId ? [task] : [],
      }));
    };
    const fetchers = { kanbanflow: (source, credential) =>
      fetchForSync(apiSyncCredentials(source.type, source, credential), source.projectKey, request, source.fields) };
    const run = listId => as(async () => syncOneList(await Lists.findOneAsync(listId), { fetchers }));
    const rows = () => Cards.rawCollection().find({ boardId, syncExternalId: task._id }).toArray();
    try {
      await Meteor.users.rawCollection().insertOne({ _id: actor, username: 'kanbanflow-' + actor, profile: {} });
      await Boards.rawCollection().insertOne({ _id: boardId, title: 'Column mappings', permission: 'private', archived: false,
        members: [{ userId: actor, isAdmin: true, isActive: true }] });
      await Swimlanes.rawCollection().insertOne({ _id: lane, boardId, title: 'Work', archived: false, sort: 0 });
      for (const listId of listIds) {
        await Lists.rawCollection().insertOne({ _id: listId, boardId, swimlaneId: lane, title: listId, archived: false, sort: 0 });
      }
      const mappings = listIds.map((listId, index) => ({ listId, projectKey: board._id + '/' + columns[index].uniqueId }));
      assert.deepEqual(await as(() => Meteor.server.method_handlers.configureBoardSync.call(invocation, boardId, {
        type: 'kanbanflow', url: '', projectKey: '', token: 'fixture', username: '',
      }, mappings)), listIds.map(listId => ({ listId, status: 'list-sync-enabled' })));
      assert.equal((await run(readyList)).created, 1);
      const [original] = await rows();
      const scope = { boardId, cardId: original._id };
      const checklistId = Random.id();
      const itemId = Random.id();
      await Checklists.rawCollection().insertOne({ ...scope, _id: checklistId, title: 'Local checklist', sort: 0 });
      await ChecklistItems.rawCollection().insertOne({ ...scope, _id: itemId, checklistId, title: 'Local step', sort: 0, isFinished: true });
      task.columnId = 'done';
      task.name = 'Published notes';
      visible = false;
      assert.equal((await run(readyList)).archived, 0);
      assert.equal((await run(doneList)).created, 0);
      assert.equal((await rows())[0].listId, readyList);
      visible = true;
      const moved = await run(doneList);
      assert.equal(moved.moved, 1, JSON.stringify(moved));
      const [current, extra] = await rows();
      assert.equal(extra, undefined);
      assert.equal(current._id, original._id);
      assert.equal(current.listId, doneList);
      assert.equal(current.title, task.name);
      assert.equal((await ChecklistItems.rawCollection().findOne({ ...scope, _id: itemId })).isFinished, true);
      assert.equal(await Checklists.rawCollection().countDocuments(scope), 1);
      assert.equal(await ChecklistItems.rawCollection().countDocuments(scope), 1);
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
  });
});
