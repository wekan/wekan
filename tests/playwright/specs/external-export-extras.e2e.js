'use strict';
// Export to other tools carries a card's comments and checklists when
// selected, from the real server - including Kanboard, which moved onto the
// shared export route.
const { test, expect } = require('../fixtures');
const db = require('../helpers/db');

test('Kanboard and Asana exports carry comments and checklists, and the selection removes them', async ({ request, user, board }) => {
  const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  const checklistId = db.uid('cl');
  db.insertOne('card_comments', { _id: db.uid('cm'), boardId: board.boardId, cardId: card._id, userId: user.id,
    text: 'Exported comment', createdAt: new Date('2026-09-02T00:00:00Z'), modifiedAt: new Date() });
  db.insertOne('checklists', { _id: checklistId, cardId: card._id, title: 'Steps', sort: 0, createdAt: new Date(), modifiedAt: new Date() });
  db.insertOne('checklistItems', { _id: db.uid('ci'), checklistId, cardId: card._id, title: 'Check valve', isFinished: true, sort: 0,
    createdAt: new Date(), modifiedAt: new Date() });
  const get = async (format, fields) => {
    const query = `authToken=${encodeURIComponent(user.token)}${fields ? `&fields=${fields}` : ''}`;
    const res = await request.get(`/api/boards/${board.boardId}/export/${format}?${query}`);
    expect(res.status()).toBe(200);
    return res.json();
  };

  const kanboard = await get('kanboard');
  const task = kanboard.tasks.find(t => t.title === 'Alpha Card');
  expect(task.comments).toEqual([expect.objectContaining({ comment: 'Exported comment' })]);
  expect(task.subtasks).toEqual([{ title: 'Check valve', status: 2 }]);

  const asana = await get('asana');
  const asanaTask = asana.data.find(t => t.name === 'Alpha Card');
  expect(asanaTask.stories.map(s => s.text)).toEqual(['Exported comment']);
  expect(asanaTask.subtasks).toEqual([{ name: 'Check valve', completed: true }]);

  // Negative: without comments and checklists in the selection, neither is there.
  const selected = await get('kanboard', 'description,labels');
  const bare = selected.tasks.find(t => t.title === 'Alpha Card');
  expect(bare.comments).toBeUndefined();
  expect(bare.subtasks).toBeUndefined();
});


test('external export rejects unsupported scopes and honors a supported card scope', async ({ request, user, board }) => {
  const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  const get = (format, scope) => request.get(`/api/boards/${board.boardId}/export/${format}`, {
    params: { authToken: user.token, ...scope },
  });
  const scoped = await get('kanboard', { cardId: card._id });
  expect(scoped.status()).toBe(200);
  expect((await scoped.json()).tasks.map(task => task.title)).toEqual(['Alpha Card']);
  const matching = await get('kanboard', { cardId: card._id, listId: card.listId, swimlaneId: card.swimlaneId });
  expect((await matching.json()).tasks.map(task => task.title)).toEqual(['Alpha Card']);
  for (const scope of [{ listId: 'other-list' }, { swimlaneId: 'other-swimlane' }]) {
    const mismatched = await get('kanboard', { cardId: card._id, ...scope });
    expect(mismatched.status()).toBe(200);
    expect((await mismatched.json()).tasks).toEqual([]);
  }
  for (const [format, scope] of [
    ['trello', { cardId: card._id }],
    ['kanboard', { checklistId: card._id }],
    ['kanboard', { cardId: '' }],
  ]) {
    const rejected = await get(format, scope);
    expect(rejected.status()).toBe(400);
    expect(await rejected.json()).toMatchObject({ error: 'Invalid export scope' });
  }
});

test('scoped Markdown downloads contain only the selected cards', async ({ request, boardPage: page, user, board }) => {
  const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  const url = `/api/boards/${board.boardId}/export/markdown`;
  for (const [field, id] of Object.entries({ swimlaneId: card.swimlaneId, listId: card.listId, cardId: card._id })) {
    const response = await request.get(url, { params: { authToken: user.token, [field]: id } });
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('text/markdown');
    const expected = db.find('cards', { boardId: board.boardId, [field === 'cardId' ? '_id' : field]: id });
    const titles = (await response.text()).split('\n').filter(line => /^- \[.\] /.test(line)).map(line => line.slice(6));
    expect(titles.sort()).toEqual(expected.map(row => row.title).sort());
  }
  await page.locator(`#js-list-${card.listId} .js-open-list-menu`).click();
  await page.locator('.js-pop-over .js-export-list').click();
  const link = page.locator('.js-pop-over a[href*="/export/markdown?"]');
  await expect(link).toBeVisible();
  expect(new URL(await link.getAttribute('href'), page.url()).searchParams.get('listId')).toBe(card.listId);
});

