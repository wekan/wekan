'use strict';
// Import from a service's API (models/lib/apiImportServices.js): the import
// page offers the fetch form for each API service, the JSON a fetch
// returns imports as a board through the page, and the server methods refuse
// what they should. The services themselves are not reached from here: the
// live tests (releases/live-tests/<key>-import.mjs) do that with real accounts.
const http = require('node:http');
const { listenReachable } = require('../helpers/reachable-server.cjs');
const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const BoardPage = require('../pages/BoardPage');
const CardPage = require('../pages/CardPage');
const { navigateInApp, loginWithToken, openBoard } = require('../helpers/auth');
const { selectFileMethod, waitForImportedBoard } = require('../helpers/import');

const FIELDS = {
  confluence: ['url', 'username', 'token'],
  tasksorgcaldav: ['url', 'username', 'token'],
  planka: ['url', 'username', 'password'],
  mstodo: ['token'],
  kanbanflow: ['token'],
  basecamp: ['account', 'token'],
  fizzyapi: ['url', 'token'],
  googletasks: ['token'],
  googlekeep: ['token'],
  todoistapi: ['token'],
  openproject: ['url', 'token'],
  redmineapi: ['url', 'token'],
  asana: ['token'],
  clickupapi: ['token'],
  linearapi: ['token'],
  jira: ['url', 'username', 'token'],
  taiga: ['url', 'token'],
  notionapi: ['token'],
};

// What each fetch returns, small.
const FETCHED = {
  confluence: { space: { id: '32', name: 'Team' }, results: [
    { id: '44', spaceId: '32', title: 'Guide', body: { storage: { value: '<p>Start here</p>' } } },
    { id: '45', spaceId: '32', title: 'Setup', parentType: 'page', parentId: '44', body: { storage: { value: '<p>Install</p>' } } },
  ] },
  linearapi: { team: { name: 'Pumps' }, issues: [
    { id: 'pump', title: 'Check pump', state: { name: 'Inspection' }, estimate: 0, priorityLabel: 'Urgent',
      cycle: { id: 'cycle-12', number: 12, startsAt: '2026-12-01T12:00:00Z', endsAt: '2026-12-15T12:00:00Z',
        isActive: false, isPast: false },
      projectMilestone: { id: 'pilot', name: 'Pilot', status: 'next', targetDate: '2026-12-18' },
      relations: [
      { id: 'block', type: 'blocks', issue: { id: 'pump' }, relatedIssue: { id: 'seal' } },
    ], attachments: [
      { id: 'pr', url: 'https://other.example/pull/42' },
      { id: 'file', url: 'https://uploads.linear.app/team/file/report.txt', title: 'Report.txt' },
    ], comments: [
      { id: 'reply', parentId: 'root', body: 'Thanks', createdAt: '2026-11-01T13:00:00Z' },
      { id: 'root', body: 'Ready', createdAt: '2026-11-01T12:00:00Z' },
    ] },
    { id: 'seal', title: 'Inspect seal', state: { name: 'Inspection' } },
    { id: 'valve', parent: { id: 'pump' }, title: 'Open valve', state: { name: 'Inspection' } },
  ] },
  clickupapi: { list: { name: 'Pumps' }, tasks: [
    { id: 'pump', name: 'Check pump', status: { status: 'Inspection' }, attachments: [{ title: 'Missing file' }], comments: [
      { id: '51', comment_text: 'Pump inspected', date: '1790856000000' },
      { id: '52', parent: '51', comment_text: 'Thanks', date: '1790859600000' },
    ], custom_fields: [
      { name: 'Verified', type: 'checkbox', value: false },
      { name: 'Priority', type: 'drop_down', value: 'high', type_config: { options: [{ id: 'high', name: 'High' }] } },
    ] },
    { id: 'valve', name: 'Open valve', parent: 'pump', status: { status: 'Inspection' } },
  ] },
  asana: { project: { name: 'Pump station' }, data: [
    { gid: '21', name: 'Check pump', memberships: [{ section: { name: 'Inspection' } }],
      stories: [
        { resource_subtype: 'comment_added', comment_gid: '31', anchor_gid: '21', text: 'Ready' },
        { resource_subtype: 'comment_added', comment_gid: '32', anchor_gid: '31', text: 'Thanks' },
      ] },
    { gid: '22', name: 'Open valve', parent: { gid: '21' } },
    { gid: '23', name: 'Inspect seal', parent: { gid: '22' } },
  ] },
  redmineapi: { project: { id: 4, name: 'Pumps' },
    issueStatuses: [{ id: 1, is_closed: false }, { id: 2, is_closed: true }],
    issues: [
      { id: 12, subject: 'Inspect pump', status: { id: 1, name: 'Open' } },
      { id: 13, subject: 'Replace valve', status: { id: 2, name: 'Resolved' }, parent: { id: 12 } },
    ] },
  todoistapi: { project: { id: 'P1', name: 'Errands' },
    projectComments: [{ id: 'N1', content: 'Project kickoff', posted_at: '2026-11-30T10:00:00Z' }],
    sections: [{ id: 'S1', name: 'Shopping' }], tasks: [
    { id: 'T1', content: 'Buy milk', section_id: 'S1' },
    { id: 'T2', content: 'Return bottles', section_id: 'S1', parent_id: 'T1' },
    { id: 'T3', content: 'Sent receipt', section_id: 'S1', checked: true, completed_at: '2026-11-28T12:00:00Z' },
  ] },
  mstodo: { mstodo: true, lists: [{ id: 'l1', displayName: 'Errands', tasks: [
    { id: 't1', title: 'Buy milk', status: 'notStarted', importance: 'high', body: { content: 'Two litres', contentType: 'text' },
      isReminderOn: true, reminderDateTime: { dateTime: '2026-10-04T08:30:00', timeZone: 'UTC' },
      dueDateTime: { dateTime: '2026-10-05T00:00:00', timeZone: 'UTC' },
      recurrence: { pattern: { type: 'daily', interval: 1 }, range: { type: 'noEnd' } },
      checklistItems: [{ displayName: 'Check the fridge', isChecked: true }] },
    { id: 't2', title: 'Return books', status: 'completed', completedDateTime: { dateTime: '2026-10-01T10:00:00.0000000', timeZone: 'UTC' } },
  ] }] },
  googletasks: { googletasks: true, lists: [{ id: 'g1', title: 'Garden', tasks: [
    { id: 'a', title: 'Plant tulips', notes: 'Before frost', status: 'needsAction', position: '00000000000000000001' },
    { id: 'b', title: 'Buy bulbs', status: 'completed', parent: 'a', position: '00000000000000000001' },
  ] }] },
  googlekeep: { googlekeep: true, notes: [
    { name: 'notes/1', title: 'Ideas', body: { text: { text: 'A WeKan for the garden' } }, createTime: '2026-10-01T10:00:00Z' },
    { name: 'notes/2', title: 'Shopping', body: { list: { listItems: [{ text: { text: 'Soil' }, checked: false }] } } },
  ] },
};

test('the import page offers the fetch form for every API service, secrets as password fields', async ({ loggedInPage: page }) => {
  for (const [key, fields] of Object.entries(FIELDS)) {
    await navigateInApp(page, `/import/${key}`);
    await page.locator('.js-method-api, .js-jira-api').check();
    await expect(page.locator('.api-import-fetch')).toBeVisible();
    for (const field of fields) await expect(page.locator(`#api-import-${field}`)).toBeVisible();
    for (const secret of ['password', 'token'].filter(f => fields.includes(f))) {
      await expect(page.locator(`#api-import-${secret}`)).toHaveAttribute('type', 'password');
    }
    await expect(page.locator('.js-api-import-list')).toBeVisible();
    await expect(page.locator('#import-file, #import-textarea')).toHaveCount(0);
    await selectFileMethod(page, key);
    await expect(page.locator('#import-textarea')).toBeVisible();
  }
  // Negative: a file source has no fetch form.
  await navigateInApp(page, '/import/kanri');
  await expect(page.locator('.api-import-fetch')).toHaveCount(0);
});

for (const [service, type, projectKey, field] of [
  ['Linear', 'linearapi', '12ab0000-1234-1234-1234-123456789abc', 'dependencies'],
  ['Asana', 'asana', '20', 'subtasks'],
  ['ClickUp', 'clickupapi', '20', 'subtasks'],
  ['Todoist', 'todoistapi', 'P1', 'comments'],
  ['Confluence', 'confluence', '32', 'description'],
  ['Google Tasks', 'googletasks', 'L1', 'dueDate'],
  ['Planka', 'planka', 'P1', 'spentTime'],
  ['Microsoft To Do', 'mstodo', 'L1', 'startDate'],
  ['Trello', 'trellolist', '111111111111111111111111', 'dueDate'],
]) {
  test(`${service} List Sync offers the saved ${field} field`, async ({ page, user, board }) => {
    const list = db.find('lists', { boardId: board.boardId })[0];
    await loginWithToken(page, user.id, user.token);
    await openBoard(page, board.boardId, board.slug);
    await page.evaluate(({ listId, type, projectKey, field }) => Meteor.callAsync('setListSyncSource', listId, {
      type, projectKey, token: 'fixture', fields: ['title', field, ...(type === 'linearapi' ? ['subtasks', 'dueDate'] : []), ...(type === 'todoistapi' ? ['subtasks', 'startDate', 'dueDate'] : []), ...(type === 'trellolist' ? ['startDate'] : []), ...(type === 'mstodo' ? ['labels', 'reminderDate'] : []), ...(type === 'googletasks' ? ['subtasks', 'taskOrder'] : []), ...(type === 'planka' ? ['labels'] : []), ...(['asana', 'clickupapi'].includes(type) ? ['startDate', 'dueDate'] : [])],
      ...(type === 'confluence' ? { url: 'https://example.atlassian.net/wiki/spaces/TEAM', username: 'test@example.org' } : {}),
      ...(type === 'planka' ? { url: 'https://planka.example.com', username: 'fixture', writeBack: true } : {}),
      ...(type === 'todoistapi' ? { writeBack: true, writeBackState: true } : {}),
      ...(type === 'googletasks' ? { writeBack: true, writeBackState: true } : {}),
      ...(type === 'mstodo' ? { writeBack: true, writeBackState: true } : {}),
      ...(type === 'trellolist' ? { username: 'fixture-key', writeBack: true, writeBackState: true } : {}),
    }), { listId: list._id, type, projectKey, field });
    try {
      const saved = db.findOne('lists', { _id: list._id });
      expect(saved.syncSource.fields).toEqual(['title', field, ...(type === 'linearapi' ? ['subtasks', 'dueDate'] : []), ...(type === 'todoistapi' ? ['subtasks', 'startDate', 'dueDate'] : []), ...(type === 'trellolist' ? ['startDate'] : []), ...(type === 'mstodo' ? ['labels', 'reminderDate'] : []), ...(type === 'googletasks' ? ['subtasks', 'taskOrder'] : []), ...(type === 'planka' ? ['labels'] : []), ...(['asana', 'clickupapi'].includes(type) ? ['startDate', 'dueDate'] : [])]);
      if (type === 'todoistapi' || type === 'googletasks') expect(saved.syncSource.writeBack).toBe(true);
      if (type === 'todoistapi') expect(saved.syncSource.todoistStateSince).toBeTruthy();
      if (type === 'confluence') {
        expect(saved.syncSource.url).toBe('https://example.atlassian.net');
        expect(saved.syncSource.token).toBeUndefined();
      }
      if (type === 'planka') expect(saved.syncSource.plankaLabelWriteBackSince).toBeTruthy();
      if (type === 'googletasks') {
        expect(saved.syncSource.googleTaskParentWriteBackSince).toBeTruthy();
        expect(saved.syncSource.googleTaskOrderWriteBackSince).toBeTruthy();
      }
      if (type === 'mstodo') {
        expect(saved.syncSource.writeBack).toBe(true);
        expect(saved.syncSource.msTodoLabelWriteBackSince).toBeTruthy();
      }
      await page.evaluate(current => {
        Popup.close();
        Popup.open('listSync', { dataContext: current })({ currentTarget: document.body,
          target: document.body, preventDefault() {}, stopPropagation() {} });
      }, saved);
      await expect(page.locator(`.js-toggle-sync-field[data-field="${field}"] .materialCheckBox`))
        .toHaveClass(/is-checked/);
      if (['asana', 'clickupapi'].includes(type)) {
        for (const date of ['startDate', 'dueDate']) {
          await expect(page.locator(`[data-field="${date}"] .materialCheckBox`)).toHaveClass(/is-checked/);
        }
      }
      if (type === 'todoistapi') {
        for (const selected of ['subtasks', 'startDate', 'dueDate']) {
          await expect(page.locator(`[data-field="${selected}"] .materialCheckBox`)).toHaveClass(/is-checked/);
        }
      }
      if (type === 'planka') {
        await expect(page.locator('[data-field="labels"] .materialCheckBox')).toHaveClass(/is-checked/);
      }
      if (type === 'linearapi') {
        for (const selected of ['subtasks', 'dueDate']) {
          await expect(page.locator(`[data-field="${selected}"] .materialCheckBox`)).toHaveClass(/is-checked/);
        }
      }
      if (type === 'trellolist') {
        await expect(page.locator('[data-field="startDate"] .materialCheckBox')).toHaveClass(/is-checked/);
        const state = page.locator('[data-operation="writeBackState"]');
        await expect(state).toContainText('WeKan → Trello');
        await expect(state.locator('.materialCheckBox')).toHaveClass(/is-checked/);
      }
      if (type === 'googletasks') {
        await expect(page.locator('[data-field="subtasks"] .materialCheckBox')).toHaveClass(/is-checked/);
        await expect(page.locator('[data-field="taskOrder"] .materialCheckBox')).toHaveClass(/is-checked/);
      }
      if (type === 'mstodo') {
        const reminder = page.locator('[data-field="reminderDate"]');
        await expect(reminder).toContainText('Reminder');
        await expect(reminder.locator('.materialCheckBox')).toHaveClass(/is-checked/);
        const labels = page.locator('[data-field="labels"]');
        await expect(labels).toContainText('Labels');
        await expect(labels.locator('.materialCheckBox')).toHaveClass(/is-checked/);
        await expect(page.locator('[data-field="startDate"] .materialCheckBox')).toHaveClass(/is-checked/);
        const writeBack = page.locator('[data-operation="writeBack"]');
        await expect(writeBack).toContainText('WeKan → Microsoft To Do');
        await expect(writeBack.locator('.materialCheckBox')).toHaveClass(/is-checked/);
        const state = page.locator('[data-operation="writeBackState"]');
        await expect(state).toContainText('WeKan → Microsoft To Do');
        await expect(state.locator('.materialCheckBox')).toHaveClass(/is-checked/);
      }
      if (type === 'googletasks') {
        const writeBack = page.locator('.js-toggle-sync-operation[data-operation="writeBack"]');
        await expect(writeBack).toContainText('WeKan → Google Tasks');
        await expect(writeBack.locator('.materialCheckBox')).toHaveClass(/is-checked/);
        const state = page.locator('[data-operation="writeBackState"]');
        await expect(state).toContainText('WeKan → Google Tasks');
        await expect(state.locator('.materialCheckBox')).toHaveClass(/is-checked/);
      }
      if (type === 'todoistapi') {
        const writeBack = page.locator('.js-toggle-sync-operation[data-operation="writeBack"]');
        await expect(writeBack).toContainText('WeKan → Todoist');
        await expect(writeBack.locator('.materialCheckBox')).toHaveClass(/is-checked/);
        await expect(page.locator('[data-operation="writeBackState"] .materialCheckBox')).toHaveClass(/is-checked/);
      }
    } finally {
      db.deleteMany('listSyncCredentials', { listId: list._id });
    }
  });
}

for (const [key, fetched] of Object.entries(FETCHED)) {
  test(`what a ${key} fetch returns imports as a board through the page`, async ({ loggedInPage: page }) => {
    let boardId;
    try {
      await navigateInApp(page, `/import/${key}`);
      await selectFileMethod(page, key);
      await page.locator('#import-textarea').fill(JSON.stringify(fetched));
      await page.locator('.js-import-without-mapping').click();
      await waitForImportedBoard(page);
      boardId = page.url().match(/\/b\/([^/]+)/)[1];
      const cards = db.find('cards', { boardId });
      const titles = cards.map(card => card.title).sort();
      if (key === 'confluence') {
        expect(titles).toEqual(['Guide', 'Setup']);
        const guide = cards.find(card => card.title === 'Guide');
        expect(guide.description).toContain('Start here');
        expect(cards.find(card => card.title === 'Setup').parentId).toBe(guide._id);
      } else if (key === 'mstodo') {
        expect(titles).toEqual(['Buy milk', 'Return books']);
        expect(cards.find(card => card.title === 'Return books').archived).toBe(true);
        const milk = cards.find(card => card.title === 'Buy milk');
        expect(new Date(milk.reminderAt).toISOString()).toBe('2026-10-04T08:30:00.000Z');
        expect(new Date(milk.dueAt).toISOString()).toBe('2026-10-05T00:00:00.000Z');
        expect(db.find('checklists', { cardId: milk._id }).map(c => c.title)).toEqual(['Steps']);
        expect(db.findOne('lists', { _id: milk.listId }).title).toBe('Errands');
      } else if (key === 'googletasks') {
        expect(titles).toEqual(['Plant tulips']);
        const subtasks = db.find('checklists', { cardId: cards[0]._id });
        expect(subtasks.map(c => c.title)).toEqual(['Subtasks']);
      } else if (key === 'linearapi') {
        expect(titles).toEqual(['Check pump', 'Inspect seal', 'Open valve']);
        const pump = cards.find(card => card.title === 'Check pump');
        expect(cards.find(card => card.title === 'Open valve').parentId).toBe(pump._id);
        const seal = cards.find(card => card.title === 'Inspect seal');
        expect(pump.cardDependencies.map(({ cardId, type }) => [cardId, type])).toEqual([[seal._id, 'blocks']]);
        const sprint = db.findOne('scrumSprints', { boardId });
        const release = db.findOne('scrumReleases', { boardId });
        expect(sprint).toMatchObject({ name: 'Cycle 12', state: 'planned', provenance: { recordId: 'cycle-12' } });
        expect(release).toMatchObject({ name: 'Pilot', state: 'planned', provenance: { recordId: 'pilot' } });
        expect(new Date(release.plannedEnd).toISOString().slice(0, 10)).toBe('2026-12-18');
        expect(pump.scrum).toMatchObject({ sprintId: sprint._id, releaseId: release._id });
        const estimate = db.findOne('customFields', { boardIds: boardId, name: 'Estimate' });
        expect(estimate.type).toBe('number');
        expect(pump.customFields).toContainEqual({ _id: estimate._id, value: 0 });
        expect(db.findOne('lists', { _id: pump.listId }).title).toBe('Inspection');
        expect(pump.description).toContain('https://other.example/pull/42');
        const report = await page.evaluate(id => Meteor.callAsync('importReportForBoard', id), boardId);
        expect(JSON.stringify(report)).toContain('give a Linear API key');
        const comments = db.find('card_comments', { cardId: pump._id });
        const parent = comments.find(comment => comment.text === 'Ready');
        expect(comments.find(comment => comment.text === 'Thanks')).toMatchObject({ parentId: parent._id });
      } else if (key === 'clickupapi') {
        expect(titles).toEqual(['Check pump', 'Open valve']);
        const pump = cards.find(card => card.title === 'Check pump');
        expect(cards.find(card => card.title === 'Open valve').parentId).toBe(pump._id);
        expect(db.findOne('lists', { _id: pump.listId }).title).toBe('Inspection');
        const comments = db.find('card_comments', { cardId: pump._id });
        const parent = comments.find(comment => comment.text === 'Pump inspected');
        expect(comments.find(comment => comment.text === 'Thanks')).toMatchObject({ parentId: parent._id });
        const verified = db.findOne('customFields', { boardIds: boardId, name: 'Verified' });
        const priority = db.findOne('customFields', { boardIds: boardId, name: 'Priority' });
        expect(verified.type).toBe('checkbox');
        expect(priority.type).toBe('dropdown');
        const report = await page.evaluate(id => Meteor.callAsync('importReportForBoard', id), boardId);
        expect(JSON.stringify(report)).toContain('ClickUp attachment has no usable download address');
        expect(pump.customFields).toEqual(expect.arrayContaining([
          { _id: verified._id, value: false }, { _id: priority._id, value: priority.settings.dropdownItems[0]._id },
        ]));
      } else if (key === 'asana') {
        expect(titles).toEqual(['Check pump', 'Inspect seal', 'Open valve']);
        const pump = cards.find(card => card.title === 'Check pump');
        const valve = cards.find(card => card.title === 'Open valve');
        expect(valve.parentId).toBe(pump._id);
        expect(cards.find(card => card.title === 'Inspect seal').parentId).toBe(valve._id);
        const comments = db.find('card_comments', { cardId: pump._id });
        const parent = comments.find(comment => comment.text === 'Ready');
        expect(comments.find(comment => comment.text === 'Thanks')).toMatchObject({ parentId: parent._id });
        expect(db.findOne('lists', { _id: pump.listId }).title).toBe('Inspection');
      } else if (key === 'redmineapi') {
        expect(titles).toEqual(['Inspect pump', 'Replace valve']);
        const parent = cards.find(card => card.title === 'Inspect pump');
        const child = cards.find(card => card.title === 'Replace valve');
        expect(child.parentId).toBe(parent._id);
        expect(db.findOne('lists', { _id: child.listId }).title).toBe('Resolved');
      } else if (key === 'todoistapi') {
        expect(titles).toEqual(['Buy milk', 'Errands', 'Return bottles', 'Sent receipt']);
        const completed = cards.find(card => card.title === 'Sent receipt');
        expect(completed.archived).toBe(true);
        expect(new Date(completed.endAt).toISOString()).toBe('2026-11-28T12:00:00.000Z');
        const discussion = cards.find(card => card.title === 'Errands');
        expect(db.find('card_comments', { cardId: discussion._id }).map(comment => comment.text))
          .toEqual(['Project kickoff']);
        expect(db.findOne('lists', { _id: discussion.listId }).title).toBe('Inbox');
        const milk = cards.find(card => card.title === 'Buy milk');
        expect(db.findOne('lists', { _id: milk.listId }).title).toBe('Shopping');
        expect(cards.find(card => card.title === 'Return bottles').parentId).toBe(milk._id);
      } else {
        expect(titles).toEqual(['Ideas', 'Shopping']);
        expect(db.find('checklists', { cardId: cards.find(card => card.title === 'Shopping')._id })).toHaveLength(1);
      }
    } finally {
      if (boardId) {
        if (key === 'linearapi') {
          db.deleteMany('scrumSprints', { boardId });
          db.deleteMany('scrumReleases', { boardId });
        }
        db.cleanup({ boardIds: [boardId] });
      }
    }
  });
}

test('the fetch methods refuse a stranger, an unknown service, bad credentials and a private address', async ({ loggedInPage: page }) => {
  await navigateInApp(page, '/import/planka');
  const results = await page.evaluate(async () => {
    const out = [];
    const attempt = async (...args) => {
      try { await Meteor.callAsync(...args); out.push('allowed'); } catch (error) { out.push(error.error); }
    };
    await attempt('apiImportList', 'trello', { token: 'x' });
    await attempt('apiImportList', 'mstodo', {});
    await attempt('apiImportList', 'mstodo', { token: 'x', url: 'https://example.org' });
    await attempt('apiImportList', 'planka', { url: 'file:///etc/passwd', username: 'u', password: 'p' });
    // The SSRF guard: the server never reaches its own network for a member.
    await attempt('apiImportList', 'planka', { url: 'http://127.0.0.2:3000', username: 'u', password: 'p' });
    await attempt('apiImportFetch', 'mstodo', { token: 'x' }, '');
    return out;
  });
  expect(results).toEqual(['api-import-unknown-service', 'api-import-credentials', 'api-import-credentials',
    'api-import-credentials', 'api-import-failed', 'api-import-failed']);
});

