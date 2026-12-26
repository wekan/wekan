import { TAPi18n } from '/imports/i18n';
import { Tracker } from 'meteor/tracker';
import { readBookmarks } from '/models/lib/bookmarkHtml';
import { ReactiveVar } from 'meteor/reactive-var';
import { Utils } from '/client/lib/utils';
import { favoriteUrl } from '/models/lib/favoriteUrls';
import { isStarrablePageUrl } from '/models/lib/starredPages';
import { dropPosition, findNode, isSelfOrDescendant } from '/models/lib/workspacesTree';
import { favoriteLinks, favoriteUrlsEnabled, openFavoriteUrl } from '/client/lib/favoriteUrls';
import { ReactiveCache } from '/imports/reactiveCache';

// The "Starred" page (#1172): everything the CURRENT user has starred, across
// every board they belong to, grouped by type - Boards, Swimlanes, Lists,
// Cards. This is the per-user star shape `profile.starredBoards` already has
// (models/users.js), generalized to the other three id-array fields
// (`starredSwimlanes`, `starredLists`, `starredCards`) added alongside it.
//
// Unlike myAttachments.js this needs no paged publication: starring an item
// implies the user already has board access to it, so the docs are already
// in minimongo through the board's own subscription. The reactive query is
// the SAME one the header bookmarks dropdown uses
// (client/components/main/header.js `starredItemsByType`) - see that file's
// comment for why it lives there and is only called from here and there.
import { starredItemsByType } from './header.js';

Template.starredItems.helpers({
  favoriteLinks,
  favoriteUrlsEnabled,
  starredBoards() {
    const user = ReactiveCache.getCurrentUser();
    return user ? starredItemsByType(user).boards : [];
  },
  starredSwimlanes() {
    const user = ReactiveCache.getCurrentUser();
    return user ? starredItemsByType(user).swimlanes : [];
  },
  starredLists() {
    const user = ReactiveCache.getCurrentUser();
    return user ? starredItemsByType(user).lists : [];
  },
  starredCards() {
    const user = ReactiveCache.getCurrentUser();
    return user ? starredItemsByType(user).cards : [];
  },
  hasNoStarredItems() {
    const user = ReactiveCache.getCurrentUser();
    if (!user) return true;
    const groups = starredItemsByType(user);
    return (
      groups.boards.length === 0 &&
      groups.swimlanes.length === 0 &&
      groups.lists.length === 0 &&
      groups.cards.length === 0 &&
      favoriteLinks().length === 0
    );
  },
});

Template.starredItems.events({
  'click .js-add-bookmark-folder'(event) {
    const row = event.currentTarget.closest('.js-favorite-link');
    const name = window.prompt(TAPi18n.__('webdav-folder'))?.trim();
    if (name) {
      const toggle = row?.querySelector('[aria-expanded="false"]');
      if (toggle) toggle.click();
      updateFolder('add', row?.dataset.id || '', name);
    }
  },
  'click .js-import-bookmarks'(event, tpl) {
    if (!favoriteUrlsEnabled()) return;
    tpl.find('.js-bookmark-file').click();
  },
  async 'change .js-bookmark-file'(event, tpl) {
    const file = event.currentTarget.files[0];
    if (!file || !favoriteUrlsEnabled()) return;
    event.currentTarget.value = '';
    const status = tpl.find('.js-bookmark-status');
    status.textContent = '';
    try {
      const { entries, total } = readBookmarks(await file.text(), window.location.origin, document);
      if (!total && !entries.length) throw new Error('No bookmarks');
      const imported = await Meteor.callAsync('importBookmarks', entries);
      status.textContent = imported + ' ' + TAPi18n.__('import-many-imported') +
        ' · ' + TAPi18n.__('sync-report-skipped') + ' ' + (total - imported);
    } catch (error) {
      status.textContent = TAPi18n.__('error') + ' — ' + file.name;
    }
  },
  async 'click .js-export-bookmarks'(event, tpl) {
    if (!favoriteUrlsEnabled()) return;
    const status = tpl.find('.js-bookmark-status');
    status.textContent = '';
    try {
      const html = await Meteor.callAsync('exportBookmarks');
      if (!favoriteUrlsEnabled()) return;
      const download = document.createElement('a');
      download.href = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
      download.download = 'bookmarks.html';
      download.click();
      setTimeout(() => URL.revokeObjectURL(download.href), 1000);
    } catch (error) {
      status.textContent = TAPi18n.__('error');
    }
  },

  'click .js-open-favorite-url': openFavoriteUrl,

  // Reuse the "open card in place" popup mechanism myCards.js/myAttachments.js
  // use (#3640), so opening a starred card does not navigate away and lose
  // the reader's place in this cross-board list.
  'click .js-starred-card'(evt) {
    evt.preventDefault();
    const card = Blaze.getData(evt.currentTarget);
    if (!card || !card._id) return;
    const cardId = card._id;
    const boardId = card.boardId;
    Meteor.subscribe('popupCardData', cardId, {
      onReady() {
        Session.set('popupCardId', cardId);
        Session.set('popupCardBoardId', boardId);
        if (!Popup.isOpen()) {
          Popup.open('cardDetails')(evt);
        }
      },
    });
  },
});

