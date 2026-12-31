import { defaultBoardPermission } from '/models/lib/sandstormBoards';
import ChangeHistory from '/models/changeHistory';
import { boardLabelSnapshot } from '/server/lib/boardLabelHistory';
import { sendRevision, checkRevision, writeRevision, revisionSelector, sendRevisionConflict } from '/server/lib/restRevision';
import { Meteor } from 'meteor/meteor';
import { WebApp } from 'meteor/webapp';
import { DDP } from 'meteor/ddp';
import { check, Match } from 'meteor/check';
import { Random } from 'meteor/random';
import { Authentication } from '/server/authentication';
import { sendJsonResult } from '/server/apiMiddleware';
import { allowIsBoardAdmin, boardMemberRoleToFlags } from '/server/lib/utils';
import { reconcileBoardTeamMembers } from '/models/lib/reconcileBoardTeamMembers';
import {
  isInvitedToBoard,
  planQuitBoard,
} from '/models/lib/boardInvites';
import { buildBoardLabel } from '/models/lib/restLabel';
import { isCsvMappingShape } from '/models/lib/csvImportMapping';
import { isAttachmentAuthShape } from '/models/lib/importAttachmentAuth';
import { LABEL_COLORS } from '/models/metadata/colors';
import { filterUserBoards } from '/server/lib/boardListFilter';
import { ReactiveCache } from '/imports/reactiveCache';
import Actions from '/models/actions';
import Attachments from '/models/attachments';
import { liveAttachments } from '/models/lib/attachmentSoftDelete';
import Activities from '/models/activities';
import Boards from '/models/boards';
import Cards from '/models/cards';
import Integrations from '/models/integrations';
import Lists from '/models/lists';
import Rules from '/models/rules';
import Swimlanes from '/models/swimlanes';
import TableVisibilityModeSettings from '/models/tableVisibilityModeSettings';
import { assertMayCreateBoard } from '/server/lib/boardCreationGuard';
import Triggers from '/models/triggers';
import Users from '/models/users';
import { ensureIndex } from '/server/lib/mongoStartup';
import { getFeatureFlags } from '/models/lib/featureFlags';
import RecoveryEvents from '/models/recoveryEvents';
import { recordRecoveryAudit } from '/server/lib/recoveryAudit';
import { publicErrorData } from '/server/lib/apiResponseHelpers';

const { getTranslatedString } = require('/models/lib/modelTranslation');
const { readableWithoutMembership, withoutMembershipSelectors, isOpenPermission } = require('/models/lib/boardPermission');
const { nullSafeTimeIncrement } = require('/models/lib/spentTime');

async function boardRemover(doc) {
  for (const element of [
    Cards,
    Lists,
    Swimlanes,
    Integrations,
    Rules,
    Activities,
    Triggers,
    // #4266: also remove the board's rule Actions, which were previously left
    // orphaned when a board was deleted (Rules and Triggers were removed but
    // Actions were not).
    Actions,
  ]) {
    await element.removeAsync({ boardId: doc._id });
  }

  // History.md §12.4: THE one hard delete of attachments. Every attachment of
  // the board - live and soft-deleted alike, card attachments and board
  // backgrounds - and its file in the storage backend go with the board. In
  // ordinary use a board only gets here through permanentlyDeleteArchivedBoards
  // (Global Admin, Admin Panel / Problems / Delete enabled, archived board).
  // tests/attachmentSoftDeleteNoHardDelete.test.cjs allows this call here and
  // nowhere else.
  await Attachments.removeAsync({ 'meta.boardId': doc._id });

  // #2339/#5850: when a Template Container board is deleted, clear it from the
  // profile of any user pointing at it so no save/insert-from-template path is
  // left referencing a dead board. ensureTemplatesBoard / the "Add Template
  // Container" button can then create a fresh one on demand.
  if (doc.type === 'template-container') {
    // Clear the pointers so no save/insert-from-template path references a dead
    // board. The schema marks these fields optional:true so this $unset does not
    // trip SimpleSchema's required check.
    await Users.updateAsync(
      { 'profile.templatesBoardId': doc._id },
      {
        $unset: {
          'profile.templatesBoardId': '',
          'profile.cardTemplatesSwimlaneId': '',
          'profile.listTemplatesSwimlaneId': '',
          'profile.boardTemplatesSwimlaneId': '',
        },
      },
      { multi: true },
    );
  }

  // #4205: when an individual board template (type 'template-board', the
  // board a "Board Templates" linked card points at) is deleted, clear it as
  // anyone's default board template so board creation falls back to its
  // normal blank-board behavior instead of failing against a dead board id.
  if (doc.type === 'template-board') {
    await Users.updateAsync(
      { 'profile.defaultBoardTemplateBoardId': doc._id },
      {
        $unset: {
          'profile.defaultBoardTemplateId': '',
          'profile.defaultBoardTemplateBoardId': '',
        },
      },
      { multi: true },
    );
  }
}

const foreachRemovedMember = (doc, modifier, callback) => {
  Object.keys(modifier).forEach(set => {
    if (modifier[set] !== false) {
      return;
    }

    const parts = set.split('.');
    if (
      parts.length === 3 &&
      parts[0] === 'members' &&
      parts[2] === 'isActive'
    ) {
      callback(doc.members[parts[1]].userId);
    }
  });
};