const planeProject = '12345678-1234-1234-1234-123456789abc';
const planeState = '22345678-1234-1234-1234-123456789abc';
const planeItem = '32345678-1234-1234-1234-123456789abc';
const syncFormFixtures = [
  { type: 'kanbanflow', url: 'https://kanbanflow.com', id: 'b1', externalId: 't1', columnId: 'c2',
    data: { kanbanflow: true, board: { _id: 'b1', name: 'Board',
      columns: [{ uniqueId: 'c1', name: 'Ready' }, { uniqueId: 'c2', name: 'Ready' }],
      swimlanes: [{ uniqueId: 's1', name: 'First' }, { uniqueId: 's2', name: 'Second' }] },
      tasks: [{ _id: 't1', name: 'Form issue', columnId: 'c2', swimlaneId: 's1' },
        { _id: 't2', name: 'Second issue', columnId: 'c2', swimlaneId: 's2' }] } },
  { type: 'clickupapi', url: 'https://api.clickup.com', id: '100', externalId: 'item1', columnId: 'p100_done',
    data: { list: { id: 100, name: 'List', statuses: [{ id: 'p100_done', status: 'Closed' }] },
      tasks: [{ id: 'item1', name: 'Form issue', list: { id: '100' }, status: { id: 'p100_done', status: 'Old name' } },
        { id: 'item2', name: 'Shared', list: { id: '200' }, status: { id: 'p200_open', status: 'Open' } }] } },
  { type: 'asana', url: 'https://app.asana.com', id: '20', externalId: '21', columnId: '81',
    data: { project: { gid: '20', name: 'Project' }, data: [
      { gid: '21', name: 'Form issue', memberships: [{ project: { gid: '20' }, section: { gid: '81', name: 'Ready' } }] },
      { gid: '22', name: 'Child', parent: { gid: '21' }, memberships: [] },
    ] } },
  { type: 'mondayapi', url: 'https://api.monday.com', id: '90', externalId: '901', columnId: 'next',
    data: { board: { id: '90', name: 'Board', groups: [{ id: 'todo', title: 'Ready' }, { id: 'next', title: 'Ready' }] },
      items: [{ id: '901', name: 'Form issue', group: { id: 'next' }, subitems: [{ id: '902', name: 'Child', parent_item: { id: '901' } }] }] } },
  { type: 'todoistapi', url: 'https://api.todoist.com', id: 'P1', externalId: 'T1', columnId: 'S2',
    data: { sections: [{ id: 'S1', project_id: 'P1', name: 'Ready' }, { id: 'S2', project_id: 'P1', name: 'Ready' }],
      tasks: [{ id: 'T1', project_id: 'P1', section_id: 'S2', content: 'Form issue' }],
      projectComments: [{ id: 'C1', content: 'Project note' }] } },
  { type: 'linearapi', url: 'https://api.linear.app', id: planeProject, externalId: planeItem, columnId: planeState,
    data: { team: { id: planeProject, name: 'Team' },
      issues: [{ id: planeItem, title: 'Form issue', state: { id: planeState, name: 'Ready' } }] } },
  { type: 'planeapi', url: 'https://plane.example.test/workspace', id: planeProject, externalId: planeItem, columnId: planeState,
    data: { states: [{ id: planeState, name: 'Review' }],
      tasks: [{ id: planeItem, project_id: planeProject, state_id: planeState, name: 'Form issue' }] } },
  { type: 'youtrackapi', url: 'https://issues.example.test', id: '0-6', externalId: '2-7',
    columnId: '92-1/4-1', data: { issues: [{ id: '2-7', idReadable: 'EX-1', summary: 'Form issue',
      customFields: [{ $type: 'StateIssueCustomField', name: 'Workflow', projectCustomField: { id: '92-1' },
        value: { id: '4-1', name: 'Ready' } }] }] } },
  { type: 'plannerapi', url: 'https://graph.microsoft.com', id: 'Plan_1', externalId: 'Task_1',
    columnId: 'Bucket_1', data: { plannerApi: true, plan: { id: 'Plan_1', title: 'Form project' },
      buckets: [{ id: 'Bucket_1', planId: 'Plan_1', name: 'Ready' }, { id: 'Bucket_2', planId: 'Plan_1', name: 'Ready' }],
      tasks: [{ id: 'Task_1', planId: 'Plan_1', bucketId: 'Bucket_1', title: 'Form issue',
        details: { checklist: { Item_1: { title: 'Check draft', isChecked: true } } } }] } },
  { type: 'quireapi', url: 'https://quire.io', id: 'Project_1', externalId: 'Task_8',
    columnId: '0', data: { quire: true, project: { oid: 'Project_1', id: 'release-notes', name: 'Form project' },
      tasks: [{ id: 8, oid: 'Task_8', name: 'Form issue', status: { name: 'Open', value: 0 } },
        { id: 9, oid: 'Task_9', name: 'Closed', parentOid: 'Task_8', status: { name: 'Done', value: 110 } },
        { id: 10, oid: 'Task_10', name: 'Released', status: { name: 'Done', value: 100 } }] } },
  { type: 'businessmapapi', url: 'https://work.kanbanize.com', id: '12', externalId: '201',
    columnId: '3', data: { businessmapApi: true, board: { board_id: 12, name: 'Form project',
      columns: { 3: { name: 'Review' }, 4: { name: 'Review' } }, lanes: { 5: { name: 'Engineering' } } },
      tasks: [{ card_id: 201, board_id: 12, column_id: 3, lane_id: 5, title: 'Form issue',
        comments: [{ comment_id: 7, text: 'Ready' }],
        subtasks: [{ subtask_id: 9, description: 'Check draft', deadline: '2026-12-11T08:30:00Z' }] }] } },
  { type: 'onenote', url: 'https://graph.microsoft.com', id: 'nb!1', externalId: 'pg!1',
    columnId: 'section!1:ab', data: { onenote: true, notebooks: [{ id: 'nb!1', displayName: 'Form project',
      sections: [{ id: 'section!1:ab', displayName: 'Notes (section!1:ab)', pages: [
        { id: 'pg!1', title: 'Form issue', level: 0, order: 0, content: '<p>Parent</p>' },
        { id: 'pg!2', title: 'Subpage', level: 1, order: 1, content: '<p>Child</p>' },
      ] }, { id: 'section!2', displayName: 'Notes (section!2)', pages: [] }] }] } },
  { type: 'wrikeapi', url: 'https://www.wrike.com', id: 'Folder1', externalId: 'Task1',
    columnId: 'AAAAAAAAAAAAAAAA', data: { folder: { id: 'Folder1', name: 'Form project' },
      tasks: [{ id: 'Task1', title: 'Form issue', status: 'Active', customStatusId: 'AAAAAAAAAAAAAAAA' },
        { id: 'Task2', title: 'Child', status: 'Active', customStatusId: 'BBBBBBBBBBBBBBBB', superTaskIds: ['Task1'] }] } },
  { type: 'notionapi', url: 'https://api.notion.com', id: '00aa1234-1234-1234-1234-123456789abc',
    externalId: '00aa1234-1234-1234-1234-123456789abd', columnId: 'to%2Fdo',
    data: { source: { id: '00aa1234-1234-1234-1234-123456789abc', name: 'Form project',
      statuses: ['Review (to/do)', 'Review (other)'],
      statusOptions: [{ id: 'to%2Fdo', title: 'Review (to/do)' }, { id: 'other', title: 'Review (other)' }] },
      pages: [{ id: '00aa1234-1234-1234-1234-123456789abd', title: 'Form issue', status: 'Review (to/do)', statusId: 'to%2Fdo' }],
      nextImportBodyAfter: null } },
  { type: 'vikunjaapi', url: 'https://vikunja.example.test/service', id: '12', externalId: '30',
    columnId: '5/20', data: { vikunjaApi: true, project: { id: 12, title: 'Form project' },
      layout: { view: '5', buckets: [{ id: 20, title: 'Review', limit: 3 }, { id: 21, title: 'Review' }] },
      tasks: [{ id: 30, project_id: 12, title: 'Form issue', buckets: [{ project_view_id: 5, id: 20 }],
        comments: [{ id: 17, comment: 'Comment' }] }] } },
  { type: 'focalboardapi', url: 'https://boards.example.test', id: 'B1', externalId: 'C1',
    columnId: 'status/O1', data: { board: { id: 'B1', title: 'Form project', cardProperties: [
      { id: 'status', name: 'Status', type: 'select', options: [{ id: 'O1', value: 'Review' }, { id: 'O2', value: 'Review' }] },
    ] }, blocks: [
      { id: 'C1', boardId: 'B1', type: 'card', title: 'Form issue', fields: { properties: { status: 'O1' }, contentOrder: ['step'] } },
      { id: 'step', boardId: 'B1', parentId: 'C1', type: 'checkbox', title: 'Inspect', fields: { value: true } },
      { id: 'note', boardId: 'B1', parentId: 'C1', type: 'comment', title: 'Comment' },
    ] } },
  { type: 'zenkit', url: 'https://zenkit.com', id: 'list1', externalId: '00000000-0000-0000-0000-000000000001',
    columnId: 'stage/1', data: { list: { id: 7, shortId: 'list1', name: 'Form project' },
      elements: [{ uuid: 'stage', name: 'Stage', elementcategory: 6, elementData: {
        predefinedCategories: [{ id: 1, name: 'Review' }, { id: 2, name: 'Review' }] } }],
      entries: [{ listId: 7, uuid: '00000000-0000-0000-0000-000000000001', displayString: 'Form issue',
        stage_categories_sort: [{ id: 1, name: 'Review' }] },
        { listId: 7, uuid: '00000000-0000-0000-0000-000000000002', displayString: 'No choice', stage_categories_sort: [] }] } },
  { type: 'kanboard', url: 'https://kanboard.example.test/tracker', id: '7', externalId: '51',
    columnId: '12', data: { board: { id: 7, name: 'Form project' }, swimlanes: [],
      columns: [{ id: 12, title: 'Review', task_limit: 2 }, { id: 13, title: 'Review', task_limit: 5 },
        { id: 14, title: 'Empty' }],
      tasks: [{ id: 51, project_id: 7, column_id: 12, title: 'Form issue' },
        { id: 52, project_id: 7, column_id: 13, title: 'Other issue' }] } },
  { type: 'planka', url: 'https://planka.example.com', id: 'B1', externalId: 'C1',
    columnId: 'L1', data: { planka: { item: { id: 'B1', name: 'Form project' }, included: {
      lists: [{ id: 'L1', name: 'Review' }, { id: 'L2', name: 'Review' }],
      cards: [{ id: 'C1', name: 'Form issue', listId: 'L1' },
        { id: 'C2', name: 'Legacy issue', listId: 'L1' }],
      taskLists: [{ id: 'A', cardId: 'C1', name: 'Build' }, { id: 'B', cardId: 'C1', name: 'Test' }],
      tasks: [{ id: 'T1', taskListId: 'A', name: 'First', isCompleted: true },
        { id: 'T2', taskListId: 'B', name: 'Second', isCompleted: false },
        { id: 'T3', cardId: 'C2', name: 'Legacy', isCompleted: false }],
    } }, comments: { C1: [{ id: 'N1', text: 'Comment' }] } } },
  { type: 'deck', url: 'https://cloud.example.test/nextcloud', id: '7', externalId: '51',
    columnId: '12', data: { id: 7, title: 'Form project', stacks: [
      { id: 13, boardId: 7, title: 'Review', order: 2, cards: [{ id: 52, stackId: 13, title: 'Other issue' }] },
      { id: 12, boardId: 7, title: 'Review', order: 1, cards: [{ id: 51, stackId: 12, title: 'Form issue' }] },
      { id: 14, boardId: 7, title: 'Empty', order: 3, cards: [] },
    ] } },
  { type: 'fizzyapi', url: 'https://fizzy.example.test/42', id: 'board1', externalId: 'card1',
    columnId: 'qa', data: { fizzyApi: true, board: { id: 'board1', name: 'Form project' },
      columns: [{ id: 'qa', name: 'Review' }, { id: 'other', name: 'Review' }],
      tasks: [{ id: 'card1', title: 'Form issue', column: { id: 'qa', name: 'Review' },
        comments: [{ id: 'comment1', text: 'Comment' }], steps: [{ id: 'step1', content: 'First', completed: true }] }] } },
  { type: 'basecamp', url: 'https://3.basecampapi.com/123', id: '77', externalId: '501',
    columnId: '12', data: { basecamp: true, project: { id: '77', name: 'Form project' },
      cardTables: [{ title: 'Board', lists: [{ id: '12', title: 'Ready', cards: [{ id: '501', title: 'Form issue',
        comments: [{ id: 8, content: 'Comment' }], steps: [{ id: 7, position: 2, title: 'Second', completed: false },
          { id: 6, position: 1, title: 'First', completed: true }] }] }] }],
      todolists: [{ id: '13', title: 'Ready', todos: [{ id: 502, content: 'To-do' }] }] } },
  { type: 'teamworkapi', url: 'https://example.teamwork.com', id: '70', externalId: '72',
    columnId: '71', data: { project: { id: 70, name: 'Form project' },
      tasklists: [{ id: 71, projectId: 70, name: 'Ready' }, { id: 73, projectId: 70, name: 'Ready' }],
      tasks: [{ id: 72, projectId: 70, tasklistId: 71, name: 'Form issue', status: 'active' }] } },
  { type: 'meistertaskapi', url: 'https://www.meistertask.com', id: '8', externalId: '30',
    columnId: '20', data: { meistertask: true, project: { id: 8, name: 'Form project' },
      sections: [{ id: 20, project_id: 8, name: 'Ready' }],
      tasks: [{ id: 30, project_id: 8, section_id: 20, name: 'Form issue', status: 1 }] } },
  { type: 'ticktickapi', url: 'https://api.ticktick.com', id: 'project1', externalId: 'task1',
    columnId: 'ready-1', data: { columns: [{ id: 'ready-1', name: 'Ready' }],
      tasks: [{ id: 'task1', projectId: 'project1', columnId: 'ready-1', title: 'Form issue' }] } },
  { type: 'azuredevopsapi', url: 'https://dev.azure.com/fixture', id: '12345678-1234-1234-1234-123456789abc', externalId: '7',
    columnId: require('node:crypto').createHash('sha256').update('["Task","New"]').digest('hex'),
    data: { workItemTypes: [{ name: 'Task', states: [{ name: 'New', category: 'Proposed' }] }],
      workItems: [{ id: 7, fields: { 'System.Title': 'Form issue', 'System.TeamProject': 'Form project',
      'System.WorkItemType': 'Task', 'System.State': 'New' } }] } },
];
test('Sync form import for onenote keeps an archive independent of Graph', async ({ loggedInPage: page }) => {
  const { zipSync, strToU8 } = require('fflate');
  const notebook = syncFormFixtures.find(row => row.type === 'onenote').data;
  const zipBase64 = Buffer.from(zipSync({ 'onenote.json': strToU8(JSON.stringify(notebook)) })).toString('base64');
  const boardId = await page.evaluate(zipBase64 => Meteor.callAsync('importBoard', { zipBase64 },
    { membersMapping: {}, membersMode: 'me' }, 'onenote', null), zipBase64);
  try {
    const card = db.findOne('cards', { boardId, title: 'Form issue' });
    expect(card.syncSourceKey).toBeUndefined();
    expect(db.findOne('boards', { _id: boardId }).importSyncSource).toBeUndefined();
  } finally {
    db.cleanup({ boardIds: [boardId] });
  }
});

for (const { type, url, id, externalId, columnId, data } of syncFormFixtures) {
  for (const edited of [false, true]) {
    test(`Sync form import for ${type} ${edited ? 'drops the source after editing' : 'prefills Sync with the fetched source'}`, async ({ loggedInPage: page }) => {
      const project = { id, name: 'Form project', shortName: 'EX' };
      await navigateInApp(page, `/import/${type}`);
      await page.locator('.js-method-api').check();
      await page.evaluate(({ project, data }) => {
        if (data.source && data.pages) {
          const apply = Meteor.applyAsync;
          Meteor.applyAsync = function (name, ...args) {
            if (name === 'apiImportFetch') return Promise.resolve(data);
            return apply.call(this, name, ...args);
          };
        }
        const call = Meteor.call;
        Meteor.call = function (name, ...args) {
          if (name === 'apiImportList') return args.at(-1)(null, [project]);
          if (name === 'apiImportFetch') return args.at(-1)(null, data.team || data.board || data.list ? data : { project, ...data });
          if (name === 'importBoard') window.__sentAttachmentAuth = Boolean(args[1].attachmentAuth);
          return call.call(this, name, ...args);
        };
      }, { project, data });
      if (['deck', 'planka', 'kanboard'].includes(type)) await page.locator('#api-import-username').fill('fixture');
      if (type === 'basecamp') await page.locator('#api-import-account').fill('123');
      else if (!['ticktickapi', 'linearapi', 'todoistapi', 'mondayapi', 'asana', 'clickupapi', 'kanbanflow', 'meistertaskapi', 'plannerapi', 'onenote', 'notionapi', 'quireapi', 'zenkit'].includes(type)) await page.locator('#api-import-url').fill(url);
      const secret = page.locator(type === 'planka' ? '#api-import-password' : '#api-import-token');
      await secret.fill('fixture-token');
      await page.locator('.js-api-import-list').click();
      if (type === 'planka') await page.locator('.js-planka-board').check();
      else await page.locator('.js-api-import-item').selectOption(project.id);
      await page.locator('.js-api-import-fetch').click();
      await expect(secret).toHaveValue('');
      const textarea = page.locator('#import-textarea');
      await expect(textarea).toHaveValue(/Form issue/);
      if (edited) await textarea.fill((await textarea.inputValue()) + ' ');
      await page.locator('.js-import-without-mapping').click();
      await waitForImportedBoard(page);
      const boardId = page.url().match(/\/b\/([^/]+)/)[1];
      try {
        expect(await page.evaluate(() => window.__sentAttachmentAuth)).toBe(['linearapi', 'asana', 'basecamp', 'fizzyapi', 'deck'].includes(type) && !edited);
        const card = db.findOne('cards', { boardId, title: 'Form issue' });
        const source = await page.evaluate(id => Meteor.callAsync('listSyncImportSource', id), card.listId);
        const projectKey = columnId ? project.id + '/' + columnId : project.id;
        expect(source).toEqual(edited ? null : { type, url, projectKey, hasCredential: false });
        if (!edited && ['mondayapi', 'asana'].includes(type)) {
          const child = db.findOne('cards', { boardId, syncExternalId: type === 'asana' ? '22' : '902' });
          expect(child.syncSourceKey).toBe(card.syncSourceKey);
          expect(child.parentId).toBe(card._id);
        }
        if (!edited && type === 'vikunjaapi') {
          expect(db.findOne('lists', { boardId, title: 'Review (21)' }).importSyncStatus.statusId).toBe('5/21');
          expect(db.findOne('lists', { _id: card.listId }).wipLimit.value).toBe(3);
          expect(db.findOne('card_comments', { cardId: card._id }).syncCommentId).toBe('vikunja:17');
        }
        if (!edited && type === 'focalboardapi') {
          expect(db.findOne('lists', { boardId, title: 'Review (O2)' }).importSyncStatus.statusId).toBe('status/O2');
          expect(db.findOne('card_comments', { cardId: card._id }).syncCommentId).toBe('focalboard:note');
          expect(db.findOne('checklistItems', { cardId: card._id }).focalboardSyncSourceKey).toBe(card.syncSourceKey);
        }
        if (!edited && type === 'zenkit') {
          const empty = db.findOne('cards', { boardId, title: 'No choice' });
          expect(JSON.parse(empty.syncSourceKey)).toEqual([type, url, 'list1/stage/~']);
          expect(db.findOne('lists', { boardId, title: 'Review (stage/2)' }).importSyncStatus.statusId).toBe('stage/2');
        }
        if (!edited && type === 'planka') {
          expect(db.findOne('lists', { boardId, title: 'Review (2)' }).importSyncStatus.statusId).toBe('L2');
          expect(db.findOne('card_comments', { cardId: card._id }).syncCommentId).toBe('planka:N1');
          const legacy = db.findOne('cards', { boardId, syncExternalId: 'C2' });
          const group = db.findOne('checklists', { cardId: legacy._id });
          expect(group.plankaRemoteId).toBeUndefined();
          expect(group._id).toBe(require('node:crypto').createHash('sha256')
            .update(JSON.stringify(['planka-checklist', legacy.syncSourceKey, legacy._id, 'legacy:tasks'])).digest('hex'));
          for (const [list, item] of [['A', 'T1'], ['B', 'T2']]) {
            const checklist = db.findOne('checklists', { cardId: card._id, plankaRemoteId: list });
            expect(checklist.plankaSyncSourceKey).toBe(card.syncSourceKey);
            expect(db.findOne('checklistItems', { checklistId: checklist._id }).plankaRemoteId).toBe(item);
          }
        }
        if (!edited && ['deck', 'kanboard'].includes(type)) {
          const other = db.findOne('cards', { boardId, syncExternalId: '52' });
          expect(other.listId).not.toBe(card.listId);
          if (type === 'kanboard') {
            expect(db.findOne('lists', { _id: card.listId }).wipLimit.value).toBe(2);
            expect(db.findOne('lists', { _id: other.listId }).wipLimit.value).toBe(5);
          }
          expect(JSON.parse(other.syncSourceKey)).toEqual([type, url, '7/13']);
          expect(db.findOne('lists', { boardId, title: 'Empty' }).importSyncStatus.statusId).toBe('14');
        }
        if (!edited && type === 'fizzyapi') {
          const other = db.findOne('lists', { boardId, title: 'Review (2)' });
          expect(other.importSyncStatus.statusId).toBe('other');
          expect(db.findOne('card_comments', { cardId: card._id }).syncCommentId).toBe('fizzy:comment1');
          const step = db.findOne('checklistItems', { cardId: card._id });
          expect(step.fizzySyncSourceKey).toBe(card.syncSourceKey);
          expect(step._id).toBe(require('node:crypto').createHash('sha256')
            .update(JSON.stringify(['fizzy-subtask', step.checklistId, 'step1'])).digest('hex'));
        }
        if (!edited && type === 'basecamp') {
          const todo = db.findOne('cards', { boardId, syncExternalId: '502' });
          expect(todo.listId).not.toBe(card.listId);
          expect(JSON.parse(todo.syncSourceKey)).toEqual([type, url, '77/todos/13']);
          expect(db.findOne('card_comments', { cardId: card._id }).syncCommentId).toBe('basecamp:8');
          const first = db.findOne('checklistItems', { cardId: card._id, title: 'First' });
          expect(first.basecampSyncSourceKey).toBe(card.syncSourceKey);
        }
        if (!edited && type === 'wrikeapi') {
          const child = db.findOne('cards', { boardId, syncExternalId: 'Task2' });
          expect(child.parentId).toBe(card._id);
          expect(child.listId).not.toBe(card.listId);
          expect(JSON.parse(child.syncSourceKey)).toEqual([type, url, 'Folder1/BBBBBBBBBBBBBBBB']);
        }
        if (!edited && type === 'onenote') {
          const child = db.findOne('cards', { boardId, syncExternalId: 'pg!2' });
          expect(child.parentId).toBe(card._id);
          expect(child.syncSourceKey).toBe(card.syncSourceKey);
          const empty = db.findOne('lists', { boardId, title: 'Notes (section!2)' });
          expect(empty.importSyncStatus.statusId).toBe('section!2');
        }
        if (type === 'businessmapapi') {
          const item = db.findOne('checklistItems', { cardId: card._id });
          expect(item.title).toBe('Check draft');
          expect(item.businessmapSyncSourceKey).toBe(edited ? undefined : card.syncSourceKey);
          if (!edited) expect(item.businessmapSyncBaseline.dueAt).toEqual(item.dueAt);
          const comment = db.findOne('card_comments', { cardId: card._id });
          expect(comment.syncCommentId).toBe(edited ? undefined : 'businessmap:7');
        }
        if (type === 'plannerapi') {
          const items = db.find('checklistItems', { cardId: card._id });
          expect(items).toHaveLength(1);
          expect(items[0].title).toBe('Check draft');
          expect(items[0].plannerSyncSourceKey).toBe(edited ? undefined : card.syncSourceKey);
          if (!edited) expect(items[0].plannerSyncBaseline).toMatchObject({ title: 'Check draft', isFinished: true });
        }
        if (!edited && type === 'quireapi') {
          const child = db.findOne('cards', { boardId, syncExternalId: 'Task_9' });
          const released = db.findOne('cards', { boardId, syncExternalId: 'Task_10' });
          expect(child.parentId).toBe(card._id);
          expect(child.listId).not.toBe(released.listId);
          expect(JSON.parse(child.syncSourceKey)).toEqual([type, url, 'Project_1/110']);
          expect(JSON.parse(released.syncSourceKey)).toEqual([type, url, 'Project_1/100']);
        }
        if (!edited && type === 'kanbanflow') {
          const second = db.findOne('cards', { boardId, syncExternalId: 't2' });
          expect(second.syncSourceKey).toBe(card.syncSourceKey);
          expect(second.swimlaneId).not.toBe(card.swimlaneId);
        }
        if (!edited && type === 'clickupapi') {
          const shared = db.findOne('cards', { boardId, syncExternalId: 'item2' });
          expect(JSON.parse(shared.syncSourceKey)).toEqual([type, url, project.id]);
        }
        if (!edited && type === 'todoistapi') {
          const discussion = db.findOne('cards', { boardId, syncExternalId: 'todoist-project:P1' });
          expect(JSON.parse(discussion.syncSourceKey)).toEqual([type, url, project.id]);
        }
        if (!edited) expect(card.syncExternalId).toBe(externalId);
        await new BoardPage(page).openSidebar();
        await page.locator('.board-sidebar .js-open-board-menu').click();
        await page.locator('.js-open-board-sync').click();
        const form = page.locator('.js-configure-board-sync');
        await form.locator('xpath=..').locator('summary').click();
        const provider = form.locator('select[name=type]');
        await expect(provider).toHaveValue(edited ? 'jira' : type);
        if (!edited) {
          if (type === 'kanbanflow') await expect(form.locator('[name=lookupProject]')).toHaveCount(0);
          else await expect(form.locator('[name=lookupProject]')).toHaveValue(project.id);
          await expect(form.locator('[name=token]')).toHaveValue('');
          if (!['ticktickapi', 'linearapi', 'todoistapi', 'mondayapi', 'asana', 'clickupapi', 'kanbanflow', 'meistertaskapi', 'plannerapi', 'onenote', 'notionapi', 'quireapi', 'zenkit'].includes(type)) await expect(form.locator('[name=url]')).toHaveValue(url);
          await page.evaluate(() => {
            const callAsync = Meteor.callAsync;
            Meteor.callAsync = function (name, ...args) {
              if (name === 'listBoardSyncBasecampTargets') {
                window.__columnLookup = [args[0], 'basecamp', args[1]];
                return Promise.resolve([{ id: 'target', name: 'Workflow target' }]);
              }
              if (name === 'listBoardSyncPlannerBuckets') {
                window.__columnLookup = [args[0], 'plannerapi', args[1]];
                return Promise.resolve([{ id: 'target', name: 'Workflow target' }]);
              }
              if (name !== 'listBoardSyncColumns') return callAsync.call(this, name, ...args);
              window.__columnLookup = args.slice(0, 3);
              return Promise.resolve([{ id: 'target', name: 'Workflow target' }]);
            };
          });
          if (['deck', 'planka', 'kanboard'].includes(type)) await form.locator('[name=username]').fill('fixture');
          await form.locator('[name=token]').fill('lookup-token');
          await form.locator('.js-board-sync-find-lists').click();
          await expect(form.locator('#board-sync-source-lists option[value="target"]')).toHaveAttribute('label', 'Workflow target');
          expect(await page.evaluate(() => window.__columnLookup)).toEqual([boardId, type, type === 'kanbanflow' ? '' : project.id]);
          if (columnId) {
            const cardScope = ['linearapi', 'planeapi', 'todoistapi', 'mondayapi', 'asana', 'clickupapi', 'kanbanflow', 'meistertaskapi', 'plannerapi', 'onenote', 'notionapi', 'quireapi', 'businessmapapi', 'basecamp', 'fizzyapi', 'deck', 'planka', 'kanboard', 'zenkit', 'focalboardapi', 'vikunjaapi', 'wrikeapi', 'teamworkapi'].includes(type) ? projectKey : project.id;
            expect(JSON.parse(card.syncSourceKey)).toEqual([type, url, cardScope]);
            await expect(form.locator('[data-list-id="' + card.listId + '"]')).toHaveValue(projectKey);
          }
          await provider.selectOption(type === 'planeapi' ? 'youtrackapi' : 'planeapi');
          await expect(form.locator('[name=lookupProject]')).toHaveValue('');
          await expect(form.locator('[name=url]')).toHaveValue('');
        }
      } finally {
        db.cleanup({ boardIds: [boardId] });
      }
    });
  }
}

test('YouTrack import saves the project used to prefill List Sync', async ({ loggedInPage: page }) => {
  const url = 'https://issues.example.test';
  const projectKey = '0-6';
  const project = { id: projectKey, name: 'YouTrack Sync fixture', shortName: 'EX' };
  const issues = [{ id: '2-7', idReadable: 'EX-1', summary: 'Imported YouTrack issue' }];
  const boardId = await page.evaluate(({ url, project, issues }) =>
    Meteor.callAsync('importBoard', { project, issues }, {
      apiImportProject: project.id,
      attachmentAuth: { url, token: 'fixture-token' },
    }, 'youtrackapi'), { url, project, issues });
  try {
    expect(boardId).toBeTruthy();
    const card = db.findOne('cards', { boardId, title: issues[0].summary });
    expect(card.syncExternalId).toBe(issues[0].id);
    const prefill = await page.evaluate(listId => Meteor.callAsync('listSyncImportSource', listId), card.listId);
    expect(prefill).toEqual({ type: 'youtrackapi', url, projectKey, hasCredential: false });
  } finally {
    if (boardId) db.cleanup({ boardIds: [boardId] });
  }
});

test('API batch selection reports each project and keeps failed projects available', async ({ loggedInPage: page }) => {
  for (const service of ['jira', 'openproject', 'notionapi', 'planka', 'kanboard']) {
    await navigateInApp(page, `/import/${service}`);
    await page.locator('.js-method-api, .js-jira-api').check();
    await page.evaluate(() => {
      const meteor = window.Meteor;
      if (window.__projectImportCalls) return;
      window.__projectImportCalls = [];
      const originalCall = meteor.call;
      meteor.call = function (name, ...args) {
        if (name === 'apiImportList') return args.at(-1)(null, [
          { id: 'A', name: 'First project' }, { id: 'B', name: 'Second project' },
        ]);
        return originalCall.call(this, name, ...args);
      };
      const originalApply = meteor.applyAsync;
      meteor.applyAsync = function (name, ...args) {
        if (name !== 'apiImportProjects') return originalApply.call(this, name, ...args);
        window.__projectImportCalls.push(args);
        if (!args[1].returnServerResultPromise) return Promise.resolve(undefined);
        if (args[0][0] === 'notionapi' && args[0][2].length === 1) {
          return Promise.resolve([{ id: 'B', ok: false, error: 'import-too-large' }]);
        }
        return Promise.resolve([{ id: 'A', ok: true },
          { id: 'B', ok: false, error: args[0][0] === 'notionapi' ? 'history-request-retry' : 'api-import-failed' }]);
      };
    });
    if (service !== 'notionapi') await page.locator('#api-import-url').fill('https://example.test');
    if (['planka', 'kanboard'].includes(service)) await page.locator('#api-import-username').fill('test-user');
    const secret = page.locator(service === 'planka' ? '#api-import-password' : '#api-import-token');
    await secret.fill('test-token');
    await page.locator('.js-api-import-list').click();
    if (service === 'planka') {
      await page.getByText('Second project', { exact: true }).click();
      await expect(page.locator('.js-planka-board:checked')).toHaveValue('B');
    }
    await page.locator('.js-api-import-select-all').click();
    await page.locator('.js-batch-import-people').first().selectOption('username');
    const remember = page.locator('.js-api-import-remember-sync');
    if (['notionapi', 'planka', 'kanboard'].includes(service)) await expect(remember).toHaveCount(0);
    else await expect(remember).not.toBeChecked();
    if (service === 'jira') {
      await remember.check();
      await secret.press('Enter');
      await expect(page.locator('.import-page > .warning')).toHaveCount(0);
    }
    await page.locator('.js-api-import-projects').click();
    const results = page.locator('.js-import-many-results');
    await expect(results.locator('.is-imported')).toContainText('First project');
    await expect(page.locator('.import-page > .warning')).toHaveCount(0);
    await expect(results.locator('.is-failed')).toContainText('Second project');
    if (service === 'notionapi') await expect(results.locator('.is-failed')).toContainText('Try again');
    const remaining = service === 'planka' ? '.planka-board-picker label' : '.js-api-import-item option';
    await expect(page.locator(remaining)).toHaveText(['Second project']);
    await expect(secret).toHaveValue('');
    const [args, options] = await page.evaluate(() => window.__projectImportCalls.at(-1));
    expect(args[0]).toBe(service);
    expect(args[2]).toEqual(['A', 'B']);
    expect(args[4]).toBe('username');
    expect(args[5]).toBe(service === 'jira');
    expect(options.noRetry).toBe(true);
    expect(options.returnServerResultPromise).toBe(true);
    if (service === 'notionapi') {
      await page.locator('#api-import-token').fill('test-token');
      await page.locator('.js-api-import-select-all').click();
      await page.locator('.js-api-import-projects').click();
      await expect(results.locator('.is-failed')).toContainText('too large to import');
      await expect(page.locator('.js-api-import-item option')).toHaveText(['Second project']);
    }
  }
});

