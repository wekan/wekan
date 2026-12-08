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

describe('List Sync provider assignees', function () {
  this.timeout(60000);

  for (const [type, field, ownership, result] of [
    ['asana', 'asanaPeople', 'asanaSyncedMemberIds', 'asanaPeopleUpdated'],
    ['clickupapi', 'clickupPeople', 'clickupSyncedMemberIds', 'clickupPeopleUpdated'],
    ['linearapi', 'linearPeople', 'linearSyncedMemberIds', 'linearPeopleUpdated'],
  ]) {
    it(`previews and applies verified ${type} assignees while retaining manual members`, async function () {
      if (!Meteor.isAppTest) this.skip();
      const actor = Random.id(), manual = Random.id(), boardId = Random.id(), listId = Random.id(), swimlaneId = Random.id();
      const email = `${actor.toLowerCase()}@example.test`;
      const context = { userId: actor, isSimulation: false, connection: null, setUserId() {}, unblock() {} };
      const as = work => DDP._CurrentMethodInvocation.withValue(context, work);
      const projectKey = type === 'linearapi' ? '12ab0000-1234-1234-1234-123456789abc' : '20';
      const task = {
        asana: { gid: '21', name: 'Pump' },
        clickupapi: { id: '21', name: 'Pump' },
        linearapi: { id: '21', title: 'Pump' },
      }[type];
      const setAssignee = assignee => {
        if (type === 'clickupapi') task.assignees = assignee ? [assignee] : [];
        else task.assignee = assignee;
      };
      setAssignee({ email });
      const response = {
        asana: { project: { name: 'Pumps' }, data: [task] },
        clickupapi: { list: { name: 'Pumps' }, tasks: [task] },
        linearapi: { team: { name: 'Pumps' }, issues: [task] },
      }[type];
      const fetchers = { [type]: async () => response };
      const run = (options = {}) => as(async () => syncOneList(await Lists.findOneAsync(listId), { fetchers, ...options }));
      const readCard = () => Cards.rawCollection().findOne({ listId, syncExternalId: '21' });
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
          type, projectKey, token: 'fixture', fields: ['title', field],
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
        const options = { targetCard: { cardId: card._id, externalId: '21', sourceKey: card.syncSourceKey },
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
