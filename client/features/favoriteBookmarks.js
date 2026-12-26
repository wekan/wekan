import '/client/components/main/favoriteBookmarks.jade';
import '/client/components/main/favoriteBookmarks.css';
import { TAPi18n } from '/imports/i18n';
import { Blaze } from 'meteor/blaze';
import { Tracker } from 'meteor/tracker';
import { ReactiveVar } from 'meteor/reactive-var';
import { bookmarkEmbed } from './bookmarkEmbed';
import { favoriteUrl } from '/models/lib/favoriteUrls';
import { isStarrablePageUrl } from '/models/lib/starredPages';
import { dropPosition } from '/models/lib/workspacesTree';
import { favoriteUrlsEnabled } from '/client/lib/favoriteUrls';
import { registerBookmarkWindow } from '/client/lib/bookmarkWindow';

// Keep each preview outside the transient menu stack. Changing its DOM
// position would reload its iframe, so raise windows with z-index only.
const previews = new Set();

function showWebsitePreview(site) {
  const owner = Meteor.userId();
  if (!owner) return;
  Popup.close();
  const host = document.createElement('div');
  host.className = 'bookmark-preview';
  document.body.appendChild(host);
  const raise = () => {
    previews.delete(host);
    previews.add(host);
    let z = 99999 - previews.size;
    for (const preview of previews) preview.style.zIndex = z++;
  };
  const close = () => {
    if (!previews.delete(host)) return;
    watcher.stop();
    Blaze.remove(view);
    host.remove();
  };
  const shift = (previews.size % 6) * 26;
  const width = Math.min(900, window.innerWidth * 0.85);
  const entry = {
    popupName: 'favoriteWebsitePopup',
    dataContext: { ...site, embedUrl: bookmarkEmbed(site.url, window.location) },
    title: site.title, depth: 0, independent: true, closeWindow: close,
    offset: {
      left: Math.max(12, (window.innerWidth - width) / 2 + shift),
      top: 60 + shift,
    },
  };
  const view = Blaze.renderWithData(Popup.template, { ...entry, stack: [entry] }, host);
  host.addEventListener('pointerdown', raise, true);
  host.addEventListener('focusin', raise);
  host.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    event.stopPropagation();
    close();
  });
  raise();
  const watcher = Tracker.autorun(() => {
    if (Meteor.userId() !== owner || !favoriteUrlsEnabled()) Tracker.afterFlush(close);
  });
  Tracker.afterFlush(() => host.querySelector('.favorite-external')?.focus());
}

function openFavoriteUrl(event) {
  event.preventDefault();
  if (!favoriteUrlsEnabled()) return;
  const site = favoriteUrl(this.title, this.url);
  if (!site) return;
  showWebsitePreview(site);
}

Template.favoriteWebsitePopup.helpers({
  favoriteUrlsEnabled,
  previewSandbox() {
    // External applications such as WeKan read document.cookie at startup.
    // Never combine scripts and origin access on our own origin.
    return new URL(this.embedUrl || this.url).origin === window.location.origin
      ? 'allow-scripts'
      : 'allow-scripts allow-same-origin allow-forms';
  },
});

Template.favoriteBookmarkTools.onCreated(function () {
  this.bookmarkBusy = new ReactiveVar(false);
  this.removing = new ReactiveVar(null);
});

Template.favoriteBookmarkTools.helpers({
  folderToRemove() { return Template.instance().removing.get()?.name; },
  bookmarkBusy() { return Template.instance().bookmarkBusy.get(); },
});

registerBookmarkWindow(Template.bookmarkViewport, (offset, limit, tpl) => {
  if (!favoriteUrlsEnabled()) throw new Error('Disabled');
  return Meteor.callAsync('bookmarkWindow', offset, limit, [...tpl.expanded], tpl.term);
});
Template.bookmarkViewport.helpers({
  indent() { return Math.min(this.ancestors.length * 16, 144); },
});

