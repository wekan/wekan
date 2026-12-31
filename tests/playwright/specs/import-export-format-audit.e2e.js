'use strict';
const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const { loginWithToken, navigateInApp, openBoard } = require('../helpers/auth');
const BoardPage = require('../pages/BoardPage');
const fs = require('node:fs');
const path = require('node:path');
const fixtures = path.resolve(__dirname, '../../fixtures/import-formats');
const expected = require('../../fixtures/import-formats/expectations.json');
const openProjectAncestors = [{ href: '/api/v3/work_packages/9', title: 'Source parent' }];
const allocatedPrincipals = [
  { href: '/api/v3/users/5', title: 'Visible allocation' },
  { href: 'urn:openproject-org:api:v3:undisclosed' },
];
const { selectFileMethod, waitForImportedBoard } = require('../helpers/import');
const sources = ['jira', 'kanboard', 'deck', 'openproject', 'github', 'gitlab', 'gitea', 'forgejo', 'asana', 'zenkit'];
const read = source => JSON.parse(fs.readFileSync(path.join(fixtures, `${source === 'zenkit' ? 'zenkit-adapter' : source}.json`)));

function exportRequest(page, url, user) {
  const request = new URL(url, page.url());
  request.searchParams.set('authToken', user.token);
  return page.request.get(request.href);
}

function exportFields(page, url, fields, user) {
  const request = new URL(url, page.url());
  request.searchParams.set('fields', fields);
  return exportRequest(page, request, user);
}

async function excludeExportFields(page, anchor, fields) {
  for (const field of fields) {
    const checkbox = page.locator(`.js-pop-over .js-export-field-toggle[data-field="${field}"]`);
    await expect(checkbox).toHaveAttribute('aria-checked', 'true');
    await checkbox.click();
    await expect.poll(async () => {
      const url = new URL(await anchor.getAttribute('href'), page.url());
      const selected = url.searchParams.get('fields');
      return Boolean(selected && !selected.split(',').includes(field));
    }).toBe(true);
  }
}

for (const source of sources) {
  test(`${source}: import adapter fixture text through the UI`, async ({ loggedInPage: page }, info) => {
    let boardId;
    try {
      await navigateInApp(page, `/import/${source}`);
      await selectFileMethod(page, source);
      await page.locator('#import-textarea').fill(JSON.stringify(read(source)));
      await page.locator('.js-import-without-mapping').click();
      await waitForImportedBoard(page);
      boardId = page.url().match(/\/b\/([^/]+)/)[1];
      const cards = db.find('cards', { boardId });
      expect(cards).toHaveLength(1);
      expect(cards[0].title).toContain(expected.title);
      for (const line of expected.description.split('\n')) expect(cards[0].description).toContain(line);
      await expect(page.locator('.minicard-title').first()).toContainText(expected.title);
      expect(new Date(cards[0].dueAt).toISOString().slice(0, 10)).toBe('2026-09-30');
      if (source !== 'openproject') {
        const board = db.findOne('boards', { _id: boardId });
        const labels = board.labels.filter(label => cards[0].labelIds.includes(label._id));
        expect(labels.map(label => label.name)).toContain(expected.label);
      }
      // Record full-content evidence rather than calling a title-only import lossless.
      await info.attach('preservation.json', { contentType: 'application/json', body: Buffer.from(JSON.stringify({
        source, cards: cards.length, comments: db.find('card_comments', { boardId }).length,
        attachments: db.find('attachments', { 'meta.boardId': boardId }).length,
        note: 'External adapters have incomplete comments/files coverage; see format audit.',
      }, null, 2)) });
    } finally { if (boardId) db.cleanup({ boardIds: [boardId] }); }
  });
  test(`${source}: malformed JSON and wrong document shapes are rejected`, async ({ loggedInPage: page }) => {
    await navigateInApp(page, `/import/${source}`);
    await selectFileMethod(page, source);
    await page.locator('#import-textarea').fill('{broken');
    await page.locator('.js-import-without-mapping').click();
    await expect(page.locator('.warning').first()).toBeVisible();
    const result = await page.evaluate(async source => {
      try { await Meteor.callAsync('importBoard', { unrelated: [] }, {}, source); return 'allowed'; }
      catch (e) { return e.error; }
    }, source);
    expect(result).toBe('invalid-import-format');
    await expect(page).toHaveURL(new RegExp(`/import/${source}$`));
  });
}

// What each external adapter now preserves beyond title/description/due/label,
// imported through the real UI and read back from the database.
// A comment by a person of an imported file is by their placeholder user (the
// default people choice, models/lib/importMembersMode.js): the text as written,
// and the person's name on the account - no longer a "name: " prefix.
function expectCommentsBy(comments, wanted) {
  expect(comments.map(c => c.text)).toEqual(wanted.map(([text]) => text));
  comments.forEach((comment, i) => {
    const author = db.findOne('users', { _id: comment.userId });
    expect(author && author.profile && author.profile.fullname).toBe(wanted[i][1]);
    expect(author.loginDisabled).toBe(true);
  });
}

const FIDELITY = {
  kanboard: {
    // The author is a placeholder user keeping the name (the default people
    // choice), not a prefix on the text.
    comments: [expected.comment], author: 'kanboard-user',
    checklistItems: [['Audit subtask done', true], ['Audit subtask open', false]],
    card: card => {
      expect(card.color).toBe('crimson');
      expect(card.spentTime).toBe(1.5);
      expect(new Date(card.startAt).toISOString()).toBe('2026-09-01T00:00:00.000Z');
      expect(card.archived).toBe(false);
    },
    labels: ['Audit category', 'priority:2'],
  },
  deck: {
    // The author is a placeholder user keeping the name (the default people
    // choice), not a prefix on the text.
    comments: [expected.comment], author: 'deck-user',
    checklistItems: [],
    card: card => {
      expect(new Date(card.createdAt).toISOString()).toBe('2026-09-01T00:00:00.000Z');
      expect(card.archived).toBe(false);
      expect(card.endAt).toBeFalsy();
    },
    labels: [expected.label],
  },
  openproject: {
    // The author is a placeholder user keeping the name (the default people
    // choice), not a prefix on the text.
    comments: [expected.comment], author: 'op-user',
    checklistItems: [],
    card: card => {
      expect(new Date(card.startAt).toISOString()).toBe('2026-09-01T00:00:00.000Z');
      expect(new Date(card.createdAt).toISOString()).toBe('2026-08-01T10:00:00.000Z');
      expect(card.spentTime).toBe(1.5);
      const fields = db.find('customFields', { boardIds: card.boardId });
      const byId = Object.fromEntries(fields.map(f => [f._id, f]));
      const values = Object.fromEntries(card.customFields.map(({ _id, value }) => {
        const field = byId[_id];
        const displayValue = field.type === 'dropdown' && value !== ''
          ? field.settings.dropdownItems.find(option => option._id === value)?.name
          : value;
        return [field.name, displayValue];
      }));
      expect(values).toEqual({
        'Audit text field': 'Audit value', 'Audit list field': 'Option B',
        'Empty release choices': [],
        'Empty material choice': '',
        'Estimated time (hours)': 3, 'Progress (%)': 40, 'Story points': 0,
        'OpenProject assignee reference': '/api/v3/users/5',
        'OpenProject author name': 'op-author',
        'OpenProject source author path': '/api/v3/users/7',
        'OpenProject source attachments path': '/api/v3/work_packages/1/attachments',
        'OpenProject source priority path': '/api/v3/priorities/8',
        'OpenProject source status path': '/api/v3/statuses/1',
        'OpenProject source type path': '/api/v3/types/1',
        'OpenProject responsible reference': '/api/v3/users/6',
        'OpenProject source ancestors': JSON.stringify(openProjectAncestors),
        'OpenProject allocated people': JSON.stringify(allocatedPrincipals),
        'OpenProject source children': '[]',
        'OpenProject source creation time': '2026-08-01T10:00:00Z',
        'OpenProject work package priority': 'High',
        'OpenProject work package status': 'Audit list',
        'OpenProject work package type': 'Task',
        'OpenProject workspace name': 'Audit project',
        'OpenProject source workspace path': '/api/v3/projects/2',
      });
      expect(byId[card.customFields.find(v => v.value === 3)._id].type).toBe('number');
    },
    labels: ['Task', 'priority:High'],
  },
  asana: {
    // The author is a placeholder user keeping the name (the default people
    // choice), not a prefix on the text.
    comments: [expected.comment], author: 'asana-user',
    checklistItems: [['Audit subtask', true]],
    card: card => {
      expect(new Date(card.startAt).toISOString()).toBe('2026-09-01T00:00:00.000Z');
      expect(new Date(card.createdAt).toISOString()).toBe('2026-08-01T10:00:00.000Z');
      const fields = Object.fromEntries(db.find('customFields', { boardIds: card.boardId }).map(f => [f._id, f.name]));
      expect(Object.fromEntries(card.customFields.map(v => [fields[v._id], v.value])))
        .toEqual({ 'Audit points': 5, 'Audit stage': 'Review' });
    },
    labels: [expected.label],
  },
  zenkit: {
    // The author is a placeholder user keeping the name (the default people
    // choice), not a prefix on the text.
    comments: [expected.comment], author: 'zen-user',
    checklistItems: [['Audit item', true]],
    card: card => {
      const fields = Object.fromEntries(db.find('customFields', { boardIds: card.boardId }).map(f => [f._id, f.name]));
      expect(Object.fromEntries(card.customFields.map(v => [fields[v._id], v.value])))
        .toEqual({ 'Audit estimate': 3, 'Audit owner team': 'Blue' });
    },
    labels: [expected.label],
  },
  jira: {
    comments: [`jira-user: ${expected.comment}`],
    checklistItems: [['[AUDIT-9] Audit subtask', true]],
    card: card => {
      const fields = Object.fromEntries(db.find('customFields', { boardIds: card.boardId }).map(f => [f._id, f.name]));
      expect(Object.fromEntries(card.customFields.map(v => [fields[v._id], v.value])))
        .toEqual({
          'Audit points': 5, 'Audit team': 'Blue', 'Jira creator': 'Original Author',
          'Jira reporter': 'dummy', 'Jira source status': 'Audit list',
        });
      expect(card.sort).toBe(0);
    },
    labels: [expected.label, 'priority:High', 'Audit component', 'version:1.0'],
  },
};

test('zenkit: API entries import stages, checklists, fields and hierarchy', async ({ loggedInPage: page, user }) => {
  const doc = JSON.parse(fs.readFileSync(path.join(fixtures, 'zenkit-api.json')));
  let boardId;
  try {
    await navigateInApp(page, '/import/zenkit');
    await page.locator('.js-method-file').check();
    await page.locator('#import-textarea').fill(JSON.stringify(doc));
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    const cards = db.find('cards', { boardId });
    expect(cards.map(c => c.title).sort()).toEqual(['Audit child', expected.title].sort());
    const first = cards.find(c => c.title === expected.title);
    const child = cards.find(c => c.title === 'Audit child');
    expect(child.parentId).toBe(first._id);
    expect(first.description).toBe(expected.description);
    const lists = Object.fromEntries(db.find('lists', { boardId }).map(l => [l._id, l.title]));
    expect([lists[first.listId], lists[child.listId]]).toEqual(['Audit list', 'Done']);
    expect(db.find('checklistItems', { boardId }).map(i => [i.title, i.isFinished])).toEqual([['Audit item', true]]);
    const href = `/api/boards/${boardId}/export/zenkit`;
    const exportResponse = await exportFields(page, href, 'description,checklists,subtasks,custom-fields', user);
    expect(exportResponse.status()).toBe(200);
    const exported = await exportResponse.json();
    expect(exported.stages).toEqual(expect.arrayContaining([{ name: 'Audit list' }, { name: 'Done' }]));
    expect(exported.items.find(item => item.id === first._id)).toMatchObject({
      title: first.title, description: expected.description, stage_name: 'Audit list',
      fields: { 'Audit points': 5 }, checklists: [{ items: [{ text: 'Audit item', checked: true }] }],
    });
    expect(exported.items.find(item => item.id === child._id)).toMatchObject({ parent_id: first._id, stage_name: 'Done' });
    const selected = await exportFields(page, href, 'description', user);
    expect(selected.status()).toBe(200);
    for (const item of (await selected.json()).items) {
      for (const key of ['parent_id', 'fields', 'checklists']) expect(item).not.toHaveProperty(key);
    }
    await expect(page.locator('.minicard')).toHaveCount(2);
  } finally { if (boardId) db.cleanup({ boardIds: [boardId] }); }
});

test('openproject: parent hierarchy and relations link the imported cards', async ({ loggedInPage: page, user }) => {
  const wp = (id, subject, extra = {}) => ({ id, subject, _links: { status: { title: 'Open' }, ...extra.links }, ...extra.body });
  const doc = { _embedded: { elements: [
    wp(10, 'Epic parent', { body: { description: { raw: 'Parent notes' }, dueDate: '2026-10-10',
      _embedded: { activities: [{ _type: 'Activity::Comment', comment: { raw: 'Parent comment' },
        _links: { user: { title: 'op-user' } } }] } } }),
    wp(11, 'Child item', {
      links: { parent: { href: '/api/v3/work_packages/10' } },
      body: { updatedAt: '2026-10-09T13:00:00Z', _embedded: { relations: { elements: [
        { type: 'blocks', _links: { from: { href: '/api/v3/work_packages/11' }, to: { href: '/api/v3/work_packages/12' } } },
      ] } } },
    }),
    wp(12, 'Blocked item'),
  ] } };
  let boardId;
  try {
    await navigateInApp(page, '/import/openproject');
    await page.locator('.js-method-file').check();
    await page.locator('#import-textarea').fill(JSON.stringify(doc));
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    const card = title => db.findOne('cards', { boardId, title });
    const [parent, child, blocked] = ['Epic parent', 'Child item', 'Blocked item'].map(card);
    expect(child.parentId).toBe(parent._id);
    expect(child.modifiedAt).toBe('2026-10-09T13:00:00.000Z');
    expect(blocked.parentId || '').toBe('');
    expect(parent.parentId || '').toBe('');
    expect(child.cardDependencies.map(d => [d.cardId, d.type])).toEqual([[blocked._id, 'blocks']]);
    await expect(page.locator('.minicard')).toHaveCount(3);
    const bp = new BoardPage(page);
    await bp.openSidebar();
    await page.locator('.board-sidebar .js-open-board-menu').click();
    await page.locator('.js-pop-over .js-export-board').click();
    const anchor = page.locator('.js-pop-over a[href*="/export/openproject?"]');
    await expect(anchor).toBeVisible();
    const href = (await anchor.getAttribute('href')).split('?')[0];
    const requestExport = fields => page.request.get(`${href}?fields=${fields}&authToken=${encodeURIComponent(user.token)}`);
    const response = await requestExport('description,dates,comments,people,subtasks');
    expect(response.status()).toBe(200);
    const { _embedded: { elements } } = await response.json();
    const exported = elements.find(item => item.subject === 'Epic parent');
    const exportedChild = elements.find(item => item.subject === 'Child item');
    expect(exported.description.raw).toBe('Parent notes');
    expect(new Date(exported.dueDate).toISOString().slice(0, 10)).toBe('2026-10-10');
    const comment = db.findOne('card_comments', { cardId: parent._id });
    const author = db.findOne('users', { _id: comment.userId });
    expect(exported._embedded.activities[0]).toMatchObject({
      _type: 'Activity::Comment', comment: { raw: 'Parent comment' }, _links: { user: { title: author.username } },
    });
    expect(exportedChild._links).toMatchObject({ status: { title: 'Open' }, parent: { href: `/api/v3/work_packages/${exported.id}` } });
    const withDependencies = await requestExport('dependencies');
    expect(withDependencies.status()).toBe(200);
    const packages = (await withDependencies.json())._embedded.elements;
    const sourcePath = '/api/v3/work_packages/' + packages.find(row => row.subject === 'Child item').id;
    const targetPath = '/api/v3/work_packages/' + packages.find(row => row.subject === 'Blocked item').id;
    const relations = packages.flatMap(row => row._embedded?.relations || []);
    expect(relations.map(relation => {
      const { from, to } = relation._links;
      return relation.type === 'blocked'
        ? [relation._type, 'blocks', to.href, from.href]
        : [relation._type, relation.type, from.href, to.href];
    })).toEqual([['Relation', 'blocks', sourcePath, targetPath]]);
    const filtered = await requestExport('description');
    expect(filtered.status()).toBe(200);
    const selected = (await filtered.json())._embedded.elements;
    expect(selected.find(item => item.subject === 'Epic parent')._embedded).toBeUndefined();
    expect(selected.find(item => item.subject === 'Child item')._links.parent).toBeUndefined();
  } finally { if (boardId) db.cleanup({ boardIds: [boardId] }); }
});

for (const [source, want] of Object.entries(FIDELITY)) {
  test(`${source}: comments, checklists and card fields survive a UI import`, async ({ loggedInPage: page, user }) => {
    let boardId;
    try {
      await navigateInApp(page, `/import/${source}`);
      await selectFileMethod(page, source);
      const input = read(source);
      if (source === 'asana') input.data[0].actual_time_minutes = 75;
      if (source === 'jira') input.issues[0].fields.creator = { displayName: 'Original Author' };
      if (source === 'openproject') {
        const [workPackage] = input._embedded.elements;
        workPackage.storyPoints = 0;
        workPackage._embedded.schema.customField5 = { name: 'Empty release choices', type: '[]Version' };
        workPackage._embedded.schema.customField6 = { name: 'Unselected versions', type: '[]Version',
          _links: { allowedValues: [{ href: '/api/v3/versions/71', title: 'Next release' }] } };
        workPackage._embedded.schema.customField7 = { name: 'Empty material choice', type: 'CustomOption' };
        workPackage._embedded.schema.customField4._links = { allowedValues: [{ href: '/api/v3/custom_options/77', title: 'Unselected option' }] };
        Object.assign(workPackage._links, { ancestors: openProjectAncestors, children: [], allocatedPrincipals, customField5: [], customField7: { href: null } });
      }
      await page.locator('#import-textarea').fill(JSON.stringify(input));
      await page.locator('.js-import-without-mapping').click();
      await waitForImportedBoard(page);
      boardId = page.url().match(/\/b\/([^/]+)/)[1];
      const card = db.findOne('cards', { boardId });
      const comments = db.find('card_comments', { boardId });
      expect(comments.map(c => c.text).sort()).toEqual([...want.comments].sort());
      expect(comments.every(c => c.cardId === card._id)).toBe(true);
      if (want.author) {
        // Each comment is by a placeholder for the file's person: their name
        // kept, unable to log in - and not by the person importing.
        for (const comment of comments) {
          const author = db.findOne('users', { _id: comment.userId });
          expect(author && author.profile && author.profile.fullname).toBe(want.author);
          expect(author.loginDisabled).toBe(true);
        }
      }
      const activities = db.find('activities', { boardId, activityType: 'addComment' });
      expect(activities).toHaveLength(want.comments.length);
      const items = db.find('checklistItems', { boardId }).sort((a, b) => a.sort - b.sort);
      expect(items.map(i => [i.title, i.isFinished])).toEqual(want.checklistItems);
      expect(items.every(i => i.cardId === card._id)).toBe(true);
      want.card(card);
      const board = db.findOne('boards', { _id: boardId });
      const names = board.labels.filter(l => card.labelIds.includes(l._id)).map(l => l.name);
      for (const label of want.labels) expect(names).toContain(label);
      if (source === 'openproject') {
        const response = await exportFields(page, `/api/boards/${boardId}/export/openproject`, 'custom-fields', user);
        expect(response.status()).toBe(200);
        const { _embedded: { elements: [workPackage], schemas: [schema], customFieldCatalogs } } = await response.json();
        expect(workPackage.storyPoints).toBe(0);
        expect(workPackage._links).toMatchObject({ ancestors: openProjectAncestors, children: [] });
        const releaseField = Object.keys(schema).find(key => schema[key].name === 'Empty release choices');
        expect(schema[releaseField].type).toBe('[]Version');
        expect(workPackage._links[releaseField]).toEqual([]);
        const emptyMaterial = Object.keys(schema).find(key => schema[key].name === 'Empty material choice');
        expect(schema[emptyMaterial].type).toBe('CustomOption');
        expect(workPackage._links[emptyMaterial]).toEqual({ href: null });
        const versionCatalog = Object.keys(schema).find(key => schema[key].name === 'Unselected versions');
        expect(customFieldCatalogs[versionCatalog]).toEqual([{ _links: { self: { href: '/api/v3/versions/71', title: 'Next release' } } }]);
        expect(workPackage._links).not.toHaveProperty(versionCatalog);
        const material = Object.keys(schema).find(key => schema[key].name === 'Audit list field');
        expect(customFieldCatalogs[material]).toContainEqual({ _links: { self: { href: '/api/v3/custom_options/77', title: 'Unselected option' } } });
        for (const [scope, id] of Object.entries({ cardId: card._id, listId: card.listId, swimlaneId: card.swimlaneId })) {
          const scoped = await exportFields(page, `/api/boards/${boardId}/export/openproject?${scope}=${id}`, 'custom-fields', user);
          expect(scoped.status()).toBe(200);
          const { _embedded: { schemas: [scopedSchema], customFieldCatalogs: scopedCatalogs, elements: [scopedPackage] } } = await scoped.json();
          const scopedMaterial = Object.keys(scopedSchema).find(key => scopedSchema[key].name === 'Audit list field');
          expect(scopedCatalogs[scopedMaterial]).toEqual(customFieldCatalogs[material]);
          expect(scopedPackage._links[scopedMaterial]).toEqual({ href: '/api/v3/custom_options/9', title: 'Option B' });
          expect(Object.values(scopedSchema)).not.toContainEqual(expect.objectContaining({ name: 'Unselected versions' }));
        }
        for (const field of ['allocatedPrincipals', 'assignee', 'responsible', 'author']) {
          expect(workPackage._links).not.toHaveProperty(field);
        }
        const people = await exportFields(page, `/api/boards/${boardId}/export/openproject`, 'people', user);
        expect(people.status()).toBe(200);
        const { _embedded: { elements: [withPeople] } } = await people.json();
        expect(withPeople).not.toHaveProperty('storyPoints');
        expect(workPackage).not.toHaveProperty('wekanSourceAuthor');
        expect(withPeople.wekanSourceAuthor).toBe('/api/v3/users/7');
        expect(withPeople._links).toMatchObject({ allocatedPrincipals,
          assignee: { href: '/api/v3/users/5' }, responsible: { href: '/api/v3/users/6' }, author: { title: 'op-author' } });
        const clearedFields = [
          { key: 'budget', name: 'OpenProject budget name' },
          { key: 'category', name: 'OpenProject work package category' },
        ];
        const baseline = {};
        for (const { key, name } of clearedFields) {
          const _id = db.uid(`cleared-${key}`);
          db.insertMany('customFields', [{ _id, boardIds: [boardId], name, type: 'text' }]);
          baseline[key] = null;
          baseline[`${key}Mapping`] = JSON.stringify([_id, key, 'text']);
        }
        db.updateOne('cards', { _id: card._id }, { $set: { syncSourceType: 'openproject', syncLastSource: baseline } });
        const cleared = await exportFields(page, `/api/boards/${boardId}/export/openproject`, 'custom-fields', user);
        expect(cleared.status()).toBe(200);
        const { _embedded: { elements: [withClears] } } = await cleared.json();
        expect(withClears._links).toMatchObject({ category: { href: null }, budget: { href: null } });
      }
      if (source === 'asana') {
        expect(card.spentTime).toBe(1.25);
        const href = `/api/boards/${boardId}/export/asana`;
        const response = await exportFields(page, href, 'description,comments,checklists,custom-fields,dates', user);
        expect(response.status()).toBe(200);
        const { data: [task] } = await response.json();
        expect(task).toMatchObject({
          gid: card._id, name: card.title, notes: card.description, actual_time_minutes: 75,
          subtasks: [{ name: 'Audit subtask', completed: true }],
          stories: [{ resource_subtype: 'comment_added', text: expected.comment }],
          custom_fields: expect.arrayContaining([
            { name: 'Audit points', number_value: 5 }, { name: 'Audit stage', text_value: 'Review' },
          ]),
        });
        const selected = await exportFields(page, href, 'description', user);
        expect(selected.status()).toBe(200);
        const { data: [descriptionOnly] } = await selected.json();
        for (const key of ['actual_time_minutes', 'stories', 'subtasks', 'custom_fields']) {
          expect(descriptionOnly).not.toHaveProperty(key);
        }
      }
      // The comment and checklist are visible in the opened card, not only stored.
      // The title, not the minicard's middle: a minicard can show its
      // checklist, and a click there edits the checklist instead.
      await page.locator('.minicard .minicard-title').first().click();
      if (want.checklistItems.length) await expect(page.locator('.js-checklist-item').first()).toBeVisible();
      await expect(page.locator('.comment-text').first()).toContainText(expected.comment);
    } finally { if (boardId) db.cleanup({ boardIds: [boardId] }); }
  });
}

test('imports with losses record one Recovery row; a complete import records none', async ({ loggedInPage: page, user, adminUser }) => {
  const boardIds = [];
  // An import with losses now stays on the import page and says what it could
  // not bring over; a complete one opens its board at once.
  const reports = {};
  const importText = async (source, doc) => {
    await navigateInApp(page, `/import/${source}`);
    await selectFileMethod(page, source);
    await page.locator('#import-textarea').fill(JSON.stringify(doc));
    await page.locator('.js-import-without-mapping').click();
    reports[source] = await waitForImportedBoard(page);
    const id = page.url().match(/\/b\/([^/]+)/)[1];
    boardIds.push(id);
    return id;
  };
  try {
    const deckBoard = await importText('deck', read('deck'));
    const events = db.find('recoveryEvents', { boardIds: deckBoard });
    expect(events).toHaveLength(1);
    expect(events[0].type).toBe('import-completed-with-warnings');
    expect(events[0].severity).toBe('warning');
    expect(events[0].source).toBe('import:deck');
    expect(events[0].detail).toContain('/acl');
    expect(events[0].detail).toContain('1 deleted card(s) skipped');
    expect(events[0].userId).toBe(user.id);
    // The import page showed the same report to the person who imported it.
    expect(reports.deck).toEqual([events[0].detail]);
    const gitlabBoard = await importText('gitlab', read('gitlab'));
    expect(db.find('recoveryEvents', { boardIds: gitlabBoard })).toHaveLength(0);
    expect(reports.gitlab).toBeNull();
    // The importer can ask for it again; another user (the admin below) gets nothing.
    expect(await page.evaluate(id => Meteor.callAsync('importReportForBoard', id), deckBoard)).toHaveLength(1);
    // The importing member cannot read the Recovery report; an administrator can.
    const row = page.locator('tr', { hasText: 'import-completed-with-warnings' }).filter({ hasText: '/acl' }).first();
    await navigateInApp(page, '/admin/problems/recovery');
    await expect(row).toHaveCount(0);
    await loginWithToken(page, adminUser.id, adminUser.token);
    expect(await page.evaluate(id => Meteor.callAsync('importReportForBoard', id), deckBoard)).toEqual([]);
    await navigateInApp(page, '/admin/problems/recovery');
    await expect(page.locator('tr', { hasText: 'import-completed-with-warnings' }).filter({ hasText: '/acl' }).first()).toBeVisible();
  } finally {
    db.deleteMany('recoveryEvents', { boardIds: { $in: boardIds } });
    db.cleanup({ boardIds });
  }
});

