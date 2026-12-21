'use strict';
// The import/export coverage review (TODO.md): every tool WeKan both exports
// to and imports from, round-tripped. A board with a described card, a
// checklist, a comment and a label is exported in the tool's format and the
// file imported back through POST /api/boards/import/<tool>; the card must
// come back with its title, and what each tool's file keeps of the rest is
// held to KEEPS below - a format that starts keeping more makes the test say
// so, so the table is raised with it.
const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const fs = require('node:fs');
const path = require('node:path');

const headers = token => ({ Authorization: `Bearer ${token}` });
// export format -> [import source, what is sent]: the source's `send` of
// models/lib/importSources.js.
const ROUND_TRIPS = {
  trello: ['trello', 'json'], jira: ['jira', 'json'], kanboard: ['kanboard', 'json'], deck: ['deck', 'json'],
  openproject: ['openproject', 'json'], github: ['github', 'json'], gitlab: ['gitlab', 'json'], gitea: ['gitea', 'json'],
  forgejo: ['forgejo', 'json'], asana: ['asana', 'json'], zenkit: ['zenkit', 'json'], kanri: ['kanri', 'json'],
  tasksorg: ['tasksorg', 'json'], taiga: ['taiga', 'json'],
  markdown: ['markdown', 'text'], leo: ['leo', 'text'], opml: ['opml', 'text'], orgmode: ['orgmode', 'text'],
  wordpress: ['wordpress', 'text'], blogger: ['blogger', 'text'],
  todotxt: ['todotxt', 'text'], taskwarrior: ['taskwarrior', 'text'], focalboard: ['focalboard', 'text'],
  todoist: ['todoist', 'text'], meistertask: ['meistertask', 'text'], obsidian: ['obsidian', 'text'],
  linear: ['linear', 'text'], ticktick: ['ticktick', 'text'], clickup: ['clickup', 'text'], nullboard: ['nullboard', 'text'],
  pivotal: ['pivotal', 'text'], redmine: ['redmine', 'text'], superproductivity: ['superproductivity', 'text'],
  quire: ['quire', 'text'], notion: ['notion', 'text'], mbox: ['mail', 'text'], enex: ['evernote', 'text'],
  mattermost: ['mattermost', 'text'],
  planner: ['planner', 'excel'], monday: ['monday', 'excel'], wrike: ['wrike', 'excel'], teamwork: ['teamwork', 'excel'],
  businessmap: ['businessmap', 'excel'],
  vikunja: ['vikunja', 'zip'], fizzy: ['fizzy', 'zip'],
  // Microsoft's (2026-11-21): Outlook's .eml files and OneNote's pages are a
  // .zip, Teams' chats JSON.
  azuredevops: ['azuredevops', 'text'], mslists: ['mslists', 'text'], msproject: ['msproject', 'text'],
  outlook: ['outlook', 'zip'], teams: ['teams', 'json'], onenote: ['onenote', 'zip'],
  // Sandstorm grain backups (2026-11-21). SandChat is not here: its one card is
  // the room, named after the board, so "Alpha Card" does not come back by
  // name - tests/sandstormGrain.test.cjs round-trips it.
  sandstormprioritize: ['sandstormprioritize', 'zip'], sandstormyatl: ['sandstormyatl', 'zip'], sandstormmutodo: ['sandstormmutodo', 'zip'],
  sandstormethercalc: ['sandstormethercalc', 'zip'], sandstormradicalecalendar: ['sandstormradicalecalendar', 'zip'],
  sandstormradicalecontacts: ['sandstormradicalecontacts', 'zip'], sandstormdavros: ['sandstormdavros', 'zip'],
  sandstormhackercms: ['sandstormhackercms', 'zip'],
  // Rocket.Chat is not here: its CSV importer has no display name for a
  // channel and takes only [0-9a-zA-Z-_.] in its name, so "Alpha Card" comes
  // back as "#alpha-card" - tests/chatExportFormats.test.cjs round-trips it.
};
// What each tool's file keeps of the card besides its title, as found
// 2026-11-20. A format that keeps less fails the test; one that keeps more
// fails it too, so its line here is raised with it. What a format has no
// place for (todo.txt has no description, an outline no comments) stays out.
// 'dependency': Alpha Card blocks Beta Card; 'label' a board label on it;
// 'due' its due day.
const KEEPS = {
  trello: ['description', 'checklist', 'comment', 'label', 'due'],
  jira: ['description', 'checklist', 'comment', 'dependency', 'label', 'due'],
  kanboard: ['description', 'checklist', 'comment', 'dependency', 'label', 'due'],
  deck: ['description', 'comment', 'label', 'due'],
  openproject: ['description', 'checklist', 'comment', 'dependency', 'label', 'due'],
  github: ['description', 'comment', 'label', 'due'],
  gitlab: ['description', 'comment', 'label', 'due'],
  gitea: ['description', 'comment', 'label', 'due'],
  forgejo: ['description', 'comment', 'label', 'due'],
  asana: ['description', 'checklist', 'comment', 'dependency', 'label', 'due'],
  zenkit: ['description', 'checklist', 'comment', 'label', 'due'],
  kanri: ['description', 'checklist', 'label', 'due'],
  tasksorg: ['description', 'comment', 'label', 'due'],
  taiga: ['description', 'comment', 'label', 'due'],
  markdown: ['description', 'checklist', 'label', 'due'],
  leo: ['description', 'checklist'],
  opml: ['description', 'checklist', 'label'],
  wordpress: ['description', 'comment', 'label'],
  blogger: ['description', 'comment', 'label'],
  orgmode: ['description', 'checklist', 'label', 'due'],
  todotxt: ['label', 'due'],
  taskwarrior: ['description', 'comment', 'dependency', 'label', 'due'],
  focalboard: ['description', 'checklist', 'comment', 'label', 'due'],
  todoist: ['description', 'comment', 'label', 'due'],
  meistertask: ['description', 'label', 'due'],
  obsidian: ['description', 'checklist', 'dependency', 'label', 'due'],
  linear: ['description', 'label', 'due'],
  ticktick: ['description', 'checklist', 'label', 'due'],
  clickup: ['description', 'checklist', 'label', 'due'],
  nullboard: ['description'],
  pivotal: ['description', 'checklist', 'comment', 'label'],
  redmine: ['description', 'dependency', 'label', 'due'],
  superproductivity: ['description', 'label', 'due'],
  quire: ['description', 'label', 'due'],
  notion: ['description', 'label', 'due'],
  mbox: ['description', 'comment', 'label'],
  enex: ['description', 'checklist', 'label', 'due'],
  mattermost: ['comment'],
  planner: ['description', 'checklist', 'label', 'due'],
  monday: ['description', 'label', 'due'],
  wrike: ['description', 'dependency', 'due'],
  teamwork: ['description', 'label', 'due'],
  businessmap: ['description', 'comment', 'label', 'due'],
  vikunja: ['description', 'checklist', 'comment', 'dependency', 'label', 'due'],
  fizzy: ['description', 'checklist', 'comment', 'label', 'due'],
  // Azure DevOps writes no dates, and a checklist only into the description's
  // HTML; Lists has no comments; Project has dates and links but no labels
  // (other than Milestone); Outlook is the .mbox export's messages; a Teams
  // chat keeps its description and messages; OneNote a page's text and to-do
  // boxes.
  azuredevops: ['description', 'label'],
  mslists: ['description', 'label', 'due'],
  msproject: ['description', 'dependency', 'due'],
  outlook: ['description', 'comment', 'label'],
  teams: ['description', 'comment'],
  onenote: ['description', 'checklist'],
  // The to-do apps keep only the title (and done); EtherCalc a row's columns;
  // Radicale a calendar's dates or a contact's note and categories; Davros a
  // card's Markdown file; Hacker CMS a page and its tags.
  sandstormprioritize: [], sandstormyatl: [], sandstormmutodo: [],
  sandstormethercalc: ['description', 'label', 'due'],
  sandstormradicalecalendar: ['description', 'label', 'due'],
  sandstormradicalecontacts: ['description', 'label'],
  sandstormdavros: ['description'],
  sandstormhackercms: ['description', 'label'],
};
const DESCRIPTION = 'Round trip description';
const STEP = 'Round trip step';
const COMMENT = 'Round trip comment';

test('every tool WeKan exports to and imports from: the card comes back, and what else its file keeps', async ({ request, board, user }) => {
  test.setTimeout(600000);
  const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  const beta = db.findOne('cards', { boardId: board.boardId, title: 'Beta Card' });
  // A label of the board, and a due date.
  const labelId = `rtlabel${db.uniqueSuffix()}`;
  db.updateOne('boards', { _id: board.boardId }, { $push: { labels: { _id: labelId, name: 'Roundtriplabel', color: 'green' } } });
  db.updateOne('cards', { _id: card._id }, { $set: { description: DESCRIPTION, cardDependencies: [{ cardId: beta._id, type: 'blocks' }],
    labelIds: [labelId], dueAt: new Date('2026-12-24T12:00:00Z') } });
  const checklistId = `rtcl${db.uniqueSuffix()}`;
  db.insertOne('checklists', { _id: checklistId, cardId: card._id, boardId: board.boardId, title: 'Round trip list', sort: 0, createdAt: new Date() });
  db.insertOne('checklistItems', { _id: `${checklistId}i`, checklistId, cardId: card._id, boardId: board.boardId, title: STEP, sort: 0, isFinished: true, createdAt: new Date() });
  db.insertOne('card_comments', { _id: `rtco${db.uniqueSuffix()}`, cardId: card._id, boardId: board.boardId, userId: user.id, text: COMMENT, createdAt: new Date() });

  const report = {};
  const imported = [];
  try {
    for (const [format, [source, send]] of Object.entries(ROUND_TRIPS)) {
      await test.step(format, async () => {
        const exportResponse = await request.get(`/api/boards/${board.boardId}/export/${format}?authToken=${encodeURIComponent(user.token)}`);
        expect(exportResponse.status(), `${format} exports`).toBe(200);
        const bytes = await exportResponse.body();
        const payload = send === 'json' ? JSON.parse(bytes.toString('utf8'))
          : send === 'excel' ? { excelBase64: bytes.toString('base64') }
            : send === 'zip' ? { zipBase64: bytes.toString('base64') }
            : bytes.toString('utf8');
        const importResponse = await request.post(`/api/boards/import/${source}`,
          { headers: headers(user.token), data: { board: payload, membersMode: 'me' } });
        const answer = await importResponse.json().catch(() => ({}));
        const boardId = answer && answer._id;
        report[format] = { status: importResponse.status(), error: boardId ? undefined : (answer.reason || answer.error || answer.message) };
        if (!boardId) return;
        imported.push(boardId);
        const cards = db.find('cards', { boardId, archived: { $ne: true } });
        const back = cards.find(c => String(c.title || '').includes('Alpha Card'));
        report[format].title = Boolean(back);
        if (!back) return;
        report[format].description = String(back.description || '').includes(DESCRIPTION);
        report[format].checklist = db.find('checklistItems', { cardId: back._id }).some(item => item.title === STEP);
        report[format].comment = db.find('card_comments', { cardId: back._id }).some(c => String(c.text || '').includes(COMMENT));
        const betaBack = cards.find(c => String(c.title || '').includes('Beta Card'));
        const backBoard = db.findOne('boards', { _id: boardId }) || {};
        report[format].label = (back.labelIds || []).some(id => (backBoard.labels || []).some(l => l._id === id && /roundtriplabel/i.test(l.name || '')));
        report[format].due = Boolean(back.dueAt) && new Date(back.dueAt).toISOString().slice(0, 10) === '2026-12-24';
        // Stored on either card: "Alpha blocks Beta" is also "Beta is blocked by Alpha".
        report[format].dependency = Boolean(betaBack && ((back.cardDependencies || []).some(dep => dep.cardId === betaBack._id)
          || (betaBack.cardDependencies || []).some(dep => dep.cardId === back._id)));
      });
    }
  } finally {
    fs.mkdirSync(path.join(__dirname, '../../../.tools/tmp'), { recursive: true });
    fs.writeFileSync(path.join(__dirname, '../../../.tools/tmp/round-trip-report.json'), JSON.stringify(report, null, 2));
    db.cleanup({ boardIds: imported });
  }
  const lost = Object.entries(report).filter(([, r]) => !r.title).map(([format, r]) => `${format}: ${r.error || `status ${r.status}, no card`}`);
  expect(lost, 'every round trip brings the card back').toEqual([]);
  const differ = Object.entries(report).filter(([, r]) => r.title).map(([format, r]) => {
    const keeps = ['description', 'checklist', 'comment', 'dependency', 'label', 'due'].filter(name => r[name]);
    return JSON.stringify(keeps) === JSON.stringify(KEEPS[format]) ? null : `${format}: keeps ${keeps.join(', ') || 'nothing'} - KEEPS says ${KEEPS[format].join(', ') || 'nothing'}`;
  }).filter(Boolean);
  expect(differ, 'each tool keeps what KEEPS says, no less and no more').toEqual([]);
});

async function verifyCommentThread(page, document, boardId, card, user) {
  const expectThread = cardId => {
    const original = db.findOne('card_comments', { cardId, text: 'Original note' });
    const reply = db.findOne('card_comments', { cardId, text: 'Reply note' });
    expect(reply.parentId).toBe(original._id);
    expect(db.findOne('card_comment_reactions', { cardCommentId: reply._id }).reactions)
      .toEqual([{ reactionCodepoint: '&#128077;', userIds: [user.id] }]);
  };
  expectThread(card._id);
  const target = { boardId, cardId: card._id };
  expect(await page.evaluate(({ target, document }) =>
    Meteor.callAsync('importScoped', target, document, ['comments', 'people'], null, true), { target, document }))
    .toMatchObject({ cards: 1, comments: 2 });
  const added = db.findOne('cards', { boardId, title: card.title, _id: { $ne: card._id } });
  expectThread(added._id);
  if (card.flow?.splitDoneListId) expect(added.flow?.splitDoneListId).toBe(added.listId);
}