test('Redmine imports a selected project and syncs the same source into a list', async ({ boardPage: page, board }) => {
  const localCommentId = db.uid('local-note');
  const listId = board.listIds[0];
  const project = { id: 4, name: 'Redmine Pump Station' };
  const token = 'redmine-test-key';
  const relation = { id: 8, issue_id: 12, issue_to_id: 13, relation_type: 'blocks' };
  let subject = 'Check pump';
  let relations = [relation];
  let includeRelations;
  let parent = { id: 12 };
  let start = '2028-02-29';
  let due = '2028-03-15';
  let note = 'Pump inspected';
  let privateNote = false;
  const server = http.createServer((req, res) => {
    if (req.headers['x-redmine-api-key'] !== token) {
      res.writeHead(401).end();
      return;
    }
    const { pathname, searchParams } = new URL(req.url, 'http://localhost');
    if (pathname === '/issues.json') includeRelations = searchParams.get('include')?.split(',').includes('relations') ?? false;
    const relationFields = includeRelations ? { relations } : {};
    const documents = {
      '/projects.json': { offset: 0, total_count: 1, projects: [project] },
      '/projects/4.json': { project },
      '/issue_statuses.json': { issue_statuses: [{ id: 1, is_closed: false }, { id: 2, is_closed: true }] },
      '/issues/12.json': { issue: { id: 12, project, journals: [
        { id: 29, notes: note, private_notes: privateNote, created_on: '2026-10-01T12:00:00Z',
          details: [{ property: 'attr', name: 'subject', old_value: 'Inspect pump', new_value: 'Check pump' }] },
        { notes: 'Private note', private_notes: true },
      ] } },
      '/issues/13.json': { issue: { id: 13, project, journals: [] } },
      '/issues.json': { offset: 0, total_count: 2, issues: [
        { id: 12, project: { id: 4 }, subject, status: { id: 1, name: 'Active' }, start_date: start, due_date: due, ...relationFields,
          attachments: [{ filename: 'outside.txt', content_url: 'https://other.example/outside.txt' }] },
        { id: 13, project: { id: 4 }, subject: 'Open valve', status: { id: 2, name: 'Resolved' }, parent, ...relationFields },
      ] },
    };
    res.writeHead(documents[pathname] ? 200 : 404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(documents[pathname] || {}));
  });
  const url = await listenReachable(server);
  const call = (name, ...args) => page.evaluate(async ({ name, args }) => {
    try { return await Meteor.callAsync(name, ...args); }
    catch (error) { throw new Error(error.reason || error.message); }
  }, { name, args });
  let importedBoardId;
  try {
    expect(await call('apiImportList', 'redmineapi', { url, token })).toEqual([{ id: '4', name: project.name }]);
    const imported = await call('apiImportProjects', 'redmineapi', { url, token }, ['4'], ['description', 'dependencies', 'comments', 'attachments', 'dates'], 'me', true);
    expect(imported).toEqual([{ id: '4', ok: true, boardId: expect.any(String) }]);
    importedBoardId = imported[0].boardId;
    expect(db.findOne('boards', { _id: importedBoardId })?.title).toBe(project.name);
    expect(db.find('importSyncCredentials', { _id: importedBoardId })).toEqual([]);
    const pump = db.findOne('cards', { boardId: importedBoardId, title: subject });
    const valve = db.findOne('cards', { boardId: importedBoardId, title: 'Open valve' });
    expect(pump.cardDependencies.map(({ cardId, type }) => [cardId, type])).toEqual([[valve._id, 'blocks']]);
    expect(valve.cardDependencies || []).toEqual([]);
    for (const [card, key] of [[pump, '4/1'], [valve, '4/2']]) {
      expect(await call('listSyncImportSource', card.listId)).toEqual({
        type: 'redmineapi', url, projectKey: key, hasCredential: false,
      });
      expect(JSON.parse(card.syncSourceKey)).toEqual(['redmineapi', url, key]);
    }
    expect(pump.dueComplete).toBe(false);
    expect(valve.dueComplete).toBe(true);
    expect(valve.dueAt).toBeFalsy();
    expect(db.find('card_comments', { boardId: importedBoardId }).map(comment => comment.text)).toEqual(['Pump inspected\n\nRedmine journal\n\n    "attr" "subject": "Inspect pump" → "Check pump"']);
    const report = await call('importReportForBoard', importedBoardId);
    expect(JSON.stringify(report)).toContain('not on the configured Redmine origin');
    await call('setListSyncSource', listId, { type: 'redmineapi', url, token, projectKey: '4', fields: ['title', 'startDate', 'dueDate'] });
    await page.evaluate(current => {
      Popup.close();
      Popup.open('listSync', { dataContext: current })({ currentTarget: document.body,
        target: document.body, preventDefault() {}, stopPropagation() {} });
    }, db.findOne('lists', { _id: listId }));
    for (const field of ['startDate', 'dueDate']) {
      await expect(page.locator(`[data-field="${field}"] .materialCheckBox`)).toHaveClass(/is-checked/);
    }
    expect(await call('syncListNow', listId)).toMatchObject({ created: 2 });
    expect(includeRelations).toBe(false);
    const original = db.findOne('cards', { listId, syncExternalId: '12' });
    const target = db.findOne('cards', { listId, syncExternalId: '13' });
    expect(original.cardDependencies || []).toEqual([]);
    expect(target.parentIds || []).toEqual([]);
    expect(new Date(original.startAt).toISOString()).toBe('2028-02-29T00:00:00.000Z');
    expect(new Date(original.dueAt).toISOString()).toBe('2028-03-15T00:00:00.000Z');
    await call('setListSyncSource', listId, { type: 'redmineapi', url, projectKey: '4', fields: ['title', 'dependencies', 'subtasks', 'comments', 'startDate', 'dueDate'] });
    expect(await call('syncListNow', listId)).toMatchObject({ dependenciesUpdated: 1, subtasksUpdated: 1, details: { comments: 1 } });
    const syncedCard = () => db.findOne('cards', { _id: original._id });
    expect(new Date(syncedCard().startAt).toISOString()).toBe('2028-02-29T00:00:00.000Z');
    expect(new Date(syncedCard().dueAt).toISOString()).toBe('2028-03-15T00:00:00.000Z');
    const sourceComments = () => db.find('card_comments', { cardId: original._id });
    expect(sourceComments()).toHaveLength(1);
    const syncedComment = sourceComments()[0];
    expect(syncedComment).toMatchObject({ text: 'Pump inspected', syncCommentId: 'redmine:29' });
    db.insertOne('card_comments', { _id: localCommentId, cardId: original._id, boardId: board.boardId, text: 'Local note' });
    note = 'Updated upstream';
    expect(await call('syncListNow', listId)).toMatchObject({ details: { comments: 1 } });
    expect(db.findOne('card_comments', { _id: syncedComment._id }).text).toBe(note);
    privateNote = true;
    expect(await call('syncListNow', listId)).toMatchObject({ details: { comments: 1 } });
    expect(sourceComments().map(comment => comment.text)).toEqual(['Local note']);
    expect(db.findOne('cards', { _id: target._id }).parentIds).toEqual([original._id]);
    expect(includeRelations).toBe(true);
    expect(db.findOne('cards', { _id: original._id }).cardDependencies)
      .toMatchObject([{ cardId: target._id, type: 'blocks' }]);
    const local = { cardId: target._id, type: 'related-to', icon: 'star', color: '#123456' };
    db.updateOne('cards', { _id: original._id }, { $push: { cardDependencies: local } });
    relations = [];
    parent = undefined;
    start = null;
    due = undefined;
    subject = 'Replace pump';
    expect(await call('syncListNow', listId)).toMatchObject({ updated: 1, dependenciesUpdated: 1, subtasksUpdated: 1 });
    expect(db.findOne('cards', { _id: target._id }).parentIds).toEqual([]);
    expect(syncedCard().startAt ?? null).toBeNull();
    expect(new Date(syncedCard().dueAt).toISOString()).toBe('2028-03-15T00:00:00.000Z');
    expect(db.findOne('cards', { _id: original._id })).toMatchObject({ title: subject, cardDependencies: [local] });
  } finally {
    db.deleteOne('card_comments', { _id: localCommentId });
    if (importedBoardId) db.cleanup({ boardIds: [importedBoardId] });
    db.deleteMany('listSyncCredentials', { listId });
    await new Promise(resolve => server.close(resolve));
  }
});

for (const [service, title] of [
  ['jira', '[API-2] API child'], ['redmineapi', 'Replace valve'],
  ['linearapi', 'Inspect seal'], ['clickupapi', 'Open valve'],
  ['mstodo', 'Buy milk'], ['googletasks', 'Buy bulbs'], ['todoistapi', 'Return bottles'], ['googlekeep', 'Ideas'],
  ['planka', 'Planka card'], ['kanbanflow', 'KanbanFlow card'], ['basecamp', 'Basecamp task'],
  ['onenote', 'Subpage'], ['teams', 'Teams chat'], ['notionapi', 'Second Notion page'],
]) test(`scoped API import places ${service} cards beside the selected card`, async ({ boardPage: page, board }) => {
  const target = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  const openImport = resumed => page.evaluate(({ card, fetched, resumed }) => {
    const originalCall = Meteor.call;
    const originalCallAsync = Meteor.callAsync;
    window.scopedApiRequests = [];
    Meteor.call = function (name, ...args) {
      if (name === 'apiImportList') return args.at(-1)(null, [{ id: 'my-project', name: 'My project' }]);
      return originalCall.call(this, name, ...args);
    };
    Meteor.callAsync = function (name, ...args) {
      if (name === 'apiImportFetch') {
        window.scopedApiRequests.push(args);
        if (args[0] === 'notionapi') {
          const first = '00aa1234-1234-1234-1234-123456789ab2';
          const second = '00aa1234-1234-1234-1234-123456789ab3';
          const cursor = args[4];
          const complete = resumed;
          if (resumed ? cursor !== first : cursor !== '' && cursor !== first) throw new Error('Unexpected Notion cursor');
          const lastEdited = '2026-12-01T10:00:00Z';
          return Promise.resolve({
            source: { name: 'Notion project' },
            pages: [
              { id: first, title: 'First Notion page', lastEdited, ...(cursor ? { bodyOmitted: 'limit' } : { body: 'First body' }) },
              { id: second, title: 'Second Notion page', lastEdited, ...(complete ? { body: 'Second body' } : { bodyOmitted: 'limit' }) },
            ],
            nextImportBodyAfter: complete ? null : first,
          });
        }
        if (fetched[args[0]]) return Promise.resolve(fetched[args[0]]);
        return Promise.resolve({ issues: [
          { key: 'API-1', fields: { summary: 'API parent' } },
          { key: 'API-2', fields: { summary: 'API child', parent: { key: 'API-1' }, components: [{ name: 'Backend' }],
            description: { type: 'doc', version: 1, content: [{ type: 'paragraph', content: [
              { type: 'text', text: 'Highlighted', marks: [{ type: 'backgroundColor', attrs: { color: '#fedec8' } }] },
            ] }] } } },
        ] });
      }
      return originalCallAsync.call(this, name, ...args);
    };
    Popup.open('importCard', { dataContext: card })({
      currentTarget: document.body, target: document.body, preventDefault() {}, stopPropagation() {},
    });
  }, { card: target, resumed, fetched: {
    redmineapi: FETCHED.redmineapi,
    onenote: { onenote: true, notebooks: [{ id: 'nb', displayName: 'Notebook', sections: [
      { id: 's1', displayName: 'Section', pages: [
        { id: 'p1', title: 'Notebook page', level: 0, order: 0, content: '<p>Parent note</p>' },
        { id: 'p2', title: 'Subpage', level: 1, order: 1, content: '<p>This is the subpage</p>' },
      ] },
    ] }] },
    teams: { teams: true, chats: [{ id: 'c1', topic: 'Teams chat', chatType: 'group', kind: 'chat', messages: [
      { id: 'm1', messageType: 'message', createdDateTime: '2026-11-20T10:00:00Z',
        from: { user: { id: 'u1', displayName: 'Team member' } }, body: { contentType: 'text', content: 'Ready to review' } },
    ] }] },
    planka: { planka: { item: { id: 'B', name: 'Board' }, included: {
      lists: [{ id: 'L', name: 'Doing', type: 'active' }],
      cards: [{ id: 'C', listId: 'L', name: 'Planka card' }],
    } } },
    kanbanflow: { board: { _id: 'B', name: 'Board', columns: [{ uniqueId: 'L', name: 'Doing' }] },
      tasks: [{ _id: 'C', columnId: 'L', name: 'KanbanFlow card' }] },
    basecamp: { basecamp: true, project: { id: 1, name: 'Project' }, todolists: [
      { id: 2, title: 'Doing', todos: [{ id: 3, title: 'Basecamp task' }] },
    ] },
    mstodo: FETCHED.mstodo,
    googletasks: FETCHED.googletasks,
    todoistapi: FETCHED.todoistapi,
    googlekeep: FETCHED.googlekeep,
    linearapi: { ...FETCHED.linearapi, issues: FETCHED.linearapi.issues.map(issue => ({ ...issue, attachments: [] })) },
    clickupapi: { ...FETCHED.clickupapi, tasks: FETCHED.clickupapi.tasks.map(task => ({ ...task, attachments: [] })) },
  } });

  await openImport(false);
  const provider = page.locator('.js-scoped-import-api-service');
  await provider.selectOption('asana');
  await page.locator('#api-import-token').fill('first-token');
  await provider.selectOption(service);
  const secret = page.locator('.js-api-import-field[type="password"]');
  await expect(secret).toHaveValue('');
  const credentials = service === 'planka'
    ? { url: 'https://example.test', username: 'test-user', password: 'test-token' }
    : service === 'basecamp' ? { account: '123', token: 'test-token' }
      : { ...(['jira', 'redmineapi'].includes(service) ? { url: 'https://example.test' } : {}), token: 'test-token' };
  for (const [field, value] of Object.entries(credentials)) await page.locator(`#api-import-${field}`).fill(value);
  await page.locator('.js-api-import-list').click();
  await page.locator('.js-api-import-item').selectOption('my-project');
  await expect(page.locator('.js-api-import-projects')).toHaveCount(0);
  await expect(page.locator('.js-api-import-remember-sync')).toHaveCount(0);
  await page.locator('.js-api-import-fetch').click();
  await expect(secret).toHaveValue('');
  if (service === 'notionapi') {
    await expect(page.locator('.js-api-import-message')).toContainText('Try again');
    expect(db.findOne('cards', { boardId: board.boardId, title: 'First Notion page' })).toBeFalsy();
    const firstRequests = await page.evaluate(() => window.scopedApiRequests.map(args => args[4]));
    expect(firstRequests).toEqual(['', '00aa1234-1234-1234-1234-123456789ab2']);
    await page.reload();
    await page.waitForFunction(() => window.Meteor?.userId() && typeof window.Popup?.open === 'function');
    await openImport(true);
    await provider.selectOption(service);
    await secret.fill(credentials.token);
    await page.locator('.js-api-import-list').click();
    await page.locator('.js-api-import-item').selectOption('my-project');
    await page.locator('.js-api-import-fetch').click();
  }
  await expect.poll(() => db.findOne('cards', { boardId: board.boardId, title }))
    .toMatchObject({ listId: target.listId, swimlaneId: target.swimlaneId });
  const imported = db.findOne('cards', { boardId: board.boardId, title });
  if (service === 'redmineapi') {
    expect(imported.dueComplete).toBe(true);
    expect(imported.dueAt).toBeFalsy();
  }
  if (service === 'notionapi') {
    expect(imported.description).toBe('Second body');
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem('wekan.notionImportProgress'))).toBeNull();
    const first = db.findOne('cards', { boardId: board.boardId, title: 'First Notion page' });
    expect(first).toMatchObject({ description: 'First body', listId: target.listId, swimlaneId: target.swimlaneId });
  }
  if (service === 'jira') {
    expect(imported.description).toBe('<span style="background-color:#fedec8">Highlighted</span>');
    const labels = db.findOne('boards', { _id: board.boardId }).labels;
    expect(labels.filter(label => imported.labelIds.includes(label._id)).map(label => label.name))
      .toEqual(expect.arrayContaining(['Backend', 'component:Backend']));
  }
  const parentTitle = { jira: '[API-1] API parent', googletasks: 'Plant tulips', todoistapi: 'Buy milk', onenote: 'Notebook page' }[service];
  if (parentTitle) {
    const parent = db.findOne('cards', { boardId: board.boardId, title: parentTitle });
    expect(imported.parentId).toBe(parent._id);
  }
  if (service === 'mstodo') {
    expect(new Date(imported.reminderAt).toISOString()).toBe('2026-10-04T08:30:00.000Z');
    expect(imported.recurrenceInterval).toBe('daily');
    expect(Date.now() - new Date(imported.lastRecurrenceAt).getTime()).toBeLessThan(60000);
  }
  if (service === 'onenote') expect(imported.description).toBe('This is the subpage');
  if (service === 'teams') {
    await expect.poll(() => db.findOne('card_comments', { cardId: imported._id })?.text).toContain('Ready to review');
  }
  const request = [service, credentials, 'my-project', expect.any(Array)];
  if (['redmineapi', 'planka'].includes(service)) {
    request.push(null, expect.stringMatching(/^[a-zA-Z0-9_-]{16,64}$/));
  }
  expect(await page.evaluate(() => window.scopedApiRequests)).toEqual(service === 'notionapi'
    ? [[...request, '00aa1234-1234-1234-1234-123456789ab2']]
    : [request]);
});

