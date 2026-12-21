'use strict';
const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const { navigateInApp, openBoard } = require('../helpers/auth');

for (const language of ['en', 'ku', 'ckb', 'tt', 'so', 'ny', 'mi', 'sm', 'tk_TM', 'yi', 'bho', 'mai', 'or_IN', 'kok', 'pap', 'ary', 'st', 'tn', 'nso', 'zu', 'zu-ZA', 'xh', 'ss', 'nd', 'ts', 've', 'bi', 'tpi', 'fj', 'to', 'haw', 'om', 'rw', 'rn', 'lg', 'wa', 'wa-RR', 'ace', 'gv', 'se', 've-CC', 'rup', 'ak', 'bm', 'ee', 'wo', 'ff', 'ks', 'bua', 'cv', 'sah', 'bo', 'dz', 'ti', 'qu', 'ay', 'gn', 've-PP', 'vo', 'tlh', 'nah', 'wal', 'zgh', 'kl', 'chr', 'iu', 'tig']) {
  const locale = require(`../../../imports/i18n/data/${language}.i18n.json`);
  test(`String Template help preserves literal examples and is hidden for other field types (${language})`, async ({ loggedInPage: page, board }) => {
    await page.evaluate(language => Meteor.callAsync('setLanguage', language), language);
    const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
    await navigateInApp(page, `/b/${board.boardId}/${board.slug}/${card._id}`);
    // The opened card is still drawing: a popup opened in that moment closed
    // again before its button could be clicked (ve-CC, Firefox, 1 in 67).
    // Open it until its Create button is there.
    await expect(async () => {
      if (!await page.locator('.js-open-create-custom-field').isVisible()) await page.locator('.js-open-custom-fields-settings').click();
      await expect(page.locator('.js-open-create-custom-field')).toBeVisible({ timeout: 3000 });
    }).toPass({ timeout: 30000 });
    await page.locator('.js-open-create-custom-field').click();
    await page.locator('.js-field-type').selectOption('stringtemplate');
    const hint = page.locator('.js-field-settings-stringtemplate p.quiet');
    await expect(hint).toBeVisible();
    await expect(hint).toHaveText(locale['custom-field-stringtemplate-context-hint']);
    await page.locator('.js-field-type').selectOption('text');
    await expect(hint).toBeHidden();
  });
}

function seedField(board, format, values) {
  db.updateOne('boards', { _id: board.boardId }, { $set: { allowsCustomFieldsOnMinicard: true } });
  const card = db.find('cards', { boardId: board.boardId })[0];
  const id = db.uid('stringTemplate');
  db.insertOne('customFields', {
    _id: id, boardIds: [board.boardId], name: 'Context template', type: 'stringtemplate',
    settings: { stringtemplateFormat: format, stringtemplateSeparator: ' / ' },
    showOnCard: true, showLabelOnMiniCard: true, automaticallyOnCard: false,
    alwaysOnCard: false, showSumAtTopOfList: false, createdAt: new Date(), modifiedAt: new Date(),
  });
  db.updateOne('cards', { _id: card._id }, { $push: { customFields: { _id: id, value: values } } });
  return { card, id };
}

test('String Template context updates on minicards and open details after titles, location and format change', async ({ loggedInPage: page, board }) => {
  const { card, id } = seedField(board,
    'C=%{card.title}; B=%{board.title}; L=%{list.title}; S={%swimlane.title}; V=%{value}', ['x']);
  try {
    await openBoard(page, board.boardId, board.slug);
    const mini = page.locator(`.js-minicard[data-card-id="${card._id}"]`);
    await expect(mini).toContainText(`C=${card.title};`);
    await mini.click();
    const detail = page.locator('.js-card-details .card-details-item-customfield').filter({ hasText: 'Context template' });
    const expected = (title, listId) => `C=${title}; B=${db.findOne('boards', { _id: board.boardId }).title}; L=${db.findOne('lists', { _id: listId }).title}; S=${db.findOne('swimlanes', { _id: card.swimlaneId }).title}; V=x`;
    await expect(detail).toContainText(expected(card.title, card.listId));
    db.updateOne('cards', { _id: card._id }, { $set: { title: 'Renamed & card', listId: board.listIds[1] } });
    db.updateOne('swimlanes', { _id: card.swimlaneId }, { $set: { title: 'Renamed lane' } });
    for (const view of [mini, detail]) await expect(view).toContainText(expected('Renamed & card', board.listIds[1]));
    db.updateOne('customFields', { _id: id }, { $set: { 'settings.stringtemplateFormat': 'NEW=%{card.title|urlencode}:%{value}' } });
    for (const view of [mini, detail]) await expect(view).toContainText('NEW=Renamed%20%26%20card:x');
  } finally { db.deleteMany('customFields', { _id: id }); }
});

