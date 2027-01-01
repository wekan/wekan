'use strict';

const { dayKey } = require('./calendarMode');

// FullCalendar 5 stores wall-clock fields in UTC markers. Keep them there
// while clipping spans to the visible year and respecting exclusive ends.
function eventsByDay({ dateProfile, eventStore }) {
  const { start, end } = dateProfile.currentRange;
  const days = new Map();
  for (const { range, defId } of Object.values(eventStore.instances)) {
    const day = new Date(Math.max(start, range.start));
    day.setUTCHours(0, 0, 0, 0);
    for (; day < end && day < range.end; day.setUTCDate(day.getUTCDate() + 1)) {
      const key = day.toISOString().slice(0, 10);
      if (!days.has(key)) days.set(key, []);
      days.get(key).push(eventStore.defs[defId]);
    }
  }
  return days;
}

function yearTable({ start, end, calendar = 'gregory', locale, monthLabel, days, open }) {
  let language = (locale || 'en').replace(/_/g, '-').split('@')[0];
  try { Intl.getCanonicalLocales(language); } catch (error) { language = 'en'; }
  const format = options => new Intl.DateTimeFormat(language, { calendar, ...options });
  const month = format({ month: 'long' });
  const weekday = format({ weekday: 'short' });
  const full = format({ dateStyle: 'full' });
  const number = new Intl.NumberFormat(language);
  const fields = new Intl.DateTimeFormat('en', { calendar, day: 'numeric', month: 'long' });
  const today = dayKey(new Date());
  const table = document.createElement('table');
  table.className = 'calendar-year';
  const header = table.createTHead().insertRow();
  function heading(row, text, scope) {
    const cell = document.createElement('th');
    cell.scope = scope;
    cell.textContent = text;
    row.appendChild(cell);
    return cell;
  }
  heading(header, monthLabel, 'col');
  for (let i = 1; i <= 31; i++) heading(header, number.format(i), 'col');
  const body = table.createTBody();
  let row;
  function padRow(length) {
    while (row.cells.length < length) row.insertCell().className = 'is-unused';
  }
  for (const date = new Date(start); date < end; date.setDate(date.getDate() + 1)) {
    const day = Number(fields.formatToParts(date).find(part => part.type === 'day').value);
    const key = dayKey(date);
    const button = (cell, text, range) => {
      const node = document.createElement('button');
      node.type = 'button';
      node.textContent = text;
      node.onclick = () => open(range, key);
      cell.appendChild(node);
      return node;
    };
    if (!row || day === 1) {
      if (row) padRow(32);
      row = body.insertRow();
      button(heading(row, '', 'row'), month.format(date), 'month');
    }
    padRow(day);
    const cell = row.insertCell();
    if ([0, 6].includes(date.getDay())) cell.className = 'is-weekend';
    const short = weekday.format(date);
    const label = /^en(-|$)/i.test(language) ? short.slice(0, 2) : short;
    const node = button(cell, label, 'day');
    node.dataset.day = key;
    if (key === today) node.setAttribute('aria-current', 'date');
    const items = days.get(key) || [];
    node.title = [full.format(date), ...items.map(item => item.title)].join('\n');
    node.setAttribute('aria-label', node.title);
    if (items.length) {
      const badge = document.createElement('span');
      badge.textContent = number.format(items.length);
      node.appendChild(badge);
    }
  }
  if (row) padRow(32);
  return table;
}

module.exports = { eventsByDay, yearTable };
