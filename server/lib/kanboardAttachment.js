const { Readable } = require('node:stream');

const STREAM_VERSION = 'task-file-v1';
const invalid = () => new Error('Invalid Kanboard file response');

// Stock Kanboard returns a JSON-RPC envelope containing a single base64
// result. Retain only the envelope, a partial quartet and a split escape.
async function* decodeKanboardFile(body, size, binary) {
  let total = 0;
  let prefix = '';
  let suffix = '';
  let pending = '';
  let started = false;
  let ended = false;
  for await (const chunk of body) {
    if (binary) {
      total += chunk.length;
      if (total > size) throw invalid();
      yield chunk;
      continue;
    }
    let text = Buffer.from(chunk).toString('latin1');
    if (!started) {
      text = prefix + text;
      const match = /"result"\s*:\s*"/.exec(text);
      if (!match) {
        if (text.length > 1024) throw invalid();
        prefix = text;
        continue;
      }
      const offset = match.index + match[0].length;
      if (offset > 1024) throw invalid();
      prefix = text.slice(0, offset);
      text = text.slice(offset);
      started = true;
    }
    const end = ended ? 0 : text.indexOf('"');
    if (end !== -1) {
      suffix += text.slice(end);
      if (suffix.length > 1024) throw invalid();
      ended = true;
      text = text.slice(0, end);
    }
    text = (pending + text).replaceAll('\\/', '/');
    // Keep the final quartet for padding validation.
    const count = ended ? text.length : Math.max(0, Math.floor((text.length - 1) / 4) * 4);
    pending = text.slice(count);
    if (!count) continue;
    const encoded = text.slice(0, count);
    const bytes = Buffer.from(encoded, 'base64');
    total += bytes.length;
    if (total > size || bytes.toString('base64') !== encoded ||
        (encoded.includes('=') && (!ended || total !== size))) throw invalid();
    yield bytes;
  }
  if (total !== size) throw Object.assign(invalid(), { transient: binary || !ended });
  if (!binary) {
    if (!ended || pending) throw invalid();
    const envelope = JSON.parse(prefix + suffix);
    if (envelope.jsonrpc !== '2.0' || envelope.id !== 1 || envelope.error || envelope.result !== '') throw invalid();
  }
}

async function* download(credentials, file, job) {
  const { kanboardEndpoint } = require('/models/lib/apiImport/kanboard');
  const { operatorAllowedImportHost } = require('/server/lib/apiImportRequest');
  const { fetchSafe } = require('/server/lib/ssrfGuard');
  const { endpoint, headers } = kanboardEndpoint(credentials);
  const body = JSON.stringify({ jsonrpc: '2.0', method: 'downloadTaskFile', id: 1,
    params: { file_id: file.kanboardFileId } });
  const options = { method: 'POST', body, headers: { ...headers, 'Content-Type': 'application/json',
    'Accept-Encoding': 'identity', 'Content-Length': String(Buffer.byteLength(body)), 'X-Wekan-Stream': STREAM_VERSION } };
  // Allow for JSON escaping every slash. The decoder enforces the exact
  // decoded size even on administrator-approved private hosts.
  const maxStreamBytes = Math.min(Number.MAX_SAFE_INTEGER, 8 * Math.ceil(file.size / 3) + 2048);
  const { kanboardAttempts, kanboardRetryDelay } = require('/models/lib/apiReadBackoff');
  const { createHash } = require('node:crypto');
  const attempts = kanboardAttempts(endpoint, job);
  const digest = createHash('sha256');
  let received = 0;
  let etag;
  if (job) Object.assign(job, { bytes: 0, size: file.size, file: file.name });
  for (;;) {
    await attempts.before();
    const controller = new AbortController();
    const idle = setTimeout(() => controller.abort(), 120000);
    let response, interrupted, failure;
    if (job) job.interrupt = () => {
      interrupted = true;
      controller.abort();
      response?.body?.destroy?.(new Error('interrupted'));
    };
    try {
      if (received && etag) {
        options.headers['X-Wekan-Offset'] = String(received);
        options.headers['X-Wekan-Etag'] = etag;
      }
      response = operatorAllowedImportHost(endpoint)
        ? await fetch(endpoint, { ...options, redirect: 'error', signal: controller.signal })
        : await fetchSafe(endpoint, { ...options, signal: controller.signal, stream: true, maxStreamBytes, maxRedirects: 0,
          timeoutMs: 120000, blocksAccount: false });
      if (response.status !== 200 || !response.body) {
        throw Object.assign(invalid(), { status: response.status, retryAfterMs: kanboardRetryDelay(response.headers) });
      }
      const binary = response.headers.get('x-wekan-stream') === STREAM_VERSION;
      const tag = response.headers.get('x-wekan-etag');
      const offset = Number(response.headers.get('x-wekan-offset') || 0);
      if (offset && (!binary || !etag || etag !== tag || offset !== received)) throw invalid();
      if (!received && binary && /^[a-f0-9]{32}$/.test(tag)) etag = tag;
      // Stock servers resend the prefix. Verify it before appending anything.
      let skip = received - offset;
      const prefix = skip ? createHash('sha256') : null;
      for await (let chunk of decodeKanboardFile(response.body, file.size - offset, binary)) {
        idle.refresh();
        if (interrupted) throw new Error('interrupted');
        if (skip) {
          const n = Math.min(skip, chunk.length);
          prefix.update(chunk.subarray(0, n));
          chunk = chunk.subarray(n);
          skip -= n;
          if (!skip && !prefix.digest().equals(digest.copy().digest())) throw invalid();
          if (!chunk.length) continue;
        }
        digest.update(chunk);
        received += chunk.length;
        if (job) job.bytes = received;
        yield chunk;
      }
      return;
    } catch (error) {
      failure = error;
    } finally {
      clearTimeout(idle);
      if (job) delete job.interrupt;
      response?.body?.destroy?.();
      await response?.body?.cancel?.().catch(() => {});
    }
    if (!interrupted) await attempts.failed(failure);
  }
}

async function writeKanboardFile(credentials, file, options, job) {
  const { writeImportedAttachment } = require('/server/lib/importAttachmentStream');
  if (!credentials || !Number.isSafeInteger(file.kanboardFileId) || file.kanboardFileId <= 0 ||
      !Number.isSafeInteger(file.size) || file.size <= 0 || typeof file.name !== 'string' || !file.name.trim()) {
    return { skipped: 'missing Kanboard credentials or invalid file metadata' };
  }
  const stream = Readable.from(download(credentials, file, job), { objectMode: false });
  try {
    return await writeImportedAttachment(stream, { ...options, fileName: file.name, declaredSize: file.size });
  } finally {
    stream.destroy();
    if (job) Object.assign(job, { bytes: 0, size: 0, file: null });
  }
}

module.exports = { writeKanboardFile, decodeKanboardFile };
