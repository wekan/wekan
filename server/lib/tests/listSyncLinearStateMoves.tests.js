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
import { fetchForSync } from '/models/lib/apiImport/linearapi';
import { syncOneList } from '/server/listSync';

describe('Linear mapped state List Sync', function () {
  this.timeout(60000);

  it('moves cards across state keys and keeps local edits, parent links and dependencies', async function () {
    if (!Meteor.isAppTest) this.skip();
    const [actor, boardId, lane, readyList, doneList] = Array.from({ length: 5 }, () => Random.id());
    const listIds = [readyList, doneList];
    const invocation = { userId: actor, isSimulation: false, connection: null, setUserId() {}, unblock() {} };
    const as = work => DDP._CurrentMethodInvocation.withValue(invocation, work);
    const project = { id: '00000000-0000-0000-0000-000000000001', name: 'Release project' };
    const ready = { id: '00000000-0000-0000-0000-000000000002', name: 'Review', group: 'started' };
    const done = { id: '00000000-0000-0000-0000-000000000003', name: 'Review', group: 'completed' };
    const issue = { id: '00000000-0000-0000-0000-000000000004', state: ready,
      title: 'Release notes', parent: { id: '00000000-0000-0000-0000-000000000005' }, description: 'Source notes' };
    const parent = { id: issue.parent.id, state: ready, title: 'Release', parent: null };
    const relation = { id: 'relation-1', type: 'blocks', issue: { id: issue.id }, relatedIssue: { id: parent.id } };
    let visible = true;
    const url = 'https://api.linear.app';
    const page = nodes => ({ nodes, pageInfo: { hasNextPage: false } });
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
      const issues = (visible ? [issue, parent] : [parent]).filter(row => row.state.id === stateId);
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
      await Boards.rawCollection().insertOne({ _id: boardId, title: 'State mappings', permission: 'private', archived: false,
        members: [{ userId: actor, isAdmin: true, isActive: true }] });
      await Swimlanes.rawCollection().insertOne({ _id: lane, boardId, title: 'Work', archived: false, sort: 0 });
      for (const [listId, state] of [[readyList, ready.id], [doneList, done.id]]) {
        await Lists.rawCollection().insertOne({ _id: listId, boardId, swimlaneId: lane, title: listId, archived: false, sort: 0 });
        const projectKey = project.id + '/' + state;
        await as(() => Meteor.server.method_handlers.setListSyncSource.call(invocation, listId, {
          type: 'linearapi', url, projectKey, token: 'fixture', fields: ['title', 'description', 'subtasks', 'dependencies'],
        }));
      }
      const initial = await run(readyList);
      assert.equal(initial.created, 2, JSON.stringify(initial));
      const linked = await rows();
      const original = linked.find(row => row.listId === readyList);
      assert.deepEqual(JSON.parse(original.syncSourceKey), ['linearapi', url, project.id + '/' + ready.id]);
      await Cards.rawCollection().updateOne({ _id: original._id }, { $set: { description: 'Local note' } });

      done.name = 'Published';
      assert.ok(original.syncParentId);
      assert.deepEqual(original.cardDependencies.map(edge => edge.cardId), [original.syncParentId]);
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
      assert.equal(completed.syncParentId, original.syncParentId);
      assert.equal(completed.parentId, original.syncParentId);
      assert.deepEqual(completed.cardDependencies, original.cardDependencies);
      assert.deepEqual(completed.syncDependencyKeys, original.syncDependencyKeys);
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
  });
});
