import { showsCardAvatarNames } from '/models/lib/cardAvatarNames';
import { Meteor } from 'meteor/meteor';
import { ReactiveCache } from '/imports/reactiveCache';
import { ReactiveVar } from 'meteor/reactive-var';
import { avatarUpdateCounter } from '/client/components/users/avatarUpdateCounter';
import Avatars from '/models/avatars';
import Presences from '/models/presences';
import { Utils } from '/client/lib/utils';
const { avatarDisplayUrl } = require('/models/lib/avatarDisplayUrl');

// The stored profile.avatarUrl, as the address this browser loads it from: under
// the path WeKan is served at NOW, on this page's origin. Rendered as stored, a
// /cdn/storage/avatars/<id> is outside WeKan on a sub-path install such as UCS's
// /wekan, and the avatar is an empty circle (models/lib/avatarDisplayUrl.js).
export function avatarSrc(stored) {
  const cfg = typeof window !== 'undefined' && window.__meteor_runtime_config__;
  return avatarDisplayUrl(stored, (cfg && cfg.ROOT_URL_PATH_PREFIX) || '');
}
Template.registerHelper('avatarSrc', (stored) => avatarSrc(typeof stored === 'string' ? stored : ''));

// #824: the default avatar (DEFAULT_AVATAR_URL, server/defaultAvatar.js) for a
// user with none of their own; an image that does not load is remembered, per
// user, so the initials are shown instead of a broken image.
const failedDefaultAvatars = new ReactiveVar(new Set());
Template.userAvatar.events({
  'error img.js-default-avatar'(event) {
    const userId = Template.currentData() && Template.currentData().userId;
    if (!userId || failedDefaultAvatars.get().has(userId)) return;
    failedDefaultAvatars.set(new Set([...failedDefaultAvatars.get(), userId]));
  },
});

// #6745: the user fields an avatar reads. A helper that reads the whole user
// document re-runs on every write to it; a card open writes one.
// tests/largeBoardDataLoading.test.cjs pins that these stay field-limited.
const INITIALS_USER_FIELDS = {
  username: 1,
  'profile.initials': 1,
  'profile.fullname': 1,
};
const AVATAR_USER_FIELDS = {
  ...INITIALS_USER_FIELDS,
  'profile.avatarUrl': 1,
  authenticationMethod: 1,
  isActive: 1,
};

Template.cardUserAvatar.helpers({
  avatarFullName() {
    if (!showsCardAvatarNames(this.board, ReactiveCache.getCurrentSetting(), this.side)) return '';
    const user = ReactiveCache.getUser(this.userId, { fields: INITIALS_USER_FIELDS });
    return user?.profile?.fullname?.trim() || '';
  },
});

