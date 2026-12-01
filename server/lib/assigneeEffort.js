import { Meteor } from 'meteor/meteor';
import Boards from '/models/boards';
import Cards from '/models/cards';
import { allowIsBoardMemberWithWriteAccess } from '/server/lib/utils';
import { listException } from '/server/lib/listPermissionGate';
import { assignedOnlyAllowsCard } from '/models/lib/boardCardScope';

const {
  assigneeEffortSettings, assigneeEffortToHours, assigneeEffortFromHours,
  activeAssigneeEffort, assigneeEffortTotals,
} = require('/models/lib/assigneeEffort');

function boardAdmin(board, userId) {
  return !!userId && (board.members || []).some(member =>
    member.userId === userId && member.isActive !== false && member.isAdmin === true,
  );
}

export async function saveAssigneeEffortSettings(userId, boardId, settings) {
  const board = await Boards.findOneAsync(boardId);
  if (!board || !boardAdmin(board, userId)) throw new Meteor.Error(403, 'Forbidden');
  if (typeof settings?.enabled !== 'boolean' || !['hours', 'days'].includes(settings.unit) ||
      !['self', 'admins', 'members'].includes(settings.writers)) {
    throw new Meteor.Error(400, 'Invalid effort settings');
  }
  const { enabled, unit, writers } = settings;
  await Boards.updateAsync(boardId, { $set: { assigneeEffortSettings: { enabled, unit, writers } } });
}

export async function setAssigneeEffort(userId, boardId, cardId, assigneeId, values) {
  const board = await Boards.findOneAsync(boardId);
  if (!board?.members?.some(member => member.userId === userId && member.isActive === true) ||
      !allowIsBoardMemberWithWriteAccess(userId, board)) throw new Meteor.Error(403, 'Forbidden');
  const settings = assigneeEffortSettings(board.assigneeEffortSettings);
  if (!settings.enabled) throw new Meteor.Error(409, 'Assignee effort is disabled on this board');
  const scope = { _id: cardId, boardId, archived: false, deletedAt: null };
  const card = await Cards.findOneAsync(scope);
  if (!card || !assignedOnlyAllowsCard(board, userId, card)) throw new Meteor.Error(404, 'Card not found');
  if (!(card.assignees || []).includes(assigneeId)) throw new Meteor.Error(404, 'Assignee not found');
  if ((settings.writers === 'admins' && !boardAdmin(board, userId)) ||
      (settings.writers === 'self' && userId !== assigneeId) ||
      (await listException(userId, board, card.listId, 'write')) === false) {
    throw new Meteor.Error(403, 'Forbidden');
  }

  const clear = values === null;
  const estimatedHours = assigneeEffortToHours(values?.estimated, settings.unit);
  const remainingHours = assigneeEffortToHours(values?.remaining, settings.unit);
  if (!clear && (estimatedHours === null || remainingHours === null)) {
    throw new Meteor.Error(400, 'Both effort values must be valid non-negative numbers');
  }

  const field = `assigneeEffort.${Buffer.from(assigneeId).toString('hex')}`;
  const modifier = clear
    ? { $unset: { [field]: '' } }
    : { $set: { [field]: { userId: assigneeId, estimatedHours, remainingHours } } };
  const result = await Cards.rawCollection().updateOne(
    { ...scope, listId: card.listId, assignees: assigneeId },
    { ...modifier, $max: { modifiedAt: new Date() } },
  );
  if (!result.matchedCount) throw new Meteor.Error(409, 'Card assignment changed');
}

export function restAssigneeEffort(card, board) {
  const settings = assigneeEffortSettings(board?.assigneeEffortSettings);
  if (!settings.enabled) return {};
  const rows = activeAssigneeEffort(card);
  const totals = assigneeEffortTotals(rows);
  const inUnit = row => ({
    estimated: assigneeEffortFromHours(row.estimatedHours, settings.unit),
    remaining: assigneeEffortFromHours(row.remainingHours, settings.unit),
  });
  return {
    assigneeEffort: {
      unit: settings.unit,
      assignees: rows.map(row => ({ userId: row.userId, ...inUnit(row) })),
      totals: inUnit(totals),
    },
  };
}

export async function restCardWithAssigneeEffort(card) {
  const { assigneeEffort, ...data } = card;
  const board = await Boards.findOneAsync(card.boardId, { fields: { assigneeEffortSettings: 1 } });
  return { ...data, ...restAssigneeEffort(card, board) };
}
