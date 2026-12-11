import { normalizeDependency } from '../metadata/dependencies.js';

const dependencyKey = ({ cardId, type }) => JSON.stringify([cardId, type]);

export function planSyncedDependencies(card, dependencies, cardIdByExternalId, preserveTargets = new Set(), incompleteTypes = []) {
  const current = card.cardDependencies || [];
  const owned = new Set(card.syncDependencyKeys || []);
  const wanted = new Map();
  for (const dependency of dependencies || []) {
    const cardId = cardIdByExternalId.get(dependency.ref);
    if (cardId && cardId !== card._id) {
      const edge = normalizeDependency({ cardId, type: dependency.type });
      wanted.set(dependencyKey(edge), edge);
    }
  }

  const nextOwned = [];
  const next = current.filter(edge => {
    const normalized = normalizeDependency(edge);
    if (!normalized) return true;
    const key = dependencyKey(normalized);
    const wantedEdge = wanted.delete(key);
    if (!owned.has(key)) return true;
    // Retain visual changes made in WeKan, even after the upstream edge is gone.
    const defaults = normalizeDependency({ cardId: normalized.cardId, type: normalized.type });
    if (normalized.color !== defaults.color || normalized.icon !== defaults.icon) return true;
    const preserve = wantedEdge || preserveTargets.has(normalized.cardId) || incompleteTypes.includes(normalized.type);
    if (preserve) nextOwned.push(key);
    return preserve;
  });
  for (const [key, edge] of wanted) {
    next.push(edge);
    nextOwned.push(key);
  }
  if (JSON.stringify(current) === JSON.stringify(next) &&
      JSON.stringify(card.syncDependencyKeys || []) === JSON.stringify(nextOwned)) return null;
  return { cardDependencies: next, syncDependencyKeys: nextOwned };
}
