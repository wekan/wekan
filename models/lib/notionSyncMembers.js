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

function singleAssignee(task) {
  if (task.assignee === null) return [];
  if (task.assignee !== undefined) return [task.assignee];
}

function assigneeEmailSnapshots(tasks, idField, readAssignees) {
  const snapshots = new Map();
  for (const task of tasks) {
    const id = task?.[idField];
    if (typeof id !== 'string' || !id) continue;
    const assignees = readAssignees(task);
    if (!Array.isArray(assignees)) continue;
    const normalized = assignees.map(person => typeof person?.email === 'string'
      ? person.email.trim().toLowerCase() : '');
    const emails = normalized.filter(email => /^[^\s@]+@[^\s@]+$/.test(email));
    snapshots.set(id, { emails: [...new Set(emails)], complete: emails.length === assignees.length });
  }
  return snapshots;
}

function planSyncMembers(card, snapshot, membersByEmail, ownershipField, memberField = 'members') {
  if (!Array.isArray(snapshot?.emails)) return null;
  const wanted = new Set();
  let complete = snapshot.complete === true;
  for (const address of snapshot.emails) {
    const ids = membersByEmail.get(address);
    if (ids?.size === 1) wanted.add([...ids][0]);
    else if (ids?.size > 1) complete = false;
  }
  const current = card[memberField] || [];
  const previous = new Set(card[ownershipField] || []);
  const members = current.filter(id => !complete || !previous.has(id) || wanted.has(id));
  const owned = new Set(members.filter(id => previous.has(id)));
  for (const id of wanted) {
    if (members.includes(id)) continue;
    members.push(id);
    owned.add(id);
  }
  const ownedIds = [...owned];
  if (JSON.stringify(current) === JSON.stringify(members) &&
      JSON.stringify(card[ownershipField] || []) === JSON.stringify(ownedIds)) return null;
  return { [memberField]: members, [ownershipField]: ownedIds };
}

function planNotionSyncMembers(card, snapshot, membersByEmail) {
  return planSyncMembers(card, snapshot, membersByEmail, 'notionSyncedMemberIds');
}

module.exports = { verifiedMemberIds, singleAssignee, assigneeEmailSnapshots, planNotionSyncMembers, planSyncMembers };