for (const scope of ['card', 'list']) test(`OpenProject API export sends only the selected WeKan ${scope} to the chosen project`, async ({ boardPage: page, board }) => {
  const calls = [];
  const isMilestone = scope === 'card';
  const dateRange = { startDate: '2026-12-03', dueDate: '2026-12-09' };
  const typeName = isMilestone ? 'Gate' : 'Bug';
  const boardDoc = db.findOne('boards', { _id: board.boardId });
  const assignee = db.findOne('users', { _id: boardDoc.members[0].userId });
  const assigneeName = assignee.profile?.fullname || assignee.username;
  const versions = [{ href: '/api/v3/versions/4' }, { href: '/api/v3/versions/7' }];
  const sourceTimes = { createdAt: '2026-12-01T04:05:06.789Z', updatedAt: '2026-12-02T03:04:05Z' };
  const reviewUrl = 'https://example.test/review?a=1&b=2#notes';
  const remoteChoice = { href: '/api/v3/custom_options/29' };
  const closedStatus = { href: '/api/v3/statuses/6' };
  const commentPath = '/api/v3/work_packages/21/activities?notify=false';
  const note = '**Ready** for review';
  const worklog = { spentOn: '2026-12-07', hours: 'PT1.25H', _links: {
    entity: { href: '/api/v3/work_packages/21' }, activity: { href: '/api/v3/time_entries/activities/7' },
  } };
  const watcherPath = '/api/v3/work_packages/21/watchers';
  const availableWatchersPath = '/api/v3/work_packages/21/available_watchers';
  const allowedPrincipals = '/api/v3/principals?filters=%5B%5D&pageSize=-1';
  const remoteWatcher = {
    _type: 'User', login: assignee.username, _links: { self: { href: '/api/v3/users/11' } },
  };
  const server = http.createServer((request, response) => {
    if (request.method === 'GET' && request.url === allowedPrincipals) {
      calls.push({ method: 'GET', path: request.url });
      response.writeHead(200, { 'Content-Type': 'application/hal+json' }).end(JSON.stringify({
        _type: 'Collection', total: 1, _embedded: { elements: [
          { _type: 'User', _links: { self: { href: '/api/v3/users/32', title: 'Review Lead' } } },
        ] },
      }));
      return;
    }
    if (request.method === 'GET' && request.url === availableWatchersPath) {
      calls.push({ method: 'GET', path: request.url });
      response.writeHead(200, { 'Content-Type': 'application/hal+json' }).end(JSON.stringify({
        _type: 'Collection', total: 1, count: 1, _embedded: { elements: [remoteWatcher] },
      }));
      return;
    }
    if (request.method === 'GET' && request.url === '/api/v3/work_packages/21') {
      calls.push({ method: 'GET', path: request.url });
      response.writeHead(200, { 'Content-Type': 'application/hal+json' }).end(JSON.stringify({
        _type: 'WorkPackage', id: 21, lockVersion: 4, scheduleManually: true,
      }));
      return;
    }
    if (request.method === 'GET' && request.url.startsWith('/api/v3/workspaces/7/labels?')) {
      calls.push({ method: 'GET', path: request.url });
      response.writeHead(200, { 'Content-Type': 'application/hal+json' }).end(JSON.stringify({
        _type: 'Collection', offset: 1, total: 1, _embedded: { elements: [
          { _type: 'Label', id: 8, name: 'Urgent', _links: { self: { href: '/api/v3/labels/8' } } },
        ] },
      }));
      return;
    }
    if (request.method === 'GET' && request.url.startsWith('/api/v3/workspaces/7/available_assignees?')) {
      calls.push({ method: 'GET', path: request.url });
      response.writeHead(200, { 'Content-Type': 'application/hal+json' }).end(JSON.stringify({
        _type: 'Collection', offset: 1, total: 2, _embedded: { elements: [
          { _type: 'User', name: assigneeName, _links: { self: { href: '/api/v3/users/11' } } },
          { _type: 'User', name: 'Project Lead', _links: { self: { href: '/api/v3/users/15' } } },
        ] },
      }));
      return;
    }
    if (request.method === 'GET' && request.url === '/api/v3/projects/7/budgets') {
      calls.push({ method: 'GET', path: request.url });
      response.writeHead(200, { 'Content-Type': 'application/hal+json' }).end(JSON.stringify({
        _type: 'Collection', total: 1, count: 1, _embedded: { elements: [
          { _type: 'Budget', id: 12, subject: 'Operations', _links: { self: { href: '/api/v3/budgets/12' } } },
        ] },
      }));
      return;
    }
    if (request.method === 'GET' && request.url === '/api/v3/statuses') {
      calls.push({ method: 'GET', path: request.url });
      response.writeHead(200, { 'Content-Type': 'application/hal+json' }).end(JSON.stringify({
        _type: 'Collection', total: 1, count: 1, _embedded: { elements: [
          { _type: 'Status', id: 6, isClosed: true, _links: { self: closedStatus } },
        ] },
      }));
      return;
    }
    if (request.method === 'GET') {
      calls.push({ method: 'GET', path: new URL(request.url, 'http://localhost').pathname });
      response.writeHead(200, { 'Content-Type': 'application/hal+json' }).end(JSON.stringify({
        total: 2, _embedded: { elements: [{ id: 6, name: 'Other project' }, { id: 7, name: 'Target project' }] },
      }));
      return;
    }
    let body = '';
    request.setEncoding('utf8');
    request.on('data', chunk => { body += chunk; });
    request.on('end', () => {
      calls.push({ path: request.url, method: request.method, body: JSON.parse(body) });
      if (request.url === '/api/v3/time_entries/form') {
        response.writeHead(200, { 'Content-Type': 'application/hal+json' }).end(JSON.stringify({
          _type: 'Form', _embedded: { validationErrors: {}, payload: JSON.parse(body) },
        }));
        return;
      }
      if (request.url === '/api/v3/time_entries') {
        response.writeHead(201, { 'Content-Type': 'application/hal+json' }).end(JSON.stringify({
          _type: 'TimeEntry', id: 31, ...JSON.parse(body),
        }));
        return;
      }
      if (request.url === commentPath) {
        response.writeHead(201, { 'Content-Type': 'application/hal+json' }).end(JSON.stringify({
          id: 33, comment: JSON.parse(body).comment, _links: { workPackage: { href: '/api/v3/work_packages/21' } },
        }));
        return;
      }
      if (request.url === watcherPath) {
        response.writeHead(201, { 'Content-Type': 'application/hal+json' }).end(JSON.stringify(remoteWatcher));
        return;
      }
      if (request.url === '/api/v3/work_packages/21/form' || request.method === 'PATCH') {
        const result = request.method === 'PATCH'
          ? { _type: 'WorkPackage', id: 21, scheduleManually: false }
          : { _type: 'Form', _embedded: { schema: { scheduleManually: { writable: true } }, validationErrors: {} } };
        response.writeHead(200, { 'Content-Type': 'application/hal+json' }).end(JSON.stringify(result));
        return;
      }
      if (request.url.endsWith('/form') && JSON.parse(body)._links?.targetVersions?.length > 1) {
        response.writeHead(200, { 'Content-Type': 'application/hal+json' }).end(JSON.stringify({
          _type: 'Form', _embedded: { validationErrors: {}, payload: JSON.parse(body) },
        }));
        return;
      }
      if (request.url.endsWith('/form') && JSON.parse(body).createdAt) {
        response.writeHead(200, { 'Content-Type': 'application/hal+json' }).end(JSON.stringify({
          _type: 'Form', _embedded: { payload: JSON.parse(body), validationErrors: {} },
        }));
        return;
      }
      if (request.url.endsWith('/form')) {
        response.writeHead(200, { 'Content-Type': 'application/hal+json' }).end(JSON.stringify({
          _type: 'Form', _embedded: { payload: JSON.parse(body), validationErrors: {}, schema: {
            status: { writable: true, _links: { allowedValues: [closedStatus] } },
            budget: { writable: true, _links: { allowedValues: { href: '/api/v3/projects/7/budgets' } } },
            assignee: { writable: true, _links: { allowedValues: { href: '/api/v3/workspaces/7/available_assignees' } } },
            responsible: { writable: true, _links: { allowedValues: { href: '/api/v3/workspaces/7/available_assignees' } } },
            customField51: { name: 'External review choice', type: 'Version', writable: true, location: '_links' },
            customField52: { name: 'External review score', type: 'String', writable: true },
            customField53: { name: 'Reviewer', type: '[]User', writable: true, location: '_links' },
            customField47: { name: 'External review choice', type: 'CustomOption', writable: true, location: '_links',
              _links: { allowedValues: [{ ...remoteChoice, title: 'Reviewed' }] } },
            customField49: { name: 'External review flags', type: '[]CustomOption', writable: true, required: false },
            customField50: { name: 'Backup reviewers', type: '[]User', writable: true, required: false },
            author: { type: 'User', writable: false, location: '_links' },
            createdAt: { type: 'DateTime', writable: true }, updatedAt: { type: 'DateTime', writable: true },
            customField48: { name: 'External review URL', type: 'Link', writable: true },
            customField46: { name: 'External review score', type: 'Float', writable: true },
            customField45: { name: 'Reviewer', type: 'User', writable: true, location: '_links',
              _links: { allowedValues: { href: allowedPrincipals } } },
            labels: { writable: true, _links: { allowedValues: { href: '/api/v3/workspaces/7/labels' } } },
            categories: { writable: true, _links: { allowedValues: [
              { title: 'Incident', href: '/api/v3/categories/4' }, { title: 'Review', href: '/api/v3/categories/5' },
            ] } },
            projectPhase: { writable: true, _links: { allowedValues: [{ title: 'Delivery', href: '/api/v3/project_phases/9' }] } },
            targetVersions: { writable: true, _links: { allowedValues: versions.map((link, index) =>
              ({ ...link, title: scope === 'card' ? 'Same version' : (index ? 'Later' : 'Next') })) } },
            type: { writable: true, _links: { allowedValues: [{ title: typeName, href: '/api/v3/types/3' }] } },
            priority: { writable: JSON.parse(body)._links?.type?.href === '/api/v3/types/3', _links: { allowedValues: [{ title: 'High', href: '/api/v3/priorities/4' }] } },
            ...(isMilestone && JSON.parse(body)._links?.type ? { date: { type: 'Date', writable: true } } : {}),
            estimatedTime: { writable: true }, storyPoints: { writable: true, required: false }, ignoreNonWorkingDays: { writable: true }, percentageDone: { writable: scope === 'card' } } },
        }));
        return;
      }
      const relationBody = request.url.endsWith('/relations') ? JSON.parse(body) : undefined;
      const result = relationBody ? { _type: 'Relation', id: 101, ...relationBody,
        _links: { ...relationBody._links, from: { href: request.url.slice(0, -'/relations'.length) } } } : {
        _type: 'WorkPackage', ...sourceTimes, ...JSON.parse(body), id: 20 + calls.filter(call => call.method === 'POST' && call.path === '/api/v3/projects/7/work_packages').length, _links: {
          ...JSON.parse(body)._links,
          project: { href: '/api/v3/projects/7' }, author: JSON.parse(body)._links?.author, status: JSON.parse(body)._links?.status, customField47: JSON.parse(body)._links?.customField47,
          budget: JSON.parse(body)._links?.budget, categories: JSON.parse(body)._links?.categories, projectPhase: JSON.parse(body)._links?.projectPhase,
          customField45: JSON.parse(body)._links?.customField45,
          customField49: JSON.parse(body)._links?.customField49,
          customField50: JSON.parse(body)._links?.customField50,
          addWatcher: { href: watcherPath }, availableWatchers: { href: availableWatchersPath },
        },
      };
      response.writeHead(201, { 'Content-Type': 'application/hal+json' }).end(JSON.stringify(result));
    });
  });
  const url = await listenReachable(server);
  try {
    const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
    const otherCard = db.findOne('cards', { boardId: board.boardId, title: 'Beta Card' });
    db.insertMany('card_comments', [
      { _id: db.uid('comment'), boardId: board.boardId, cardId: card._id, userId: assignee._id, createdAt: new Date(), text: note },
      { _id: db.uid('comment'), boardId: board.boardId, cardId: otherCard._id, userId: assignee._id, createdAt: new Date(), text: 'Outside card scope' },
    ]);
    db.updateOne('boards', { _id: board.boardId }, { $set: { labels: [
      { _id: 'work-package-label', name: 'OpenProject label: Urgent', color: 'red' },
      { _id: 'version-label', name: 'version:Next', color: 'green' },
      { _id: 'later-version-label', name: 'version:Later', color: 'green' },
      { _id: 'category-label', name: 'OpenProject category: Incident', color: 'blue' },
      { _id: 'phase-label', name: 'OpenProject phase: Delivery', color: 'yellow' },
    ] } });
    const choice = db.uid('review-choice');
    db.insertOne('customFields', { _id: choice, boardIds: [board.boardId], name: 'External review choice (customField47)', type: 'dropdown',
      settings: { dropdownItems: [{ _id: '1', name: 'Reviewed', openProjectHref: '/api/v3/custom_options/103' }] } });
    const reviewLink = db.uid('review-link');
    db.insertOne('customFields', { _id: reviewLink, boardIds: [board.boardId], name: 'External review URL', type: 'text',
      settings: { openProjectLink: true } });
    const created = db.uid('source-created');
    const updated = db.uid('source-updated');
    db.insertOne('customFields', { _id: created, boardIds: [board.boardId], name: 'OpenProject source creation time', type: 'text' });
    db.insertOne('customFields', { _id: updated, boardIds: [board.boardId], name: 'OpenProject last updated', type: 'text' });
    const score = db.uid('review-score');
    db.insertOne('customFields', { _id: score, boardIds: [board.boardId], name: 'External review score (customField46)', type: 'number' });
    const estimated = db.uid('estimate');
    const progress = db.uid('progress');
    const points = db.uid('points');
    db.insertOne('customFields', { _id: points, boardIds: [board.boardId], name: 'Story points', type: 'number' });
    const author = db.uid('source-author');
    db.insertOne('customFields', { _id: author, boardIds: [board.boardId], name: 'OpenProject author name', type: 'text' });
    const responsible = db.uid('responsible');
    db.insertOne('customFields', { _id: responsible, boardIds: [board.boardId], name: 'OpenProject responsible', type: 'text' });
    const reviewer = db.uid('reviewer');
    db.insertOne('customFields', { _id: reviewer, boardIds: [board.boardId], name: 'Reviewer (customField45)', type: 'dropdown',
      settings: { dropdownItems: [{ _id: '1', name: 'Review Lead', openProjectHref: '/api/v3/users/15' }] } });
    const backupReviewers = db.uid('backup-reviewers');
    db.insertOne('customFields', { _id: backupReviewers, boardIds: [board.boardId], name: 'Backup reviewers', type: 'dropdownMultiSelect',
      settings: { openProjectEmptyChoiceResource: 'principals', dropdownItems: [] } });
    const budget = db.uid('budget');
    const flags = db.uid('review-flags');
    db.insertOne('customFields', { _id: flags, boardIds: [board.boardId], name: 'External review flags', type: 'dropdownMultiSelect',
      settings: { dropdownItems: [{ _id: '1', name: 'Review', openProjectHref: '/api/v3/custom_options/29' }] } });
    db.insertOne('customFields', { _id: budget, boardIds: [board.boardId], name: 'OpenProject budget name', type: 'text' });
    const category = db.uid('category');
    db.insertOne('customFields', { _id: category, boardIds: [board.boardId], name: 'OpenProject work package category', type: 'text' });
    const priority = db.uid('priority');
    const type = db.uid('type');
    const milestone = db.uid('milestone');
    db.insertOne('customFields', { _id: milestone, boardIds: [board.boardId], name: 'OpenProject milestone', type: 'checkbox' });
    db.insertOne('customFields', { _id: type, boardIds: [board.boardId], name: 'OpenProject work package type', type: 'text' });
    db.insertOne('customFields', { _id: priority, boardIds: [board.boardId], name: 'OpenProject work package priority', type: 'text' });
    const nonWorkingDays = db.uid('nonWorkingDays');
    const manualScheduling = db.uid('manualScheduling');
    db.insertOne('customFields', { _id: manualScheduling, boardIds: [board.boardId], name: 'OpenProject manual scheduling', type: 'checkbox' });
    db.insertOne('customFields', { _id: nonWorkingDays, boardIds: [board.boardId], name: 'OpenProject allow non-working days', type: 'checkbox' });
    db.insertOne('customFields', { _id: estimated, boardIds: [board.boardId], name: 'Estimated time (hours)', type: 'number' });
    db.insertOne('customFields', { _id: progress, boardIds: [board.boardId], name: 'Progress (%)', type: 'number' });
    const nextRelease = db.uid('next-release');
    const laterRelease = db.uid('later-release');
    const missingRelease = db.uid('missing-release');
    if (scope === 'card') {
      db.insertOne('scrumReleases', { _id: missingRelease, boardId: board.boardId,
        name: 'Unavailable destination version', state: 'planned' });
      for (const [index, releaseId] of [nextRelease, laterRelease].entries()) {
        db.insertOne('scrumReleases', { _id: releaseId, boardId: board.boardId, name: 'Same version', state: 'planned',
          provenance: { system: 'openproject', projectId: url, recordId: versions[index].href.split('/').pop() } });
      }
    }
    db.updateOne('cards', { _id: card._id }, { $set: {
      assignees: [assignee._id],
      ...(scope === 'card' ? { scrum: { releaseId: nextRelease, releaseIds: [nextRelease, laterRelease, missingRelease] } } : {}),
      dueComplete: scope === 'card',
      watchers: [assignee._id, db.uid('missing-watcher')],
      labelIds: ['work-package-label', 'category-label', 'phase-label', ...(scope === 'list' ? ['version-label'] : [])], customFields: [{ _id: responsible, value: 'Project Lead' }, { _id: type, value: typeName }, { _id: milestone, value: isMilestone }, { _id: priority, value: 'High' }, { _id: estimated, value: 1.5 }, ...(scope === 'list' ? [{ _id: points, value: 0 }] : []), { _id: progress, value: 40 }, { _id: nonWorkingDays, value: false },
        ...(scope === 'card' ? [{ _id: score, value: 1.25 }, { _id: choice, value: '1' }, { _id: reviewLink, value: reviewUrl },
          { _id: created, value: sourceTimes.createdAt }, { _id: updated, value: sourceTimes.updatedAt },
          { _id: author, value: assigneeName }, { _id: budget, value: 'Operations' }, { _id: category, value: 'Review' }, { _id: flags, value: [] }] : []), { _id: reviewer, value: '1' }, { _id: backupReviewers, value: [] }, ...(scope === 'list' ? [{ _id: manualScheduling, value: false }] : [])], description: 'Details to omit', startAt: isMilestone ? null : new Date('2026-12-03T13:00:00Z'), dueAt: new Date('2026-12-09T15:00:00Z'),
      ...(scope === 'list' ? { syncSourceType: 'openproject', syncLastSource: {
        budget: null, budgetMapping: JSON.stringify([budget, 'budget', 'text']),
        category: null, categoryMapping: JSON.stringify([category, 'category', 'text']),
      } } : { syncSourceType: 'openproject', syncLastSource: {
        estimate: null, estimateMapping: JSON.stringify([points, 'openproject:storyPoints', 'points']),
      } }),
    } });
    if (scope === 'list') {
      db.insertOne('timeEntries', { _id: db.uid('openproject-export-time'), boardId: board.boardId,
        cardId: card._id, date: worklog.spentOn, hours: 1.25, source: 'manual' });
      db.updateOne('cards', { _id: card._id }, { $set: { spentTime: 1.25 } });
      const sourceField = db.uid('op-source');
      const relationsField = db.uid('op-relations');
      const from = '/api/v3/work_packages/16', to = '/api/v3/work_packages/22';
      db.insertMany('customFields', [
        { _id: sourceField, boardIds: [board.boardId], name: 'OpenProject source work package', type: 'text' },
        { _id: relationsField, boardIds: [board.boardId], name: 'OpenProject source relation records', type: 'text' },
      ]);
      db.updateOne('cards', { _id: card._id }, { $push: { customFields: { $each: [
        { _id: sourceField, value: from },
        { _id: relationsField, value: JSON.stringify([{ id: 33, type: 'precedes', description: 'Queue after review', lag: 2,
          _links: { from: { href: from }, to: { href: to } } }]) },
      ] } } });
      db.updateOne('cards', { boardId: board.boardId, title: 'Beta Card' }, {
        $set: { listId: card.listId, swimlaneId: card.swimlaneId, parentId: 'outside-selection', parentIds: ['outside-selection', card._id], sort: -1,
          cardDependencies: [{ cardId: card._id, type: 'related-to' }], customFields: [{ _id: sourceField, value: to }] },
      });
    }
    const source = scope === 'list' ? db.findOne('lists', { _id: card.listId }) : card;
    await page.evaluate(({ scope, source }) => {
      Popup.open(scope === 'list' ? 'exportList' : 'exportCard', { dataContext: source })({
        currentTarget: document.body, target: document.body, preventDefault() {}, stopPropagation() {},
      });
    }, { scope, source });
    const description = page.locator('.js-export-field-toggle[data-field="description"]');
    if (await description.getAttribute('aria-checked') === 'true') await description.click();
    const workFields = page.locator('.js-export-field-toggle[data-field="custom-fields"]');
    if (await workFields.getAttribute('aria-checked') !== 'true') await workFields.click();
    const labels = page.locator('.js-export-field-toggle[data-field="labels"]');
    if (await labels.getAttribute('aria-checked') !== 'true') await labels.click();
    const comments = page.locator('.js-export-field-toggle[data-field="comments"]');
    if ((await comments.getAttribute('aria-checked') === 'true') !== (scope === 'card')) await comments.click();
    const people = page.locator('.js-export-field-toggle[data-field="people"]');
    if ((await people.getAttribute('aria-checked') === 'true') !== (scope === 'card')) await people.click();
    if (scope === 'card') {
      const scrum = page.locator('.js-export-field-toggle[data-field="scrum"]');
      if (await scrum.getAttribute('aria-checked') !== 'true') await scrum.click();
    }
    await page.getByText('OpenProject API', { exact: true }).click();
    const form = page.locator('details').filter({ has: page.getByText('OpenProject API', { exact: true }) }).locator('form');
    await form.locator('[name="url"]').fill(url);
    await form.locator('[name="token"]').fill('test-token');
    await form.locator('[value="list"]').click();
    await form.locator('[name="project"]').selectOption({ label: 'Target project' });
    await expect.poll(() => calls).toEqual([{ method: 'GET', path: '/api/v3/projects' }]);
    if (scope === 'list') await form.locator('[name="timeEntryActivity"]').fill('7');
    await form.locator('[value="export"]').click();
    await expect(form.locator('[name="token"]')).toHaveValue('');
    await expect(form.getByText(scope === 'list' ? 'Completed 2' : 'Completed 1', { exact: true })).toBeVisible();
    if (scope === 'card') await expect(form.getByText('Watching — Skipped 1', { exact: true })).toBeVisible();
    if (scope === 'list') {
      await expect(form.getByText('Dependencies: Completed 1', { exact: true })).toBeVisible();
      // Progress is read-only and the automatic-scheduling response does not confirm either date.
      await expect(form.getByText('Custom Fields — Skipped 3')).toBeVisible();
      await expect(form.getByText(/Subtasks.*Skipped 1/i)).toBeVisible();
    }
    await expect(form.locator('li')).toHaveText(scope === 'list' ? ['21', '22'] : ['21']);
    expect(calls).toEqual([
      { method: 'GET', path: '/api/v3/projects' },
      { path: '/api/v3/projects/7/work_packages/form', method: 'POST', body: {
        subject: 'Alpha Card', ...(isMilestone ? {} : dateRange) } },
      { path: '/api/v3/projects/7/work_packages/form', method: 'POST', body: {
        subject: 'Alpha Card', ...(isMilestone ? {} : dateRange), _links: { type: { href: '/api/v3/types/3' } } } },
      ...(scope === 'card' ? [{ path: '/api/v3/statuses', method: 'GET' }] : []),
      { path: '/api/v3/workspaces/7/labels?offset=1&pageSize=100', method: 'GET' },
      ...(scope === 'card' ? [
        { path: '/api/v3/projects/7/budgets', method: 'GET' },
        { path: '/api/v3/workspaces/7/available_assignees?offset=1&pageSize=100', method: 'GET' },
      ] : []),
      ...(scope === 'card' ? [{ path: allowedPrincipals, method: 'GET' }] : []),
      ...[...(scope === 'card' ? ['/form', '/form', '/form', '/form'] : ['/form']), ''].flatMap((suffix, index) => [{
        path: '/api/v3/projects/7/work_packages' + suffix, method: 'POST', body: {
          subject: 'Alpha Card', ...(isMilestone ? { date: '2026-12-09' } : dateRange),
          estimatedTime: 'PT5400S', storyPoints: scope === 'card' ? null : 0, ignoreNonWorkingDays: false,
          _links: { type: { href: '/api/v3/types/3' }, targetVersions: scope === 'card' ? versions : versions.slice(0, 1),
            categories: scope === 'card' ? [{ href: '/api/v3/categories/5' }] : [], labels: [{ href: '/api/v3/labels/8' }],
            ...(scope === 'card' ? { status: closedStatus, customField47: remoteChoice, author: { href: '/api/v3/users/11' }, assignee: { href: '/api/v3/users/11' }, responsible: { href: '/api/v3/users/15' },
              customField45: { href: '/api/v3/users/32' }, customField49: [], customField50: [] } : {}),
            projectPhase: { href: '/api/v3/project_phases/9' }, budget: { href: scope === 'card' ? '/api/v3/budgets/12' : null }, priority: { href: '/api/v3/priorities/4' } },
          ...(scope === 'card' ? { ...sourceTimes, percentageDone: 40, customField46: 1.25, customField48: reviewUrl } : {}),
        },
      }, ...(scope === 'card' && index === 0 ? [{ path: allowedPrincipals, method: 'GET' }] : [])]),
      ...(scope === 'card' ? [
        { method: 'POST', path: commentPath, body: { comment: { raw: note } } },
        { method: 'GET', path: availableWatchersPath },
        { method: 'POST', path: watcherPath, body: { user: { href: '/api/v3/users/11' } } },
      ] : []),
      ...(scope === 'list' ? [
        { path: '/api/v3/time_entries/form', method: 'POST', body: worklog },
        { path: '/api/v3/time_entries', method: 'POST', body: worklog },
        { path: '/api/v3/projects/7/work_packages', method: 'POST',
        body: { subject: 'Beta Card', _links: { parent: { href: '/api/v3/work_packages/21' } } } },
      { path: '/api/v3/work_packages/21/relations', method: 'POST',
        body: { type: 'precedes', description: 'Queue after review', lag: 2, _links: { to: { href: '/api/v3/work_packages/22' } } } },
      { path: '/api/v3/work_packages/21', method: 'GET' },
      { path: '/api/v3/work_packages/21/form', method: 'POST', body: { lockVersion: 4, scheduleManually: false } },
      { path: '/api/v3/work_packages/21', method: 'PATCH', body: { lockVersion: 4, scheduleManually: false } }] : []),
    ]);
    if (scope === 'card') {
      const count = calls.length;
      const result = await page.evaluate(({ boardId, cardId, url }) =>
        Meteor.callAsync('apiExportOpenProject', boardId, { cardId }, { url, token: 'test-token' }, '7', ['dates']),
      { boardId: board.boardId, cardId: card._id, url });
      expect(result.created).toHaveLength(1);
      expect(result.skippedWorkFields, JSON.stringify(calls.slice(count))).toBeUndefined();
      const endpoint = '/api/v3/projects/7/work_packages';
      const datedCard = { subject: 'Alpha Card', dueDate: dateRange.dueDate };
      const expected = { ...datedCard, ...sourceTimes, _links: { status: closedStatus } };
      expect(calls.slice(count)).toEqual([
        { method: 'POST', path: `${endpoint}/form`, body: datedCard },
        { method: 'GET', path: '/api/v3/statuses' },
        { method: 'POST', path: `${endpoint}/form`, body: expected },
        { method: 'POST', path: `${endpoint}/form`, body: expected },
        { method: 'POST', path: endpoint, body: expected },
      ]);
    }
  } finally {
    db.deleteMany('timeEntries', { boardId: board.boardId });
    db.deleteMany('scrumReleases', { boardId: board.boardId });
    await new Promise(resolve => server.close(resolve));
  }
});

