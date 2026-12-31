'use strict';

const { parseDocument, DomUtils } = require('htmlparser2');
const sanitize = require('sanitize-html');
const { createHash } = require('node:crypto');
const { contentMarkdown, markdownHtml } = require('../../models/lib/websiteFormat.js');

const hash = (...values) => createHash('sha256').update(JSON.stringify(values)).digest('hex');
const children = (node, ...names) => (node?.children || []).filter(child => names.includes(child.name));
const first = (node, ...names) => children(node, ...names)[0];
const value = node => node ? DomUtils.textContent(node).trim() : '';

function webUrl(raw, base) {
  if (!raw || typeof raw !== 'string' || raw.length > 4096) return '';
  try {
    const url = new URL(raw, base);
    if (/^https?:$/.test(url.protocol) && !url.username && !url.password) return url.href;
  } catch (_) { /* malformed link */ }
  return '';
}

function parseFeed(xml, url) {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error('invalid-feed');
  const root = parseDocument(xml, { xmlMode: true });
  const channel = first(first(root, 'rss'), 'channel') || first(root, 'feed');
  if (!channel) throw new Error('invalid-feed');
  const items = children(channel, 'item', 'entry');
  if (items.length > 5000) throw new Error('feed-too-large');
  const seen = new Set();
  const episodes = [];
  for (const item of items) {
    const links = children(item, 'link');
    const page = links.find(link => !link.attribs.rel || link.attribs.rel === 'alternate');
    const link = webUrl(page?.attribs.href || value(page), url);
    const media = [...new Set(children(item, 'enclosure', 'media:content', 'link')
      .filter(node => node.name !== 'link' || node.attribs.rel === 'enclosure')
      .map(node => webUrl(node.attribs.url || node.attribs.href, url)).filter(Boolean))].slice(0, 10);
    const title = value(first(item, 'title')).slice(0, 500);
    const id = value(first(item, 'guid', 'id')) || link || media[0] ||
      (title && title + value(first(item, 'pubDate', 'published')));
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const body = first(item, 'content:encoded', 'content') || first(item, 'description', 'summary', 'itunes:summary');
    const html = sanitize(value(body), {
      allowedTags: ['p', 'br', 'b', 'i', 'em', 'strong', 'a', 'ul', 'ol', 'li', 'blockquote', 'code', 'pre'],
      allowedAttributes: { a: ['href'] },
      transformTags: { a: (_, attrs) => ({ tagName: 'a', attribs: { href: webUrl(attrs.href, url) } }) },
    });
    const description = [contentMarkdown({ html }), link, ...media].filter(Boolean).join('\n\n');
    episodes.push({ key: hash(id), title: title || link || media[0] || 'RSS', description, media });
  }
  return { title: value(first(channel, 'title')).slice(0, 200) || 'RSS', episodes };
}

const escapeXml = text => String(text).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function formatFeed(title, link, items) {
  const tag = (name, text) => '<' + name + '>' + escapeXml(text) + '</' + name + '>';
  return '<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel>' +
    tag('title', title) + tag('link', link) + tag('description', title) +
    items.map(item => {
      const file = item.file;
      const enclosure = webUrl(file?.url) && Number.isSafeInteger(file.size) && file.size >= 0
        ? '<enclosure url="' + escapeXml(file.url) + '" length="' + file.size + '" type="' + escapeXml(file.type) + '"/>'
        : '';
      return '<item>' + tag('title', item.title) + tag('link', item.link) +
        tag('guid', item.link) + tag('description', markdownHtml(item.description || '')) +
        (item.createdAt ? tag('pubDate', new Date(item.createdAt).toUTCString()) : '') + enclosure + '</item>';
    }).join('\n') + '</channel></rss>';
}

module.exports = { hash, webUrl, parseFeed, formatFeed };
