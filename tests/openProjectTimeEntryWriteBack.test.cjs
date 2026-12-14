'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { openProjectTimeEntryPayload } = require('../models/lib/openProjectTimeEntryWriteBack');

const since = new Date('2026-12-01T10:00:00Z');
const entry = { source: 'manual', createdAt: new Date('2026-12-01T10:30:00Z'), date: '2026-11-30',
  hours: 1.25, note: 'Implement form', userId: 'private-local-user' };

test('OpenProject time entry payload uses the work package, activity and logged duration', () => {
  assert.deepEqual(openProjectTimeEntryPayload(entry, since, 42, 3), {
    spentOn: '2026-11-30', hours: 'PT1.25H', comment: { raw: 'Implement form' },
    _links: { entity: { href: '/api/v3/work_packages/42' }, activity: { href: '/api/v3/time_entries/activities/3' } },
  });
});

test('OpenProject time entry write-back ignores historical and generated rows', () => {
  for (const change of [{ source: 'legacy' }, { source: 'card' }, { createdAt: undefined }, { createdAt: new Date(0) }]) {
    assert.equal(openProjectTimeEntryPayload({ ...entry, ...change }, since, 42, 3), undefined);
  }
  assert.throws(() => openProjectTimeEntryPayload({ ...entry, hours: -1 }, since, 42, 3), /Hours/);
  assert.throws(() => openProjectTimeEntryPayload({ ...entry, date: '2026-11-31' }, since, 42, 3), /Invalid calendar date/);
  assert.throws(() => openProjectTimeEntryPayload(entry, since, 42, 0), /Invalid OpenProject/);
});

test('OpenProject time entry confirmation checks the target, date and duration', () => {
  const { confirmedOpenProjectTimeEntry } = require('../models/lib/openProjectTimeEntryWriteBack');
  const payload = openProjectTimeEntryPayload(entry, since, 42, 3);
  const saved = { _type: 'TimeEntry', id: 8, spentOn: payload.spentOn, hours: 'PT1H15M', comment: payload.comment, _links: payload._links };
  assert.equal(confirmedOpenProjectTimeEntry(saved, payload), '8');
  for (const change of [{ id: 0 }, { hours: 'PT1H' }, { hours: 'PT1H15M1S' }, { hours: 'bad' }, { comment: { raw: 'Edited remotely' } }, { spentOn: '2026-12-01' },
    { _links: { ...saved._links, entity: { href: '/api/v3/work_packages/43' } } },
    { _links: { ...saved._links, self: { href: '/api/v3/time_entries/9' } } }]) {
    assert.throws(() => confirmedOpenProjectTimeEntry({ ...saved, ...change }, payload), /did not confirm/);
  }
});

test('OpenProject confirms equivalent durations at the precision of logged hours', () => {
  const { confirmedOpenProjectTimeEntry } = require('../models/lib/openProjectTimeEntryWriteBack');
  const payload = openProjectTimeEntryPayload({ ...entry, hours: 1.2503 }, since, 42, 3);
  assert.equal(confirmedOpenProjectTimeEntry({
    ...payload, _type: 'TimeEntry', id: 8, hours: 'PT1H15M1S',
  }, payload), '8');
});

test('OpenProject compares against delivered values after a local edit', () => {
  const { openProjectTimeEntryBaseline, deliveredOpenProjectTimeEntryPayload } = require('../models/lib/openProjectTimeEntryWriteBack');
  const sent = { ...entry, openProjectTimeSentActivityId: 3 };
  const expected = openProjectTimeEntryPayload(sent, since, 42, 3);
  assert.deepEqual(deliveredOpenProjectTimeEntryPayload(sent, 42), expected);
  const edited = { ...sent, hours: 2, note: 'Local edit', openProjectTimeBaseline: openProjectTimeEntryBaseline(sent) };
  assert.deepEqual(deliveredOpenProjectTimeEntryPayload(edited, 42), expected);
});