test('Whole-board Jira API export can explicitly assign a project category', async ({ boardPage: page, board }) => {
  const writes = [];
  let categoryId = '20';
  let issue = 0;
  const server = http.createServer((request, response) => {
    const path = new URL(request.url, 'http://localhost').pathname;
    const json = (status, data) => response.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(data));
    if (request.method === 'GET') {
      if (path === '/rest/api/2/project') return json(200, [{ key: 'PROJ', name: 'Target project' }]);
      if (path.endsWith('/issuetypes')) return json(200, { startAt: 0, total: 1, values: [{ id: '10000', name: 'Bug', subtask: false }] });
      if (path.endsWith('/issuetypes/10000')) return json(200, { startAt: 0, total: 0, values: [] });
      if (path.endsWith('/projectCategory')) return json(200, [{ name: 'Research', id: '51' }]);
      if (path.endsWith('/project/PROJ')) return json(200, { key: 'PROJ', projectCategory: { id: categoryId } });
    }
    if (request.method === 'POST' && path.endsWith('/issue')) {
      request.resume();
      return json(201, { key: `PROJ-${++issue}`, id: String(issue) });
    }
    if (request.method === 'PUT' && path.endsWith('/project/PROJ')) {
      let body = '';
      request.on('data', chunk => { body += chunk; });
      request.on('end', () => {
        writes.push(JSON.parse(body));
        categoryId = String(writes.at(-1).categoryId);
        json(200, { key: 'PROJ', projectCategory: { id: categoryId } });
      });
      return;
    }
    request.resume();
    json(404, {});
  });
  const url = await listenReachable(server);
  try {
    db.updateOne('boards', { _id: board.boardId }, { $set: { jiraProjectCategory: { id: '20', name: 'Research' } } });
    await page.reload();
    await expect(page.locator('.minicard-title').first()).toBeVisible();
    await page.evaluate(() => Popup.open('exportBoard')({
      currentTarget: document.body, target: document.body, preventDefault() {}, stopPropagation() {},
    }));
    const heading = page.getByText('Jira API', { exact: true });
    await heading.click();
    const form = page.locator('details').filter({ has: heading }).locator('form');
    await form.locator('[name="url"]').fill(url);
    await form.locator('[name="token"]').fill('fixture');
    await form.locator('[value="list"]').click();
    await form.locator('[name="project"]').selectOption('PROJ');
    await expect(form.locator('[name="issueType"]')).toHaveValue('10000');
    const category = form.locator('[name="updateProjectCategory"]');
    await expect(category).toBeVisible();
    await expect(category).not.toBeChecked();
    await category.check();
    await form.locator('[value="export"]').click();
    await expect(form.getByText('Category — Completed')).toBeVisible();
    expect(writes).toEqual([{ categoryId: 51 }]);
    const card = db.findOne('cards', { boardId: board.boardId });
    const scoped = await page.evaluate(({ target, url }) => Meteor.callAsync('apiExportJira', target.boardId,
      { cardId: target._id }, { url, token: 'fixture' }, 'PROJ', '10000', ['title'], '', false, true)
      .then(() => null, error => error.error), { target: card, url });
    expect(scoped).toBe('error-notAuthorized');
    expect(writes).toHaveLength(1);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

for (const exportMode of ['included', 'hidden in Jira', 'deselected', 'relationships']) test(`Jira API export creates issues for the selected scope with export mode ${exportMode}`, async ({ boardPage: page, board }) => {
  const listExport = exportMode === 'relationships';
  const includeDates = !listExport && exportMode !== 'deselected';
  const dueDateAvailable = exportMode === 'included';
  const includeDescription = exportMode === 'included';
  const calls = [];
  const webLink = { object: { title: 'Build result', url: 'https://ci.invalid/build/9', summary: 'Receipt' },
    relationship: 'builds' };
  let status = { id: '1', name: 'Open' };
  let resolution;
  const versions = [{ id: '4', name: 'Next' }, { id: '40', name: 'Next' }];
  const server = http.createServer((request, response) => {
    const url = new URL(request.url, 'http://localhost');
    const json = (status, data) => response.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(data));
    if (request.method === 'GET') {
      calls.push({ path: request.url, method: 'GET', auth: request.headers.authorization });
      if (url.pathname === '/rest/api/2/project') {
        return json(200, [{ key: 'FIRST', name: 'First project' }, { key: 'PROJ', name: 'Target project' }]);
      }
      if (url.pathname === '/rest/api/2/issue/PROJ-9/remotelink/36') return json(200, { id: 36, ...webLink });
      if (url.pathname === '/rest/api/2/project/PROJ/versions') return json(200, versions);
      if (url.pathname === '/rest/api/2/project/PROJ') return json(200, { key: 'PROJ', id: '7', projectTypeKey: 'software' });
      if (url.pathname === '/rest/api/2/issue/101' && ['status,project', 'status,project,resolution'].includes(url.searchParams.get('fields'))) {
        return json(200, { id: '101', key: 'PROJ-9', fields: { project: { key: 'PROJ' }, status, resolution } });
      }
      if (url.pathname === '/rest/api/2/issue/101/transitions') {
        return json(200, { transitions: [{ id: '21', to: { id: '2', name: 'Review' }, fields: {
          resolution: { required: true, operations: ['set'], allowedValues: [{ id: '18', name: 'Fixed' }] },
        } }] });
      }
      if (url.pathname === '/rest/api/2/issue/PROJ-9' && url.searchParams.has('fields')) {
        return json(200, { id: '101', key: 'PROJ-9', fields: {
          project: { key: 'PROJ' }, customfield_10700: 'PO-42', customfield_10800: [{ id: '90' }],
          customfield_10900: '+Ready+\n\nSecond line', priority: { id: '2' },
          timetracking: { originalEstimate: '90m' }, duedate: '2026-12-09',
          assignee: { name: 'jira-assignee' }, reporter: { name: 'jira-reporter' },
          description: '{panel:title=Review}\n{color:red}Review *Warning* [now|https://example.test/guide] with {{--help}}{color}. +Underline+ H~2~O x^2^ ??Handbook??\n{panel}',
          customfield_10400: '2026-12-07', customfield_10600: 0,
          fixVersions: [{ id: '4' }, { id: '41' }], components: [{ id: '6' }],
        } });
      }
      if (url.pathname === '/rest/api/2/issue/PROJ-10' && url.searchParams.get('fields') === 'project,parent') {
        return json(200, { id: '102', key: 'PROJ-10', fields: { project: { key: 'PROJ' }, parent: { key: 'PROJ-9' } } });
      }
      if (url.pathname === '/rest/api/2/version/41') return json(200, versions.find(version => version.id === '41'));
      if (url.pathname === '/rest/api/2/issue/createmeta/FIRST/issuetypes') {
        return json(200, { start: 0, total: 1, values: [{ id: '90', name: 'First project type', subtask: false }] });
      }
      if (url.pathname === '/rest/api/2/issue/createmeta/PROJ/issuetypes') {
        return json(200, { start: 0, last: true, values: [
          { id: '10000', name: 'Bug', subtask: false },
          { id: '10001', name: 'Subtask', subtask: true },
        ] });
      }
      if (url.pathname === '/rest/api/2/issue/createmeta/PROJ/issuetypes/10000') {
        return json(200, { start: 0, last: true, values: [
          { fieldId: dueDateAvailable ? 'duedate' : 'summary' },
          ...(includeDescription ? [
            { fieldId: 'description', operations: ['set'] },
            { fieldId: 'customfield_10700', name: 'Purchase reference', operations: ['set'],
              schema: { type: 'string', custom: 'com.atlassian.jira.plugin.system.customfieldtypes:textfield' } },
            { fieldId: 'customfield_10800', name: 'Targets', operations: ['set'], allowedValues: [{ id: '90', value: 'Desktop' }],
              schema: { type: 'array', items: 'option', custom: 'com.atlassian.jira.plugin.system.customfieldtypes:multiselect' } },
            { fieldId: 'customfield_10900', name: 'Acceptance notes', operations: ['set'],
              schema: { type: 'string', custom: 'com.atlassian.jira.plugin.system.customfieldtypes:textarea' } },
            { fieldId: 'assignee', operations: ['set'] },
            { fieldId: 'reporter', operations: ['set'], allowedValues: [{ name: 'jira-reporter', active: true }] },
          ] : []),
          ...(dueDateAvailable ? [{ fieldId: 'labels' }, { fieldId: 'priority', allowedValues: [{ id: '2', name: 'High' }] },
            { fieldId: 'fixVersions', allowedValues: versions },
            { fieldId: 'components', allowedValues: [{ id: '6', name: 'Backend' }] },
            { fieldId: 'customfield_10400', name: 'Start date', schema: { type: 'date' }, operations: ['set'] },
            { fieldId: 'timetracking', operations: ['set'] },
            { fieldId: 'customfield_10600', name: 'Story Points', operations: ['set'],
              schema: { type: 'number', custom: 'com.atlassian.jira.plugin.system.customfieldtypes:float' } }] : []),
        ] });
      }
      if (url.pathname === '/rest/api/2/user/assignable/search') {
        return json(200, [{ name: 'jira-assignee', active: true }]);
      }
      if (url.pathname === '/rest/api/2/issueLinkType') {
        return json(200, { issueLinkTypes: [{ id: '18', name: 'Blocks', inward: 'is blocked by', outward: 'blocks' }] });
      }
      return json(404, {});
    }
    let body = '';
    request.setEncoding('utf8');
    request.on('data', chunk => { body += chunk; });
    request.on('end', () => {
      calls.push({ path: request.url, method: request.method, auth: request.headers.authorization, body: JSON.parse(body) });
      if (url.pathname === '/rest/api/2/issue/PROJ-9/worklog') {
        return includeDescription ? json(201, { ...JSON.parse(body), id: '39', issueId: '101' }) : json(403, {});
      }
      if (url.pathname === '/rest/api/2/issue/PROJ-9/remotelink') return json(201, { id: 36 });
      if (url.pathname === '/rest/api/2/issue/PROJ-9/comment') return json(201, { id: '36' });
      if (url.pathname === '/rest/api/2/issue/101/transitions') {
        status = { id: '2', name: 'Review' };
        resolution = JSON.parse(body).fields?.resolution;
        response.writeHead(204).end();
        return;
      }
      if (url.pathname === '/rest/api/2/issueLink') {
        response.writeHead(201).end();
        return;
      }
      if (url.pathname === '/rest/api/2/version') {
        const version = { ...JSON.parse(body), id: '41' };
        versions.push(version);
        return json(201, version);
      }
      if (url.pathname === '/rest/api/2/version/41' && request.method === 'PUT') {
        const version = versions.find(version => version.id === '41');
        Object.assign(version, JSON.parse(body));
        return json(200, version);
      }
      const issue = calls.filter(call => call.path === '/rest/api/2/issue' && call.method === 'POST').length;
      json(201, { id: String(100 + issue), key: `PROJ-${8 + issue}` });
    });
  });
  const url = await listenReachable(server);
  try {
    const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
    db.insertOne('timeEntries', { _id: db.uid('jira-export-worklog'), boardId: board.boardId, cardId: card._id,
      date: '2026-12-07', hours: 1.25, note: 'Local note', source: 'manual' });
    db.updateOne('cards', { _id: card._id }, { $set: { spentTime: 1.25 } });
    db.insertOne('card_comments', { _id: db.uid('jira-export-note'), boardId: board.boardId, cardId: card._id,
      userId: card.userId, createdAt: new Date(), text: 'Ready to <u>review</u>' });
    db.updateOne('boards', { _id: board.boardId }, { $set: {
      labels: [{ _id: 'labelone', name: 'priority:High', color: 'green' }, { _id: 'release', name: 'version:Next', color: 'blue' }, { _id: 'component', name: 'component:Backend', color: 'red' }],
    } });
    const scrumRelease = db.uid('jira-scrum-release');
    const missingRelease = db.uid('jira-missing-release');
    if (includeDescription) db.insertOne('scrumReleases', {
      _id: missingRelease, boardId: board.boardId, name: 'Launch', state: 'released',
      releasedAt: new Date('2028-03-01T00:00:00Z'),
      provenance: { system: 'jira', jiraArchived: true },
    });
    if (includeDescription) db.insertOne('scrumReleases', {
      _id: scrumRelease, boardId: board.boardId, name: 'Next', state: 'planned',
      provenance: { system: 'jira', projectId: url, recordId: '4' },
    });
    const estimateId = db.uid('estimate');
    const pointsId = db.uid('story-points');
    if (includeDescription) db.insertOne('customFields', {
      _id: pointsId, boardIds: [board.boardId], name: 'Story points', type: 'number',
      settings: { jiraEstimateFieldId: 'customfield_19999', jiraEstimateUnit: 'points' },
    });
    const purchaseReference = db.uid('purchase-reference');
    db.insertOne('customFields', { _id: purchaseReference, boardIds: [board.boardId], name: 'Purchase reference', type: 'text' });
    const targets = db.uid('jira-targets');
    db.insertOne('customFields', { _id: targets, boardIds: [board.boardId], name: 'Targets', type: 'dropdownMultiSelect',
      settings: { dropdownItems: [{ _id: 'local-desktop', name: 'Desktop' }] } });
    const acceptanceNotes = db.uid('jira-acceptance-notes');
    db.insertOne('customFields', { _id: acceptanceNotes, boardIds: [board.boardId], name: 'Acceptance notes', type: 'text' });
    const resolutionId = db.uid('resolution');
    const sourceStatusId = db.uid('jira-source-status');
    db.insertOne('customFields', { _id: sourceStatusId, boardIds: [board.boardId], name: 'Jira source status', type: 'text' });
    const jiraAssignee = db.uid('jira-assignee');
    const jiraReporter = db.uid('jira-reporter');
    db.insertOne('customFields', { _id: jiraAssignee, boardIds: [board.boardId], name: 'Jira assignee', type: 'text' });
    db.insertOne('customFields', { _id: jiraReporter, boardIds: [board.boardId], name: 'Jira reporter', type: 'text' });
    db.insertOne('customFields', { _id: resolutionId, boardIds: [board.boardId], name: 'Jira resolution', type: 'text' });
    db.insertOne('customFields', { _id: estimateId, boardIds: [board.boardId], name: 'Estimate', type: 'number',
      settings: { jiraTimeField: 'original' } });
    db.updateOne('cards', { _id: card._id }, { $set: {
      jiraRemoteLinks: [{ ...webLink.object, relationship: webLink.relationship }],
      ...(includeDescription ? { scrum: { releaseId: scrumRelease, releaseIds: [scrumRelease, missingRelease] } } : {}),
      customFields: [{ _id: estimateId, value: 1.5 }, { _id: resolutionId, value: 'Fixed' },
        { _id: jiraAssignee, value: 'jira-assignee' }, { _id: jiraReporter, value: 'jira-reporter' },
        ...(includeDescription ? [{ _id: pointsId, value: 0 }, { _id: purchaseReference, value: 'PO-42' }] : []),
        ...(['included', 'deselected'].includes(exportMode) ? [{ _id: targets, value: ['local-desktop'] }, { _id: acceptanceNotes, value: '<u>Ready</u>\n\nSecond line' }] : []),
        ...(['included', 'deselected'].includes(exportMode) ? [{ _id: sourceStatusId, value: 'Review' }] : [])],
      description: '<!-- jira-panel:title%3DReview -->\n\n<span style="color:red">Review <span style="background-color:#fedec8">**Warning**</span> [now](https://example.test/guide) with `--help`</span>. <u class="discard">Underline</u> H<sub>2</sub>O x<sup>2</sup> <cite>Handbook</cite>\n\n<!-- /jira-panel -->\n\n**Links**\n\n- [Build result](https://ci.invalid/build/9)', startAt: new Date('2026-12-07T15:00:00Z'), dueAt: new Date('2026-12-09T15:00:00Z'), labelIds: ['labelone', 'release', 'component'],
    } });
    if (listExport) db.updateOne('cards', { boardId: board.boardId, title: 'Beta Card' }, {
      $set: { listId: card.listId, swimlaneId: card.swimlaneId, sort: (card.sort || 0) - 1, parentId: 'outside-selection', parentIds: ['outside-selection', card._id],
        cardDependencies: [{ cardId: card._id, type: 'is-blocked-by' }] },
    });
    const source = listExport ? db.findOne('lists', { _id: card.listId }) : card;
    await page.evaluate(({ source, listExport }) => {
      Popup.open(listExport ? 'exportList' : 'exportCard', { dataContext: source })({
        currentTarget: document.body, target: document.body, preventDefault() {}, stopPropagation() {},
      });
    }, { source, listExport });
    const description = page.locator('.js-export-field-toggle[data-field="description"]');
    if ((await description.getAttribute('aria-checked') === 'true') !== includeDescription) await description.click();
    const dates = page.locator('.js-export-field-toggle[data-field="dates"]');
    if ((await dates.getAttribute('aria-checked') === 'true') !== includeDates) await dates.click();
    const labels = page.locator('.js-export-field-toggle[data-field="labels"]');
    if ((await labels.getAttribute('aria-checked') === 'true') !== includeDates) await labels.click();
    const estimates = page.locator('.js-export-field-toggle[data-field="custom-fields"]');
    if ((await estimates.getAttribute('aria-checked') === 'true') !== includeDates) await estimates.click();
    const comments = page.locator('.js-export-field-toggle[data-field="comments"]');
    if ((await comments.getAttribute('aria-checked') === 'true') !== includeDescription) await comments.click();
    const people = page.locator('.js-export-field-toggle[data-field="people"]');
    if ((await people.getAttribute('aria-checked') === 'true') !== includeDates) await people.click();
    const summary = page.getByText('Jira API', { exact: true });
    await summary.click();
    const form = page.locator('details').filter({ has: summary }).locator('form');
    await form.locator('[name="url"]').fill(url);
    await form.locator('[name="token"]').fill('test-token');
    await form.locator('[value="list"]').click();
    const project = form.locator('[name="project"]');
    const types = form.locator('[name="issueType"] option');
    await project.selectOption({ label: 'First project' });
    await expect(types).toHaveText(['First project type']);
    await project.selectOption({ label: 'Target project' });
    await expect(types).toHaveText(['Bug']);
    if (listExport) {
      const subtasks = page.locator('.js-export-field-toggle[data-field="subtasks"]');
      if (await subtasks.getAttribute('aria-checked') !== 'true') await subtasks.click();
      await form.locator('[name="subtaskType"]').selectOption({ label: 'Subtask' });
    } else {
      await expect(form.locator('[name="subtaskType"]')).toHaveCount(0);
    }
    const createVersions = form.locator('[name="createVersions"]');
    await expect(createVersions).not.toBeChecked();
    if (includeDescription) await createVersions.check();
    await form.locator('[value="export"]').click();
    await expect(form.locator('[name="token"]')).toHaveValue('');
    await expect(form.getByText(listExport ? 'Completed 2' : 'Completed 1', { exact: true })).toBeVisible();
    await expect(form.locator('li')).toHaveText(listExport ? ['PROJ-9', 'PROJ-10'] : ['PROJ-9']);
    if (listExport) {
      await expect(form.getByText('Dependencies: Completed 1', { exact: true })).toBeVisible();
      await expect(form.getByText(/Subtasks.*Skipped 1/i)).toBeVisible();
    }
    if (exportMode === 'hidden in Jira') {
      await expect(form.getByText('Time by day — Skipped 1')).toBeVisible();
      await expect(form.getByText('Start Date — Skipped 1', { exact: false })).toBeVisible();
      await expect(form.getByText('Estimated hours — Skipped 1', { exact: false })).toBeVisible();
      await expect(form.getByText('Due Date — Skipped 1', { exact: false })).toBeVisible();
      await expect(form.getByText('Labels — Skipped 3', { exact: false })).toBeVisible();
      await expect(form.getByText('People — Skipped 2')).toBeVisible();
      await expect(form.getByText('Custom Fields — Skipped 1', { exact: false })).toBeVisible();
    }
    expect(calls).toEqual([
      ...['/rest/api/2/project', '/rest/api/2/issue/createmeta/FIRST/issuetypes?startAt=0&maxResults=100',
        '/rest/api/2/issue/createmeta/PROJ/issuetypes?startAt=0&maxResults=100']
        .map(path => ({ path, method: 'GET', auth: 'Bearer test-token' })),
      ...(includeDescription ? [
        { path: '/rest/api/2/project/PROJ/versions', method: 'GET', auth: 'Bearer test-token' },
        { path: '/rest/api/2/project/PROJ', method: 'GET', auth: 'Bearer test-token' },
        { path: '/rest/api/2/version', method: 'POST', auth: 'Bearer test-token',
          body: { name: 'Launch', projectId: 7, archived: false, released: true, releaseDate: '2028-03-01' } },
      ] : []),
      ...[...(includeDates ? ['/rest/api/2/issue/createmeta/PROJ/issuetypes/10000?startAt=0&maxResults=100'] : []),
        ...(listExport ? ['/rest/api/2/issue/createmeta/PROJ/issuetypes?startAt=0&maxResults=100'] : []),
        ...(includeDescription ? ['/rest/api/2/project/PROJ', '/rest/api/2/user/assignable/search?username=jira-assignee&project=PROJ'] : [])]
        .map(path => ({ path, method: 'GET', auth: 'Bearer test-token' })),
      { path: '/rest/api/2/issue', method: 'POST', auth: 'Bearer test-token',
        body: { fields: { project: { key: 'PROJ' }, issuetype: { id: '10000' }, summary: 'Alpha Card',
          ...(includeDescription ? { customfield_10700: 'PO-42', customfield_10800: [{ id: '90' }], customfield_10900: '+Ready+\n\nSecond line', assignee: { name: 'jira-assignee' }, reporter: { name: 'jira-reporter' }, description: '{panel:title=Review}\n{color:red}Review *Warning* [now|https://example.test/guide] with {{--help}}{color}. +Underline+ H~2~O x^2^ ??Handbook??\n{panel}' } : {}),
          ...(dueDateAvailable ? { duedate: '2026-12-09', customfield_10400: '2026-12-07', components: [{ id: '6' }], priority: { id: '2' }, fixVersions: [{ id: '4' }, { id: '41' }], customfield_10600: 0, timetracking: { originalEstimate: '90m' } } : {}) } } },
      ...(includeDescription ? [
        { path: '/rest/api/2/issue/PROJ-9?fields=project,customfield_10700,customfield_10800,customfield_10900,priority,timetracking,duedate,assignee,reporter,description,customfield_10400,customfield_10600,fixVersions,components', method: 'GET', auth: 'Bearer test-token' },
        { path: '/rest/api/2/issue/PROJ-9/comment', method: 'POST', auth: 'Bearer test-token', body: { body: 'Ready to +review+' } },
        { path: '/rest/api/2/issue/PROJ-9/remotelink', method: 'POST', auth: 'Bearer test-token', body: webLink },
        { path: '/rest/api/2/issue/PROJ-9/remotelink/36', method: 'GET', auth: 'Bearer test-token' },
      ] : []),
      ...(includeDates ? [{ path: '/rest/api/2/issue/PROJ-9/worklog?adjustEstimate=leave', method: 'POST', auth: 'Bearer test-token',
        body: { started: '2026-12-07T00:00:00.000+0000', timeSpentSeconds: 4500 } }] : []),
      ...(includeDescription ? [
        { path: '/rest/api/2/issue/101?fields=status,project,resolution', method: 'GET', auth: 'Bearer test-token' },
        { path: '/rest/api/2/issue/101/transitions?expand=transitions.fields', method: 'GET', auth: 'Bearer test-token' },
        { path: '/rest/api/2/issue/101?fields=status,project', method: 'GET', auth: 'Bearer test-token' },
        { path: '/rest/api/2/issue/101/transitions', method: 'POST', auth: 'Bearer test-token', body: { transition: { id: '21' }, fields: { resolution: { id: '18' } } } },
        { path: '/rest/api/2/issue/101?fields=status,project,resolution', method: 'GET', auth: 'Bearer test-token' },
        { path: '/rest/api/2/issue/PROJ-9?fields=project,fixVersions', method: 'GET', auth: 'Bearer test-token' },
        { path: '/rest/api/2/version/41', method: 'GET', auth: 'Bearer test-token' },
        { path: '/rest/api/2/version/41', method: 'PUT', auth: 'Bearer test-token', body: { archived: true } },
      ] : []),
      ...(listExport ? [
        { path: '/rest/api/2/issue', method: 'POST', auth: 'Bearer test-token',
          body: { fields: { project: { key: 'PROJ' }, issuetype: { id: '10001' }, summary: 'Beta Card', parent: { key: 'PROJ-9' } } } },
        { path: '/rest/api/2/issue/PROJ-10?fields=project,parent', method: 'GET', auth: 'Bearer test-token' },
        { path: '/rest/api/2/issueLinkType', method: 'GET', auth: 'Bearer test-token' },
        { path: '/rest/api/2/issueLink', method: 'POST', auth: 'Bearer test-token',
          body: { type: { id: '18' }, inwardIssue: { key: 'PROJ-9' }, outwardIssue: { key: 'PROJ-10' } } },
      ] : []),
    ]);
  } finally {
    db.deleteMany('timeEntries', { boardId: board.boardId });
    db.deleteMany('scrumReleases', { boardId: board.boardId });
    await new Promise(resolve => server.close(resolve));
  }
});

test('Taiga API imports a selected project and its story tasks', async ({ loggedInPage: page }) => {
  const story = { id: 9, project: 25, ref: 4, subject: 'Taiga story', status: 3 };
  const replies = new Map([
    ['/api/v1/users/me', { id: 2 }],
    ['/api/v1/projects?member=2', [{ id: 25, name: 'Taiga API board' }]],
    ['/api/v1/projects/25', { id: 25, name: 'Taiga API board', us_statuses: [{ id: 3, name: 'Doing', order: 1 }] }],
    ['/api/v1/userstories?project=25', [story]],
    ['/api/v1/userstories/9', { ...story, description: 'Fetched description' }],
    ['/api/v1/history/userstory/9', [
      { id: '00aa1234-1234-1234-1234-123456789abc', comment: 'Existing Taiga note', user: { username: 'ann', name: 'Ann' }, created_at: '2026-11-30T12:00:00Z' },
      { comment: 'Deleted Taiga note', delete_comment_date: '2026-11-30T13:00:00Z' },
    ]],
    ['/api/v1/history/task/10', []],
    ['/api/v1/userstories/attachments?project=25&object_id=9', [
      { id: 8, project: 25, object_id: 9, name: 'inspection.txt', url: '/media/inspection.txt?token=fixture-media' },
    ]],
    ['/api/v1/tasks/attachments?project=25&object_id=10', []],
    ['/api/v1/userstories/attachments/8', { id: 8, url: '/media/inspection.txt?token=fixture-media#refresh' }],
    ['/api/v1/tasks?project=25', [{ id: 10, project: 25, ref: 5, subject: 'Taiga child', description: '', user_story: 9 }]],
    ['/api/v1/epics?project=25', []],
    ['/api/v1/issues?project=25', []],
  ]);
  const server = http.createServer((request, response) => {
    if (request.url === '/media/inspection.txt?token=fixture-media' && !request.headers.authorization) {
      response.writeHead(200, { 'Content-Type': 'text/plain' }).end('Test attachment contents');
      return;
    }
    if (request.headers.authorization !== 'Bearer taiga-token' || !replies.has(request.url)) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(replies.get(request.url)));
  });
  const url = await listenReachable(server);
  let boardId;
  try {
    await navigateInApp(page, '/import/taiga');
    await page.locator('.js-method-api').check();
    await page.locator('#api-import-url').fill(url);
    const token = page.locator('#api-import-token');
    await token.fill('taiga-token');
    await page.locator('.js-api-import-list').click();
    await page.locator('.js-api-import-item').selectOption({ label: 'Taiga API board' });
    await page.locator('.js-api-import-fetch').click();
    await expect(token).toHaveValue('');
    await expect(page.locator('#import-textarea')).toHaveValue(/Fetched description/);
    await expect(page.locator('#import-textarea')).not.toHaveValue(/fixture-media/);
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    const storyCard = db.findOne('cards', { boardId, title: 'Taiga story' });
    expect(storyCard.description).toBe('Fetched description');
    await expect.poll(() => db.findOne('attachments', { 'meta.cardId': storyCard._id })?.name).toBe('inspection.txt');
    expect(db.find('card_comments', { cardId: storyCard._id }).map(comment => comment.text).join(' ')).toContain('Existing Taiga note');
    expect(db.find('card_comments', { cardId: storyCard._id })).toHaveLength(1);
    expect(db.findOne('cards', { boardId, title: 'Taiga child' }).parentId).toBe(storyCard._id);
  } finally {
    if (boardId) db.deleteMany('boards', { _id: boardId });
    await new Promise(resolve => server.close(resolve));
  }
});

test('monday.com API documents import groups, dated cards and subitems', async ({ loggedInPage: page }) => {
  let boardId;
  try {
    await navigateInApp(page, '/import');
    await page.locator('.js-select-import-source[data-source="monday"]').click();
    await selectFileMethod(page, 'mondayapi');
    await page.locator('#import-textarea').fill(JSON.stringify({
      board: { id: '90', name: 'Monday release', groups: [{ id: 'work', title: 'Work' }],
        columns: [{ id: 'due', title: 'Due Date', type: 'date' }] },
      items: [{ id: '901', name: 'Prepare release', group: { id: 'work' }, column_values: [{ id: 'due', date: '2026-12-03' }],
        subitems: [{ id: '902', name: 'Publish', parent_item: { id: '901' } }] }],
    }));
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    await expect(page.locator('.minicard-title', { hasText: 'Prepare release' })).toBeVisible();
    const card = db.findOne('cards', { boardId, title: 'Prepare release' });
    expect(db.findOne('lists', { _id: card.listId }).title).toBe('Work');
    expect(new Date(card.dueAt).toISOString().slice(0, 10)).toBe('2026-12-03');
    expect(db.findOne('cards', { boardId, title: 'Publish' }).parentId).toBe(card._id);
  } finally {
    if (boardId) db.cleanup({ boardIds: [boardId] });
  }
});

test('Notion API fetch combines page bodies across import batches', async ({ loggedInPage: page }) => {
  await navigateInApp(page, '/import/notionapi');
  await page.evaluate(() => {
    const sourceId = '00aa1234-1234-1234-1234-123456789ab1';
    const pageId = '00aa1234-1234-1234-1234-123456789ab2';
    const nextId = '00aa1234-1234-1234-1234-123456789ab3';
    const lastEdited = '2026-12-01T10:00:00Z';
    let batch = 0;
    const calls = Meteor.call;
    const apply = Meteor.applyAsync;
    Meteor.call = function (method, ...args) {
      if (method === 'apiImportList') return args.at(-1)(null, [{ id: sourceId, name: 'Notion project' }]);
      return calls.call(this, method, ...args);
    };
    Meteor.applyAsync = function (method, args, ...rest) {
      if (method !== 'apiImportFetch') return apply.call(this, method, args, ...rest);
      const cursor = args[4];
      batch += 1;
      const edited = batch >= 2 ? '2026-12-01T11:00:00Z' : lastEdited;
      if (cursor !== '' && cursor !== pageId) throw new Error('Unexpected cursor');
      return Promise.resolve({
        source: { name: 'Notion project' },
        pages: [
          { id: pageId, title: 'First', lastEdited: edited, ...(cursor ? { bodyOmitted: 'limit' } : { body: batch === 1 ? 'First body' : 'Edited body' }) },
          { id: nextId, title: 'Second', lastEdited, ...(cursor ? { body: 'Second body' } : { bodyOmitted: 'limit' }) },
        ],
        nextImportBodyAfter: cursor ? null : pageId,
      });
    };
  });
  const token = page.locator('#api-import-token');
  await token.fill('fixture-token');
  await page.locator('.js-api-import-list').click();
  await page.locator('.js-api-import-item').selectOption({ label: 'Notion project' });
  await page.locator('.js-api-import-fetch').click();
  await expect(page.locator('#import-textarea')).toHaveValue(/Edited body.*Second body/s);
  await expect(token).toHaveValue('');
});

test('Notion API fetch restores encrypted progress after reload', async ({ loggedInPage: page }) => {
  await navigateInApp(page, '/import/notionapi');
  const fetch = async resume => {
    await page.evaluate(resume => {
      const first = '00aa1234-1234-1234-1234-123456789ab2';
      const second = '00aa1234-1234-1234-1234-123456789ab3';
      const lastEdited = '2026-12-01T10:00:00Z';
      const call = Meteor.call;
      const apply = Meteor.applyAsync;
      Meteor.call = function (method, ...args) {
        if (method === 'apiImportList') return args.at(-1)(null, [{ id: 'my-source', name: 'Notion project' }]);
        return call.call(this, method, ...args);
      };
      Meteor.applyAsync = function (method, args, ...rest) {
        if (method !== 'apiImportFetch') return apply.call(this, method, args, ...rest);
        const cursor = args[4];
        if (resume && cursor !== first) throw new Error('Stored cursor was not restored');
        return Promise.resolve({
          source: { name: 'Notion project' },
          pages: [
            { id: first, title: 'First', lastEdited, ...(cursor ? { bodyOmitted: 'limit' } : { body: 'Private first body '.repeat(250000) }) },
            { id: second, title: 'Second', lastEdited, ...(resume ? { body: 'Second body' } : { bodyOmitted: 'limit' }) },
          ],
          nextImportBodyAfter: resume ? null : first,
        });
      };
    }, resume);
    await page.locator('#api-import-token').fill('fixture-secret');
    await page.locator('.js-api-import-list').click();
    await page.locator('.js-api-import-item').selectOption({ label: 'Notion project' });
    await page.locator('.js-api-import-fetch').click();
  };
  await page.evaluate(() => {
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'wekan.notionImportProgress' && value.length > 1024) {
        throw new DOMException('Test quota exceeded', 'QuotaExceededError');
      }
      setItem.call(this, key, value);
    };
  });
  await fetch(false);
  await expect(page.locator('#import-textarea')).toHaveValue(/Private first body/);
  const stored = await page.evaluate(() => sessionStorage.getItem('wekan.notionImportProgress'));
  expect(JSON.parse(stored).id).toBeTruthy();
  expect(stored.length).toBeLessThan(1024 * 1024);
  expect(stored).not.toMatch(/Private first body|fixture-secret/);
  await page.evaluate(() => {
    const apply = Meteor.applyAsync;
    Meteor.applyAsync = function (method, args, ...rest) {
      if (method !== 'apiImportFetch') return apply.call(this, method, args, ...rest);
      if (args[4] !== '') throw new Error('Wrong token reused the previous cursor');
      throw new Error('Fresh fetch with a different token');
    };
  });
  await page.locator('#api-import-token').fill('other-token');
  await page.locator('.js-api-import-fetch').click();
  await expect(page.locator('.js-api-import-message')).toContainText('Fresh fetch with a different token');
  expect(await page.evaluate(() => sessionStorage.getItem('wekan.notionImportProgress'))).toBe(stored);
  await page.reload();
  await expect(page.locator('#api-import-token')).toBeVisible();
  await fetch(true);
  await expect(page.locator('#import-textarea')).toHaveValue(/Private first body[\s\S]*Second body/);
  expect(await page.evaluate(() => sessionStorage.getItem('wekan.notionImportProgress'))).toBeNull();
});

test('Notion API documents become cards in lists with their dates and labels', async ({ loggedInPage: page }) => {
  let boardId;
  const body = '## Checklist\n- Read pressure\n  - Recovered detail\n\n' +
    'Long Notion page. '.repeat(475000) + '\n\nEnd of imported page';
  try {
    await navigateInApp(page, '/import');
    const notion = page.locator('.js-select-import-source[data-source="notion"]');
    const notionApi = page.locator('.js-select-import-source[data-source="notionapi"]');
    const group = 'xpath=../preceding-sibling::li[contains(@class, "import-source-group")][1]';
    await expect(notion.locator(group)).toBeVisible();
    await expect(notionApi).toHaveCount(0);
    await notion.click();
    await selectFileMethod(page, 'notionapi');
    await page.locator('#import-textarea').fill(JSON.stringify({
      source: { name: 'Notion project', statuses: ['Doing', 'Done'] },
      pages: [{ id: '00aa1234-1234-1234-1234-123456789abc', title: 'Inspect pump', description: 'Computed summary',
        body, status: 'Doing', tags: ['Maintenance', 'Urgent'], start: '2026-11-29', due: '2026-12-03' }],
    }));
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    await expect(page.locator('.minicard-title', { hasText: 'Inspect pump' })).toBeVisible();
    const board = db.findOne('boards', { _id: boardId });
    const card = db.findOne('cards', { boardId, title: 'Inspect pump' });
    expect(board.title).toBe('Notion project');
    expect(card.description.length).toBe('Computed summary\n\n'.length + body.length);
    expect(card.description.startsWith('Computed summary\n\n## Checklist')).toBe(true);
    expect(card.description.endsWith('End of imported page')).toBe(true);
    expect(db.findOne('lists', { _id: card.listId }).title).toBe('Doing');
    expect(card.labelIds).toEqual(expect.arrayContaining(
      ['Maintenance', 'Urgent'].map(name => board.labels.find(label => label.name === name)._id)));
    expect(new Date(card.dueAt).toISOString().slice(0, 10)).toBe('2026-12-03');
  } finally {
    if (boardId) db.cleanup({ boardIds: [boardId] });
  }
});

test('Jira Cloud import shows top-level, inline and disclosure media references', async ({ loggedInPage: page }) => {
  let boardId;
  try {
    await navigateInApp(page, '/import');
    await page.locator('.js-select-import-source[data-source="jira"]').click();
    await page.locator('.js-jira-file').check();
    await page.locator('#import-textarea').fill(JSON.stringify({ issues: [{
      key: 'PROJ-1',
      fields: { summary: 'Check the media', status: { name: 'To do' },
        description: { type: 'doc', version: 1, content: [{
          type: 'mediaGroup', content: [
            { type: 'media', attrs: { id: 'existing-top-level-id', type: 'file', collection: 'jira' } },
          ],
        }, { type: 'paragraph', content: [
          { type: 'text', text: 'Inline reference: ' },
          { type: 'mediaInline', attrs: { id: 'existing-inline-id', type: 'image', collection: 'jira' } },
        ] }, { type: 'expand',
          attrs: { title: 'Supporting files' }, content: [
            { type: 'paragraph', content: [{ type: 'text', text: 'Read this first' }] },
            { type: 'mediaSingle', attrs: { layout: 'center' }, content: [
              { type: 'media', attrs: { id: 'existing-media-id', type: 'file', collection: 'jira' } },
            ] },
          ],
        }] },
      },
    }] }));
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    await page.locator('.minicard-title', { hasText: 'Check the media' }).click();
    const disclosure = page.locator('.js-card-details details').filter({ hasText: 'Supporting files' });
    await disclosure.locator('summary').click();
    await expect(disclosure.locator('code')).toHaveText('[Jira media 1]');
    await expect(disclosure).toContainText('Read this first');
    await expect(page.locator('.js-card-details code').filter({ hasText: '[Jira media 1]' })).toHaveCount(2);
    await expect(page.locator('.js-card-details p', { hasText: 'Inline reference:' }).locator('code'))
      .toHaveText('[Jira inline media 1]');
    await expect(page.locator('.js-card-details')).not.toContainText('existing-inline-id');
  } finally {
    if (boardId) db.cleanup({ boardIds: [boardId] });
  }
});

