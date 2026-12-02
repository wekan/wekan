'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { dailyDigestDelivery, renderEmailBatch, validDigestHeadings } = require('../server/lib/dailyEmailDigest');
const { nextDeliveryAt } = require('../models/lib/notificationDelivery');

test('daily notifications share a time slot and a mention uses the immediate buffer', () => {
  const settings = { schedule: 'daily', dailyTime: '15:30', timezone: 'Europe/Helsinki', parts: ['board', 'card'] };
  const time = new Date('2026-12-02T08:00:00Z');
  const params = { board: 'Work', card: 'Planning' };
  const normal = dailyDigestDelivery(settings, params, false, time, nextDeliveryAt);
  assert.deepEqual(normal, {
    deliverAt: Date.parse('2026-12-02T13:30:00Z'),
    groupKey: 'daily:' + Date.parse('2026-12-02T13:30:00Z'),
    digestHeadings: ['Work', 'Planning'],
  });
  assert.deepEqual(dailyDigestDelivery(settings, params, true, time, nextDeliveryAt), { groupKey: 'mention' });
  assert.equal(dailyDigestDelivery({ schedule: 'immediate' }, params, true, time, nextDeliveryAt), null);
  const hidden = dailyDigestDelivery({ ...settings, parts: [] }, params, false, time, nextDeliveryAt);
  assert.deepEqual(hidden.digestHeadings, ['', '']);
  assert.equal(validDigestHeadings(['a', {}]), false);
});

test('one daily message nests cards under their board and escapes headings', () => {
  const job = (boardId, cardId, board, card, event) =>
    ({ boardId, cardId, digestHeadings: [board, card], html: '<p>' + event + '</p>', text: event });
  const a1 = job('a', '1', 'A & B', '<Planning>', 'first');
  const b1 = job('b', '2', 'Other', 'Review', 'other');
  const a2 = job('a', '3', 'A & B', 'Follow-up', 'second card');
  const a3 = job('a', '1', 'A & B', '<Planning>', 'third');
  const { html, text } = renderEmailBatch([a1, b1, a2, a3]);
  assert.match(html, /<h2>A &amp; B<\/h2>[\s\S]*<h3>&lt;Planning&gt;<\/h3>/);
  assert.equal((html.match(/<h2>A &amp; B<\/h2>/g) || []).length, 1);
  assert.match(text, /first[\s\S]*third[\s\S]*second card[\s\S]*Other[\s\S]*other/);
  assert.deepEqual(renderEmailBatch([{ html: '<p>Legacy</p>' }]), { html: '<p>Legacy</p>' });
});
