'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const rss = require('../server/lib/rssFeed');
const url = 'https://example.test/podcast/feed';
const item = id => '<item><title>Episode ' + id + '</title><guid>' + id + '</guid>' +
  '<description><![CDATA[<a href="../page">Details</a><script>hidden</script>]]></description>' +
  '<enclosure url="' + id + '.mp3" type="audio/mpeg"/></item>';
const feed = (...ids) => '<rss><channel><title>Show</title>' + ids.map(item).join('') + '</channel></rss>';

test('RSS keeps order, Markdown and media while collapsing duplicate GUIDs', () => {
  const { episodes } = rss.parseFeed(feed(2, 1, 2), url);
  assert.deepEqual(episodes.map(e => e.title), ['Episode 2', 'Episode 1']);
  assert.ok(episodes[0].description.includes('[Details](https://example.test/page)'));
  assert.doesNotMatch(episodes[0].description, /hidden/);
  assert.deepEqual(episodes[0].media, [url.replace('feed', '2.mp3')]);
  assert.throws(() => rss.parseFeed('<!DOCTYPE rss><rss/>', url));
  assert.throws(() => rss.parseFeed('<html/>', url));
  for (const raw of ['file:///tmp/x', 'https://user:password@example.test', 'javascript:foo']) {
    assert.equal(rss.webUrl(raw), '');
  }
});

test('Atom enclosure and RSS export round trip safely', () => {
  const { episodes } = rss.parseFeed('<feed><entry><id>1</id><link rel="enclosure" href="ep.mp4"/></entry></feed>', url);
  const file = { url: episodes[0].media[0], size: 33, type: 'video/mp4' };
  const xml = rss.formatFeed('A & B', url, [{ title: 'X</item>', description: '**Title**', link: url, file }]);
  assert.match(xml, /length="33" type="video\/mp4"/);
  assert.match(xml, /X&lt;\/item&gt;/);
  const parsed = rss.parseFeed(xml, url);
  assert.equal(parsed.title, 'A & B');
  assert.deepEqual(parsed.episodes[0].media, [file.url]);
});

test('resume fills missing media, skips previous cards, and alerts only for new episodes', async () => {
  const source = fs.readFileSync(require.resolve('../server/rssFeeds'), 'utf8')
    .replace(/^import .*;$/gm, '').replace(/^export /gm, '');
  const cards = new Map(), files = [], recipients = [], workspaces = [];
  let xml = feed(2, 1), stopped = false, board, list, crash = true;
  const row = { userId: 'owner', url, targetId: 'board', workspaceName: 'Podcasts', initial: true, interval: 5, media: true, notify: true };
  const db = {
    findOne: query => Object.entries(query).every(([k, v]) => row[k] === v) ? { ...row } : null,
    updateOne: (_, op) => Object.assign(row, op.$set),
  };
  row._id = 'feed';
  const transfers = [];
  const env = {
    require: name => name === './lib/rssFeed' ? rss : {
      recordTransfer(...args) { transfers.push(args); },
      safeRoute: fn => fn,
      writeImportedAttachment(_, options) { files.push(options); return {}; },
    },
    Meteor: { startup() {}, methods() {}, Error }, Mongo: { Collection: class { rawCollection() { return db; } } },
    WebApp: { handlers: { get() {} } }, secureTransfer: data => data, slugify: () => 'show',
    Boards: { findOneAsync: () => board, insertAsync(doc) {
      board = { ...doc, getDefaultSwimlineAsync: () => ({ _id: 'lane' }), getNextCardNumber: () => cards.size + 1 };
    } },
    Lists: { findOneAsync: () => list, insertAsync(doc) { list = doc; } },
    Cards: {
      findOneAsync: id => typeof id === 'string' ? cards.get(id) : [...cards.values()].at(-1),
      async insertAsync(doc) {
        assert.ok(!cards.has(doc._id));
        cards.set(doc._id, doc);
        recipients.push(await api.episodeRecipient({ ...doc, cardId: doc._id }));
        if (crash) { crash = false; throw new Error('interrupted'); }
      },
    },
    assertImportEnabled(userId) { assert.equal(userId, 'owner'); if (stopped) throw new Error('disabled'); }, assertMayCreateBoard() {},
    requireBoardMutation() {}, mayCopyFromBoard: () => true, assertListsWritable() {},
    placeImportedBoards: (_, ids, name) => workspaces.push([ids, name]),
    fetchSafe: () => ({ ok: true, text: () => xml, headers: { get: () => 'audio/mpeg' }, body: { destroy() {} } }),
    liveAttachments: x => x, ReactiveCache: { getAttachments: query => files.filter(f => f.meta.cardId === query['meta.cardId']) },
  };
  const api = Function(...Object.keys(env), source + '\nreturn {runFeed, episodeRecipient};')(...Object.values(env));
  const run = () => api.runFeed({ userId: 'owner', payload: { feedId: 'feed', manual: true } }, { check() {} });
  await assert.rejects(run, /interrupted/);
  assert.deepEqual(workspaces[0], [['board'], 'Podcasts']);
  await run();
  assert.equal(files.length, 2);
  xml = feed(3, 2, 1);
  await run();
  await run();
  assert.equal(cards.size, 3);
  assert.equal(files.length, 3);
  assert.deepEqual(recipients, [undefined, undefined, 'owner']);
  row.notify = row.media = false;
  xml = feed(4, 3, 2, 1);
  await run();
  assert.equal(files.length, 3);
  assert.equal(recipients.at(-1), undefined);
  stopped = true;
  await assert.rejects(run, /disabled/);
  assert.deepEqual(transfers, Array(4).fill(['owner', 'import-rss', 'board']));
});
