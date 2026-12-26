import { ReactiveCache } from '/imports/reactiveCache';
import { bookmarkTree } from '/models/lib/bookmarkTree';
import { favoriteUrl } from '/models/lib/favoriteUrls';

export function favoriteUrlsEnabled() {
  return ReactiveCache.getCurrentSetting()?.favoritesCustomUrlEnabled === true;
}

export function favoriteUrls() {
  if (!favoriteUrlsEnabled()) return [];
  const entries = ReactiveCache.getCurrentUser()?.profile?.favoriteUrls || [];
  return entries.map(entry => favoriteUrl(entry.title, entry.url)).filter(Boolean);
}

export function openFavoriteUrl(event) {
  event.preventDefault();
  if (!favoriteUrlsEnabled()) return;
  Popup.open('favoriteWebsite', { titleKey: 'favorite-custom-url', dataContext: this })(event);
}

export function favoriteLinks() {
  const profile = ReactiveCache.getCurrentUser()?.profile;
  if (!profile) return [];
  // Blaze uses _id to keep an editor or an expanded folder with its row.
  function keyed(nodes) {
    for (const node of nodes) {
      node._id = node.id;
      if (node.children) keyed(node.children);
    }
    return nodes;
  }
  return keyed(bookmarkTree(profile, favoriteUrlsEnabled()));
}
