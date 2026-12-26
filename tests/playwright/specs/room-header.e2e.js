'use strict';

const { test, expect } = require('@playwright/test');
const path = require('node:path');
const { roomDeviceClass } = require('../../../client/lib/roomViewport');

// Exercise the real shell CSS without requiring a running board or database.
for (const [device, platform, userAgent, maxTouchPoints, mobile, ipad] of [
  ['iPad desktop', 'MacIntel', 'Macintosh', 5, false, true],
  ['iPad mobile', 'iPad', 'iPad', 5, true, true],
  ['iPad desktop with mobile UI', 'MacIntel', 'Macintosh', 5, true, true],
  ['iPhone', 'iPhone', 'iPhone', 5, true, false],
  ['Mac', 'MacIntel', 'Macintosh', 0, false, false],
  ['Android tablet', 'Linux', 'Android', 5, false, false],
]) {
  test('3D header stays at the top on ' + device, async ({ browser }) => {
    const deviceClass = roomDeviceClass({ platform, userAgent, maxTouchPoints });
    const page = await browser.newPage({ isMobile: browser.browserType().name() !== 'firefox', hasTouch: true });
    try {
      await page.setContent(`<!DOCTYPE html><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
        <body class="board-view ${mobile ? 'mobile-mode' : ''}">
          <div id="header-quick-access"><span class="home-icon"><a class="header-home-link">Home</a></span></div>
          <div id="content"><div class="room-entry ${deviceClass}"><div class="room-stage"><div class="room-nav"><div class="room-pad"></div></div></div></div></div>
        </body>`);
      for (const sheet of ['boards/roomView', 'main/layouts', 'main/header']) {
        await page.addStyleTag({ path: path.resolve(__dirname, '../../../client/components', sheet + '.css') });
      }
      const sizes = device === 'iPhone' ? [[375, 700], [812, 375]] : [[1180, 664], [1180, 712], [820, 1024]];
      for (const [width, height] of sizes) {
        await page.setViewportSize({ width, height });
        await expect(page.locator('body')).toHaveCSS('position', ipad ? 'relative' : 'fixed');
        const header = await page.locator('#header-quick-access').boundingBox();
        const home = await page.locator('.home-icon').boundingBox();
        expect(header.y).toBe(0);
        expect(home.y).toBeLessThan(24);
        expect(home.y).toBeGreaterThanOrEqual(0);
        const pad = await page.locator('.room-pad').boundingBox();
        expect(pad.y).toBeGreaterThan(header.y + header.height);
        expect(pad.y + pad.height).toBeCloseTo(height - 8, 0);
        const body = await page.locator('body').boundingBox();
        expect(body.height).toBeCloseTo(height, 0);
      }
    } finally {
      await page.close();
    }
  });
}