Meteor.methods({
  // A membership compare-and-set needs a full server selector. Untrusted
  // client collection updates are restricted to a single id.
  async 'boards.removeMember'(boardId, memberId) {
    check(boardId, String);
    check(memberId, String);
    if (!this.userId || !boardId || !memberId) throw new Meteor.Error('not-authorized');
    const board = await Boards.findOneAsync(boardId);
    if (!board?.hasAdmin(this.userId)) throw new Meteor.Error('not-authorized');
    if (!board.hasMember(memberId)) return false;
    if (board.hasAdmin(memberId) && board.activeAdmins().length <= 1) throw new Meteor.Error('not-authorized');
    if (!await board.removeMember(memberId)) throw new Meteor.Error('board-members-changed');
    return true;
  },
  async 'boards.addLabel'(boardId, name, color, dueAt) {
    check(boardId, String);
    check(name, String);
    check(color, String);
    check(dueAt, Match.Maybe(Date));
    await Authentication.checkBoardAdmin(this.userId, boardId);
    const board = await Boards.findOneAsync(boardId);
    if (!board) throw new Meteor.Error('not-found');
    return board.addLabel(name, color, dueAt);
  },

  // #6947: Board Settings / Date's due date colours, a board admin's. A
  // null threshold restores the default. Red can start up to a year before
  // or after the due date.
  async setBoardDueThresholds(boardId, dueSoonHours, overdueAfterHours) {
    check(boardId, String);
    check(dueSoonHours, Match.OneOf(Number, null));
    check(overdueAfterHours, Match.OneOf(Number, null));
    const { MAX_THRESHOLD_HOURS, validThresholdHours } = require('/models/lib/dueDateThresholds');
    if ((dueSoonHours !== null && !validThresholdHours(dueSoonHours)) ||
        (overdueAfterHours !== null && !validThresholdHours(overdueAfterHours, -MAX_THRESHOLD_HOURS))) {
      throw new Meteor.Error('invalid-due-threshold');
    }
    const board = await ReactiveCache.getBoard(boardId);
    if (!this.userId || !board || !allowIsBoardAdmin(this.userId, board)) {
      throw new Meteor.Error('not-authorized');
    }
    const $set = {}, $unset = {};
    if (dueSoonHours === null) $unset.dueSoonHours = ''; else $set.dueSoonHours = dueSoonHours;
    if (overdueAfterHours === null) $unset.overdueAfterHours = ''; else $set.overdueAfterHours = overdueAfterHours;
    return Boards.updateAsync(boardId, { ...(Object.keys($set).length ? { $set } : {}), ...(Object.keys($unset).length ? { $unset } : {}) });
  },
  async setBoardMinicardDateDisplay(boardId, field, enabled) {
    check(boardId, String);
    check(field, Match.OneOf('showMinicardDateTime', 'showMinicardDateRelative'));
    check(enabled, Boolean);
    const board = await ReactiveCache.getBoard(boardId);
    if (!this.userId || !board || !allowIsBoardAdmin(this.userId, board)) {
      throw new Meteor.Error('not-authorized');
    }
    return Boards.updateAsync(boardId, { $set: { [field]: enabled } });
  },
  async setBoardDateFormat(boardId, dateFormat, override) {
    check(boardId, String);
    check(dateFormat, String);
    check(override, Boolean);
    const board = await ReactiveCache.getBoard(boardId);
    if (!this.userId || !board || !allowIsBoardAdmin(this.userId, board)) {
      throw new Meteor.Error('not-authorized');
    }
    return Boards.updateAsync(boardId, { $set: { dateFormat, dateFormatOverride: override } });
  },
  async createBoardWithInitialSwimlanes(payload) {
    check(
      payload,
      Match.ObjectIncluding({
        title: String,
        slug: String,
        permission: Match.Maybe(String),
        type: Match.Maybe(String),
        migrationVersion: Match.Maybe(Number),
        swimlanes: Match.Maybe(Array),
        personalTemplateSort: Match.Optional(Number),
      }),
    );

    const {
      title,
      slug,
      type = 'board',
      permission: requestedPermission = defaultBoardPermission(Meteor.settings?.public?.sandstorm, type),
      migrationVersion = 1,
      swimlanes = [],
      personalTemplateSort,
    } = payload;

    for (const swimlane of swimlanes) {
      check(swimlane, Object);
      check(swimlane.title, String);
      check(swimlane.sort, Match.Maybe(Number));
      check(swimlane.type, Match.Maybe(String));
      // #2339/#5850: 'card' | 'list' | 'board' marks which template-container
      // swimlane this is, so the user's profile pointers can be wired below.
      check(swimlane.role, Match.Maybe(String));
    }

    if (!this.userId) {
      throw new Meteor.Error('not-authorized');
    }

    // #4475: an admin can restrict board creation to admins only. One check,
    // shared with every other path that creates a board (CreateBleed,
    // server/lib/boardCreationGuard.js).
    await assertMayCreateBoard(this.userId, { source: 'createBoardWithInitialSwimlanes', type });

    const { featureProfileBoardTemplate, initializeFeatureProfileBoardTemplate } = require('/server/lib/featureProfileBoardTemplate');
    const template = type === 'board' ? await featureProfileBoardTemplate(this.userId) : null;
    if (!template && type === 'board' && Number.isFinite(personalTemplateSort)) {
      const user = await Users.findOneAsync(this.userId, { fields: { 'profile.defaultBoardTemplateBoardId': 1 } });
      const personal = user?.profile?.defaultBoardTemplateBoardId;
      if (personal) {
        try {
          return await Meteor.callAsync('copyBoard', personal, { sort: personalTemplateSort, title, type: 'board' });
        } catch (error) {
          if (!['not-found', 'not-authorized'].includes(error.error)) throw error;
        }
      }
    }

    // Apply the instance visibility policy on this server-side insert too.
    // Collection allow/deny does not run for insertAsync inside a method.
    const privateOnly = await TableVisibilityModeSettings.findOneAsync(
      'tableVisibilityMode-allowPrivateOnly',
    );
    const permission = privateOnly?.booleanValue ? 'private' : requestedPermission;
    if (privateOnly?.booleanValue && isOpenPermission(requestedPermission)) {
      try {
        require('/server/lib/securityLog').record({
          key: 'authz.board-visibility', action: 'blocked',
          source: 'createBoardWithInitialSwimlanes',
          detail: 'Public board creation overridden by private-only policy.',
        });
      } catch (e) { /* logging must never break the guard */ }
    }

    const boardId = await Boards.insertAsync({
      title,
      slug,
      permission,
      type,
      migrationVersion,
      members: [
        {
          userId: this.userId,
          isAdmin: true,
          isActive: true,
          isNoComments: false,
          isCommentOnly: false,
          isWorker: false,
        },
      ],
    });

    // #2339/#5850: when the user creates a Template Container board (via the
    // "Add Template Container" button on All Boards / Templates), register it
    // and its three swimlanes as the user's active templates board so that
    // adding Card/List/Swimlane/Board templates to it actually works -- the
    // swimlane.isCardTemplatesSwimlane()/... helpers compare against these
    // profile pointers. Without this the container would look right but stay
    // inert. We point the profile at this newly-created container (the most
    // recently created one becomes the active one).
    const templateRolePointers = {
      card: 'profile.cardTemplatesSwimlaneId',
      list: 'profile.listTemplatesSwimlaneId',
      board: 'profile.boardTemplatesSwimlaneId',
    };
    const isTemplateContainer = type === 'template-container';
    const profilePointerSet = {};
    if (isTemplateContainer) {
      profilePointerSet['profile.templatesBoardId'] = boardId;
    }

    const templateLaneId = template && await initializeFeatureProfileBoardTemplate(boardId, template);
    for (const swimlane of templateLaneId ? [] : swimlanes) {
      const swimlaneId = await Swimlanes.insertAsync({
        title: swimlane.title,
        boardId,
        sort: swimlane.sort,
        type: swimlane.type,
      });
      if (isTemplateContainer && templateRolePointers[swimlane.role]) {
        profilePointerSet[templateRolePointers[swimlane.role]] = swimlaneId;
      }
    }

    if (Object.keys(profilePointerSet).length) {
      await Users.updateAsync(this.userId, { $set: profilePointerSet });
    }

    return boardId;
  },

  async getBackgroundImageURL(boardId) {
    check(boardId, String);
    const board = await ReactiveCache.getBoard(boardId, {}, { backgroundImageUrl: 1 });
    // Only return the background for boards the caller is allowed to see.
    if (!board || !board.isVisibleBy({ _id: this.userId })) {
      throw new Meteor.Error('error-notAuthorized');
    }
    return board;
  },

  async quitBoard(boardId) {
    check(boardId, String);
    if (!this.userId) throw new Meteor.Error('error-notAuthorized');
    const board = await ReactiveCache.getBoard(boardId);
    if (!board) {
      throw new Meteor.Error('error-board-doesNotExist');
    }

    const userId = this.userId;
    const user = await ReactiveCache.getUser(userId);
    // #4730: quitting (or declining an invitation to) a board must also clear
    // the pending invitation, otherwise a follow-up acceptInvite call — the
    // decline flow on the All Boards page issues one — re-activates the
    // membership and the declined board stays in the personal overview. A user
    // holding only a stale invitation (no member entry, e.g. after an admin
    // removed them) may also quit: their invitation is cleared instead of
    // throwing error-board-notAMember, so the board can always be removed
    // from the personal overview.
    // #4265: a board reached through a team, organization or e-mail domain is
    // hidden for this user instead (models/lib/boardInvites.js).
    const { reachesBoardOtherwise, hiddenBoardsAfter } = require('/models/lib/boardInvites');
    const reachableOtherwise = !!user && reachesBoardOtherwise(board, {
      teamIds: typeof user.teamIds === 'function' ? user.teamIds() : [],
      orgIds: typeof user.orgIds === 'function' ? user.orgIds() : [],
      emailDomains: typeof user.emailDomains === 'function' ? user.emailDomains() : [],
    });
    const plan = planQuitBoard({
      isMember: board.memberIndex(userId) >= 0,
      isInvited: isInvitedToBoard(user && user.profile, boardId),
      reachableOtherwise,
    });
    if (!plan.ok) {
      throw new Meteor.Error(plan.error);
    }

    if (plan.pullInvite) {
      await Users.updateAsync(userId, {
        $pull: { 'profile.invitedBoards': boardId },
      });
    }
    if (plan.removeMember) {
      if (!(await board.removeMember(userId))) throw new Meteor.Error('board-members-changed');
    }
    if (plan.hide) {
      await Users.updateAsync(userId, { $set: {
        'profile.hiddenBoards': hiddenBoardsAfter(user.profile && user.profile.hiddenBoards, boardId, true) } });
    }
    return true;
  },

  // #4265: bring a hidden board back to All Boards (Member Settings / Hidden
  // boards). Only the caller's own list changes; access is the board's own.
  async restoreHiddenBoard(boardId) {
    check(boardId, String);
    if (!this.userId) throw new Meteor.Error('error-notAuthorized');
    const user = await ReactiveCache.getUser(this.userId);
    const { hiddenBoardsAfter } = require('/models/lib/boardInvites');
    await Users.updateAsync(this.userId, { $set: {
      'profile.hiddenBoards': hiddenBoardsAfter(user && user.profile && user.profile.hiddenBoards, boardId, false) } });
    return true;
  },

  async acceptInvite(boardId) {
    check(boardId, String);
    if (!this.userId) throw new Meteor.Error('error-notAuthorized');
    const board = await ReactiveCache.getBoard(boardId);
    if (!board) {
      throw new Meteor.Error('error-board-doesNotExist');
    }

    // Invitations already activate the member when issued. A pending
    // notification must never undo a later removal or ownership transfer.
    const consumed = await Meteor.users.updateAsync(
      { _id: this.userId, 'profile.invitedBoards': boardId },
      { $pull: { 'profile.invitedBoards': boardId } },
    );
    return !!consumed && board.hasMember(this.userId);
  },

  async myLabelNames() {
    let names = [];
    const boards = await Boards.userBoards(this.userId);
    for (const board of boards) {
      if (board.labels !== undefined) {
        names = names.concat(
          board.labels
            .filter(label => !!label.name)
            .map(label => label.name),
        );
      }
    }
    return [...new Set(names)].sort();
  },

  async myBoardNames() {
    const boards = await Boards.userBoards(this.userId);
    return [...new Set(boards.map(board => board.title))].sort();
  },

  // setAllBoardsHideActivities() was here. It bulk-set showActivities:false on
  // EVERY board document, which overwrote each board's own value for good and
  // still did nothing for boards created afterwards. Hiding activities
  // everywhere is one global setting now - Admin Panel / Settings / Hide board
  // activities on all boards, stored as Settings.hideBoardActivitiesOnAllBoards
  // and read once by the activity feed - so turning it off restores every
  // board's own setting. The method is removed rather than left callable: it is
  // unreachable from the UI and its only effect was the destructive write.
  async archiveBoard(boardId) {
    check(boardId, String);
    const board = await ReactiveCache.getBoard(boardId);
    if (!board) {
      throw new Meteor.Error('error-board-doesNotExist');
    }

    const userId = this.userId;
    // Archiving a board hides it for everyone, so it is a board-admin action,
    // matching the client gating (boardArchive.js `isBoardAdmin`) and the
    // Boards.allow update/remove rules. Previously any member (incl. read-only)
    // could archive a board over DDP. Global admins are also allowed.
    const user = await ReactiveCache.getUser(userId);
    if (!board.hasAdmin(userId) && !(user && user.isAdmin)) {
      throw new Meteor.Error('error-board-notAdmin');
    }

    await board.archive();
    return true;
  },

  // The other direction, and gated the same way. Restoring puts a board back in
  // front of everyone who can see it, so it is a board-admin action exactly as
  // archiving is - and the two must agree, or one of them is the way round the
  // check.
  //
  // It exists because a board can now be brought back by DRAGGING it out of the
  // Archive, one board or a whole multi-selection at a time; the archive page's
  // own button called `board.restore()` straight from the client, which the
  // allow rules permit for a board admin but which cannot answer for a list of
  // boards or say why it refused. docs/Features/All-Boards/Archive.md
  async restoreBoard(boardId) {
    check(boardId, String);
    const board = await ReactiveCache.getBoard(boardId);
    if (!board) {
      throw new Meteor.Error('error-board-doesNotExist');
    }

    const userId = this.userId;
    const user = await ReactiveCache.getUser(userId);
    if (!board.hasAdmin(userId) && !(user && user.isAdmin)) {
      throw new Meteor.Error('error-board-notAdmin');
    }

    await board.restore();
    return true;
  },

  // Permanently remove archived boards selected in All Boards / Archive.
  // The server enforces every gate even against a forged DDP call: Global
  // Admin, the explicit permanent-delete setting, and archived boards only.
  // Validate the whole selection before deleting the first board so one bad id
  // cannot leave a partially applied bulk action.
  async permanentlyDeleteArchivedBoards(boardIds) {
    const attemptedIds = Array.isArray(boardIds)
      ? [...new Set(boardIds.filter(id => typeof id === 'string'))].slice(0, 200)
      : [];
    let attemptedBoards = attemptedIds.map(_id => ({ _id, title: '' }));
    let user;
    let username = 'unknown';

    try {
      // audit-argument-checks must see the method argument before the first
      // await. Otherwise the asynchronous user lookup can leave the audit
      // context believing boardIds was never checked and mask the real result
      // with "Did not check() all arguments".
      check(boardIds, [String]);
      user = this.userId && await ReactiveCache.getUser(this.userId);
      username = user?.username || user?._id || 'unknown';
      const ids = [...new Set(boardIds)];
      if (!ids.length || ids.length > 200) {
        throw new Meteor.Error('invalid-board-selection');
      }

      const foundBoards = await Boards.find(
        { _id: { $in: ids } },
        { fields: { _id: 1, title: 1, archived: 1 } },
      ).fetchAsync();
      const foundById = new Map(foundBoards.map(board => [board._id, board]));
      attemptedBoards = ids.map(_id => foundById.get(_id) || { _id, title: '' });

      if (user?.isAdmin !== true || !getFeatureFlags().enablePermanentDelete) {
        throw new Meteor.Error('not-authorized', 'Permanent delete is disabled.');
      }
      if (foundBoards.length !== ids.length || foundBoards.some(board => !board.archived)) {
        throw new Meteor.Error(
          'not-archived',
          'Only archived boards can be permanently deleted.',
        );
      }
      for (const board of foundBoards) {
        await Boards.removeAsync(board._id);
        await recordRecoveryAudit({
          type: RecoveryEvents.types.BOARD_PERMANENTLY_DELETED,
          user,
          connection: this.connection,
          done: true,
          deletedData: true,
          boards: [board],
          detail: `Global Admin ${username} (${user._id}) permanently deleted board ${board._id} titled ${JSON.stringify(board.title || '')}.`,
        });
      }
      return { deleted: foundBoards.length };
    } catch (error) {
      // A malformed argument still belongs in Recovery. Resolve the actor here
      // only when validation failed before the ordinary lookup above.
      if (!user && this.userId) {
        try {
          user = await ReactiveCache.getUser(this.userId);
          username = user?.username || user?._id || 'unknown';
        } catch {
          // Best effort: the original deletion error is the one returned.
        }
      }
      await recordRecoveryAudit({
        type: RecoveryEvents.types.BOARD_PERMANENTLY_DELETED,
        user,
        connection: this.connection,
        done: false,
        boards: attemptedBoards,
        detail: `User ${username} (${user?._id || 'not logged in'}) failed to permanently delete boards ${attemptedBoards.map(board => `${board._id} titled ${JSON.stringify(board.title || '')}`).join(', ') || '(none)'}: ${error.reason || error.message || 'unknown error'}.`,
      });
      throw error;
    }
  },

  async setBoardOrgs(boardOrgsArray, currBoardId) {
    check(boardOrgsArray, Array);
    check(currBoardId, String);

    const userId = this.userId;
    if (!userId) {
      throw new Meteor.Error('not-authorized', 'You must be logged in to perform this action.');
    }

    const board = await ReactiveCache.getBoard(currBoardId);
    if (!board) {
      throw new Meteor.Error('board-not-found', 'Board not found.');
    }
    if (!allowIsBoardAdmin(userId, board)) {
      throw new Meteor.Error('not-authorized', 'You must be a board admin to perform this action.');
    }

    for (const org of boardOrgsArray) {
      check(org.orgId, String);
      check(org.orgDisplayName, String);
      check(org.isActive, Boolean);
    }
    // #5141: only organizations the board admin belongs to may be added.
    const orgUser = await Meteor.users.findOneAsync(userId, { fields: { orgs: 1, isAdmin: 1 } });
    const { forbiddenNewGroupIds } = require('/models/lib/boardGroupLinks');
    if (forbiddenNewGroupIds({ previous: board.orgs, next: boardOrgsArray, key: 'orgId',
      ownIds: ((orgUser && orgUser.orgs) || []).map(o => o && o.orgId), isSiteAdmin: !!(orgUser && orgUser.isAdmin) }).length) {
      throw new Meteor.Error('not-authorized', 'You can add only organizations you belong to.');
    }

    await Boards.updateAsync(currBoardId, {
      $set: {
        orgs: boardOrgsArray,
      },
    });
  },

  async setBoardTeams(boardTeamsArray, membersArray, currBoardId) {
    check(boardTeamsArray, Array);
    check(membersArray, Array);
    check(currBoardId, String);

    const userId = this.userId;
    if (!userId) {
      throw new Meteor.Error('not-authorized', 'You must be logged in to perform this action.');
    }

    const board = await ReactiveCache.getBoard(currBoardId);
    if (!board) {
      throw new Meteor.Error('board-not-found', 'Board not found.');
    }
    if (!allowIsBoardAdmin(userId, board)) {
      throw new Meteor.Error('not-authorized', 'You must be a board admin to perform this action.');
    }

    for (const team of boardTeamsArray) {
      check(team.teamId, String);
      check(team.teamDisplayName, String);
      check(team.isActive, Boolean);
    }
    // #5141: only teams the board admin belongs to may be added.
    const teamUser = await Meteor.users.findOneAsync(userId, { fields: { teams: 1, isAdmin: 1 } });
    const { forbiddenNewGroupIds } = require('/models/lib/boardGroupLinks');
    if (forbiddenNewGroupIds({ previous: board.teams, next: boardTeamsArray, key: 'teamId',
      ownIds: ((teamUser && teamUser.teams) || []).map(t => t && t.teamId), isSiteAdmin: !!(teamUser && teamUser.isAdmin) }).length) {
      throw new Meteor.Error('not-authorized', 'You can add only teams you belong to.');
    }

    for (const member of membersArray) {
      check(member.userId, String);
      check(member.isAdmin, Boolean);
      check(member.isActive, Boolean);
      if (member.isNoComments !== undefined) check(member.isNoComments, Boolean);
      if (member.isCommentOnly !== undefined) check(member.isCommentOnly, Boolean);
      if (member.isWorker !== undefined) check(member.isWorker, Boolean);
      if (member.isNormalAssignedOnly !== undefined) check(member.isNormalAssignedOnly, Boolean);
      if (member.isCommentAssignedOnly !== undefined) check(member.isCommentAssignedOnly, Boolean);
      if (member.isReadOnly !== undefined) check(member.isReadOnly, Boolean);
      if (member.isReadAssignedOnly !== undefined) check(member.isReadAssignedOnly, Boolean);
    }

    // #5730: setBoardTeams used to blindly overwrite board.members with the
    // client-supplied `membersArray`. When the caller's board document was stale
    // (e.g. a user had just been added via inviteUserToBoard on the server and
    // that change had not yet propagated to the caller's client), the overwrite
    // silently dropped members — and in the worst case the board's own admin —
    // which made the whole board vanish from that user's board list. Because a
    // wholesale `$set: { members }` never goes through foreachRemovedMember(),
    // no removeBoardMember activity was logged and no card/watcher/star cleanup
    // ran, so "the logs look normal and nothing seems to be out of order".
    //
    // Reconcile against the AUTHORITATIVE server-side members instead of trusting
    // the client snapshot (see reconcileBoardTeamMembers for the full rationale):
    //  - never drop an active admin (this is what made the board disappear),
    //  - keep every existing member the client still lists,
    //  - add the members the client introduces (team-derived users),
    //  - only remove non-admin members the client explicitly omitted (an
    //    intentional team-leave), logging + cleaning up each such removal below
    //    so it is auditable rather than silent.
    // #4178: a member the team brings carries the board's active teams they
    // belong to, so leaving those teams takes the membership away again.
    const activeTeamIds = boardTeamsArray.filter(t => t.isActive).map(t => t.teamId);
    const newIds = membersArray.map(m => m.userId).filter(id => !board.members.some(m => m && m.userId === id));
    const teamsOfNew = new Map();
    for (const user of await Meteor.users.find({ _id: { $in: newIds } }, { fields: { teams: 1 } }).fetchAsync()) {
      teamsOfNew.set(user._id, (user.teams || []).map(t => t && t.teamId).filter(id => activeTeamIds.includes(id)));
    }
    const { members: resultMembers, removedMemberIds } =
      reconcileBoardTeamMembers(board.members, membersArray, id => (teamsOfNew.get(id) || []).map(t => `team:${t}`));

    await Boards.updateAsync(currBoardId, {
      $set: {
        members: resultMembers,
        teams: boardTeamsArray,
      },
    });

    // Run the same cleanup + audit trail that a normal member removal performs,
    // so team-leave removals are not silent (see comment above).
    for (const memberId of removedMemberIds) {
      await Cards.updateAsync(
        { boardId: currBoardId },
        { $pull: { members: memberId, watchers: memberId } },
        { multi: true },
      );
      await Lists.updateAsync(
        { boardId: currBoardId },
        { $pull: { watchers: memberId } },
        { multi: true },
      );
      // #3249: a star stays while the board remains readable to them.
      if (!readableWithoutMembership(board.permission, true)) {
        await Users.updateAsync(memberId, {
          $pull: { 'profile.starredBoards': currBoardId },
        });
      }
      await Activities.insertAsync({
        userId,
        memberId,
        type: 'member',
        activityType: 'removeBoardMember',
        boardId: currBoardId,
      });
    }
  },

  async setBoardDomains(boardDomainsArray, currBoardId) {
    check(boardDomainsArray, Array);
    check(currBoardId, String);

    const userId = this.userId;
    if (!userId) {
      throw new Meteor.Error('not-authorized', 'You must be logged in to perform this action.');
    }

    const board = await ReactiveCache.getBoard(currBoardId);
    if (!board) {
      throw new Meteor.Error('board-not-found', 'Board not found.');
    }
    if (!allowIsBoardAdmin(userId, board)) {
      throw new Meteor.Error('not-authorized', 'You must be a board admin to perform this action.');
    }

    // #5850: domains are free-form, so normalise and validate each entry before
    // storing. Every domain must be a non-empty, trimmed, lowercased string that
    // looks like a domain (contains a '.' and no '@' or whitespace).
    const normalizedDomains = [];
    const seen = new Set();
    for (const entry of boardDomainsArray) {
      check(entry, Object);
      check(entry.domain, String);
      check(entry.isActive, Boolean);

      const domain = entry.domain.trim().toLowerCase();
      if (
        domain.length === 0 ||
        domain.indexOf('.') < 0 ||
        domain.indexOf('@') >= 0 ||
        /\s/.test(domain)
      ) {
        throw new Meteor.Error('invalid-domain', `Invalid domain: ${entry.domain}`);
      }
      if (seen.has(domain)) {
        continue;
      }
      seen.add(domain);
      normalizedDomains.push({ domain, isActive: entry.isActive });
    }

    await Boards.updateAsync(currBoardId, {
      $set: {
        domains: normalizedDomains,
      },
    });
  },

  // #5850: add a single email domain to a board, leaving any existing domains in
  // place. Mirrors the array-based setBoardDomains above and reuses it so the
  // same auth check and validation apply.
  async addBoardDomain(domain, currBoardId) {
    check(domain, String);
    check(currBoardId, String);

    const board = await ReactiveCache.getBoard(currBoardId);
    const domains = (board && board.domains) ? board.domains.slice() : [];
    const normalized = domain.trim().toLowerCase();
    if (!domains.some(d => d.domain === normalized)) {
      domains.push({ domain: normalized, isActive: true });
    }
    return Meteor.callAsync('setBoardDomains', domains, currBoardId);
  },

  // #5850: remove a single email domain from a board.
  async removeBoardDomain(domain, currBoardId) {
    check(domain, String);
    check(currBoardId, String);

    const board = await ReactiveCache.getBoard(currBoardId);
    const domains = (board && board.domains) ? board.domains : [];
    const normalized = domain.trim().toLowerCase();
    const filtered = domains.filter(d => d.domain !== normalized);
    return Meteor.callAsync('setBoardDomains', filtered, currBoardId);
  },
});