for (const [description, regex, flags, input, replacement, expected] of [
  ['wide fixed-width groups', '^(?<part>a{2}){1200}!$', 'i', 'a'.repeat(2398) + 'AA!', 'Matched [$<part>]', 'Matched [AA]'],
  ['wide grouped alternatives', '^pre(?<part>a{1200}|b{1300})end$', '', 'pre' + 'b'.repeat(1300) + 'end', 'Matched [$<part>]', 'Matched [' + 'b'.repeat(1300) + ']'],
  ['wide nullable groups', '^(?:(?<part>a{600})?){1,10000}!$', '', 'a'.repeat(600) + '!', 'Matched [$<part>]', 'Matched [' + 'a'.repeat(600) + ']'],
  ['Unicode property line alternatives', String.raw`^(\p{L}+)$|^(\d+)$`, 'gmu', '猫é\n123', '[$1/$2]', /\[猫é\/\]\s*\[\/123\]/],
  ['line-prefix alternatives', String.raw`^(\d+)|^(cat)`, 'gm', '12 tail\ncatapult', '[$1/$2]', /\[12\/\] tail\s*\[\/cat\]apult/],
  ['absolute end and line-end alternatives', String.raw`(\d+)(?![\s\S])|(cat)$`, 'gm', '123\ncat\n456', '[$1/$2]', /123\s*\[\/cat\]\s*\[456\/\]/],
  ['nullable line-end alternatives', String.raw`(?<digits>\d*)$|(cat)$`, 'gm', 'x123\ncat', '[$<digits>/$2]', /x\[123\/\]\[\/\]\s*\[\/cat\]\[\/\]/],
  ['cross-line suffix alternatives', String.raw`(start\n\d+)$|(cat)$`, 'g', 'prefix\nstart\n456', '[$1/$2]', /prefix\s*\[start\s*456\/\]/],
  ['CRLF line alternatives', String.raw`^(\d+)\r?$|^(cat)\r?$`, 'gm', '12\r\ncat\r\n34', '[$1/$2]', /\[12\/\]\s*\[\/cat\]\s*\[34\/\]/],
  ['unanchored variable-width alternatives', String.raw`(\d+)|(cat)`, 'gu', '猫12 cat 003', '[$1/$2]', '猫[12/] [/cat] [003/]'],
  ['unanchored before-match alternatives', String.raw`(\d+)|(cat)`, 'gu', '猫12 cat', "$`|$1|$2", '猫猫|12| 猫12 ||cat'],
  ['unanchored word-boundary alternatives', String.raw`(\d+)|\b(cat)`, 'gu', '猫12cat cat 003', '[$1/$2]', '猫[12/]cat [/cat] [003/]'],
  ['cross-line multiline alternatives', String.raw`^start\n(\d+)$|^(cat)$`, 'gm', 'start\n12\ncat\nstart\n345', '[$1/$2]', /\[12\/\]\s*\[\/cat\]\s*\[345\/\]/],
  ['nested variable-width alternatives', String.raw`(?<outer>(?<run>\d+|cat))`, 'g', '12 cat 003', '[$<run>/$1/$2/$<missing>]', '[12/12/12/] [cat/cat/cat/] [003/003/003/]'],
  ['anchored branch-local alternatives', String.raw`^(?:(\d+)|(cat))$`, 'gm', '12\ncat\nx12', '[$1/$2]', /\[12\/\]\s*\[\/cat\]\s*x12/],
  ['literal-wrapped branch alternatives', String.raw`pre((\d+)|(cat))end`, 'g', 'pre12end precatend prexend', '[$&/$1/$2/$3]', '[pre12end/12/12/] [precatend/cat//cat] prexend'],
  ['distinct enclosing capture spans', String.raw`(pre((\d+)|(cat))end)`, 'g', 'pre12end precatend', '[$1/$2/$3/$4]', '[pre12end/12/12/] [precatend/cat//cat]'],
  ['lazy line-end alternatives', String.raw`(\d{2,3}?)$|(ca+t)$`, 'gm', 'x123\nbobcat', '[$1/$2]', /x\[123\/\]\s*bob\[\/cat\]/],
  ['line-anchored bracket alternatives', String.raw`^([^\n!]+!)$|^([0-9\]]+)$`, 'gm', 'one!\n123\n]]]', '[$1/$2]', /\[one!\/\]\s*\[\/123\]\s*\[\/\]\]\]\]/],
  ['caseless Unicode alternatives', 'k(a)|ſ(b)', 'giu', 'Ka ſb ka Sb', '[$&/$1/$2]', '[Ka/a/] [ſb//b] [ka/a/] [Sb//b]'],
]) {
  test(`String Template regex preserves captures in ${description}`, async ({ loggedInPage: page, board }) => {
    const format = '$' + JSON.stringify({ regex, flags, replace: replacement });
    const { card, id } = seedField(board, format, [input]);
    try {
      await openBoard(page, board.boardId, board.slug);
      const mini = page.locator(`.js-minicard[data-card-id="${card._id}"]`);
      await expect(mini).toContainText(expected);
      await mini.locator('.minicard-title').click();
      const detail = page.locator('.js-card-details .card-details-item-customfield').filter({ hasText: 'Context template' });
      await expect(detail).toContainText(expected);
    } finally { db.deleteMany('customFields', { _id: id }); }
  });
}

