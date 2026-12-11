import { randomUUID } from 'node:crypto';
import { GRAPH, graphHeaders } from './apiImport/graph.js';
import { listPlannerBuckets, validPlannerId, updatePlannerDetails } from './apiImport/plannerapi.js';
import { plannerPlainDescription } from './plannerApiFormat.js';

export const MAX_PLANNER_EXPORT_CARDS = 100;
const MAX_PLANNER_CHECKLIST_ITEMS = 20;

export async function createPlannerTasks(credentials, planId, bucketId, cards, request, canSend) {
  if (!Array.isArray(cards) || !cards.length || cards.length > MAX_PLANNER_EXPORT_CARDS) {
    throw new Error('Select between 1 and 100 cards to export to Planner');
  }
  const ids = new Set();
  const records = cards.map(card => {
    if (typeof card?.cardId !== 'string' || ids.has(card.cardId) || typeof card.title !== 'string' || !card.title.trim()) {
      throw new Error('Invalid or repeated card in Planner export');
    }
    ids.add(card.cardId);
    return { ...card, title: card.title.trim(),
      text: typeof card.description === 'string' ? plannerPlainDescription(card.description) : undefined };
  });
  const buckets = await listPlannerBuckets(credentials, planId, request);
  if (!buckets.some(bucket => bucket.id === bucketId)) throw new Error('Choose a bucket in the selected Planner plan');
  const headers = graphHeaders(credentials);
  const created = [];
  let skippedDescriptions = 0;
  let skippedChecklistItems = 0;
  const omissions = () => ({ skippedDescriptions, ...(skippedChecklistItems ? { skippedChecklistItems } : {}) });
  for (const [index, card] of records.entries()) {
    const stoppedAt = card.cardId;
    if (!await canSend(card.cardId)) {
      return { created, stoppedAt, status: 403, outcome: 'rejected', remaining: records.length - index - 1, ...omissions() };
    }
    let task;
    try {
      task = await request(GRAPH + '/planner/tasks', { method: 'POST', headers, body: {
        planId, bucketId, title: card.title,
        ...(card.startAt instanceof Date && Number.isFinite(card.startAt.getTime()) ? { startDateTime: card.startAt.toISOString() } : {}),
        ...(card.dueAt instanceof Date && Number.isFinite(card.dueAt.getTime()) ? { dueDateTime: card.dueAt.toISOString() } : {}),
        ...(typeof card.dueComplete === 'boolean' ? { percentComplete: card.dueComplete ? 100 : 0 } : {}),
      } });
    } catch (error) {
      const status = Number(error?.status) || 0;
      const outcome = status >= 400 && status < 500 && status !== 408 ? 'rejected' : 'unknown';
      return { created, stoppedAt, status, outcome, remaining: records.length - index - 1, ...omissions() };
    }
    if (!validPlannerId(task?.id) || task.planId !== planId || task.bucketId !== bucketId) {
      return { created, stoppedAt, status: 0, outcome: 'unknown', remaining: records.length - index - 1, ...omissions() };
    }
    created.push({ cardId: card.cardId, id: task.id });
    const changes = {};
    if (card.description) {
      if (card.text === undefined) skippedDescriptions++;
      else changes.description = card.text;
    }
    const items = card.checklistItems ?? [];
    const selected = items.slice(0, MAX_PLANNER_CHECKLIST_ITEMS);
    skippedChecklistItems += items.length - selected.length;
    if (selected.length) {
      let orderHint = '';
      changes.checklist = Object.fromEntries(selected.map(item => {
        orderHint += ' !';
        return [randomUUID(), { '@odata.type': '#microsoft.graph.plannerChecklistItem',
          title: item.title, isChecked: item.isFinished === true, orderHint }];
      }));
    }
    if (!Object.keys(changes).length) continue;
    try {
      if (!await updatePlannerDetails(credentials, planId, { ...task, hasDescription: false }, request, changes,
        () => canSend(card.cardId))) {
        if (changes.description !== undefined) skippedDescriptions++;
        skippedChecklistItems += selected.length;
      }
    } catch (error) {
      return { created, stoppedAt, status: Number(error?.status) || 0, outcome: 'unknown',
        remaining: records.length - index - 1, ...omissions() };
    }
  }
  return { created, ...omissions() };
}
