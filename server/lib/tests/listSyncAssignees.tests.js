import assert from 'node:assert/strict';
import { DDP } from 'meteor/ddp';
import { Meteor } from 'meteor/meteor';
import { Random } from 'meteor/random';
import Boards from '/models/boards';
import Cards from '/models/cards';
import Lists from '/models/lists';
import Swimlanes from '/models/swimlanes';
import ListSyncCredentials from '/models/listSyncCredentials';
import ListSyncRunReports from '/server/lib/listSyncRunReports';
import ListSyncTargets from '/server/lib/listSyncTargets';
import { syncOneList } from '/server/listSync';
import { fetchForSync as fetchWrike } from '/models/lib/apiImport/wrikeapi';
import { fetchForSync as fetchMonday } from '/models/lib/apiImport/mondayapi';
import { fetchForSync as fetchBasecamp } from '/models/lib/apiImport/basecamp';
import { fetchForSync as fetchTodoist } from '/models/lib/apiImport/todoistapi';
import { fetchForSync as fetchKanbanFlow } from '/models/lib/apiImport/kanbanflow';
import { fetchForSync as fetchTrello } from '/models/lib/apiImport/trellolist';
import { fetchForSync as fetchPlanner } from '/models/lib/apiImport/plannerapi';
import { fetchForSync as fetchBusinessmap } from '/models/lib/apiImport/businessmapapi';
import { fetchForSync as fetchMeisterTask } from '/models/lib/apiImport/meistertaskapi';

