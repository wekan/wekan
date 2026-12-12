import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { DDP } from 'meteor/ddp';
import { Meteor } from 'meteor/meteor';
import { Random } from 'meteor/random';
import Boards from '/models/boards';
import Cards from '/models/cards';
import Lists from '/models/lists';
import Swimlanes from '/models/swimlanes';
import ListSyncCredentials from '/models/listSyncCredentials';
import ListSyncTargets from '/server/lib/listSyncTargets';
import { syncOneList } from '/server/listSync';

describe('Scheduled Vikunja bucket Sync', function () {
  for (const mode of ['manual', 'filter']) it(`uses the saved ${mode} bucket and stops reading when the scheduling actor loses access`, async function () {
    if (!Meteor.isAppTest) this.skip();
    this.timeout(30000);
    const actor = Random.id(), boardId = Random.id(), listId = Random.id(), swimlaneId = Random.id();
    const context = { userId: actor, isSimulation: false, connection: null };
    const bucket = { id: 20, title: 'Review', project_view_id: 5 };
    const rule = { title: 'Review', filter: { filter: 'priority = 2' } };
    const view = { id: 5, project_id: 12, title: 'Workflow', view_kind: 'kanban', bucket_configuration_mode: mode };
    if (mode === 'filter') view.bucket_configuration = [rule, { title: 'Done', filter: { filter: 'done = true' } }];
    const project = { id: 12, title: 'Project', views: [view] };
    const paths = [];
    let taskTitle = 'Review the draft';
    const server = createServer((request, response) => {
      const { pathname, searchParams } = new URL(request.url, 'http://localhost');
      if (request.headers.authorization !== 'Bearer fixture') return response.writeHead(401).end();
      paths.push(pathname);
      let body;
      if (pathname === '/api/v1/projects') body = [project];
      else if (pathname === '/api/v1/projects/12') body = project;
      else if (pathname === '/api/v1/projects/12/views/5/buckets') body = [bucket];
      else if (pathname === '/api/v1/projects/12/views/5/tasks' &&
          searchParams.get('filter') === 'bucket_id = 20' && searchParams.get('expand') === 'buckets') {
        body = [{ id: 30, title: taskTitle, project_id: 12, buckets: [bucket] }];
        response.setHeader('X-Pagination-Total-Pages', '1');
        response.setHeader('X-Pagination-Result-Count', '1');
      }
      else if (pathname === '/api/v2/projects/12/tasks' && searchParams.get('filter') === '(priority = 2)') {
        body = { items: [{ id: 30, title: taskTitle, project_id: 12 }], total: 1, total_pages: 1, page: 1, per_page: 50 };
      }
      if (!body) return response.writeHead(404).end();
      response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
    });
    const hostSettings = ['API_IMPORT_ALLOWED_PRIVATE_HOSTS', 'LIST_SYNC_ALLOWED_PRIVATE_HOSTS'];
    const previousHosts = hostSettings.map(key => process.env[key]);
    for (const key of hostSettings) process.env[key] = '127.0.0.1';
    try {
      await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
      await Meteor.users.rawCollection().insertOne({ _id: actor, username: 'vikunja-' + actor, profile: {} });
      await Boards.rawCollection().insertOne({ _id: boardId, title: 'Vikunja', permission: 'private', archived: false,
        members: [{ userId: actor, isAdmin: true, isActive: true }] });
      await Swimlanes.rawCollection().insertOne({ _id: swimlaneId, boardId, title: 'Lane', archived: false, sort: 0 });
      await Lists.rawCollection().insertOne({ _id: listId, boardId, swimlaneId, title: 'Review', archived: false, sort: 0 });
      const call = (name, ...args) => DDP._CurrentMethodInvocation.withValue(context, () =>
        Meteor.server.method_handlers[name].apply(context, args));
      const credentials = { url: 'http://127.0.0.1:' + server.address().port, token: 'fixture' };
      const choices = await call('listBoardSyncColumns', boardId, 'vikunjaapi', '12', credentials);
      const { id: projectKey } = choices.find(choice => choice.name === 'Workflow · Review');
      await call('setListSyncSource', listId, { type: 'vikunjaapi', ...credentials, projectKey, fields: ['title'] });
      const run = async () => syncOneList(await Lists.findOneAsync(listId), { scheduled: true });
      const syncedCard = () => Cards.rawCollection().findOne({ listId, syncExternalId: '30' });
      const first = await run();
      assert.equal(first.created, 1, JSON.stringify(first));
      assert.equal((await syncedCard()).title, taskTitle);
      assert.ok(paths.includes(mode === 'manual' ? '/api/v1/projects/12/views/5/tasks' : '/api/v2/projects/12/tasks'));
      if (mode === 'filter') view.bucket_configuration.reverse();
      taskTitle = 'Updated draft';
      const second = await run();
      assert.equal(second.updated, 1, JSON.stringify(second));
      assert.equal((await syncedCard()).title, taskTitle);

      if (mode === 'filter') {
        view.bucket_configuration.push({ ...rule, title: 'Duplicate review' });
        paths.length = 0;
        const ambiguous = await run();
        assert.match(ambiguous.error, /bucket rule is missing or ambiguous/);
        assert.ok(!paths.includes('/api/v2/projects/12/tasks'));
        assert.equal((await syncedCard()).title, taskTitle);
      }

      await Boards.rawCollection().updateOne({ _id: boardId }, { $set: { members: [] } });
      paths.length = 0;
      const denied = await run();
      assert.match(denied.error, /no longer has full-list write access/);
      assert.deepEqual(paths, []);
    } finally {
      for (const [index, key] of hostSettings.entries()) {
        if (previousHosts[index] === undefined) delete process.env[key];
        else process.env[key] = previousHosts[index];
      }
      if (server.listening) await new Promise(resolve => server.close(resolve));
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