Boards.before.insert(async (userId, doc) => {
  // Trusted copies, imports and lazy helper creation bypass collection allow
  // rules too. Enforce the instance policy at the shared insertion boundary.
  if (isOpenPermission(doc.permission)) {
    const privateOnly = await TableVisibilityModeSettings.findOneAsync('tableVisibilityMode-allowPrivateOnly');
    if (privateOnly?.booleanValue) {
      doc.permission = 'private';
      try {
        require('/server/lib/securityLog').record({
          key: 'authz.board-visibility', action: 'blocked', source: 'board:insert-policy',
          detail: 'Public or instance-wide board insertion overridden by private-only policy.',
        });
      } catch (e) { /* logging must never break the guard */ }
    }
  }
  const lastBoard = await ReactiveCache.getBoard(
    { sort: { $exists: true } },
    { sort: { sort: -1 } },
  );
  if (lastBoard && typeof lastBoard.sort !== 'undefined') {
    doc.sort = lastBoard.sort + 1;
  }
});

Meteor.startup(async () => {
  await ensureIndex(Boards, { modifiedAt: -1 });
  await ensureIndex(Boards, 
    {
      _id: 1,
      'members.userId': 1,
    },
    { unique: true },
  );
  await ensureIndex(Boards, { 'members.userId': 1 });
  // The Boards report pages by the boards' own order, and the archive pages the
  // archived ones of a member - both counted with the same selector, so both are
  // index-backed rather than a scan + in-memory sort.
  await ensureIndex(Boards, { sort: 1 });
  await ensureIndex(Boards, { archived: 1, 'members.userId': 1 });
  // All Boards always filters these two scalar fields and sorts by `sort`.
  // Keep that common prefix index-backed. The relationship branches use
  // document-form $elemMatch; FerretDB v1 pushes those through json_each, so
  // simple dotted org/team/domain indexes cannot accelerate them.
  await ensureIndex(Boards, { archived: 1, type: 1, sort: 1 });
  // The daily due-date reminder looks up the few boards with their own
  // reminder days (Board Settings / Notifications). A sparse index holds only
  // those boards, so the lookup no longer reads every board.
  await ensureIndex(Boards, { dueReminderDays: 1 }, { sparse: true });
});

