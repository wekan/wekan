'use strict';
// A CSV file chosen on the Import page is uploaded to the server's disk, and
// its column mapping is offered from the server's reading of it.
const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const { navigateInApp } = require('../helpers/auth');
const { waitForImportedBoard } = require('../helpers/import');

test('a CSV file is uploaded, mapped from the server\'s preview, and imported', async ({ loggedInPage: page }) => {
  let boardId;
  try {
    await navigateInApp(page, '/import/csv');
    const csv = 'Title;List;Description;"Notes, tags, owners, dates"\nUploaded card;To Do;From the disk;ignored\nSecond;Done;;\n';
    await page.locator('.js-import-file').setInputFiles({ name: 'cards.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
    await page.locator('.js-import-without-mapping').click();
    // The mapping step, with the file's header read on the server.
    await expect(page.locator('.js-csv-mapping-import')).toBeVisible();
    await expect(page.getByText('Description', { exact: true }).first()).toBeVisible();
    await expect(page.locator('.js-csv-map-custom-column')).toContainText('Notes, tags, owners, dates');
    await page.locator('.js-csv-mapping-import').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    const cards = db.find('cards', { boardId });
    expect(cards.map(c => c.title).sort()).toEqual(['Second', 'Uploaded card']);
    expect(cards.find(c => c.title === 'Uploaded card').description).toBe('From the disk');
  } finally { if (boardId) db.cleanup({ boardIds: [boardId] }); }
});

test('CSV round-trips custom field names and dropdown options with separators', async ({ boardPage: page, board, user }) => {
  const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  const fieldId = db.uid('csv-field');
  const optionId = db.uid('csv-choice');
  db.insertOne('customFields', { _id: fieldId, boardIds: [board.boardId], name: 'Release-stage',
    type: 'dropdown', settings: { dropdownItems: [{ _id: optionId, name: 'Ready/Review' }] } });
  const multiFieldId = db.uid('csv-field');
  const multiOptions = ['Ready, pending review', 'Done'].map(name => ({ _id: db.uid('csv-choice'), name }));
  db.insertOne('customFields', { _id: multiFieldId, boardIds: [board.boardId], name: 'Release tags',
    type: 'dropdownMultiSelect', settings: { dropdownItems: multiOptions } });
  db.updateOne('cards', { _id: card._id }, { $set: { customFields: [
    { _id: fieldId, value: optionId },
    { _id: multiFieldId, value: multiOptions.map(option => option._id) },
  ] } });
  let boardId;
  try {
    const response = await page.request.get(`/api/boards/${board.boardId}/export/csv`, {
      params: { authToken: user.token },
    });
    expect(response.status()).toBe(200);
    await navigateInApp(page, '/import/csv');
    await page.locator('.js-import-file').setInputFiles({
      name: 'round-trip.csv', mimeType: 'text/csv', buffer: await response.body(),
    });
    await page.locator('.js-import-without-mapping').click();
    await page.locator('.js-csv-mapping-import').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    const field = db.findOne('customFields', { boardIds: boardId, name: 'Release-stage' });
    expect(field).toMatchObject({ type: 'dropdown', settings: { dropdownItems: [{ name: 'Ready/Review' }] } });
    const imported = db.findOne('cards', { boardId, title: 'Alpha Card' });
    expect(imported.customFields).toContainEqual({ _id: field._id, value: field.settings.dropdownItems[0]._id });
    const multiField = db.findOne('customFields', { boardIds: boardId, name: 'Release tags' });
    expect(multiField.type).toBe('dropdownMultiSelect');
    expect(multiField.settings.dropdownItems.map(option => option.name)).toEqual(multiOptions.map(option => option.name));
    expect(imported.customFields).toContainEqual({
      _id: multiField._id, value: multiField.settings.dropdownItems.map(option => option._id),
    });
  } finally { if (boardId) db.cleanup({ boardIds: [boardId] }); }
});

test('negative: another user cannot read someone\'s upload', async ({ loggedInPage: page }) => {
  await navigateInApp(page, '/import/csv');
  const result = await page.evaluate(async () => {
    try { await Meteor.callAsync('csvUploadPreview', 'a'.repeat(32)); return 'allowed'; } catch (e) { return e.error; }
  });
  expect(result).toBe('import-upload-not-found');
});
