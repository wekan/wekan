import { GRAPH, graphHeaders } from './apiImport/graph.js';
import { listPlannerBuckets, validPlannerId, updatePlannerDescription } from './apiImport/plannerapi.js';
import { plannerPlainDescription } from './plannerApiFormat.js';

export const MAX_PLANNER_EXPORT_CARDS = 100;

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
  for (const [index, card] of records.entries()) {
    const stoppedAt = card.cardId;
    if (!await canSend(card.cardId)) {
      return { created, stoppedAt, status: 403, outcome: 'rejected', remaining: records.length - index - 1, skippedDescriptions };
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
      return { created, stoppedAt, status, outcome, remaining: records.length - index - 1, skippedDescriptions };
    }
    if (!validPlannerId(task?.id) || task.planId !== planId || task.bucketId !== bucketId) {
      return { created, stoppedAt, status: 0, outcome: 'unknown', remaining: records.length - index - 1, skippedDescriptions };
    }
    created.push({ cardId: card.cardId, id: task.id });
    if (!card.description) continue;
    if (card.text === undefined) {
      skippedDescriptions++;
      continue;
    }
    try {
      if (!await updatePlannerDescription(credentials, planId, { ...task, hasDescription: false }, request, card.text,
        () => canSend(card.cardId))) skippedDescriptions++;
    } catch (error) {
      return { created, stoppedAt, status: Number(error?.status) || 0, outcome: 'unknown',
        remaining: records.length - index - 1, skippedDescriptions };
    }
  }
  return { created, skippedDescriptions };
}
