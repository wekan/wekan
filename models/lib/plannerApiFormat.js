import { distinctTaskListTitles } from './taskListTitles.js';
import MarkdownIt from 'markdown-it';
import { validPlannerId, plannerAssigneeIds, noBucketTitle } from './apiImport/plannerapi.js';
import issueDates from './listSyncIssueDueDates.js';

const { isCalendarDate } = issueDates;

const markdownParser = new MarkdownIt('commonmark', { html: false });
const plannerDescription = text => text.replace(/[\\`*_[\]~<>]/g, '\\$&');

export function plannerPlainDescription(markdown) {
  const text = markdown.replace(/\\([\\`*_[\]~<>])/g, '$1');
  if (plannerDescription(text) !== markdown) return undefined;
  const plain = markdownParser.parse(markdown, {}).every(token =>
    ['paragraph_open', 'paragraph_close'].includes(token.type) ||
    (token.type === 'inline' && token.children.every(child => ['text', 'softbreak'].includes(child.type))));
  return plain ? text : undefined;
}

function plannerDate(value) {
  return typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value) &&
    isCalendarDate(value.slice(0, 10)) && Number.isFinite(Date.parse(value)) ? value : undefined;
}

function order(a, b) {
  const left = typeof a?.orderHint === 'string' ? a.orderHint : '';
  const right = typeof b?.orderHint === 'string' ? b.orderHint : '';
  return left < right ? -1 : left > right ? 1 : 0;
}

function bucketNames(buckets) {
  return distinctTaskListTitles(new Map([...buckets].sort(order).map(bucket => [bucket.id, bucket.name.trim()])));
}

function plannerLabels(applied, descriptions) {
  if (!applied || typeof applied !== 'object' || Array.isArray(applied)) return undefined;
  const labels = new Set();
  for (const [key, active] of Object.entries(applied)) {
    if (key === '@odata.type' && typeof active === 'string') continue;
    const match = /^category([1-9]|1[0-9]|2[0-5])$/.exec(key);
    if (!match || typeof active !== 'boolean') return undefined;
    if (!active) continue;
    const value = descriptions?.[key];
    if (value === null || value === '') labels.add('Planner category ' + match[1]);
    else if (typeof value === 'string' && value.trim() && value.length <= 250 && !/[\x00-\x1f\x7f]/.test(value)) {
      labels.add(value.trim());
    } else return undefined;
  }
  return [...labels];
}