test('WeKan JSON import preserves an existing account avatar', async ({ boardPage: page, board, user }) => {
  const response = await exportRequest(page, `/api/boards/${board.boardId}/export`, user);
  expect(response.status()).toBe(200);
  const exported = await response.json();
  const other = db.seedUser();
  const avatarUrl = '/cdn/storage/avatars/original';
  let boardId;
  try {
    db.updateOne('users', { _id: other.id }, { $set: { 'profile.avatarUrl': avatarUrl } });
    exported.title += ` avatars ${db.uniqueSuffix()}`;
    exported.users = [...(exported.users || []), {
      _id: other.id, username: other.username,
      profile: { avatarFile: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=' },
    }];
    await navigateInApp(page, '/import/wekan');
    await page.locator('#import-textarea').fill(JSON.stringify(exported));
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    expect(db.findOne('users', { _id: other.id }).profile.avatarUrl).toBe(avatarUrl);
  } finally {
    db.cleanup({ boardIds: boardId ? [boardId] : [], userIds: [other.id] });
  }
});

test('WeKan JSON import keeps each card creation date (#1992)', async ({ boardPage: page, board, user }) => {
  const card = db.findOne('cards', { boardId: board.boardId });
  const createdAt = new Date('2020-01-02T03:04:05Z');
  db.updateOne('cards', { _id: card._id }, { $set: { createdAt } });
  const response = await page.request.get(`/api/boards/${board.boardId}/export?authToken=${encodeURIComponent(user.token)}`);
  expect(response.status()).toBe(200);
  const exported = await response.json();
  exported.title += ` dates ${db.uniqueSuffix()}`;
  let boardId;
  try {
    await navigateInApp(page, '/import/wekan');
    await page.locator('#import-textarea').fill(JSON.stringify(exported));
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    const imported = db.findOne('cards', { boardId, title: card.title });
    expect(new Date(imported.createdAt).toISOString()).toBe(createdAt.toISOString());
    // A card whose export carried no date of its own still gets one.
    const others = db.find('cards', { boardId, title: { $ne: card.title } });
    expect(others.length).toBeGreaterThan(0);
    for (const other of others) expect(Number.isNaN(new Date(other.createdAt).getTime())).toBe(false);
  } finally { if (boardId) db.cleanup({ boardIds: [boardId] }); }
});

test('Trello ZIP imports comment, checklist and exact attachment bytes; JSON round-trip preserves them', async ({ loggedInPage: page, user }, info) => {
  test.setTimeout(90000);
  const JSZip = require('jszip');
  const document = read('trello');
  document.name += ` ${db.uniqueSuffix()}`;
  const zip = new JSZip();
  zip.file('board.json', JSON.stringify(document));
  const bytes = fs.readFileSync(path.join(fixtures, 'audit.txt'));
  zip.file('attachments/audit.txt', bytes);
  const boardIds = [];
  try {
    await navigateInApp(page, '/import/trello');
    await page.locator('.js-method-file').check();
    await page.locator('.js-import-zip-file').setInputFiles({ name: 'trello.zip', mimeType: 'application/zip', buffer: await zip.generateAsync({ type: 'nodebuffer' }) });
    await page.locator('.js-import-without-mapping').click();
    await expect.poll(() => db.find('boards', { title: document.name }).length).toBe(1);
    const board = db.findOne('boards', { title: document.name }); boardIds.push(board._id);
    await expect.poll(() => db.find('checklistItems', { boardId: board._id }).length).toBe(1);
    expect(db.find('card_comments', { boardId: board._id }).map(c => c.text)).toContain(expected.comment);
    const attachments = db.find('attachments', { 'meta.boardId': board._id });
    expect(attachments).toHaveLength(1);
    expect(attachments[0].size).toBe(bytes.length);
    await openBoard(page, board._id, board.slug);
    const file = await page.request.get(`/api/attachment/download/${attachments[0]._id}?raw=1`, {
      headers: { Authorization: `Bearer ${user.token}` },
    });
    expect(file.status()).toBe(200);
    const downloaded = file.headers()['content-type']?.includes('application/json')
      ? Buffer.from((await file.json()).base64Data, 'base64') : await file.body();
    expect(downloaded).toEqual(bytes);
    const response = await page.request.get(`/api/boards/${board._id}/export?authToken=${encodeURIComponent(user.token)}`);
    expect(response.status()).toBe(200);
    const exported = await response.json();
    expect(Buffer.from(exported.attachments[0].file, 'base64')).toEqual(bytes);
    await info.attach('wekan-export.json', { contentType: 'application/json', body: Buffer.from(JSON.stringify(exported)) });
    exported.title += ' round trip';
    await navigateInApp(page, '/import/wekan');
    await page.locator('#import-textarea').fill(JSON.stringify(exported));
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    const restored = page.url().match(/\/b\/([^/]+)/)[1]; boardIds.push(restored);
    expect(db.find('card_comments', { boardId: restored }).map(c => c.text)).toContain(expected.comment);
    expect(db.find('checklistItems', { boardId: restored })).toHaveLength(1);
    const restoredCard = db.findOne('cards', { boardId: restored });
    expect(restoredCard.title).toBe(expected.title);
    expect(restoredCard.description).toBe(expected.description);
    const again = await page.request.get(`/api/boards/${restored}/export?authToken=${encodeURIComponent(user.token)}`);
    expect(again.status()).toBe(200);
    expect(Buffer.from((await again.json()).attachments[0].file, 'base64')).toEqual(bytes);

    const trello = await page.request.get(`/api/boards/${restored}/export/trellozip?authToken=${encodeURIComponent(user.token)}`);
    expect(trello.status()).toBe(200);
    await navigateInApp(page, '/import/trello');
    await page.locator('.js-method-file').check();
    await page.locator('.js-import-zip-file').setInputFiles({ name: 'trello.zip', mimeType: 'application/zip', buffer: await trello.body() });
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    const importedAgain = page.url().match(/\/b\/([^/]+)/)[1];
    boardIds.push(importedAgain);
    const trelloRoundTrip = await page.request.get(`/api/boards/${importedAgain}/export?authToken=${encodeURIComponent(user.token)}`);
    expect(trelloRoundTrip.status()).toBe(200);
    const importedAttachments = (await trelloRoundTrip.json()).attachments;
    expect(importedAttachments).toHaveLength(1);
    expect(Buffer.from(importedAttachments[0].file, 'base64')).toEqual(bytes);
  } finally { db.cleanup({ boardIds }); }
});

test('Markdown export preserves task details and honors the export selection', async ({ boardPage: page, board, user2 }) => {
  const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  db.updateOne('boards', { _id: board.boardId }, { $set: { labels: [{ _id: 'md-label', name: 'Release notes', color: 'red' }] } });
  db.updateOne('cards', { _id: card._id }, { $set: {
    description: 'A line of prose\n- [ ] Literal checkbox',
    dueAt: new Date('2024-03-15T16:25:00.000Z'),
    labelIds: ['md-label'],
  } });
  const checklistId = 'md-check-' + card._id;
  db.insertOne('checklists', { _id: checklistId, cardId: card._id, boardId: board.boardId, title: 'Review', sort: 0 });
  db.insertOne('checklistItems', { _id: 'md-item-' + card._id, checklistId, cardId: card._id, boardId: board.boardId, title: 'Read   draft', isFinished: true, sort: 0 });

  const bp = new BoardPage(page);
  await bp.openSidebar();
  await page.locator('.board-sidebar .js-open-board-menu').click();
  await page.locator('.js-pop-over .js-export-board').click();
  const anchor = page.locator('.js-pop-over a[href*="/export/markdown?"]');
  await expect(anchor).toBeVisible();
  const href = await anchor.getAttribute('href');
  const download = await page.request.get(href);
  expect(download.status()).toBe(200);
  expect(download.headers()['content-type']).toContain('text/markdown');
  expect(await download.text()).toContain([
    '- [ ] Alpha Card #Release-notes @{2024-03-15} @@{16:25}',
    '  A line of prose',
    '  \\- [ ] Literal checkbox',
    '  - [x] Read draft',
  ].join('\n'));

  await excludeExportFields(page, anchor, ['description', 'labels', 'dates', 'checklists']);
  const selected = await page.request.get(await anchor.getAttribute('href'));
  expect(selected.status()).toBe(200);
  const body = await selected.text();
  expect(body).toContain('- [ ] Alpha Card\n');
  for (const detail of ['Release-notes', '2024-03-15', 'Literal checkbox', 'Read draft']) {
    expect(body).not.toContain(detail);
  }

  const unauthorized = new URL(href, page.url());
  unauthorized.searchParams.set('authToken', user2.token);
  const refused = await page.request.get(unauthorized.toString());
  expect([401, 403]).toContain(refused.status());
  expect(await refused.text()).not.toContain('Alpha Card');
});

test('Leo export preserves the outline, marks and linked card bodies', async ({ boardPage: page, board, user, user2 }) => {
  const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  const body = 'Draft & notes\nReview 1 < 2';
  db.updateOne('lists', { _id: card.listId }, { $set: { title: 'Done & signed' } });
  db.updateOne('cards', { _id: card._id }, { $set: { description: body, createdAt: new Date('2024-03-15T16:25:00Z') } });
  const checklistId = 'leo-' + card._id;
  db.insertOne('checklists', { _id: checklistId, cardId: card._id, boardId: board.boardId, title: 'Review', sort: 0 });
  db.insertOne('checklistItems', { _id: 'leo-item-' + card._id, checklistId, cardId: card._id, boardId: board.boardId,
    title: 'Read 1 < 2', isFinished: true, sort: 0 });

  const bp = new BoardPage(page);
  await bp.openSidebar();
  await page.locator('.board-sidebar .js-open-board-menu').click();
  await page.locator('.js-pop-over .js-export-board').click();
  const anchor = page.locator('.js-pop-over a[href*="/export/leo?"]');
  await expect(anchor).toBeVisible();
  const href = await anchor.getAttribute('href');
  const download = await page.request.get(href);
  expect(download.status()).toBe(200);
  expect(download.headers()['content-type']).toContain('xml');
  const outline = await page.evaluate(xml => {
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    const card = [...doc.querySelectorAll('vnodes > v > v')].find(node => node.firstElementChild.textContent === 'Alpha Card');
    const id = card?.getAttribute('t');
    return {
      title: doc.querySelector('leo_header')?.getAttribute('wekan_board'),
      list: card?.parentElement.firstElementChild.textContent, id, mark: card?.getAttribute('a'),
      step: card?.querySelector(':scope > v > v > vh')?.textContent,
      stepMark: card?.querySelector(':scope > v > v')?.getAttribute('a'),
      body: [...doc.querySelectorAll('tnodes > t')].find(node => node.getAttribute('tx') === id)?.textContent,
    };
  }, await download.text());
  expect(outline).toMatchObject({
    title: db.findOne('boards', { _id: board.boardId }).title, list: 'Done & signed',
    id: expect.stringMatching(/^wekan\.20240315162500\.\d+$/), mark: 'M', step: 'Read 1 < 2', stepMark: 'M', body,
  });
  const selection = await exportFields(page, `/api/boards/${board.boardId}/export/leo`, 'labels', user);
  expect(selection.status()).toBe(200);
  const selected = await selection.text();
  for (const detail of ['20240315162500', 'Draft &amp; notes', 'Read 1 &lt; 2']) expect(selected).not.toContain(detail);
  const unauthorized = new URL(href, page.url());
  unauthorized.searchParams.set('authToken', user2.token);
  expect([401, 403]).toContain((await page.request.get(unauthorized.toString())).status());
});

test('OPML export preserves nested outlines, note whitespace and metadata', async ({ boardPage: page, board, user2 }) => {
  const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  const createdAt = new Date('2024-03-15T16:25:00Z');
  db.updateOne('boards', { _id: board.boardId }, { $set: {
    labels: [{ _id: 'opml-label', name: 'A, B & C', color: 'red' }],
  } });
  db.updateOne('lists', { _id: card.listId }, { $set: { title: 'Done & signed' } });
  db.updateOne('lists', { _id: board.listIds[2] }, { $set: { title: 'Empty' } });
  db.updateOne('cards', { boardId: board.boardId, title: 'Gamma Card' }, { $set: { archived: true } });
  db.updateOne('cards', { _id: card._id }, { $set: {
    description: 'One\r\nTwo\t"three"', createdAt, labelIds: ['opml-label'],
  } });
  const checklistId = 'opml-' + card._id;
  db.insertOne('checklists', { _id: checklistId, cardId: card._id, boardId: board.boardId, title: 'Review', sort: 0 });
  db.insertOne('checklistItems', { _id: 'opml-item-' + card._id, checklistId, cardId: card._id, boardId: board.boardId,
    title: 'Read 1 < 2', isFinished: true, sort: 0 });

  const bp = new BoardPage(page);
  await bp.openSidebar();
  await page.locator('.board-sidebar .js-open-board-menu').click();
  await page.locator('.js-pop-over .js-export-board').click();
  const anchor = page.locator('.js-pop-over a[href*="/export/opml?"]');
  await expect(anchor).toBeVisible();
  const href = await anchor.getAttribute('href');
  const download = await page.request.get(href);
  expect(download.status()).toBe(200);
  expect(download.headers()['content-type']).toContain('text/x-opml');
  const body = await download.text();
  expect(body).toContain('<outline text="Done &amp; signed">');
  expect(body).toContain('<outline text="Alpha Card" _note="One&#10;Two&#9;&quot;three&quot;" _complete="true" created="Fri, 15 Mar 2024 16:25:00 GMT" category="A  B &amp; C">');
  expect(body).toContain('<outline text="Review">\n          <outline text="Read 1 &lt; 2" _complete="true"/>');
  expect(body).toContain('<outline text="Empty"/>');
  expect(body).not.toContain('Gamma Card');

  await excludeExportFields(page, anchor, ['description', 'labels', 'dates', 'checklists']);
  const selected = await page.request.get(await anchor.getAttribute('href'));
  expect(selected.status()).toBe(200);
  expect(await selected.text()).toContain('<outline text="Alpha Card" _complete="true"/>');

  const unauthorized = new URL(href, page.url());
  unauthorized.searchParams.set('authToken', user2.token);
  const refused = await page.request.get(unauthorized.toString());
  expect([401, 403]).toContain(refused.status());
  expect(await refused.text()).not.toContain('Alpha Card');
});

test('todo.txt export preserves task dates, list names and priority syntax', async ({ boardPage: page, board, user2 }) => {
  const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  db.updateOne('boards', { _id: board.boardId }, { $set: {
    labels: [
      { _id: 'todo-priority', name: 'priority:B', color: 'red' },
      { _id: 'todo-project', name: 'Release notes', color: 'green' },
      { _id: 'todo-context', name: '@home office', color: 'blue' },
    ],
  } });
  db.updateOne('lists', { _id: card.listId }, { $set: { title: 'Finished work' } });
  const dates = {
    createdAt: new Date('2024-03-01T08:00:00Z'),
    startAt: new Date('2024-03-02T08:00:00Z'),
    endAt: new Date('2024-03-03T08:00:00Z'),
    dueAt: new Date('2024-03-04T08:00:00Z'),
  };
  db.updateOne('cards', { _id: card._id }, { $set: {
    ...dates, title: 'Alpha\n Card', labelIds: ['todo-priority', 'todo-project', 'todo-context'],
  } });
  db.updateOne('cards', { boardId: board.boardId, title: 'Beta Card' }, { $set: {
    ...dates, labelIds: ['todo-priority'],
  } });
  db.updateOne('cards', { boardId: board.boardId, title: 'Gamma Card' }, { $set: { archived: true } });

  const bp = new BoardPage(page);
  await bp.openSidebar();
  await page.locator('.board-sidebar .js-open-board-menu').click();
  await page.locator('.js-pop-over .js-export-board').click();
  const anchor = page.locator('.js-pop-over a[href*="/export/todotxt?"]');
  await expect(anchor).toBeVisible();
  const href = await anchor.getAttribute('href');
  const download = await page.request.get(href);
  expect(download.status()).toBe(200);
  expect(download.headers()['content-type']).toContain('text/plain');
  const body = await download.text();
  expect(body.split('\n')).toEqual(expect.arrayContaining([
    'x 2024-03-03 2024-03-01 Alpha Card +Release_notes @home_office pri:B due:2024-03-04 t:2024-03-02 list:Finished_work',
    '(B) 2024-03-01 Beta Card due:2024-03-04 t:2024-03-02 list:List_B',
  ]));
  expect(body).not.toContain('Gamma Card');

  await excludeExportFields(page, anchor, ['dates', 'labels']);
  const selected = await page.request.get(await anchor.getAttribute('href'));
  expect(selected.status()).toBe(200);
  expect((await selected.text()).split('\n')).toEqual(expect.arrayContaining([
    'x Alpha Card list:Finished_work',
    'Beta Card list:List_B',
  ]));

  const unauthorized = new URL(href, page.url());
  unauthorized.searchParams.set('authToken', user2.token);
  const refused = await page.request.get(unauthorized.toString());
  expect([401, 403]).toContain(refused.status());
  expect(await refused.text()).not.toContain('Alpha Card');
});

test('Org mode export preserves planning, repeaters and checklist headings', async ({ boardPage: page, board, user2 }) => {
  const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  db.updateOne('boards', { _id: board.boardId }, { $set: {
    labels: [{ _id: 'org-priority', name: 'priority:2', color: 'red' },
      { _id: 'org-label', name: 'Équipe / 東京', color: 'green' }],
  } });
  db.updateOne('cards', { _id: card._id }, { $set: {
    labelIds: ['org-priority', 'org-label'],
    startAt: new Date('2024-03-14T00:00:00Z'),
    dueAt: new Date('2024-03-15T16:25:00Z'),
    createdAt: new Date('2024-03-10T00:00:00Z'),
    recurrenceInterval: 'weekly',
    description: 'Notes\r\n* Literal heading',
  } });
  const checklistId = 'org-' + card._id;
  db.insertOne('checklists', { _id: checklistId, cardId: card._id, boardId: board.boardId, title: 'Review', sort: 0 });
  db.insertOne('checklistItems', { _id: 'org-item-' + card._id, checklistId, cardId: card._id, boardId: board.boardId,
    title: 'Read draft', isFinished: true, sort: 0 });
  db.updateOne('cards', { boardId: board.boardId, title: 'Gamma Card' }, { $set: { archived: true } });

  const bp = new BoardPage(page);
  await bp.openSidebar();
  await page.locator('.board-sidebar .js-open-board-menu').click();
  await page.locator('.js-pop-over .js-export-board').click();
  const anchor = page.locator('.js-pop-over a[href*="/export/orgmode?"]');
  await expect(anchor).toBeVisible();
  const href = await anchor.getAttribute('href');
  const download = await page.request.get(href);
  expect(download.status()).toBe(200);
  expect(download.headers()['content-type']).toContain('text/x-org');
  const body = await download.text();
  expect(body).toContain('** TODO [#2] Alpha Card :Équipe_東京:\n   SCHEDULED: <2024-03-14 Thu> DEADLINE: <2024-03-15 Fri 16:25 +1w>');
  expect(body).toContain('   :CREATED:  [2024-03-10 Sun]');
  expect(body).toContain('   Notes\n   * Literal heading\n*** Review\n**** DONE Read draft');
  expect(body).toContain('* List C\n');
  expect(body).not.toContain('Gamma Card');
  await excludeExportFields(page, anchor, ['dates', 'labels', 'description', 'checklists']);
  const selected = await page.request.get(await anchor.getAttribute('href'));
  expect(selected.status()).toBe(200);
  expect(await selected.text()).toContain('** TODO Alpha Card\n* List B');

  const unauthorized = new URL(href, page.url());
  unauthorized.searchParams.set('authToken', user2.token);
  const refused = await page.request.get(unauthorized.toString());
  expect([401, 403]).toContain(refused.status());
  expect(await refused.text()).not.toContain('Alpha Card');
});

test('Org mode export resolves custom field values and protects admin-only fields', async ({ boardPage: page, board, user, user2 }) => {
  const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  const definitions = [
    { _id: 'org-number-' + card._id, name: 'Estimated hours', type: 'number' },
    { _id: 'org-check-' + card._id, name: 'Reviewed', type: 'checkbox' },
    { _id: 'org-select-' + card._id, name: 'Release stage', type: 'dropdownMultiSelect', settings: {
      dropdownItems: [{ _id: 'draft', name: 'Draft' }, { _id: 'approved', name: 'Approved' }],
    } },
    { _id: 'org-secret-' + card._id, name: 'Internal notes', type: 'text', adminOnly: true },
  ];
  db.insertMany('customFields', definitions.map((def, sort) => ({
    settings: {}, ...def, sort, boardIds: [board.boardId],
  })));
  db.updateOne('cards', { _id: card._id }, { $set: { customFields: definitions.map((def, index) => ({
    _id: def._id, value: [0, false, ['draft', 'approved'], 'restricted prose'][index],
  })) } });
  db.updateOne('boards', { _id: board.boardId }, { $push: {
    members: { userId: user2.id, isActive: true, isAdmin: false, isNoComments: false, isCommentOnly: false },
  } });

  const url = `/api/boards/${board.boardId}/export/orgmode`;
  const owner = await exportFields(page, url, 'custom-fields', user);
  expect(owner.status()).toBe(200);
  const contents = await owner.text();
  expect(contents).toContain('   :Estimated_hours: 0');
  expect(contents).toContain('   :Reviewed: false');
  expect(contents).toContain('   :Release_stage: Draft, Approved');
  expect(contents).toContain('   :Internal_notes: restricted prose');

  const unselected = await exportFields(page, url, 'description', user);
  expect(unselected.status()).toBe(200);
  expect(await unselected.text()).not.toMatch(/Estimated_hours|Reviewed|Release_stage|restricted prose/);

  const member = await page.request.get(url + '?fields=custom-fields&authToken=' + encodeURIComponent(user2.token));
  expect(member.status()).toBe(403);
  expect(await member.text()).not.toMatch(/Internal_notes|restricted prose/);
});

test('Nullboard export preserves list identity, raw notes and selected content', async ({ boardPage: page, board, user2 }) => {
  const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  const createdAt = new Date('2024-03-10T00:00:00.123Z');
  db.updateOne('boards', { _id: board.boardId }, { $set: {
    createdAt, labels: [{ _id: 'nbx-raw', name: 'raw', color: 'red' }],
  } });
  db.updateMany('lists', { _id: { $in: board.listIds.slice(0, 2) } }, { $set: { title: 'Same title' } });
  db.updateOne('cards', { _id: card._id }, { $set: {
    title: 'Alpha\n  Card', description: 'First\nSecond  ', labelIds: ['nbx-raw'],
  } });
  db.updateOne('cards', { boardId: board.boardId, title: 'Gamma Card' }, { $set: { archived: true } });
  const checklistId = 'nbx-' + card._id;
  db.insertOne('checklists', { _id: checklistId, cardId: card._id, boardId: board.boardId, title: 'Review', sort: 0 });
  db.insertOne('checklistItems', { _id: 'nbx-item-' + card._id, checklistId, cardId: card._id, boardId: board.boardId,
    title: 'Read draft', isFinished: true, sort: 0 });

  const bp = new BoardPage(page);
  await bp.openSidebar();
  await page.locator('.board-sidebar .js-open-board-menu').click();
  await page.locator('.js-pop-over .js-export-board').click();
  const anchor = page.locator('.js-pop-over a[href*="/export/nullboard?"]');
  await expect(anchor).toBeVisible();
  const href = await anchor.getAttribute('href');
  const download = await page.request.get(href);
  expect(download.status()).toBe(200);
  await expect(anchor).toHaveAttribute('download', /\.nbx$/);
  const data = await download.json();
  expect(data).toMatchObject({ format: 20190412, id: createdAt.getTime(), revision: 1 });
  expect(data.lists).toEqual([
    { title: 'Same title', notes: [{ text: 'Alpha Card\nFirst\nSecond\n\nReview\n[x] Read draft', raw: true, min: false }] },
    { title: 'Same title', notes: [{ text: 'Beta Card', raw: false, min: false }] },
    { title: 'List C', notes: [] },
  ]);

  await excludeExportFields(page, anchor, ['board-header', 'description', 'labels', 'checklists']);
  const selected = await page.request.get(await anchor.getAttribute('href'));
  expect(selected.status()).toBe(200);
  expect(await selected.json()).toMatchObject({ id: data.id,
    lists: [{ notes: [{ text: 'Alpha Card', raw: false }] }, { notes: [{ text: 'Beta Card' }] }, { notes: [] }] });

  const unauthorized = new URL(href, page.url());
  unauthorized.searchParams.set('authToken', user2.token);
  const refused = await page.request.get(unauthorized.toString());
  expect([401, 403]).toContain(refused.status());
  expect(await refused.text()).not.toContain('Alpha Card');
});

test('Kanri export preserves column identity, due dates, tags and tasks', async ({ boardPage: page, board, user2 }) => {
  const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  const createdAt = new Date('2024-03-10T00:00:00.123Z');
  const modifiedAt = new Date('2024-03-11T00:00:00.456Z');
  db.updateOne('boards', { _id: board.boardId }, { $set: {
    createdAt, modifiedAt, labels: [{ _id: 'kanri-red', name: 'Release', color: 'red' }],
  } });
  db.updateMany('lists', { _id: { $in: board.listIds.slice(0, 2) } }, { $set: { title: 'Same title' } });
  const dueDate = new Date('2024-03-15T16:25:00Z');
  db.updateOne('cards', { _id: card._id }, { $set: {
    labelIds: ['kanri-red'], description: 'Review notes', dueAt: dueDate, dueComplete: true, color: 'red',
  } });
  db.updateOne('cards', { boardId: board.boardId, title: 'Gamma Card' }, { $set: { archived: true } });
  const checklistId = 'kanri-' + card._id;
  db.insertOne('checklists', { _id: checklistId, cardId: card._id, boardId: board.boardId, title: 'Review', sort: 0 });
  db.insertOne('checklistItems', { _id: 'kanri-item-' + card._id, checklistId, cardId: card._id, boardId: board.boardId,
    title: 'Read draft', isFinished: true, sort: 0 });

  const bp = new BoardPage(page);
  await bp.openSidebar();
  await page.locator('.board-sidebar .js-open-board-menu').click();
  await page.locator('.js-pop-over .js-export-board').click();
  const anchor = page.locator('.js-pop-over a[href*="/export/kanri?"]');
  await expect(anchor).toBeVisible();
  const href = await anchor.getAttribute('href');
  const download = await page.request.get(href);
  expect(download.status()).toBe(200);
  const doc = await download.json();
  expect(doc).toMatchObject({ id: board.boardId, lastEdited: modifiedAt.toISOString(), createdAt: createdAt.toISOString(),
    background: null, globalTags: [{ id: 'kanri-red', text: 'Release', color: '#eb4646', style: 'background-color: #eb4646; color: #000000' }] });
  expect(doc.columns).toMatchObject([
    { id: board.listIds[0], title: 'Same title', cards: [{ id: card._id, name: 'Alpha Card',
      description: 'Review notes', dueDate: dueDate.toISOString(), isDueDateCompleted: true, color: 'bg-red-600',
      tasks: [{ id: card._id + '-task-1', name: 'Read draft', finished: true }], tags: doc.globalTags }] },
    { id: board.listIds[1], title: 'Same title', cards: [{ name: 'Beta Card' }] },
    { id: board.listIds[2], title: 'List C', cards: [] },
  ]);
  await excludeExportFields(page, anchor, ['description', 'dates', 'labels', 'checklists']);
  const selected = await page.request.get(await anchor.getAttribute('href'));
  expect(selected.status()).toBe(200);
  const filtered = await selected.json();
  expect(filtered.globalTags).toEqual([]);
  expect(filtered.columns[0].cards[0]).toMatchObject({
    name: 'Alpha Card', description: '', dueDate: null, isDueDateCompleted: false, tasks: [], tags: [],
  });

  const unauthorized = new URL(href, page.url());
  unauthorized.searchParams.set('authToken', user2.token);
  const refused = await page.request.get(unauthorized.toString());
  expect([401, 403]).toContain(refused.status());
  expect(await refused.text()).not.toContain('Alpha Card');
});

test('Trello JSON export preserves archived cards, members, comments and checklists', async ({ boardPage: page, board, user, user2 }) => {
  const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  const modifiedAt = new Date('2024-03-11T00:00:00.456Z');
  db.updateOne('lists', { _id: board.listIds[0] }, { $set: { archived: true } });
  db.updateOne('cards', { _id: card._id }, { $set: {
    archived: true, assignees: [user.id], modifiedAt, description: 'Review notes',
  } });
  const checklist = 'trello-check-' + card._id;
  db.insertOne('checklists', { _id: checklist, cardId: card._id, boardId: board.boardId, title: 'Review', sort: 0 });
  db.insertOne('checklistItems', { _id: 'trello-item-' + card._id, checklistId: checklist, cardId: card._id,
    boardId: board.boardId, title: 'Read draft', isFinished: true, sort: 0 });
  db.insertOne('card_comments', { _id: 'trello-comment-' + card._id, cardId: card._id, boardId: board.boardId,
    userId: user.id, text: 'Looks good', createdAt: modifiedAt });

  await new BoardPage(page).openSidebar();
  await page.locator('.board-sidebar .js-open-board-menu').click();
  await page.locator('.js-pop-over .js-export-board').click();
  const anchor = page.locator('.js-pop-over a[href*="/export/trello?"]');
  await expect(anchor).toBeVisible();
  const href = await anchor.getAttribute('href');
  const download = await page.request.get(href);
  expect(download.status()).toBe(200);
  const output = await download.json();
  const username = db.findOne('users', { _id: user.id }).username;
  const cardOut = output.cards.find(item => item.id === card._id);
  expect(output.lists[0]).toMatchObject({ id: board.listIds[0], closed: true, pos: 1 });
  expect(cardOut).toMatchObject({ name: 'Alpha Card', desc: 'Review notes', closed: true, dateLastActivity: modifiedAt.toISOString(),
    idMembers: [username], idChecklists: [card._id + '-checklist-1'] });
  expect(output.members).toContainEqual({ id: username, username, fullName: username });
  expect(output.checklists[0]).toMatchObject({ id: cardOut.idChecklists[0], idCard: card._id,
    checkItems: [{ name: 'Read draft', state: 'complete' }] });
  expect(output.actions[0]).toMatchObject({ type: 'commentCard', idMemberCreator: username, data: { text: 'Looks good', card: { id: card._id } } });

  await excludeExportFields(page, anchor, ['description', 'people', 'comments', 'checklists']);
  const selected = await page.request.get(await anchor.getAttribute('href'));
  expect(selected.status()).toBe(200);
  const filtered = await selected.json();
  expect(filtered).toMatchObject({ members: [], actions: [], checklists: [] });
  expect(filtered.cards.find(item => item.id === card._id)).toMatchObject({ desc: '', idMembers: [], idChecklists: [] });
  const unauthorized = new URL(href, page.url());
  unauthorized.searchParams.set('authToken', user2.token);
  expect([401, 403]).toContain((await page.request.get(unauthorized.toString())).status());
});

test('Trello JSON export preserves typed custom fields and protected access', async ({ boardPage: page, board, user, user2 }) => {
  const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  const samples = [
    ['Estimate', 'number', 0, { number: '0' }],
    ['Reviewed', 'checkbox', false, { checked: 'false' }],
    ['Deadline', 'date', '2024-03-15T00:00:00.000Z', { date: '2024-03-15T00:00:00.000Z' }],
    ['Private notes', 'text', 'restricted prose', { text: 'restricted prose' }],
  ];
  const definitions = samples.map(([name, type], index) => ({
    _id: `trello-field-${index}-${card._id}`, name, type, sort: index,
    settings: {}, boardIds: [board.boardId], adminOnly: name === 'Private notes',
  }));
  db.insertMany('customFields', definitions);
  db.updateOne('cards', { _id: card._id }, { $set: {
    customFields: definitions.map((def, index) => ({ _id: def._id, value: samples[index][2] })),
  } });
  db.updateOne('boards', { _id: board.boardId }, { $push: {
    members: { userId: user2.id, isActive: true, isAdmin: false },
  } });

  const path = `/api/boards/${board.boardId}/export/trello`;
  const result = await exportFields(page, path, 'custom-fields', user);
  expect(result.status()).toBe(200);
  const output = await result.json();
  const values = output.cards.find(item => item.id === card._id).customFieldItems;
  for (const [name, type, , expectedValue] of samples) {
    const field = output.customFields.find(item => item.name === name);
    expect(field).toMatchObject({ type, modelType: 'board', idModel: board.boardId });
    expect(values.find(item => item.idCustomField === field.id)).toMatchObject({
      idModel: card._id, modelType: 'card', value: expectedValue,
    });
  }

  const selected = await exportFields(page, path, 'description', user);
  expect(selected.status()).toBe(200);
  const filtered = await selected.json();
  expect(filtered.customFields).toEqual([]);
  expect(filtered.cards.every(item => item.customFieldItems.length === 0)).toBe(true);

  const member = await page.request.get(path + '?fields=custom-fields&authToken=' + encodeURIComponent(user2.token));
  expect(member.status()).toBe(403);
  expect(await member.text()).not.toContain('restricted prose');

  output.customFields.push({ id: 'trello-stage', name: 'Stage', type: 'list',
    display: { cardFront: true }, options: [{ id: 'option-ready', value: { text: 'Ready' } }] });
  values.push({ idCustomField: 'trello-stage', idValue: 'option-ready' });
  let restoredId;
  try {
    await navigateInApp(page, '/import/trello');
    await page.locator('.js-method-file').check();
    await page.locator('#import-textarea').fill(JSON.stringify(output));
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    restoredId = page.url().match(/\/b\/([^/]+)/)[1];
    const restored = db.findOne('cards', { boardId: restoredId, title: 'Alpha Card' });
    const restoredFields = db.find('customFields', { boardIds: restoredId });
    const restoredValue = name => restored.customFields.find(item =>
      item._id === restoredFields.find(field => field.name === name)._id).value;
    expect(restoredValue('Estimate')).toBe(0);
    expect(restoredValue('Reviewed')).toBe(false);
    expect(restoredValue('Deadline')).toBe('2024-03-15T00:00:00.000Z');
    expect(restoredValue('Private notes')).toBe('restricted prose');
    const stage = restoredFields.find(field => field.name === 'Stage');
    expect(stage.type).toBe('dropdown');
    expect(stage.settings.dropdownItems.find(option => option._id === restoredValue('Stage')).name).toBe('Ready');
  } finally {
    if (restoredId) db.cleanup({ boardIds: [restoredId] });
  }
});

test('Trello ZIP export keeps same-named attachments separate and supports field selection', async ({ boardPage: page, request, board, user, user2 }) => {
  const JSZip = require('jszip');
  const cards = db.find('cards', { boardId: board.boardId });
  const files = [];
  for (const [index, card] of cards.slice(0, 2).entries()) {
    const bytes = Buffer.from([0, index, 255, 42]);
    const query = new URLSearchParams({ boardId: board.boardId, swimlaneId: board.swimlaneId,
      listId: card.listId, cardId: card._id, fileName: 'same.bin', fileType: 'application/octet-stream' });
    const upload = await request.post(`/api/attachment/upload?${query}`, {
      headers: { Authorization: `Bearer ${user.token}`, 'Content-Type': 'application/octet-stream' }, data: bytes,
    });
    expect(upload.status()).toBe(200);
    const { attachmentId } = await upload.json();
    const stored = db.findOne('attachments', { _id: attachmentId });
    files.push({ attachmentId, cardId: card._id, name: stored.name, bytes });
  }
  await new BoardPage(page).openSidebar();
  await page.locator('.board-sidebar .js-open-board-menu').click();
  await page.locator('.js-pop-over .js-export-board').click();
  const anchor = page.locator('.js-pop-over a[href*="/export/trellozip?"]');
  await expect(anchor).toBeVisible();
  const href = await anchor.getAttribute('href');
  const result = await page.request.get(href);
  expect(result.status()).toBe(200);
  expect(result.headers()['content-type']).toContain('application/zip');
  const archive = await JSZip.loadAsync(await result.body());
  const doc = JSON.parse(await archive.file('board.json').async('string'));
  for (const { attachmentId, cardId, name, bytes } of files) {
    const card = doc.cards.find(item => item.id === cardId);
    expect(card.attachments).toMatchObject([{ id: attachmentId, fileName: name, bytes: bytes.length }]);
    expect(await archive.file(`attachments/${attachmentId}_${name}`).async('nodebuffer')).toEqual(bytes);
  }
  await excludeExportFields(page, anchor, ['attachments']);
  const selected = await page.request.get(await anchor.getAttribute('href'));
  expect(selected.status()).toBe(200);
  const withoutFiles = await JSZip.loadAsync(await selected.body());
  expect(Object.keys(withoutFiles.files)).toEqual(['board.json']);
  const filtered = JSON.parse(await withoutFiles.file('board.json').async('string'));
  expect(filtered.cards.every(card => card.attachments.length === 0)).toBe(true);

  const unauthorized = new URL(href, page.url());
  unauthorized.searchParams.set('authToken', user2.token);
  expect([401, 403]).toContain((await page.request.get(unauthorized.toString())).status());

  // Put the files in the opposite order from the card metadata so matching
  // by a shared filename alone would attach the wrong bytes to both cards.
  const reordered = new JSZip();
  reordered.file('board.json', JSON.stringify(doc));
  for (const card of [...doc.cards].reverse()) {
    for (const attachment of card.attachments) {
      const key = `attachments/${attachment.id}_${attachment.fileName}`;
      reordered.file(key, await archive.file(key).async('nodebuffer'));
    }
  }

  let importedId;
  try {
    await navigateInApp(page, '/import/trello');
    await page.locator('.js-method-file').check();
    await page.locator('.js-import-zip-file').setInputFiles({
      name: 'trello.zip', mimeType: 'application/zip', buffer: await reordered.generateAsync({ type: 'nodebuffer' }),
    });
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    importedId = page.url().match(/\/b\/([^/]+)/)[1];
    const reexport = await page.request.get(`/api/boards/${importedId}/export?authToken=${encodeURIComponent(user.token)}`);
    expect(reexport.status()).toBe(200);
    const restored = await reexport.json();
    for (const original of files) {
      const source = cards.find(card => card._id === original.cardId);
      const target = restored.cards.find(card => card.title === source.title);
      const file = restored.attachments.find(item => item.cardId === target._id);
      expect(Buffer.from(file.file, 'base64')).toEqual(original.bytes);
    }
  } finally {
    if (importedId) db.cleanup({ boardIds: [importedId] });
  }
});

test('Trello ZIP uses the importer for source people when chosen', async ({ loggedInPage: page, user }) => {
  const JSZip = require('jszip');
  const person = db.uniqueSuffix();
  const document = read('trello');
  document.name = 'Trello ZIP import people ' + person;
  document.members = [{ id: person, username: person, fullName: 'Imported member' }];
  document.cards[0].idMembers = [person];
  document.cards[0].attachments = [];
  const zip = new JSZip();
  zip.file('board.json', JSON.stringify(document));

  let boardId;
  try {
    await navigateInApp(page, '/import/trello');
    await page.locator('.js-method-file').check();
    await page.locator('.js-import-members-mode[data-mode="me"]').click();
    await page.locator('.js-import-zip-file').setInputFiles({
      name: 'board.zip', mimeType: 'application/zip', buffer: await zip.generateAsync({ type: 'nodebuffer' }),
    });
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    const [card] = db.find('cards', { boardId });
    expect(card.members).toEqual([user.id]);
    expect(db.find('users', { importUsernames: person })).toHaveLength(0);
  } finally {
    if (boardId) db.cleanup({ boardIds: [boardId] });
    db.deleteOne('users', { _id: person, loginDisabled: true });
  }
});

test('Trello rejects malformed lists before creating a board and still imports valid ZIP entries', async ({ loggedInPage: page, user }) => {
  const JSZip = require('jszip');
  const english = require('../../../imports/i18n/data/en.i18n.json');
  const suffix = db.uniqueSuffix();
  const valid = {
    name: 'Valid Trello ' + suffix, prefs: { background: 'blue', permissionLevel: 'private' },
    lists: [{ id: 'list', name: 'Ready', closed: 'false', pos: '8' }], cards: [],
  };
  const invalid = { ...valid, name: 'Invalid Trello ' + suffix, lists: [...valid.lists, null] };
  const boards = () => db.find('boards', { title: { $in: [valid.name, invalid.name] } }, { title: 1 });
  try {
    await navigateInApp(page, '/import/trello');
    await page.locator('.js-method-file').check();
    await page.locator('#import-textarea').fill(JSON.stringify(invalid));
    const response = page.waitForResponse('**/import-trello');
    await page.locator('.js-import-without-mapping').click();
    expect((await response).status()).toBe(400);
    await expect(page.locator('.import-page .warning')).toHaveText(english['error-json-schema']);
    expect(boards()).toHaveLength(0);

    const rest = await page.request.post('/api/boards/import/trello', {
      headers: { Authorization: `Bearer ${user.token}` }, data: { board: invalid },
    });
    expect(rest.status()).toBe(400);
    expect(await rest.json()).toEqual({ error: 'error-json-schema' });
    expect(boards()).toHaveLength(0);

    const zip = new JSZip();
    zip.file('invalid.json', JSON.stringify(invalid));
    zip.file('valid.json', JSON.stringify(valid));
    const result = await page.request.post('/import-trello', {
      headers: { 'Content-Type': 'application/zip' },
      data: await zip.generateAsync({ type: 'nodebuffer' }),
    });
    expect(result.status()).toBe(200);
    const { boardIds, errors } = await result.json();
    expect(errors).toEqual([{ board: invalid.name, error: 'error-json-schema' }]);
    expect(boardIds).toHaveLength(1);
    expect(boards()).toEqual([{ _id: boardIds[0], title: valid.name }]);
    expect(db.find('lists', { boardId: boardIds[0] })).toMatchObject([{ title: 'Ready', archived: false, sort: 8 }]);
  } finally {
    db.cleanup({ boardIds: boards().map(board => board._id) });
  }
});

test('Trello ZIP imports multiple boards without mixing same-named attachments', async ({ loggedInPage: page, user }) => {
  const JSZip = require('jszip');
  const zip = new JSZip();
  const suffix = db.uniqueSuffix();
  const boards = [['first', Buffer.from([0, 1, 255])], ['second', Buffer.from([0, 2, 255])]];
  for (const [name, bytes] of boards) {
    const title = name + suffix;
    zip.file(`${title}/board.json`, JSON.stringify({
      name: title, prefs: { background: 'blue', permissionLevel: 'private' },
      lists: [{ id: 'list', name: 'List', pos: 1, closed: false }],
      cards: [{ id: 'card', idList: 'list', name: title, pos: 1,
        dateLastActivity: '2024-03-15T00:00:00.000Z',
        attachments: [{ id: 'file', fileName: 'same.bin', name: 'same.bin', mimeType: 'application/octet-stream', isUpload: true }] }],
      labels: [], members: [], actions: [], checklists: [],
    }));
    zip.file(`${title}/attachments/file_same.bin`, bytes);
  }
  const importedIds = [];
  try {
    await navigateInApp(page, '/import/trello');
    await page.locator('.js-method-file').check();
    await page.locator('.js-import-zip-file').setInputFiles({
      name: 'boards.zip', mimeType: 'application/zip', buffer: await zip.generateAsync({ type: 'nodebuffer' }),
    });
    await page.locator('.js-import-without-mapping').click();
    await expect(page).toHaveURL(url => url.pathname === '/');
    for (const [name, bytes] of boards) {
      const imported = db.findOne('boards', { title: name + suffix });
      expect(imported).toBeTruthy();
      importedIds.push(imported._id);
      const result = await page.request.get(`/api/boards/${imported._id}/export?authToken=${encodeURIComponent(user.token)}`);
      expect(result.status()).toBe(200);
      const restored = await result.json();
      expect(restored.attachments).toHaveLength(1);
      expect(Buffer.from(restored.attachments[0].file, 'base64')).toEqual(bytes);
    }
  } finally {
    const ids = boards.map(([name]) => db.findOne('boards', { title: name + suffix })?._id).filter(Boolean);
    db.cleanup({ boardIds: [...new Set([...importedIds, ...ids])] });
  }
});

test('Trello import resolves existing usernames and keeps unmatched people inactive', async ({ loggedInPage: page, user2 }) => {
  const username = db.findOne('users', { _id: user2.id }).username;
  const title = 'Trello people ' + db.uniqueSuffix();
  const document = {
    name: title, prefs: { background: 'blue', permissionLevel: 'private' },
    memberships: [{ idMember: 'existing', memberType: 'normal' }],
    members: [{ id: 'existing', username, fullName: 'Existing user' },
      { id: 'unmatched', username: 'trello-' + db.uniqueSuffix(), fullName: 'Imported reviewer' }],
    lists: [{ id: 'list', name: 'List', pos: 1, closed: false }],
    cards: [{ id: 'card', idList: 'list', name: 'Task', pos: 1,
      dateLastActivity: '2024-03-15T00:00:00.000Z', idMembers: ['existing', 'unmatched'] }],
    labels: [], checklists: [],
    actions: [{ id: 'comment', type: 'commentCard', idMemberCreator: 'unmatched',
      date: '2024-03-15T00:00:00.000Z', data: { card: { id: 'card' }, text: 'Review complete' } }],
  };
  let boardId, placeholder;
  try {
    await navigateInApp(page, '/import/trello');
    await page.locator('.js-method-file').check();
    await page.locator('#import-textarea').fill(JSON.stringify(document));
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    const board = db.findOne('boards', { _id: boardId });
    const card = db.findOne('cards', { boardId, title: 'Task' });
    const comment = db.findOne('card_comments', { cardId: card._id });
    placeholder = comment.userId;
    expect(placeholder).not.toBe(user2.id);
    expect(db.findOne('users', { _id: placeholder })).toMatchObject({
      loginDisabled: true, profile: { fullname: 'Imported reviewer' },
    });
    expect(card.members).toEqual(expect.arrayContaining([user2.id, placeholder]));
    for (const userId of [user2.id, placeholder]) {
      expect(board.members.find(member => member.userId === userId)).toMatchObject({ isActive: false, isAdmin: false });
    }
  } finally {
    if (boardId) db.cleanup({ boardIds: [boardId] });
    if (placeholder && placeholder !== user2.id) db.deleteOne('users', { _id: placeholder, loginDisabled: true });
  }
});

for (const source of ['ZIP', 'JSON']) test(`Trello ${source} member mapping overrides a username without granting board access`, async ({ loggedInPage: page, user2 }) => {
  const JSZip = require('jszip');
  const title = 'Trello mapping ' + db.uniqueSuffix();
  const username = db.findOne('users', { _id: user2.id }).username;
  const extra = source === 'ZIP' ? Array.from({ length: 180 }, (_, index) => ({
    id: 'trello-person-with-a-long-source-identifier-' + index,
    username: 'external-' + index,
  })) : [];
  const trello = JSON.stringify({
    name: title, prefs: { background: 'blue', permissionLevel: 'private' },
    members: [{ id: 'person', username: 'external', fullName: 'Source member' }, ...extra],
    lists: [{ id: 'list', name: 'List', pos: 1, closed: false }],
    cards: [{ id: 'card', idList: 'list', name: 'Task', pos: 1, dateLastActivity: '2024-03-15T00:00:00.000Z', idMembers: ['person'] }],
    labels: [], checklists: [], actions: [],
  });
  let imported;
  try {
    await navigateInApp(page, '/import/trello');
    await page.locator('.js-method-file').check();
    if (source === 'ZIP') {
      const archive = new JSZip();
      archive.file('board.json', trello);
      await page.locator('.js-import-zip-file').setInputFiles({
        name: 'board.zip', mimeType: 'application/zip', buffer: await archive.generateAsync({ type: 'nodebuffer' }),
      });
    } else {
      await page.locator('#import-textarea').fill(trello);
    }
    await page.locator('.js-import-members-mode[data-mode="map"]').click();
    await page.locator('input.primary.wide[type="submit"]').click();
    await expect(page.locator('.mapping-list .js-select-member')).toHaveCount(extra.length + 1);
    expect(db.findOne('boards', { title })).toBeNull();
    const member = page.locator('.mapping-list .js-select-member').filter({ hasText: 'Source member' });
    await member.click();
    const search = page.locator('.js-search-member-input');
    await search.fill('missing-' + db.uniqueSuffix());
    await expect(page.locator('.js-pop-over .manage-member-section')).toContainText('No results');
    await search.fill(username);
    await page.locator(`.js-select-import[data-id="${user2.id}"]`).click();
    await expect(member).toHaveClass(/filled/);
    await page.locator('.map-members input[type="submit"]').click();
    await waitForImportedBoard(page);
    imported = db.findOne('boards', { title });
    expect(imported.members.find(member => member.userId === user2.id))
      .toMatchObject({ isActive: false, isAdmin: false });
    expect(db.findOne('cards', { boardId: imported._id, title: 'Task' }).members).toContain(user2.id);
  } finally {
    if (imported) db.cleanup({ boardIds: [imported._id] });
    if (extra.length) db.deleteMany('users', { _id: { $in: extra.map(person => person.id) }, loginDisabled: true });
  }
});

test('Deck export separates same-named stacks and preserves completed cards', async ({ boardPage: page, board, user, user2 }) => {
  const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  const username = db.findOne('users', { _id: user.id }).username;
  const due = new Date('2024-03-15T16:25:00Z');
  db.updateMany('lists', { _id: { $in: board.listIds.slice(0, 2) } }, { $set: { title: 'Same title' } });
  db.updateOne('boards', { _id: board.boardId }, { $set: {
    labels: [{ _id: 'deck-label', name: 'Release', color: 'blue' }],
  } });
  db.updateOne('cards', { _id: card._id }, { $set: {
    description: 'Review notes', dueAt: due, dueComplete: true, assignees: [user.id],
    labelIds: ['deck-label'], userId: user.id,
  } });
  db.updateOne('cards', { boardId: board.boardId, title: 'Gamma Card' }, { $set: { archived: true } });
  db.insertOne('card_comments', { _id: 'deck-comment-' + card._id, cardId: card._id, boardId: board.boardId,
    userId: user.id, text: 'Looks good', createdAt: due });

  await new BoardPage(page).openSidebar();
  await page.locator('.board-sidebar .js-open-board-menu').click();
  await page.locator('.js-pop-over .js-export-board').click();
  const anchor = page.locator('.js-pop-over a[href*="/export/deck?"]');
  await expect(anchor).toBeVisible();
  const href = await anchor.getAttribute('href');
  const response = await page.request.get(href);
  expect(response.status()).toBe(200);
  const output = await response.json();
  expect(output.stacks).toMatchObject([
    { title: 'Same title', cards: [{ title: 'Alpha Card', description: 'Review notes', duedate: due.toISOString(),
      done: true, labels: [{ title: 'Release' }], owner: { uid: username },
      assignedUsers: [{ participant: { uid: username } }],
      comments: [{ message: 'Looks good', actorId: username, creationDateTime: due.toISOString() }] }] },
    { title: 'Same title', cards: [{ title: 'Beta Card' }] },
    { title: 'List C', cards: [] },
  ]);

  await excludeExportFields(page, anchor, ['description', 'dates', 'labels', 'people', 'comments']);
  const filtered = await page.request.get(await anchor.getAttribute('href'));
  expect(filtered.status()).toBe(200);
  expect((await filtered.json()).stacks[0].cards[0]).toEqual({ title: 'Alpha Card', description: '', labels: [], done: true });
  const unauthorized = new URL(href, page.url());
  unauthorized.searchParams.set('authToken', user2.token);
  expect([401, 403]).toContain((await page.request.get(unauthorized.toString())).status());

  let importedId;
  try {
    await navigateInApp(page, '/import/deck');
    await page.locator('.js-method-file').check();
    await page.locator('#import-textarea').fill(JSON.stringify(output));
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    importedId = page.url().match(/\/b\/([^/]+)/)[1];
    const restored = db.findOne('cards', { boardId: importedId, title: 'Alpha Card' });
    const second = db.findOne('cards', { boardId: importedId, title: 'Beta Card' });
    expect(second.listId).not.toBe(restored.listId);
    expect(restored).toMatchObject({ description: 'Review notes', dueComplete: true });
    expect(new Date(restored.dueAt).toISOString()).toBe(due.toISOString());
    expect(db.findOne('card_comments', { cardId: restored._id }).text).toBe('Looks good');
  } finally {
    if (importedId) db.cleanup({ boardIds: [importedId] });
  }
});

test('every external export menu link returns text and refuses an unrelated user', async ({ boardPage: page, board, user2 }) => {
  const bp = new BoardPage(page);
  await bp.openSidebar();
  await page.locator('.board-sidebar .js-open-board-menu').click();
  await page.locator('.js-pop-over .js-export-board').click();
  // Include description through the actual shared selection controls.
  const details = page.locator('.js-export-card-details-toggle');
  if (await details.getAttribute('aria-checked') !== 'true') await details.click();
  for (const format of ['trello', 'jira', 'kanboard', 'deck', 'openproject', 'github', 'gitlab', 'gitea', 'forgejo', 'asana', 'zenkit', 'markdown', 'leo', 'todotxt', 'taskwarrior', 'focalboard', 'todoist', 'meistertask', 'obsidian', 'linear', 'ticktick', 'clickup', 'nullboard', 'kanri', 'pivotal', 'redmine', 'tasksorg', 'superproductivity', 'taiga', 'quire', 'notion', 'opml', 'orgmode']) {
    await test.step(format, async () => {
      const anchor = page.locator(`.js-pop-over a[href*="/export/${format}?"]:not([href*="archived=true"])`);
      await expect(anchor).toBeVisible();
      const href = await anchor.getAttribute('href');
      const response = await page.request.get(href);
      expect(response.status()).toBe(200);
      expect(await response.text()).toContain('Alpha Card');
      const unauthorized = new URL(href, page.url());
      unauthorized.searchParams.set('authToken', user2.token);
      const refused = await page.request.get(unauthorized.toString());
      expect([401, 403]).toContain(refused.status());
    });
  }
});

test('Jira: the board menu exports issue fields and honors field selection', async ({ boardPage: page, board }) => {
  const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  db.updateOne('cards', { _id: card._id }, { $set: { description: 'Jira audit notes', spentTime: 1.25,
    dueAt: new Date('2026-10-10T00:00:00Z') } });
  const checklistId = 'jira-' + card._id;
  db.insertOne('checklists', { _id: checklistId, cardId: card._id, boardId: board.boardId, title: 'Review', sort: 0 });
  db.insertOne('checklistItems', { _id: 'jira-item-' + card._id, checklistId, cardId: card._id, boardId: board.boardId,
    title: 'Review draft', isFinished: true, sort: 0 });
  const bp = new BoardPage(page);
  await bp.openSidebar();
  await page.locator('.board-sidebar .js-open-board-menu').click();
  await page.locator('.js-pop-over .js-export-board').click();
  const anchor = page.locator('.js-pop-over a[href*="/export/jira?"]:not([href*="archived=true"])');
  await expect(anchor).toBeVisible();
  const downloaded = page.waitForEvent('download');
  await anchor.click();
  expect((await downloaded).suggestedFilename()).toMatch(/-jira\.json$/);
  const href = new URL(await anchor.getAttribute('href'), page.url());
  href.searchParams.set('fields', 'description,dates,checklists');
  const response = await page.request.get(href.toString());
  expect(response.status()).toBe(200);
  const { issues } = await response.json();
  const { key, fields } = issues.find(issue => issue.fields.summary === 'Alpha Card');
  expect(key).toMatch(/^WEKAN-\d+$/);
  expect(fields).toMatchObject({ description: 'Jira audit notes',
    status: { name: db.findOne('lists', { _id: card.listId }).title },
    timetracking: { timeSpentSeconds: 4500 },
    subtasks: [{ fields: { summary: 'Review draft', status: { statusCategory: { key: 'done' } } } }],
  });
  expect(new Date(fields.duedate).toISOString().slice(0, 10)).toBe('2026-10-10');
  expect(fields.reporter).toBeUndefined();
  href.searchParams.set('fields', 'description');
  const filtered = await page.request.get(href.toString());
  expect(filtered.status()).toBe(200);
  const selected = (await filtered.json()).issues.find(issue => issue.key === key).fields;
  for (const name of ['timetracking', 'duedate', 'subtasks']) expect(selected).not.toHaveProperty(name);
});

test('Wrike workflow: the export menu downloads list statuses and refuses an unrelated user', async ({ boardPage: page, board, user2 }) => {
  const bp = new BoardPage(page);
  await bp.openSidebar();
  await page.locator('.board-sidebar .js-open-board-menu').click();
  await page.locator('.js-pop-over .js-export-board').click();
  const anchor = page.locator('.js-pop-over a[href*="/export/wrikeworkflow?"]');
  await expect(anchor).toBeVisible();
  const href = await anchor.getAttribute('href');
  const response = await page.request.get(href);
  expect(response.status()).toBe(200);
  const workflow = await response.json();
  expect(workflow.kind).toBe('workflows');
  const lists = db.find('lists', { boardId: board.boardId, archived: false }).map(list => list.title);
  expect(workflow.data[0].customStatuses.map(status => status.name)).toEqual(expect.arrayContaining(lists));
  const unauthorized = new URL(href, page.url());
  unauthorized.searchParams.set('authToken', user2.token);
  expect([401, 403]).toContain((await page.request.get(unauthorized.toString())).status());
});

// A Kanri single-board export: columns, a card with its description, due date,
// tasks, colored tags and card color (models/lib/kanriFormat.js).
test('Kanri: a board export imports with its columns, description, due date, tasks, tags and colors', async ({ loggedInPage: page }) => {
  let boardId;
  const tag = { id: 'g1', text: expected.label, color: '#E44057', style: 'background-color: #E44057; color: #f4f4f5' };
  try {
    await navigateInApp(page, '/import/kanri');
    await page.locator('#import-textarea').fill(JSON.stringify({
      id: 'kb1', title: 'From Kanri', background: null, lastEdited: '2026-10-01T00:00:00.000Z', globalTags: [tag],
      columns: [
        { id: 'c1', title: 'Doing', cards: [{
          id: 'k1', name: expected.title, description: 'Two of them', color: 'bg-red-600',
          dueDate: '2026-10-10T12:00:00.000Z', isDueDateCompleted: true,
          tasks: [{ id: 't1', name: 'Call vendor', finished: true }, { id: 't2', name: 'Pay', finished: false }],
          tags: [tag],
        }] },
        { id: 'c2', title: 'Done', cards: [{ name: 'Finished task', color: '#0D9488' }] },
      ],
    }, null, 2));
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    const board = db.findOne('boards', { _id: boardId });
    expect(board.title).toBe('From Kanri');
    const cards = db.find('cards', { boardId });
    expect(cards).toHaveLength(2);
    const open = cards.find(card => card.title === expected.title);
    expect(open.labelIds.map(id => board.labels.find(l => l._id === id)).map(l => [l.name, l.color]))
      .toEqual([[expected.label, '#e44057']]);
    expect(open.description).toBe('Two of them');
    expect(open.color).toBe('red');
    expect(open.dueComplete).toBe(true);
    expect(new Date(open.dueAt).toISOString().slice(0, 10)).toBe('2026-10-10');
    expect(db.find('checklistItems', { cardId: open._id }).map(item => [item.title, item.isFinished]))
      .toEqual([['Call vendor', true], ['Pay', false]]);
    const finished = cards.find(card => card.title === 'Finished task');
    expect(finished.color).toBe('#0d9488');
    const lists = db.find('lists', { boardId });
    expect(lists.find(list => list._id === open.listId).title).toBe('Doing');
    expect(lists.find(list => list._id === finished.listId).title).toBe('Done');
    await expect(page.locator('.minicard-title', { hasText: expected.title })).toBeVisible();
  } finally { if (boardId) db.cleanup({ boardIds: [boardId] }); }
});

// Kanri's all-data export holds every board. Each is read into a swimlane of
// its own, and "One board per project" (models/lib/importSplit.js) makes each
// its own WeKan board - the whole Kanri app in one import.
test('Kanri: an all-data export imports every board, one board per project; other documents are refused', async ({ loggedInPage: page }) => {
  const boardIds = [];
  const kanriBoard = (id, title, card) => ({ id, title, columns: [{ id: `${id}-c`, title: 'Todo', cards: [{ name: card }] }] });
  try {
    await navigateInApp(page, '/import/kanri');
    await page.locator('#import-textarea').fill(JSON.stringify({
      activeTheme: 'dark', colors: {}, pins: [],
      boards: [kanriBoard('a', 'First Kanri board', expected.title), kanriBoard('b', 'Second Kanri board', 'Second card')],
    }));
    await page.locator('.js-import-split-toggle').click();
    await expect(page.locator('.js-import-split-toggle .materialCheckBox')).toHaveClass(/is-checked/);
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    const first = db.findOne('boards', { title: 'First Kanri board' });
    const second = db.findOne('boards', { title: 'Second Kanri board' });
    boardIds.push(first._id, second._id);
    expect(db.find('cards', { boardId: first._id }).map(card => card.title)).toEqual([expected.title]);
    expect(db.find('cards', { boardId: second._id }).map(card => card.title)).toEqual(['Second card']);
    await page.evaluate(() => Session.set('importSplitByProject', false));
  } finally { db.cleanup({ boardIds }); }
  // Negative: malformed JSON, a document without columns or boards, and an
  // all-data file without boards create nothing.
  await navigateInApp(page, '/import/kanri');
  await page.locator('#import-textarea').fill('{broken');
  await page.locator('.js-import-without-mapping').click();
  await expect(page.locator('.warning').first()).toBeVisible();
  const results = await page.evaluate(async () => {
    const attempt = async doc => {
      try { await Meteor.callAsync('importBoard', doc, {}, 'kanri'); return 'allowed'; } catch (e) { return e.error; }
    };
    return [await attempt({ title: 'Not a Kanri board' }), await attempt({ boards: [], colors: {} })];
  });
  expect(results).toEqual(['invalid-import-format', 'invalid-import-format']);
  await expect(page).toHaveURL(/\/import\/kanri$/);
});

// "Import many boards" (models/lib/importManyFiles.js): several files, and a
// .zip holding more, each its own board, with what each became listed.
test('CSV: importing multiple Jira exports preserves hyphenated labels', async ({ loggedInPage: page }) => {
  const marker = db.uid('jira-csv');
  const titles = [`${marker}-one`, `${marker}-two`];
  try {
    await navigateInApp(page, '/import/csv');
    await page.locator('.js-import-many-files').setInputFiles(titles.map((title, index) => ({
      name: `project-${index}.csv`,
      mimeType: 'text/csv',
      buffer: Buffer.from(`Summary,Status,Labels\n${title},Backlog,wekan-mass-test\n`),
    })));
    await page.locator('.js-import-without-mapping').click();
    await expect(page.locator('.js-import-many-results li.is-imported')).toHaveCount(2, { timeout: 60_000 });
    await expect(page.locator('.js-import-many-results li.is-failed')).toHaveCount(0);
    for (const title of titles) {
      const card = db.findOne('cards', { title });
      const board = db.findOne('boards', { _id: card.boardId });
      expect(board.labels.filter(label => card.labelIds.includes(label._id)))
        .toEqual([expect.objectContaining({ name: 'wekan-mass-test', color: 'black' })]);
    }
  } finally {
    const boardIds = titles.map(title => db.findOne('cards', { title })?.boardId).filter(Boolean);
    db.cleanup({ boardIds });
  }
});

test('Import many boards: several files and a .zip of them become one board each', async ({ loggedInPage: page }) => {
  const { zipSync, strToU8 } = require('../../../node_modules/fflate');
  const titles = ['Many A', 'Many B', 'Many C'];
  try {
    await navigateInApp(page, '/import/markdown');
    await page.evaluate(() => {
      const readFile = File.prototype.arrayBuffer;
      File.prototype.arrayBuffer = function () {
        if (this.name === 'unreadable.md') {
          File.prototype.arrayBuffer = readFile;
          return Promise.reject(new Error('File is no longer available'));
        }
        return readFile.call(this);
      };
    });
    await page.locator('.js-import-many-files').setInputFiles([
      { name: 'unreadable.md', mimeType: 'text/markdown', buffer: Buffer.from('# Unreadable') },
      { name: 'a.md', mimeType: 'text/markdown', buffer: Buffer.from(`# ${titles[0]}\n\n## To Do\n\n- [ ] ${expected.title}\n`) },
      { name: 'more.zip', mimeType: 'application/zip', buffer: Buffer.from(zipSync({
        'b.md': strToU8(`# ${titles[1]}\n\n## To Do\n\n- [ ] One\n`),
        'c.md': strToU8(`# ${titles[2]}\n\n## Doing\n\n- [ ] Two\n`),
        '__MACOSX/._b.md': strToU8('x'),
      })) },
      { name: 'broken.md', mimeType: 'text/markdown', buffer: Buffer.from('') },
    ]);
    await page.locator('.js-import-without-mapping').click();
    const results = page.locator('.js-import-many-results li');
    await expect(results).toHaveCount(5, { timeout: 60_000 });
    await expect(page.locator('.js-import-many-results li.is-imported')).toHaveCount(3);
    const boardId = db.findOne('boards', { title: titles[0] })._id;
    await expect(results.filter({ hasText: 'a.md' }).getByRole('link', { name: 'Open the board' }))
      .toHaveAttribute('href', `/b/${boardId}/board`);
    await expect(page.locator('.js-import-many-results li.is-failed a')).toHaveCount(0);
    await expect(results.filter({ hasText: 'broken.md' })).toHaveClass(/is-failed/);
    const unreadable = results.filter({ hasText: 'unreadable.md' });
    await expect(unreadable).toHaveClass(/is-failed/);
    await expect(unreadable).toContainText('File is no longer available');
    for (const title of titles) expect(db.find('boards', { title })).toHaveLength(1);
    expect(db.find('cards', { boardId: db.findOne('boards', { title: titles[0] })._id }).map(c => c.title)).toEqual([expected.title]);
    await page.locator('.js-import-many-all-boards').click();
    await expect(page).toHaveURL(/\/$/);
  } finally {
    db.cleanup({ boardIds: titles.map(title => db.findOne('boards', { title })).filter(Boolean).map(board => board._id) });
  }
});

// "Export all boards" (server/routes/exportAllBoards.js): Excel is one
// workbook with a sheet per board named after it; another format is a .zip
// with a file per board; another user's token gets none of them.
test('WeKan bulk ZIP imports each exported board, including Unicode filenames', async ({ boardPage: page, board, user }) => {
  const { unzipSync } = require('../../../node_modules/fflate');
  const unicodeTitle = `進行中-${db.uid('bulk')}`;
  const unicodeFilename = `${unicodeTitle}.json`;
  const extra = db.seedBoard({ ownerId: user.id, title: unicodeTitle });
  const originalIds = [board.boardId, extra.boardId];
  const titles = originalIds.map(_id => db.findOne('boards', { _id }).title);
  const importedTitles = titles.map(title => `${title} [1]`);
  const importedBoards = () => db.find('boards', { title: { $in: importedTitles }, 'members.userId': user.id });
  try {
    const response = await page.request.get('/api/export-all-boards/wekan', {
      params: { authToken: user.token, boardIds: originalIds.join(',') },
    });
    expect(response.status()).toBe(200);
    const archive = await response.body();
    expect(Object.keys(unzipSync(new Uint8Array(archive)))).toContain(unicodeFilename);

    await navigateInApp(page, '/import/wekan');
    await page.locator('.js-import-many-files').setInputFiles({
      name: 'wekan-boards-wekan.zip', mimeType: 'application/zip', buffer: archive,
    });
    await page.locator('.js-import-without-mapping').click();
    const results = page.locator('.js-import-many-results li');
    await expect(results).toHaveCount(2, { timeout: 60_000 });
    await expect(results.filter({ hasText: unicodeFilename })).toHaveClass(/is-imported/);
    await expect(page.locator('.js-import-many-results li.is-imported')).toHaveCount(2);
    expect(importedBoards().map(imported => imported.title).sort()).toEqual([...importedTitles].sort());
    const imported = importedBoards().find(candidate => candidate.title === importedTitles[0]);
    expect(db.find('cards', { boardId: imported._id }).map(card => card.title)).toContain('Alpha Card');
  } finally {
    db.cleanup({ boardIds: [extra.boardId, ...importedBoards().map(imported => imported._id)] });
  }
});

test('Export all boards: one workbook with a sheet per board, or a .zip with a file per board', async ({ boardPage: page, board, user, user2 }) => {
  const ExcelJS = require('../../../node_modules/@wekanteam/exceljs');
  const { unzipSync } = require('../../../node_modules/fflate');
  const extra = db.seedBoard({ ownerId: user.id, title: 'Second: board' });
  const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  const fieldId = db.uid('excel-field');
  const choice = { _id: db.uid('excel-choice'), name: 'Ready, pending review' };
  db.insertOne('customFields', { _id: fieldId, boardIds: [board.boardId], name: 'Release-stage',
    type: 'dropdownMultiSelect', settings: { dropdownItems: [choice] } });
  db.updateOne('cards', { _id: card._id }, { $set: { customFields: [{ _id: fieldId, value: [choice._id] }] } });
  try {
    // The All Boards sidebar offers it, each format a download link.
    await navigateInApp(page, '/');
    const settings = page.locator('.js-export-all-boards');
    if (!(await settings.isVisible().catch(() => false))) await page.locator('.js-toggle-page-sidebar').first().click();
    await settings.click();
    await expect(page.locator('a.export-all-boards-format[href*="/api/export-all-boards/excel"]')).toBeVisible();
    await expect(page.locator('a.export-all-boards-format[href$="/api/export-all-boards/wrike"], a.export-all-boards-format[href*="/api/export-all-boards/wrike?"]')).toBeVisible();
    await expect(page.locator('a.export-all-boards-format[href*="/api/export-all-boards/trello?"]')).toBeVisible();
    await expect(page.locator('a.export-all-boards-format[href*="/api/export-all-boards/trellozip"]')).toHaveCount(0);
    const wrike = await exportRequest(page, `/api/export-all-boards/wrike?boardIds=${board.boardId}`, user);
    expect(wrike.status()).toBe(200);
    const [wrikeFile] = Object.values(unzipSync(new Uint8Array(await wrike.body())));
    const wrikeBook = new ExcelJS.Workbook();
    await wrikeBook.xlsx.load(Buffer.from(wrikeFile));
    const tasks = wrikeBook.getWorksheet('Tasks');
    expect(tasks.getRow(1).values.slice(1, 4)).toEqual(['Key', 'Parent Task', 'Title']);
    expect(tasks.getSheetValues().flat()).toContain('Alpha Card');
    const excel = await page.request.get(`/api/export-all-boards/excel?authToken=${encodeURIComponent(user.token)}`);
    expect(excel.status()).toBe(200);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await excel.body());
    const sheets = workbook.worksheets.map(sheet => sheet.name);
    expect(sheets).toEqual(expect.arrayContaining([db.findOne('boards', { _id: board.boardId }).title.slice(0, 31), 'Second board']));
    expect(sheets).not.toContain('Activities');
    const boardTitle = db.findOne('boards', { _id: board.boardId }).title.slice(0, 31);
    const cells = workbook.getWorksheet(boardTitle).getSheetValues().flat();
    expect(cells).toContainEqual(expect.stringContaining('Release-stage'));
    expect(cells).toContain(JSON.stringify([choice.name]));
    const filtered = await page.request.get('/api/export-all-boards/excel', {
      params: { authToken: user.token, boardIds: board.boardId, fields: 'description' },
    });
    expect(filtered.status()).toBe(200);
    const filteredBook = new ExcelJS.Workbook();
    await filteredBook.xlsx.load(await filtered.body());
    const filteredCells = filteredBook.getWorksheet(boardTitle).getSheetValues().flat();
    expect(filteredCells).toContain('Alpha Card');
    expect(filteredCells).not.toContainEqual(expect.stringContaining('Release-stage'));
    const zip = await page.request.get(`/api/export-all-boards/markdown?authToken=${encodeURIComponent(user.token)}&boardIds=${board.boardId},${extra.boardId}`);
    expect(zip.status()).toBe(200);
    const files = Object.keys(unzipSync(new Uint8Array(await zip.body())));
    expect(files).toHaveLength(2);
    expect(files).toContain('Second-board.md');
    const theirs = await page.request.get(`/api/export-all-boards/markdown?authToken=${encodeURIComponent(user2.token)}&boardIds=${extra.boardId}`);
    expect(theirs.status()).toBe(404);
    expect((await page.request.get(`/api/export-all-boards/pdf?authToken=${encodeURIComponent(user.token)}`)).status()).toBe(404);
  } finally { db.cleanup({ boardIds: [extra.boardId] }); }
});

