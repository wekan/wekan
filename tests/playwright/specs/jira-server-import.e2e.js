'use strict';

// A Jira Server / Data Center export (REST API v2, as OpenProject's Jira
// Migrator reads one): descriptions and comments are Jira wiki markup, and
// people are keyed by username. The import page offers every person of the
// file for mapping - the reporter and comment authors too - and the card shows
// the markup as formatted text, not as typed. Cloud's ADF is unchanged.

const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const { navigateInApp } = require('../helpers/auth');
const { waitForImportedBoard } = require('../helpers/import');
const CardPage = require('../pages/CardPage');

const person = name => ({ name, key: `JIRAUSER${name.length}0`, displayName: `${name[0].toUpperCase()}${name.slice(1)} Example`, emailAddress: `${name}@jira.invalid` });

test('Jira Cloud imports additional list paragraphs and code inside one list item', async ({ loggedInPage: page }) => {
  const guideUrl = 'https://example.test/guide?q=1&copy;=2&view=3';
  const link = { type: 'link', attrs: { href: guideUrl, title: 'Review "today" & deploy' } };
  const source = { issues: [{ key: 'CLOUD-1', fields: { summary: 'List notes', description: {
    type: 'doc', version: 1, content: [{ type: 'bulletList', attrs: { localId: 'build-list' }, content: [{ type: 'listItem', attrs: { localId: 'build-item' }, content: [
      { type: 'paragraph', attrs: { localId: 'build-paragraph' }, content: [
        { type: 'hardBreak', attrs: { text: '\n' } }, { type: 'text', text: 'Build' }, { type: 'hardBreak' },
      ] },
      { type: 'paragraph', content: [
        { type: 'text', text: 'Check the logs on ' },
        { type: 'date', attrs: { timestamp: '1690344879000', localId: 'build-date' } },
        { type: 'text', text: ' ' },
        { type: 'status', attrs: { text: 'Needs *review* & check', color: 'yellow', localId: 'status-one' } },
        { type: 'text', text: ' assigned to ' },
        { type: 'mention', attrs: { id: 'jira:1', text: '@board_members', userType: 'APP', accessLevel: '', localId: 'build-mention' } },
        { type: 'text', text: ' cc @board_members' },
        { type: 'text', text: ' ' },
        { type: 'emoji', attrs: { shortName: ':thumbsup::skin-tone-2:', id: '1f44d', text: '👍🏽', localId: 'build-emoji' } },
        { type: 'emoji', attrs: { shortName: ':jira-custom-test:', id: 'jira-emoji-1' } },
      ] },
      { type: 'paragraph', content: [
        { type: 'text', text: 'Smart link: ' },
        { type: 'inlineCard', attrs: { url: 'https://example.test/build?view=1', localId: 'build-link' } },
      ] },
      { type: 'paragraph', content: [
        { type: 'text', text: 'Open', marks: [link, { type: 'strong' }] },
        { type: 'text', text: ' the runbook', marks: [link] },
      ] },
      { type: 'codeBlock', attrs: { language: 'js', localId: 'build-code' }, content: [{ type: 'text', text: 'const ready = true;' }] },
      { type: 'codeBlock', attrs: { language: 'js' }, content: [{ type: 'text', text: 'const next = true;' }] },
      { type: 'mediaSingle', content: [{ type: 'media', attrs: { id: 'list-photo', type: 'file', collection: 'jira' } }] },
    ] }, { type: 'listItem', content: [
      { type: 'orderedList', attrs: { order: 4 }, content: [{ type: 'listItem', content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Nested rollout step' }] },
      ] }] },
    ] }] }, { type: 'blockCard', attrs: { url: 'https://example.test/deploy?region=eu&stage=prod', localId: 'deploy-link' } },
    { type: 'blockquote', content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'Quoted deployment image' }] },
      { type: 'mediaSingle', content: [{ type: 'media', attrs: { id: 'quote-photo', type: 'file', collection: 'jira' } }] },
    ] },
    { type: 'panel', attrs: { panelType: 'warning' }, content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'Read before deploying', marks: [{ type: 'strong' }] }] },
      { type: 'mediaSingle', content: [{ type: 'media', attrs: { id: 'panel-photo', type: 'file', collection: 'jira' } }] },
    ] }, { type: 'expand', attrs: { title: 'Deployment notes', localId: 'deploy-details' }, content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'Verify the rollout', marks: [{ type: 'strong' }] }] },
      { type: 'panel', attrs: { panelType: 'custom', localId: 'custom-panel', panelColor: '#deebff', panelIconText: '👋' }, content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Deploy in stages' }] },
      ] },
      { type: 'blockquote', attrs: { localId: 'expand-quote' }, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Pause at each gate' }] }] },
    ] }, { type: 'table', attrs: { layout: 'align-start', width: 900, displayMode: 'fixed', isNumberColumnEnabled: true }, content: [
      { type: 'tableRow', content: [{ type: 'tableHeader', attrs: { colwidth: [240], background: '#E6FCFF', localId: 'check-heading' }, content: [
        { type: 'heading', attrs: { level: 4, localId: 'checklist-heading' }, content: [{ type: 'text', text: 'Checklist' }] },
      ] }] },
      { type: 'tableRow', content: [{ type: 'tableCell', content: [
        { type: 'nestedExpand', attrs: { title: 'Checks inside the table', localId: 'table-details' }, content: [
          { type: 'paragraph', content: [{ type: 'text', text: 'Review the gate', marks: [{ type: 'strong' }] }] },
          { type: 'mediaSingle', content: [{ type: 'media', attrs: { id: 'disclosure-photo', type: 'file', collection: 'jira' } }] },
        ] },
        { type: 'panel', attrs: { panelType: 'custom', localId: 'table-panel', panelColor: '#deebff', panelIconText: '👋' },
          content: [
            { type: 'paragraph', content: [{ type: 'text', text: 'Verify the gate' }] },
            { type: 'mediaSingle', content: [{ type: 'media', attrs: { id: 'gate-panel-photo', type: 'file', collection: 'jira' } }] },
          ] },
        { type: 'rule', attrs: { localId: 'gate-rule' } },
        { type: 'mediaSingle', content: [{ type: 'media', attrs: { id: 'table-photo', type: 'file', collection: 'jira' } }] },
        { type: 'orderedList', attrs: { order: 4, localId: 'gate-list' }, content: [
          { type: 'listItem', attrs: { localId: 'gate-list-item' }, content: [
            { type: 'paragraph', content: [{ type: 'text', text: 'Gate checklist' }] },
          ] },
        ] },
        { type: 'codeBlock', attrs: { localId: 'gate-code', uniqueId: 'gate-code-revision' }, content: [{ type: 'text', text: 'review();' }] },
        { type: 'blockquote', attrs: { localId: 'gate-quote' }, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Quote from the gate' }] }] },
      ] }] },
    ] }, { type: 'table', content: [
      { type: 'tableRow', content: [{ type: 'tableCell', content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Headerless row' }] },
      ] }] },
    ] }, { type: 'table', content: [
      { type: 'tableRow', content: [{ type: 'tableHeader', attrs: { colspan: 2, colwidth: [200, 0] }, content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Merged Jira heading' }] },
      ] }] },
      { type: 'tableRow', content: [
        { type: 'tableCell', attrs: { rowspan: 2 }, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Merged Jira rows' }] }] },
        { type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Tuesday' }] }] },
      ] },
      { type: 'tableRow', attrs: { localId: 'wednesday-row' }, content: [
        { type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Wednesday' }] }] },
      ] },
    ] }],
  } } }] };
  source.names = { customfield_42: 'Review notes', customfield_43: 'Deployment location',
    customfield_44: 'Risk', customfield_45: 'Risk', customfield_46: 'Review trail' };
  source.issues[0].fields.customfield_44 = 3;
  source.issues[0].fields.customfield_45 = 'High';
  source.issues[0].fields.customfield_43 = { value: 'Europe', child: { value: 'Finland' } };
  source.issues[0].fields.customfield_42 = { type: 'doc', version: 1, content: [{ type: 'paragraph',
    content: [{ type: 'text', text: 'Approved', marks: [{ type: 'strong' }] }],
  }] };
  source.issues[0].fields.customfield_46 = [source.issues[0].fields.customfield_42, 'Follow-up'];
  const boardId = await page.evaluate(document => Meteor.callAsync('importBoard', document, { membersMode: 'me' }, 'jira'), source);
  expect(boardId).toBeTruthy();
  try {
    const board = db.findOne('boards', { _id: boardId });
    const card = db.findOne('cards', { boardId });
    const reviewNotes = db.findOne('customFields', { boardIds: boardId, name: 'Review notes' });
    expect(card.customFields).toContainEqual({ _id: reviewNotes._id, value: '**Approved**' });
    const location = db.findOne('customFields', { boardIds: boardId, name: 'Deployment location' });
    expect(card.customFields).toContainEqual({ _id: location._id, value: 'Europe, Finland' });
    for (const [name, value] of [['customfield_44', 3], ['customfield_45', 'High'], ['Review trail', '**Approved**, Follow-up']]) {
      const field = db.findOne('customFields', { boardIds: boardId, name });
      expect(card.customFields).toContainEqual({ _id: field._id, value });
    }
    expect(card.description).toContain('js jira-code-id:build-code:no-eol');
    expect(card.description).toContain('js jira-code-no-eol');
    expect(card.description).toContain('<div data-jira-panel="warning">');
    expect(card.description).toContain('<span data-jira-cell-block="code~gate-code" data-jira-code-unique-id="gate-code-revision">');
    expect(card.description).toContain('<blockquote data-jira-quote-id="gate-quote">');
    expect(card.description).toContain('<blockquote data-jira-quote-id="expand-quote">');
    expect(card.description).toContain('<div data-jira-panel="custom" data-jira-panel-id="custom-panel" data-jira-panel-overrides=');
    expect(card.description).toContain('<details data-jira-expand="true" data-jira-expand-id="deploy-details">');
    expect(card.description).toContain('<details data-jira-expand="nested" data-jira-expand-id="table-details">');
    expect(card.description).toContain('<div data-jira-adf-table=');
    expect(card.description).toContain('<div data-jira-adf-table-body=');
    expect(card.description).toContain('<span data-jira-adf-cell=');
    expect(card.description).toContain('<time datetime="2023-07-26T04:14:39.000Z" data-jira-date-id="build-date">2023-07-26</time>');
    await navigateInApp(page, `/b/${boardId}/${board.slug}/${card._id}`);
    const cp = new CardPage(page);
    await cp.waitForOpen();
    const item = cp.root.locator('li').filter({ has: page.locator('pre code', { hasText: 'const ready = true;' }) });
    await expect(item.locator('p', { hasText: 'Build' }).locator('br')).toHaveCount(2);
    const nextCode = item.locator('pre code').filter({ hasText: 'const next = true;' });
    await expect(nextCode).toHaveText('const next = true;');
    await expect(nextCode).toHaveClass(/language-js/);
    await expect(item.locator('p code').filter({ hasText: '[Jira list media 1]' })).toBeVisible();
    await expect(item.locator('p', { hasText: 'Build' }).locator('br[data-jira-hard-break-text="true"]')).toHaveCount(1);
    const ids = await item.locator('span[data-jira-list-ids]').getAttribute('data-jira-list-ids');
    expect(JSON.parse(decodeURIComponent(ids))).toMatchObject({ listId: 'build-list', itemId: 'build-item' });
    const nestedList = cp.root.locator('ul > li > ol').filter({ hasText: 'Nested rollout step' });
    await expect(nestedList).toBeVisible();
    await expect(nestedList).toHaveAttribute('start', '4');
    const nestedIds = await nestedList.locator('..').locator('span[data-jira-list-ids]').getAttribute('data-jira-list-ids');
    expect(JSON.parse(decodeURIComponent(nestedIds))).toEqual({ nestedFirst: true });
    await expect(cp.root.locator('td ol[data-jira-list-id="gate-list"]')).toHaveAttribute('start', '4');
    await expect(cp.root.locator('td li[data-jira-list-item-id="gate-list-item"]')).toHaveText('Gate checklist');
    await expect(item.locator('p span[data-jira-text-block-id="build-paragraph"]')).toHaveCount(1);
    await expect(cp.root.locator('th span[data-jira-cell-block="h4~checklist-heading"]')).toHaveText('Checklist');
    await expect(item).toContainText('Check the logs on 2023-07-26');
    await expect(item.locator('time')).toHaveAttribute('datetime', '2023-07-26T04:14:39.000Z');
    await expect(item.locator('time')).toHaveAttribute('data-jira-date-id', 'build-date');
    const status = item.locator('[data-jira-status^="yellow/"]');
    await expect(status).toHaveText('Needs *review* & check');
    await expect(status).toHaveCSS('border-top-color', 'rgb(234, 179, 8)');
    const mention = item.locator('[data-jira-mention]');
    await expect(mention).toHaveText('@board_members');
    expect(JSON.parse(decodeURIComponent(await mention.getAttribute('data-jira-mention'))))
      .toMatchObject({ localId: 'build-mention', accessLevel: '' });
    await expect(mention.locator('a, u')).toHaveCount(0);
    await expect(item.locator('u')).toHaveCount(1);
    const emoji = item.locator('[data-jira-emoji]');
    await expect(emoji).toHaveText(['👍🏽', ':jira-custom-test:']);
    expect(JSON.parse(decodeURIComponent(await emoji.first().getAttribute('data-jira-emoji'))))
      .toMatchObject({ localId: 'build-emoji' });
    const inlineUrl = 'https://example.test/build?view=1';
    const inlineCard = item.getByRole('link', { name: inlineUrl });
    await expect(inlineCard).toHaveAttribute('href', inlineUrl);
    await expect(inlineCard).toHaveAttribute('title', 'jira-inline-card:build-link');
    const blockUrl = 'https://example.test/deploy?region=eu&stage=prod';
    const blockCard = cp.root.getByRole('paragraph').filter({ hasText: blockUrl }).getByRole('link', { name: blockUrl });
    await expect(blockCard).toHaveAttribute('href', blockUrl);
    await expect(blockCard).toHaveAttribute('title', 'jira-block-card:deploy-link');
    const runbook = item.getByRole('link', { name: 'Open the runbook' });
    await expect(runbook).toHaveAttribute('href', guideUrl);
    await expect(runbook).toHaveAttribute('title', 'Review "today" & deploy');
    await expect(runbook.locator('strong')).toHaveText('Open');
    const cellCode = cp.root.locator('td span[data-jira-cell-block="code~gate-code"]');
    await expect(cellCode).toHaveText('review();');
    await expect(cellCode).toHaveAttribute('data-jira-code-unique-id', 'gate-code-revision');
    await expect(cp.root.locator('td [data-jira-panel] code')).toHaveText('[Jira table panel media 1]');
    await expect(cp.root.locator('td hr[data-jira-rule-id="gate-rule"]')).toBeVisible();
    await expect(cp.root.locator('td code').filter({ hasText: '[Jira table media 1]' })).toBeVisible();
    await expect(cp.root.locator('td details code').filter({ hasText: '[Jira disclosure media 1]' })).toHaveCount(1);
    await expect(cellCode).toHaveCSS('white-space', 'pre-wrap');
    const quotedMedia = cp.root.locator('blockquote').filter({ hasText: 'Quoted deployment image' });
    await expect(quotedMedia.locator('code')).toHaveText('[Jira quote media 1]');
    const panel = cp.root.locator('[data-jira-panel="warning"]');
    await expect(panel.locator('strong')).toHaveText('Read before deploying');
    await expect(panel.locator('code')).toHaveText('[Jira panel media 1]');
    await expect(panel).toHaveCSS('border-inline-start-width', '3px');
    const details = cp.root.locator('details').filter({ hasText: 'Deployment notes' });
    await expect(details.locator('strong')).toBeHidden();
    await details.locator('summary').click();
    await expect(details.locator('strong')).toHaveText('Verify the rollout');
    await expect(details.locator('strong')).toBeVisible();
    const customPanel = details.locator('[data-jira-panel="custom"]');
    await expect(customPanel).toHaveText('Deploy in stages');
    await expect(customPanel).toHaveCSS('border-inline-start-color', 'rgb(222, 235, 255)');
    await expect(customPanel).toHaveAttribute('data-jira-panel-icon', '👋');
    expect(await customPanel.evaluate(element => getComputedStyle(element, '::before').content)).toBe('"👋"');
    await expect(details.locator('blockquote')).toHaveText('Pause at each gate');
    await details.locator('summary').press('Enter');
    await expect(details.locator('strong')).toBeHidden();
    const tablePanel = cp.root.locator('td [data-jira-panel="custom"]');
    await expect(tablePanel).toContainText('Verify the gate');
    await expect(tablePanel).toHaveCSS('border-inline-start-color', 'rgb(222, 235, 255)');
    await expect(cp.root.locator('td hr')).toHaveCount(1);
    await expect(cp.root.locator('td blockquote')).toHaveText('Quote from the gate');
    const nested = cp.root.locator('td details');
    await expect(nested.locator('summary')).toHaveText('Checks inside the table');
    await expect(nested.locator('strong')).toBeHidden();
    await nested.locator('summary').click();
    await expect(nested.locator('strong')).toBeVisible();
    await expect(nested.locator('strong')).toHaveText('Review the gate');
    await expect(cp.root.locator('td', { hasText: 'Headerless row' })).toBeVisible();
    const merged = cp.root.locator('table', { hasText: 'Merged Jira heading' });
    await expect(merged.locator('td span[data-jira-row-id="wednesday-row"]')).toHaveCount(1);
    await expect(merged.locator('tbody tr')).toHaveCount(2);
    await expect(merged.getByText('Merged Jira rows', { exact: true })).toBeVisible();
    await expect(merged.getByText('Wednesday', { exact: true })).toBeVisible();
    await expect(cp.root).not.toContainText('jira-adf-table:');
    await expect(cp.root).not.toContainText('jira-adf-cell:');
  } finally {
    db.cleanup({ boardIds: [boardId] });
  }
});