test('Jira WeKan fields survive board JSON export and reimport', async ({ request, user, loggedInPage: page }) => {
  const title = 'Portable Jira issue';
  const date = '2028-03-01T12:00:00.000Z';
  const source = {
    board: { name: 'Portable Jira board', labels: ['Review'], projectIdentity: {
      key: 'DEMO', id: '10010', priorities: [{ id: '1', name: 'Urgent' }],
    } },
    wekanTextFormat: 'markdown',
    names: { customfield_11000: 'Team' },
    schema: { customfield_11000: { type: 'option', custom: 'com.atlassian.jira.plugin.system.customfieldtypes:select' } },
    wekanDropdownCatalogs: [{ name: 'Team', type: 'dropdown', options: ['Future', 'Active'] }],
    wekanBoardTheme: { color: 'clearblue', customColors: ['#a0beff', '#112233'] },
    wekanAnnouncement: { body: 'Review at noon', enabled: false, updatedAt: date },
    wekanCommitmentList: 'Doing', wekanPersonWipLimit: 3,
    wekanAllowsListPolicies: true, wekanAllowsSplitLists: true,
    wekanListColors: [{ title: 'Empty list', color: 'green', cardsUseListColor: true }],
    wekanListLimits: [{ title: 'Empty list', value: 5, enabled: false, soft: true }],
    wekanListFlow: [{ title: 'Doing', policy: 'Review first', split: true }],
    wekanSwimlaneColors: [{ title: 'Empty lane', color: '#a0beff' }],
    wekanLists: ['Empty list', 'Doing'],
    wekanListCategories: [{ title: 'Doing', category: 'doing' }, { title: 'Empty list', category: 'todo' }],
    wekanSwimlanes: ['Empty lane', 'Operations'],
    wekanLabelColors: [{ name: 'Review', color: 'green' }],
    issues: [{
      key: 'WEKAN-1', wekanListName: 'Doing', wekanSwimlane: 'Operations',
      wekanCardColor: 'plum', wekanBlocked: true, wekanBlockedReason: 'Waiting for review',
      wekanCardDates: { startAt: date, reminderAt: date, recurrence: 'weekly' },
      wekanDueComplete: true, wekanSplitDone: true,
      wekanChecklists: [
        { title: 'Review', items: [{ title: 'Check terms', due: date, assignee: 'reviewer', done: true }] },
        { title: 'Closeout', items: [{ title: 'File notes', done: false }] },
      ],
      fields: { summary: title, status: { name: 'In review' }, labels: ['Review'], customfield_11000: { value: 'Active' },
        priority: { id: '1', name: 'Urgent' }, comment: { comments: [
          { body: 'Original note', wekanCommentId: '1' },
          { body: 'Reply note', wekanCommentId: '2', wekanParentId: '1',
            wekanReactions: [{ emoji: '👍', authors: ['reviewer'] }] },
        ] } },
    }],
  };
  const boardIds = [];
  const importBoard = async board => {
    const response = await request.post('/api/boards/import/jira', {
      headers: headers(user.token), data: { board, membersMode: 'me' },
    });
    expect(response.status()).toBe(200);
    const { _id } = await response.json();
    expect(_id).toBeTruthy();
    boardIds.push(_id);
    return _id;
  };
  try {
    const boardId = await importBoard(source);
    const url = `/api/boards/${boardId}/export/jira?authToken=${encodeURIComponent(user.token)}`;
    const response = await request.get(url);
    expect(response.status()).toBe(200);
    const document = await response.json();
    expect(document.wekanLists).toEqual(source.wekanLists);
    expect(document.wekanDropdownCatalogs).toEqual(source.wekanDropdownCatalogs);
    expect(document.wekanSwimlanes).toEqual(source.wekanSwimlanes);
    const [issue] = document.issues;
    expect(issue.fields).toMatchObject({ summary: title, status: { name: 'In review' }, priority: { id: '1', name: 'Urgent' } });
    expect(issue.fields.duedate).toBeUndefined();
    const restored = await importBoard(document);
    const card = db.findOne('cards', { boardId: restored, title });
    const team = db.findOne('customFields', { boardIds: restored, name: 'Team' });
    expect(team.settings.dropdownItems.map(item => item.name)).toEqual(['Future', 'Active']);
    expect(card.customFields).toContainEqual({ _id: team._id, value: team.settings.dropdownItems[1]._id });
    expect(card).toMatchObject({
      color: 'plum', flow: { blocked: true, blockedReason: 'Waiting for review' },
      dueComplete: true, startAt: date, reminderAt: date, recurrenceInterval: 'weekly',
    });
    expect(db.findOne('lists', { _id: card.listId })).toMatchObject({
      title: 'Doing', scrum: { category: 'doing' }, policy: 'Review first', split: true,
    });
    expect(card.flow.splitDoneListId).toBe(card.listId);
    expect(db.findOne('lists', { boardId: restored, title: 'Empty list' })).toMatchObject({
      scrum: { category: 'todo' }, color: 'green', cardsUseListColor: true, wipLimit: { value: 5, enabled: false, soft: true },
    });
    expect(db.findOne('swimlanes', { _id: card.swimlaneId }).title).toBe('Operations');
    expect(db.findOne('swimlanes', { boardId: restored, title: 'Empty lane' })).toMatchObject({ color: '#a0beff' });
    const board = db.findOne('boards', { _id: restored });
    expect(board).toMatchObject({
      color: 'clearblue', customThemeColors: ['#a0beff', '#112233'], announcement: source.wekanAnnouncement,
      allowsListPolicies: true, allowsSplitLists: true, commitmentListId: card.listId, personWipLimit: 3,
    });
    const review = board.labels.find(label => label.name === 'Review');
    expect(review.color).toBe('green');
    expect(card.labelIds).toContain(review._id);
    expect(db.find('checklists', { cardId: card._id }).map(checklist => checklist.title).sort()).toEqual(['Closeout', 'Review']);
    expect(db.findOne('checklistItems', { cardId: card._id, title: 'Check terms' })).toMatchObject({
      dueAt: date, assigneeId: user.id, isFinished: true,
    });
    const empty = db.findOne('lists', { boardId, title: 'Empty list' });
    const scoped = await request.get(`${url}&listId=${encodeURIComponent(empty._id)}`);
    expect(scoped.status()).toBe(200);
    const scopedDocument = await scoped.json();
    expect(scopedDocument.issues).toEqual([]);
    expect(scopedDocument.wekanLists).toEqual(['Empty list']);
    expect(scopedDocument.wekanListCategories).toEqual([{ title: 'Empty list', category: 'todo' }]);
    expect(scopedDocument.wekanLabelColors).toBeUndefined();
    expect(scopedDocument.wekanListColors).toEqual(source.wekanListColors);
    expect(scopedDocument.wekanListLimits).toEqual(source.wekanListLimits);
    expect(scopedDocument.wekanBoardTheme).toBeUndefined();
    expect(scopedDocument.wekanDropdownCatalogs).toBeUndefined();
    await verifyCommentThread(page, document, restored, card, user);
  } finally {
    db.cleanup({ boardIds });
  }
});

test('Jira board JSON restores typed custom fields and cascading choices', async ({ request, user }) => {
  const wekanCustomFieldDefinitions = [
    { name: 'Targets', type: 'dropdownMultiSelect', jiraFieldType: 'jiraLabels' },
    { name: 'Reference', type: 'text', jiraFieldType: 'jiraUrl' },
    { name: 'Review time', type: 'date', jiraFieldType: 'jiraDateTime' },
  ];
  const wekanDropdownCatalogs = [{ name: 'Targets', type: 'dropdownMultiSelect', options: ['desktop'] }];
  const title = 'Typed custom fields';
  const avatars = {
    system: [{ id: '101', isSelected: false, isDeletable: false }],
    custom: [{ id: '102', isSelected: true, isDeletable: true }],
  };
  const fieldConfigurationScheme = { id: '98', name: 'Legacy scheme',
    issueTypeMappings: [{ issueTypeId: 'default', fieldConfigurationId: '51' }],
    configurations: [{ id: '51', fields: [{ id: 'description', isHidden: false, isRequired: true, renderer: 'wiki-renderer' }] }],
  };
  const schema = { type: 'option-with-child', custom: 'com.atlassian.jira.plugin.system.customfieldtypes:cascadingselect' };
  const selection = { value: 'Web', child: { value: 'Shared' } };
  const multiline = { type: 'string', custom: 'com.atlassian.jira.plugin.system.customfieldtypes:textarea' };
  const notes = '**Ready**\n\nSecond paragraph';
  const singleLine = { type: 'string', custom: 'com.atlassian.jira.plugin.system.customfieldtypes:textfield' };
  const boardIds = [];
  const importBoard = async board => {
    const response = await request.post('/api/boards/import/jira', {
      headers: headers(user.token), data: { board, membersMode: 'me' },
    });
    expect(response.status()).toBe(200);
    const { _id } = await response.json();
    expect(_id).toBeTruthy();
    boardIds.push(_id);
    return _id;
  };
  try {
    const boardId = await importBoard({
      board: { name: title, projectIdentity: { key: 'DEMO', avatars, fieldConfigurationScheme } }, wekanTextFormat: 'markdown', wekanCustomFieldDefinitions,
      wekanDropdownCatalogs, names: { customfield_10: 'Platform', customfield_11: 'Notes', customfield_12: 'Notes' },
      schema: { customfield_10: schema, customfield_11: multiline, customfield_12: singleLine },
      issues: [{ key: 'WEKAN-1', fields: { summary: title, customfield_10: selection, customfield_11: notes,
        customfield_12: 'Short note' } }],
    });
    const url = '/api/boards/' + boardId + '/export/jira?authToken=' + encodeURIComponent(user.token);
    const response = await request.get(url);
    expect(response.status()).toBe(200);
    const document = await response.json();
    expect(document.board.projectIdentity.avatars).toEqual(avatars);
    expect(document.board.projectIdentity.fieldConfigurationScheme).toEqual(fieldConfigurationScheme);
    expect(document.wekanDropdownCatalogs).toEqual(expect.arrayContaining(wekanDropdownCatalogs));
    expect(document.wekanCustomFieldDefinitions).toHaveLength(wekanCustomFieldDefinitions.length + 3);
    const platformKey = Object.keys(document.names).find(key => document.names[key] === 'Platform');
    expect(document.schema[platformKey]).toEqual(schema);
    expect(document.issues[0].fields[platformKey]).toEqual(selection);
    expect(document.schema.customfield_11).toEqual(multiline);
    expect(document.issues[0].fields.customfield_11).toBe(notes);
    expect(document.schema.customfield_12).toEqual(singleLine);
    expect(document.issues[0].fields.customfield_12).toBe('Short note');
    const [sourceCard] = db.find('cards', { boardId, title });
    const scoped = await request.get(url + '&listId=' + encodeURIComponent(sourceCard.listId));
    expect(scoped.status()).toBe(200);
    expect((await scoped.json()).wekanCustomFieldDefinitions).toEqual(expect.arrayContaining([
      { name: 'customfield_11', type: 'text', jiraSourceFieldName: 'Notes' },
      { name: 'customfield_12', type: 'text', jiraSourceFieldName: 'Notes' },
    ]));
    expect(document.wekanCustomFieldDefinitions).toEqual(expect.arrayContaining(
      wekanCustomFieldDefinitions.map(field => expect.objectContaining(field)),
    ));
    const restored = await importBoard(document);
    expect(db.findOne('boards', { _id: restored }).jiraProjectIdentity).toMatchObject({
      avatars, fieldConfigurationScheme,
    });
    const targets = db.findOne('customFields', { boardIds: restored, name: 'Targets' });
    expect(targets.settings).toMatchObject({ jiraLabels: true, dropdownItems: [{ name: 'desktop' }] });
    const reference = db.findOne('customFields', { boardIds: restored, name: 'Reference' });
    const reviewTime = db.findOne('customFields', { boardIds: restored, name: 'Review time' });
    expect(reference.settings).toMatchObject({ jiraUrl: true });
    expect(reviewTime.settings).toMatchObject({ jiraDateTime: true });
    const card = db.findOne('cards', { boardId: restored, title });
    const platform = db.findOne('customFields', { boardIds: restored, name: 'Platform' });
    expect(platform.settings).toMatchObject({ jiraCascade: true, dropdownItems: [{ name: 'Web › Shared' }] });
    expect(card.customFields).toContainEqual({ _id: platform._id, value: platform.settings.dropdownItems[0]._id });
    const notesField = db.findOne('customFields', { boardIds: restored, name: 'customfield_11' });
    expect(notesField.settings).toMatchObject({ jiraRichText: true, jiraSourceFieldName: 'Notes' });
    expect(card.customFields).toContainEqual({ _id: notesField._id, value: notes });
    const shortNotesField = db.findOne('customFields', { boardIds: restored, name: 'customfield_12' });
    expect(shortNotesField.settings).toMatchObject({ jiraSingleLine: true, jiraSourceFieldName: 'Notes' });
    expect(card.customFields).toContainEqual({ _id: shortNotesField._id, value: 'Short note' });
    const unusedIds = [targets._id, reference._id, reviewTime._id];
    expect(card.customFields.some(field => unusedIds.includes(field._id))).toBe(false);
  } finally {
    db.cleanup({ boardIds });
  }
});

test('Azure DevOps API snapshot imports cards, workflow states, and parents', async ({ request, user }) => {
  const title = 'API work items';
  const project = { id: '00000000-0000-4000-8000-000000000001', name: title };
  const makeItem = (id, name, state, fields) => ({ id, fields: {
    'System.TeamProject': title, 'System.Title': name, 'System.State': state, 'System.WorkItemType': 'Task', ...fields,
  } });
  const response = await request.post('/api/boards/import/azuredevopsapi', {
    headers: headers(user.token),
    data: { membersMode: 'me', board: { project, workItems: [
      makeItem(1, 'Parent item', 'Closed', { 'System.Description': '<p>Review issue</p>', 'System.Tags': 'Release; Build' }),
      makeItem(2, 'Child item', 'Active', { 'System.Parent': 1 }),
      makeItem(3, 'Bug item', 'Active', { 'System.WorkItemType': 'Bug' }),
      makeItem(4, 'Literal state name', 'Task · Active', {}),
    ], workItemTypes: [
      { name: 'Task', states: [{ name: 'Closed', category: 'Completed' }, { name: 'Active', category: 'InProgress' },
        { name: 'Task · Active', category: 'Proposed' }] },
      { name: 'Bug', states: [{ name: 'Active', category: 'Completed' }] },
    ] } },
  });
  expect(response.status()).toBe(200);
  const { _id: boardId } = await response.json();
  expect(boardId).toBeTruthy();
  try {
    const parent = db.findOne('cards', { boardId, title: 'Parent item' });
    const child = db.findOne('cards', { boardId, title: 'Child item' });
    expect(parent).toMatchObject({ description: 'Review issue', dueComplete: true });
    expect(child).toMatchObject({ parentId: parent._id, dueComplete: false });
    expect(db.findOne('lists', { _id: parent.listId }).title).toBe('Closed');
    expect(db.findOne('lists', { _id: child.listId }).title).toBe('Task · Active (2)');
    const bug = db.findOne('cards', { boardId, title: 'Bug item' });
    expect(bug.dueComplete).toBe(true);
    expect(db.findOne('lists', { _id: bug.listId }).title).toBe('Bug · Active');
    const literal = db.findOne('cards', { boardId, title: 'Literal state name' });
    expect(db.findOne('lists', { _id: literal.listId }).title).toBe('Task · Active');
  } finally {
    db.cleanup({ boardIds: [boardId] });
  }
});