test('Jira board and scoped imports reconnect comment attachments by filename', async ({ boardPage: page, board, request, user }) => {
  const name = 'Kuva ää.png'.normalize('NFD');
  const picture = '![Diagram](Kuva%20%C3%A4%C3%A4.png)';
  const example = '`' + picture + '`';
  const documentName = 'Test results (2026) ää.txt';
  const storedDocumentName = documentName.normalize('NFD');
  const reference = `[^${documentName}]`;
  const comment = `${picture} and ${example} with ${reference}`;
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aXV0AAAAASUVORK5CYII=';
  const source = { wekanTextFormat: 'markdown', issues: [{
    key: 'PROJ-1',
    fields: { summary: 'Check the picture', status: { name: 'To do' },
      comment: { comments: [{ id: '1', body: comment }] } },
    wekanAttachments: [{ name, type: 'image/png', file: png },
      { name: storedDocumentName, type: 'text/plain', file: Buffer.from('Test results').toString('base64') }],
  }] };
  const headers = { Authorization: `Bearer ${user.token}` };
  let importedBoardId;
  try {
    const response = await request.post('/api/boards/import/jira', { headers, data: { board: source, membersMode: 'me' } });
    expect(response.status()).toBe(200);
    importedBoardId = (await response.json())._id;
    const scope = { boardId: board.boardId, listId: board.listIds[0] };
    const scoped = await page.evaluate(({ scope, source }) =>
      Meteor.callAsync('importScoped', scope, source, ['comments', 'attachments']), { scope, source });
    expect(scoped).toMatchObject({ cards: 1, attachments: 2, comments: 1 });
    for (const boardId of [importedBoardId, board.boardId]) {
      const file = db.findOne('attachments', { 'meta.boardId': boardId, type: 'image/png' });
      expect(file).toBeTruthy();
      const report = db.findOne('attachments', { 'meta.cardId': file.meta.cardId, type: 'text/plain' });
      expect(report).toBeTruthy();
      const saved = db.findOne('card_comments', { cardId: file.meta.cardId });
      expect(saved.text).toBe(`![Diagram](/cdn/storage/attachments/${file._id}) and ${example} with [${documentName}](/cdn/storage/attachments/${report._id})`);
    }
  } finally {
    if (importedBoardId) db.cleanup({ boardIds: [importedBoardId] });
  }
});

for (const preserveSharing of [false, true]) test(`OpenProject API export can opt in to creating an assigned locked release (preserve visibility: ${preserveSharing})`, async ({ boardPage: page, board }) => {
  const versions = [];
  const writes = [];
  let nextWorkPackageId = 21;
  const project = { href: '/api/v3/projects/7' };
  const prefix = preserveSharing ? '/tracker' : '';
  const wireProject = { href: prefix + project.href };
  const server = http.createServer((request, response) => {
    const wirePath = new URL(request.url, 'http://localhost').pathname;
    const path = wirePath.startsWith(prefix + '/api/v3/') ? wirePath.slice(prefix.length) : '';
    const json = (status, data) => response.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(data));
    if (path === '/api/v3/projects') return json(200, {
      total: 1, _embedded: { elements: [{ id: 7, name: 'Target project' }] },
    });
    if (request.method === 'GET' && path === '/api/v3/workspaces/7/versions') {
      return json(200, { _type: 'Collection', total: versions.length, _embedded: { elements: versions } });
    }
    const versionIndex = versions.findIndex(version => version._links.self.href === wirePath.replace(/\/form$/, ''));
    if (request.method === 'GET' && versionIndex >= 0) return json(200, versions[versionIndex]);
    let raw = '';
    request.on('data', chunk => { raw += chunk; });
    request.on('end', () => {
      const body = JSON.parse(raw);
      if (versionIndex >= 0 && path.endsWith('/form')) return json(200, {
        _type: 'Form', _embedded: { payload: { ...versions[versionIndex], ...body } },
      });
      if (versionIndex >= 0 && request.method === 'PATCH') {
        writes.push(body);
        versions[versionIndex] = { ...versions[versionIndex], ...body };
        return json(200, versions[versionIndex]);
      }
      if (path === '/api/v3/versions/form') return json(200, { _type: 'Form', _embedded: { payload: { ...body, _links: { definingProject: wireProject } } } });
      if (path === '/api/v3/versions') {
        writes.push(body);
        const id = 41 + versions.length;
        const version = { ...body, _type: 'Version', id,
          _links: { definingProject: wireProject, self: { href: `${prefix}/api/v3/versions/${id}` } } };
        versions.push(version);
        return json(201, version);
      }
      if (path === '/api/v3/projects/7/work_packages/form') return json(200, { _type: 'Form', _embedded: { schema: {
        targetVersions: { writable: true, _links: { allowedValues: versions.map(version => ({
          title: version.name, href: version._links.self.href,
        })) } },
      } } });
      if (path === '/api/v3/projects/7/work_packages') {
        writes.push(body);
        return json(201, { _type: 'WorkPackage', id: nextWorkPackageId++, _links: {
          project: wireProject, ...(body._links?.targetVersions ? { targetVersions: body._links.targetVersions
            .map(({ href }) => ({ href: prefix + href })) } : {}),
        } });
      }
      return json(404, { _type: 'Error' });
    });
  });
  const url = await listenReachable(server) + prefix;
  const releaseId = db.uid('openproject-release');
  const unassignedId = db.uid('openproject-unassigned');
  try {
    db.insertOne('scrumReleases', { _id: unassignedId, boardId: board.boardId, name: 'Unassigned release', state: 'released' });
    const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
    db.insertOne('scrumReleases', { _id: releaseId, boardId: board.boardId, name: 'Launch', state: 'planned',
      notes: 'Release planning', plannedStart: new Date('2028-02-29T00:00:00Z'),
      provenance: { system: 'openproject', openProjectVersionLocked: true, openProjectVersionSharing: 'tree' } });
    db.updateOne('cards', { _id: card._id }, { $set: { 'scrum.releaseId': releaseId } });
    await page.evaluate(source => Popup.open('exportCard', { dataContext: source })({
      currentTarget: document.body, target: document.body, preventDefault() {}, stopPropagation() {},
    }), card);
    const scrum = page.locator('.js-export-field-toggle[data-field="scrum"]');
    if (await scrum.getAttribute('aria-checked') !== 'true') await scrum.click();
    await page.getByText('OpenProject API', { exact: true }).click();
    const form = page.locator('details').filter({ has: page.getByText('OpenProject API', { exact: true }) }).locator('form');
    await form.locator('[name="url"]').fill(url);
    await form.locator('[name="token"]').fill('fixture-token');
    await form.locator('[value="list"]').click();
    const createVersions = form.locator('[name="createVersions"]');
    await expect(createVersions).not.toBeChecked();
    await createVersions.check();
    const sharing = form.locator('[name="preserveVersionSharing"]');
    await expect(sharing).not.toBeChecked();
    if (preserveSharing) await sharing.check();
    await form.locator('[value="export"]').click();
    await expect(form.getByText('Releases and increments — Completed 1', { exact: true })).toBeVisible();
    await expect(form.locator('li')).toHaveText('21');
    expect(writes).toEqual([
      { name: 'Launch', status: 'open', sharing: preserveSharing ? 'tree' : 'none', startDate: '2028-02-29',
        description: { raw: 'Release planning' }, _links: { definingProject: project } },
      expect.objectContaining({ subject: 'Alpha Card', _links: { targetVersions: [{ href: '/api/v3/versions/41' }] } }),
      { status: 'locked' },
    ]);
    if (preserveSharing) {
      const result = await page.evaluate(({ boardId, url }) => Meteor.callAsync('apiExportOpenProject',
        boardId, {}, { url, token: 'fixture-token' }, '7', ['title', 'scrum'], true), { boardId: board.boardId, url });
      expect(result.createdVersions).toBe(1);
      expect(result.skippedVersionStatuses).toBeUndefined();
      expect(versions.map(({ name, status }) => [name, status])).toEqual([
        ['Launch', 'locked'], ['Unassigned release', 'closed'],
      ]);
    }
  } finally {
    db.deleteMany('scrumReleases', { _id: { $in: [releaseId, unassignedId] } });
    await new Promise(resolve => server.close(resolve));
  }
});

test('OpenProject API exports target and observed versions from a paginated catalog', async ({ boardPage: page, board }) => {
  const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  const labels = [
    { _id: db.uid('op-export-target'), name: 'version:Next', color: 'blue' },
    { _id: db.uid('op-export-later'), name: 'version:Later', color: 'blue' },
    { _id: db.uid('op-export-observed'), name: 'observed-in:Previous', color: 'blue' },
  ];
  db.updateOne('boards', { _id: board.boardId }, { $push: { labels: { $each: labels } } });
  db.updateOne('cards', { _id: card._id }, { $set: { labelIds: labels.map(label => label._id) } });
  const prefix = '/tracker';
  const catalog = '/api/v3/workspaces/7/versions';
  const create = '/api/v3/projects/7/work_packages';
  const offsets = [];
  const sent = [];
  const server = http.createServer(async (request, response) => {
    const reply = (status, data) => response.writeHead(status, { 'Content-Type': 'application/hal+json' }).end(JSON.stringify(data));
    const url = new URL(request.url, 'http://localhost');
    if (url.pathname === prefix + catalog && request.method === 'GET') {
      const offset = Number(url.searchParams.get('offset')) || 0;
      offsets.push(offset);
      const [id, name] = { 2: [8, 'Previous'], 3: [9, 'Later'] }[offset] || [4, 'Next'];
      return reply(200, { _type: 'Collection', offset: offset || 1, total: 3, count: 1, _embedded: { elements: [
        { _type: 'Version', id, name, _links: { self: { href: prefix + '/api/v3/versions/' + id } } },
      ] } });
    }
    if ([prefix + create, prefix + create + '/form'].includes(url.pathname) && request.method === 'POST') {
      let raw = '';
      for await (const chunk of request) raw += chunk;
      const body = JSON.parse(raw);
      const links = Object.fromEntries(Object.entries(body._links || {}).map(([field, values]) =>
        [field, values.map(link => ({ href: prefix + link.href }))]));
      if (url.pathname.endsWith('/form')) {
        const property = { writable: true, _links: { allowedValues: { href: prefix + catalog } } };
        return reply(200, { _type: 'Form', _embedded: { schema: { targetVersions: property, observedInVersions: property },
          payload: { _links: links } } });
      }
      sent.push(body._links);
      return reply(201, { _type: 'WorkPackage', id: 21, _links: { ...links,
        project: { href: prefix + '/api/v3/projects/7' } } });
    }
    return reply(404, { _type: 'Error' });
  });
  const url = await listenReachable(server) + prefix;
  try {
    const result = await page.evaluate(({ boardId, cardId, url }) => Meteor.callAsync('apiExportOpenProject',
      boardId, { cardId }, { url, token: 'fixture-token' }, '7', ['title', 'labels']), { boardId: board.boardId, cardId: card._id, url });
    expect(result.created).toEqual([{ cardId: card._id, id: 21 }]);
    expect(result.skippedWorkFields).toBeUndefined();
    expect(offsets).toEqual([0, 1, 2, 3]);
    expect(sent).toEqual([{ targetVersions: [{ href: '/api/v3/versions/4' }, { href: '/api/v3/versions/9' }], observedInVersions: [{ href: '/api/v3/versions/8' }] }]);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test('OpenProject API exports the selected card sprint shared with the destination project', async ({ boardPage: page, board }) => {
  const sprintId = db.uid('export-sprint');
  const sprintPath = '/api/v3/sprints/31';
  const createPath = '/api/v3/projects/7/work_packages';
  const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  const bodies = [];
  let rejectsSprint = false;
  const server = http.createServer(async (request, response) => {
    const reply = (status, data) => response.writeHead(status, { 'Content-Type': 'application/hal+json' }).end(JSON.stringify(data));
    const path = new URL(request.url, 'http://localhost').pathname;
    if (path === '/api/v3/projects') return reply(200, {
      _type: 'Collection', total: 1, _embedded: { elements: [{ id: 7, name: 'Target project' }] },
    });
    if (path === '/api/v3/projects/7/sprints') return reply(200, { total: 1, _embedded: { elements: [{
      _type: 'Sprint', id: 31, name: 'Sprint A', _links: {
        self: { href: sprintPath }, definingWorkspace: { href: '/api/v3/projects/9' },
        status: { href: 'urn:openproject-org:api:v3:sprints:status:active' },
      },
    }] } });
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    if (![createPath, createPath + '/form'].includes(path)) return reply(404, {});
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (path.endsWith('/form')) return reply(200, {
      _type: 'Form', _embedded: { schema: { sprint: { type: 'Sprint', writable: !rejectsSprint } }, payload: body },
    });
    bodies.push(body);
    return reply(201, { _type: 'WorkPackage', id: 20 + bodies.length, _links: {
      project: { href: '/api/v3/projects/7' }, ...body._links,
    } });
  });
  const address = await listenReachable(server);
  try {
    db.insertOne('scrumSprints', { _id: sprintId, name: 'Sprint A', boardId: board.boardId, state: 'active' });
    db.updateOne('cards', { _id: card._id }, { $set: { 'scrum.sprintId': sprintId } });
    await page.evaluate(source => Popup.open('exportCard', { dataContext: source })({
      currentTarget: document.body, target: document.body, preventDefault() {}, stopPropagation() {},
    }), card);
    for (const toggle of await page.locator('.js-export-field-toggle').all()) {
      const expected = await toggle.getAttribute('data-field') === 'scrum';
      if ((await toggle.getAttribute('aria-checked') === 'true') !== expected) await toggle.click();
    }
    const heading = page.getByText('OpenProject API', { exact: true });
    await heading.click();
    const form = page.locator('details').filter({ has: heading }).locator('form');
    await form.locator('[name="url"]').fill(address);
    await form.locator('[name="token"]').fill('fixture-token');
    await form.locator('[value="list"]').click();
    await form.locator('[value="export"]').click();
    await expect(form.locator('li')).toHaveText('21');
    expect(bodies[0]._links).toEqual({ sprint: { href: sprintPath } });

    rejectsSprint = true;
    await form.locator('[name="token"]').fill('fixture-token');
    await form.locator('[value="list"]').click();
    await form.locator('[value="export"]').click();
    await expect(form.locator('li')).toHaveText('22');
    await expect(form.getByText('Sprint — Skipped 1', { exact: true })).toBeVisible();
    expect(bodies[1]._links).toBeUndefined();
  } finally {
    db.deleteMany('scrumSprints', { _id: sprintId });
    await new Promise(resolve => server.close(resolve));
  }
});

test('Jira API exports the selected card sprint using a verified sprint ID', async ({ boardPage: page, board }) => {
  const localSprintId = db.uid('jira-export-sprint');
  const sprintField = 'customfield_10104';
  const sprint = { id: 31, name: 'Sprint A', state: 'future', originBoardId: 7 };
  const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  const agilePage = values => ({ startAt: 0, isLast: true, values });
  let issueFields;
  let confirmed = false;
  const server = http.createServer(async (request, response) => {
    const reply = (status, data) => response.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(data));
    const { pathname, searchParams } = new URL(request.url, 'http://localhost');
    if (pathname === '/rest/api/2/project') return reply(200, [{ key: 'PROJ', name: 'Project' }]);
    if (pathname.endsWith('/issuetypes')) return reply(200, { startAt: 0, total: 1, values: [{ id: '10000', name: 'Bug', subtask: false }] });
    if (pathname.endsWith('/issuetypes/10000')) return reply(200, {
      startAt: 0, total: 1, values: [{ fieldId: sprintField, operations: ['set'], schema: { custom: 'com.pyxis.greenhopper.jira:gh-sprint' } }],
    });
    if (pathname === '/rest/agile/1.0/board' && searchParams.get('projectKeyOrId') === 'PROJ') return reply(200, agilePage([{ id: 7 }]));
    if (pathname === '/rest/agile/1.0/board/7/sprint') return reply(200, agilePage([sprint]));
    if (pathname === '/rest/api/2/issue' && request.method === 'POST') {
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      issueFields = JSON.parse(Buffer.concat(chunks).toString('utf8')).fields;
      return reply(201, { key: 'PROJ-9', id: '99' });
    }
    if (pathname === '/rest/api/2/issue/PROJ-9' && searchParams.get('fields') === 'project,' + sprintField) {
      confirmed = true;
      return reply(200, { key: 'PROJ-9', id: '99', fields: { project: { key: 'PROJ' }, [sprintField]: [sprint] } });
    }
    return reply(404, {});
  });
  const address = await listenReachable(server);
  try {
    db.insertOne('scrumSprints', { _id: localSprintId, name: 'Sprint A', boardId: board.boardId, state: 'planned' });
    db.updateOne('cards', { _id: card._id }, { $set: { 'scrum.sprintId': localSprintId } });
    await page.evaluate(source => Popup.open('exportCard', { dataContext: source })({
      currentTarget: document.body, target: document.body, preventDefault() {}, stopPropagation() {},
    }), card);
    for (const toggle of await page.locator('.js-export-field-toggle').all()) {
      if ((await toggle.getAttribute('aria-checked') === 'true') !== (await toggle.getAttribute('data-field') === 'scrum')) await toggle.click();
    }
    const heading = page.getByText('Jira API', { exact: true });
    await heading.click();
    const form = page.locator('details').filter({ has: heading }).locator('form');
    await form.locator('[name="url"]').fill(address);
    await form.locator('[name="token"]').fill('fixture-token');
    await form.locator('[value="list"]').click();
    await form.locator('[name="project"]').selectOption('PROJ');
    await expect(form.locator('[name="issueType"]')).toHaveValue('10000');
    await form.locator('[value="export"]').click();
    await expect(form.locator('li')).toHaveText('PROJ-9');
    expect(issueFields[sprintField]).toBe(31);
    expect(confirmed).toBe(true);
  } finally {
    db.deleteMany('scrumSprints', { _id: localSprintId });
    await new Promise(resolve => server.close(resolve));
  }
});

for (const provider of ['OpenProject', 'Jira']) test(`${provider} API exports live attachments from the selected card and reports denied files`, async ({ boardPage: page, board, request, user }) => {
  const jira = provider === 'Jira';
  const issueId = jira ? 'PROJ-9' : '21';
  const createPath = jira ? '/rest/api/2/issue' : '/api/v3/projects/7/work_packages';
  const attachmentPath = jira ? `${createPath}/${issueId}/attachments` : `/api/v3/work_packages/${issueId}/attachments`;
  const boardView = new BoardPage(page);
  const cardView = new CardPage(page);
  const alpha = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  const beta = db.findOne('cards', { boardId: board.boardId, title: 'Beta Card' });
  const contents = Buffer.from(' résumé \r\n', 'utf8');
  const files = names => names.map(name => ({ name, mimeType: 'text/plain', buffer: contents }));
  for (const [card, names] of [[beta, ['Sibling.txt']], [alpha, ['Résumé.txt', 'Denied.txt', 'Deleted.txt']]]) {
    await boardView.clickCard(card.listId, card.title);
    await cardView.waitForOpen();
    await cardView.openAttachmentPanel();
    await page.locator('.js-pop-over .js-attach-file').setInputFiles(files(names));
    await expect.poll(() => db.find('attachments', { 'meta.cardId': card._id })
      .filter(attachment => attachment.uploadedAtOstrio).map(attachment => attachment.name).sort(),
      { timeout: 30_000 }).toEqual(names.slice().sort());
    await cardView.close();
  }
  db.updateOne('attachments', { 'meta.cardId': alpha._id, name: 'Deleted.txt' }, { $set: { deletedAt: new Date() } });
  const original = db.findOne('attachments', { 'meta.cardId': alpha._id, name: 'Résumé.txt' });
  db.updateOne('cards', { _id: alpha._id }, { $set: {
    description: `[Download](/cdn/storage/attachments/${original._id})`,
  } });
  db.insertOne('card_comments', { _id: db.uid('attachment-comment'), boardId: board.boardId,
    cardId: alpha._id, userId: user.id, createdAt: new Date(), text: `[Comment file](/cdn/storage/attachments/${original._id})` });
  const uploads = [];
  const issuePath = '/api/v3/work_packages/21';
  const workPackage = { _type: 'WorkPackage', id: 21, lockVersion: 4, _links: { project: { href: '/api/v3/projects/7' } } };
  let createdDescription;
  let descriptionUpdate;
  let destinationComment;
  const server = http.createServer(async (request, response) => {
    const reply = (status, data) => response.writeHead(status, { 'Content-Type': 'application/hal+json' }).end(JSON.stringify(data));
    const path = new URL(request.url, 'http://localhost').pathname;
    if (request.method === 'GET') {
      if (!jira && path === issuePath) return reply(200, { ...workPackage, description: createdDescription });
      if (!jira) return reply(200, {
        _type: 'Collection', total: 1, _embedded: { elements: [{ id: 7, name: 'Target project' }] },
      });
      if (path === '/rest/api/2/project') return reply(200, [{ key: 'PROJ', name: 'Target project' }]);
      if (path === '/rest/api/2/project/PROJ') return reply(200, { key: 'PROJ', projectTypeKey: 'software' });
      if (path.endsWith('/issuetypes')) return reply(200, {
        startAt: 0, total: 1, values: [{ id: '10000', name: 'Bug', subtask: false }],
      });
      if (path.endsWith('/issuetypes/10000')) return reply(200, {
        startAt: 0, total: 1, values: [{ fieldId: 'description', operations: ['set'] }],
      });
      return reply(404, { _type: 'Error' });
    }
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = Buffer.concat(chunks);
    if (path === createPath) {
      const payload = JSON.parse(body);
      createdDescription = jira ? payload.fields.description : payload.description;
      return reply(201, jira ? { key: issueId, id: '21' } : { ...workPackage, description: createdDescription });
    }
    if (!jira && path === issuePath && request.method === 'PATCH') {
      descriptionUpdate = JSON.parse(body);
      return reply(200, { ...workPackage, description: descriptionUpdate.description });
    }
    if (path === (jira ? `${createPath}/${issueId}/comment` : `${issuePath}/activities`)) {
      const payload = JSON.parse(body);
      destinationComment = jira ? payload.body : payload.comment.raw;
      return reply(201, jira ? { id: '23' } : {
        id: 23, comment: payload.comment, _links: { workPackage: { href: issuePath } },
      });
    }
    const boundary = /^multipart\/form-data; boundary=([a-zA-Z0-9-]+)$/.exec(request.headers['content-type'] || '')?.[1];
    if (path !== attachmentPath || !boundary) return reply(404, { _type: 'Error' });
    if (jira && request.headers['x-atlassian-token'] !== 'no-check') return reply(403, { _type: 'Error' });
    const separator = Buffer.from('\r\n\r\n');
    const start = body.indexOf(separator) + separator.length;
    const metadataEnd = jira ? -1 : body.indexOf(Buffer.from(`\r\n--${boundary}\r\n`), start);
    if (!jira && metadataEnd < start) return reply(400, { _type: 'Error' });
    const fileStart = jira ? start : body.indexOf(separator, metadataEnd) + separator.length;
    const fileEnd = body.indexOf(Buffer.from(`\r\n--${boundary}--\r\n`), fileStart);
    if (fileEnd < fileStart) return reply(400, { _type: 'Error' });
    const fileName = jira ? /; filename="([^"]+)"/.exec(body.toString('utf8', 0, start))?.[1]
      : JSON.parse(body.toString('utf8', start, metadataEnd)).fileName;
    uploads.push({ fileName, bytes: body.subarray(fileStart, fileEnd) });
    if (fileName === 'Denied.txt') return reply(403, { _type: 'Error' });
    if (jira) return reply(200, [{ id: 1, filename: fileName, size: fileEnd - fileStart }]);
    return reply(200, {
      _type: 'Attachment', id: 1, fileName, fileSize: fileEnd - fileStart, status: 'uploaded',
      _links: { container: { href: '/api/v3/work_packages/21' } },
    });
  });
  const url = await listenReachable(server);
  let restoredBoard;
  try {
    await page.evaluate(source => Popup.open('exportCard', { dataContext: source })({
      currentTarget: document.body, target: document.body, preventDefault() {}, stopPropagation() {},
    }), alpha);
    for (const toggle of await page.locator('.js-export-field-toggle').all()) {
      const expected = ['description', 'comments', 'attachments'].includes(await toggle.getAttribute('data-field'));
      if ((await toggle.getAttribute('aria-checked') === 'true') !== expected) await toggle.click();
    }
    const heading = page.getByText(`${provider} API`, { exact: true });
    await heading.click();
    const form = page.locator('details').filter({ has: heading }).locator('form');
    await form.locator('[name="url"]').fill(url);
    await form.locator('[name="token"]').fill('fixture-token');
    await form.locator('[value="list"]').click();
    if (jira) {
      await form.locator('[name="project"]').selectOption('PROJ');
      await expect(form.locator('[name="issueType"]')).toHaveValue('10000');
    }
    await form.locator('[value="export"]').click();
    await expect(form.locator('li')).toHaveText(issueId);
    await expect(form.getByText('Attachments — Skipped 1', { exact: true })).toBeVisible();
    expect(uploads.map(file => file.fileName).sort()).toEqual(['Denied.txt', 'Résumé.txt']);
    for (const file of uploads) expect(file.bytes).toEqual(contents);

    const sourcePath = `/cdn/storage/attachments/${original._id}`;
    if (jira) {
      expect(createdDescription).toContain(sourcePath);
      expect(destinationComment).toBe(`[Comment file|${url}/secure/attachment/1/R%C3%A9sum%C3%A9.txt]`);
    } else {
      const download = `${url}/api/v3/attachments/1/content`;
      expect(createdDescription.raw).toContain(sourcePath);
      expect(descriptionUpdate).toEqual({ lockVersion: 4, description: { raw: `[Download](${download})` } });
      expect(destinationComment).toBe(`[Comment file](${download})`);
    }

    const format = provider.toLowerCase();
    const headers = { Authorization: `Bearer ${user.token}` };
    const exportUrl = `/api/boards/${board.boardId}/export/${format}?cardId=${encodeURIComponent(alpha._id)}`;
    const exported = await request.get(exportUrl + '&fields=description,comments,attachments', { headers });
    expect(exported.status()).toBe(200);
    const document = await exported.json();
    const [row] = jira ? document.issues : document._embedded.elements;
    expect(row.wekanAttachments.map(file => file.name).sort()).toEqual(['Denied.txt', 'Résumé.txt']);
    for (const { file, id, cardId } of row.wekanAttachments) {
      expect(Buffer.from(file, 'base64')).toEqual(contents);
      expect(id).toBeUndefined();
      expect(cardId).toBeUndefined();
    }
    const without = await request.get(exportUrl + '&fields=description', { headers });
    expect(without.status()).toBe(200);
    expect(await without.text()).not.toContain('wekanAttachments');
    const imported = await request.post(`/api/boards/import/${format}`, { headers, data: { board: document, membersMode: 'me' } });
    expect(imported.status()).toBe(200);
    restoredBoard = (await imported.json())._id;
    const restored = db.find('attachments', { 'meta.boardId': restoredBoard });
    expect(restored.map(file => file.name).sort()).toEqual(['Denied.txt', 'Résumé.txt']);
    const restoredFile = restored.find(file => file.name === 'Résumé.txt');
    const restoredCard = db.findOne('cards', { boardId: restoredBoard });
    expect(restoredCard.description).toBe(`[Download](/cdn/storage/attachments/${restoredFile._id})`);
    expect(db.findOne('card_comments', { cardId: restoredCard._id }).text)
      .toBe(`[Comment file](/cdn/storage/attachments/${restoredFile._id})`);
    const scope = { boardId: board.boardId, listId: beta.listId };
    const scoped = await page.evaluate(({ scope, source }) =>
      Meteor.callAsync('importScoped', scope, source, ['description', 'comments', 'attachments']), { scope, source: document });
    expect(scoped).toMatchObject({ cards: 1, attachments: 2 });
    const scopedCard = db.findOne('cards', { boardId: board.boardId, title: alpha.title, _id: { $ne: alpha._id } });
    const scopedFile = db.findOne('attachments', { 'meta.cardId': scopedCard._id, name: 'Résumé.txt' });
    expect(scopedCard.description).toBe(`[Download](/cdn/storage/attachments/${scopedFile._id})`);
    expect(db.findOne('card_comments', { cardId: scopedCard._id }).text)
      .toBe(`[Comment file](/cdn/storage/attachments/${scopedFile._id})`);
    for (const attachment of restored) {
      const file = await request.get(`/api/attachment/download/${attachment._id}?raw=1`, { headers });
      expect(file.status()).toBe(200);
      expect(await file.body()).toEqual(contents);
    }
  } finally {
    if (restoredBoard) db.cleanup({ boardIds: [restoredBoard] });
    await new Promise(resolve => server.close(resolve));
  }
});

