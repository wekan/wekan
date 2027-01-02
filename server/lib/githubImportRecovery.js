// Server-only. The published job contains a random reference, never a secret.
// Snap revisions share SNAP_COMMON. Other deployments can mount the same
// private directory on every worker or use the service account's home.
const { createCipheriv, createDecipheriv, randomBytes, randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

// A grain has no service account home. Its private key belongs under
// WRITABLE_PATH, separate from the attachments and avatars directories.
function defaultKeyDirectory() {
  if (process.env.SANDSTORM === '1') {
    const root = process.env.WRITABLE_PATH;
    if (!root || !path.isAbsolute(root)) {
      throw new Error('Sandstorm import recovery requires an absolute WRITABLE_PATH');
    }
    return path.join(root, '.wekan');
  }
  return process.env.WEKAN_IMPORT_KEY_DIR ||
    path.join(process.env.SNAP_COMMON || os.homedir(), '.wekan');
}

// Resolve the directory only when saving or restoring a remembered token.
// The module is loaded at startup, even on servers that never import GitHub.
async function installationKey(dir, create) {
  if (dir === undefined) dir = defaultKeyDirectory();
  const file = path.join(dir, 'github-import.key');
  if (create) {
    await fs.mkdir(dir, { recursive: true, mode: 0o700 });
    try {
      await fs.writeFile(file, randomBytes(32), { flag: 'wx', mode: 0o600 });
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
  }
  return fs.readFile(file);
}

const expires = () => new Date(Date.now() + 24 * 60 * 60 * 1000);

function recoveryStore(rows, dir) {
  async function prepare(userId, token, remember) {
    const recoveryId = randomUUID();
    if (!token || !remember) return { recoveryId, authMode: token ? 'memory' : 'public' };
    const nonce = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', await installationKey(dir, true), nonce);
    cipher.setAAD(Buffer.from(JSON.stringify([userId, recoveryId])));
    const encrypted = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
    await rows.insertOne({ _id: recoveryId, recoveryId, userId, expiresAt: expires(),
      encryptedToken: Buffer.concat([nonce, cipher.getAuthTag(), encrypted]).toString('base64') });
    return { recoveryId, authMode: 'encrypted' };
  }

  async function restore({ userId, recoveryId, authMode }) {
    if (authMode === 'public') return '';
    // A legacy job may have used a private token. Never downgrade to anonymous.
    if (authMode !== 'encrypted' || !recoveryId) return null;
    const row = await rows.findOne({ _id: recoveryId, userId, expiresAt: { $gt: new Date() } });
    if (!row) return null;
    const data = Buffer.from(row.encryptedToken, 'base64');
    const decipher = createDecipheriv('aes-256-gcm', await installationKey(dir, false), data.subarray(0, 12));
    decipher.setAAD(Buffer.from(JSON.stringify([userId, recoveryId])));
    decipher.setAuthTag(data.subarray(12, 28));
    return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString('utf8');
  }

  // Cache only successful issue/comment pages for the current repository.
  // Never save request headers. Pagination checks still run on cache hits.
  function pages({ recoveryId, userId, currentIndex, authMode }) {
    if (!recoveryId || authMode === 'memory') return undefined;
    return async (url, fetchPage) => {
      const selector = { recoveryId, userId, currentIndex, url };
      const saved = await rows.findOne(selector);
      if (saved) return { body: JSON.parse(saved.pageJson), headers: { get: key => saved.headers[key] ?? null } };
      const page = await fetchPage();
      const json = JSON.stringify(page.body);
      if (Array.isArray(page.body) && Buffer.byteLength(json) < 15 * 1024 * 1024) {
        const headers = {};
        for (const key of ['link', 'x-next-page', 'x-total', 'x-total-count']) headers[key] = page.headers.get(key);
        await rows.updateOne(selector, { $set: { headers, pageJson: json, expiresAt: expires() } }, { upsert: true });
      }
      return page;
    };
  }

  return { prepare, restore, pages,
    renew: recoveryId => rows.updateOne({ _id: recoveryId }, { $set: { expiresAt: expires() } }),
    clear: recoveryId => recoveryId && rows.deleteMany({ recoveryId }),
    clearPages: (recoveryId, currentIndex) => rows.deleteMany({ recoveryId, currentIndex }),
  };
}

module.exports = { recoveryStore };
