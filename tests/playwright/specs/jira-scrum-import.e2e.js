'use strict';
const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const { navigateInApp, openBoard } = require('../helpers/auth');
const { waitForImportedBoard } = require('../helpers/import');

test('Jira status names that match object properties retain lists and Scrum categories', async ({ loggedInPage: page }) => {
  const title = `Jira status names ${db.uniqueSuffix()}`;
  const names = ['constructor', 'toString', '__proto__'];
  const source = { board: { name: title }, issues: names.map((name, index) => ({
    key: `NAMES-${index + 1}`,
    fields: { summary: `Card ${index}`, status: { name, statusCategory: { key: 'done' } },
      issuelinks: [
        { type: { name: 'Blocks' }, outwardIssue: { key: 'constructor' } },
        ...(index === 0 ? [{ type: { name: 'Blocks' }, outwardIssue: { key: 'NAMES-2' } }] : []),
      ],
    },
  })) };
  try {
    const imported = await page.evaluate(input => Meteor.callAsync('importBoard', input, {}, 'jira'), source);
    const id = typeof imported === 'string' ? imported : imported.boardId;
    expect(id).toBeTruthy();
    const lists = db.find('lists', { boardId: id });
    expect(lists.map(list => list.title).sort()).toEqual(names.slice().sort());
    await openBoard(page, id, db.findOne('boards', { _id: id }).slug);
    for (const [index, name] of names.entries()) {
      const list = lists.find(list => list.title === name);
      expect(list.scrum.category).toBe('done');
      const card = db.findOne('cards', { boardId: id, listId: list._id });
      expect(card.title).toContain(`Card ${index}`);
      if (index === 0) {
        const target = db.findOne('cards', { boardId: id, listId: lists.find(list => list.title === 'toString')._id });
        expect(card.cardDependencies).toHaveLength(1);
        expect(card.cardDependencies[0]).toMatchObject({ cardId: target._id, type: 'blocks' });
      } else expect(card.cardDependencies || []).toEqual([]);
      // List titles use Markdown: double underscores render as bold text.
      await expect(page.locator('.list-header-name:visible').filter({ hasText: name === '__proto__' ? 'proto' : name }).first()).toBeVisible();
      await expect(page.locator('.minicard-title').filter({ hasText: `Card ${index}` })).toBeVisible();
    }
  } finally {
    for (const board of db.find('boards', { title })) db.cleanup({ boardIds: [board._id] });
  }
});

test('Jira Scrum metadata imports hidden, exports and survives native import', async ({ loggedInPage: page, request, user }) => {
  const ids = [];
  const source = { board: { name: `Jira Scrum ${db.uniqueSuffix()}` }, issues: [
    { key: 'SCRUM-1', fields: { summary: 'Story card', issuetype: { name: 'Story' }, status: { name: 'Finished', statusCategory: { key: 'done' } } } },
    { key: 'SCRUM-2', fields: { summary: 'Task card', issuetype: { name: 'Task' }, status: { name: 'Working', statusCategory: { key: 'indeterminate' } } } },
  ] };
  try {
    await navigateInApp(page, '/import/jira');
    await page.locator('.js-jira-file').check();
    await page.locator('#import-textarea').fill(JSON.stringify(source));
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    const id = page.url().match(/\/b\/([^/]+)/)[1]; ids.push(id);
    expect(db.findOne('cards', { boardId: id, 'scrum.issueType': 'Story' })).toBeTruthy();
    expect(db.findOne('lists', { boardId: id, title: 'Finished' }).scrum.category).toBe('done');
    expect(db.findOne('lists', { boardId: id, title: 'Working' }).scrum.category).toBe('doing');
    const board = db.findOne('boards', { _id: id });
    expect(board.scrum?.enabled || false).toBe(false);
    expect(board.scrum?.visibility?.minicardIssueType || false).toBe(false);
    await expect(page.locator('.minicard-title').filter({ hasText: 'Story card' })).toBeVisible();
    const exportBoard = async (suffix) => {
      const response = await request.get(`/api/boards/${id}/export${suffix}`, { headers: { Authorization: `Bearer ${user.token}` } });
      expect(response.status()).toBe(200); return response.json();
    };
    const jira = await exportBoard('/jira');
    const story = jira.issues.find(issue => issue.fields.summary.includes('Story card'));
    expect(story.fields.issuetype).toEqual({ name: 'Story' });
    expect(story.fields.status.statusCategory).toEqual({ key: 'done' });
    const excluded = await exportBoard('/jira?fields=dates');
    expect(excluded.issues.every(issue => !issue.fields.issuetype && !issue.fields.status.statusCategory)).toBe(true);
    const native = await exportBoard('');
    for (const [document, format] of [[native, 'wekan'], [jira, 'jira']]) {
      const copied = await page.evaluate(({ document, format }) => Meteor.callAsync('importBoard', document, {}, format), { document, format }); ids.push(copied);
      expect(db.findOne('cards', { boardId: copied, 'scrum.issueType': 'Story' })).toBeTruthy();
      expect(db.findOne('lists', { boardId: copied, title: 'Finished' }).scrum.category).toBe('done');
    }
    await navigateInApp(page, '/import/jira');
    await page.locator('.js-jira-file').check();
    const titleWithoutScrum = `${source.board.name} without Scrum`;
    await page.locator('#import-textarea').fill(JSON.stringify({ ...source, board: { name: titleWithoutScrum } }));
    const toggle = page.locator('.js-import-part-toggle[data-field="scrum"]');
    const indicator = toggle.locator('.materialCheckBox');
    await expect(indicator).toHaveClass(/is-checked/);
    await toggle.click();
    await expect(indicator).not.toHaveClass(/is-checked/);
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    const omitted = page.url().match(/\/b\/([^/]+)/)[1]; ids.push(omitted);
    expect(db.findOne('boards', { _id: omitted }).title).toBe(titleWithoutScrum);
    expect(db.find('cards', { boardId: omitted }).every(card => !card.scrum?.issueType)).toBe(true);
    expect(db.find('lists', { boardId: omitted }).every(list => !list.scrum?.category)).toBe(true);
  } finally { for (const id of ids) db.cleanup({ boardIds: [id] }); }
});

test('invalid Jira issue types and conflicting categories fail before board creation', async ({ loggedInPage: page }) => {
  for (const issues of [
    [{ fields: { issuetype: { name: 42 } } }],
    ['new', 'done'].map(key => ({ fields: { status: { name: 'Same', statusCategory: { key } } } })),
  ]) {
    const source = { board: { name: `Invalid Scrum ${db.uniqueSuffix()}` }, issues };
    const error = await page.evaluate(async input => {
      try { await Meteor.callAsync('importBoard', input, {}, 'jira'); return null; }
      catch (error) { return error.error; }
    }, source);
    expect(error).toBe('invalid-jira-scrum');
    expect(db.find('boards', { title: source.board.name })).toHaveLength(0);
  }
});

test('Jira selective import respects issue field selections', async ({ loggedInPage: page }) => {
  const input = {
    board: { name: 'Jira selective fields' },
    names: { customfield_10001: 'Jira review outcome' },
    issues: [{ key: 'SEL-1', fields: { summary: 'Selective task', description: 'Issue text',
      duedate: '2028-03-04', timespent: 3600, labels: ['jira-selection'],
      reporter: { accountId: 'reporter', displayName: 'Source reporter' },
      environment: 'Staging', customfield_10001: 'Accepted',
      comment: { comments: [{ id: '18', body: 'Review comment' }] }, timetracking: { originalEstimateSeconds: 3600 } } }],
  };
  const boardIds = [];
  try {
    for (const field of ['description', 'custom-fields', 'comments', 'dates', 'people', 'labels']) {
      const boardId = await page.evaluate(({ doc, field }) => Meteor.callAsync('importBoard', doc,
        { importFields: [field], membersMode: 'me' }, 'jira'), { doc: input, field });
      boardIds.push(boardId);
      const definitions = db.find('customFields', { boardIds: boardId });
      const card = db.findOne('cards', { boardId, title: '[SEL-1] Selective task' });
      expect(card.description).toBe(field === 'description' ? 'Issue text' : '');
      expect(card.dueAt ?? null).toBe(field === 'dates' ? '2028-03-04T00:00:00.000Z' : null);
      expect(card.spentTime || 0).toBe(field === 'dates' ? 1 : 0);
      expect(card.requestedBy || '').toBe(field === 'people' ? 'Source reporter' : '');
      expect(card.labelIds).toHaveLength(field === 'labels' ? 1 : 0);
      expect(db.find('card_comments', { cardId: card._id })).toHaveLength(field === 'comments' ? 1 : 0);
      if (field !== 'custom-fields') {
        expect(definitions).toEqual([]);
      } else {
        expect(definitions).toEqual(expect.arrayContaining([
          expect.objectContaining({ name: 'Jira review outcome' }),
          expect.objectContaining({ settings: expect.objectContaining({ jiraTimeField: 'original' }) }),
        ]));
      }
    }
  } finally {
    for (const boardId of boardIds) db.deleteMany('customFields', { boardIds: boardId });
    db.cleanup({ boardIds });
  }
});

