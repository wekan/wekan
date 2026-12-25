// Placeholder users for the people of an imported file who were not mapped to
// an existing user (models/lib/importMembersMode.js): one account per person
// that cannot log in, is inactive and holds no secrets, carrying the original
// username and name - so the board keeps who did what - and the name in
// importUsernames, where a board admin maps it to a real user later. The same
// placeholders Trello and WeKan imports make (#6506), for every source.
const { Random } = require('meteor/random');

async function uniqueUsername(base, numbered) {
  const name = String(base || '').trim().replace(/\s+/g, '-').slice(0, 60) || 'imported';
  for (let n = numbered ? 1 : 0; ; n += 1) {
    const candidate = n ? `${name}-${n}` : name;
    if (!await Meteor.users.findOneAsync({ username: candidate }, { fields: { _id: 1 } })) return candidate;
  }
}

// people: [{ key, name }]; `mapping` is the creator's members mapping, which
// gets an entry for each placeholder made. Returns the placeholders' ids.
async function createImportPlaceholders(people, mapping, { source, mode, previous } = {}) {
  const Users = Meteor.users;
  const made = [];
  const automatic = mode === 'username' || mode === 'numbered';
  for (const person of people || []) {
    if (!person || !person.key || mapping[person.key]) continue;
    try {
      // An explicit empty username means the source supplies no login.
      // Other parsers use the username itself as the mapping key.
      const username = person.username === undefined ? person.key : person.username;
      if (mode === 'username' && typeof username === 'string' && username) {
        const target = await Users.findOneAsync({ username, authenticationMethod: { $ne: 'imported' },
          loginDisabled: { $ne: true }, isActive: { $ne: false }, anonymized: { $ne: true } },
        { fields: { _id: 1 } });
        if (target) {
          mapping[person.key] = target._id;
          continue;
        }
      }
      if (previous?.has(person.key)) {
        mapping[person.key] = previous.get(person.key);
        continue;
      }
      const _id = Random.id();
      // .direct bypasses the after.insert hooks (identity sync, the
      // registration/invitation gate) that would reject a non-account.
      await Users.direct.insertAsync({
        _id,
        username: await uniqueUsername((automatic && username) || person.name || person.key, automatic),
        profile: { fullname: person.name || person.key, initials: String(person.name || person.key).slice(0, 2).toUpperCase() },
        authenticationMethod: 'imported',
        loginDisabled: true,
        isActive: false,
        importUsernames: automatic && username && username !== person.key ? [person.key, username] : [person.key],
        importedFrom: source || null,
        importedAt: new Date(),
        createdAt: new Date(),
        services: {},
      });
      mapping[person.key] = _id;
      made.push(_id);
    } catch (e) {
      // Best effort: a person who cannot be made a placeholder stays text.
      if (process.env.DEBUG === 'true') console.warn('import placeholder user:', person.key, e && e.message);
    }
  }
  return made;
}

module.exports = { createImportPlaceholders };
