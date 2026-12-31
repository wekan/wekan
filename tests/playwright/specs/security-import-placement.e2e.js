'use strict';
// ImportPlacementBleed: an import into board A placed beside a list, swimlane
// or card of board B - a board the importer cannot see - created cards on A
// pointing at B's list and swimlane. The reporter's run, by both routes that
// reach the scoped importer: POST /api/import/zip and the importScoped method.
const { test, expect } = require('../fixtures');
const db = require('../helpers/db');

const DOC = { _format: 'wekan-board-1.0.0', cards: [{ _id: 'c1', title: 'planted', listId: 'nolist', swimlaneId: 'nosw' }] };

test('an import is refused beside another board\'s list, swimlane or card, and accepted beside its own', async ({ loggedInPage: page, user, board, user2 }) => {
  const other = db.seedBoard({ ownerId: user2.id, cardTitlesPerList: [['Private card']] });
  try {
    const foreignCard = db.findOne('cards', { boardId: other.boardId });
    const JSZip = require('jszip');
    const zip = new JSZip(); zip.file('wekan.json', JSON.stringify(DOC));
    const base64 = (await zip.generateAsync({ type: 'nodebuffer' })).toString('base64');
    const viaZip = query => page.evaluate(async ({ base64, boardId, token, query }) => {
      const body = Uint8Array.from(atob(base64), value => value.charCodeAt(0));
      const response = await fetch(`/api/import/zip?boardId=${encodeURIComponent(boardId)}&authToken=${encodeURIComponent(token)}${query}`, {
        method: 'POST', headers: { 'Content-Type': 'application/zip' }, body,
      });
      return { status: response.status, body: await response.json() };
    }, { base64, boardId: board.boardId, token: user.token, query });
    const viaMethod = target => page.evaluate(async ({ target, doc }) => {
      try { return { ok: await Meteor.callAsync('importScoped', target, doc, null) }; }
      catch (error) { return { error: error.error, reason: error.reason }; }
    }, { target: { boardId: board.boardId, ...target }, doc: DOC });
    const planted = () => db.find('cards', { boardId: board.boardId, title: 'planted' });

    // The attack: board B's list and swimlane, then B's card.
    expect(await viaZip(`&listId=${other.listIds[0]}&swimlaneId=${other.swimlaneId}`))
      .toEqual({ status: 400, body: { error: 'listId does not belong to this board.' } });
    expect(await viaZip(`&swimlaneId=${other.swimlaneId}`))
      .toEqual({ status: 400, body: { error: 'swimlaneId does not belong to this board.' } });
    expect(await viaZip(`&cardId=${foreignCard._id}`))
      .toEqual({ status: 400, body: { error: 'cardId does not belong to this board.' } });
    // negative: the cardId answer is the same for a card that exists elsewhere
    // and for one that exists nowhere - no existence check of B's cards.
    expect(await viaZip('&cardId=doesNotExistAnywhere1'))
      .toEqual({ status: 400, body: { error: 'cardId does not belong to this board.' } });
    expect(await viaMethod({ listId: other.listIds[0], swimlaneId: other.swimlaneId }))
      .toEqual({ error: 'error-import-placement', reason: 'listId does not belong to this board.' });
    expect(await viaMethod({ cardId: foreignCard._id }))
      .toEqual({ error: 'error-import-placement', reason: 'cardId does not belong to this board.' });
    expect(planted()).toHaveLength(0);
    expect(db.find('cards', { listId: { $in: other.listIds }, title: 'planted' })).toHaveLength(0);
    // The refusal is in Admin Panel → Problems, under its Hall of Fame name.
    await expect.poll(() => db.findOne('eventlog', { bleed: 'ImportPlacementBleed', source: 'import:zip' })?.count).toBeGreaterThan(0);
    await expect.poll(() => db.findOne('eventlog', { bleed: 'ImportPlacementBleed', source: 'method:importScoped' })?.count).toBeGreaterThan(0);

    // Beside the board's own list and swimlane, the same import lands there.
    const own = await viaZip(`&listId=${board.listIds[1]}&swimlaneId=${board.swimlaneId}`);
    expect(own.status).toBe(200);
    expect(own.body.counts.cards).toBe(1);
    expect(planted().map(c => [c.listId, c.swimlaneId])).toEqual([[board.listIds[1], board.swimlaneId]]);
    const ownCard = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
    expect((await viaMethod({ cardId: ownCard._id })).ok.cards).toBe(1);
    expect(planted().every(c => c.boardId === board.boardId && board.listIds.includes(c.listId))).toBe(true);
  } finally {
    db.cleanup({ boardIds: [other.boardId] });
  }
});

test('scoped import remaps selected card links only to cards in the same file', async ({ loggedInPage: page, board }) => {
  const existing = db.findOne('cards', { boardId: board.boardId });
  const document = { _format: 'wekan-board-1.0.0', cards: [
    { _id: 'root', title: 'Imported root', recurrenceInterval: 'weekly', lastRecurrenceAt: '2021-01-01T00:00:00.000Z',
      flow: { blocked: true, blockedReason: '  Needs approval  ', blockedBy: 'source-user' }, cardDependencies: [
      { cardId: 'child', type: 'blocks' }, { cardId: existing._id, type: 'related-to' },
    ] },
    { _id: 'child', title: 'Imported child', parentId: 'root' },
    { _id: 'cycle-a', title: 'Cycle A', parentId: 'cycle-b' },
    { _id: 'cycle-b', title: 'Cycle B', parentId: 'cycle-a' },
  ] };
  const importFile = fields => page.evaluate(({ target, document, fields }) =>
    Meteor.callAsync('importScoped', target, document, fields), {
    target: { boardId: board.boardId, cardId: existing._id }, document, fields,
  });
  expect(await importFile(['subtasks', 'dependencies', 'dates'])).toMatchObject({ cards: 4 });
  const card = title => db.findOne('cards', { boardId: board.boardId, title });
  const root = card('Imported root');
  const child = card('Imported child');
  expect(child.parentId).toBe(root._id);
  expect(root.recurrenceInterval).toBe('weekly');
  expect(root.flow).toEqual({ blocked: true, blockedReason: 'Needs approval' });
  expect(Date.now() - new Date(root.lastRecurrenceAt).getTime()).toBeLessThan(60000);
  expect(root.cardDependencies).toEqual([expect.objectContaining({ cardId: child._id, type: 'blocks' })]);
  expect(card('Cycle A').parentId).toBeFalsy();
  expect(card('Cycle B').parentId).toBeFalsy();
  expect(await importFile(['description'])).toMatchObject({ cards: 4 });
  const [withoutLinks] = db.find('cards', { boardId: board.boardId, title: 'Imported root', _id: { $ne: root._id } });
  expect(withoutLinks.cardDependencies || []).toEqual([]);
  expect(withoutLinks.recurrenceInterval).toBe('none');
  const [withoutParent] = db.find('cards', { boardId: board.boardId, title: 'Imported child', _id: { $ne: child._id } });
  expect(withoutParent.parentId).toBeFalsy();
});