test('Jira selective import separates checklists, parent cards and dependencies', async ({ loggedInPage: page }) => {
  const input = {
    board: { name: 'Jira selective relationships' },
    issues: [
      { id: '91', key: 'LINK-1', fields: { summary: 'Parent card' } },
      { key: 'LINK-2', fields: { summary: 'Child card', parent: { id: '91', key: 'OLDER-1' },
        subtasks: [{ key: 'LINK-3', fields: { summary: 'Unimported child' } }],
        issuelinks: [{ type: { name: 'Blocks' }, outwardIssue: { id: '91', key: 'OLDER-1' } }] } },
    ],
  };
  const boardIds = [];
  try {
    for (const field of ['checklists', 'subtasks', 'dependencies']) {
      const boardId = await page.evaluate(({ doc, field }) => Meteor.callAsync('importBoard', doc,
        { importFields: [field], membersMode: 'me' }, 'jira'), { doc: input, field });
      boardIds.push(boardId);
      const child = db.findOne('cards', { boardId, title: '[LINK-2] Child card' });
      const parent = db.findOne('cards', { boardId, title: '[LINK-1] Parent card' });
      expect(child.parentId || null).toBe(field === 'subtasks' ? parent._id : null);
      const dependencies = (child.cardDependencies || []).map(({ cardId, type }) => ({ cardId, type }));
      expect(dependencies).toEqual(field === 'dependencies' ? [{ cardId: parent._id, type: 'blocks' }] : []);
      expect(db.find('checklists', { cardId: child._id })).toHaveLength(field === 'checklists' ? 1 : 0);
    }
  } finally {
    db.cleanup({ boardIds });
  }
});

