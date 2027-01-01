import { Meteor } from 'meteor/meteor';
import { Random } from 'meteor/random';
import { generateUniversalAttachmentUrl } from '/models/lib/universalUrlGenerator';
import { secureTransfer } from './lib/secureTransfer';
import { assertMayCreateBoard } from './lib/boardCreationGuard';
import { Mongo } from 'meteor/mongo';
import { check } from 'meteor/check';
import { WebApp } from 'meteor/webapp';
import { ReactiveCache } from '/imports/reactiveCache';
import Boards from '/models/boards';
import Lists from '/models/lists';
import Cards from '/models/cards';
import { liveAttachments } from '/models/lib/attachmentSoftDelete';
import { requireBoardMutation } from '/models/lib/boardMutationGuard';
import { mayCopyFromBoard } from '/models/lib/boardCardScope';
import { assertImportEnabled, refuseDisabledExport, getImportExportSecuritySettings } from '/models/lib/importExportSecurity';
import { slugify } from '/models/lib/websiteFormat';
import { fetchSafe } from './lib/ssrfGuard';
import { placeImportedBoards } from './lib/importWorkspace';
import { assertListsWritable } from './lib/listPermissionGate';
import { startOperation } from './lib/restartOperations';
import { SyncedCron } from './cron/syncedCron';

const { safeRoute } = require('./apiMiddleware');
const { canExportBoardData } = require('/models/lib/exportAccess');
const { writeImportedAttachment } = require('./lib/importAttachmentStream');
const { hash, parseFeed, webUrl, formatFeed } = require('./lib/rssFeed');
const feeds = new Mongo.Collection('rssFeeds', { defineMutationMethods: false }).rawCollection();
const request = { maxRedirects: 5, stripRedirectCredentials: true, totalTimeoutMs: 30000 };
const attachments = (boardId, cardId) =>
  ReactiveCache.getAttachments(liveAttachments({ 'meta.boardId': boardId, 'meta.cardId': cardId }));

export async function importRss(userId, input, workspaceName) {
  check(input, { url: String, interval: Number, media: Boolean, notify: Boolean });
  const url = webUrl(input.url);
  if (!url || ![0, 5, 10, 30, 1440].includes(input.interval) || Meteor.settings.public?.sandstorm) {
    throw new Meteor.Error('invalid-import-format');
  }
  const _id = hash(userId, url);
  // Only the owner can change a subscription. Keep the URL out of cards,
  // activity logs, publications and the recovery queue.
  await feeds.updateOne({ _id, userId }, {
    $set: { ...input, url, workspaceName: (workspaceName || '').trim().slice(0, 200) },
    $setOnInsert: { initial: true, targetId: Random.id() },
  }, { upsert: true });
  return startOperation('rss', _id, { feedId: _id, manual: true }, userId);
}

async function destination(feed) {
  const { userId, boardId, listId } = feed;
  const board = await Boards.findOneAsync(boardId);
  requireBoardMutation(userId, board, 'rss', Meteor);
  if (board.archived || !mayCopyFromBoard(board, userId)) throw new Meteor.Error('not-authorized');
  if (listId) {
    const list = await Lists.findOneAsync({ _id: listId, boardId });
    if (!list || list.archived) throw new Meteor.Error('list-not-found');
    await assertListsWritable(userId, board, [listId]);
  }
  return board;
}

async function attach(url, userId, boardId, cardId) {
  const response = await fetchSafe(url, { ...request, stream: true, totalTimeoutMs: 300000,
    maxStreamBytes: 2 * 1024 ** 3 });
  try {
    const type = String(response.headers.get('content-type')).split(';')[0].trim().toLowerCase();
    if (!response.ok || !/^(?:audio|video)\/[a-z0-9.+-]+$|^image\/(?:jpeg|png|gif|webp)$|^application\/pdf$/.test(type)) return false;
    const fileName = new URL(url).pathname.split('/').pop().replace(/[^a-zA-Z0-9._-]/g, '_').slice(-200) || 'media';
    const result = await writeImportedAttachment(response.body, {
      fileName, type, userId, declaredSize: Number(response.headers.get('content-length')),
      meta: { boardId, cardId, source: 'import', syncUrl: url },
    });
    return !result.skipped;
  } finally {
    response.body.destroy();
  }
}

