'use strict';
const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
async function openSettings(page, section) {
  await page.evaluate(section => {
    Popup.close();
    const opener = document.body;
    const evt = {currentTarget: opener, target: opener, preventDefault() {}, stopPropagation() {}};
    // Board Settings / Card is opened as the cog menu does: with no card.
    if (section === 'Card') Popup.open('boardCardSettings').call({currentData: () => ({})}, evt);
    else Popup.open(`board${section}Settings`)(evt);
  }, section);
  // Since 2026-10-28 Board Settings / Card is the card's Card Settings
  // (cardSettingsInline): its Draggable table is in the Card section's
  // hamburger, as in board-settings-columns.e2e.js, not in the popup itself.
  if (section === 'Card') {
    const pane = page.locator('.pop-over[data-popup="boardCardSettingsPopup"] .js-card-settings-pane[data-side="card"]');
    const cardSection = pane.locator('.js-card-settings-section[data-section="card"]');
    await cardSection.locator('.js-open-card-settings-section-menu').click();
    await expect(cardSection.locator('.js-card-settings-panel[data-kind="section"] .board-drag-settings')).toBeVisible();
  }
}
for (const language of ['en', 'ku', 'ckb', 'tt', 'so', 'ny', 'mi', 'sm', 'tk_TM', 'yi', 'bho', 'mai', 'or_IN', 'kok', 'pap', 'ary', 'st', 'tn', 'nso', 'zu', 'zu-ZA', 'xh', 'ss', 'nd', 'ts', 've', 'bi', 'tpi', 'fj', 'to', 'haw', 'om', 'rw', 'rn', 'lg', 'wa', 'wa-RR', 'ace', 'gv', 'se', 've-CC', 'rup', 'ak', 'bm', 'ee', 'wo', 'ff', 'ks', 'bua', 'cv', 'sah', 'bo', 'dz', 'ti', 'qu', 'ay', 'gn', 've-PP', 'vo', 'tlh', 'nah', 'wal', 'zgh', 'kl', 'iu', 'tig', 'chr']) {
const locale = require(`../../../imports/i18n/data/${language}.i18n.json`);
test(`board drag columns default checked, persist independently and update sortables (${language})`, async ({ boardPage: page, board }) => {
  await page.evaluate(language => Meteor.callAsync('setLanguage', language), language);
  for (const [section, kinds] of [['Swimlane', ['swimlane']], ['List', ['list']], ['Card', ['card', 'checklist', 'item', 'subtask']]]) {
    await openSettings(page, section);
    await expect(page.locator('.board-drag-settings thead th').nth(1)).toContainText(locale.draggable);
    for (const kind of kinds) {
      const checkbox = page.locator(`.js-board-drag-setting[data-kind="${kind}"]`);
      await expect(checkbox).toBeChecked();
      const fields = {
        swimlane: 'allowsSwimlaneDragging', list: 'allowsListDragging', card: 'allowsCardDragging',
        checklist: 'allowsChecklistDragging', item: 'allowsChecklistItemDragging', subtask: 'allowsSubtaskDragging',
      };
      await checkbox.uncheck();
      await expect.poll(() => db.findOne('boards', { _id: board.boardId })[fields[kind]]).toBe(false);
      // The HTML5 board redraws its settings after saving.
      await expect.poll(() => page.evaluate(() => window.up?.network?.isBusy() ?? false)).toBe(false);
      await expect(checkbox).toBeEnabled();
      await expect(checkbox).not.toBeChecked();
    }
  }
  await page.reload();
  if (await page.evaluate(() => typeof window.jQuery?.fn?.sortable === 'function')) {
    await expect.poll(() => page.locator('.js-minicards').first().evaluate(node => $(node).data('uiSortable')?.options.disabled)).toBe(true);
    await expect.poll(() => page.locator('.js-lists').first().evaluate(node => $(node).data('uiSortable')?.options.disabled)).toBe(true);
    await expect.poll(() => page.locator('.js-swimlanes').evaluate(node => $(node).data('uiSortable')?.options.items)).toBe('.no-draggable-swimlanes');
  } else {
    await expect(page.locator('.board-wrapper')).toHaveAttribute('data-card-drag', 'off');
    for (const section of ['Swimlane', 'List']) {
      await openSettings(page, section);
      await expect(page.locator(`.js-board-drag-setting[data-kind="${section.toLowerCase()}"]`)).not.toBeChecked();
    }
  }
  await openSettings(page, 'Card');
  for (const kind of ['card', 'checklist', 'item', 'subtask']) await expect(page.locator(`[data-kind="${kind}"].js-board-drag-setting`)).not.toBeChecked();
  expect(db.findOne('boards', {_id: board.boardId}).allowsCardDragging).toBe(false);
  await page.locator('[data-kind="card"].js-board-drag-setting').check();
  await expect.poll(() => db.findOne('boards', {_id: board.boardId}).allowsCardDragging).toBe(true);
  expect(db.findOne('boards', {_id: board.boardId}).allowsChecklistItemDragging).toBe(false);
});
}
test('deny foreign board settings and disabled mixed drag, retain explicit menu moves', async ({ boardPage: page, board, user2 }) => {
  const other = db.seedBoard({ownerId: user2.id, cardTitlesPerList: [['Private']]});
  const call = (method, ...args) => page.evaluate(async ({method, args}) => {
    try { return {result: await Meteor.callAsync(method, ...args)}; }
    catch (error) { return {error: error.error}; }
  }, {method, args});
  try {
    expect((await call('setBoardDragging', other.boardId, 'card', false)).error).toBe('not-authorized');
    expect((await call('setBoardDragging', board.boardId, 'unknown', false)).error).toBe('invalid-setting');
    expect((await call('setBoardDragging', board.boardId, 'card', 'false')).error).toBeDefined();
    expect((await call('setBoardDragging', board.boardId, 'card', false)).error).toBeUndefined();
    const card = db.findOne('cards', {boardId: board.boardId, title: 'Alpha Card'});
    const selection = [{kind:'card', id:card._id}];
    const target = {boardId:board.boardId, swimlaneId:board.swimlaneId, listId:board.listIds[1]};
    expect((await call('moveBoardObjects', board.boardId, selection, target, {drag:true})).error).toBe('drag-disabled');
    expect(db.findOne('cards', {_id:card._id}).listId).toBe(card.listId);
    expect((await call('moveBoardObjects', board.boardId, selection, target)).error).toBeUndefined();
    expect(db.findOne('cards', {_id:card._id}).listId).toBe(board.listIds[1]);
    expect(db.findOne('boards', {_id:other.boardId}).allowsCardDragging).not.toBe(false);
  } finally { db.cleanup({boardIds:[other.boardId]}); }
});
for (const handles of [false, true]) test(`disabled checklist items stay put on minicards and opened cards (handles ${handles})`, async ({boardPage: page, board, user}) => {
  const BoardPage = require('../pages/BoardPage');
  const CardPage = require('../pages/CardPage');
  const bp = new BoardPage(page), cp = new CardPage(page);
  await page.setViewportSize({width:1500, height:1300});
  db.updateOne('users', {_id:user.id}, {$set:{'profile.showDesktopDragHandles':handles}});
  const card = db.findOne('cards', {boardId:board.boardId, title:'Alpha Card'});
  const id = db.uid('check');
  db.insertOne('checklists', {_id:id, cardId:card._id, boardId:board.boardId, title:'Locked tasks', sort:0, showChecklistAtMinicard:true, createdAt:new Date()});
  for (let sort=0; sort<3; sort++) db.insertOne('checklistItems', {_id:db.uid('item'), cardId:card._id, boardId:board.boardId, checklistId:id, title:String(sort+1), sort, isFinished:false});
  await page.evaluate(boardId => Meteor.callAsync('setBoardDragging', boardId, 'item', false), board.boardId);
  await page.reload();
  // Where the rows are, read twice 150 ms apart.
  const rowsAt = items => items.evaluateAll(rows => rows.map(row => Math.round(row.getBoundingClientRect().top)).join(','));
  const drag = async items => {
    await expect(items).toHaveCount(3);
    await items.last().scrollIntoViewIfNeeded();
    await items.first().hover();
    // The opened card is still drawing the sections above its checklist for a
    // moment, and they push the rows down: in Firefox they moved 50 px between
    // measuring and releasing, and the release landed on item 1's own title
    // (opening its editor) or in the wrong slot. Drag once the rows hold still.
    await expect.poll(async () => {
      const before = await rowsAt(items);
      await page.waitForTimeout(150);
      return before === await rowsAt(items);
    }, { timeout: 15000 }).toBe(true);
    const grip = items.first().locator('.checklistitem-handle');
    const from = await (handles && await grip.isVisible() ? grip : items.first()).boundingBox();
    const to = await items.last().boundingBox();
    await page.mouse.move(from.x+from.width/2, from.y+from.height/2);
    await page.mouse.down();
    // Release a little below the last row, not 2 px inside its bottom edge: that
    // edge is the sortable's own boundary and the drop landed one slot short.
    await page.mouse.move(from.x+from.width/2, to.y+to.height+30, {steps:20});
    await page.mouse.up();
  };
  const titles = items => items.locator('.item-title').allTextContents().then(values => values.map(value => value.trim()));
  const miniItems = bp.minicard(board.listIds[0], 'Alpha Card').locator('.js-checklist-item');
  await drag(miniItems);
  expect(await titles(miniItems)).toEqual(['1','2','3']);
  expect(db.findOne('cards', {_id:card._id}).listId).toBe(card.listId);
  await bp.clickCard(board.listIds[0], 'Alpha Card');
  await cp.waitForOpen();
  const items = cp.root.locator('.js-checklist-item');
  await drag(items);
  expect(await titles(items)).toEqual(['1','2','3']);
  await page.evaluate(boardId => Meteor.callAsync('setBoardDragging', boardId, 'item', true), board.boardId);
  if (await page.evaluate(() => typeof window.jQuery?.fn?.sortable === 'function')) {
    await expect.poll(() => items.first().evaluate(node => $(node).closest('.js-checklist-items').sortable('option', 'disabled'))).toBe(false);
  } else {
    await expect.poll(() => items.first().evaluate(node => Boolean(node.closest('.js-checklist-items').dataset.sortUrl))).toBe(true);
    if (handles) await expect(items.first().locator('.checklistitem-handle')).toBeVisible();
  }
  await drag(items);
  await expect.poll(() => titles(items)).toEqual(['2','3','1']);
});
