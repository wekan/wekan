'use strict';

const { createHash } = require('node:crypto');
const { putWithRevision } = require('../helpers/restRevision');

const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const { loginWithToken, openBoard, navigateInApp } = require('../helpers/auth');

test('#6976: personal API tokens are opt-in, scoped, private and auditable', async ({ browser, page, request, user, adminUser, board }) => {
  const adminContext = await browser.newContext({ acceptDownloads: true });
  const admin = await adminContext.newPage();
  const previous = db.findOne('personalApiTokenPolicy', { _id: 'instance' });
  const other = db.seedBoard({ ownerId: user.id });
  const boardUrl = '/api/boards/' + board.boardId;
  const auth = secret => ({ headers: { Authorization: 'Bearer ' + secret } });
  const settings = admin.locator('.js-personal-api-token-policy');
  const configure = async (enabled, maxDays, allowCardAssignments = false) => {
    await settings.locator('[name=enabled]').setChecked(enabled);
    await settings.locator('[name=maxDays]').fill(String(maxDays));
    await settings.locator('[name=allowCardAssignments]').setChecked(allowCardAssignments);
    await settings.locator('button[type=submit]').click();
    await expect.poll(() => db.findOne('personalApiTokenPolicy', { _id: 'instance' })).toMatchObject({
      enabled, maxDays, allowCardAssignments,
    });
  };
  try {
    db.deleteOne('personalApiTokenPolicy', { _id: 'instance' });
    await loginWithToken(admin, adminUser.id, adminUser.token);
    await navigateInApp(admin, '/admin/settings/security');
    await expect(settings.locator('[name=enabled]')).not.toBeChecked();
    await expect(settings.locator('[name=allowCardAssignments]')).not.toBeChecked();
    await loginWithToken(page, user.id, user.token);
    await openBoard(page, board.boardId, board.slug);
    const mint = scope => page.evaluate(async ({ id, scope }) => Meteor.callAsync('personalApiTokens.create', {
      name: scope + ' dashboard', scope, expiresAt: new Date(Date.now() + 3600000), boards: [id],
    }), { id: board.boardId, scope });
    await expect(mint('read')).rejects.toThrow();
    await expect(page.evaluate(() => Meteor.callAsync('personalApiTokens.admin', 0))).rejects.toThrow();

    await configure(true, 7);
    await page.locator('.js-open-header-member-menu').first().click();
    await page.locator('.js-change-settings').click();
    await page.locator('.js-personal-api-tokens').click();
    const form = page.locator('.js-create-personal-api-token');
    await form.locator('[name=name]').fill('read dashboard');
    await form.locator('[name=boards]').fill(board.boardId);
    await form.locator('button[type=submit]').click();
    const display = page.locator('.pop-over textarea[readonly]');
    await expect(display).toHaveValue(/^wkp_[a-f0-9]{64}$/);
    const readToken = await display.inputValue();
    const writeToken = await mint('write');
    const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
    const cardUrl = boardUrl + '/lists/' + card.listId + '/cards/' + card._id;
    expect((await request.get(boardUrl, auth(readToken))).status()).toBe(200);
    expect((await request.get('/api/boards/' + other.boardId, auth(readToken))).status()).toBe(403);
    expect((await request.get('/api/users', auth(readToken))).status()).toBe(403);
    expect((await request.put(cardUrl, { ...auth(readToken), data: { title: 'Blocked' } })).status()).toBe(403);
    expect((await putWithRevision(request, cardUrl, { ...auth(writeToken), data: { title: 'Token edit' } })).status()).toBe(200);
    expect(db.findOne('cards', { _id: card._id }).title).toBe('Token edit');

    // The revision-aware edit reads the card before writing it.
    await expect.poll(() => db.find('personalApiTokenUsage', { userId: user.id })
      .map(row => row.action).sort()).toEqual(['Board', 'Card', 'Edit card']);
    const stored = db.find('personalApiTokens', { userId: user.id });
    expect(stored).toHaveLength(2);
    // Keep the lookup ID compatible with tokens already issued before this change.
    const expectedId = createHash('sha256').update(readToken).digest('hex');
    expect(stored.find(token => token.scope === 'read')._id).toBe(expectedId);
    expect(JSON.stringify(stored)).not.toContain(readToken);
    expect(JSON.stringify(stored)).not.toContain(writeToken);
    const data = await page.evaluate(() => Meteor.callAsync('personalApiTokens.list'));
    expect(data.tokens.every(token => token.publicId && !token._id)).toBe(true);
    await admin.locator('.js-refresh-personal-api-token-report').click();
    await expect(admin.locator('.table-page-table')).toContainText('Edit card');
    const downloadPromise = admin.waitForEvent('download');
    await admin.locator('.js-personal-api-token-csv').click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('personal-api-token-usage.csv');
    const stream = await download.createReadStream();
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    const csv = Buffer.concat(chunks).toString();
    expect(csv).toContain('IPv4,IPv6,Country');
    expect(csv).toContain('Edit card');
    expect(csv).not.toContain(writeToken);

    // #7020: an instance-wide policy applies to tokens that already exist.
    const cardsUrl = boardUrl + '/lists/' + card.listId + '/cards';
    const assignments = { members: [user.id], assignees: [user.id] };
    const newCard = { title: 'Token assignment', swimlaneId: card.swimlaneId, ...assignments };
    expect((await request.post(cardsUrl, { ...auth(writeToken), data: newCard })).status()).toBe(403);
    expect((await request.put(cardUrl, { ...auth(writeToken), data: assignments })).status()).toBe(403);
    await expect(page.evaluate(() => Meteor.callAsync('personalApiTokens.configure', true, 7, true))).rejects.toThrow();
    await configure(true, 7, true);
    expect((await request.post(cardsUrl, { ...auth(readToken), data: newCard })).status()).toBe(403);

    const created = await request.post(cardsUrl, { ...auth(writeToken), data: newCard });
    expect(created.ok()).toBe(true);
    expect(db.findOne('cards', { _id: (await created.json())._id })).toMatchObject(assignments);
    expect((await putWithRevision(request, cardUrl, { ...auth(writeToken), data: assignments })).status()).toBe(200);
    expect(db.findOne('cards', { _id: card._id })).toMatchObject(assignments);

    await configure(true, 7);
    expect((await request.put(cardUrl, { ...auth(writeToken), data: { assignees: [] } })).status()).toBe(403);

    await configure(false, 7);
    expect((await request.get(boardUrl, auth(readToken))).status()).toBe(401);
    await configure(true, 7);
    await page.locator('.js-revoke-personal-api-token').click();
    await expect.poll(() => db.findOne('personalApiTokens', { userId: user.id, scope: 'read' })?.revokedAt).toBeTruthy();
    expect((await request.get(boardUrl, auth(readToken))).status()).toBe(401);
    db.updateOne('personalApiTokens', { userId: user.id, scope: 'write' }, { $set: { expiresAt: new Date(0) } });
    expect((await request.get(boardUrl, auth(writeToken))).status()).toBe(401);
  } finally {
    db.deleteMany('personalApiTokens', { userId: user.id });
    db.deleteMany('personalApiTokenUsage', { userId: user.id });
    db.deleteOne('personalApiTokenPolicy', { _id: 'instance' });
    if (previous) db.insertOne('personalApiTokenPolicy', previous);
    db.cleanup({ boardIds: [other.boardId] });
    await adminContext.close();
  }
});
