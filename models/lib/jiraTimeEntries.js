'use strict';

// Jira's worklog entries (models/lib/jiraIssueExtras.js `worklogs`) as WeKan
// time entries (models/timeEntries.js): one per entry, with its day, hours,
// who logged it when that person is mapped - otherwise their name begins the
// note - and its comment. Time spent the entries do not account for is one
// undated 'legacy' entry, the way server/timeEntries.js keeps time spent
// before entries were kept, so the entries always add up to the card's
// spentTime.
//
// Pure, no Meteor: tests/jiraServerImport.test.cjs.

const { MAX_HOURS, sumHours } = require('./timeEntries');
const { validJiraResolutionTimestamp } = require('./jiraSyncTextFields');

const round = n => Math.round(n * 10000) / 10000;

function jiraTimeEntries(worklogs, members = {}, spentTime) {
  const entries = [];
  for (const w of Array.isArray(worklogs) ? worklogs : []) {
    if (!w || !Number.isSafeInteger(w.seconds) || w.seconds <= 0) continue;
    // Round the reported total, not each worklog's contribution.
    const hours = w.seconds / 3600;
    if (!(hours > 0) || hours > MAX_HOURS) continue;
    const userId = (w.author && members[w.author]) || null;
    const who = !userId && (w.authorName || w.author);
    const note = [who ? `${who}:` : '', w.note || ''].filter(Boolean).join(' ').slice(0, 500).trim();
    entries.push({
      hours,
      date: w.day || null,
      source: 'manual',
      ...(validJiraResolutionTimestamp(w.started) && w.started.slice(0, 10) === w.day
        ? { jiraStartedAt: w.started } : {}),
      ...(userId ? { userId } : {}),
      ...(note ? { note } : {}),
    });
  }
  const rest = round((Number.isFinite(spentTime) ? spentTime : 0) - sumHours(entries));
  if (entries.length && rest > 0.0001) entries.push({ hours: rest, date: null, source: 'legacy' });
  return entries;
}

function jiraWorklogStarted(entry) {
  return validJiraResolutionTimestamp(entry.jiraStartedAt) && entry.jiraStartedAt.slice(0, 10) === entry.date
    ? entry.jiraStartedAt : `${entry.date}T00:00:00.000+0000`;
}

module.exports = { jiraTimeEntries, jiraWorklogStarted };