test('Export all boards ZIP only includes selected boards the user may export', async ({ boardPage: page, board, user, user2 }) => {
  const { unzipSync, strFromU8 } = require('../../../node_modules/fflate');
  const extra = db.seedBoard({ ownerId: user.id, title: 'Second: board' });
  const other = db.seedBoard({ ownerId: user2.id, title: 'Other board' });
  const requestExport = url => exportRequest(page, url, user);
  try {
    await navigateInApp(page, '/');
    const menu = page.locator('.js-export-all-boards');
    if (!(await menu.isVisible().catch(() => false))) await page.locator('.js-toggle-page-sidebar').first().click();
    await menu.click();
    const anchor = page.locator('a.export-all-boards-format[href*="/api/export-all-boards/markdown"]').first();
    await expect(anchor).toBeVisible();
    for (const format of ['jira', 'obsidian', 'taiga', 'wrikeworkflow']) {
      await expect(page.locator(`a.export-all-boards-format[href*="/api/export-all-boards/${format}"]`).last()).toBeVisible();
    }
    const endpoint = '/api/export-all-boards/markdown';
    const response = await requestExport(`${endpoint}?boardIds=${board.boardId},${extra.boardId},${other.boardId}&fields=description`);
    expect(response.status()).toBe(200);
    const files = unzipSync(new Uint8Array(await response.body()));
    expect(Object.keys(files)).toHaveLength(2);
    expect(strFromU8(files['Second-board.md'])).toContain('# Second: board');
    expect((await requestExport(`${endpoint}?boardIds=${other.boardId}`)).status()).toBe(404);
    const ids = Array.from({ length: 1000 }, (_, index) => String(index));
    expect((await requestExport(`${endpoint}?boardIds=${ids.join(',')},${extra.boardId}`)).status()).toBe(404);
    const withinLimit = ['0', '../invalid', ...ids.slice(0, 999), extra.boardId].join(',');
    const limited = await requestExport(`${endpoint}?boardIds=${withinLimit}`);
    expect(limited.status()).toBe(200);
    expect(Object.keys(unzipSync(new Uint8Array(await limited.body())))).toEqual(['Second-board.md']);
    const Papa = require('papaparse');
    for (const [format, filename, delimiter] of [['csv', 'Second-board.csv', ','], ['scsv', 'Second-board.csv', ';'], ['tsv', 'Second-board.tsv', '\t']]) {
      await expect(page.locator(`a.export-all-boards-format[href$="/${format}"], a.export-all-boards-format[href*="/${format}?"]`).first()).toBeVisible();
      const result = await requestExport(`/api/export-all-boards/${format}?boardIds=${extra.boardId}&fields=description`);
      expect(result.status()).toBe(200);
      const entries = unzipSync(new Uint8Array(await result.body()));
      expect(Object.keys(entries), entries['skipped.txt'] && strFromU8(entries['skipped.txt'])).toEqual([filename]);
      const table = Papa.parse(strFromU8(entries[filename]), { delimiter, skipEmptyLines: true }).data;
      expect(table[0]).toContain('Title');
      expect(table[0]).toContain('Description');
      expect(table[0]).not.toContain('Labels');
    }
    await expect(page.locator('a.export-all-boards-format[href*="/api/export-all-boards/wekan"]').first()).toBeVisible();
    const json = await requestExport(`/api/export-all-boards/wekan?boardIds=${extra.boardId}&fields=description&attachments=false`);
    expect(json.status()).toBe(200);
    const entries = unzipSync(new Uint8Array(await json.body()));
    expect(Object.keys(entries)).toEqual(['Second-board.json']);
    expect(JSON.parse(strFromU8(entries['Second-board.json']))).toMatchObject({ title: 'Second: board', comments: [] });
    await expect(page.locator('a.export-all-boards-format[href*="/api/export-all-boards/vikunja"]').first()).toBeVisible();
    const vikunja = await requestExport(`/api/export-all-boards/vikunja?boardIds=${extra.boardId}&fields=description`);
    expect(vikunja.status()).toBe(200);
    const archives = unzipSync(new Uint8Array(await vikunja.body()));
    expect(Object.keys(archives)).toEqual(['Second-board.zip']);
    const backup = unzipSync(archives['Second-board.zip']);
    expect(strFromU8(backup['data.json'])).toContain('Second: board');
    const ExcelJS = require('../../../node_modules/@wekanteam/exceljs');
    await expect(page.locator('a.export-all-boards-format[href*="/api/export-all-boards/excel"]').first()).toBeVisible();
    await expect(page.locator('a.export-all-boards-format[href*="/api/export-all-boards/planner"]').first()).toBeVisible();
    const planner = await requestExport(`/api/export-all-boards/planner?boardIds=${board.boardId}`);
    expect(planner.status()).toBe(200);
    const plans = unzipSync(new Uint8Array(await planner.body()));
    expect(Object.keys(plans)).toHaveLength(1);
    const [planFile] = Object.keys(plans);
    expect(planFile).toMatch(/\.xlsx$/);
    const plan = new ExcelJS.Workbook();
    await plan.xlsx.load(Buffer.from(plans[planFile]));
    const tasks = plan.getWorksheet('Tasks');
    expect(tasks.getRow(5).values.slice(1, 4)).toEqual(['Task ID', 'Task Name', 'Bucket Name']);
    expect(tasks.getSheetValues().flat()).toContain('Alpha Card');
    await expect(page.locator('a.export-all-boards-format[href*="/api/export-all-boards/teamwork"]').first()).toBeVisible();
    const teamwork = await requestExport(`/api/export-all-boards/teamwork?boardIds=${board.boardId}&fields=description`);
    expect(teamwork.status()).toBe(200);
    const [teamworkFile] = Object.values(unzipSync(new Uint8Array(await teamwork.body())));
    const teamworkBook = new ExcelJS.Workbook();
    await teamworkBook.xlsx.load(Buffer.from(teamworkFile));
    const [teamworkSheet] = teamworkBook.worksheets;
    expect(teamworkSheet.getRow(1).values.slice(1, 5)).toEqual(['Tasklist', 'Task', 'Description', 'Assign to']);
    expect(teamworkSheet.getSheetValues().flat()).toContain('Alpha Card');
    await expect(page.locator('a.export-all-boards-format[href*="/api/export-all-boards/businessmap"]').first()).toBeVisible();
    const businessmap = await requestExport(`/api/export-all-boards/businessmap?boardIds=${board.boardId}&fields=description`);
    expect(businessmap.status()).toBe(200);
    const [businessmapFile] = Object.values(unzipSync(new Uint8Array(await businessmap.body())));
    const businessmapBook = new ExcelJS.Workbook();
    await businessmapBook.xlsx.load(Buffer.from(businessmapFile));
    const [businessmapSheet] = businessmapBook.worksheets;
    expect(businessmapSheet.getRow(1).values.slice(1, 5)).toEqual(['Title', 'Description', 'Column', 'Lane']);
    expect(businessmapSheet.getSheetValues().flat()).toContain('Alpha Card');
    await expect(page.locator('a.export-all-boards-format[href*="/api/export-all-boards/monday"]').first()).toBeVisible();
    const monday = await requestExport(`/api/export-all-boards/monday?boardIds=${board.boardId}&fields=description`);
    expect(monday.status()).toBe(200);
    const [mondayFile] = Object.values(unzipSync(new Uint8Array(await monday.body())));
    const mondayBook = new ExcelJS.Workbook();
    await mondayBook.xlsx.load(Buffer.from(mondayFile));
    const [mondaySheet] = mondayBook.worksheets;
    expect(mondaySheet.getRow(1).values.slice(1, 5)).toEqual(['Name', 'Group', 'Status', 'Person']);
    expect(mondaySheet.getSheetValues().flat()).toContain('Alpha Card');
    const excel = await requestExport(`/api/export-all-boards/excel?boardIds=${board.boardId},${extra.boardId},${other.boardId}`);
    expect(excel.status()).toBe(200);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await excel.body());
    expect(workbook.worksheets.map(sheet => sheet.name)).toEqual(expect.arrayContaining([
      db.findOne('boards', { _id: board.boardId }).title.slice(0, 31), 'Second board',
    ]));
    expect(workbook.worksheets).toHaveLength(2);
    expect(workbook.worksheets.some(sheet => sheet.getSheetValues().flat().includes('Alpha Card'))).toBe(true);
  } finally {
    db.cleanup({ boardIds: [extra.boardId, other.boardId] });
  }
});

