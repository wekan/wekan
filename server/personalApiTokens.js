import { Meteor } from 'meteor/meteor';
import { Mongo } from 'meteor/mongo';
import { check, Match } from 'meteor/check';
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter';
import { createHash, randomBytes } from 'node:crypto';
import { activeUserById } from '/server/lib/activeUser';
import { ReactiveCache } from '/imports/reactiveCache';

const { personalApiRequest } = require('/models/lib/personalApiTokenScope');
const { memberReadsWholeBoard } = require('/models/lib/boardReadAccess');
const { resolveAuditOrigin, auditUsageId } = require('/server/lib/personalApiAudit');
const { csvLine } = require('/models/lib/adminCsvExport');
const { classifyAddress } = require('/models/lib/ipAddress');

const Policy = new Mongo.Collection('personalApiTokenPolicy', { defineMutationMethods: false });
const Tokens = new Mongo.Collection('personalApiTokens', { defineMutationMethods: false });
const Usage = new Mongo.Collection('personalApiTokenUsage', { defineMutationMethods: false });
const DAY = 86400000;
const DEFAULT_DAYS = 90;
// Generated bearer tokens contain 256 random bits. The digest is the
// indexed lookup key and must stay compatible with already issued tokens.
const tokenDigest = bearerToken => createHash('sha256').update(bearerToken).digest('hex');
const publicFields = {
  _id: 0, publicId: 1, userId: 1, name: 1, scope: 1, boards: 1, createdAt: 1, expiresAt: 1, lastUsed: 1, revokedAt: 1,
};

async function policy() {
  const saved = await Policy.findOneAsync('instance');
  return {
    enabled: saved?.enabled === true,
    maxDays: saved?.maxDays ?? DEFAULT_DAYS,
    allowCardAssignments: saved?.allowCardAssignments === true,
  };
}

async function currentUser(userId) {
  const user = await activeUserById(userId, 'personal-api-tokens');
  if (!user) throw new Meteor.Error('not-authorized');
  return user;
}

async function admin(userId) {
  if (!(await currentUser(userId)).isAdmin) throw new Meteor.Error('not-authorized');
}

function activeToken(token, config, at) {
  return config.enabled && !token.revokedAt && token.expiresAt > at &&
    token.createdAt.getTime() + config.maxDays * DAY > at.getTime();
}

async function recordUsage(token, { action, boardId }, req, status, startedAt) {
  const endedAt = new Date();
  const { ip, location } = resolveAuditOrigin(req, Number(process.env.HTTP_FORWARDED_COUNT || 0));
  const id = auditUsageId(token._id, ip, location.country, boardId, action, status);
  await Usage.rawCollection().updateOne({ _id: id }, {
    $setOnInsert: { tokenId: token.publicId, userId: token.userId, tokenName: token.name, ip, boardId, action, status },
    $set: { location },
    $min: { startedAt },
    $max: { endedAt },
    $inc: { count: 1 },
  }, { upsert: true });
  const { matchedCount } = await Tokens.rawCollection().updateOne(
    { _id: token._id }, { $max: { lastUsed: endedAt } },
  );
  // Erasure removes the token before its usage rows. A request that finishes
  // after the token was removed must not recreate its audit row.
  if (!matchedCount) await Usage.rawCollection().deleteOne({ _id: id });
}

export async function authenticatePersonalApiToken(req, res, next) {
  const startedAt = new Date();
  try {
    const config = await policy();
    if (config.enabled && /^wkp_[a-f0-9]{64}$/.test(req.authToken) &&
        /^Bearer\s+wkp_[a-f0-9]{64}$/i.test(req.headers.authorization || '')) {
      const token = await Tokens.findOneAsync(tokenDigest(req.authToken));
      if (token && activeToken(token, config, startedAt)) {
        const user = await activeUserById(token.userId, 'personal-api-token', req);
        const permitted = personalApiRequest(token, req.method, req.url, req.body, config.allowCardAssignments);
        if (user && permitted) {
          const board = await ReactiveCache.getBoard(permitted.boardId);
          if (board?.members?.some(member => memberReadsWholeBoard(member, user._id))) {
            req.userId = user._id;
            res.once('finish', () => {
              recordUsage(token, permitted, req, res.statusCode, startedAt).catch(error =>
                console.error('Personal API token audit could not be saved:', error.code || error.name));
            });
            return next();
          }
        }
        res.statusCode = user ? 403 : 401;
        return res.json({ error: user ? 'Token scope forbids this request' : 'Invalid API token' });
      }
    }
  } catch (error) {
    console.error('Personal API token authentication failed:', error.code || error.name);
  }
  res.statusCode = 401;
  return res.json({ error: 'Invalid API token' });
}

async function adminRows(offset) {
  const usage = await Usage.find({}, { sort: { endedAt: -1, _id: 1 }, skip: offset, limit: 50 }).fetchAsync();
  return usage;
}