Template.bookmarkViewport.events({
  'click .js-toggle-bookmark-folder'(event, tpl) {
    event.preventDefault();
    if (!tpl.expanded.delete(this.id)) {
      if (tpl.expanded.size >= 64) tpl.expanded.delete(tpl.expanded.values().next().value);
      tpl.expanded.add(this.id);
    }
    tpl.refresh();
  },
});

Template.favoriteUrlForm.events({
  async 'submit .js-add-favorite-url'(event) {
    event.preventDefault();
    if (!favoriteUrlsEnabled()) return;
    const form = event.currentTarget;
    const { favoriteName, address } = form.elements;
    const entry = favoriteUrl(favoriteName.value, address.value);
    if (!entry) {
      const field = favoriteName.value.trim() ? address : favoriteName;
      field.setCustomValidity(field === address ? 'https://kanban.example.org' : TAPi18n.__('name'));
      field.reportValidity();
      field.setCustomValidity('');
      return;
    }
    try {
      await Meteor.callAsync('addFavoriteUrl', entry.title, entry.url);
      form.reset();
    } catch (error) {
      window.alert(TAPi18n.__('error') + ' — ' + entry.url);
    }
  },
});

Template.favoriteMenuLinks.events({
  'click .js-open-favorite-url': openFavoriteUrl,
});

Template.favoriteBookmarkTools.events({
  'click .js-remove-folder'(event, tpl) {
    tpl.removing.set({ id: this.id, name: this.name });
    tpl.find('.bookmark-delete-dialog').showModal();
  },
  'click .js-cancel-folder-removal'(event, tpl) {
    tpl.find('.bookmark-delete-dialog').close();
    tpl.removing.set(null);
  },
  'click .js-promote-bookmarks, click .js-delete-bookmark-tree'(event, tpl) {
    const folder = tpl.removing.get();
    if (!folder) return;
    tpl.find('.bookmark-delete-dialog').close();
    tpl.removing.set(null);
    const action = event.currentTarget.classList.contains('js-delete-bookmark-tree') ? 'removeTree' : 'remove';
    updateFolder(action, folder.id, '');
  },
  'click .js-add-bookmark-folder'(event) {
    const row = event.currentTarget.closest('.js-favorite-link');
    const name = window.prompt(TAPi18n.__('webdav-folder'))?.trim();
    if (name) {
      const toggle = row?.querySelector('[aria-expanded="false"]');
      if (toggle) toggle.click();
      updateFolder('add', row?.dataset.id || '', name);
    }
  },
  async 'click .js-delete-all-bookmarks'(event, tpl) {
    if (!favoriteUrlsEnabled() || tpl.bookmarkBusy.get()) return;
    const scope = ['starred-pages', 'favorite-custom-url', 'webdav-folder'].map(key => TAPi18n.__(key));
    if (!window.confirm(TAPi18n.__('delete-all') + '?\n\n' + scope.join(' · '))) return;
    tpl.bookmarkBusy.set(true);
    try {
      await Meteor.callAsync('deleteAllBookmarks');
      if (!tpl.view.isDestroyed) tpl.find('.js-bookmark-status').textContent = '';
    } catch (error) {
      window.alert(TAPi18n.__('error'));
    } finally {
      tpl.bookmarkBusy.set(false);
    }
  },
  'click .js-import-bookmarks'(event, tpl) {
    if (!favoriteUrlsEnabled()) return;
    tpl.find('.js-bookmark-file').click();
  },
  async 'change .js-bookmark-file'(event, tpl) {
    const file = event.currentTarget.files[0];
    if (!file || !favoriteUrlsEnabled() || tpl.bookmarkBusy.get()) return;
    tpl.bookmarkBusy.set(true);
    event.currentTarget.value = '';
    const status = tpl.find('.js-bookmark-status');
    status.textContent = '';
    try {
      const { readBookmarks } = await import('../../models/lib/bookmarkHtml.js');
      let saved = 0, destination = null;
      const { imported, total, skipped } = await readBookmarks(file, window.location.origin, async entries => {
        if (!favoriteUrlsEnabled() || tpl.view.isDestroyed) throw new Error('Import stopped');
        const result = await Meteor.callAsync('importBookmarks', entries, destination);
        if (destination === null) {
          const viewport = tpl.find('.js-bookmark-viewport');
          if (viewport) viewport.scrollTop = 0;
        }
        destination = result.root;
        saved += result.imported;
        status.textContent = saved + ' ' + TAPi18n.__('import-many-imported');
        return result;
      });
      status.textContent = imported + ' ' + TAPi18n.__('import-many-imported') +
        ' · ' + TAPi18n.__('sync-report-skipped') + ' ' + (total - imported);
      if (total > imported) {
        const denied = TAPi18n.__('list-permission-deny');
        const labels = {
          duplicates: TAPi18n.__('blockly-DUPLICATE_BLOCK') + ' URL',
          invalid: 'URL — ' + TAPi18n.__('error'),
          depth: TAPi18n.__('webdav-folder') + ' > 24',
          credentials: 'URL (' + TAPi18n.__('username') + ' / ' + TAPi18n.__('password') + ') — ' + denied,
          long: 'URL > 2048',
          protocol: TAPi18n.__('protocol') + ' — ' + denied,
        };
        const reasons = Object.entries(skipped).filter(([, count]) => count)
          .map(([reason, count]) => (labels[reason] || reason + ' — ' + denied) + ' (' + count + ')');
        status.textContent += ' · ' + reasons.join(' · ');
      }
    } catch (error) {
      status.textContent = TAPi18n.__('error') + ' — ' + file.name;
    } finally {
      tpl.bookmarkBusy.set(false);
    }
  },
  async 'click .js-export-bookmarks'(event, tpl) {
    if (!favoriteUrlsEnabled()) return;
    const status = tpl.find('.js-bookmark-status');
    status.textContent = '';
    try {
      const ticket = await Meteor.callAsync('exportBookmarks');
      if (!favoriteUrlsEnabled()) return;
      const download = document.createElement('a');
      download.href = Meteor.absoluteUrl('bookmarks/download/' + encodeURIComponent(ticket));
      download.rel = 'noreferrer';
      download.download = 'bookmarks.html';
      download.click();
    } catch (error) {
      status.textContent = TAPi18n.__('error');
    }
  },

  'click .js-open-favorite-url': openFavoriteUrl,
});