test('Jira project identity and category survive empty project import and whole-board export', async ({ loggedInPage: page, request, user }) => {
  const category = { id: '36', name: 'Research', description: 'Internal programs' };
  const level = { id: 'ari:cloud:platform::classification-tag/5bfa70f7-4af1-44f5-9e12-1ce185f15a38',
    name: 'Restricted', status: 'published', description: 'Restricted data', guideline: 'Use only for project work.',
    color: 'RED', rank: 1,
    guidelineADF: JSON.stringify({ type: 'doc', version: 1, content: [{ type: 'paragraph',
      content: [{ type: 'text', text: 'Use only for project work.', marks: [{ type: 'strong' }] }] }] }) };
  const projectIdentity = { key: 'DEMO', id: '10010', projectTypeKey: 'software',
    name: 'Original Jira project', previousKeys: ['OLDTEAM', 'PROJECT_1'], style: 'CLASSIC', simplified: false,
    assigneeType: 'PROJECT_LEAD', leadDisplayName: 'Casey Patel', url: 'https://projects.example.test/demo',
    insight: { totalIssueCount: 0, lastIssueUpdateTime: '2021-04-22T05:37:05.000+0000' },
    classification: { containerOverride: 'ANY', classificationLevels: [level], defaultClassificationLevel: level,
      organizationClassificationLevel: { id: 'ari:cloud:platform::classification-tag/a82d653e-1035-4aa2-b9de-4265511fd487',
        name: 'Confidential', rank: 2, description: 'Organization policy', guideline: 'Encrypt at rest.' } },
    priorityCatalogName: 'Engineering priorities', prioritySchemeId: '51',
    priorities: [{ id: '1', name: 'Urgent', description: 'Requires immediate action', statusColor: '#ff0000' },
      { id: '2', name: 'Normal', isDefault: true }],
    workflowScheme: { id: '42', name: 'Engineering workflow scheme', description: 'Project workflow',
      defaultWorkflow: 'Default workflow', issueTypeMappings: [{ issueTypeId: '7', workflow: 'Delivery workflow' }] },
    issueTypeScheme: { id: '99', name: 'Engineering issue types', description: 'Project scheme',
      defaultIssueTypeId: '7', isDefault: false, issueTypeIds: ['7', '9', '16'] },
    fieldScheme: { id: '77', name: 'Engineering fields', description: 'Project fields', fieldsCount: 2, isDefault: false,
      fields: [{ id: 'customfield_51', restrictedToWorkTypes: ['7'], allowedOperations: ['REMOVE', 'CHANGE_REQUIRED'],
        parameters: { description: 'Project risk', isRequired: false, rendererType: 'jira-text-renderer' },
        workTypeParameters: [{ workTypeId: '7', isRequired: true }] }, { id: 'summary' }] },
    issueTypeScreenScheme: { id: '98', name: 'Engineering screens', description: 'Project screens',
      issueTypeMappings: [{ issueTypeId: 'default', screenSchemeId: '10' }, { issueTypeId: '7', screenSchemeId: '11' }],
      screenSchemes: [{ id: '10', name: 'Default scheme', screens: { default: '101' } },
        { id: '11', name: 'Review scheme', screens: { default: '101', edit: '102' } }],
      screens: [{ id: '101', name: 'General', tabs: [{ id: '9', name: 'Overview',
        fields: [{ id: 'summary', name: 'Summary' }, { id: 'customfield_51', name: 'Risk' }] }] },
        { id: '102', name: 'Review' }] },
    issueSecurityScheme: { id: '55', name: 'Engineering issue security', defaultLevelId: '21',
      levels: [{ id: '21', name: 'Reporter Only', description: 'Limited visibility' }] },
    permissionScheme: { id: '54', name: 'Engineering permissions', description: 'Project permissions',
      grants: [{ id: '2', permission: 'BROWSE_PROJECTS', holderType: 'projectRole' }] },
    notificationScheme: { id: '45', name: 'Engineering notifications', description: 'Project notifications',
      events: [{ id: '1', name: 'Issue created', recipientTypes: ['CurrentAssignee', 'ProjectRole'] }] },
    roles: [{ id: '20', name: 'Reviewers', description: 'Reviews changes',
      type: 'DEFAULT', admin: false, default: true, roleConfigurable: true }],
    features: [{ id: 'jsw.classic.backlog', name: 'Backlog', state: 'ENABLED',
      description: 'Plan and prioritize work', toggleLocked: true, prerequisites: [] }],
    hierarchy: [{ level: 1, name: 'Epic', issueTypes: [{ id: '12', name: 'Delivery epic', avatarId: '10324' }] },
      { level: 0, name: 'Base', issueTypes: [{ id: '16', name: 'Story' }] }],
    issueTypes: [{ id: '7', name: 'Initiative', description: 'Portfolio objectives', subtask: false, hierarchyLevel: 2, avatarId: '10325',
      entityId: '9d7dd6f7-e8b6-4247-954b-7b2c9b2a5ba2', scope: { type: 'PROJECT', project: { id: '10010' } } },
      { id: '9', name: 'Subtask', subtask: true, hierarchyLevel: -1 }] };
  const { leadDisplayName, ...sourceIdentity } = projectIdentity;
  const statuses = [{ id: '18', name: 'Released', category: 'done', categoryName: 'Done',
    issueTypeId: '7', issueTypeName: 'Initiative', description: 'Release shipped' }];
  const input = { board: { name: 'Jira project category', projectCategory: { ...category, self: 'https://example.test/category' },
    projectIdentity: { ...sourceIdentity, self: 'https://example.test/project',
      lead: { displayName: leadDisplayName, emailAddress: 'private@example.test' } } }, jiraProjectStatuses: statuses, issues: [] };
  const importBoard = data => page.evaluate(doc => Meteor.callAsync('importBoard', doc, { importFields: ['description', 'scrum'] }, 'jira'), data);
  const boardId = await importBoard(input);
  let restored;
  let nativeRestored;
  let defaultOnly;
  try {
    expect(db.findOne('boards', { _id: boardId }).jiraProjectCategory).toEqual(category);
    const { slug } = db.findOne('boards', { _id: boardId });
    await navigateInApp(page, `/b/${boardId}/${slug}`);
    const sidebar = page.locator('.board-sidebar');
    if (!await sidebar.evaluate(el => el.classList.contains('is-open'))) {
      const BoardPage = require('../pages/BoardPage');
      await new BoardPage(page).openSidebar();
    }
    await expect(sidebar.locator('.jira-project-identity')).toHaveText('Jira · DEMO (OLDTEAM, PROJECT_1)');
    await expect(sidebar.locator('.jira-project-lead')).toHaveText('Casey Patel');
    await expect(sidebar.locator('.jira-project-issue-count')).toHaveText('Issues · 0');
    const remoteUpdate = await page.evaluate(date => new Date(date).toLocaleString(), projectIdentity.insight.lastIssueUpdateTime);
    await expect(sidebar.locator('.jira-project-last-issue-update')).toHaveText(`Last Modified · ${remoteUpdate}`);
    const roles = sidebar.locator('.jira-project-roles');
    await expect(roles).toHaveCount(1);
    await expect(roles.locator('summary')).toHaveText('Jira · Roles');
    await roles.locator('summary').click();
    await expect(roles.locator('li')).toHaveText(['Reviewers']);
    await expect(roles.locator('li')).toHaveAttribute('title', 'Reviews changes');
    const priorities = sidebar.locator('.jira-project-priorities');
    await expect(priorities.locator('summary')).toHaveText('Engineering priorities');
    await priorities.locator('summary').click();
    await expect(priorities.locator('li')).toHaveText(['Urgent', 'Normal (Default)']);
    const classification = sidebar.locator('.jira-project-classification');
    await classification.locator('summary').click();
    await expect(classification.locator('.jira-project-classification-default')).toHaveText('Default · Restricted');
    const organizationLevel = classification.locator('.jira-project-classification-organization');
    await expect(organizationLevel).toHaveText('org (Default) · Confidential');
    await expect(organizationLevel).toHaveAttribute('title', 'Organization policy');
    await expect(classification.getByText('Encrypt at rest.', { exact: true })).toBeVisible();
    await expect(classification.locator('li')).toHaveAttribute('title', 'Restricted data');
    await expect(classification.getByText('Use only for project work.')).toBeVisible();
    await expect(classification.getByText('Use only for project work.')).toHaveCount(1);
    const security = sidebar.locator('.jira-project-issue-security-scheme');
    await expect(security).toHaveText('Engineering issue security');
    await security.click();
    await expect(sidebar.locator('.jira-project-issue-security-scheme-details li')).toHaveText('Reporter Only (Default)');
    const permissions = sidebar.locator('.jira-project-permission-scheme');
    await expect(permissions).toHaveText('Engineering permissions');
    await permissions.click();
    await expect(sidebar.locator('.jira-project-permission-scheme-details li')).toHaveText('BROWSE_PROJECTS · projectRole');
    const notifications = sidebar.locator('.jira-project-notification-scheme');
    await expect(notifications).toHaveText('Engineering notifications');
    await notifications.click();
    const notificationDetails = sidebar.locator('.jira-project-notification-scheme-details');
    await expect(notificationDetails.getByText('Issue created')).toBeVisible();
    await expect(notificationDetails.getByText('CurrentAssignee')).toBeVisible();
    const workflow = sidebar.locator('.jira-project-workflow-scheme');
    await expect(workflow.locator('summary')).toHaveText('Engineering workflow scheme');
    await workflow.locator('summary').click();
    await expect(workflow.locator('p')).toHaveText('Default · Default workflow');
    await expect(workflow.locator('li')).toHaveText('Initiative · Delivery workflow');
    const scheme = sidebar.locator('.jira-project-issue-type-scheme');
    await expect(scheme).toHaveText('Engineering issue types');
    await expect(scheme).toHaveAttribute('title', 'Project scheme');
    await scheme.click();
    await expect(sidebar.locator('.jira-project-scheme-details li')).toHaveText(['Initiative', 'Subtask', '16']);
    const fields = sidebar.locator('.jira-project-field-scheme');
    await expect(fields).toHaveText('Engineering fields');
    await expect(fields).toHaveAttribute('title', 'Project fields');
    await fields.click();
    const fieldDetails = sidebar.locator('.jira-project-field-scheme-details');
    await expect(fieldDetails.getByText('Project risk')).toBeVisible();
    await expect(fieldDetails.locator('.jira-project-field-operations')).toHaveText('REMOVE, CHANGE_REQUIRED');
    await expect(fieldDetails.getByText('customfield_51 (Initiative)', { exact: false })).toBeVisible();
    await expect(fieldDetails.getByText('Initiative *', { exact: true })).toBeVisible();
    const screens = sidebar.locator('.jira-project-screen-scheme');
    await expect(screens.locator('summary')).toHaveText('Engineering screens');
    await screens.locator('summary').click();
    await expect(screens.locator('li')).toHaveText(['Default · Default scheme', 'Initiative · Review scheme']);
    const operations = sidebar.locator('.jira-project-screen-operations').filter({ hasText: 'Review scheme' });
    await operations.locator('summary').click();
    await expect(operations.locator('li')).toHaveText(['Default · General', 'Edit · Review']);
    const general = sidebar.locator('.jira-project-screen').filter({ hasText: 'General' });
    await general.locator('summary').click();
    await expect(general.getByText('Overview')).toBeVisible();
    await expect(general.locator('li')).toHaveText(['Summary', 'Risk']);
    const featureList = sidebar.locator('.jira-project-features');
    await featureList.locator('summary').click();
    await expect(featureList.locator('li')).toHaveText('Backlog · ENABLED');
    const hierarchy = sidebar.locator('.jira-project-hierarchy');
    await hierarchy.locator('summary').click();
    await expect(hierarchy.getByText('Epic · 1')).toBeVisible();
    await expect(hierarchy.getByText('Delivery epic', { exact: true })).toBeVisible();
    const issueTypes = sidebar.locator('.jira-project-issue-types');
    await issueTypes.locator('summary').click();
    await expect(issueTypes.locator('li')).toHaveText(['Initiative (Project ID · 10010)', 'Subtask']);
    await expect(issueTypes.locator('.jira-project-issue-type-scope')).toHaveText('(Project ID · 10010)');
    await expect(issueTypes.locator('li').first()).toHaveAttribute('title', 'Portfolio objectives');
    await expect(sidebar.locator('.jira-project-category')).toHaveText('Jira · Research');
    await expect(sidebar.locator('.jira-project-category')).toHaveAttribute('title', 'Internal programs');
    const statusList = sidebar.locator('.jira-project-statuses');
    await expect(statusList.locator('li')).toHaveCount(0);
    await statusList.locator('summary').click();
    await expect(statusList.locator('li')).toHaveText('Released · Done (Initiative)');
    await expect(statusList.locator('li')).toHaveAttribute('title', 'Release shipped');
    const url = `/api/boards/${boardId}/export/jira?authToken=${encodeURIComponent(user.token)}`;
    const response = await request.get(`${url}&fields=description,scrum`);
    expect(response.status()).toBe(200);
    const exported = await response.json();
    expect(exported.board.projectCategory).toEqual(category);
    expect(exported.board.projectIdentity).toEqual(projectIdentity);
    expect(exported.jiraProjectStatuses).toEqual(statuses);
    restored = await importBoard(exported);
    expect(db.findOne('boards', { _id: restored }).jiraProjectCategory).toEqual(category);
    expect(db.findOne('boards', { _id: restored }).jiraProjectIdentity).toEqual(projectIdentity);
    const nativeResponse = await request.get(`/api/boards/${boardId}/export?authToken=${encodeURIComponent(user.token)}`);
    expect(nativeResponse.status()).toBe(200);
    const native = await nativeResponse.json();
    nativeRestored = await page.evaluate(doc => Meteor.callAsync('importBoard', doc, {}, 'wekan'), native);
    expect(db.findOne('boards', { _id: nativeRestored }).jiraProjectCategory).toEqual(category);
    expect(db.findOne('boards', { _id: nativeRestored }).jiraProjectIdentity).toEqual(projectIdentity);
    expect(db.findOne('boards', { _id: nativeRestored }).jiraProjectStatuses).toEqual(statuses);
    const withoutDescription = await request.get(`${url}&fields=dates`);
    expect(withoutDescription.status()).toBe(200);
    const datesBoard = (await withoutDescription.json()).board;
    expect(datesBoard).not.toHaveProperty('projectCategory');
    expect(datesBoard).not.toHaveProperty('projectIdentity');

    const { guideline, ...richTextLevel } = level;
    defaultOnly = await importBoard({ ...input, board: { ...input.board, name: 'Jira default classification only',
      projectIdentity: { ...input.board.projectIdentity, classification: { defaultClassificationLevel: richTextLevel } } } });
    const defaultBoard = db.findOne('boards', { _id: defaultOnly });
    await navigateInApp(page, `/b/${defaultOnly}/${defaultBoard.slug}`);
    if (!await sidebar.evaluate(el => el.classList.contains('is-open'))) {
      const BoardPage = require('../pages/BoardPage');
      await new BoardPage(page).openSidebar();
    }
    await classification.locator('summary').click();
    await expect(classification.locator('.jira-project-classification-default')).toHaveText('Default · Restricted');
    await expect(classification.getByText(guideline, { exact: true })).toBeVisible();
    await expect(classification.locator('li')).toHaveCount(0);
    await expect(organizationLevel).toHaveCount(0);
  } finally {
    db.cleanup({ boardIds: [boardId, restored, nativeRestored, defaultOnly].filter(Boolean) });
  }
});

