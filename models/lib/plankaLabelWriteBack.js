function uniqueLabelIdsByName(labels, idField) {
  const ids = new Map();
  for (const label of labels || []) {
    const name = label?.name?.trim();
    if (name) ids.set(name, ids.has(name) ? null : label[idField]);
  }
  return ids;
}

/** Send only membership changes attributable to a local edit. */
function planPlankaLabelChanges(card, localLabels, sourceLabels, attachedLabels) {
  if (!card.plankaLabelBaseline || !Array.isArray(attachedLabels)) return [];
  const { localIds, remote } = card.plankaLabelBaseline;
  const previous = new Set(localIds);
  const local = new Set(card.labelIds || []);
  const attached = new Set(attachedLabels.map(label => label.id));
  const remoteByName = uniqueLabelIdsByName(sourceLabels, 'id');
  const localByName = uniqueLabelIdsByName(localLabels, '_id');
  const changes = [];
  for (const { _id, name } of localLabels || []) {
    const key = name?.trim();
    const labelId = remoteByName.get(key);
    // Keep an already-present assignment in the plan so pull can acknowledge it.
    if (local.has(_id) && !previous.has(_id) && localByName.get(key) === _id && labelId) {
      changes.push({ action: 'add', labelId, localId: _id, name: key });
    }
  }
  for (const { id, localId, name } of remote) {
    if (!local.has(localId) && attached.has(id) && remoteByName.get(name) === id && localByName.get(name) === localId) {
      changes.push({ action: 'remove', labelId: id, localId, name });
    }
  }
  return changes;
}

module.exports = { planPlankaLabelChanges };
