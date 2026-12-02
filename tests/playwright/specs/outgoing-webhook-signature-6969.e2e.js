'use strict';

const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const { loginWithToken, openBoard } = require('../helpers/auth');
const { holdSharedSetting } = require('../helpers/sharedSettingLock');

holdSharedSetting(test, 'webhooks-switch');

test('#6969: save and clear a write-only signing key and select changed fields', async ({ page, request, user, board }) => {
  const id = db.uid('hook');
  const selector = { _id: id };
  const secret = 'e2e-webhook-signing-secret';
  db.insertOne('integrations', { ...selector, boardId: board.boardId, userId: user.id,
    enabled: true, activities: ['all'], url: 'https://example.com/webhook', type: 'outgoing-webhooks', createdAt: new Date() });
  const auth = { headers: { Authorization: 'Bearer ' + user.token } };
  const url = '/api/boards/' + board.boardId + '/integrations/' + id;
  try {
    await loginWithToken(page, user.id, user.token);
    await openBoard(page, board.boardId, board.slug);
    async function openWebhooks() {
      const entry = page.locator('.pop-over .js-outgoing-webhooks');
      if (!(await entry.isVisible())) {
        const cog = page.locator('.board-sidebar .js-open-board-menu');
        if (!(await cog.isVisible())) await page.locator('.js-toggle-page-sidebar').first().click();
        await cog.click();
      }
      await entry.click();
    }
    await openWebhooks();
    const form = page.locator('.integration-form').filter({ has: page.locator('input[name="id"][value="' + id + '"]') });
    const input = form.locator('[name="signingSecret"]');
    await input.fill(secret);
    await form.locator('[name="changedField"][value="dates"]').check();
    await form.locator('[type="submit"]').click();
    await expect.poll(() => db.findOne('integrations', selector).signingSecret).toBe(secret);
    expect(db.findOne('integrations', selector).changedFields).toEqual(['dates']);
    const read = await request.get(url, auth);
    expect(read.status()).toBe(200);
    expect(await read.json()).not.toHaveProperty('signingSecret');
    const invalid = await request.put(url, { ...auth, data: { changedFields: ['unknown'] } });
    expect(invalid.status()).toBe(400);
    await expect(form).toBeHidden();
    await openWebhooks();
    await expect(input).toHaveValue('');
    await expect(form.locator('[name="changedField"][value="dates"]')).toBeChecked();
    await form.locator('[name="clearSigningSecret"]').check();
    await form.locator('[type="submit"]').click();
    await expect.poll(() => Object.hasOwn(db.findOne('integrations', selector), 'signingSecret')).toBe(false);
  } finally {
    db.deleteMany('integrations', selector);
  }
});
