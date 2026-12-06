'use strict';

import { parseChecklistItemsText, planChecklistItemsTextUpdate } from './checklistItemsAsText.js';

// A client-side stale-review check, not a transaction or an authorization gate.
// Preserve display order: identical titles are matched top-to-bottom by the plan.
function checklistTextEditSnapshot(items) {
  return JSON.stringify(items.map(item => [
    item._id, item.title, !!item.isFinished, item.sort ?? null,
    item.dueAt instanceof Date ? item.dueAt.getTime() : item.dueAt ?? null,
    item.assigneeId || null, item.checklistId || null, item.cardId || null,
    item.linkedCardId || null,
  ]));
}

function buildChecklistTextEditPreview(items, text) {
  const plan = planChecklistItemsTextUpdate(items, parseChecklistItemsText(text));
  const removedIds = new Set(plan.remove);
  const removedItems = items.filter(item => removedIds.has(item._id)).map(item => ({
    _id: item._id,
    title: item.title,
    hasDueDate: !!item.dueAt,
    hasAssignee: !!item.assigneeId,
  }));
  return {
    text,
    snapshot: checklistTextEditSnapshot(items),
    plan,
    counts: { keep: plan.keep.length, insert: plan.insert.length, remove: plan.remove.length },
    removedItems,
    hasMetadataLoss: removedItems.some(item => item.hasDueDate || item.hasAssignee),
  };
}

export { buildChecklistTextEditPreview, checklistTextEditSnapshot };
