// #7037: older SQLite FerretDB accepted sparse but omitted it from the
// catalog. Meteor creates these indexes before application migrations run.
// Only repair default ascending indexes created by the bundled accounts packages.
const uniqueFields = new Set([
  'username', 'emails.address', 'sqrl.idk',
  'services.resume.loginTokens.hashedToken', 'services.resume.loginTokens.token',
  'services.email.verificationTokens.token',
  'services.password.reset.token', 'services.password.enroll.token',
  'services.passwordless.tokens.token', 'services.passwordless.token',
  // accounts-oauth registers these at package load, even before anyone
  // signs in. Sandstorm creates the same kind of index at startup.
  'services.facebook.id', 'services.github.id', 'services.google.id',
  'services.meetup.id', 'services.meteor-developer.id', 'services.twitter.id',
  'services.weibo.id', 'services.oidc.id', 'services.sandstorm.id',
]);

// #7063: the SQLite catalog upgrade runs before the first wire connection.
if (import.meta.main) {
  console.log(JSON.stringify({ 'wekan.users': [...uniqueFields] }));
}

const ordinaryFields = new Set([
  'services.resume.haveLoginTokensToDelete', 'services.resume.loginTokens.when',
  'services.password.reset.when', 'services.password.enroll.when',
  'services.email.verificationTokens.when',
]);

export async function repairAccountIndexes(users) {
  let indexes;
  try {
    indexes = await users.indexes();
  } catch (error) {
    if (error.code === 26) return; // Fresh install, no users collection yet.
    throw error;
  }
  for (const index of indexes) {
    const [field] = Object.keys(index.key);
    if (!uniqueFields.has(field) && !ordinaryFields.has(field)) continue;
    if (Object.keys(index.key).length !== 1 || index.key[field] !== 1 ||
        index.name !== field + '_1' || index.sparse ||
        Boolean(index.unique) !== uniqueFields.has(field) ||
        Object.keys(index).some(k => !['v', 'key', 'name', 'unique', 'sparse', 'ns'].includes(k))) continue;

    const original = { name: index.name, unique: Boolean(index.unique) };
    const expected = { ...original, sparse: true };
    // Only replace an index when the server actually rejects Meteor's request.
    try {
      await users.createIndex(index.key, expected);
      continue;
    } catch (error) {
      if (error.code !== 85) throw error;
    }
    await users.dropIndex(index.name);
    try {
      await users.createIndex(index.key, expected);
    } catch (error) {
      await users.createIndex(index.key, original);
      throw error;
    }
    console.log('Rebuilt legacy sparse account index ' + index.name);
  }
}
