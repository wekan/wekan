// External links are separate from starred pages, which are always local paths.
function favoriteUrl(title, address) {
  if (typeof title !== 'string' || typeof address !== 'string') return null;
  title = title.trim();
  address = address.trim();
  if (!title || title.length > 120 || address.length > 2048 ||
      !/^https?:\/\/[^/\\\s]/i.test(address) || /[\s\\]/.test(address)) return null;
  try {
    const url = new URL(address);
    if (url.username || url.password || url.href.length > 2048) return null;
    return { title, url: url.href };
  } catch {
    return null;
  }
}

module.exports = { favoriteUrl };