export async function runFeed({ userId, payload: { feedId, manual } }, control) {
  const owner = { _id: feedId, userId };
  const feed = await feeds.findOne(owner);
  if (!feed || (!manual && (!feed.interval || feed.nextAt > new Date()))) return;
  const save = fields => feeds.updateOne(owner, { $set: fields });
  try {
    await assertImportEnabled(userId);
    if (feed.boardId) await destination(feed);
    const response = await fetchSafe(feed.url, { ...request, maxResponseBytes: 8 * 1024 ** 2 });
    if (!response.ok) throw new Meteor.Error('api-import-failed', 'HTTP ' + response.status);
    const parsed = parseFeed(await response.text(), feed.url);
    const { title, episodes } = secureTransfer(parsed, { direction: 'import', source: 'import:rss', userId });
    control.check();
    if (!feed.boardId) {
      await assertMayCreateBoard(userId, { source: 'import:rss', type: 'board' });
      // Reserve the id with the subscription, before the first insert.
      feed.boardId = feed.targetId;
      if (!await Boards.findOneAsync(feed.boardId)) {
        await Boards.insertAsync({
          _id: feed.boardId, title, slug: slugify(title), permission: 'private', type: 'board', migrationVersion: 1,
          members: [{ userId, isActive: true, isAdmin: true, isNoComments: false, isCommentOnly: false, isWorker: false }],
        });
      }
      await save({ boardId: feed.boardId });
    }
    const board = await destination(feed);
    const { boardId } = feed;
    if (feed.initial || (manual && feed.workspaceName)) {
      await placeImportedBoards(userId, [boardId], feed.workspaceName || 'RSS');
    }
    const lane = await board.getDefaultSwimlineAsync();
    if (!feed.listId) {
      feed.listId = 'rss' + hash(feedId, boardId).slice(0, 20);
      if (!await Lists.findOneAsync({ _id: feed.listId, boardId })) {
        await Lists.insertAsync({ _id: feed.listId, boardId, title, sort: 0, archived: false, createdAt: new Date() });
      }
      await save({ listId: feed.listId });
    }
    const { listId } = feed;
    const top = await Cards.findOneAsync({ boardId, listId }, { sort: { sort: 1 } });
    let sort = Number(top?.sort) || 0;
    let failed = 0;
    // Process oldest first so a restart can prepend the remaining entries.
    for (const episode of episodes.reverse()) {
      control.check();
      const cardId = 'rss' + hash(feedId, boardId, episode.key).slice(0, 24);
      const existing = await Cards.findOneAsync(cardId, { fields: { boardId: 1, listId: 1, archived: 1 } });
      if (existing && (existing.boardId !== boardId || existing.listId !== listId || existing.archived)) continue;
      if (!existing) {
        await destination(feed);
        await save({ pendingCardId: cardId });
        await Cards.insertAsync({ _id: cardId, title: episode.title, description: episode.description,
          boardId, listId, swimlaneId: lane._id, userId, sort: --sort, cardNumber: await board.getNextCardNumber() });
      }
      if (!feed.media || !episode.media.length) continue;
      const files = await attachments(boardId, cardId);
      for (const url of episode.media) {
        if (files.some(file => file.meta?.syncUrl === url)) continue;
        control.check();
        await destination(feed);
        if (!await attach(url, userId, boardId, cardId).catch(() => false)) failed++;
      }
    }
    await save({ initial: false, failed, lastSync: new Date(), error: false });
    await require('/server/lib/dataAccessLog').recordTransfer(userId, 'import-rss', boardId);
    return boardId;
  } catch (error) {
    await save({ error: true });
    throw error;
  } finally {
    await save({ pendingCardId: null, nextAt: new Date(Date.now() + feed.interval * 60000) });
  }
}

