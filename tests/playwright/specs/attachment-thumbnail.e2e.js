'use strict';
// #3275: /cdn/storage/attachments/<id>/thumbnail serves a small WebP of an
// image attachment, under exactly the original's access rules.
const path = require('path');
const fs = require('fs');
const { createHash } = require('node:crypto');
const { solidPng, imageDimensions } = require('../helpers/images');
const { request: playwrightRequest } = require('@playwright/test');
const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const { openBoard } = require('../helpers/auth');

// The server reads attachments only inside its own storage root. Same
// convention as 07-attachments-links: build.sh passes the running server's
// files directory; a direct run falls back to the release bundle's.
const dir = path.join(process.env.WEKAN_FILES_PATH || path.join(
  __dirname, '..', '..', '..', '.build', 'bundle', 'files'), 'attachments');

function seed(board, id, name, type, bytes) {
  let stored = path.join(dir, id);
  if (process.env.WELITE_ATTACHMENT_FIXTURE_DIR) {
    const parts = createHash('sha256').update(id).digest('hex').match(/.{8}/g);
    const filename = parts.pop() + '.bin';
    stored = path.join(process.env.WELITE_ATTACHMENT_FIXTURE_DIR, ...parts, filename);
  }
  fs.mkdirSync(path.dirname(stored), { recursive: true });
  fs.writeFileSync(stored, bytes);
  const extension = name.split('.').pop();
  db.insertOne('attachments', {
    _id: id, name, size: bytes.length, type, extension, isImage: type.startsWith('image/'),
    meta: { boardId: board.boardId, cardId: db.findCardIdByTitle({ boardId: board.boardId, title: 'Alpha Card' }) },
    versions: { original: { path: stored, name, size: bytes.length, type, extension, storage: 'fs' } },
  });
  return () => { fs.rmSync(stored, { force: true }); db.deleteOne('attachments', { _id: id }); };
}

