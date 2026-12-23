// The `request` the API importers' clients (models/lib/apiImport/<key>.js)
// are given on the server: one JSON request through the SSRF guard - the
// address checked and pinned, no redirects, bounded in time and size - so a
// self-hosted address (Planka) cannot point the server at its own network.
// Resolves to the parsed body; a non-2xx answer rejects with `.status` and a
// message that names only the origin and the status, never the answer.
import { fetchSafe } from '/server/lib/ssrfGuard';

const TIMEOUT_MS = 30000;
const MAX_RESPONSE_BYTES = 32 * 1024 * 1024;

// A self-hosted service on the server's own network (a Planka at
// 192.168.1.20) is refused by the guard; only the server's administrator may
// allow its host, as LIST_SYNC_ALLOWED_PRIVATE_HOSTS does for List Sync.
export function operatorAllowedImportHost(url, env = process.env) {
  const allowed = String(env.API_IMPORT_ALLOWED_PRIVATE_HOSTS || '').split(',')
    .map(host => host.trim().toLowerCase()).filter(Boolean);
  return allowed.length > 0 && allowed.includes(new URL(url).hostname.toLowerCase());
}

function fetchOperatorHost(url, options, inspectRedirect = false) {
  return fetch(url, { ...options, redirect: inspectRedirect ? 'manual' : 'error' });
}

// Shared by the streaming adapters. Credentials never follow redirects.
export function apiImportStream(url, options, maxStreamBytes, signal) {
  return operatorAllowedImportHost(url)
    ? fetchOperatorHost(url, { ...options, signal })
    : fetchSafe(url, { ...options, signal, stream: true, maxStreamBytes, maxRedirects: 0,
      timeoutMs: 120000, blocksAccount: false });
}

