// Match only active board members. Cloud display names and account IDs have
// no direct equivalent in WeKan, so Cloud requires a visible, verified email.
export function jiraSyncVoterMembers(voters, members, users, cloud) {
  const active = new Set(members.filter(member => member?.isActive === true).map(member => member.userId));
  const names = new Map();
  const emails = new Map();
  const index = (map, key, id) => {
    if (!key) return;
    if (!map.has(key)) map.set(key, new Set());
    map.get(key).add(id);
  };
  const emailKey = value => typeof value === 'string' ? value.trim().toLowerCase() : '';
  for (const user of users) {
    if (!active.has(user._id)) continue;
    if (!cloud) index(names, user.username, user._id);
    for (const email of user.emails || []) {
      if (email?.verified === true) index(emails, emailKey(email.address), user._id);
    }
  }

  const matched = new Set();
  for (const voter of voters) {
    const ids = new Set([
      ...(cloud ? [] : names.get(voter?.name) || []),
      ...(emails.get(emailKey(voter?.emailAddress)) || []),
    ]);
    if (ids.size === 1) matched.add(ids.values().next().value);
  }
  return [...matched].sort();
}
