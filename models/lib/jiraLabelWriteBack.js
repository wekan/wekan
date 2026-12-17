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

function jiraPriorityId(priority) {
  if (priority === null) return 'none';
  return typeof priority?.id === 'string' && /^[1-9]\d{0,15}$/.test(priority.id) ? priority.id : undefined;
}

function planJiraPriorityWriteBack(card, boardLabels, remote) {
  const baseline = card.jiraLabelBaseline;
  if (!baseline || baseline.priorityId === undefined || jiraPriorityId(remote) !== baseline.priorityId) return undefined;
  const previous = new Set(baseline.localIds);
  const byId = new Map(boardLabels.map(label => [label._id, label.name]));
  const selected = (card.labelIds || []).filter(id => /^priority:\S/i.test(byId.get(id) || ''));
  if (!selected.length && typeof remote?.name === 'string') {
    const marker = `priority:${remote.name.trim()}`.toLowerCase();
    if ([...previous].some(id => byId.get(id)?.toLowerCase() === marker)) return null;
  }
  if (selected.length !== 1 || previous.has(selected[0])) return undefined;
  return byId.get(selected[0]).slice('priority:'.length).trim().toLowerCase();
}

const JIRA_OPTION_MARKERS = { components: 'component:', fixVersions: 'version:', versions: 'affects:' };

function jiraSyncFieldLabels(fields) {
  const values = {};
  if (fields.priority === null) values['priority:'] = [];
  else if (typeof fields.priority?.name === 'string' && fields.priority.name.trim()) {
    values['priority:'] = [fields.priority.name.trim()];
  }
  for (const [field, prefix] of Object.entries(JIRA_OPTION_MARKERS)) {
    const rows = fields[field];
    if (Array.isArray(rows) && rows.every(row => typeof row?.name === 'string' && row.name.trim())) {
      values[prefix] = rows.map(row => row.name.trim());
    }
  }
  return values;
}

function jiraOptionIds(values) {
  if (!Array.isArray(values) || values.some(value => !value || !jiraPriorityId(value))) return undefined;
  return [...new Set(values.map(value => value.id))].sort();
}

// A retained option can be absent from edit metadata, for example when archived.
function jiraOptionWriteBackIds(names, allowedValues, attachedValues) {
  const matchingIds = (values, name, attached) => new Set(
    (Array.isArray(values) ? values : [])
      .filter(option => (attached || (option?.archived !== true && option?.disabled !== true)) &&
        typeof option?.name === 'string' && option.name.trim().toLowerCase() === name &&
        jiraPriorityId(option))
      .map(option => option.id),
  );
  const ids = new Set();
  for (const name of names) {
    const attached = matchingIds(attachedValues, name, true);
    const matches = attached.size ? attached : matchingIds(allowedValues, name, false);
    if (matches.size !== 1) return undefined;
    const [id] = matches;
    // Never collapse distinct labels or reinterpret a retained ID after a rename.
    if (ids.has(id)) return undefined;
    if (!attached.size) {
      const conflicts = option => option?.id === id && (option.disabled === true || option.archived === true ||
        typeof option.name !== 'string' || option.name.trim().toLowerCase() !== name);
      if (allowedValues.some(conflicts) || (Array.isArray(attachedValues) && attachedValues.some(conflicts))) return undefined;
    }
    ids.add(id);
  }
  return [...ids].sort();
}

function planJiraOptionWriteBack(card, boardLabels, fields) {
  const baseline = card.jiraLabelBaseline;
  if (!baseline?.optionIds) return {};
  const labels = new Map(boardLabels.map(label => [label._id, label.name?.trim().toLowerCase()]));
  const plan = {};
  for (const [field, prefix] of Object.entries(JIRA_OPTION_MARKERS)) {
    const remote = fields?.[field];
    const ids = jiraOptionIds(remote);
    if (!ids || JSON.stringify(ids) !== JSON.stringify(baseline.optionIds[field])) continue;
    const names = labelIds => [...new Set(labelIds.map(id => labels.get(id))
      .filter(name => name?.startsWith(prefix)).map(name => name.slice(prefix.length).trim()).filter(Boolean))].sort();
    const previous = new Set(names(baseline.localIds));
    const selected = new Set(names(card.labelIds || []));
    const remoteNames = remote.map(option => typeof option.name === 'string' ? option.name.trim().toLowerCase() : '');
    if (remoteNames.some(name => !name || !previous.has(name))) continue;
    const added = [...selected].filter(name => !previous.has(name));
    const retained = remoteNames.filter(name => selected.has(name));
    if (added.length || retained.length !== remoteNames.length) {
      plan[field] = [...new Set([...retained, ...added])].sort();
    }
  }
  return plan;
}

function jiraLabelsReflectWriteBack(sourceNames, operations) {
  const names = new Set(sourceNames);
  return operations.every(operation => operation.add ? names.has(operation.add) : !names.has(operation.remove));
}

module.exports = { JIRA_OPTION_MARKERS, jiraSyncFieldLabels, jiraOptionIds, jiraOptionWriteBackIds, planJiraOptionWriteBack, jiraPriorityId, planJiraPriorityWriteBack, jiraLabelBaseline, planJiraLabelWriteBack, jiraLabelsReflectWriteBack };
