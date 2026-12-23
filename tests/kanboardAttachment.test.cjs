'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { decodeKanboardFile } = require('../server/lib/kanboardAttachment');

async function read(data, size, binary = false, step = 1) {
  const chunks = [];
  function* input() {
    for (let i = 0; i < data.length; i += step) yield data.subarray(i, i + step);
  }
  for await (const chunk of decodeKanboardFile(input(), size, binary)) chunks.push(chunk);
  return Buffer.concat(chunks);
}

test('Kanboard raw and stock JSON-RPC streams handle split escapes, padding and envelopes', async () => {
  for (const size of [15, 16, 17]) {
    const file = Buffer.alloc(size, 255);
    const json = Buffer.from(JSON.stringify({ jsonrpc: '2.0', result: file.toString('base64'), id: 1 }).replaceAll('/', '\\/'));
    for (const step of [1, 2, 3, 5, 11, 64, 128]) {
      assert.deepEqual(await read(json, size, false, step), file);
      assert.deepEqual(await read(file, size, true, step), file);
    }
  }
});

test('Kanboard rejects malformed, mismatched and truncated files before storage completes', async () => {
  for (const text of [
    '{"jsonrpc":"2.0","id":2,"result":"QUJD"}',
    '{"jsonrpc":"2.0","id":1,"result":"QUJD"',
    '{"jsonrpc":"2.0","id":1,"result":"QUJD","error":{}}',
    '{"jsonrpc":"2.0","id":1,"result":"QU!D"}',
    '{"jsonrpc":"2.0","id":1,"result":"QUJDAA=="}',
    'x'.repeat(1025),
  ]) await assert.rejects(read(Buffer.from(text), 3));
  for (const size of [2, 4]) await assert.rejects(read(Buffer.from('ABC'), size, true));
});

test('Kanboard streams use inactivity timeouts while ordinary imports retain their deadline', async () => {
  const { importDeadlineFor } = await import('../models/lib/importDeadline.js');
  const attachments = [{ kanboardFileId: 12, size: 2 ** 34 }];
  for (const doc of [{ tasks: [{ kanboardFiles: attachments }] }, { tasks: [{ attachments }] }, { attachments }]) {
    assert.equal(importDeadlineFor(120000, doc, 'kanboard'), 0);
    assert.ok(importDeadlineFor(120000, doc, 'jira') > 0);
  }
  assert.ok(importDeadlineFor(120000, { tasks: [{ attachments: [{ file: 'QUJD' }] }] }, 'kanboard') > 0);
});