describe('List Sync provider assignees', function () {
  this.timeout(60000);

  for (const [type, field, ownership, result] of [
    ['asana', 'asanaPeople', 'asanaSyncedMemberIds', 'asanaPeopleUpdated'],
    ['clickupapi', 'clickupPeople', 'clickupSyncedMemberIds', 'clickupPeopleUpdated'],
    ['linearapi', 'linearPeople', 'linearSyncedMemberIds', 'linearPeopleUpdated'],
    ['wrikeapi', 'wrikePeople', 'wrikeSyncedMemberIds', 'wrikePeopleUpdated'],
    ['mondayapi', 'mondayPeople', 'mondaySyncedMemberIds', 'mondayPeopleUpdated'],
    ['basecamp', 'basecampPeople', 'basecampSyncedMemberIds', 'basecampPeopleUpdated'],
    ['plannerapi', 'plannerPeople', 'plannerSyncedMemberIds', 'plannerPeopleUpdated'],
    ['businessmapapi', 'businessmapPeople', 'businessmapSyncedMemberIds', 'businessmapPeopleUpdated'],
    ['meistertaskapi', 'meistertaskPeople', 'meistertaskSyncedMemberIds', 'meistertaskPeopleUpdated'],
    ['todoistapi', 'todoistPeople', 'todoistSyncedMemberIds', 'todoistPeopleUpdated'],
    ['kanbanflow', 'kanbanflowPeople', 'kanbanflowSyncedMemberIds', 'kanbanflowPeopleUpdated'],
    ['trellolist', 'trelloPeople', 'trelloSyncedMemberIds', 'trelloPeopleUpdated'],
  ]) {
    it(`previews and applies verified ${type} assignees while retaining manual members`, async function () {
      if (!Meteor.isAppTest) this.skip();
      const actor = Random.id(), manual = Random.id(), boardId = Random.id(), listId = Random.id(), swimlaneId = Random.id();
      const email = `${actor.toLowerCase()}@example.test`;
      const context = { userId: actor, isSimulation: false, connection: null, setUserId() {}, unblock() {} };
      const as = work => DDP._CurrentMethodInvocation.withValue(context, work);
      const projectKey = {
        linearapi: '12ab0000-1234-1234-1234-123456789abc', trellolist: 'a'.repeat(24),
      }[type] || '20';
      const cardId = type === 'trellolist' ? 'b'.repeat(24) : '21';
      const sign = { token: 'fixture',
        ...(type === 'businessmapapi' ? { url: 'https://work.kanbanize.com' } : {}),
        ...(type === 'wrikeapi' ? { url: 'https://app-eu.wrike.com' } : {}),
        ...(type === 'basecamp' ? { url: 'https://3.basecampapi.com/123' } : {}),
        ...(type === 'trellolist' ? { username: 'test-key' } : {}),
      };
      const task = {
        asana: { gid: '21', name: 'Pump' },
        clickupapi: { id: '21', name: 'Pump' },
        linearapi: { id: '21', title: 'Pump' },
        wrikeapi: { id: '21', title: 'Pump', status: 'Active', accountId: 'Account1' },
        mondayapi: { id: '21', name: 'Pump', group: { id: 'todo' } },
        basecamp: { id: 21, title: 'Pump' },
        plannerapi: { id: '21', planId: projectKey, title: 'Pump' },
        businessmapapi: { card_id: 21, board_id: 20, title: 'Pump' },
        meistertaskapi: { id: 21, name: 'Pump', project_id: 20, status: 1 },
        todoistapi: { id: '21', project_id: projectKey, content: 'Pump', checked: false },
        kanbanflow: { _id: '21', columnId: 'Q', name: 'Pump' },
        trellolist: { id: cardId, idList: projectKey, name: 'Pump', closed: false },
      }[type];
      const plannerOwner = '11111111-2222-4444-8888-555555555555';
      let person;
      const setAssignee = assignee => {
        person = assignee;
        if (type === 'clickupapi') task.assignees = assignee ? [assignee] : [];
        else if (type === 'wrikeapi') task.responsibleIds = assignee ? ['30'] : [];
        else if (type === 'mondayapi') task.column_values = [{ id: 'owner',
          persons_and_teams: assignee ? [{ id: '30', kind: 'person' }] : [],
        }];
        else if (type === 'basecamp') task.assignees = assignee ? [{ id: 30, email_address: assignee.email || 'j•••@•••.•••' }] : [];
        else if (type === 'plannerapi') task.assignments = assignee ? { [plannerOwner]: {} } : {};
        else if (type === 'businessmapapi') task.owner_user_id = assignee ? 30 : null;
        else if (type === 'meistertaskapi') task.assigned_to_id = assignee ? 30 : 0;
        else if (type === 'todoistapi') task.responsible_uid = assignee ? '30' : null;
        else if (type === 'kanbanflow') task.collaborators = assignee ? [{ userId: '30' }] : [];
        else if (type === 'trellolist') task.idMembers = assignee ? ['c'.repeat(24)] : [];
        else task.assignee = assignee;
      };
      setAssignee({ email });
      const response = {
        asana: { project: { name: 'Pumps' }, data: [task] },
        clickupapi: { list: { name: 'Pumps' }, tasks: [task] },
        linearapi: { team: { name: 'Pumps' }, issues: [task] },
      }[type];
      const reads = {
        wrikeapi: () => fetchWrike(sign, projectKey, async address => {
          const { pathname } = new URL(address);
          if (pathname.endsWith('/folders/20')) return { kind: 'folders', data: [{ id: '20', title: 'Pumps' }] };
          if (pathname.endsWith('/folders/20/tasks')) return { kind: 'tasks', data: [task] };
          assert.equal(pathname, '/api/v4/contacts/30');
          return { kind: 'contacts', data: person?.email ? [{ id: '30', type: 'Person',
            profiles: [{ accountId: 'Account1', email: person.email }],
          }] : [] };
        }, ['title', field]),
        trellolist: () => fetchTrello({ key: sign.username, token: sign.token }, projectKey, async address => {
          const { pathname } = new URL(address);
          if (pathname === `/1/lists/${projectKey}`) return { name: 'Pumps' };
          if (pathname === `/1/lists/${projectKey}/cards`) return [task];
          assert.equal(pathname, '/1/members/me');
          return { id: 'c'.repeat(24), email: person?.email };
        }, ['title', field]),
        kanbanflow: () => fetchKanbanFlow(sign, projectKey, async address => {
          const { pathname } = new URL(address);
          if (pathname === '/api/v1/board') return { _id: projectKey, name: 'Pumps', columns: [{ uniqueId: 'Q', name: 'To-do' }] };
          if (pathname === '/api/v1/tasks') return [{ columnId: 'Q', tasks: [task] }];
          if (pathname === '/api/v1/tasks/21/comments') return [];
          assert.equal(pathname, '/api/v1/members');
          return [{ _id: '30', email: person?.email }];
        }, ['title', field]),
        todoistapi: () => fetchTodoist(sign, projectKey, async address => {
          const { pathname } = new URL(address);
          if (pathname === '/api/v1/projects/20') return { id: projectKey, name: 'Pumps' };
          if (pathname === '/api/v1/sections') return { results: [], next_cursor: null };
          if (pathname === '/api/v1/tasks') return { results: [task], next_cursor: null };
          assert.equal(pathname, '/api/v1/projects/20/collaborators');
          return { results: [{ id: '30', email: person?.email }], next_cursor: null };
        }, ['title', field]),
        basecamp: () => fetchBasecamp({ ...sign, account: '123' }, projectKey, async address => {
          const { pathname, searchParams } = new URL(address);
          if (pathname === '/123/projects/20.json') return { id: 20, name: 'Pumps', dock: [{ id: 33, name: 'kanban_board' }] };
          if (pathname === '/123/card_tables/33.json') return { id: 33, lists: [{ id: 34, title: 'Todo' }] };
          assert.equal(pathname, '/123/card_tables/lists/34/cards.json');
          return searchParams.get('page') === '1' ? [task] : [];
        }, ['title', field]),
        plannerapi: () => fetchPlanner(sign, projectKey, async (address, options) => {
          const { pathname } = new URL(address);
          if (pathname === '/v1.0/planner/plans/20') return { id: '20', title: 'Pumps' };
          if (pathname === '/v1.0/planner/plans/20/buckets') return { value: [] };
          if (pathname === '/v1.0/planner/plans/20/tasks') return { value: [task] };
          assert.equal(pathname, '/v1.0/$batch');
          assert.equal(options.body.requests[0].id, plannerOwner);
          return { responses: [{ id: plannerOwner, status: 200, body: { id: plannerOwner, mail: person?.email } }] };
        }, ['title', field]),
        businessmapapi: () => fetchBusinessmap(sign, projectKey, async address => {
          const { pathname, searchParams } = new URL(address);
          if (pathname === '/api/v2/boards/20/currentStructure') return { data: { board_id: 20, name: 'Pumps' } };
          if (pathname === '/api/v2/users') {
            assert.equal(searchParams.get('user_ids'), '30');
            return { data: [{ user_id: 30, email: person?.email, is_enabled: 1, is_confirmed: 1 }] };
          }
          assert.equal(pathname, '/api/v2/cards');
          return { data: { pagination: { current_page: 1, all_pages: 1, results_per_page: 200 }, data: [task] } };
        }, ['title', field]),
        meistertaskapi: () => fetchMeisterTask(sign, projectKey, async address => {
          const { pathname, searchParams } = new URL(address);
          if (pathname === '/api/projects/20/persons') return [{ id: 30, firstname: 'Source', email: person?.email }];
          if (pathname === '/api/projects/20') return { id: 20, name: 'Pumps' };
          if (searchParams.get('page') !== '1') return [];
          if (pathname === '/api/projects/20/sections') return [];
          assert.equal(pathname, '/api/projects/20/tasks');
          return searchParams.get('status') === 'open' ? [task] : [];
        }, ['title', field]),
        mondayapi: () => fetchMonday(sign, projectKey, async (_address, { body }) => {
          if (body.query.includes('WeKanAssignees')) {
            return { data: { users: person?.email ? [{ id: '30', email: person.email }] : [] } };
          }
          return { data: { boards: [{ id: '20', name: 'Pumps', groups: [{ id: 'todo', title: 'Todo' }],
            columns: [{ id: 'owner', type: 'people' }], items_page: { cursor: null, items: [task] },
          }] } };
        }, ['title', field]),
      };
      const fetchers = { [type]: reads[type] || (async () => response) };
      const run = (options = {}) => as(async () => syncOneList(await Lists.findOneAsync(listId), { fetchers, ...options }));
      const readCard = () => Cards.rawCollection().findOne({ listId, syncExternalId: cardId });
      try {
        await Meteor.users.rawCollection().insertMany([
          { _id: actor, username: actor, emails: [{ address: email, verified: true }] },
          { _id: manual, username: manual, emails: [{ address: 'manual@example.test', verified: false }] },
        ]);
        await Boards.rawCollection().insertOne({ _id: boardId, title: 'Pumps', permission: 'private', archived: false,
          members: [{ userId: actor, isAdmin: true, isActive: true }, { userId: manual, isActive: true }] });
        await Swimlanes.rawCollection().insertOne({ _id: swimlaneId, boardId, title: 'Lane', archived: false, sort: 0 });
        await Lists.rawCollection().insertOne({ _id: listId, boardId, swimlaneId, title: 'Tasks', archived: false, sort: 0 });
        await as(() => Meteor.server.method_handlers.setListSyncSource.apply(context, [listId, {
          type, projectKey, ...sign, fields: ['title', field],
        }]));
        const first = await run();
        assert.equal(first.error, undefined, JSON.stringify(first));
        assert.equal(first[result], 1);
        const card = await readCard();
        assert.deepEqual(card.members, [actor]);
        assert.deepEqual(card[ownership], [actor]);
        await Cards.rawCollection().updateOne({ _id: card._id }, { $push: { members: manual } });

        setAssignee({ name: 'Hidden email' });
        assert.equal((await run())[result], 0);
        const read = await readCard();
        assert.deepEqual(read.members, [actor, manual]);

        setAssignee(null);
        const options = { targetCard: { cardId: card._id, externalId: cardId, sourceKey: card.syncSourceKey },
          assertConflictAccess: async () => null };
        const preview = await run({ ...options, dryRun: true });
        assert.equal(preview.canApply, true);
        assert.deepEqual(preview.preview.items.map(item => item.fields), [['members']]);
        assert.deepEqual((await readCard()).members, [actor, manual]);
        const updated = await run(options);
        assert.equal(updated.error, undefined, JSON.stringify(updated));
        assert.equal(updated[result], 1);
        const after = await readCard();
        assert.deepEqual(after.members, [manual]);
        assert.deepEqual(after[ownership], []);
      } finally {
        await ListSyncRunReports.rawCollection().deleteMany({ listId });
        await ListSyncTargets.rawCollection().deleteMany({ listId });
        await ListSyncCredentials.rawCollection().deleteMany({ listId });
        await Cards.rawCollection().deleteMany({ boardId });
        await Lists.rawCollection().deleteOne({ _id: listId });
        await Swimlanes.rawCollection().deleteOne({ _id: swimlaneId });
        await Boards.rawCollection().deleteOne({ _id: boardId });
        await Meteor.users.rawCollection().deleteMany({ _id: { $in: [actor, manual] } });
      }
    });
  }
});
