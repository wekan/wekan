'use strict';

// The publisher maintains a separate feed for each topic. A story may
// belong to several topics, so use the combined feed for "All".
const topics = [
  ['linux-bsd', 'Linux & BSD'], ['open-source', 'Open Source'],
  ['foundations', 'Foundations'], ['security', 'Security'], ['ai', 'AI'],
  ['politics', 'Politics'], ['legal', 'Legal'], ['big-tech', 'Big Tech'],
  ['hardware', 'Hardware'], ['retro', 'Retro'], ['op-ed', 'Op-Ed'],
];
const feeds = [['all', ''], ...topics].map(([category, name]) => ({
  category, name,
  url: 'https://news.lunduke.com/rss' + (category === 'all' ? '' : '-' + category) + '.xml',
}));

function lundukeFeed({ category, interval = 0, notify = false }) {
  const feed = feeds.find(row => row.category === category);
  if (!feed) return null;
  return { url: feed.url, interval, notify, media: false };
}

module.exports = { feeds, lundukeFeed };
