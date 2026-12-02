function verifiedMemberIds(users) {
  const membersByEmail = new Map();
  for (const user of users) {
    for (const email of user.emails || []) {
      if (email.verified !== true || typeof email.address !== 'string') continue;
      const address = email.address.trim().toLowerCase();
      const ids = membersByEmail.get(address) || new Set();
      ids.add(user._id);
      membersByEmail.set(address, ids);
    }
  }
  return membersByEmail;
}

function planNotionSyncMembers(card, snapshot, membersByEmail) {
  if (!Array.isArray(snapshot?.emails)) return null;
  const wanted = new Set();
  let complete = snapshot.complete === true;
  for (const address of snapshot.emails) {
    const ids = membersByEmail.get(address);
    if (ids?.size === 1) wanted.add([...ids][0]);
    else if (ids?.size > 1) complete = false;
  }
  const current = card.members || [];
  const previous = new Set(card.notionSyncedMemberIds || []);
  const members = current.filter(id => !complete || !previous.has(id) || wanted.has(id));
  const owned = new Set(members.filter(id => previous.has(id)));
  for (const id of wanted) {
    if (members.includes(id)) continue;
    members.push(id);
    owned.add(id);
  }
  const notionSyncedMemberIds = [...owned];
  if (JSON.stringify(current) === JSON.stringify(members) &&
      JSON.stringify(card.notionSyncedMemberIds || []) === JSON.stringify(notionSyncedMemberIds)) return null;
  return { members, notionSyncedMemberIds };
}

module.exports = { verifiedMemberIds, planNotionSyncMembers };
