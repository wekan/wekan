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
import { fetchForSync } from '/models/lib/apiImport/kanboard';
import { syncOneList } from '/server/listSync';

const { apiSyncCredentials } = require('/models/lib/apiSyncSources');

describe('Kanboard mapped column List Sync', function () {
  this.timeout(60000);

  it('moves a task by column ID and writes later local changes through its new mapping', async function () {
    if (!Meteor.isAppTest) this.skip();
    const [actor, boardId, lane, readyList, doneList] = Array.from({ length: 5 }, () => Random.id());
    const listIds = [readyList, doneList];
    const invocation = { userId: actor, isSimulation: false, connection: null, setUserId() {}, unblock() {} };
    const as = work => DDP._CurrentMethodInvocation.withValue(invocation, work);
    const url = 'https://kanboard.example.test';
    const project = { id: 17, name: 'Release project' };
    const columns = [{ id: 11, title: 'Review', project_id: project.id }, { id: 12, title: 'Review', project_id: project.id }];
    const task = { id: 51, title: 'Release notes', description: '', project_id: project.id, column_id: 11, is_active: 1 };
    const updates = [];
    let visible = true;
    const request = async (address, options) => {
      assert.equal(address, url + '/jsonrpc.php');
      assert.equal(options.headers.Authorization, 'Basic ' + Buffer.from('fixture:token').toString('base64'));
      const { id, method, params } = options.body;
      const response = result => ({ jsonrpc: '2.0', id, result: structuredClone(result) });
      switch (method) {
        case 'getProjectById': return response(project);
        case 'getColumns': return response(columns);
        case 'getAllSwimlanes': return response([]);
        case 'getAllTasks': return response(visible && params.status_id === task.is_active ? [task] : []);
        case 'getTask': return response(params.task_id === task.id ? task : null);
        case 'updateTask':
          assert.equal(task.column_id, 12);
          assert.equal(params.id, task.id);
          updates.push(params.title);
          task.title = params.title;
          return response(true);
        default: throw new Error('Unexpected Kanboard method: ' + method);
      }
    };
    const fetchers = { kanboard: (source, credential) =>
      fetchForSync(apiSyncCredentials(source.type, source, credential), source.projectKey, request, source.fields) };
    const run = listId => as(async () => syncOneList(await Lists.findOneAsync(listId), {
      fetchers, writeBackIo: { request },
    }));
    const rows = () => Cards.rawCollection().find({ boardId, syncExternalId: String(task.id) }).toArray();
    try {
      await Meteor.users.rawCollection().insertOne({ _id: actor, username: 'kanboard-' + actor, profile: {} });
      await Boards.rawCollection().insertOne({ _id: boardId, title: 'Column mappings', permission: 'private', archived: false,
        members: [{ userId: actor, isAdmin: true, isActive: true }] });
      await Swimlanes.rawCollection().insertOne({ _id: lane, boardId, title: 'Work', archived: false, sort: 0 });
      for (const [index, listId] of listIds.entries()) {
        await Lists.rawCollection().insertOne({ _id: listId, boardId, swimlaneId: lane, title: listId, archived: false, sort: 0 });
        const projectKey = project.id + '/' + columns[index].id;
        await as(() => Meteor.server.method_handlers.setListSyncSource.call(invocation, listId, {
          type: 'kanboard', url, projectKey, username: 'fixture', token: 'token', fields: ['title', 'dueComplete'], writeBack: true,
        }));
      }
      assert.equal((await run(readyList)).created, 1);
      const [original] = await rows();
      await Cards.rawCollection().updateOne({ _id: original._id }, { $set: { description: 'Local note' } });
      task.column_id = 12;
      task.is_active = 0;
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
      assert.equal(current.description, 'Local note');
      assert.equal(current.dueComplete, true);

      await Cards.rawCollection().updateOne({ _id: original._id }, { $set: { title: 'Local rename' } });
      await run(doneList);
      assert.deepEqual(updates, ['Local rename']);
      assert.equal((await rows())[0].syncLastSource.title, 'Local rename');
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