Boards.after.insert(async (userId, doc) => {
  await Activities.insertAsync({
    userId,
    type: 'board',
    activityTypeId: doc._id,
    activityType: 'createBoard',
    boardId: doc._id,
  });
});

Boards.after.update(async (userId, doc, fieldNames, modifier) => {
  if (
    !(fieldNames || []).includes('labels') ||
    !modifier.$pull ||
    !modifier.$pull.labels ||
    !modifier.$pull.labels._id
  ) {
    return;
  }

  const removedLabelId = modifier.$pull.labels._id;
  await Cards.updateAsync(
    { boardId: doc._id },
    {
      $pull: {
        labelIds: removedLabelId,
      },
    },
    { multi: true },
  );
});

// #6940: a linked board keeps the time of the cards that link to it, added
// with $inc - which a stored null refuses. See models/lib/spentTime.js.
Boards.before.update((userId, doc, fieldNames, modifier) => {
  nullSafeTimeIncrement(doc, modifier);
});

Boards.before.update((userId, doc, fieldNames, modifier) => {
  if (!(fieldNames || []).includes('members') || !modifier.$set) {
    return;
  }

  const boardId = doc._id;
  foreachRemovedMember(doc, modifier.$set, async memberId => {
    await Cards.updateAsync(
      { boardId },
      {
        $pull: {
          members: memberId,
          assignees: memberId,
          requesters: memberId,
          assigners: memberId,
          watchers: memberId,
        },
      },
      { multi: true },
    );

    await Lists.updateAsync(
      { boardId },
      {
        $pull: {
          watchers: memberId,
        },
      },
      { multi: true },
    );

    const board = Boards._transform(doc);
    await board.setWatcher(memberId, false);

    // #3249: a star stays while the board remains readable to them.
    if (!readableWithoutMembership(board.permission, true)) {
      await Users.updateAsync(memberId, {
        $pull: {
          'profile.starredBoards': boardId,
        },
      });
    }
  });
});

Boards.before.remove(async (userId, doc) => {
  await boardRemover(doc);
  await Activities.insertAsync({
    userId,
    type: 'board',
    activityTypeId: doc._id,
    activityType: 'removeBoard',
    boardId: doc._id,
  });
});

Boards.after.update(async (userId, doc, fieldNames, modifier) => {
  if (fieldNames.includes('title')) {
    await Activities.insertAsync({
      userId,
      type: 'board',
      activityType: 'changedBoardTitle',
      boardId: doc._id,
      title: doc.title,
    });
  }

  if (!(fieldNames || []).includes('members')) {
    return;
  }

  if (modifier.$push && modifier.$push.members) {
    const memberId = modifier.$push.members.userId;
    await Activities.insertAsync({
      userId,
      memberId,
      type: 'member',
      activityType: 'addBoardMember',
      boardId: doc._id,
    });
  }

  if (modifier.$set) {
    const removedMemberIds = [];
    foreachRemovedMember(doc, modifier.$set, memberId => {
      removedMemberIds.push(memberId);
    });

    for (const memberId of removedMemberIds) {
      await Activities.insertAsync({
        userId,
        memberId,
        type: 'member',
        activityType: 'removeBoardMember',
        boardId: doc._id,
      });
    }
  }
});

WebApp.handlers.get('/api/users/:userId/boards', async function(req, res) {
  try {
    Authentication.checkLoggedIn(req.userId);
    const paramUserId = req.params.userId;
    await Authentication.checkAdminOrCondition(req.userId, req.userId === paramUserId);

    // GHSA-r8r3-23vr-8jh6: a membership counts only while it is ACTIVE. The
    // dotted `'members.userId'` match ignored `isActive`, and removing a member
    // does not delete their entry - it sets `isActive: false` and `isAdmin:
    // false` and keeps it - so a removed member's own board listing went on
    // showing the board's id and title for as long as the board existed.
    // Reading the board itself was already refused, which bounded this to the
    // id and the title; the id is the part that matters, since it is what the
    // rest of the API is addressed by. `$elemMatch` is what the same revoke
    // means everywhere else (models/lib/boardVisibilitySelectors.js).
    const boards = await ReactiveCache.getBoards(
      {
        archived: false,
        members: { $elemMatch: { userId: paramUserId, isActive: true } },
      },
      {
        sort: { sort: 1 },
      },
    );
    // A caller whose membership was REVOKED still has an entry, so the boards
    // this listing now withholds are countable - and a removed member coming
    // back to look is the attempt worth showing in Admin Panel / Problems.
    // Counted, not named: the point is that somebody is still asking, and the
    // board titles are the thing being withheld.
    try {
      const revoked = await ReactiveCache.getBoards(
        {
          archived: false,
          members: { $elemMatch: { userId: paramUserId, isActive: false } },
        },
        { fields: { _id: 1 } },
      );
      if (revoked && revoked.length) {
        require('/server/lib/securityLog').record({
          key: 'authz.board-list', action: 'blocked',
          source: 'GET /api/users/:userId/boards',
          userId: req.userId,
          detail: `withheld ${revoked.length} board(s) whose membership is revoked`,
        });
      }
    } catch (e) { /* logging must never break the guard */ }
    // #5582: hide internal helper boards (caret-wrapped titles like `^Subtasks^`
    // and non-`board` types such as `list`/`template`) from the REST API, the
    // same way the UI board list does.
    const data = filterUserBoards(boards).map(board => ({
      _id: board._id,
      title: board.title,
    }));

    sendJsonResult(res, { code: 200, data });
  } catch (error) {
    sendJsonResult(res, publicErrorData(error));
  }
});

WebApp.handlers.get('/api/boards', async function(req, res) {
  try {
    await Authentication.checkUserId(req.userId);
    // #3249: the caller is authenticated, so 'instance' boards are listed too.
    const boards = await ReactiveCache.getBoards(
      { $or: withoutMembershipSelectors(true) },
      {
        sort: { sort: 1 },
      },
    );
    sendJsonResult(res, {
      code: 200,
      // #5582: exclude internal helper boards (caret-wrapped titles / non-board
      // types) from the public boards listing.
      data: filterUserBoards(boards).map(doc => ({
        _id: doc._id,
        title: doc.title,
      })),
    });
  } catch (error) {
    sendJsonResult(res, publicErrorData(error));
  }
});

WebApp.handlers.get('/api/boards_count', async function(req, res) {
  try {
    await Authentication.checkUserId(req.userId);
    const privateBoards = await ReactiveCache.getBoards({ permission: 'private' });
    const publicBoards = await ReactiveCache.getBoards({ permission: 'public' });
    const instanceBoards = await ReactiveCache.getBoards({ permission: 'instance' });
    sendJsonResult(res, {
      code: 200,
      data: {
        private: privateBoards.length,
        public: publicBoards.length,
        instance: instanceBoards.length,
      },
    });
  } catch (error) {
    sendJsonResult(res, publicErrorData(error));
  }
});

WebApp.handlers.get('/api/boards/:boardId', async function(req, res) {
  try {
    const paramBoardId = req.params.boardId;
    await Authentication.checkBoardAccess(req.userId, paramBoardId);

    const board = await Boards.findOneAsync(paramBoardId, { transform: null });
    Authentication.checkBoardExists(board);
    sendRevision(res, board);
  } catch (error) {
    sendJsonResult(res, publicErrorData(error));
  }
});

/**
 * @operation get_board_members
 * @tag Boards
 * @summary Get the names and roles of a board's members
 * @description Uses the same access check as GET /api/boards/{boardId}.
 * The response contains no email addresses. Inactive memberships have no role.
 * A missing account or profile field is represented by null.
 * @param {string} boardId the board ID
 * @response 200 [{userId: string, username: string, fullname: string, initials: string, isActive: boolean, role: string}] Board member directory
 * @response 401 Authentication required
 * @response 403 Board access is forbidden
 * @response 404 Board not found
 */
