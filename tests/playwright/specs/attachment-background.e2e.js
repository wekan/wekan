'use strict';

const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const BoardPage = require('../pages/BoardPage');

const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);

for (const format of ['json', 'raw']) {
  test(`a REST upload (${format}) appears as the active image in board settings`, async ({
    request, boardPage: page, board, user, user2,
  }) => {
    const { boardId } = board;
    db.addBoardMember({ boardId, userId: user2.id });
    const params = { boardId, fileName: 'background.png', fileType: 'image/png' };
    const upload = (token, data = png) => request.post('/api/attachment/upload-background', {
      headers: { Authorization: `Bearer ${token}` },
      ...(format === 'raw'
        ? { params, data }
        : { data: { ...params, fileData: data.toString('base64') } }),
    });

    expect((await upload(user2.token)).status()).toBe(403);
    expect(db.countDocuments('attachments', { 'meta.boardId': boardId })).toBe(0);

    const response = await upload(user.token);
    expect(response.status()).toBe(200);
    const { attachmentId, backgroundImageURL } = await response.json();
    expect(backgroundImageURL).toBe(`/cdn/storage/attachments/${attachmentId}`);
    expect(db.getBoard(boardId)).toMatchObject({ backgroundImageId: attachmentId, backgroundImageURL });

    const download = await request.get(`/api/attachment/download-background/${boardId}?raw=1`, {
      headers: { Authorization: `Bearer ${user2.token}` },
    });
    expect(download.status()).toBe(200);
    expect(await download.body()).toEqual(png);

    // A non-image with the same declared PNG type cannot replace the image.
    expect((await upload(user.token, Buffer.from('plain text'))).status()).toBe(400);
    if (format === 'json') {
      const malformed = await request.post('/api/attachment/upload-background', {
        headers: { Authorization: `Bearer ${user.token}` },
        data: { ...params, boardId: { _id: boardId }, fileData: png.toString('base64') },
      });
      expect(malformed.status()).toBe(400);
    }
    expect(db.getBoard(boardId).backgroundImageId).toBe(attachmentId);
    expect(db.countDocuments('attachments', { 'meta.boardId': boardId })).toBe(1);

    await new BoardPage(page).openSidebar();
    await page.locator('.board-sidebar .js-open-board-menu').click();
    await page.locator('.js-change-background-image').click();
    const active = page.locator('.board-backgrounds-grid .board-bg-item.is-active');
    await expect(active.locator('.board-bg-name')).toHaveText(params.fileName);
    await expect(active.locator('.js-download-board-background'))
      .toHaveAttribute('href', `${backgroundImageURL}?download=true`);
  });
}