test('TickTick API snapshot keeps duplicate-named columns and unassigned tasks separate', async ({ request, user }) => {
  const project = { id: 'release-project', name: 'Release project' };
  const makeTask = (id, title, columnId, status) => ({ id, projectId: project.id, title, columnId, status });
  const response = await request.post('/api/boards/import/ticktickapi', {
    headers: headers(user.token),
    data: { membersMode: 'me', board: { project, columns: [{ id: 'queue', name: 'Review' }, { id: 'done', name: 'Review' }],
      tasks: [makeTask('t1', 'Queued', 'queue', 0), makeTask('t2', 'Completed', 'done', 2),
        makeTask('t3', 'Unassigned', null, 0)] } },
  });
  expect(response.status()).toBe(200);
  const { _id: boardId } = await response.json();
  expect(boardId).toBeTruthy();
  try {
    for (const [title, listTitle, complete] of [
      ['Queued', 'Review', false], ['Completed', 'Review (2)', true], ['Unassigned', 'Tasks', false],
    ]) {
      const card = db.findOne('cards', { boardId, title });
      expect(card.dueComplete).toBe(complete);
      expect(db.findOne('lists', { _id: card.listId, boardId }).title).toBe(listTitle);
    }
  } finally {
    db.cleanup({ boardIds: [boardId] });
  }
});

test('OpenProject board JSON restores source version and label references independently of labels', async ({ request, user }) => {
  const title = 'Versions with the same title';
  const target = { href: '/api/v3/versions/15', title: 'Release' };
  const observed = [8, 9].map(id => ({ href: '/api/v3/versions/' + id, title: 'Release' }));
  const labels = [8, 9].map(id => ({ href: '/api/v3/labels/' + id, title: 'Release' }));
  const boardIds = [];
  const importBoard = async board => {
    const response = await request.post('/api/boards/import/openproject', {
      headers: headers(user.token), data: { board, membersMode: 'me' },
    });
    expect(response.status()).toBe(200);
    const { _id } = await response.json();
    expect(_id).toBeTruthy();
    boardIds.push(_id);
    return _id;
  };
  try {
    const boardId = await importBoard({ _embedded: { elements: [{
      id: 21, subject: title, _links: { version: { href: target.href }, observedInVersions: observed.slice().reverse(),
        labels: labels.slice().reverse() },
    }], versions: [{ id: 15, name: target.title }] } });
    const url = '/api/boards/' + boardId + '/export/openproject?authToken=' + encodeURIComponent(user.token);
    const response = await request.get(url);
    expect(response.status()).toBe(200);
    const document = await response.json();
    const [exported] = document._embedded.elements;
    expect(JSON.parse(exported.targetVersionReferences)).toEqual([target]);
    expect(JSON.parse(exported.observedVersionReferences)).toEqual(observed);
    expect(JSON.parse(exported.labelReferences)).toEqual(labels);
    const labelsOnly = await request.get(url + '&fields=labels');
    expect(labelsOnly.status()).toBe(200);
    const [withoutCustomFields] = (await labelsOnly.json())._embedded.elements;
    expect(withoutCustomFields).not.toHaveProperty('targetVersionReferences');
    expect(withoutCustomFields).not.toHaveProperty('observedVersionReferences');
    expect(withoutCustomFields).not.toHaveProperty('labelReferences');
    const restored = await importBoard(document);
    const card = db.findOne('cards', { boardId: restored, title });
    for (const [name, expected] of [['OpenProject source target versions', [target]],
      ['OpenProject source observed versions', observed], ['OpenProject source labels', labels]]) {
      const field = db.findOne('customFields', { boardIds: restored, name });
      expect(field.type).toBe('text');
      const value = card.customFields.find(value => value._id === field._id);
      expect(JSON.parse(value.value)).toEqual(expected);
    }
    const cleared = await importBoard({ _embedded: { elements: [{
      id: 22, subject: 'Explicitly cleared versions',
      _links: { version: target, targetVersions: [], observedInVersions: [], labels: [] },
    }] } });
    const clearedResponse = await request.get('/api/boards/' + cleared + '/export/openproject?authToken=' +
      encodeURIComponent(user.token));
    expect(clearedResponse.status()).toBe(200);
    const [clearedCard] = (await clearedResponse.json())._embedded.elements;
    expect(JSON.parse(clearedCard.targetVersionReferences)).toEqual([]);
    expect(JSON.parse(clearedCard.observedVersionReferences)).toEqual([]);
    expect(JSON.parse(clearedCard.labelReferences)).toEqual([]);
  } finally {
    db.cleanup({ boardIds });
  }
});

test('OpenProject WeKan fields survive board JSON export and reimport', async ({ request, user, loggedInPage: page }) => {
  const title = 'Portable work package';
  const date = '2028-03-01T12:00:00.000Z';
  const source = {
    wekanLists: ['Empty list', 'Doing'],
    wekanDropdownCatalogs: [
      { name: 'Team', type: 'dropdown', options: ['Future', 'Active'] },
      { name: 'Mixed', type: 'dropdownMultiSelect', options: [
        'Local', { title: 'Linked', href: '/api/v3/custom_options/10' },
        { title: 'Unused linked', href: '/api/v3/custom_options/11' },
      ] },
    ],
    wekanSwimlanes: ['Empty lane', 'Operations'],
    wekanListLimits: [{ title: 'Empty list', value: 7, enabled: false, soft: true }],
    wekanListColors: [{ title: 'Empty list', color: '#a0beff', cardsUseListColor: true }],
    wekanSwimlaneColors: [{ title: 'Empty lane', color: 'green' }],
    wekanBoardLabels: [{ name: 'Urgent', color: 'red' }, { name: 'Unused', color: '#a0beff' }],
    _embedded: { schemas: [{ customField1: { name: 'Team', type: 'CustomOption' },
      customField2: { name: 'Mixed', type: '[]CustomOption' } }], elements: [{
      id: 1, subject: title, _links: {
        status: { title: 'Doing' }, customField1: { title: 'Active' },
        customField2: [{ title: 'Linked', href: '/api/v3/custom_options/10' }, { title: 'Local' }],
      },
      wekanSwimlane: 'Operations', wekanLabels: ['Urgent'],
      wekanBlocked: true, wekanBlockedReason: 'Waiting for review',
      wekanCardColor: 'plum', wekanRecurrence: 'weekly',
      wekanReceivedAt: date, wekanEndAt: date, wekanReminderAt: date,
      wekanChecklists: [{ title: 'Review', items: [{ title: 'Check terms', done: true, due: date, assignee: 'reviewer' }] }],
      _embedded: { activities: [
        { comment: { raw: 'Original note' }, wekanCommentId: '1' },
        { comment: { raw: 'Reply note' }, wekanCommentId: '2', wekanParentId: '1',
          wekanReactions: [{ emoji: '👍', authors: ['reviewer'] }] },
      ] },
    }] },
  };
  const boardIds = [];
  const importBoard = async board => {
    const response = await request.post('/api/boards/import/openproject', {
      headers: headers(user.token), data: { board, membersMode: 'me' },
    });
    expect(response.status()).toBe(200);
    const { _id } = await response.json();
    expect(_id).toBeTruthy();
    boardIds.push(_id);
    return _id;
  };
  try {
    const boardId = await importBoard(source);
    const url = `/api/boards/${boardId}/export/openproject?authToken=${encodeURIComponent(user.token)}`;
    const response = await request.get(url);
    expect(response.status()).toBe(200);
    const document = await response.json();
    expect(document.wekanLists).toEqual(source.wekanLists);
    expect(document.wekanDropdownCatalogs).toEqual(expect.arrayContaining(source.wekanDropdownCatalogs));
    expect(document.wekanSwimlanes).toEqual(source.wekanSwimlanes);
    const restored = await importBoard(document);
    const card = db.findOne('cards', { boardId: restored, title });
    const team = db.findOne('customFields', { boardIds: restored, name: 'Team' });
    const mixed = db.findOne('customFields', { boardIds: restored, name: 'Mixed' });
    expect(team.settings.dropdownItems.map(item => item.name)).toEqual(['Future', 'Active']);
    expect(mixed.settings.dropdownItems.map(item => [item.name, item.openProjectHref])).toEqual([
      ['Local', undefined], ['Linked', '/api/v3/custom_options/10'], ['Unused linked', '/api/v3/custom_options/11'],
    ]);
    expect(card.customFields).toContainEqual({ _id: team._id, value: team.settings.dropdownItems[1]._id });
    expect(card.customFields).toContainEqual({ _id: mixed._id, value: [mixed.settings.dropdownItems[1]._id, mixed.settings.dropdownItems[0]._id] });
    expect(db.findOne('swimlanes', { _id: card.swimlaneId }).title).toBe('Operations');
    expect(db.findOne('lists', { _id: card.listId }).title).toBe('Doing');
    expect(db.findOne('swimlanes', { boardId: restored, title: 'Empty lane' })).toMatchObject({ color: 'green' });
    expect(db.findOne('lists', { boardId: restored, title: 'Empty list' })).toMatchObject({
      color: '#a0beff', cardsUseListColor: true, wipLimit: { value: 7, enabled: false, soft: true },
    });
    const board = db.findOne('boards', { _id: restored });
    const urgent = board.labels.find(label => label.name === 'Urgent');
    expect(urgent).toMatchObject({ color: 'red' });
    expect(card.labelIds).toEqual([urgent._id]);
    expect(board.labels.find(label => label.name === 'Unused')).toMatchObject({ color: '#a0beff' });
    expect(card).toMatchObject({
      color: 'plum', recurrenceInterval: 'weekly', receivedAt: date, endAt: date, reminderAt: date,
    });
    expect(card.flow).toMatchObject({ blocked: true, blockedReason: 'Waiting for review' });
    expect(db.findOne('checklistItems', { cardId: card._id, title: 'Check terms' })).toMatchObject({
      isFinished: true, dueAt: date, assigneeId: user.id,
    });

    const limited = await request.get(`${url}&fields=checklists`);
    expect(limited.status()).toBe(200);
    const limitedDocument = await limited.json();
    expect(limitedDocument.wekanBoardLabels).toBeUndefined();
    const [row] = limitedDocument._embedded.elements;
    expect(row.wekanRecurrence).toBeUndefined();
    expect(row.wekanReminderAt).toBeUndefined();
    expect(row.wekanLabels).toBeUndefined();
    expect(row.wekanChecklists).toEqual([{ title: 'Review', items: [{ title: 'Check terms', done: true }] }]);

    const emptyList = db.findOne('lists', { boardId, title: 'Empty list' });
    const scoped = await request.get(`${url}&listId=${encodeURIComponent(emptyList._id)}`);
    expect(scoped.status()).toBe(200);
    const scopedDocument = await scoped.json();
    expect(scopedDocument._embedded.elements).toEqual([]);
    expect(scopedDocument.wekanLists).toEqual(['Empty list']);
    expect(scopedDocument.wekanListColors).toEqual(source.wekanListColors);
    expect(scopedDocument.wekanListLimits).toEqual(source.wekanListLimits);
    expect(scopedDocument.wekanBoardLabels).toBeUndefined();
    await verifyCommentThread(page, document, restored, card, user);
  } finally {
    db.cleanup({ boardIds });
  }
});

test('OpenProject cleared scalar fields survive board JSON round trip', async ({ request, user }) => {
  const title = 'Cleared effort';
  const timestampTitle = 'Midnight timestamp';
  const midnight = '2028-02-29T00:00:00.000Z';
  const effort = { estimatedTime: null, remainingTime: null, percentageDone: null };
  const scalarSchema = {
    customField1: { name: 'Count', type: 'Integer' },
    customField2: { name: 'Rate', type: 'Float' },
    customField3: { name: 'Approved', type: 'Boolean' },
    customField4: { name: 'Summary', type: 'String' },
    customField5: { name: 'Review day', type: 'Date' },
    customField6: { name: 'Timestamp', type: 'DateTime' },
    customField7: { name: 'Link', type: 'Link' },
    customField8: { name: 'Notes', type: 'Formattable' },
  };
  const boardIds = [];
  const importBoard = async board => {
    const response = await request.post('/api/boards/import/openproject', {
      headers: headers(user.token), data: { board, membersMode: 'me' },
    });
    expect(response.status()).toBe(200);
    const { _id } = await response.json();
    boardIds.push(_id);
    return _id;
  };
  const checkCard = boardId => {
    const card = db.findOne('cards', { boardId, title });
    const definitions = [
      { name: 'Estimated time (hours)' }, { name: 'Remaining time (hours)' },
      { name: 'Progress (%)' }, ...Object.values(scalarSchema),
    ];
    for (const { name, type } of definitions) {
      const field = db.findOne('customFields', { boardIds: boardId, name });
      const localTypes = { Boolean: 'checkbox', String: 'text', Date: 'date', DateTime: 'date',
        Link: 'text', Formattable: 'text' };
      const settings = { Date: { openProjectDateOnly: true }, Link: { openProjectLink: true },
        Formattable: { openProjectFormattable: true } };
      expect(field).toMatchObject({ type: localTypes[type] || 'number' });
      if (settings[type]) expect(field.settings).toMatchObject(settings[type]);
      else if (['Integer', 'Float', 'Boolean', 'String', 'DateTime'].includes(type)) {
        expect(field.settings.openProjectScalarType).toBe(type);
      }
      expect(card.customFields).toContainEqual({ _id: field._id, value: null });
      if (type === 'DateTime') {
        const timestampCard = db.findOne('cards', { boardId, title: timestampTitle });
        const value = timestampCard.customFields.find(entry => entry._id === field._id).value;
        expect(new Date(value).toISOString()).toBe(midnight);
      }
    }
  };

  try {
    const boardId = await importBoard({ _embedded: {
      schemas: [scalarSchema],
      elements: [{ id: 1, subject: title, ...effort,
        ...Object.fromEntries(Object.keys(scalarSchema).map(key => [key, null])) },
      { id: 2, subject: timestampTitle, customField6: midnight }],
    } });
    checkCard(boardId);
    const response = await request.get(`/api/boards/${boardId}/export/openproject?fields=custom-fields&authToken=${encodeURIComponent(user.token)}`);
    expect(response.status()).toBe(200);
    const exported = await response.json();
    const cleared = exported._embedded.elements.find(item => item.subject === title);
    const timestamp = exported._embedded.elements.find(item => item.subject === timestampTitle);
    expect(cleared).toMatchObject(effort);
    const [schema] = exported._embedded.schemas;
    for (const definition of Object.values(scalarSchema)) {
      const field = Object.keys(schema).find(key => schema[key].name === definition.name);
      expect(schema[field]).toMatchObject(definition);
      expect(cleared[field]).toBeNull();
      if (definition.type === 'DateTime') expect(timestamp[field]).toBe(midnight);
    }
    checkCard(await importBoard(exported));
  } finally {
    db.cleanup({ boardIds });
  }
});