test('scoped outlines and todo.txt omit unrelated cards and lists', async ({ request, boardPage: page, user, board }) => {
  const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  db.insertOne('lists', { _id: `${card.listId}-empty`, boardId: board.boardId, title: 'Unrelated empty list',
    swimlaneId: card.swimlaneId, archived: false, sort: 100 });
  for (const [format, mime] of [['opml', 'text/x-opml'], ['orgmode', 'text/x-org'], ['leo', 'application/xml'],
    ['obsidian', 'text/markdown'], ['todotxt', 'text/plain']]) {
    const url = `/api/boards/${board.boardId}/export/${format}`;
    const response = await request.get(url, { params: { authToken: user.token, cardId: card._id } });
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain(mime);
    const body = await response.text();
    expect(body).toContain('Alpha Card');
    for (const title of ['Beta Card', 'Gamma Card', 'Unrelated empty list']) expect(body).not.toContain(title);
    const full = await request.get(url, { params: { authToken: user.token } });
    const fullBody = await full.text();
    expect(fullBody).toContain('Beta Card');
    if (format !== 'todotxt') expect(fullBody).toContain('Unrelated empty list');
  }
  await page.locator(`#js-list-${card.listId} .js-open-list-menu`).click();
  await page.locator('.js-pop-over .js-export-list').click();
  for (const format of ['opml', 'orgmode', 'leo', 'obsidian', 'todotxt']) {
    const link = page.locator(`.js-pop-over a[href*="/export/${format}?"]`);
    await expect(link).toBeVisible();
    expect(new URL(await link.getAttribute('href'), page.url()).searchParams.get('listId')).toBe(card.listId);
  }
});

test('scoped task file exports include only the selected card', async ({ request, boardPage: page, user, board }) => {
  const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  const formats = ['taskwarrior', 'todoist', 'meistertask', 'linear', 'ticktick', 'clickup', 'pivotal', 'redmine', 'quire', 'notion'];
  for (const format of formats) {
    const response = await request.get(`/api/boards/${board.boardId}/export/${format}`, {
      params: { authToken: user.token, cardId: card._id },
    });
    expect(response.status(), format).toBe(200);
    if (format === 'taskwarrior') {
      expect((await response.json()).map(task => task.description)).toEqual(['Alpha Card']);
    } else {
      const body = await response.text();
      expect(body, format).toContain('Alpha Card');
      expect(body, format).not.toContain('Beta Card');
      expect(body, format).not.toContain('Gamma Card');
    }
  }
  await page.locator(`#js-list-${card.listId} .js-open-list-menu`).click();
  await page.locator('.js-pop-over .js-export-list').click();
  for (const format of formats) {
    const link = page.locator(`.js-pop-over a[href*="/export/${format}?"]`);
    await expect(link).toBeVisible();
    expect(new URL(await link.getAttribute('href'), page.url()).searchParams.get('listId')).toBe(card.listId);
  }
});

test('scoped spreadsheets contain only the selected board cards', async ({ request, boardPage: page, user, board }) => {
  const ExcelJS = require('../../../node_modules/@wekanteam/exceljs');
  const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  const workbookFormats = ['planner', 'monday', 'businessmap', 'teamwork', 'wrike'];
  const formats = [...workbookFormats, 'mslists', 'azuredevops'];
  for (const format of formats) {
    const response = await request.get(`/api/boards/${board.boardId}/export/${format}`, {
      params: { authToken: user.token, cardId: card._id },
    });
    expect(response.status(), format).toBe(200);
    let body;
    if (workbookFormats.includes(format)) {
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(await response.body());
      body = JSON.stringify(workbook.worksheets.map(sheet => sheet.getSheetValues()));
    } else {
      body = await response.text();
    }
    expect(body, format).toContain('Alpha Card');
    expect(body, format).not.toContain('Beta Card');
    expect(body, format).not.toContain('Gamma Card');
  }
  await page.locator(`#js-list-${card.listId} .js-open-list-menu`).click();
  await page.locator('.js-pop-over .js-export-list').click();
  for (const format of formats) {
    const link = page.locator(`.js-pop-over a[href*="/export/${format}?"]`);
    await expect(link).toBeVisible();
    expect(new URL(await link.getAttribute('href'), page.url()).searchParams.get('listId')).toBe(card.listId);
  }
});

