'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Papa = require('papaparse');

async function main() {
  const { isJiraCsv, parseJiraCsv } = await import('../models/lib/jiraCsvImport.js');
  const { parseJiraMarkup } = await import('../models/lib/jiraHtmlImport.js');
  const { formatJiraCsv } = await import('../models/lib/jiraCsvExport.js');
  const { formatJiraHtml } = await import('../models/lib/jiraXmlExport.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const { jiraIssueExtras, jiraPageWarnings } = await import('../models/lib/jiraIssueExtras.js');
  const { documentForFile } = await import('../models/lib/importManyFiles.js');
  const { scopedExternalDocument } = await import('../models/lib/scopedExternalImport.js');
  const html = fs.readFileSync(path.join(__dirname, 'fixtures/import-formats/jira-issues.html'), 'utf8');
  const htmlDocument = parseJiraMarkup(html);
  assert.equal(htmlDocument.issues[0].fields.summary, 'HTML & task');
  assert.equal(htmlDocument.issues[0].fields.status.name, 'Doing');
  const htmlFields = jiraIssueExtras(htmlDocument.issues[0], { names: htmlDocument.names }).custom_fields;
  assert.equal(htmlFields['Jira HTML Created [created]'], '19/Dec/26 5:40 AM');
  assert.equal(htmlFields['Jira HTML Team [customfield_10100]'], 'Blue team');
  assert.equal(htmlFields['Jira HTML Issue id'], '123');
  assert.ok(jiraPageWarnings(htmlDocument).some(item => /partial view/.test(item.reason)));
  assert.deepEqual(documentForFile('jira', 'issues.html', Buffer.from(html)), htmlDocument);
  assert.equal(scopedExternalDocument(htmlDocument, { source: 'jira' }).cards.length, 1);
  assert.throws(() => parseJiraMarkup('<html><body>No issues</body></html>'), /full-content issue tables/);
  assert.throws(() => parseJiraMarkup(html.replace('data-id="status"', 'data-id="summary"')), /duplicated/);
  assert.throws(() => parseJiraMarkup(html.replace('<td>Blue team</td>', '')), /does not match/);
  const withScript = parseJiraMarkup(html.replace('Blue team', 'Blue team<script>unsafe()</script>'));
  assert.equal(jiraIssueExtras(withScript.issues[0], { names: withScript.names }).custom_fields['Jira HTML Team [customfield_10100]'], 'Blue team');
  const withoutSummary = html.replace('<th data-id="summary">Summary</th>', '')
    .replace('<td><p>HTML &amp; task</p></td>', '');
  const noSummary = parseJiraMarkup(withoutSummary);
  assert.equal(noSummary.issues[0].fields.summary, 'HTML-1');
  assert.ok(jiraPageWarnings(noSummary).some(item => /Summary column/.test(item.reason)));
  const full = fs.readFileSync(path.join(__dirname, 'fixtures/import-formats/jira-full-content.html'), 'utf8');
  const fullDoc = parseJiraMarkup(full);
  assert.deepEqual(fullDoc.issues.map(issue => issue.key), ['FULL-1', 'FULL-2']);
  assert.equal(fullDoc.issues[0].fields.description, '**Important** work');
  assert.equal(fullDoc.issues[0].fields.comment.comments[0].body, 'First comment');
  assert.equal(fullDoc.issues[0].fields.comment.comments[0].author.name, 'alice');
  assert.deepEqual(fullDoc.issues[0].fields.customfield_900001, ['Alice']);
  assert.equal(jiraIssueExtras(fullDoc.issues[0], { names: fullDoc.names }).custom_fields['Jira HTML Original Estimate'], '2 hours');
  assert.equal(jiraIssueExtras(fullDoc.issues[0], { names: fullDoc.names }).custom_fields['Jira HTML Component/s'], 'API');
  assert.equal(fullDoc.issues[1].fields.description, 'Second description');
  assert.equal(fullDoc.issues[1].fields.comment, undefined);
  assert.deepEqual(documentForFile('jira', 'issues.doc', Buffer.from(full)), fullDoc);
  assert.throws(() => parseJiraMarkup(full.replace('FULL-2', 'FULL-1')), /duplicate/);
  const csv = Papa.unparse([
    ['Summary', 'Issue key', 'Issue id', 'Status', 'Labels', 'Labels', 'Comment', 'Comment',
      'Attachment', 'Custom field (Team)', 'Created'],
    ['A, task', 'DEMO-1', '123', 'Doing', 'release-ready', 'two',
      '19/Dec/26 5:40 AM;alice;A; comment\nwith a line;;;',
      '19/Dec/26 6:40 AM;bob;Another comment;;;',
      '19/Dec/26 6:40 AM;alice;a;file.txt;https://jira.example.test/secure/attachment/1/a%3Bfile.txt',
      'Blue', '19/Dec/26 5:40 AM'],
  ]);
  assert.ok(isJiraCsv(csv));
  const document = parseJiraCsv(csv);
  const issue = document.issues[0];
  assert.equal(issue.fields.summary, 'A, task');
  assert.deepEqual(issue.fields.labels, ['release-ready', 'two']);
  assert.equal(issue.fields.comment.comments[0].body, 'A; comment\nwith a line');
  assert.equal(issue.fields.comment.comments[1].author.name, 'bob');
  assert.equal(issue.fields.attachment[0].filename, 'a;file.txt');
  const extras = jiraIssueExtras(issue, { names: document.names });
  assert.equal(extras.comments.length, 2);
  assert.equal(extras.custom_fields.Team, 'Blue');
  assert.equal(extras.custom_fields['Jira CSV Issue id'], '123');
  assert.equal(extras.custom_fields['Jira CSV Created'], '19/Dec/26 5:40 AM');
  assert.equal(extras.attachments[0].name, 'a;file.txt');
  assert.ok(jiraPageWarnings(document).some(item => /timezone-free/.test(item.reason)));
  assert.deepEqual(documentForFile('jira', 'jira.csv', Buffer.from(csv)), document);
  assert.equal(scopedExternalDocument(document, { source: 'jira' }).cards.length, 1);
  const current = parseJiraCsv('Issue key,Issue id,Status\nDEMO-2,124,Done');
  assert.equal(current.issues[0].fields.summary, 'DEMO-2');
  assert.ok(jiraPageWarnings(current).some(item => /Summary column/.test(item.reason)));
  assert.equal(isJiraCsv('Title,Status\nHello,Doing'), false);
  assert.throws(() => parseJiraCsv('Title,Status\nHello,Doing'), /Issue key/);
  assert.throws(() => parseJiraCsv('Issue key,Issue id\nD-1,1\nD-1,2'), /duplicate/);
  assert.throws(() => parseJiraCsv('Issue key,Issue id\nD-1,1,unmapped'), /without column headers/);
  assert.throws(() => parseJiraCsv('Issue key,,Issue id\nD-1,unmapped,1'), /without column headers/);
  assert.equal(parseJiraCsv('Issue key,Issue id\nD-1,1,').issues.length, 1);
  const unusualVotes = parseJiraCsv('Issue key,Issue id,Votes\nD-1,1,unknown');
  assert.equal(jiraIssueExtras(unusualVotes.issues[0], { names: unusualVotes.names }).custom_fields['Jira CSV Votes'], 'unknown');
  const collision = parseJiraCsv('Issue key,Issue id,Custom field (Jira CSV Issue id)\nD-1,123,source value');
  const collisionFields = jiraIssueExtras(collision.issues[0], { names: collision.names }).custom_fields;
  assert.equal(collisionFields['Jira CSV Issue id'], '123');
  assert.equal(collisionFields['Jira CSV Issue id (2)'], 'source value');
  assert.throws(() => parseJiraCsv('Issue key,Issue id,Comment\nD-1,1,broken'), /malformed/);
  assert.throws(() => parseJiraCsv('Issue key,Issue id,Attachment\nD-1,1,broken'), /malformed/);
  assert.throws(() => parseJiraCsv('Issue key,Issue id\n"broken,1'), /unclosed quote/);
  const source = { board: { name: 'Board' }, names: { customfield_1: 'Team' }, issues: [
    { key: 'TEST-1', fields: { summary: 'A, task', status: { name: 'Doing' },
      labels: ['release-ready', 'two'], customfield_1: 'Blue',
      comment: { comments: [{ author: { name: 'bob' }, body: 'A; comment\nline' }] } } },
    { key: 'TEST-2', fields: { summary: '=1+2', status: { name: 'Done' }, labels: [] } },
  ] };
  for (const fullContent of [false, true]) {
    const formatted = formatJiraHtml(source, fullContent);
    const restored = parseJiraMarkup(formatted);
    assert.equal(restored.issues[0].fields.summary, 'A, task');
    assert.equal(restored.issues[0].fields.status.name, 'Doing');
    if (fullContent) assert.equal(restored.issues[0].fields.comment.comments[0].body, 'A; comment\nline');
    else assert.equal(jiraIssueExtras(restored.issues[0], { names: restored.names }).custom_fields['Jira HTML Team [customfield_1]'], 'Blue');
    const unsafe = formatJiraHtml({ issues: [{ key: 'SAFE-1', fields: { summary: '<ScRiPt>alert(1)</ScRiPt>' } }] }, fullContent);
    assert.ok(unsafe.includes('&lt;ScRiPt&gt;'));
    assert.ok(unsafe.includes('&lt;/ScRiPt&gt;'));
    assert.equal(parseJiraMarkup(unsafe).issues[0].fields.summary, '<ScRiPt>alert(1)</ScRiPt>');
  }
  for (const excel of [false, true]) {
    const formatted = formatJiraCsv(source, excel);
    assert.equal(formatted.startsWith('\uFEFF'), excel);
    const exported = parseJiraCsv(formatted);
    assert.equal(exported.issues[0].fields.summary, 'A, task');
    assert.deepEqual(exported.issues[0].fields.labels, ['release-ready', 'two']);
    assert.equal(exported.issues[0].fields.comment.comments[0].body, 'A; comment\nline');
    assert.equal(jiraIssueExtras(exported.issues[0], { names: exported.names }).custom_fields.Team, 'Blue');
    assert.equal(exported.issues[1].fields.summary, "'=1+2");
  }
  assert.throws(() => formatJiraCsv({ issues: [{ key: 'X-1', fields: {
    comment: { comments: [{ author: { name: 'a;b' }, body: 'text' }] },
  } }] }), /semicolon/);
  for (const format of ['jiracsv', 'jiraexcelcsv']) {
    const result = parseJiraCsv(formatters[format]({ board: { title: 'Board' }, items: [
      { cardId: 'c1', title: 'Exported', listTitle: 'Doing', labels: ['release-ready'],
        comments: [{ author: 'bob', text: 'Comment' }], customFields: { Team: 'Blue' } },
    ] }));
    assert.equal(result.issues[0].fields.summary, 'Exported');
    assert.deepEqual(result.issues[0].fields.labels, ['release-ready']);
    assert.equal(result.issues[0].fields.comment.comments[0].body, 'Comment');
  }
  console.log('Jira CSV import tests passed');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