Template.userAvatar.helpers({
  // WCAG 2.5.3 Label in Name: an avatar drawn as initials shows those letters as
  // text, so the link's accessible name has to contain them. The name is the
  // initials followed by the title, "AB Ann Brown (ann) Admin". A picture shows
  // no text, so its name stays the title.
  initialsInName() {
    const user = ReactiveCache.getUser(this.userId, { fields: AVATAR_USER_FIELDS });
    if (user && user.profile && user.profile.avatarUrl) return '';
    const defaultAvatar = Template.userAvatar.__helpers.get('defaultAvatarUrl');
    if (user && defaultAvatar && defaultAvatar.call(this)) return '';
    const initials = (user && user.getInitials && user.getInitials()) || '';
    return initials ? `${initials} ` : '';
  },
  defaultAvatarUrl() {
    if (!(Meteor.settings.public && Meteor.settings.public.defaultAvatar)) return '';
    const userId = this.userId;
    if (!userId || failedDefaultAvatars.get().has(userId)) return '';
    // Under the path WeKan is served at, like avatarSrc: a bare /avatar-default
    // is outside WeKan on a sub-path install.
    const cfg = typeof window !== 'undefined' && window.__meteor_runtime_config__;
    const prefix = String((cfg && cfg.ROOT_URL_PATH_PREFIX) || '').replace(/\/+$/, '');
    return `${prefix}/avatar-default/${encodeURIComponent(userId)}`;
  },

  userData() {
    // #6745: only what the avatar shows. `profile: 1` re-ran every avatar on
    // the board whenever anything in the profile changed - and opening a card
    // writes profile.cardLastViews - so one card open re-rendered every member
    // and assignee avatar of every minicard.
    return ReactiveCache.getUser(this.userId, { fields: AVATAR_USER_FIELDS });
  },

  // Distinguish, on the avatar itself, whether a real account backs this member:
  //  - imported-member: an inert placeholder created by a board import that has not been
  //    reconciled/mapped to a real account yet (dashed ring + "?" badge).
  //  - inactive-member: deactivated on this board (e.g. a person not in LDAP after
  //    reconciliation) (greyscale + dim).
  // A placeholder is typically both. A real, active account gets neither.
  memberAccountClass() {
    const user = ReactiveCache.getUser(this.userId, {
      fields: { authenticationMethod: 1, isActive: 1 },
    });
    if (!user) return '';
    const classes = [];
    if (user.authenticationMethod === 'imported') classes.push('imported-member');
    let inactive = user.isActive === false;
    if (!inactive) {
      const board = Utils.getCurrentBoard && Utils.getCurrentBoard();
      const m = board && Array.isArray(board.members)
        ? board.members.find(x => x.userId === this.userId)
        : null;
      if (m && m.isActive === false) inactive = true;
    }
    if (inactive) classes.push('inactive-member');
    return classes.join(' ');
  },

  isImportedMember() {
    const user = ReactiveCache.getUser(this.userId, { fields: { authenticationMethod: 1 } });
    return !!(user && user.authenticationMethod === 'imported');
  },

  isInactiveMember() {
    const user = ReactiveCache.getUser(this.userId, { fields: { authenticationMethod: 1, isActive: 1 } });
    if (!user) return false;
    if (user.authenticationMethod === 'imported') return false; // shown via the imported badge
    if (user.isActive === false) return true;
    const board = Utils.getCurrentBoard && Utils.getCurrentBoard();
    const m = board && Array.isArray(board.members)
      ? board.members.find(x => x.userId === this.userId)
      : null;
    return !!(m && m.isActive === false);
  },

  avatarUrl() {
    const user = ReactiveCache.getUser(this.userId, { fields: { 'profile.avatarUrl': 1 } });
    const base = avatarSrc((user && user.profile && user.profile.avatarUrl) || '');
    if (!base) return '';
    // Append current boardId when available so public viewers can access avatars on public boards
    try {
      const boardId = Utils.getCurrentBoardId && Utils.getCurrentBoardId();
      if (boardId) {
        const sep = base.includes('?') ? '&' : '?';
        return `${base}${sep}boardId=${encodeURIComponent(boardId)}`;
      }
    } catch (_) {}
    return base;
  },

  memberType() {
    // The role comes from the board; the user is needed only for its _id.
    const user = ReactiveCache.getUser(this.userId, { fields: { _id: 1 } });
    if (!user) return '';

    const board = Utils.getCurrentBoard();
    if (!board) return '';

    // Return role in priority order: Admin, Normal, NormalAssignedOnly, NoComments, CommentOnly, CommentAssignedOnly, Worker, ReadOnly, ReadAssignedOnly
    if (user.isBoardAdmin()) return 'admin';
    if (board.hasReadAssignedOnly(user._id)) return 'read-assigned-only';
    if (board.hasReadOnly(user._id)) return 'read-only';
    if (board.hasWorker(user._id)) return 'worker';
    if (board.hasCommentAssignedOnly(user._id)) return 'comment-assigned-only';
    if (board.hasCommentOnly(user._id)) return 'comment-only';
    if (board.hasNoComments(user._id)) return 'no-comments';
    if (board.hasNormalAssignedOnly(user._id)) return 'normal-assigned-only';
    return 'normal';
  },

/*
  presenceStatusClassName() {
    const user = ReactiveCache.getUser(this.userId);
    const userPresence = Presences.findOne({ userId: this.userId });
    if (user && user.isInvitedTo(Session.get('currentBoard'))) return 'pending';
    else if (!userPresence) return 'disconnected';
    else if (Session.equals('currentBoard', userPresence.state.currentBoardId))
      return 'active';
    else return 'idle';
  },
*/

});