test('Jira import refuses explicitly restricted comments and worklogs before creating a board', async ({ loggedInPage: page }) => {
  for (const restricted of [
    { comment: { comments: [{ body: 'Private comment', visibility: { type: 'role', value: 'Developers' } }] } },
    { worklog: { worklogs: [{ timeSpentSeconds: 60, comment: 'Private worklog', visibility: { type: 'group', value: 'team' } }] } },
  ]) {
    const name = `Jira restricted ${db.uniqueSuffix()}`;
    try {
      await navigateInApp(page, '/import/jira');
      await page.locator('#import-textarea').fill(JSON.stringify({ board: { name }, issues: [{
        key: 'OPS-1', fields: { summary: 'Issue', security: null, ...restricted },
      }] }));
      await page.locator('.js-import-without-mapping').click();
      await expect(page.locator('.import-page > .warning')).toContainText('cannot preserve their visibility');
      expect(db.countDocuments('boards', { title: name })).toBe(0);
    } finally {
      const boardIds = db.find('boards', { title: name }).map(board => board._id);
      db.cleanup({ boardIds });
    }
  }
});

test('a Jira Server export: wiki markup becomes formatted text and every person is offered for mapping', async ({ loggedInPage: page }) => {
  const name = `Jira Server ${db.uniqueSuffix()}`;
  const source = { startAt: 0, maxResults: 50, total: 2, board: { name }, issues: [
    { key: 'OPS-7', fields: {
      summary: 'Rotate certificates', status: { name: 'In Progress' },
      description: 'h2. Steps\n# Renew\n# Deploy *today*\n\nRun {{certbot renew}} or see [the runbook|https://wiki.invalid/runbook].',
      assignee: person('anna'), reporter: person('rita'), creator: person('rita'),
      comment: { comments: [
        { author: person('wendy'), body: 'Done with {{certbot}}, *thanks*', created: '2026-11-20T10:00:00.000+0000' },
      ] },
    } },
    { key: 'OPS-8', fields: {
      summary: 'Cloud issue', status: { name: 'In Progress' },
      description: { type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Literal *stars* stay' }] }] },
    } },
  ] };
  let boardId;
  try {
    await navigateInApp(page, '/import/jira');
    await page.locator('#import-textarea').fill(JSON.stringify(source));
    await page.locator('.js-import-members-mode[data-mode="map"]').click();
    await expect(page.locator('#api-import-token')).toHaveValue('');
    await expect(page.locator('#api-import-url')).toHaveValue('');
    await page.locator('.js-api-import-list').click();
    await expect(page.locator('.js-api-import-message')).toContainText('url is required');
    await page.locator('input.primary.wide[type="submit"]').click();

    // The mapping step: the assignee, the reporter and the comment's author.
    const people = page.locator('.mapping-list .js-select-member');
    await expect(people).toHaveCount(3, { timeout: 30_000 });
    await expect(page.locator('.mapping-list .username')).toHaveText(['(anna)', '(rita)', '(wendy)']);
    await page.locator('.js-import-skip-mapping').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];

    const cards = db.find('cards', { boardId });
    const server = cards.find(card => card.title.includes('OPS-7'));
    const cloud = cards.find(card => card.title.includes('OPS-8'));
    // The marker preserves the heading's adjacency to the list on Jira write-back.
    expect(server.description).toBe('<!-- jira-wiki-heading:%20:0:1 -->\n## Steps\n1. Renew\n1. Deploy **today**\n\nRun `certbot renew` or see [the runbook](https://wiki.invalid/runbook).');
    expect(server.requestedBy).toBe('Rita Example');
    // Negative: Cloud's ADF is plain text, its stars are no markup.
    expect(cloud.description).toBe('Literal \\*stars\\* stay');
    const comment = db.findOne('card_comments', { cardId: server._id });
    expect(comment.text).toBe('Wendy Example: Done with `certbot`, **thanks**');

    const board = db.findOne('boards', { _id: boardId });
    await navigateInApp(page, `/b/${boardId}/${board.slug}/${server._id}`);
    const cp = new CardPage(page);
    await cp.waitForOpen();
    await expect(cp.root.locator('h2').filter({ hasText: 'Steps' })).toBeVisible();
    await expect(cp.root.locator('ol li')).toHaveText(['Renew', 'Deploy today']);
    await expect(cp.root.locator('strong').filter({ hasText: 'today' })).toBeVisible();
    await expect(cp.root.locator('code').filter({ hasText: 'certbot renew' })).toBeVisible();
    await expect(cp.root.locator('a[href="https://wiki.invalid/runbook"]')).toHaveText('the runbook');
    // Negative: none of the markup is shown as typed.
    await expect(cp.root.getByText('h2. Steps')).toHaveCount(0);
    await expect(cp.root.getByText('{{certbot renew}}')).toHaveCount(0);
    await navigateInApp(page, '/b/' + boardId + '/' + board.slug + '/' + cloud._id);
    await cp.waitForOpen();
    await expect(cp.root.getByText('Literal *stars* stay', { exact: true })).toBeVisible();
  } finally {
    if (boardId) db.cleanup({ boardIds: [boardId] });
  }
});