test('scoped Jira dropdown import keeps existing options and adds missing board-local options', async ({ loggedInPage: page, board, user2 }) => {
  const other = db.seedBoard({ ownerId: user2.id, cardTitlesPerList: [['Other card']] });
  const targets = db.uid('jira-targets');
  const shared = db.uid('jira-shared-channel');
  const original = { _id: 'desktop-id', name: 'Desktop' };
  const sharedOption = { _id: 'stable-id', name: 'Stable' };
  db.insertOne('customFields', { _id: targets, name: 'Targets', boardIds: [board.boardId],
    type: 'dropdownMultiSelect', settings: { dropdownItems: [original] } });
  db.insertOne('customFields', { _id: shared, name: 'Channel', boardIds: [board.boardId, other.boardId],
    type: 'dropdown', settings: { dropdownItems: [sharedOption] } });
  try {
    const target = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
    const scope = { boardId: board.boardId, cardId: target._id };
    const source = {
      names: { customfield_51: 'Targets', customfield_52: 'Channel' },
      schema: {
        customfield_51: { type: 'array', items: 'option', custom: 'com.atlassian.jira.plugin.system.customfieldtypes:multiselect' },
        customfield_52: { type: 'option', custom: 'com.atlassian.jira.plugin.system.customfieldtypes:select' },
      },
    };
    let mobileId;
    for (const key of ['J-7', 'J-8']) {
      const document = { ...source, issues: [{ key, fields: { summary: 'Test choices',
        customfield_51: [{ value: 'Desktop' }, { value: 'Mobile' }], customfield_52: { value: 'Beta' },
      } }] };
      await page.evaluate(({ scope, document }) => Meteor.callAsync('importScoped', scope, document, null),
        { scope, document });
      const { dropdownItems } = db.findOne('customFields', { _id: targets }).settings;
      expect(dropdownItems).toEqual([original, { _id: expect.any(String), name: 'Mobile' }]);
      mobileId ??= dropdownItems[1]._id;
      expect(dropdownItems[1]._id).toBe(mobileId);
      const card = db.findOne('cards', { boardId: board.boardId, title: `[${key}] Test choices` });
      expect(card.customFields).toContainEqual({ _id: targets, value: ['desktop-id', mobileId] });
      expect(card.customFields.some(field => field._id === shared)).toBe(false);
      expect(db.findOne('customFields', { _id: shared }).settings.dropdownItems).toEqual([sharedOption]);
    }
  } finally {
    db.deleteMany('customFields', { _id: { $in: [targets, shared] } });
    db.cleanup({ boardIds: [other.boardId] });
  }
});