Template.userAvatarInitials.helpers({
  colorStyle() {
    return require('/models/lib/avatarColor').avatarColorStyle(this.userId);
  },
  initials() {
    if (typeof this.initials === 'string' && this.initials) return this.initials;
    const user = ReactiveCache.getUser(this.userId, { fields: INITIALS_USER_FIELDS });
    return (user && user.getInitials()) || '';
  },

  // The SVG's viewBox is built from this, so it must be a number whatever the
  // user document looks like: an empty width made Firefox refuse the whole
  // attribute ("0 0  15"), and the avatar rendered as nothing.
  viewPortWidth() {
    const user = ReactiveCache.getUser(this.userId, { fields: INITIALS_USER_FIELDS });
    const initials = (typeof this.initials === 'string' && this.initials)
      || (user && user.getInitials()) || '';
    return (initials.length || 1) * 12;
  },
});

Template.boardOrgRow.onCreated(function () {
  this.error = new ReactiveVar('');
  this.loading = new ReactiveVar(false);
  this.findOrgsOptions = new ReactiveVar({});

  this.page = new ReactiveVar(1);
  this.autorun(() => {
    const limitOrgs = this.page.get() * Number.MAX_SAFE_INTEGER;
    this.subscribe('org', this.findOrgsOptions.get(), limitOrgs, () => {});
  });
});

Template.boardOrgRow.onRendered(function () {
  this.loading.set(false);
});

Template.boardOrgRow.helpers({
  isLoading() {
    return Template.instance().loading.get();
  },
  orgData() {
    return ReactiveCache.getOrg(this.orgId);
  },
});

Template.boardOrgRow.events({
  'keyup input'(event, tpl) {
    tpl.error.set('');
  },
  'click .js-manage-board-removeOrg': Popup.open('removeBoardOrg'),
});

Template.boardOrgName.helpers({
  orgName() {
    const org = ReactiveCache.getOrg(this.orgId);
    return org && org.orgDisplayName;
  },

  orgViewPortWidth() {
    const org = ReactiveCache.getOrg(this.orgId);
    return ((org && org.orgDisplayName.length) || 1) * 12;
  },
});

Template.boardTeamRow.onCreated(function () {
  this.error = new ReactiveVar('');
  this.loading = new ReactiveVar(false);
  this.findOrgsOptions = new ReactiveVar({});

  this.page = new ReactiveVar(1);
  this.autorun(() => {
    const limitTeams = this.page.get() * Number.MAX_SAFE_INTEGER;
    this.subscribe('team', this.findOrgsOptions.get(), limitTeams, () => {});
  });
});

Template.boardTeamRow.onRendered(function () {
  this.loading.set(false);
});

Template.boardTeamRow.helpers({
  isLoading() {
    return Template.instance().loading.get();
  },
  teamData() {
    return ReactiveCache.getTeam(this.teamId);
  },
});

Template.boardTeamRow.events({
  'keyup input'(event, tpl) {
    tpl.error.set('');
  },
  'click .js-manage-board-removeTeam': Popup.open('removeBoardTeam'),
});

Template.boardTeamName.helpers({
  teamName() {
    const team = ReactiveCache.getTeam(this.teamId);
    return team && team.teamDisplayName;
  },

  teamViewPortWidth() {
    const team = ReactiveCache.getTeam(this.teamId);
    return ((team && team.teamDisplayName.length) || 1) * 12;
  },
});