const westernTimeZoneTest = test.extend({ timezoneId: 'America/Los_Angeles' });

westernTimeZoneTest('a Jira Server issue brings its affected versions, votes, web links and worklog, and the Jira export round-trips its Markdown', async ({ loggedInPage: page, request, user }) => {
  const name = `Jira Server more ${db.uniqueSuffix()}`;
  const overview = 'Operations owns the gateway rollout.';
  const sharedPrefix = 'Risk review '.repeat(10);
  const longNameValues = { customfield_52: 'Approved', customfield_53: 'Deferred' };
  const review = { 'Acceptance notes': '**Ready**\n\nSecond line' };
  const source = { board: { name, description: overview },
    schema: {
      customfield_54: { type: 'string', custom: 'com.atlassian.jira.plugin.system.customfieldtypes:textarea' },
      customfield_55: { type: 'date', custom: 'com.atlassian.jira.plugin.system.customfieldtypes:datepicker' },
      customfield_56: { type: 'option', custom: 'com.atlassian.jira.plugin.system.customfieldtypes:select' },
      customfield_58: { type: 'datetime', custom: 'com.atlassian.jira.plugin.system.customfieldtypes:datetime' },
      customfield_57: { type: 'array', items: 'option', custom: 'com.atlassian.jira.plugin.system.customfieldtypes:multiselect' },
    },
    names: { customfield_51: 'Jira original estimate (hours)',
      customfield_52: `${sharedPrefix}for rollout`, customfield_53: `${sharedPrefix}for follow-up`, customfield_54: 'Acceptance notes', customfield_55: 'Review day', customfield_56: 'Channel', customfield_57: 'Targets', customfield_58: 'Review time' }, issues: [{
    key: 'OPS-9',
    remotelinks: [{ object: { url: 'https://ci.invalid/build/9', title: 'Build 9', summary: 'Build receipt' }, relationship: 'builds' }],
    fields: {
      summary: 'Patch the gateway', status: { name: 'Open' },
      customfield_51: 'Reviewed', timetracking: { originalEstimateSeconds: 7200 },
      ...longNameValues, customfield_54: '*Ready*\n\nSecond line',
      customfield_55: '2028-02-29', customfield_56: { value: 'Beta' },
      customfield_57: [{ value: 'Desktop, beta' }, { value: 'Mobile' }], customfield_58: '2028-03-01T01:15:00.000+0200',
      description: 'h3. Why',
      environment: '*Staging*',
      assignee: person('source-owner'),
      reporter: person('source-reporter'),
      creator: { displayName: 'Gateway Creator', accountId: 'creator-id', emailAddress: 'private@jira.invalid' },
      versions: [{ name: '2.0' }],
      votes: { votes: 3, hasVoted: false, voters: [person('voter')] },
      worklog: { startAt: 0, maxResults: 20, total: 2, worklogs: [
        { author: person('anna'), timeSpentSeconds: 5400, started: '2026-11-20T09:00:00.000+0000', comment: 'Built *it*' },
        { author: person('zoe'), timeSpentSeconds: 1800, started: '2026-11-21T09:00:00.000+0000' },
      ] },
    },
  }] };
  const typedFields = (boardId, card) => {
    const values = {};
    for (const [name, type] of [['Review day', 'date'], ['Review time', 'date'], ['Channel', 'dropdown'], ['Targets', 'dropdownMultiSelect']]) {
      const field = db.findOne('customFields', { boardIds: boardId, name });
      expect(field.type).toBe(type);
      const value = card.customFields.find(entry => entry._id === field._id).value;
      if (name === 'Review time') {
        expect(field.settings.jiraDateTime).toBe(true);
        values[name] = new Date(value).toISOString();
      } else if (type === 'date') {
        expect(field.settings.jiraDateOnly).toBe(true);
        values[name] = new Date(value).toISOString().slice(0, 10);
      }
      else {
        const options = new Map(field.settings.dropdownItems.map(item => [item._id, item.name]));
        values[name] = Array.isArray(value) ? value.map(id => options.get(id)) : options.get(value);
      }
    }
    return values;
  };
  const expectedTypes = { 'Review day': '2028-02-29', 'Review time': '2028-02-29T23:15:00.000Z', Channel: 'Beta', Targets: ['Desktop, beta', 'Mobile'] };
  const boards = [];
  const placeholders = [];
  try {
    await navigateInApp(page, '/import/jira');
    await page.locator('#import-textarea').fill(JSON.stringify(source));
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    const boardId = page.url().match(/\/b\/([^/]+)/)[1];
    boards.push(boardId);

    const card = db.find('cards', { boardId }).find(c => c.title.includes('OPS-9'));
    expect(card.description).toBe('### Why\n\n**Links**\n\n- [Build 9](https://ci.invalid/build/9)');
    expect(card.spentTime).toBe(2);
    expect(card.jiraRemoteLinks).toEqual([{ url: 'https://ci.invalid/build/9', title: 'Build 9',
      summary: 'Build receipt', relationship: 'builds' }]);
    const creator = db.findOne('customFields', { boardIds: boardId, name: 'Jira creator' });
    expect(card.customFields).toContainEqual({ _id: creator._id, value: 'Gateway Creator' });
    expect(typedFields(boardId, card)).toEqual(expectedTypes);
    for (const [name, value] of [['customfield_51', 'Reviewed'], ['Jira original estimate (hours)', 2], ...Object.entries(longNameValues), ...Object.entries(review)]) {
      const field = db.findOne('customFields', { boardIds: boardId, name });
      expect(card.customFields).toContainEqual({ _id: field._id, value });
    }
    const board = db.findOne('boards', { _id: boardId });
    expect(board.description).toBe(overview);
    const labels = board.labels.filter(l => card.labelIds.includes(l._id)).map(l => l.name);
    expect(labels).toContain('affects:2.0');
    const votes = db.findOne('customFields', { boardIds: boardId, name: 'Jira votes' });
    expect(card.customFields).toContainEqual({ _id: votes._id, value: 3 });
    const environment = db.findOne('customFields', { boardIds: boardId, name: 'Jira environment' });
    expect(card.customFields).toContainEqual({ _id: environment._id, value: '**Staging**' });
    const references = {
      'Jira assignee': 'source-owner',
      'Jira reporter': 'source-reporter',
    };
    for (const [name, value] of Object.entries(references)) {
      const field = db.findOne('customFields', { boardIds: boardId, name });
      expect(card.customFields).toContainEqual({ _id: field._id, value });
    }
    placeholders.push(...(card.vote?.positive || []));
    expect(card.vote).toMatchObject({ question: 'Jira votes', public: true, positive: [expect.any(String)] });
    expect(new Date(card.vote.end).getTime()).toBeLessThan(Date.now());
    // The worklog: one time entry each, with its day, hours and comment; its
    // author is the user the person became, or their name begins the note.
    const entries = db.find('timeEntries', { cardId: card._id }).sort((a, b) => String(a.date).localeCompare(String(b.date)));
    expect(entries.map(e => [e.date, e.hours, e.source])).toEqual([['2026-11-20', 1.5, 'manual'], ['2026-11-21', 0.5, 'manual']]);
    expect(entries[0].note).toMatch(/(^|: )Built \*\*it\*\*$/);
    for (const entry of entries) expect(Boolean(entry.userId) || /^\w+ Example:/.test(entry.note || '')).toBe(true);

    // The card shows the converted text and the link.
    await navigateInApp(page, `/b/${boardId}/${board.slug}/${card._id}`);
    const cp = new CardPage(page);
    await cp.waitForOpen();
    await expect(cp.root.locator('h3').filter({ hasText: 'Why' })).toBeVisible();
    await expect(cp.root.locator('a[href="https://ci.invalid/build/9"]')).toHaveText('Build 9');

    const dateField = cp.root.locator('.card-details-item-customfield').filter({ hasText: 'Review day' });
    await expect(dateField.locator('time')).toHaveAttribute('datetime', '2028-02-29');
    await dateField.locator('.js-edit-date').click();
    const dateEditor = page.locator('.custom-field-date-editor');
    await expect(dateEditor.locator('[name="date"]')).toHaveValue('2028-02-29');
    await expect(dateEditor.locator('[name="time"]')).toHaveCount(0);
    await dateEditor.locator('button[type="submit"]').click();
    await expect(dateEditor).toHaveCount(0);
    await expect(dateField.locator('time')).toHaveAttribute('datetime', '2028-02-29');

    // Round trip: WeKan's Jira export is Markdown and says so; reading it
    // back keeps a heading a heading (negative: not a numbered list).
    const estimateId = db.uid('jira-estimate');
    db.insertOne('customFields', { _id: estimateId, boardIds: [boardId], name: 'Story points', type: 'number',
      settings: { jiraEstimateFieldId: 'customfield_90001', jiraEstimateUnit: 'points' } });
    db.updateOne('cards', { _id: card._id }, {
      $set: { description: '# Heading\n- item' },
      $push: { customFields: { _id: estimateId, value: 5 } },
    });
    const response = await request.get(`/api/boards/${boardId}/export/jira?authToken=${encodeURIComponent(user.token)}`);
    expect(response.status(), response.ok() ? undefined : await response.text()).toBe(200);
    const exported = await response.json();
    expect(exported.wekanTextFormat).toBe('markdown');
    expect(exported.board.description).toBe(overview);
    expect(exported.wekanScrumMapping.estimateFieldId).toBe('customfield_90001');
    expect(exported.issues[0].fields.customfield_90001).toBe(5);
    expect(exported.names.customfield_90001).toBeUndefined();
    for (const [key, value] of Object.entries(longNameValues)) {
      expect(exported.names[key]).toBe(key);
      expect(exported.issues[0].fields[key]).toBe(value);
    }
    expect(exported.issues[0].fields.environment).toBe('**Staging**');
    expect(exported.issues[0].remotelinks).toEqual(source.issues[0].remotelinks);
    expect(exported.issues[0].fields.creator).toEqual({ displayName: 'Gateway Creator' });
    for (const [name, value] of Object.entries({ ...references, ...review })) {
      const key = Object.keys(exported.names).find(key => exported.names[key] === name);
      expect(exported.issues[0].fields[key]).toBe(value);
    }
    const withoutPeople = await request.get(`/api/boards/${boardId}/export/jira?fields=title,custom-fields&authToken=${encodeURIComponent(user.token)}`);
    expect(withoutPeople.status()).toBe(200);
    const selectedExport = await withoutPeople.json();
    expect(Object.values(selectedExport.names || {})).not.toContain('Jira assignee');
    expect(selectedExport.board.description).toBeUndefined();
    expect(selectedExport.issues[0].fields.creator).toBeUndefined();
    expect(exported.issues[0].fields.votes).toEqual({ votes: 3, voters: [{ name: expect.stringMatching(/^voter/i) }] });
    db.updateOne('cards', { _id: card._id }, { $set: { 'vote.public': false } });
    const privateExport = await request.get(`/api/boards/${boardId}/export/jira?authToken=${encodeURIComponent(user.token)}`);
    expect(privateExport.status()).toBe(200);
    expect((await privateExport.json()).issues[0].fields.votes).toEqual({ votes: 3 });
    const copy = await page.evaluate(input => Meteor.callAsync('importBoard', input, {}, 'jira'), exported);
    boards.push(copy);
    expect(db.findOne('boards', { _id: copy }).description).toBe(overview);
    const back = db.find('cards', { boardId: copy }).find(c => c.title.includes('Patch the gateway'));
    placeholders.push(...(back.vote?.positive || []));
    expect(back.description).toBe('# Heading\n- item\n\n**Links**\n\n- [Build 9](https://ci.invalid/build/9)');
    expect(typedFields(copy, back)).toEqual(expectedTypes);
    const copiedEnvironment = db.findOne('customFields', { boardIds: copy, name: 'Jira environment' });
    expect(back.customFields).toContainEqual({ _id: copiedEnvironment._id, value: '**Staging**' });
    for (const [name, value] of Object.entries({ ...references, ...longNameValues, ...review })) {
      const field = db.findOne('customFields', { boardIds: copy, name });
      expect(back.customFields).toContainEqual({ _id: field._id, value });
    }
  } finally {
    if (placeholders.length) db.deleteMany('users', { _id: { $in: placeholders }, authenticationMethod: 'imported' });
    for (const id of boards) {
      db.deleteMany('timeEntries', { boardId: id });
      db.deleteMany('customFields', { boardIds: id });
      db.cleanup({ boardIds: [id] });
    }
  }
});

