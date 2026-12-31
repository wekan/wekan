import { Meteor } from 'meteor/meteor';
import { Random } from 'meteor/random';
import Boards from '/models/boards';
import Swimlanes from '/models/swimlanes';
import Lists from '/models/lists';
import Cards from '/models/cards';
import { requireBoardMutation } from '/models/lib/boardMutationGuard';
import { mayCopyFromBoard } from '/models/lib/boardCardScope';
import { assertListsWritable, assertSwimlaneListsWritable } from './listPermissionGate';
import { copiedScrumMetadata } from '/models/lib/scrumCopy';

async function access({ userId, payload: { source, destination } }) {
  const from = await Boards.findOneAsync(source);
  const to = await Boards.findOneAsync(destination);
  requireBoardMutation(userId, from, 'resumeMove:source', Meteor);
  requireBoardMutation(userId, to, 'resumeMove:destination', Meteor);
  if (!mayCopyFromBoard(from, userId)) throw new Meteor.Error('not-authorized');
  return { from, to };
}

// A restart between the primary card write and its after-update hook can
// leave children behind. Reconcile only the last batch, with live placement.
async function reconcileBatch(job, control) {
  const { source, destination } = job.payload;
  if (!job.progress?.batch?.length) return;
  const { syncCardChildrenBoard } = require('./cardChildrenBoardSync');
  for (const card of await Cards.find({ _id: { $in: job.progress.batch }, boardId: destination }).fetchAsync()) {
    control.check();
    await syncCardChildrenBoard(card._id, card, { boardId: source });
  }
}

// Allocate all destination IDs before changing the parent. Shared lists stay
// on the source board. A restarted worker uses the same IDs even after a rename.
async function planLane(job, lane) {
  const { source, destination, structural } = job.payload;
  const lists = await Lists.find({ boardId: source, deletedAt: null }).fetchAsync();
  const used = new Set(await Cards.rawCollection().distinct('listId', { boardId: source, swimlaneId: lane._id }));
  const names = new Map();
  const mapping = [];
  for (const list of lists) {
    const hasCards = used.delete(list._id);
    if (structural && list.swimlaneId === lane._id) {
      mapping.push({ id: list._id, target: list._id, relocate: true });
    } else if (structural) {
      if (hasCards) {
        mapping.push({ id: list._id, target: Random.id(), create: true });
      }
    } else {
      const match = await Lists.findOneAsync({ boardId: destination, title: list.title, archived: false, deletedAt: null });
      const target = match?._id || names.get(list.title) || Random.id();
      names.set(list.title, target);
      mapping.push({ id: list._id, target, create: !match });
    }
  }
  if (used.size) throw new Meteor.Error('list-not-found');
  return { mapping };
}

async function remainingCards(selector, destination, laneId, listId, control, job) {
  // Moving the card changes the selector itself. No growing array of card
  // IDs or counter that could get ahead of the actual write is needed.
  for (;;) {
    control.check();
    const cards = await Cards.find(selector, { limit: 100 }).fetchAsync();
    if (!cards.length) return;
    await control.checkpoint({ ...job.progress, batch: cards.map(card => card._id) });
    for (const card of cards) {
      control.check();
      await card.move(destination, laneId, listId, card.sort);
    }
    if (await Cards.findOneAsync({ ...selector, _id: cards[0]._id })) throw new Meteor.Error('move-incomplete');
  }
}

export async function moveLane(job, control) {
  const { source, destination, laneId, structural, sort, title } = job.payload;
  const { from, to } = await access(job);
  const lane = await Swimlanes.findOneAsync(laneId);
  if (!lane || ![source, destination].includes(lane.boardId)) throw new Meteor.Error('not-found');
  await assertSwimlaneListsWritable(job.userId, from, laneId);
  const plan = job.progress || await planLane(job, lane);
  if (!job.progress) await control.checkpoint(plan);
  await assertListsWritable(job.userId, to, plan.mapping.map(row => row.target));
  // Card hooks validate the destination parent, so move it first. While the
  // job exists, board repair leaves its remaining source cards alone.
  await reconcileBatch(job, control);
  control.check();
  if (lane.boardId === source) {
    const changed = await Swimlanes.updateAsync({ _id: laneId, boardId: source },
      { $set: { boardId: destination, ...(structural ? {} : { sort, title }) } });
    if (!changed) throw new Meteor.Error('move-incomplete');
  }
  for (const { id, target, create, relocate } of plan.mapping) {
    control.check();
    const existing = await Lists.findOneAsync(target);
    if (relocate && existing?.boardId === source && existing.swimlaneId === laneId) {
      const moved = await Lists.updateAsync({ _id: id, boardId: source, swimlaneId: laneId }, { $set: { boardId: destination } });
      if (!moved) throw new Meteor.Error('move-incomplete');
    } else if (!existing && create) {
      const original = await Lists.findOneAsync({ _id: id, boardId: source });
      if (!original) throw new Meteor.Error('list-not-found');
      const fields = structural ? { ...original } : {
        ...copiedScrumMetadata(original, destination), title: original.title,
        type: original.type, archived: false, wipLimit: original.wipLimit,
      };
      await Lists.insertAsync({ ...fields, _id: target, boardId: destination, swimlaneId: laneId });
    } else if (existing?.boardId !== destination) throw new Meteor.Error('list-not-found');
    await remainingCards({ boardId: source, swimlaneId: laneId, listId: id }, destination, laneId, target, control, job);
  }
  if (await Cards.findOneAsync({ boardId: source, swimlaneId: laneId })) throw new Meteor.Error('move-incomplete');
  await from.getDefaultSwimlineAsync();
}

export async function moveList(job, control) {
  const { source, destination, laneId, listId, title, structural } = job.payload;
  const { from, to } = await access(job);
  await assertListsWritable(job.userId, from, [listId]);
  if (laneId && !await Swimlanes.findOneAsync({ _id: laneId, boardId: destination })) throw new Meteor.Error('invalid-destination');
  const list = await Lists.findOneAsync(listId);
  if (!list || (list.boardId !== source && !(structural && list.boardId === destination))) throw new Meteor.Error('list-not-found');
  if (!structural && (typeof title !== 'string' || !title.trim())) throw new Meteor.Error('list-has-no-title');
  if (!job.progress) {
    const existing = structural ? list : await Lists.findOneAsync({ boardId: destination, title, deletedAt: null, archived: false });
    await control.checkpoint({ target: existing?._id || Random.id(), create: !existing });
  }
  const { target, create } = job.progress;
  await assertListsWritable(job.userId, to, [target]);
  await reconcileBatch(job, control);
  control.check();
  if (structural && list.boardId === source) {
    await Lists.updateAsync({ _id: listId, boardId: source }, { $set: { boardId: destination, swimlaneId: laneId } });
  } else if (create && !await Lists.findOneAsync(target)) {
    await Lists.insertAsync({ ...copiedScrumMetadata(list, destination), _id: target, boardId: destination,
      title, type: list.type, archived: false, wipLimit: list.wipLimit, swimlaneId: laneId });
  }
  if (!await Lists.findOneAsync({ _id: target, boardId: destination })) throw new Meteor.Error('list-not-found');
  await remainingCards({ boardId: source, listId }, destination, laneId, target, control, job);
  return target;
}
