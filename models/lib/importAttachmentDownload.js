import { MAX_PORTABLE_ATTACHMENT_BYTES, portableAttachmentType } from './portableAttachments.js';
/**
 * models/lib/importAttachmentDownload.js — downloading an attachment that an
 * IMPORTED BOARD FILE named, safely.
 *
 * An imported board (a Trello export, a WeKan export) can give an attachment a
 * `url` instead of inline bytes, and whoever wrote that file chose the URL. The
 * response is stored as an attachment and can be read back through WeKan, so an
 * unguarded download here is a non-blind SSRF — the issue fixed as
 * CVE-2026-30844, and again as LiveBleed for the live Trello import.
 *
 * Validating the URL is not enough on its own. The importers called
 * `Attachments.loadAsync(url)`, and Meteor-Files downloads with the platform
 * `fetch()`, which FOLLOWS REDIRECTS: a public URL that passes validation can
 * answer `302 Location: http://127.0.0.1:.../secret` and the loopback body is
 * what gets stored. That is FollowBleed (GHSA-j9p2-jm73-p549), reported against
 * the live import; the offline importers reached the same end through
 * Meteor-Files.
 *
 * So the download happens here instead, through fetchSafe: the URL is validated
 * at input time, then EVERY hop — the original and each redirect — is validated
 * and DNS-pinned before a packet is sent to it. The bytes come back to the
 * caller, which stores them with the same writeAsync() it already uses for an
 * attachment that arrived inline.
 */

import { validateAttachmentUrl } from './attachmentUrlValidation';

// Trello and S3 style download URLs legitimately redirect once or twice (to a
// signed URL, to a CDN). Each hop is validated, so following a few is safe;
// the limit only stops a redirect loop.
const MAX_IMPORT_REDIRECTS = 5;

/**
 * Fetch an attachment URL named by an imported board.
 *
 * @param {string} url
 * @param {{headers?: Object, maxRedirects?: number}} [options]  the service's
 *   sign-in and redirect limit (models/lib/importAttachmentAuth.js)
 * @returns {Promise<{blocked: true, reason: string} | {buffer: Buffer, type: string|null}>}
 *   `blocked` when the URL — or a redirect it answered with — is not allowed to
 *   be contacted; the caller skips that one attachment. Throws on an ordinary
 *   download failure (HTTP error, network), which callers already treat as
 *   "skip this attachment".
 */
export async function fetchImportedAttachment(url, { headers, maxRedirects = MAX_IMPORT_REDIRECTS, maxResponseBytes, stripRedirectCredentials = false } = {}) {
  const validation = await validateAttachmentUrl(url);
  if (!validation.valid) {
    return { blocked: true, reason: validation.reason };
  }

  // Server-only, and required lazily so that importing this module from the
  // isomorphic models/ tree does not pull the guard into the client bundle.
  const { fetchSafe } = require('/server/lib/ssrfGuard');

  let res;
  try {
    res = await fetchSafe(url, { maxRedirects, ...(maxResponseBytes === undefined ? {} : { maxResponseBytes }),
      ...(headers ? { headers } : {}),
      ...(stripRedirectCredentials ? { stripRedirectCredentials: true } : {}) });
  } catch (error) {
    const message = (error && error.message) || 'download failed';
    if (/^SSRF_GUARD:/.test(message)) {
      return { blocked: true, reason: message };
    }
    throw error;
  }

  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }

  const type =
    ((res.headers && res.headers.get('content-type')) || '').split(';')[0].trim() || null;
  return { buffer: Buffer.from(await res.arrayBuffer()), type };
}

/**
 * Download one attachment of a Jira, Deck, OpenProject, Asana or GitLab
 * import, with the import's sign-in where the service needs it
 * (models/lib/importAttachmentAuth.js decides what is asked of whom).
 *
 * @returns {Promise<{buffer: Buffer, type: string|null} | {stream: NodeJS.ReadableStream, type?: string, declaredSize?: number} | {lost: string}>}
 */