function plannerReferenceLinks(references, path, warnings) {
  if (!references || typeof references !== 'object' || Array.isArray(references)) return [];
  const links = new Map();
  let skipped = 0;
  for (const [encoded, reference] of Object.entries(references)) {
    if (encoded === '@odata.type' || reference === null) continue;
    try {
      const target = decodeURIComponent(encoded);
      if (target.length > 4096 || !/^https?:\/\//i.test(target) || /[\s<>\\\x00-\x1f\x7f]/.test(target)) throw new Error();
      const url = new URL(target);
      if (url.username || url.password) throw new Error();
      const alias = typeof reference?.alias === 'string'
        ? reference.alias.replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, 250) : '';
      const name = (alias || 'Planner attachment').replace(/[\\`*_[\]~<>&]/g, '\\$&');
      const destination = url.href.replace(/&/g, '&amp;');
      if (!links.has(destination)) links.set(destination, '- [' + name + '](<' + destination + '>)');
    } catch {
      skipped++;
    }
  }
  if (skipped) warnings.push({ path, reason: 'One or more Planner attachment links were invalid.' });
  return [...links.values()];
}

function plannerChecklist(row, warnings) {
  const values = row.details?.checklist;
  if (!values || typeof values !== 'object' || Array.isArray(values)) {
    if (row.checklistItemCount === 0 && values === undefined) return { snapshot: [] };
    return {};
  }
  const entries = Object.entries(values).filter(([id]) => id !== '@odata.type');
  const validItems = entries.filter(([, item]) => typeof item?.title === 'string' && item.title.trim());
  validItems.sort(([, a], [, b]) => order(a, b));
  const items = validItems.map(([, item]) => ({ title: item.title.trim(), done: item.isChecked === true }));
  const complete = entries.length === validItems.length &&
    validItems.every(([id, item]) => validPlannerId(id) && typeof item.isChecked === 'boolean') &&
    (!Number.isSafeInteger(row.checklistItemCount) || entries.length === row.checklistItemCount);
  if (!complete) warnings.push({
    path: '/tasks/' + row.id + '/details/checklist', reason: 'Planner checklist items were only partly read.',
  });
  const snapshot = complete ? validItems.map(([externalId], sort) => ({
    externalId, sort, title: items[sort].title, isFinished: items[sort].done,
  })) : undefined;
  return { items, snapshot };
}

function plannerPriority(value) {
  if (!Number.isInteger(value) || value < 0 || value > 10) return undefined;
  if (value <= 1) return 'Urgent';
  if (value <= 4) return 'Important';
  if (value <= 7) return 'Medium';
  return 'Low';
}

export function parsePlannerApi(document, fields) {
  const { plan, buckets, tasks: rows } = document || {};
  if (document?.plannerApi !== true || !validPlannerId(plan?.id) || typeof plan.title !== 'string' ||
      !Array.isArray(buckets) || !Array.isArray(rows) || buckets.some(bucket =>
        !validPlannerId(bucket?.id) || bucket.planId !== plan.id || typeof bucket.name !== 'string' || !bucket.name.trim())) {
    throw new Error('Invalid Planner document');
  }
  const columns = bucketNames(buckets);
  const noBucket = noBucketTitle(columns.values());
  const bucketIds = new Map([...columns].map(([id, title]) => [title, id]));
  // A missing bucket shares the fallback list with any real bucket named Imported.
  if (rows.some(row => row?.bucketId !== null && !columns.has(row?.bucketId))) bucketIds.delete('Imported');
  if (rows.some(row => row?.bucketId === null)) bucketIds.set(noBucket, '~');
  const warnings = [];
  const ids = new Set();
  const wants = field => !fields?.length || fields.includes(field);
  const people = new Map((Array.isArray(document.people) ? document.people : []).map(user => [user?.id, user?.name]));
  const tasks = [...rows].sort(order).map(row => {
    if (!validPlannerId(row?.id) || row.planId !== plan.id || ids.has(row.id) ||
        typeof row.title !== 'string' || !row.title.trim()) throw new Error('Invalid Planner task');
    ids.add(row.id);
    if (row.detailsUnavailable) warnings.push({ path: '/tasks/' + row.id + '/details', reason: 'Planner task details were unavailable.' });
    const tags = wants('labels') ? plannerLabels(row.appliedCategories, document.categoryDescriptions) : undefined;
    if (wants('labels') && row.appliedCategories !== undefined && tags === undefined) warnings.push({
      path: '/tasks/' + row.id + '/appliedCategories', reason: 'Planner categories were unavailable or only partly read.',
    });
    const assigneeIds = wants('people') ? plannerAssigneeIds(row.assignments) : undefined;
    const assigneeNames = Object.fromEntries((assigneeIds || []).map(id => ['planner:' + id, people.get(id)]));
    const details = row.details;
    const files = wants('attachments') && wants('description')
      ? plannerReferenceLinks(details?.references, '/tasks/' + row.id + '/details/references', warnings) : [];
    const desc = details?.description;
    const description = wants('description') && (typeof desc === 'string' || desc === null || row.hasDescription === false)
      ? plannerDescription(desc || '') : undefined;
    const { items, snapshot } = wants('checklists') ? plannerChecklist(row, warnings) : {};
    const due = plannerDate(row.dueDateTime);
    const start = plannerDate(row.startDateTime);
    const created = plannerDate(row.createdDateTime);
    const ended = plannerDate(row.completedDateTime);
    const progress = row.percentComplete;
    const complete = Number.isInteger(progress) && progress >= 0 && progress <= 100 ? progress === 100 : undefined;
    const priority = plannerPriority(row.priority);
    const createdBy = wants('people') && people.get(row.createdBy);
    const completedBy = wants('people') && people.get(row.completedBy);
    const customFields = wants('custom-fields') ? {
      'Planner task ID': row.id,
      ...(complete !== undefined ? { 'Planner progress (%)': progress,
        Progress: complete ? 'Completed' : progress > 0 ? 'In progress' : 'Not started' } : {}),
      ...(priority ? { Priority: priority } : {}),
      ...(completedBy ? { 'Completed By': completedBy } : {}),
    } : undefined;
    return {
      externalId: row.id, ref: row.id, title: row.title.trim(), column_name: row.bucketId === null ? noBucket : columns.get(row.bucketId) || 'Imported',
      ...(tags ? { tags } : {}),
      ...(assigneeIds?.length ? { assignees: assigneeIds.map(id => 'planner:' + id), assigneeNames } : {}),
      ...(description !== undefined || files.length ? {
        description: files.length ? [description, files.join('\n')].filter(Boolean).join('\n\n') : description,
      } : {}),
      ...(items?.length ? { checklists: [{ title: 'Checklist', items }] } : {}),
      ...(snapshot ? { plannerChecklist: snapshot } : {}),
      // Preserve source timestamps for export. Sync expects UTC milliseconds.
      ...(due ? { date_due: due, dueDate: new Date(due).toISOString() } : row.dueDateTime === null ? { dueDate: '' } : {}),
      ...(start ? { date_started: start, startDate: new Date(start).toISOString() } : row.startDateTime === null ? { startDate: '' } : {}),
      ...(created ? { date_creation: created } : {}),
      ...(ended ? { date_end: ended } : {}),
      ...(createdBy ? { requested_by: createdBy } : {}),
      ...(customFields ? { custom_fields: customFields } : {}),
      ...(complete !== undefined ? { due_complete: complete, dueComplete: complete } : {}),
    };
  });
  return { board: { name: plan.title.trim() }, tasks, warnings, importStatusIds: Object.fromEntries(bucketIds),
    columns: [...new Set([...columns.values(), ...tasks.map(task => task.column_name)])].map(title => ({ title })) };
}