WebApp.handlers.get('/api/boards/:boardId/members', async function(req, res) {
  try {
    const board = await Authentication.checkBoardAccess(req.userId, req.params.boardId);
    const members = board.members || [];
    const users = await ReactiveCache.getUsers(
      { _id: { $in: members.map(member => member.userId) } },
      { fields: { username: 1, 'profile.fullname': 1, 'profile.initials': 1 } },
    );
    const usersById = new Map(users.map(user => [user._id, user]));
    const { memberRoleOf } = require('/models/lib/boardRoleCapabilities');
    res.setHeader('Cache-Control', 'private, no-store');
    sendJsonResult(res, {
      code: 200,
      data: members.map(member => {
        const user = usersById.get(member.userId);
        return {
          userId: member.userId,
          username: user?.username ?? null,
          fullname: user?.profile?.fullname ?? null,
          initials: user?.profile?.initials ?? null,
          isActive: member.isActive === true,
          role: memberRoleOf(member),
        };
      }),
    });
  } catch (error) {
    sendJsonResult(res, publicErrorData(error));
  }
});

WebApp.handlers.post('/api/boards', async function(req, res) {
  try {
    Authentication.checkLoggedIn(req.userId);
    // CreateBleed: "Only admins can create boards" holds for the API too.
    await assertMayCreateBoard(req.userId, { source: 'rest:POST /api/boards', type: 'board' });
    const allowPrivateOnly =
      (await TableVisibilityModeSettings.findOneAsync('tableVisibilityMode-allowPrivateOnly'))?.booleanValue;
    const permission = allowPrivateOnly ? 'private' : (req.body.permission || 'private');
    const { featureProfileBoardTemplate, initializeFeatureProfileBoardTemplate } = require('/server/lib/featureProfileBoardTemplate');
    const template = await featureProfileBoardTemplate(req.userId);
    const id = await Boards.insertAsync({
      title: req.body.title,
      members: [
        {
          // The authenticated caller is always the initial owner. An `owner`
          // field in the body must not let one user inject boards into another
          // user's account.
          userId: req.userId,
          isAdmin: true,
          isActive: true,
          isNoComments: false,
          isCommentOnly: false,
          isWorker: false,
        },
      ],
      permission,
      color: req.body.color || 'belize',
      migrationVersion: 1,
    });
    const templateLaneId = template && await initializeFeatureProfileBoardTemplate(id, template);
    const swimlaneId = templateLaneId || await Swimlanes.insertAsync({
      title: getTranslatedString('default', 'Default'),
      boardId: id,
    });
    sendJsonResult(res, {
      code: 200,
      data: {
        _id: id,
        defaultSwimlaneId: swimlaneId,
      },
    });
  } catch (error) {
    sendJsonResult(res, publicErrorData(error));
  }
});

/**
 * @operation import_board
 * @tag Boards
 * @summary Import a whole board (with its lists, cards, swimlanes, custom fields
 * and automation rules) from a WeKan board export
 *
 * @description Accepts a WeKan board export JSON (the body returned by
 * `GET /api/boards/:boardId/export`) and recreates the board — including its
 * **rules / triggers / actions (workflows)** and other data — in the
 * authenticated user's account. Combined with the export endpoint, this allows
 * migrating all boards (and their workflows) from another WeKan instance over the
 * REST API: list the remote boards, export each, then POST each here. An optional
 * `membersMapping` ({ sourceUserId: localUserId }) maps members; unmapped members
 * are simply not added.
 *
 * @param {object} board the WeKan board export object
 * @param {object} [membersMapping] map of source user id -> local user id
 * @return_type {_id: string}
 */
WebApp.handlers.post('/api/boards/import', async function(req, res) {
  try {
    Authentication.checkLoggedIn(req.userId);
    const board = req.body && req.body.board;
    if (!board || typeof board !== 'object') {
      sendJsonResult(res, { code: 400, data: { error: 'Missing board export object' } });
      return;
    }
    const additionalData = {};
    if (typeof req.body.workspaceName === 'string') additionalData.workspaceName = req.body.workspaceName;
    if (req.body.membersMapping && typeof req.body.membersMapping === 'object') {
      additionalData.membersMapping = req.body.membersMapping;
    }
    // Use the same method as UI imports: one authorization, validation,
    // sanitization and timeout boundary for every transport.
    const boardId = await DDP._CurrentMethodInvocation.withValue(
      { userId: req.userId },
      async () => Meteor.callAsync('importBoard', board, additionalData, 'wekan', null),
    );
    sendJsonResult(res, { code: 200, data: { _id: boardId } });
  } catch (error) {
    sendJsonResult(res, publicErrorData(error));
  }
});

/**
 * @operation import_board_from
 * @tag Boards
 * @summary Import a board from another tool's export
 *
 * @description Generalized import: `:source` is one of `trello`, `wekan`, `csv`,
 * `jira`, `kanboard`, `excel`, `deck` (NextCloud Deck), `openproject`, `github`,
 * `gitlab`, `gitea`, `forgejo`, `asana`, `zenkit`. The request body is that
 * tool's export JSON (sent directly, or wrapped as `{ "board": <export> }`);
 * an optional `membersMapping` maps members. Reuses the same import engine as
 * the UI.
 *
 * @param {string} source the import source
 * @param {object} board the source export object (or send it as the body)
 * @param {object} [membersMapping] map of source user id -> local user id
 * @param {string} [splitBy] "swimlane": one board per project (per swimlane)
 * @param {object} [csvMapping] CSV/TSV and Excel only: which column holds
 *   which card field, `{ columns: { title: 0, list: 2, ... }, listName,
 *   customFieldColumns: [5] }` (column numbers from 0); without it the
 *   columns are read by their header names
 * @return_type {_id: string}
 */
WebApp.handlers.post('/api/boards/import/:source', async function(req, res) {
  try {
    Authentication.checkLoggedIn(req.userId);
    const source = req.params.source;
    const body = req.body || {};
    const additionalData = {};
    if (body.membersMapping && typeof body.membersMapping === 'object') {
      additionalData.membersMapping = body.membersMapping;
    }
    if (typeof body.workspaceName === 'string') additionalData.workspaceName = body.workspaceName;
    // "One board per project" (models/lib/importSplit.js).
    if (body.splitBy === 'swimlane') additionalData.splitBy = 'swimlane';
    // Who the file's people become: map, placeholder or me (models/lib/importMembersMode.js).
    if (['map', 'placeholder', 'me', 'username', 'numbered'].includes(body.membersMode)) additionalData.membersMode = body.membersMode;
    // The column mapping of a CSV/TSV or Excel import
    // (models/lib/csvImportMapping.js); importBoard checks it again.
    if (body.csvMapping !== undefined) {
      if (!isCsvMappingShape(body.csvMapping)) {
        throw new Meteor.Error('invalid-import-mapping', 'csvMapping is not a valid column mapping');
      }
      additionalData.csvMapping = body.csvMapping;
    }
    // The sign-in for the attachment files of a Jira, Deck, OpenProject, Asana
    // or GitLab import (models/lib/importAttachmentAuth.js), for this call only.
    if (body.attachmentAuth !== undefined) {
      if (!isAttachmentAuthShape(body.attachmentAuth)) {
        throw new Meteor.Error('invalid-import-format', 'attachmentAuth is { url, username, token } strings');
      }
      additionalData.attachmentAuth = body.attachmentAuth;
    }
    let board = body.board !== undefined ? body.board : body;
    if (board === body && (typeof body.uploadId === 'string' || typeof body.zipBase64 === 'string')) {
      // In the direct form, REST options sit beside the archive data.
      board = { ...body };
      for (const key of Object.keys(additionalData)) delete board[key];
    }
    if (board && typeof board.uploadId === 'string' && Object.keys(board).length === 1) {
      additionalData.uploadId = board.uploadId;
    }
    const boardId = await DDP._CurrentMethodInvocation.withValue(
      { userId: req.userId },
      async () => Meteor.callAsync('importBoard', board, additionalData, source, null),
    );
    sendJsonResult(res, { code: 200, data: { _id: boardId } });
  } catch (error) {
    // A mapping that does not fit the file is the caller's mistake, not the server's.
    if (error && error.error === 'invalid-import-mapping') error.statusCode = 400;
    sendJsonResult(res, publicErrorData(error));
  }
});

WebApp.handlers.delete('/api/boards/:boardId', async function(req, res) {
  try {
    const id = req.params.boardId;
    await Authentication.checkBoardAdmin(req.userId, id);
    await Boards.removeAsync({ _id: id });
    sendJsonResult(res, {
      code: 200,
      data: {
        _id: id,
      },
    });
  } catch (error) {
    sendJsonResult(res, publicErrorData(error));
  }
});

WebApp.handlers.put('/api/boards/:boardId/title', async function(req, res) {
  try {
    const boardId = req.params.boardId;
    await Authentication.checkBoardAdmin(req.userId, boardId);
    const title = req.body.title;

    const scope = { _id: boardId };
    const board = await Boards.findOneAsync(scope, { transform: null });
    Authentication.checkBoardExists(board);
    if (!checkRevision(req, res, board)) return;
    if (!await writeRevision(res, Boards, scope, board, { $set: { title } })) return;

    sendJsonResult(res, {
      code: 200,
      data: {
        _id: boardId,
        title,
      },
    });
  } catch (error) {
    sendJsonResult(res, publicErrorData(error));
  }
});

WebApp.handlers.put('/api/boards/:boardId/labels', async function(req, res) {
  const id = req.params.boardId;
  // Issue #5819: creating/editing/deleting board labels is gated to BoardAdmin;
  // normal members can still apply existing labels to cards (see the bulk card
  // labels endpoint in server/models/cards.js). Site admins also pass. We return
  // a clean 401/403 (rather than letting an auth helper throw) so the request
  // never hangs and the denial is an explicit response.
  const board = await ReactiveCache.getBoard(id);
  if (!req.userId) {
    sendJsonResult(res, { code: 401, data: { error: 'Unauthorized' } });
    return;
  }
  if (!board) {
    sendJsonResult(res, { code: 404, data: { error: 'Board not found' } });
    return;
  }
  const isBoardAdmin = allowIsBoardAdmin(req.userId, board);
  const isSiteAdmin = isBoardAdmin
    ? true
    : !!(await ReactiveCache.getUser({ _id: req.userId, isAdmin: true }));
  if (!isBoardAdmin && !isSiteAdmin) {
    sendJsonResult(res, { code: 403, data: { error: 'Only a board admin can create or edit labels' } });
    return;
  }
  try {
    // Issue #5510: always return a JSON response. buildBoardLabel normalizes the
    // accepted request shapes and rejects bad input with a 4xx (rather than pushing
    // a schema-invalid label or, when `label` was absent, never responding at all so
    // the request hung until the client timed out).
    const built = buildBoardLabel((req.body || {}).label, LABEL_COLORS);
    if (!built.ok) {
      sendJsonResult(res, {
        code: built.status || 400,
        data: { error: built.error },
      });
      return;
    }
    const { name, color } = built;
    const existing = board.getLabel(name, color);
    if (existing) {
      sendJsonResult(res, {
        code: 200,
        data: existing._id,
      });
      return;
    }
    const labelId = Random.id(6);
    await Boards.direct.updateAsync(
      { _id: id },
      { $push: { labels: { _id: labelId, name, color } } },
    );
    sendJsonResult(res, {
      code: 200,
      data: labelId,
    });
  } catch (error) {
    sendJsonResult(res, publicErrorData(error));
  }
});

