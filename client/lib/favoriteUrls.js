import { ReactiveVar } from 'meteor/reactive-var';
import { ReactiveCache } from '/imports/reactiveCache';

export function favoriteUrlsEnabled() {
  return ReactiveCache.getCurrentSetting()?.favoritesCustomUrlEnabled === true;
}

export function favoriteUrls() {
  if (!favoriteUrlsEnabled()) return [];
  return ReactiveCache.getCurrentUser()?.profile?.favoriteUrls || [];
}

export function hasFavoriteLinks(user) {
  return user.starredPages().length > 0 || (favoriteUrlsEnabled() &&
    Boolean(user.profile?.favoriteTree?.length || user.profile?.favoriteUrls?.length));
}

const ready = new ReactiveVar(false);
let loading;

// Only an open Favorites menu or Starred page can start the download.
// A setting change takes effect even if the request is still in flight.
export function loadFavoriteTools() {
  this.autorun(() => {
    if (!favoriteUrlsEnabled() || loading) return;
    loading = import('../features/favoriteBookmarks.js')
      .then(() => ready.set(true))
      .catch(error => {
        loading = null;
        console.error('Could not load bookmark tools', error);
      });
  });
}

export function favoriteToolsReady() {
  return favoriteUrlsEnabled() && ready.get();
}
