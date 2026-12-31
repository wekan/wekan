'use strict';

// The live Trello import streams each attachment from Trello into storage as
// the creator reaches it, instead of downloading every file of the board
// first and keeping it as base64 (#6745). Run: node tests/trelloLiveStreaming.test.cjs

const assert = require('node:assert/strict');
const fs = require('node:fs');
const { test } = require('node:test');
const { Readable } = require('node:stream');
const { buffer } = require('node:stream/consumers');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

const guard = read('server/lib/ssrfGuard.js');
// Exercise the response reader without making network requests.
const start = guard.indexOf('function readResponse(');
assert.ok(start >= 0, 'locate the guarded response reader');
const readResponse = Function('require',
  guard.slice(start, guard.indexOf('\n}', start) + 2) + '\nreturn readResponse;')(require);

async function consume(bytes, options = {}) {
  const res = Readable.from([Buffer.alloc(512), Buffer.alloc(bytes - 512)]);
  res.statusCode = 200;
  res.headers = { 'content-type': 'application/octet-stream' };
  const response = await readResponse(res, { stream: true, maxResponseBytes: 1024, ...options });
  assert.equal(response.status, 200);
  assert.equal(response.ok, true);
  assert.equal(response.headers.get('content-type'), 'application/octet-stream');
  assert.ok(response.body instanceof Readable);
  return buffer(response.body);
}

test('streamed attachments enforce the cumulative response limit by default', async () => {
  assert.equal((await consume(1024)).length, 1024);
  await assert.rejects(consume(1025), /outbound response exceeds 1024 bytes/);
});

test('a positive safe integer overrides the stream limit, invalid values leave it in place', async () => {
  assert.equal((await consume(2048, { maxStreamBytes: 2048 })).length, 2048);
  await assert.rejects(consume(2049, { maxStreamBytes: 2048 }), /outbound response exceeds 2048 bytes/);
  await assert.rejects(consume(769, { maxStreamBytes: 768 }), /outbound response exceeds 768 bytes/);
  for (const maxStreamBytes of [0, -1, 2000.5, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    await assert.rejects(consume(1025, { maxStreamBytes }), /outbound response exceeds 1024 bytes/);
  }
});

test('live and JSON Trello imports stream attachments and release retried responses', () => {
  const live = read('server/trelloApiImport.js');
  assert.match(live, /trelloFetch\(url, \{ headers: trelloAuthHeaders\(url, key, token\), stream: true \}, \{ untrusted: true \}\)/);
  assert.match(live, /creator\.attachmentStream = trelloAttachmentStreamer\(creds\.key, creds\.token\);/);
  assert.match(live, /if \(res\.body && typeof res\.body\.destroy === 'function'\) res\.body\.destroy\(\);/, 'a retried stream is let go');
  // Negative: no attachment is downloaded whole and kept as base64 any more.
  assert.doesNotMatch(live, /inlineAttachments|downloadAttachmentBase64|att\.file = base64/);

  const zip = read('server/routes/importTrelloZip.js');
  assert.match(zip, /trelloAttachmentStreamer\(creds\.key, creds\.token\)/, 'the single-board .json import streams them too');
  assert.match(zip, /if \(attachmentStream\) creator\.attachmentStream = attachmentStream;/);
});