Template.removeFavoriteButton.events({
  async 'click .js-remove-favorite'(event) {
    event.preventDefault();
    event.stopPropagation();
    if (!window.confirm(`${TAPi18n.__('unstar-item')} “${this.title}”?`)) return;
    try {
      await Meteor.callAsync('removeFavorite', this.kind, this.value);
    } catch (error) {
      window.alert(TAPi18n.__('error'));
    }
  },
});

Template.favoriteLinkRow.onCreated(function () {
  this.editing = new ReactiveVar(false);
});

Template.favoriteLinkRow.helpers({
  displayName() { return this.name || this.title; },
  editing() { return Template.instance().editing.get(); },
});

Template.favoriteLinkRow.events({
  'click .js-toggle-bookmark-folder'(event) {
    event.preventDefault();
    const link = event.currentTarget;
    const children = link.closest('.favorite-node').querySelector('.favorite-children');
    children.hidden = !children.hidden;
    link.setAttribute('aria-expanded', String(!children.hidden));
    link.querySelector('i').className = children.hidden ? 'fa fa-folder' : 'fa fa-folder-open';
  },
  'click .js-remove-folder'() {
    if (window.confirm(`${TAPi18n.__('delete')} “${this.name}”?`)) updateFolder('remove', this.id, '');
  },
  'click .js-edit-favorite'(event, tpl) {
    const row = event.currentTarget.closest('.js-favorite-link');
    row.querySelector('[aria-expanded="false"]')?.click();
    tpl.editing.set(true);
    Tracker.afterFlush(() => {
      if (!tpl.view.isDestroyed) tpl.find('input')?.focus();
    });
  },
  'click .js-cancel-favorite-edit'(event, tpl) {
    tpl.editing.set(false);
  },
  async 'submit .favorite-link-editor'(event, tpl) {
    event.preventDefault();
    const { favoriteName, address } = event.currentTarget.elements;
    const name = favoriteName.value.trim();
    if (this.name) {
      if (name && await updateFolder('rename', this.id, name)) tpl.editing.set(false);
      return;
    }
    const url = address.value.trim();
    if (!name || !(this.external ? favoriteUrl(name, url) : isStarrablePageUrl(url))) {
      const field = name ? address : favoriteName;
      field.setCustomValidity(name ? this.url : TAPi18n.__('name'));
      field.reportValidity();
      field.setCustomValidity('');
      return;
    }
    try {
      await Meteor.callAsync('editFavoriteLink', this.url, name, url);
      tpl.editing.set(false);
    } catch (error) {
      window.alert(TAPi18n.__('error') + ' — ' + url);
    }
  },
});