test('OpenProject work package values survive import and export', async ({ request, user }) => {
  const overview = '**Workspace notes**\n\nKeep the rollout schedule current.';
  const source = {
    id: 24, subject: 'OpenProject totals', updatedAt: '2028-02-29T13:14:15.123456+02:00', duration: 'P2D', estimatedTime: 'PT1H1S', remainingTime: 'PT0S', percentageDone: 25,
    _links: {
      budget: { href: '/api/v3/budgets/7', title: 'Operating budget' },
      project: { href: '/api/v3/projects/12', title: 'Delivery' },
      category: { href: '/api/v3/categories/5', title: 'Operations' },
      status: { href: '/api/v3/statuses/4' }, type: { href: '/api/v3/types/2' },
    },
    status: 'In progress', type: 'Feature', position: 137,
    scheduleManually: false, ignoreNonWorkingDays: true,
    startDate: '2028-02-20', dueDate: '2028-03-04',
    derivedStartDate: '2028-02-29', derivedDueDate: '2028-03-02',
    derivedEstimatedTime: 'PT5H30M', derivedRemainingTime: 'PT0S', derivedPercentageDone: 100,
  };
  const imported = await request.post('/api/boards/import/openproject', {
    headers: headers(user.token),
    data: { board: { _links: { self: { title: 'Combined work' } }, description: { raw: overview }, _embedded: { elements: [source] } }, membersMode: 'me' },
  });
  expect(imported.status()).toBe(200);
  const { _id: boardId } = await imported.json();
  expect(boardId).toBeTruthy();
  expect(db.findOne('boards', { _id: boardId }).description).toBe(overview);
  let reimportedBoardId;
  try {
    const card = db.findOne('cards', { boardId, title: source.subject });
    const fields = db.find('customFields', { boardIds: boardId });
    const values = Object.fromEntries(card.customFields.map(({ _id, value }) => [
      fields.find(field => field._id === _id).name, value,
    ]));
    expect(values).toMatchObject({
      'OpenProject backlog position': 137,
      'OpenProject scheduled duration': 'P2D',
      'OpenProject last updated': source.updatedAt,
      'OpenProject budget name': 'Operating budget',
      'OpenProject workspace name': 'Delivery',
      'OpenProject source workspace path': source._links.project.href,
      'OpenProject work package status': 'In progress',
      'OpenProject work package type': 'Feature',
      'OpenProject manual scheduling': false, 'OpenProject allow non-working days': true,
      'Estimated time (hours)': 3601 / 3600, 'Remaining time (hours)': 0, 'Progress (%)': 25,
      'Total estimated time (hours)': 5.5, 'Total remaining time (hours)': 0, 'Total progress (%)': 100,
    });
    expect(card.startAt).toBe('2028-02-20T00:00:00.000Z');
    expect(card.dueAt).toBe('2028-03-04T00:00:00.000Z');
    expect(values['Derived start date']).toBe('2028-02-29T00:00:00.000Z');
    expect(values['Derived due date']).toBe('2028-03-02T00:00:00.000Z');
    db.updateOne('cards', { _id: card._id }, { $set: { modifiedAt: new Date('2029-01-01T00:00:00Z') } });
    expect(db.findOne('lists', { _id: card.listId }).title).toBe('In progress');
    db.updateOne('lists', { _id: card.listId }, { $set: { title: 'This week' } });
    const exported = await request.get(`/api/boards/${boardId}/export/openproject?authToken=${encodeURIComponent(user.token)}`);
    expect(exported.status()).toBe(200);
    const document = await exported.json();
    expect(document.description).toEqual({ raw: overview });
    const { _links, _embedded: { elements } } = document;
    expect(_links.self.title).toBe('Combined work');
    expect(elements).toHaveLength(1);
    expect(elements[0]).toMatchObject({
      scheduleManually: false, ignoreNonWorkingDays: true, duration: 'P2D', updatedAt: source.updatedAt,
      estimatedTime: 'PT3601S', remainingTime: 'PT0S', percentageDone: 25,
      derivedEstimatedTime: 'PT19800S', derivedRemainingTime: 'PT0S', derivedPercentageDone: 100,
      derivedStartDate: '2028-02-29', derivedDueDate: '2028-03-02',
      wekanSourceWorkspace: source._links.project.href,
    });
    expect(elements[0].wekanSourceBacklogPosition ?? elements[0].position).toBe(137);
    expect(elements[0]._links.budget).toEqual({ title: 'Operating budget' });
    expect(elements[0]._links.project).toEqual({ title: 'Delivery' });
    expect(elements[0]._links.status).toEqual({ title: 'In progress' });
    expect(elements[0]._links.type).toEqual({ title: 'Feature' });
    expect(elements[0]._links.category).toEqual({ title: 'Operations' });
    expect(elements[0]._links.categories).toBeUndefined();
    const reimported = await request.post('/api/boards/import/openproject', {
      headers: headers(user.token), data: { board: document, membersMode: 'me' },
    });
    expect(reimported.status()).toBe(200);
    reimportedBoardId = (await reimported.json())._id;
    const restored = db.findOne('cards', { boardId: reimportedBoardId, title: source.subject });
    const position = db.findOne('customFields', { boardIds: reimportedBoardId, name: 'OpenProject backlog position' });
    expect(restored.customFields).toContainEqual({ _id: position._id, value: 137 });
    const workspacePath = db.findOne('customFields', { boardIds: reimportedBoardId, name: 'OpenProject source workspace path' });
    expect(restored.customFields).toContainEqual({ _id: workspacePath._id, value: source._links.project.href });
    const status = db.findOne('customFields', { boardIds: reimportedBoardId, name: 'OpenProject work package status' });
    expect(db.findOne('lists', { _id: restored.listId }).title).toBe('This week');
    expect(restored.customFields).toContainEqual({ _id: status._id, value: 'In progress' });
    const category = db.findOne('customFields', { boardIds: reimportedBoardId, name: 'OpenProject work package category' });
    expect(restored.customFields).toContainEqual({ _id: category._id, value: 'Operations' });
    const restoredBoard = db.findOne('boards', { _id: reimportedBoardId });
    expect(restoredBoard.description).toBe(overview);
    const categoryLabels = restoredBoard.labels.filter(label => restored.labelIds.includes(label._id) &&
      label.name?.includes('Operations'));
    expect(categoryLabels.map(label => label.name)).toEqual(['OpenProject category: Operations']);
    const sameNameTimestamp = db.uid('custom-updated-at');
    db.insertOne('customFields', { _id: sameNameTimestamp, boardIds: [boardId], name: 'OpenProject last updated',
      type: 'text', settings: { openProjectScalarType: 'String' } });
    db.updateOne('cards', { boardId, title: source.subject }, { $push: { customFields: { _id: sameNameTimestamp, value: 'Reviewed separately' } } });
    const datesOnly = await request.get(`/api/boards/${boardId}/export/openproject?authToken=${encodeURIComponent(user.token)}&fields=dates`);
    expect(datesOnly.status()).toBe(200);
    const datesDocument = await datesOnly.json();
    expect(datesDocument.description).toBeUndefined();
    const dates = datesDocument._embedded.elements[0];
    expect(dates.updatedAt).toBe(source.updatedAt);
    expect(datesDocument._embedded.schemas).toBeUndefined();
    expect(dates._links).not.toHaveProperty('budget');
    const customOnly = await request.get(`/api/boards/${boardId}/export/openproject?authToken=${encodeURIComponent(user.token)}&fields=custom-fields`);
    expect(customOnly.status()).toBe(200);
    const customDocument = await customOnly.json();
    const custom = customDocument._embedded.elements[0];
    const [customKey] = Object.entries(customDocument._embedded.schemas[0]).find(([, field]) =>
      field.name === 'OpenProject last updated' && field.type === 'String');
    expect(custom[customKey]).toBe('Reviewed separately');
    expect(custom).not.toHaveProperty('updatedAt');
    expect(custom._links.budget).toEqual({ title: 'Operating budget' });
  } finally {
    const boardIds = [boardId, reimportedBoardId].filter(Boolean);
    db.deleteMany('customFields', { boardIds: { $in: boardIds } });
    db.cleanup({ boardIds });
  }
});

test('OpenProject selective import respects the selected work package fields', async ({ loggedInPage: page }) => {
  const boardIds = [];
  const doc = { _embedded: { elements: [{
    id: 1, subject: 'Scheduling choice', description: { raw: 'Work package text' }, dueDate: '2028-03-04', derivedStartDate: '2028-02-29',
    _links: { type: { title: 'Feature' }, labels: [{ title: 'Source label' }],
      parent: { href: '/api/v3/work_packages/2', displayId: 'SCHED-2' },
      budget: { href: '/api/v3/budgets/1', title: 'Operating budget' },
      projectPhaseDefinition: { href: '/api/v3/project_phase_definitions/2', title: 'Delivery phase' },
      assignee: { href: '/api/v3/users/11', title: 'Source assignee' },
      responsible: { href: '/api/v3/users/12', title: 'Source responsible' },
      author: { href: '/api/v3/users/13', title: 'Source author' } },
    position: 137, displayId: 'SCHED-1', originSource: 'Jira', originId: 'OLD-1',
    duration: 'P2D', derivedEstimatedTime: 'PT2H', readonly: false,
  }, { id: 2, subject: 'Parent package' }] } };
  try {
    for (const field of ['description', 'dates', 'custom-fields', 'people', 'subtasks', 'labels']) {
      const boardId = await page.evaluate(({ doc, field }) => Meteor.callAsync('importBoard', doc,
        { importFields: [field], membersMode: 'me' }, 'openproject'), { doc, field });
      boardIds.push(boardId);
      const card = db.findOne('cards', { boardId, title: 'Scheduling choice' });
      const names = db.find('customFields', { boardIds: boardId }).map(definition => definition.name);
      const parent = db.findOne('cards', { boardId, title: 'Parent package' });
      expect(card.parentId || null).toBe(field === 'subtasks' ? parent._id : null);
      expect(card.description).toBe(field === 'description' ? 'Work package text' : '');
      expect(card.labelIds).toHaveLength(field === 'labels' ? 2 : 0);
      if (['description', 'subtasks', 'labels'].includes(field)) {
        expect(names).toEqual([]);
        continue;
      }
      if (field === 'people') {
        expect(card.assignees).toEqual([card.userId]);
        expect(card.requestedBy).toBe('Source author');
        expect(names.sort()).toEqual(['OpenProject assignee reference', 'OpenProject author name',
          'OpenProject responsible reference', 'OpenProject source author path']);
        continue;
      }
      expect(card.assignees).toEqual([]);
      expect(card.members).toEqual([]);
      expect(card.requestedBy || '').toBe('');
      if (field === 'dates') {
        expect(card.dueAt).toBe('2028-03-04T00:00:00.000Z');
        expect(names).toEqual([]);
      } else {
        expect(card.dueAt ?? null).toBeNull();
        expect(names.sort()).toEqual(['Derived start date', 'OpenProject backlog position', 'OpenProject budget name', 'OpenProject origin identifier', 'OpenProject origin source',
          'OpenProject phase definition name',
          'OpenProject read-only status', 'OpenProject scheduled duration', 'OpenProject source budget path',
          'OpenProject source parent identifier', 'OpenProject source parent path', 'OpenProject source phase definition path',
          'OpenProject work package identifier', 'OpenProject work package type', 'Total estimated time (hours)']);
      }
    }
  } finally {
    for (const boardId of boardIds) db.deleteMany('customFields', { boardIds: boardId });
    db.cleanup({ boardIds });
  }
});

test('Jira and OpenProject export card watchers only with people selected', async ({ request, board, user, user2 }) => {
  const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  db.updateOne('boards', { _id: board.boardId }, { $push: { members: { userId: user2.id, isActive: false } } });
  db.updateOne('cards', { _id: card._id }, { $set: { watchers: [user.id, user2.id, user.id],
    vote: { question: 'Jira votes', public: true, positive: [user.id, user2.id, user.id] } } });
  const token = encodeURIComponent(user.token);
  for (const format of ['jira', 'openproject']) {
    const url = `/api/boards/${board.boardId}/export/${format}?authToken=${token}`;
    for (const fields of ['people', 'description']) {
      const response = await request.get(`${url}&fields=${fields}`);
      expect(response.status()).toBe(200);
      const payload = await response.json();
      const exportedCard = format === 'jira' ? payload.issues.find(issue => issue.fields.summary === card.title)
        : payload._embedded.elements.find(item => item.subject === card.title);
      expect(exportedCard).toBeDefined();
      const watchers = format === 'jira' ? exportedCard.watchers?.watchers
        : exportedCard._embedded?.watchers?.elements;
      if (fields === 'description') expect(watchers).toBeUndefined();
      else expect(watchers).toEqual([format === 'jira' ? { name: user.username } : { login: user.username }]);
      if (format === 'jira' && fields === 'people') {
        expect(exportedCard.fields.votes).toEqual({ votes: 1, voters: [{ name: user.username }] });
      } else if (format === 'jira') expect(exportedCard.fields.votes).toBeUndefined();
      expect(JSON.stringify(payload)).not.toContain(user2.username);
    }
  }
});

