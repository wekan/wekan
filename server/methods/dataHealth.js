import { Meteor } from 'meteor/meteor';
import { check, Match } from 'meteor/check';
import Boards from '/models/boards';
import { ReactiveCache } from '/imports/reactiveCache';
import { startDataHealthScan, repairDataHealthCheck } from '/server/lib/dataHealthScan';

import { boardMemberRoleToFlags } from '/server/lib/utils';
import { recordAdminRouteAction } from '/server/lib/adminRouteAudit';
import { getRawDb } from '/server/lib/mongoStartup';

const { detailChecks } = require('/models/lib/dataHealthDetails');
const { CHECKS, dataHealthDetailPage } = require('/models/lib/dataHealth');

// Admin Panel → Problems → Summary: Start (Data health) and the Repair button behind each
// "Data health: ..." problem (models/lib/dataHealth.js says which checks have a
// repair and which ask for confirmation first). A repair that deletes data
// ('confirm') runs only when the call says confirmed === true - the page sends
// that on the second click - so a bare call, or an old page, cannot delete.

async function requireAdmin() {
  const user = await ReactiveCache.getCurrentUser();
  if (user?.isAdmin !== true) {
    throw new Meteor.Error('not-authorized', 'Admin only');
  }
  return user;
}

Meteor.methods({
  async dataHealthDetails(checkId, offset) {
    check(checkId, Match.OneOf(...detailChecks));
    check(offset, Match.Where(value => Number.isSafeInteger(value) && value >= 0));
    await requireAdmin();
    this.unblock();
    const rows = await dataHealthDetailPage(getRawDb(), checkId, offset, 11);
    return { rows: rows.slice(0, 10), hasNext: rows.length > 10 };
  },

  async dataHealthPromoteBoardMember(boardId, memberId) {
    check(boardId, String);
    check(memberId, String);
    const admin = await requireAdmin();
    const db = getRawDb();
    const boards = db.collection('boards');
    const [board, member] = await Promise.all([
      boards.findOne({ _id: boardId }),
      db.collection('users').findOne({ _id: memberId }, { projection: { _id: 1 } }),
    ]);
    const index = Array.isArray(board?.members)
      ? board.members.findIndex(entry => entry?.userId === memberId && entry.isActive === true) : -1;
    if (!member || index < 0 || board.archived || (board.type || 'board') !== 'board') {
      throw new Meteor.Error('not-found');
    }
    const prefix = `members.${index}`;
    const flags = Object.fromEntries(Object.entries(boardMemberRoleToFlags('admin'))
      .map(([key, value]) => [`${prefix}.${key}`, value]));
    const matched = await Boards.direct.updateAsync({
      _id: boardId, archived: { $ne: true }, [`${prefix}.userId`]: memberId, [`${prefix}.isActive`]: true,
    }, { $set: flags, $unset: { [`${prefix}.customRoleId`]: '' } });
    if (!matched) throw new Meteor.Error('not-found');
    await recordAdminRouteAction(admin, 'dataHealthPromoteBoardMember', [boardId, memberId], this.connection?.clientAddress || '');
    startDataHealthScan();
  },

  async dataHealthRenumber(boardId, cardId, number, confirmed) {
    check(boardId, String);
    check(cardId, String);
    check(number, Match.Where(n => Number.isSafeInteger(n) && n > 0));
    check(confirmed, Boolean);
    const admin = await requireAdmin();
    if (!confirmed) throw new Meteor.Error('data-health-confirm');
    const cards = getRawDb().collection('cards');
    const board = await Boards.findOneAsync(boardId);
    if (!board) throw new Meteor.Error('not-found');
    const { replaceDuplicateNumber } = require('/models/lib/cardNumberAssign');
    const { Counters } = require('/models/counters');
    const next = await replaceDuplicateNumber(cards, boardId, Counters.rawCollection(), cardId, number,
      () => board.getNextCardNumber());
    if (!next) throw new Meteor.Error('not-found');
    await recordAdminRouteAction(admin, 'dataHealthRenumber', [boardId, cardId, number, next], this.connection?.clientAddress || '');
    startDataHealthScan();
    return next;
  },

  async dataHealthScanNow() {
    await requireAdmin();
    startDataHealthScan();
    return { started: true };
  },

  async repairDataHealth(checkId, confirmed) {
    check(checkId, String);
    check(confirmed, Match.Optional(Boolean));
    await requireAdmin();
    const kind = (CHECKS.find(c => c.id === checkId) || {}).repair;
    if (kind === 'confirm' && confirmed !== true) {
      throw new Meteor.Error('data-health-confirm', 'Confirm this repair first.');
    }
    this.unblock();
    try {
      return await repairDataHealthCheck(checkId, { confirmed: confirmed === true });
    } catch (error) {
      throw new Meteor.Error('data-health-repair', (error && error.message) || String(error));
    }
  },
});