export async function downloadImportAttachment(source, attachment, auth, { allowPrivateHost, transfer } = {}) {
  if (source === 'planka') {
    const { downloadPlankaFile } = require('/models/lib/apiImport/planka');
    const { streamPlankaFile } = require('/server/lib/plankaAttachment');
    return downloadPlankaFile(auth, attachment, streamPlankaFile);
  }
  // Embedded in the export as base64: nothing to fetch.
  if (attachment && typeof attachment.file === 'string' && attachment.file) {
    if (source === 'jira' || source === 'openproject' || source === 'kanboard') {
      if (attachment.file.length > Math.ceil(MAX_PORTABLE_ATTACHMENT_BYTES / 3) * 4) {
        return { lost: 'embedded attachment exceeds the export size limit' };
      }
      const buffer = Buffer.from(attachment.file, 'base64');
      if (!buffer.length || buffer.length > MAX_PORTABLE_ATTACHMENT_BYTES || buffer.toString('base64') !== attachment.file) {
        return { lost: 'invalid embedded attachment bytes' };
      }
      return { buffer, type: portableAttachmentType(attachment.type) || null };
    }
    if (source === 'taiga') {
      const { importAttachmentLimit } = require('/server/lib/importAttachmentStream');
      const limit = await importAttachmentLimit();
      const padding = attachment.file.endsWith('==') ? 2 : Number(attachment.file.endsWith('='));
      if (limit && attachment.file.length / 4 * 3 - padding > limit) {
        return { lost: 'larger than the attachment upload limit' };
      }
    }
    const buffer = Buffer.from(attachment.file, 'base64');
    return buffer.length ? { buffer, type: null } : { lost: 'empty file in the export' };
  }
  const { attachmentRequest } = require('./importAttachmentAuth');
  const openProjectContentPath = source === 'openproject' &&
    /^\/api\/v3\/attachments\/[1-9]\d{0,15}\/content$/.test(attachment?.path || '');
  const request = attachmentRequest(source, attachment, auth);
  if (request.lost) return { lost: request.lost };
  if ((source === 'deck' && attachment.deck) || source === 'vikunjaapi') {
    const { streamPlankaFile } = require('/server/lib/plankaAttachment');
    return streamPlankaFile(request.url, { transfer, headers: request.headers, name: attachment.name, size: attachment.size });
  }
  if (source === 'redmineapi' && attachment.redmineId) {
    // Only the canonical download endpoint may use the operator's private
    // host exception. Never follow a redirect with the Redmine API key.
    const { attachmentSignIn } = require('./importAttachmentAuth');
    const base = attachmentSignIn(source, auth).base;
    const prefix = base + '/attachments/download/' + attachment.redmineId + '/';
    if (!/^[1-9]\d{0,15}$/.test(attachment.redmineId) || !request.url.startsWith(prefix) ||
        !/^[^/?#\\]+$/.test(request.url.slice(prefix.length)) || new URL(request.url).href !== request.url) {
      return { lost: 'invalid Redmine download address' };
    }
    const { streamPlankaFile } = require('/server/lib/plankaAttachment');
    return streamPlankaFile(request.url, { transfer, headers: request.headers, name: attachment.name, size: attachment.size });
  }
  if (request.then === 'basecamp') {
    try {
      const file = await fetchImportedAttachment(request.url, { headers: request.headers, stripRedirectCredentials: true });
      return !file.blocked && file.buffer?.length && file.buffer.length === attachment.size
        ? file : { lost: 'not downloaded: Basecamp file failed validation' };
    } catch {
      return { lost: 'not downloaded: Basecamp attachment request failed' };
    }
  }
  if (request.then === 'fizzy') {
    try {
      const { apiImportRequest, operatorAllowedImportHost } = require('/server/lib/apiImportRequest');
      let file;
      if (operatorAllowedImportHost(request.url)) {
        file = await apiImportRequest(request.url, {
          binary: true, headers: request.headers, inspectBinaryRedirect: true,
        });
        if (Object.hasOwn(file || {}, 'location')) {
          const { fizzyDiskRedirect } = require('./fizzyAttachmentPath');
          if (!file.location) return { lost: 'not downloaded: missing Fizzy download address' };
          const target = new URL(file.location, request.url);
          if (target.origin === new URL(request.url).origin) {
            const disk = fizzyDiskRedirect(file.location, auth.url);
            if (!disk) return { lost: 'not downloaded: invalid Fizzy disk redirect' };
            file = await apiImportRequest(disk, { binary: true });
          } else {
            file = await fetchImportedAttachment(target.href);
          }
        }
      } else {
        file = await fetchImportedAttachment(request.url, {
          headers: request.headers, stripRedirectCredentials: true,
        });
      }
      if (!file?.buffer?.length || file.type === 'text/html') return { lost: 'not downloaded: invalid Fizzy file response' };
      return file;
    } catch {
      return { lost: 'not downloaded: Fizzy attachment request failed' };
    }
  }
  if (request.then === 'taiga') {
    try {
      const { apiImportRequest, operatorAllowedImportHost } = require('/server/lib/apiImportRequest');
      const record = await apiImportRequest(request.url, { headers: request.headers });
      if (String(record?.id) !== request.url.split('/').at(-1) || typeof record.url !== 'string' || !record.url) {
        return { lost: 'not downloaded: invalid Taiga attachment metadata' };
      }
      const media = new URL(record.url, request.url);
      if (!/^https?:$/.test(media.protocol) || media.username || media.password) {
        return { lost: 'not downloaded: invalid Taiga download address' };
      }
      media.hash = '';
      // Signed media URLs carry their own authorization. The API token is
      // used for the metadata endpoint only and the URL is never stored.
      if (media.origin === new URL(request.url).origin && operatorAllowedImportHost(media.href)) {
        return await apiImportRequest(media.href, { binary: true });
      }
      const file = await fetchImportedAttachment(media.href);
      return file.blocked ? { lost: 'not downloaded: Taiga download address is not allowed' } : file;
    } catch (error) {
      return { lost: 'not downloaded: Taiga attachment request failed' };
    }
  }
  let answer;
  try {
    if (openProjectContentPath) {
      const { apiImportRequest, operatorAllowedImportHost } = require('/server/lib/apiImportRequest');
      const isPrivateHostAllowed = allowPrivateHost || operatorAllowedImportHost;
      if (isPrivateHostAllowed(request.url)) {
        const file = await apiImportRequest(request.url, {
          binary: true, headers: request.headers, inspectBinaryRedirect: true, allowPrivateHost: isPrivateHostAllowed,
        });
        if (!Object.hasOwn(file, 'location')) return file;
        if (!file.location) return { lost: 'not downloaded: missing OpenProject download address' };
        const target = new URL(file.location, request.url);
        const redirected = await fetchImportedAttachment(target.href);
        return redirected.blocked ? { lost: 'not downloaded: OpenProject redirect is not allowed' } : redirected;
      }
    }
    answer = await fetchImportedAttachment(request.url, { headers: request.headers, maxRedirects: request.maxRedirects });
  } catch (error) {
    // The status only: an error never carries the address or the sign-in.
    return { lost: `download failed (${(error && error.message) || 'error'})` };
  }
  if (answer.blocked) return { lost: `not downloaded (${answer.reason})` };
  if (request.then !== 'asana') return answer;
  // Asana: the attachment record names a signed, short-lived address.
  let downloadUrl = null;
  try {
    const record = JSON.parse(answer.buffer.toString('utf8'));
    downloadUrl = record && record.data && record.data.download_url;
  } catch (e) {
    downloadUrl = null;
  }
  if (typeof downloadUrl !== 'string' || !downloadUrl) {
    return { lost: 'not downloaded: Asana gives no download address for it (a file hosted elsewhere)' };
  }
  try {
    const file = await fetchImportedAttachment(downloadUrl);
    return file.blocked ? { lost: `not downloaded (${file.reason})` } : file;
  } catch (error) {
    return { lost: `download failed (${(error && error.message) || 'error'})` };
  }
}