test('OpenProject keeps the source parent path when the local parent is renumbered', async ({ request, user }) => {
  const sourcePath = '/api/v3/work_packages/127';
  const source = { _embedded: { elements: [
    { id: 127, subject: 'Source parent' },
    { id: 228, subject: 'Source child', _links: { parent: { href: sourcePath } } },
  ] } };
  const boardIds = [];
  const importBoard = async board => {
    const response = await request.post('/api/boards/import/openproject', {
      headers: headers(user.token), data: { board, membersMode: 'me' },
    });
    expect(response.status()).toBe(200);
    const { _id } = await response.json();
    boardIds.push(_id);
    return _id;
  };
  const checkHierarchy = boardId => {
    const parent = db.findOne('cards', { boardId, title: 'Source parent' });
    const child = db.findOne('cards', { boardId, title: 'Source child' });
    const field = db.findOne('customFields', { boardIds: boardId, name: 'OpenProject source parent path' });
    expect(child.parentId).toBe(parent._id);
    expect(child.customFields).toContainEqual({ _id: field._id, value: sourcePath });
  };
  try {
    const boardId = await importBoard(source);
    checkHierarchy(boardId);
    const response = await request.get(`/api/boards/${boardId}/export/openproject?authToken=${encodeURIComponent(user.token)}`);
    expect(response.status()).toBe(200);
    const exported = await response.json();
    const parent = exported._embedded.elements.find(item => item.subject === 'Source parent');
    const child = exported._embedded.elements.find(item => item.subject === 'Source child');
    expect(parent.id).not.toBe(127);
    expect(child._links.parent.href).toBe(`/api/v3/work_packages/${parent.id}`);
    expect(child.wekanSourceParent).toBe(sourcePath);
    checkHierarchy(await importBoard(exported));
  } finally {
    db.deleteMany('customFields', { boardIds: { $in: boardIds } });
    db.cleanup({ boardIds });
  }
});

test('OpenProject relations survive export and import with their types and direction', async ({ request, board, user }) => {
  const [alpha, beta, gamma] = ['Alpha Card', 'Beta Card', 'Gamma Card']
    .map(title => db.findOne('cards', { boardId: board.boardId, title }));
  db.updateOne('cards', { _id: alpha._id }, { $set: { cardDependencies: [
    { cardId: beta._id, type: 'blocks' }, { cardId: gamma._id, type: 'is-duplicated-by' },
  ] } });
  db.updateOne('cards', { _id: beta._id }, { $set: { cardDependencies: [
    { cardId: alpha._id, type: 'is-blocked-by' }, { cardId: gamma._id, type: 'related-to' },
  ] } });
  const url = `/api/boards/${board.boardId}/export/openproject?authToken=${encodeURIComponent(user.token)}`;
  const response = await request.get(url);
  expect(response.status()).toBe(200);
  const payload = await response.json();
  const relations = payload._embedded.elements.flatMap(item => item._embedded?.relations || []);
  expect(relations).toHaveLength(3);
  expect(relations.map(row => row.type)).toEqual(expect.arrayContaining(['duplicated', 'relates']));
  expect(relations.filter(row => ['blocks', 'blocked'].includes(row.type))).toHaveLength(1);
  const result = await request.post('/api/boards/import/openproject', {
    headers: headers(user.token), data: { board: payload, membersMode: 'me' },
  });
  expect(result.status()).toBe(200);
  const { _id: boardId } = await result.json();
  expect(boardId).toBeTruthy();
  try {
    const [a, b, c] = [alpha, beta, gamma].map(card => db.findOne('cards', { boardId, title: card.title }));
    expect(a.cardDependencies).toContainEqual(expect.objectContaining({ cardId: c._id, type: 'is-duplicated-by' }));
    expect(a.cardDependencies.some(dep => dep.cardId === b._id && dep.type === 'blocks')
      || b.cardDependencies.some(dep => dep.cardId === a._id && dep.type === 'is-blocked-by')).toBe(true);
    expect(b.cardDependencies).toContainEqual(expect.objectContaining({ cardId: c._id, type: 'related-to' }));
  } finally {
    db.cleanup({ boardIds: [boardId] });
  }
});

test('OpenProject milestone dates and target versions survive import and JSON export', async ({ request, user }) => {
  const source = { _embedded: { elements: [
    { id: 1, subject: 'Scheduled milestone', date: '2028-02-29',
      _links: { version: { title: 'Spring' } } },
    { id: 2, subject: 'Unscheduled milestone', date: null, openProjectStatusClosed: true },
    { id: 3, subject: 'Ordinary work', dueDate: '2028-03-01', openProjectStatusClosed: false, _links: {
      observedInVersions: [{ href: '/api/v3/versions/2', title: 'Preview' }], targetVersions: [
      { href: '/api/v3/versions/4' }, { href: '/api/v3/versions/5' },
    ] }, _embedded: { targetVersions: [
      { id: 4, name: 'Spring', status: 'open' }, { id: 5, name: 'Summer', status: 'open' },
    ] } },
  ] } };
  const imported = await request.post('/api/boards/import/openproject', {
    headers: headers(user.token), data: { board: source, membersMode: 'me' },
  });
  expect(imported.status()).toBe(200);
  const { _id: boardId } = await imported.json();
  expect(boardId).toBeTruthy();
  let reimportedId;
  try {
    const marker = db.findOne('customFields', { boardIds: boardId, name: 'OpenProject milestone' });
    expect(marker.type).toBe('checkbox');
    const scheduled = db.findOne('cards', { boardId, title: 'Scheduled milestone' });
    expect(scheduled.dueAt).toBe('2028-02-29T00:00:00.000Z');
    expect(scheduled.customFields).toContainEqual({ _id: marker._id, value: true });
    const response = await request.get(`/api/boards/${boardId}/export/openproject?authToken=${encodeURIComponent(user.token)}`);
    expect(response.status()).toBe(200);
    const { _embedded: { elements } } = await response.json();
    const rows = Object.fromEntries(elements.map(row => [row.subject, row]));
    expect(rows['Scheduled milestone'].date).toBe('2028-02-29');
    expect(rows['Scheduled milestone'].dueDate).toBeUndefined();
    expect(rows['Unscheduled milestone'].date).toBeNull();
    expect(rows['Unscheduled milestone'].wekanDueComplete).toBe(true);
    expect(rows['Ordinary work'].wekanDueComplete).toBe(false);
    const reimported = await request.post('/api/boards/import/openproject', {
      headers: headers(user.token), data: { board: { _embedded: { elements } }, membersMode: 'me' },
    });
    expect(reimported.status()).toBe(200);
    reimportedId = (await reimported.json())._id;
    const complete = db.findOne('cards', { boardId: reimportedId, title: 'Unscheduled milestone' });
    expect(complete.dueComplete).toBe(true);
    expect(complete.dueAt ?? null).toBeNull();
    const datesExcluded = await request.get(`/api/boards/${boardId}/export/openproject?fields=description&authToken=${encodeURIComponent(user.token)}`);
    expect(datesExcluded.status()).toBe(200);
    expect((await datesExcluded.json())._embedded.elements.every(row => !Object.hasOwn(row, 'wekanDueComplete'))).toBe(true);
    expect(rows['Ordinary work'].date).toBeUndefined();
    expect(rows['Ordinary work'].dueDate).toBe('2028-03-01T00:00:00.000Z');
    expect(rows['Ordinary work']._links.targetVersions.map(link => link.title)).toEqual(['Spring', 'Summer']);
    expect(rows['Scheduled milestone']._links.targetVersions).toEqual([rows['Ordinary work']._links.targetVersions[0]]);
    expect(db.find('scrumReleases', { boardId }).map(release => release.name).sort()).toEqual(['Spring', 'Summer']);
    expect(rows['Ordinary work']._links.observedInVersions).toEqual([{ title: 'Preview' }]);
  } finally {
    db.deleteMany('customFields', { boardIds: boardId });
    db.cleanup({ boardIds: [boardId, reimportedId].filter(Boolean) });
  }
});

test('OpenProject public journal changes round-trip through cards', async ({ request, user, loggedInPage: page }) => {
  const source = { id: 1, subject: 'Work package journal', _embedded: { activities: [
    { id: 10, createdAt: '2028-02-29T12:00:00.000Z', details: [{ raw: 'Status changed to Ready' }] },
    { id: 11, internal: true, details: [{ raw: 'Hidden change' }] },
  ] } };
  const response = await request.post('/api/boards/import/openproject', {
    headers: headers(user.token),
    data: { board: { _embedded: { elements: [source] } }, membersMode: 'me' },
  });
  expect(response.status()).toBe(200);
  const { _id: boardId } = await response.json();
  expect(boardId).toBeTruthy();
  let restoredId;
  try {
    const card = db.findOne('cards', { boardId, title: source.subject });
    const notes = db.find('card_comments', { boardId, cardId: card._id });
    expect(notes).toEqual([expect.objectContaining({
      text: '**OpenProject activity**\n\nStatus changed to Ready',
      createdAt: source._embedded.activities[0].createdAt,
      openProjectActivityDetailLengths: ['Status changed to Ready'.length],
    })]);
    const url = `/api/boards/${boardId}/export/openproject?authToken=${encodeURIComponent(user.token)}`;
    const exported = await request.get(url);
    expect(exported.status()).toBe(200);
    const { _embedded: { elements } } = await exported.json();
    expect(elements[0]._embedded.activities).toEqual([expect.objectContaining({
      _type: 'Activity', comment: { raw: '' },
      details: [{ format: 'custom', raw: 'Status changed to Ready' }],
    })]);
    const nativeResponse = await request.get(`/api/boards/${boardId}/export?authToken=${encodeURIComponent(user.token)}`);
    expect(nativeResponse.status()).toBe(200);
    const document = await nativeResponse.json();
    const [backupNote] = document.comments;
    backupNote.openProjectSentCommentId = '123';
    backupNote.jiraCommentDeliveryId = 'old-delivery';
    restoredId = await page.evaluate(input => Meteor.callAsync('importBoard', input, { membersMode: 'me' }, 'wekan'), document);
    const [restoredNote] = db.find('card_comments', { boardId: restoredId });
    expect(restoredNote).toMatchObject({
      openProjectJournal: { id: '10', details: ['Status changed to Ready'] },
      openProjectActivityDetailLengths: ['Status changed to Ready'.length],
    });
    expect(restoredNote).not.toHaveProperty('openProjectSentCommentId');
    expect(restoredNote).not.toHaveProperty('jiraCommentDeliveryId');
    db.updateOne('card_comments', { _id: notes[0]._id }, { $set: { text: 'Edited in WeKan' } });
    const edited = await request.get(url);
    expect(edited.status()).toBe(200);
    const editedPayload = await edited.json();
    const [entry] = editedPayload._embedded.elements[0]._embedded.activities;
    expect(entry).toMatchObject({ _type: 'Activity::Comment', comment: { raw: 'Edited in WeKan' } });
    expect(entry.details).toBeUndefined();
  } finally {
    db.cleanup({ boardIds: [boardId, restoredId].filter(Boolean) });
  }
});

test('External JSON exports follow list, swimlane and card scopes', async ({ page, request, board, user }) => {
  const { loginWithToken, openBoard } = require('../helpers/auth');
  const [alpha, beta, gamma] = ['Alpha Card', 'Beta Card', 'Gamma Card']
    .map(title => db.findOne('cards', { boardId: board.boardId, title }));
  const lane = db.uid('export-lane');
  const emptyList = db.uid('export-empty-list');
  const emptyLane = db.uid('export-empty-lane');
  db.insertOne('swimlanes', { _id: lane, boardId: board.boardId, title: 'Other lane', archived: false, sort: 2 });
  db.insertOne('swimlanes', { _id: emptyLane, boardId: board.boardId, title: 'Empty lane', archived: false, sort: 3 });
  db.insertOne('lists', { _id: emptyList, boardId: board.boardId, title: 'Empty column', archived: false, sort: 9,
    wipLimit: { value: 3, enabled: true, soft: false } });
  db.updateOne('cards', { _id: beta._id }, { $set: { swimlaneId: lane } });
  const modifiedAt = '2028-03-04T13:45:00.000Z';
  const limitedList = db.findOne('lists', { _id: alpha.listId });
  db.updateOne('lists', { _id: alpha.listId }, { $set: { wipLimit: { value: 4, enabled: true, soft: false } } });
  db.updateOne('cards', { _id: alpha._id }, { $set: {
    cardDependencies: [{ cardId: beta._id, type: 'blocks' }], modifiedAt: new Date(modifiedAt),
  } });

  await loginWithToken(page, user.id, user.token);
  await openBoard(page, board.boardId, board.slug);
  await page.evaluate(card => {
    Popup.open('exportCard', { dataContext: card })({
      currentTarget: document.body, target: document.body, preventDefault() {}, stopPropagation() {},
    });
  }, alpha);
  for (const format of ['jira', 'openproject', 'deck', 'kanboard']) {
    const link = page.locator(`.pop-over a[href*="/export/${format}?"]`);
    const cardUrl = new URL(await link.getAttribute('href'), page.url());
    expect(cardUrl.searchParams.get('cardId')).toBe(alpha._id);
    const url = `/api/boards/${board.boardId}/export/${format}?authToken=${encodeURIComponent(user.token)}`;
    for (const [scope, expected] of [
      ['', [alpha.title, beta.title, gamma.title]],
      [`&listId=${beta.listId}`, [beta.title]],
      [`&swimlaneId=${lane}`, [beta.title]],
      [`&cardId=${alpha._id}`, [alpha.title]],
      ['&cardId=missing-card', []],
    ]) {
      const response = await request.get(url + scope);
      expect(response.status()).toBe(200);
      const payload = await response.json();
      const titles = format === 'jira' ? payload.issues.map(row => row.fields.summary)
        : format === 'openproject' ? payload._embedded.elements.map(row => row.subject)
          : format === 'deck' ? payload.stacks.flatMap(stack => stack.cards.map(row => row.title))
            : payload.tasks.map(row => row.title);
      expect(titles.sort()).toEqual([...expected].sort());
      if (format === 'kanboard' && scope === `&cardId=${alpha._id}`) {
        expect(payload.columns).toEqual([{ title: limitedList.title, task_limit: 4 }]);
      }
      if (scope) expect(JSON.stringify(payload)).not.toMatch(/"issuelinks"|"relations"/);
    }
    for (const fields of ['jira', 'openproject'].includes(format) ? ['dates', 'description'] : []) {
      const response = await request.get(`${url}&cardId=${alpha._id}&fields=${fields}`);
      expect(response.status()).toBe(200);
      const payload = await response.json();
      const updated = format === 'jira' ? payload.issues[0].fields.updated : payload._embedded.elements[0].updatedAt;
      expect(updated).toBe(fields === 'dates' ? modifiedAt : undefined);
    }
    expect((await request.get(`${url}&cardId=bad%20id`)).status()).toBe(400);
    if (format === 'kanboard') {
      const emptyColumn = await request.get(`${url}&listId=${emptyList}`);
      expect(emptyColumn.status()).toBe(200);
      expect(await emptyColumn.json()).toMatchObject({
        columns: [{ title: 'Empty column', task_limit: 3 }], tasks: [],
      });
      const emptySwimlane = await request.get(`${url}&swimlaneId=${emptyLane}`);
      expect(emptySwimlane.status()).toBe(200);
      expect(await emptySwimlane.json()).toMatchObject({ swimlanes: [{ name: 'Empty lane' }], tasks: [] });
    }
  }
});

