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
import { fetchForSync } from '/models/lib/apiImport/deck';
import { syncOneList } from '/server/listSync';

const { apiSyncCredentials } = require('/models/lib/apiSyncSources');

describe('Nextcloud Deck mapped stack List Sync', function () {
  this.timeout(60000);

  it('moves a card by stack ID and updates its selected fields without losing local data', async function () {
    if (!Meteor.isAppTest) this.skip();
    const [actor, boardId, firstLane, secondLane, firstList, secondList] = Array.from({ length: 6 }, () => Random.id());
    const listIds = [firstList, secondList];
    const invocation = { userId: actor, isSimulation: false, connection: null, setUserId() {}, unblock() {} };
    const as = work => DDP._CurrentMethodInvocation.withValue(invocation, work);
    const url = 'https://nextcloud.example.test';
    const board = { id: 17, title: 'Release project' };
    const stacks = [{ id: 11, title: 'Review', boardId: board.id }, { id: 12, title: 'Review', boardId: board.id }];
    const card = { id: 51, title: 'Release notes', stackId: 11, duedate: '2026-12-20T08:00:00Z', done: false };
    let visible = true;
    const request = async (address, options) => {
      const target = new URL(address);
      assert.equal(target.origin, url);
      assert.equal(options.headers.Authorization, 'Basic ' + Buffer.from('fixture:token').toString('base64'));
      const path = '/index.php/apps/deck/api/v1.0/boards/' + board.id;
      if (target.pathname === path) return board;
      assert.equal(target.pathname, path + '/stacks');
      return stacks.map(stack => visible && stack.id === card.stackId ? { ...stack, cards: [card] } : stack);
    };
    const fetchers = { deck: (source, credential) =>
      fetchForSync(apiSyncCredentials(source.type, source, credential), source.projectKey, request, source.fields) };
    const run = listId => as(async () => syncOneList(await Lists.findOneAsync(listId), { fetchers }));
    const rows = () => Cards.rawCollection().find({ boardId, syncExternalId: String(card.id) }).toArray();
    try {
      await Meteor.users.rawCollection().insertOne({ _id: actor, username: 'deck-' + actor, profile: {} });
      await Boards.rawCollection().insertOne({ _id: boardId, title: 'Stack mappings', permission: 'private', archived: false,
        members: [{ userId: actor, isAdmin: true, isActive: true }] });
      for (const [index, swimlaneId] of [firstLane, secondLane].entries()) {
        const listId = listIds[index];
        await Swimlanes.rawCollection().insertOne({ _id: swimlaneId, boardId, title: swimlaneId, archived: false, sort: index });
        await Lists.rawCollection().insertOne({ _id: listId, boardId, swimlaneId, title: listId, archived: false, sort: 0 });
        const projectKey = board.id + '/' + stacks[index].id;
        await as(() => Meteor.server.method_handlers.setListSyncSource.call(invocation, listId, {
          type: 'deck', url, projectKey, username: 'fixture', token: 'token', fields: ['title', 'dueDate', 'dueComplete'],
        }));
      }
      assert.equal((await run(firstList)).created, 1);
      const [original] = await rows();
      assert.equal(original.dueAt.toISOString(), new Date(card.duedate).toISOString());
      await Cards.rawCollection().updateOne({ _id: original._id }, { $set: { description: 'Local note' } });
      card.stackId = 12;
      card.duedate = null;
      card.done = true;
      visible = false;
      assert.equal((await run(firstList)).archived, 0);
      assert.equal((await run(secondList)).created, 0);
      assert.equal((await rows())[0].listId, firstList);
      visible = true;
      const moved = await run(secondList);
      assert.equal(moved.moved, 1, JSON.stringify(moved));
      const [current, extra] = await rows();
      assert.equal(extra, undefined);
      assert.equal(current._id, original._id);
      assert.equal(current.listId, secondList);
      assert.equal(current.swimlaneId, secondLane);
      assert.equal(current.description, 'Local note');
      assert.equal(current.dueAt, null);
      assert.equal(current.dueComplete, true);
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
