import { titleSortIndexes } from '/models/lib/multilineTitles';
import { titlesFromComposer } from '/client/components/forms/multilineTitleChoice';
import { TAPi18n } from '/imports/i18n';
import { displayDefaultTitle } from '/imports/lib/defaultTitle';
import { ReactiveCache } from '/imports/reactiveCache';
import { SWIMLANE_COLORS } from '/models/metadata/colors';
import { isHexColor, toHex } from '/models/lib/contrastColor';
import Swimlanes from '/models/swimlanes';
import Cards from '/models/cards';
import { ReactiveVar } from 'meteor/reactive-var';
import { listCan } from '/models/lib/listPermissions';
const { linkedSyncSource } = require('/models/lib/listSyncSourceIdentity');
import { Utils } from '/client/lib/utils';
const { calculateIndexData } = Utils;

let swimlaneColors;
Meteor.startup(() => {
  swimlaneColors = SWIMLANE_COLORS;
});

function swimlaneHeaderCollapsed(check = undefined) {
  const swimlane = Template.currentData();
  const status = Utils.getSwimlaneCollapseState(swimlane);
  if (check === undefined) {
    return status;
  } else {
    const next = typeof check === 'boolean' ? check : !status;
    Utils.setSwimlaneCollapseState(swimlane, next);
    return next;
  }
}

Template.swimlaneHeader.events({
  'keydown .js-collapse-swimlane'(event) {
    if (event.key !== ' ') return;
    event.preventDefault();
    if (!event.repeat) event.currentTarget.click();
  },
  'click .js-collapse-swimlane'(event) {
    event.preventDefault();
    swimlaneHeaderCollapsed(!swimlaneHeaderCollapsed());
  },
  'click .js-open-swimlane-menu': Popup.open('swimlaneAction'),
  'click .js-open-add-swimlane-menu': Popup.open('swimlaneAdd', { titleKey: 'add-swimlane' }),
  async submit(event, tpl) {
    event.preventDefault();
    const newTitle = tpl.$('.list-name-input').val().trim();
    const swimlane = Template.currentData();
    if (newTitle) {
      await swimlane.rename(newTitle.trim());
    }
  },
});

Template.swimlaneFixedHeader.helpers({
  isBoardAdmin() {
    return ReactiveCache.getCurrentUser()?.isBoardAdmin();
  },
  collapseSwimlane() {
    const swimlane = Template.currentData();
    return Utils.getSwimlaneCollapseState(swimlane);
  },
  isTitleDefault(title) {
    return displayDefaultTitle(title, key => TAPi18n.__(key));
  },
});

Template.editSwimlaneTitleForm.helpers({
  isTitleDefault(title) {
    return displayDefaultTitle(title, key => TAPi18n.__(key));
  },
});

Template.swimlaneActionPopup.events({
  'click .js-swimlane-sync-settings'(event) {
    Popup.open('scopedSyncSettings', { titleKey: 'settings' })(event, {
      dataContextIfCurrentDataIsUndefined: { type: 'swimlane', id: this._id },
    });
  },
  'click .js-swimlane-sync-history'(event) {
    Popup.open('scopedSyncHistory', { titleKey: 'sync-report-button' })(event, {
      dataContextIfCurrentDataIsUndefined: { type: 'swimlane', id: this._id },
    });
  },
  'click .js-preview-swimlane-sync': Popup.open('swimlaneSyncPreview', { titleKey: 'sync-preview-heading' }),
  'click .js-swimlane-history'(event) {
    Popup.open('history', { titleKey: 'history' })(event, {
      dataContextIfCurrentDataIsUndefined: { scope: 'swimlane', scopeId: this._id },
    });
  },
  // Copy the swimlane's own address. `absoluteUrl` so what lands in the
  // clipboard can be pasted anywhere - a relative path is only a link inside
  // this page. The popup stays open long enough to show "Copied"; it is the
  // confirmation, and a menu that vanishes the instant you click leaves you
  // wondering whether anything happened. models/lib/boardItemUrl.js
  'click .js-copy-swimlane-link'(event, tpl) {
    event.preventDefault();
    const swimlane = Template.currentData();
    if (!swimlane) return;
    const url = swimlane.absoluteUrl();
    if (!url) return;
    Utils.showCopied(Utils.copyTextToClipboard(url), tpl.$('.copied-tooltip'));
  },
  'click .js-export-swimlane': Popup.open('exportSwimlane'),
  'click .js-import-swimlane': Popup.open('importSwimlane'),
  'click .js-add-swimlane': Popup.open('swimlaneAdd', { titleKey: 'add-swimlane' }),
  'click .js-add-list-from-swimlane': Popup.open('addList'),
  'click .js-set-swimlane-color': Popup.open('setSwimlaneColor'),
  'click .js-set-swimlane-height': Popup.open('setSwimlaneHeight'),
  'click .js-close-swimlane': Popup.afterConfirm('swimlaneArchive', async function() {
    await this.archive();
    Popup.close();
  }),
  'click .js-move-swimlane': Popup.open('moveSwimlane'),
  'click .js-copy-swimlane': Popup.open('copySwimlane'),
  // #1172: star/unstar this swimlane for the current user only.
  async 'click .js-star-swimlane-item'(event) {
    event.preventDefault();
    const swimlane = Template.currentData();
    if (!swimlane) return;
    await Meteor.callAsync('toggleSwimlaneStar', swimlane._id);
  },
});

