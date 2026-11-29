import { Meteor } from 'meteor/meteor';
import { check, Match } from 'meteor/check';
import Boards from '/models/boards';
import { ReactiveCache } from '/imports/reactiveCache';
import { startDataHealthScan, repairDataHealthCheck } from '/server/lib/dataHealthScan';

import { boardMemberRoleToFlags } from '/server/lib/utils';
import { recordAdminRouteAction } from '/server/lib/adminRouteAudit';
import { getRawDb } from '/server/lib/mongoStartup';

const { CHECKS, dataHealthDetailPage } = require('/models/lib/dataHealth');

// Admin Panel → Problems → Summary: Start (Data health) and the Repair button behind each
// "Data health: ..." problem (models/lib/dataHealth.js says which checks have a
// repair and which ask for confirmation first). A repair that deletes data
// ('confirm') runs only when the call says confirmed === true - the page sends
// that on the second click - so a bare call, or an old page, cannot delete.

async function requireAdmin() {
  const user = await ReactiveCache.getCurrentUser();
  if (!user || !user.isAdmin) {
    throw new Meteor.Error('not-authorized', 'Admin only');
  }
  return user;
}

Meteor.methods({
  async dataHealthDetails(checkId, offset) {
    check(checkId, Match.OneOf('board-no-admin', 'card-duplicate-number'));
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
      throw new Meteor.Error('data-health-confirm', 'This repair deletes data: confirm it first.');
    }
    this.unblock();
    try {
      return await repairDataHealthCheck(checkId, { confirmed: confirmed === true });
    } catch (error) {
      throw new Meteor.Error('data-health-repair', (error && error.message) || String(error));
    }
  },
});
