import assert from 'node:assert/strict';
import { DDP } from 'meteor/ddp';
import { Meteor } from 'meteor/meteor';
import { Random } from 'meteor/random';
import Boards from '/models/boards';
import Cards from '/models/cards';
import CardComments from '/models/cardComments';
import Checklists from '/models/checklists';
import ChecklistItems from '/models/checklistItems';
import Lists from '/models/lists';
import Swimlanes from '/models/swimlanes';
import ListSyncCredentials from '/models/listSyncCredentials';
import ListSyncTargets from '/server/lib/listSyncTargets';
import { PlankaChecklistDeletes, rememberPlankaChecklistDeletion } from '/server/lib/plankaChecklistDeletes';
import { PlankaCommentDeletes, rememberPlankaCommentDeletion } from '/server/lib/plankaCommentDeletes';
import { fetchForSync } from '/models/lib/apiImport/planka';
import { syncOneList } from '/server/listSync';

const { apiSyncCredentials } = require('/models/lib/apiSyncSources');

describe('Planka mapped list Sync', function () {
  this.timeout(60000);

  it('moves a card without duplicating checklist items or losing pending write-back', async function () {
    if (!Meteor.isAppTest) this.skip();
    const [actor, boardId, lane, readyList, doneList] = Array.from({ length: 5 }, () => Random.id());
    const listIds = [readyList, doneList];
    const invocation = { userId: actor, isSimulation: false, connection: null, setUserId() {}, unblock() {} };
    const as = work => DDP._CurrentMethodInvocation.withValue(invocation, work);
    const url = 'https://planka.example.test';
    const board = { id: 'release', name: 'Release project' };
    const lists = [{ id: 'ready', name: 'Review', type: 'active' }, { id: 'done', name: 'Review', type: 'active' }];
    const card = { id: 'work', boardId: board.id, listId: 'ready', name: 'Release notes', description: null, commentsTotal: 0 };
    const checklist = { id: 'steps', cardId: card.id, name: 'Steps' };
    const first = { id: 'check', taskListId: checklist.id, name: 'Verify', isCompleted: false };
    const obsolete = { id: 'obsolete', taskListId: checklist.id, name: 'Remove', isCompleted: false };
    let tasks = [first, obsolete];
    const label = { id: 'release-label', name: 'Release', color: 'berry-red' };
    const link = { id: 'card-label', cardId: card.id, labelId: label.id };
    let cardLabels = [link];
    const comment = { id: 'note', text: 'Original remote comment' };
    const obsoleteComment = { id: 'obsolete-note', text: 'Original deleted comment' };
    let comments = [];
    let visible = true;
    const writes = [];
    const request = async (address, options) => {
      const target = new URL(address);
      assert.equal(target.origin, url);
      if (target.pathname === '/api/access-tokens') {
        assert.deepEqual(options.body, { emailOrUsername: 'fixture', password: 'password' });
        return { item: 'session' };
      }
      assert.equal(options.headers.Authorization, 'Bearer session');
      if (target.pathname === '/api/access-tokens/me') return {};
      if (target.pathname === '/api/boards/release') return structuredClone({
        item: board, included: { lists, cards: visible ? [card] : [], taskLists: [checklist], tasks, labels: [label], cardLabels },
      });
      if (target.pathname === '/api/cards/work' && options.method === 'GET') return { item: { ...card }, included: { cardLabels } };
      if (target.pathname === '/api/cards/work/comments' && options.method === 'GET') return { items: structuredClone(comments) };
      assert.equal(card.listId, 'done');
      if (target.pathname === '/api/cards/work' && options.method === 'PATCH') {
        writes.push('card');
        Object.assign(card, options.body);
        return { item: { ...card } };
      }
      if (target.pathname === '/api/cards/work/card-labels/labelId:release-label' && options.method === 'DELETE') {
        writes.push('delete label');
        cardLabels = [];
        return { item: link };
      }
      if (target.pathname === '/api/tasks/check' && options.method === 'PATCH') {
        writes.push('item');
        Object.assign(first, options.body);
        return { item: { ...first } };
      }
      if (target.pathname === '/api/tasks/obsolete' && options.method === 'DELETE') {
        writes.push('delete item');
        tasks = [first];
        return { item: obsolete };
      }
      if (target.pathname === '/api/comments/note' && options.method === 'PATCH') {
        writes.push('comment');
        Object.assign(comment, options.body);
        return { item: { ...comment } };
      }
      if (target.pathname === '/api/comments/obsolete-note' && options.method === 'DELETE') {
        writes.push('delete comment');
        comments = [comment];
        return { item: obsoleteComment };
      }
      assert.fail(options.method + ' ' + target.pathname);
    };
    const fetchers = { planka: (source, credential) =>
      fetchForSync(apiSyncCredentials(source.type, source, credential), source.projectKey, request, source.fields) };
    const run = listId => as(async () => syncOneList(await Lists.findOneAsync(listId), {
      fetchers, writeBackIo: { request },
    }));
    const rows = () => Cards.rawCollection().find({ boardId, syncExternalId: card.id }).toArray();
    try {
      await Meteor.users.rawCollection().insertOne({ _id: actor, username: 'planka-' + actor, profile: {} });
      await Boards.rawCollection().insertOne({ _id: boardId, title: 'List mappings', permission: 'private', archived: false,
        members: [{ userId: actor, isAdmin: true, isActive: true }] });
      await Swimlanes.rawCollection().insertOne({ _id: lane, boardId, title: 'Work', archived: false, sort: 0 });
      for (const [index, listId] of listIds.entries()) {
        await Lists.rawCollection().insertOne({ _id: listId, boardId, swimlaneId: lane, title: listId, archived: false, sort: 0 });
        const projectKey = board.id + '/' + lists[index].id;
        await as(() => Meteor.server.method_handlers.setListSyncSource.call(invocation, listId, {
          type: 'planka', url, projectKey, username: 'fixture', token: 'password',
          fields: ['title', 'checklists', 'comments', 'labels'], writeBack: true,
        }));
        await Lists.rawCollection().updateOne({ _id: listId },
          { $set: { 'syncSource.plankaLabelWriteBackSince': new Date(index + 1) } });
      }
      assert.equal((await run(readyList)).created, 1);
      const [original] = await rows();
      const scope = { boardId, cardId: original._id };
      assert.equal(original.plankaLabelBaseline.localIds.length, 1);
      await Cards.rawCollection().updateOne({ _id: original._id }, { $set: { labelIds: [] } });
      const entry = await ChecklistItems.rawCollection().findOne({ ...scope, plankaRemoteId: first.id });
      const removed = await ChecklistItems.rawCollection().findOne({ ...scope, plankaRemoteId: obsolete.id });
      assert.equal(entry.title, first.name);
      await rememberPlankaChecklistDeletion(removed, original, true);
      await ChecklistItems.rawCollection().deleteOne({ _id: removed._id });
      await ChecklistItems.rawCollection().updateOne({ _id: entry._id }, { $set: { title: 'Local checklist edit' } });
      comments = [comment, obsoleteComment];
      card.commentsTotal = comments.length;
      const savedComment = { _id: Random.id(), ...scope, userId: actor, text: 'Local comment edit',
        plankaSentCommentId: 'planka:' + comment.id,
        plankaCommentSentBaseline: { sourceKey: original.syncSourceKey, cardId: card.id, text: comment.text } };
      await CardComments.rawCollection().insertOne(savedComment);
      await rememberPlankaCommentDeletion({
        _id: Random.id(), ...scope, plankaSentCommentId: 'planka:' + obsoleteComment.id,
        plankaCommentSentBaseline: { sourceKey: original.syncSourceKey, cardId: card.id, text: obsoleteComment.text },
      }, original);
      card.listId = 'done';
      visible = false;
      assert.equal((await run(readyList)).archived, 0);
      assert.equal((await run(doneList)).created, 0);
      assert.equal((await rows())[0].listId, readyList);
      visible = true;
      assert.equal((await run(doneList)).moved, 1);
      const [moved, extra] = await rows();
      assert.equal(extra, undefined);
      assert.equal(moved._id, original._id);
      assert.equal(moved.listId, doneList);
      assert.deepEqual(moved.labelIds, []);
      assert.equal((await ChecklistItems.rawCollection().findOne(scope))._id, entry._id);
      assert.equal(await ChecklistItems.rawCollection().countDocuments(scope), 1);
      assert.equal(await Checklists.rawCollection().countDocuments(scope), 1);
      assert.equal(await CardComments.rawCollection().countDocuments(scope), 1);
      await Cards.rawCollection().updateOne({ _id: original._id }, { $set: { title: 'Local rename' } });
      await run(doneList);
      assert.deepEqual(new Set(writes), new Set(['card', 'item', 'delete item', 'comment', 'delete comment', 'delete label']));
      assert.equal(writes.length, 6);
      assert.equal(first.name, 'Local checklist edit');
      assert.equal(comment.text, 'Local comment edit');
      assert.equal(await PlankaChecklistDeletes.rawCollection().countDocuments(scope), 0);
      assert.equal(await PlankaCommentDeletes.rawCollection().countDocuments(scope), 0);
    } finally {
      await ListSyncTargets.rawCollection().deleteMany({ listId: { $in: listIds } });
      await ListSyncCredentials.rawCollection().deleteMany({ listId: { $in: listIds } });
      await PlankaChecklistDeletes.rawCollection().deleteMany({ boardId });
      await PlankaCommentDeletes.rawCollection().deleteMany({ boardId });
      await CardComments.rawCollection().deleteMany({ boardId });
      await ChecklistItems.rawCollection().deleteMany({ boardId });
      await Checklists.rawCollection().deleteMany({ boardId });
      await Cards.rawCollection().deleteMany({ boardId });
      await Lists.rawCollection().deleteMany({ boardId });
      await Swimlanes.rawCollection().deleteMany({ boardId });
      await Boards.rawCollection().deleteOne({ _id: boardId });
      await Meteor.users.rawCollection().deleteOne({ _id: actor });
    }
  });
});
