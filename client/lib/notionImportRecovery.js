const SLOT = 'wekan.notionImportProgress';
const encoder = new TextEncoder();
const lifetime = 60 * 60 * 1000;

async function encryptionKey(token) {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(token));
  return crypto.subtle.importKey('raw', digest, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

export async function restoreNotionImportProgress(key, token) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(SLOT));
    if (saved?.key !== key || saved.expiresAt <= Date.now()) return null;
    const plaintext = await crypto.subtle.decrypt({
      name: 'AES-GCM',
      iv: Uint8Array.fromBase64(saved.iv),
      additionalData: encoder.encode(key),
    }, await encryptionKey(token), Uint8Array.fromBase64(saved.contents));
    return JSON.parse(new TextDecoder().decode(plaintext));
  } catch {
    return null;
  }
}

export async function saveNotionImportProgress(key, token, progress) {
  try {
    if (!progress) {
      if (JSON.parse(sessionStorage.getItem(SLOT))?.key === key) sessionStorage.removeItem(SLOT);
      return;
    }
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const contents = await crypto.subtle.encrypt({
      name: 'AES-GCM', iv, additionalData: encoder.encode(key),
    }, await encryptionKey(token), encoder.encode(JSON.stringify(progress)));
    sessionStorage.setItem(SLOT, JSON.stringify({
      key, expiresAt: Date.now() + lifetime, iv: iv.toBase64(), contents: new Uint8Array(contents).toBase64(),
    }));
  } catch {
    // The in-memory checkpoint remains usable if the browser cannot store it.
  }
}
