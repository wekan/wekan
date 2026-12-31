'use strict';
// "People in the file" (models/lib/importMembersMode.js): for every import
// source, the people named in the file become existing users chosen in the
// map-members step, placeholder users keeping their names, or the person
// importing. ClickUp is a source of the generalized importer, whose people the
// page reads through the server's parser (importBoard with previewPeople).
const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const { navigateInApp } = require('../helpers/auth');
const { waitForImportedBoard } = require('../helpers/import');

const csv = person => `Task Name,Status,Assignees\nPeople card,to do,[${person}]\n`;
const peopleOf = card => [...(card.members || []), ...(card.assignees || [])];

async function fillClickUp(page, person) {
  await navigateInApp(page, '/import/clickup');
  await page.locator('.js-method-file').check();
  await page.locator('#import-textarea').fill(csv(person));
}

async function chooseMode(page, mode) {
  await page.locator(`.js-import-members-mode[data-mode="${mode}"]`).click();
  await expect(page.locator(`.js-import-members-mode[data-mode="${mode}"] .materialCheckBox`)).toHaveClass(/is-checked/);
}

for (const language of ['st', 'co', 'sw', 'mt', 'en', 'zu', 'zu-ZA', 'xh', 'pap', 'eo', 'fi', 'sv', 'nb', 'da', 'it', 'de', 'de-AT', 'de-CH', 'de_DE', 'fr', 'fr-FR', 'fr-BE', 'fr-CA', 'fr-CH', 'es', 'es-AR', 'es-CL', 'es-CO', 'es-LA', 'es-MX', 'es-PE', 'es-PY', 'es_CO', 'pt', 'pt-BR', 'pt-PT', 'pt_PT', 'nl', 'nl-NL', 'pl', 'pl-PL', 'cs', 'cs-CZ', 'sk', 'hu', 'ro', 'ro-RO', 'tr', 'uk', 'uk-UA', 'ru', 'ru_RU', 'ru-UA', 'ja', 'ja-JP', 'ja-HI', 'ko', 'ko-KR', 'id', 'ms', 'ms-MY', 'el', 'el-GR', 'ca', 'ca_ES', 'ca@valencia', 'gl', 'gl-ES', 'eu', 'vi', 'vi-VN', 'hr', 'sr', 'sl', 'sl_SI', 'bg', 'mk', 'lv', 'sq', 'bs', 'is', 'be', 'af', 'af_ZA', 'et-EE', 'fa', 'fa-IR', 'he', 'he-IL', 'ar', 'ar-DZ', 'ar-EG', 'cmn', 'zh', 'zh-CN', 'zh-GB', 'zh-Hans', 'zh_SG', 'zh-Hant', 'zh-TW', 'zh-HK', 'hi', 'hi-IN', 'gu-IN']) {
test(`Make them all me: every person becomes the person importing in ${language}`, async ({ loggedInPage: page, user }) => {
  await page.evaluate(language => Meteor.callAsync('setLanguage', language), language === 'ja-HI' ? 'ja-Hira' : language === 'ca@valencia' ? 'ca-valencia' : language === 'zh_SG' ? 'zh-SG' : language);
  const strings = require(`../../../imports/i18n/data/${language}.i18n.json`);
  const person = `me-mode-${Date.now()}`;
  let boardId;
  try {
    await fillClickUp(page, person);
    await expect(page.locator('.js-import-members-mode[data-mode="me"]')).toContainText(strings['import-members-mode-me']);
    await chooseMode(page, 'me');
    await page.locator('#import-textarea').press('Tab');
    await page.locator('form input[type="submit"]').first().click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    const [card] = db.find('cards', { boardId });
    expect(peopleOf(card)).toContain(user.id);
    expect(db.find('users', { importUsernames: person })).toHaveLength(0);
  } finally {
    if (boardId) db.cleanup({ boardIds: [boardId] });
    await page.evaluate(() => Session.set('importMembersMode', 'map'));
  }
});

}

