'use strict';

const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test, expect } = require('@playwright/test');

const css = readFileSync(join(__dirname, '../../../client/components/lists/list.css'), 'utf8');

test('#7012: desktop list titles share the toolbar row and wrap within it', async ({ page }) => {
  await page.setContent(`
    <div style="width: 240px">
      <div class="list">
        <div class="list-header">
          <div class="js-inlined-form-wrapper">
            <a class="js-collapse">▾</a>
            <div class="list-header-title">
              <h2 class="list-header-name"><span class="viewer">Doing</span></h2>
            </div>
            <div class="list-header-menu">
              <a class="list-header-handle-desktop">↔</a>
              <a class="list-header-plus-top">+</a>
              <a class="js-open-list-menu">☰</a>
              <a class="list-header-plus-top">⊞</a>
            </div>
          </div>
        </div>
      </div>
    </div>
  `);
  await page.addStyleTag({ content: css });

  const row = page.locator('.js-inlined-form-wrapper');
  const caret = page.locator('.js-collapse');
  const title = page.locator('.list-header-title');
  const menu = page.locator('.list-header-menu');
  const shortTitle = await title.boundingBox();
  expect((await caret.boundingBox()).y).toBe(shortTitle.y);
  expect((await menu.boundingBox()).y).toBe(shortTitle.y);

  await title.locator('.viewer').evaluate(element => {
    element.textContent = 'LongListTitleWithoutSpaces'.repeat(3);
  });
  const longTitle = await title.boundingBox();
  expect(longTitle.height).toBeGreaterThan(shortTitle.height);
  expect(longTitle.x + longTitle.width).toBeLessThanOrEqual((await menu.boundingBox()).x);

  await row.evaluate(element => { element.dir = 'rtl'; });
  const rtlTitle = await title.boundingBox();
  const rtlMenu = await menu.boundingBox();
  expect(rtlMenu.x + rtlMenu.width).toBeLessThanOrEqual(rtlTitle.x);
  expect((await caret.boundingBox()).x).toBeGreaterThan(rtlTitle.x);
});
