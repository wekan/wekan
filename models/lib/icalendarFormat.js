// iCalendar (RFC 5545) on the Import page: the tasks (VTODO) and events
// (VEVENT) of an .ics file - Google Calendar and Google Takeout, Apple
// Reminders and Calendar, Thunderbird, Nextcloud Tasks, Outlook - as a board
// whose cards show in Calendar and Gantt. Plain JavaScript:
// tests/icalendarFormat.test.cjs runs it in Node. (The Calendar view's own
// .ics import, server/lib/icsImport.js, puts events into one chosen list.)
//
//   VTODO STATUS NEEDS-ACTION / none -> list "To Do"
//                IN-PROCESS          -> list "In Progress"
//                COMPLETED           -> list "Done", COMPLETED the end date
//                CANCELLED           -> list "Cancelled"
//   VEVENT                           -> list "Events" (DTSTART-DTEND; a
//                                       cancelled event goes to "Cancelled")
//   SUMMARY / DESCRIPTION            -> title / description
//   DTSTART, DUE (or DTEND)          -> start / due date
//   CREATED                          -> creation date
//   CATEGORIES                       -> labels
//   PRIORITY 1-4 / 5 / 6-9           -> label priority:high / medium / low
//   LOCATION, URL                    -> appended to the description
//   RELATED-TO (VTODO)               -> the parent card (a subtask)
//   X-WR-CALNAME                     -> the board title
// A time with TZID is read as written, in UTC: an .ics carries the zone's
// rules in VTIMEZONE, which is not interpreted. CalDAV task imports use
// the runtime's IANA zones for TZID values they recognize. RRULE repeats are not
// expanded: a daily, weekly or monthly one makes the card repeat
// (models/lib/recurrenceMap.js), any other is reported.

import { recurrenceFromRRule } from './recurrenceMap.js';
import { zonedWallTime } from './zonedWallTime.js';

export const MAX_ICS_LENGTH = 64 * 1024 * 1024;
export const MAX_ICS_COMPONENTS = 50000;
export const ICAL_LISTS = ['To Do', 'In Progress', 'Done', 'Cancelled', 'Events'];

// Logical lines: a line starting with a space or a tab continues the last.
function unfold(text) {
  const out = [];
  for (const line of String(text).replace(/^\uFEFF/, '').split(/\r\n|\r|\n/)) {
    if (/^[ \t]/.test(line) && out.length) out[out.length - 1] += line.slice(1);
    else if (line) out.push(line);
  }
  return out;
}

// NAME;PARAM=a;PARAM2="b:c":value -> { name, params, value }
function contentLine(line) {
  let i = 0;
  let quoted = false;
  for (; i < line.length; i++) {
    if (line[i] === '"') quoted = !quoted;
    else if (line[i] === ':' && !quoted) break;
  }
  const head = line.slice(0, i);
  const value = line.slice(i + 1);
  const [name, ...rawParams] = head.split(';');
  const params = {};
  for (const param of rawParams) {
    const eq = param.indexOf('=');
    if (eq > 0) params[param.slice(0, eq).toUpperCase()] = param.slice(eq + 1).replace(/^"|"$/g, '');
  }
  return { name: name.toUpperCase(), params, value };
}

const unescape = text => String(text || '').replace(/\\([\\;,nN])/g, (m, c) => (c === 'n' || c === 'N' ? '\n' : c));
// TEXT lists (CATEGORIES) split on unescaped commas.
const textList = value => String(value || '').split(/(?<!\\),/).map(unescape).map(s => s.trim()).filter(Boolean);

