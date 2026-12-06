'use strict';

// Run against a local development/test server. Creates and removes only its
// own user, board, checklist and items; never uses an existing person's data.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const puppeteer = require('puppeteer');
const db = require('../playwright/helpers/db');

const BASE_URL = process.env.WEKAN_BASE_URL || 'http://localhost:3000';
const artifacts = process.env.E2E_ARTIFACT_DIR || path.resolve(__dirname, '../../.tools/tmp/checklist-text-edit-preview');
const form = '.js-edit-checklist-items-as-text-form';
let browser, page, user, board, checklistId;

async function draft(text) {
  await page.waitForSelector(`${form} textarea`);
  await page.$eval(`${form} textarea`, element => { element.focus(); element.select(); });
  await page.keyboard.press('Backspace');
  if (text) await page.type(`${form} textarea`, text);
  assert.equal(await page.$eval(`${form} textarea`, element => element.value), text);
}

async function openEditor() {
  // Popup.back() returns to the checklist actions menu. Do not toggle that
  // already-open menu closed when reopening the editor after cancel/confirm.
  if (!(await page.$('.js-edit-checklist-items-as-text'))) {
    await page.waitForSelector('.board-wrapper > .js-card-details .js-open-checklist-details-menu');
    await page.$eval('.board-wrapper > .js-card-details .js-open-checklist-details-menu', element => element.click());
  }
  await page.waitForSelector('.js-edit-checklist-items-as-text', { visible: true });
  await page.click('.js-edit-checklist-items-as-text');
  await page.waitForSelector(form);
}

async function review() {
  await page.click('.js-review-checklist-text-edit');
  await page.waitForSelector('.js-checklist-text-review');
  assert.equal(await page.$eval(`${form} textarea`, element => element.readOnly), true);
}

function items() {
  return db.find('checklistItems', { checklistId }).sort((a, b) => a.sort - b.sort);
}

