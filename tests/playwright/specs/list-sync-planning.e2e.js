// Planning Sync (2026-10-08): the Sync settings offer the issue's sprint and
// releases as opt-in fields, only where the source carries them, and a Sync
// puts the card in the board's sprint and release, made on this board when
// missing (models/lib/listSyncPlanning.js).
const http = require('node:http');
const { test, expect } = require('../fixtures');
const { listenReachable } = require('../helpers/reachable-server.cjs');
const db = require('../helpers/db');
const { loginWithToken, openBoard } = require('../helpers/auth');
const call = (page, name, ...args) => page.evaluate(({ name, args }) => Meteor.callAsync(name, ...args), { name, args });
let server, base, issues, profiles, profileRequests;
test.beforeAll(async () => {
  // GitLab's Issues API (v4), with the iteration and milestone it returns.
  server = http.createServer((req, res) => {
    const path = new URL(req.url, 'http://localhost').pathname;
    if (profiles && (/^\/api\/v4\/users\//.test(path) || /^\/api\/v1\/users\//.test(path))) {
      profileRequests.push(path);
      const profile = profiles.get(path);
      res.writeHead(profile ? 200 : 404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(profile || {}));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(issues));
  });
  // Where WeKan can reach it, in Docker on macOS too (helpers/reachable-server.cjs).
  base = await listenReachable(server);
});
test.afterAll(async () => { await new Promise(resolve => server.close(resolve)); });

const openSyncPopup = (page, list) => page.evaluate(current => {
  Popup.close(); Popup.open('listSync', { dataContext: current })({ currentTarget: document.body,
    target: document.body, preventDefault() {}, stopPropagation() {} });
}, list);

for (const type of ['gitlab', 'gitea', 'forgejo']) {
  test(`repository Sync uses visible ${type} assignee emails and preserves hidden profiles`, async ({ boardPage: page, user, board }) => {
    const listId = board.listIds[0];
    const gitlab = type === 'gitlab';
    const path = gitlab ? '/api/v4/users/20' : '/api/v1/users/member';
    const email = 'repository-member@example.test';
    const issue = { ...(gitlab ? { iid: 7, confidential: false } : { number: 7 }),
      title: 'Pump', state: 'open', assignees: [{ id: 20, login: 'member' }] };
    issues = [issue];
    profiles = new Map([[path, { id: 20, ...(gitlab ? { public_email: email } : { email }) }]]);
    profileRequests = [];
    const read = () => db.findOne('cards', { listId, syncExternalId: '7' });
    try {
      db.updateOne('users', { _id: user.id }, { $set: { emails: [{ address: email, verified: true }] } });
      await call(page, 'setListSyncSource', listId, { type, url: base, projectKey: gitlab ? '42' : 'test/pumps',
        token: 'fixture', fields: ['title', 'repositoryPeople'] });
      await openSyncPopup(page, db.findOne('lists', { _id: listId }));
      await expect(page.locator('.js-toggle-sync-field[data-field="repositoryPeople"]')).toContainText('Members');
      expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1, repositoryPeopleUpdated: 1 });
      expect(profileRequests).toEqual([path]);
      const card = read();
      expect(card).toMatchObject({ members: [user.id], repositorySyncedMemberIds: [user.id] });
      profiles.set(path, { id: 20, ...(gitlab ? { public_email: '', email } : {}) });
      expect(await call(page, 'syncCardNow', card._id)).toMatchObject({ updated: 0 });
      expect(read().members).toEqual([user.id]);

      if (gitlab) issue.confidential = true;
      else issue.assignees = [];
      profileRequests.length = 0;
      const preview = await call(page, 'previewCardListSync', card._id);
      expect(preview.preview.items).toMatchObject([{ fields: ['members'] }]);
      expect(read().members).toEqual([user.id]);
      expect(await call(page, 'syncCardNow', card._id)).toMatchObject({ repositoryPeopleUpdated: 1 });
      expect(read()).toMatchObject({ members: [], repositorySyncedMemberIds: [] });
      expect(profileRequests).toEqual([]);
    } finally {
      profiles = profileRequests = undefined;
      db.deleteMany('listSyncCredentials', { listId });
    }
  });
}

