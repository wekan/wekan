'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { feeds, lundukeFeed } = require('../models/lib/lunduke');
const { parseFeed } = require('../server/lib/rssFeed');

test('All and the eleven publisher topics have distinct feed URLs', () => {
  assert.deepEqual(feeds.map(row => row.category), ['all', 'linux-bsd', 'open-source',
    'foundations', 'security', 'ai', 'politics', 'legal', 'big-tech', 'hardware', 'retro', 'op-ed']);
  assert.equal(new Set(feeds.map(row => row.url)).size, feeds.length);
  assert.deepEqual(lundukeFeed({ category: 'all' }), {
    url: 'https://news.lunduke.com/rss.xml', media: false, interval: 0, notify: false,
  });
});

test('Retro uses the publisher feed, preserves sync options and ignores caller URLs', () => {
  const feed = lundukeFeed({ category: 'retro', url: 'https://example.test/', media: true,
    interval: 30, notify: true });
  assert.deepEqual(feed, { url: 'https://news.lunduke.com/rss-retro.xml',
    media: false, interval: 30, notify: true });
  const story = '<item><title>Old computers</title><link>https://news.lunduke.com/story/</link>' +
    '<description>A new release</description><category>Retro</category><category>Hardware</category></item>';
  const { episodes } = parseFeed('<rss><channel><title>News.Lunduke.com — Retro</title>' +
    story + story + '</channel></rss>', feed.url);
  assert.equal(episodes.length, 1);
  assert.equal(episodes[0].title, 'Old computers');
  assert.ok(episodes[0].description.includes('https://news.lunduke.com/story/'));
});

test('An invalid category cannot fall back to all news or supply a URL', () => {
  for (const category of [null, undefined, '', ['retro'], '../retro', 'https://example.test/', 'constructor']) {
    assert.equal(lundukeFeed({ category }), null);
  }
});