/**
 * @operation delete_board_label
 * @tag Boards
 * @summary Remove a label from the board and its cards
 * @param {string} boardId the board ID
 * @param {string} labelId the label ID
 * @response 200 {_id: string} Label removed
 * @response 404 Label not found on this board
 * @response 412 Board revision no longer matches
 * @response 428 Board revision required
 */
WebApp.handlers.delete('/api/boards/:boardId/labels/:labelId', async function(req, res) {
  try {
    const { boardId, labelId } = req.params;
    // The card label picker offers Delete to members. As in the UI, refuse
    // the board change without disabling a member's account.
    await Authentication.checkBoardAdmin(req.userId, boardId, { blockMemberAccounts: false });
    const scope = { _id: boardId };
    const board = await Boards.findOneAsync(scope, { transform: null });
    Authentication.checkBoardExists(board);
    if (!checkRevision(req, res, board)) return;
    const previousContent = await boardLabelSnapshot(board, labelId);
    if (!previousContent) {
      sendJsonResult(res, { code: 404, data: { error: 'Label not found on this board' } });
      return;
    }
    // Use the ordinary update hook also used by Board.removeLabel.
    const matched = await Boards.updateAsync(revisionSelector(Boards, scope, board), { $pull: { labels: { _id: labelId } } });
    if (!matched) return sendRevisionConflict(res);
    await ChangeHistory.record({
      boardId, entityType: 'board', entityId: labelId, group: 'labels',
      changeType: 'removed', previousContent, newContent: null, userId: req.userId,
    });
    sendJsonResult(res, { code: 200, data: { _id: labelId } });
  } catch (error) {
    sendJsonResult(res, publicErrorData(error));
  }
});


// Issue #3062: read/update the board-level "Card Settings" (the allows* toggles
// shown under Board Settings that control which fields/badges appear on cards and
// minicards). Board-level only — per-user presentation settings are out of scope.
const BOARD_CARD_SETTING_KEYS = [
  'allowsSwimlaneDragging',
  'allowsListDragging',
  'allowsCardDragging',
  'allowsChecklistDragging',
  'allowsChecklistItemDragging',
  'allowsSubtaskDragging',

  'allowsMinicardCollapse',
  'labelsAboveTitleOnMinicard',
  'allowsChecklistDueDate',
  'allowsChecklistTitle',

  'allowsCardCounterList',
  'cardAging',
  'askForMoveReason',
  'allowsBoardMemberList',
  'allowsShowLists',
  'allowsAttachments',
  'allowsChecklists',
  'allowsComments',
  'allowsCommentsOnMinicard',
  'allowsDescriptionTitle',
  'allowsDescriptionText',
  'allowsActivities',
  'allowsLabels',
  'allowsCreator',
  'allowsAssignee',
  'showCardAvatarFullNames',
  'showMinicardAvatarFullNames',
  'allowsMembers',
  'allowsRequestedBy',
  'allowsCardSortingByNumber',
  'allowsCardNumber',
  'allowsAssignedBy',
  'allowsReceivedDate',
  'allowsSpentTime',
  'allowsStartDate',
  'allowsEndDate',
  'allowsDueDate',
  'allowsSubtasks',
  'allowsCreatorOnMinicard',
  'allowsAttachmentsOnMinicard',
  'allowsChecklistsOnMinicard',
  'allowsChecklistAtMinicard',
  'allowsCoverAttachmentOnMinicard',
  'allowsBadgeAttachmentOnMinicard',
  'allowsCardSortingByNumberOnMinicard',
  'allowsCardNumberOnMinicard',
  'allowsDescriptionTitleOnMinicard',
  'allowsDescriptionTextOnMinicard',
  'allowsLabelsOnMinicard',
  'allowsAssigneeOnMinicard',
  'allowsMembersOnMinicard',
  'allowsRequestedByOnMinicard',
  'allowsAssignedByOnMinicard',
  'allowsReceivedDateOnMinicard',
  'allowsSpentTimeOnMinicard',
  'allowsStartDateOnMinicard',
  'allowsEndDateOnMinicard',
  'allowsDueDateOnMinicard',
  'allowsSubtasksOnMinicard',
  'allowsShowListsOnMinicard',
  'allowsSwimlaneNameOnMinicard',
  'showLabelText',
  // #6688: the sections/badges that had no toggle.
  'allowsStickers',
  'allowsStickersOnMinicard',
  'allowsLocation',
  'allowsDependencies',
  'allowsDependenciesOnMinicard',
  'allowsFlowtime',
  'allowsPomodoro',
  'allowsVote',
  'allowsVoteOnMinicard',
  'allowsPoker',
  'allowsPokerOnMinicard',
  'allowsTextNotes',
  'allowsCommentCountOnMinicard',
  // "Scrum settings: Work item type", Show on Minicard (2026-10-02).
  'allowsIssueTypeOnMinicard',
  // The sides every row gained on 2026-10-02.
  'allowsCardColorOnCard',
  'allowsCardColorOnMinicard',
  'allowsParentCardOnCard',
  'allowsParentCardOnMinicard',
  'allowsLinkedCardOnCard',
  'allowsLinkedCardOnMinicard',
  'allowsCardButtonsOnCard',
  'allowsDescriptionBadgeOnMinicard',
  'allowsUnreadCommentsOnMinicard',
  'allowsCardButtonsOnMinicard',
  'allowsDescriptionBadgeOnCard',
  'allowsUnreadCommentsOnCard',
  // Helpers that need no AI (docs/Features/Assistants/README.md).
  'allowsDueFromTitleOnCard',
  'allowsDueFromTitleOnMinicard',
  'allowsSimilarCardsOnCard',
  'allowsSimilarCardsOnMinicard',
  'allowsAtRiskOnCard',
  'allowsAtRiskOnMinicard',
  'allowsSuggestedMembersOnCard',
  'allowsForecastOnCard',
  'allowsForecastOnMinicard',
  'allowsChecklistFromDescriptionOnCard',
  'allowsActionItemsOnCard',
  // The Kanban and Scrum flow fields (models/lib/cardFlow.js).
  'allowsBlockedOnCard',
  'allowsBlockedOnMinicard',
  'allowsClassOfServiceOnCard',
  'allowsClassOfServiceOnMinicard',
  'allowsMoscowOnCard',
  'allowsMoscowOnMinicard',
  'allowsWsjfOnCard',
  'allowsWsjfOnMinicard',
  'allowsWhiteboardOnCard',
  'allowsAttachmentPreviewsOnCard',
  'allowsAttachmentDetailsOnCard',
  'allowsCardCollapse',
  'allowsChecklistTitleOnMinicard',
  'allowsLabelTextOnCard',
  'labelsAboveTitleOnCard',
  'allowsChecklistDueDateOnMinicard',
  'allowsLocationOnMinicard',
  'allowsSwimlaneNameOnCard',
  'allowsFlowtimeOnMinicard',
  'allowsPomodoroOnMinicard',
  'allowsAttachmentListOnMinicard',
  'allowsTextNotesOnMinicard',
  'allowsCommentCountOnCard',
  'allowsActivitiesOnMinicard',
  'allowsMinicardMenu',
];

// #3984: numeric card-settings keys (parsed as integers, not booleans). These are
// the board-configurable card-aging day thresholds for the three fade tiers.
const BOARD_CARD_NUMERIC_SETTING_KEYS = [
  'cardAgingDays1',
  'cardAgingDays2',
  'cardAgingDays3',
];

/**
 * @operation get_board_card_settings
 * @tag Boards
 * @summary Get the Board Settings / Card Settings of a board
 *
 * @description The card feature toggles of Board Settings / Card Settings -
 * which card fields and features this board offers (`allowsDescriptionTitle`,
 * `allowsLabels`, `allowsChecklists`, `allowsAttachments`, `allowsComments`,
 * `allowsActivities`, …, each `true`/`false`) - and the three card-aging day
 * thresholds (`cardAgingDays1`..`cardAgingDays3`). Requires board access.
 *
 * @param {string} boardId the board ID
 * @return_type {allowsDescriptionTitle: boolean, allowsLabels: boolean, allowsChecklists: boolean, allowsAttachments: boolean, allowsComments: boolean, allowsActivities: boolean, cardAgingDays1: number, cardAgingDays2: number, cardAgingDays3: number}
 */
WebApp.handlers.get('/api/boards/:boardId/cardSettings', async function(req, res) {
  const id = req.params.boardId;
  await Authentication.checkBoardAccess(req.userId, id);
  const board = await ReactiveCache.getBoard(id);
  if (!board) {
    sendJsonResult(res, { code: 404, data: { error: 'Board not found' } });
    return;
  }
  const data = {};
  BOARD_CARD_SETTING_KEYS.forEach(key => {
    data[key] = board[key];
  });
  BOARD_CARD_NUMERIC_SETTING_KEYS.forEach(key => {
    data[key] = board[key];
  });
  sendJsonResult(res, { code: 200, data });
});

/**
 * @operation update_board_card_settings
 * @tag Boards
 * @summary Set the Board Settings / Card Settings of a board
 *
 * @description Sets any subset of the card feature toggles (any `allows*`
 * key of the board, as `true`/`false`) and of the card-aging thresholds
 * (`cardAgingDays1`..`cardAgingDays3`, non-negative integers). Keys not in
 * the body are left as they are; a body with no recognised key is a 400.
 * Requires board administrator access. Returns the settings in effect, in the same
 * shape as GET.
 *
 * @param {string} boardId the board ID
 * @param {boolean} [allowsDescriptionTitle] show the description title on cards
 * @param {boolean} [allowsLabels] offer labels on cards
 * @param {boolean} [allowsChecklists] offer checklists on cards
 * @param {boolean} [allowsAttachments] offer attachments on cards
 * @param {boolean} [allowsComments] offer comments on cards
 * @param {boolean} [allowsActivities] show activities on cards
 * @param {boolean} [cardAging] fade idle cards (card aging)
 * @param {number} [cardAgingDays1] days until the first card-aging fade
 * @param {number} [cardAgingDays2] days until the second card-aging fade
 * @param {number} [cardAgingDays3] days until the third card-aging fade
 * @return_type {allowsDescriptionTitle: boolean, allowsLabels: boolean, allowsChecklists: boolean, allowsAttachments: boolean, allowsComments: boolean, allowsActivities: boolean, cardAgingDays1: number, cardAgingDays2: number, cardAgingDays3: number}
 */
