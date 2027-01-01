'use strict';

const assert = require('node:assert/strict');
const { calendarText, calendarRows, cardEvents, csv, validRange, validScope } = require('../models/lib/calendarDelivery');
const { permits, exportKind, importKind } = require('../models/lib/transferPolicy');
const { calendarModeDays, shiftAnchor } = require('../models/lib/calendarMode');
const { ADMIN_PAGES, groupAdminItems } = require('../models/lib/adminUrls');

const start = new Date('2024-02-29T00:00Z');
const end = new Date('2024-03-01T00:00Z');
assert(validRange(start, end));
assert(!validRange(end, start));
assert(!validRange(start, new Date('2026-01-01')));
assert(!validScope({ scope: 'multi', boardId: 'private' }));
assert(!validScope({ scope: 'board', boardId: '../private' }));
assert(validScope({ scope: 'board', boardId: 'abc-123' }));
const card = { _id: 'abc', title: '=Formula,\r\nEND:VEVENT\n' + '語🗓'.repeat(60),
  startAt: new Date(+start - 1), dueAt: start, receivedAt: end, endAt: end };
const events = cardEvents(card, start, end);
assert.deepEqual(events.map(e => e.kind), ['card-start', 'card-due']);
assert.equal(cardEvents(card, start, end, true).length, 1);
const text = calendarText(events);
assert(text.includes('DTSTART:20240229T000000Z'));
assert(text.includes('VERSION:2.0'));
assert.equal(text.split('\r\n').filter(l => l === 'END:VEVENT').length, 2);
assert(text.split('\r\n').every(l => Buffer.byteLength(l) <= 75));
assert(text.replace(/\r\n /g, '').includes('語🗓'.repeat(60)));
assert(calendarText(events, true).includes('VERSION:1.0'));
assert(csv(events).includes("\u0022'=Formula"));
assert.equal(calendarRows(events)[2][1], '2/29/2024');
const day = calendarModeDays({ anchor: new Date(2024, 1, 29), range: 'day' });
assert.equal(day.weeks.flat().length, 1);
assert.equal(day.end.getDate(), 1);
assert.deepEqual(shiftAnchor(day.start, 'day', 1), day.end);

const user = { _id: 'a' };
const settings = { transferRules: { calendarExport: { mode: 'users', ids: ['a'] },
  reports: { mode: 'admins' }, calendarImport: { mode: 'none' } } };
assert(permits(settings, 'feed', user));
assert(!permits(settings, 'feed', { _id: 'b' }));
assert(!permits(settings, 'feed', null));
assert(!permits(settings, 'feed', { ...user, loginDisabled: true }));
assert(!permits(settings, 'reports', user));
assert(permits(settings, 'reports', { isAdmin: true }));
assert(!permits(settings, importKind('ical'), user));
assert(permits(settings, importKind('trello'), user));
assert(!permits({ ...settings, disableAllExport: true }, 'feed', user));
assert(!permits(settings, '__proto__', user));
assert.equal(exportKind('/api/boards/a/calendar.ics'), 'feed');
assert.equal(exportKind('/api/export-all-boards/json'), 'allBoards');
assert.equal(exportKind('/admin-download/problem-logs/id'), 'reports');
settings.transferRules.export = { mode: 'none' };
assert(!permits(settings, 'calendarExport', user));
for (const [page, { panes }] of Object.entries(ADMIN_PAGES)) {
  const ids = Object.values(panes);
  const items = ids.map(id => ({ id })).reverse();
  const grouped = groupAdminItems(page, items);
  assert.deepEqual(grouped.filter(row => row.id).map(row => row.id), ids);
  assert(grouped.filter(row => row.heading).length >= 3);
  assert.deepEqual(groupAdminItems(page, [items[0]]), [items[0]]);
  assert.deepEqual(groupAdminItems(page, []), []);
}
console.log('Calendar delivery, permissions and grouped menus passed');
