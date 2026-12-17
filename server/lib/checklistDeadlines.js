'use strict';

// Omitted deadlines stay unchanged. Null explicitly clears a deadline.
function parseDate(body, field) {
  if (!body || !Object.prototype.hasOwnProperty.call(body, field)) return {};
  if (body[field] === null) return { [field]: null };
  if (typeof body[field] !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(body[field])) {
    return { error: `${field} must be an ISO 8601 date-time with timezone, or null` };
  }
  const date = new Date(body[field]);
  const day = body[field].slice(0, 10);
  const calendarDate = new Date(`${day}T00:00:00Z`);
  if (!Number.isFinite(date.getTime()) || !Number.isFinite(calendarDate.getTime()) || calendarDate.toISOString().slice(0, 10) !== day) {
    return { error: `${field} is not a valid date-time` };
  }
  return { [field]: date };
}

function parseDueAt(body) {
  return parseDate(body, 'dueAt');
}

function parseChecklistSchedule(body, current = {}) {
  const fields = { ...parseDate(body, 'startAt'), ...parseDueAt(body) };
  if (fields.error) return fields;
  const { startAt, dueAt } = { ...current, ...fields };
  if (startAt && dueAt && startAt > dueAt) {
    return { error: 'startAt must not be later than dueAt' };
  }
  if (body && Object.prototype.hasOwnProperty.call(body, 'sort')) {
    if (!Number.isFinite(body.sort)) return { error: 'sort must be a finite number' };
    fields.sort = body.sort;
  }
  return fields;
}

async function checklistWithItems(checklist, cache) {
  const items = await cache.getChecklistItems({ checklistId: checklist._id, cardId: checklist.cardId }, { sort: ['sort'] });
  return { ...checklist, startAt: checklist.startAt || null, dueAt: checklist.dueAt || null, items: items.map(item => ({
    _id: item._id, title: item.title, isFinished: item.isFinished, dueAt: item.dueAt || null,
  })) };
}

async function cardWithChecklists(card, cache) {
  if (!card) return card;
  const checklists = await cache.getChecklists({ cardId: card._id }, { sort: ['sort'] });
  return { ...card, checklists: await Promise.all(checklists.map(checklist => checklistWithItems(checklist, cache))) };
}

module.exports = { parseDueAt, parseChecklistSchedule, checklistWithItems, cardWithChecklists };