export async function episodeRecipient(doc) {
  const subscription = await feeds.findOne({ boardId: doc.boardId, listId: doc.listId,
    userId: doc.userId, pendingCardId: doc.cardId, notify: true, initial: false });
  return subscription?.userId;
}

Meteor.startup(() => {
  SyncedCron.add({
    name: 'wekan-rss',
    schedule(parser) { return parser.text('every 1 minute'); },
    async job() {
      const due = { interval: { $gt: 0 }, nextAt: { $lte: new Date() } };
      for await (const { _id, userId } of feeds.find(due)) {
        await startOperation('rss', _id, { feedId: _id }, userId).catch(error => {
          if (error.code !== 11000) console.warn('[rss] sync failed');
        });
      }
    },
  });
});

async function listXml(listId, user) {
  const list = await Lists.findOneAsync(listId);
  const board = list && await Boards.findOneAsync(list.boardId);
  if (!board || board.archived || list.archived || (!user && board.permission !== 'public') ||
      !canExportBoardData(board, user)) throw new Meteor.Error('not-authorized');
  const items = [];
  const cards = await Cards.find({ boardId: board._id, listId, archived: false },
    { sort: { sort: 1 }, ...(user ? {} : { limit: 500 }),
      fields: { title: 1, description: 1, createdAt: 1, boardId: 1 } }).fetchAsync();
  const files = await ReactiveCache.getAttachments(liveAttachments({
    'meta.boardId': board._id, 'meta.cardId': { $in: cards.map(card => card._id) },
  }));
  const byCard = new Map();
  for (const file of files) {
    if (file.meta?.boardId === board._id && /^(audio|video)\//.test(file.type) && !byCard.has(file.meta.cardId)) {
      byCard.set(file.meta.cardId, file);
    }
  }
  for (const card of cards) {
    const media = byCard.get(card._id);
    const file = media && { type: media.type, size: media.size, url: Meteor.absoluteUrl(generateUniversalAttachmentUrl(media._id).slice(1)) };
    items.push({ title: card.title, description: card.description, createdAt: card.createdAt,
      link: card.absoluteUrl(board), file });
  }
  return formatFeed(list.title, board.absoluteUrl(), items);
}

Meteor.methods({
  async rssSubscriptions() {
    if (!this.userId) throw new Meteor.Error('not-authorized');
    return feeds.find({ userId: this.userId }, { projection: { url: 1, interval: 1, media: 1, notify: 1,
      lastSync: 1, failed: 1, error: 1 } }).toArray();
  },
  async stopRss(id) {
    check(id, String);
    if (!this.userId) throw new Meteor.Error('not-authorized');
    await feeds.updateOne({ _id: id, userId: this.userId }, { $set: { interval: 0, notify: false } });
  },
  async exportRssList(listId) {
    check(listId, String);
    if (!this.userId || (await getImportExportSecuritySettings()).disableAllExport) throw new Meteor.Error('not-authorized');
    await require('/server/lib/transferPolicy').assertTransfer('export', this.userId);
    const xml = await listXml(listId, await Meteor.users.findOneAsync(this.userId));
    await require('/server/lib/dataAccessLog').recordTransfer(this.userId, 'rss', listId);
    return xml;
  },
});

WebApp.handlers.get('/rss/:listId', safeRoute(async (req, res) => {
  if (await refuseDisabledExport(res, 'rss')) return;
  try {
    const xml = await listXml(req.params.listId, null);
    res.writeHead(200, { 'Content-Type': 'application/rss+xml; charset=utf-8', 'X-Content-Type-Options': 'nosniff' });
    res.end(xml);
  } catch (_) {
    res.writeHead(404);
    res.end();
  }
}));