// #5850: row showing a single board email-domain share, with a remove affordance.
Template.boardDomainRow.helpers({
  domainViewPortWidth() {
    return ((this.domain && this.domain.length) || 1) * 12;
  },
});

Template.boardDomainRow.events({
  // The row's data context is `{ domain }`, which becomes removeBoardDomainPopup's
  // data context, so the popup can read `this.domain` directly.
  'click .js-manage-board-removeDomain': Popup.open('removeBoardDomain'),
});

// Avatar links may carry a ?boardId= query parameter (added so public-board viewers
// can load them), which must not affect "is this the avatar in use?" comparisons.
function normalizeAvatarUrl(url) {
  return url ? url.split('?')[0] : '';
}

Template.changeAvatarPopup.onCreated(function () {
  this.error = new ReactiveVar('');
  this.avatarUpdateCounter = new ReactiveVar(0);  // Trigger to force helper re-evaluation
  // Whether an admin has blocked avatar uploads (Admin Panel > Attachments >
  // Transfer limits). Default false (avatars enabled); when true the upload
  // option is hidden and the upload is also rejected server-side.
  this.avatarUploadBlocked = new ReactiveVar(false);
  Meteor.call('isAvatarUploadBlocked', (err, blocked) => {
    if (!err) this.avatarUploadBlocked.set(blocked === true);
  });
  Meteor.subscribe('my-avatars');
});

Template.changeAvatarPopup.helpers({
  error() {
    return Template.instance().error;
  },
  avatarUploadBlocked() {
    return Template.instance().avatarUploadBlocked.get();
  },
  uploadedAvatars() {
    Template.instance().avatarUpdateCounter.get();  // Create dependency on update counter
    const ret = ReactiveCache.getAvatars({ userId: Meteor.userId() }, {}, true);
    return ret;
  },
  avatarLink() {
    if (this && typeof this.link === 'function') {
      return this.link();
    }
    return '';
  },
  isSelected() {
    Template.instance().avatarUpdateCounter.get();  // Create dependency on update counter
    const userProfile = ReactiveCache.getCurrentUser().profile;
    const avatarUrl = userProfile && userProfile.avatarUrl;
    const currentAvatarUrl = this.link && typeof this.link === 'function' ? this.link() : '';
    return normalizeAvatarUrl(avatarUrl) === normalizeAvatarUrl(currentAvatarUrl);
  },
  noAvatarUrl() {
    Template.instance().avatarUpdateCounter.get();  // Create dependency on update counter
    const userProfile = ReactiveCache.getCurrentUser().profile;
    const avatarUrl = userProfile && userProfile.avatarUrl;
    return !avatarUrl;
  },
});

function changeAvatarSetAvatar(tpl, avatarUrl) {
  Meteor.call('setAvatarUrl', avatarUrl, (err) => {
    if (err) {
      tpl.error.set(err.reason || 'Error setting avatar');
    } else {
      // Trigger a re-evaluation of helpers to show updated avatar selection
      const counter = tpl.avatarUpdateCounter.get();
      tpl.avatarUpdateCounter.set(counter + 1);
      // Also increment global counter for admin people list updates
      avatarUpdateCounter.set(avatarUpdateCounter.get() + 1);
      // Clear input for next upload
      tpl.$('.js-upload-avatar-input').val('');
    }
  });
}