test('Jira project release without issue assignments survives board import and JSON export', async ({ loggedInPage: page, request, user }) => {
  const source = { board: { name: 'Jira project releases' },
    jiraProjectVersions: [{ id: '42', name: 'Unassigned release', startDate: '2028-01-01',
      releaseDate: '2028-02-01', description: 'Project release notes' }],
    issues: [{ key: 'RELEASE-1', fields: { summary: 'Unassigned card', status: { name: 'Todo' } } }],
  };
  const boardId = await page.evaluate(document => Meteor.callAsync('importBoard', document,
    { importFields: ['scrum'], apiImportProject: 'RELEASE',
      attachmentAuth: { url: 'https://jira.example.test/jira/', token: 'fixture' } }, 'jira'), source);
  try {
    expect(db.findOne('scrumReleases', { boardId })).toMatchObject({
      name: 'Unassigned release', notes: 'Project release notes', provenance: { system: 'jira', recordId: '42', projectId: 'https://jira.example.test/jira' },
    });
    const url = `/api/boards/${boardId}/export/jira?authToken=${encodeURIComponent(user.token)}`;
    const exported = await request.get(url);
    expect(exported.status()).toBe(200);
    const document = await exported.json();
    expect(document.jiraProjectVersions).toEqual([{ ...source.jiraProjectVersions[0], released: false }]);
    expect(document.issues[0].fields).not.toHaveProperty('fixVersions');
    const releasedAt = new Date('2028-02-02T13:00:00Z');
    const plannedEnd = new Date('2028-01-31T16:30:00Z');
    const localId = db.uniqueSuffix();
    db.insertOne('scrumReleases', { _id: localId, boardId, name: 'WeKan unassigned release',
      state: 'released', plannedEnd, releasedAt, notes: 'Local planning' });
    const mixedResponse = await request.get(url);
    expect(mixedResponse.status()).toBe(200);
    const mixed = await mixedResponse.json();
    expect(mixed.jiraProjectVersions).toContainEqual(expect.objectContaining({
      name: 'WeKan unassigned release', wekanRelease: { recordId: localId, state: 'released',
        plannedEnd: plannedEnd.toISOString(), releasedAt: releasedAt.toISOString() },
    }));
    expect(mixed.issues[0].fields).not.toHaveProperty('fixVersions');
    const restored = await page.evaluate(document => Meteor.callAsync('importBoard', document,
      { importFields: ['scrum'] }, 'jira'), mixed);
    try {
      expect(db.findOne('scrumReleases', { boardId: restored, name: 'WeKan unassigned release' })).toMatchObject({
        state: 'released', plannedEnd: plannedEnd.toISOString(), releasedAt: releasedAt.toISOString(),
        provenance: { system: 'wekan', recordId: localId },
      });
    } finally {
      db.deleteMany('scrumReleases', { boardId: restored });
      db.cleanup({ boardIds: [restored] });
    }
    const withoutScrum = await request.get(`${url}&fields=dates`);
    expect(withoutScrum.status()).toBe(200);
    expect(await withoutScrum.json()).not.toHaveProperty('jiraProjectVersions');
  } finally {
    db.deleteMany('scrumReleases', { boardId });
    db.cleanup({ boardIds: [boardId] });
  }
});

test('Jira unassigned component labels survive board import and JSON export', async ({ loggedInPage: page, request, user }) => {
  const source = { board: { name: 'Jira components', labels: ['API', 'Unassigned component', 'API'] },
    jiraProjectComponents: [
      { id: '31', name: 'API', description: 'Public API', assigneeType: 'COMPONENT_LEAD',
        realAssigneeType: 'UNASSIGNED', isAssigneeTypeValid: false, leadDisplayName: 'API Lead', assigneeDisplayName: 'Default Lead', lead: { accountId: 'jira-lead' },
        assignee: { name: 'unmapped-jira-assignee' } },
      { id: '32', name: 'Unassigned component', description: 'For future work' },
    ],
    issues: [{ key: 'COMP-1', fields: { summary: 'API issue', status: { name: 'Todo' }, components: [{ name: 'API' }] } }] };
  const boardId = await page.evaluate(({ document, userId }) => Meteor.callAsync('importBoard', document,
    { importFields: ['labels', 'people'], membersMode: 'map', membersMapping: { 'jira-lead': userId } }, 'jira'),
  { document: source, userId: user.id });
  let restoredId;
  try {
    const labels = db.findOne('boards', { _id: boardId }).labels;
    expect(labels.map(label => label.name)).toEqual(['API', 'Unassigned component', 'component:API']);
    const card = db.findOne('cards', { boardId });
    expect(card.labelIds).toEqual([labels[0]._id, labels[2]._id]);
    expect(card.assignees || []).toEqual([]);
    expect(labels[0].jiraComponent).toEqual({ id: '31', description: 'Public API', assigneeType: 'COMPONENT_LEAD',
      realAssigneeType: 'UNASSIGNED', isAssigneeTypeValid: false, leadDisplayName: 'API Lead', assigneeDisplayName: 'Default Lead', leadUserId: user.id });
    await openBoard(page, boardId, db.findOne('boards', { _id: boardId }).slug);
    await page.locator('.minicard-title').filter({ hasText: 'API issue' }).click();
    await expect(page.locator('.card-details .card-label[title="API — Public API"]')).toBeVisible();
    const url = `/api/boards/${boardId}/export/jira?authToken=${encodeURIComponent(user.token)}`;
    const exported = await request.get(url);
    expect(exported.status()).toBe(200);
    const document = await exported.json();
    expect(document.board.labels).toEqual(['API', 'Unassigned component', 'component:API']);
    const [api, unassigned] = source.jiraProjectComponents;
    const { lead, assignee, ...metadata } = api;
    expect(document.jiraProjectComponents).toEqual([metadata, unassigned]);
    const withoutLabels = await request.get(`${url}&fields=dates`);
    expect(withoutLabels.status()).toBe(200);
    const datesOnly = await withoutLabels.json();
    expect(datesOnly.board).not.toHaveProperty('labels');
    expect(datesOnly).not.toHaveProperty('jiraProjectComponents');
    const nativeResponse = await request.get(`/api/boards/${boardId}/export?authToken=${encodeURIComponent(user.token)}`);
    expect(nativeResponse.status()).toBe(200);
    const nativeDocument = await nativeResponse.json();
    nativeDocument.labels[0].jiraComponent.lead = { accountId: 'untrusted' };
    restoredId = await page.evaluate(({ input, userId }) => Meteor.callAsync('importBoard', input,
      { membersMode: 'map', membersMapping: { [userId]: userId } }, 'wekan'), { input: nativeDocument, userId: user.id });
    const restored = db.findOne('boards', { _id: restoredId }).labels;
    expect(restored.map(label => label.jiraComponent)).toEqual(labels.map(label => label.jiraComponent));
    expect(db.findOne('cards', { boardId: restoredId }).labelIds).toEqual([restored[0]._id, restored[2]._id]);
  } finally {
    db.cleanup({ boardIds: [boardId, restoredId].filter(Boolean) });
  }
});

