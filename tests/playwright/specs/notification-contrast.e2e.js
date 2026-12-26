'use strict';

const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const { THEME_CATEGORIES } = require('../../../models/lib/themeCategories');
const themes = Object.values(THEME_CATEGORIES).flat();

for (const layout of ['classic', 'clear']) {
  test(`${layout} notifications stay legible in every board theme`, async ({ boardPage: page, board, user }) => {
    await checkDrawer(page, board, user, layout);
  });
}

async function checkDrawer(page, board, user, layout) {
  const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  const activityId = db.uid('notification-contrast');
  db.insertOne('activities', {
    _id: activityId, userId: user.id, activityType: 'createCard',
    boardId: board.boardId, cardId: card._id, cardTitle: card.title,
    listId: card.listId, swimlaneId: card.swimlaneId, createdAt: new Date(),
  });
  try {
    db.updateOne('boards', { _id: board.boardId }, { $set: { color: 'clearblue' } });
    db.updateOne('users', { _id: user.id }, { $set: {
      'profile.notificationDelivery.tray': { layout, grouping: 'none' },
      'profile.notifications': [{ activity: activityId, read: null }],
    } });
    await page.reload();
    await expect(page.locator('#header-quick-access')).toHaveClass(/board-color-clearblue/);
    await page.locator('#notifications .notifications-drawer-toggle.alert').click();
    const drawer = page.locator('#notifications-drawer');
    const item = layout === 'clear' ? '.notification-clear-item' : '.activity-desc';
    await expect(drawer.locator(item)).toContainText(card.title);
    await drawer.locator('.notification-menu-toggle').click();
    await expect(drawer.locator('.notification-menu')).toBeVisible();
    // Keep the live drawer and change only the theme class on its enclosing bar.
    // Measure rendered text against the nearest opaque surface, including alpha.
    const failures = await drawer.evaluate((panel, { colors, item }) => {
      const header = panel.closest('#header-quick-access');
      const original = header.className;
      const failures = [];
      const rgba = value => value.match(/[0-9.]+/g).map(Number);
      function luminance(rgb) {
        const [r, g, b] = rgb.map(value => {
          const v = value / 255;
          return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      }
      for (const theme of colors) {
        header.className = original.replace('board-color-clearblue', 'board-color-' + theme);
        for (const selector of [
          '.notifications-drawer-toggle.alert', '#notifications-drawer h5',
          '.notification-menu .menu-item span:last-child', item, item + ' a', '.notification-date small',
          ...(item === '.activity-desc' ? ['.activity-member'] : []),
        ]) {
          const el = header.querySelector(selector);
          const ink = rgba(getComputedStyle(el).color);
          let surface = el;
          while (rgba(getComputedStyle(surface).backgroundColor)[3] === 0) surface = surface.parentElement;
          const bg = rgba(getComputedStyle(surface).backgroundColor);
          const alpha = ink[3] ?? 1;
          const fg = ink.slice(0, 3).map((v, i) => v * alpha + bg[i] * (1 - alpha));
          const a = luminance(fg), b = luminance(bg);
          const contrast = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
          if (contrast < 4.5) failures.push({ theme, selector, contrast });
        }
      }
      header.className = original;
      return failures;
    }, { colors: themes, item });
    expect(failures).toEqual([]);
  } finally {
    db.deleteOne('activities', { _id: activityId });
  }
}