test('scoped Jira and OpenProject JSON import places cards and their relations beside the target', async ({ loggedInPage: page, board, user2 }) => {
  const target = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  const scope = { boardId: board.boardId, cardId: target._id };
  const label = db.uid('review');
  const points = db.uid('points');
  const choice = db.uid('choice');
  const boardScrum = { enabled: true, estimateUnit: 'hours' };
  db.updateOne('boards', { _id: board.boardId }, { $set: { scrum: boardScrum } });
  db.updateOne('boards', { _id: board.boardId }, { $push: { labels: { _id: label, name: 'Review', color: 'blue' } } });
  db.insertOne('customFields', { _id: points, name: 'Points', boardIds: [board.boardId], type: 'number' });
  db.insertOne('customFields', { _id: choice, name: 'Classification', boardIds: [board.boardId], type: 'dropdown',
    settings: { dropdownItems: [{ _id: 'local-choice', name: 'Public' }] } });
  try {
    const sources = [
      { isLast: false, nextPageToken: 'private-page-cursor', startAt: 2, total: 5,
        names: { customfield_11: 'Points', customfield_12: 'Risk score' }, issues: [
        { key: 'J-1', remotelinks: [{ object: { title: 'Reference', url: 'https://example.invalid/reference' } }],
          fields: { summary: 'Jira parent', created: '2028-02-28T12:00:00Z', updated: '2028-03-01T14:00:00Z',
            description: 'Screenshot: !jira-note.png!',
            timespent: 7200, timeoriginalestimate: 10800, timeestimate: 0, worklog: { worklogs: [
          { timeSpentSeconds: 3600, started: '2028-02-29T12:00:00Z', comment: 'Jira work' },
        ] }, labels: ['Review', 'Unmatched'], customfield_11: 7, customfield_12: 4, comment: { comments: [
          { body: 'Imported comment', author: { displayName: 'Jira Writer' }, created: '2028-02-28T13:00:00Z' },
        ] },
          attachment: [{ filename: 'jira-note.png', content: 'https://example.invalid/jira-note.png' }],
          reporter: { accountId: 'jira-requester' },
          assignee: { accountId: 'jira-assignee' },
          issuetype: { name: 'Bug' },
          subtasks: [{ key: 'J-3', fields: { summary: 'Checklist step' } }],
          issuelinks: [{ type: { name: 'Blocks' }, outwardIssue: { key: 'J-2' } },
            { type: { name: 'Blocks' }, outwardIssue: { key: 'J-999' } }] } },
        { key: 'J-2', fields: { summary: 'Jira child', parent: { key: 'J-1' } } },
      ] },
      { _embedded: { elements: [
        { id: 1, subject: 'OpenProject parent', scheduleManually: false, spentTime: 'PT2H', storyPoints: 5,
          updatedAt: '2028-03-03T14:00:00Z',
          _links: { customField1: { title: 'Public' }, version: { href: '/api/v3/versions/31', title: 'OP Release' },
            parent: { href: '/api/v3/work_packages/999' } },
          _embedded: { schema: { customField1: { name: 'Classification', type: 'CustomOption' } },
            activities: [{ details: [{ raw: 'Imported change' }] }],
            attachments: [{ fileName: 'OpenProject note.txt', _links: { downloadLocation: { href: '/api/v3/attachments/1/content' } } }],
            timeEntries: [{ hours: 'PT2H', spentOn: '2028-03-02', comment: { raw: 'OpenProject work' } }] } },
        { id: 2, subject: 'OpenProject child', _links: { parent: { href: '/api/v3/work_packages/1' } } },
      ] } },
    ];
    const upload = document => page.evaluate(({ scope, document }) => Meteor.callAsync('importScoped', scope, document, null),
      { scope, document });
    const { openBoard } = require('../helpers/auth');
    await openBoard(page, board.boardId, board.slug);
    await page.evaluate(card => {
      Popup.open('importCard', { dataContext: card })({
        currentTarget: document.body, target: document.body, preventDefault() {}, stopPropagation() {},
      });
    }, target);
    await expect(page.locator('.js-scoped-import-people-mode')).toBeVisible();
    await expect(page.locator('.js-import-file-label')).toContainText('JSON (WeKan, GitHub / Gitea / Forgejo, GitLab, Jira, OpenProject, Nextcloud Deck, Kanboard, Taiga, Asana, Zenkit, Taskwarrior), XML (Jira issue navigator and RSS), RSS (Jira issue and comment feeds)');
    await expect(page.locator('.js-import-file-label')).toContainText('HTML (Jira issue navigator)');
    await expect(page.locator('.js-import-file-label')).toContainText('Word (Jira Word HTML)');
    await expect(page.locator('.pop-over input.js-import-file')).toHaveAttribute('accept', '.json,application/json,.xml,application/xml,.rss,application/rss+xml,.html,text/html,.htm,text/html,.doc,application/msword,.zip,application/zip,.md,text/markdown,.org,text/x-org,.txt,text/plain,.opml,text/x-opml,.leo,application/xml,.csv,text/csv,.tsv,text/tab-separated-values,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    await page.locator('.pop-over input.js-import-file').setInputFiles({
      name: 'jira.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(sources[0])),
    });
    await expect.poll(() => db.findOne('cards', { boardId: board.boardId, title: '[J-2] Jira child' })?.parentId)
      .toBeTruthy();
    await expect(page.locator('.pop-over input.js-import-file')).toHaveValue('');
    await page.locator('.pop-over input.js-import-file').setInputFiles({
      name: 'board.md', mimeType: 'text/markdown', buffer: Buffer.from('## Imported\n- [ ] Markdown child\n  - [x] Checked item'),
    });
    await expect.poll(() => db.findOne('cards', { boardId: board.boardId, title: 'Markdown child' })).toMatchObject({ listId: target.listId, swimlaneId: target.swimlaneId });
    for (const [file, mimeType, text, title] of [
      ['obsidian.md', 'text/markdown', '---\nkanban-plugin: board\n---\n## Doing\n- [ ] Obsidian card 🛫 2028-03-02', 'Obsidian card'],
      ['asana.json', 'application/json', JSON.stringify({ data: [{ gid: '1', name: 'Asana card' }] }), 'Asana card'],
      ['zenkit.json', 'application/json', JSON.stringify({ stages: [{ name: 'Doing' }], items: [{ id: '1', title: 'Zenkit card', stage_name: 'Doing' }] }), 'Zenkit card'],
      ['board.csv', 'text/csv', 'Title;Description\nCSV card;Semicolon separated', 'CSV card'],
      ['board.tsv', 'text/tab-separated-values', 'Title\tDescription\nTSV card\tComma, stays', 'TSV card'],
      ['taskwarrior.json', 'application/json', JSON.stringify([{ uuid: '12345678-1234-1234-1234-123456789012',
        status: 'pending', description: 'Taskwarrior card' }]), 'Taskwarrior card'],
      ['gitlab.json', 'application/json', JSON.stringify([{ iid: 42, title: 'GitLab issue', state: 'opened' }]), 'GitLab issue'],
      ['forgejo.json', 'application/json', JSON.stringify([{ number: 42, title: 'Forgejo issue', state: 'open' }]), 'Forgejo issue'],
      ['taiga.json', 'application/json', JSON.stringify({ user_stories: [{ ref: 1, subject: 'Taiga story', is_blocked: true, blocked_note: 'Waiting for review' }] }), 'Taiga story'],
      ['board.org', 'text/x-org', '* Imported\n** TODO Org card', 'Org card'],
      ['todo.txt', 'text/plain', 'todo.txt card +Imported', 'todo.txt card'],
      ['board.opml', 'text/x-opml', '<opml><body><outline text="Imported"><outline text="OPML card"/></outline></body></opml>', 'OPML card'],
      ['board.leo', 'application/xml', '<leo_file><vnodes><v t="list"><vh>Imported</vh><v t="card"><vh>Leo card</vh></v></v></vnodes><tnodes/></leo_file>', 'Leo card'],
    ]) {
      const picker = page.locator('.pop-over input.js-import-file');
      await expect(picker).toHaveValue('');
      await picker.setInputFiles({ name: file, mimeType, buffer: Buffer.from(text) });
      await expect.poll(() => db.findOne('cards', { boardId: board.boardId, title }))
        .toMatchObject({ listId: target.listId, swimlaneId: target.swimlaneId });
    }
    expect(db.findOne('cards', { boardId: board.boardId, title: 'Taiga story' }).flow)
      .toEqual({ blocked: true, blockedReason: 'Waiting for review' });
    const ExcelJS = require('../../../node_modules/@wekanteam/exceljs');
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Cards');
    sheet.addRows([['Title', 'Parent card'], ['Excel parent'], ['Excel child', 'Excel parent']]);
    await page.locator('.pop-over input.js-import-file').setInputFiles({
      name: 'cards.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: Buffer.from(await workbook.xlsx.writeBuffer()),
    });
    await expect.poll(() => {
      const parent = db.findOne('cards', { boardId: board.boardId, title: 'Excel parent' });
      const child = db.findOne('cards', { boardId: board.boardId, title: 'Excel child' });
      return Boolean(parent && child?.parentId === parent._id && child.listId === target.listId);
    }).toBe(true);
    expect(new Date(db.findOne('cards', { boardId: board.boardId, title: 'Obsidian card' }).startAt).toISOString())
      .toBe('2028-03-02T00:00:00.000Z');
    expect(await upload(sources[1])).toMatchObject({
      cards: 2, comments: 1, attachments: 0, attachmentsSkipped: 1, scrumReleases: 1,
    });
    const recovery = source => db.findOne('recoveryEvents', {
      boardIds: scope.boardId, type: 'import-completed-with-warnings', source: `import:${source}`,
    });
    await expect.poll(() => recovery('jira')?.detail).toContain('more result pages exist');
    expect(recovery('jira').detail).toContain('2 issue(s) are on earlier result pages');
    expect(recovery('jira').detail).toContain('1 issue(s) are on later result pages');
    expect(recovery('jira').detail).not.toContain('private-page-cursor');
    expect(recovery('jira').detail).toContain('/tasks/0/dependencies linked item is not part of this import');
    expect(recovery('jira').detail).toContain('/tasks/0/assignees Assignees require a mapping');
    expect(recovery('jira').detail).not.toContain('jira-assignee');
    expect(recovery('openproject').detail).toContain('/attachments 1 file(s) could not be imported.');
    expect(recovery('openproject').detail).toContain('/tasks/0/parent_ref parent is not part of this import');
    const error = await page.evaluate(async target => {
      try { await Meteor.callAsync('importScoped', target, { issues: [{ fields: {} }] }, null); return null; }
      catch (error) { return error.error; }
    }, scope);
    expect(error).toBe('invalid-import-format');
    const card = title => db.findOne('cards', { boardId: board.boardId, title });
    const pairs = [['[J-1] Jira parent', '[J-2] Jira child'], ['OpenProject parent', 'OpenProject child']];
    for (const [parentTitle, childTitle] of pairs) {
      const parent = card(parentTitle);
      expect(parent).toMatchObject({ listId: target.listId, swimlaneId: target.swimlaneId });
      expect(card(childTitle)).toMatchObject({ parentId: parent._id, listId: target.listId, swimlaneId: target.swimlaneId });
    }
    const jira = card(pairs[0][0]);
    expect(jira.createdAt).toBe('2028-02-28T12:00:00.000Z');
    expect(jira.modifiedAt).toBe('2028-03-01T14:00:00.000Z');
    expect(jira.requestedBy).toBe('jira-requester');
    const jiraComment = db.findOne('card_comments', { cardId: jira._id });
    expect(jiraComment).toMatchObject({
      text: 'Jira Writer: Imported comment', createdAt: '2028-02-28T13:00:00.000Z', userId: jira.userId,
    });
    expect(db.findOne('activities', { commentId: jiraComment._id })).toMatchObject({
      activityType: 'addComment', boardId: scope.boardId, cardId: jira._id, createdAt: jiraComment.createdAt,
    });
    const time = id => db.find('timeEntries', { boardId: board.boardId, cardId: id });
    expect(jira.spentTime).toBe(2);
    expect(jira.scrum).toEqual({ issueType: 'Bug' });
    expect(jira.description).toContain('[Reference](https://example.invalid/reference)');
    expect(jira.description).toContain('![jira-note.png](jira-note.png)');
    for (const [name, value] of [['Jira original estimate (hours)', 3], ['Jira remaining estimate (hours)', 0]]) {
      const field = db.findOne('customFields', { boardIds: board.boardId, name });
      expect(field.type).toBe('number');
      expect(jira.customFields).toContainEqual({ _id: field._id, value });
    }
    expect(time(jira._id)).toEqual(expect.arrayContaining([
      expect.objectContaining({ hours: 1, date: '2028-02-29', note: 'Jira work' }),
      expect.objectContaining({ hours: 1, source: 'legacy' }),
    ]));
    expect(time(card(pairs[1][0])._id)).toEqual([expect.objectContaining({
      hours: 2, date: '2028-03-02', note: 'OpenProject work',
    })]);
    const unmatched = db.findOne('boards', { _id: board.boardId }).labels.find(item => item.name === 'Unmatched');
    expect(jira.labelIds).toEqual(expect.arrayContaining([label, unmatched._id]));
    expect(jira.labelIds).toHaveLength(2);
    expect(jira.customFields).toContainEqual({ _id: points, value: 7 });
    const risk = db.findOne('customFields', { boardIds: board.boardId, name: 'Risk score' });
    expect(risk.type).toBe('number');
    expect(jira.customFields).toContainEqual({ _id: risk._id, value: 4 });
    expect(card(pairs[1][0]).customFields).toContainEqual({ _id: choice, value: 'local-choice' });
    const opRelease = db.findOne('scrumReleases', { boardId: scope.boardId, name: 'OP Release' });
    expect(card(pairs[1][0]).scrum.releaseId).toBe(opRelease._id);
    expect(card(pairs[1][0]).modifiedAt).toBe('2028-03-03T14:00:00.000Z');
    const mode = db.findOne('customFields', { boardIds: board.boardId, name: 'OpenProject manual scheduling' });
    expect(mode.type).toBe('checkbox');
    expect(card(pairs[1][0]).customFields).toContainEqual({ _id: mode._id, value: false });
    expect(jira.cardDependencies).toContainEqual(expect.objectContaining({ cardId: card(pairs[0][1])._id, type: 'blocks' }));
    const jiraItem = db.findOne('checklistItems', { cardId: jira._id });
    expect(jiraItem.title).toContain('Checklist step');
    expect(jiraItem.boardId).toBe(scope.boardId);
    expect(db.findOne('card_comments', { cardId: card(pairs[1][0])._id }).text).toContain('Imported change');
    // Both earlier and later missing pages now count as warnings as well.
    expect(await upload(sources[0])).toMatchObject({ cards: 2, attachments: 0, attachmentsSkipped: 1, warnings: 6 });
    const planning = { names: { customfield_20: 'Sprint' },
      issues: [{ key: 'J-4', fields: { summary: 'Planning import', issuetype: { name: 'Story' }, updated: '2028-03-02T14:00:00Z',
        comment: { comments: [{ body: 'Planning note', author: { displayName: 'Source author' } }] },
        customfield_20: [{ id: 42, name: 'Jira Sprint', state: 'future' }],
        fixVersions: [{ id: 43, name: 'Jira Release' }],
        status: { name: 'Jira In Progress', statusCategory: { key: 'indeterminate' } } } }] };
    const listScope = { boardId: scope.boardId, listId: target.listId };
    const importPlanning = fields => page.evaluate(({ listScope, planning, fields }) =>
      Meteor.callAsync('importScoped', listScope, planning, fields), { listScope, planning, fields });
    expect(await importPlanning(['scrum', 'dates'])).toMatchObject({ lists: 1, cards: 1, scrumSprints: 1, scrumReleases: 1 });
    const planned = card('[J-4] Planning import');
    const sprint = db.findOne('scrumSprints', { boardId: scope.boardId, name: 'Jira Sprint' });
    const release = db.findOne('scrumReleases', { boardId: scope.boardId, name: 'Jira Release' });
    expect(planned.scrum).toMatchObject({ issueType: 'Story', sprintId: sprint._id, releaseId: release._id });
    expect(planned.modifiedAt).toBe('2028-03-02T14:00:00.000Z');
    expect(db.findOne('lists', { _id: planned.listId }).scrum).toEqual({ category: 'doing' });
    expect(await importPlanning(['description', 'comments'])).toMatchObject({ lists: 1, cards: 1, comments: 1 });
    const withoutPlanning = db.find('cards', { boardId: scope.boardId, title: planned.title })
      .find(item => item._id !== planned._id);
    expect(withoutPlanning.scrum?.issueType).toBeUndefined();
    expect(db.findOne('card_comments', { cardId: withoutPlanning._id }).text).toBe('Planning note');
    expect(withoutPlanning.modifiedAt).not.toBe(planned.modifiedAt);
    expect(db.findOne('lists', { _id: withoutPlanning.listId }).scrum?.category).toBeUndefined();
    expect(await importPlanning(['scrum'])).toMatchObject({ scrumSprints: 1, scrumReleases: 1 });
    expect(db.find('scrumSprints', { boardId: scope.boardId, name: sprint.name })).toHaveLength(1);
    expect(db.find('scrumReleases', { boardId: scope.boardId, name: release.name })).toHaveLength(1);
    expect(db.findOne('boards', { _id: scope.boardId }).scrum).toEqual(boardScrum);
    expect(db.find('customFields', { boardIds: board.boardId, name: 'Risk score' })).toHaveLength(1);
    expect(db.findOne('boards', { _id: board.boardId }).labels.filter(item => item.name === 'Unmatched')).toHaveLength(1);
    expect(await upload({
      cards: [{ _id: 'source-card', title: 'Threaded source' }],
      comments: [
        { _id: 'parent', cardId: 'source-card', text: 'Parent' },
        { _id: 'reply', cardId: 'source-card', text: 'Reply', parentId: 'parent' },
      ],
      checklists: [{ _id: 'checklist', cardId: 'source-card', title: 'Checklist' }],
      checklistItems: [{ cardId: 'source-card', checklistId: 'checklist', title: 'Due item', dueAt: '2028-03-04T12:00:00Z' }],
    })).toMatchObject({ cards: 1, comments: 2, checklists: 1 });
    const threadCard = card('Threaded source');
    const thread = db.find('card_comments', { cardId: threadCard._id });
    expect(thread.find(comment => comment.text === 'Reply').parentId).toBe(thread.find(comment => comment.text === 'Parent')._id);
    expect(db.findOne('checklistItems', { cardId: threadCard._id }).dueAt).toBe('2028-03-04T12:00:00.000Z');
    const mapped = { issues: [{ key: 'J-5', fields: {
      summary: 'Mapped people', assignee: { accountId: 'source-assignee' },
      watches: { watchers: [{ accountId: 'source-watcher' }] },
      comment: { comments: [{ body: 'Mapped note', author: { accountId: 'source-author', displayName: 'Source author' } }] },
      worklog: { worklogs: [{ timeSpentSeconds: 1800, started: '2028-03-05T10:00:00Z',
        author: { accountId: 'source-logger', displayName: 'Source logger' }, comment: 'Mapped time' }] },
    } }] };
    expect(await page.evaluate(({ scope, mapped }) => Meteor.callAsync('importScoped', scope, mapped, null, null, true),
      { scope, mapped })).toMatchObject({ cards: 1, comments: 1 });
    const mappedCard = card('[J-5] Mapped people');
    expect(mappedCard.members).toEqual([jira.userId]);
    expect(mappedCard.watchers).toEqual([jira.userId]);
    expect(time(mappedCard._id)).toContainEqual(expect.objectContaining({ hours: 0.5, userId: jira.userId, note: 'Mapped time' }));
    expect(db.findOne('card_comments', { cardId: mappedCard._id })).toMatchObject({ text: 'Mapped note', userId: jira.userId });
    const preview = await page.evaluate(({ scope, mapped }) =>
      Meteor.callAsync('importScoped', scope, mapped, null, null, { preview: true }), { scope, mapped });
    expect(preview.map(item => item.key)).toEqual(['source-assignee', 'source-watcher', 'source-logger']);
    const withoutDates = await page.evaluate(({ scope, mapped }) =>
      Meteor.callAsync('importScoped', scope, mapped, ['people'], null, { preview: true }), { scope, mapped });
    expect(withoutDates.map(item => item.key)).toEqual(['source-assignee', 'source-watcher']);
    db.updateOne('boards', { _id: scope.boardId }, { $push: { members: {
      userId: user2.id, isActive: true, isAdmin: false,
    } } });
    const assignment = { ...mapped, issues: [{ ...mapped.issues[0], key: 'J-6' }] };
    expect(await page.evaluate(({ scope, assignment, userId }) =>
      Meteor.callAsync('importScoped', scope, assignment, null, null, { mapping: [
        { source: 'source-assignee', userId }, { source: 'source-logger', userId },
        { source: 'source-watcher', userId: 'out-of-board' },
      ] }), { scope, assignment, userId: user2.id })).toMatchObject({ cards: 1, warnings: 1 });
    const assignedCard = card('[J-6] Mapped people');
    expect(assignedCard.members).toEqual([user2.id]);
    expect(assignedCard.watchers).toEqual([]);
    expect(time(assignedCard._id)).toContainEqual(expect.objectContaining({ hours: 0.5, userId: user2.id, note: 'Mapped time' }));
    const opTime = { _embedded: { elements: [{ id: 6, subject: 'OpenProject mapped time',
      _links: { assignee: { title: 'OP logger', href: '/api/v3/users/11' },
        responsible: { title: 'OP responsible', href: '/api/v3/users/12' } },
      _embedded: {
      timeEntries: [{ hours: 'PT1H', spentOn: '2028-03-05', _links: { user: { title: 'OP logger' } } }],
    } }] } };
    expect(await page.evaluate(({ scope, opTime, userId }) => Meteor.callAsync('importScoped', scope, opTime,
      ['people', 'dates'], null, { mapping: [{ source: 'OP logger', userId }, { source: 'OP responsible', userId: Meteor.userId() }] }),
    { scope, opTime, userId: user2.id })).toMatchObject({ cards: 1 });
    const opCard = card('OpenProject mapped time');
    expect(opCard.assignees).toEqual([user2.id]);
    expect(opCard.members).toEqual(expect.arrayContaining([user2.id, jira.userId]));
    expect(time(opCard._id)).toContainEqual(expect.objectContaining({ hours: 1, userId: user2.id }));
    const deck = { title: 'Deck board', stacks: [{ title: 'Deck stack', cards: [{
      title: 'Scoped Deck card', description: 'Deck notes', duedate: '2028-03-05T12:00:00Z',
      done: '2028-03-06T12:00:00Z', labels: [{ title: 'Deck label', color: '0082c9' }],
      comments: [{ message: 'Deck comment', actorId: 'deck-author' }],
    }, { title: 'Scoped archived Deck card', archived: true }] }] };
    expect(await upload(deck)).toMatchObject({ cards: 2, comments: 1 });
    const deckCard = card('Scoped Deck card');
    expect(deckCard).toMatchObject({ listId: target.listId, dueComplete: true, endAt: '2028-03-06T12:00:00.000Z' });
    expect(card('Scoped archived Deck card').archived).toBe(true);
    expect(db.findOne('boards', { _id: scope.boardId }).labels)
      .toContainEqual(expect.objectContaining({ _id: deckCard.labelIds[0], name: 'Deck label', color: '#0082c9' }));
    const kanboard = { columns: [{ id: 1, title: 'Work', task_limit: 4 }, { id: 2, title: 'Empty Kanboard list', task_limit: 2 }],
      swimlanes: [{ id: 1, name: 'Kanboard lane' }],
      tasks: [{ id: 1, title: 'Scoped Kanboard task', column_id: 1, swimlane_id: 1,
        time_spent: 2, date_completed: '2028-03-06T12:00:00Z',
        subtasks: [{ title: 'Step', status: 2 }] }] };
    expect(await upload(kanboard)).toMatchObject({ cards: 1, checklists: 1 });
    const kanboardCard = card('Scoped Kanboard task');
    expect(kanboardCard).toMatchObject({ listId: target.listId, spentTime: 2, endAt: '2028-03-06T12:00:00.000Z' });
    expect(db.findOne('checklistItems', { cardId: kanboardCard._id })).toMatchObject({ title: 'Step', isFinished: true });
    expect(await page.evaluate(({ listScope, kanboard }) => Meteor.callAsync('importScoped', listScope, kanboard, null),
      { listScope, kanboard })).toMatchObject({ lists: 2, cards: 1 });
    const lists = db.find('lists', { boardId: scope.boardId, title: { $in: ['Work', 'Empty Kanboard list'] } });
    expect(lists).toEqual(expect.arrayContaining([
      expect.objectContaining({ title: 'Work', wipLimit: { value: 4, enabled: true, soft: false } }),
      expect.objectContaining({ title: 'Empty Kanboard list', wipLimit: { value: 2, enabled: true, soft: false } }),
    ]));
    const emptyKanboardLane = { tasks: [], swimlanes: [{ name: 'Imported empty Kanboard lane' }] };
    const swimlaneScope = { boardId: scope.boardId, swimlaneId: target.swimlaneId };
    expect(await page.evaluate(({ swimlaneScope, emptyKanboardLane }) =>
      Meteor.callAsync('importScoped', swimlaneScope, emptyKanboardLane, null),
    { swimlaneScope, emptyKanboardLane })).toMatchObject({ swimlanes: 1, cards: 0 });
    expect(db.findOne('swimlanes', { boardId: scope.boardId, title: 'Imported empty Kanboard lane' })).toBeTruthy();
    expect(db.findOne('card_comments', { cardId: assignedCard._id })).toMatchObject({
      text: 'Source author: Mapped note', userId: jira.userId,
    });
    const reviewed = { ...mapped, issues: [{ ...mapped.issues[0], key: 'J-7' }] };
    await page.locator('.js-scoped-import-people-mode').selectOption('review');
    const reviewUpload = {
      name: 'review.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(reviewed)),
    };
    const fileInput = page.locator('.pop-over input.js-import-file');
    await fileInput.setInputFiles(reviewUpload);
    const form = page.locator('.js-scoped-import-people');
    await expect(form).toBeVisible();
    expect(card('[J-7] Mapped people')).toBeFalsy();
    await expect(page.locator('.pop-over .export-scope-select')).toHaveCount(0);
    await form.locator('.js-cancel-scoped-import-people').click();
    await expect(form).toHaveCount(0);
    expect(card('[J-7] Mapped people')).toBeFalsy();
    await fileInput.setInputFiles(reviewUpload);
    await expect(form).toBeVisible();
    await form.locator('select[data-source="source-assignee"]').selectOption(jira.userId);
    await form.locator('button[type="submit"]').click();
    await expect.poll(() => card('[J-7] Mapped people')?.members).toEqual([jira.userId]);
  } finally {
    db.deleteMany('timeEntries', { boardId: board.boardId });
    db.deleteMany('customFields', { boardIds: board.boardId });
    db.deleteMany('scrumSprints', { boardId: board.boardId });
    db.deleteMany('scrumReleases', { boardId: board.boardId });
    db.deleteMany('recoveryEvents', { boardIds: board.boardId, type: 'import-completed-with-warnings' });
  }
});