test('Jira Scrum-only import reconstructs a sprint commitment after a card moved out', async ({ loggedInPage: page, request, user, board }) => {
  const document = {
    board: { name: 'Jira historical sprint' },
    names: { customfield_11: 'Sprint', customfield_12: 'Story points' },
    schema: { customfield_12: { type: 'number', custom: 'com.atlassian.jira.plugin.system.customfieldtypes:float' } },
    jiraProjectSprints: [{ id: 45, name: 'Completed sprint', state: 'closed',
      startDate: '2026-09-01T10:00:00Z', completeDate: '2026-09-10T11:00:00Z' }],
    jiraProjectStatuses: [{ id: '18', category: 'done', issueTypeId: '4', issueTypeName: 'Bug' },
      { id: '18', category: 'indeterminate', issueTypeId: '5', issueTypeName: 'Task' }],
    issues: [{ key: 'SPRINT-1', fields: { summary: 'Moved card', status: { name: 'Todo' }, customfield_11: [] },
      changelog: { histories: [{ created: '2026-09-05T10:00:00Z', items: [{ field: 'sprint', from: '45' }] }] } },
    { key: 'SPRINT-2', fields: { summary: 'Reopened card', issuetype: { id: '5', name: 'Task' }, created: '2026-09-02T10:00:00Z', status: { id: '10', name: 'Todo' } },
      changelog: { histories: [
        { created: '2026-09-11T10:00:00Z', items: [{ field: 'status', from: '18', fromString: 'Released' },
          { fieldId: 'issuetype', from: '4', to: '5' },
          { field: 'Story points', fieldtype: 'custom', toString: '8' }] },
        { created: '2026-09-07T10:00:00Z', items: [{ field: 'Story points', fieldtype: 'custom', toString: '3.5' }] },
        { created: '2026-09-03T10:00:00Z', items: [{ field: 'Sprint', from: '', to: '45' }] },
      ] } }],

  };
  const boardId = await page.evaluate(input => Meteor.callAsync('importBoard', input, { importFields: ['scrum'] }, 'jira'), document);
  let restoredBoardId;
  try {
    const sprint = db.findOne('scrumSprints', { boardId });
    expect(sprint).toMatchObject({
      name: 'Completed sprint', startSnapshot: { partial: true, rowCount: 1 }, closeSnapshot: { partial: true, rowCount: 1 },
    });
    const close = db.findOne('scrumSnapshotRows', { sprintId: sprint._id, kind: 'close' });
    expect(close.rows).toMatchObject([{ done: true, estimate: 3.5 }]);
    const moved = db.findOne('cards', { boardId, title: '[SPRINT-1] Moved card' });
    expect(moved).toMatchObject({ scrum: { pastSprintIds: [sprint._id] } });
    expect(moved.scrum).not.toHaveProperty('sprintId');
    const response = await request.get(`/api/boards/${boardId}/export/jira?cardId=${moved._id}&fields=scrum,custom-fields&authToken=${encodeURIComponent(user.token)}`);
    expect(response.status()).toBe(200);
    const exported = await response.json();
    expect(exported.issues[0].wekanPastSprints).toMatchObject([{ id: '45', state: 'closed' }]);
    expect(exported.issues[0].fields.customfield_90000).toBeUndefined();
    expect(exported).not.toHaveProperty('jiraProjectStatuses');
    restoredBoardId = await page.evaluate(input => Meteor.callAsync('importBoard', input, { importFields: ['scrum'] }, 'jira'), exported);
    const restoredSprint = db.findOne('scrumSprints', { boardId: restoredBoardId });
    const restoredCard = db.findOne('cards', { boardId: restoredBoardId });
    expect(restoredCard.scrum.pastSprintIds).toEqual([restoredSprint._id]);
    expect(restoredSprint.startSnapshot).toMatchObject({ partial: true, rowCount: 1 });
    expect(db.findOne('scrumSnapshotRows', { sprintId: restoredSprint._id, kind: 'start' }).rows)
      .toMatchObject([{ cardId: restoredCard._id, done: false }]);
    expect(restoredSprint.closeSnapshot.rowCount).toBe(0);
    const targetCard = db.findOne('cards', { boardId: board.boardId });
    const targetList = db.findOne('lists', { _id: targetCard.listId });
    expect(targetList.title).not.toBe('Todo');
    const releasedListId = db.uniqueSuffix();
    db.insertOne('lists', { ...targetList, _id: releasedListId, title: 'Released', archived: true });
    const full = await request.get(`/api/boards/${boardId}/export/jira?fields=scrum,custom-fields&authToken=${encodeURIComponent(user.token)}`);
    expect(full.status()).toBe(200);
    const fullDocument = await full.json();
    expect(fullDocument.jiraProjectStatuses).toEqual(document.jiraProjectStatuses);
    const scoped = await page.evaluate(({ target, input }) => Meteor.callAsync('importScoped', target, input, ['scrum', 'custom-fields']),
      { target: { boardId: board.boardId, cardId: targetCard._id }, input: fullDocument });
    expect(scoped).toMatchObject({ cards: 2, scrumSprints: 1 });
    const scopedSprint = db.findOne('scrumSprints', { boardId: board.boardId });
    const numericField = db.findOne('customFields', { boardIds: board.boardId, name: 'Jira estimate (points)' });
    expect(scopedSprint.closeSnapshot).toMatchObject({ estimateCustomFieldId: numericField._id, rowCount: 1, totalEstimate: 3.5 });
    const scopedClose = db.findOne('scrumSnapshotRows', { sprintId: scopedSprint._id, kind: 'close' });
    expect(scopedClose.rows).toMatchObject([{ listId: releasedListId, estimate: 3.5 }]);
    expect(db.findOne('cards', { _id: scopedClose.rows[0].cardId })).toMatchObject({ listId: targetList._id });
    expect(db.findOne('cards', { boardId })).not.toHaveProperty('jiraIssueHistory');

    // The board used poker points at the start and a mapped field at close.
    // A Scrum-only export can carry the first boundary without the field.
    db.updateOne('scrumSprints', { _id: sprint._id }, { $set: {
      'startSnapshot.estimateSource': 'poker',
      'startSnapshot.estimateCustomFieldId': null,
    } });
    const scrumOnly = await request.get(`/api/boards/${boardId}/export/jira?fields=scrum&authToken=${encodeURIComponent(user.token)}`);
    expect(scrumOnly.status()).toBe(200);
    expect((await scrumOnly.json()).wekanSprintSnapshots).toEqual([{
      id: '45', startSnapshot: expect.objectContaining({ estimateSource: 'poker', cards: expect.any(Array) }),
    }]);
  } finally {
    const boardIds = [boardId, restoredBoardId, board.boardId].filter(Boolean);
    db.deleteMany('scrumSnapshotRows', { boardId: { $in: boardIds } });
    db.deleteMany('scrumSprints', { boardId: { $in: boardIds } });
    db.cleanup({ boardIds });
  }
});

test('Jira board JSON retains sprint rows from an empty historical list', async ({ loggedInPage: page, request, user }) => {
  const started = '2026-09-01T10:00:00.000Z';
  const closed = '2026-09-10T11:00:00.000Z';
  const input = {
    board: { name: 'Jira historical list' },
    issues: [{ key: 'HIST-1', fields: { summary: 'Moved card', status: { name: 'Active list' } } }],
    jiraProjectSprints: [{ id: '45', name: 'Past sprint', state: 'closed', startDate: started, completeDate: closed }],
    wekanSprintSnapshotLists: ['Previous list', 'Unused list'],
    wekanSprintSnapshots: [{ id: '45', startSnapshot: {
      at: started, unit: 'points', estimateSource: 'poker', estimateCustomFieldId: null, completionPolicy: 'dueComplete',
      cards: [{ cardId: 'HIST-1', listId: 'Previous list', estimate: 3, done: false, archived: false }],
      missingEstimates: 0, totalEstimate: 3,
    } }],
  };
  const importBoard = data => page.evaluate(doc => Meteor.callAsync('importBoard', doc, { importFields: ['scrum'] }, 'jira'), data);
  const boardId = await importBoard(input);
  let restored;
  try {
    const previous = db.findOne('lists', { boardId, title: 'Previous list' });
    expect(previous).toBeTruthy();
    expect(db.findOne('lists', { boardId, title: 'Unused list' })).toBeFalsy();
    const card = db.findOne('cards', { boardId });
    const suffix = `fields=scrum&authToken=${encodeURIComponent(user.token)}`;
    const whole = await request.get(`/api/boards/${boardId}/export/jira?${suffix}`);
    expect(whole.status()).toBe(200);
    const exported = await whole.json();
    expect(exported.wekanSprintSnapshotLists).toEqual(['Previous list']);
    expect(exported.wekanSprintSnapshots[0].startSnapshot.cards).toMatchObject([{ listId: 'Previous list', estimate: 3 }]);
    restored = await importBoard(exported);
    const sprint = db.findOne('scrumSprints', { boardId: restored });
    const historyList = db.findOne('lists', { boardId: restored, title: 'Previous list' });
    expect(db.findOne('scrumSnapshotRows', { sprintId: sprint._id, kind: 'start' }).rows)
      .toMatchObject([{ listId: historyList._id, estimate: 3 }]);

    db.updateOne('lists', { _id: previous._id }, { $set: { archived: true } });
    const archiveResponse = await request.get(`/api/boards/${boardId}/export/jira?${suffix}`);
    expect(archiveResponse.status()).toBe(200);
    const archived = await archiveResponse.json();
    expect(archived.wekanArchivedSprintSnapshotLists).toEqual(['Previous list']);
    expect(archived.wekanSprintSnapshots[0].startSnapshot.cards).toMatchObject([{ listId: 'Previous list', estimate: 3 }]);
    const archivedBoard = await importBoard(archived);
    try {
      const archivedList = db.findOne('lists', { boardId: archivedBoard, title: 'Previous list' });
      expect(archivedList).toMatchObject({ archived: true });
      const archivedSprint = db.findOne('scrumSprints', { boardId: archivedBoard });
      expect(db.findOne('scrumSnapshotRows', { sprintId: archivedSprint._id, kind: 'start' }).rows)
        .toMatchObject([{ listId: archivedList._id, estimate: 3 }]);
    } finally {
      db.deleteMany('scrumSnapshotRows', { boardId: archivedBoard });
      db.deleteMany('scrumSprints', { boardId: archivedBoard });
      db.cleanup({ boardIds: [archivedBoard] });
    }

    const scoped = await request.get(`/api/boards/${boardId}/export/jira?cardId=${card._id}&${suffix}`);
    expect(scoped.status()).toBe(200);
    const scopedExport = await scoped.json();
    expect(scopedExport).not.toHaveProperty('wekanSprintSnapshotLists');
    expect(JSON.stringify(scopedExport)).not.toContain('Previous list');

    db.updateOne('cards', { _id: card._id }, { $set: { archived: true, listId: previous._id } });
    db.insertOne('cards', { ...card, _id: db.uniqueSuffix(), title: 'Unrelated archived card', archived: true });
    const archiveCardResponse = await request.get(`/api/boards/${boardId}/export/jira?${suffix}`);
    expect(archiveCardResponse.status()).toBe(200);
    const archivedCardExport = await archiveCardResponse.json();
    expect(archivedCardExport.issues).toMatchObject([{ wekanArchived: true,
      fields: { status: { name: 'Previous list' } } }]);
    expect(archivedCardExport.wekanSprintSnapshots[0].startSnapshot.cards).toMatchObject([{ cardId: 'WEKAN-1', archived: false }]);
    const archivedCardBoard = await importBoard(archivedCardExport);
    try {
      const archivedCard = db.findOne('cards', { boardId: archivedCardBoard });
      expect(archivedCard).toMatchObject({ archived: true });
      expect(db.findOne('lists', { _id: archivedCard.listId })).toMatchObject({ title: 'Previous list', archived: true });
    } finally {
      db.deleteMany('scrumSnapshotRows', { boardId: archivedCardBoard });
      db.deleteMany('scrumSprints', { boardId: archivedCardBoard });
      db.cleanup({ boardIds: [archivedCardBoard] });
    }
  } finally {
    const boardIds = [boardId, restored].filter(Boolean);
    db.deleteMany('scrumSnapshotRows', { boardId: { $in: boardIds } });
    db.deleteMany('scrumSprints', { boardId: { $in: boardIds } });
    db.cleanup({ boardIds });
  }
});