Template.swimlaneSyncPreviewPopup.onCreated(function () {
  const swimlane = Template.currentData();
  this.result = new ReactiveVar(null);
  this.busy = new ReactiveVar(false);
  this.loadPreview = async () => {
    this.result.set(null);
    try {
      const lists = await Meteor.callAsync('previewSwimlaneListSync', swimlane._id);
      if (!this.view.isDestroyed) this.result.set({ lists });
    } catch (error) {
      if (!this.view.isDestroyed) this.result.set({ error: error.reason || error.message });
    }
  };
  void this.loadPreview();
});

Template.swimlaneSyncPreviewPopup.helpers({
  result() { return Template.instance().result.get(); },
  busy() { return Template.instance().busy.get(); },
  canApply() {
    const lists = this.lists || [];
    return !this.applied && lists.every(list => list.canApply && !list.error && !list.preview?.blocked) &&
      lists.some(list => list.preview?.total || list.writeBack);
  },
  actionLabel() { return `sync-preview-${this.action}`; },
});

Template.swimlaneSyncPreviewPopup.events({
  async 'click .js-resolve-swimlane-sync-conflict'(event, tpl) {
    if (tpl.busy.get() || !this.fingerprint) return;
    const resolution = { cardId: this.cardId, field: this.field, fingerprint: this.fingerprint,
      choice: event.currentTarget.dataset.choice };
    tpl.busy.set(true);
    try {
      const result = await Meteor.callAsync('resolveScopedSyncConflict', 'swimlane', tpl.data._id, this.listId, resolution);
      if (tpl.view.isDestroyed) return;
      if (result?.resolved) await tpl.loadPreview();
      else tpl.result.set({ error: result?.error || TAPi18n.__('sync-conflict-refresh') });
    } catch (error) {
      if (!tpl.view.isDestroyed) tpl.result.set({ error: error.reason || error.message });
    } finally {
      if (!tpl.view.isDestroyed) tpl.busy.set(false);
    }
  },
  async 'click .js-apply-swimlane-sync'(event, tpl) {
    if (tpl.busy.get()) return;
    tpl.busy.set(true);
    try {
      const lists = await Meteor.callAsync('syncSwimlaneNow', tpl.data._id);
      if (!tpl.view.isDestroyed) tpl.result.set({ lists, applied: true });
    } catch (error) {
      if (!tpl.view.isDestroyed) tpl.result.set({ error: error.reason || error.message });
    } finally {
      if (!tpl.view.isDestroyed) tpl.busy.set(false);
    }
  },
});


Template.swimlaneActionPopup.onCreated(function () {
  this.canRunSync = new ReactiveVar(false);
  const swimlane = this.data;
  const board = ReactiveCache.getBoard(swimlane.boardId);
  const user = ReactiveCache.getCurrentUser();
  if (swimlane.archived || !user || user.isReadAssignedOnly() || !Utils.currentUserCan('write', board)) return;
  Meteor.callAsync('canRunScopedSync', 'swimlane', swimlane._id).then(allowed => {
    if (!this.view.isDestroyed) this.canRunSync.set(allowed);
  }).catch(() => {
    if (!this.view.isDestroyed) this.canRunSync.set(false);
  });
});

Template.swimlaneActionPopup.helpers({
  canShowSwimlaneSyncHistory() {
    const swimlane = Template.currentData();
    const board = ReactiveCache.getBoard(swimlane.boardId);
    const user = ReactiveCache.getCurrentUser();
    return Boolean(board && user && !user.isReadAssignedOnly() && Utils.currentUserCan('write', board));
  },
  canPreviewSwimlaneSync() {
    if (Template.instance().canRunSync.get()) return true;
    const swimlane = Template.currentData();
    const board = ReactiveCache.getBoard(swimlane.boardId);
    const user = ReactiveCache.getCurrentUser();
    if (swimlane.archived || !user || user.isReadAssignedOnly() || !Utils.currentUserCan('write', board)) return false;
    return Cards.find({ swimlaneId: swimlane._id, archived: { $ne: true }, deletedAt: null,
      syncExternalId: { $exists: true } }).fetch().some(card => {
      const list = ReactiveCache.getList(card.listId);
      return list && !list.archived && linkedSyncSource(card.syncSourceKey, card.syncSourceType) &&
        listCan(board, list, user._id, 'write');
    });
  },
  isCommentOnly() {
    return ReactiveCache.getCurrentUser().isCommentOnly();
  },

  // #1172: same per-user star shape as boards/lists.
  isSwimlaneItemStarred() {
    const swimlane = Template.currentData();
    const user = ReactiveCache.getCurrentUser();
    return !!(swimlane && user && user.hasStarredSwimlane(swimlane._id));
  },
});