test('scoped Jira XML import creates a card with converted rich text', async ({ loggedInPage: page, board }) => {
  const { openBoard } = require('../helpers/auth');
  const target = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  await openBoard(page, board.boardId, board.slug);
  await page.evaluate(card => {
    Popup.open('importCard', { dataContext: card })({
      currentTarget: document.body, target: document.body, preventDefault() {}, stopPropagation() {},
    });
  }, target);
  const xml = '<rss><channel><issue start="0" end="1" total="1"/><item><key>XML-1</key><summary>XML card</summary><description>&lt;p&gt;&lt;strong&gt;Text&lt;/strong&gt;&lt;/p&gt;</description></item></channel></rss>';
  await page.locator('.pop-over input.js-import-file').setInputFiles({
    name: 'jira.xml', mimeType: 'application/xml', buffer: Buffer.from(xml),
  });
  await expect.poll(() => db.findOne('cards', { boardId: board.boardId, title: '[XML-1] XML card' }))
    .toMatchObject({ description: '**Text**', listId: target.listId, swimlaneId: target.swimlaneId });
});

test('Jira HTML issue table imports into a card scope and a new board', async ({ loggedInPage: page, board }) => {
  const { openBoard, navigateInApp } = require('../helpers/auth');
  const { waitForImportedBoard } = require('../helpers/import');
  const fs = require('node:fs');
  const path = require('node:path');
  const html = fs.readFileSync(path.join(__dirname, '../../fixtures/import-formats/jira-issues.html'));
  const target = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  await openBoard(page, board.boardId, board.slug);
  await page.evaluate(card => {
    Popup.open('importCard', { dataContext: card })({
      currentTarget: document.body, target: document.body, preventDefault() {}, stopPropagation() {},
    });
  }, target);
  await page.locator('.pop-over input.js-import-file').setInputFiles({
    name: 'jira.html', mimeType: 'text/html', buffer: html,
  });
  await expect.poll(() => db.findOne('cards', { boardId: board.boardId, title: '[HTML-1] HTML & task' }))
    .toMatchObject({ listId: target.listId, swimlaneId: target.swimlaneId });
  let boardId;
  try {
    await navigateInApp(page, '/import/jira');
    await page.locator('.js-jira-file').check();
    await page.locator('.js-import-file').setInputFiles({ name: 'jira.html', mimeType: 'text/html', buffer: html });
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    expect(db.findOne('cards', { boardId, title: '[HTML-1] HTML & task' })).toBeTruthy();
  } finally { if (boardId) db.cleanup({ boardIds: [boardId] }); }
});