(async () => {
  fs.mkdirSync(artifacts, { recursive: true });
  const deadline = setTimeout(() => browser?.close().catch(() => {}), 180000);
  deadline.unref();
  try {
    user = db.seedUser();
    board = db.seedBoard({ ownerId: user.id, listCount: 1, cardTitlesPerList: [['Preview test card']] });
    const card = db.findOne('cards', { boardId: board.boardId });
    checklistId = db.uid('previewChecklist');
    const firstId = db.uid('previewItem');
    const secondId = db.uid('previewItem');
    const dueAt = new Date('2030-01-01T12:00:00Z');
    db.insertOne('checklists', { _id: checklistId, boardId: board.boardId, cardId: card._id, title: 'Preview test steps', sort: 0, createdAt: new Date() });
    db.insertMany('checklistItems', ['Report', 'References'].map((title, index) => ({
      _id: index ? secondId : firstId, title, sort: index, isFinished: false,
      checklistId, cardId: card._id, boardId: board.boardId,
      dueAt, assigneeId: user.id, userId: user.id, createdAt: new Date(),
    })));

    browser = await puppeteer.launch({
      executablePath: process.env.CHROMIUM_PATH || undefined,
      headless: true, defaultViewport: { width: 1366, height: 900 },
      args: ['--disable-dev-shm-usage', '--renderer-process-limit=1'],
    });
    page = await browser.newPage();
    page.setDefaultTimeout(20000);
    await page.goto(`${BASE_URL}/sign-in`, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await page.waitForFunction(() => typeof Meteor !== 'undefined' && Meteor.status().connected);
    const login = await page.evaluate(token => new Promise(resolve => Meteor.loginWithToken(token, error => resolve(error ? error.message : null))), user.token);
    assert.equal(login, null);
    await page.waitForFunction(id => Meteor.userId() === id, {}, user.id);
    await page.goto(`${BASE_URL}/b/${board.boardId}/${board.slug}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await page.waitForSelector(`.js-minicard[data-card-id="${card._id}"]`);
    await page.$eval(`.js-minicard[data-card-id="${card._id}"]`, element => element.click());

    await openEditor();
    const original = items();
    await draft('[ ] Final report\n[ ] References');
    await review();
    assert.match(await page.$eval('.js-checklist-text-counts', element => element.textContent), /Items kept: 1.*New items: 1.*Items removed: 1/);
    await page.waitForSelector('.js-checklist-text-warning');
    assert.deepEqual(items(), original, 'review must not write');
    await page.screenshot({ path: path.join(artifacts, 'review-with-warning.png') });
    await page.click('.js-back-checklist-text-edit');
    assert.equal(await page.$eval(`${form} textarea`, element => element.value), '[ ] Final report\n[ ] References');
    await review();
    await page.click('.js-cancel-checklist-items-as-text');
    await page.waitForSelector(form, { hidden: true });
    assert.deepEqual(items(), original, 'cancel must not write');
    console.log('ok - preview, metadata warning, back and cancel do not write');

    await openEditor();
    await draft('');
    await review();
    assert.match(await page.$eval('.js-checklist-text-counts', element => element.textContent), /Items removed: 2/);
    assert.deepEqual(items(), original, 'clearing text first requires review');
    await page.click('.js-back-checklist-text-edit');
    await draft('[x] References\n[ ] Report');
    await review();
    assert.match(await page.$eval('.js-checklist-text-counts', element => element.textContent), /Items kept: 2.*New items: 0.*Items removed: 0/);
    assert.equal(await page.$('.js-checklist-text-warning'), null);
    await page.click('.js-confirm-checklist-text-edit');
    await page.waitForSelector(form, { hidden: true });
    const reordered = items();
    assert.deepEqual(reordered.map(item => item._id), [secondId, firstId]);
    assert.equal(reordered[0].isFinished, true);
    for (const item of reordered) {
      assert.equal(item.assigneeId, user.id);
      assert.equal(new Date(item.dueAt).getTime(), dueAt.getTime());
    }
    console.log('ok - empty draft requires review; reorder/check preserve identities and metadata');

    await openEditor();
    await draft('[x] References\n[ ] Final report');
    await review();
    db.updateOne('checklistItems', { _id: firstId }, { $set: { title: 'Changed remotely' } });
    await page.waitForFunction(() => [...document.querySelectorAll('.item-title')].some(element => element.textContent.includes('Changed remotely')));
    await page.click('.js-confirm-checklist-text-edit');
    await page.waitForSelector('.js-checklist-text-error');
    assert.match(await page.$eval('.js-checklist-text-error', element => element.textContent), /changed.*Review/i);
    assert.equal(items().length, 2);
    assert.equal(db.findOne('checklistItems', { _id: firstId }).title, 'Changed remotely');
    await page.click('.js-confirm-checklist-text-edit');
    await page.waitForSelector(form, { hidden: true });
    const renamed = items();
    assert.equal(renamed.length, 2);
    assert.equal(db.findOne('checklistItems', { _id: firstId }), null);
    const newItem = renamed.find(item => item.title === 'Final report');
    assert.ok(newItem);
    assert.equal(newItem.assigneeId, undefined);
    assert.equal(newItem.dueAt, undefined);
    assert.equal(renamed.find(item => item._id === secondId).assigneeId, user.id);
    console.log('ok - stale review does not apply; explicit reconfirmation applies the displayed replacement');

    await openEditor();
    await draft('[ ] Forbidden replacement');
    await review();
    db.updateOne('boards', { _id: board.boardId, 'members.userId': user.id }, {
      $set: { 'members.$.isAdmin': false, 'members.$.isReadOnly': true },
    });
    const beforeRefusal = items();
    await page.click('.js-confirm-checklist-text-edit');
    await page.waitForSelector('.js-checklist-text-error');
    assert.match(await page.$eval('.js-checklist-text-error', element => element.textContent), /could not be completed/i);
    assert.deepEqual(items(), beforeRefusal);
    assert.equal(await page.$eval(`${form} textarea`, element => element.disabled), false);
    console.log('ok - server permission refusal is shown, without writes or false success');
    console.log('Checklist text edit preview browser regression passed.');
  } catch (error) {
    if (page) {
      console.error('Page URL:', page.url());
      console.error('Visible text:', await page.evaluate(() => document.body.innerText.slice(-4000)).catch(() => 'unavailable'));
      await page.screenshot({ path: path.join(artifacts, 'failure.png') }).catch(() => {});
    }
    throw error;
  } finally {
    clearTimeout(deadline);
    if (browser) await browser.close();
    if (checklistId) {
      db.deleteMany('checklistItems', { checklistId });
      db.deleteOne('checklists', { _id: checklistId });
    }
    db.cleanup({ boardIds: board ? [board.boardId] : [], userIds: user ? [user.id] : [] });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