test('an image attachment has a small thumbnail with the same access rules', async ({ boardPage: page, board, baseURL }) => {
  const suffix = Date.now();
  const png = await solidPng(page, 2000, 1500, '#3366aa');
  const cleanups = [
    seed(board, `thumbpng${suffix}`, 'photo.png', 'image/png', png),
    seed(board, `thumbsvg${suffix}`, 'drawing.svg', 'image/svg+xml', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')),
    seed(board, `thumbbad${suffix}`, 'broken.png', 'image/png', Buffer.from('this is not a png')),
  ];
  try {
    db.updateOne('boards', { _id: board.boardId }, { $set: { permission: 'public' } });
    const base = `/cdn/storage/attachments/thumbpng${suffix}`;

    const thumb = await page.request.get(`${base}/thumbnail`);
    expect(thumb.status()).toBe(200);
    expect(thumb.headers()['content-type']).toBe('image/webp');
    // CacheBleed: private and revalidated, like the original.
    expect(thumb.headers()['cache-control']).toBe('private, no-cache');
    expect(thumb.headers().vary).toMatch(/Cookie/);
    expect(thumb.headers()['x-content-type-options']).toBe('nosniff');
    const body = await thumb.body();
    expect(body.toString('ascii', 0, 4)).toBe('RIFF');
    expect(body.toString('ascii', 8, 12)).toBe('WEBP');
    expect(await imageDimensions(page, body, 'image/webp')).toEqual([512, 384]);
    expect(body.length).toBeLessThan(png.length);
    // Revalidation, and the original is untouched.
    const again = await page.request.get(`${base}/thumbnail`, { headers: { 'If-None-Match': thumb.headers().etag } });
    expect(again.status()).toBe(304);
    const original = await page.request.get(base);
    expect(original.status()).toBe(200);
    expect(Buffer.compare(await original.body(), png)).toBe(0);

    // SVG has no thumbnail; a damaged image falls back to its original.
    expect((await page.request.get(`/cdn/storage/attachments/thumbsvg${suffix}/thumbnail`)).status()).toBe(404);
    const broken = await page.request.get(`/cdn/storage/attachments/thumbbad${suffix}/thumbnail`, { maxRedirects: 0 });
    expect(broken.status()).toBe(302);
    expect(broken.headers().location).toMatch(new RegExp(`/cdn/storage/attachments/thumbbad${suffix}$`));

    // The card gallery shows the thumbnail, not the original.
    await openBoard(page, board.boardId, board.slug);
    await page.locator('.minicard', { hasText: 'Alpha Card' }).first().locator('.minicard-title').click();
    await expect(page.locator('img.attachment-thumbnail[title="photo.png"]')).toHaveAttribute('src', new RegExp(`${base}/thumbnail$`));

    // Negative: on a private board, nobody signed out reads it.
    db.updateOne('boards', { _id: board.boardId }, { $set: { permission: 'private' } });
    const anonymous = await playwrightRequest.newContext({ baseURL });
    try {
      expect((await anonymous.get(`${base}/thumbnail`)).status()).toBe(403);
      expect((await anonymous.get(base)).status()).toBe(403);
    } finally {
      await anonymous.dispose();
    }
  } finally {
    cleanups.forEach(cleanup => cleanup());
  }
});

// CacheBleed (GHSA-w3qg-pf27-g68r): a file behind an access check is never
// stored by a shared cache, and the browser revalidates it, so removing a
// member or making a board private takes effect on the next request.
test('a private attachment is private and revalidated in every response', async ({ boardPage: page, board, baseURL }) => {
  const id = `cachebleed${Date.now()}`;
  const png = await solidPng(page, 64, 48, '#aa3366');
  const cleanup = seed(board, id, 'secret.png', 'image/png', png);
  try {
    db.updateOne('boards', { _id: board.boardId }, { $set: { permission: 'private' } });
    const base = `/cdn/storage/attachments/${id}`;
    const expectPrivate = response => {
      expect(response.headers()['cache-control']).toBe('private, no-cache');
      expect(response.headers().vary).toMatch(/Cookie/);
      expect(response.headers().vary).toMatch(/Authorization/);
      expect(response.headers().vary).toMatch(/X-Auth-Token/);
    };
    for (const url of [base, `${base}?download=1`, `${base}/thumbnail`]) {
      const response = await page.request.get(url);
      expect(response.status(), url).toBe(200);
      expectPrivate(response);
      // A 304 stands for the 200 and carries the same policy.
      const etag = response.headers().etag;
      if (etag) {
        const again = await page.request.get(url, { headers: { 'If-None-Match': etag } });
        if (again.status() === 304) expectPrivate(again);
      }
    }

    // Negative: without credentials the origin refuses, and nothing above told
    // a cache it could answer this request instead.
    const anonymous = await playwrightRequest.newContext({ baseURL });
    try {
      expect((await anonymous.get(base)).status()).toBe(403);
      expect((await anonymous.get(`${base}?download=1`)).status()).toBe(403);
    } finally {
      await anonymous.dispose();
    }

    // A public board gets the same policy: it can be made private later, and a
    // copy cached as public would outlive that. Meteor-Files' own route too.
    db.updateOne('boards', { _id: board.boardId }, { $set: { permission: 'public' } });
    for (const url of [base, `${base}/original/${id}.png`]) {
      const response = await page.request.get(url);
      expect(response.status(), url).toBe(200);
      expectPrivate(response);
    }
    db.updateOne('boards', { _id: board.boardId }, { $set: { permission: 'private' } });

    // The attachment row shows it to the member as before.
    await openBoard(page, board.boardId, board.slug);
    await page.locator('.minicard', { hasText: 'Alpha Card' }).first().locator('.minicard-title').click();
    await expect(page.locator('img.attachment-thumbnail[title="secret.png"]')).toBeVisible();
  } finally {
    cleanup();
  }
});

test('the card displays a private PDF thumbnail and falls back for a damaged document', async ({
  boardPage: page, board, baseURL,
}) => {
  const PDFDocument = require('pdfkit');
  const pdf = await new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: [400, 200] });
    const chunks = [];
    doc.on('data', chunk => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    doc.text('First page of the attachment');
    doc.end();
  });
  const id = `thumbpdf${Date.now()}`;
  const cleanups = [
    seed(board, id, 'document.pdf', 'application/pdf', pdf),
    seed(board, `${id}broken`, 'broken.pdf', 'application/pdf', Buffer.from('broken')),
  ];
  try {
    const url = `/cdn/storage/attachments/${id}/thumbnail`;
    const response = await page.request.get(url);
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toBe('image/webp');
    expect(response.headers()['cache-control']).toBe('private, no-cache');
    expect((await page.request.get(`/cdn/storage/attachments/${id}broken/thumbnail`, { maxRedirects: 0 })).status()).toBe(404);

    const anonymous = await playwrightRequest.newContext({ baseURL });
    try {
      expect((await anonymous.get(url)).status()).toBe(403);
    } finally { await anonymous.dispose(); }

    await openBoard(page, board.boardId, board.slug);
    await page.locator('.minicard', { hasText: 'Alpha Card' }).first().locator('.minicard-title').click();
    const thumbnail = page.locator('img.attachment-document-thumbnail[title="document.pdf"]');
    await thumbnail.scrollIntoViewIfNeeded();
    await expect(thumbnail).toBeVisible();
    await expect.poll(() => thumbnail.evaluate(img => img.naturalWidth)).toBe(512);
    const broken = page.locator('.attachment-item', { hasText: 'broken.pdf' });
    await broken.scrollIntoViewIfNeeded();
    await expect(broken.locator('.attachment-document-fallback')).toHaveText('pdf');
    await expect(broken.locator('.attachment-document-fallback')).toBeVisible();

    db.updateOne('boards', { _id: board.boardId }, { $set: { allowsAttachmentPreviewsOnCard: false } });
    await openBoard(page, board.boardId, board.slug);
    await page.locator('.minicard', { hasText: 'Alpha Card' }).first().locator('.minicard-title').click();
    await expect(page.locator('img.attachment-document-thumbnail')).toHaveCount(0);
  } finally { cleanups.forEach(cleanup => cleanup()); }
});