test('Jira Word HTML imports multiple issues and comments into a new board', async ({ loggedInPage: page }) => {
  const { navigateInApp } = require('../helpers/auth');
  const { waitForImportedBoard } = require('../helpers/import');
  const fs = require('node:fs');
  const path = require('node:path');
  const word = fs.readFileSync(path.join(__dirname, '../../fixtures/import-formats/jira-full-content.html'));
  let boardId;
  try {
    await navigateInApp(page, '/import/jira');
    await page.locator('.js-jira-file').check();
    await page.locator('.js-import-file').setInputFiles({ name: 'jira.doc', mimeType: 'application/msword', buffer: word });
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    const first = db.findOne('cards', { boardId, title: '[FULL-1] First issue' });
    expect(first.description).toBe('**Important** work');
    const estimate = db.findOne('customFields', { boardIds: boardId, name: 'Jira HTML Original Estimate' });
    expect(first.customFields).toContainEqual({ _id: estimate._id, value: '2 hours' });
    expect(db.findOne('card_comments', { cardId: first._id }).text).toContain('First comment');
    expect(db.findOne('cards', { boardId, title: '[FULL-2] Second issue' })).toBeTruthy();
  } finally { if (boardId) db.cleanup({ boardIds: [boardId] }); }
});

test('Jira CSV imports repeated comments and labels in scoped and board uploads', async ({ loggedInPage: page, board }) => {
  const { openBoard, navigateInApp } = require('../helpers/auth');
  const { waitForImportedBoard } = require('../helpers/import');
  const target = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  const csv = 'Summary,Issue key,Issue id,Status,Labels,Labels,Comment,Comment\r\n' +
    '"CSV, card",CSV-1,123,Doing,release-ready,second,"19/Dec/26 6:40 AM;bob;First; comment;;;","19/Dec/26 6:41 AM;alice;Second comment;;;"\r\n';
  await openBoard(page, board.boardId, board.slug);
  await page.evaluate(card => {
    Popup.open('importCard', { dataContext: card })({
      currentTarget: document.body, target: document.body, preventDefault() {}, stopPropagation() {},
    });
  }, target);
  await page.locator('.pop-over input.js-import-file').setInputFiles({
    name: 'jira.csv', mimeType: 'text/csv', buffer: Buffer.from(csv),
  });
  await expect.poll(() => db.findOne('cards', { boardId: board.boardId, title: '[CSV-1] CSV, card' }))
    .toMatchObject({ listId: target.listId, swimlaneId: target.swimlaneId });
  let boardId;
  try {
    await navigateInApp(page, '/import/jira');
    await page.locator('.js-jira-file').check();
    await page.locator('.js-import-file').setInputFiles({
      name: 'jira.csv', mimeType: 'text/csv', buffer: Buffer.from(csv),
    });
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    const card = db.findOne('cards', { boardId, title: '[CSV-1] CSV, card' });
    expect(card).toBeTruthy();
    expect(db.find('card_comments', { cardId: card._id }).map(comment => comment.text).sort())
      .toEqual(expect.arrayContaining(['bob: First; comment', 'alice: Second comment']));
    const labels = db.findOne('boards', { _id: boardId }).labels.filter(label => card.labelIds.includes(label._id));
    expect(labels.map(label => label.name).sort()).toEqual(['release-ready', 'second']);
  } finally { if (boardId) db.cleanup({ boardIds: [boardId] }); }
});