Template.favoriteLinkRow.onCreated(function () {
  this.editing = new ReactiveVar(false);
  this.autorun(() => {
    if (!Template.currentData()?.selected) this.editing.set(false);
  });
});

Template.favoriteLinkRow.helpers({
  parentIds() { return this.ancestors.join(' '); },
  displayName() { return this.name || this.title; },
  editing() { return Template.instance().editing.get(); },
});

Template.favoriteLinkRow.events({
  'click .js-edit-favorite'(event, tpl) {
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
  if (!row || !tpl.dragged || row.dataset.id === tpl.dragged.id ||
      (row.dataset.ancestors || '').split(' ').includes(tpl.dragged.id)) return;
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
  if (!event.currentTarget.classList.contains('is-selected') ||
      !event.target.closest('.favorite-link-handle')) return false;
  tpl.dragged = { id: event.currentTarget.dataset.id };
  return Boolean(tpl.dragged);
}

Template.favoriteBookmarkTools.events({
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
    const touch = event.originalEvent.touches[0];
    tpl.touchStart = { x: touch.clientX, y: touch.clientY };
  },
  'touchmove .js-favorite-link'(event, tpl) {
    if (!tpl.dragged || !tpl.touchStart) return;
    const { clientX: x, clientY: y } = event.originalEvent.touches[0];
    if (Math.hypot(x - tpl.touchStart.x, y - tpl.touchStart.y) < 8) return;
    event.preventDefault();
    markDrop(tpl, document.elementFromPoint(x, y)?.closest('.js-favorite-link'), y);
  },
  'touchend .js-favorite-link, touchcancel .js-favorite-link'(event, tpl) {
    endDrag(tpl, event.type === 'touchend');
    tpl.touchStart = null;
  },
});