test('Jira unassigned future and closed sprints survive board JSON round trip', async ({ loggedInPage: page, request, user }) => {
  const source = { board: { name: 'Jira board sprints' },
    jiraProjectSprints: [
      { id: 41, name: 'Unassigned future sprint', goal: 'Plan the next release', state: 'future' },
      { id: 42, name: 'Closed without imported history', state: 'closed', goal: 'Previous release',
        startDate: '2026-09-01T10:00:00.000Z', endDate: '2026-09-10T10:00:00.000Z',
        activatedDate: '2026-09-02T10:00:00.000Z', completeDate: '2026-09-10T11:00:00.000Z' },
      { id: 43, name: 'Undated closed sprint', goal: 'Retain the goal', state: 'closed' },
      { id: 44, name: 'Start only', goal: '', state: 'closed',
        startDate: '2026-09-11T10:00:00.000Z', endDate: '2026-09-20T10:00:00.000Z' },
      { id: 45, name: 'Catalog only', goal: '', state: 'closed',
        startDate: '2026-09-21T10:00:00.000Z', completeDate: '2026-09-30T10:00:00.000Z' },
    ],
    wekanSprintSnapshots: [{ id: '45', metadataOnly: true }],
    issues: [{ key: 'SPRINT-1', fields: { summary: 'Unassigned card', status: { name: 'Todo' } } }],
  };
  const boardId = await page.evaluate(document => Meteor.callAsync('importBoard', document,
    { importFields: ['scrum'] }, 'jira'), source);
  let reimportedId;
  try {
    expect(db.find('scrumSprints', { boardId })).toMatchObject([
      { name: 'Unassigned future sprint', goal: 'Plan the next release', state: 'planned',
        provenance: { system: 'jira', recordId: '41' } },
      { name: 'Closed without imported history', state: 'closed',
        startSnapshot: { partial: true, rowCount: 0 }, closeSnapshot: { partial: true, rowCount: 0 } },
      { name: 'Undated closed sprint', state: 'closed', goal: 'Retain the goal' },
      { name: 'Start only', state: 'closed', startSnapshot: { partial: true, rowCount: 0 } },
      { name: 'Catalog only', state: 'closed' },
    ]);
    const report = await page.evaluate(id => Meteor.callAsync('importReportForBoard', id), boardId);
    expect(JSON.stringify(report)).toContain('no imported issues establish its commitment or close');
    expect(JSON.stringify(report)).toContain('is imported without snapshots');
    const url = `/api/boards/${boardId}/export/jira?authToken=${encodeURIComponent(user.token)}`;
    const exported = await request.get(url);
    expect(exported.status()).toBe(200);
    const document = await exported.json();
    expect(document.jiraProjectSprints).toEqual([
      { ...source.jiraProjectSprints[4], id: '45' },
      { ...source.jiraProjectSprints[1], id: '42' },
      { ...source.jiraProjectSprints[3], id: '44' },
      { id: '41', name: 'Unassigned future sprint', goal: 'Plan the next release', state: 'future' },
      { ...source.jiraProjectSprints[2], id: '43' },
    ]);
    reimportedId = await page.evaluate(input => Meteor.callAsync('importBoard', input,
      { importFields: ['scrum'] }, 'jira'), document);
    expect(db.findOne('scrumSprints', { boardId: reimportedId, state: 'planned' })).toMatchObject({ name: 'Unassigned future sprint' });
    expect(db.findOne('scrumSprints', { boardId: reimportedId, name: 'Closed without imported history' })).toMatchObject({
      name: 'Closed without imported history', plannedStart: '2026-09-01T10:00:00.000Z',
      startedAt: '2026-09-02T10:00:00.000Z', startSnapshot: { partial: true, rowCount: 0 },
      closeSnapshot: { partial: true, rowCount: 0 },
    });
    const startOnly = db.findOne('scrumSprints', { boardId: reimportedId, name: 'Start only' });
    expect(startOnly).toMatchObject({ startSnapshot: { partial: true, rowCount: 0 } });
    expect(startOnly).not.toHaveProperty('completedAt');
    expect(startOnly).not.toHaveProperty('closeSnapshot');
    const startOnlyExport = document.wekanSprintSnapshots.find(snapshot => snapshot.id === '44');
    expect(startOnlyExport).toHaveProperty('startSnapshot');
    expect(startOnlyExport).not.toHaveProperty('closeSnapshot');
    expect(document.wekanSprintSnapshots).toContainEqual({ id: '45', metadataOnly: true });
    const catalogOnly = db.findOne('scrumSprints', { boardId: reimportedId, name: 'Catalog only' });
    expect(catalogOnly).toMatchObject({
      startedAt: '2026-09-21T10:00:00.000Z', completedAt: '2026-09-30T10:00:00.000Z',
    });
    expect(catalogOnly).not.toHaveProperty('startSnapshot');
    expect(catalogOnly).not.toHaveProperty('closeSnapshot');
    const undated = db.findOne('scrumSprints', { boardId: reimportedId, name: 'Undated closed sprint' });
    expect(undated).toMatchObject({ state: 'closed', goal: 'Retain the goal' });
    for (const field of ['startedAt', 'completedAt', 'startSnapshot', 'closeSnapshot']) {
      expect(undated).not.toHaveProperty(field);
    }
    const withoutScrum = await request.get(`${url}&fields=dates`);
    expect(withoutScrum.status()).toBe(200);
    expect(await withoutScrum.json()).not.toHaveProperty('jiraProjectSprints');
  } finally {
    const boardIds = [boardId, reimportedId].filter(Boolean);
    db.deleteMany('scrumSprints', { boardId: { $in: boardIds } });
    db.cleanup({ boardIds });
  }
});


test('scoped native import preserves metadata on new Jira component labels', async ({ loggedInPage: page, board, request, user }) => {
  const target = { boardId: board.boardId, listId: db.findOne('lists', { boardId: board.boardId })._id };
  const existing = { _id: 'existing-label', name: 'Existing component', color: 'black',
    jiraComponent: { id: '12', description: 'Destination metadata' } };
  db.updateOne('boards', { _id: board.boardId }, { $push: { labels: existing } });
  const added = { _id: 'new-label', name: 'Imported component', color: 'black',
    jiraComponent: { id: '13', description: 'Imported metadata', isAssigneeTypeValid: false, lead: { accountId: 'private' } } };
  const document = { _format: 'wekan-board-1.0.0', cards: [{ _id: 'source-card', title: 'Scoped Jira labels',
    labelIds: [existing._id, added._id] }], labels: [
    { ...existing, jiraComponent: { id: '99', description: 'Must not replace destination metadata' } }, added,
  ] };
  expect(await page.evaluate(({ target, document }) => Meteor.callAsync('importScoped', target, document, ['labels']),
    { target, document })).toMatchObject({ cards: 1 });
  const labels = db.findOne('boards', { _id: board.boardId }).labels;
  expect(labels.find(label => label._id === existing._id)).toMatchObject(existing);
  const imported = labels.find(label => label.name === added.name);
  expect(imported.jiraComponent).toEqual({ id: '13', description: 'Imported metadata', isAssigneeTypeValid: false });
  const card = db.findOne('cards', { boardId: board.boardId, title: 'Scoped Jira labels' });
  expect(card.labelIds).toEqual([existing._id, imported._id]);

  db.updateOne('boards', { _id: board.boardId }, { $push: { labels: {
    _id: 'unrelated-label', name: 'Unrelated component', color: 'black', jiraComponent: { id: '98' },
  } } });
  const result = await request.get(`/api/boards/${board.boardId}/export/jira?cardId=${card._id}&authToken=${encodeURIComponent(user.token)}`);
  expect(result.status()).toBe(200);
  const jira = await result.json();
  expect(jira.jiraProjectComponents).toEqual([
    { name: existing.name, ...existing.jiraComponent }, { name: added.name, ...imported.jiraComponent },
  ]);
  expect(jira.board).not.toHaveProperty('labels');
  const withoutLabels = await request.get(`/api/boards/${board.boardId}/export/jira?cardId=${card._id}&authToken=${encodeURIComponent(user.token)}&fields=dates`);
  expect(withoutLabels.status()).toBe(200);
  expect(await withoutLabels.json()).not.toHaveProperty('jiraProjectComponents');

  db.updateOne('boards', { _id: board.boardId }, { $pull: { labels: { _id: imported._id } } });
  jira.issues[0].fields.summary = 'Restored scoped Jira labels';
  jira.jiraProjectComponents[1].lead = { accountId: 'scoped-lead', displayName: 'Scoped Lead' };
  jira.jiraProjectComponents[1].assignee = { accountId: 'inactive-assignee' };
  const importWithPeople = (options, fields = ['labels', 'people']) =>
    page.evaluate(({ target, jira, fields, options }) => Meteor.callAsync('importScoped', target, jira, fields, null, options),
      { target, jira, fields, options });
  expect(await importWithPeople({ preview: true }, ['people'])).toEqual([]);
  expect(await importWithPeople({ preview: true })).toContainEqual({ key: 'scoped-lead', name: 'Scoped Lead' });
  const resultWithPeople = await importWithPeople({ mapping: [
    { source: 'scoped-lead', userId: user.id },
    { source: 'inactive-assignee', userId: 'not-a-board-member' },
  ] });
  expect(resultWithPeople).toMatchObject({ lists: 1, cards: 1 });
  const restored = db.findOne('boards', { _id: board.boardId }).labels.find(label => label.name === added.name);
  expect(restored.jiraComponent).toEqual({ ...imported.jiraComponent, leadDisplayName: 'Scoped Lead', leadUserId: user.id });
  expect(jira.issues[0].key).toMatch(/^WEKAN-[1-9]\d*$/);
  const restoredCard = db.findOne('cards', { boardId: board.boardId, title: 'Restored scoped Jira labels' });
  const lists = db.find('lists', { boardId: board.boardId }).sort((a, b) => a.sort - b.sort);
  const targetIndex = lists.findIndex(list => list._id === target.listId);
  expect(targetIndex).toBeGreaterThanOrEqual(0);
  expect(lists.findIndex(list => list._id === restoredCard.listId)).toBe(targetIndex + 1);
  expect(restoredCard.labelIds)
    .toContain(restored._id);
});