test('Jira RSS imports issues into a card scope and comment feeds into a new board', async ({ loggedInPage: page, board, user, user2 }) => {
  const { openBoard, navigateInApp } = require('../helpers/auth');
  const { waitForImportedBoard } = require('../helpers/import');
  const { parseJiraIssueXml } = await import('../../../models/lib/jiraXmlImport.js');
  const { unzipSync, strFromU8 } = require('../../../node_modules/fflate');
  const target = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  await openBoard(page, board.boardId, board.slug);
  await page.evaluate(card => {
    Popup.open('importCard', { dataContext: card })({
      currentTarget: document.body, target: document.body, preventDefault() {}, stopPropagation() {},
    });
  }, target);
  const issueFeed = '<rss><channel><issue start="0" end="1" total="1"/><item><title>[RSS-1] Feed card</title><description><![CDATA[<table><tr><td id="descriptionArea"><p><b>Feed</b> text</p></td></tr></table>]]></description></item></channel></rss>';
  await page.locator('.pop-over input.js-import-file').setInputFiles({
    name: 'issues.rss', mimeType: 'application/rss+xml', buffer: Buffer.from(issueFeed),
  });
  await expect.poll(() => db.findOne('cards', { boardId: board.boardId, title: '[RSS-1] Feed card' }))
    .toMatchObject({ description: '**Feed** text', listId: target.listId, swimlaneId: target.swimlaneId });
  const commentFeed = '<rss><channel><comment start="0" end="1" total="1"/><item><title>RE: [RSS-2] Comment card</title><author>Feed author</author><description><![CDATA[<p>A feed comment</p>]]></description></item></channel></rss>';
  let boardId;
  try {
    await navigateInApp(page, '/import/jira');
    await page.locator('.js-jira-file').check();
    await page.locator('.js-import-file').setInputFiles({
      name: 'comments.rss', mimeType: 'application/rss+xml', buffer: Buffer.from(commentFeed),
    });
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    const card = db.findOne('cards', { boardId, title: '[RSS-2] Comment card' });
    expect(card).toBeTruthy();
    expect(db.findOne('card_comments', { cardId: card._id }).text).toContain('A feed comment');
    for (const format of ['jirarss', 'jiracommentrss']) {
      const url = `/api/boards/${boardId}/export/${format}`;
      const response = await page.request.get(url, { params: { authToken: user.token, cardId: card._id } });
      expect(response.status()).toBe(200);
      expect(response.headers()['content-type']).toContain('application/rss+xml');
      const feed = await response.text();
      expect(feed).toContain(`/b/${boardId}/`);
      const exported = parseJiraIssueXml(feed);
      expect(exported.issues).toHaveLength(1);
      expect(exported.issues[0].fields.comment.comments[0].body).toContain('A feed comment');
      expect((await page.request.get(url, { params: { authToken: user2.token } })).status()).toBe(403);
      const bulk = await page.request.get(`/api/export-all-boards/${format}`, {
        params: { authToken: user.token, boardIds: boardId },
      });
      expect(bulk.status()).toBe(200);
      const entries = unzipSync(new Uint8Array(await bulk.body()));
      expect(Object.keys(entries)[0]).toMatch(/\.rss$/);
      expect(parseJiraIssueXml(strFromU8(Object.values(entries)[0])).issues).toHaveLength(1);
    }
  } finally { if (boardId) db.cleanup({ boardIds: [boardId] }); }
});

