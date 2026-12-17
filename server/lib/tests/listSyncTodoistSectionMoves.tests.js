import assert from 'node:assert/strict';
import { DDP } from 'meteor/ddp';
import { Meteor } from 'meteor/meteor';
import { Random } from 'meteor/random';
import Boards from '/models/boards';
import Cards from '/models/cards';
import Lists from '/models/lists';
import Swimlanes from '/models/swimlanes';
import ListSyncCredentials from '/models/listSyncCredentials';
import ListSyncTargets from '/server/lib/listSyncTargets';
import { fetch as fetchTodoist, fetchForSync } from '/models/lib/apiImport/todoistapi';
import { syncOneList } from '/server/listSync';

describe('Todoist mapped section List Sync', function () {
  this.timeout(60000);

  it('moves an imported recurring subtask between same-name sections before the first Sync', async function () {
    if (!Meteor.isAppTest) this.skip();
    const actor = Random.id();
    const invocation = { userId: actor, isSimulation: false, connection: null, setUserId() {}, unblock() {} };
    const as = work => DDP._CurrentMethodInvocation.withValue(invocation, work);
    const call = (name, ...args) => as(() => Meteor.server.method_handlers[name].call(invocation, ...args));
    const project = { id: 'releaseproject', name: 'Release project' };
    const ready = { id: 'ready', name: 'Review', project_id: project.id };
    const done = { id: 'done', name: 'Review', project_id: project.id };
    const parent = { id: 'parent', project_id: project.id, section_id: ready.id, content: 'Release', parent_id: null };
    const recurring = { id: 'recurring', project_id: project.id, section_id: ready.id, content: 'Review notes',
      parent_id: parent.id, deadline: null, due: { date: '2027-01-03', is_recurring: true } };
    recurring.description = 'Source notes';
    const request = async address => {
      const parsed = new URL(address);
      const path = parsed.pathname.replace('/api/v1/', '');
      if (path === 'projects/' + project.id) return project;
      if (path === 'sections') return { results: [ready, done], next_cursor: null };
      if (path === 'tasks/completed/by_completion_date') return { items: [], next_cursor: null };
      assert.equal(path, 'tasks');
      const section = parsed.searchParams.get('section_id');
      const tasks = [parent, recurring].filter(task => !section || task.section_id === section);
      return { results: structuredClone(tasks), next_cursor: null };
    };
    const credentials = { token: 'fixture' };
    const snapshot = await fetchTodoist(credentials, project.id, request);
    const listIds = [];
    let boardId;
    try {
      await Meteor.users.rawCollection().insertOne({ _id: actor, username: 'todoist-' + actor, profile: {} });
      boardId = await call('importBoard', snapshot, { apiImportProject: project.id }, 'todoistapi', undefined);
      const read = id => Cards.rawCollection().findOne({ boardId, syncExternalId: id });
      const original = await read(recurring.id);
      assert.equal(original.dueAt.toISOString(), '2027-01-03T00:00:00.000Z');
      const parentCard = await read(parent.id);
      assert.equal(original.parentId, parentCard._id);
      for (const [title, section] of [['Review', 'ready'], ['Review (2)', 'done']]) {
        const list = await Lists.findOneAsync({ boardId, title });
        listIds.push(list._id);
        const source = await call('listSyncImportSource', list._id);
        assert.equal(source.projectKey, project.id + '/' + section);
        await call('setListSyncSource', list._id, {
          type: 'todoistapi', ...credentials, projectKey: source.projectKey,
          fields: ['title', 'description', 'dueDate', 'subtasks'],
        });
      }
      assert.equal(original.listId, listIds[0]);
      await Cards.rawCollection().updateOne({ _id: original._id }, { $set: { description: 'Local note' } });
      recurring.section_id = done.id;
      recurring.content = 'Published notes';
      recurring.due.date = '2027-01-10';
      const fetchers = { todoistapi: source => fetchForSync(credentials, source.projectKey, request, source.fields) };
      for (const listId of listIds) {
        const result = await as(async () => syncOneList(await Lists.findOneAsync(listId), {
          fetchers, writeBackIo: { request }, assertConflictAccess: async () => null,
        }));
        assert.equal(result.created, 0, JSON.stringify(result));
      }
      const moved = await read(recurring.id);
      assert.equal(moved._id, original._id);
      assert.equal(moved.listId, listIds[1]);
      assert.equal(moved.title, recurring.content);
      assert.equal(moved.description, 'Local note');
      assert.equal(moved.dueAt.toISOString(), '2027-01-10T00:00:00.000Z');
      assert.equal(moved.parentId, parentCard._id);
      assert.equal(await Cards.rawCollection().countDocuments({ boardId }), 2);
    } finally {
      if (boardId) {
        await ListSyncTargets.rawCollection().deleteMany({ listId: { $in: listIds } });
        await ListSyncCredentials.rawCollection().deleteMany({ listId: { $in: listIds } });
        await Cards.rawCollection().deleteMany({ boardId });
        await Lists.rawCollection().deleteMany({ boardId });
        await Swimlanes.rawCollection().deleteMany({ boardId });
        await Boards.rawCollection().deleteOne({ _id: boardId });
      }
      await Meteor.users.rawCollection().deleteOne({ _id: actor });
    }
  });

  it('moves recurring tasks and archives only confirmed completions', async function () {
    if (!Meteor.isAppTest) this.skip();
    const [actor, boardId, lane, readyList, doneList] = Array.from({ length: 5 }, () => Random.id());
    const inboxList = Random.id();
    const listIds = [readyList, doneList, inboxList];
    const invocation = { userId: actor, isSimulation: false, connection: null, setUserId() {}, unblock() {} };
    const as = work => DDP._CurrentMethodInvocation.withValue(invocation, work);
    const project = { id: 'releaseproject', name: 'Release project' };
    const ready = { id: 'ready', name: 'Review', project_id: project.id };
    const done = { id: 'done', name: 'Review', project_id: project.id };
    const parent = { id: 'parent', project_id: project.id, section_id: ready.id, content: 'Release', parent_id: null };
    const recurring = { id: 'recurring', project_id: project.id, section_id: ready.id, content: 'Review notes',
      parent_id: parent.id, deadline: null, due: { date: '2027-01-03', is_recurring: true } };
    const finished = { id: 'finished', project_id: project.id, section_id: ready.id, content: 'One-time task', parent_id: null };
    const reopened = { id: 'reopened', project_id: project.id, section_id: ready.id, content: 'Reopened task', parent_id: null };
    const receipts = [];
    let visible = true;
    let finishedActive = true;
    let reopenedVisible = true;
    const url = 'https://api.todoist.com';
    const request = async (address, options) => {
      const parsed = new URL(address);
      assert.equal(parsed.origin, url);
      assert.equal(options.headers.Authorization, 'Bearer fixture');
      const path = parsed.pathname.replace('/api/v1/', '');
      if (path === 'projects/' + project.id) return project;
      if (path === 'sections') return { results: [ready, done], next_cursor: null };
      if (path === 'tasks/completed/by_completion_date') {
        return { items: receipts.filter(row => !parsed.searchParams.has('section_id') || row.section_id === parsed.searchParams.get('section_id')), next_cursor: null };
      }
      if (path === 'tasks/finished') throw Object.assign(new Error('Task is completed'), { status: 404 });
      if (path === 'tasks/reopened') return reopened;
      assert.equal(path, 'tasks');
      const active = [parent, ...(visible ? [recurring] : []), ...(finishedActive ? [finished] : []), ...(reopenedVisible ? [reopened] : [])];
      return { results: active.filter(row => !parsed.searchParams.has('section_id') || row.section_id === parsed.searchParams.get('section_id')), next_cursor: null };
    };
    const fetchers = { todoistapi: (source, credential) => fetchForSync(credential, source.projectKey, request, source.fields) };
    const run = (listId, options = {}) => as(async () => syncOneList(await Lists.findOneAsync(listId), {
      fetchers, writeBackIo: { request }, assertConflictAccess: async () => null, ...options,
    }));
    const rows = () => Cards.rawCollection().find({ boardId, syncExternalId: recurring.id }).toArray();
    const card = id => Cards.rawCollection().findOne({ _id: id });
    try {
      await Meteor.users.rawCollection().insertOne({ _id: actor, username: 'todoist-' + actor, profile: {} });
      await Boards.rawCollection().insertOne({ _id: boardId, title: 'State mappings', permission: 'private', archived: false,
        members: [{ userId: actor, isAdmin: true, isActive: true }] });
      await Swimlanes.rawCollection().insertOne({ _id: lane, boardId, title: 'Work', archived: false, sort: 0 });
      for (const [listId, section] of [[readyList, ready], [doneList, done], [inboxList, { id: '~' }]]) {
        await Lists.rawCollection().insertOne({ _id: listId, boardId, swimlaneId: lane, title: listId, archived: false, sort: 0 });
        const projectKey = project.id + '/' + section.id;
        await as(() => Meteor.server.method_handlers.setListSyncSource.call(invocation, listId, {
          type: 'todoistapi', url, projectKey, token: 'fixture', fields: ['title', 'dueDate', 'subtasks'], archiveCards: true,
        }));
      }
      const initial = await run(readyList);
      assert.equal(initial.created, 4, JSON.stringify(initial));
      const [original] = await rows();
      assert.ok(original.syncParentId);
      assert.equal(original.dueAt.toISOString().slice(0, 10), '2027-01-03');
      await Cards.rawCollection().updateOne({ _id: original._id }, { $set: { description: 'Local note' } });

      const completed_at = new Date(Date.now() - 60000).toISOString();
      receipts.push(...[recurring, finished, reopened].map(task => ({ ...task, completed_at })));
      done.name = 'Published';
      recurring.section_id = done.id;
      recurring.due = { ...recurring.due, date: '2027-01-10' };
      reopened.section_id = done.id;
      reopenedVisible = false;
      finishedActive = false;
      const source = await run(readyList);
      assert.equal(source.archived, 1, JSON.stringify(source));
      assert.equal((await card(original._id)).listId, readyList);
      assert.equal((await card(original._id)).archived, false);
      assert.equal((await Cards.rawCollection().findOne({ boardId, syncExternalId: finished.id })).archived, true);
      assert.equal((await Cards.rawCollection().findOne({ boardId, syncExternalId: reopened.id })).archived, false);

      visible = false;
      assert.equal((await run(doneList)).created, 0);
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
      assert.equal(current.syncSourceKey, JSON.stringify(['todoistapi', url, project.id + '/done']));
      assert.equal(current.description, 'Local note');
      assert.equal(current.dueAt.toISOString().slice(0, 10), '2027-01-10');
      assert.equal(current.parentId, original.syncParentId);
      assert.equal((await run(doneList)).moved, undefined);

      recurring.section_id = ready.id;
      const returned = await run(readyList, { scheduled: true });
      assert.equal(returned.moved, 1, JSON.stringify(returned));
      assert.equal((await card(original._id)).listId, readyList);
      recurring.section_id = null;
      await run(readyList);
      assert.equal((await run(inboxList)).moved, 1);
      const unsectioned = await card(original._id);
      assert.equal(unsectioned.listId, inboxList);
      assert.equal(unsectioned.description, 'Local note');
      assert.equal(unsectioned.parentId, original.syncParentId);
      recurring.section_id = done.id;
      await run(inboxList);
      assert.equal((await run(doneList)).moved, 1);
      assert.equal((await card(original._id)).listId, doneList);
    } finally {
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