test('Jira imports sprint snapshots for issues unchanged at the boundary when changelogs are unavailable', async ({ loggedInPage: page }) => {
  const sprint = { id: 93, name: 'Sprint without changelog', state: 'closed',
    startDate: '2028-04-04T00:00:00Z', completeDate: '2028-04-12T00:00:00Z' };
  const makeIssue = (key, updated, security = null) => ({
    key, jiraHistoryUnavailable: true,
    fields: { summary: key, created: '2028-04-01T00:00:00Z', updated, security, customfield_1: [sprint],
      status: { id: '5', name: 'Done', statusCategory: { key: 'done' } } },
  });
  const source = { board: { name: 'Jira historical timestamps' }, names: { customfield_1: 'Sprint' },
    jiraProjectStatuses: [{ id: '5', name: 'Stale catalog status', category: 'indeterminate' }], issues: [
    makeIssue('REC-1', '2028-04-02T00:00:00Z'),
    makeIssue('REC-2', '2028-04-08T00:00:00Z'),
    makeIssue('REC-3', '2028-04-13T00:00:00Z'),
  ] };
  const boardId = await page.evaluate(document => Meteor.callAsync('importBoard', document,
    { importFields: ['scrum'] }, 'jira'), source);
  try {
    const imported = db.findOne('scrumSprints', { boardId, name: sprint.name });
    expect(imported).toMatchObject({
      startSnapshot: { partial: true, rowCount: 1 }, closeSnapshot: { partial: true, rowCount: 2 },
    });
    const list = db.findOne('lists', { boardId, title: 'Done' });
    expect(db.findOne('scrumSnapshotRows', { boardId, sprintId: imported._id, kind: 'close' }).rows)
      .toMatchObject([{ listId: list._id, done: true }, { listId: list._id, done: true }]);
  } finally {
    db.deleteMany('scrumSnapshotRows', { boardId });
    db.deleteMany('scrumSprints', { boardId });
    db.cleanup({ boardIds: [boardId] });
  }
});

test('Jira imports sprint completion from a status-category change date', async ({ loggedInPage: page }) => {
  const sprint = { id: 94, name: 'Sprint with category dates', state: 'closed',
    startDate: '2028-04-04T00:00:00Z', completeDate: '2028-04-12T00:00:00Z' };
  const makeIssue = (key, statuscategorychangedate) => ({ key, fields: {
    summary: key, created: '2028-04-01T00:00:00Z', statuscategorychangedate, security: null,
    customfield_1: [sprint], status: { name: 'Done', statusCategory: { key: 'done' } },
  } });
  const source = { board: { name: 'Jira issue category dates' }, names: { customfield_1: 'Sprint' }, issues: [
    makeIssue('DATE-1', '2028-04-08T00:00:00.000+0000'), makeIssue('DATE-2', '2028-04-13T00:00:00Z'),
  ] };
  const boardId = await page.evaluate(document => Meteor.callAsync('importBoard', document,
    { importFields: ['scrum'] }, 'jira'), source);
  try {
    const imported = db.findOne('scrumSprints', { boardId, name: sprint.name });
    const done = kind => db.find('scrumSnapshotRows', { boardId, sprintId: imported._id, kind })
      .flatMap(chunk => chunk.rows).filter(row => row.done);
    expect(done('start')).toHaveLength(0);
    expect(done('close')).toHaveLength(1);
    expect(db.findOne('cards', { _id: done('close')[0].cardId }).title).toContain('DATE-1');
  } finally {
    db.cleanup({ boardIds: [boardId] });
  }
});

test('Jira imports historical sprint status IDs into archived lists when needed', async ({ loggedInPage: page, request, user }) => {
  const sprint = { id: 95, name: 'Sprint with status catalog', state: 'closed',
    startDate: '2028-04-04T00:00:00Z', completeDate: '2028-04-12T00:00:00Z' };
  const source = { board: { name: 'Jira historical status lists' }, names: { customfield_1: 'Sprint' },
    jiraProjectStatuses: [{ id: '4', name: 'Released', category: 'done', issueTypeId: '4', issueTypeName: 'Bug' },
      { id: '4', name: 'Testing', category: 'indeterminate', issueTypeId: '5', issueTypeName: 'Task' }], issues: [
      { key: 'CAT-1', fields: { summary: 'Reopened', customfield_1: [sprint], issuetype: { id: '5', name: 'Task' },
        status: { id: '2', name: 'Doing', statusCategory: { key: 'indeterminate' } } },
        changelog: { histories: [{ created: '2028-04-13T00:00:00Z', items: [{ field: 'status', from: '4' }, { fieldId: 'issuetype', fromString: 'Bug', to: '5', toString: 'Task' }] }] } },
      { key: 'CAT-2', fields: { summary: 'Old status name', customfield_1: [sprint],
        status: { id: '2', name: 'Doing', statusCategory: { key: 'indeterminate' } } },
        changelog: { histories: [{ created: '2028-04-13T00:00:00Z', items: [{ field: 'status', from: '32', fromString: 'Legacy review' }] }] } },
      { key: 'CAT-3', fields: { summary: 'Keeps Testing list', status: { name: 'Testing' } } },
    ],
  };
  const importBoard = document => page.evaluate(input => Meteor.callAsync('importBoard', input,
    { importFields: ['scrum'] }, 'jira'), document);
  const boardId = await importBoard(source);
  let restoredBoardId;
  try {
    const imported = db.findOne('scrumSprints', { boardId, name: sprint.name });
    const released = db.findOne('lists', { boardId, title: 'Released' });
    expect(released.archived).toBe(true);
    const card = db.findOne('cards', { boardId, title: '[CAT-1] Reopened' });
    const rows = db.find('scrumSnapshotRows', { boardId, sprintId: imported._id, kind: 'close' }).flatMap(chunk => chunk.rows);
    const legacy = db.findOne('lists', { boardId, title: 'Legacy review' });
    expect(legacy.archived).toBe(true);
    const legacyCard = db.findOne('cards', { boardId, title: '[CAT-2] Old status name' });
    expect(rows).toMatchObject([{ cardId: card._id, listId: released._id, done: true },
      { cardId: legacyCard._id, listId: legacy._id, done: false }]);

    const response = await request.get(`/api/boards/${boardId}/export/jira?fields=scrum&authToken=${encodeURIComponent(user.token)}`);
    expect(response.status()).toBe(200);
    const exported = await response.json();
    expect(exported.wekanArchivedSprintSnapshotLists.slice().sort()).toEqual(['Legacy review', 'Released']);
    expect(exported.jiraProjectStatuses).toEqual(source.jiraProjectStatuses);
    restoredBoardId = await importBoard(exported);
    const restoredSprint = db.findOne('scrumSprints', { boardId: restoredBoardId, name: sprint.name });
    const restoredRows = db.find('scrumSnapshotRows', { boardId: restoredBoardId, sprintId: restoredSprint._id, kind: 'close' })
      .flatMap(chunk => chunk.rows);
    for (const [title, done] of [['Released', true], ['Legacy review', false]]) {
      const restoredList = db.findOne('lists', { boardId: restoredBoardId, title });
      expect(restoredList.archived).toBe(true);
      expect(restoredRows).toContainEqual(expect.objectContaining({ listId: restoredList._id, done }));
    }
  } finally {
    const boardIds = [boardId, restoredBoardId].filter(Boolean);
    db.deleteMany('scrumSnapshotRows', { boardId: { $in: boardIds } });
    db.deleteMany('scrumSprints', { boardId: { $in: boardIds } });
    db.cleanup({ boardIds });
  }
});

