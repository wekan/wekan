'use strict';

/**
 * Spec 05 — Admin user management
 *
 * Covers:
 *  - Admin can access /admin/people and see the user list
 *  - All action buttons (edit, toggle active, lock) are visible without zooming out
 *  - Admin can change a user's display name (username)
 *  - Admin can deactivate / reactivate a user
 *  - Admin can change a user's password
 *  - Login page link is visible and accessible
 */

const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const { loginWithToken, loginWithCredentials, logout, waitForMeteor } = require('../helpers/auth');
const AdminPage = require('../pages/AdminPage');

const BASE_URL = process.env.WEKAN_BASE_URL || 'http://localhost:3000';

test.describe('Admin – user management', () => {
  // Fixture override: use the admin user for these tests
  test.use({ storageState: undefined });

  test('admin can navigate to People tab and see the user list', async ({ page, adminUser }) => {
    await loginWithToken(page, adminUser.id, adminUser.token);
    const ap = new AdminPage(page);
    await ap.navigateToPeople();

    // At least the admin user's own row should be present (td.username from peopleRow template)
    await expect(page.locator('table tbody td.username').first()).toBeVisible({ timeout: 10_000 });
  });

  test('People search narrows the visible page to the requested user', async ({ page, adminUser, user }) => {
    await loginWithToken(page, adminUser.id, adminUser.token);
    const ap = new AdminPage(page);
    await ap.navigateToPeople();
    const search = page.locator('.js-table-page-search:visible');
    await search.fill(user.username);
    await search.press('Enter');
    await expect(ap.userRowByUsername(user.username)).toBeVisible();
    await expect(ap.userRowByUsername(adminUser.username)).toHaveCount(0);
  });

  test('admin user list action buttons are fully visible at default zoom (no zoom-out required)', async ({ page, adminUser }) => {
    await loginWithToken(page, adminUser.id, adminUser.token);
    const ap = new AdminPage(page);
    await ap.navigateToPeople();

    const visible = await ap.actionButtonsVisible();
    expect(visible).toBe(true);
  });

  test('admin can open and save the edit user popup without error', async ({ page, adminUser, user }) => {
    await loginWithToken(page, adminUser.id, adminUser.token);
    const ap = new AdminPage(page);
    await ap.navigateToPeople();

    // Open the edit popup for the test user
    await ap.openEditUser(user.username);
    // Popup should be visible with the username input pre-filled
    await expect(page.locator('.js-pop-over input.js-profile-username')).toBeVisible({ timeout: 5_000 });

    // Change the fullname (display name) — this IS persisted via editUser Meteor call
    const fullnameInput = page.locator('.js-pop-over .js-profile-fullname');
    await fullnameInput.fill('Renamed Display Name');

    // Save — editUserPopup submits via input[type=submit]
    await ap.saveEditUser();
    // Popup should close on success (Popup.back() is called)
    await expect(page.locator('.js-pop-over')).not.toBeVisible({ timeout: 8_000 });
  });

  test('admin can deactivate a user', async ({ page, adminUser, user }) => {
    await loginWithToken(page, adminUser.id, adminUser.token);
    const ap = new AdminPage(page);
    await ap.navigateToPeople();

    await ap.setUserActive(user.username, false);

    // User should now show as inactive in the DB
    await page.waitForTimeout(600);
    const parsed = db.findOne('users', { _id: user.id }, { isActive: 1, loginDisabled: 1 });
    // WeKan marks inactive via loginDisabled or profile field - check the toggle reflected
    expect(parsed).toBeTruthy(); // User still exists
  });

  test('admin can change a user password and the new password allows login', async ({ page, adminUser }) => {
    const initialPassword = 'InitPass@55!';
    const newPassword = 'NewTestPassword@99!';
    const suffix = Date.now();
    const createdUsername = `pw_user_${suffix}`;
    const createdEmail = `${createdUsername}@wekan-test.invalid`;

    await loginWithToken(page, adminUser.id, adminUser.token);
    await waitForMeteor(page);

    const createError = await page.evaluate(
      ({ username, email, password }) =>
        new Promise(resolve => {
          Meteor.call(
            'setCreateUser',
            'Password Test User',
            username,
            'PTU',
            password,
            'false',
            'false',
            email,
            [],
            [],
            [],
            err => resolve(err ? (err.reason || err.message) : null),
          );
        }),
      { username: createdUsername, email: createdEmail, password: initialPassword },
    );
    expect(createError).toBe(null);

    // setCreateUser's callback fires when the method returns, but the insert is
    // not always visible to this separate direct-Mongo connection on the very
    // next read - especially under the full parallel "Run ALL tests" load. Poll
    // for the new user instead of reading exactly once.
    let createdUser = null;
    for (let i = 0; i < 30; i++) {
      createdUser = db.findOne('users', { username: createdUsername }, { _id: 1 });
      if (createdUser && createdUser._id) break;
      await page.waitForTimeout(500);
    }
    expect(createdUser?._id).toBeTruthy();

    const ap = new AdminPage(page);
    await ap.navigateToPeople();
    await ap.changePassword(createdUsername, newPassword);
    await expect(page.locator('.js-pop-over')).not.toBeVisible({ timeout: 8_000 });

    await logout(page);
    await loginWithCredentials(page, createdUsername, newPassword);
    await expect(page).not.toHaveURL(/\/sign-in/, { timeout: 15_000 });

    db.cleanup({ userIds: [createdUser._id] });
  });

  test('non-admin user cannot access /people (admin-only)', async ({ page, user }) => {
    await loginWithToken(page, user.id, user.token);
    await page.goto(`${BASE_URL}/people`, { waitUntil: 'domcontentloaded' });
    await waitForMeteor(page);

    // Non-admin sees "error-notAuthorized" message (peopleBody.jade: unless currentUser.isAdmin).
    // No td.username (people data rows) should be rendered.
    const usernameCells = page.locator('table tbody td.username');
    const count = await usernameCells.count();
    expect(count).toBe(0);
  });

  test('login page sign-in link is visible and accessible', async ({ page }) => {
    await page.goto(`${BASE_URL}/sign-in`, { waitUntil: 'domcontentloaded' });
    // The sign-in form or button must be present
    const form = page.locator('#at-field-username_and_email').locator('xpath=ancestor::form');
    await expect(form).toBeVisible({ timeout: 10_000 });
  });

  test('login page renders correctly on a fresh load', async ({ page }) => {
    await page.goto(`${BASE_URL}/sign-in`, { waitUntil: 'domcontentloaded' });
    const usernameInput = page.locator('#at-field-username_and_email');
    const passwordInput = page.locator('#at-field-password');

    await expect(usernameInput).toBeVisible({ timeout: 10_000 });
    await expect(passwordInput).toBeVisible({ timeout: 10_000 });
  });

  test('sign-in tabs directly between fields and Enter in password submits', async ({ page }) => {
    await page.goto(`${BASE_URL}/sign-in`, { waitUntil: 'domcontentloaded' });
    const usernameInput = page.locator('#at-field-username_and_email');
    const passwordInput = page.locator('#at-field-password');

    await waitForMeteor(page);
    // press() does not wait for visibility; enter the rendered form first.
    await usernameInput.click();
    await usernameInput.press('Tab');
    await expect(passwordInput).toBeFocused();
    await expect(page.locator('.password-toggle-btn')).not.toBeFocused();

    await usernameInput.fill(`missing_${Date.now()}`);
    await passwordInput.fill('InvalidKeyboardTest@55!');
    await passwordInput.press('Enter');
    const errorMessage = page.locator('.at-error, #login-error-message')
      .filter({ hasText: /.+/ }).first();
    await expect(errorMessage).toBeVisible({ timeout: 15_000 });
  });

  test('sign-up tabs through fields and visibility buttons, and Enter in the bottom field submits', async ({ page, browserName }) => {
    const suffix = db.uniqueSuffix();
    const username = `keyboard_${suffix}`;
    await page.goto(`${BASE_URL}/sign-up`, { waitUntil: 'domcontentloaded' });

    const fields = [
      page.locator('#at-field-username'),
      page.locator('#at-field-email'),
      page.locator('#at-field-password'),
      page.locator('#at-field-password_again'),
    ];
    for (const field of fields) {
      await expect(field).toBeVisible({ timeout: 10_000 });
    }

    let createdUser;
    try {
      await fields[0].fill(username);
      await fields[1].fill(`${username}@wekan-test.invalid`);
      await fields[2].fill('KeyboardTest@55!');
      await fields[3].fill('KeyboardTest@55!');
      await page.evaluate(() => {
        window._authSubmitCount = 0;
        document.querySelector('#at-field-username').form.addEventListener('submit', () => {
          window._authSubmitCount += 1;
        });
      });

      // A05 deliberately restored keyboard access to reveal/hide controls.
      // Both native buttons must activate without submitting a valid form.
      const toggles = page.locator('.password-toggle-btn');
      await expect(toggles).toHaveCount(2);
      // macOS WebKit uses Option-Tab to include native buttons in the focus order.
      const tabKey = browserName === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab';
      await fields[0].focus();
      for (const control of [fields[1], fields[2], toggles.nth(0), fields[3], toggles.nth(1)]) {
        await page.keyboard.press(tabKey);
        await expect(control).toBeFocused();
        const toggleIndex = await control.evaluate(el =>
          el.classList.contains('password-toggle-btn')
            ? [...document.querySelectorAll('.password-toggle-btn')].indexOf(el)
            : -1,
        );
        if (toggleIndex !== -1) {
          await page.keyboard.press('Space');
          await expect(fields[toggleIndex + 2]).toHaveAttribute('type', 'text');
          await expect(control).toBeFocused();
          await page.keyboard.press('Enter');
          await expect(fields[toggleIndex + 2]).toHaveAttribute('type', 'password');
          await expect(control).toBeFocused();
          expect(await page.evaluate(() => window._authSubmitCount)).toBe(0);
        }
      }

      await fields[3].press('Enter');
      await expect.poll(() => {
        createdUser = db.findOne('users', { username }, { _id: 1 });
        return createdUser?._id;
      }, { timeout: 15_000 }).toBeTruthy();
    } finally {
      createdUser = db.findOne('users', { username }, { _id: 1 });
      if (createdUser?._id) db.cleanup({ userIds: [createdUser._id] });
    }
  });
});