test('OpenProject board JSON preserves planning records with no work package assignments', async ({ request, user, loggedInPage: page }) => {
  const { openBoard } = require('../helpers/auth');
  const boardIds = [];
  const source = { planningCatalogUnavailable: ['sprints'], _embedded: {
    elements: [{ id: 1, subject: 'Unassigned work package' }],
    versions: [{ id: 2, name: 'Unassigned version', status: 'locked', sharing: 'tree' }],
    sprints: [{ id: 3, name: 'Unassigned sprint', _links: {
      status: { href: 'urn:openproject-org:api:v3:sprints:status:in_planning' },
    } }],
  } };
  const importBoard = async document => {
    const response = await request.post('/api/boards/import/openproject', {
      headers: headers(user.token), data: { board: document, membersMode: 'me' },
    });
    expect(response.status()).toBe(200);
    const { _id } = await response.json();
    boardIds.push(_id);
    return _id;
  };
  try {
    const boardId = await importBoard(source);
    const readReport = id => page.evaluate(boardId => Meteor.callAsync('importReportForBoard', boardId), id);
    expect(JSON.stringify(await readReport(boardId))).toContain("did not provide the complete project sprints catalog");
    const board = db.findOne('boards', { _id: boardId });
    const release = db.findOne('scrumReleases', { boardId, name: 'Unassigned version' });
    await openBoard(page, boardId, board.slug);
    await page.locator('.js-toggle-board-view').first().click();
    await page.locator('.pop-over .js-open-sprints-view').click();
    const details = page.locator(`.scrum-release-openproject[data-release-id="${release._id}"]`);
    await expect(details).toContainText('OpenProject');
    await expect(details).toContainText('Status: locked');
    await expect(details).toContainText('Visibility: tree');
    const omittedId = await page.evaluate(document => Meteor.callAsync('importBoard', document,
      { importFields: ['dates'], membersMode: 'me' }, 'openproject'), source);
    boardIds.push(omittedId);
    expect(db.find('scrumSprints', { boardId: omittedId })).toEqual([]);
    expect(db.find('scrumReleases', { boardId: omittedId })).toEqual([]);
    expect(await readReport(omittedId)).toEqual([]);
    const exported = await request.get(`/api/boards/${boardId}/export/openproject?authToken=${encodeURIComponent(user.token)}`);
    expect(exported.status()).toBe(200);
    const restoredId = await importBoard(await exported.json());
    expect(db.find('scrumSprints', { boardId: restoredId }).map(row => row.name)).toEqual(['Unassigned sprint']);
    expect(db.find('scrumReleases', { boardId: restoredId })).toMatchObject([{
      name: 'Unassigned version',
      provenance: { system: 'openproject', openProjectVersionLocked: true, openProjectVersionSharing: 'tree' },
    }]);
    expect(db.findOne('cards', { boardId: restoredId }).scrum?.sprintId).toBeFalsy();
    expect(db.findOne('cards', { boardId: restoredId }).scrum?.releaseId).toBeFalsy();
  } finally {
    for (const boardId of boardIds) {
      db.deleteMany('scrumSprints', { boardId });
      db.deleteMany('scrumReleases', { boardId });
    }
    db.cleanup({ boardIds });
  }
});


const westernTimeZoneTest = test.extend({ timezoneId: 'America/Los_Angeles' });
test('OpenProject same-name choice fields keep separate catalogs in a board JSON round trip', async ({ request, user }) => {
  const choices = {
    customField7: { href: '/api/v3/custom_options/23', title: 'Steel' },
    customField8: { href: '/api/v3/versions/71', title: 'Next' },
  };
  const additional = {
    customField7: { href: '/api/v3/custom_options/24', title: 'Copper' },
    customField8: { href: '/api/v3/versions/72', title: 'Later' },
  };
  const title = 'Separate catalog choices';
  const source = { _embedded: { schemas: [{
    customField7: { name: 'Material', type: 'CustomOption' },
    customField8: { name: 'Version', type: 'Version' },
  }], customFieldCatalogs: Object.fromEntries(Object.keys(choices).map(key => [key,
    [choices[key], additional[key]].map(self => ({ _links: { self } }))])),
  elements: [{ id: 1, subject: title, _links: choices }] } };
  const boardIds = [];
  const importBoard = async board => {
    const response = await request.post('/api/boards/import/openproject', {
      headers: headers(user.token), data: { board, membersMode: 'me' },
    });
    expect(response.status()).toBe(200);
    const { _id } = await response.json();
    boardIds.push(_id);
    return _id;
  };
  try {
    const boardId = await importBoard(source);
    db.updateOne('customFields', { boardIds: boardId, name: 'Version' }, { $set: { name: 'Material' } });
    const response = await request.get(`/api/boards/${boardId}/export/openproject?fields=custom-fields&authToken=${encodeURIComponent(user.token)}`);
    expect(response.status(), response.ok() ? undefined : await response.text()).toBe(200);
    const exported = await response.json();
    const [schema] = exported._embedded.schemas;
    expect(new Set(Object.values(schema).map(field => field.name)).size).toBe(2);
    const copy = await importBoard(exported);
    const card = db.findOne('cards', { boardId: copy, title });
    for (const [sourceKey, { type }] of Object.entries(source._embedded.schemas[0])) {
      const [key, { name }] = Object.entries(schema).find(([, entry]) => entry.type === type);
      expect(exported._embedded.elements[0]._links[key]).toEqual(choices[sourceKey]);
      expect(exported._embedded.customFieldCatalogs[key]).toHaveLength(2);
      const field = db.findOne('customFields', { boardIds: copy, name });
      const options = field.settings.dropdownItems;
      expect(options.map(option => option.openProjectHref)).toEqual([choices[sourceKey].href, additional[sourceKey].href]);
      expect(card.customFields).toContainEqual({ _id: field._id, value: options[0]._id });
    }
  } finally {
    db.deleteMany('customFields', { boardIds: { $in: boardIds } });
    db.cleanup({ boardIds });
  }
});

test('OpenProject scoped import saves undated completion with Dates selected', async ({ loggedInPage: page, board }) => {
  const scope = { boardId: board.boardId, listId: board.listIds[0] };
  const importStatus = (subject, fields, complete, viaApi) => {
    const source = { _embedded: { elements: [{ id: 1, subject, openProjectStatusClosed: complete }] } };
    const document = viaApi ? { scopedApiSource: 'openproject', scopedApiDocument: source } : source;
    return page.evaluate(({ scope, fields, document }) => Meteor.callAsync('importScoped', scope, document, fields),
      { scope, fields, document });
  };
  for (const [title, fields, complete, viaApi] of [
    ['Closed JSON issue', ['dates'], true, false],
    ['Closed API issue', ['dates'], true, true],
    ['Open without a due date', ['dates'], false, true],
    ['Dates excluded', ['description'], true, true],
  ]) {
    expect(await importStatus(title, fields, complete, viaApi)).toMatchObject({ cards: 1 });
    const card = db.findOne('cards', { boardId: board.boardId, title });
    expect(card.dueComplete === true).toBe(complete && fields.includes('dates'));
    expect(card.dueAt).toBeFalsy();
  }
});

test('OpenProject scoped import keeps same-name scalar fields with different types', async ({ loggedInPage: page, board }) => {
  const name = 'Scoped review date';
  const nativeId = db.uid('scoped-text');
  const scope = { boardId: board.boardId, listId: board.listIds[0] };
  db.insertOne('customFields', { _id: nativeId, boardIds: [board.boardId], name, type: 'text' });
  const runImport = (type, value, subject) => page.evaluate(({ scope, source }) =>
    Meteor.callAsync('importScoped', scope, source, ['custom-fields']), { scope, source: { _embedded: {
      schemas: [{ customField7: { name, type } }], elements: [{ id: 1, subject, customField7: value }],
    } } });
  const updatedAt = '2028-02-29T04:05:06.123456+02:00';
  const sourceTimestampName = 'OpenProject last updated';
  try {
    expect(await runImport('Date', '2028-02-29', 'Day first')).toMatchObject({ cards: 1 });
    expect(await runImport('DateTime', '2028-02-29T00:00:00.000Z', 'Timestamp')).toMatchObject({ cards: 1 });
    expect(await runImport('Date', '2028-03-01', 'Day again')).toMatchObject({ cards: 1 });
    const fields = db.find('customFields', { boardIds: board.boardId, name });
    expect(fields).toHaveLength(3);
    const day = fields.find(field => field.settings?.openProjectDateOnly);
    const timestamp = fields.find(field => field.settings?.openProjectScalarType === 'DateTime');
    for (const [title, id, value] of [
      ['Day first', day._id, '2028-02-29T00:00:00.000Z'], ['Day again', day._id, '2028-03-01T00:00:00.000Z'],
      ['Timestamp', timestamp._id, '2028-02-29T00:00:00.000Z'],
    ]) {
      expect(db.findOne('cards', { boardId: board.boardId, title }).customFields).toEqual([{ _id: id, value }]);
    }
    const source = { _embedded: { elements: [{ id: 2, subject: 'Dates only', updatedAt }] } };
    expect(await page.evaluate(({ scope, source }) =>
      Meteor.callAsync('importScoped', scope, source, ['dates']), { scope, source })).toMatchObject({ cards: 1 });
    const sourceTimestamp = db.findOne('customFields', { boardIds: board.boardId, name: sourceTimestampName });
    expect(db.findOne('cards', { boardId: board.boardId, title: 'Dates only' }).customFields)
      .toEqual([{ _id: sourceTimestamp._id, value: updatedAt }]);
    source._embedded.elements[0].subject = 'Custom fields only';
    expect(await page.evaluate(({ scope, source }) =>
      Meteor.callAsync('importScoped', scope, source, ['custom-fields']), { scope, source })).toMatchObject({ cards: 1 });
    expect(db.findOne('cards', { boardId: board.boardId, title: 'Custom fields only' }).customFields || []).toEqual([]);
  } finally {
    db.deleteMany('customFields', { boardIds: board.boardId, name: { $in: [name, sourceTimestampName] } });
  }
});

test('OpenProject scoped import restores and merges unselected list and version catalogs', async ({ loggedInPage: page, board }) => {
  const scope = { boardId: board.boardId, listId: board.listIds[0] };
  const option = (href, title) => ({ _links: { self: { href, title } } });
  const source = { _embedded: { schemas: [{
    customField7: { name: 'Material', type: 'CustomOption' },
    customField8: { name: 'Versions', type: '[]Version' },
  }], customFieldCatalogs: {
    customField7: [option('/api/v3/custom_options/23', 'Steel')],
    customField8: [option('/api/v3/versions/71', 'Next')],
  }, elements: [] } };
  const runImport = (document = source) => page.evaluate(({ scope, source }) =>
    Meteor.callAsync('importScoped', scope, source, ['custom-fields']), { scope, source: document });
  const field = name => db.findOne('customFields', { boardIds: board.boardId, name });
  try {
    expect(await runImport()).toMatchObject({ cards: 0 });
    const material = field('Material');
    const versions = field('Versions');
    source._embedded.customFieldCatalogs.customField7.push(option('/api/v3/custom_options/24', 'Copper'));
    source._embedded.customFieldCatalogs.customField8.push(option('/api/v3/versions/72', 'Later'));
    expect(await runImport()).toMatchObject({ cards: 0 });
    expect(await runImport()).toMatchObject({ cards: 0 });
    const materialItems = field('Material').settings.dropdownItems;
    const versionItems = field('Versions').settings.dropdownItems;
    expect(materialItems[0]).toEqual(material.settings.dropdownItems[0]);
    expect(versionItems[0]).toEqual(versions.settings.dropdownItems[0]);
    expect(materialItems.map(item => item.name)).toEqual(['Steel', 'Copper']);
    expect(versionItems.map(item => item.name)).toEqual(['Next', 'Later']);
    source._embedded.elements = [{ id: 1, subject: 'Scoped catalog choices', _links: {
      customField7: { href: '/api/v3/custom_options/24' }, customField8: [{ href: '/api/v3/versions/72' }],
    } }];
    expect(await runImport()).toMatchObject({ cards: 1 });
    expect(db.findOne('cards', { boardId: board.boardId, title: 'Scoped catalog choices' }).customFields)
      .toEqual(expect.arrayContaining([{ _id: material._id, value: materialItems[1]._id },
        { _id: versions._id, value: [versionItems[1]._id] }]));
    const sameNameVersion = { _embedded: {
      schemas: [{ customField7: { name: 'Material', type: 'Version' } }],
      customFieldCatalogs: { customField7: [option('/api/v3/versions/71', 'Next')] },
      elements: [{ id: 2, subject: 'Same-name version', _links: { customField7: { href: '/api/v3/versions/71' } } }],
    } };
    expect(await runImport(sameNameVersion)).toMatchObject({ cards: 1 });
    const repeated = { ...sameNameVersion, _embedded: { ...sameNameVersion._embedded, elements: [] } };
    expect(await runImport(repeated)).toMatchObject({ cards: 0 });
    const sameNameFields = db.find('customFields', { boardIds: board.boardId, name: 'Material' });
    expect(sameNameFields).toHaveLength(2);
    const version = sameNameFields.find(field => field._id !== material._id);
    expect(version.settings.dropdownItems.map(item => item.openProjectHref)).toEqual(['/api/v3/versions/71']);
    expect(db.findOne('cards', { boardId: board.boardId, title: 'Same-name version' }).customFields)
      .toEqual([{ _id: version._id, value: version.settings.dropdownItems[0]._id }]);
  } finally {
    db.deleteMany('customFields', { boardIds: board.boardId, name: { $in: ['Material', 'Versions'] } });
  }
});

