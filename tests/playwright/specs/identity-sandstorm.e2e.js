'use strict';
const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const { waitForMeteor } = require('../helpers/auth');
test.describe('Sandstorm trusted-proxy handshake', () => {
  test.skip(process.env.WEKAN_TEST_SANDSTORM !== '1', 'Requires isolated --sandstorm runner');
  for (const identity of ['alice', null]) test(`proxy identity and permissions: ${identity || 'anonymous'}`, async ({ page, context }) => {
    await context.route('**/.sandstorm-login', route => route.continue({ headers: {
      ...route.request().headers(), 'x-sandstorm-username': encodeURIComponent(identity ? 'Alice Sandstorm' : 'Anonymous'),
      'x-sandstorm-permissions': identity ? 'read,write' : 'read', 'x-sandstorm-session-id': 'fixture-session',
      ...(identity ? { 'x-sandstorm-user-id': 'fixture-sandstorm-alice', 'x-sandstorm-preferred-handle': 'alice' } : {}),
    } }));
    await page.goto('/'); await waitForMeteor(page);
    await expect.poll(() => page.evaluate(() => Meteor.sandstormUser())).toBeTruthy();
    const returned = await page.evaluate(() => ({ profile: Meteor.sandstormUser(), id: Meteor.userId() }));
    expect(returned.profile.id).toBe(identity ? 'fixture-sandstorm-alice' : null);
    expect(returned.profile.permissions).toEqual(identity ? ['read', 'write'] : ['read']);
    if (identity) {
      expect(returned.id).toBeTruthy();
      const user = db.findOne('users', { _id: returned.id });
      expect(user.services.sandstorm.id).toBe('fixture-sandstorm-alice'); expect(user.profile.fullname).toBe('Alice Sandstorm');
      db.cleanup({ userIds: [returned.id] });
    } else expect(returned.id).toBeNull();
  });
  test('unmatched proxy token cannot establish an identity', async ({ request }) => {
    const result = await request.post('/.sandstorm-login', { headers: { 'Content-Type': 'application/x-sandstorm-login-token', 'x-sandstorm-user-id': 'forged-unmatched' }, data: 'not-a-pending-ddp-token' });
    expect(result.status()).toBe(500);
    expect(await result.text()).toBe('Sandstorm login failed');
    expect(db.findOne('users', { 'services.sandstorm.id': 'forged-unmatched' })).toBeNull();
  });
  test('malformed proxy request does not disclose exception details', async ({ request }) => {
    const result = await request.post('/.sandstorm-login', {
      headers: { 'Content-Type': 'text/plain' }, data: 'private-request-marker',
    });
    expect(result.status()).toBe(500);
    expect(await result.text()).toBe('Sandstorm login failed');
  });
});

test('shared grain lists new boards for anonymous and signed-in readers', async ({ browser }) => {
  test.skip(process.env.WEKAN_TEST_SANDSTORM !== '1', 'Requires isolated --sandstorm runner');
  const pages = [];
  const userIds = [];
  const boardIds = [];
  async function visit(identity) {
    const page = await browser.newPage({ extraHTTPHeaders: { 'x-sandstorm-base-path': process.env.WEKAN_BASE_URL } });
    pages.push(page);
    await page.route('**/.sandstorm-login', route => route.continue({ headers: {
      ...route.request().headers(),
      'x-sandstorm-username': identity || 'Anonymous',
      'x-sandstorm-permissions': identity === 'grainowner' ? 'participate,configure' : '',
      ...(identity ? { 'x-sandstorm-user-id': identity, 'x-sandstorm-preferred-handle': identity } : {}),
    } }));
    await page.goto(process.env.WEKAN_BASE_URL + '/');
    await waitForMeteor(page);
    await expect.poll(() => page.evaluate(() => Meteor.sandstormUser())).toBeTruthy();
    const id = await page.evaluate(() => Meteor.userId());
    if (identity) userIds.push(id);
    else expect(id).toBeNull();
    return page;
  }
  try {
    const owner = await visit('grainowner');
    await owner.locator('.js-add-board').click();
    const form = owner.locator('form').filter({ has: owner.locator('.js-new-board-title') });
    await form.locator('.js-new-board-title').fill('Shared project');
    await form.locator('input[type=submit]').click();
    await expect(owner).toHaveURL(/\/b\/[^/]+\//);
    const sharedId = new URL(owner.url()).pathname.split('/')[2];
    boardIds.push(sharedId);
    expect(db.getBoard(sharedId).permission).toBe('public');
    const singleReader = await visit('singlereader');
    await expect(singleReader).toHaveURL(new RegExp('/b/' + sharedId + '/'));
    await expect(singleReader.locator('.board-canvas')).toBeVisible();

    for (const [title, permission] of [['Second project'], ['Private project', 'private']]) {
      const id = await owner.evaluate(payload =>
        Meteor.callAsync('createBoardWithInitialSwimlanes', payload),
      { title, slug: title.split(' ')[0].toLowerCase(), permission, swimlanes: [{ title: 'Default' }] });
      boardIds.push(id);
      expect(db.getBoard(id).permission).toBe(permission || 'public');
    }
    for (const identity of [null, 'grainreader']) {
      const page = await visit(identity);
      const list = page.locator(identity ? '.js-boards' : '.public-boards');
      await expect(list).toContainText('Shared project');
      await expect(list).toContainText('Second project');
      await expect(list).not.toContainText('Private project');
      await list.getByText('Shared project', { exact: true }).first().click();
      await expect(page).toHaveURL(new RegExp('/b/' + boardIds[0] + '/'));
      await expect(page.locator('.board-canvas')).toBeVisible();
    }
    expect(db.getBoard(boardIds[0]).members.map(m => m.userId)).toEqual([userIds[0]]);

    // Visiting doesn't grant membership. Add the signed-in visitor first,
    // then use their right-sidebar avatar to promote them on this board.
    await expect(singleReader.locator('.board-header-controls .js-change-visibility')).toHaveCount(0);
    const members = owner.locator('.board-sidebar [data-fold="members"]');
    if (!await members.isVisible()) await owner.locator('.js-toggle-page-sidebar').first().click();
    await expect(members).toBeVisible();
    if (await members.getAttribute('aria-expanded') === 'false') await members.click();
    const avatar = owner.locator('.board-sidebar .js-member[title*="singlereader"]');
    await expect(avatar).toHaveCount(0);
    await owner.locator('.js-manage-board-members').click();
    await owner.locator('.js-search-member-input').pressSequentially('singlereader');
    await owner.locator('.js-select-member').filter({ hasText: 'singlereader' }).click();
    await avatar.click();
    await owner.locator('.js-change-role').click();
    await owner.locator('.js-set-admin').click();
    await expect.poll(() => db.getBoard(sharedId).members.find(m => m.userId === userIds[1])?.isAdmin).toBe(true);
    await singleReader.reload();
    await singleReader.locator('.board-header-controls .js-change-visibility').click();
    await singleReader.locator('.js-select-visibility .fa-lock').click();
    await expect.poll(() => db.getBoard(sharedId).permission).toBe('private');
    expect(db.findOne('users', { _id: userIds[1] }).isAdmin).toBeFalsy();
    expect(db.getBoard(boardIds[1]).members.map(m => m.userId)).toEqual([userIds[0]]);
  } finally {
    for (const page of pages) await page.close();
    db.cleanup({ boardIds, userIds });
  }
});