// Pivotal Tracker's stories CSV: states as lists, repeated Owned By, Comment
// and Task columns, the estimate as the Story points field.
test('Pivotal Tracker: a stories CSV imports with its states, labels, comments and tasks', async ({ loggedInPage: page, user }) => {
  let boardId;
  try {
    await navigateInApp(page, '/import/pivotal');
    await page.locator('#import-textarea').fill([
      'Id,Title,Labels,Iteration,Iteration Start,Iteration End,Type,Estimate,Priority,Current State,Created at,Accepted at,Deadline,Requested By,Description,URL,Owned By,Owned By,Comment,Task,Task Status,Task,Task Status',
      `101,${expected.title},"${expected.label}, urgent",,,,bug,2,p1 - High,started,"Oct 1, 2026",,,Ana Lee,"Two of them, DN50",,Ana Lee,Bo Chen,"Looks good (Ana Lee - Oct 2, 2026)",Call,completed,Pay,not completed`,
      '102,Finished story,,,,,feature,,,accepted,"Sep 1, 2026","Sep 3, 2026",,Ana Lee,,,,,,,,,',
    ].join('\r\n'));
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    const board = db.findOne('boards', { _id: boardId });
    const cards = db.find('cards', { boardId });
    expect(cards).toHaveLength(2);
    const open = cards.find(card => card.title === expected.title);
    expect(open.labelIds.map(id => board.labels.find(l => l._id === id).name).sort()).toEqual(['bug', expected.label, 'urgent'].sort());
    expect(open.description).toBe('Two of them, DN50');
    expect(open.requestedBy).toBe('Ana Lee');
    const lists = db.find('lists', { boardId });
    expect(lists.find(list => list._id === open.listId).title).toBe('Started');
    const done = cards.find(card => card.title === 'Finished story');
    expect(lists.find(list => list._id === done.listId).title).toBe('Accepted');
    expect(new Date(done.endAt).toISOString()).toBe('2026-09-03T00:00:00.000Z');
    expectCommentsBy(db.find('card_comments', { cardId: open._id }), [['Looks good', 'Ana Lee']]);
    const items = db.find('checklistItems', { cardId: open._id });
    expect(items.map(item => [item.title, item.isFinished]).sort()).toEqual([['Call', true], ['Pay', false]]);
    const Papa = require('papaparse');
    const href = `/api/boards/${boardId}/export/pivotal`;
    const download = await exportFields(page, href, 'description,labels,dates,people,checklists,comments,custom-fields', user);
    expect(download.status()).toBe(200);
    expect(download.headers()['content-type']).toContain('text/csv');
    const parsed = Papa.parse(await download.text(), { skipEmptyLines: true });
    expect(parsed.errors).toEqual([]);
    const [header, ...rows] = parsed.data;
    const story = rows.find(row => row[0] === expected.title);
    expect(story.slice(2, 7)).toEqual(['bug', '2', 'p1 - High', 'started', 'Oct 1, 2026']);
    expect(story[header.indexOf('Description')]).toBe('Two of them, DN50');
    expect(story[header.indexOf('Comment')]).toContain('Looks good');
    expect(story.slice(header.indexOf('Task'))).toEqual(['Call', 'completed', 'Pay', 'not completed']);
    expect(rows.find(row => row[0] === 'Finished story')[header.indexOf('Accepted at')]).toBe('Sep 3, 2026');
    const selected = await exportFields(page, href, 'description', user);
    expect(selected.status()).toBe(200);
    const [selectedHeader, ...selectedRows] = Papa.parse(await selected.text(), { skipEmptyLines: true }).data;
    expect(selectedHeader).not.toContain('Comment');
    expect(selectedHeader).not.toContain('Task');
    expect(selectedRows.find(row => row[0] === expected.title).slice(1, 5)).toEqual(['', 'feature', '', '']);
    await expect(page.locator('.minicard-title', { hasText: expected.title })).toBeVisible();
  } finally { if (boardId) db.cleanup({ boardIds: [boardId] }); }
});