export async function apiImportRequest(url, { method = 'GET', signal, headers = {}, body, emptyStatus, binary = false, pagination = false, jsonPatch = false, inspectBinaryRedirect = false, xmlReport = false, calendarCreate = false, multipartBoundary, allowPrivateHost = operatorAllowedImportHost } = {}) {
  const origin = new URL(url).origin;
  const multipart = multipartBoundary !== undefined;
  if (multipart && (typeof multipartBoundary !== 'string' || !/^[a-zA-Z0-9-]{1,70}$/.test(multipartBoundary) ||
      !Buffer.isBuffer(body) || method !== 'POST')) throw new TypeError('Invalid multipart API request');
  if (xmlReport && (method !== 'REPORT' || !binary || typeof body !== 'string' || multipart)) {
    throw new TypeError('Invalid CalDAV REPORT request');
  }
  if (calendarCreate && (method !== 'PUT' || emptyStatus !== 201 || typeof body !== 'string' ||
      headers['If-None-Match'] !== '*' || binary || multipart || xmlReport)) {
    throw new TypeError('Invalid CalDAV create request');
  }
  const form = body instanceof URLSearchParams;
  const payload = multipart || xmlReport || calendarCreate ? body : form ? body.toString() : body === undefined ? undefined : JSON.stringify(body);
  const contentType = multipart ? `multipart/form-data; boundary=${multipartBoundary}` : form ? 'application/x-www-form-urlencoded'
    : calendarCreate ? 'text/calendar; charset=utf-8' : xmlReport ? 'application/xml; charset=utf-8' : jsonPatch ? 'application/json-patch+json' : 'application/json';
  let response;
  const privateHost = allowPrivateHost(url);
  const inspectRedirect = binary && inspectBinaryRedirect && method === 'GET' && privateHost;
  try {
    if (privateHost) {
      response = await fetchOperatorHost(url, { method, signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]) : AbortSignal.timeout(TIMEOUT_MS),
        headers: { Accept: binary ? '*/*' : 'application/json', ...headers, ...(payload === undefined ? {} : { 'Content-Type': contentType }) },
        ...(payload === undefined ? {} : { body: payload }) }, inspectRedirect);
      const length = Number(response.headers.get('content-length'));
      if (Number.isFinite(length) && length > MAX_RESPONSE_BYTES) throw new Error('too large');
    } else response = await fetchSafe(url, {
      // A self-hosted import can resolve privately by design. Keep the
      // refusal and audit event without disabling the importer (#7061).
      blocksAccount: false,
      ...(signal ? { signal } : {}),
      method,
      headers: { Accept: binary ? '*/*' : 'application/json', ...headers,
        ...(payload === undefined ? {} : { 'Content-Type': contentType, 'Content-Length': String(Buffer.byteLength(payload)) }) },
      ...(payload === undefined ? {} : { body: payload }),
      timeoutMs: TIMEOUT_MS, totalTimeoutMs: TIMEOUT_MS, maxRedirects: 0, maxResponseBytes: MAX_RESPONSE_BYTES,
    });
  } catch (error) {
    const failed = new Error(/^SSRF_GUARD: Blocked IP/.test(error?.message)
      ? `${origin} is blocked. Ask the administrator to check API_IMPORT_ALLOWED_PRIVATE_HOSTS for this trusted service.`
      : /^SSRF_GUARD:/.test(error && error.message) ? `${origin} is not an address WeKan may reach` : `${origin} could not be reached`);
    if (/timed out|exceeded total deadline/i.test(error?.message) || error?.name === 'TimeoutError' ||
        ['ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', 'EAI_AGAIN', 'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_SOCKET'].includes(error?.code || error?.cause?.code)) {
      failed.transient = true;
    }
    failed.status = 0;
    throw failed;
  }
  if (inspectRedirect && [301, 302, 303, 307, 308].includes(response.status)) {
    await response.body?.cancel();
    return { location: response.headers.get('location') };
  }
  if (!response.ok) {
    const error = new Error(`${origin} answered HTTP ${response.status}`);
    error.status = response.status;
    if ([429, 409, 503].includes(response.status)) {
      const after = response.headers?.get?.('retry-after')?.trim();
      if (after) {
        const ms = /^\d+$/.test(after) ? Number(after) * 1000 : Date.parse(after) - Date.now();
        if (Number.isFinite(ms)) error.retryAfterMs = Math.max(0, ms);
      }
    }
    throw error;
  }
  if (xmlReport && response.status !== 207) throw new Error(`${origin} did not return a CalDAV multi-status report`);
  if (binary) {
    const chunks = [];
    let length = 0;
    for await (const chunk of response.body || []) {
      length += chunk.byteLength;
      if (length > MAX_RESPONSE_BYTES) throw new Error('API download is too large');
      chunks.push(chunk);
    }
    const type = (response.headers.get('content-type') || '').split(';')[0].trim();
    return { buffer: Buffer.concat(chunks, length), type: type || null };
  }
  if (emptyStatus !== undefined) {
    if (response.status === emptyStatus) return null;
    throw new Error(`${origin} returned an unexpected success status`);
  }
  if (response.status === 204) return null;
  // A text answer asked for by its Accept header (a OneNote page's HTML,
  // models/lib/apiImport/onenote.js) is the text itself.
  const accept = String(headers.Accept || headers.accept || '');
  if (/^text\//i.test(accept)) {
    try { return await response.text(); } catch (error) { throw new Error(`${origin} did not answer with text`); }
  }
  try {
    const data = await response.json();
    if (!pagination) return data;
    if (pagination === 'link') return { data, link: response.headers.get('link') };
    const numberHeader = name => {
      const value = response.headers.get(name);
      return value !== null && /^\d+$/.test(value) ? Number(value) : undefined;
    };
    return { data, totalPages: numberHeader('x-pagination-total-pages'),
      resultCount: numberHeader('x-pagination-result-count') };
  } catch (error) {
    if (error?.name === 'TimeoutError' || error?.cause?.code === 'UND_ERR_SOCKET') {
      throw Object.assign(new Error('API response interrupted'), { transient: true });
    }
    throw new Error(`${origin} did not answer with JSON`);
  }
}

export default apiImportRequest;
