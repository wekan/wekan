import { withImportedFiles } from './withImportedFiles';
import assert from 'node:assert/strict';
import { DDP } from 'meteor/ddp';
import { Meteor } from 'meteor/meteor';
import { Random } from 'meteor/random';
import Attachments from '/models/attachments';
import Boards from '/models/boards';
import CustomFields from '/models/customFields';
import Cards from '/models/cards';
import Lists from '/models/lists';
import Swimlanes from '/models/swimlanes';
import ListSyncCredentials from '/models/listSyncCredentials';
import ListSyncTargets from '/server/lib/listSyncTargets';
import { fetch as fetchTaiga, fetchForSync } from '/models/lib/apiImport/taiga';
import { syncOneList } from '/server/listSync';

const { apiSyncCredentials } = require('/models/lib/apiSyncSources');

describe('Taiga mapped status List Sync', function () {
  this.timeout(60000);

  it('updates the original imported cards on the first Sync and skips mixed lists', async function () {
    if (!Meteor.isAppTest) this.skip();
    const actor = Random.id();
    const invocation = { userId: actor, isSimulation: false, connection: null, setUserId() {}, unblock() {} };
    const as = work => DDP._CurrentMethodInvocation.withValue(invocation, work);
    const call = (name, ...args) => as(() => Meteor.server.method_handlers[name].call(invocation, ...args));
    const { importedColumnCandidates } = require('/models/lib/importSyncMappings');
    const url = 'https://taiga.example.test';
    const credentials = { url, token: 'fixture' };
    const item = (ref, status, subject) => ({ id: ref, ref, project: 25, subject, status, description: '' });
    const data = {
      projects: { id: 25, name: 'Board', us_statuses: [{ id: 1, name: 'New' }, { id: 2, name: 'Ready' }],
        issue_statuses: [{ id: 3, name: 'Testing' }], epic_statuses: [{ id: 4, name: 'Planned' }] },
      userstories: [item(1, 1, 'Mixed'), item(2, 2, 'Story')],
      tasks: [{ ...item(3, 5, 'Task'), user_story: 1 }],
      issues: [item(4, 3, 'Issue')],
      epics: [item(5, 4, 'Epic')],
    };
    const file = { id: 8, project: 25, object_id: 2, name: 'notes.txt', modified_date: '2026-01-02T03:04:05Z' };
    const request = async address => {
      const target = new URL(address);
      if (target.pathname.endsWith('/attachments')) {
        return target.searchParams.get('object_id') === '2' ? [file] : [];
      }
      return data[target.pathname.split('/')[3]];
    };
    const projectKey = '25';
    const snapshot = await fetchTaiga(credentials, projectKey, request, ['title', 'attachments'], {});
    let boardId;
    let lists = [];
    try {
      await Meteor.users.rawCollection().insertOne({ _id: actor, username: 'taiga-' + actor, profile: {} });
      boardId = await withImportedFiles(() =>
        call('importBoard', snapshot, { apiImportProject: projectKey, attachmentAuth: credentials }, 'taiga', undefined));
      const board = await Boards.rawCollection().findOne({ _id: boardId });
      lists = await Lists.rawCollection().find({ boardId }).toArray();
      const targets = importedColumnCandidates(board.importSyncSource, lists);
      const cards = await Cards.rawCollection().find({ boardId }).toArray();
      assert.equal(cards.length, 5);
      assert.equal(targets.some(list => list._id === cards.find(card => card.title === 'Task').listId), false);
      const mappings = targets.filter(list => cards.some(card => card.listId === list._id)).map(list => ({
        listId: list._id, projectKey: projectKey + '/' + list.importSyncStatus.statusId,
      }));
      assert.equal(mappings.length, 3);
      const results = await call('configureBoardSync', boardId, {
        type: 'taiga', ...credentials, username: '', projectKey: '',
      }, mappings);
      assert.ok(results.every(row => row.status === 'list-sync-enabled'), JSON.stringify(results));
      const story = cards.find(card => card.title === 'Story');
      const copies = () => Attachments.collection.rawCollection().find({ 'meta.cardId': story._id }).toArray();
      const [copy] = await copies();
      assert.equal(copy?.meta.syncUrl, 'userstories/attachments/8');
      assert.equal(copy.meta.taigaSyncSourceKey, story.syncSourceKey);
      assert.equal(copy.meta.taigaSyncRevision, JSON.stringify([file.name, '', file.modified_date]));
      const mapping = mappings.find(row => row.listId === story.listId);
      await call('setListSyncSource', story.listId, {
        type: 'taiga', ...credentials, projectKey: mapping.projectKey, fields: ['title', 'description', 'attachments'],
      });
      assert.deepEqual(story.syncLastSource, { title: 'Story', description: '' });
      await Cards.rawCollection().updateOne({ _id: story._id }, { $set: { description: 'Local note' } });
      data.issues[0].description = 'New issue details';
      for (const resource of ['userstories', 'issues', 'epics']) {
        for (const row of data[resource]) row.subject += ' renamed';
      }
      const fetchers = { taiga: source => fetchForSync(credentials, source.projectKey, request, ['title', 'description', 'attachments']) };
      for (const { listId } of mappings) {
        const original = cards.find(card => card.listId === listId);
        const result = await as(async () => syncOneList(await Lists.findOneAsync(listId), { fetchers }));
        assert.equal(result.created, 0, JSON.stringify(result));
        if (listId === story.listId) {
          assert.equal(result.details.files, 0);
          assert.equal(result.details.failedFiles, 0);
          assert.deepEqual((await copies()).map(row => row._id), [copy._id]);
        }
        assert.equal((await Cards.rawCollection().findOne({ _id: original._id })).title, original.title + ' renamed');
      }
      const current = card => Cards.rawCollection().findOne({ _id: card._id });
      assert.equal((await current(story)).description, 'Local note');
      assert.equal((await current(cards.find(card => card.title === 'Issue'))).description, 'New issue details');
      assert.equal((await current(cards.find(card => card.title === 'Mixed'))).title, 'Mixed');
      assert.equal(await Cards.rawCollection().countDocuments({ boardId }), cards.length);
    } finally {
      const selector = { listId: { $in: lists.map(list => list._id) } };
      await ListSyncTargets.rawCollection().deleteMany(selector);
      await ListSyncCredentials.rawCollection().deleteMany(selector);
      if (boardId) {
        await Attachments.collection.rawCollection().deleteMany({ 'meta.boardId': boardId });
        await CustomFields.rawCollection().deleteMany({ boardIds: boardId });
        await Cards.rawCollection().deleteMany({ boardId });
        await Lists.rawCollection().deleteMany({ boardId });
        await Swimlanes.rawCollection().deleteMany({ boardId });
        await Boards.rawCollection().deleteOne({ _id: boardId });
      }
      await Meteor.users.rawCollection().deleteOne({ _id: actor });
    }
  });

  it('moves a story by stable identity and retains its epic and synced attachment', async function () {
    if (!Meteor.isAppTest) this.skip();
    const [actor, boardId, lane, epicList, openList, closedList] = Array.from({ length: 6 }, () => Random.id());
    const listIds = [epicList, openList, closedList];
    const invocation = { userId: actor, isSimulation: false, connection: null, setUserId() {}, unblock() {} };
    const as = work => DDP._CurrentMethodInvocation.withValue(invocation, work);
    const url = 'https://taiga.example.test';
    const project = { id: 25, name: 'Release project',
      us_statuses: [{ id: 3, name: 'Open' }, { id: 4, name: 'Closed' }],
      epic_statuses: [{ id: 7, name: 'Ready' }] };
    const epic = { id: 80, ref: 61, project: 25, subject: 'Epic', status: 7, description: '' };
    const story = { id: 99, ref: 62, project: 25, subject: 'Release notes', status: 3, description: '',
      epics: [{ id: epic.id, project: { id: project.id } }] };
    const file = { id: 8, project: 25, object_id: story.id, name: 'notes.txt' };
    let visible = true;
    let epicVisible = true;
    let filesVisible = false;
    const request = async (address, options) => {
      const target = new URL(address);
      assert.equal(target.origin, url);
      assert.equal(options.headers.Authorization, 'Bearer fixture');
      if (target.pathname === '/api/v1/projects/25') return project;
      if (target.pathname === '/api/v1/userstories') return visible ? [story] : [];
      if (target.pathname === '/api/v1/epics') return epicVisible ? [epic] : [];
      if (target.pathname === '/api/v1/userstories/attachments') {
        assert.equal(target.searchParams.get('object_id'), String(story.id));
        return filesVisible ? [file] : [];
      }
      assert.ok(['/api/v1/tasks', '/api/v1/issues'].includes(target.pathname), target.pathname);
      return [];
    };
    const fetchers = { taiga: (source, credential) =>
      fetchForSync(apiSyncCredentials(source.type, source, credential), source.projectKey, request, source.fields) };
    const run = listId => as(async () => syncOneList(await Lists.findOneAsync(listId), { fetchers }));
    const byItem = externalId => Cards.rawCollection().findOne({ boardId, syncExternalId: externalId });
    try {
      await Meteor.users.rawCollection().insertOne({ _id: actor, username: 'taiga-' + actor, profile: {} });
      await Boards.rawCollection().insertOne({ _id: boardId, title: 'Status mappings', permission: 'private', archived: false,
        members: [{ userId: actor, isAdmin: true, isActive: true }] });
      await Swimlanes.rawCollection().insertOne({ _id: lane, boardId, title: 'Work', archived: false, sort: 0 });
      for (const [index, listId] of listIds.entries()) {
        await Lists.rawCollection().insertOne({ _id: listId, boardId, swimlaneId: lane, title: listId, archived: false, sort: 0 });
        const projectKey = project.id + '/' + ['epics/7', 'userstories/3', 'userstories/4'][index];
        await as(() => Meteor.server.method_handlers.setListSyncSource.call(invocation, listId, {
          type: 'taiga', url: index === 1 ? url + '/api/v1' : url, projectKey, token: 'fixture', fields: index === 0 ? ['title'] : ['title', 'subtasks', 'attachments'],
        }));
      }
      assert.equal((await run(epicList)).created, 1);
      assert.equal((await run(openList)).created, 1);
      const original = await byItem('us-62');
      const parent = await byItem('epic-61');
      assert.equal(original.syncParentId, parent._id);
      await Cards.rawCollection().updateOne({ _id: original._id }, { $set: { description: 'Local note' } });
      const attachmentId = Random.id();
      await Attachments.collection.rawCollection().insertOne({ _id: attachmentId, meta: {
        boardId, cardId: original._id, source: 'import', syncUrl: 'userstories/attachments/8',
        taigaSyncSourceKey: original.syncSourceKey, taigaSyncRevision: JSON.stringify([file.name, '', '']),
      } });
      filesVisible = true;
      story.status = 4;
      visible = false;
      assert.equal((await run(openList)).archived, 0);
      assert.equal((await run(closedList)).created, 0);
      assert.equal((await byItem('us-62')).listId, openList);
      visible = true;
      epicVisible = false;
      const moved = await run(closedList);
      assert.equal(moved.moved, 1, JSON.stringify(moved));
      assert.equal(moved.details.files, 0);
      assert.equal(moved.details.failedFiles, 0);
      const current = await byItem('us-62');
      assert.equal(await Cards.rawCollection().countDocuments({ boardId }), 2);
      assert.equal(current._id, original._id);
      assert.equal(current.listId, closedList);
      assert.equal(current.description, 'Local note');
      assert.equal(current.syncParentId, parent._id);
      assert.equal(await Attachments.collection.rawCollection().countDocuments({ 'meta.cardId': original._id }), 1);
      assert.ok(await Attachments.collection.rawCollection().findOne({ _id: attachmentId, deletedAt: null }));
      const preview = await as(async () => syncOneList(await Lists.findOneAsync(closedList), { fetchers, dryRun: true }));
      assert.ok(preview.preview.items.every(row => !row.fields.includes('attachments')));
      file.modified_date = '2026-01-03T03:04:05Z';
      const changed = await as(async () => syncOneList(await Lists.findOneAsync(closedList), { fetchers, dryRun: true }));
      assert.ok(changed.preview.items.some(row => row.fields.includes('attachments')));
      delete file.modified_date;
      story.epics = [];
      await run(closedList);
      assert.equal((await byItem('us-62')).syncParentId, undefined);
    } finally {
      await ListSyncTargets.rawCollection().deleteMany({ listId: { $in: listIds } });
      await ListSyncCredentials.rawCollection().deleteMany({ listId: { $in: listIds } });
      await Attachments.collection.rawCollection().deleteMany({ 'meta.boardId': boardId });
      await Cards.rawCollection().deleteMany({ boardId });
      await Lists.rawCollection().deleteMany({ boardId });
      await Swimlanes.rawCollection().deleteMany({ boardId });
      await Boards.rawCollection().deleteOne({ _id: boardId });
      await Meteor.users.rawCollection().deleteOne({ _id: actor });
    }
  });
});
