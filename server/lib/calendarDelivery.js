import { Meteor } from 'meteor/meteor';
import { WebApp } from 'meteor/webapp';
import { check, Match } from 'meteor/check';
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter';
import { createHash, randomUUID } from 'node:crypto';
import { TAPi18n } from '/imports/i18n';
import Boards from '/models/boards';
import Cards from '/models/cards';
import ChecklistItems from '/models/checklistItems';
import { Exporter } from '/models/exporter';
import { anonymizeExportIdentities } from '/models/lib/importExportSecurity';
import { exportLabel } from '/models/server/exportHelpers';
import { createWorkbook } from '/models/server/createWorkbook';
import { buildUnicodePdf } from '/models/server/buildUnicodePdf';
import { wrapTextBlock, line } from '/models/lib/pdfDocument';
import { activeUserById } from './activeUser';
import { addressOfConnection, addressOfRequest } from '/server/adminPanelAddresses';
import { recordTransfer } from './dataAccessLog';
import { assertTransfer } from './transferPolicy';
import { problemEvents } from './problemCalendar';

const { formats, validScope, validRange, cardEvents, calendarText, calendarRows, csv } = require('/models/lib/calendarDelivery');
const { normalizeAllowedAddresses, addressAllowed } = require('/models/lib/cloudAddresses');
const { notHelperBoardTitle } = require('/models/lib/helperBoards');
const { DAY } = require('/models/lib/problemSchedule');
const { isSiteAdmin } = require('/models/lib/tenantAdmin');
const { newFeedCredential, verifyFeedCredential, feedVerifier } = require('./calendarFeedCredentials');
const limit = 10000;
const scopeShape = { scope: String, boardId: String };
const feeds = () => Meteor.users.rawDatabase().collection('calendarFeeds');
const deny = () => { throw new Meteor.Error('not-authorized'); };
const tooLarge = () => { throw new Meteor.Error('too-many-events', 'More than 10000 events. Choose a shorter period.'); };

Meteor.startup(async () => {
  await feeds().createIndex({ userId: 1 });
});

async function authorize(userId, target, feed, req) {
  if (!validScope(target)) deny();
  const user = await activeUserById(userId, 'calendar', req);
  if (!user) deny();
  await assertTransfer(feed ? 'feed' : 'calendarExport', user._id);
  if (target.scope === 'problems') {
    if (!isSiteAdmin(user)) deny();
    await assertTransfer('reports', user._id);
  } else if (target.boardId && !await new Exporter(target.boardId).canExport(user)) deny();
  return user;
}

async function eventsFor(user, target, start, end, ids) {
  const language = user.profile?.language || 'en';
  const label = key => exportLabel(TAPi18n, language, key, key);
  if (target.scope === 'problems') {
    const result = await problemEvents(start, end, true, 0, limit);
    if (result.more) tooLarge();
    return result.events.map(e => ({
      id: createHash('sha256').update(e.id).digest('hex'), at: e.at, title: [e.stream, ...e.labels.map(label), e.status && label(e.status),
        e.count > 1 && '× ' + e.count].filter(Boolean).join(' · '), detail: e.detail,
    }));
  }
  const multi = target.scope === 'multi';
  const dueOnly = target.scope === 'due';
  const boardSelector = multi ? {
    archived: false, type: 'board', title: notHelperBoardTitle(),
    members: { $elemMatch: { userId: user._id, isActive: true } },
  } : { _id: target.boardId };
  const boards = await Boards.find(boardSelector, { fields: { title: 1 } }).fetchAsync();
  const events = [];
  const dates = { $gte: start, $lt: end };
  for (const board of boards) {
    const exporter = new Exporter(board._id, null, { excludeArchived: true });
    if (multi) {
      try {
        if (!await exporter.canExport(user)) continue;
      } catch (error) {
        if (error.error === 'not-authorized') continue;
        throw error;
      }
    }
    const selector = await exporter._scopedCardSelector(board._id);
    const items = target.scope === 'board' ? await ChecklistItems.find({
      boardId: board._id, dueAt: dates, ...(ids && { cardId: { $in: ids } }),
    }, { fields: { cardId: 1, title: 1, dueAt: 1 }, limit: limit + 1 }).fetchAsync() : [];
    if (items.length > limit) tooLarge();
    if (ids) selector._id = { $in: ids };
    if (dueOnly) selector.dueAt = dates;
    else selector.$or = [
      { _id: { $in: items.map(item => item.cardId) } }, { dueAt: dates }, { receivedAt: dates }, { endAt: dates }, { startAt: dates },
      { startAt: { $lt: start }, endAt: { $gt: start } },
    ];
    const cards = await Cards.find(selector, { fields: {
      title: 1, startAt: 1, endAt: 1, dueAt: 1, receivedAt: 1,
    }, limit: limit + 1 }).fetchAsync();
    if (cards.length > limit) tooLarge();
    await anonymizeExportIdentities({ boardId: board._id, cards: [...cards, ...items], language });
    if (items.length) {
      const { datedChecklistItems } = require('/models/lib/checklistItemSchedule');
      const parents = new Map(cards.map(card => [card._id, card]));
      for (const item of datedChecklistItems(items, id => parents.get(id))) {
        events.push({ id: item.id, title: item.title, at: item.dueAt, end: new Date(+item.dueAt + 3600000) });
        if (events.length > limit) tooLarge();
      }
    }
    for (const card of cards) {
      for (const event of cardEvents(card, start, end, dueOnly)) {
        event.title = (multi ? '[' + board.title + '] ' : '') + event.title + ' · ' + label(event.kind);
        events.push(event);
        if (events.length > limit) tooLarge();
      }
    }
  }
  return events.sort((a, b) => a.at - b.at);
}