test('Jira XML uploaded on the import page creates a board', async ({ loggedInPage: page }) => {
  const { navigateInApp } = require('../helpers/auth');
  const { waitForImportedBoard } = require('../helpers/import');
  const fs = require('node:fs');
  const path = require('node:path');
  const xml = fs.readFileSync(path.join(__dirname, '../../fixtures/import-formats/jira-issues.xml'));
  let boardId;
  try {
    await navigateInApp(page, '/import/jira');
    await page.locator('.js-jira-file').check();
    await page.locator('.js-import-file').setInputFiles({ name: 'jira.xml', mimeType: 'application/xml', buffer: xml });
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    expect(db.find('cards', { boardId }).map(card => card.title).sort()).toEqual(['[DEMO-1] Parent', '[DEMO-2] Child']);
    expect(db.findOne('cards', { boardId, title: '[DEMO-1] Parent' }).description).toBe('**Important** work');
  } finally { if (boardId) db.cleanup({ boardIds: [boardId] }); }
});

test('Jira HTML and Word exports respect card scope and board access', async ({ boardPage: page, board, user, user2 }) => {
  const { parseJiraMarkup } = await import('../../../models/lib/jiraHtmlImport.js');
  const { unzipSync, strFromU8 } = require('../../../node_modules/fflate');
  const target = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  for (const [format, extension, mime] of [
    ['jirahtml', 'html', 'text/html'],
    ['jiraword', 'doc', 'application/msword'],
  ]) {
    const url = `/api/boards/${board.boardId}/export/${format}`;
    const response = await page.request.get(url, { params: { authToken: user.token, cardId: target._id } });
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain(mime);
    expect(response.headers()['content-disposition']).toBe('attachment');
    expect(response.headers()['x-content-type-options']).toBe('nosniff');
    const document = parseJiraMarkup(await response.text());
    expect(document.issues).toHaveLength(1);
    expect(document.issues[0].fields.summary).toBe('Alpha Card');
    expect((await page.request.get(url, { params: { authToken: user2.token } })).status()).toBe(403);
    const bulk = await page.request.get(`/api/export-all-boards/${format}`, {
      params: { authToken: user.token, boardIds: board.boardId },
    });
    expect(bulk.status()).toBe(200);
    const entries = unzipSync(new Uint8Array(await bulk.body()));
    expect(Object.keys(entries)[0]).toMatch(new RegExp(`\\.${extension}$`));
    expect(parseJiraMarkup(strFromU8(Object.values(entries)[0])).issues.length).toBeGreaterThan(0);
  }
});