test('Jira active sprint commitment survives board JSON export and import', async ({ loggedInPage: page, request, user }) => {
  const sprint = { id: 97, name: 'Active Jira sprint', state: 'active',
    startDate: '2028-04-04T00:00:00Z' };
  const activatedAt = '2028-04-05T00:00:00.000Z';
  const makeIssue = (key, joined, sprintReference) => ({ key, fields: {
    summary: key, security: null, status: { name: 'Doing' },
    ...(sprintReference ? { customfield_1: [sprintReference] } : { closedSprints: [] }),
  }, changelog: { histories: [{ created: joined, items: [{ field: 'sprint', from: '', to: '97' }] }] } });
  const source = { board: { name: 'Jira active sprint board' }, names: { customfield_1: 'Sprint' },
    jiraProjectSprints: [{ id: '1', name: 'Jira planned sprint', state: 'future' }],
    jiraSprintBoardColumns: [{ sprintId: 97, at: activatedAt, columns: [[61], [62], []] }],
    jiraDataLakeSprintHistory: {
      sprints: [{ sprintId: 97, activatedAt }],
      membership: [{ issueKey: 'ACT-3', sprintId: 97, action: 'added', at: '2028-04-04T10:00:00Z' }],
      statuses: [{ issueKey: 'ACT-3', start: '2028-04-04T09:00:00Z', end: null, name: 'Review', category: 'In progress', statusId: 62 }],
    },
    issues: [makeIssue('ACT-1', '2028-04-04T12:00:00Z'),
      makeIssue('ACT-2', '2028-04-06T00:00:00Z', sprint),
      { key: 'ACT-3', jiraHistoryUnavailable: true, fields: { summary: 'ACT-3', security: null, status: { name: 'Doing' } } }] };
  const importBoard = input => page.evaluate(document => Meteor.callAsync('importBoard', document,
    { importFields: ['scrum'] }, 'jira'), input);
  const boardId = await importBoard(source);
  let restored;
  try {
    const active = db.findOne('scrumSprints', { boardId, name: sprint.name });
    expect(active).toMatchObject({ state: 'active', startedAt: activatedAt, startSnapshot: { partial: true, rowCount: 2 } });
    const earlier = db.findOne('cards', { boardId, title: '[ACT-1] ACT-1' });
    const fromDataLake = db.findOne('cards', { boardId, title: '[ACT-3] ACT-3' });
    expect(db.findOne('scrumSnapshotRows', { sprintId: active._id, kind: 'start' }).rows)
      .toMatchObject([{ cardId: earlier._id }, { cardId: fromDataLake._id, done: false }]);
    const response = await request.get(`/api/boards/${boardId}/export/jira?fields=scrum&authToken=${encodeURIComponent(user.token)}`);
    expect(response.status()).toBe(200);
    const exported = await response.json();
    expect(exported).not.toHaveProperty('jiraDataLakeSprintHistory');
    expect(exported).not.toHaveProperty('jiraSprintBoardColumns');
    expect(exported.wekanSprintSnapshots).toMatchObject([{ id: '97', startSnapshot: { partial: true } }]);
    const card = db.findOne('cards', { boardId });
    const nativeSprintId = db.uniqueSuffix();
    const plannedStart = new Date('2028-03-01T10:00:00Z');
    const startedAt = new Date('2028-03-02T10:00:00Z');
    const completedAt = new Date('2028-03-10T10:00:00Z');
    const boundary = at => ({
      at, unit: 'points', estimateSource: 'poker', estimateCustomFieldId: null, completionPolicy: 'dueComplete',
      cards: [{ cardId: card._id, listId: card.listId, estimate: 5, done: true, archived: false }],
      missingEstimates: 0, totalEstimate: 5,
    });
    db.insertOne('scrumSprints', { _id: nativeSprintId, boardId, name: 'WeKan sprint', goal: 'Finish the release',
      state: 'closed', plannedStart, startedAt, completedAt,
      startSnapshot: boundary(startedAt), closeSnapshot: boundary(completedAt) });
    const mixedResponse = await request.get(`/api/boards/${boardId}/export/jira?fields=scrum&authToken=${encodeURIComponent(user.token)}`);
    expect(mixedResponse.status()).toBe(200);
    const mixed = await mixedResponse.json();
    const native = mixed.jiraProjectSprints.find(row => row.name === 'WeKan sprint');
    expect(native).toMatchObject({ id: '2', startDate: plannedStart.toISOString(), activatedDate: startedAt.toISOString() });
    expect(mixed.wekanLocalSprintIds).toEqual([{ id: native.id, recordId: nativeSprintId }]);
    expect(mixed.jiraProjectSprints).toContainEqual(expect.objectContaining({ id: '97', name: sprint.name }));
    restored = await importBoard(mixed);
    const restoredNative = db.findOne('scrumSprints', { boardId: restored, name: native.name });
    expect(restoredNative).toMatchObject({ state: 'closed',
      startedAt: startedAt.toISOString(), completedAt: completedAt.toISOString(),
      startSnapshot: { totalEstimate: 5 }, closeSnapshot: { totalEstimate: 5 },
      provenance: { system: 'wekan', recordId: nativeSprintId } });
    expect(db.findOne('scrumSprints', { boardId: restored, name: sprint.name })).toMatchObject({
      state: 'active', startSnapshot: { partial: true, rowCount: 2 },
    });
  } finally {
    db.cleanup({ boardIds: [boardId, restored].filter(Boolean) });
  }
});

test('Jira Data Lake historical estimates survive board JSON export and import', async ({ loggedInPage: page, request, user }) => {
  const started = '2028-04-04T00:00:00.000Z';
  const completed = '2028-04-09T00:00:00.000Z';
  const earlier = '2028-04-03T00:00:00.000Z';
  const changed = '2028-04-05T00:00:00.000Z';
  const sprint = { id: 21, name: 'Historical estimates', state: 'closed', activatedDate: started, completeDate: completed };
  const doc = { board: { name: 'Jira Data Lake estimates' }, names: { customfield_10: 'Story Points' },
    schema: { customfield_10: { type: 'number', custom: 'com.atlassian.jira.plugin.system.customfieldtypes:float' } },
    jiraProjectSprints: [sprint], issues: [{
      key: 'EST-1', jiraHistoryUnavailable: true, fields: {
        summary: 'Estimated issue', security: null, status: { name: 'Doing' }, customfield_10: 7,
      },
    }, {
      key: 'EST-2', jiraHistoryUnavailable: true, fields: {
        summary: 'Updated after sprint start', security: null, created: earlier, updated: changed,
        status: { id: '18', name: 'Released', statusCategory: { key: 'done' } }, customfield_10: 7,
      },
    }], jiraDataLakeSprintHistory: {
      membership: ['EST-1', 'EST-2'].map(issueKey => ({ issueKey, sprintId: 21, action: 'added', at: earlier })),
      estimates: [
        { issueKey: 'EST-1', fieldId: 'customfield_10', start: earlier, end: changed, value: 0 },
        { issueKey: 'EST-1', fieldId: 'customfield_10', start: changed, end: null, value: 3.5 },
      ],
    } };
  const importBoard = data => page.evaluate(input => Meteor.callAsync('importBoard', input,
    { importFields: ['scrum', 'custom-fields'] }, 'jira'), data);
  const boardId = await importBoard(doc);
  let restored;
  try {
    const response = await request.get(`/api/boards/${boardId}/export/jira?fields=scrum,custom-fields&authToken=${encodeURIComponent(user.token)}`);
    expect(response.status()).toBe(200);
    const exported = await response.json();
    expect(exported).not.toHaveProperty('jiraDataLakeSprintHistory');
    expect(exported.wekanSprintSnapshots).toMatchObject([{ id: '21',
      startSnapshot: { partial: true, totalEstimate: 0, missingEstimates: 1,
        cards: [{ estimate: 0 }, { estimate: null, done: false }] },
      closeSnapshot: { partial: true, totalEstimate: 10.5, cards: [{ estimate: 3.5 }, { estimate: 7, done: true }] },
    }]);
    restored = await importBoard(exported);
    expect(db.findOne('scrumSprints', { boardId: restored, name: sprint.name })).toMatchObject({
      startSnapshot: { partial: true, totalEstimate: 0, rowCount: 2 },
      closeSnapshot: { partial: true, totalEstimate: 10.5, rowCount: 2 },
    });
  } finally {
    db.cleanup({ boardIds: [boardId, restored].filter(Boolean) });
  }
});