async function file(events, format, title) {
  if (format === 'csv') return Buffer.from(csv(events));
  if (format === 'xlsx') {
    const book = createWorkbook();
    const sheet = book.addWorksheet('Calendar UTC', { views: [{ state: 'frozen', ySplit: 1 }] });
    sheet.columns = [46, 16, 16, 16, 16, 70].map(width => ({ width }));
    sheet.addRows(calendarRows(events));
    sheet.getRow(1).font = { bold: true };
    sheet.eachRow(row => { row.alignment = { vertical: 'top', wrapText: true }; });
    return Buffer.from(await book.xlsx.writeBuffer());
  }
  if (format === 'pdf') {
    const lines = [line(title + ' · UTC', true), ''];
    for (const e of events) {
      const time = date => date.toISOString().slice(0, 19).replace('T', ' ');
      lines.push(line(time(e.at) + (e.end ? ' – ' + time(e.end) : ''), true));
      for (const text of [e.title, e.detail].filter(Boolean)) {
        lines.push(...wrapTextBlock(text).map(part => line(part)));
      }
      lines.push('');
    }
    return buildUnicodePdf(lines, {
      main: await Assets.getBinaryAsync('fonts/unifont/unifont-17.0.05.otf'),
      upper: await Assets.getBinaryAsync('fonts/unifont/unifont_upper-17.0.05.otf'),
    });
  }
  return Buffer.from(calendarText(events, format === 'vcs'));
}

Meteor.methods({
  async calendarDownload(target, start, end, format, ids) {
    check(target, scopeShape);
    check(start, Date);
    check(end, Date);
    check(format, String);
    check(ids, Match.OneOf(null, [String]));
    if (!formats.includes(format) || !validRange(start, end) || ids?.length > limit ||
        ids?.some(id => id.length > 128)) throw new Meteor.Error('invalid-params');
    const user = await authorize(this.userId, target, false);
    const events = await eventsFor(user, target, start, end, ids);
    const title = 'WeKan ' + target.scope + ' ' + start.toISOString().slice(0, 10);
    const bytes = await file(events, format, title);
    const scope = [target.scope, target.boardId, start.toISOString(), end.toISOString()].filter(Boolean).join(':');
    await recordTransfer(user._id, 'calendar-' + format, scope, addressOfConnection(this.connection));
    return bytes.toString('base64');
  },

  async calendarSubscriptions() {
    if (!this.userId) deny();
    return feeds().find({ userId: this.userId }, {
      projection: { scope: 1, boardId: 1, addresses: 1, basic: 1, created: 1 },
    }).toArray();
  },

  async createCalendarSubscription(target, addresses, basic) {
    check(target, scopeShape);
    check(addresses, String);
    check(basic, Boolean);
    const user = await authorize(this.userId, target, true);
    if (addresses.length > 8000 || await feeds().countDocuments({ userId: user._id }) >= 50) deny();
    let list;
    try { list = normalizeAllowedAddresses(addresses); }
    catch (_) { throw new Meteor.Error('invalid-address'); }
    const id = randomUUID();
    const { secret: password, hash } = await newFeedCredential();
    await feeds().insertOne({ _id: id, userId: user._id, ...target, addresses: list,
      basic, hash, created: new Date() });
    const url = Meteor.absoluteUrl('calendar-feed/' + id + '.ics');
    return basic ? { url, username: id, password } : { url: url + '?key=' + password };
  },

  async revokeCalendarSubscription(id) {
    check(id, String);
    if (!this.userId) deny();
    await feeds().deleteOne({ _id: id, userId: this.userId });
  },
});

DDPRateLimiter.addRule({ type: 'method', name: name => ['calendarDownload', 'createCalendarSubscription'].includes(name),
  connectionId: () => true }, 12, 60000);

// The URL grants read access only to this scope. Never store a user's session
// token or accept credentials for one subscription on another subscription.
WebApp.handlers.get('/calendar-feed/:id.ics', async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  try {
    const id = req.params.id;
    if (!/^[\da-f-]{36}$/.test(id)) deny();
    const feed = await feeds().findOne({ _id: id });
    const ip = addressOfRequest(req);
    if (!feed || !addressAllowed(ip, feed.addresses)) deny();
    let secret = req.query.key;
    if (feed.basic) {
      res.setHeader('WWW-Authenticate', 'Basic realm="WeKan calendar"');
      const match = /^Basic ([a-z0-9+/=]+)$/i.exec(req.headers.authorization || '');
      const credentials = match && Buffer.from(match[1], 'base64').toString();
      if (!credentials?.startsWith(id + ':')) deny();
      secret = credentials.slice(id.length + 1);
    }
    if (!await verifyFeedCredential(secret, feed.hash)) deny();
    const user = await authorize(feed.userId, feed, true, req);
    if (!feed.hash.startsWith('scrypt-v1:')) {
      // A concurrent request or revocation must win over this upgrade.
      await feeds().updateOne({ _id: id, hash: feed.hash },
        { $set: { hash: await feedVerifier(secret) } });
    }
    const now = Date.now();
    const events = await eventsFor(user, feed, new Date(now - 365 * DAY),
      feed.scope === 'problems' ? new Date(now + 1) : new Date(now + 730 * DAY));
    const text = calendarText(events);
    await recordTransfer(user._id, 'calendar-feed', [feed.scope, feed.boardId, id].filter(Boolean).join(':'), ip);
    res.writeHead(200, { 'Content-Type': 'text/calendar; charset=utf-8' });
    res.end(text);
  } catch (error) {
    res.statusCode = error.error === 'too-many-events' ? 413 : 401;
    res.end();
  }
});