test('Microsoft Lists API export submits the selected card and SharePoint list', async ({ boardPage: page, board }) => {
  const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  const listId = '12345678-1234-1234-1234-123456789abc';
  await page.evaluate(({ source, listId }) => {
    window.msListsExportCalls = [];
    const call = Meteor.callAsync;
    const apply = Meteor.applyAsync;
    Meteor.callAsync = function (method, ...args) {
      if (method !== 'apiExportListMicrosoftLists') return call.call(this, method, ...args);
      window.msListsExportCalls.push([method, ...args]);
      return Promise.resolve([{ id: listId, name: 'Release list' }]);
    };
    Meteor.applyAsync = function (method, args, options) {
      if (method !== 'apiExportMicrosoftLists') return apply.call(this, method, args, options);
      window.msListsExportCalls.push([method, ...args, options.noRetry]);
      return Promise.resolve({ created: [{ id: '32' }], skippedDescriptions: 0, skippedDates: 2 });
    };
    Popup.open('exportCard', { dataContext: source })({
      currentTarget: document.body, target: document.body, preventDefault() {}, stopPropagation() {},
    });
  }, { source: card, listId });

  const summary = page.getByText('Microsoft Lists API', { exact: true });
  await summary.click();
  const form = page.locator('details').filter({ has: summary }).locator('form');
  const url = 'https://contoso.sharepoint.com/sites/Projects';
  await form.locator('[name="url"]').fill(url);
  await form.locator('[name="token"]').fill('fixture');
  await form.locator('[value="list"]').click();
  await form.locator('[name="project"]').selectOption(listId);
  await form.locator('[value="export"]').click();
  await expect(form.getByText('Completed 1')).toBeVisible();
  await expect(form.getByText('Dates (Created, Received, Start, Due, End) — Skipped 2')).toBeVisible();
  await expect(form.locator('[name="token"]')).toHaveValue('');
  const scope = { cardId: card._id, listId: card.listId };
  expect(await page.evaluate(() => window.msListsExportCalls)).toEqual([
    ['apiExportListMicrosoftLists', board.boardId, scope, { url, token: 'fixture' }],
    ['apiExportMicrosoftLists', board.boardId, scope, { url, token: 'fixture' }, listId,
      expect.arrayContaining(['title', 'description', 'dates']), true],
  ]);
});

test('Planner API export submits the selected card and destination bucket', async ({ boardPage: page, board }) => {
  const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  await page.evaluate(source => {
    window.plannerExportCalls = [];
    const call = Meteor.callAsync;
    const apply = Meteor.applyAsync;
    Meteor.callAsync = function (method, ...args) {
      if (method !== 'apiExportListPlanner') return call.call(this, method, ...args);
      window.plannerExportCalls.push([method, ...args]);
      return Promise.resolve(args[3] ? [{ id: 'Bucket_1', name: 'Review' }] : [{ id: 'Plan_1', name: 'Release' }]);
    };
    Meteor.applyAsync = function (method, args, options) {
      if (method !== 'apiExportPlanner') return apply.call(this, method, args, options);
      window.plannerExportCalls.push([method, ...args, options.noRetry]);
      return Promise.resolve({ created: [{ id: 'Task_1' }], skippedDescriptions: 0, skippedChecklistItems: 2 });
    };
    Popup.open('exportCard', { dataContext: source })({
      currentTarget: document.body, target: document.body, preventDefault() {}, stopPropagation() {},
    });
  }, card);
  const summary = page.getByText('Microsoft Planner API', { exact: true });
  await summary.click();
  const form = page.locator('details').filter({ has: summary }).locator('form');
  await form.locator('[name="token"]').fill('fixture');
  await form.locator('[value="list"]').click();
  await form.locator('[name="project"]').selectOption('Plan_1');
  await expect(form.locator('[name="bucket"] option')).toHaveText('Review');
  await form.locator('[name="bucket"]').selectOption('Bucket_1');
  await form.locator('[value="export"]').click();
  await expect(form.getByText('Completed 1')).toBeVisible();
  await expect(page.getByText('Checklists — Skipped 2')).toBeVisible();
  expect(await page.evaluate(() => window.plannerExportCalls)).toEqual([
    ['apiExportListPlanner', board.boardId, { cardId: card._id, listId: card.listId }, { token: 'fixture' }],
    ['apiExportListPlanner', board.boardId, { cardId: card._id, listId: card.listId }, { token: 'fixture' }, 'Plan_1'],
    ['apiExportPlanner', board.boardId, { cardId: card._id, listId: card.listId }, { token: 'fixture' }, 'Plan_1', 'Bucket_1',
      expect.arrayContaining(['title', 'checklists']), true],
  ]);
});

test('Fizzy API imports a board and List Sync updates its cards by stable ID', async ({ boardPage: page, board, user }) => {
  const account = '/42';
  const sourceBoard = { id: 'boardabc', name: 'Fizzy fixture board' };
  const anotherBoard = { id: 'boardxyz', name: 'Another Fizzy board' };
  const columns = [{ id: 'colabc', name: 'Review' }, { id: 'colxyz', name: 'Empty column' }];
  const token = 'fizzy-fixture-token';
  const attachmentPath = account + '/rails/active_storage/blobs/redirect/SignedBlob/inspection.txt';
  const diskPath = account + '/rails/active_storage/disk/DiskSigned/inspection.txt';
  let downloads = 0;
  const email = 'fizzy-member@example.test';
  const assignee = { id: 'person1', name: 'Fizzy member', email_address: email, active: true };
  const visible = { id: 'person2', name: 'Initially visible', active: true };
  let revealAssignee = true;
  db.updateOne('users', { _id: user.id }, { $set: { emails: [{ address: email, verified: true }] } });
  let open = { id: 'cardabc', number: 7, title: 'Review checklist', description: 'Initial notes', closed: false,
    description_html: `<a class="attachment__link" href="${attachmentPath}">Download</a>`,
    tags: ['QA'], column: columns[0], board: sourceBoard, assignees: [visible], has_more_assignees: true };
  const closed = { id: 'cardxyz', title: 'Finished', closed: true, description: '', tags: [], board: sourceBoard };
  let hideClosed = false;
  let steps = [{ id: 'stepone', content: 'Inspect', completed: false },
    { id: 'steptwo', content: 'Record', completed: false }];
  let comments = [{ id: 'remarkone', card: { id: open.id }, creator: { name: 'Fizzy author' },
    body: { plain_text: 'Ready to review' }, created_at: '2026-10-01T10:00:00Z' }];
  const server = http.createServer((req, res) => {
    if (req.url === attachmentPath) {
      if (req.headers.authorization !== `Bearer ${token}`) return res.writeHead(302, { Location: '/session/new' }).end();
      return res.writeHead(302, { Location: diskPath }).end();
    }
    if (req.url === diskPath) {
      if (req.headers.authorization) return res.writeHead(400).end();
      downloads += 1;
      return res.writeHead(200, { 'Content-Type': 'text/plain' }).end('Inspection notes');
    }
    if (req.headers.authorization !== `Bearer ${token}`) return res.writeHead(401).end();
    const url = new URL(req.url, 'http://localhost');
    const cardPath = account + '/cards';
    const boardPath = account + '/boards/' + sourceBoard.id;
    const documents = {
      [account + '/boards']: [url.searchParams.has('page') ? anotherBoard : sourceBoard],
      [boardPath]: sourceBoard,
      [boardPath + '/columns']: columns,
      [boardPath + '/accesses']: { board_id: sourceBoard.id,
        users: [{ ...assignee, has_access: true }, { ...visible, has_access: true }] },
      [cardPath + '/7']: { ...open, steps },
      [cardPath + '/7/comments']: comments,
    };
    if (url.pathname === cardPath && url.searchParams.get('board_ids[]') === sourceBoard.id) {
      const mode = url.searchParams.get('indexed_by');
      const assigneeId = url.searchParams.get('assignee_ids[]');
      const visible = hideClosed ? [open] : [open, closed];
      documents[cardPath] = mode === 'all' ? visible.filter(card => !card.closed)
        : mode === 'closed' ? visible.filter(card => card.closed) : [];
      if (assigneeId && url.searchParams.getAll('card_ids[]').includes(open.id)) {
        documents[cardPath] = revealAssignee && assigneeId === assignee.id ? [open] : [];
      }
    }
    if (url.pathname === account + '/boards' && !url.searchParams.has('page')) {
      res.setHeader('Link', `<${account}/boards?page=2>; rel="next"`);
    }
    const result = documents[url.pathname];
    res.writeHead(result ? 200 : 404, { 'Content-Type': 'application/json' }).end(JSON.stringify(result || {}));
  });
  const url = await listenReachable(server) + account;
  const listId = board.listIds[0];
  const call = (name, ...args) => page.evaluate(async ({ name, args }) => {
    try { return await Meteor.callAsync(name, ...args); }
    catch (error) { throw new Error(error.reason || error.message); }
  }, { name, args });
  let importedBoardId;
  try {
    expect(await call('apiImportList', 'fizzyapi', { url, token })).toEqual([sourceBoard, anotherBoard]);
    const importFields = ['description', 'labels', 'dates', 'checklists', 'comments', 'people', 'attachments'];
    const document = await call('apiImportFetch', 'fizzyapi', { url, token }, sourceBoard.id, importFields);
    expect(document.tasks[0].assignees).toEqual([
      { id: visible.id, name: visible.name }, { id: assignee.id, name: assignee.name },
    ]);
    expect(JSON.stringify(document)).not.toContain(email);
    importedBoardId = await call('importBoard', document, {
      importFields, membersMode: 'me', attachmentAuth: { url, token },
    }, 'fizzyapi');
    expect(db.findOne('boards', { _id: importedBoardId })?.title).toBe(sourceBoard.name);
    expect(db.find('lists', { boardId: importedBoardId }).map(list => list.title))
      .toEqual(expect.arrayContaining(['Review', 'Empty column', 'Done']));
    expect(db.findOne('cards', { boardId: importedBoardId, title: closed.title }).dueComplete).toBe(true);
    const imported = db.findOne('cards', { boardId: importedBoardId, title: open.title });
    expect(imported.description).toBe('Initial notes');
    await expect.poll(() => db.findOne('attachments', { 'meta.cardId': imported._id })?.name).toBe('inspection.txt');
    expect(db.findOne('card_comments', { cardId: imported._id }).text).toContain('Ready to review');
    expect(db.find('checklistItems', { cardId: imported._id }).map(item => item.title))
      .toEqual(expect.arrayContaining(['Inspect', 'Record']));

    const fields = ['title', 'description', 'dueComplete', 'labels', 'checklists', 'comments', 'fizzyPeople', 'attachments'];
    await call('setListSyncSource', listId, { type: 'fizzyapi', url, token, projectKey: sourceBoard.id, fields });
    expect(await call('syncListNow', listId)).toMatchObject({ created: 2 });
    const first = db.findOne('cards', { listId, syncExternalId: open.id });
    expect(first).toMatchObject({ title: open.title, description: open.description, dueComplete: false });
    expect(first.labelIds).toHaveLength(1);
    const syncedFiles = () => db.find('attachments', { 'meta.cardId': first._id, deletedAt: null });
    expect(syncedFiles()).toHaveLength(1);
    expect(syncedFiles()[0]).toMatchObject({
      name: 'inspection.txt', meta: { syncUrl: expect.stringMatching(/^fizzy:[a-f0-9]{64}$/) },
    });
    expect(JSON.stringify(syncedFiles())).not.toContain('SignedBlob');
    expect(downloads).toBe(2);
    expect(first).toMatchObject({ members: [user.id], fizzySyncedMemberIds: [user.id] });
    revealAssignee = false;
    open = { ...open, assignees: [], has_more_assignees: true };
    const remark = db.findOne('card_comments', { cardId: first._id, syncCommentId: 'fizzy:remarkone' });
    expect(remark.text).toBe('Fizzy author: Ready to review');
    db.insertOne('card_comments', { _id: db.uid('fizzy-local'), boardId: board.boardId,
      cardId: first._id, text: 'Local note' });
    comments[0].body.plain_text = 'Reviewed';
    expect(db.findOne('cards', { listId, syncExternalId: closed.id }).dueComplete).toBe(true);

    const item = db.findOne('checklistItems', { cardId: first._id, title: 'Inspect' });
    expect(item.isFinished).toBe(false);
    db.updateOne('checklistItems', { _id: item._id }, { $set: { title: 'Local note' } });
    steps = [{ id: 'stepone', content: 'Inspected', completed: true }];
    open = { ...open, title: 'Reviewed checklist', description: 'Updated notes', closed: true, tags: [] };
    hideClosed = true;
    expect(await call('syncListNow', listId)).toMatchObject({ created: 0 });
    expect(db.findOne('cards', { _id: first._id })).toMatchObject({
      title: open.title, description: open.description, dueComplete: true, labelIds: [], members: [user.id],
    });
    expect(db.findOne('cards', { listId, syncExternalId: closed.id }).archived).not.toBe(true);
    expect(db.find('checklistItems', { cardId: first._id })).toMatchObject([
      { _id: item._id, title: 'Local note', isFinished: true },
    ]);
    expect(db.findOne('card_comments', { _id: remark._id }).text).toBe('Fizzy author: Reviewed');
    comments = undefined;
    steps = undefined;
    expect(await call('syncListNow', listId)).toMatchObject({ created: 0 });
    expect(db.findOne('checklistItems', { _id: item._id })).toBeTruthy();
    expect(db.findOne('card_comments', { _id: remark._id })).toBeTruthy();
    comments = [];
    open = { ...open, has_more_assignees: false };
    expect(await call('syncListNow', listId)).toMatchObject({ created: 0 });
    expect(db.find('card_comments', { cardId: first._id }).map(comment => comment.text)).toEqual(['Local note']);
    expect(db.findOne('cards', { _id: first._id }).members).toEqual([]);
    open = { ...open, description_html: '' };
    expect(await call('syncListNow', listId)).toMatchObject({ created: 0 });
    expect(downloads).toBe(2);
    expect(syncedFiles()).toHaveLength(1);
  } finally {
    server.close();
    if (importedBoardId) db.cleanup({ boardIds: [importedBoardId] });
  }
});

test('Jira API import rejects issues with restricted or unknown security', async ({ loggedInPage: page }) => {
  let security;
  let includeSnapshot = false;
  let verificationRequests = 0;
  const updated = '2026-12-19T10:00:00.000+0000';
  const upstream = http.createServer((req, res) => {
    if (req.headers.authorization !== 'Bearer jira-visibility-fixture') return res.writeHead(401).end();
    const requestUrl = new URL(req.url, 'http://localhost');
    const pathname = requestUrl.pathname;
    let body;
    if (pathname === '/rest/api/2/project') body = [{ key: 'DEMO', name: 'Visibility project' }];
    if (pathname === '/rest/api/2/search') {
      const verifying = requestUrl.searchParams.get('jql').includes('level IS EMPTY');
      if (verifying) verificationRequests += 1;
      body = { startAt: 0, total: 1, issues: [{ id: '1', key: 'DEMO-1',
        fields: { summary: 'Visibility test issue', ...(includeSnapshot ? { updated } : {}),
          ...(!verifying && security !== undefined ? { security } : {}) } }] };
    }
    if (pathname === '/rest/api/2/project/DEMO') body = { key: 'DEMO', name: 'Visibility project', projectTypeKey: 'software' };
    res.writeHead(body ? 200 : 404, { 'Content-Type': 'application/json' }).end(JSON.stringify(body || {}));
  });
  const url = await listenReachable(upstream);
  let boardId;
  try {
    await navigateInApp(page, '/import/jira');
    await page.locator('.js-jira-dc').check();
    await page.locator('#api-import-url').fill(url);
    await page.locator('#api-import-token').fill('jira-visibility-fixture');
    await page.locator('.js-api-import-list').click();
    await page.locator('.js-api-import-item').selectOption({ label: 'Visibility project' });
    for (const value of [undefined, { id: '1' }]) {
      security = value;
      await page.locator('.js-api-import-fetch').click();
      await expect(page.locator('.js-api-import-message')).toContainText('cannot preserve their visibility');
      await expect(page.locator('#import-textarea')).toHaveCount(0);
    }
    security = null;
    await page.locator('.js-api-import-fetch').click();
    await expect(page.locator('#import-textarea')).toHaveValue(/Visibility test issue/);
    await page.locator('.js-jira-back').click();
    await page.locator('#api-import-url').fill(url);
    await page.locator('#api-import-token').fill('jira-visibility-fixture');
    await page.locator('.js-api-import-list').click();
    await page.locator('.js-api-import-item').selectOption({ label: 'Visibility project' });
    security = undefined;
    includeSnapshot = true;
    await page.locator('.js-api-import-fetch').click();
    await expect(page.locator('#import-textarea')).toHaveValue(/"security":null/);
    expect(verificationRequests).toBe(1);
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    expect(db.findOne('cards', { boardId, title: '[DEMO-1] Visibility test issue' })).toBeTruthy();
  } finally {
    await new Promise(resolve => upstream.close(resolve));
    if (boardId) db.cleanup({ boardIds: [boardId] });
  }
});

test('Jira Data Center live import and Sync verify omitted issue security', async ({ loggedInPage: page }) => {
  const { WEKAN_LIVE_JIRA_URL: url, WEKAN_LIVE_JIRA_TOKEN: token, WEKAN_LIVE_JIRA_PROJECT: project } = process.env;
  test.skip(!url || !token || !project, 'Set the Jira Data Center live-test URL, token and project.');
  let boardId;
  let listId;
  try {
    await navigateInApp(page, '/import/jira');
    await page.locator('.js-jira-dc').check();
    for (const toggle of await page.locator('.js-import-part-toggle').all()) {
      const wanted = await toggle.getAttribute('data-field') === 'description';
      const checked = await toggle.locator('.materialCheckBox').evaluate(element => element.classList.contains('is-checked'));
      if (wanted !== checked) await toggle.click();
    }
    await page.locator('#api-import-url').fill(url);
    await page.evaluate(value => {
      const input = document.querySelector('#api-import-token');
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }, token);
    await page.locator('.js-api-import-list').click();
    await page.locator('.js-api-import-item').selectOption(project);
    await page.locator('.js-api-import-fetch').click();
    await expect(page.locator('#import-textarea')).not.toHaveValue('');
    const data = JSON.parse(await page.locator('#import-textarea').inputValue());
    expect(data.issues.length).toBeGreaterThan(0);
    expect(data.issues.every(issue => issue.fields.security === null)).toBe(true);
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    expect(db.countDocuments('cards', { boardId })).toBeGreaterThan(0);
    listId = db.findOne('lists', { boardId })._id;
    const result = await page.evaluate(async ({ listId, url, token, project }) => {
      await Meteor.callAsync('setListSyncSource', listId,
        { type: 'jira', url, token, projectKey: project, fields: ['title'] });
      return Meteor.callAsync('syncListNow', listId);
    }, { listId, url, token, project });
    expect(result.error).toBeUndefined();
  } finally {
    if (listId) db.deleteMany('listSyncCredentials', { listId });
    if (boardId) db.cleanup({ boardIds: [boardId] });
  }
});

