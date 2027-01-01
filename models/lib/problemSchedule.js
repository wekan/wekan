'use strict';

const DAY = 86400000;
const isoDay = date => date.toISOString().slice(0, 10);

function validSchedule({ enabled, frequency, time, weekday, monthday }) {
  return typeof enabled === 'boolean' && ['daily', 'weekly', 'monthly'].includes(frequency)
    && typeof time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(time)
    && Number.isInteger(weekday) && weekday >= 0 && weekday <= 6
    && Number.isInteger(monthday) && monthday >= 1 && monthday <= 31;
}

// Use the same calendar on every replica. Day 31 means the last day in shorter months.
function nextRun(schedule, after) {
  if (!schedule.enabled) return null;
  const date = new Date(isoDay(after) + 'T' + schedule.time + ':00Z');
  if (date <= after) date.setUTCDate(date.getUTCDate() + 1);
  if (schedule.frequency === 'weekly') {
    date.setUTCDate(date.getUTCDate() + (schedule.weekday - date.getUTCDay() + 7) % 7);
  } else if (schedule.frequency === 'monthly') {
    const target = new Date(date);
    target.setUTCMonth(date.getUTCMonth() + 1, 0);
    target.setUTCDate(Math.min(schedule.monthday, target.getUTCDate()));
    if (target >= date) return target;
    target.setUTCMonth(target.getUTCMonth() + 2, 0);
    target.setUTCDate(Math.min(schedule.monthday, target.getUTCDate()));
    return target;
  }
  return date;
}

function calendarRange(anchor, view, step = 0) {
  const start = new Date(anchor + 'T00:00:00Z');
  if (view === 'year') start.setUTCFullYear(start.getUTCFullYear() + step, 0, 1);
  if (view === 'month') start.setUTCMonth(start.getUTCMonth() + step, 1);
  if (view === 'week') start.setUTCDate(start.getUTCDate() - (start.getUTCDay() + 6) % 7 + step * 7);
  if (view === 'day') start.setUTCDate(start.getUTCDate() + step);
  const end = new Date(start);
  if (view === 'year') end.setUTCFullYear(start.getUTCFullYear() + 1);
  else if (view === 'month') end.setUTCMonth(start.getUTCMonth() + 1);
  else end.setUTCDate(start.getUTCDate() + (view === 'week' ? 7 : 1));
  return { start, end };
}

module.exports = { DAY, isoDay, validSchedule, nextRun, calendarRange };