Template.swimlaneAddPopup.onCreated(function () {
  this.currentSwimlane = Template.currentData();
});

Template.swimlaneAddPopup.events({
  async submit(event, tpl) {
    event.preventDefault();
    const currentBoard = Utils.getCurrentBoard();
    const above = tpl.find('.js-swimlane-placement:checked')?.value === 'above';
    const lanes = currentBoard.swimlanes();
    const currentIndex = lanes.findIndex(lane => lane._id === tpl.currentSwimlane?._id);
    // The empty-board composer has a board context rather than a swimlane.
    const insertionIndex = currentIndex < 0 ? lanes.length : currentIndex + (above ? 0 : 1);
    const previous = lanes[insertionIndex - 1];
    const next = lanes[insertionIndex];
    const titleInput = tpl.find('.swimlane-name-input');
    const titles = titlesFromComposer(titleInput);
    if (!titles.length || tpl.creatingSwimlanes) return;
    const indexes = titleSortIndexes(previous?.sort, next?.sort, titles.length);
    const swimlaneType = currentBoard.isTemplatesBoard()
      ? 'template-swimlane'
      : 'swimlane';

    tpl.creatingSwimlanes = true;
    titleInput.disabled = true;
    let created = 0;
    try {
      for (const title of titles) {
        await Swimlanes.insertAsync({
          title,
          boardId: Session.get('currentBoard'),
          sort: indexes[created],
          type: swimlaneType,
        });

        created += 1;
      }
      titleInput.value = '';
      titleInput.focus();
      Popup.back();
    } catch (error) {
      titleInput.value = titles.slice(created).join('\n');
      console.error('Failed to create swimlane:', error);
    } finally {
      tpl.creatingSwimlanes = false;
      titleInput.disabled = false;
      titleInput.focus();
      titleInput.dispatchEvent(new Event('input', { bubbles: true }));
    }
    // XXX ideally, we should move the popup to the newly
    // created swimlane so a user can add more than one swimlane
    // with a minimum of interactions
  },
  'click .js-swimlane-template': Popup.open('searchElement'),
});

Template.setSwimlaneColorPopup.onCreated(function () {
  this.currentSwimlane = Template.currentData();
  this.currentColor = new ReactiveVar(this.currentSwimlane.color);
});

Template.setSwimlaneColorPopup.helpers({
  colors() {
    return swimlaneColors.map(color => ({ color, name: '' }));
  },
  isSelected(color) {
    return Template.instance().currentColor.get() === color;
  },
  // #5514: current color as a '#rrggbb' hex for the native color wheel <input>.
  currentColorHex() {
    return toHex(Template.instance().currentColor.get()) || '#0079bf';
  },
});

Template.setSwimlaneColorPopup.events({
  async 'submit form'(event, tpl) {
    event.preventDefault();
    await tpl.currentSwimlane.setColor(tpl.currentColor.get());
    Popup.back();
  },
  'click .js-palette-color'(event, tpl) {
    const paletteData = Blaze.getData(event.currentTarget);
    tpl.currentColor.set(paletteData?.color);
  },
  // #5514: picking from the native color wheel stores a custom hex.
  'input .js-swimlane-color-wheel'(event, tpl) {
    const value = event.currentTarget.value;
    if (isHexColor(value)) {
      tpl.currentColor.set(value);
    }
  },
  async 'click .js-submit'(event, tpl) {
    event.preventDefault();
    await tpl.currentSwimlane.setColor(tpl.currentColor.get());
    Popup.back();
  },
  async 'click .js-remove-color'(event, tpl) {
    event.preventDefault();
    await tpl.currentSwimlane.setColor(null);
    Popup.back();
  },
});

Template.setSwimlaneHeightPopup.onCreated(function () {
  this.currentSwimlane = Template.currentData();
});

Template.setSwimlaneHeightPopup.helpers({
  swimlaneHeightValue() {
    const swimlane = Template.currentData();
    const board = swimlane.boardId;
    return ReactiveCache.getCurrentUser().getSwimlaneHeight(board, swimlane._id);
  },
});

Template.setSwimlaneHeightPopup.events({
  'click .swimlane-height-apply'(event, tpl) {
    const swimlane = Template.currentData();
    const board = swimlane.boardId;
    const height = parseInt(
      tpl.$('.swimlane-height-value').val(),
      10,
    );

    if (height != -1 && (height < 100 || !height)) {
      tpl.$('.swimlane-height-error').click();
    } else {
      Meteor.call('applySwimlaneHeight', board, swimlane._id, height);
      Popup.back();
    }
  },
  'click .swimlane-height-error': Popup.open('swimlaneHeightError'),
});
