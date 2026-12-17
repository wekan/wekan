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
import { fetch as fetchSource, fetchForSync } from '/models/lib/apiImport/linearapi';
import { syncOneList } from '/server/listSync';

describe('Linear mapped state List Sync', function () {
  this.timeout(60000);

  it('moves cards across state keys and keeps local edits, parent links and dependencies', async function () {
    if (!Meteor.isAppTest) this.skip();
    await checkMove(false);
  });

  it('keeps imported issue links when an issue is renamed and moved before first Sync', async function () {
    if (!Meteor.isAppTest) this.skip();
    await checkMove(true);
  });

  async function checkMove(imported) {
    const actor = Random.id();
    let boardId = Random.id();
    const listIds = [];
    const fields = ['title', 'description', 'labels', 'subtasks', 'dependencies'];
    const invocation = { userId: actor, isSimulation: false, connection: null, setUserId() {}, unblock() {} };
    const as = work => DDP._CurrentMethodInvocation.withValue(invocation, work);
    const project = { id: '00000000-0000-0000-0000-000000000001', name: 'Release project' };
    const ready = { id: '00000000-0000-0000-0000-000000000002', name: 'Review', group: 'started' };
    const done = { id: '00000000-0000-0000-0000-000000000003', name: 'Review', group: 'completed' };
    const issue = { id: '00000000-0000-0000-0000-000000000004', state: ready,
      title: 'Release notes', parent: { id: '00000000-0000-0000-0000-000000000005' }, description: 'Source notes' };
    const parent = { id: issue.parent.id, state: ready, title: 'Release', parent: null };
    const relation = { id: 'relation-1', type: 'blocks', issue: { id: issue.id }, relatedIssue: { id: parent.id } };
    const seed = { id: '00000000-0000-0000-0000-000000000006', state: done, title: 'Published release', parent: null };
    let visible = true;
    const url = 'https://api.linear.app';
    const page = nodes => ({ nodes, pageInfo: { hasNextPage: false } });
    if (imported) issue.labels = page([{ name: 'Release' }]);
    const request = async (address, options) => {
      assert.equal(address, url + '/graphql');
      assert.equal(options.headers.Authorization, 'fixture');
      const { query, variables: { teamId, stateId, issueId } } = options.body;
      if (query.startsWith('query IssueRelations')) {
        const key = query.includes('inverseRelations(') ? 'inverseRelations' : 'relations';
        const rows = ((issueId === issue.id && key === 'relations') || (issueId === parent.id && key === 'inverseRelations'))
          ? [relation] : [];
        return { data: { issue: { id: issueId, [key]: page(rows) } } };
      }
      assert.equal(teamId, project.id);
      if (query.startsWith('query TeamStates')) return { data: { team: { ...project, states: page([ready, done]) } } };
      assert.ok(query.startsWith('query TeamIssues'));
      const candidates = visible ? [issue, parent] : [parent];
      if (imported) candidates.push(seed);
      const issues = candidates.filter(row => !stateId || row.state.id === stateId);
      return { data: { team: { ...project, issues: page(issues) } } };
    };
    const fetchers = { linearapi: (source, credential) => fetchForSync(credential, source.projectKey, request, source.fields) };
    const run = (listId, options = {}) => as(async () => syncOneList(await Lists.findOneAsync(listId), {
      fetchers, assertConflictAccess: async () => null, ...options,
    }));
    const rows = () => Cards.rawCollection().find({ boardId, syncExternalId: issue.id }).toArray();
    const card = id => Cards.rawCollection().findOne({ _id: id });
    try {
      await Meteor.users.rawCollection().insertOne({ _id: actor, username: 'linear-' + actor, profile: {} });
      const call = (name, ...args) => as(() => Meteor.server.method_handlers[name].call(invocation, ...args));
      if (imported) {
        const snapshot = await fetchSource({ token: 'fixture' }, project.id, request, fields);
        boardId = await call('importBoard', snapshot, { apiImportProject: project.id, apiImportUrl: url }, 'linearapi', undefined);
        const lists = await Lists.rawCollection().find({ boardId }).sort({ sort: 1 }).toArray();
        listIds.push(...lists.map(list => list._id));
      } else {
        const lane = Random.id();
        await Boards.rawCollection().insertOne({ _id: boardId, title: 'State mappings', permission: 'private', archived: false,
          members: [{ userId: actor, isAdmin: true, isActive: true }] });
        await Swimlanes.rawCollection().insertOne({ _id: lane, boardId, title: 'Work', archived: false, sort: 0 });
        listIds.push(Random.id(), Random.id());
        for (const listId of listIds) {
          await Lists.rawCollection().insertOne({ _id: listId, boardId, swimlaneId: lane, title: listId, archived: false, sort: 0 });
        }
      }
      const [readyList, doneList] = listIds;
      for (const [listId, state] of [[readyList, ready.id], [doneList, done.id]]) {
        const projectKey = project.id + '/' + state;
        if (imported) assert.equal((await call('listSyncImportSource', listId)).projectKey, projectKey);
        await call('setListSyncSource', listId, { type: 'linearapi', url, projectKey, token: 'fixture', fields });
      }
      if (!imported) assert.equal((await run(readyList)).created, 2);
      const linked = await rows();
      const original = linked.find(row => row.listId === readyList);
      assert.deepEqual(JSON.parse(original.syncSourceKey), ['linearapi', url, project.id + '/' + ready.id]);
      await Cards.rawCollection().updateOne({ _id: original._id }, { $set: { description: 'Local note' } });

      const localLabel = Random.id();
      if (imported) {
        assert.equal(original.labelIds.length, 1);
        await Boards.rawCollection().updateOne({ _id: boardId }, {
          $push: { labels: { _id: localLabel, name: 'Local', color: 'blue' } },
        });
        await Cards.rawCollection().updateOne({ _id: original._id }, { $push: { labelIds: localLabel } });
        issue.labels = page([]);
      }
      done.name = 'Published';
      issue.title = 'Updated release notes';
      assert.ok(original.parentId);
      if (!imported) assert.equal(original.syncParentId, original.parentId);
      assert.deepEqual(original.cardDependencies.map(edge => edge.cardId), [original.parentId]);
      issue.state = done;
      assert.equal((await run(readyList)).archived, 0);
      visible = false;
      assert.equal((await run(doneList)).created, 0);
      assert.equal((await card(original._id)).listId, readyList);

      visible = true;
      const preview = await run(doneList, { dryRun: true });
      assert.equal(preview.preview.created, 0);
      assert.ok(preview.preview.items.some(row => row.fields.includes('list')));
      assert.equal((await card(original._id)).listId, readyList);
      const moved = await run(doneList);
      assert.equal(moved.moved, 1, JSON.stringify(moved));
      assert.equal(moved.created, 0);
      assert.equal((await rows()).length, 1);
      const completed = await card(original._id);
      assert.equal(completed.listId, doneList);
      assert.deepEqual(JSON.parse(completed.syncSourceKey), ['linearapi', url, project.id + '/' + done.id]);
      assert.equal(completed.description, 'Local note');
      assert.equal(completed.title, issue.title);
      if (imported) assert.deepEqual(completed.labelIds, [localLabel]);
      if (!imported) assert.equal(completed.syncParentId, original.syncParentId);
      assert.equal(completed.parentId, original.parentId);
      assert.deepEqual(completed.cardDependencies, original.cardDependencies);
      if (!imported) assert.deepEqual(completed.syncDependencyKeys, original.syncDependencyKeys);
      assert.equal((await run(doneList)).moved, undefined);

      issue.state = ready;
      const reopened = await run(readyList, { scheduled: true });
      assert.equal(reopened.moved, 1, JSON.stringify(reopened));
      assert.equal((await card(original._id)).listId, readyList);
      assert.deepEqual((await card(original._id)).cardDependencies, original.cardDependencies);
    } finally {
      await ListSyncTargets.rawCollection().deleteMany({ listId: { $in: listIds } });
      await ListSyncCredentials.rawCollection().deleteMany({ listId: { $in: listIds } });
      await Cards.rawCollection().deleteMany({ boardId });
      await Lists.rawCollection().deleteMany({ boardId });
      await Swimlanes.rawCollection().deleteMany({ boardId });
      await Boards.rawCollection().deleteOne({ _id: boardId });
      await Meteor.users.rawCollection().deleteOne({ _id: actor });
    }
  }
});
