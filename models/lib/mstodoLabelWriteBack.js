const importanceLabels = {
  high: 'High importance',
  low: 'Low importance',
};

function validCategories(categories) {
  return Array.isArray(categories) &&
    categories.every(name => typeof name === 'string' && name.trim() === name && name.length > 0);
}

/**
 * Combine changes in card labels with the latest task state. categoryNames
 * contains only display names from the linked account's Outlook categories.
 */
export function planMicrosoftTodoLabelPatch({ baseline, localNames, remote, categoryNames }) {
  if (!baseline || !validCategories(baseline.localNames) ||
      !validCategories(localNames) || !validCategories(baseline.categories) ||
      !validCategories(remote.categories)) return {};

  const previous = new Set(baseline.localNames);
  const local = new Set(localNames);
  const reserved = new Set(Object.values(importanceLabels));
  const patch = {};

  const categories = remote.categories.filter(name =>
    reserved.has(name) || !baseline.categories.includes(name) || !previous.has(name) || local.has(name));
  for (const name of local) {
    if (!reserved.has(name) && !previous.has(name) && categoryNames.has(name) && !categories.includes(name)) {
      categories.push(name);
    }
  }
  if (categories.length !== remote.categories.length || categories.some((name, index) => name !== remote.categories[index])) {
    patch.categories = categories;
  }

  // A category with a reserved name is visually indistinguishable from an
  // importance label. Preserve importance until the names are unambiguous.
  const collision = [...baseline.categories, ...remote.categories].some(name => reserved.has(name));
  const importance = names => {
    const high = names.has(importanceLabels.high);
    const low = names.has(importanceLabels.low);
    if (high && low) return undefined;
    if (high) return 'high';
    if (low) return 'low';
    return 'normal';
  };
  const oldLocal = importance(previous);
  const newLocal = importance(local);
  if (!collision && oldLocal === baseline.importance && newLocal &&
      newLocal !== oldLocal && remote.importance === baseline.importance) {
    patch.importance = newLocal;
  }
  return patch;
}