test('scoped mbox and Evernote downloads contain only the selected notes', async ({ request, user, board }) => {
  const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  for (const [format, marker] of [['mbox', 'Subject: Alpha Card'], ['enex', '<title>Alpha Card</title>']]) {
    const response = await request.get(`/api/boards/${board.boardId}/export/${format}`, {
      params: { authToken: user.token, cardId: card._id },
    });
    expect(response.status(), format).toBe(200);
    const body = await response.text();
    expect(body, format).toContain(marker);
    expect(body, format).not.toContain('Beta Card');
    expect(body, format).not.toContain('Gamma Card');
  }
});

test('scoped issue and Asana exports omit other cards and parent references', async ({ request, boardPage: page, user, board }) => {
  const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  const parent = db.findOne('cards', { boardId: board.boardId, title: 'Beta Card' });
  db.updateOne('cards', { _id: card._id }, { $set: { parentId: parent._id } });
  db.insertOne('lists', { _id: `${card.listId}-zenkit`, boardId: board.boardId, title: 'Unrelated Zenkit stage',
    swimlaneId: card.swimlaneId, archived: false, sort: 100 });
  const formats = ['asana', 'github', 'gitlab', 'gitea', 'forgejo', 'zenkit'];
  for (const format of formats) {
    const response = await request.get(`/api/boards/${board.boardId}/export/${format}`, {
      params: { authToken: user.token, cardId: card._id },
    });
    expect(response.status(), format).toBe(200);
    const data = await response.json();
    if (format === 'asana') {
      expect(data.data.map(task => task.name)).toEqual(['Alpha Card']);
      expect(data.data[0].parent).toBeUndefined();
      const full = await request.get(`/api/boards/${board.boardId}/export/asana`, { params: { authToken: user.token } });
      expect((await full.json()).data.find(task => task.name === 'Alpha Card').parent).toEqual({ gid: parent._id });
    } else if (format === 'zenkit') {
      expect(data.items.map(item => item.title)).toEqual(['Alpha Card']);
      expect(data.items[0].parent_id).toBeUndefined();
      expect(data.stages.map(stage => stage.name)).toEqual([data.items[0].stage_name]);
    } else {
      expect(data.map(issue => issue.title), format).toEqual(['Alpha Card']);
    }
  }
  await page.locator(`#js-list-${card.listId} .js-open-list-menu`).click();
  await page.locator('.js-pop-over .js-export-list').click();
  for (const format of formats) {
    const link = page.locator(`.js-pop-over a[href*="/export/${format}?"]`);
    await expect(link).toBeVisible();
    expect(new URL(await link.getAttribute('href'), page.url()).searchParams.get('listId')).toBe(card.listId);
  }
});

test('scoped Taiga exports limit project metadata and every card array', async ({ request, boardPage: page, user, board }) => {
  const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  const list = db.findOne('lists', { _id: card.listId });
  db.insertOne('lists', { _id: `${list._id}-taiga`, boardId: board.boardId, title: 'Unrelated Taiga status',
    swimlaneId: card.swimlaneId, archived: false, sort: 100 });
  const url = `/api/boards/${board.boardId}/export/taiga`;
  const response = await request.get(url, { params: { authToken: user.token, cardId: card._id } });
  expect(response.status()).toBe(200);
  const project = await response.json();
  expect(project.user_stories.map(item => item.subject)).toEqual(['Alpha Card']);
  for (const type of ['epics', 'tasks', 'issues']) expect(project[type]).toEqual([]);
  expect(project.us_statuses.map(status => status.name)).toEqual([list.title]);
  const full = await request.get(url, { params: { authToken: user.token } });
  expect((await full.json()).us_statuses.map(status => status.name)).toContain('Unrelated Taiga status');
  await page.locator(`#js-list-${card.listId} .js-open-list-menu`).click();
  await page.locator('.js-pop-over .js-export-list').click();
  const link = page.locator('.js-pop-over a[href*="/export/taiga?"]');
  await expect(link).toBeVisible();
  expect(new URL(await link.getAttribute('href'), page.url()).searchParams.get('listId')).toBe(card.listId);
});