test('Placeholder users keep the original person, inactive and unable to log in', async ({ loggedInPage: page }) => {
  const person = `placeholder-${Date.now()}`;
  let boardId;
  try {
    await fillClickUp(page, person);
    await chooseMode(page, 'placeholder');
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    const [placeholder] = db.find('users', { importUsernames: person });
    expect(placeholder).toBeTruthy();
    // Unable to log in; "inactive" is its board membership below. The users
    // schema has no isActive, so the field is not stored on the account (nor
    // on Trello's placeholders, which write it too).
    expect(placeholder.loginDisabled).toBe(true);
    expect(placeholder.username).toBe(person);
    const [card] = db.find('cards', { boardId });
    expect(peopleOf(card)).toContain(placeholder._id);
    const member = db.findOne('boards', { _id: boardId }).members.find(m => m.userId === placeholder._id);
    expect(member).toMatchObject({ isActive: false, isAdmin: false });
  } finally {
    if (boardId) db.cleanup({ boardIds: [boardId] });
    db.deleteMany('users', { importUsernames: person });
  }
});

test('Choose existing users: the file\'s people are listed to map; one left unmapped becomes a placeholder', async ({ loggedInPage: page }) => {
  const person = `mapped-${Date.now()}`;
  let boardId;
  try {
    await fillClickUp(page, person);
    await chooseMode(page, 'map');
    await page.locator('form input[type="submit"]').first().click();
    // The map-members step lists the person the server's parser found.
    await expect(page.locator('.mapping-item .username', { hasText: person })).toBeVisible({ timeout: 15_000 });
    await page.locator('.map-members form input[type="submit"]').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    expect(db.find('users', { importUsernames: person })).toHaveLength(1);
  } finally {
    if (boardId) db.cleanup({ boardIds: [boardId] });
    db.deleteMany('users', { importUsernames: person });
  }
});

test('Batch people choices reuse an active username or isolate it, then an admin can combine it', async ({ page, adminUser, user }) => {
  const { loginWithToken } = require('../helpers/auth');
  const username = 'alex' + user.id.replace(/[^a-z]/gi, '') + 'test';
  db.updateOne('users', { _id: user.id }, { $set: { username } });
  const boardIds = [];
  try {
    await loginWithToken(page, adminUser.id, adminUser.token);
    for (const mode of ['username', 'numbered']) {
      await navigateInApp(page, '/import/clickup');
      await page.locator('.js-method-file').check();
      await page.locator('.import-many .js-batch-import-people').selectOption(mode);
      await page.locator('.js-import-many-files').setInputFiles([1, 2].map(n => ({
        name: 'board' + n + '.csv', mimeType: 'text/csv', buffer: Buffer.from(csv(username)),
      })));
      await page.locator('.js-import-without-mapping').click();
      await expect(page.locator('.js-import-many-results li.is-imported')).toHaveCount(2);
      for (const href of await page.locator('.js-import-many-open-board').evaluateAll(links => links.map(a => a.href))) {
        const boardId = href.match(/\/b\/([^/]+)/)[1];
        boardIds.push(boardId);
        const ids = peopleOf(db.findOne('cards', { boardId }));
        if (mode === 'username') expect(ids).toContain(user.id);
        else expect(ids).not.toContain(user.id);
      }
    }
    const placeholders = db.find('users', { importUsernames: username, authenticationMethod: 'imported' });
    expect(placeholders.map(u => u.username).sort()).toEqual([username + '-1', username + '-2']);
    expect(placeholders.every(u => u.loginDisabled)).toBe(true);
    await navigateInApp(page, '/admin/people');
    await page.locator('[data-id="people-setting"]').click();
    await page.locator('.js-preview-numbered-users').click();
    for (const ph of placeholders) await page.locator('.js-numbered-user[value="' + ph._id + '"]').check();
    await page.locator('.js-merge-numbered-users').click();
    await expect.poll(() => db.find('users', { importUsernames: username, authenticationMethod: 'imported' })).toHaveLength(0);
    for (const boardId of boardIds) {
      expect(peopleOf(db.findOne('cards', { boardId }))).toContain(user.id);
      expect(db.findOne('boards', { _id: boardId }).members.some(m => m.userId === user.id && m.isActive)).toBe(false);
    }
    expect(db.findOne('users', { _id: user.id }).username).toBe(username);
  } finally {
    db.cleanup({ boardIds });
    db.deleteMany('users', { importUsernames: username, authenticationMethod: 'imported' });
  }
});