// Redmine's issues CSV in a ';' locale with its byte order mark: statuses as
// lists, the tracker as a label, the parent id and "Related issues".
test('Redmine: an issues CSV imports with its statuses, tracker, parent task and relations', async ({ loggedInPage: page, user }) => {
  let boardId;
  try {
    await navigateInApp(page, '/import/redmine');
    await page.locator('.js-method-file').check();
    await page.locator('#import-textarea').fill('﻿' + [
      '#;Tracker;Status;Priority;Subject;Assignee;Due date;Estimated time;Parent task;Related issues;Description',
      `42;Bug;In Progress;High;${expected.title};;10/05/2026;3,00;;Blocked by #41;"Two of them; DN50"`,
      '41;Feature;New;Normal;Footer;;;;;Blocks #42;',
      '43;Support;New;Low;Child task;;;;42;;',
    ].join('\r\n'));
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    const board = db.findOne('boards', { _id: boardId });
    const cards = db.find('cards', { boardId });
    expect(cards).toHaveLength(3);
    const open = cards.find(card => card.title === expected.title);
    const footer = cards.find(card => card.title === 'Footer');
    const child = cards.find(card => card.title === 'Child task');
    expect(open.description).toBe('Two of them; DN50');
    expect(open.labelIds.map(id => board.labels.find(l => l._id === id).name)).toEqual(['Bug']);
    expect(new Date(open.dueAt).toISOString()).toBe('2026-10-05T00:00:00.000Z');
    expect(child.parentId).toBe(open._id);
    expect((open.cardDependencies || []).map(dep => [dep.cardId, dep.type])).toEqual([[footer._id, 'is-blocked-by']]);
    expect(footer.cardDependencies || []).toEqual([]);
    const lists = db.find('lists', { boardId });
    expect(lists.find(list => list._id === open.listId).title).toBe('In Progress');
    expect(db.find('customFields', { boardIds: boardId }).map(field => field.name).sort()).toEqual(['Estimated time', 'Priority']);
    const Papa = require('papaparse');
    const href = `/api/boards/${boardId}/export/redmine`;
    const download = await exportFields(page, href, 'description,labels,dates,subtasks,dependencies,custom-fields', user);
    expect(download.status()).toBe(200);
    expect((await download.body()).subarray(0, 3)).toEqual(Buffer.from([0xef, 0xbb, 0xbf]));
    const parsed = Papa.parse(await download.text(), { header: true, skipEmptyLines: true });
    expect(parsed.errors).toEqual([]);
    expect(parsed.data.find(row => row.Subject === expected.title)).toMatchObject({
      'Unique ID': open._id, Tracker: 'Bug', Status: 'In Progress', Priority: 'High',
      Description: 'Two of them; DN50', 'Due date': '2026-10-05', 'Estimated time': '3.00', 'Blocked by': footer._id,
    });
    expect(parsed.data.find(row => row.Subject === 'Child task')['Parent task']).toBe(open._id);
    const selected = await exportFields(page, href, 'description', user);
    expect(selected.status()).toBe(200);
    for (const row of Papa.parse(await selected.text(), { header: true, skipEmptyLines: true }).data) {
      expect(row).toMatchObject({ Tracker: '', Priority: '', 'Due date': '', 'Estimated time': '', 'Blocked by': '', 'Parent task': '' });
    }
    await expect(page.locator('.minicard-title', { hasText: expected.title })).toBeVisible();
  } finally { if (boardId) db.cleanup({ boardIds: [boardId] }); }
});

// A Tasks.org backup as its exporter writes it: defaults left out, the list
// from caldavTasks[].calendar, a subtask from remoteParent, priority 0 = high.
test('Tasks.org: a backup imports with its lists, notes, tags, priority, due date and subtask', async ({ loggedInPage: page, user }) => {
  const due = Date.UTC(2026, 9, 10, 8, 0) + 1000;
  const backup = { version: 151300, timestamp: due, data: {
    tasks: [
      { task: { title: expected.title, priority: 0, dueDate: due, notes: 'Two of them, DN50', remoteId: 'audit-1' },
        tags: [{ name: expected.label, tagUid: 'audit-tag' }],
        caldavTasks: [{ calendar: 'audit-list', remoteId: 'audit-1', object: 'audit-1.ics' }] },
      { task: { title: 'Audit subtask', completionDate: due, remoteId: 'audit-2' },
        caldavTasks: [{ calendar: 'audit-list', remoteId: 'audit-2', object: 'audit-2.ics', remoteParent: 'audit-1' }] },
    ],
    tags: [{ remoteId: 'audit-tag', name: expected.label }],
    caldavAccounts: [{ uuid: 'audit-account', name: 'From Tasks.org', accountType: 2 }],
    caldavCalendars: [{ account: 'audit-account', uuid: 'audit-list', name: 'Doing' }],
  } };
  let boardId;
  try {
    await navigateInApp(page, '/import/tasksorg');
    await page.locator('.js-method-file').check();
    await page.locator('#import-textarea').fill(JSON.stringify(backup));
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    const board = db.findOne('boards', { _id: boardId });
    expect(board.title).toBe('From Tasks.org');
    const cards = db.find('cards', { boardId });
    expect(cards).toHaveLength(2);
    const open = cards.find(card => card.title === expected.title);
    const sub = cards.find(card => card.title === 'Audit subtask');
    expect(sub.parentId).toBe(open._id);
    expect(new Date(sub.endAt).toISOString()).toBe(new Date(due).toISOString());
    expect(open.labelIds.map(id => board.labels.find(l => l._id === id).name)).toEqual([expected.label]);
    expect(open.description).toBe('Two of them, DN50');
    expect(new Date(open.dueAt).toISOString()).toBe('2026-10-10T08:00:00.000Z');
    const priority = db.find('customFields', { boardIds: boardId }).find(field => field.name === 'Priority');
    expect(open.customFields.find(value => value._id === priority._id).value).toBe('High');
    const lists = db.find('lists', { boardId });
    expect(lists.find(list => list._id === open.listId).title).toBe('Doing');
    await expect(page.locator('.minicard-title', { hasText: expected.title })).toBeVisible();
    const bp = new BoardPage(page);
    await bp.openSidebar();
    await page.locator('.board-sidebar .js-open-board-menu').click();
    await page.locator('.js-pop-over .js-export-board').click();
    const anchor = page.locator('.js-pop-over a[href*="/export/tasksorg?"]');
    await expect(anchor).toBeVisible();
    const href = await anchor.getAttribute('href');
    const response = await exportFields(page, href, 'description,labels,dates,subtasks', user);
    expect(response.status()).toBe(200);
    const exported = await response.json();
    expect(exported.version).toBe(151300);
    const parent = exported.data.tasks.find(entry => entry.task.title === expected.title);
    const child = exported.data.tasks.find(entry => entry.task.title === 'Audit subtask');
    expect(parent.task).toMatchObject({ notes: 'Two of them, DN50', dueDate: due });
    expect(parent.tags).toEqual([expect.objectContaining({ name: expected.label })]);
    expect(child.task.completionDate).toBe(due);
    expect(child.caldavTasks[0].remoteParent).toBe(parent.task.remoteId);
    expect(exported.data.caldavCalendars.find(calendar => calendar.uuid === parent.caldavTasks[0].calendar).name).toBe('Doing');
    const restricted = await exportFields(page, href, 'description', user);
    expect(restricted.status()).toBe(200);
    const limited = (await restricted.json()).data.tasks.find(entry => entry.task.title === expected.title);
    expect(limited.task.dueDate).toBeUndefined();
    expect(limited.tags).toBeUndefined();
  } finally { if (boardId) db.cleanup({ boardIds: [boardId] }); }
});

// A Super Productivity backup: projects as swimlanes, done state and the
// in-progress tag as lists, tags as labels, a sub-task as a sub-task card.
test('Super Productivity: a backup imports with its projects, lists, labels and sub-tasks', async ({ loggedInPage: page, user }) => {
  let boardId;
  const advancedCfg = { worklogExportSettings: { cols: ['DATE'], roundWorkTimeTo: null, roundStartTimeTo: null, roundEndTimeTo: null, groupBy: 'DATE', separateTasksBy: '' } };
  const task = (id, fields) => ({ id, subTaskIds: [], timeSpentOnDay: {}, timeSpent: 0, timeEstimate: 0, isDone: false, notes: '', tagIds: [], created: 1733000000000, attachments: [], projectId: 'p1', ...fields });
  const backup = {
    timestamp: 1733100000000, lastUpdate: 1733100000000, crossModelVersion: 4.5,
    data: {
      project: { ids: ['p1'], entities: { p1: { id: 'p1', title: 'From Super Productivity', taskIds: ['t1', 't2'], backlogTaskIds: [], noteIds: [], theme: {}, advancedCfg } } },
      tag: { ids: ['l1', 'KANBAN_IN_PROGRESS'], entities: {
        l1: { id: 'l1', title: expected.label, taskIds: ['t1'], created: 1, theme: {}, advancedCfg },
        KANBAN_IN_PROGRESS: { id: 'KANBAN_IN_PROGRESS', title: 'in-progress', taskIds: ['t2'], created: 1, theme: {}, advancedCfg } } },
      task: { ids: ['t1', 't1a', 't2'], entities: {
        t1: task('t1', { title: expected.title, notes: 'Two of them, DN50', tagIds: ['l1'], subTaskIds: ['t1a'], dueDay: '2026-10-10', timeSpent: 1800000, timeSpentOnDay: { '2026-10-01': 1800000 } }),
        t1a: task('t1a', { title: 'Sub-task from Super Productivity', parentId: 't1', isDone: true, doneOn: 1733050000000 }),
        t2: task('t2', { title: 'Started task', tagIds: ['KANBAN_IN_PROGRESS'] }) },
        currentTaskId: null, selectedTaskId: null, lastCurrentTaskId: null, isDataLoaded: false },
    },
  };
  try {
    await navigateInApp(page, '/import/superproductivity');
    await page.locator('#import-textarea').fill(JSON.stringify(backup));
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    const board = db.findOne('boards', { _id: boardId });
    expect(board.title).toBe('From Super Productivity');
    const cards = db.find('cards', { boardId });
    expect(cards).toHaveLength(3);
    const lists = db.find('lists', { boardId });
    const listOf = card => lists.find(list => list._id === card.listId).title;
    const open = cards.find(card => card.title === expected.title);
    expect(open.labelIds.map(id => board.labels.find(l => l._id === id).name)).toEqual([expected.label]);
    expect(open.description).toBe('Two of them, DN50');
    expect(new Date(open.dueAt).toISOString()).toBe('2026-10-10T00:00:00.000Z');
    expect(open.spentTime).toBe(0.5);
    expect(listOf(open)).toBe('To Do');
    expect(listOf(cards.find(card => card.title === 'Started task'))).toBe('In Progress');
    const sub = cards.find(card => card.title === 'Sub-task from Super Productivity');
    expect(listOf(sub)).toBe('Done');
    expect(sub.parentId).toBe(open._id);
    expect(db.find('swimlanes', { boardId }).map(lane => lane.title)).toContain('From Super Productivity');
    await expect(page.locator('.minicard-title', { hasText: expected.title })).toBeVisible();
    const bp = new BoardPage(page);
    await bp.openSidebar();
    await page.locator('.board-sidebar .js-open-board-menu').click();
    await page.locator('.js-pop-over .js-export-board').click();
    const anchor = page.locator('.js-pop-over a[href*="/export/superproductivity?"]');
    await expect(anchor).toBeVisible();
    const href = await anchor.getAttribute('href');
    const response = await exportFields(page, href, 'description,dates,labels,subtasks', user);
    expect(response.status()).toBe(200);
    const exported = await response.json();
    const tasks = Object.values(exported.data.task.entities);
    const parent = tasks.find(task => task.title === expected.title);
    const child = tasks.find(task => task.title === 'Sub-task from Super Productivity');
    const started = tasks.find(task => task.title === 'Started task');
    expect(parent).toMatchObject({ notes: 'Two of them, DN50', dueDay: '2026-10-10', timeSpent: 1800000, subTaskIds: [child.id] });
    expect(child).toMatchObject({ parentId: parent.id, isDone: true });
    expect(started.tagIds).toContain('KANBAN_IN_PROGRESS');
    expect(parent.tagIds.map(id => exported.data.tag.entities[id].title)).toContain(expected.label);
    expect(exported.data.project.entities[parent.projectId].taskIds).toEqual(expect.arrayContaining([parent.id, started.id]));
    expect(exported.data.boards.boardCfgs[0].panels.map(panel => panel.title)).toEqual(expect.arrayContaining(['To Do', 'In Progress', 'Done']));
  } finally { if (boardId) db.cleanup({ boardIds: [boardId] }); }
});

// A Taiga project dump (tests/fixtures/taiga/project-dump.json): statuses as
// lists, stories as cards with their tasks as subtasks, epics and issues in
// swimlanes of their own, comments, custom fields, tag colors and the open
// sprint (models/lib/taigaFormat.js), with embedded attachments.
test('Taiga: a project dump imports with its stories, tasks, epics, issues, comments, fields and sprint', async ({ loggedInPage: page, user }) => {
  let boardId;
  try {
    await navigateInApp(page, '/import/taiga');
    await page.locator('.js-method-file').check();
    await page.locator('#import-textarea').fill(fs.readFileSync(path.resolve(__dirname, '../../fixtures/taiga/project-dump.json'), 'utf8'));
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    const board = db.findOne('boards', { _id: boardId });
    expect(board.title).toBe('Website relaunch');
    expect(board.labels.find(label => label.name === 'copy').color).toBe('red');
    const lists = db.find('lists', { boardId });
    expect(lists.map(list => list.title).sort()).toEqual(['Archived', 'Done', 'In progress', 'Needs Info', 'New', 'Ready']);
    expect(db.find('swimlanes', { boardId }).map(lane => lane.title).sort()).toEqual(['Default', 'Epics', 'Issues']);
    const cards = db.find('cards', { boardId });
    expect(cards).toHaveLength(7);
    const story = cards.find(card => card.title === 'Write copy');
    expect(lists.find(list => list._id === story.listId).title).toBe('In progress');
    expect(story.requestedBy).toBe('carol@example.com');
    expect(new Date(story.dueAt).toISOString().slice(0, 10)).toBe('2024-03-15');
    expectCommentsBy(db.find('card_comments', { cardId: story._id }), [['Looks good', 'Ann']]);
    const epic = cards.find(card => card.title === 'Content');
    expect(story.parentId).toBe(epic._id);
    expect(cards.filter(card => card.parentId === story._id).map(card => card.title).sort()).toEqual(['Intro paragraph', 'Outro paragraph']);
    expect(cards.find(card => card.title === 'Old landing page').archived).toBe(true);
    const issue = cards.find(card => card.title === 'Broken footer link');
    expect(issue.labelIds.map(id => board.labels.find(l => l._id === id).name).sort())
      .toEqual(['priority:High', 'severity:Critical', 'type:Bug']);
    const fields = db.find('customFields', { boardIds: boardId }).map(field => field.name);
    for (const name of ['Audience', 'Words', 'Story points', 'Task status']) expect(fields).toContain(name);
    // Blocked is the card's Blocked flow field since ab884547f4, with Taiga's
    // note as its reason - not a custom field of its own any more.
    expect(story.flow).toEqual({ blocked: true, blockedReason: 'Waiting for the brand guide' });
    expect(fields).not.toContain('Blocked');
    const sprints = db.find('scrumSprints', { boardId });
    expect(sprints.map(sprint => [sprint.name, sprint.state])).toEqual([['Sprint 1', 'planned']]);
    expect(story.scrum.sprintId).toBe(sprints[0]._id);
    const attachments = db.find('attachments', { 'meta.boardId': boardId });
    expect(attachments).toMatchObject([{ name: 'brief.txt', size: 5, meta: { cardId: story._id } }]);
    const file = await page.request.get(`/api/attachment/download/${attachments[0]._id}?raw=1`, {
      headers: { Authorization: `Bearer ${user.token}` },
    });
    expect(file.ok()).toBe(true);
    expect(await file.text()).toBe('Hello');
    await expect(page.locator('.minicard-title', { hasText: 'Write copy' })).toBeVisible();
    const bp = new BoardPage(page);
    await bp.openSidebar();
    await page.locator('.board-sidebar .js-open-board-menu').click();
    await page.locator('.js-pop-over .js-export-board').click();
    const anchor = page.locator('.js-pop-over a[href*="/export/taiga?"]');
    await expect(anchor).toBeVisible();
    const href = new URL(await anchor.getAttribute('href'), page.url());
    const exportWithFields = fields => {
      href.searchParams.set('fields', fields);
      return page.request.get(href.href);
    };
    const response = await exportWithFields('description,dates,comments,labels,subtasks,scrum');
    expect(response.status()).toBe(200);
    const dump = await response.json();
    const exportedStory = dump.user_stories.find(row => row.subject === 'Write copy');
    expect(exportedStory).toMatchObject({ status: 'In progress', milestone: 'Sprint 1',
      history: [expect.objectContaining({ comment: 'Looks good' })] });
    expect(dump.milestones).toMatchObject([{ name: 'Sprint 1', estimated_start: '2024-03-01', estimated_finish: '2024-03-14' }]);
    expect(dump.tasks.filter(row => row.user_story === exportedStory.ref).map(row => row.subject).sort())
      .toEqual(['Intro paragraph', 'Outro paragraph']);
    expect(dump.epics.find(row => row.subject === 'Content').related_user_stories)
      .toContainEqual(expect.objectContaining({ user_story: exportedStory.ref }));
    expect(dump.issues.find(row => row.subject === 'Broken footer link')).toMatchObject({ type: 'Bug', priority: 'High', severity: 'Critical' });
    const selected = await exportWithFields('description');
    expect(selected.status()).toBe(200);
    expect((await selected.json()).milestones).toEqual([]);
  } finally {
    if (boardId) {
      db.deleteMany('scrumSprints', { boardId });
      db.deleteMany('scrumImportSteps', { boardId });
      db.cleanup({ boardIds: [boardId] });
    }
  }
});

test('Taiga: malformed JSON and a document that is not a dump are rejected', async ({ loggedInPage: page }) => {
  await navigateInApp(page, '/import/taiga');
  await page.locator('.js-method-file').check();
  await page.locator('#import-textarea').fill('{broken');
  await page.locator('.js-import-without-mapping').click();
  await expect(page.locator('.warning').first()).toBeVisible();
  const result = await page.evaluate(async () => {
    try { await Meteor.callAsync('importBoard', { name: 'not a dump', tasks: [] }, {}, 'taiga'); return 'allowed'; }
    catch (e) { return e.error; }
  });
  expect(result).toBe('invalid-import-format');
  await expect(page).toHaveURL(/\/import\/taiga$/);
});

// A ClickUp workspace export: status, list, assignee, tags, a due date in milliseconds and a subtask.
test('ClickUp: a task export imports with its status, list, tags, due date and subtask', async ({ loggedInPage: page, user }) => {
  let boardId;
  try {
    await navigateInApp(page, '/import/clickup');
    await page.locator('.js-method-file').check();
    await page.locator('#import-textarea').fill([
      'Task ID,Task Name,Task Content,Status,Due date,Parent ID,Subtask IDs,Tags,Priority,List Name,Space Name,Time Spent',
      // A cell holding a comma is quoted, as ClickUp's export (and WeKan's,
      // formatClickUpCsv) writes it; the unquoted tag list split into two cells
      // and moved every later column one to the right.
      `t1,${expected.title},"Two of them, DN50",in progress,${Date.UTC(2026, 9, 10)},,[t2],"[${expected.label},web]",high,Website,From ClickUp,4500000`,
      't2,Child task,,to do,,t1,,[],,Website,From ClickUp,',
    ].join('\r\n'));
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    expect(db.findOne('boards', { _id: boardId }).title).toBe('From ClickUp');
    const cards = db.find('cards', { boardId });
    const open = cards.find(card => card.title === expected.title);
    expect(open.description).toBe('Two of them, DN50');
    expect(new Date(open.dueAt).toISOString().slice(0, 10)).toBe('2026-10-10');
    expect(cards.find(card => card.title === 'Child task').parentId).toBe(open._id);
    const board = db.findOne('boards', { _id: boardId });
    expect(open.labelIds.map(id => board.labels.find(l => l._id === id).name).sort()).toEqual([expected.label, 'web'].sort());
    expect(db.find('swimlanes', { boardId }).map(lane => lane.title)).toContain('Website');
    expect(open.spentTime).toBe(1.25);
    const child = cards.find(card => card.title === 'Child task');
    const Papa = require('papaparse');
    const href = `/api/boards/${boardId}/export/clickup`;
    const response = await exportFields(page, href, 'description,labels,dates,subtasks,custom-fields', user);
    expect(response.status()).toBe(200);
    const parsed = Papa.parse(await response.text(), { header: true, skipEmptyLines: true });
    expect(parsed.errors).toEqual([]);
    const task = parsed.data.find(row => row['Task ID'] === open._id);
    expect(task).toMatchObject({
      'Task Content': 'Two of them, DN50', 'List Name': 'Website', 'Due date': String(Date.UTC(2026, 9, 10)),
      'Subtask IDs': `[${child._id}]`, 'Time Spent': '4500000', Priority: 'high',
    });
    expect(parsed.data.find(row => row['Task ID'] === child._id)['Parent ID']).toBe(open._id);
    const selected = await exportFields(page, href, 'description', user);
    expect(selected.status()).toBe(200);
    for (const row of Papa.parse(await selected.text(), { header: true, skipEmptyLines: true }).data) {
      expect(row).toMatchObject({ Tags: '', Priority: '', 'Parent ID': '', 'Subtask IDs': '', 'Due date': '', 'Time Spent': '' });
    }
    await expect(page.locator('.minicard-title', { hasText: expected.title })).toBeVisible();
  } finally { if (boardId) db.cleanup({ boardIds: [boardId] }); }
});

// A TickTick backup: the preamble, a list as swimlane, a column, tags, a due date and a checklist.
test('TickTick: a backup imports with its list, column, tags, due date and checklist', async ({ loggedInPage: page, user }) => {
  let boardId;
  const q = value => `"${String(value).replace(/"/g, '""')}"`;
  try {
    await navigateInApp(page, '/import/ticktick');
    await page.locator('.js-method-file').check();
    await page.locator('#import-textarea').fill([
      q('Date: 2026-10-08+0000'), q('Version: 7.2'), q('Status: \n0 Normal\n1 Completed\n2 Archived'),
      ['Folder Name', 'List Name', 'Title', 'Kind', 'Tags', 'Content', 'Is Check list', 'Due Date', 'Priority', 'Status', 'Column Name', 'taskId', 'parentId'].map(q).join(','),
      ['Office', 'Sprint', expected.title, 'CHECKLIST', expected.label, 'Two of them\n▪Quote\n▫Order', 'Y', '2026-10-10T08:00:00+0000', '5', '0', 'Doing', '1', ''].map(q).join(','),
    ].join('\n'));
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    const [card] = db.find('cards', { boardId });
    expect(card.title).toBe(expected.title);
    expect(card.description).toBe('Two of them');
    expect(new Date(card.dueAt).toISOString()).toBe('2026-10-10T08:00:00.000Z');
    expect(db.find('checklistItems', { cardId: card._id }).map(item => [item.title, item.isFinished])).toEqual([['Quote', true], ['Order', false]]);
    expect(db.find('lists', { boardId }).find(list => list._id === card.listId).title).toBe('Doing');
    expect(db.find('swimlanes', { boardId }).map(lane => lane.title)).toContain('Sprint');
    db.updateOne('cards', { _id: card._id }, { $set: { recurrenceInterval: 'weekly' } });
    const href = `/api/boards/${boardId}/export/ticktick`;
    const response = await exportFields(page, href, 'description,labels,dates,checklists,custom-fields', user);
    expect(response.status()).toBe(200);
    const Papa = require('papaparse');
    const parseTasks = csv => Papa.parse(csv.slice(csv.indexOf('"Folder Name"')), { header: true, skipEmptyLines: true });
    const parsed = parseTasks(await response.text());
    expect(parsed.errors).toEqual([]);
    expect(parsed.data[0]).toMatchObject({
      Title: expected.title, 'Column Name': 'Doing', Content: 'Two of them\n▪Quote\n▫Order',
      'Due Date': '2026-10-10T08:00:00+0000', 'Is All Day': 'false',
      'Folder Name': 'Office', Priority: '5', Repeat: 'RRULE:FREQ=WEEKLY;INTERVAL=1',
    });
    const selected = await exportFields(page, href, 'description', user);
    expect(selected.status()).toBe(200);
    expect(parseTasks(await selected.text()).data[0]).toMatchObject({
      Kind: 'TEXT', Content: 'Two of them', 'Due Date': '', Repeat: '', 'Folder Name': '', Priority: '0',
    });
    await expect(page.locator('.minicard-title', { hasText: expected.title })).toBeVisible();
  } finally { if (boardId) db.cleanup({ boardIds: [boardId] }); }
});

// Linear's CSV export: statuses, a team swimlane, labels, priority and the parent issue.
test('Linear: a CSV export imports with its statuses, team, labels, priority and parent issue', async ({ loggedInPage: page, user }) => {
  let boardId;
  try {
    await navigateInApp(page, '/import/linear');
    await page.locator('.js-method-file').check();
    await page.locator('#import-textarea').fill([
      'ID,Team,Title,Description,Status,Priority,Labels,Due Date,Parent issue',
      `ENG-1,Engineering,${expected.title},"Two of them, DN50",In Progress,High,"${expected.label}, UI",2026-10-10,`,
      'ENG-2,Engineering,Child task,,Done,No priority,,,ENG-1',
    ].join('\r\n'));
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    const cards = db.find('cards', { boardId });
    expect(cards).toHaveLength(2);
    const open = cards.find(card => card.title === expected.title);
    const child = cards.find(card => card.title === 'Child task');
    expect(open.description).toBe('Two of them, DN50');
    expect(child.parentId).toBe(open._id);
    const board = db.findOne('boards', { _id: boardId });
    expect(open.labelIds.map(id => board.labels.find(l => l._id === id).name).sort()).toEqual([expected.label, 'UI'].sort());
    expect(db.find('swimlanes', { boardId }).map(lane => lane.title)).toContain('Engineering');
    expect(db.find('customFields', { boardIds: boardId }).map(field => field.name)).toContain('Priority');
    const Papa = require('papaparse');
    db.updateOne('cards', { _id: child._id }, { $set: { description: '=1+1' } });
    const href = `/api/boards/${boardId}/export/linear`;
    const exportResponse = await exportFields(page, href, 'description,dates,labels,subtasks,custom-fields', user);
    expect(exportResponse.status()).toBe(200);
    expect(exportResponse.headers()['content-type']).toContain('text/csv');
    const parsed = Papa.parse(await exportResponse.text(), { header: true, skipEmptyLines: true });
    expect(parsed.errors).toEqual([]);
    expect(parsed.data.find(row => row.ID === open._id)).toMatchObject({
      Team: 'Engineering', Status: 'In Progress', Description: 'Two of them, DN50',
      Priority: 'High', 'Due Date': '2026-10-10',
    });
    expect(parsed.data.find(row => row.ID === child._id)).toMatchObject({
      'Parent issue': open._id, Description: "'=1+1",
    });
    const selected = await exportFields(page, href, 'description', user);
    expect(selected.status()).toBe(200);
    for (const row of Papa.parse(await selected.text(), { header: true, skipEmptyLines: true }).data) {
      expect(row).toMatchObject({ Priority: 'No priority', Labels: '', 'Due Date': '', 'Parent issue': '' });
    }
    await expect(page.locator('.minicard-title', { hasText: expected.title })).toBeVisible();
  } finally { if (boardId) db.cleanup({ boardIds: [boardId] }); }
});

