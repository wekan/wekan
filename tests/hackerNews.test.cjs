'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { Readable } = require('node:stream');
const { withStories, publicPage } = require('../server/lib/hackerNewsImport');
const dir = process.env.TMPDIR;
const url = 'https://news.ycombinator.com/';
const story = id => '<tr class="athing submission" id="' + id + '"><td><span class="titleline">' +
  '<a href="https://example.org/a(b)">Ää &amp; ' + id + '</a><span><a href="from?site=x">x</a></span></span></td></tr>' +
  '<tr><td><a href="item?id=' + id + '">3&nbsp;comments</a></td></tr>';
const comment = n => '<tr class="athing comtr" id="3' + n + '"><td><table><tr><td class="ind" indent="' + n +
  '"></td><td><a class="hnuser">alice</a><span class="age" title="2026-01-01T10:00:00 123"></span>' +
  '<div class="commtext c00">Test <i>italics</i><p><a href="item?id=42">link</a><a href="javascript:bad">x</a></div></td></tr></table></td></tr>';
const chunks = html => Readable.from([...Buffer.from(html)].map(byte => Buffer.from([byte])));

test('Only public Hacker News pages are read', () => {
  for (const bad of [url + 'vote?id=1', url + 'item?id=abc', url.replace('https:', 'http:'),
    url.replace('.com', '.com.example.org'), url.replace('news.', 'user@news.'), url.replace('.com', '.com:81')]) {
    assert.throws(() => publicPage(bad));
  }
});

test('UTF-8 across chunks, ranking, Markdown and discussion pagination', async () => {
  const calls = [];
  const pages = [story(9) + story(4), story(9) + comment(0) + comment(1) +
    '<a class="morelink" href="item?id=9&amp;p=2">More</a>', story(9) + comment(2), story(4)];
  await withStories({ url, dir, read: async page => {
    calls.push(page.href);
    return chunks(pages.shift());
  } }, async (board, rows) => {
    assert.deepEqual(board.tasks.map(t => t.title), ['Ää & 9', 'Ää & 4']);
    assert.match(board.tasks[0].description, /https:\/\/example.org\/a%28b%29/);
    const comments = await Array.fromAsync(rows(0));
    assert.deepEqual(comments.map(c => c.parentIndex), [undefined, 0, 1]);
    assert.match(comments[0].text, /\*italics\*\n\n\[link\]\(https:\/\/news.ycombinator.com\/item\?id=42\)/);
    assert.ok(!comments[0].text.includes('javascript:'));
    assert.equal(comments[0].createdAt.getUTCFullYear(), 2026);
  });
  assert.deepEqual(calls, [url, url + 'item?id=9', url + 'item?id=9&p=2', url + 'item?id=4']);
});

test('A failed or misdirected discussion never creates a partial board', async () => {
  for (const bad of [() => { throw new Error('HTTP 403'); }, () => chunks(story(6)), () => chunks('blocked')]) {
    await assert.rejects(withStories({ url, dir, read: async page => page.href === url ? chunks(story(9)) : bad() },
      () => assert.fail()), /403|Unexpected|No Hacker News/);
  }
});
