import { Meteor } from 'meteor/meteor';
import { check } from 'meteor/check';
import EventLog from '/models/eventLog';
import { requireAdmin, jobLabels } from '/server/lib/maintenance';
const { isoDay, calendarRange, DAY } = require('/models/lib/problemSchedule');

Meteor.startup(async () => {
  await EventLog.rawDatabase().collection('problemDays').createIndex({ at: 1 });
});

function details(row) {
  const at = row.startedAt || row.at;
  const finished = row.finishedAt || row.finished;
  let status = row.status;
  if (status === 'running' && Date.now() - at.getTime() >= DAY) status = 'failed';
  if (status === 'failed') status = 'problems-filter-failed';
  if (status === 'success') status = 'completed';
  const detail = [row.severity, row.category, row.bleed, row.action, row.source,
    row.api, row.username, row.ip, row.detail, row.message, row.trigger,
    finished && (finished - at) / 1000 + ' s'].filter(Boolean).join(' · ');
  return { at, status, detail, labels: row.job ? jobLabels(row.job) : [] };
}

Meteor.methods({
  async problemsCalendar(anchor, view, offset) {
    check(anchor, String);
    check(view, String);
    check(offset, Number);
    await requireAdmin(this);
    if (!/^\d{4}-\d\d-\d\d$/.test(anchor) || !Number.isFinite(Date.parse(anchor))
      || isoDay(new Date(anchor)) !== anchor || !['day', 'week', 'month', 'year'].includes(view)
      || !Number.isSafeInteger(offset) || offset < 0 || offset > 2147483500) throw new Meteor.Error('invalid-calendar-range');

    const { start, end } = calendarRange(anchor, view);
    const db = EventLog.rawDatabase();
    const range = { $gte: start, $lt: end };
    const days = new Map();
    const events = [];
    const day = view === 'day';
    const pageSize = 100;
    // Large views receive only counts. Day pages merge four ordered, indexed
    // sources and return just the selected page of admin-only details.
    const sources = [
      ['eventlog', 'at', { dailySummary: { $ne: true } }],
      ['problemDays', 'at', {}],
      ['dailyJobRuns', 'at', {}, 'maintenance'],
      ['backupRuns', 'startedAt', {}, 'backup'],
    ];
    for (const [collection, field, selector, kind] of sources) {
      const projection = day ? { actors: 0, opts: 0, file: 0 }
        : { [field]: 1, stream: 1, count: 1, firstAt: 1 };
      const cursor = db.collection(collection).find({ ...selector, [field]: range }, { projection });
      if (day) cursor.sort({ [field]: 1, _id: 1 }).limit(offset + pageSize + 1);
      for await (const row of cursor) {
        const stream = kind || row.stream;
        const key = isoDay(row[field]);
        // A pre-upgrade summary spanning days only proves one occurrence on
        // its last date. Never assign its lifetime total to that day.
        const count = row.firstAt && isoDay(row.firstAt) !== key ? 1 : row.count || 1;
        if (day) {
          events.push({ stream, count, ...details(row) });
        } else {
          if (!days.has(key)) days.set(key, new Map());
          const counts = days.get(key);
          counts.set(stream, (counts.get(stream) || 0) + count);
        }
      }
    }
    events.sort((a, b) => a.at - b.at);
    return {
      days: Object.fromEntries([...days].map(([key, counts]) => [key, Object.fromEntries(counts)])),
      events: events.slice(offset, offset + pageSize),
      more: events.length > offset + pageSize,
    };
  },
});
