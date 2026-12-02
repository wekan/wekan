'use strict';

const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const { loginWithToken, navigateInApp } = require('../helpers/auth');
const BoardPage = require('../pages/BoardPage');

test('appearance saves localized plain-text comment hints and members cannot edit them', async ({ boardPage: page, browser, adminUser, board }) => {
  const saved = db.findOne('settings', {});
  const context = await browser.newContext();
  try {
    db.updateOne('settings', { _id: saved._id }, { $unset: { commentEditorHints: '' } });
    await new BoardPage(page).clickCard(board.listIds[0], 'Alpha Card');
    const hint = page.locator('.comment-editor-hint');
    await expect(hint).toHaveCount(0);

    const admin = await context.newPage();
    await loginWithToken(admin, adminUser.id, adminUser.token);
    await navigateInApp(admin, '/admin/settings/appearance');
    const form = admin.locator('.js-comment-editor-hint-form');
    const text = form.locator('#comment-editor-hint');
    const language = form.locator('#comment-editor-hint-language');
    const literal = '<b>Use **Markdown**</b>';
    await text.fill(literal);
    await form.locator('button[type="submit"]').click();
    await expect(hint).toHaveText(literal);
    await expect(hint.locator('b')).toHaveCount(0);
    await expect(page.locator('.js-new-comment-input')).toHaveAttribute('aria-describedby', 'comment-editor-hint-text');

    await language.selectOption('fi');
    await expect(text).toHaveValue('');
    await text.fill('Käytä Markdownia');
    await form.locator('button[type="submit"]').click();
    await expect.poll(() => db.findOne('settings', { _id: saved._id }).commentEditorHints.fi).toBe('Käytä Markdownia');
    await expect(hint).toHaveText(literal);
    await page.evaluate(() => Meteor.callAsync('setLanguage', 'fi'));
    await expect(hint).toHaveText('Käytä Markdownia');

    const denied = await page.evaluate(async () => {
      try { await Meteor.callAsync('setCommentEditorHint', 'fi', 'unauthorized'); }
      catch (error) { return error.error; }
    });
    expect(denied).toBe('error-notAuthorized');
    await text.fill('');
    await form.locator('button[type="submit"]').click();
    await expect(hint).toHaveText(literal);
  } finally {
    db.updateOne('settings', { _id: saved._id }, saved.commentEditorHints
      ? { $set: { commentEditorHints: saved.commentEditorHints } }
      : { $unset: { commentEditorHints: '' } });
    await context.close();
  }
});
