'use strict';

function jiraLabelBaseline(localIds, remoteNames, labelIdByName, since) {
  return {
    since,
    localIds: [...new Set(localIds)].sort(),
    remote: [...new Set(remoteNames)].sort().flatMap(name => {
      const id = labelIdByName.get(name);
      return id ? [{ id, name }] : [];
    }),
  };
}

// Translate edits made since the last successful pull into Jira's per-label
// operations. Local labels that predate the baseline are left alone.
function planJiraLabelWriteBack(card, boardLabels, remoteLabels) {
  const baseline = card.jiraLabelBaseline;
  if (!baseline || !Array.isArray(remoteLabels)) return [];
  const current = new Set(card.labelIds || []);
  const previous = new Set(baseline.localIds);
  const remote = new Set(remoteLabels);
  const byId = new Map(boardLabels.map(label => [label._id, label.name]));
  const nameCounts = new Map();
  for (const name of byId.values()) nameCounts.set(name, (nameCounts.get(name) || 0) + 1);
  const editableName = id => {
    const name = byId.get(id);
    return typeof name === 'string' && name.length <= 255 && /^\S+$/u.test(name) && nameCounts.get(name) === 1 ? name : undefined;
  };
  const fieldMarker = /^(?:priority|version|affects|component):/i;
  const ops = [];
  for (const id of current) {
    const name = editableName(id);
    if (!previous.has(id) && name && !fieldMarker.test(name) && !remote.has(name)) ops.push({ add: name });
  }
  for (const { id, name } of baseline.remote) {
    if (!current.has(id) && remote.has(name) && editableName(id) === name) ops.push({ remove: name });
  }
  return ops;
}

function jiraLabelsReflectWriteBack(sourceNames, operations) {
  const names = new Set(sourceNames);
  return operations.every(operation => operation.add ? names.has(operation.add) : !names.has(operation.remove));
}

module.exports = { jiraLabelBaseline, planJiraLabelWriteBack, jiraLabelsReflectWriteBack };
