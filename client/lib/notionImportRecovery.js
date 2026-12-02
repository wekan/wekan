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

async function checkpointDatabase(action, id, value) {
  const database = await new Promise((resolve, reject) => {
    const request = indexedDB.open('wekanNotionImport', 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('checkpoints').createIndex('expiresAt', 'expiresAt');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction('checkpoints', action === 'get' ? 'readonly' : 'readwrite');
      const store = transaction.objectStore('checkpoints');
      if (action === 'put') {
        const expired = store.index('expiresAt').openCursor(IDBKeyRange.upperBound(Date.now()));
        expired.onsuccess = () => {
          const cursor = expired.result;
          if (!cursor) return;
          cursor.delete();
          cursor.continue();
        };
      }
      const request = action === 'put' ? store.put(value, id) : store[action](id);
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}

export async function restoreNotionImportProgress(key, token) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(SLOT));
    if (saved?.key !== key || saved.expiresAt <= Date.now()) return null;
    const ciphertext = saved.id ? (await checkpointDatabase('get', saved.id))?.contents : Uint8Array.fromBase64(saved.contents);
    if (!ciphertext) return null;
    const plaintext = await crypto.subtle.decrypt({
      name: 'AES-GCM',
      iv: Uint8Array.fromBase64(saved.iv),
      additionalData: encoder.encode(key),
    }, await encryptionKey(token), ciphertext);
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
    const previous = JSON.parse(sessionStorage.getItem(SLOT));
    if (!progress) {
      if (previous?.key === key) {
        sessionStorage.removeItem(SLOT);
        if (previous.id) await checkpointDatabase('delete', previous.id);
      }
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
    const meta = { key, expiresAt: Date.now() + lifetime, iv: iv.toBase64() };
    try {
      sessionStorage.setItem(SLOT, JSON.stringify({ ...meta, contents: new Uint8Array(contents).toBase64() }));
    } catch {
      const id = crypto.randomUUID();
      await checkpointDatabase('put', id, { contents, expiresAt: meta.expiresAt });
      try {
        sessionStorage.setItem(SLOT, JSON.stringify({ ...meta, id }));
      } catch (error) {
        await checkpointDatabase('delete', id);
        throw error;
      }
    }
    if (previous?.id) await checkpointDatabase('delete', previous.id);
  } catch {
    // The in-memory checkpoint remains usable if the browser cannot store it.
  }
}
