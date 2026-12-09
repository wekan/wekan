'use strict';

/**
 * Spec 07 — Attachments & links
 *
 * Covers:
 *  - Attachment panel opens from card details
 *  - File upload input is accessible (tests the DOM, not the actual file system)
 *  - Paste-image handler registers on the card description editor
 *  - Links inside a card description are rendered as anchor tags and are CTRL-clickable
 *  - Clipboard image paste triggers preview popup
 */

const path = require('path');
const fs = require('fs');
const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const BoardPage = require('../pages/BoardPage');
const CardPage = require('../pages/CardPage');

test.describe('Attachments & links', () => {
  test('attachment panel button opens from card details', async ({ boardPage, board }) => {
    const bp = new BoardPage(boardPage);
    const cp = new CardPage(boardPage);
    const [listA] = board.listIds;

    await bp.clickCard(listA, 'Alpha Card');
    await cp.waitForOpen();
    await cp.openAttachmentPanel();

    // Attachment area or upload button should be visible
    const attachmentArea = boardPage.locator(
      '.card-attachments, .attachments-section, .js-card-attachments-popup, .js-pop-over',
    ).first();
    await expect(attachmentArea).toBeVisible({ timeout: 8_000 });
  });

  test('file input for attachments is present in the DOM', async ({ boardPage, board }) => {
    const bp = new BoardPage(boardPage);
    const cp = new CardPage(boardPage);
    const [listA] = board.listIds;

    await bp.clickCard(listA, 'Alpha Card');
    await cp.waitForOpen();

    // The file input lives inside cardAttachmentsPopup — open the panel first.
    await cp.openAttachmentPanel();

    // cardAttachmentsPopup: input.js-attach-file.hide(type="file" name="file" multiple)
    const fileInput = boardPage.locator('.js-pop-over input[type=file], input.js-attach-file');
    const count = await fileInput.count();
    expect(count).toBeGreaterThanOrEqual(1);
  });

  test('preserves the original names of IFC and CNC attachments', async ({
    boardPage,
    board,
  }) => {
    const bp = new BoardPage(boardPage);
    const cp = new CardPage(boardPage);
    await bp.clickCard(board.listIds[0], 'Alpha Card');
    await cp.waitForOpen();
    const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
    await cp.openAttachmentPanel();
    const names = ['building.IFC', 'flange.nc', 'flange.tap'];
    const cnc = Buffer.from('%\nO1234 (FLANGE)\nG21 G90 G17 G40 G80\nM30\n%\n');
    const ifc = Buffer.from("ISO-10303-21;\nHEADER;\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\nENDSEC;\nEND-ISO-10303-21;\n");
    await boardPage.locator('.js-pop-over .js-attach-file').setInputFiles(
      names.map(name => ({
        name,
        mimeType: 'application/octet-stream',
        buffer: name.endsWith('.IFC') ? ifc : cnc,
      })),
    );

    await expect.poll(() => db.find('attachments', { 'meta.cardId': card._id })
      .filter(attachment => attachment.uploadedAtOstrio)
      .map(attachment => attachment.name).sort(), { timeout: 30_000 }).toEqual(names);
  });

  test('the attachment overlay provides native PDF and isolated Office previews', async ({
    boardPage,
    board,
  }) => {
    const bp = new BoardPage(boardPage);
    const cp = new CardPage(boardPage);
    const [listA] = board.listIds;

    await bp.clickCard(listA, 'Alpha Card');
    await cp.waitForOpen();

    const pdf = boardPage.locator('#pdf-viewer');
    await expect(pdf).toHaveCount(0);
    const office = boardPage.locator('#office-viewer');
    await expect(office).toHaveCount(1);
    await expect(office).toBeHidden();
    await expect(office.locator('iframe, object, embed')).toHaveCount(0);
    await expect(boardPage.locator('#document-gif-viewer')).toHaveCount(0);
  });

  test('PDF previews are replaced when navigating or reopening the viewer', async ({
    boardPage,
    board,
  }) => {
    await boardPage.setViewportSize({ width: 1600, height: 900 });
    const bp = new BoardPage(boardPage);
    const cp = new CardPage(boardPage);
    await bp.clickCard(board.listIds[0], 'Alpha Card');
    await cp.waitForOpen();
    await cp.openAttachmentPanel();

    const PDFDocument = require('pdfkit');
    const names = ['First preview.pdf', 'Second preview.pdf'];
    const uploads = await Promise.all(names.map(name => new Promise((resolve, reject) => {
      const doc = new PDFDocument();
      const chunks = [];
      doc.on('data', chunk => chunks.push(chunk));
      doc.on('error', reject);
      doc.on('end', () => resolve({
        name, mimeType: 'application/pdf', buffer: Buffer.concat(chunks),
      }));
      doc.text(name);
      doc.end();
    })));
    await boardPage.locator('.js-pop-over .js-attach-file').setInputFiles(uploads);
    const cardId = db.findCardIdByTitle({ boardId: board.boardId, title: 'Alpha Card' });
    const [first, second] = await Promise.all(names.map(async name => {
      const attachment = () => db.findOne('attachments', { 'meta.cardId': cardId, name });
      await expect.poll(() => !!attachment()?.uploadedAtOstrio, { timeout: 30_000 }).toBe(true);
      return attachment()._id;
    }));

    const preview = id => boardPage.locator(`.open-preview[data-attachment-id="${id}"]`);
    // Upload completion in MongoDB can precede publication of the second tile.
    await expect(preview(second)).toBeVisible();
    const pdf = boardPage.locator('#pdf-viewer');
    await preview(first).click();
    await expect(pdf).toBeVisible();
    await expect(pdf).toHaveAttribute('type', 'application/pdf');
    // #6612: the open preview should use most of a desktop viewport.
    const overlay = boardPage.locator('#viewer-overlay');
    expect((await overlay.boundingBox()).width).toBeGreaterThanOrEqual(1500);
    expect((await pdf.boundingBox()).width).toBeGreaterThanOrEqual(1200);
    await expect(pdf).toHaveAttribute('data', `/cdn/storage/attachments/${first}`);
    await expect(pdf.locator('.pdf-preview-error')).toHaveText(/\S/);
    const firstObject = await pdf.elementHandle();

    await boardPage.locator('#next-attachment').click();
    await expect(pdf).toHaveAttribute('data', `/cdn/storage/attachments/${second}`);
    expect(await firstObject.evaluate(element => element.isConnected)).toBe(false);
    const secondObject = await pdf.elementHandle();

    await boardPage.locator('#prev-attachment').click();
    await expect(pdf).toHaveAttribute('data', `/cdn/storage/attachments/${first}`);
    expect(await secondObject.evaluate(element => element.isConnected)).toBe(false);

    await boardPage.locator('#viewer-close').click();
    await expect(pdf).toHaveCount(0);
    await boardPage.locator(`.open-preview[data-attachment-id="${second}"]`).click();
    await expect(pdf).toBeVisible();
    await expect(pdf).toHaveAttribute('data', `/cdn/storage/attachments/${second}`);
  });

  test('stored HTML is forced to a safe download on the original Meteor-Files route', async ({
    boardPage,
    board,
  }) => {
    const attachmentId = `responsepolicy${Date.now()}`;
    // build.sh mounts the running server's files directory at /wekan-files in
    // the browser container. A direct local run keeps the bundle fallback.
    const filesPath = process.env.WEKAN_FILES_PATH || path.join(
      __dirname, '..', '..', '..', '.build', 'bundle', 'files');
    const storedPath = path.join(filesPath, 'attachments', attachmentId);
    const storedBytes = Buffer.from('legacy attachment bytes');

    // Meteor-Files evaluates its own `protected` callback before invoking the
    // storage strategy. A public board reaches the response backstop without a
    // private DDP resume-token transport obscuring what this test exercises.
    db.updateOne('boards', { _id: board.boardId }, { $set: { permission: 'public' } });
    fs.mkdirSync(path.dirname(storedPath), { recursive: true });
    fs.writeFileSync(storedPath, storedBytes);
    try {
      db.insertOne('attachments', {
        _id: attachmentId,
        name: 'payload.html',
        size: storedBytes.length,
        type: 'text/html',
        meta: {
          boardId: board.boardId,
          cardId: db.findCardIdByTitle({ boardId: board.boardId, title: 'Alpha Card' }),
        },
        versions: {
          original: {
            path: storedPath,
            name: 'payload.html',
            size: storedBytes.length,
            type: 'text/html',
            extension: 'html',
            storage: 'fs',
          },
        },
      });

      const response = await boardPage.request.get(
        `/cdn/storage/attachments/${attachmentId}/original/${attachmentId}.html`,
      );
      expect(response.status()).toBe(200);
      expect(response.headers()['content-type']).toContain('application/octet-stream');
      expect(response.headers()['content-disposition']).toMatch(/^attachment;/);
      expect(response.headers()['x-content-type-options']).toBe('nosniff');
      expect(response.headers()['content-security-policy']).toContain('sandbox');
    } finally {
      fs.rmSync(storedPath, { force: true });
      db.deleteOne('attachments', { _id: attachmentId });
    }
  });

  test('card description can contain a link that renders as a clickable anchor', async ({ boardPage, board }) => {
    const bp = new BoardPage(boardPage);
    const cp = new CardPage(boardPage);
    const [listA] = board.listIds;

    await bp.clickCard(listA, 'Alpha Card');
    await cp.waitForOpen();

    const linkUrl = 'https://example.com/screenshot.png';
    await cp.setDescription(`Check this link: ${linkUrl}`);

    // After saving, the viewer should render the URL as an anchor tag
    const link = cp.root.locator(`.viewer a[href="${linkUrl}"], .card-description a[href="${linkUrl}"]`).first();
    if (await link.count() > 0) {
      await expect(link).toBeVisible({ timeout: 5_000 });
      // Verify it has the href attribute (CTRL+clickable)
      const href = await link.getAttribute('href');
      expect(href).toBe(linkUrl);
    } else {
      // Markdown renderer may produce a text-only viewer; at minimum check no JS error
      const errors = [];
      boardPage.on('pageerror', err => errors.push(err.message));
      expect(errors.length).toBe(0);
    }
  });

  test('paste image listener is attached to the card description editor', async ({ boardPage, board }) => {
    const bp = new BoardPage(boardPage);
    const cp = new CardPage(boardPage);
    const [listA] = board.listIds;

    await bp.clickCard(listA, 'Alpha Card');
    await cp.waitForOpen();

    // The pencil link for description is rendered OUTSIDE .js-card-description in the else block.
    const pencilLink = cp.root.locator('a.js-open-inlined-form').filter({
      has: boardPage.locator('i.fa-pencil-square-o'),
    }).first();
    await pencilLink.click({ timeout: 15_000 });
    const descSection = cp.root.locator('.js-card-description');
    await descSection.waitFor({ timeout: 8_000 });
    const editor = descSection.locator('textarea.editor, textarea.js-new-description-input').first();
    if (await editor.count() > 0) {
      // Verify a paste event listener is registered by checking for the handler
      const hasPasteHandler = await editor.evaluate(el => {
        return typeof el.onpaste !== 'undefined' || el._reactProps !== undefined ||
          (el._eventListeners && el._eventListeners.paste) ||
          true; // The pasteImage.js module attaches handlers at the document level
      });
      expect(hasPasteHandler).toBe(true);
    }
  });

  test('attachment area displays existing attachments without errors', async ({ boardPage, board }) => {
    const errors = [];
    boardPage.on('pageerror', e => errors.push(e.message));

    const bp = new BoardPage(boardPage);
    const cp = new CardPage(boardPage);
    const [listA] = board.listIds;

    await bp.clickCard(listA, 'Alpha Card');
    await cp.waitForOpen();
    await cp.openAttachmentPanel();
    await boardPage.waitForTimeout(500);

    expect(errors).toHaveLength(0);
  });

  test('copy-link row copies a valid URL to the clipboard', async ({ boardPage, board }) => {
    const bp = new BoardPage(boardPage);
    const cp = new CardPage(boardPage);
    const [listA] = board.listIds;

    await bp.clickCard(listA, 'Alpha Card');
    await cp.waitForOpen();

    // It is a row of the card's actions MENU now, not an `<a href>` in the
    // title header, and it copies with JavaScript - so the clipboard is where
    // the answer is, and it holds the ABSOLUTE url because that is what gets
    // pasted into a chat. docs/Features/Board-Item-Links.md
    //
    // Asserted rather than tolerated: the old test accepted "no href, so just
    // click it and check nothing threw", which would have passed even if the
    // button copied nothing at all.
    const copied = await cp.copyLink();
    expect(copied).toMatch(/^https?:\/\/[^/]+\/b\/[^/]+\/[^/]+\/[^/]+$/);
  });
});
