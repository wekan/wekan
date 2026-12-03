'use strict';

const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const { solidPng } = require('../helpers/images');

test('normalized upload names retain their attachment, bytes and card display', async ({ request, user, board, boardPage: page }) => {
  const png = await solidPng(page, 20, 20, '#3366aa');
  const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  const headers = { Authorization: `Bearer ${user.token}` };
  for (const fileName of ['short.png', 'ä'.repeat(86) + '.png', 'wrong-extension.txt']) {
    const query = new URLSearchParams({
      boardId: board.boardId, swimlaneId: board.swimlaneId,
      listId: card.listId, cardId: card._id, fileName, fileType: 'image/png',
    });
    const response = await request.post(`/api/attachment/upload?${query}`, {
      headers: { ...headers, 'Content-Type': 'application/octet-stream' }, data: png,
    });
    expect(response.status()).toBe(200);
    const { success, attachmentId } = await response.json();
    expect(success).toBe(true);
    const name = fileName.endsWith('.txt') ? 'wrong-extension.png' : fileName;
    await expect.poll(() => {
      const stored = db.findOne('attachments', { _id: attachmentId });
      return stored && { name: stored.name, matchingPaths: stored.path === stored.versions.original.path };
    }).toEqual({ name, matchingPaths: true });

    const metadata = await request.get(`/api/attachment/info/${attachmentId}`, { headers });
    expect(metadata.status()).toBe(200);
    const download = await request.get(`/api/attachment/download/${attachmentId}?raw=1`, { headers });
    expect(download.status()).toBe(200);
    expect(await download.body()).toEqual(png);

    await page.reload();
    await page.locator('.minicard', { hasText: 'Alpha Card' }).first().locator('.minicard-title').click();
    await expect(page.locator(`img.attachment-thumbnail[title="${name}"]`)).toBeVisible();
    expect(db.findOne('attachments', { _id: attachmentId })).not.toBeNull();
  }
});

test('same-name uploads retain both byte streams and expose only the shared name', async ({ request, user, board, boardPage: page }) => {
  const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  const headers = { Authorization: 'Bearer ' + user.token };
  const uploadName = 'Order for parts 01-00019-0005 - review\u200B?:.txt';
  const displayName = 'Order for parts 01-00019-0005 - review.png';
  const query = new URLSearchParams({
    boardId: board.boardId, swimlaneId: board.swimlaneId, listId: card.listId, cardId: card._id,
    fileName: uploadName, fileType: 'image/png',
  });
  const inputs = [
    await solidPng(page, 20, 20, '#3366aa'),
    await solidPng(page, 20, 20, '#cc3333'),
  ];
  const ids = await Promise.all(inputs.map(async data => {
    const response = await request.post('/api/attachment/upload?' + query, {
      headers: { ...headers, 'Content-Type': 'application/octet-stream' }, data,
    });
    expect(response.ok()).toBeTruthy();
    return (await response.json()).attachmentId;
  }));
  await expect.poll(() => ids.map(_id => db.findOne('attachments', { _id })?.name))
    .toEqual([displayName, displayName]);
  const paths = ids.map(_id => db.findOne('attachments', { _id }).versions.original.path);
  expect(new Set(paths).size).toBe(2);
  for (const [index, id] of ids.entries()) {
    expect(paths[index]).toMatch(/\.png$/);
    const metadata = await request.get('/api/attachment/info/' + id, { headers });
    expect(metadata.ok()).toBeTruthy();
    const info = await metadata.json();
    expect(info.fileName).toBe(displayName);
    expect(JSON.stringify(info)).not.toContain(paths[index].split('/').pop());
    const download = await request.get('/api/attachment/download/' + id + '?raw=1', { headers });
    expect(download.ok()).toBeTruthy();
    expect(await download.body()).toEqual(inputs[index]);
    expect(download.headers()['content-disposition']).toContain(displayName);
  }
  await page.reload();
  await page.locator('.minicard', { hasText: 'Alpha Card' }).first().locator('.minicard-title').click();
  await expect(page.locator('img.attachment-thumbnail[title="' + displayName + '"]')).toHaveCount(2);
  const attachment = page.locator('.attachment-item').filter({
    has: page.locator('[data-attachment-id="' + ids[0] + '"]'),
  });
  await attachment.locator('.js-rename').click();
  const renameInput = page.locator('.js-edit-attachment-name');
  await expect(renameInput).toHaveValue(displayName);
  const renamed = 'Renamed order for parts 01-00019-0005 - reviewed.png';
  await renameInput.fill(renamed);
  await page.locator('.js-submit-edit-attachment-name').click();
  await expect.poll(() => db.findOne('attachments', { _id: ids[0] })?.name).toBe(renamed);
  expect(db.findOne('attachments', { _id: ids[1] }).name).toBe(displayName);
});


test('Email and CAD attachments keep the correct extension on upload', async ({ request, user, board }) => {
  const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  const headers = { Authorization: 'Bearer ' + user.token };
  const fixtures = [
    ['Order for parts 01-00019-0005 - Sender Name (sender@example.com).txt',
      'Order for parts 01-00019-0005 - Sender Name (sender@example.com).eml',
      'X-Account-Key: account1\r\nX-UIDL: uid\r\nX-Mozilla-Status: 0001\r\nFrom: sender@example.com\r\nDate: Tue, 1 Dec 2026 10:50:00 +0000\r\nSubject: Parts\r\n\r\n<html>Order</html>'],
    ['door.STEP', 'door.STEP', 'ISO-10303-21;\nHEADER;\nENDSEC;\nEND-ISO-10303-21;\n'],
    ...['igs', 'iges'].map(extension => {
      const fileName = 'Pipe DN150 Length 800.' + extension;
      const data = 'IGES example'.padEnd(72) + 'S      1\n' +
        '1H,,1H;'.padEnd(72) + 'G      1\n';
      return [fileName, fileName, data];
    }),
  ];
  for (const [fileName, expected, data] of fixtures) {
    const query = new URLSearchParams({
      boardId: board.boardId, swimlaneId: board.swimlaneId, listId: card.listId, cardId: card._id,
      fileName, fileType: 'text/plain',
    });
    const upload = await request.post('/api/attachment/upload?' + query, {
      headers: { ...headers, 'Content-Type': 'application/octet-stream' }, data: Buffer.from(data),
    });
    expect(upload.ok()).toBeTruthy();
    const { attachmentId } = await upload.json();
    await expect.poll(() => db.findOne('attachments', { _id: attachmentId })?.name).toBe(expected);
    const download = await request.get('/api/attachment/download/' + attachmentId + '?raw=1', { headers });
    expect(download.ok()).toBeTruthy();
    expect(await download.text()).toBe(data);
    expect(download.headers()['content-disposition']).toContain(expected);
  }
});
