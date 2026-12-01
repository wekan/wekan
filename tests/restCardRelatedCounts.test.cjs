'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const { liveAttachments } = require('../models/lib/attachmentSoftDelete');

const source = fs.readFileSync(path.join(__dirname, '../server/lib/restCardRelatedCounts.js'), 'utf8');
const readCounts = vm.runInNewContext(
  source.replace(/^import .*$/m, '').replace('export async function', 'async function') +
    '\nrestCardRelatedCounts',
  { require: () => ({ liveAttachments }) },
);

test('related counts batch by card and include only live attachments', async () => {
  const older = new Date('2026-11-29T00:00:00Z');
  const latest = new Date('2026-11-30T00:00:00Z');
  const ids = ['active', 'empty'];
  const counts = await readCounts(ids.map(_id => ({ _id })), {
    getCardComments(selector) {
      assert.deepEqual(Array.from(selector.cardId.$in), ids);
      return [{ cardId: 'active', createdAt: latest }, { cardId: 'active', createdAt: older }];
    },
    getChecklistItems(selector) {
      assert.deepEqual(Array.from(selector.cardId.$in), ids);
      return [{ cardId: 'active', isFinished: true }, { cardId: 'active', isFinished: false }];
    },
    getAttachments(selector) {
      assert.deepEqual(Array.from(selector['meta.cardId'].$in), ids);
      assert.equal(selector.deletedAt, null);
      return [{ meta: { cardId: 'active' } }];
    },
  });
  assert.deepEqual({ ...counts.get('active') }, {
    commentsCount: 2, lastCommentAt: latest, checklistItemsTotal: 2,
    checklistItemsFinished: 1, attachmentsCount: 1,
  });
  assert.deepEqual({ ...counts.get('empty') }, {
    commentsCount: 0, lastCommentAt: null, checklistItemsTotal: 0,
    checklistItemsFinished: 0, attachmentsCount: 0,
  });
});

test('an empty card list issues no child queries', async () => {
  assert.equal((await readCounts([], {})).size, 0);
});
