const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Readable } = require('node:stream');
const { text } = require('node:stream/consumers');
const { PlankaTransfer, lookup, run } = require('../server/lib/plankaTransfer');
const { streamPlankaFile } = require('../server/lib/plankaAttachment');

function response(data, status = 200, headers = {}) {
  return { status, headers: new Headers(headers), body: Readable.from([Buffer.from(data)]) };
}

async function resume(second) {
  const transfer = new PlankaTransfer(true);
  transfer.wait = async () => false;
  let calls = 0;
  const file = await streamPlankaFile('https://planka.example/file', { size: 6, transfer }, async (_, headers) => {
    if (!calls++) return response('abc', 200, { etag: '"original"' });
    assert.equal(headers.Range, 'bytes=3-');
    assert.equal(headers['If-Range'], '"original"');
    return second;
  });
  return text(file.stream);
}

test('resume appends only the exact suffix, including when a proxy ignores Range', async () => {
  assert.equal(await resume(response('def', 206, { 'content-range': 'bytes 3-5/6' })), 'abcdef');
  assert.equal(await resume(response('abcdef')), 'abcdef');
  await assert.rejects(resume(response('xyzdef')), /changed/);
  await assert.rejects(resume(response('def', 206, { 'content-range': 'bytes 2-4/6' })), /Invalid/);
  await assert.rejects(resume(response('def', 206, { 'content-range': 'bytes 3-5/6', etag: '"new"' })), /Invalid/);
});

test('Planka job ownership, pause, manual retry after exhaustion and cleanup', async () => {
  const id = '12345678901234567';
  await run({ userId: 'owner', unblock() {} }, id, async job => {
    assert.equal(lookup('other', id), null);
    assert.equal(lookup('owner', id), job);
    job.attempt = 3;
    const retry = job.retry({ status: 504 });
    assert.equal(job.control('status').paused, true);
    job.control('retry');
    await retry;
    assert.equal(job.attempt, 0);
    await assert.rejects(job.retry(Object.assign(new Error('Forbidden'), { status: 403 })), /Forbidden/);
  });
  assert.equal(lookup('owner', id), null);
});

test('pause during an active download resumes from bytes already written', async () => {
  const transfer = new PlankaTransfer(true);
  const file = await streamPlankaFile('https://planka.example/file', { size: 6, transfer }, async (_, headers) =>
    headers.Range ? response('def', 206, { 'content-range': 'bytes 3-5/6' }) : response('abc'));
  const output = [];
  for await (const chunk of file.stream) {
    output.push(chunk);
    if (output.length === 1) {
      transfer.control('pause');
      setImmediate(() => transfer.control('resume'));
    }
  }
  assert.equal(Buffer.concat(output).toString(), 'abcdef');
});