test('String Template URLs encode parameters, retain regex formatting and leave unknown fields visible', async ({ loggedInPage: page, board }) => {
  const { card, id } = seedField(board,
    '[Print](https://example.org/?v=%{value|urlencode}&c=%{card.title|urlencode}) REGEX=${"regex":"a{2}","replace":"X"} UNKNOWN=%{card.secret}', ['aa & ö']);
  try {
    await openBoard(page, board.boardId, board.slug);
    const mini = page.locator(`.js-minicard[data-card-id="${card._id}"]`);
    await expect(mini).toContainText('REGEX=X & ö UNKNOWN=%{card.secret}');
    await mini.locator('.minicard-title').click();
    const detail = page.locator('.js-card-details .card-details-item-customfield').filter({ hasText: 'Context template' });
    for (const view of [mini, detail]) {
      await expect(view.getByRole('link', { name: 'Print', exact: true })).toHaveAttribute('href',
        `https://example.org/?v=aa%20%26%20%C3%B6&c=${encodeURIComponent(card.title)}`);
      await expect(view).toContainText('REGEX=X & ö UNKNOWN=%{card.secret}');
    }
    db.updateOne('customFields', { _id: id }, { $set: { 'settings.stringtemplateFormat': '${"regex":"[","replace":"x"} %{card.title}' } });
    // The Markdown viewer applies typographic quotes to ordinary prose.
    for (const view of [mini, detail]) {
      await expect.poll(async () => (await view.innerText()).replace(/[“”]/g, '"'))
        .toContain('${"regex":"[","replace":"x"}');
    }
  } finally { db.deleteMany('customFields', { _id: id }); }
});


test('linked String Templates use the source card context rather than the viewing board', async ({ loggedInPage: page, board, user, user2 }) => {
  const hidden = db.seedBoard({ ownerId: user2.id, title: 'Private template board', listCount: 1, cardTitlesPerList: [['Secret title']] });
  const hiddenCard = db.find('cards', { boardId: hidden.boardId })[0];
  const source = db.seedBoard({ ownerId: user.id, title: 'Source template board', listCount: 1, cardTitlesPerList: [['Source title']] });
  const { card, id } = seedField(source, '%{card.title} / %{board.title} / %{list.title} / %{swimlane.title}', ['x']);
  const linkedId = db.uid('linkedTemplate');
  const targetCard = db.find('cards', { boardId: board.boardId })[0];
  db.updateOne('boards', { _id: board.boardId }, { $set: { allowsCustomFieldsOnMinicard: true } });
  db.insertOne('cards', { ...card, _id: linkedId, linkedId: card._id, type: 'cardType-linkedCard',
    title: 'Stale copied title', boardId: board.boardId, listId: targetCard.listId, swimlaneId: targetCard.swimlaneId });
  try {
    await openBoard(page, board.boardId, board.slug);
    const mini = page.locator(`.js-minicard[data-card-id="${linkedId}"]`);
    const expected = `Source title / Source template board / ${db.findOne('lists', { _id: card.listId }).title} / ${db.findOne('swimlanes', { _id: card.swimlaneId }).title}`;
    await expect(mini).toContainText(expected);
    await mini.locator('.minicard-title').click();
    const detail = page.locator('.js-card-details .card-details-item-customfield').filter({ hasText: 'Context template' });
    await expect(detail).toContainText(expected);
    db.updateOne('cards', { _id: card._id }, { $set: { title: 'Changed source title' } });
    for (const view of [mini, detail]) await expect(view).toContainText(expected.replace('Source title', 'Changed source title'));
    // A forged source placement must not publish private-board titles.
    db.updateOne('cards', { _id: card._id }, { $set: { listId: hiddenCard.listId, swimlaneId: hiddenCard.swimlaneId } });
    for (const view of [mini, detail]) await expect(view).toContainText('%{list.title} / %{swimlane.title}');
    expect(await page.evaluate(card => ({
      list: !!Meteor.connection._stores.lists?._getCollection?.().findOne(card.listId),
      swimlane: !!Meteor.connection._stores.swimlanes?._getCollection?.().findOne(card.swimlaneId),
    }), hiddenCard)).toEqual({ list: false, swimlane: false });
  } finally {
    db.deleteMany('customFields', { _id: id });
    db.cleanup({ boardIds: [source.boardId, hidden.boardId] });
  }
});
