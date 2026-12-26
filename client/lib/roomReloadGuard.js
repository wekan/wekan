'use strict';

// Mark the attempt before mounting Blaze. A renderer killed during startup
// never runs the success callback. A new document must then offer recovery.
function roomReloadBlocked(storage, key, documentId, retry = false) {
  let previous;
  try { previous = JSON.parse(storage.getItem(key)); } catch {}
  if (!retry && previous?.pending && previous.documentId !== documentId) return true;
  try { storage.setItem(key, JSON.stringify({ pending: true, documentId })); } catch {}
  return false;
}

function finishRoomLoad(storage, key, documentId) {
  try {
    const attempt = JSON.parse(storage.getItem(key));
    if (attempt?.documentId === documentId) storage.removeItem(key);
  } catch {}
}

module.exports = { roomReloadBlocked, finishRoomLoad };
