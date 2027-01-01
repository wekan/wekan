'use strict';

const { csvLine } = require('./adminCsvExport');
const { DAY } = require('./problemSchedule');
const formats = ['csv', 'xlsx', 'pdf', 'ics', 'vcs'];
const scopes = ['board', 'multi', 'due', 'problems'];

function validScope({ scope, boardId }) {
  return scopes.includes(scope) && typeof boardId === 'string' &&
    (scope === 'board' || scope === 'due' ? /^[a-zA-Z0-9_-]{1,128}$/.test(boardId) : boardId === '');
}

function validRange(start, end) {
  return start instanceof Date && end instanceof Date && end > start && end - start <= 400 * DAY;
}

// Match the visible spans and separate Received, Due and End markers. IDs
// are independent of filtering, sorting and date changes during a refresh.
function cardEvents(card, start, end, dueOnly = false) {
  const events = [];
  const add = (kind, at, until) => {
    if (!(at instanceof Date) || !Number.isFinite(+at)) return;
    const span = until instanceof Date && until > at;
    if (at >= end || (span ? until <= start : at < start)) return;
    events.push({ id: card._id + '-' + kind, kind, title: card.title || '', at,
      end: span ? until : new Date(+at + 3600000) });
  };
  if (!dueOnly) {
    add('card-start', card.startAt, card.endAt);
    add('card-received', card.receivedAt);
    add('card-end', card.endAt);
  }
  add('card-due', card.dueAt);
  return events;
}

const stamp = date => date.toISOString().replace(/[-:]|\.\d{3}/g, '');
function property(name, value) {
  const text = String(value).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '')
    .replace(/\\/g, '\\\\').replace(/\r\n?|\n/g, '\\n').replace(/[,;]/g, '\\$&');
  let line = name + ':';
  let bytes = line.length;
  for (const char of text) {
    const n = Buffer.byteLength(char);
    if (bytes + n > 75) { line += '\r\n '; bytes = 1; }
    line += char;
    bytes += n;
  }
  return line;
}

function calendarText(events, vcs = false, now = new Date()) {
  const lines = ['BEGIN:VCALENDAR', vcs ? 'VERSION:1.0' : 'VERSION:2.0', 'PRODID:-//WeKan//Calendar//EN'];
  for (const event of events) {
    lines.push('BEGIN:VEVENT', property('UID', event.id + '@wekan'), 'DTSTART:' + stamp(event.at));
    if (!vcs) lines.push('DTSTAMP:' + stamp(now));
    if (event.end) lines.push('DTEND:' + stamp(event.end));
    lines.push(property('SUMMARY', event.title));
    if (event.detail) lines.push(property('DESCRIPTION', event.detail));
    lines.push('END:VEVENT');
  }
  return [...lines, 'END:VCALENDAR', ''].join('\r\n');
}

// Google Calendar's CSV importer recognizes these English column names.
function calendarRows(events) {
  const date = d => d ? [d.getUTCMonth() + 1, d.getUTCDate(), d.getUTCFullYear()].join('/') : '';
  const time = d => d ? d.toISOString().slice(11, 19) : '';
  return [['Subject', 'Start Date', 'Start Time', 'End Date', 'End Time', 'Description'],
    ...events.map(e => [e.title, date(e.at), time(e.at), date(e.end), time(e.end), e.detail || ''])];
}
const csv = events => calendarRows(events).map(csvLine).join('');
module.exports = { formats, validScope, validRange, cardEvents, calendarText, calendarRows, csv };
