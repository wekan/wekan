import { Meteor } from 'meteor/meteor';
import { DDP } from 'meteor/ddp';
import { check } from 'meteor/check';
import Settings from '/models/settings';
import { currentReportRequest } from '/server/lib/requestReportContext';
import { activeUserById, activeUserByToken } from '/server/lib/activeUser';
import { getUserIdFromRequest } from '/server/lib/requestUser';
const { categories, modes, permits, exportKind } = require('/models/lib/transferPolicy');

export async function allowedTransfer(settings, operation, userId, request) {
  const invocation = DDP._CurrentMethodInvocation?.get();
  const req = request || currentReportRequest();
  const path = (req?.originalUrl || req?.url || '').split('?')[0];
  const kind = operation === 'export' && req ? exportKind(path) : operation;
  if (permits(settings, kind, null)) return true;
  let user;
  if (userId || invocation?.userId) {
    user = await activeUserById(userId || invocation.userId, kind, req);
  } else if (req) {
    // Match the exporter's authenticated identity. A query token must never
    // borrow permissions from a different account's cookie or header.
    const token = kind === 'reports'
      ? /^Bearer ([^\s]+)$/i.exec(req.headers.authorization || '')?.[1]
      : req.query?.authToken;
    if (token && (typeof token !== 'string' || token.length > 10000)) return false;
    user = token ? await activeUserByToken(token, kind, req)
      : await activeUserById(req.userId || await getUserIdFromRequest(req), kind, req);
  }
  return permits(settings, kind, user);
}

export async function assertTransfer(operation, userId) {
  const settings = await Settings.findOneAsync({});
  if (!await allowedTransfer(settings || {}, operation, userId)) throw new Meteor.Error('not-authorized');
}

async function admin(userId) {
  const user = await activeUserById(userId, 'transfer-rules');
  if (!user?.isAdmin) throw new Meteor.Error('not-authorized');
}

Meteor.methods({
  async transferPermissions() {
    await admin(this.userId);
    const rules = (await Settings.findOneAsync({}))?.transferRules || {};
    const ids = Object.values(rules).flatMap(rule => rule.ids || []);
    const users = await Meteor.users.find({ _id: { $in: ids } }, { fields: { username: 1 } }).fetchAsync();
    const names = new Map(users.map(user => [user._id, user.username]));
    return Object.keys(categories).map(key => ({
      key, mode: rules[key]?.mode || 'all',
      names: (rules[key]?.ids || []).map(id => names.get(id)).filter(Boolean).join(', '),
    }));
  },
  async saveTransferPermission(key, mode, text) {
    check(key, String);
    check(mode, String);
    check(text, String);
    await admin(this.userId);
    if (!Object.hasOwn(categories, key) || !Object.hasOwn(modes, mode) || text.length > 8000) {
      throw new Meteor.Error('invalid-params');
    }
    const names = mode === 'users' ? [...new Set(text.split(/[\s,;]+/).filter(Boolean))] : [];
    const users = await Meteor.users.find({ username: { $in: names } }, { fields: { username: 1 } }).fetchAsync();
    if ((mode === 'users' && !names.length) || users.length !== names.length) throw new Meteor.Error('user-not-found');
    const setting = await Settings.findOneAsync({});
    await Settings.rawCollection().updateOne({ _id: setting._id }, {
      $set: { ['transferRules.' + key]: { mode, ids: users.map(user => user._id) } },
    });
  },
});
