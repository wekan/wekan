'use strict';

async function selectBoardView(page, selector) {
  const menu = page.locator('.pop-over[data-popup="boardChangeViewPopup"]');
  // Applying a language can re-render the header while the menu opens.
  // An open menu may cover the trigger, so use it before retrying the opener.
  for (let attempt = 0; ; attempt++) {
    if (!await menu.isVisible()) await page.locator('.js-toggle-board-view').first().click();
    try {
      await menu.locator(selector).click({ timeout: 5000 });
      return;
    } catch (error) {
      if (attempt === 2) throw error;
      if (await menu.isVisible()) await menu.locator('.js-close-pop-over').click();
    }
  }
}

module.exports = { selectBoardView };
