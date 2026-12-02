const SLOT = 'wekan.notionImportProgress';
const encoder = new TextEncoder();
const lifetime = 60 * 60 * 1000;

async function encryptionKey(token) {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(token));
  return crypto.subtle.importKey('raw', digest, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

async function streamBytes(bytes, transform) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(transform)).arrayBuffer());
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
    const bytes = new Uint8Array(plaintext);
    const decoded = bytes[0] === 0x1f && bytes[1] === 0x8b
      ? await streamBytes(bytes, new DecompressionStream('gzip')) : bytes;
    return JSON.parse(new TextDecoder().decode(decoded));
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
    const bytes = encoder.encode(JSON.stringify(progress));
    const compressed = typeof CompressionStream === 'function' && typeof DecompressionStream === 'function'
      ? await streamBytes(bytes, new CompressionStream('gzip')) : bytes;
    const payload = compressed.length < bytes.length ? compressed : bytes;
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const contents = await crypto.subtle.encrypt({
      name: 'AES-GCM', iv, additionalData: encoder.encode(key),
    }, await encryptionKey(token), payload);
    sessionStorage.setItem(SLOT, JSON.stringify({
      key, expiresAt: Date.now() + lifetime, iv: iv.toBase64(), contents: new Uint8Array(contents).toBase64(),
    }));
  } catch {
    // The in-memory checkpoint remains usable if the browser cannot store it.
  }
}
