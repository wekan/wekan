'use strict';
const { test, expect } = require('../fixtures');
const { loginWithToken, navigateInApp } = require('../helpers/auth');
const db = require('../helpers/db');
const { canonical, sha256 } = require('../../../models/lib/changeHistoryIntegrity');
const { planId } = require('../../../server/lib/activityNotificationPlan');
function seed(id, activity, recipients) {
  const activityHash = sha256(canonical(activity));
  const intentId = sha256(canonical(['activity-notification-intent', id]));
  if (recipients) {
    db.insertOne('activities', activity);
    const plan = { version: 1, activityId: id, activityHash, dispatchUserId: null, recipients };
    db.insertOne('activityNotificationPlans', { _id: planId(id), checksum: sha256(canonical(plan)), plan });
  }
  // Publish the pending intent last: the live recovery worker must not race
  // fixture setup and create a competing plan before our stored plan exists.
  db.insertOne('activityNotificationIntents', { _id: intentId, activityHash, version: 1, state: 'pending',
    activity, writerId: 'test-writer', dispatchUserId: null });
  return intentId;
}
// A seeded activity is dated NOW, not at the epoch. Since #6768 the one-second
// recovery scan cancels a pending notification older than
// ACTIVITY_NOTIFICATION_MAX_AGE_DAYS (7) as expired, and one failing for good
// (a disabled recipient, a missing activity) once it is past a 10-minute
// grace - so an intent dated new Date(1000) was cancelled before the page
// loaded, and every Pause/Cancel button was already disabled. That expiry is
// the intended behaviour; these tests are about the manual controls.
function recent() { return new Date(); }
function cleanup(ids) {
  db.deleteMany('activityNotificationIntents', { _id: { $in: ids.map(id => sha256(canonical(['activity-notification-intent', id]))) } });
  db.deleteMany('activityNotificationControls', { _id: { $in: ids.map(id => sha256(canonical(['activity-notification-intent', id]))) } });
  db.deleteMany('activityNotificationLeases', { _id: { $in: ids.map(id => sha256(canonical(['activity-notification-intent', id]))) } });
  db.deleteMany('activityNotificationPlans', { _id: { $in: ids.map(planId) } });
  db.deleteMany('activities', { _id: { $in: ids } });
  db.deleteMany('notificationEmailJobs', { eventId: { $in: ids } });
}
for (const language of ['st', 'en', 'haw']) {
test(`Recovery paginates pending activity summaries, disables orphan retries and denies ordinary users in ${language}`, async ({ page, adminUser, user }) => {
  const prefix = db.uid('activity-report') + '.*[x]', ids = [];
  try {
    for (let i = 0; i < 13; i++) {
      const id = `${prefix}-${i}`; ids.push(id);
      seed(id, { _id: id, activityType: 'createCard', boardId: prefix, createdAt: new Date(), privateContent: 'PRIVATE BODY' });
    }
    await loginWithToken(page, adminUser.id, adminUser.token);
    await page.evaluate(language => Meteor.callAsync('setLanguage', language), language);
    const strings = require(`../../../imports/i18n/data/${language}.i18n.json`);
    await navigateInApp(page, '/admin/problems/recovery');
    const panel = page.locator('.activity-notification-recovery-reports');
    await expect(panel).toContainText(strings['activity-recovery-heading']);
    await panel.locator('.js-table-page-search').fill(prefix);
    // The report is a snapshot taken when the search runs, and the live
    // one-second recovery worker leases each pending intent while it looks at
    // it: a search made during that lease shows "Delivery reservation active",
    // which is right, and keeps showing it. Search again until the snapshot
    // falls between leases (Firefox in EVERYTHING caught one).
    await expect(async () => {
      await panel.locator('.js-table-page-search').press('Enter');
      await expect(panel.locator('tbody tr')).toHaveCount(10, { timeout: 3000 });
      await expect(panel.locator('tbody tr').first()).toContainText(strings['activity-recovery-status-missing'], { timeout: 3000 });
    }).toPass({ timeout: 30000 });
    await expect(panel.locator('.js-retry-activity-notification').first()).toBeDisabled();
    await panel.locator('.js-table-page-next').click();
    await expect(panel.locator('tbody tr')).toHaveCount(3);
    const report = await page.evaluate(search => Meteor.callAsync('activityNotificationRecoveryReport', { search, page: 1 }), prefix);
    expect(report.total).toBe(13);
    expect(JSON.stringify(report)).not.toMatch(/PRIVATE|recipients|writerId|activityHash/);
    if (language === 'en') {
      const link = panel.locator('[data-dataset="activity-notification-recovery"]');
      await expect(link).toBeVisible();
      const url = await link.getAttribute('href');
      const exported = await page.request.get(url, {
        headers: { Authorization: `Bearer ${adminUser.token}` },
      });
      expect(exported.status()).toBe(200);
      const csv = await exported.text();
      expect(csv).toContain('intent id,activity id,board id,card id,created at,status,paused');
      for (const id of ids) expect(csv).toContain(id);
      expect(csv).not.toMatch(/PRIVATE|recipients|writerId|activityHash/);
      const denied = await page.request.get(url, {
        headers: { Authorization: `Bearer ${user.token}` },
      });
      expect(denied.status()).toBe(403);
    }
    await loginWithToken(page, user.id, user.token);
    const denied = await page.evaluate(async intentId => {
      const results = [];
      for (const [method, request] of [['activityNotificationRecoveryReport', { search: '', page: 1 }], ['retryActivityNotification', { intentId }], ['controlActivityNotificationRecovery', { intentId, paused: true, expectedRevision: 0, requestId: 'a'.repeat(32) }], ['cancelActivityNotificationRecovery', { intentId, expectedRevision: 0, requestId: 'b'.repeat(32) }]]) {
        try { await Meteor.callAsync(method, request); results.push('allowed'); } catch (error) { results.push(error.error); }
      }
      return results;
    }, sha256(canonical(['activity-notification-intent', ids[0]])));
    expect(denied).toEqual(['not-authorized', 'not-authorized', 'not-authorized', 'not-authorized']);
    expect(db.find('activities', { _id: { $in: ids } })).toHaveLength(0);
  } finally { cleanup(ids); }
});
}