WebApp.handlers.put('/api/boards/:boardId/cardSettings', async function(req, res) {
  const id = req.params.boardId;
  await Authentication.checkBoardAdmin(req.userId, id);
  const board = await ReactiveCache.getBoard(id);
  if (!board) {
    sendJsonResult(res, { code: 404, data: { error: 'Board not found' } });
    return;
  }
  const $set = {};
  const toBool = value => value === true || String(value).toLowerCase() === 'true';
  BOARD_CARD_SETTING_KEYS.forEach(key => {
    if (Object.prototype.hasOwnProperty.call(req.body, key)) {
      $set[key] = toBool(req.body[key]);
    }
  });
  BOARD_CARD_NUMERIC_SETTING_KEYS.forEach(key => {
    if (Object.prototype.hasOwnProperty.call(req.body, key)) {
      const n = parseInt(req.body[key], 10);
      if (!Number.isNaN(n) && n >= 0) $set[key] = n;
    }
  });
  if (Object.keys($set).length === 0) {
    sendJsonResult(res, { code: 400, data: { error: 'no recognized card settings in body' } });
    return;
  }
  await Boards.direct.updateAsync({ _id: id }, { $set });
  const updated = await ReactiveCache.getBoard(id);
  const data = {};
  BOARD_CARD_SETTING_KEYS.forEach(key => {
    data[key] = updated[key];
  });
  BOARD_CARD_NUMERIC_SETTING_KEYS.forEach(key => {
    data[key] = updated[key];
  });
  sendJsonResult(res, { code: 200, data });
});

WebApp.handlers.post('/api/boards/:boardId/copy', async function(req, res) {
  try {
    const id = req.params.boardId;
    // ManageBoardBleed sibling (2026-10-02): the shared board-admin check -
    // the hand-written one here had no isActive, so a REMOVED former admin
    // could still copy the board, and an unknown id answered 500.
    await Authentication.checkBoardAdmin(req.userId, id);
    const board = await ReactiveCache.getBoard(id);
    // CreateBleed: a copy is a new board of the source's type.
    await assertMayCreateBoard(req.userId, { source: 'rest:POST /api/boards/:boardId/copy', type: board && board.type });
    // Only a string title is taken from the request, and it is applied to a
    // separate object so the cached source board is not changed.
    const title = typeof req.body?.title === 'string' && req.body.title ? req.body.title : await Boards.uniqueTitle(board.title);
    const copy = Object.assign(Object.create(Object.getPrototypeOf(board)), board, { title });
    const ret = await copy.copy();
    sendJsonResult(res, {
      code: 200,
      data: ret,
    });
  } catch (error) {
    // An exception must NOT be reported as HTTP 200: sendJsonResult defaults the
    // status to 200 when no `code` is given, so `catch { data: error }` returned
    // 200 with the error object as the body — a failed copy looked like a success
    // whose response happened to be an error (the copy REST test then saw an
    // object, not the new board id). Return a sanitized failure, and log the
    // stack server-side so a failing copy is diagnosable instead of swallowed.
    console.error('POST /api/boards/:boardId/copy failed:', error);
    sendJsonResult(res, publicErrorData(error));
  }
});

WebApp.handlers.post('/api/boards/:boardId/members/:memberId', async function(req, res) {
  try {
    const boardId = req.params.boardId;
    const memberId = req.params.memberId;
    // Issue #5998: changing a board member's permission requires board admin (or
    // site admin). Awaited + explicit status: a denied caller gets a clean
    // 401/403 instead of an un-awaited rejection (which surfaced as HTTP 503).
    if (!req.userId) {
      sendJsonResult(res, { code: 401, data: { error: 'Unauthorized' } });
      return;
    }
    const authBoard = await ReactiveCache.getBoard(boardId);
    const isBoardAdmin = allowIsBoardAdmin(req.userId, authBoard);
    const isSiteAdmin = isBoardAdmin
      ? true
      : !!(await ReactiveCache.getUser({ _id: req.userId, isAdmin: true }));
    if (!isBoardAdmin && !isSiteAdmin) {
      sendJsonResult(res, { code: 403, data: { error: 'Only a board admin can change member permissions' } });
      return;
    }
    // Issue #5998: accept a single named `role` as an alternative to the eight
    // boolean flags. When `role` is present it wins.
    let roleFlags = null;
    if (Object.prototype.hasOwnProperty.call(req.body, 'role')) {
      roleFlags = boardMemberRoleToFlags(req.body.role);
      if (roleFlags === null) {
        sendJsonResult(res, { code: 400, data: { error: `invalid role: ${req.body.role}` } });
        return;
      }
    }
    const {
      isAdmin,
      isNoComments,
      isCommentOnly,
      isWorker,
      isNormalAssignedOnly,
      isCommentAssignedOnly,
      isReadOnly,
      isReadAssignedOnly,
    } = roleFlags === null ? req.body : roleFlags;
    const board = await ReactiveCache.getBoard(boardId);

    function isTrue(data) {
      // Tolerate both real booleans (from a named `role`) and 'true'/'false'
      // strings (from individual flag params).
      if (data === true || data === false) {
        return data;
      }
      try {
        return data.toLowerCase() === 'true';
      } catch (error) {
        return data;
      }
    }

    const query = await board.setMemberPermission(
      memberId,
      isTrue(isAdmin),
      isTrue(isNoComments),
      isTrue(isCommentOnly),
      isTrue(isWorker),
      isTrue(isNormalAssignedOnly),
      isTrue(isCommentAssignedOnly),
      isTrue(isReadOnly),
      isTrue(isReadAssignedOnly),
      req.userId,
    );

    if (!query) {
      sendJsonResult(res, { code: 409, data: { error: 'Board members changed during role update' } });
      return;
    }
    sendJsonResult(res, {
      code: 200,
      data: query,
    });
  } catch (error) {
    sendJsonResult(res, publicErrorData(error));
  }
});

/**
 * @operation get_board_domains
 * @tag Boards
 * @summary Get the email domains a board is shared with
 *
 * @description #5850: returns the `domains` array of a board. Each entry is an
 * object `{ domain: "example.com", isActive: true }`. Requires a site admin
 * (Authentication.checkUserId); a board's own members get the same list as
 * part of GET /api/boards/:boardId.
 *
 * @param {string} boardId the board ID
 * @return_type [{domain: string, isActive: boolean}]
 */
WebApp.handlers.get('/api/boards/:boardId/domains', async function(req, res) {
  try {
    await Authentication.checkUserId(req.userId);
    const boardId = req.params.boardId;
    const board = await ReactiveCache.getBoard(boardId);
    if (!board) {
      sendJsonResult(res, { code: 404, data: { error: 'Board not found' } });
      return;
    }
    sendJsonResult(res, { code: 200, data: board.domains || [] });
  } catch (error) {
    sendJsonResult(res, publicErrorData(error));
  }
});

/**
 * @operation add_board_domain
 * @tag Boards
 * @summary Share a board with an email domain
 *
 * @description #5850: add a single email domain to a board's `domains` array
 * with `isActive: true`, leaving any existing domains in place. The domain is
 * trimmed and lowercased and must look like a domain (contain a '.', no '@' and
 * no whitespace); it is added only if not already present. Requires the caller
 * to be a board admin (or site admin). Returns the updated domains array.
 *
 * @param {string} boardId the board ID
 * @param {string} domain the email domain to add, e.g. "example.com"
 * @return_type [{domain: string, isActive: boolean}]
 */
WebApp.handlers.post('/api/boards/:boardId/domains', async function(req, res) {
  try {
    if (!req.userId) {
      sendJsonResult(res, { code: 401, data: { error: 'Unauthorized' } });
      return;
    }
    const boardId = req.params.boardId;
    const authBoard = await ReactiveCache.getBoard(boardId);
    if (!authBoard) {
      sendJsonResult(res, { code: 404, data: { error: 'Board not found' } });
      return;
    }
    const isBoardAdmin = allowIsBoardAdmin(req.userId, authBoard);
    const isSiteAdmin = isBoardAdmin
      ? true
      : !!(await ReactiveCache.getUser({ _id: req.userId, isAdmin: true }));
    if (!isBoardAdmin && !isSiteAdmin) {
      sendJsonResult(res, { code: 403, data: { error: 'Only a board admin can change board domains' } });
      return;
    }
    // #5850: normalise and validate the same way as setBoardDomains so the
    // stored value is consistent however a domain is added.
    const rawDomain = req.body && req.body.domain;
    if (typeof rawDomain !== 'string') {
      sendJsonResult(res, { code: 400, data: { error: 'Missing domain' } });
      return;
    }
    const domain = rawDomain.trim().toLowerCase();
    if (
      domain.length === 0 ||
      domain.indexOf('.') < 0 ||
      domain.indexOf('@') >= 0 ||
      /\s/.test(domain)
    ) {
      sendJsonResult(res, { code: 400, data: { error: `Invalid domain: ${rawDomain}` } });
      return;
    }
    if (authBoard.domains === null) {
      await Boards.updateAsync({ _id: boardId, domains: null }, { $set: { domains: [] } });
    }
    await Boards.updateAsync(
      { _id: boardId, $nor: [{ 'domains.domain': domain }] },
      { $push: { domains: { domain, isActive: true } } },
    );
    const updated = await ReactiveCache.getBoard(boardId);
    if (!updated) {
      sendJsonResult(res, { code: 404, data: { error: 'Board not found' } });
      return;
    }
    sendJsonResult(res, { code: 200, data: updated.domains || [] });
  } catch (error) {
    sendJsonResult(res, publicErrorData(error));
  }
});

/**
 * @operation delete_board_domain
 * @tag Boards
 * @summary Stop sharing a board with an email domain
 *
 * @description #5850: remove a single email domain from a board's `domains`
 * array. The domain in the path is trimmed and lowercased before matching.
 * Requires the caller to be a board admin (or site admin). Returns the updated
 * domains array; a domain the board does not have is HTTP 404.
 *
 * @param {string} boardId the board ID
 * @param {string} domain the email domain to remove, e.g. "example.com"
 * @return_type [{domain: string, isActive: boolean}]
 * @response 404 {error: string} The board does not have that domain.
 * @response 409 {error: string} The domain changed during removal.
 */
