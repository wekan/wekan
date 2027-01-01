import { registerMaintenance } from '/server/lib/maintenance';
import { Meteor } from 'meteor/meteor';
import LoginAddresses from '/models/loginAddresses';
import ShortPasswordLogins from '/models/shortPasswordLogins';

const lib = require('/models/lib/loginAddressRetention');
const BATCH = 500;

export async function runLoginAddressRetention(now = Date.now()) {
  const days = lib.retentionDays({ LOGIN_ADDRESS_RETENTION_DAYS: process.env.LOGIN_ADDRESS_RETENTION_DAYS });
  const cutoff = lib.cutoffFor(days, now);
  if (!cutoff) return { users: 0, addresses: 0, shortPasswords: 0 };
  let users = 0;
  const cursor = Meteor.users.rawCollection().find({ 'loginAddresses.entries': { $exists: true } },
    { projection: { loginAddresses: 1 } }).batchSize(BATCH);
  for await (const user of cursor) {
    const unset = lib.userUnset(user, cutoff);
    if (unset) {
      await Meteor.users.rawCollection().updateOne({ _id: user._id }, { $unset: unset });
      users += 1;
    }
  }
  const removed = await LoginAddresses.rawCollection().deleteMany({ at: { $lt: cutoff } });
  let addresses = removed.deletedCount || 0;
  const rows = LoginAddresses.rawCollection().find({}, { projection: { at: 1, users: 1 } }).batchSize(BATCH);
  for await (const row of rows) {
    const decision = lib.addressDecision(row, cutoff);
    if (decision.unset) {
      await LoginAddresses.rawCollection().updateOne({ _id: row._id }, { $unset: decision.unset });
      addresses += 1;
    }
  }
  const short = await ShortPasswordLogins.rawCollection().deleteMany({ at: { $lt: cutoff } });
  return { users, addresses, shortPasswords: short.deletedCount || 0 };
}

registerMaintenance('login-address-retention', '01:45', ['office-logins', 'attachment-retention'],
  () => runLoginAddressRetention(), () =>
    lib.retentionDays({ LOGIN_ADDRESS_RETENTION_DAYS: process.env.LOGIN_ADDRESS_RETENTION_DAYS }) > 0 ? '' : 'LOGIN_ADDRESS_RETENTION_DAYS');