westernTimeZoneTest('OpenProject import resolves custom fields with the same display name', async ({ request, user, loggedInPage, board: destination }) => {
  const numeric = '/api/v3/work_packages/schemas/1-2';
  const date = '/api/v3/work_packages/schemas/1-3';
  const auditNotes = '**Reviewed**\n\n- First check\n- Second check';
  const reviewUrl = 'https://example.test/review?check=1#notes';
  const selectionWeight = '16.70000000000000000001';
  const source = { _embedded: {
    customFieldCatalogs: { customField11: [{ label: 'Low', weight: '1',
      _links: { self: { href: '/api/v3/custom_field_items/31' }, parent: { href: '/api/v3/custom_field_items/30' } } }] },
    customFieldItems: [{ weight: selectionWeight, _links: { self: { href: '/api/v3/custom_field_items/30' } } }],
    schemas: [
      { _links: { self: { href: numeric } }, customField7: { name: 'Review example', type: 'Integer' },
        customComment7: { name: 'Review explanation', type: 'String' },
        customField9: { name: 'Reviewers', type: '[]User' }, customField10: { name: 'Lead reviewer', type: 'User' },
        customField11: { name: 'Impact', type: 'CustomField::Hierarchy::Item' }, customField12: { name: 'Audit notes', type: 'Formattable' },
        customField13: { name: 'Review link', type: 'Link' },
        customField14: { name: 'Confidence', type: 'Float' }, customField15: { name: 'Approved', type: 'Boolean' },
        customField16: { name: 'Reference code', type: 'String' } },
      { _links: { self: { href: date } }, customField8: { name: 'Review example', type: 'Date' } },
    ],
    elements: [
      { id: 1, subject: 'Numeric schema', customField7: 3, customComment7: 'Checked by QA',
        customField13: reviewUrl, customField14: 1.25, customField15: false, customField16: '0042',
        customField12: { raw: auditNotes, format: 'markdown', html: '<p>Ignored rendering</p>' }, _links: {
        schema: { href: numeric }, customField11: { title: 'High (16.7)', href: '/api/v3/custom_field_items/30' },
        customField10: { title: 'Doe, Jane', href: '/api/v3/placeholder_users/1' }, customField9: [{ title: 'Doe, Jane', href: '/api/v3/users/1' }, { title: 'Doe, Jane', href: '/api/v3/groups/2' }],
      } },
      { id: 2, subject: 'Date schema', customField8: '2028-02-29', _links: { schema: { href: date } } },
      { id: 3, subject: 'Empty rich text', customField12: { raw: '' }, _links: { schema: { href: numeric } } },
    ],
  } };
  const response = await request.post('/api/boards/import/openproject', {
    headers: headers(user.token), data: { board: source, membersMode: 'me' },
  });
  expect(response.status()).toBe(200);
  const { _id: boardId } = await response.json();
  try {
    const fields = db.find('customFields', { boardIds: boardId });
    const effort = fields.find(field => field.name === 'Review example (customField7)');
    const review = fields.find(field => field.name === 'Review example (customField8)');
    const notes = fields.find(field => field.name === 'Audit notes');
    const reviewLink = fields.find(field => field.name === 'Review link');
    expect(reviewLink.settings.openProjectLink).toBe(true);
    expect(notes.settings.openProjectFormattable).toBe(true);
    expect(effort.type).toBe('number');
    expect(effort.settings.openProjectScalarType).toBe('Integer');
    expect(review.type).toBe('date');
    expect(review.settings.openProjectDateOnly).toBe(true);
    const numericCard = db.findOne('cards', { boardId, title: 'Numeric schema' });
    expect(numericCard.customFields).toContainEqual({ _id: notes._id, value: auditNotes });
    expect(numericCard.customFields).toContainEqual({ _id: effort._id, value: 3 });
    const reviewers = fields.find(field => field.name === 'Reviewers');
    expect(reviewers.type).toBe('dropdownMultiSelect');
    const lead = fields.find(field => field.name === 'Lead reviewer');
    expect(lead.type).toBe('dropdown');
    expect(numericCard.customFields).toContainEqual({ _id: lead._id, value: lead.settings.dropdownItems[0]._id });
    expect(reviewers.settings.dropdownItems.map(item => item.name)).toEqual(['Doe, Jane', 'Doe, Jane']);
    expect(numericCard.customFields).toContainEqual({
      _id: reviewers._id, value: reviewers.settings.dropdownItems.map(item => item._id),
    });
    const exported = await request.get(`/api/boards/${boardId}/export/openproject?authToken=${encodeURIComponent(user.token)}`);
    expect(exported.status()).toBe(200);
    const document = await exported.json();
    const [schema] = document._embedded.schemas;
    const reviewersKey = Object.keys(schema).find(key => schema[key].name === 'Reviewers');
    const leadKey = Object.keys(schema).find(key => schema[key].name === 'Lead reviewer');
    const dayKey = Object.keys(schema).find(key => schema[key].name === 'Review example (customField8)');
    expect(schema[dayKey].type).toBe('Date');
    expect(document._embedded.elements.find(item => item.subject === 'Date schema')[dayKey]).toBe('2028-02-29');
    const exportedCard = document._embedded.elements.find(item => item.subject === 'Numeric schema');
    expect(exportedCard._links[reviewersKey]).toEqual([
      { title: 'Doe, Jane', href: '/api/v3/users/1' }, { title: 'Doe, Jane', href: '/api/v3/groups/2' },
    ]);
    for (const [name, type, value] of [
      ['Review example (customField7)', 'Integer', 3], ['Confidence', 'Float', 1.25], ['Approved', 'Boolean', false],
      ['Reference code', 'String', '0042'],
    ]) {
      const fieldKey = Object.keys(schema).find(key => schema[key].name === name);
      expect(schema[fieldKey].type).toBe(type);
      expect(exportedCard[fieldKey]).toBe(value);
    }
    const effortKey = Object.keys(schema).find(key => schema[key].name === 'Review example (customField7)');
    const commentKey = effortKey.replace('Field', 'Comment');
    expect(schema[commentKey]).toEqual({ name: 'Review explanation', type: 'String' });
    expect(exportedCard[commentKey]).toBe('Checked by QA');
    const linkKey = Object.keys(schema).find(key => schema[key].name === 'Review link');
    expect(schema[linkKey].type).toBe('Link');
    expect(exportedCard[linkKey]).toBe(reviewUrl);
    const notesKey = Object.keys(schema).find(key => schema[key].name === 'Audit notes');
    expect(schema[notesKey].type).toBe('Formattable');
    expect(exportedCard[notesKey]).toEqual({ raw: auditNotes });
    const emptyCard = db.findOne('cards', { boardId, title: 'Empty rich text' });
    expect(emptyCard.customFields).toContainEqual({ _id: notes._id, value: '' });
    expect(document._embedded.elements.find(item => item.subject === 'Empty rich text')[notesKey]).toEqual({ raw: '' });
    const impact = fields.find(field => field.name === 'Impact');
    expect(impact.settings.dropdownItems.map(item => item.name)).toEqual(['High (16.7)', 'Low (1)']);
    const impactKey = Object.keys(schema).find(key => schema[key].name === 'Impact');
    expect(document._embedded.customFieldCatalogs[impactKey].map(item => item.label)).toEqual(['High (16.7)', 'Low']);
    const withoutCards = { ...document, _embedded: { ...document._embedded, elements: [] } };
    const emptyImport = await request.post('/api/boards/import/openproject', {
      headers: headers(user.token), data: { board: withoutCards, membersMode: 'me' },
    });
    expect(emptyImport.status()).toBe(200);
    const emptyBoardId = (await emptyImport.json())._id;
    try {
      expect(db.find('cards', { boardId: emptyBoardId })).toEqual([]);
      const field = db.findOne('customFields', { boardIds: emptyBoardId, name: 'Impact' });
      expect(field.settings.dropdownItems.map(item => item.name)).toEqual(['High (16.7)', 'Low (1)']);
      const emptyExport = await request.get(`/api/boards/${emptyBoardId}/export/openproject?authToken=${encodeURIComponent(user.token)}`);
      expect(emptyExport.status()).toBe(200);
      const emptyDocument = await emptyExport.json();
      expect(emptyDocument._embedded.elements).toEqual([]);
      expect(Object.values(emptyDocument._embedded.customFieldCatalogs)[0]).toHaveLength(2);
    } finally {
      db.deleteMany('customFields', { boardIds: emptyBoardId });
      db.cleanup({ boardIds: [emptyBoardId] });
    }
    const reimport = await request.post('/api/boards/import/openproject', {
      headers: headers(user.token), data: { board: document, membersMode: 'me' },
    });
    expect(reimport.status()).toBe(200);
    const reimportedBoardId = (await reimport.json())._id;
    try {
      const field = db.findOne('customFields', { boardIds: reimportedBoardId, name: 'Impact' });
      expect(field.settings.dropdownItems.map(item => item.name)).toEqual(['High (16.7)', 'Low (1)']);
    } finally {
      db.deleteMany('customFields', { boardIds: reimportedBoardId });
      db.cleanup({ boardIds: [reimportedBoardId] });
    }
    expect(document._embedded.customFieldItems[0].weight).toBe(selectionWeight);
    expect(exportedCard._links[impactKey]).toEqual({ title: 'High (16.7)', href: '/api/v3/custom_field_items/30' });
    expect(exportedCard._links[leadKey]).toEqual({ title: 'Doe, Jane', href: '/api/v3/placeholder_users/1' });
    const withoutPeople = await request.get(`/api/boards/${boardId}/export/openproject?authToken=${encodeURIComponent(user.token)}&fields=custom-fields`);
    expect(withoutPeople.status()).toBe(200);
    const limited = await withoutPeople.json();
    expect(limited._embedded.schemas[0][leadKey].type).toBe('User');
    expect(limited._embedded.schemas[0][reviewersKey].type).toBe('[]User');
    expect(limited._embedded.elements.find(item => item.subject === 'Numeric schema')._links[reviewersKey])
      .toEqual([{ title: 'Doe, Jane' }, { title: 'Doe, Jane' }]);
    expect(limited._embedded.elements.find(item => item.subject === 'Numeric schema')._links[leadKey]).toEqual({ title: 'Doe, Jane' });
    expect(db.findOne('cards', { boardId, title: 'Date schema' }).customFields)
      .toContainEqual({ _id: review._id, value: '2028-02-29T00:00:00.000Z' });
    const { openBoard } = require('../helpers/auth');
    const BoardPage = require('../pages/BoardPage');
    const CardPage = require('../pages/CardPage');
    const board = db.findOne('boards', { _id: boardId });
    await openBoard(loggedInPage, boardId, board.slug);
    await new BoardPage(loggedInPage).clickCard(numericCard.listId, numericCard.title);
    const cardPage = new CardPage(loggedInPage);
    await cardPage.waitForOpen();
    const notesField = cardPage.root.locator('.card-details-item-customfield').filter({ hasText: 'Audit notes' });
    await notesField.locator('a.js-edit-card-custom-field-value').click();
    const noteEditor = notesField.locator('textarea');
    await expect(noteEditor).toHaveValue(auditNotes);
    const editedNotes = auditNotes + '\n- Third check';
    await noteEditor.fill(editedNotes);
    await notesField.locator('button[type="submit"]').click();
    await expect.poll(() => db.getCard(numericCard._id).customFields.find(field => field._id === notes._id).value)
      .toBe(editedNotes);
    const editedExport = await request.get(`/api/boards/${boardId}/export/openproject?authToken=${encodeURIComponent(user.token)}`);
    expect(editedExport.status()).toBe(200);
    expect((await editedExport.json())._embedded.elements.find(item => item.subject === 'Numeric schema')[notesKey])
      .toEqual({ raw: editedNotes });
    const hierarchyPicker = cardPage.root.locator('.card-details-item-customfield').filter({ hasText: 'Impact' });
    await hierarchyPicker.locator('a.js-edit-card-custom-field-value').click();
    await expect(hierarchyPicker.locator('option')).toHaveText([/./, 'High (16.7)', '↳ Low (1)']);
    await hierarchyPicker.locator('.js-close-inlined-form').click();
    const picker = cardPage.root.locator('.card-details-item-customfield').filter({ hasText: 'Reviewers' });
    await picker.locator('a.js-edit-card-custom-field-value').click();
    await expect(picker.locator('.js-card-customfield-dropdown-multi-item')).toHaveText([
      'Doe, Jane (#1)', 'Doe, Jane (#2)',
    ]);

    const scopedSource = { ...source, _embedded: { ...source._embedded, elements: [{
      id: 3, subject: 'Scoped reviewer', _links: { schema: { href: numeric },
        customField9: [{ title: 'Doe, Jane', href: '/api/v3/groups/2' }] },
    }, {
      id: 4, subject: 'Unknown reviewer', _links: { schema: { href: numeric },
        customField9: [{ title: 'Doe, Jane', href: '/api/v3/users/99' }] },
    }] } };
    const scope = { boardId, listId: numericCard.listId };
    expect(await loggedInPage.evaluate(({ scope, scopedSource }) =>
      Meteor.callAsync('importScoped', scope, scopedSource, ['custom-fields']), { scope, scopedSource }))
      .toMatchObject({ cards: 2, warnings: 1 });
    const warning = db.findOne('recoveryEvents', {
      boardIds: boardId, source: 'import:openproject', type: 'import-completed-with-warnings',
    });
    expect(warning.detail).toContain('The destination board lacked 1 of the selected dropdown options.');
    const scopedCard = db.findOne('cards', { boardId, title: 'Scoped reviewer' });
    expect(scopedCard.customFields).toContainEqual({ _id: reviewers._id, value: [
      reviewers.settings.dropdownItems.find(item => item.openProjectHref === '/api/v3/groups/2')._id,
    ] });
    const emptyScope = { boardId: destination.boardId, listId: destination.listIds[0] };
    const catalogOnly = { ...document, _embedded: { ...document._embedded, elements: [] } };
    expect(await loggedInPage.evaluate(({ emptyScope, catalogOnly }) =>
      Meteor.callAsync('importScoped', emptyScope, catalogOnly, ['custom-fields']), { emptyScope, catalogOnly }))
      .toMatchObject({ cards: 0 });
    const destinationHierarchy = db.findOne('customFields', { boardIds: destination.boardId, name: 'Impact' });
    expect(destinationHierarchy.settings.dropdownItems.map(item => item.name)).toEqual(['High (16.7)', 'Low (1)']);
    const expandedCatalog = structuredClone(catalogOnly);
    expandedCatalog._embedded.customFieldItems[0].weight = '17.75';
    expandedCatalog._embedded.customFieldCatalogs[impactKey].push({
      label: 'New option', weight: null, _links: { self: { href: '/api/v3/custom_field_items/32' } },
    });
    try {
      for (let attempt = 0; attempt < 2; attempt++) {
        expect(await loggedInPage.evaluate(({ emptyScope, expandedCatalog }) =>
          Meteor.callAsync('importScoped', emptyScope, expandedCatalog, ['custom-fields']), { emptyScope, expandedCatalog }))
          .toMatchObject({ cards: 0 });
      }
      const updatedHierarchy = db.findOne('customFields', { _id: destinationHierarchy._id });
      expect(updatedHierarchy.settings.dropdownItems.slice(0, 2)).toEqual([
        { ...destinationHierarchy.settings.dropdownItems[0], openProjectWeight: '17.75' },
        destinationHierarchy.settings.dropdownItems[1],
      ]);
      expect(updatedHierarchy.settings.dropdownItems.slice(2).map(item => item.name)).toEqual(['New option']);
      expandedCatalog._embedded.customFieldItems[0].weight = null;
      expect(await loggedInPage.evaluate(({ emptyScope, expandedCatalog }) =>
        Meteor.callAsync('importScoped', emptyScope, expandedCatalog, ['custom-fields']), { emptyScope, expandedCatalog }))
        .toMatchObject({ cards: 0 });
      const unweighted = db.findOne('customFields', { _id: destinationHierarchy._id }).settings.dropdownItems[0];
      expect(unweighted._id).toBe(destinationHierarchy.settings.dropdownItems[0]._id);
      expect(unweighted.openProjectWeight).toBeUndefined();
      expect(unweighted.openProjectUnweighted).toBe(true);
    } finally {
      db.deleteMany('customFields', { _id: destinationHierarchy._id });
    }
    const destinationFieldId = 'openproject-reviewers-' + destination.boardId;
    db.insertOne('customFields', {
      ...reviewers, _id: destinationFieldId, boardIds: [destination.boardId],
      settings: { dropdownItems: reviewers.settings.dropdownItems.slice().reverse()
        .map((option, index) => ({ ...option, _id: 'remote-' + index })) },
    });
    try {
      const copy = await request.post(`/api/boards/${boardId}/lists/${scopedCard.listId}/cards/${scopedCard._id}/copy`, {
        headers: headers(user.token),
        data: { toBoardId: destination.boardId, toSwimlaneId: destination.swimlaneId, toListId: destination.listIds[0] },
      });
      expect(copy.status()).toBe(200);
      const copied = db.getCard((await copy.json())._id);
      expect(copied.customFields).toContainEqual({ _id: destinationFieldId, value: ['remote-0'] });
    } finally {
      db.deleteMany('customFields', { _id: destinationFieldId });
    }
    const unknownReviewer = db.findOne('cards', { boardId, title: 'Unknown reviewer' });
    expect(unknownReviewer.customFields).toContainEqual({ _id: reviewers._id, value: [] });

    await openBoard(loggedInPage, boardId, board.slug);
    const dateCard = db.findOne('cards', { boardId, title: 'Date schema' });
    await new BoardPage(loggedInPage).clickCard(dateCard.listId, dateCard.title);
    await cardPage.waitForOpen();
    const dateField = cardPage.root.locator('.card-details-item-customfield').filter({ hasText: 'Review example (customField8)' });
    await expect(dateField.locator('time')).toHaveAttribute('datetime', '2028-02-29');
    await dateField.locator('.js-edit-date').click();
    const editor = loggedInPage.locator('.custom-field-date-editor');
    await expect(editor.locator('[name="date"]')).toHaveValue('2028-02-29');
    await expect(editor.locator('[name="time"]')).toHaveCount(0);
    await editor.locator('.js-calendar-next').click();
    await editor.locator('.js-calendar-day[data-date="2028-03-01"]').click();
    await editor.locator('button[type="submit"]').click();
    await expect.poll(() => db.getCard(dateCard._id).customFields[0].value).toBe('2028-03-01T00:00:00.000Z');
    const updatedDates = await request.get(`/api/boards/${boardId}/export/openproject?authToken=${encodeURIComponent(user.token)}`);
    expect(updatedDates.status(), await updatedDates.text()).toBe(200);
    expect((await updatedDates.json())._embedded.elements.find(item => item.subject === 'Date schema')[dayKey])
      .toBe('2028-03-01');
  } finally {
    db.deleteMany('customFields', { boardIds: boardId });
    db.cleanup({ boardIds: [boardId] });
  }
});