WebApp.handlers.delete('/api/boards/:boardId/domains/:domain', async function(req, res) {
  try {
    if (!req.userId) {
      sendJsonResult(res, { code: 401, data: { error: 'Unauthorized' } });
      return;
    }
    const boardId = req.params.boardId;
    const authBoard = await ReactiveCache.getBoard(boardId);
    if (!authBoard) {
      sendJsonResult(res, { code: 404, data: { error: 'Board not found' } });
      return;
    }
    const isBoardAdmin = allowIsBoardAdmin(req.userId, authBoard);
    const isSiteAdmin = isBoardAdmin
      ? true
      : !!(await ReactiveCache.getUser({ _id: req.userId, isAdmin: true }));
    if (!isBoardAdmin && !isSiteAdmin) {
      sendJsonResult(res, { code: 403, data: { error: 'Only a board admin can change board domains' } });
      return;
    }
    const normalized = String(req.params.domain || '').trim().toLowerCase();
    const entries = (authBoard.domains || []).filter(entry => entry.domain === normalized);
    if (!entries.length) {
      sendJsonResult(res, { code: 404, data: { error: 'Domain not found' } });
      return;
    }
    // Older FerretDB versions require the complete embedded documents to remove them.
    const removed = await Boards.updateAsync(
      { _id: boardId, domains: { $all: entries } },
      { $pullAll: { domains: entries } },
    );
    const updated = await ReactiveCache.getBoard(boardId);
    if (!removed) {
      if (!updated?.domains?.some(entry => entry.domain === normalized)) {
        sendJsonResult(res, { code: 404, data: { error: 'Domain not found' } });
      } else {
        sendJsonResult(res, { code: 409, data: { error: 'Domain changed during removal' } });
      }
      return;
    }
    sendJsonResult(res, { code: 200, data: updated.domains || [] });
  } catch (error) {
    sendJsonResult(res, publicErrorData(error));
  }
});

WebApp.handlers.get('/api/boards/:boardId/attachments', async function(req, res) {
  // A refusal (assigned-only members are refused board-wide reads) answers
  // with its status, not the app page an unhandled rejection fell through to.
  try {
    const paramBoardId = req.params.boardId;
    await Authentication.checkBoardAccess(req.userId, paramBoardId);
    const attachments = await ReactiveCache.getAttachments(
      liveAttachments({ 'meta.boardId': paramBoardId }),
    );
    sendJsonResult(res, {
      code: 200,
      data: attachments.map(attachment => ({
        attachmentId: attachment._id,
        attachmentName: attachment.name,
        attachmentType: attachment.type,
        url: (() => {
          const attachmentUrl = attachment && typeof attachment.link === 'function' ? attachment.link() : '';
          return attachmentUrl;
        })(),
        urlDownload: (() => {
          const attachmentUrl = attachment && typeof attachment.link === 'function' ? attachment.link() : '';
          return attachmentUrl ? `${attachmentUrl}?download=true&token=` : '';
        })(),
        boardId: attachment.meta.boardId,
        swimlaneId: attachment.meta.swimlaneId,
        listId: attachment.meta.listId,
        cardId: attachment.meta.cardId,
      })),
    });
  } catch (error) {
    sendJsonResult(res, publicErrorData(error));
  }
});

/**
 * @operation get_board_card_field_order
 * @tag Boards
 * @summary Get the order of the opened card's sections
 *
 * @description The Board Settings "card field order": the sequence in which
 * the opened card draws its Labels, Dates, Members, Custom Fields and
 * Description sections. Always returns every one of the five keys exactly
 * once, in effect - a board that never changed the setting gets the default
 * `labels, dates, members, customFields, description`. Requires board access.
 *
 * @param {string} boardId the board ID
 * @return_type {cardFieldOrder: [string], keys: [string]}
 */
WebApp.handlers.get('/api/boards/:boardId/cardFieldOrder', async function(req, res) {
  try {
    const paramBoardId = req.params.boardId;
    await Authentication.checkBoardAccess(req.userId, paramBoardId);
    const board = await ReactiveCache.getBoard(paramBoardId);
    if (!board) {
      sendJsonResult(res, { code: 404, data: { error: 'Board not found' } });
      return;
    }
    const { applyCardFieldOrder, CARD_FIELD_ORDER_KEYS } = require('/models/lib/cardFieldOrder');
    sendJsonResult(res, {
      code: 200,
      data: {
        cardFieldOrder: applyCardFieldOrder(board.cardFieldOrder),
        keys: CARD_FIELD_ORDER_KEYS.slice(),
      },
    });
  } catch (error) {
    sendJsonResult(res, publicErrorData(error));
  }
});

/**
 * @operation update_board_card_field_order
 * @tag Boards
 * @summary Set the order of the opened card's sections
 *
 * @description Stores a new card field order for the board. The order is
 * normalised the way the card renders it: unknown keys are dropped,
 * duplicates keep their first position, and any of the five keys left out is
 * appended in its default position - so the card always draws every section
 * exactly once. Requires the caller to be a board admin (or site admin).
 * Returns the order in effect.
 *
 * @param {string} boardId the board ID
 * @param {string} cardFieldOrder JSON array of section keys, e.g. ["description", "labels", "dates", "members", "customFields"]
 * @return_type {cardFieldOrder: [string], keys: [string]}
 */
WebApp.handlers.put('/api/boards/:boardId/cardFieldOrder', async function(req, res) {
  try {
    const paramBoardId = req.params.boardId;
    await Authentication.checkBoardAdmin(req.userId, paramBoardId);
    let order = req.body ? req.body.cardFieldOrder : undefined;
    if (typeof order === 'string') {
      try {
        order = JSON.parse(order);
      } catch (e) {
        order = order.split(',').map(s => s.trim());
      }
    }
    if (!Array.isArray(order)) {
      sendJsonResult(res, { code: 400, data: { error: 'cardFieldOrder must be an array of section keys' } });
      return;
    }
    const { applyCardFieldOrder, CARD_FIELD_ORDER_KEYS } = require('/models/lib/cardFieldOrder');
    const cardFieldOrder = applyCardFieldOrder(order);
    await Boards.updateAsync(paramBoardId, { $set: { cardFieldOrder } });
    sendJsonResult(res, {
      code: 200,
      data: { cardFieldOrder, keys: CARD_FIELD_ORDER_KEYS.slice() },
    });
  } catch (error) {
    sendJsonResult(res, publicErrorData(error));
  }
});

/**
 * @operation get_board_view_settings
 * @tag Boards
 * @summary Get the Board Settings / Board View of a board
 *
 * @description Which entries of the Board View menu this board offers and
 * which one it opens in, separately for when the board is public and when it
 * is private, and the order the menu lists them in. `boardViewSettings` has
 * every view key exactly once with both `showOnPublic` and `showOnPrivate`
 * made explicit (a board that never opened the popup shows every view), the
 * two defaults are resolved (missing or unknown reads as
 * `board-view-swimlanes`), and `boardViewOrder` is made whole: every view
 * exactly once, unknown keys dropped, missing ones appended in default order.
 * `keys` lists the known view keys. Requires board access.
 *
 * @param {string} boardId the board ID
 * @return_type {boardViewSettings: object, defaultPublicBoardView: string, defaultPrivateBoardView: string, boardViewOrder: [string], keys: [string]}
 */
WebApp.handlers.get('/api/boards/:boardId/boardViewSettings', async function(req, res) {
  try {
    const paramBoardId = req.params.boardId;
    await Authentication.checkBoardAccess(req.userId, paramBoardId);
    const board = await Boards.findOneAsync(paramBoardId, { transform: null });
    if (!board) {
      sendJsonResult(res, { code: 404, data: { error: 'Board not found' } });
      return;
    }
    const { boardViewSettingsSnapshot } = require('/models/lib/boardViewSettings');
    sendRevision(res, board, boardViewSettingsSnapshot(board));
  } catch (error) {
    sendJsonResult(res, publicErrorData(error));
  }
});

/**
 * @operation update_board_view_settings
 * @tag Boards
 * @summary Set the Board Settings / Board View of a board
 *
 * @description Sets any subset of `boardViewSettings` (an object of
 * `"<view>": { showOnPublic, showOnPrivate }`, each side optional),
 * `defaultPublicBoardView`, `defaultPrivateBoardView` and `boardViewOrder`
 * (an array of view keys), with the rules the Board View popup applies: a
 * default is always shown on its side (setting a default also shows it, and
 * hiding a side's current default is refused with 400 - set another default
 * first), an unknown view key anywhere in the body is a 400, and the order is
 * normalised so the menu lists every view exactly once. Defaults are applied
 * before the show flags, so one request can move the default and hide the
 * old one. Requires the caller to be a board admin (or site admin). Returns
 * the settings in effect, in the same shape as GET.
 *
 * @param {string} boardId the board ID
 * @param {object} [boardViewSettings] e.g. {"board-view-table": {"showOnPublic": false}}
 * @param {string} [defaultPublicBoardView] the view a public board opens in, e.g. board-view-roadmap
 * @param {string} [defaultPrivateBoardView] the view a private board opens in, e.g. board-view-swimlanes
 * @param {string} [boardViewOrder] JSON array of view keys in menu order, e.g. ["board-view-lists", "board-view-swimlanes"]
 * @return_type {boardViewSettings: object, defaultPublicBoardView: string, defaultPrivateBoardView: string, boardViewOrder: [string], keys: [string]}
 */
WebApp.handlers.put('/api/boards/:boardId/boardViewSettings', async function(req, res) {
  try {
    const paramBoardId = req.params.boardId;
    await Authentication.checkBoardAdmin(req.userId, paramBoardId);
    const board = await Boards.findOneAsync(paramBoardId, { transform: null });
    if (!board) {
      sendJsonResult(res, { code: 404, data: { error: 'Board not found' } });
      return;
    }
    if (!checkRevision(req, res, board)) return;
    const input = Object.assign({}, req.body || {});
    // Form-encoded callers send JSON text for the structured fields.
    for (const key of ['boardViewSettings', 'boardViewOrder']) {
      if (typeof input[key] === 'string') {
        try {
          input[key] = JSON.parse(input[key]);
        } catch (e) {
          if (key === 'boardViewOrder') input[key] = input[key].split(',').map(s => s.trim());
        }
      }
    }
    const { boardViewSettingsRequest, boardViewSettingsSnapshot } = require('/models/lib/boardViewSettings');
    const result = boardViewSettingsRequest(board, input);
    if (result.error) {
      sendJsonResult(res, { code: 400, data: { error: result.error } });
      return;
    }
    if (Object.keys(result.$set).length === 0) {
      sendJsonResult(res, { code: 400, data: { error: 'no recognized board view settings in body' } });
      return;
    }
    if (!await writeRevision(res, Boards, { _id: paramBoardId }, board, { $set: result.$set })) return;
    const updated = await Boards.findOneAsync(paramBoardId, { transform: null });
    sendRevision(res, updated, boardViewSettingsSnapshot(updated));
  } catch (error) {
    sendJsonResult(res, publicErrorData(error));
  }
});
