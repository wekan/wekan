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
  if (size !== undefined && total !== size) throw new Error('Incomplete Planka file');
}

async function streamPlankaFile(url, { headers, size, expectedType }) {
  const { operatorAllowedImportHost } = require('/server/lib/apiImportRequest');
  const { fetchSafe } = require('/server/lib/ssrfGuard');
  const options = { headers: { ...headers, 'Accept-Encoding': 'identity' } };
  const controller = new AbortController();
  const idle = operatorAllowedImportHost(url) ? setTimeout(() => controller.abort(), 120000) : null;
  let response;
  try {
    response = idle
      ? await fetch(url, { ...options, redirect: 'error', signal: controller.signal })
      : await fetchSafe(url, { ...options, stream: true, maxRedirects: 0, timeoutMs: 120000,
        maxStreamBytes: size || Number.MAX_SAFE_INTEGER, blocksAccount: false });
  } catch (error) {
    clearTimeout(idle);
    throw error;
  }
  const { body, status } = response;
  const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  const length = response.headers.get('content-length');
  const declared = length === null ? size : Number(length);
  if (!body || status !== 200 || (type === 'text/html' && expectedType !== type) ||
      (declared !== undefined && (!Number.isSafeInteger(declared) || declared < 0)) ||
      (size !== undefined && declared !== size)) {
    clearTimeout(idle);
    body?.destroy?.();
    await body?.cancel?.().catch(() => {});
    throw Object.assign(new Error('Invalid Planka file response'), { status });
  }
  const stream = Readable.from(checkedBody(body, declared, idle), { objectMode: false });
  stream.once('close', () => {
    clearTimeout(idle);
    controller.abort();
    body.destroy?.();
    body.cancel?.().catch(() => {});
  });
  return { stream, type, declaredSize: declared };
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