// A Quire project CSV in the shape of the sample file Quire's guide links:
// repeated ID columns give the depth, dates are "Jun 2, 2026" (models/lib/quireCsvFormat.js).
test('Quire: a project CSV imports with its statuses, subtask, tags, dates and priority', async ({ loggedInPage: page, user }) => {
  let boardId;
  try {
    await navigateInApp(page, '/import/quire');
    await page.locator('.js-method-file').check();
    await page.locator('#import-textarea').fill([
      '"ID","ID",Name,Status,Completed,Priority,Start,Due,Assignee,Tag,Tag,Created,Created by,Description',
      `#1,,${expected.title},In progress,,High,"Oct 1, 2026","Oct 10, 2026",,${expected.label},UI,"Sep 30, 2026",Peggy,"Two of them, DN50"`,
      ',#2,Child task,Completed,"Oct 5, 2026",Medium,,,,,,"Sep 30, 2026",Peggy,',
    ].join('\r\n'));
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    const cards = db.find('cards', { boardId });
    expect(cards).toHaveLength(2);
    const open = cards.find(card => card.title === expected.title);
    const child = cards.find(card => card.title === 'Child task');
    expect(open.description).toBe('Two of them, DN50');
    expect(child.parentId).toBe(open._id);
    expect(new Date(open.dueAt).toISOString()).toBe('2026-10-10T00:00:00.000Z');
    expect(new Date(child.endAt).toISOString()).toBe('2026-10-05T00:00:00.000Z');
    const board = db.findOne('boards', { _id: boardId });
    expect(open.labelIds.map(id => board.labels.find(l => l._id === id).name).sort()).toEqual([expected.label, 'UI'].sort());
    expect(db.find('lists', { boardId }).map(list => list.title)).toEqual(expect.arrayContaining(['In progress', 'Completed']));
    expect(db.find('customFields', { boardIds: boardId }).map(field => field.name)).toContain('Priority');
    const Papa = require('papaparse');
    const href = `/api/boards/${boardId}/export/quire`;
    const download = await exportFields(page, href, 'description,labels,dates,subtasks,custom-fields', user);
    expect(download.status()).toBe(200);
    expect(download.headers()['content-type']).toContain('text/csv');
    const parsed = Papa.parse(await download.text(), { skipEmptyLines: true });
    expect(parsed.errors).toEqual([]);
    const [header, ...rows] = parsed.data;
    expect(header.filter(name => name === 'Tag')).toHaveLength(2);
    const parentRow = rows.find(row => row[2] === expected.title);
    const childRow = rows.find(row => row[2] === 'Child task');
    expect(parentRow.slice(3, 8)).toEqual(['In progress', '', 'High', 'Oct 1, 2026', 'Oct 10, 2026']);
    expect(childRow[1]).toBe(parentRow[0]);
    expect(childRow[4]).toBe('Oct 5, 2026');
    expect(parentRow.filter((_, index) => header[index] === 'Tag').sort()).toEqual([expected.label, 'UI'].sort());
    const selected = await exportFields(page, href, 'description', user);
    expect(selected.status()).toBe(200);
    const [, ...selectedRows] = Papa.parse(await selected.text(), { skipEmptyLines: true }).data;
    for (const row of selectedRows) expect([row[1], row[4], row[5], row[6], row[7], row[9]]).toEqual(['', '', 'Medium', '', '', '']);
    await expect(page.locator('.minicard-title', { hasText: expected.title })).toBeVisible();
  } finally { if (boardId) db.cleanup({ boardIds: [boardId] }); }
});

// An Obsidian Kanban plugin board: a lane limit, tags, a date, a Complete lane
// and the settings footer (models/lib/obsidianKanbanFormat.js).
test('Obsidian Kanban: a plugin board imports with its lanes, limit, tags, due date and done cards', async ({ loggedInPage: page, user }) => {
  let boardId;
  try {
    await navigateInApp(page, '/import/obsidian');
    await page.locator('#import-textarea').fill([
      '---', '', 'kanban-plugin: board', '', '---', '',
      '## Doing (2)', '', `- [ ] ${expected.title} #${expected.label.replace(/ /g, '-')} @{2026-10-10}`, '    Two of them', '', '', '',
      '## Done', '', '**Complete**', '- [x] Finished task', '', '', '',
      '%% kanban:settings', '```', '{"kanban-plugin":"board"}', '```', '%%',
    ].join('\n'));
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    const cards = db.find('cards', { boardId });
    expect(cards).toHaveLength(2);
    const open = cards.find(card => card.title === expected.title);
    expect(open.description).toBe('Two of them');
    expect(new Date(open.dueAt).toISOString().slice(0, 10)).toBe('2026-10-10');
    const lists = db.find('lists', { boardId });
    const doing = lists.find(list => list._id === open.listId);
    expect(doing.title).toBe('Doing');
    expect(doing.wipLimit).toMatchObject({ value: 2, enabled: true });
    const board = db.findOne('boards', { _id: boardId });
    const done = cards.find(card => card.title === 'Finished task');
    expect(done.labelIds.map(id => board.labels.find(l => l._id === id).name)).toEqual(['done']);
    await expect(page.locator('.minicard-title', { hasText: expected.title })).toBeVisible();
    const bp = new BoardPage(page);
    await bp.openSidebar();
    await page.locator('.board-sidebar .js-open-board-menu').click();
    await page.locator('.js-pop-over .js-export-board').click();
    const anchor = page.locator('.js-pop-over a[href*="/export/obsidian?"]');
    await expect(anchor).toBeVisible();
    const href = await anchor.getAttribute('href');
    const response = await exportFields(page, href, 'description,labels,dates', user);
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('text/markdown');
    const markdown = await response.text();
    expect(markdown).toContain('kanban-plugin: board');
    expect(markdown).toContain('## Doing (2)');
    expect(markdown).toContain(`- [ ] ${expected.title} #${expected.label.replace(/ /g, '-')} @{2026-10-10}`);
    expect(markdown).toContain('    Two of them');
    expect(markdown).toContain('- [x] Finished task');
    expect(markdown).toContain('%% kanban:settings');
    const selected = await exportFields(page, href, 'labels', user);
    expect(selected.status()).toBe(200);
    const selectedMarkdown = await selected.text();
    expect(selectedMarkdown).not.toContain('Two of them');
    expect(selectedMarkdown).not.toContain('@{2026-10-10}');
  } finally { if (boardId) db.cleanup({ boardIds: [boardId] }); }
});

// MeisterTask's own import sample shape: sections, notes, due date, status and tags.
test('MeisterTask: a project CSV imports with its sections, notes, due date and tags', async ({ loggedInPage: page, user }) => {
  let boardId;
  try {
    await navigateInApp(page, '/import/meistertask');
    await page.locator('.js-method-file').check();
    await page.locator('#import-textarea').fill([
      'project,section,name,notes,due_date,status,tags',
      `From MeisterTask,Doing,${expected.title},"Two of them, DN50",2026-10-10T08:00:00+00:00,1,${expected.label}; urgent`,
      'From MeisterTask,Done,Finished task,,,2,',
    ].join('\r\n'));
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    expect(db.findOne('boards', { _id: boardId }).title).toBe('From MeisterTask');
    const cards = db.find('cards', { boardId });
    expect(cards).toHaveLength(2);
    const open = cards.find(card => card.title === expected.title);
    const board = db.findOne('boards', { _id: boardId });
    expect(open.labelIds.map(id => board.labels.find(l => l._id === id).name).sort()).toEqual([expected.label, 'urgent'].sort());
    expect(open.description).toBe('Two of them, DN50');
    expect(new Date(open.dueAt).toISOString()).toBe('2026-10-10T08:00:00.000Z');
    const lists = db.find('lists', { boardId });
    expect(lists.find(list => list._id === open.listId).title).toBe('Doing');
    const completed = cards.find(card => card.title === 'Finished task');
    db.updateOne('cards', { _id: completed._id }, { $set: { endAt: new Date('2026-10-09T08:00:00Z') } });
    const href = `/api/boards/${boardId}/export/meistertask`;
    const download = await exportFields(page, href, 'description,labels,dates', user);
    expect(download.status()).toBe(200);
    expect(download.headers()['content-type']).toContain('text/csv');
    const csv = await download.text();
    expect(csv).toContain('project,section,name,notes,due_date,status,tags\r\n');
    expect(csv).toContain(`From MeisterTask,Doing,${expected.title},"Two of them, DN50",2026-10-10T08:00:00+00:00,1,`);
    expect(csv).toContain('From MeisterTask,Done,Finished task,,,2,');
    expect(csv).toContain(expected.label);
    expect(csv).toContain('urgent');
    const selected = await exportFields(page, href, 'description', user);
    expect(selected.status()).toBe(200);
    const descriptionOnly = await selected.text();
    for (const detail of [expected.label, 'urgent', '2026-10-10']) expect(descriptionOnly).not.toContain(detail);
    await expect(page.locator('.minicard-title', { hasText: expected.title })).toBeVisible();
  } finally { if (boardId) db.cleanup({ boardIds: [boardId] }); }
});

// A Nullboard .nbx board: notes split into title and description, a raw note.
test('Nullboard: a .nbx board imports with its lists, notes and raw note', async ({ loggedInPage: page }) => {
  let boardId;
  try {
    await navigateInApp(page, '/import/nullboard');
    await page.locator('#import-textarea').fill(JSON.stringify({
      format: 20190412, id: 1791100000000, revision: 3, title: 'From Nullboard', lists: [
        { title: 'Doing', notes: [
          { text: 'Backend', raw: true, min: false },
          { text: `${expected.title}\nTwo of them, DN50`, raw: false, min: false },
        ] },
        { title: 'Done', notes: [{ text: 'Finished note', raw: false, min: true }] },
      ],
    }));
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    const board = db.findOne('boards', { _id: boardId });
    expect(board.title).toBe('From Nullboard');
    const cards = db.find('cards', { boardId });
    expect(cards).toHaveLength(3);
    const note = cards.find(card => card.title === expected.title);
    expect(note.description).toBe('Two of them, DN50');
    const heading = cards.find(card => card.title === 'Backend');
    expect(heading.labelIds.map(id => board.labels.find(l => l._id === id).name)).toEqual(['raw']);
    const lists = db.find('lists', { boardId });
    expect(lists.find(list => list._id === note.listId).title).toBe('Doing');
    await expect(page.locator('.minicard-title', { hasText: expected.title })).toBeVisible();
  } finally { if (boardId) db.cleanup({ boardIds: [boardId] }); }
});

// monday.com's Excel export: a group, the Status column, a person, a date and an update.
test('monday.com: a board export imports with its group, status, person, date and update', async ({ loggedInPage: page }) => {
  const ExcelJS = require('../../../node_modules/@wekanteam/exceljs');
  let boardId;
  try {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('from monday');
    [['From monday'], ['Ideas'], ['Name', 'Person', 'Status', 'Date', 'Tags'],
      [expected.title, 'Alice Example', 'Working on it', '2026-10-10', expected.label]].forEach(row => sheet.addRow(row));
    const updates = workbook.addWorksheet('from monday-updates');
    [['From monday', 'Updates'], ['Item ID', 'Item Name', 'Content Type', 'Content Type', 'User', 'Created At', 'Update Content', 'Likes Count'],
      ['', expected.title, 'Update', '', 'Alice Example', '27/May/2025 03:26:42 PM', 'Ordered', 0]].forEach(row => updates.addRow(row));
    await navigateInApp(page, '/import/monday');
    await page.locator('.js-method-file').check();
    await page.locator('.js-import-file').setInputFiles({
      name: 'monday.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: Buffer.from(await workbook.xlsx.writeBuffer()),
    });
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    expect(db.findOne('boards', { _id: boardId }).title).toBe('From monday');
    const [card] = db.find('cards', { boardId });
    expect(card.title).toBe(expected.title);
    expect(new Date(card.dueAt).toISOString().slice(0, 10)).toBe('2026-10-10');
    expect(db.find('lists', { boardId }).find(list => list._id === card.listId).title).toBe('Working on it');
    expect(db.find('swimlanes', { boardId }).map(lane => lane.title)).toContain('Ideas');
    expectCommentsBy(db.find('card_comments', { cardId: card._id }), [['Ordered', 'Alice Example']]);
    await expect(page.locator('.minicard-title', { hasText: expected.title })).toBeVisible();
  } finally { if (boardId) db.cleanup({ boardIds: [boardId] }); }
});

// Wrike's Excel import template, as in its official sample: a folder row,
// Key, Status, Assigned To "Name <email>", date cells and a 13FS dependency.
test('Wrike: an import template imports with its folder, status, dates and dependency', async ({ loggedInPage: page }) => {
  const ExcelJS = require('../../../node_modules/@wekanteam/exceljs');
  let boardId;
  try {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Tasks');
    [['Key', 'Title', 'Status', 'Priority', 'Assigned To', 'Start Date', 'Duration', 'End Date', 'Depends On', 'Start Date Constraint', 'Description'],
      [1, '/Folder 1/'],
      [13, 'Task 9', 'Active', 'High', '', new Date(Date.UTC(2026, 9, 1)), '1 day', new Date(Date.UTC(2026, 9, 2)), '', '', ''],
      [14, expected.title, 'Active', 'Normal', 'Name Surname <name@company.com>', new Date(Date.UTC(2026, 9, 3)), '4 days', new Date(Date.UTC(2026, 9, 10)), '13FS', '', 'task description'],
    ].forEach(row => sheet.addRow(row));
    await navigateInApp(page, '/import/wrike');
    await page.locator('.js-method-file').check();
    await page.locator('.js-import-file').setInputFiles({
      name: 'wrike.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: Buffer.from(await workbook.xlsx.writeBuffer()),
    });
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    const cards = db.find('cards', { boardId });
    const card = cards.find(c => c.title === expected.title);
    expect(card.description).toBe('task description');
    expect(new Date(card.dueAt).toISOString().slice(0, 10)).toBe('2026-10-10');
    expect(new Date(card.startAt).toISOString().slice(0, 10)).toBe('2026-10-03');
    expect(db.find('lists', { boardId }).find(list => list._id === card.listId).title).toBe('Active');
    expect(db.find('swimlanes', { boardId }).map(lane => lane.title)).toContain('Folder 1');
    expect(db.find('customFields', { boardIds: boardId }).map(field => field.name).sort()).toEqual(['Duration', 'Priority']);
    await expect(page.locator('.minicard-title', { hasText: expected.title })).toBeVisible();
  } finally { if (boardId) db.cleanup({ boardIds: [boardId] }); }
});

// The custom-status columns of Wrike's import, in the order its help article
// gives them, as WeKan's own Wrike export writes them: the Custom Status is the
// list and the one Workflow the board's title.
test('Wrike: custom statuses of a workflow import as lists, the workflow as the board title', async ({ loggedInPage: page }) => {
  const ExcelJS = require('../../../node_modules/@wekanteam/exceljs');
  let boardId;
  try {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Tasks');
    [['Key', 'Parent Task', 'Title', 'Default task workflow', 'Default project workflow', 'Workflow', 'Status', 'Custom Status', 'Priority'],
      [1, '', '/Release/', 'Delivery'],
      [2, '', expected.title, '', '', 'Delivery', 'Active', 'Building', 'High'],
      [3, '', 'Second task', '', '', 'Delivery', 'Completed', 'Shipped', ''],
    ].forEach(row => sheet.addRow(row));
    await navigateInApp(page, '/import/wrike');
    await page.locator('.js-method-file').check();
    await page.locator('.js-import-file').setInputFiles({
      name: 'wrike-workflow.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: Buffer.from(await workbook.xlsx.writeBuffer()),
    });
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    expect(db.findOne('boards', { _id: boardId }).title).toBe('Delivery');
    const lists = db.find('lists', { boardId });
    const cards = db.find('cards', { boardId });
    expect(lists.find(list => list._id === cards.find(c => c.title === expected.title).listId).title).toBe('Building');
    expect(lists.find(list => list._id === cards.find(c => c.title === 'Second task').listId).title).toBe('Shipped');
    expect(db.find('customFields', { boardIds: boardId }).map(field => field.name)).toEqual(['Priority']);
    expect(db.find('swimlanes', { boardId }).map(lane => lane.title)).toContain('Release');
  } finally { if (boardId) db.cleanup({ boardIds: [boardId] }); }
});

// Teamwork.com's Excel task import template: a task list, a task with its
// people, due date, priority, estimate and tags, and a "-" subtask.
test('Teamwork.com: an import template imports with its task list, fields and subtask', async ({ loggedInPage: page }) => {
  const ExcelJS = require('../../../node_modules/@wekanteam/exceljs');
  let boardId;
  try {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('From Teamwork');
    [['Tasklist', 'Task', 'Description', 'Assign to', 'Start date', 'Due date', 'Priority', 'Estimated time', 'Tags', 'Status'],
      ['Audit list', expected.title, expected.description, 'ann@example.com', '', '2026-10-10', 'high', '1h 30m', expected.label, 'Active'],
      ['', '-Audit child', '', '', '', '', '', '', '', 'Complete']].forEach(row => sheet.addRow(row));
    await navigateInApp(page, '/import/teamwork');
    await page.locator('.js-method-file').check();
    await page.locator('.js-import-file').setInputFiles({
      name: 'teamwork.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: Buffer.from(await workbook.xlsx.writeBuffer()),
    });
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    expect(db.findOne('boards', { _id: boardId }).title).toBe('From Teamwork');
    const cards = db.find('cards', { boardId });
    const first = cards.find(c => c.title === expected.title);
    const child = cards.find(c => c.title === 'Audit child');
    expect(child.parentId).toBe(first._id);
    expect(first.description).toBe(expected.description);
    expect(new Date(first.dueAt).toISOString().slice(0, 10)).toBe('2026-10-10');
    const lists = Object.fromEntries(db.find('lists', { boardId }).map(l => [l._id, l.title]));
    expect([lists[first.listId], lists[child.listId]]).toEqual(['Audit list', 'Audit list']);
    const fields = Object.fromEntries(db.find('customFields', { boardIds: boardId }).map(f => [f._id, f.name]));
    expect(Object.fromEntries(first.customFields.map(v => [fields[v._id], v.value])))
      .toEqual({ Priority: 'High', 'Estimated time (hours)': 1.5 });
    expect(Object.fromEntries(child.customFields.map(v => [fields[v._id], v.value]))).toEqual({ Complete: true });
    await expect(page.locator('.minicard-title', { hasText: expected.title })).toBeVisible();
  } finally { if (boardId) db.cleanup({ boardIds: [boardId] }); }
});

// Businessmap (Kanbanize): the documented import columns, with a parent link.
test('Businessmap: a workbook imports with its column, lane, deadline, priority, comment and parent', async ({ loggedInPage: page }) => {
  const ExcelJS = require('../../../node_modules/@wekanteam/exceljs');
  let boardId;
  try {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Sheet1');
    [['Card ID', 'Title', 'Board name', 'Column', 'Lane', 'Deadline', 'Priority', 'Tags', 'Color', 'Comment', 'Links'],
      [101, expected.title, 'From Businessmap', 'Requested', 'Expedite', '10/28/2026', 'high', expected.label, '#067DB7', 'Ordered', 'Children: 102'],
      [102, 'Businessmap child', 'From Businessmap', 'Requested', 'Expedite', '', '', '', '', '', '']].forEach(row => sheet.addRow(row));
    await navigateInApp(page, '/import/businessmap');
    await page.locator('.js-method-file').check();
    await page.locator('.js-import-file').setInputFiles({
      name: 'businessmap.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: Buffer.from(await workbook.xlsx.writeBuffer()),
    });
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    expect(db.findOne('boards', { _id: boardId }).title).toBe('From Businessmap');
    const cards = db.find('cards', { boardId });
    const card = cards.find(c => c.title === expected.title);
    const child = cards.find(c => c.title === 'Businessmap child');
    expect(new Date(card.dueAt).toISOString().slice(0, 10)).toBe('2026-10-28');
    expect(card.color).toBe('#067db7');
    expect(child.parentId).toBe(card._id);
    expect(db.find('lists', { boardId }).find(list => list._id === card.listId).title).toBe('Requested');
    expect(db.find('swimlanes', { boardId }).map(lane => lane.title)).toContain('Expedite');
    const fields = Object.fromEntries(db.find('customFields', { boardIds: boardId }).map(f => [f._id, f.name]));
    expect(Object.fromEntries(card.customFields.map(v => [fields[v._id], v.value]))).toEqual({ 'Card ID': 101, Priority: 'high' });
    expect(db.find('card_comments', { cardId: card._id }).map(comment => comment.text)).toEqual(['Ordered']);
    await expect(page.locator('.minicard-title', { hasText: expected.title })).toBeVisible();
  } finally { if (boardId) db.cleanup({ boardIds: [boardId] }); }
});

// Microsoft Planner's export is an Excel workbook, not text: its own case.
test('Microsoft Planner: the export menu link returns a Planner workbook and refuses an unrelated user', async ({ boardPage: page, user2 }) => {
  const ExcelJS = require('../../../node_modules/@wekanteam/exceljs');
  const bp = new BoardPage(page);
  await bp.openSidebar();
  await page.locator('.board-sidebar .js-open-board-menu').click();
  await page.locator('.js-pop-over .js-export-board').click();
  const anchor = page.locator('.js-pop-over a[href*="/export/planner?"]');
  await expect(anchor).toBeVisible();
  const href = await anchor.getAttribute('href');
  const response = await page.request.get(href);
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toContain('spreadsheetml.sheet');
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(await response.body());
  const sheet = workbook.getWorksheet('Tasks');
  expect(sheet.getRow(1).values.slice(1)).toEqual(['Plan name', expect.any(String)]);
  expect(sheet.getRow(5).values.slice(1, 4)).toEqual(['Task ID', 'Task Name', 'Bucket Name']);
  const titles = [];
  sheet.eachRow((row, number) => { if (number > 5) titles.push(row.getCell(2).value); });
  expect(titles).toContain('Alpha Card');
  const descriptionOnly = new URL(href, page.url());
  descriptionOnly.searchParams.set('fields', 'description');
  const selected = await page.request.get(descriptionOnly.toString());
  expect(selected.status()).toBe(200);
  const selectedBook = new ExcelJS.Workbook();
  await selectedBook.xlsx.load(await selected.body());
  const selectedSheet = selectedBook.getWorksheet('Tasks');
  const alpha = selectedSheet.getRows(6, selectedSheet.rowCount - 5).find(row => row.getCell(2).value === 'Alpha Card');
  for (const column of [6, 7, 8, 9, 10, 12, 15, 16, 17]) {
    expect(alpha.getCell(column).value || '').toBe('');
  }
  const unauthorized = new URL(href, page.url());
  unauthorized.searchParams.set('authToken', user2.token);
  expect([401, 403]).toContain((await page.request.get(unauthorized.toString())).status());
});

test('External workbook links download one board as Wrike, Teamwork.com, Businessmap and monday.com', async ({ boardPage: page }) => {
  const ExcelJS = require('../../../node_modules/@wekanteam/exceljs');
  const bp = new BoardPage(page);
  await bp.openSidebar();
  await page.locator('.board-sidebar .js-open-board-menu').click();
  await page.locator('.js-pop-over .js-export-board').click();
  for (const [format, headings] of [
    ['wrike', ['Key', 'Parent Task', 'Title']],
    ['teamwork', ['Tasklist', 'Task', 'Description']],
    ['businessmap', ['Title', 'Description', 'Column']],
    ['monday', ['Name', 'Group', 'Status']],
  ]) {
    const anchor = page.locator(`.js-pop-over a[href*="/export/${format}?"]`);
    await expect(anchor).toBeVisible();
    const response = await page.request.get(await anchor.getAttribute('href'));
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('spreadsheetml.sheet');
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(await response.body());
    const [sheet] = book.worksheets;
    expect(sheet.getRow(1).values.slice(1, 4)).toEqual(headings);
    expect(sheet.getSheetValues().flat()).toContain('Alpha Card');
  }
});

// A real Planner export (tests/fixtures/planner/, from the plannr package):
// buckets, tasks, the owner, dates, the checklist and the custom fields.
test('Microsoft Planner: an exported plan imports through the page', async ({ loggedInPage: page }) => {
  let boardId;
  try {
    await navigateInApp(page, '/import/planner');
    await page.locator('.js-method-file').check();
    await page.locator('.js-import-file').setInputFiles(path.resolve(__dirname, '../../fixtures/planner/plannr-test_plan.xlsx'));
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    expect(db.findOne('boards', { _id: boardId }).title).toBe('Test Plan');
    const cards = db.find('cards', { boardId });
    expect(cards).toHaveLength(32);
    const task2 = cards.find(card => card.title === 'Task 2');
    expect(db.find('lists', { boardId }).find(list => list._id === task2.listId).title).toBe('Bucket 2');
    expect(new Date(task2.endAt).toISOString().slice(0, 10)).toBe('2020-10-07');
    expect(db.find('checklistItems', { cardId: task2._id }).map(item => item.title).sort())
      .toEqual(['Important Task 1', 'Important Task 2', 'Important Task 4']);
    const fields = db.find('customFields', { boardIds: boardId }).map(field => field.name).sort();
    expect(fields).toEqual(['Completed By', 'Priority', 'Progress']);
    // Exact: "Task 2" is also the start of Task 20 to Task 29 in this plan.
    await expect(page.locator('.minicard-title').getByText('Task 2', { exact: true })).toBeVisible();
  } finally { if (boardId) db.cleanup({ boardIds: [boardId] }); }
});

// Vikunja's export is a .zip of data.json, filters.json and VERSION
// (models/lib/vikunjaFormat.js, server/lib/vikunjaArchive.js): its own case.
test('Vikunja: the export menu link returns a Vikunja export zip and refuses an unrelated user', async ({ boardPage: page, user2 }) => {
  const { unzipSync, strFromU8 } = require('../../../node_modules/fflate');
  const bp = new BoardPage(page);
  await bp.openSidebar();
  await page.locator('.board-sidebar .js-open-board-menu').click();
  await page.locator('.js-pop-over .js-export-board').click();
  const anchor = page.locator('.js-pop-over a[href*="/export/vikunja?"]');
  await expect(anchor).toBeVisible();
  const href = await anchor.getAttribute('href');
  const response = await page.request.get(href);
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toContain('application/zip');
  const files = unzipSync(new Uint8Array(await response.body()));
  expect(Object.keys(files).sort()).toEqual(['VERSION', 'data.json', 'filters.json']);
  expect(strFromU8(files.VERSION)).toBe('v1.0.0');
  const projects = JSON.parse(strFromU8(files['data.json']));
  const tasks = projects.flatMap(project => project.tasks);
  expect(tasks.map(task => task.title)).toContain('Alpha Card');
  const kanban = projects.flatMap(project => project.views).find(view => view.view_kind === 'kanban');
  expect(kanban.bucket_configuration_mode).toBe('manual');
  const unauthorized = new URL(href, page.url());
  unauthorized.searchParams.set('authToken', user2.token);
  expect([401, 403]).toContain((await page.request.get(unauthorized.toString())).status());
});

// A Vikunja export in the current layout, built from the structure Vikunja's
// pkg/models/export.go writes: a kanban view with two buckets, a task with a
// TipTap task list, labels, a due date, priority, a comment and a done task.
function vikunjaExportZip() {
  const { zipSync, strToU8 } = require('../../../node_modules/fflate');
  const T = '2026-10-01T10:00:00Z';
  const ZERO = '0001-01-01T00:00:00Z';
  const project = {
    id: 3, title: 'Vikunja Website', description: '', hex_color: '', parent_project_id: 0, is_archived: false, position: 65536,
    views: [{ id: 12, title: 'Kanban', project_id: 3, view_kind: 'kanban', position: 400, bucket_configuration_mode: 'manual',
      default_bucket_id: 20, done_bucket_id: 21 }],
    tasks: [
      { id: 101, title: expected.title, description: '<p>Two of them</p><ul data-type="taskList"><li data-checked="true" data-type="taskItem"><p>Quote</p></li><li data-checked="false" data-type="taskItem"><p>Order</p></li></ul>',
        done: false, done_at: ZERO, due_date: '2026-09-30T12:00:00Z', start_date: ZERO, end_date: ZERO, priority: 4, hex_color: '',
        percent_done: 0.5, labels: [{ id: 4, title: expected.label, hex_color: '' }], assignees: [], related_tasks: {},
        attachments: [], created: T, updated: T,
        comments: [{ id: 5, comment: '<p>Looks good</p>', author: { id: 1, username: 'ann' }, created: T, updated: T }] },
      { id: 102, title: 'Finished task', description: '', done: true, done_at: '2026-10-02T09:00:00Z', due_date: ZERO, priority: 0,
        related_tasks: { parenttask: [{ id: 101 }] }, created: T, updated: T },
    ],
    buckets: [
      { id: 20, title: 'Doing', project_view_id: 12, limit: 0, position: 65536 },
      { id: 21, title: 'Done', project_view_id: 12, limit: 0, position: 131072 },
    ],
    task_buckets: [{ bucket_id: 20, task_id: 101, project_view_id: 12 }, { bucket_id: 21, task_id: 102, project_view_id: 12 }],
    positions: [],
  };
  return Buffer.from(zipSync({ 'data.json': strToU8(JSON.stringify([project])), 'filters.json': strToU8('[]'), VERSION: strToU8('v1.0.0') }));
}

