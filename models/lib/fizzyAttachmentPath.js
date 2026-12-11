'use strict';

function fizzyAttachmentPath(value, accountUrl) {
  if (typeof value !== 'string' || value.length > 4096 || /[\x00-\x20\\]/.test(value)) return undefined;
  try {
    const account = new URL(accountUrl);
    const media = new URL(value, account.origin);
    if (!/^https?:$/.test(account.protocol) || media.origin !== account.origin || media.username || media.password ||
        !/^\/[0-9]+\/?$/.test(account.pathname)) return undefined;
    const prefix = account.pathname.replace(/\/$/, '');
    const path = media.pathname;
    const blob = path.startsWith(prefix + '/') ? path.slice(prefix.length) : path;
    if (!/^\/rails\/active_storage\/blobs\/(?:redirect\/|proxy\/)?[A-Za-z0-9_=-]+\/[^/]+$/.test(blob)) return undefined;
    const name = decodeURIComponent(blob.split('/').at(-1));
    if (!name || name === '.' || name === '..' || /[\x00-\x1f\x7f/\\]/.test(name)) return undefined;
    return { path, name };
  } catch {
    return undefined;
  }
}

module.exports = { fizzyAttachmentPath };