Template.changeAvatarPopup.events({
  'click .js-upload-avatar'(event, tpl) {
    tpl.$('.js-upload-avatar-input').click();
  },
  async 'change .js-upload-avatar-input'(event, tpl) {
    if (event.currentTarget.files && event.currentTarget.files[0]) {
      const uploader = await Avatars.insertAsync(
        {
          file: event.currentTarget.files[0],
          chunkSize: 'dynamic',
        },
        false,
      );
      uploader.on('error', (error, fileData) => {
        tpl.error.set(error.reason);
      });
      uploader.on('uploaded', (error, fileRef) => {
        if (!error) {
          // Trigger a re-evaluation of helpers to show new uploaded avatar
          const counter = tpl.avatarUpdateCounter.get();
          tpl.avatarUpdateCounter.set(counter + 1);
          // Also increment global counter for admin people list updates
          avatarUpdateCounter.set(avatarUpdateCounter.get() + 1);
        } else {
          tpl.error.set(error.reason);
        }
      });
      uploader.start();
    }
  },
  'click .js-select-avatar'(event, tpl) {
    event.preventDefault();
    event.stopPropagation();
    if (this && typeof this.link === 'function') {
      const avatarUrl = `/cdn/storage/avatars/${this._id}`;
      changeAvatarSetAvatar(tpl, avatarUrl);
    }
  },
  'click .js-select-initials'(event, tpl) {
    event.preventDefault();
    event.stopPropagation();
    changeAvatarSetAvatar(tpl, '');
  },
  'click .js-delete-avatar': Popup.afterConfirm('deleteAvatar', async function() {
    // Inside the each loop, 'this' is the avatar object
    const avatarId = this._id;
    const deletedUrl = typeof this.link === 'function' ? this.link() : '';
    if (avatarId) {
      await Avatars.removeAsync(avatarId);
    }
    // Any uploaded avatar can be deleted now, including the one in use. Deleting
    // the one in use would leave profile.avatarUrl pointing at a file that no
    // longer exists (a broken image everywhere), so fall back to the initials.
    const user = ReactiveCache.getCurrentUser();
    const currentUrl = normalizeAvatarUrl(user && user.profile && user.profile.avatarUrl);
    if (currentUrl && currentUrl === normalizeAvatarUrl(deletedUrl)) {
      Meteor.call('setAvatarUrl', '');
    }
    avatarUpdateCounter.set(avatarUpdateCounter.get() + 1);
    Popup.back();
  }),
});

Template.cardMemberPopup.helpers({
  user() {
    return ReactiveCache.getUser(this.userId);
  },
});

Template.cardMemberPopup.events({
  'click .js-remove-member'() {
    ReactiveCache.getCard(this.cardId).unassignMember(this.userId);
    Popup.back();
  },
  'click .js-edit-profile': Popup.open('editProfile'),
});

Template.adminChangeAvatarPopup.onCreated(function () {
  this.error = new ReactiveVar('');
  this.avatarUpdateCounter = new ReactiveVar(0);
  const userId = this.data._id || (this.data.user && this.data.user._id);
  this.targetUserId = userId;
  if (userId) {
    Meteor.subscribe('avatars-for-user', userId);
  }
});

Template.adminChangeAvatarPopup.helpers({
  error() {
    return Template.instance().error;
  },
  userId() {
    const instance = Template.instance();
    return instance.targetUserId || (this._id || (this.user && this.user._id));
  },
  userData() {
    return this.user || this;
  },
  uploadedAvatars() {
    Template.instance().avatarUpdateCounter.get();
    const instance = Template.instance();
    const userId = instance.targetUserId || (this._id || (this.user && this.user._id));
    if (!userId) return [];
    const ret = ReactiveCache.getAvatars({ userId: userId }, {}, true);
    return ret;
  },
  avatarLink() {
    if (this && typeof this.link === 'function') {
      return this.link();
    }
    return '';
  },
  currentEditingUser() {
    Template.instance().avatarUpdateCounter.get();
    const instance = Template.instance();
    const userId = instance.targetUserId;
    if (!userId) return null;
    return ReactiveCache.getUser(userId);
  },
  isSelected() {
    Template.instance().avatarUpdateCounter.get();
    const instance = Template.instance();
    const userId = instance.targetUserId;
    if (!userId) return false;
    const user = ReactiveCache.getUser(userId);
    if (!user) return false;
    const userProfile = user.profile;
    const avatarUrl = userProfile && userProfile.avatarUrl;
    const currentAvatarUrl = this.link && typeof this.link === 'function' ? this.link() : '';
    return normalizeAvatarUrl(avatarUrl) === normalizeAvatarUrl(currentAvatarUrl);
  },
  noAvatarUrl() {
    Template.instance().avatarUpdateCounter.get();
    const instance = Template.instance();
    const userId = instance.targetUserId;
    if (!userId) return true;
    const user = ReactiveCache.getUser(userId);
    if (!user) return true;
    const userProfile = user.profile;
    const avatarUrl = userProfile && userProfile.avatarUrl;
    return !avatarUrl;
  },
});