test('Jira Cloud and Data Center formatting renders on imported cards', async ({ loggedInPage: page }) => {
  const source = { issues: [
    { key: 'DC-1', self: 'https://jira.example.test/company/jira/rest/api/2/issue/DC-1', fields: { summary: 'Data Center underline', description: 'Read +the incident+. See ??Project handbook??.\\\\Continue here.\n\n{noformat:title=Run log|borderStyle=dashed|bgColor=#FFFFCE}\n  *literal log*\n{noformat}\n\nJump to [the checkpoint|#build] or [the release notes|DC-2#résumé].\n\n{anchor:build}Checkpoint.\n\n{quote}\nRun log for {{literal {quote} marker}}:\n\n{noformat:title=Example}\n{quote}\n{noformat}\n{quote}\n\n{quote}\nBefore the quote.\nbq. Inner text.\nAfter the quote.\n{quote}' } },
    { key: 'CLOUD-1', fields: { summary: 'Cloud underline', description: { type: 'doc', version: 1,
      content: [{ type: 'paragraph', content: [
        { type: 'text', text: 'Read ' },
        { type: 'text', text: 'the rep', marks: [{ type: 'underline' }] },
        { type: 'text', text: 'ort', marks: [{ type: 'underline' }] },
        { type: 'text', text: '.' },
      ] }, { type: 'paragraph', content: [
        { type: 'text', text: 'Read ' },
        { type: 'text', text: 'run', marks: [{ type: 'strong' }] },
        { type: 'text', text: 'book', marks: [{ type: 'strong' }, { type: 'em' }] },
      ] }, { type: 'paragraph', content: [
        { type: 'text', text: '1. Literal number' },
        { type: 'hardBreak' },
        { type: 'hardBreak' },
        { type: 'text', text: 'Continued on a new line.' },
      ] }, { type: 'heading', attrs: { level: 2 }, content: [
        { type: 'text', text: 'Release notes' },
        { type: 'hardBreak' },
        { type: 'text', text: 'Build status' },
      ] }, { type: 'table', content: [
        { type: 'tableRow', content: [{ type: 'tableHeader', content: [
          { type: 'paragraph', content: [{ type: 'text', text: 'Steps' }] },
        ] }] },
        { type: 'tableRow', content: [{ type: 'tableCell', content: [
          { type: 'paragraph', content: [
            { type: 'text', text: 'Build' },
            { type: 'hardBreak' },
            { type: 'text', text: 'Verify' },
          ] },
          { type: 'heading', attrs: { level: 3 }, content: [{ type: 'text', text: 'After verification' }] },
          { type: 'paragraph', content: [{ type: 'text', text: 'Record results' }] },
          { type: 'orderedList', attrs: { order: 4 }, content: [
            { type: 'listItem', content: [
              { type: 'paragraph', content: [{ type: 'text', text: 'Run checks' }] },
              { type: 'bulletList', content: [{ type: 'listItem', content: [
                { type: 'paragraph', content: [{ type: 'text', text: 'Review output' }] },
              ] }] },
            ] },
          ] },
          { type: 'codeBlock', attrs: { language: 'sh' }, content: [
            { type: 'text', text: 'if check; then\n  echo "<done>" | cat\nfi' },
          ] },
        ] }] },
      ] }],
    } } },
  ] };
  const boardId = await page.evaluate(document => Meteor.callAsync('importBoard', document, { membersMode: 'me' }, 'jira'), source);
  expect(boardId).toBeTruthy();
  try {
    const board = db.findOne('boards', { _id: boardId });
    const cards = db.find('cards', { boardId });
    expect(cards).toHaveLength(2);
    for (const card of cards) {
      const text = card.title.includes('DC-1') ? 'the incident' : 'the report';
      const citation = card.title.includes('DC-1') ? ' See <cite>Project handbook</cite>.' : '';
      expect(card.description).toContain(`Read <u>${text}</u>.${citation}`);
      if (citation) expect(card.description).toContain('```noformat jira-macro:title%3DRun%20log%7CborderStyle%3Ddashed%7CbgColor%3D%23FFFFCE\n  *literal log*');
      await navigateInApp(page, `/b/${boardId}/${board.slug}/${card._id}`);
      const cp = new CardPage(page);
      await cp.waitForOpen();
      await expect(cp.root.locator('u', { hasText: text })).toBeVisible();
      if (!citation) {
        expect(card.description).toContain('Read <strong>run</strong><strong><em>book</em></strong>');
        const runbook = cp.root.locator('p', { hasText: 'Read runbook' });
        await expect(runbook.locator(':scope > strong')).toHaveText(['run', 'book']);
        await expect(runbook.locator('strong em')).toHaveText('book');
        const paragraph = cp.root.locator('p', { hasText: '1. Literal number' });
        await expect(paragraph.locator('br')).toHaveCount(2);
        await expect(paragraph).toContainText('Continued on a new line.');
        const cell = cp.root.locator('td', { hasText: 'Build' });
        await expect(cell.locator('[data-jira-cell-block="p"] br')).toHaveCount(1);
        await expect(cell).toContainText('Verify');
        await expect(cell.locator('[data-jira-cell-block="h3"]')).toHaveText('After verification');
        await expect(cell.locator(':scope > [data-jira-cell-block="p"]')).toHaveCount(2);
        await expect(cell.locator(':scope > [data-jira-cell-block="p"]').last()).toHaveText('Record results');
        const list = cell.locator('ol');
        await expect(list).toHaveAttribute('start', '4');
        await expect(list.locator('li ul li')).toHaveText('Review output');
        const code = cell.locator('[data-jira-cell-block="code-sh"]');
        await expect(code).toBeVisible();
        await expect(code).toHaveCSS('white-space', 'pre-wrap');
        expect(await code.innerText()).toBe('if check; then\n  echo "<done>" | cat\nfi');
        const heading = cp.root.locator('h2', { hasText: 'Release notes' });
        await expect(heading.locator('br')).toHaveCount(1);
        await expect(heading).toContainText('Build status');
      }
      if (citation) {
        await expect(cp.root.locator('cite', { hasText: 'Project handbook' })).toBeVisible();
        const nested = cp.root.locator('blockquote blockquote', { hasText: 'Inner text.' });
        await expect(nested).toHaveText('Inner text.');
        await expect(nested.locator('xpath=..').locator(':scope > p').last()).toHaveText('After the quote.');
        const paragraph = cp.root.locator('p', { hasText: 'Continue here.' });
        await expect(paragraph.locator('br')).toHaveCount(1);
        await expect(cp.root.locator('pre code', { hasText: '*literal log*' })).toBeVisible();
        await expect(cp.root.locator('blockquote pre code', { hasText: '{quote}' })).toBeVisible();
        await expect(cp.root.locator('blockquote p code', { hasText: 'literal {quote} marker' })).toBeVisible();
        const anchor = cp.root.locator('[data-jira-anchor="build"]');
        await expect(anchor).toHaveCount(1);
        await anchor.evaluate(element => {
          element.scrollIntoView = () => element.setAttribute('data-scrolled-to', 'true');
        });
        await cp.root.getByRole('link', { name: 'the checkpoint' }).click();
        await expect(anchor).toHaveAttribute('data-scrolled-to', 'true');
        await expect(cp.root.getByRole('link', { name: 'the release notes' }))
          .toHaveAttribute('href', 'https://jira.example.test/company/jira/browse/DC-2#r%C3%A9sum%C3%A9');
      }
    }
    const listId = cards[0].listId;
    for (const viaApi of [false, true]) {
      const key = viaApi ? 'CLOUD-API' : 'CLOUD-JSON';
      const jira = { issues: [{ ...source.issues.find(issue => typeof issue.fields.description === 'object'), key }] };
      const document = viaApi ? { scopedApiSource: 'jira', scopedApiDocument: jira } : jira;
      const result = await page.evaluate(({ target, input }) =>
        Meteor.callAsync('importScoped', target, input, ['description']), { target: { boardId, listId }, input: document });
      expect(result).toMatchObject({ cards: 1 });
      const card = db.findOne('cards', { boardId, title: { $regex: key } });
      await navigateInApp(page, '/b/' + boardId + '/' + board.slug + '/' + card._id);
      const cp = new CardPage(page);
      await cp.waitForOpen();
      const code = page.getByRole('region', { name: 'Card: ' + card.title, exact: true })
        .locator('[data-jira-cell-block="code-sh"]');
      await expect(code).toBeVisible();
      expect(await code.innerText()).toBe('if check; then\n  echo "<done>" | cat\nfi');
    }
  } finally {
    db.cleanup({ boardIds: [boardId] });
  }
});
