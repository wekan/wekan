'use strict';
// WP-8 (models/lib/legalAcceptance.js): once a site administrator requires
// acceptance of the terms, a signed-in account sees only the acceptance dialog,
// the server refuses its other methods, and after accepting the app comes back
// with the accepted version recorded on the account. A new version of the
// terms asks again.
const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const { loginWithToken, navigateInApp } = require('../helpers/auth');

const save = (page, form) => page.evaluate(f => Meteor.callAsync('saveLegalPage', 'terms', f)
  .catch(e => `error: ${e.error} ${e.reason || e.message}`), form);
// Accepting reloads the page; wait until the new one is connected and signed in.
const ready = page => expect.poll(() => page.evaluate(() => typeof Meteor !== 'undefined'
  && Meteor.status().connected && !!Meteor.userId()).catch(() => false), { timeout: 30_000 }).toBe(true);
const callError = (page, name) => page.evaluate(n => Meteor.callAsync(n).then(() => null, e => e.error), name);

test('the terms must be accepted, and each new version again', { tag: '@site-wide' }, async ({ page, user }) => {
  db.updateOne('users', { _id: user.id }, { $set: { isAdmin: true }, $unset: { legalAcceptances: 1 } });
  db.deleteMany('legalPages', { _id: 'terms' });
  await loginWithToken(page, user.id, user.token);
  try {
    expect(await save(page, { enabled: true, title: 'Terms', body: 'Version one.', requireAcceptance: true })).toBe(1);

    await page.reload();
    const dialog = page.locator('.legal-acceptance-required');
    await expect(dialog).toBeVisible({ timeout: 20_000 });
    // Negative: until it is accepted, nothing else answers.
    expect(await callError(page, 'getLegalPagesForAdmin')).toBe('legal-acceptance-required');

    const submit = dialog.locator('.js-legal-accept-submit');
    await expect(submit).toBeDisabled();
    await dialog.locator('.js-legal-accept[data-page="terms"]').check();
    await submit.click();
    await expect(dialog).toHaveCount(0, { timeout: 20_000 });
    await expect.poll(() => db.findOne('users', { _id: user.id }).legalAcceptances?.terms?.version).toBe(1);
    await page.waitForLoadState('load');
    await ready(page);
    expect(await callError(page, 'getLegalPagesForAdmin')).toBe(null);

    // A new version of the text is asked for again.
    expect(await save(page, { enabled: true, title: 'Terms', body: 'Version two.', requireAcceptance: true })).toBe(2);
    expect(await callError(page, 'getLegalPagesForAdmin')).toBe('legal-acceptance-required');
    await page.reload();
    await expect(page.locator('.legal-acceptance-required')).toBeVisible({ timeout: 20_000 });
    // Negative: an old version is not accepted for the new one.
    expect(await page.evaluate(() => Meteor.callAsync('acceptLegalPages', [{ page: 'terms', version: 1 }])
      .then(() => null, e => e.error))).toBe('legal-page-changed');

    // Clean up through the server, so its cached requirement ends at once and
    // no later spec meets the dialog: accept, then stop requiring it.
    await page.evaluate(() => Meteor.callAsync('acceptLegalPages', [{ page: 'terms', version: 2 }]));
    await save(page, { enabled: false, title: 'Terms', body: 'Version two.', requireAcceptance: false });
  } finally {
    db.deleteMany('legalPages', { _id: 'terms' });
    db.updateOne('users', { _id: user.id }, { $set: { isAdmin: false }, $unset: { legalAcceptances: 1 } });
  }
});

test('Legal pages uses Admin Panel checkbox styling and saves publication', async ({ page, adminUser }) => {
  await loginWithToken(page, adminUser.id, adminUser.token);
  db.deleteMany('legalPages', { _id: 'privacy' });
  try {
    await page.evaluate(() => Meteor.callAsync('setLanguage', 'en'));
    await navigateInApp(page, '/admin/settings');
    await page.getByText('Legal pages', { exact: true }).click();
    const editor = page.locator('.legal-page-editor[data-page="privacy"]');
    const publish = editor.locator('.js-legal-enabled');
    const acceptance = editor.locator('.js-legal-require-acceptance');

    for (const checkbox of [publish, acceptance]) {
      await expect(checkbox).toBeVisible();
      await expect(checkbox).not.toBeChecked();
      await expect(checkbox).toHaveCSS('appearance', 'none');
      await expect(checkbox).toHaveCSS('width', '13px');
      await checkbox.focus();
      await checkbox.press('Space');
      await expect(checkbox).toBeChecked();
      await expect(checkbox).toHaveCSS('border-bottom-color', 'rgb(60, 181, 0)');
    }

    await acceptance.press('Space');
    await expect(acceptance).not.toBeChecked();
    await editor.locator('.js-legal-title').fill('Test privacy page');
    await editor.locator('.js-legal-body').fill('Privacy details.');
    await editor.locator('.js-legal-save').click();
    await expect.poll(() => db.findOne('legalPages', { _id: 'privacy' })?.enabled).toBe(true);
    await expect(publish).toBeChecked();
  } finally {
    db.deleteMany('legalPages', { _id: 'privacy' });
  }
});

test('the board Draggable toggle uses the same material checkbox', async ({ boardPage: page, board }) => {
  await page.evaluate(() => Popup.open('boardListSettings')({
    currentTarget: document.body, target: document.body, preventDefault() {}, stopPropagation() {},
  }));
  const checkbox = page.locator('.js-board-drag-setting[data-kind="list"]');
  await expect(checkbox).toBeChecked();
  await expect(checkbox).toHaveCSS('appearance', 'none');
  await expect(checkbox).toHaveCSS('border-bottom-color', 'rgb(60, 181, 0)');
  await checkbox.uncheck();
  await expect(checkbox).toHaveCSS('width', '13px');
  await expect.poll(() => db.findOne('boards', { _id: board.boardId })?.allowsListDragging).toBe(false);
});
