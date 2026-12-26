'use strict';

const WINDOW_MS = 60000;
const MAX_LOADS = 3;

// sessionStorage survives a renderer restart but is private to this tab.
// A Blaze remount or turning to another wall is not a new page load.
function roomReloadBlocked(storage, key, documentId, now, failed = false) {
  let previous;
  try { previous = JSON.parse(storage.getItem(key)); } catch {}
  const recent = Array.isArray(previous?.loads)
    ? previous.loads.filter(at => Number.isFinite(at) && at <= now && now - at < WINDOW_MS)
    : [];
  const blocked = failed || previous?.blockedUntil > now ||
    (previous?.documentId !== documentId && recent.length >= MAX_LOADS);
  if (!blocked && previous?.documentId !== documentId) recent.push(now);
  try {
    storage.setItem(key, JSON.stringify({
      documentId, loads: recent.slice(-MAX_LOADS), blockedUntil: blocked ? now + WINDOW_MS : 0,
    }));
  } catch {}
  return blocked;
}

module.exports = { roomReloadBlocked, MAX_LOADS, WINDOW_MS };
