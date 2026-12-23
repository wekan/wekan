const { Readable } = require('node:stream');

// Check chunked responses too. A short download must fail before Meteor-Files
// registers the attachment, otherwise the next import would skip it.
async function* checkedBody(body, size, idle) {
  let total = 0;
  for await (const chunk of body) {
    idle?.refresh();
    total += chunk.length;
    if (size !== undefined && total > size) throw new Error('Oversized Planka file');
    yield chunk;
  }
  if (size !== undefined && total !== size) throw Object.assign(new Error('Incomplete Planka file'), { transient: true });
}

const { createHash } = require('node:crypto');
const { PlankaTransfer } = require('./plankaTransfer');

async function openFile(url, headers, size, signal) {
  const { operatorAllowedImportHost } = require('/server/lib/apiImportRequest');
  const { fetchSafe } = require('/server/lib/ssrfGuard');
  const options = { headers: { ...headers, 'Accept-Encoding': 'identity' } };
  return operatorAllowedImportHost(url)
    ? fetch(url, { ...options, redirect: 'error', signal })
    : fetchSafe(url, { ...options, signal, stream: true, maxRedirects: 0, timeoutMs: 120000,
      maxStreamBytes: size || Number.MAX_SAFE_INTEGER, blocksAccount: false });
}

// Keep one storage stream open across retries. If a reverse proxy ignores
// Range, check the already stored prefix before forwarding the suffix.
async function streamPlankaFile(url, { headers, size, expectedType, transfer, name }, open = openFile) {
  const job = transfer || new PlankaTransfer();
  Object.assign(job, { bytes: 0, size, file: name, attempt: 0 });
  const digest = createHash('sha256');
  let type, validator, response, idle, controller, interrupted;
  function close() {
    clearTimeout(idle);
    job.interrupt = null;
    controller?.abort();
    response?.body?.destroy?.();
    response?.body?.cancel?.().catch(() => {});
    response = null;
  }

  async function connect() {
    for (;;) {
      await job.checkpoint();
      interrupted = false;
      controller = new AbortController();
      job.interrupt = () => { interrupted = true; controller.abort(); response?.body?.destroy?.(); };
      idle = setTimeout(() => controller.abort(), 120000);
      try {
        const request = { ...headers };
        if (job.bytes) {
          request.Range = 'bytes=' + job.bytes + '-';
          if (validator) request['If-Range'] = validator;
        }
        response = await open(url, request, size, controller.signal);
        if (interrupted) throw new Error('Paused');
        const { body, status, headers: fields } = response;
        const partial = status === 206 && job.bytes > 0;
        const mime = fields.get('content-type')?.split(';')[0].trim().toLowerCase();
        const length = fields.get('content-length');
        const etag = fields.get('etag');
        const range = fields.get('content-range')?.match(/^bytes (\d+)-(\d+)\/(\d+)$/);
        const declared = partial ? Number(range?.[3]) : length === null ? size : Number(length);
        if (!body || (status !== 200 && !partial) || (mime === 'text/html' && expectedType !== mime) ||
            (type && mime && type !== mime) || (validator && etag && validator !== etag) ||
            (declared !== undefined && (!Number.isSafeInteger(declared) || declared < 0)) ||
            (size !== undefined && declared !== size) ||
            (partial && (!range || Number(range[1]) !== job.bytes || Number(range[2]) !== declared - 1 ||
              (length !== null && Number(length) !== declared - job.bytes)))) {
          throw Object.assign(new Error('Invalid Planka file response'), { status });
        }
        if (etag?.startsWith('"')) validator = etag;
        type ||= mime;
        job.size = size = declared;
        return;
      } catch (error) {
        close();
        await job.retry(error, interrupted);
      }
    }
  }

  async function* chunks() {
    try {
      for (;;) {
        const prefix = createHash('sha256');
        let skip = response.status === 200 ? job.bytes : 0;
        try {
          const remaining = size === undefined || response.status === 200 ? size : size - job.bytes;
          for await (let chunk of checkedBody(response.body, remaining, idle)) {
            if (interrupted) break;
            if (skip) {
              const count = Math.min(skip, chunk.length);
              prefix.update(chunk.subarray(0, count));
              skip -= count;
              if (!skip && !prefix.digest().equals(digest.copy().digest())) throw new Error('Planka file changed');
              chunk = chunk.subarray(count);
              if (!chunk.length) continue;
            }
            digest.update(chunk);
            job.bytes += chunk.length;
            yield chunk;
          }
          if (job.bytes === size || (!interrupted && !skip && size === undefined)) return;
          throw Object.assign(new Error('Incomplete Planka file'), { transient: true });
        } catch (error) {
          close();
          await job.retry(error, interrupted);
          await connect();
        }
      }
    } finally {
      close();
    }
  }
  await connect();
  const stream = Readable.from(chunks(), { objectMode: false });
  stream.once('close', close);
  return { stream, type, declaredSize: size };
}

async function storePlankaFile(download, options) {
  const { writeImportedAttachment } = require('/server/lib/importAttachmentStream');
  const { stream, declaredSize, type } = download;
  try {
    return await writeImportedAttachment(stream, { ...options, type, declaredSize });
  } finally {
    stream.destroy();
  }
}

module.exports = { checkedBody, streamPlankaFile, storePlankaFile };