test('Numbered import cleanup is restricted to site admins', async ({ loggedInPage: page }) => {
  for (const [method, ...args] of [['previewNumberedImportUsers'],
    ['mergeNumberedImportUser', { placeholderId: 'x', targetId: 'y', from: 'alex1', to: 'alex' }]]) {
    expect(await page.evaluate(async ([name, ...params]) => {
      try { await Meteor.callAsync(name, ...params); } catch (e) { return e.error; }
    }, [method, ...args])).toBe('not-authorized');
  }
});

test('Native imports ignore colliding source IDs and roles in both batch modes', async ({ loggedInPage: page, user, user2 }) => {
  const boardIds = [];
  const username = user2.username;
  const now = '2024-01-01T00:00:00.000Z';
  const documents = {
    wekan: {
      _format: 'wekan-board-1.0.0', _id: 'source', title: 'Source', archived: false,
      permission: 'private', createdAt: now, modifiedAt: now, color: 'bgnone',
      users: [{ _id: user.id, username, profile: { fullname: 'Foreign' } }],
      members: [{ userId: user.id, wekanId: user.id, isAdmin: true, isActive: true }],
      swimlanes: [{ _id: 'lane', title: 'Default', archived: false, sort: 0 }],
      lists: [{ _id: 'list', title: 'List', archived: false, sort: 0 }],
      cards: [{ _id: 'card', title: 'Card', listId: 'list', swimlaneId: 'lane', sort: 0,
        dateLastActivity: now, labelIds: [], members: [user.id] }],
      labels: [], actions: [], comments: [], activities: [], checklists: [], checklistItems: [],
      subtaskItems: [], customFields: [], rules: [], triggers: [],
    },
    trello: {
      name: 'Source', prefs: { background: 'blue', permissionLevel: 'private' },
      members: [{ id: user.id, username, fullName: 'Foreign' }],
      memberships: [{ idMember: user.id, memberType: 'admin' }],
      lists: [{ id: 'list', name: 'List', pos: 1, closed: false }],
      cards: [{ id: 'card', idList: 'list', name: 'Card', pos: 1, dateLastActivity: now, idMembers: [user.id] }],
      labels: [], checklists: [], actions: [],
    },
  };
  try {
    for (const [source, doc] of Object.entries(documents)) {
      for (const membersMode of ['username', 'numbered']) {
        const boardId = await page.evaluate(({ doc, source, membersMode, id }) =>
          Meteor.callAsync('importBoard', doc, { membersMode, membersMapping: { [id]: id } }, source, null),
        { doc, source, membersMode, id: user.id });
        boardIds.push(boardId);
        const [id] = db.findOne('cards', { boardId }).members;
        if (membersMode === 'username') expect(id).toBe(user2.id);
        else expect(db.findOne('users', { _id: id })).toMatchObject({ loginDisabled: true, authenticationMethod: 'imported' });
        expect(db.findOne('boards', { _id: boardId }).members.find(m => m.userId === id))
          .toMatchObject({ isActive: false, isAdmin: false });
      }
    }
    expect(db.findOne('users', { _id: user2.id }).profile.fullname).toBe('E2E Test User');
  } finally {
    db.cleanup({ boardIds });
    db.deleteMany('users', { importUsernames: username, authenticationMethod: 'imported' });
  }
});
