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
    expect(server.description).toBe('## Steps\n1. Renew\n1. Deploy **today**\n\nRun `certbot renew` or see [the runbook](https://wiki.invalid/runbook).');
    expect(server.requestedBy).toBe('Rita Example');
    // Negative: Cloud's ADF is plain text, its stars are no markup.
    expect(cloud.description).toBe('Literal *stars* stay');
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
  } finally {
    if (boardId) db.cleanup({ boardIds: [boardId] });
  }
});