for (const language of ['mg', 'ht', 'st', 'sw', 'en', 'mt']) {
test(`the Sync settings opt into sprint and releases, and a Sync plans the card on this board in ${language}`, async ({ page, user, board }) => {
  const listId = db.find('lists', { boardId: board.boardId })[0]._id;
  db.updateOne('boards', { _id: board.boardId }, { $set: { scrum: { enabled: true } } });
  issues = [{ iid: 7, title: 'Pump', state: 'opened',
    iteration: { id: 501, iid: 5, title: 'Iteration 5', state: 2, start_date: '2026-10-01', due_date: '2026-10-14' },
    milestone: { id: 12, iid: 3, title: '2026.10', state: 'active', due_date: '2026-10-31' } }];
  try {
    await loginWithToken(page, user.id, user.token);
    await call(page, 'setLanguage', language);
    const strings = require(`../../../imports/i18n/data/${language}.i18n.json`);
    await openBoard(page, board.boardId, board.slug);
    const config = { type: 'gitlab', url: base, projectKey: '42', token: 'planning-test-token' };
    await call(page, 'setListSyncSource', listId, config);
    await openSyncPopup(page, db.findOne('lists', { _id: listId }));
    if (language === 'ht') {
      await expect(page.locator('.js-pop-over')).toContainText(strings['list-sync-description']);
      await expect(page.locator('.js-pop-over')).not.toContainText('swiv-mak');
    }
    // Off until chosen; the hint shows once one is.
    await expect(page.locator('.js-toggle-sync-field[data-field="sprint"]')).toBeVisible();
    await expect(page.locator('.js-toggle-sync-field[data-field="releases"]')).toBeVisible();
    await expect(page.locator('.js-list-sync-planning-hint')).toHaveCount(0);
    await page.locator('.js-toggle-sync-field[data-field="sprint"]').click();
    await page.locator('.js-toggle-sync-field[data-field="releases"]').click();
    await expect(page.locator('.js-list-sync-planning-hint')).toHaveText(strings['sync-planning-hint']);
    await page.locator('.js-list-sync-save').click();
    await expect.poll(() => db.findOne('lists', { _id: listId }).syncSource.fields).toEqual(
      expect.arrayContaining(['sprint', 'releases']));

    const preview = await call(page, 'previewListSync', listId);
    expect(preview.error).toBeFalsy();
    expect(db.find('scrumSprints', { boardId: board.boardId })).toHaveLength(0);

    await page.locator('.js-list-sync-now').click();
    await expect.poll(() => db.findOne('cards', { listId, syncExternalId: '7' })?.scrum?.sprintId).toBeTruthy();
    const card = db.findOne('cards', { listId, syncExternalId: '7' });
    const sprint = db.findOne('scrumSprints', { _id: card.scrum.sprintId });
    expect([sprint.boardId, sprint.name, sprint.state]).toEqual([board.boardId, 'Iteration 5', 'planned']);
    const release = db.findOne('scrumReleases', { _id: card.scrum.releaseIds[0] });
    expect([release.boardId, release.name]).toEqual([board.boardId, '2026.10']);

    // A local planning change stays while GitLab's stays the same.
    db.updateOne('cards', { _id: card._id }, { $set: { 'scrum.sprintId': null }, $inc: { scrumRevision: 1 } });
    expect((await call(page, 'syncListNow', listId)).error).toBeFalsy();
    expect(db.findOne('cards', { _id: card._id }).scrum.sprintId).toBeNull();
    expect(db.find('scrumSprints', { boardId: board.boardId })).toHaveLength(1);

    // Negative: GitHub issues carry a milestone but no sprint.
    await openSyncPopup(page, db.findOne('lists', { _id: listId }));
    await page.locator('.js-list-sync-type').selectOption('github');
    await expect(page.locator('.js-toggle-sync-field[data-field="sprint"]')).toHaveCount(0);
    await expect(page.locator('.js-toggle-sync-field[data-field="releases"]')).toBeVisible();
    await expect(call(page, 'setListSyncSource', listId, { ...config, type: 'github', fields: ['sprint'] })).rejects.toThrow();
  } finally {
    for (const collection of ['scrumSprints', 'scrumReleases', 'changeHistory']) db.deleteMany(collection, { boardId: board.boardId });
    db.deleteMany('listSyncCredentials', { listId });
  }
});
}