Meteor.methods({
  async 'personalApiTokens.list'() {
    await currentUser(this.userId);
    return {
      policy: await policy(),
      tokens: await Tokens.find({ userId: this.userId }, { fields: publicFields, sort: { createdAt: -1 } }).fetchAsync(),
    };
  },
  async 'personalApiTokens.create'(input) {
    check(input, { name: String, expiresAt: Date, scope: String, boards: [String] });
    await currentUser(this.userId);
    const config = await policy();
    const name = input.name.trim();
    const createdAt = new Date();
    const lifetime = input.expiresAt.getTime() - createdAt.getTime();
    if (!config.enabled) throw new Meteor.Error('not-authorized');
    if (!name || name.length > 100 || !['read', 'write'].includes(input.scope) ||
        !(lifetime > 0 && lifetime <= config.maxDays * DAY) || input.boards.length > 100 ||
        input.boards.some(id => !/^[A-Za-z0-9_-]{1,128}$/.test(id))) {
      throw new Meteor.Error('invalid-arguments');
    }
    const boards = [...new Set(input.boards)];
    for (const id of boards) {
      const board = await ReactiveCache.getBoard(id);
      if (!board?.members?.some(member => memberReadsWholeBoard(member, this.userId))) {
        throw new Meteor.Error('not-authorized');
      }
    }
    const secret = 'wkp_' + randomBytes(32).toString('hex');
    await Tokens.insertAsync({
      _id: tokenDigest(secret), userId: this.userId, name, createdAt,
      expiresAt: input.expiresAt, scope: input.scope, boards,
      publicId: randomBytes(16).toString('hex'),
    });
    return secret;
  },
  async 'personalApiTokens.revoke'(id) {
    check(id, String);
    await currentUser(this.userId);
    await Tokens.updateAsync({ publicId: id, userId: this.userId, revokedAt: { $exists: false } },
      { $set: { revokedAt: new Date() } });
  },
  async 'personalApiTokens.admin'(offset) {
    check(offset, Number);
    await admin(this.userId);
    if (!Number.isSafeInteger(offset) || offset < 0) throw new Meteor.Error('invalid-arguments');
    const config = await policy();
    const tokens = await Tokens.find({}, { fields: publicFields, sort: { createdAt: -1, publicId: 1 }, skip: offset, limit: 50 }).fetchAsync();
    const usage = await adminRows(offset);
    const ids = [...new Set([...tokens, ...usage].map(row => row.userId))];
    const users = await ReactiveCache.getUsers({ _id: { $in: ids } }, { fields: { username: 1 } });
    const display = new Map(users.map(user => [user._id, user.username]));
    const at = new Date();
    return {
      policy: config,
      tokens: tokens.map(token => ({ ...token, username: display.get(token.userId) || token.userId, active: activeToken(token, config, at) })),
      usage: usage.map(row => ({ ...row, username: display.get(row.userId) || row.userId })),
    };
  },
  async 'personalApiTokens.configure'(enabled, maxDays, allowCardAssignments) {
    check(enabled, Boolean);
    check(maxDays, Number);
    check(allowCardAssignments, Match.Optional(Boolean));
    await admin(this.userId);
    if (!Number.isSafeInteger(maxDays) || maxDays < 1 || maxDays > 365) throw new Meteor.Error('invalid-arguments');
    const settings = { enabled, maxDays };
    if (allowCardAssignments !== undefined) settings.allowCardAssignments = allowCardAssignments;
    await Policy.upsertAsync('instance', { $set: settings });
  },
  async 'personalApiTokens.exportUsage'(after) {
    check(after, Match.OneOf(null, String));
    await admin(this.userId);
    if (after !== null && !/^[a-f0-9]{64}$/.test(after)) throw new Meteor.Error('invalid-arguments');
    const rows = await Usage.find(after ? { _id: { $gt: after } } : {}, { sort: { _id: 1 }, limit: 500 }).fetchAsync();
    const users = await ReactiveCache.getUsers({ _id: { $in: [...new Set(rows.map(row => row.userId))] } },
      { fields: { username: 1 } });
    const usernames = new Map(users.map(user => [user._id, user.username]));
    return {
      next: rows.length === 500 ? rows.at(-1)._id : null,
      csv: rows.map(row => {
        const { ipv4, ipv6 } = classifyAddress(row.ip);
        return csvLine([row.userId, usernames.get(row.userId), row.tokenName, ipv4, ipv6, row.location?.country,
          row.location?.latitude, row.location?.longitude, row.boardId, row.action, row.status,
          row.count, row.startedAt.toISOString(), row.endedAt.toISOString()]);
      }).join(''),
    };
  },
});

DDPRateLimiter.addRule({ type: 'method', name: 'personalApiTokens.create', userId: () => true }, 5, 60000);