test('MeisterTask API imports retain the section, due date, completion and logged hours', async ({ loggedInPage: page, board, request, user }) => {
  const name = 'MeisterTask release notes';
  const data = { meistertask: true, project: { id: 8, name },
    sections: [{ id: 20, name: 'Release Review', project_id: 8 }],
    people: [{ id: 31, name: 'Taylor Example' }],
    workIntervals: [{ id: 1, task_id: 30, project_id: 8, person_id: 31,
      started_at: '2028-04-04T23:30:00-03:00', finished_at: '2028-04-05T00:00:00-03:00' }],
    tasks: [{ id: 30, name, section_id: 20, project_id: 8, status: 2, notes: 'Review complete.',
      tracked_time: 1800, due: '2028-04-04T17:00:00+02:00',
      labels: [{ id: 8, project_id: 8, name: 'Release', color: '47cc8a' }] }],
  };
  const preview = fields => page.evaluate(({ data, fields }) => Meteor.callAsync('importBoard', data,
    { previewPeople: true, importFields: fields }, 'meistertaskapi', null), { data, fields });
  expect(await preview(['dates', 'people'])).toEqual([{ key: 'Taylor Example', name: 'Taylor Example' }]);
  expect(await preview(['dates'])).toEqual([]);
  const response = await request.post('/api/boards/import/meistertaskapi', {
    headers: headers(user.token), data: { board: data },
  });
  expect(response.status()).toBe(200);
  const { _id } = await response.json();
  expect(_id).toBeTruthy();
  const assertCard = boardId => {
    const card = db.findOne('cards', { boardId, title: name });
    expect(card).toMatchObject({ description: 'Review complete.', dueComplete: true,
      dueAt: '2028-04-04T15:00:00.000Z', spentTime: 0.5 });
    const label = db.findOne('boards', { _id: boardId }).labels.find(label => card.labelIds.includes(label._id));
    expect(label).toMatchObject({ name: 'Release', color: '#47cc8a' });
    const entries = db.find('timeEntries', { boardId, cardId: card._id });
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ date: '2028-04-04', hours: 0.5, source: 'manual' });
    return card;
  };
  try {
    expect(db.findOne('lists', { _id: assertCard(_id).listId }).title).toBe('Release Review');
    const scope = { boardId: board.boardId, listId: board.listIds[0] };
    const imported = await page.evaluate(({ scope, source }) => Meteor.callAsync('importScoped', scope,
      { scopedApiSource: 'meistertaskapi', scopedApiDocument: source }, ['description', 'dates', 'labels']),
    { scope, source: data });
    expect(imported).toMatchObject({ cards: 1 });
    expect(db.findOne('lists', { _id: assertCard(board.boardId).listId }).title).toBe('Release Review');
  } finally {
    db.deleteMany('timeEntries', { boardId: { $in: [_id, board.boardId] } });
    db.cleanup({ boardIds: [_id] });
  }
});

test('Quire API project and scoped imports preserve task details, comments and worklogs', async ({ loggedInPage: page, board, request, user }) => {
  const project = { oid: 'Project_1', id: 'release-notes', name: 'Quire release notes' };
  const attachmentUrl = 'https://quire.io/att/Ta/Folder_1/File_1/notes%20final.pdf';
  const data = { quire: true, project, tasks: [
    { oid: 'Root_1', id: 8, name: 'Review', parentOid: null,
      description: 'Review release notes', status: { name: 'Done', value: 110 }, tags: [{ name: 'Release' }] },
    { oid: 'Child_1', id: 12, name: 'Read changelog', parentOid: 'Root_1',
      status: { name: 'Open', value: 0 }, due: '2028-04-04', predecessorRefs: [{ oid: 'Root_1' }],
      description: 'Read the source notes.', attachments: [{ url: attachmentUrl }],
      comments: [{ oid: 'Comment_1', description: '**Notes reviewed**', createdAt: '2028-04-04T10:00:00Z',
        createdBy: { name: 'Casey' } }],
      timelogs: [{ start: '2028-04-04T23:30:00-03:00', end: '2028-04-05T00:00:00-03:00',
        user: { oid: 'User_1', name: 'Casey' }, note: 'Checked the migration notes' }] },
  ] };
  const response = await request.post('/api/boards/import/quireapi', {
    headers: headers(user.token), data: { board: data },
  });
  expect(response.status()).toBe(200);
  const { _id } = await response.json();
  expect(_id).toBeTruthy();
  const assertCards = boardId => {
    const parent = db.findOne('cards', { boardId, title: 'Review' });
    const child = db.findOne('cards', { boardId, title: 'Read changelog' });
    expect(parent.dueComplete).toBe(true);
    expect(child.parentId).toBe(parent._id);
    expect(child.dueComplete).toBe(false);
    const [comment] = db.find('card_comments', { boardId, cardId: child._id });
    expect(comment.text).toContain('**Notes reviewed**');
    expect(comment.createdAt).toBe('2028-04-04T10:00:00.000Z');
    expect(child.spentTime).toBe(0.5);
    expect(child.description).toBe('Read the source notes.\n\n' + attachmentUrl);
    const entries = db.find('timeEntries', { boardId, cardId: child._id });
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ date: '2028-04-04', hours: 0.5, source: 'manual' });
    expect(entries[0].note).toContain('Checked the migration notes');
  };
  try {
    assertCards(_id);
    const scope = { boardId: board.boardId, listId: board.listIds[0] };
    const imported = await page.evaluate(({ scope, source }) => Meteor.callAsync('importScoped', scope,
      { scopedApiSource: 'quireapi', scopedApiDocument: source }, ['description', 'dates', 'subtasks', 'labels', 'dependencies', 'comments']),
    { scope, source: data });
    expect(imported).toMatchObject({ cards: 2 });
    assertCards(board.boardId);
  } finally {
    db.deleteMany('timeEntries', { boardId: { $in: [_id, board.boardId] } });
    db.cleanup({ boardIds: [_id] });
  }
});

test('Jira board JSON distinguishes cleared custom fields from omitted fields and zero', async ({ request, user }) => {
  const specs = [
    ['Day', 'date', 'datepicker', null], ['Time', 'datetime', 'datetime', null],
    ['Reference', 'string', 'url', null], ['Short note', 'string', 'textfield', null],
    ['Count', 'number', 'float', null], ['Channel', 'option', 'select', ''],
    ['Radio', 'option', 'radiobuttons', ''], ['Regions', 'array', 'multiselect', []],
    ['Targets', 'array', 'multicheckboxes', []],
  ];
  const schema = {};
  const names = {};
  const fields = { summary: 'Cleared' };
  specs.forEach(([name, type, plugin], index) => {
    const key = 'customfield_' + (10 + index);
    names[key] = name;
    schema[key] = { type, custom: 'com.atlassian.jira.plugin.system.customfieldtypes:' + plugin,
      ...(type === 'array' ? { items: 'option' } : {}) };
    fields[key] = null;
  });
  const boardIds = [];
  const importAndCheck = async board => {
    const response = await request.post('/api/boards/import/jira', {
      headers: headers(user.token), data: { board, membersMode: 'me' },
    });
    expect(response.status()).toBe(200);
    const { _id: boardId } = await response.json();
    boardIds.push(boardId);
    const cleared = db.findOne('cards', { boardId, title: '[TEST-1] Cleared' });
    const other = db.findOne('cards', { boardId, title: '[TEST-2] Zero' });
    for (const [name, , , value] of specs) {
      const field = db.findOne('customFields', { boardIds: boardId, name });
      expect(field, name).toBeTruthy();
      expect(cleared.customFields, name).toContainEqual({ _id: field._id, value });
      const entries = other.customFields.filter(entry => entry._id === field._id);
      expect(entries, name).toEqual(name === 'Count' ? [{ _id: field._id, value: 0 }] : []);
    }
    return boardId;
  };
  try {
    const id = await importAndCheck({ board: { name: 'Jira clears' }, names, schema,
      issues: [{ key: 'TEST-1', fields }, { key: 'TEST-2', fields: { summary: 'Zero', customfield_14: 0 } }] });
    const url = '/api/boards/' + id + '/export/jira?authToken=' + encodeURIComponent(user.token);
    const { listId } = db.findOne('cards', { boardId: id, title: '[TEST-1] Cleared' });
    for (const target of [url, url + '&listId=' + encodeURIComponent(listId)]) {
      const response = await request.get(target);
      expect(response.status()).toBe(200);
      await importAndCheck(await response.json());
    }
  } finally {
    db.cleanup({ boardIds });
  }
});
