import assert from 'node:assert/strict';
import { DDP } from 'meteor/ddp';
import { Meteor } from 'meteor/meteor';
import { MongoInternals } from 'meteor/mongo';
import { Random } from 'meteor/random';
import Boards from '/models/boards';
import Cards from '/models/cards';
import CardComments from '/models/cardComments';
import Lists from '/models/lists';
import Swimlanes from '/models/swimlanes';
import ListSyncCredentials from '/models/listSyncCredentials';
import ListSyncTargets from '/server/lib/listSyncTargets';
import { withListSyncLease } from '/server/lib/listSyncLease';
import { fetch as fetchAzure, azureStateKey, fetchForSync } from '/models/lib/apiImport/azuredevopsapi';
import { syncOneList } from '/server/listSync';

describe('Azure DevOps mapped state List Sync', function () {
  this.timeout(60000);

  const project = { id: '00000000-0000-4000-8000-000000000001', name: 'Engineering' };
  const sourceUrl = 'https://dev.azure.com/example';
  const target = (type, state) => project.id + '/' + azureStateKey(type, state);
  const item = (id, name, extra = {}) => ({ id, fields: {
    'System.Title': name, 'System.TeamProject': project.name, 'System.WorkItemType': 'Task', 'System.State': 'Review',
    ...extra,
  } });
  const workItemTypes = [
    { name: 'Task', states: [{ name: 'Review', category: 'InProgress' }, { name: 'QA', category: 'InProgress' }, { name: 'Ready to ship', category: 'Completed' }] },
    { name: 'Bug', states: [{ name: 'Review', category: 'InProgress' }] },
  ];

  it('keeps local edits during a state change before the first Sync', async function () {
    if (!Meteor.isAppTest) this.skip();
    const actor = Random.id();
    const invocation = { userId: actor, isSimulation: false, connection: null, setUserId() {}, unblock() {} };
    const as = work => DDP._CurrentMethodInvocation.withValue(invocation, work);
    const call = (name, ...args) => as(() => Meteor.server.method_handlers[name].call(invocation, ...args));
    const moving = item(10, 'Moving task', { 'System.Description': 'Remote text', 'System.Tags': 'Planning',
      'Microsoft.VSTS.Scheduling.CompletedWork': 2,
      'Microsoft.VSTS.Scheduling.DueDate': '2026-12-15T00:00:00Z' });
    const items = [moving, item(11, 'Destination', { 'System.State': 'Ready to ship' })];
    const request = async address => {
      const path = new URL(address).pathname;
      if (path.endsWith('/projects/' + project.id)) return project;
      if (path.endsWith('/wiql')) {
        return { asOf: '2026-12-10T00:00:00Z', workItems: items.map(({ id }) => ({ id })) };
      }
      if (path.endsWith('/workitemsbatch')) return { value: items };
      if (path.endsWith('/workitemtypes')) return { value: workItemTypes };
      assert.fail('Unexpected Azure DevOps request');
    };
    const credentials = { url: sourceUrl, token: 'fixture' };
    const snapshot = await fetchAzure(credentials, project.id, request);
    const fields = ['title', 'description', 'dueDate', 'dueComplete', 'labels', 'spentTime'];
    let boardId;
    const listIds = [];
    try {
      await Meteor.users.rawCollection().insertOne({ _id: actor, username: 'azure-' + actor, profile: {} });
      boardId = await call('importBoard', snapshot, {
        apiImportProject: project.id, apiImportUrl: sourceUrl,
      }, 'azuredevopsapi', undefined);
      const read = id => Cards.rawCollection().findOne({ boardId, syncExternalId: String(id) });
      const original = await read(10);
      assert.equal(original.dueAt.toISOString(), '2026-12-15T00:00:00.000Z');
      assert.equal(original.labelIds.length, 1);
      const destination = await read(11);
      for (const [card, state] of [[original, 'Review'], [destination, 'Ready to ship']]) {
        const { listId } = card;
        listIds.push(listId);
        const source = await call('listSyncImportSource', listId);
        assert.equal(source.projectKey, target('Task', state));
        await call('setListSyncSource', listId, { type: 'azuredevopsapi', ...credentials, projectKey: source.projectKey, fields });
      }
      const local = { _id: Random.id(), name: 'Local', color: 'green' };
      await Boards.rawCollection().updateOne({ _id: boardId }, { $push: { labels: local } });
      await Cards.rawCollection().updateOne({ _id: original._id }, {
        $set: { description: 'Local note' }, $push: { labelIds: local._id },
      });
      moving.fields['System.State'] = 'Ready to ship';
      moving.fields['System.Title'] = 'Renamed';
      moving.fields['System.Tags'] = 'Release';
      moving.fields['Microsoft.VSTS.Scheduling.DueDate'] = null;
      moving.fields['Microsoft.VSTS.Scheduling.CompletedWork'] = 3;
      const fetchers = { azuredevopsapi: config => fetchForSync(credentials, config.projectKey, request) };
      for (const listId of listIds) {
        const result = await as(async () => syncOneList(await Lists.findOneAsync(listId), {
          fetchers, assertConflictAccess: async () => null,
        }));
        assert.equal(result.created, 0, JSON.stringify(result));
      }
      const moved = await read(10);
      assert.equal(moved._id, original._id);
      assert.equal(moved.listId, destination.listId);
      assert.equal(moved.title, 'Renamed');
      assert.equal(moved.description, 'Local note');
      assert.ok(!moved.dueAt);
      assert.equal(moved.spentTime, 3);
      assert.equal(moved.dueComplete, true);
      const board = await Boards.findOneAsync(boardId);
      assert.deepEqual(board.labels.filter(l => moved.labelIds.includes(l._id)).map(l => l.name).sort(), ['Local', 'Release']);
      assert.equal(await Cards.rawCollection().countDocuments({ boardId }), 2);
    } finally {
      for (const listId of listIds) {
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

  it('moves an existing card between confirmed states and preserves inaccessible and local data', async function () {
    if (!Meteor.isAppTest) this.skip();
    const boardId = Random.id();
    const actor = Random.id();
    const limited = Random.id();
    const lane = Random.id();
    const destinationLane = Random.id();
    const activeList = Random.id();
    const doneList = Random.id();
    const bugList = Random.id();
    const qaList = Random.id();
    const listIds = [activeList, doneList, bugList, qaList];
    const operations = MongoInternals.defaultRemoteCollectionDriver().mongo.db.collection('listSyncOperations');
    const context = userId => ({ userId, isSimulation: false, connection: null, setUserId() {}, unblock() {} });
    const as = (userId, work) => DDP._CurrentMethodInvocation.withValue(context(userId), work);
    const moving = item(10, 'Moving task', { 'System.Description': 'Remote text', 'System.Parent': 11,
      'Microsoft.VSTS.Scheduling.DueDate': '2026-12-15T00:00:00Z' });
    const parent = item(11, 'Parent');
    const hidden = item(12, 'Eventually inaccessible');
    const archived = item(13, 'Locally archived');
    let items = [moving, parent, hidden, archived];
    let fetchStarted;
    let waitForFetch;
    const request = async address => {
      const path = new URL(address).pathname;
      if (path.endsWith('/projects/' + project.id)) return project;
      if (path.endsWith('/wiql')) {
        fetchStarted?.();
        if (waitForFetch) await waitForFetch;
        return { asOf: '2026-12-10T00:00:00Z', workItems: items.map(({ id }) => ({ id })) };
      }
      if (path.endsWith('/workitemsbatch')) return { value: items };
      if (path.endsWith('/workitemtypes')) return { value: workItemTypes };
      assert.fail('Unexpected Azure DevOps request');
    };
    const fetchers = { azuredevopsapi: (source, credential) =>
      fetchForSync({ ...credential, url: source.url }, source.projectKey, request) };
    const sync = (listId, options = {}, userId = actor) => as(userId, async () =>
      syncOneList(await Lists.findOneAsync(listId), { fetchers, assertConflictAccess: async () => null, ...options }));
    const rows = externalId => Cards.rawCollection().find({ boardId, syncExternalId: String(externalId) }).toArray();
    const one = async id => {
      const cards = await rows(id);
      assert.equal(cards.length, 1, 'a work item has a single linked card');
      return cards[0];
    };
    try {
      await Meteor.users.rawCollection().insertMany([
        { _id: actor, username: 'azure-admin-' + actor, profile: {} },
        { _id: limited, username: 'azure-member-' + limited, profile: {} },
      ]);
      await Boards.rawCollection().insertOne({ _id: boardId, title: 'State mappings', permission: 'private', archived: false,
        members: [{ userId: actor, isAdmin: true, isActive: true }, { userId: limited, isAdmin: false, isActive: true }] });
      await Swimlanes.rawCollection().insertMany([
        { _id: lane, boardId, title: 'Work', archived: false, sort: 0 },
        { _id: destinationLane, boardId, title: 'Release', archived: false, sort: 1 },
      ]);
      for (const [listId, swimlaneId, title, sourceTarget] of [
        [activeList, lane, 'Task review', target('Task', 'Review')],
        [doneList, destinationLane, 'Ready to ship', target('Task', 'Ready to ship')],
        [bugList, lane, 'Bug review', target('Bug', 'Review')],
        [qaList, lane, 'QA', target('Task', 'QA')],
      ]) {
        await Lists.rawCollection().insertOne({ _id: listId, boardId, swimlaneId, title, archived: false, sort: 0 });
        const invocation = context(actor);
        await as(actor, () => Meteor.server.method_handlers.setListSyncSource.call(invocation, listId, {
          type: 'azuredevopsapi', url: sourceUrl, projectKey: sourceTarget, token: 'fixture',
          fields: ['title', 'description', 'dueDate', 'dueComplete', 'labels', 'subtasks'],
        }));
      }

      assert.equal((await sync(activeList)).created, 4);
      const original = await one(10);
      const originalParent = await one(11);
      const originalHidden = await one(12);
      const originallyArchived = await one(13);
      assert.equal(original.parentId, originalParent._id);
      await Cards.rawCollection().updateOne({ _id: original._id }, { $set: { description: 'Local note' } });
      await Cards.rawCollection().updateOne({ _id: originallyArchived._id }, { $set: { archived: true, archivedAt: new Date() } });
      await CardComments.rawCollection().insertOne({ _id: Random.id(), cardId: original._id, boardId,
        userId: actor, text: 'Keep this comment', createdAt: new Date() });

      items = items.filter(row => row.id !== hidden.id);
      moving.fields['System.State'] = 'Ready to ship';
      moving.fields['System.Title'] = 'Ready for release';
      moving.fields['System.Tags'] = 'Release; Build';
      moving.fields['Microsoft.VSTS.Scheduling.DueDate'] = '2026-12-17T00:00:00Z';
      archived.fields['System.State'] = 'Ready to ship';
      assert.equal((await sync(activeList)).archived, 0);
      assert.equal((await one(12))._id, originalHidden._id);
      assert.equal((await one(12)).archived, false);

      await Lists.rawCollection().updateOne({ _id: activeList }, { $set: { roleExceptions: { normal: { write: false } } } });
      assert.equal((await sync(doneList, {}, limited)).created, 0);
      assert.equal((await one(10)).listId, activeList);
      await Lists.rawCollection().updateOne({ _id: activeList }, { $unset: { roleExceptions: '' } });

      await Swimlanes.rawCollection().updateOne({ _id: destinationLane }, { $set: { archived: true } });
      for (const options of [{ dryRun: true }, {}]) {
        await assert.rejects(sync(doneList, options), error =>
          error.error === 'sync-settings-changed' && /destination swimlane/.test(error.reason));
        assert.equal((await one(10)).listId, activeList);
      }
      // With no list-specific swimlane, each card falls back to its own.
      // The first card has an active destination and the second does not.
      await Lists.rawCollection().updateOne({ _id: doneList }, { $unset: { swimlaneId: '' } });
      await Cards.rawCollection().updateOne({ _id: originalParent._id }, { $set: { swimlaneId: destinationLane } });
      parent.fields['System.State'] = 'Ready to ship';
      await assert.rejects(sync(doneList), error =>
        error.error === 'sync-settings-changed' && /destination swimlane/.test(error.reason));
      assert.equal((await one(10)).listId, activeList);
      assert.equal((await one(11)).listId, activeList);
      parent.fields['System.State'] = 'Review';
      await Cards.rawCollection().updateOne({ _id: originalParent._id }, { $set: { swimlaneId: lane } });
      await Lists.rawCollection().updateOne({ _id: doneList }, { $set: { swimlaneId: destinationLane } });
      await Swimlanes.rawCollection().updateOne({ _id: destinationLane }, { $set: { archived: false } });

      parent.fields['System.State'] = 'QA';
      assert.equal((await sync(qaList)).moved, 1);
      parent.fields['System.State'] = 'Ready to ship';
      // Try both origins so the regression covers the later group regardless
      // of the order in which the database returns the two cards.
      for (const originId of [activeList, qaList]) {
        await withListSyncLease(originId, async () => {
          assert.match((await sync(doneList)).error, /already running/);
          assert.equal((await one(10)).listId, activeList);
          assert.equal((await one(11)).listId, qaList);
        });
        await operations.insertOne({ _id: originId, state: 'preparing' });
        try {
          for (const options of [{ dryRun: true }, {}]) {
            assert.match((await sync(doneList, options)).error, /stored list Sync is pending/);
            assert.equal((await one(10)).listId, activeList);
            assert.equal((await one(11)).listId, qaList);
          }
        } finally {
          await operations.deleteOne({ _id: originId });
        }
      }
      parent.fields['System.State'] = 'Review';
      assert.equal((await sync(activeList)).moved, 1);

      const preview = await sync(doneList, { dryRun: true });
      assert.equal(preview.preview.created, 0);
      assert.equal(preview.preview.items.length, 1);
      assert.equal(preview.preview.items[0].action, 'update');
      for (const field of ['list', 'title', 'dueDate', 'labels']) assert.ok(preview.preview.items[0].fields.includes(field), field);
      assert.equal((await one(10)).listId, activeList);

      let unblock;
      const started = new Promise(resolve => { fetchStarted = resolve; });
      waitForFetch = new Promise(resolve => { unblock = resolve; });
      const inFlight = sync(doneList);
      await started;
      try {
        assert.match((await sync(activeList)).error, /already running/);
      } finally {
        fetchStarted = null;
        waitForFetch = null;
        unblock();
      }
      const result = await inFlight;
      assert.equal(result.error, undefined, JSON.stringify(result));
      assert.equal(result.created, 0);
      assert.equal(result.moved, 1);
      const moved = await one(10);
      assert.equal(moved._id, original._id);
      assert.equal(moved.listId, doneList);
      assert.equal(moved.swimlaneId, destinationLane);
      assert.equal(moved.parentId, originalParent._id);
      assert.equal(moved.description, 'Local note');
      assert.equal(moved.title, 'Ready for release');
      assert.equal(moved.dueAt.toISOString(), '2026-12-17T00:00:00.000Z');
      assert.equal(moved.dueComplete, true);
      const board = await Boards.rawCollection().findOne({ _id: boardId });
      assert.deepEqual(board.labels.filter(label => moved.labelIds.includes(label._id)).map(label => label.name).sort(), ['Build', 'Release']);
      assert.equal(await CardComments.rawCollection().countDocuments({ cardId: original._id, text: 'Keep this comment' }), 1);
      assert.equal((await one(13)).listId, activeList);
      assert.equal((await one(13)).archived, true);
      assert.equal((await sync(doneList)).moved, undefined);

      moving.fields['System.WorkItemType'] = 'Bug';
      moving.fields['System.State'] = 'Review';
      assert.equal((await sync(bugList)).moved, 1);
      assert.equal((await one(10)).listId, bugList);
      assert.equal((await one(10))._id, original._id);

      moving.fields['System.WorkItemType'] = 'Task';
      const scheduledMove = await sync(activeList, { scheduled: true });
      assert.equal(scheduledMove.moved, 1, JSON.stringify(scheduledMove));
      assert.equal((await one(10)).listId, activeList);
      assert.equal((await one(10))._id, original._id);
      assert.equal((await one(10)).parentId, originalParent._id);

      const duplicateId = Random.id();
      await Cards.rawCollection().insertOne({ _id: duplicateId, boardId, listId: doneList, swimlaneId: destinationLane,
        archived: false, title: 'Duplicate identity', sort: 0, syncSourceType: 'azuredevopsapi',
        syncSourceKey: original.syncSourceKey, syncExternalId: '10' });
      moving.fields['System.WorkItemType'] = 'Bug';
      const ambiguous = await sync(bugList);
      assert.equal(ambiguous.created, 0);
      assert.equal(ambiguous.moved, undefined);
      assert.deepEqual((await rows(10)).map(card => card._id).sort(), [original._id, duplicateId].sort());
    } finally {
      await CardComments.rawCollection().deleteMany({ boardId });
      await ListSyncTargets.rawCollection().deleteMany({ listId: { $in: listIds } });
      await ListSyncCredentials.rawCollection().deleteMany({ listId: { $in: listIds } });
      await Cards.rawCollection().deleteMany({ boardId });
      await Lists.rawCollection().deleteMany({ boardId });
      await Swimlanes.rawCollection().deleteMany({ boardId });
      await Boards.rawCollection().deleteOne({ _id: boardId });
      await Meteor.users.rawCollection().deleteMany({ _id: { $in: [actor, limited] } });
    }
  });
});
