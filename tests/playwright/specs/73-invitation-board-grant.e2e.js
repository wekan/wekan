'use strict';
const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const { loginWithToken, waitForMeteor } = require('../helpers/auth');
const BASE_URL = process.env.WEKAN_BASE_URL || 'http://localhost:3000';
test('domain-approved inviter cannot grant a foreign private board', { tag: '@site-wide' }, async ({ page, user, user2 }) => {
  const victim = db.seedBoard({ ownerId: user2.id, cardTitlesPerList: [['Private card']] });
  const settings = db.findOne('settings', {});
  const invitee = `board-grant-${Date.now()}@example.invalid`;
  db.updateOne('settings', { _id: settings._id }, { $set: { disableRegistration: true, mailDomainName: user.email.slice(user.email.indexOf('@')) } });
  try {
    await page.goto(`${BASE_URL}/sign-in`);
    await waitForMeteor(page);
    await loginWithToken(page, user.id, user.token);
    const result = await page.evaluate(async ({ email, boardId }) => {
      try { await window.Meteor.callAsync('sendInvitation', [email], [boardId]); return 'unexpected-success'; }
      catch (error) { return error.error; }
    }, { email: invitee, boardId: victim.boardId });
    expect(result).toBe('not-allowed');
    expect(db.find('invitation_codes', { email: invitee })).toHaveLength(0);
  } finally {
    const $set = {}, $unset = {};
    for (const key of ['disableRegistration', 'mailDomainName']) {
      if (Object.prototype.hasOwnProperty.call(settings, key)) $set[key] = settings[key];
      else $unset[key] = '';
    }
    db.updateOne('settings', { _id: settings._id }, { ...Object.keys($set).length && { $set }, ...Object.keys($unset).length && { $unset } });
    db.deleteMany('invitation_codes', { email: invitee });
    db.cleanup({ boardIds: [victim.boardId] });
  }
});

test('domain-approved inviter cannot re-issue another inviter pending grant', { tag: '@site-wide' }, async ({ page, user, user2 }) => {
  const invitee = `other-inviter-${Date.now()}@example.invalid`;
  const settings = db.findOne('settings', {});
  const originalBoardId = db.uid('other-inviter-board');
  db.insertOne('invitation_codes', {
    _id: db.uid('other-inviter-code'),
    code: 'AbCdEfGhIjKlMnOpQrStUvWx',
    email: invitee,
    authorId: user2.id,
    boardsToBeInvited: [originalBoardId],
    valid: true,
    createdAt: new Date(),
    modifiedAt: new Date(),
  });
  db.updateOne('settings', { _id: settings._id }, { $set: { disableRegistration: true, mailDomainName: user.email.slice(user.email.indexOf('@')) } });
  try {
    await page.goto(`${BASE_URL}/sign-in`);
    await waitForMeteor(page);
    await loginWithToken(page, user.id, user.token);
    const result = await page.evaluate(async (email) => {
      try { await window.Meteor.callAsync('sendInvitation', [email], []); return 'unexpected-success'; }
      catch (error) { return error.error; }
    }, invitee);
    expect(result).toBe('not-allowed');
    const unchanged = db.find('invitation_codes', { email: invitee });
    expect(unchanged).toHaveLength(1);
    expect(unchanged[0].authorId).toBe(user2.id);
    expect(unchanged[0].boardsToBeInvited).toEqual([originalBoardId]);
  } finally {
    const $set = {}, $unset = {};
    for (const key of ['disableRegistration', 'mailDomainName']) {
      if (Object.prototype.hasOwnProperty.call(settings, key)) $set[key] = settings[key];
      else $unset[key] = '';
    }
    db.updateOne('settings', { _id: settings._id }, { ...Object.keys($set).length && { $set }, ...Object.keys($unset).length && { $unset } });
    db.deleteMany('invitation_codes', { email: invitee });
  }
});
