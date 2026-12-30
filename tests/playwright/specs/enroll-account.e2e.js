'use strict';

const { randomBytes } = require('node:crypto');
const { test, expect } = require('../fixtures');
const db = require('../helpers/db');

test('an invitation sets the password and keeps the new session (#7086)', async ({ page, user }) => {
  const token = randomBytes(32).toString('base64url');
  const account = () => db.findOne('users', { _id: user.id });
  const oldSession = account().services.resume.loginTokens[0].hashedToken;
  db.updateOne('users', { _id: user.id }, { $set: {
    'emails.0.verified': false,
    'services.password.enroll': { token, email: user.email, when: new Date(), reason: 'enroll' },
  } });

  async function submit(linkToken) {
    await page.goto('./enroll-account/' + linkToken);
    await page.locator('#at-field-password').fill('Invite-7086-password!');
    await page.locator('#at-field-password_again').fill('Invite-7086-password!');
    await page.locator('#at-btn').click();
  }

  await submit(token + 'bad');
  await expect(page.getByText(/Token expired/i).first()).toBeVisible();
  expect(account().services.password.enroll.token).toBe(token);
  expect(account().emails[0].verified).toBe(false);

  await submit(token);
  await expect.poll(() => page.evaluate(() => Meteor.userId())).toBe(user.id);
  const enrolled = account();
  expect(enrolled.emails[0].verified).toBe(true);
  expect(enrolled.services.password.enroll).toBeUndefined();
  expect(enrolled.services.password.bcrypt || enrolled.services.password.argon2).toBeTruthy();
  expect(enrolled.services.resume.loginTokens).toHaveLength(1);
  expect(enrolled.services.resume.loginTokens[0].hashedToken).not.toBe(oldSession);
});
