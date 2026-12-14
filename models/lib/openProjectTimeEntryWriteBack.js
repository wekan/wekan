'use strict';

const { isoDurationHours } = require('./openProjectDurations');
const { normalizeTimeEntry } = require('./timeEntries');

// Only send entries explicitly logged in WeKan after write-back was enabled.
// Timer deltas, imported history and corrections are accounted for locally.
function openProjectTimeEntryPayload(entry, since, workPackageId, activityId) {
  if (entry?.source !== 'manual' || !(entry.createdAt instanceof Date) ||
      !(since instanceof Date) || !(entry.createdAt >= since)) return undefined;
  if (!Number.isSafeInteger(workPackageId) || workPackageId <= 0 ||
      !Number.isSafeInteger(activityId) || activityId <= 0) {
    throw new Error('Invalid OpenProject time entry target');
  }
  const { date, hours, note } = normalizeTimeEntry({ date: entry.date, hours: entry.hours, note: entry.note });
  if (hours <= 0) throw new Error('Invalid OpenProject time entry duration');
  return {
    spentOn: date,
    hours: `PT${hours}H`,
    ...(note ? { comment: { raw: note } } : {}),
    _links: {
      entity: { href: `/api/v3/work_packages/${workPackageId}` },
      activity: { href: `/api/v3/time_entries/activities/${activityId}` },
    },
  };
}

function openProjectTimeEntryBaseline(entry) {
  const { date, hours, note } = normalizeTimeEntry({ date: entry.date, hours: entry.hours, note: entry.note });
  return { date, hours, ...(note ? { note } : {}) };
}

function deliveredOpenProjectTimeEntryPayload(entry, workPackageId) {
  const baseline = entry.openProjectTimeBaseline || openProjectTimeEntryBaseline(entry);
  return openProjectTimeEntryPayload({ ...entry, ...baseline, note: baseline.note },
    entry.createdAt, workPackageId, entry.openProjectTimeSentActivityId);
}

function matchesOpenProjectTimeEntry(saved, payload) {
  // WeKan stores logged hours to four decimal places.
  const savedHours = isoDurationHours(saved?.hours, 10000);
  const self = saved?._links?.self?.href;
  return saved?._type === 'TimeEntry' && Number.isSafeInteger(saved.id) && saved.id > 0 &&
    (self === undefined || self === `/api/v3/time_entries/${saved.id}`) &&
    saved.spentOn === payload.spentOn &&
    savedHours !== undefined && savedHours === isoDurationHours(payload.hours, 10000) &&
    saved._links?.entity?.href === payload._links.entity.href &&
    saved._links?.activity?.href === payload._links.activity.href &&
    (saved.comment?.raw ?? '') === (payload.comment?.raw ?? '');
}

function confirmedOpenProjectTimeEntry(saved, payload) {
  if (!matchesOpenProjectTimeEntry(saved, payload)) {
    throw new Error('OpenProject did not confirm the time entry.');
  }
  return String(saved.id);
}

module.exports = { openProjectTimeEntryPayload, openProjectTimeEntryBaseline, deliveredOpenProjectTimeEntryPayload,
  confirmedOpenProjectTimeEntry, matchesOpenProjectTimeEntry };