test('without Scrum on the board, a Sync leaves planning alone', async ({ page, user, board }) => {
  const listId = db.find('lists', { boardId: board.boardId })[0]._id;
  db.updateOne('boards', { _id: board.boardId }, { $unset: { scrum: '' } });
  issues = [{ iid: 8, title: 'Valve', state: 'opened', milestone: { id: 13, title: '2026.11', state: 'active' } }];
  try {
    await loginWithToken(page, user.id, user.token);
    await openBoard(page, board.boardId, board.slug);
    await call(page, 'setListSyncSource', listId, { type: 'gitlab', url: base, projectKey: '42',
      token: 'planning-test-token', fields: ['title', 'releases'] });
    const result = await call(page, 'syncListNow', listId);
    expect(result.error).toBeFalsy();
    expect(result.planningSkipped).toBe('scrum-disabled');
    expect(db.findOne('cards', { listId, syncExternalId: '8' }).scrum).toBeUndefined();
    expect(db.find('scrumReleases', { boardId: board.boardId })).toHaveLength(0);
  } finally {
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('List Sync shows replaced values and archived cards in list History', async ({ page, user, board }) => {
  const listId = board.listIds[0];
  issues = [
    { iid: 21, title: 'Old pump title', description: 'Old pump description', state: 'opened' },
    { iid: 22, title: 'Removed valve', state: 'opened' },
  ];
  try {
    await loginWithToken(page, user.id, user.token);
    await call(page, 'setLanguage', 'en');
    await openBoard(page, board.boardId, board.slug);
    await call(page, 'setListSyncSource', listId, { type: 'gitlab', url: base, projectKey: '42',
      token: 'planning-test-token', fields: ['title', 'description'], archiveCards: true });
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 2 });
    const pump = db.findOne('cards', { listId, syncExternalId: '21' });
    const valve = db.findOne('cards', { listId, syncExternalId: '22' });
    issues = [{ ...issues[0], title: 'New pump title', description: 'New pump description' }];
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ updated: 1, archived: 1 });

    const rows = db.find('changeHistory', { boardId: board.boardId, listId });
    const title = rows.find(row => row.cardId === pump._id && row.group === 'title');
    const description = rows.find(row => row.cardId === pump._id && row.group === 'description');
    const archive = rows.find(row => row.cardId === valve._id && row.group === 'lifecycle');
    expect(title).toMatchObject({ userId: user.id, previousContent: { field: 'title', value: 'Old pump title' },
      newContent: { field: 'title', value: 'New pump title' } });
    expect(description).toMatchObject({ previousContent: { field: 'description', value: 'Old pump description\n\nSource: #21' },
      newContent: { field: 'description', value: 'New pump description\n\nSource: #21' } });
    expect(archive).toMatchObject({ newContent: { field: 'archived', value: true } });

    await page.locator(`#js-list-${listId} .js-open-list-menu`).click();
    await page.locator('.js-list-history').click();
    for (const [row, text] of [[title, 'New pump title'], [description, 'New pump description'], [archive, 'Archived']]) {
      const details = page.locator('.history-rows tbody tr')
        .filter({ has: page.locator(`.js-history-select[data-id="${row._id}"]`) }).locator('.history-content');
      await expect(details).toContainText(text);
    }
  } finally {
    db.deleteMany('changeHistory', { boardId: board.boardId });
    db.deleteMany('listSyncCredentials', { listId });
  }
});