// 20261110, 20261110T090000, 20261110T090000Z -> ISO (UTC).
export function icalDate(value, timeZone) {
  const raw = String(value || '').trim();
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?Z?)?$/.exec(raw);
  if (!m) return undefined;
  if (m[4] && timeZone && !raw.endsWith('Z')) {
    const wall = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6] || '00'}`;
    return zonedWallTime(wall, timeZone, { resolveTransitions: true });
  }
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)));
  return Number.isNaN(d.getTime()) || d.getUTCMonth() !== +m[2] - 1 ? undefined : d.toISOString();
}

// Nominal days follow the calendar across DST. Hours, minutes and seconds
// are added as elapsed time after resolving the resulting local date.
function calDavDueFromDuration(startProperty, duration, start) {
  const match = /^\+?P(?:(\d+)W|(?:(\d+)D)?(?:T(?=[0-9])(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?)$/i.exec(duration);
  if (!start || !match) return undefined;
  const [, weeks, days, hours, minutes, seconds] = match;
  const startValue = startProperty.value.trim();
  const allDay = !startValue.includes('T');
  if ((allDay && /T/i.test(duration)) || (hours && seconds && !minutes)) return undefined;
  const daysToAdd = Number(weeks || 0) * 7 + Number(days || 0);
  const elapsed = (Number(hours || 0) * 3600 + Number(minutes || 0) * 60 + Number(seconds || 0)) * 1000;
  if ((!daysToAdd && !elapsed) || !Number.isSafeInteger(daysToAdd) || !Number.isSafeInteger(elapsed)) return undefined;

  let base = start;
  if (daysToAdd) {
    const wall = new Date(icalDate(startValue));
    wall.setUTCDate(wall.getUTCDate() + daysToAdd);
    if (!Number.isFinite(wall.getTime()) || wall.getUTCFullYear() > 9999) return undefined;
    const shifted = wall.toISOString().slice(0, 19).replace(/[-:]/g, '');
    base = startValue.endsWith('Z') || allDay
      ? wall.toISOString()
      : icalDate(shifted, startProperty.params.TZID);
  }
  const due = new Date(Date.parse(base) + elapsed);
  return Number.isFinite(due.getTime()) && due.getUTCFullYear() <= 9999 ? due.toISOString() : undefined;
}

const priorityLabel = value => {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 9) return null;
  return n <= 4 ? 'priority:high' : n === 5 ? 'priority:medium' : 'priority:low';
};

// Each VTODO / VEVENT as { kind, props: { NAME: [{ params, value }] } }, and
// the calendar's own properties.
function components(lines, strict = false) {
  const out = [];
  const calendar = {};
  const stack = [];
  let calendars = 0;
  for (const line of lines) {
    const { name, params, value } = contentLine(line);
    if (name === 'BEGIN') {
      const kind = value.toUpperCase();
      if (strict && stack.length === 0 && (kind !== 'VCALENDAR' || ++calendars !== 1)) {
        throw new Error('Invalid CalDAV calendar resource.');
      }
      stack.push({ kind, props: {} });
      continue;
    }
    if (name === 'END') {
      const done = stack.pop();
      if (strict && done?.kind !== value.toUpperCase()) throw new Error('Invalid CalDAV task component.');
      if (done && (done.kind === 'VTODO' || done.kind === 'VEVENT')) {
        if (strict && out.length >= MAX_ICS_COMPONENTS) throw new Error('Too many CalDAV tasks.');
        if (out.length < MAX_ICS_COMPONENTS) out.push(done);
      }
      continue;
    }
    const top = stack[stack.length - 1];
    if (!top) continue;
    if (top.kind === 'VCALENDAR') calendar[name] = value;
    // A VALARM inside a task belongs to the alarm, not the task.
    if (top.kind !== 'VTODO' && top.kind !== 'VEVENT') continue;
    (top.props[name] = top.props[name] || []).push({ params, value });
  }
  if (strict && stack.length) throw new Error('Incomplete CalDAV task component.');
  return { items: out, calendar };
}

export function parseICalendar(text, { name, strictTodos = false } = {}) {
  const documents = strictTodos ? text : [String(text == null ? '' : text)];
  const items = [];
  let calendar = {};
  let length = 0;
  const seriesWithOverrides = new Set();
  for (const source of documents) {
    length += source.length;
    if (length > MAX_ICS_LENGTH) throw new Error('iCalendar file is too large');
    if (!/BEGIN:VCALENDAR/i.test(source)) throw new Error('Not an iCalendar file: no BEGIN:VCALENDAR');
    const decoded = components(unfold(source), strictTodos);
    if (strictTodos) {
      const masters = decoded.items.filter(item => !item.props['RECURRENCE-ID']);
      const uid = masters[0]?.props.UID?.[0]?.value;
      if (masters.length !== 1 || !uid || decoded.items.some(item =>
        item.kind !== 'VTODO' || item.props.UID?.length !== 1 || item.props.UID[0].value !== uid)) {
        throw new Error('CalDAV resource did not contain one task UID and its occurrences.');
      }
      if (items.length + decoded.items.length > MAX_ICS_COMPONENTS) throw new Error('Too many CalDAV tasks.');
      if (decoded.items.length > 1) seriesWithOverrides.add(masters[0]);
    }
    calendar = decoded.calendar;
    items.push(...decoded.items);
  }
  const unsupported = [];
  const tasks = [];
  const byUid = new Map();
  let repeats = 0;
  for (const [index, item] of items.entries()) {
    const one = key => (item.props[key] && item.props[key][0]) || null;
    const value = key => (one(key) ? one(key).value : '');
    const status = value('STATUS').toUpperCase();
    const isTodo = item.kind === 'VTODO';
    if (strictTodos && one('RECURRENCE-ID')) continue;
    let column = 'Events';
    if (isTodo) {
      column = { 'IN-PROCESS': 'In Progress', COMPLETED: 'Done', CANCELLED: 'Cancelled' }[status] || 'To Do';
    } else if (status === 'CANCELLED') column = 'Cancelled';
    const recurrenceExceptions = strictTodos && (seriesWithOverrides.has(item) || one('EXDATE') || one('RDATE'));
    const rule = one('RRULE');
    const recurrence = rule && !recurrenceExceptions ? recurrenceFromRRule(rule.value) : null;
    if (recurrenceExceptions) {
      unsupported.push({ path: `/VCALENDAR/VTODO/${index}/recurrence`,
        reason: 'CalDAV recurrence exceptions require a calendar schedule. The series was imported as one card.' });
    } else if (rule && !recurrence) repeats += 1;
    const tags = (item.props.CATEGORIES || []).flatMap(p => textList(p.value));
    const priority = priorityLabel(value('PRIORITY'));
    if (priority) tags.push(priority);
    const extra = [value('LOCATION') && `Location: ${unescape(value('LOCATION'))}`, value('URL') && unescape(value('URL'))]
      .filter(Boolean);
    const description = [unescape(value('DESCRIPTION')).trim(), ...extra].filter(Boolean).join('\n\n');
    const uid = value('UID');
    if (strictTodos && (!uid.trim() || uid.length > 255 || /[\x00-\x1f\x7f]/.test(uid) || byUid.has(uid))) {
      throw new Error('CalDAV returned a task with a missing or duplicate UID.');
    }
    const date = key => icalDate(value(key), strictTodos ? one(key)?.params.TZID : undefined);
    const start = date('DTSTART');
    let due = date(isTodo ? 'DUE' : 'DTEND');
    if (strictTodos && ((one('DTSTART') && !start) || (one('DUE') && !due))) {
      throw new Error('CalDAV returned an invalid task date.');
    }
    if (strictTodos && one('DURATION')) {
      if (one('DUE') || item.props.DURATION.length !== 1) {
        throw new Error('CalDAV returned conflicting task due dates.');
      }
      due = calDavDueFromDuration(one('DTSTART'), value('DURATION'), start);
      if (!due) throw new Error('CalDAV returned an invalid task duration.');
    }
    const task = {
      ref: uid || `ics-${index}`,
      ...(strictTodos ? { externalId: uid } : {}),
      title: unescape(value('SUMMARY')).trim() || (isTodo ? 'Untitled task' : 'Untitled event'),
      description,
      column_name: column,
      swimlane_name: 'Default',
      date_started: start,
      date_due: due || (isTodo ? undefined : start),
      date_end: isTodo && status === 'COMPLETED' ? date('COMPLETED') || date('LAST-MODIFIED') : undefined,
      date_creation: date('CREATED') || date('DTSTAMP'),
      due_complete: isTodo && status === 'COMPLETED' ? true : undefined,
      tags: [...new Set(tags)],
      ...(recurrence ? { recurrence } : {}),
    };
    const related = one('RELATED-TO');
    if (isTodo && related && (!related.params.RELTYPE || related.params.RELTYPE.toUpperCase() === 'PARENT')) {
      task.parent_ref = related.value;
    }
    if (uid) byUid.set(uid, task);
    tasks.push(task);
  }
  if (items.length >= MAX_ICS_COMPONENTS) {
    unsupported.push({ path: '/VCALENDAR', reason: `only the first ${MAX_ICS_COMPONENTS} tasks and events are imported` });
  }
  if (repeats) {
    unsupported.push({ path: '/VCALENDAR/RRULE', reason: `${repeats} item(s) repeat other than daily, weekly or monthly, and are imported once, at their first date` });
  }
  // A parent that is not in the file is no parent.
  for (const task of tasks) if (task.parent_ref && !byUid.has(task.parent_ref)) delete task.parent_ref;
  const used = new Set(tasks.map(t => t.column_name));
  return {
    board: { name: name || unescape(calendar['X-WR-CALNAME'] || '').trim() || 'Imported calendar' },
    columns: ICAL_LISTS.filter(list => used.has(list) || list === 'To Do').map(title => ({ title })),
    swimlanes: [{ name: 'Default' }],
    tasks,
    warnings: [],
    unsupported,
  };
}
