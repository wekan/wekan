import { Meteor } from 'meteor/meteor';
import { Random } from 'meteor/random';
import { importSource } from '/models/lib/importSources';
const { assertSafeMapKey } = require('/models/lib/safeMapKey');

export function workspaceName(value, source) {
  const name = typeof value === 'string' ? value.trim() : '';
  return name || (source && (importSource(source)?.name || source));
}

// Workspaces are personal. Only assign the ids returned by the importer.
// Compare the tree before adding a node so concurrent imports cannot create
// duplicate workspaces or undo a drag in All Boards.
export async function placeImportedBoards(userId, boardIds, name, parentId = null) {
  if (typeof name !== 'string' || !name.trim() || !boardIds.length) return;
  const target = name.trim();
  boardIds.forEach(id => assertSafeMapKey(id));
  for (let attempt = 0; attempt < 5; attempt++) {
    const user = await Meteor.users.findOneAsync(userId, { fields: { 'profile.boardWorkspacesTree': 1 } });
    if (!user) throw new Meteor.Error('not-authorized');
    const original = user.profile?.boardWorkspacesTree;
    const tree = structuredClone(original || []);
    const nodes = [...tree];
    for (const node of nodes) {
      if (Array.isArray(node.children)) nodes.push(...node.children);
    }
    let space = nodes.find(n => typeof n.name === 'string' && n.name.trim().toLowerCase() === target.toLowerCase());
    const changes = {};
    if (!space) {
      space = { id: Random.id(), name: target, children: [] };
      const parent = parentId && nodes.find(node => node.id === parentId);
      if (parent) (parent.children ||= []).push(space);
      else tree.push(space);
      changes['profile.boardWorkspacesTree'] = tree;
    }
    for (const id of boardIds) changes[`profile.boardWorkspaceAssignments.${id}`] = space.id;
    if (await Meteor.users.updateAsync({ _id: userId, 'profile.boardWorkspacesTree': original ?? null },
      { $set: changes })) return;
  }
  throw new Meteor.Error('invalid-workspace');
}
