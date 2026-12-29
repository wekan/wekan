import { Meteor } from 'meteor/meteor';
import { ReactiveCache } from '/imports/reactiveCache';

// Recovery operations require an active instance administrator, including
// when the caller's authority is rechecked after a long-running operation.
export async function assertAdmin(userId) {
  const user = userId && await Meteor.users.findOneAsync(userId, { fields: { isAdmin: 1, loginDisabled: 1, username: 1 } });
  if (!user?.isAdmin || user.loginDisabled) throw new Meteor.Error('not-authorized');
  return user;
}

// Team and organization methods need a boolean role lookup by caller ID.
export async function callerIsAdmin(userId) {
  if (!userId) return false;
  const u = await ReactiveCache.getUser({ _id: userId }, { fields: { isAdmin: 1 } });
  return !!(u && u.isAdmin);
}