test('Jira Data Center live import refuses restricted comments and worklogs', async ({ loggedInPage: page }) => {
  const { WEKAN_LIVE_JIRA_URL: url, WEKAN_LIVE_JIRA_TOKEN: token, WEKAN_LIVE_JIRA_PROJECT: project,
    WEKAN_LIVE_JIRA_MUTATION: mutation } = process.env;
  test.skip(!url || !token || !project || mutation !== '1',
    'Set the live Jira test variables and WEKAN_LIVE_JIRA_MUTATION=1 for disposable issue tests.');
  const origin = new URL(url);
  if (!['http:', 'https:'].includes(origin.protocol) || !['127.0.0.1', 'localhost', '[::1]'].includes(origin.hostname) ||
      origin.username || origin.password) throw new Error('The Jira mutation test requires a loopback URL.');
  const jira = async (path, method = 'GET', body) => {
    const response = await fetch(new URL(path, origin), {
      method,
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', 'Content-Type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (!response.ok) throw new Error(`Jira fixture ${method} failed with status ${response.status}`);
    return response.status === 204 ? null : response.json();
  };
  let issueId;
  try {
    const metadata = await jira(`/rest/api/2/project/${encodeURIComponent(project)}`);
    const issueType = metadata.issueTypes?.find(item => item.name === 'Task' && !item.subtask);
    if (!issueType?.id) throw new Error('The Jira test project needs a Task issue type.');
    const created = await jira('/rest/api/2/issue', 'POST', { fields: {
      project: { key: project }, issuetype: { id: issueType.id }, summary: `WeKan visibility test ${Date.now()}`,
    } });
    if (!/^[1-9]\d*$/.test(created.id || '')) throw new Error('Jira did not return a valid test issue ID.');
    issueId = created.id;
    const comment = await jira(`/rest/api/2/issue/${issueId}/comment`, 'POST', {
      body: 'Restricted test comment', visibility: { type: 'role', value: 'Administrators' },
    });
    expect(comment.visibility).toMatchObject({ type: 'role', value: 'Administrators' });
    const before = db.countDocuments('boards', {});
    await navigateInApp(page, '/import/jira');
    await page.locator('.js-jira-dc').check();
    for (const toggle of await page.locator('.js-import-part-toggle').all()) {
      const wanted = ['description', 'comments', 'dates'].includes(await toggle.getAttribute('data-field'));
      const checked = await toggle.locator('.materialCheckBox').evaluate(element => element.classList.contains('is-checked'));
      if (wanted !== checked) await toggle.click();
    }
    await page.locator('#api-import-url').fill(url);
    await page.evaluate(value => {
      const input = document.querySelector('#api-import-token');
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }, token);
    await page.locator('.js-api-import-list').click();
    await page.locator('.js-api-import-item').selectOption(project);
    await page.locator('.js-api-import-fetch').click();
    await expect(page.locator('.js-api-import-message')).toContainText('cannot preserve their visibility');
    await expect(page.locator('#import-textarea')).toHaveCount(0);
    expect(db.countDocuments('boards', {})).toBe(before);

    await jira(`/rest/api/2/issue/${issueId}/comment/${encodeURIComponent(comment.id)}`, 'DELETE');
    const worklog = await jira(`/rest/api/2/issue/${issueId}/worklog`, 'POST', {
      comment: 'Restricted test worklog', timeSpentSeconds: 60,
      started: new Date().toISOString().replace('Z', '+0000'),
      visibility: { type: 'role', value: 'Administrators' },
    });
    expect(worklog.visibility).toMatchObject({ type: 'role', value: 'Administrators' });
    const result = await page.evaluate(async ({ url, token, project }) => {
      try {
        await Meteor.callAsync('apiImportFetch', 'jira', { url, token }, project, ['description', 'comments', 'dates']);
        return null;
      } catch (error) {
        return error.reason || error.message;
      }
    }, { url, token, project });
    expect(result).toContain('cannot preserve their visibility');
    expect(db.countDocuments('boards', {})).toBe(before);
  } finally {
    if (issueId) await jira(`/rest/api/2/issue/${issueId}`, 'DELETE');
  }
});

test('Jira Data Center API imports project role descriptions without copying actors', async ({ loggedInPage: page, request, user }) => {
  const role = { id: 20, name: 'Release reviewers', description: 'Review releases' };
  const path = '/rest/api/2/project/84';
  const upstream = http.createServer((req, res) => {
    if (req.headers.authorization !== 'Bearer jira-role-fixture') return res.writeHead(401).end();
    const pathname = new URL(req.url, 'http://localhost').pathname;
    const documents = {
      '/rest/api/2/search': { total: 0, startAt: 0, issues: [] },
      '/rest/api/2/project/DEMO': { id: '84', key: 'DEMO', name: 'Data Center' },
      [path + '/role']: { [role.name]: path + '/role/20' },
      [path + '/role/20']: { ...role, self: path + '/role/20', actors: [{ name: 'private identity' }] },
    };
    const body = documents[pathname];
    res.writeHead(body ? 200 : 404, { 'Content-Type': 'application/json' }).end(JSON.stringify(body || {}));
  });
  const url = await listenReachable(upstream);
  let boardId;
  try {
    boardId = await page.evaluate(async (url) => {
      const fields = ['description', 'people'];
      const doc = await Meteor.callAsync('apiImportFetch', 'jira', { url, token: 'jira-role-fixture' }, 'DEMO', fields);
      return Meteor.callAsync('importBoard', doc, { membersMode: 'me', importFields: fields }, 'jira');
    }, url);
    const expected = [{ ...role, id: '20' }];
    expect(db.findOne('boards', { _id: boardId }).jiraProjectIdentity.roles).toEqual(expected);
    const result = await request.get(`/api/boards/${boardId}/export/jira?authToken=${encodeURIComponent(user.token)}&fields=description`);
    expect(result.ok()).toBe(true);
    expect((await result.json()).board.projectIdentity.roles).toEqual(expected);
  } finally {
    upstream.close();
    if (boardId) db.cleanup({ boardIds: [boardId] });
  }
});

test('OpenProject API exports the selected hierarchy branch when leaf labels repeat', async ({ boardPage: page, board }) => {
  const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  const choice = db.uid('op-export-hierarchy');
  const itemPath = id => '/api/v3/custom_field_items/' + id;
  db.insertOne('customFields', { _id: choice, boardIds: [board.boardId], name: 'External area', type: 'dropdown',
    settings: { dropdownItems: [
      { _id: 'p', name: 'Engineering', openProjectHref: itemPath(72) },
      { _id: 'c', name: 'Review', openProjectHref: itemPath(73), openProjectParentHref: itemPath(72) },
      { _id: 'p2', name: 'Product', openProjectHref: itemPath(74) },
      { _id: 'c2', name: 'Review', openProjectHref: itemPath(75), openProjectParentHref: itemPath(74) },
    ] } });
  db.updateOne('cards', { _id: card._id }, { $push: { customFields: { _id: choice, value: 'c2' } } });
  await new BoardPage(page).clickCard(card.listId, card.title);
  const cardPage = new CardPage(page);
  await cardPage.waitForOpen();
  const field = cardPage.root.locator('.card-details-item-customfield').filter({ hasText: 'External area' });
  await expect(field.locator('a.js-edit-card-custom-field-value')).toHaveText('Product › Review');
  await field.locator('a.js-edit-card-custom-field-value').click();
  const select = field.locator('select');
  await expect(select.locator('option[value="c"]')).toHaveText('↳ Engineering › Review');
  await expect(select.locator('option[value="c2"]')).toHaveText('↳ Product › Review');
  await select.selectOption('c');
  await field.locator('button[type="submit"]').click();
  await expect.poll(() => db.getCard(card._id).customFields.find(item => item._id === choice)?.value).toBe('c');
  await expect(field.locator('a.js-edit-card-custom-field-value')).toHaveText('Engineering › Review');
  const create = '/api/v3/projects/7/work_packages';
  const catalog = '/api/v3/custom_fields/9/items?project=7';
  const sent = [];
  const item = (id, label, parent) => ({ label, _links: {
    self: { href: itemPath(id) }, ...(parent ? { parent: { href: itemPath(parent) } } : {}),
  } });
  const elements = [item(5, 'Engineering'), item(6, 'Product'), item(7, 'Review', 5), item(8, 'Review', 6)];
  const server = http.createServer(async (request, response) => {
    const reply = (status, data) => response.writeHead(status, { 'Content-Type': 'application/hal+json' }).end(JSON.stringify(data));
    if (request.url === catalog) return reply(200, { _type: 'Collection', total: elements.length, _embedded: { elements } });
    if ([create, create + '/form'].includes(request.url) && request.method === 'POST') {
      let raw = '';
      for await (const chunk of request) raw += chunk;
      const body = JSON.parse(raw);
      if (request.url.endsWith('/form')) return reply(200, { _type: 'Form', _embedded: { schema: {
        customField9: { name: 'External area', type: 'CustomField::Hierarchy::Item', writable: true,
          _links: { allowedValues: { href: catalog } } },
      }, payload: body } });
      sent.push(body._links);
      return reply(201, { _type: 'WorkPackage', id: 21, _links: body._links });
    }
    return reply(404, { _type: 'Error' });
  });
  const url = await listenReachable(server);
  try {
    const result = await page.evaluate(({ boardId, cardId, url }) => Meteor.callAsync('apiExportOpenProject',
      boardId, { cardId }, { url, token: 'fixture-token' }, '7', ['title', 'custom-fields']),
    { boardId: board.boardId, cardId: card._id, url });
    expect(result.created).toEqual([{ cardId: card._id, id: 21 }]);
    expect(result.skippedWorkFields).toBeUndefined();
    expect(sent).toEqual([{ customField9: { href: itemPath(7) } }]);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test('OpenProject API export reads saved same-name label IDs from the card', async ({ boardPage: page, board }) => {
  const workspace = '/api/v3/workspaces/7/labels';
  const create = '/api/v3/projects/7/work_packages';
  const labels = [8, 9].map(id => ({ id, href: '/api/v3/labels/' + id, title: 'Urgent' }));
  const posted = [];
  const server = http.createServer(async (request, response) => {
    const path = new URL(request.url, 'http://localhost').pathname;
    const send = (status, data) => response.writeHead(status, { 'Content-Type': 'application/hal+json' }).end(JSON.stringify(data));
    if (request.method === 'GET' && path === workspace) {
      return send(200, { _type: 'Collection', offset: 1, total: labels.length, _embedded: {
        elements: labels.map(({ id, href, title }) => ({ _type: 'Label', id, name: title, _links: { self: { href } } })),
      } });
    }
    if (request.method !== 'POST' || ![create, create + '/form'].includes(path)) return send(404, {});
    let body = '';
    for await (const chunk of request) body += chunk;
    const payload = JSON.parse(body);
    if (path === create + '/form') {
      return send(200, { _type: 'Form', _embedded: { payload, validationErrors: {}, schema: {
        labels: { writable: true, _links: { allowedValues: { href: workspace } } },
      } } });
    }
    posted.push(payload);
    return send(201, { _type: 'WorkPackage', id: 21, ...payload });
  });
  const url = await listenReachable(server);
  try {
    const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
    const field = db.uid('source-labels');
    const baseline = JSON.stringify(labels.map(({ href, title }) => ({ href, title })));
    db.insertOne('customFields', { _id: field, boardIds: [board.boardId], name: 'OpenProject source labels', type: 'text' });
    db.updateOne('boards', { _id: board.boardId }, { $set: { labels: [
      { _id: 'urgent', name: 'OpenProject label: Urgent', color: 'red' },
    ] } });
    db.updateOne('cards', { _id: card._id }, { $set: {
      labelIds: ['urgent'], customFields: [{ _id: field, value: baseline }],
      syncSourceType: 'openproject', syncSourceKey: JSON.stringify(['openproject', url, '7']),
      syncLastSource: { labelReferences: baseline, labelReferencesMapping: JSON.stringify([field, 'labelReferences', 'text']) },
    } });
    await page.evaluate(({ boardId, cardId, url }) => Meteor.callAsync('apiExportOpenProject', boardId, { cardId },
      { url, token: 'fixture' }, '7', ['labels', 'custom-fields']), { boardId: board.boardId, cardId: card._id, url });
    expect(posted).toEqual([{ subject: 'Alpha Card', _links: { labels: labels.map(({ href }) => ({ href })) } }]);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test('Tasks.org CalDAV imports tasks and syncs changes by UID without archiving hidden tasks', async ({ page, user, board }) => {
  const path = '/user/chores/';
  const username = 'fixture-user', token = ' fixture-password ';
  const headers = 'Basic ' + Buffer.from(username + ':' + token).toString('base64');
  let title = 'Parent task', hidden = false, completed = false;
  let duration = 'P1D';
  const writes = new Map();
  const task = (...properties) => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'BEGIN:VTODO',
    ...properties, 'END:VTODO', 'END:VCALENDAR'].join('\r\n');
  const response = (name, ics) => `<D:response><D:href>${path}${name}.ics</D:href><D:propstat><D:prop><C:calendar-data><![CDATA[${ics}]]></C:calendar-data></D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response>`;
  const server = http.createServer(async (req, res) => {
    if (req.headers.authorization !== headers) return res.writeHead(401).end();
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks).toString('utf8');
    if (req.method === 'PUT' && req.url.startsWith(path)) {
      if (req.headers['if-none-match'] !== '*' || !req.headers['content-type']?.startsWith('text/calendar')) {
        return res.writeHead(400).end();
      }
      if (writes.has(req.url)) return res.writeHead(412).end();
      writes.set(req.url, body);
      return res.writeHead(201).end();
    }
    if (req.url !== path || req.method !== 'REPORT' || req.headers.depth !== '1' ||
        !body.startsWith('<C:calendar-query')) return res.writeHead(400).end();
    const dates = completed ? ['STATUS:COMPLETED'] : [
      'DTSTART;TZID=Europe/Helsinki:20261214T150000', 'DURATION:' + duration,
      'RRULE:FREQ=WEEKLY', 'EXDATE;TZID=Europe/Helsinki:20261221T150000',
    ];
    const rows = [response('parent', task('UID:cal-parent', 'SUMMARY:' + title, ...dates))];
    if (!hidden) rows.push(response('child', task('UID:cal-child', 'SUMMARY:Child task', 'RELATED-TO:cal-parent')));
    res.writeHead(207, { 'Content-Type': 'application/xml' }).end(
      '<D:multistatus xmlns:D="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav">' + rows.join('') + '</D:multistatus>');
  });
  const url = await listenReachable(server) + path;
  const listId = board.listIds[0];
  const call = (name, ...args) => page.evaluate(async ({ name, args }) => {
    try { return await Meteor.callAsync(name, ...args); }
    catch (error) { throw new Error(error.reason || error.message); }
  }, { name, args });
  let importedBoardId;
  try {
    await loginWithToken(page, user.id, user.token);
    await openBoard(page, board.boardId, board.slug);
    const credentials = { url, username, token };
    expect(await call('apiImportList', 'tasksorgcaldav', credentials)).toEqual([{ id: 'calendar', name: 'chores' }]);
    const document = await call('apiImportFetch', 'tasksorgcaldav', credentials, 'calendar');
    expect(JSON.stringify(document)).not.toContain(token);
    importedBoardId = await call('importBoard', document, { membersMode: 'me' }, 'tasksorgcaldav');
    const imported = db.findOne('cards', { boardId: importedBoardId, title });
    expect(new Date(imported.dueAt).toISOString()).toBe('2026-12-15T13:00:00.000Z');
    expect(imported.recurrenceInterval ?? 'none').toBe('none');

    await new BoardPage(page).openSidebar();
    await page.locator('.board-sidebar .js-open-board-menu').click();
    await page.locator('.js-pop-over .js-open-board-sync').click();
    const settings = page.locator('form.js-configure-board-sync');
    await settings.locator('..').locator('summary').click();
    await settings.locator('select[name="type"]').selectOption('tasksorgcaldav');
    const login = settings.locator('[name="username"][required]');
    await expect(login).toBeVisible();
    await settings.locator('[name="url"]').fill(url);
    await login.fill(username);
    await settings.locator('[name="token"]').fill(token);
    await expect(settings.locator('[name="url"]')).toHaveValue(url);
    await expect(login).toHaveValue(username);
    await settings.locator('.js-board-sync-find-lists').click();
    await expect(settings.locator('#board-sync-source-lists option[value="calendar"]')).toHaveAttribute('label', 'chores');
    await settings.locator('[data-list-id="' + listId + '"]').fill('calendar');
    await settings.locator('[type="submit"]').click();
    await expect.poll(() => db.findOne('lists', { _id: listId })?.syncSource?.type).toBe('tasksorgcaldav');
    expect(db.findOne('lists', { _id: listId }).syncSource).toMatchObject({ projectKey: 'calendar' });
    await call('setListSyncSource', listId, { url, type: 'tasksorgcaldav', projectKey: 'calendar',
      fields: ['title', 'dueDate', 'dueComplete', 'subtasks'] });
    expect(await call('syncListNow', listId)).toMatchObject({ created: 2 });
    const parent = db.findOne('cards', { listId, syncExternalId: 'cal-parent' });
    const child = db.findOne('cards', { listId, syncExternalId: 'cal-child' });
    expect(new Date(parent.dueAt).toISOString()).toBe('2026-12-15T13:00:00.000Z');
    expect(child.parentId).toBe(parent._id);
    duration = 'P2D';
    expect((await call('syncListNow', listId)).error).toBeFalsy();
    const rescheduled = db.findOne('cards', { _id: parent._id });
    expect(new Date(rescheduled.dueAt).toISOString()).toBe('2026-12-16T13:00:00.000Z');
    duration = 'P0D';
    expect((await call('syncListNow', listId)).error).toMatch(/invalid task duration/);
    const unchanged = db.findOne('cards', { _id: parent._id });
    expect(new Date(unchanged.dueAt).toISOString()).toBe('2026-12-16T13:00:00.000Z');
    title = 'Renamed in CalDAV';
    hidden = true;
    completed = true;
    expect((await call('syncListNow', listId)).error).toBeFalsy();
    const updated = db.findOne('cards', { _id: parent._id });
    expect(updated).toMatchObject({ title, dueComplete: true });
    expect(updated.dueAt).toBeFalsy();
    expect(db.findOne('cards', { _id: child._id })).toMatchObject({ archived: false, parentId: parent._id });

    const scope = { cardId: parent._id };
    expect(await call('apiExportListTasksOrgCalDav', board.boardId, scope, credentials)).toEqual([
      { id: 'calendar', name: 'chores' },
    ]);
    const result = await call('apiExportTasksOrgCalDav', board.boardId, scope, credentials, 'calendar', ['title', 'dates']);
    expect(result.created).toEqual([{ cardId: parent._id, id: expect.stringMatching(/^wekan-[a-f0-9]{64}@wekan$/) }]);
    expect([...writes.values()]).toHaveLength(1);
    expect([...writes.values()][0]).toContain('SUMMARY:Renamed in CalDAV\r\nSTATUS:COMPLETED');
    const retry = await call('apiExportTasksOrgCalDav', board.boardId, scope, credentials, 'calendar', ['title', 'dates']);
    expect(retry).toMatchObject({ created: [], stoppedAt: parent._id, status: 412, outcome: 'rejected' });
    expect(writes.size).toBe(1);
  } finally {
    if (importedBoardId) db.deleteMany('boards', { _id: importedBoardId });
    await new Promise(resolve => server.close(resolve));
  }
});

test('Planka repeat import fills missing files and card details without duplicating local data', async ({ loggedInPage: page }) => {
  const downloads = [];
  const username = 'planka-' + db.uniqueSuffix();
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
  let backgrounds = 0;
  let retry = false;
  const server = http.createServer((req, res) => {
    res.setHeader('Content-Type', 'application/json');
    const json = data => res.end(JSON.stringify(data));
    if (req.url === '/api/access-tokens') return json({ item: 'test-session' });
    if (req.url === '/api/access-tokens/me') return json({});
    if (req.url === '/api/projects') return json({ items: [], included: { boards: [{ id: 'B', name: 'Files' }] } });
    if (req.url === '/api/projects/P') return json({ included: { backgroundImages: [
      { id: 'img', url: 'https://other.invalid/background-images/bg/original.png' },
    ] } });
    if (req.url === '/background-images/bg/original.png' && req.headers.cookie === 'accessToken=test-session') {
      backgrounds++;
      res.setHeader('Content-Type', 'image/png');
      return res.end(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64'));
    }
    if (req.url === '/api/boards/B/actions') return json({ items: [
      { id: 'act', type: 'createCard', cardId: 'C', createdAt: '2025-01-02', data: { list: { id: 'L' } } },
    ] });
    if (req.url === '/api/boards/B') return json({ item: { id: 'B', name: 'Files', projectId: 'P' }, included: {
      projects: [{ id: 'P', name: 'Project', backgroundType: 'image', backgroundImageId: 'img' }],
      users: [{ id: 'U', username }],
      cardMemberships: [{ cardId: 'C', userId: 'U' }],
      lists: [{ id: 'L', name: 'Todo' }],
      cards: [{ id: 'C', listId: 'L', name: 'Original', coverAttachmentId: 'second', description: retry ? 'New detail' : '' },
        ...(retry ? [{ id: 'D', listId: 'L', name: 'Original', commentsTotal: 0 }] : [])],
      taskLists: [{ id: 'T', cardId: 'C', name: 'Steps' }, { id: 'E', cardId: 'C', name: 'Empty' }],
      tasks: [{ id: 'I', taskListId: 'T', name: 'Check', isCompleted: true, linkedCardId: 'D' }],
      attachments: ['first', 'second'].map(id => ({ id, cardId: 'C', name: 'same.png', type: 'file',
        data: { url: 'https://other.invalid/file.png', size: png.length } })),
    } });
    if (req.url === '/api/cards/C/comments') return json({ items: [{ id: 'N', text: 'Note' }] });
    const file = req.url.match(/^\/attachments\/(first|second)\/download\/file$/);
    if (file && req.headers.cookie === 'accessToken=test-session') {
      downloads.push(file[1]);
      if (retry || file[1] === 'first') {
        res.setHeader('Content-Type', 'image/png');
        return res.end(png);
      }
    }
    res.writeHead(404);
    res.end();
  });
  const url = await listenReachable(server);
  let boardId;
  try {
    await navigateInApp(page, '/import/planka');
    await page.locator('.js-method-api').check();
    await page.locator('#api-import-url').fill(url);
    await page.locator('#api-import-username').fill('reader');
    await page.locator('#api-import-password').fill('fixture');
    await page.locator('.js-api-import-list').click();
    await page.locator('.js-planka-board').check();
    await page.locator('.js-api-import-fetch').click();
    await expect(page.locator('#import-textarea')).toHaveValue(/same.png/);
    await expect(page.locator('#api-import-password')).toHaveValue('');
    await page.locator('.js-import-members-mode[data-mode="username"]').click();
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    const card = db.findOne('cards', { boardId, syncExternalId: 'C' });
    const files = () => db.find('attachments', { 'meta.cardId': card._id }).map(row => row.meta.plankaId).sort();
    expect(files()).toEqual(['first']);
    expect(card.coverId).toBeFalsy();
    const placeholder = db.findOne('users', { importUsernames: username });
    expect(placeholder).toMatchObject({ loginDisabled: true, username: username + '-1' });
    expect(card.members).toContain(placeholder._id);
    db.updateOne('cards', { _id: card._id }, { $set: { title: 'Local edit' } });
    db.deleteOne('checklistItems', { cardId: card._id });
    retry = true;
    for (let attempt = 0; attempt < 2; attempt++) {
      const [result] = await page.evaluate(url => Meteor.callAsync('apiImportProjects', 'planka',
        { url, username: 'reader', password: 'fixture' }, ['B'], [], 'username'), url);
      expect(result.boardId).toBe(boardId);
      expect(db.find('users', { importUsernames: username })).toHaveLength(1);
      expect(files()).toEqual(['first', 'second']);
      const cover = db.findOne('attachments', { 'meta.cardId': card._id, 'meta.plankaId': 'second' });
      expect(db.findOne('cards', { _id: card._id }).coverId).toBe(cover._id);
      if (!attempt) db.updateOne('cards', { _id: card._id }, { $set: { coverId: '' } });
      expect(db.find('cards', { boardId })).toHaveLength(2);
      expect(db.findOne('cards', { _id: card._id })).toMatchObject({ title: 'Local edit', description: 'New detail' });
      expect(db.find('checklists', { boardId })).toHaveLength(2);
      expect(db.findOne('checklistItems', { boardId }).linkedCardId).toBe(db.findOne('cards', { boardId, syncExternalId: 'D' })._id);
      expect(db.find('activities', { boardId, activityType: 'createCard' })).toHaveLength(1);
      const background = db.findOne('attachments', { 'meta.boardId': boardId, 'meta.source': 'board-background' });
      const board = db.findOne('boards', { _id: boardId });
      expect(board.backgroundImageId).toBe(background._id);
      expect(await page.evaluate(async url => {
        const image = new Image();
        image.src = url;
        await image.decode();
        return image.naturalWidth;
      }, board.backgroundImageURL)).toBe(1);
      expect(backgrounds).toBe(1);
      for (const collection of ['lists', 'swimlanes', 'checklistItems', 'card_comments']) {
        expect(db.find(collection, { boardId })).toHaveLength(1);
      }
    }
    expect(downloads).toEqual(['first', 'second', 'second']);
  } finally {
    server.close();
    db.deleteMany('users', { importUsernames: username, authenticationMethod: 'imported' });
    if (boardId) db.cleanup({ boardIds: [boardId] });
  }
});

test('Planka interrupted downloads resume at the next byte and cancellation keeps completed records', async ({ loggedInPage: page }) => {
  test.setTimeout(120000);
  const requests = [];
  let lists = 0;
  let finish = false;
  const server = http.createServer((req, res) => {
    res.setHeader('Content-Type', 'application/json');
    const json = data => res.end(JSON.stringify(data));
    if (req.url === '/api/access-tokens') return json({ item: 'test-session' });
    if (req.url === '/api/access-tokens/me') return json({});
    if (req.url === '/api/projects') {
      if (!lists++) { res.writeHead(504); return res.end(); }
      return json({ items: [], included: { boards: [{ id: 'B', name: 'Interrupted' }] } });
    }
    if (req.url === '/api/boards/B/actions') return json({ items: [] });
    if (req.url === '/api/boards/B') return json({ item: { id: 'B', name: 'Interrupted' }, included: {
      lists: [{ id: 'L', name: 'Todo' }], taskLists: [], tasks: [],
      cards: [{ id: 'C', listId: 'L', name: 'Transfer', commentsTotal: 0 }],
      attachments: ['first', 'second'].map(id => ({ id, cardId: 'C', name: id + '.txt', type: 'file', data: { size: 6 } })),
    } });
    const file = req.url.match(/^\/attachments\/(first|second)\/download\/file$/);
    if (!file) { res.writeHead(404); return res.end(); }
    requests.push([file[1], req.headers.range]);
    res.setHeader('Content-Type', 'text/plain');
    if (finish) return res.end('abcdef');
    if (req.headers.range === 'bytes=3-') {
      res.writeHead(206, { 'Content-Range': 'bytes 3-5/6' });
      if (file[1] === 'second') return res.write('d');
      return res.end('def');
    }
    res.writeHead(200, { 'Content-Length': 6 });
    res.write('abc');
    if (requests.length === 1) setTimeout(() => res.destroy(), 400);
    // Otherwise stall until Pause or Cancel aborts the request.
  });
  const url = await listenReachable(server);
  let boardId;
  try {
    await navigateInApp(page, '/import/planka');
    await page.locator('.js-method-api').check();
    await page.locator('#api-import-url').fill(url);
    await page.locator('#api-import-username').fill('reader');
    await page.locator('#api-import-password').fill('fixture');
    await page.locator('.js-api-import-list').click();
    await expect(page.locator('.js-planka-retry')).toBeVisible();
    await page.locator('.js-api-import-item').selectOption('B');
    expect(lists).toBe(2);
    await page.locator('.js-api-import-projects').click();
    await page.locator('.js-planka-retry').click();
    await expect(page.locator('.js-planka-transfer')).toContainText('second.txt');
    await page.locator('.js-planka-pause').click();
    await expect(page.locator('.js-planka-resume')).toBeVisible();
    expect(requests).toEqual([['first', undefined], ['first', 'bytes=3-'], ['second', undefined]]);
    const file = db.findOne('attachments', { 'meta.plankaId': 'first', name: 'first.txt' });
    boardId = file.meta.boardId;
    expect(file.size).toBe(6);
    await page.locator('.js-planka-resume').click();
    await expect.poll(() => requests.at(-1)).toEqual(['second', 'bytes=3-']);
    await page.locator('.js-planka-cancel').click();
    await expect(page.locator('.js-planka-transfer')).toHaveCount(0);
    finish = true;
    await page.locator('#api-import-password').fill('fixture');
    await page.locator('.js-api-import-projects').click();
    await expect(page.locator('.js-import-many-open-board')).toBeVisible();
    expect(requests.at(-1)).toEqual(['second', undefined]);
    expect(requests).toHaveLength(5);
    expect(db.find('cards', { boardId })).toHaveLength(1);
    expect(db.find('attachments', { 'meta.boardId': boardId })).toHaveLength(2);
  } finally {
    server.closeAllConnections();
    server.close();
    if (boardId) db.cleanup({ boardIds: [boardId] });
  }
});

test('import picker groups methods and discards stale files and credentials', async ({ loggedInPage: page }) => {
  await navigateInApp(page, '/import');
  const source = key => page.locator(`.js-select-import-source[data-source="${key}"]`);
  for (const key of ['mondayapi', 'teamworkapi', 'tasksorgcaldav', 'wordpressjson', 'businessmapapi']) {
    await expect(source(key)).toHaveCount(0);
  }
  const heading = key => source(key).locator('xpath=../preceding-sibling::li[@class="import-source-group"][1]');
  const kanban = await heading('kanboard').textContent();
  for (const key of ['planka', 'kanbanflow']) {
    await expect(heading(key)).toHaveText(kanban);
  }
  await source('monday').click();
  const api = page.locator('.js-method-api');
  const file = page.locator('.js-method-file');
  await expect(api).not.toBeChecked();
  await expect(file).not.toBeChecked();
  await expect(page.locator('.js-import-file, .js-api-import-field')).toHaveCount(0);
  await file.check();
  await expect(page.locator('#import-file')).toHaveAttribute('accept', '.xlsx');
  await page.locator('#import-file').setInputFiles({ name: 'board.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from('test') });
  await api.check();
  await expect(page.locator('input[type=file], .import-attachment-auth, #import-textarea')).toHaveCount(0);
  await page.locator('#api-import-token').fill('transient');
  await file.check();
  await expect(page.locator('#import-file')).toBeEmpty();
  await expect(page.locator('.js-api-import-field')).toHaveCount(0);
  await api.check();
  await expect(page.locator('#api-import-token')).toBeEmpty();
  await source('tasksorg').click();
  await expect(page.locator('.import-method')).toContainText('CalDAV');
  await api.check();
  await expect(page.locator('.js-api-import-list')).toBeVisible();
  await source('wordpress').click();
  await file.check();
  await expect(page.locator('#import-file')).toHaveAttribute('accept', '.xml');
  await api.check();
  await expect(page.locator('#import-file')).toHaveAttribute('accept', '.json');
  await source('github').click();
  await api.check();
  await expect(page.locator('#github-org-owner')).toBeVisible();
  await expect(page.locator('#import-file')).toHaveCount(0);
  await file.check();
  await expect(page.locator('#github-org-owner')).toHaveCount(0);
  await expect(page.locator('#import-file')).toBeVisible();
});

test('Sandstorm Radicale selects one backup type and clears the old ZIP', async ({ loggedInPage: page }) => {
  await navigateInApp(page, '/import');
  const source = page.locator('.js-select-import-source[data-source^="sandstormradicale"]');
  await expect(source).toHaveText('Radicale');
  await source.click();
  const calendar = page.getByRole('radio', { name: 'Calendar', exact: true });
  const contacts = page.getByRole('radio', { name: 'Address Book', exact: true });
  await expect(calendar).toBeVisible();
  await expect(contacts).toBeVisible();
  const file = page.locator('#import-file');
  await expect(file).toHaveCount(0);
  await calendar.check();
  await expect(page).toHaveURL(/\/import\/sandstormradicalecalendar$/);
  await expect(file).toHaveAttribute('accept', '.zip');
  await file.setInputFiles({ name: 'calendar.zip', mimeType: 'application/zip', buffer: Buffer.from('test') });
  await contacts.check();
  await expect(page).toHaveURL(/\/import\/sandstormradicalecontacts$/);
  await expect(file).toBeEmpty();
  await expect(file).toHaveAttribute('accept', '.zip');
  await expect(page.locator('label[for="import-textarea"]')).toContainText('Radicale address book');
  await page.goBack();
  await expect(calendar).toBeChecked();
  await expect(page.locator('label[for="import-textarea"]')).toContainText('Radicale calendar');
});

test('import picker alphabetizes the visible products under each heading', async ({ loggedInPage: page }) => {
  await navigateInApp(page, '/import');
  const groups = await page.locator('.import-source-list').evaluate(list => {
    const result = [];
    for (const row of list.children) {
      if (row.matches('.import-source-group')) result.push([]);
      else result.at(-1).push(row.querySelector('span').textContent.trim());
    }
    return result;
  });
  expect(groups.length).toBeGreaterThan(5);
  const collator = new Intl.Collator('en', { sensitivity: 'base', numeric: true });
  for (const names of groups) {
    expect(names.length).toBeGreaterThan(0);
    expect(names).toEqual([...names].sort(collator.compare));
  }
});

test('Confluence API export uses the selected space, card and fields', async ({ boardPage: page, board }) => {
  const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  await page.evaluate(source => {
    const call = Meteor.callAsync;
    const apply = Meteor.applyAsync;
    Meteor.callAsync = function (method, ...args) {
      if (method !== 'apiExportListConfluence') return call.call(this, method, ...args);
      return Promise.resolve([{ id: '32', name: 'Team' }]);
    };
    Meteor.applyAsync = function (method, args, options) {
      if (method !== 'apiExportConfluence') return apply.call(this, method, args, options);
      window.confluenceCall = [...args, options.noRetry];
      return Promise.resolve({ created: [{ id: '44' }] });
    };
    Popup.open('exportCard', { dataContext: source })({
      currentTarget: document.body, target: document.body, preventDefault() {}, stopPropagation() {},
    });
  }, card);
  const summary = page.getByText('Confluence API', { exact: true });
  await summary.click();
  const form = page.locator('details').filter({ has: summary }).locator('form');
  const credentials = { url: 'https://example.atlassian.net', username: 'test@example.org', token: 'fixture' };
  for (const [name, value] of Object.entries(credentials)) await form.locator('[name="' + name + '"]').fill(value);
  await form.locator('[value="list"]').click();
  await form.locator('[name="project"]').selectOption('32');
  await form.locator('[value="export"]').click();
  await expect(form.getByText('Completed 1')).toBeVisible();
  await expect(form.locator('[name="token"]')).toHaveValue('');
  expect(await page.evaluate(() => window.confluenceCall)).toEqual([
    board.boardId, { cardId: card._id, listId: card.listId }, credentials, '32', expect.arrayContaining(['title', 'description']), true,
  ]);
});

test('Confluence space reimport keeps local cards and adds only new pages', async ({ loggedInPage: page }) => {
  const boardIds = new Set();
  const importSpace = async doc => {
    const id = await page.evaluate(document => Meteor.callAsync('importBoard', document, {
      apiImportProject: '32', apiImportUrl: 'https://example.atlassian.net/wiki/spaces/TEAM', membersMode: 'me',
    }, 'confluence').catch(error => { throw new Error(error.reason || error.message || error.error); }), doc);
    boardIds.add(id);
    return id;
  };
  try {
    const doc = structuredClone(FETCHED.confluence);
    const boardId = await importSpace(doc);
    const guide = db.findOne('cards', { boardId, syncExternalId: '44' });
    expect(guide.syncSourceKey).toBe(JSON.stringify(['confluence', 'https://example.atlassian.net', '32']));
    expect(await page.evaluate(id => Meteor.callAsync('listSyncImportSource', id), guide.listId)).toEqual({
      type: 'confluence', url: 'https://example.atlassian.net', projectKey: '32', hasCredential: false,
    });
    db.updateOne('cards', { _id: guide._id }, { $set: { title: 'Local guide' } });
    doc.results.push({ ...doc.results[1], id: '46', title: 'Next' });
    expect(await importSpace(doc)).toBe(boardId);
    const cards = db.find('cards', { boardId });
    expect(cards.map(card => card.title).sort()).toEqual(['Local guide', 'Next', 'Setup']);
    expect(cards.find(card => card.title === 'Next').parentId).toBe(guide._id);
  } finally {
    db.cleanup({ boardIds: [...boardIds] });
  }
});

test('Confluence API selection offers the same sign-in to List Sync only by request', async ({ loggedInPage: page }) => {
  await navigateInApp(page, '/import');
  const source = page.locator('.js-select-import-source[data-source="confluence"]');
  await expect(source.locator('xpath=../preceding-sibling::li[@class="import-source-group"][1]')).toHaveText('Atlassian');
  await source.click();
  await page.locator('.js-method-api').check();
  await page.evaluate(data => {
    const call = Meteor.call;
    Meteor.call = function (method, ...args) {
      if (method === 'apiImportList') return args.at(-1)(null, [data.space]);
      if (method === 'apiImportFetch') return args.at(-1)(null, data);
      return call.call(this, method, ...args);
    };
  }, FETCHED.confluence);
  await page.locator('#api-import-url').fill('https://example.atlassian.net/wiki/spaces/TEAM');
  await page.locator('#api-import-username').fill('test@example.org');
  await page.locator('#api-import-token').fill('example-token');
  await page.locator('.js-api-import-list').click();
  await page.locator('.js-api-import-item').selectOption('32');
  const remember = page.locator('.js-api-import-remember-sync');
  await expect(remember).not.toBeChecked();
  await remember.check();
  await page.locator('.js-api-import-fetch').click();
  await expect(page.locator('#import-textarea')).toHaveValue(/Start here/);
  await expect(page.locator('#api-import-token')).toHaveValue('');
  await page.locator('.js-import-without-mapping').click();
  await waitForImportedBoard(page);
  const boardId = page.url().match(/\/b\/([^/]+)/)[1];
  try {
    const card = db.findOne('cards', { boardId, syncExternalId: '44' });
    const suggestion = await page.evaluate(id => Meteor.callAsync('listSyncImportSource', id), card.listId);
    expect(suggestion).toEqual({ type: 'confluence', projectKey: '32', url: 'https://example.atlassian.net', hasCredential: true });
    expect(JSON.stringify(db.findOne('boards', { _id: boardId }))).not.toContain('example-token');
  } finally {
    db.deleteMany('importSyncCredentials', { _id: boardId });
    db.cleanup({ boardIds: [boardId] });
  }
});