test('Jira XML export respects card scope and board access', async ({ boardPage: page, board, user, user2 }) => {
  const { parseJiraIssueXml } = await import('../../../models/lib/jiraXmlImport.js');
  const { unzipSync, strFromU8 } = require('../../../node_modules/fflate');
  const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  db.updateOne('cards', { _id: card._id }, { $set: { description: '**Exported** text' } });
  const url = `/api/boards/${board.boardId}/export/jiraxml`;
  const response = await page.request.get(url, { params: { authToken: user.token, cardId: card._id, fields: 'description' } });
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toContain('application/xml');
  const document = parseJiraIssueXml(await response.text());
  expect(document.issues).toHaveLength(1);
  expect(document.issues[0].fields).toMatchObject({ summary: 'Alpha Card', description: '**Exported** text' });
  const withoutDescription = await page.request.get(url, {
    params: { authToken: user.token, cardId: card._id, fields: 'labels' },
  });
  expect(withoutDescription.status()).toBe(200);
  expect(parseJiraIssueXml(await withoutDescription.text()).issues[0].fields.description || '').toBe('');
  expect((await page.request.get(url, { params: { authToken: user2.token } })).status()).toBe(403);
  expect((await page.request.get(url, { params: { authToken: user.token, cardId: '../invalid' } })).status()).toBe(400);
  const bulk = await page.request.get('/api/export-all-boards/jiraxml', {
    params: { authToken: user.token, boardIds: board.boardId, fields: 'description' },
  });
  expect(bulk.status()).toBe(200);
  const entries = unzipSync(new Uint8Array(await bulk.body()));
  expect(Object.keys(entries)).toHaveLength(1);
  expect(Object.keys(entries)[0]).toMatch(/\.xml$/);
  const bulkDocument = parseJiraIssueXml(strFromU8(Object.values(entries)[0]));
  expect(bulkDocument.issues.some(issue => issue.fields.summary === 'Alpha Card')).toBe(true);
});

test('Jira CSV exports respect card scope, selected fields, and board access', async ({ boardPage: page, board, user, user2 }) => {
  const { parseJiraCsv } = await import('../../../models/lib/jiraCsvImport.js');
  const { unzipSync, strFromU8 } = require('../../../node_modules/fflate');
  const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  db.updateOne('cards', { _id: card._id }, { $set: { description: 'CSV description' } });
  for (const format of ['jiracsv', 'jiraexcelcsv']) {
    const url = `/api/boards/${board.boardId}/export/${format}`;
    const response = await page.request.get(url, { params: { authToken: user.token, cardId: card._id, fields: 'description' } });
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('text/csv');
    const document = parseJiraCsv(await response.text());
    expect(document.issues).toHaveLength(1);
    expect(document.issues[0].fields).toMatchObject({ summary: 'Alpha Card', description: 'CSV description' });
    const withoutDescription = await page.request.get(url, { params: { authToken: user.token, cardId: card._id, fields: 'labels' } });
    expect(parseJiraCsv(await withoutDescription.text()).issues[0].fields.description || '').toBe('');
    expect((await page.request.get(url, { params: { authToken: user2.token } })).status()).toBe(403);
    expect((await page.request.get(url, { params: { authToken: user.token, cardId: '../invalid' } })).status()).toBe(400);
    const bulk = await page.request.get(`/api/export-all-boards/${format}`, {
      params: { authToken: user.token, boardIds: board.boardId, fields: 'description' },
    });
    expect(bulk.status()).toBe(200);
    const entries = unzipSync(new Uint8Array(await bulk.body()));
    expect(Object.keys(entries)).toHaveLength(1);
    expect(Object.keys(entries)[0]).toMatch(/\.csv$/);
    expect(parseJiraCsv(strFromU8(Object.values(entries)[0])).issues.some(issue => issue.fields.summary === 'Alpha Card')).toBe(true);
  }
});

test('scoped JSON export menu offers each supported provider once in order', async ({ boardPage: page, board }) => {
  const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  await page.locator(`#js-list-${card.listId} .js-open-list-menu`).click();
  await page.locator('.js-pop-over .js-export-list').click();
  const options = page.locator('.js-pop-over a[href*="/export/"]');
  const formats = ['jira', 'github', 'openproject', 'deck', 'kanboard', 'taiga', 'asana', 'zenkit',
    'gitlab', 'gitea', 'forgejo', 'taskwarrior'];
  for (const format of formats) {
    await expect(options.and(page.locator(`a[href*="/export/${format}?"]`))).toHaveCount(1);
  }
  await expect(options.and(page.locator('a[href*="/export/trello?"]'))).toHaveCount(0);
  for (const [format, extension] of [['opml', 'opml'], ['planner', 'xlsx'], ['redmine', 'csv'], ['mbox', 'mbox'], ['jiraxml', 'xml']]) {
    const link = options.and(page.locator(`a[href*="/export/${format}?"]`));
    await expect(link).toHaveAttribute('download', new RegExp(`-${format}\\.${extension}$`));
  }
  const keys = await options.evaluateAll(nodes => nodes.map(node => new URL(node.href).pathname.split('/').at(-1)));
  expect(keys.filter(format => formats.includes(format))).toEqual(formats);
});
