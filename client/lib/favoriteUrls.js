import { ReactiveVar } from 'meteor/reactive-var';
import { ReactiveCache } from '/imports/reactiveCache';

export function favoriteUrlsEnabled() {
  return ReactiveCache.getCurrentSetting()?.favoritesCustomUrlEnabled === true;
}

export function favoriteUrlCount() {
  if (!favoriteUrlsEnabled()) return 0;
  const profile = ReactiveCache.getCurrentUser()?.profile;
  return profile?.bookmarkLibrary?.sites ?? profile?.favoriteUrls?.length ?? 0;
}

export function hasFavoriteLinks(user) {
  return (user.profile?.bookmarkLibrary?.pages ?? user.starredPages().length) > 0 || (favoriteUrlsEnabled() &&
    Boolean(user.profile?.bookmarkLibrary?.count || user.profile?.favoriteTree?.length || user.profile?.favoriteUrls?.length));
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
