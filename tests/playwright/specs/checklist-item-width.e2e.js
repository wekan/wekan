'use strict';

const { test, expect } = require('@playwright/test');
const path = require('node:path');

test('checklist paragraphs follow the available width of the card (#6963)', async ({ page }) => {
  await page.setContent(`
    <div id="card" style="width: 1100px">
      <div class="checklist-item">
        <div class="check-box-container"></div>
        <div class="item-title"><div class="viewer">
          <p>Review the acceptance criteria and check that every requirement has a test.</p>
        </div></div>
      </div>
    </div>
  `);
  await page.addStyleTag({
    path: path.resolve(__dirname, '../../../client/components/cards/checklists.css'),
  });

  const paragraph = page.locator('.item-title .viewer p');
  const title = page.locator('.item-title');
  await expect(paragraph).toBeVisible();
  expect((await paragraph.boundingBox()).width).toBeGreaterThan(420);
  expect((await paragraph.boundingBox()).width).toBeCloseTo((await title.boundingBox()).width, 0);

  await page.locator('#card').evaluate(card => { card.style.width = '280px'; });
  expect((await paragraph.boundingBox()).width).toBeCloseTo((await title.boundingBox()).width, 0);
  expect(await paragraph.evaluate(p => p.scrollWidth)).toBeLessThanOrEqual(280);
});