test('Vikunja: a renamed bulk ZIP imports each board', async ({ boardPage: page, board, user }) => {
  const title = `進行中-${db.uid('bulk')}`;
  const extra = db.seedBoard({ ownerId: user.id, title, cardTitlesPerList: [['Alpha Card']] });
  const originalIds = [board.boardId, extra.boardId];
  const before = db.find('boards', { 'members.userId': user.id }).map(item => item._id);
  const imports = () => db.find('boards', { 'members.userId': user.id, _id: { $nin: before } });
  try {
    const response = await page.request.get('/api/export-all-boards/vikunja', {
      params: { authToken: user.token, boardIds: originalIds.join(',') },
    });
    expect(response.status()).toBe(200);
    await navigateInApp(page, '/import/vikunja');
    await page.locator('.js-method-file').check();
    await page.locator('.js-import-many-files').setInputFiles({
      name: 'Renamed backup.zip', mimeType: 'application/zip', buffer: await response.body(),
    });
    await page.locator('.js-import-without-mapping').click();
    const results = page.locator('.js-import-many-results li.is-imported');
    await expect(results).toHaveCount(2, { timeout: 60_000 });
    await expect(results.filter({ hasText: `${title}.zip` })).toBeVisible();
    expect(imports()).toHaveLength(2);
    for (const imported of imports()) {
      expect(db.find('cards', { boardId: imported._id }).map(card => card.title)).toContain('Alpha Card');
    }
  } finally {
    db.cleanup({ boardIds: [extra.boardId, ...imports().map(imported => imported._id)] });
  }
});

test('Vikunja: an export .zip imports through the page with its buckets, checklist, comment, fields and parent', async ({ loggedInPage: page }) => {
  let boardId;
  try {
    await navigateInApp(page, '/import/vikunja');
    await page.locator('.js-method-file').check();
    await page.locator('.js-import-file').setInputFiles({ name: 'vikunja-export.zip', mimeType: 'application/zip', buffer: vikunjaExportZip() });
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    expect(db.findOne('boards', { _id: boardId }).title).toBe('Vikunja Website');
    const cards = db.find('cards', { boardId });
    expect(cards).toHaveLength(2);
    const open = cards.find(card => card.title === expected.title);
    const done = cards.find(card => card.title === 'Finished task');
    const lists = db.find('lists', { boardId });
    expect(lists.find(list => list._id === open.listId).title).toBe('Doing');
    expect(lists.find(list => list._id === done.listId).title).toBe('Done');
    expect(open.description).toBe('Two of them');
    expect(new Date(open.dueAt).toISOString().slice(0, 10)).toBe('2026-09-30');
    expect(new Date(done.endAt).toISOString().slice(0, 10)).toBe('2026-10-02');
    expect(done.parentId).toBe(open._id);
    const board = db.findOne('boards', { _id: boardId });
    expect(open.labelIds.map(id => board.labels.find(l => l._id === id).name)).toEqual([expected.label]);
    expect(db.find('checklistItems', { cardId: open._id }).map(item => [item.title, item.isFinished])).toEqual([['Quote', true], ['Order', false]]);
    expectCommentsBy(db.find('card_comments', { cardId: open._id }), [['Looks good', 'ann']]);
    const fields = db.find('customFields', { boardIds: boardId }).map(field => field.name).sort();
    expect(fields).toEqual(['Done', 'Percent Done', 'Priority']);
    await expect(page.locator('.minicard-title', { hasText: expected.title })).toBeVisible();
  } finally { if (boardId) db.cleanup({ boardIds: [boardId] }); }
});

test('Vikunja: a pasted data.json imports, and a broken one or an unrelated zip is refused', async ({ loggedInPage: page }) => {
  let boardId;
  try {
    await navigateInApp(page, '/import/vikunja');
    await page.locator('.js-method-file').check();
    await page.locator('#import-textarea').fill('{broken');
    await page.locator('.js-import-without-mapping').click();
    await expect(page.locator('.warning').first()).toBeVisible();
    const refused = await page.evaluate(async zipBase64 => {
      try { await Meteor.callAsync('importBoard', { zipBase64 }, {}, 'vikunja'); return 'allowed'; }
      catch (e) { return `${e.error} ${e.reason}`; }
    }, Buffer.from(require('../../../node_modules/fflate').zipSync({ 'readme.txt': new Uint8Array([104, 105]) })).toString('base64'));
    expect(refused).toMatch(/^invalid-import-format .*no data\.json/);
    await expect(page).toHaveURL(/\/import\/vikunja$/);
    await page.locator('#import-textarea').fill(JSON.stringify([{ id: 1, title: 'Pasted Vikunja', tasks: [{ id: 1, title: expected.title }] }]));
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    expect(db.findOne('boards', { _id: boardId }).title).toBe('Pasted Vikunja');
    expect(db.find('cards', { boardId }).map(card => card.title)).toEqual([expected.title]);
  } finally { if (boardId) db.cleanup({ boardIds: [boardId] }); }
});

// Notion's Markdown & CSV export (models/lib/notionFormat.js,
// server/lib/notionArchive.js): a database CSV with its _all.csv, and the row
// pages whose body becomes the description. File names end in the page id.
function notionExportZip() {
  const { zipSync, strToU8 } = require('../../../node_modules/fflate');
  const id = '1a2b3c4d5e6f47a8b9c0d1e2f3a4b5c6';
  const csv = [
    'Name,Status,Assignee,Due,Tags,Approved',
    `${expected.title},In progress,ann,"October 8, 2026","${expected.label}, docs",Yes`,
    'Second page,Done,,,,No',
  ].join('\r\n');
  return Buffer.from(zipSync({
    [`Notion Tasks ${id}.csv`]: strToU8(csv.split('\r\n').slice(0, 2).join('\r\n')),
    [`Notion Tasks ${id}_all.csv`]: strToU8(csv),
    [`Notion Tasks ${id}/${expected.title.replace(/[\\/:*?"<>|]/g, ' ')} 0f1e2d3c4b5a49687766554433221100.md`]:
      strToU8(`# ${expected.title}\n\nStatus: In progress\nAssignee: ann\n\nBody of the page.\n`),
  }));
}

test('Notion: an export .zip imports through the page with its status lists, page body, labels, date and checkbox', async ({ loggedInPage: page }) => {
  let boardId;
  try {
    await navigateInApp(page, '/import/notion');
    await page.locator('.js-method-file').check();
    await page.locator('.js-import-file').setInputFiles({ name: 'notion-export.zip', mimeType: 'application/zip', buffer: notionExportZip() });
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    expect(db.findOne('boards', { _id: boardId }).title).toBe('Notion Tasks');
    const cards = db.find('cards', { boardId });
    expect(cards).toHaveLength(2);
    const open = cards.find(card => card.title === expected.title);
    const done = cards.find(card => card.title === 'Second page');
    const lists = db.find('lists', { boardId });
    expect(lists.find(list => list._id === open.listId).title).toBe('In progress');
    expect(lists.find(list => list._id === done.listId).title).toBe('Done');
    expect(open.description).toBe('Body of the page.');
    expect(new Date(open.dueAt).toISOString().slice(0, 10)).toBe('2026-10-08');
    const board = db.findOne('boards', { _id: boardId });
    expect(open.labelIds.map(id => board.labels.find(l => l._id === id).name).sort()).toEqual([expected.label, 'docs'].sort());
    expect(db.find('customFields', { boardIds: boardId }).map(field => [field.name, field.type])).toEqual([['Approved', 'checkbox']]);
    await expect(page.locator('.minicard-title', { hasText: expected.title })).toBeVisible();
  } finally { if (boardId) db.cleanup({ boardIds: [boardId] }); }
});

test('Notion: a pasted database CSV imports, and a zip without a database is refused', async ({ loggedInPage: page, user }) => {
  let boardId;
  try {
    await navigateInApp(page, '/import/notion');
    await page.locator('.js-method-file').check();
    const refused = await page.evaluate(async zipBase64 => {
      try { await Meteor.callAsync('importBoard', { zipBase64 }, {}, 'notion'); return 'allowed'; }
      catch (e) { return `${e.error} ${e.reason}`; }
    }, Buffer.from(require('../../../node_modules/fflate').zipSync({ 'page.md': new Uint8Array([35, 32, 104, 105]) })).toString('base64'));
    expect(refused).toMatch(/^invalid-import-format .*no database CSV/);
    await page.locator('#import-textarea').fill(`Name,Stage,Approved,Due\n${expected.title},Doing,Yes,10/10/2026\nOther,Review,No,\n`);
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    expect(db.find('lists', { boardId }).map(list => list.title).sort()).toEqual(expect.arrayContaining(['Doing', 'Review']));
    expect(db.find('cards', { boardId }).map(card => card.title).sort()).toEqual([expected.title, 'Other'].sort());
    const Papa = require('papaparse');
    const href = `/api/boards/${boardId}/export/notion`;
    const response = await exportFields(page, href, 'dates,custom-fields', user);
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('text/csv');
    const data = Papa.parse(await response.text(), { header: true, skipEmptyLines: true });
    expect(data.errors).toEqual([]);
    expect(data.data.find(row => row.Name === expected.title)).toMatchObject({ Status: 'Doing', Approved: 'Yes', Due: '10/10/2026' });
    expect(data.data.find(row => row.Name === 'Other')).toMatchObject({ Status: 'Review', Approved: 'No', Due: '' });
    expect(data.meta.fields).not.toContain('Swimlane');
    const selected = await exportFields(page, href, 'description', user);
    expect(selected.status()).toBe(200);
    const selectedData = Papa.parse(await selected.text(), { header: true, skipEmptyLines: true });
    expect(selectedData.meta.fields).not.toContain('Approved');
    expect(selectedData.data.every(row => row.Due === '')).toBe(true);
  } finally { if (boardId) db.cleanup({ boardIds: [boardId] }); }
});

// Plane's issue export (Workspace Settings > Exports), import only: a .zip with
// one file per project, built as Plane's IssueExportSerializer and its JSON and
// CSV formatters write it (models/lib/planeFormat.js, tests/planeFormat.test.cjs).
function planeIssue(fields) {
  return {
    project_name: 'Plane Website', project_identifier: 'WEB', parent: '', identifier: '', sequence_id: 0, name: '',
    state_name: 'Todo', priority: 'none', assignees: [], subscribers: [], created_by_name: 'Jane Doe', start_date: null,
    target_date: null, completed_at: null, created_at: '2026-09-27T14:03:00.123456Z', updated_at: '2026-10-01T09:15:00.000000Z',
    archived_at: null, estimate: '', labels: [], cycles: [], modules: [], links: [], relations: [], comments: [],
    sub_issues_count: 0, link_count: 0, attachment_count: 0, is_draft: false, ...fields,
  };
}
function planeExportZip() {
  const { zipSync, strToU8 } = require('../../../node_modules/fflate');
  const web = [
    planeIssue({ identifier: 'WEB-1', sequence_id: 1, name: expected.title, state_name: 'In Progress', priority: 'high',
      target_date: '2026-09-30', estimate: '3', labels: [expected.label], cycles: ['Sprint 7'],
      links: [{ url: 'https://example.com/spec', title: 'Spec' }],
      comments: [{ comment: 'Looks good', created_by: 'John Smith', created_at: '2026-09-28 08:00:00' }] }),
    planeIssue({ parent: 'WEB-1', identifier: 'WEB-2', sequence_id: 2, name: 'Child issue', state_name: 'Done',
      completed_at: '2026-10-02T09:00:00Z' }),
  ];
  // The second project as CSV: prettified headers, lists as JSON text.
  const keys = Object.keys(planeIssue({}));
  const header = keys.map(key => key.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())).join(',');
  const row = planeIssue({ project_name: 'Plane Mobile', project_identifier: 'MOB', identifier: 'MOB-1', sequence_id: 1, name: 'Mobile issue' });
  const csv = `${header}\r\n${keys.map(key => {
    const value = row[key];
    const text = Array.isArray(value) ? JSON.stringify(value) : value === null ? '' : value === false ? 'False' : String(value);
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  }).join(',')}\r\n`;
  return Buffer.from(zipSync({ 'acme-p1.json': strToU8(JSON.stringify(web, null, 2)), 'acme-p2.csv': strToU8(csv) }));
}

test('Plane: an export .zip imports through the page with its states, projects, parent, comment and fields', async ({ loggedInPage: page }) => {
  let boardId;
  try {
    await navigateInApp(page, '/import/plane');
    await page.locator('.js-method-file').check();
    await page.locator('.js-import-file').setInputFiles({ name: 'export-acme-abc123-2026-10-08.zip', mimeType: 'application/zip', buffer: planeExportZip() });
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    expect(db.findOne('boards', { _id: boardId }).title).toBe('Imported Plane issues');
    const cards = db.find('cards', { boardId });
    expect(cards.map(card => card.title).sort()).toEqual([expected.title, 'Child issue', 'Mobile issue'].sort());
    const open = cards.find(card => card.title === expected.title);
    const child = cards.find(card => card.title === 'Child issue');
    const lists = db.find('lists', { boardId });
    expect(lists.find(list => list._id === open.listId).title).toBe('In Progress');
    expect(lists.find(list => list._id === child.listId).title).toBe('Done');
    const swimlanes = db.find('swimlanes', { boardId });
    expect(swimlanes.find(lane => lane._id === cards.find(card => card.title === 'Mobile issue').swimlaneId).title).toBe('Plane Mobile');
    expect(child.parentId).toBe(open._id);
    expect(open.description).toBe('Links:\n- [Spec](https://example.com/spec)');
    expect(new Date(open.dueAt).toISOString().slice(0, 10)).toBe('2026-09-30');
    expect(new Date(child.endAt).toISOString().slice(0, 10)).toBe('2026-10-02');
    const board = db.findOne('boards', { _id: boardId });
    expect(open.labelIds.map(id => board.labels.find(l => l._id === id).name)).toEqual([expected.label]);
    expectCommentsBy(db.find('card_comments', { cardId: open._id }), [['Looks good', 'John Smith']]);
    const fields = db.find('customFields', { boardIds: boardId }).map(field => field.name).sort();
    expect(fields).toEqual(['Cycle', 'Estimate', 'Priority']);
    await expect(page.locator('.minicard-title', { hasText: expected.title })).toBeVisible();
  } finally { if (boardId) db.cleanup({ boardIds: [boardId] }); }
});

test('Plane: a pasted JSON export imports, and broken text or a zip without export files is refused', async ({ loggedInPage: page }) => {
  let boardId;
  try {
    await navigateInApp(page, '/import/plane');
    await page.locator('.js-method-file').check();
    await page.locator('#import-textarea').fill('[broken');
    await page.locator('.js-import-without-mapping').click();
    await expect(page.locator('.warning').first()).toBeVisible();
    const refused = await page.evaluate(async zipBase64 => {
      try { await Meteor.callAsync('importBoard', { zipBase64 }, {}, 'plane'); return 'allowed'; }
      catch (e) { return `${e.error} ${e.reason}`; }
    }, Buffer.from(require('../../../node_modules/fflate').zipSync({ 'readme.txt': new Uint8Array([104, 105]) })).toString('base64'));
    expect(refused).toMatch(/^invalid-import-format .*no \.json, \.csv or \.xlsx/);
    await expect(page).toHaveURL(/\/import\/plane$/);
    await page.locator('#import-textarea').fill(JSON.stringify([planeIssue({ project_name: 'Pasted Plane', identifier: 'WEB-9', name: expected.title })]));
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    expect(db.findOne('boards', { _id: boardId }).title).toBe('Pasted Plane');
    expect(db.find('cards', { boardId }).map(card => card.title)).toEqual([expected.title]);
  } finally { if (boardId) db.cleanup({ boardIds: [boardId] }); }
});

// Focalboard's board.jsonl: the group-by property's lists, labels, dates, the
// card's text, checklist and comments (models/lib/focalboardFormat.js).
test('Focalboard: a board.jsonl imports with its lists, labels, description, checklist and comments', async ({ loggedInPage: page, user }) => {
  let boardId;
  const line = (type, data) => JSON.stringify({ type, data });
  try {
    await navigateInApp(page, '/import/focalboard');
    await page.locator('.js-method-file').check();
    await page.locator('#import-textarea').fill([
      JSON.stringify({ version: 1, date: 1 }),
      line('board', { id: 'b1', title: 'From Focalboard', cardProperties: [
        { id: 'st', name: 'Status', type: 'select', options: [{ id: 'o1', value: 'Doing' }, { id: 'o2', value: 'Done' }] },
        { id: 'lb', name: 'Labels', type: 'multiSelect', options: [{ id: 'l1', value: expected.label }] },
        { id: 'dt', name: 'Due', type: 'date' }] }),
      line('block', { id: 'v1', parentId: 'b1', type: 'view', fields: { viewType: 'board', groupById: 'st' } }),
      line('block', { id: 'c1', parentId: 'b1', type: 'card', title: expected.title,
        fields: { contentOrder: ['t1', 'x1'], properties: { st: 'o1', lb: ['l1'], dt: JSON.stringify({ from: Date.UTC(2026, 9, 10) }) } } }),
      line('block', { id: 't1', parentId: 'c1', type: 'text', title: 'Two of them' }),
      line('block', { id: 'x1', parentId: 'c1', type: 'checkbox', title: 'Call vendor', fields: { value: true } }),
      line('block', { id: 'm1', parentId: 'c1', type: 'comment', title: 'Ordered' }),
      line('block', { id: 'c2', parentId: 'b1', type: 'card', title: 'Finished task', fields: { properties: { st: 'o2' } } }),
    ].join('\n'));
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    const cards = db.find('cards', { boardId });
    expect(cards).toHaveLength(2);
    const open = cards.find(card => card.title === expected.title);
    const board = db.findOne('boards', { _id: boardId });
    expect(open.labelIds.map(id => board.labels.find(label => label._id === id).name)).toEqual([expected.label]);
    expect(open.description).toBe('Two of them');
    expect(new Date(open.dueAt).toISOString().slice(0, 10)).toBe('2026-10-10');
    expect(db.find('card_comments', { cardId: open._id }).map(comment => comment.text)).toEqual(['Ordered']);
    expect(db.find('checklistItems', { cardId: open._id }).map(item => [item.title, item.isFinished])).toEqual([['Call vendor', true]]);
    const lists = db.find('lists', { boardId });
    expect(lists.find(list => list._id === open.listId).title).toBe('Doing');
    expect(lists.find(list => list._id === cards.find(card => card.title === 'Finished task').listId).title).toBe('Done');
    await expect(page.locator('.minicard-title', { hasText: expected.title })).toBeVisible();
    const bp = new BoardPage(page);
    await bp.openSidebar();
    await page.locator('.board-sidebar .js-open-board-menu').click();
    await page.locator('.js-pop-over .js-export-board').click();
    const anchor = page.locator('.js-pop-over a[href*="/export/focalboard?"]');
    await expect(anchor).toBeVisible();
    const href = await anchor.getAttribute('href');
    const response = await exportFields(page, href, 'description,labels,dates,checklists,comments', user);
    expect(response.status()).toBe(200);
    await expect(anchor).toHaveAttribute('download', /\.jsonl$/);
    expect(response.headers()['content-type']).toContain('application/x-ndjson');
    const [header, boardLine, ...blockLines] = (await response.text()).trim().split('\n').map(line => JSON.parse(line));
    expect(header.version).toBe(1);
    const blocks = blockLines.map(line => line.data);
    const exported = blocks.find(block => block.type === 'card' && block.title === expected.title);
    const properties = Object.fromEntries(boardLine.data.cardProperties.map(property => [property.name, property]));
    const [status] = properties.Status.options.filter(option => option.id === exported.fields.properties[properties.Status.id]);
    expect(status.value).toBe('Doing');
    expect(properties.Labels.options.filter(option => exported.fields.properties[properties.Labels.id].includes(option.id)).map(option => option.value)).toEqual([expected.label]);
    expect(JSON.parse(exported.fields.properties[properties.Due.id])).toEqual({ from: Date.UTC(2026, 9, 10) });
    const content = exported.fields.contentOrder.map(id => blocks.find(block => block.id === id));
    expect(content).toMatchObject([{ type: 'text', title: 'Two of them' }, { type: 'checkbox', title: 'Call vendor', fields: { value: true } }]);
    expect(blocks.find(block => block.type === 'comment' && block.parentId === exported.id).title).toContain('Ordered');
    const limited = await exportFields(page, href, 'dates', user);
    expect(limited.status()).toBe(200);
    expect(await limited.text()).not.toMatch(/Two of them|Call vendor|Ordered/);
  } finally { if (boardId) db.cleanup({ boardIds: [boardId] }); }
});

// A Todoist project template: sections, @labels and priority, the description,
// sub-tasks as a checklist and notes as comments (models/lib/todoistCsvFormat.js).
test('Todoist: a project template imports with its sections, labels, description, sub-tasks and notes', async ({ loggedInPage: page, user }) => {
  let boardId;
  const label = expected.label.replace(/ /g, '_');
  try {
    await navigateInApp(page, '/import/todoist');
    await page.locator('.js-method-file').check();
    await page.locator('#import-textarea').fill([
      'TYPE,CONTENT,DESCRIPTION,PRIORITY,INDENT,AUTHOR,RESPONSIBLE,DATE,DATE_LANG,TIMEZONE,DURATION,DURATION_UNIT,DEADLINE,DEADLINE_LANG',
      'meta,view_style=board,,,,,,,,,,,,',
      'section,Doing,,,,,,,,,,,,',
      `task,${expected.title} @${label},"Two of them, DN50",1,1,,,2026-10-10,en,UTC,,,,`,
      'task,Call vendor,,4,2,,,,,,,,,',
      'note,Ordered,,,,,,,,,,,,',
      'section,Done,,,,,,,,,,,,',
      'task,Finished task,,4,1,,,,,,,,,',
    ].join('\r\n'));
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    const cards = db.find('cards', { boardId });
    expect(cards).toHaveLength(2);
    const open = cards.find(card => card.title === expected.title);
    const board = db.findOne('boards', { _id: boardId });
    expect(open.labelIds.map(id => board.labels.find(l => l._id === id).name).sort()).toEqual([label, 'p1'].sort());
    expect(open.description).toBe('Two of them, DN50');
    expect(new Date(open.dueAt).toISOString().slice(0, 10)).toBe('2026-10-10');
    expect(db.find('card_comments', { cardId: open._id }).map(comment => comment.text)).toEqual(['Ordered']);
    expect(db.find('checklistItems', { cardId: open._id }).map(item => [item.title, item.isFinished])).toEqual([['Call vendor', false]]);
    const lists = db.find('lists', { boardId });
    expect(lists.find(list => list._id === open.listId).title).toBe('Doing');
    expect(lists.find(list => list._id === cards.find(card => card.title === 'Finished task').listId).title).toBe('Done');
    db.updateOne('cards', { _id: open._id }, { $set: { startAt: new Date('2026-10-09T14:30:00Z') } });
    const checklistId = db.findOne('checklists', { cardId: open._id })._id;
    db.insertOne('checklistItems', { _id: 'todoist-' + open._id, boardId, cardId: open._id,
      checklistId, title: 'Completed checklist entry', isFinished: true, sort: 99 });
    const href = `/api/boards/${boardId}/export/todoist`;
    const download = await exportFields(page, href, 'description,labels,dates,checklists,comments', user);
    expect(download.status()).toBe(200);
    expect(download.headers()['content-type']).toContain('text/csv');
    const csv = await download.text();
    expect(csv).toContain('meta,view_style=board');
    expect(csv).toContain('section,Doing');
    expect(csv).toContain(`task,${expected.title} @${label},"Two of them, DN50",1,1,,,2026-10-09 14:30,en,UTC,,,2026-10-10,en\r\n`);
    expect(csv).toContain('task,Call vendor,,4,2');
    expect(csv).toContain('note,Ordered');
    expect(csv).not.toContain('Completed checklist entry');
    const selected = await exportFields(page, href, 'description', user);
    expect(selected.status()).toBe(200);
    const descriptionOnly = await selected.text();
    for (const detail of ['2026-10-09', 'Call vendor', 'note,Ordered', `@${label}`]) expect(descriptionOnly).not.toContain(detail);
    await expect(page.locator('.minicard-title', { hasText: expected.title })).toBeVisible();
  } finally { if (boardId) db.cleanup({ boardIds: [boardId] }); }
});

// An OPML outline as Workflowy writes it: lists, cards with their notes, a
// checklist and the done state (models/lib/opmlOutline.js).
test('OPML: an outline imports with its lists, notes, checklist and done state', async ({ loggedInPage: page }) => {
  let boardId;
  const attr = value => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/\n/g, '&#10;');
  try {
    await navigateInApp(page, '/import/opml');
    await page.locator('#import-textarea').fill([
      '<?xml version="1.0"?>',
      '<opml version="2.0"><head><title>From OPML</title></head><body>',
      `<outline text="Doing"><outline text="${attr(expected.title)}" _note="${attr(expected.description)}">`,
      '<outline text="Call vendor" _complete="true"/></outline></outline>',
      '<outline text="Done"><outline text="Finished task" _complete="true"/></outline>',
      '</body></opml>',
    ].join('\n'));
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    const cards = db.find('cards', { boardId });
    expect(cards).toHaveLength(2);
    const open = cards.find(card => card.title === expected.title);
    expect(open.description).toBe(expected.description);
    expect(db.find('checklistItems', { cardId: open._id }).map(item => [item.title, item.isFinished])).toEqual([['Call vendor', true]]);
    const lists = db.find('lists', { boardId });
    expect(lists.find(list => list._id === open.listId).title).toBe('Doing');
    expect(lists.find(list => list._id === cards.find(card => card.title === 'Finished task').listId).title).toBe('Done');
    await expect(page.locator('.minicard-title', { hasText: expected.title })).toBeVisible();
  } finally { if (boardId) db.cleanup({ boardIds: [boardId] }); }
});

// An Org mode outline: keyword, priority, tags, deadline, body and checkboxes
// (models/lib/orgModeFormat.js).
test('Org mode: headings import with their keyword, priority, tags, deadline, body and checkboxes', async ({ loggedInPage: page }) => {
  let boardId;
  const tag = expected.label.replace(/ /g, '_');
  try {
    await navigateInApp(page, '/import/orgmode');
    await page.locator('#import-textarea').fill([
      '#+TITLE: From Org',
      '* Doing',
      `** TODO [#A] ${expected.title} :${tag}:`,
      '   DEADLINE: <2026-10-10 Sat>',
      '   Two of them',
      '   - [X] Call vendor',
      '* Done',
      '** DONE Finished task',
    ].join('\n'));
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    const cards = db.find('cards', { boardId });
    expect(cards).toHaveLength(2);
    const open = cards.find(card => card.title === expected.title);
    const board = db.findOne('boards', { _id: boardId });
    expect(open.labelIds.map(id => board.labels.find(l => l._id === id).name).sort()).toEqual(['priority:A', tag].sort());
    expect(open.description).toBe('Two of them');
    expect(new Date(open.dueAt).toISOString().slice(0, 10)).toBe('2026-10-10');
    expect(db.find('checklistItems', { cardId: open._id }).map(item => [item.title, item.isFinished])).toEqual([['Call vendor', true]]);
    const lists = db.find('lists', { boardId });
    expect(lists.find(list => list._id === open.listId).title).toBe('Doing');
    expect(lists.find(list => list._id === cards.find(card => card.title === 'Finished task').listId).title).toBe('Done');
    await expect(page.locator('.minicard-title', { hasText: expected.title })).toBeVisible();
  } finally { if (boardId) db.cleanup({ boardIds: [boardId] }); }
});

// todo.txt has no description, so it gets its own case: title, list, labels and dates.
test('todo.txt: tasks import with their list, labels, priority and dates', async ({ loggedInPage: page }) => {
  let boardId;
  try {
    await navigateInApp(page, '/import/todotxt');
    await page.locator('#import-textarea').fill([
      `(A) 2026-09-01 ${expected.title} +${expected.label.replace(/ /g, '_')} @phone due:2026-10-10`,
      'x 2026-10-09 2026-09-02 Finished task list:Done',
    ].join('\n'));
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    const cards = db.find('cards', { boardId });
    expect(cards).toHaveLength(2);
    const open = cards.find(card => card.title === expected.title);
    const board = db.findOne('boards', { _id: boardId });
    const labelNames = open.labelIds.map(id => board.labels.find(label => label._id === id).name).sort();
    expect(labelNames).toEqual(['@phone', expected.label, 'priority:A'].sort());
    expect(new Date(open.dueAt).toISOString().slice(0, 10)).toBe('2026-10-10');
    const lists = db.find('lists', { boardId });
    const done = cards.find(card => card.title === 'Finished task');
    expect(lists.find(list => list._id === done.listId).title).toBe('Done');
    expect(new Date(done.endAt).toISOString().slice(0, 10)).toBe('2026-10-09');
    await expect(page.locator('.minicard-title', { hasText: expected.title })).toBeVisible();
  } finally { if (boardId) db.cleanup({ boardIds: [boardId] }); }
});

