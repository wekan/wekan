'use strict';

const { test, expect } = require('@playwright/test');
const path = require('node:path');

test('3D player outlines and front-facing shoes stay aligned while walking', async ({ page }) => {
  await page.setContent(`<div class="room-person walking" style="--shirt:#bc8359">
    <div class="room-head"></div><div class="room-arms"></div>
    <div class="room-shirt"><div class="room-name">Alex</div></div>
    <div class="room-pants"><div class="room-leg"></div><div class="room-leg"></div></div>
  </div>`);
  await page.addStyleTag({ path: path.resolve(__dirname, '../../../client/components/boards/roomView.css') });
  const styles = await page.locator('.room-person').evaluate(person => {
    const shirt = person.querySelector('.room-shirt');
    const outline = getComputedStyle(person, '::after');
    const arms = person.querySelector('.room-arms');
    const legs = Array.from(person.querySelectorAll('.room-leg'));
    return {
      outline: outline.backgroundColor,
      shape: outline.clipPath,
      shirt: getComputedStyle(shirt).clipPath,
      color: getComputedStyle(shirt).backgroundColor,
      arms: ['::before', '::after'].map(side => getComputedStyle(arms, side).boxShadow),
      shoes: legs.map(leg => {
        const toe = getComputedStyle(leg, '::after');
        return [toe.backgroundColor, toe.left, toe.right, toe.bottom, toe.borderBottomColor, toe.borderBottomStyle];
      }),
    };
  });
  expect(styles.outline).toBe('rgb(0, 0, 0)');
  expect(styles.shape).toContain('polygon');
  expect(styles.shape).toBe(styles.shirt);
  for (const shadow of styles.arms) expect(shadow).toContain('rgb(0, 0, 0)');
  expect(styles.color).toBe('rgb(188, 131, 89)');
  expect(styles.shoes).toHaveLength(2);
  for (const shoe of styles.shoes) {
    expect(shoe).toEqual([styles.color, '0px', '0px', '0px', 'rgb(0, 0, 0)', 'solid']);
  }
});

test('3D avatar images let the room show through while initials retain their colour', async ({ page }) => {
  await page.setContent(`<div class="room-head"><a class="member">
    <img class="avatar avatar-image" alt="" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='52' height='52'%3E%3Ccircle cx='26' cy='26' r='12'/%3E%3C/svg%3E">
  </a></div>
  <div class="room-head"><a class="member">
    <span class="avatar avatar-initials" style="background-color:#1975ce">AL</span>
  </a></div>`);
  for (const sheet of ['users/userAvatar', 'boards/roomView']) {
    await page.addStyleTag({ path: path.resolve(__dirname, '../../../client/components', sheet + '.css') });
  }
  await page.locator('img').evaluate(img => img.decode());
  await expect(page.locator('.room-head .member').first()).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(page.locator('.avatar-image')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  const frame = await page.locator('.room-head .member').first().boundingBox();
  const photo = await page.locator('.avatar-image').boundingBox();
  expect(photo.y).toBeCloseTo(frame.y);
  expect(photo.x + photo.width / 2).toBeCloseTo(frame.x + frame.width / 2);
  expect(photo.height * 0.8).toBeCloseTo(frame.height);
  expect(photo.width).toBeCloseTo(photo.height);
  await expect(page.locator('.avatar-initials')).toHaveCSS('transform', 'none');
  await expect(page.locator('.avatar-initials')).toHaveCSS('background-color', 'rgb(25, 117, 206)');
});

test('3D portrait keeps both mouth corners above the shirt and clips shoulders', async ({ page }) => {
  await page.setContent(`<div class="room-person" style="left:0;top:0;pointer-events:auto">
    <div class="room-head"><a class="member"><img class="avatar avatar-image" alt=""
      src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='480' height='640'%3E%3Crect width='480' height='640' fill='white'/%3E%3C/svg%3E">
    </a></div>
    <div class="room-shirt"></div>
  </div>`);
  for (const sheet of ['users/userAvatar', 'boards/roomView']) {
    await page.addStyleTag({ path: path.resolve(__dirname, '../../../client/components', sheet + '.css') });
  }
  const visible = await page.locator('img').evaluate(async img => {
    await img.decode();
    const box = img.getBoundingClientRect();
    // Map landmarks on the 480 × 640 portrait through object-fit: cover.
    // Hit testing checks the actual clip and stacking against the collar.
    const scale = Math.max(box.width / img.naturalWidth, box.height / img.naturalHeight);
    function onFace(x, y) {
      return document.elementFromPoint(
        box.left + box.width / 2 + (x - img.naturalWidth / 2) * scale,
        box.top + (box.height - img.naturalHeight * scale) * 0.75 + y * scale,
      ) === img;
    }
    return [onFace(202, 442), onFace(294, 442), onFace(245, 462), onFace(240, 535)];
  });
  expect(visible).toEqual([true, true, true, false]);
});
