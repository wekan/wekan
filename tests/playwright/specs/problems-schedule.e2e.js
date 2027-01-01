'use strict';

const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const { loginWithToken, navigateInApp } = require('../helpers/auth');

test('only admins can change a schedule and inspect daily incidents', async ({ page, user, adminUser }) => {
  const id = 'notification-cleanup';
  const original = db.findOne('maintenanceSchedules', { _id: id }).schedule;
  const mark = 'schedule-' + Date.now();
  const day = '2024-02-29';
  await loginWithToken(page, user.id, user.token);
  const errors = await page.evaluate(async ({ id, original, day }) => Promise.all([
    Meteor.callAsync('eventLogHasProblems'),
    Meteor.callAsync('maintenanceStatus'),
    Meteor.callAsync('saveMaintenance', id, original),
    Meteor.callAsync('problemsCalendar', day, 'year', 0),
  ].map(p => p.then(() => 'ok', e => e.error))), { id, original, day });
  expect(errors).toEqual(Array(4).fill('not-authorized'));
  await loginWithToken(page, adminUser.id, adminUser.token);
  db.insertOne('eventlog', { _id: mark, stream: 'security', detail: mark, at: new Date(day + 'T13:02:01Z') });
  try {
    const invalid = await page.evaluate(({ id, original }) =>
      Meteor.callAsync('saveMaintenance', id, { ...original, time: '25:01' })
        .then(() => 'ok', error => error.error), { id, original });
    expect(invalid).toBe('invalid-schedule');
    await navigateInApp(page, '/admin/problems/maintenance');
    const job = page.locator('.problem-job').filter({ hasText: id });
    const checkbox = job.locator('input[name=enabled]');
    await expect(checkbox).toBeVisible();
    const [flag, areas] = await page.evaluate(() => Promise.all([
      Meteor.callAsync('eventLogHasProblems'), Meteor.callAsync('eventLogProblemAreas'),
    ]));
    expect(flag).toBe(areas.length > 0);
    await expect(page.locator('.admin-panel-tabs .problems.has-problems')).toHaveCount(flag ? 1 : 0);
    await job.locator('[name=frequency]').selectOption('weekly');
    await job.locator('[name=weekday]').selectOption('3');
    await job.locator('[name=frequency]').selectOption('monthly');
    await job.locator('[name=monthday]').fill('31');
    await job.locator('[name=time]').fill('23:42');
    await checkbox.uncheck();
    await job.locator('button[type=submit]').click();
    await expect(job.locator('[role=status]')).toHaveText('Saved.');
    expect(db.findOne('maintenanceSchedules', { _id: id })).toMatchObject({
      next: null, schedule: { frequency: 'monthly', monthday: 31, time: '23:42', enabled: false },
    });
    await navigateInApp(page, '/admin/problems/calendar');
    await page.locator('.problem-toolbar .js-date').fill(day);
    for (const [view, count] of [['year', 366], ['month', 29], ['week', 7]]) {
      await page.locator('.problem-toolbar [data-view="' + view + '"]').click();
      await expect(page.locator('.problem-grid .js-day')).toHaveCount(count);
      await expect(page.locator('[data-date="' + day + '"] .pc-security')).toBeVisible();
    }
    await page.locator('.problem-grid [data-date="' + day + '"]').click();
    await expect(page.locator('.problem-event').filter({ hasText: mark })).toContainText('13:02:01');
    await navigateInApp(page, '/admin/problems/maintenance');
    await expect(checkbox).not.toBeChecked();
    await expect(job.locator('[name=monthday]')).toHaveValue('31');
  } finally {
    db.deleteOne('eventlog', { _id: mark });
    await page.evaluate(({ id, original }) => Meteor.callAsync('saveMaintenance', id, original), { id, original });
  }
});