// Taskwarrior's export: an array of task objects, with dependencies by uuid.
test('Taskwarrior: tasks import with their list, labels, dates, annotations and dependencies', async ({ loggedInPage: page, user }) => {
  let boardId;
  try {
    await navigateInApp(page, '/import/taskwarrior');
    await page.locator('#import-textarea').fill(JSON.stringify([
      { uuid: 'aaaaaaaa-0000-4000-8000-000000000001', status: 'pending', entry: '20260901T120000Z',
        description: expected.title, project: 'Plant', priority: 'H', tags: [expected.label],
        due: '20261010T000000Z', annotations: [{ entry: '20260902T080000Z', description: 'Call the vendor' }] },
      { uuid: 'aaaaaaaa-0000-4000-8000-000000000002', status: 'completed', entry: '20260901T120000Z',
        end: '20261009T120000Z', description: 'Finished task', depends: ['aaaaaaaa-0000-4000-8000-000000000001'] },
      { uuid: 'aaaaaaaa-0000-4000-8000-000000000003', status: 'deleted', description: 'Gone' },
    ]));
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    const cards = db.find('cards', { boardId });
    expect(cards).toHaveLength(2);
    const open = cards.find(card => card.title === expected.title);
    const board = db.findOne('boards', { _id: boardId });
    const labelNames = open.labelIds.map(id => board.labels.find(label => label._id === id).name).sort();
    expect(labelNames).toEqual([expected.label, 'priority:H', 'project:Plant'].sort());
    expect(new Date(open.dueAt).toISOString().slice(0, 10)).toBe('2026-10-10');
    expect(db.find('card_comments', { cardId: open._id }).map(comment => comment.text)).toEqual(['Call the vendor']);
    const lists = db.find('lists', { boardId });
    const done = cards.find(card => card.title === 'Finished task');
    expect(lists.find(list => list._id === done.listId).title).toBe('Done');
    expect((done.cardDependencies || []).map(dep => dep.cardId)).toEqual([open._id]);
    db.updateOne('cards', { _id: open._id }, { $set: { recurrenceInterval: 'weekly' } });
    const href = `/api/boards/${boardId}/export/taskwarrior`;
    const exportResponse = await exportFields(page, href, 'labels,dates,comments,dependencies', user);
    expect(exportResponse.status()).toBe(200);
    const tasks = await exportResponse.json();
    const waiting = tasks.find(task => task.description === 'Finished task');
    const blocker = tasks.find(task => task.description === expected.title);
    expect(blocker).toMatchObject({
      uuid: expect.stringMatching(/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/),
      priority: 'H', project: 'Plant', due: '20261010T000000Z', recur: 'weekly',
      annotations: [expect.objectContaining({ description: expect.stringContaining('Call the vendor') })],
    });
    expect(waiting).toMatchObject({ status: 'completed', end: '20261009T120000Z', depends: [blocker.uuid] });
    const selected = await exportFields(page, href, 'description', user);
    expect(selected.status()).toBe(200);
    const selectedTasks = await selected.json();
    expect(selectedTasks.map(task => task.uuid)).toEqual(tasks.map(task => task.uuid));
    for (const task of selectedTasks) {
      for (const key of ['priority', 'due', 'annotations', 'depends', 'recur']) expect(task).not.toHaveProperty(key);
    }
    await expect(page.locator('.minicard-title', { hasText: expected.title })).toBeVisible();
  } finally { if (boardId) db.cleanup({ boardIds: [boardId] }); }
});

for (const source of ['csv', 'markdown', 'excel']) {
  test(`${source}: multiline Unicode text survives real file or text import`, async ({ loggedInPage: page }) => {
    let boardId;
    try {
      await navigateInApp(page, `/import/${source}`);
      if (source === 'excel') {
        const ExcelJS = require('../../../node_modules/@wekanteam/exceljs');
        const workbook = new ExcelJS.Workbook();
        const sheet = workbook.addWorksheet('Board');
        sheet.addRow(['Title', 'Description', 'Status']);
        sheet.addRow([expected.title, expected.description, 'Audit list']);
        await page.locator('.js-import-file').setInputFiles({
          name: 'audit.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          buffer: Buffer.from(await workbook.xlsx.writeBuffer()),
        });
        await page.locator('form input[type=submit]').first().click();
      } else {
        await page.locator('#import-textarea').fill(fs.readFileSync(path.join(fixtures, source === 'csv' ? 'csv.csv' : 'markdown.md'), 'utf8'));
        await page.locator('.js-import-without-mapping').click();
      }
      // CSV and Excel ask which column is which field before importing.
      if (source !== 'markdown') await page.locator('.js-csv-mapping-import').click();
      await waitForImportedBoard(page);
      boardId = page.url().match(/\/b\/([^/]+)/)[1];
      const cards = db.find('cards', { boardId });
      expect(cards).toHaveLength(1);
      expect(cards[0].title).toBe(expected.title);
      expect(cards[0].description).toBe(expected.description);
      await expect(page.locator('.minicard-title').first()).toContainText(expected.title);
    } finally { if (boardId) db.cleanup({ boardIds: [boardId] }); }
  });
  test(`${source}: empty imports fail without creating a board`, async ({ loggedInPage: page, user }) => {
    const before = db.find('boards', { 'members.userId': user.id }).length;
    const result = await page.evaluate(async source => {
      try { await Meteor.callAsync('importBoard', source === 'csv' ? [] : source === 'excel' ? { excelBase64: '' } : '', {}, source); return 'allowed'; }
      catch (error) { return error.error; }
    }, source);
    expect(result).not.toBe('allowed');
    expect(db.find('boards', { 'members.userId': user.id })).toHaveLength(before);
  });
}

// The column mapping step of the CSV/TSV import (client/components/import/csvMapping.js):
// a file with no list column is not imported as one list per row - the step
// asks for the one list every card goes into.
for (const language of ['st', 'co', 'en', 'mt', 'sw']) {
test(`CSV: the mapping step asks for a list when the file has none, and every card goes into it in ${language}`, async ({ loggedInPage: page }) => {
  await page.evaluate(language => Meteor.callAsync('setLanguage', language), language);
  const strings = require(`../../../imports/i18n/data/${language}.i18n.json`);
  let boardId;
  try {
    await navigateInApp(page, '/import/csv');
    await page.locator('#import-textarea').fill('Task\tNotes\nBuy milk, eggs\tfrom the shop\nPaint fence\t\nCall Bob\tafter 5\n');
    await page.locator('.js-import-without-mapping').click();
    const step = page.locator('.js-csv-mapping');
    await expect(step).toBeVisible();
    // The title was matched from the file's first column, the list was not.
    await expect(page.locator('#csv-map-title')).toHaveValue('0');
    await expect(page.locator('#csv-map-list')).toHaveValue('');
    await expect(page.locator('.js-csv-mapping-list-missing')).toBeVisible();
    await page.locator('#csv-map-description').selectOption('1');
    // Negative: an empty list name is refused on the page.
    await page.locator('.js-csv-map-list-name').fill('');
    await page.locator('.js-csv-mapping-import').click();
    await expect(page.locator('.js-csv-mapping-error')).toHaveText(strings['csv-mapping-list-required']);
    expect(page.url()).not.toMatch(/\/b\//);
    await page.locator('.js-csv-map-list-name').fill('Shopping');
    await page.locator('.js-csv-mapping-import').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    const lists = db.find('lists', { boardId });
    expect(lists.map(list => list.title)).toEqual(['Shopping']);
    const cards = db.find('cards', { boardId });
    expect(cards.map(card => card.title).sort()).toEqual(['Buy milk, eggs', 'Call Bob', 'Paint fence']);
    expect(cards.every(card => card.listId === lists[0]._id)).toBe(true);
    expect(cards.find(card => card.title === 'Call Bob').description).toBe('after 5');
    await expect(page.locator('.minicard-title', { hasText: 'Buy milk, eggs' })).toBeVisible();
  } finally { if (boardId) db.cleanup({ boardIds: [boardId] }); }
});
}

test('CSV: a mapping whose columns are not in the file is refused without creating a board', async ({ loggedInPage: page, user }) => {
  const before = db.find('boards', { 'members.userId': user.id }).length;
  const results = await page.evaluate(async () => {
    const rows = [['Title', 'List'], ['A', 'Doing']];
    const out = [];
    for (const csvMapping of [{ columns: { title: 5 } }, { columns: { nope: 0 } }, { columns: { title: '0' } }, { extra: 1 }]) {
      try { await Meteor.callAsync('importBoard', rows, { csvMapping }, 'csv'); out.push('allowed'); }
      catch (error) { out.push(error.error); }
    }
    return out;
  });
  expect(results).not.toContain('allowed');
  expect(results[0]).toBe('invalid-import-mapping');
  expect(db.find('boards', { 'members.userId': user.id })).toHaveLength(before);
});

// WeKan's own Excel export read back: the streaming table ExporterExcel
// writes (title in A1, header in row 7 in the exporter's language - Finnish
// here - and an Activity sheet), as "Export all boards" writes it: one sheet
// per board. Each sheet becomes its own board; the Activity sheet is skipped.
test('Excel: a WeKan export workbook in Finnish with a sheet per board imports as several boards', async ({ loggedInPage: page }) => {
  const ExcelJS = require('../../../node_modules/@wekanteam/exceljs');
  const fi = require('../../../imports/i18n/data/fi.i18n.json');
  const layout = ['number', 'title', 'description', 'parent-card', 'owner', 'createdAt', 'last-modified-at',
    'card-received', 'card-start', 'card-due', 'card-end', 'list', 'swimlane', 'assignee', 'members',
    'requested-by', 'assigned-by', 'labels', 'overtime-hours', 'spent-time-hours'];
  const titles = [`Excel round trip A ${Date.now()}`, `Excel round trip B ${Date.now()}`];
  const boardIds = [];
  try {
    const workbook = new ExcelJS.Workbook();
    titles.forEach((title, b) => {
      const ws = workbook.addWorksheet(`Sheet ${b + 1}`);
      ws.mergeCells('A1:H1');
      ws.getCell('A1').value = title;
      ws.addRow(['']);
      ws.addRow([fi.description, '']);
      ws.addRow(['']);
      ws.addRow([fi.createdAt, new Date(), fi['last-modified-at'], new Date(), fi.members, '']);
      ws.addRow(['']);
      ws.addRow(layout.map(key => fi[key]));
      ws.addRow(['1', `Card ${b + 1}`, 'Text', '', '', new Date(), new Date(), ' ', ' ',
        new Date('2026-10-10T00:00:00Z'), ' ', b ? 'Valmis' : 'Työn alla', 'Default', '', '', '', '', '', 'false', '']);
      ws.getCell('C8').value = { formula: 'UPPER("text")', result: 'TEXT' };
    });
    const activity = workbook.addWorksheet(fi.activity);
    activity.addRow([titles[0]]);
    activity.addRow(['']);
    activity.addRow([fi.number, fi.activity, fi.card, fi.owner, fi.createdAt, fi['last-modified-at']]);
    await navigateInApp(page, '/import/excel');
    await page.locator('.js-import-file').setInputFiles({
      name: 'wekan-boards.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: Buffer.from(await workbook.xlsx.writeBuffer()),
    });
    await page.locator('form input[type=submit]').first().click();
    await expect(page.locator('.js-csv-mapping')).toBeVisible();
    await expect(page.locator('#csv-map-title')).toHaveValue('1');
    await expect(page.locator('#csv-map-list')).toHaveValue('11');
    await expect(page.locator('.js-csv-mapping-boards')).toContainText(titles[1]);
    await expect(page.locator('.js-csv-mapping-skipped')).toContainText(fi.activity);
    await page.locator('.js-csv-mapping-import').click();
    await waitForImportedBoard(page);
    for (const [b, title] of titles.entries()) {
      const board = db.findOne('boards', { title });
      expect(board).toBeTruthy();
      boardIds.push(board._id);
      const [card] = db.find('cards', { boardId: board._id });
      expect(card.title).toBe(`Card ${b + 1}`);
      expect(card.description).toBe('TEXT');
      expect(new Date(card.dueAt).toISOString().slice(0, 10)).toBe('2026-10-10');
      expect(db.find('lists', { boardId: board._id }).map(list => list.title)).toEqual([b ? 'Valmis' : 'Työn alla']);
    }
    expect(page.url()).toContain(`/b/${boardIds[0]}/`);
  } finally { if (boardIds.length) db.cleanup({ boardIds }); }
});

test('Trello HTTP import enforces the Admin Panel import switch and rejects invalid requests', { tag: '@site-wide' }, async ({ page, adminUser, request }) => {
  const { loginWithToken } = require('../helpers/auth');
  await loginWithToken(page, adminUser.id, adminUser.token);
  await navigateInApp(page, '/admin/settings/security');
  const selector = page.locator('.js-toggle-disable-all-import');
  const settings = db.findOne('settings', {});
  const original = !!settings.disableAllImport;
  const count = () => db.find('boards', { 'members.userId': adminUser.id }).length;
  const before = count();
  const importedIds = [];
  try {
    if (!original) await selector.click();
    await expect.poll(() => db.findOne('settings', { _id: settings._id }).disableAllImport).toBe(true);
    for (const contentType of ['application/json', 'application/zip']) {
      const response = await request.post('/import-trello', {
        headers: { Authorization: `Bearer ${adminUser.token}`, 'Content-Type': contentType },
        data: contentType === 'application/json' ? { board: read('trello') } : Buffer.from('invalid zip'),
      });
      expect(response.status()).toBe(403);
      expect((await response.json()).error).toBe('import-disabled');
    }
    await selector.click();
    await expect.poll(() => db.findOne('settings', { _id: settings._id }).disableAllImport).toBe(false);
    const invalid = await request.post('/import-trello', {
      headers: { Authorization: `Bearer ${adminUser.token}` }, data: { board: { unrelated: [] } },
    });
    expect(invalid.status()).toBe(400);
    const corruptZip = await request.post('/import-trello', {
      headers: { Authorization: `Bearer ${adminUser.token}`, 'Content-Type': 'application/zip' },
      data: Buffer.from('not a ZIP archive'),
    });
    expect(corruptZip.status()).toBe(400);
    const anonymous = await request.post('/import-trello', { data: { board: read('trello') } });
    expect(anonymous.status()).toBe(401);
    expect(count()).toBe(before);

    const JSZip = require('jszip');
    for (const contentType of ['application/json', 'application/zip']) {
      const board = {
        name: `Trello HTTP ${db.uniqueSuffix()}`,
        prefs: { background: 'blue', permissionLevel: 'private' },
        lists: [{ id: 'list', name: 'Todo', pos: 1, closed: false }],
        cards: [{ id: 'card', idList: 'list', name: 'Imported task', pos: 1, closed: false,
          desc: '', idLabels: [], idMembers: [], dateLastActivity: '2024-03-15T00:00:00.000Z' }],
        labels: [], members: [], checklists: [], actions: [],
      };
      let data = { board };
      if (contentType === 'application/zip') {
        const zip = new JSZip();
        zip.file('board.json', JSON.stringify(board));
        data = await zip.generateAsync({ type: 'nodebuffer' });
      }
      const response = await request.post('/import-trello', {
        headers: { Authorization: `Bearer ${adminUser.token}`, 'Content-Type': contentType }, data,
      });
      const result = await response.json();
      expect(response.status(), `${contentType}: ${result.error || ''}`).toBe(200);
      const { boardIds } = result;
      importedIds.push(...boardIds);
      expect(boardIds).toHaveLength(1);
      expect(db.findOne('boards', { _id: boardIds[0] }).title).toBe(board.name);
      expect(db.find('cards', { boardId: boardIds[0] }).map(card => card.title)).toEqual(['Imported task']);
    }
  } finally {
    db.cleanup({ boardIds: importedIds });
    db.updateOne('settings', { _id: settings._id }, { $set: { disableAllImport: original } });
  }
});

for (const language of ['ary', 'ckb', 'ku', 'bho', 'mai', 'or_IN', 'kok', 'tk_TM', 'tt', 'yi', 'so', 'om', 'rw', 'rn', 'ny', 'st', 'tn', 'nso', 'zu', 'zu-ZA', 'bi', 'tpi', 'mi', 'sm', 'haw', 'pap', 'xh', 'nd', 'ak', 'lg', 'wo', 'ss', 'ts', 've', 'wa-RR', 've-CC', 'ace', 'bm', 'ee', 'ff', 'fj', 'to', 'bua', 'cv', 'sah', 'se', 'bo', 'dz', 'ks', 'gv', 'wa', 'rup', 'gn', 'qu', 'ay', 'ti', 'tlh', 'vo', 've-PP', 'kl', 'nah', 'wal', 'iu', 'zgh', 'tig', 'chr']) {
  test(`import loss report keeps its localized explanation and board action in ${language}`, async ({ loggedInPage: page }) => {
    const strings = require(`../../../imports/i18n/data/${language}.i18n.json`);
    let boardId;
    try {
      await page.evaluate(language => Meteor.callAsync('setLanguage', language), language);
      await navigateInApp(page, '/import/deck');
      await page.locator('.js-method-file').check();
      await page.locator('#import-textarea').fill('{broken');
      await page.locator('.js-import-without-mapping').click();
      await expect(page.locator('.warning').first()).toBeVisible();
      await expect(page.locator('.js-import-report')).toBeHidden();
      await page.locator('#import-textarea').fill(JSON.stringify(read('deck')));
      await page.locator('.js-import-without-mapping').click();
      const report = page.locator('.js-import-report');
      await expect(report).toBeVisible();
      await expect(report.locator('h2')).toHaveText(strings['import-report-heading']);
      await expect(report.locator('p')).toHaveText(strings['import-report-description']);
      await expect(report.locator('.js-open-imported-board')).toHaveText(strings['import-report-open-board']);
      await expect(page).toHaveURL(/\/import\/deck(?:\/report\?board=[^&#]+)?$/);
      await waitForImportedBoard(page);
      boardId = page.url().match(/\/b\/([^/]+)/)[1];
      await expect(page.locator('.minicard-title').first()).toContainText(expected.title);
    } finally { if (boardId) db.cleanup({ boardIds: [boardId] }); }
  });
}

test('kanboard: task links import as a parent card and one dependency per link', async ({ loggedInPage: page, user }) => {
  // Kanboard keeps each link from both tasks; getAllTaskLinks lists the
  // OTHER task as task_id. Both rows of a link make one parent or dependency.
  const doc = {
    board: { name: 'Kanboard links' },
    columns: [{ id: 1, title: 'Backlog' }],
    tasks: [
      { id: 1, title: 'Kanboard epic', column_id: 1, links: [
        { id: 1, task_id: 2, label: 'is a parent of' }, { id: 3, task_id: 3, label: 'blocks' }] },
      { id: 2, title: 'Kanboard story', column_id: 1, links: [{ id: 2, task_id: 1, label: 'is a child of' }] },
      { id: 3, title: 'Kanboard blocked', column_id: 1, links: [
        { id: 4, task_id: 1, label: 'is blocked by' }, { id: 5, task_id: 404, label: 'relates to' }] },
    ],
  };
  let boardId;
  try {
    await navigateInApp(page, '/import/kanboard');
    await page.locator('.js-method-file').check();
    await page.locator('#import-textarea').fill(JSON.stringify(doc));
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    const card = title => db.findOne('cards', { boardId, title });
    const [epic, story, blocked] = ['Kanboard epic', 'Kanboard story', 'Kanboard blocked'].map(card);
    expect(story.parentId).toBe(epic._id);
    expect(epic.parentId || '').toBe('');
    expect(blocked.parentId || '').toBe('');
    expect(epic.cardDependencies.map(d => [d.cardId, d.type])).toEqual([[blocked._id, 'blocks']]);
    expect(blocked.cardDependencies || []).toEqual([]);
    expect(story.cardDependencies || []).toEqual([]);
    // The link to task 404, which is not in the file, is in the loss report.
    const events = db.find('recoveryEvents', { boardIds: boardId });
    expect(events.map(e => e.detail).join('\n')).toContain('/tasks/2/links/1');
    await expect(page.locator('.minicard')).toHaveCount(3);
    const exported = await exportFields(page, `/api/boards/${boardId}/export/kanboard`, 'description,dependencies,subtasks', user);
    expect(exported.status()).toBe(200);
    const { tasks } = await exported.json();
    const byTitle = Object.fromEntries(tasks.map(task => [task.title, task]));
    expect(byTitle[epic.title].links).toEqual(expect.arrayContaining([
      expect.objectContaining({ task_id: byTitle[story.title].id, label: 'is a parent of' }),
      expect.objectContaining({ task_id: byTitle[blocked.title].id, label: 'blocks' }),
    ]));
    expect(byTitle[story.title].links).toEqual([
      expect.objectContaining({ task_id: byTitle[epic.title].id, label: 'is a child of' }),
    ]);
    expect(byTitle[blocked.title].links).toEqual([
      expect.objectContaining({ task_id: byTitle[epic.title].id, label: 'is blocked by' }),
    ]);
  } finally { if (boardId) db.cleanup({ boardIds: [boardId] }); }
});

test('github: an embedded issue comment becomes a card comment, not description text', async ({ loggedInPage: page, user }) => {
  const issues = [{
    number: 5, created_at: '2026-08-31T12:00:00.000Z', title: 'GitHub commented issue', body: 'Issue body only', state: 'open', comments: 1,
    comments_data: [{ id: 50, body: 'Embedded GitHub reply', user: { login: 'gh-commenter' }, created_at: '2026-09-02T10:00:00Z' }],
  }];
  let boardId, roundTripId;
  try {
    await navigateInApp(page, '/import/github');
    await page.locator('.js-method-file').check();
    await page.locator('#import-textarea').fill(JSON.stringify(issues));
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    const card = db.findOne('cards', { boardId, title: 'GitHub commented issue' });
    expect(new Date(card.createdAt).toISOString()).toBe('2026-08-31T12:00:00.000Z');
    expect(card.description).not.toContain('Embedded GitHub reply');
    expect(card.description).toContain('Issue body only');
    const comments = db.find('card_comments', { boardId });
    expect(comments.map(c => c.cardId)).toEqual([card._id]);
    expectCommentsBy(comments, [['Embedded GitHub reply', 'gh-commenter']]);
    expect(new Date(comments[0].createdAt).toISOString()).toBe('2026-09-02T10:00:00.000Z');
    const authorLogin = db.findOne('users', { _id: comments[0].userId }).username;
    for (const format of ['github', 'gitea', 'forgejo']) {
      const href = `/api/boards/${boardId}/export/${format}`;
      const full = await exportFields(page, href, 'description,comments,people,dates', user);
      expect(full.status()).toBe(200);
      const [issue] = await full.json();
      expect(issue).toMatchObject({
        title: card.title, body: card.description, state: 'open',
        comments_data: [{ body: 'Embedded GitHub reply', user: { login: authorLogin }, created_at: '2026-09-02T10:00:00.000Z' }],
      });
      const selected = await exportFields(page, href, 'description', user);
      expect(selected.status()).toBe(200);
      const [bodyOnly] = await selected.json();
      expect(bodyOnly).toMatchObject({ body: card.description });
      for (const key of ['comments_data', 'user', 'created_at']) expect(bodyOnly).not.toHaveProperty(key);
    }
    const gitlab = `/api/boards/${boardId}/export/gitlab`;
    const full = await exportFields(page, gitlab, 'description,comments,people,dates', user);
    expect(full.status()).toBe(200);
    const [issue] = await full.json();
    expect(issue).toMatchObject({
      title: card.title, description: card.description, state: 'opened',
      notes: [{ body: 'Embedded GitHub reply', author: { username: authorLogin }, created_at: '2026-09-02T10:00:00.000Z', system: false }],
    });
    const selected = await exportFields(page, gitlab, 'description', user);
    expect(selected.status()).toBe(200);
    const [bodyOnly] = await selected.json();
    expect(bodyOnly.description).toBe(card.description);
    for (const key of ['notes', 'author', 'created_at']) expect(bodyOnly).not.toHaveProperty(key);
    await page.locator('.minicard .minicard-title').first().click();
    await expect(page.locator('.comment-text').first()).toContainText('Embedded GitHub reply');
    const exported = await exportFields(page, `/api/boards/${boardId}/export/github`, 'description,dates', user);
    expect(exported.status()).toBe(200);
    await navigateInApp(page, '/import/github');
    await page.locator('.js-method-file').check();
    await page.locator('#import-textarea').fill(await exported.text());
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    roundTripId = page.url().match(/\/b\/([^/]+)/)[1];
    const roundTrip = db.findOne('cards', { boardId: roundTripId, title: card.title });
    expect(new Date(roundTrip.createdAt).toISOString()).toBe('2026-08-31T12:00:00.000Z');
  } finally { db.cleanup({ boardIds: [boardId, roundTripId].filter(Boolean) }); }
});

test('GitLab export maps selected board planning to iterations and milestones', async ({ boardPage: page, board, user2, user }) => {
  const id = db.uniqueSuffix();
  const sprint = `sprint-${id}`;
  const release = `release-${id}`;
  const cancelled = `cancelled-${id}`;
  const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  const second = db.find('cards', { boardId: board.boardId }).find(row => row._id !== card._id);
  const dates = { plannedStart: new Date('2026-10-01T00:00:00.000Z'), plannedEnd: new Date('2026-10-14T00:00:00.000Z') };
  try {
    db.insertOne('scrumSprints', { _id: sprint, boardId: board.boardId, name: 'Sprint', goal: 'Ship', state: 'active', ...dates });
    db.insertOne('scrumSprints', { _id: cancelled, boardId: board.boardId, name: 'Cancelled', state: 'cancelled', ...dates });
    db.insertOne('scrumReleases', { _id: release, boardId: board.boardId, name: 'Release', notes: 'Notes', state: 'released', ...dates });
    db.updateOne('cards', { _id: card._id }, { $set: { scrum: { sprintId: sprint, releaseIds: [release] } } });
    db.updateOne('cards', { _id: second._id }, { $set: { scrum: { sprintId: cancelled } } });
    const href = `/api/boards/${board.boardId}/export/gitlab`;
    const response = await exportFields(page, href, 'scrum', user);
    expect(response.status()).toBe(200);
    const issues = await response.json();
    const issue = issues.find(row => row.title === card.title);
    expect(issue.iteration).toEqual({ id: 1, iid: 1, title: 'Sprint', description: 'Ship', state: 2, start_date: '2026-10-01', due_date: '2026-10-14' });
    expect(issue.milestone).toEqual({ id: 1, iid: 1, title: 'Release', description: 'Notes', state: 'closed', start_date: '2026-10-01', due_date: '2026-10-14' });
    expect(issues.find(row => row.title === second.title)).not.toHaveProperty('iteration');
    const omitted = await exportFields(page, href, 'description', user);
    expect(omitted.status()).toBe(200);
    const omittedIssue = (await omitted.json()).find(row => row.title === card.title);
    expect(omittedIssue).not.toHaveProperty('iteration');
    expect(omittedIssue).not.toHaveProperty('milestone');
    const denied = await page.request.get(`${href}?fields=scrum&authToken=${encodeURIComponent(user2.token)}`);
    expect([401, 403]).toContain(denied.status());
  } finally {
    db.deleteMany('scrumSprints', { _id: { $in: [sprint, cancelled] } });
    db.deleteMany('scrumReleases', { _id: release });
  }
});

// Hawaiian instructions preserve the external tools' commands and exclusions.
for (const source of ['opml', 'orgmode', 'meistertask', 'obsidian', 'linear',
  'ticktick', 'clickup', 'nullboard', 'kanri', 'pivotal', 'tasksorg', 'monday',
  'superproductivity', 'taiga', 'vikunja', 'quire', 'wrike', 'teamwork',
  'businessmap', 'redmine', 'notion', 'plane']) {
  test(`Hawaiian ${source} import instructions render without an English fallback`, async ({ loggedInPage: page }) => {
    const strings = require('../../../imports/i18n/data/haw.i18n.json');
    const english = require('../../../imports/i18n/data/en.i18n.json');
    await page.evaluate(() => Meteor.callAsync('setLanguage', 'haw'));
    await navigateInApp(page, `/import/${source}`);
    const instruction = page.locator('label[for="import-textarea"]');
    await expect(instruction).toContainText(strings[`import-board-instruction-${source}`]);
    await expect(instruction).not.toContainText(english[`import-board-instruction-${source}`]);
  });
}