test('the card displays DXF and legacy Office thumbnails and keeps extension fallbacks', async ({
  boardPage: page, board, baseURL,
}) => {
  const { sampleDxf, sampleDoc, sampleXls, samplePpt } = require('../../lib/documentThumbnailFixtures.cjs');
  const id = `thumbcadlegacy${Date.now()}`;
  const files = [
    ['part.dxf', 'image/vnd.dxf', sampleDxf(), [512, 512]],
    ['order.doc', 'application/msword', sampleDoc(), [512, 512]],
    ['order.xls', 'application/vnd.ms-excel', sampleXls(), [512, 320]],
    ['brief.ppt', 'application/vnd.ms-powerpoint', samplePpt(), [512, 512]],
    ['binary.dxf', 'application/dxf', Buffer.from('AutoCAD Binary DXF\r\n\0')],
    ['broken.xls', 'application/vnd.ms-excel', Buffer.from('broken')],
  ];
  const cleanups = files.map(([name, type, data], index) => seed(board, id + index, name, type, data));
  try {
    await openBoard(page, board.boardId, board.slug);
    await page.locator('.minicard', { hasText: 'Alpha Card' }).first().locator('.minicard-title').click();
    for (const [name, , , dimensions] of files) {
      const attachment = page.locator('.attachment-item', { hasText: name });
      await attachment.scrollIntoViewIfNeeded();
      if (dimensions) {
        const image = attachment.locator('img.attachment-document-thumbnail');
        await expect(image).toBeVisible();
        await expect.poll(() => image.evaluate(img => [img.naturalWidth, img.naturalHeight])).toEqual(dimensions);
      } else {
        const tile = attachment.locator('.attachment-document-fallback');
        await expect(tile).toBeVisible();
        await expect(tile).toHaveText(name.split('.').pop());
      }
    }
    const anonymous = await playwrightRequest.newContext({ baseURL });
    try {
      for (const index of [0, 2]) {
        const response = await anonymous.get(`/cdn/storage/attachments/${id}${index}/thumbnail`);
        expect(response.status()).toBe(403);
      }
    } finally { await anonymous.dispose(); }

    db.updateOne('boards', { _id: board.boardId }, { $set: { allowsAttachmentPreviewsOnCard: false } });
    await openBoard(page, board.boardId, board.slug);
    await page.locator('.minicard', { hasText: 'Alpha Card' }).first().locator('.minicard-title').click();
    await expect(page.locator('img.attachment-document-thumbnail')).toHaveCount(0);
  } finally { cleanups.forEach(cleanup => cleanup()); }
});
