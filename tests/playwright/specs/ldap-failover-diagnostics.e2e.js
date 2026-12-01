'use strict';

const { test, expect } = require('../fixtures');
const { loginWithToken, navigateInApp } = require('../helpers/auth');

test('an admin can see the LDAP failover result from Problems (#6955)', async ({ page, adminUser }) => {
  await loginWithToken(page, adminUser.id, adminUser.token);
  await navigateInApp(page, '/admin/problems/summary');
  const button = page.locator('.js-ldap-test-connection');
  await expect(button).toBeVisible();

  await page.evaluate(() => {
    const call = Meteor.call;
    Meteor.call = function (method, ...args) {
      if (method !== 'ldap_test_connection') return call.call(this, method, ...args);
      return args.at(-1)(null, {
        connectionAttempts: [
          { url: 'ldap://first.example:389', answered: false },
          { url: 'ldap://second.example:389', answered: true },
        ],
      });
    };
  });

  await button.click();
  const result = page.locator('.ldap-test-success');
  await expect(result).toContainText('ldap://first.example:389 ✗');
  await expect(result).toContainText('ldap://second.example:389 ✓');
  await expect(page.locator('.js-ldap-sync-now')).toHaveCount(0);
});
