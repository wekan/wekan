import { validPlannerId } from './apiImport/plannerapi.js';
import issueDates from './listSyncIssueDueDates.js';

const { isCalendarDate } = issueDates;

function plannerDate(value) {
  return typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value) &&
    isCalendarDate(value.slice(0, 10)) && Number.isFinite(Date.parse(value)) ? value : undefined;
}

function order(a, b) {
  const left = typeof a?.orderHint === 'string' ? a.orderHint : '';
  const right = typeof b?.orderHint === 'string' ? b.orderHint : '';
  return left < right ? -1 : left > right ? 1 : 0;
}

function bucketNames(buckets) {
  const counts = new Map();
  for (const bucket of buckets) counts.set(bucket.name.trim(), (counts.get(bucket.name.trim()) || 0) + 1);
  return new Map([...buckets].sort(order).map(bucket => {
    const name = bucket.name.trim();
    return [bucket.id, counts.get(name) > 1 ? name + ' (' + bucket.id + ')' : name];
  }));
}

export function parsePlannerApi(document, fields) {
  const { plan, buckets, tasks: rows } = document || {};
  if (document?.plannerApi !== true || !validPlannerId(plan?.id) || typeof plan.title !== 'string' ||
      !Array.isArray(buckets) || !Array.isArray(rows) || buckets.some(bucket =>
        !validPlannerId(bucket?.id) || bucket.planId !== plan.id || typeof bucket.name !== 'string' || !bucket.name.trim())) {
    throw new Error('Invalid Planner document');
  }
  const columns = bucketNames(buckets);
  const warnings = [];
  const ids = new Set();
  const wants = field => !fields?.length || fields.includes(field);
  const tasks = [...rows].sort(order).map(row => {
    if (!validPlannerId(row?.id) || row.planId !== plan.id || ids.has(row.id) ||
        typeof row.title !== 'string' || !row.title.trim()) throw new Error('Invalid Planner task');
    ids.add(row.id);
    if (row.detailsUnavailable) warnings.push({ path: '/tasks/' + row.id + '/details', reason: 'Planner task details were unavailable.' });
    const details = row.details;
    const desc = details?.description;
    const description = wants('description') && (typeof desc === 'string' || desc === null || row.hasDescription === false)
      ? (desc || '').replace(/[\\`*_[\]~<>]/g, '\\$&') : undefined;
    const checklist = details?.checklist;
    const items = wants('checklists') && checklist && typeof checklist === 'object' && !Array.isArray(checklist)
      ? Object.values(checklist).filter(item => typeof item?.title === 'string' && item.title.trim()).sort(order)
        .map(item => ({ title: item.title.trim(), done: item.isChecked === true })) : [];
    const due = plannerDate(row.dueDateTime);
    const start = plannerDate(row.startDateTime);
    const created = plannerDate(row.createdDateTime);
    const progress = row.percentComplete;
    const complete = Number.isInteger(progress) && progress >= 0 && progress <= 100 ? progress === 100 : undefined;
    return {
      externalId: row.id, ref: row.id, title: row.title.trim(), column_name: columns.get(row.bucketId) || 'Imported',
      ...(description !== undefined ? { description } : {}),
      ...(items.length ? { checklists: [{ title: 'Checklist', items }] } : {}),
      ...(due ? { date_due: due, dueDate: due } : row.dueDateTime === null ? { dueDate: '' } : {}),
      ...(start ? { date_started: start, startDate: start } : row.startDateTime === null ? { startDate: '' } : {}),
      ...(created ? { date_creation: created } : {}),
      ...(complete !== undefined ? { due_complete: complete, dueComplete: complete } : {}),
    };
  });
  return { board: { name: plan.title.trim() }, tasks, warnings,
    columns: [...new Set([...columns.values(), ...tasks.map(task => task.column_name)])].map(title => ({ title })) };
}
