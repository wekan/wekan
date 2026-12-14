'use strict';

const JSZip = require('jszip');
const { test, expect } = require('../fixtures');
const { navigateInApp } = require('../helpers/auth');
const db = require('../helpers/db');

test('WeKan ZIP restores same-name attachments to their original cards', async ({ loggedInPage: page, user, board }) => {
  test.setTimeout(120000);
  const headers = { Authorization: `Bearer ${user.token}` };
  const fileName = 'meeting-notes.txt';
  const cards = db.find('cards', { boardId: board.boardId, title: { $in: ['Alpha Card', 'Beta Card'] } });
  expect(cards).toHaveLength(2);
  for (const card of cards) {
    const query = new URLSearchParams({
      boardId: board.boardId, swimlaneId: card.swimlaneId, listId: card.listId,
      cardId: card._id, fileName, fileType: 'text/plain',
    });
    const upload = await page.request.post(`/api/attachment/upload?${query}`, {
      headers: { ...headers, 'Content-Type': 'application/octet-stream' },
      data: Buffer.from(card.title),
    });
    expect(upload.status()).toBe(200);
  }

  const token = encodeURIComponent(user.token);
  const zip = await page.request.get(`/api/boards/${board.boardId}/exportZip?authToken=${token}`);
  expect(zip.status()).toBe(200);
  const originalZip = await zip.body();
  const importZip = async (query, data = originalZip) => {
    const result = await page.request.post(`/api/import/zip?${query}&authToken=${token}`, {
      headers: { 'Content-Type': 'application/zip' }, data,
    });
    expect(result.status()).toBe(200);
    return result.json();
  };
  const target = db.seedBoard({ ownerId: user.id });
  const boardIds = [target.boardId];
  try {
    const { counts } = await importZip(`boardId=${target.boardId}`);
    expect(counts.attachments).toBe(2);
    const created = await importZip('newBoard=1&membersMode=me');
    expect(created.boardId).toBeTruthy();
    boardIds.push(created.boardId);
    for (const boardId of boardIds) {
      const restored = db.find('cards', { boardId });
      const files = db.find('attachments', { 'meta.boardId': boardId });
      expect(files).toHaveLength(2);
      for (const card of cards) {
        const copy = restored.find(c => c.title === card.title);
        expect(copy).toBeDefined();
        const file = files.find(f => f.meta.cardId === copy._id);
        expect(file).toMatchObject({ name: fileName });
        const download = await page.request.get(`/api/attachment/download/${file._id}?raw=1`, { headers });
        expect(download.status()).toBe(200);
        expect(await download.body()).toEqual(Buffer.from(card.title));
      }
    }

    const archive = await JSZip.loadAsync(originalZip);
    const doc = JSON.parse(await archive.file('wekan.json').async('string'));
    const legacy = new JSZip();
    for (const [index, attachment] of doc.attachments.entries()) {
      const file = archive.file(`attachments/${attachment._id}-${attachment.name}`);
      attachment.name = `meeting-notes-${index}.txt`;
      legacy.file(`backup/attachments/${attachment.name}`, await file.async('nodebuffer'));
    }
    legacy.file('backup/wekan.json', JSON.stringify(doc));
    const legacyZip = await legacy.generateAsync({ type: 'nodebuffer' });
    const recovered = await importZip('newBoard=1&membersMode=me', legacyZip);
    boardIds.push(recovered.boardId);
    const recoveredCards = db.find('cards', { boardId: recovered.boardId });
    const recoveredFiles = db.find('attachments', { 'meta.boardId': recovered.boardId });
    expect(recoveredFiles).toHaveLength(2);
    for (const file of recoveredFiles) {
      const card = recoveredCards.find(candidate => candidate._id === file.meta.cardId);
      const download = await page.request.get(`/api/attachment/download/${file._id}?raw=1`, { headers });
      expect(download.status()).toBe(200);
      expect(await download.body()).toEqual(Buffer.from(card.title));
    }

    const { slug } = db.findOne('boards', { _id: created.boardId });
    const cardId = db.findCardIdByTitle({ boardId: created.boardId, title: cards[0].title });
    await navigateInApp(page, `/b/${created.boardId}/${slug}/${cardId}`);
    await expect(page.locator('.attachment-item', { hasText: fileName })).toBeVisible();
  } finally {
    db.cleanup({ boardIds });
  }
});
