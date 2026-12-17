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
import { fetch as fetchSource, fetchForSync } from '/models/lib/apiImport/redmineapi';
import { syncOneList } from '/server/listSync';

const { apiSyncCredentials } = require('/models/lib/apiSyncSources');

describe('Redmine mapped status List Sync', function () {
  this.timeout(60000);

  it('merges Redmine changes when an imported issue moves before first Sync', async function () {
    if (!Meteor.isAppTest) this.skip();
    const actor = Random.id();
    const invocation = { userId: actor, isSimulation: false, connection: null, setUserId() {}, unblock() {} };
    const as = work => DDP._CurrentMethodInvocation.withValue(invocation, work);
    const call = (name, ...args) => as(() => Meteor.server.method_handlers[name].call(invocation, ...args));
    const credentials = { url: 'https://redmine.example.test', token: 'fixture' };
    const project = { id: 17, name: 'Release project' };
    const open = { id: 1, name: 'Review', is_closed: false };
    const closed = { id: 2, name: 'Reviewed', is_closed: true };
    const issue = { id: 31, subject: 'Release', description: 'Original', project, status: open,
      tracker: { name: 'Task' }, start_date: '2027-01-02', due_date: '2027-01-04' };
    const other = { id: 32, subject: 'Notes', project, status: closed, tracker: { name: 'Bug' } };
    let visible = true;
    const request = async address => {
      const target = new URL(address);
      if (target.pathname === '/projects/17.json') return { project };
      if (target.pathname === '/issue_statuses.json') return { issue_statuses: [open, closed] };
      assert.equal(target.pathname, '/issues.json');
      const status = target.searchParams.get('status_id');
      const issues = (visible ? [issue, other] : [other]).filter(row => status === '*' || String(row.status.id) === status);
      return { issues, offset: 0, total_count: issues.length };
    };
    const fields = ['title', 'description', 'labels', 'dueComplete', 'startDate', 'dueDate'];
    const fetchers = { redmineapi: source => fetchForSync(credentials, source.projectKey, request, source.fields) };
    const run = listId => as(async () => syncOneList(await Lists.findOneAsync(listId), { fetchers }));
    let boardId;
    let listIds = [];
    try {
      await Meteor.users.rawCollection().insertOne({ _id: actor, username: 'redmine-' + actor, profile: {} });
      const snapshot = await fetchSource(credentials, '17', request, ['title', 'description', 'labels', 'dates']);
      boardId = await call('importBoard', snapshot, { apiImportProject: '17', attachmentAuth: credentials }, 'redmineapi', undefined);
      const lists = await Lists.rawCollection().find({ boardId }).toArray();
      listIds = lists.map(list => list._id);
      const [origin, destination] = [open, closed].map(status =>
        lists.find(list => list.importSyncStatus?.statusId === String(status.id))._id);
      for (const listId of listIds) {
        const source = await call('listSyncImportSource', listId);
        await call('setListSyncSource', listId, { type: 'redmineapi', ...credentials, projectKey: source.projectKey, fields });
      }
      const original = await Cards.rawCollection().findOne({ boardId, listId: origin });
      const reference = await Cards.rawCollection().findOne({ boardId, listId: destination });
      assert.equal(original.labelIds.length, 1);
      assert.notDeepEqual(original.labelIds, reference.labelIds);
      assert.ok(original.dueAt);
      await Cards.rawCollection().updateOne({ _id: original._id }, { $set: { description: 'Local note' } });
      Object.assign(issue, { subject: 'Published', tracker: other.tracker, status: closed,
        start_date: '2027-01-03', due_date: null });
      visible = false;
      assert.equal((await run(origin)).archived, 0);
      assert.equal((await run(destination)).created, 0);
      visible = true;
      const moved = await run(destination);
      assert.equal(moved.moved, 1, JSON.stringify(moved));
      const current = await Cards.rawCollection().findOne({ _id: original._id });
      assert.equal(current.listId, destination);
      assert.equal(current.title, issue.subject);
      assert.equal(current.description, 'Local note');
      assert.deepEqual(current.labelIds, reference.labelIds);
      assert.equal(current.startAt.toISOString().slice(0, 10), issue.start_date);
      assert.ok(!current.dueAt);
      assert.equal(current.dueComplete, true);
      assert.equal(await Cards.rawCollection().countDocuments({ boardId }), 2);
    } finally {
      await ListSyncTargets.rawCollection().deleteMany({ listId: { $in: listIds } });
      await ListSyncCredentials.rawCollection().deleteMany({ listId: { $in: listIds } });
      if (boardId) {
        await Cards.rawCollection().deleteMany({ boardId });
        await Lists.rawCollection().deleteMany({ boardId });
        await Swimlanes.rawCollection().deleteMany({ boardId });
        await Boards.rawCollection().deleteOne({ _id: boardId });
      }
      await Meteor.users.rawCollection().deleteOne({ _id: actor });
    }
  });

  for (const axis of ['status', 'tracker', 'priority']) {
    it(`moves an issue by ${axis} while retaining its parent, dependency and local card data`, async function () {
      if (!Meteor.isAppTest) this.skip();
      const [actor, boardId, lane, openList, closedList] = Array.from({ length: 5 }, () => Random.id());
      const listIds = [openList, closedList];
      const invocation = { userId: actor, isSimulation: false, connection: null, setUserId() {}, unblock() {} };
      const as = work => DDP._CurrentMethodInvocation.withValue(invocation, work);
      const url = 'https://redmine.example.test';
      const project = { id: 17, name: 'Release project' };
      const open = { id: 1, name: 'Review', is_closed: false };
      const closed = { id: 2, name: 'Reviewed', is_closed: true };
      const relation = { id: 1, issue_id: 32, issue_to_id: 33, relation_type: 'blocks' };
      // Redmine forbids a direct relation between an ancestor and descendant.
      const parent = { id: 31, subject: 'Release', project, status: open, relations: [] };
      const dependency = { id: 33, subject: 'Packaging', project, status: open, relations: [relation] };
      const child = { id: 32, subject: 'Release notes', project, status: open, parent: { id: parent.id }, relations: [relation] };
      const choices = axis === 'status' ? [open, closed] : axis === 'tracker'
        ? [{ id: 7, name: 'Bug' }, { id: 8, name: 'Feature' }]
        : [{ id: 3, name: 'Normal' }, { id: 4, name: 'High' }];
      if (axis === 'tracker') project.trackers = choices;
      dependency[axis] = parent[axis] = child[axis] = choices[0];
      let visible = true;
      const request = async (address, options) => {
        const target = new URL(address);
        assert.equal(target.origin, url);
        assert.equal(options.headers['X-Redmine-API-Key'], 'fixture');
        if (target.pathname === '/enumerations/issue_priorities.json') return { issue_priorities: choices };
        if (target.pathname === '/projects/17.json') return { project };
        if (target.pathname === '/issue_statuses.json') return { issue_statuses: [open, closed] };
        assert.equal(target.pathname, '/issues.json');
        assert.equal(target.searchParams.get('project_id'), '17');
        assert.equal(target.searchParams.get('include'), 'relations');
        assert.equal(target.searchParams.get('subproject_id'), '!*');
        if (axis !== 'status') assert.equal(target.searchParams.get('status_id'), '*');
        const issues = (visible ? [parent, dependency, child] : [parent, dependency]).filter(issue =>
          String(issue[axis].id) === target.searchParams.get(axis + '_id'));
        return { issues, offset: 0, total_count: issues.length };
      };
      const fetchers = { redmineapi: (source, credential) =>
        fetchForSync(apiSyncCredentials(source.type, source, credential), source.projectKey, request, source.fields) };
      const run = listId => as(async () => syncOneList(await Lists.findOneAsync(listId), { fetchers }));
      const byIssue = issue => Cards.rawCollection().findOne({ boardId, syncExternalId: String(issue.id) });
      try {
        await Meteor.users.rawCollection().insertOne({ _id: actor, username: 'redmine-' + actor, profile: {} });
        await Boards.rawCollection().insertOne({ _id: boardId, title: 'Status mappings', permission: 'private', archived: false,
          members: [{ userId: actor, isAdmin: true, isActive: true }] });
        await Swimlanes.rawCollection().insertOne({ _id: lane, boardId, title: 'Work', archived: false, sort: 0 });
        for (const [index, listId] of listIds.entries()) {
          await Lists.rawCollection().insertOne({ _id: listId, boardId, swimlaneId: lane, title: listId, archived: false, sort: 0 });
          const projectKey = project.id + '/' + (axis === 'status' ? '' : axis + '-') + choices[index].id;
          await as(() => Meteor.server.method_handlers.setListSyncSource.call(invocation, listId, {
            type: 'redmineapi', url, projectKey, token: 'fixture', fields: ['title', 'dependencies', 'subtasks', 'dueComplete'],
          }));
        }
        assert.equal((await run(openList)).created, 3);
        const original = await byIssue(child);
        const parentCard = await byIssue(parent);
        const linkedCard = await byIssue(dependency);
        assert.equal(original.syncParentId, parentCard._id);
        assert.deepEqual(original.cardDependencies.map(edge => edge.cardId), [linkedCard._id]);
        await Cards.rawCollection().updateOne({ _id: original._id }, { $set: { description: 'Local note' } });
        child.status = closed;
        child[axis] = choices[1];
        visible = false;
        assert.equal((await run(openList)).archived, 0);
        assert.equal((await run(closedList)).created, 0);
        assert.equal((await byIssue(child)).listId, openList);
        visible = true;
        const moved = await run(closedList);
        assert.equal(moved.moved, 1, JSON.stringify(moved));
        const current = await byIssue(child);
        assert.equal(await Cards.rawCollection().countDocuments({ boardId }), 3);
        assert.equal(current._id, original._id);
        assert.equal(current.listId, closedList);
        assert.equal(current.description, 'Local note');
        assert.equal(current.dueComplete, true);
        assert.equal(current.syncParentId, parentCard._id);
        assert.deepEqual(current.cardDependencies, original.cardDependencies);
        child.relations = dependency.relations = [];
        await run(closedList);
        assert.deepEqual((await byIssue(child)).cardDependencies, []);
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
  }
});
