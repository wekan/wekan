'use strict';

const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const { calendarModeDays, shiftAnchor, dayKey } = require('../models/lib/calendarMode');
const { calendarBaseOptions } = require('../models/lib/calendarBaseOptions');

const anchor = new Date(2028, 1, 29);
const { start, end } = calendarModeDays({ anchor, range: 'year' });
assert.equal(dayKey(start), '2028-01-01');
assert.equal(dayKey(end), '2029-01-01');
assert.equal(dayKey(shiftAnchor(anchor, 'year', -1)), '2027-01-01');
assert.equal(dayKey(shiftAnchor(anchor, 'year', 1)), '2029-01-01');

global.window = new JSDOM('<div id="board"></div>').window;
global.document = window.document;
const options = calendarBaseOptions({ id: 'board', translate: key => key, locale: 'en' });
const view = options.views.calendarYear;
assert.equal(view.buttonText, 'Year');
const marker = date => new Date(date + 'T00:00:00Z');
const render = year => view.content({
  dateProfile: { currentRange: { start: marker(year + '-01-01'), end: marker((year + 1) + '-01-01') } },
  eventStore: {
    defs: { a: { title: '<b>Span</b>' }, b: { title: 'Due' } },
    instances: {
      a: { defId: 'a', range: { start: marker('2028-02-28'), end: marker('2028-03-01') } },
      b: { defId: 'b', range: { start: marker('2028-02-29'), end: marker('2028-03-01') } },
    },
  },
}).domNodes[0];

const table = render(2028);
assert.equal(table.rows.length, 13);
assert.equal(table.rows[0].cells[31].textContent, '31');
assert.ok([...table.rows].every(row => row.cells.length === 32));
assert.equal(table.querySelectorAll('[data-day]').length, 366);
assert.ok(table.rows[1].cells[1].classList.contains('is-weekend'));
const leap = table.rows[2].cells[29].firstChild;
assert.equal(leap.dataset.day, '2028-02-29');
assert.equal(leap.querySelector('span').textContent, '2');
assert.match(leap.title, /<b>Span<\/b>/);
assert.equal(table.querySelector('b'), null);
assert.equal(table.rows[3].cells[1].querySelector('span'), null, 'midnight end is exclusive');
assert.equal(table.rows[2].cells[30].firstChild, null);
const next = render(2029);
assert.equal(next.querySelectorAll('[data-day]').length, 365);
assert.equal(next.rows[2].cells[29].firstChild, null);
assert.equal(next.querySelector('span'), null);

let opened;
document.querySelector('#board')._wekanCalendar = { changeView(...args) { opened = args; } };
leap.click();
assert.deepEqual(opened, ['timeGridDay', '2028-02-29']);
table.rows[2].cells[0].firstChild.click();
assert.deepEqual(opened, ['dayGridMonth', '2028-02-01']);
console.log('Year view grid, navigation, leap days and event counts passed');
