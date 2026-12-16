'use strict';

const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');

// Exercise the cascade in client import order, independently of board data,
// the signed-in member's preferences and the server's chosen site theme.
test('default board hierarchy, keyboard focus and theme overrides', async ({ page }) => {
  const root = path.resolve(__dirname, '../../..');
  const imports = fs.readFileSync(path.join(root, 'client/styles.js'), 'utf8');
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.setContent(`
    <body class="desktop-mode">
      <div id="header-quick-access">
        <button class="board-header-btn js-toggle-header-icons-collapsed"><i class="fa">«</i></button>
      </div>
      <div class="swimlane"><div class="list">
        <div class="list-header"><h2 class="list-header-name">Ready</h2></div>
        <div class="list-body"><div class="minicard-wrapper">
          <div class="minicard"><div class="minicard-title">Review changes</div></div>
        </div></div>
      </div></div>
      <button class="primary">Save</button><button class="negate">Delete</button>
    </body>`);
  for (const [, file] of imports.matchAll(/^import '([^']+\.css)';/gm)) {
    // Resolve the print/screen reset locally on the blank fixture page.
    const content = fs.readFileSync(path.join(root, file), 'utf8')
      .replace('@import url("../../../public/css/reset.css") print, screen;',
        () => fs.readFileSync(path.join(root, 'public/css/reset.css'), 'utf8'));
    await page.addStyleTag({ content });
  }
  const header = page.locator('#header-quick-access');
  const card = page.locator('.minicard');
  const title = page.locator('.minicard-title');
  await expect(header).toHaveCSS('background-color', 'rgb(53, 101, 138)');
  await expect(page.locator('.list-header-name')).toHaveCSS('font-size', '16px');
  await expect(title).toHaveCSS('font-size', '14px');
  await expect(card).toHaveCSS('border-radius', '8px');
  await expect(card).toHaveCSS('margin-bottom', '8px');
  await expect(page.locator('.minicard-wrapper')).toHaveCSS('margin-bottom', '0px');
  await expect(page.locator('.fa')).toHaveCSS('font-size', '16px');
  // macOS may skip buttons during Tab traversal. Exercise keyboard activation
  // directly, as the live board spec does for the Blaze handler.
  await header.locator('button').press('Space');
  await expect(header.locator('button')).toBeFocused();
  await expect(header.locator('button')).toHaveCSS('outline-style', 'solid');
  await header.evaluate(el => el.classList.add('board-color-dark'));
  await expect(header).toHaveCSS('background-color', 'rgb(44, 62, 81)');
  await page.evaluate(() => {
    document.body.classList.add('has-custom-theme-color');
    document.documentElement.style.setProperty('--theme-accent', '#345678');
    document.documentElement.classList.add('has-ui-font-size');
    document.documentElement.style.setProperty('--wekan-ui-font-size', '125%');
  });
  await expect(header).toHaveCSS('background-color', 'rgb(52, 86, 120)');
  await expect(page.locator('.primary')).toHaveCSS('background-color', 'rgb(52, 86, 120)');
  await expect(page.locator('.negate')).toHaveCSS('background-color', 'rgb(180, 35, 24)');
  await expect(title).toHaveCSS('font-size', '17.5px');
  await page.setViewportSize({ width: 375, height: 800 });
  await page.evaluate(() => {
    document.documentElement.classList.remove('has-ui-font-size');
    document.documentElement.dir = 'rtl';
    document.body.className = 'mobile-mode';
  });
  await expect(title).toHaveCSS('font-size', '16px');
  await expect(card).toHaveCSS('padding-inline-start', '16px');
  await expect(card).toHaveCSS('padding-inline-end', '16px');
  expect((await card.boundingBox()).width).toBeLessThanOrEqual(375);
  await card.evaluate(el => {
    el.style.backgroundColor = '#ffeeaa';
    el.classList.add('minicard-unread-comments');
  });
  await expect(card).toHaveCSS('background-color', 'rgb(255, 238, 170)');
  await expect(card).toHaveCSS('box-shadow', /inset/);
});
