import { ReactiveCache } from '/imports/reactiveCache';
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
  Popup.open('favoriteWebsite', { titleKey: 'favorite-custom-url', dataContext: this })(event);
}