function adminChangeAvatarSetAvatar(tpl, avatarUrl) {
  const userId = tpl.targetUserId || (Template.currentData()._id || (Template.currentData().user && Template.currentData().user._id));
  if (!userId) {
    console.error('Cannot set avatar: no userId found');
    return;
  }
  Meteor.call('adminSetAvatarUrl', userId, avatarUrl, (err) => {
    if (err) {
      tpl.error.set(err.reason || 'Error setting avatar');
    } else {
      const counter = tpl.avatarUpdateCounter.get();
      tpl.avatarUpdateCounter.set(counter + 1);
      // Also increment global counter to update admin people list
      avatarUpdateCounter.set(avatarUpdateCounter.get() + 1);
      tpl.$('.js-upload-avatar-input').val('');
    }
  });
}

Template.adminChangeAvatarPopup.events({
  'click .js-upload-avatar'(event, tpl) {
    tpl.$('.js-upload-avatar-input').click();
  },
  async 'change .js-upload-avatar-input'(event, tpl) {
    if (event.currentTarget.files && event.currentTarget.files[0]) {
      const userId = tpl.targetUserId || (this._id || (this.user && this.user._id));
      const uploader = await Avatars.insertAsync(
        {
          file: event.currentTarget.files[0],
          chunkSize: 'dynamic',
          meta: {
            adminUploadForUserId: userId,
          },
        },
        false,
      );
      uploader.on('error', (error, fileData) => {
        tpl.error.set(error.reason);
      });
      uploader.on('uploaded', (error, fileRef) => {
        if (!error) {
          const counter = tpl.avatarUpdateCounter.get();
          tpl.avatarUpdateCounter.set(counter + 1);
          // Also increment global counter to update admin people list
          avatarUpdateCounter.set(avatarUpdateCounter.get() + 1);
        } else {
          tpl.error.set(error.reason);
        }
      });
      uploader.start();
    }
  },
  'click .js-select-avatar'(event, tpl) {
    event.preventDefault();
    event.stopPropagation();
    if (this && typeof this.link === 'function') {
      const avatarUrl = `/cdn/storage/avatars/${this._id}`;
      adminChangeAvatarSetAvatar(tpl, avatarUrl);
    }
  },
  'click .js-select-initials'(event, tpl) {
    event.preventDefault();
    event.stopPropagation();
    adminChangeAvatarSetAvatar(tpl, '');
  },
  'click .js-delete-avatar': Popup.afterConfirm('deleteAvatar', async function() {
    // Inside the each loop, 'this' is the avatar object, which carries the userId
    // of the person the admin is editing.
    const avatarId = this._id;
    const targetUserId = this.userId;
    const deletedUrl = typeof this.link === 'function' ? this.link() : '';
    if (avatarId) {
      await Avatars.removeAsync(avatarId);
    }
    // Same as in changeAvatarPopup: never leave the user pointing at a deleted file.
    const user = targetUserId && ReactiveCache.getUser(targetUserId);
    const currentUrl = normalizeAvatarUrl(user && user.profile && user.profile.avatarUrl);
    if (currentUrl && currentUrl === normalizeAvatarUrl(deletedUrl)) {
      Meteor.call('adminSetAvatarUrl', targetUserId, '');
    }
    avatarUpdateCounter.set(avatarUpdateCounter.get() + 1);
    Popup.back();
  }),
});