async function updateFolder(action, id, name) {
  try {
    await Meteor.callAsync('updateBookmarkFolder', action, id, name);
    return true;
  } catch (error) {
    window.alert(TAPi18n.__('error'));
    return false;
  }
}

// Match All Boards: top and bottom place siblings, the middle nests.
// A bookmark is a leaf, so either half of it places a sibling.
function markDrop(tpl, row, y) {
  tpl.dropRow?.removeAttribute('data-drop');
  tpl.dropRow = null;
  if (!row || !tpl.dragged || isSelfOrDescendant(tpl.dragged, row.dataset.id)) return;
  const rect = row.getBoundingClientRect();
  const offset = y - rect.top;
  row.dataset.drop = row.dataset.folder
    ? dropPosition(offset, rect.height)
    : (offset < rect.height / 2 ? 'before' : 'after');
  tpl.dropRow = row;
}

function endDrag(tpl, commit) {
  const row = tpl.dropRow;
  if (commit && row && tpl.dragged) {
    if (row.dataset.drop === 'inside') row.querySelector('[aria-expanded="false"]')?.click();
    Meteor.callAsync('moveFavoriteLink', tpl.dragged.id, row.dataset.id, row.dataset.drop)
      .catch(() => window.alert(TAPi18n.__('error')));
  }
  markDrop(tpl, null);
  tpl.dragged = null;
}

function beginDrag(event, tpl) {
  if (event.target.closest('button') ||
      (Utils.showDragHandles() && !event.target.closest('.favorite-link-handle'))) return false;
  tpl.dragged = findNode(favoriteLinks(), event.currentTarget.dataset.id);
  return Boolean(tpl.dragged);
}

Template.starredItems.events({
  'dragstart .js-favorite-link'(event, tpl) {
    if (!beginDrag(event, tpl)) return event.preventDefault();
    const data = event.originalEvent.dataTransfer;
    data.effectAllowed = 'move';
    data.setData('application/x-wekan-bookmark', tpl.dragged.id);
  },
  'dragover .js-favorite-link'(event, tpl) {
    markDrop(tpl, event.currentTarget, event.originalEvent.clientY);
    if (tpl.dropRow) event.preventDefault();
  },
  'dragleave .js-favorite-link'(event, tpl) {
    if (!event.currentTarget.contains(event.relatedTarget)) markDrop(tpl, null);
  },
  'drop .js-favorite-link'(event, tpl) {
    event.preventDefault();
    markDrop(tpl, event.currentTarget, event.originalEvent.clientY);
    endDrag(tpl, true);
  },
  'dragend .js-favorite-link'(event, tpl) {
    endDrag(tpl, false);
  },
  'touchstart .js-favorite-link'(event, tpl) {
    if (!beginDrag(event, tpl)) return;
    // Without handles a quick swipe scrolls. A long press picks up the row.
    tpl.dragAfter = Utils.showDragHandles() ? 0 : Date.now() + 250;
    const touch = event.originalEvent.touches[0];
    tpl.touchStart = { x: touch.clientX, y: touch.clientY };
  },
  'touchmove .js-favorite-link'(event, tpl) {
    if (!tpl.dragged || !tpl.touchStart) return;
    const { clientX: x, clientY: y } = event.originalEvent.touches[0];
    if (Math.hypot(x - tpl.touchStart.x, y - tpl.touchStart.y) < 8) return;
    if (Date.now() < tpl.dragAfter) return endDrag(tpl, false);
    event.preventDefault();
    markDrop(tpl, document.elementFromPoint(x, y)?.closest('.js-favorite-link'), y);
  },
  'touchend .js-favorite-link, touchcancel .js-favorite-link'(event, tpl) {
    endDrag(tpl, event.type === 'touchend');
    tpl.touchStart = null;
  },
});