test('manual retry delivers a stored plan once and removes completed work from the report', async ({ page, adminUser, user2 }) => {
  const id = db.uid('manual-activity');
  try {
    // A disabled recipient keeps automatic recovery from racing the manual UI.
    db.updateOne('users', { _id: user2.id }, { $set: { loginDisabled: true, 'profile.notifyOverrideEmail': true } });
    const intentId = seed(id, { _id: id, activityType: 'createCard', createdAt: recent(), modifiedAt: recent() },
      [{ userId: user2.id, tray: false, email: { userId: user2.id, eventId: id, boardId: null, cardId: null,
        language: 'en', subject: 'PRIVATE SUBJECT', html: 'PRIVATE BODY' } }]);
    await loginWithToken(page, adminUser.id, adminUser.token);
    await navigateInApp(page, '/admin/problems/recovery');
    const panel = page.locator('.activity-notification-recovery-reports');
    await panel.locator('.js-table-page-search').fill(id);
    await panel.locator('.js-table-page-search').press('Enter');
    await expect(panel.locator('tbody tr')).toHaveCount(1);
    const pause = panel.getByRole('button', { name: 'Pause delivery' });
    const resume = panel.getByRole('button', { name: 'Resume delivery' });
    const actionError = panel.locator('[role="alert"]');
    // A disabled recipient prevents delivery, but the sweeper can still
    // briefly hold the intent lease when the admin clicks Pause.
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await pause.click();
      await expect(resume.or(actionError)).toBeVisible();
      if (await resume.isVisible()) break;
      await expect(actionError).toHaveText('Another worker is handling this notification. Refresh and try again.');
    }
    await expect(panel).toContainText('Activity notification delivery is paused.');
    await expect(panel.locator('.js-retry-activity-notification')).toBeDisabled();
    const held = db.findOne('activityNotificationControls', { _id: intentId });
    expect(held.revision).toBe(1);
    await page.reload();
    await panel.locator('.js-table-page-search').fill(id);
    await panel.locator('.js-table-page-search').press('Enter');
    await expect(panel).toContainText('Activity notification delivery is paused.');
    await panel.locator('.js-control-activity-notification').click();
    await expect(panel.locator('.js-retry-activity-notification')).toBeEnabled();
    expect(db.findOne('activityNotificationControls', { _id: intentId }).revision).toBe(2);
    const stale = await page.evaluate(async request => {
      try { await Meteor.callAsync('controlActivityNotificationRecovery', request); return 'allowed'; }
      catch (error) { return error.error; }
    }, { intentId, paused: true, expectedRevision: 0, requestId: held.requestId });
    expect(stale).toBe('activity-recovery-control-conflict');
    expect(db.findOne('activityNotificationControls', { _id: intentId }).paused).toBe(false);
    await panel.locator('.js-retry-activity-notification').click();
    await expect(panel.locator('[role="alert"]')).toContainText('no longer permit delivery');
    expect(db.find('notificationEmailJobs', { eventId: id })).toHaveLength(0);
    db.updateOne('users', { _id: user2.id }, { $set: { loginDisabled: false } });
    // From here the one-second automatic recovery may take the intent too - the
    // disabled recipient no longer holds it back - and while it holds the lease
    // the row's Retry is disabled (Firefox under a full run: a 15 s click
    // timeout). Either way it must be delivered exactly ONCE, which is checked
    // below; the manual path itself was exercised by the denied retry above.
    try {
      await panel.locator('.js-retry-activity-notification').click({ timeout: 5_000 });
    } catch (error) {
      // The scan has it; the completion below is the proof either way.
    }
    await expect.poll(() => db.findOne('activityNotificationIntents', { _id: intentId })?.state).toBe('completed');
    await expect(panel.locator('tbody tr')).toHaveCount(0);
    expect(db.find('notificationEmailJobs', { eventId: id })).toHaveLength(1);
    const repeat = await page.evaluate(intentId => Meteor.callAsync('retryActivityNotification', { intentId }), intentId);
    expect(repeat.status).toBe('skipped');
    expect(db.find('notificationEmailJobs', { eventId: id })).toHaveLength(1);
    expect(db.findOne('activityNotificationPlans', { _id: planId(id) }).plan).toBeUndefined();
  } finally { cleanup([id]); }
});
test('cancellation requires confirmation, stops remaining delivery and cannot be resumed', async ({ page, adminUser, user2 }) => {
  const id = db.uid('cancel-activity'), orphan = db.uid('cancel-orphan');
  try {
    db.updateOne('users', { _id: user2.id }, { $set: { loginDisabled: true, 'profile.notifyOverrideEmail': true } });
    const intentId = seed(id, { _id: id, activityType: 'createCard', createdAt: recent(), modifiedAt: recent() },
      [{ userId: user2.id, tray: false, email: { userId: user2.id, eventId: id, boardId: null, cardId: null,
        language: 'en', subject: 'PRIVATE SUBJECT', html: 'PRIVATE BODY' } }]);
    const orphanIntent = seed(orphan, { _id: orphan, activityType: 'createCard', createdAt: recent(), modifiedAt: recent() });
    await loginWithToken(page, adminUser.id, adminUser.token);
    await navigateInApp(page, '/admin/problems/recovery');
    const panel = page.locator('.activity-notification-recovery-reports');
    await panel.locator('.js-table-page-search').fill(id);
    await panel.locator('.js-table-page-search').press('Enter');
    await expect(panel.locator('tbody tr')).toHaveCount(1);
    page.once('dialog', dialog => dialog.dismiss());
    await panel.locator('.js-cancel-activity-notification').click();
    expect(db.findOne('activityNotificationControls', { _id: intentId })).toBeNull();
    page.once('dialog', dialog => dialog.accept());
    await panel.locator('.js-cancel-activity-notification').click();
    await expect(panel).toContainText('Activity notification delivery is cancelled.');
    await expect(panel.locator('.js-control-activity-notification')).toBeDisabled();
    await expect(panel.locator('.js-retry-activity-notification')).toBeDisabled();
    db.updateOne('users', { _id: user2.id }, { $set: { loginDisabled: false } });
    const outcomes = await page.evaluate(async intentId => {
      const results = [];
      for (const [method, request] of [['retryActivityNotification', { intentId }],
        ['controlActivityNotificationRecovery', { intentId, paused: false, expectedRevision: 1, requestId: 'late-resume-request-1234' }]]) {
        try { await Meteor.callAsync(method, request); results.push('allowed'); } catch (error) { results.push(error.error); }
      }
      return results;
    }, intentId);
    expect(outcomes).toEqual(['activity-recovery-status-cancelled', 'activity-recovery-control-conflict']);
    expect(db.find('notificationEmailJobs', { eventId: id })).toHaveLength(0);
    const receipt = db.findOne('activityNotificationControls', { _id: intentId });
    const repeated = await page.evaluate(request => Meteor.callAsync('cancelActivityNotificationRecovery', request),
      { intentId, expectedRevision: 0, requestId: receipt.requestId });
    expect(repeated).toEqual({ revision: 1, paused: true, cancelled: true });
    await panel.locator('.js-table-page-search').fill(orphan);
    await panel.locator('.js-table-page-search').press('Enter');
    await expect(panel).toContainText('Original activity is missing');
    page.once('dialog', dialog => dialog.accept());
    await panel.locator('.js-cancel-activity-notification').click();
    await expect(panel).toContainText('Activity notification delivery is cancelled.');
    expect(db.findOne('activityNotificationControls', { _id: orphanIntent }).cancelled).toBe(true);
    expect(db.findOne('activityNotificationIntents', { _id: orphanIntent }).activity).toBeUndefined();
    expect(db.findOne('activityNotificationIntents', { _id: intentId }).activity).toBeUndefined();
    expect(db.findOne('activityNotificationPlans', { _id: planId(id) }).plan).toBeUndefined();
    expect(db.findOne('activityNotificationPlans', { _id: planId(orphan) }).cancelled).toBe(true);
    expect(db.findOne('activities', { _id: orphan })).toBeNull();
  } finally { cleanup([id, orphan]); }
});
