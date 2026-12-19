'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

async function main() {
  const { parseJiraIssueXml } = await import('../models/lib/jiraXmlImport.js');
  const { jiraIssueExtras, jiraPageWarnings } = await import('../models/lib/jiraIssueExtras.js');
  const { scopedExternalDocument } = await import('../models/lib/scopedExternalImport.js');
  const { documentForFile } = await import('../models/lib/importManyFiles.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const xml = fs.readFileSync(path.join(__dirname, 'fixtures/import-formats/jira-issues.xml'), 'utf8');
  const document = parseJiraIssueXml(xml);
  const [parent, child] = document.issues;
  assert.equal(parent.fields.description, '**Important** work');
  assert.equal(parent.fields.comment.comments[0].body, 'A **comment**');
  assert.equal(parent.fields.comment.comments[0].author.name, 'bob');
  assert.equal(parent.fields.comment.comments[0].created, '2026-12-19T04:25:29.000Z');
  assert.equal(parent.fields.attachment[0].content, 'https://jira.example.test/jira/secure/attachment/5/test%20file.txt');
  assert.deepEqual(child.fields.parent, { key: 'DEMO-1' });
  const extra = jiraIssueExtras(parent, { names: document.names, importedKeys: new Set(['DEMO-1', 'DEMO-2']), textMarkdown: true });
  assert.equal(extra.comments[0].text, 'A **comment**');
  assert.deepEqual(extra.checklists[0].items.map(item => item.title), ['[DEMO-9]']);
  assert.deepEqual(extra.custom_fields.Team, ['Blue', 'Green']);
  assert.deepEqual(extra.attachments, [{ name: 'test file.txt', url: 'https://jira.example.test/jira/secure/attachment/5/test%20file.txt' }]);
  const scoped = scopedExternalDocument(document, { source: 'jira' });
  assert.match(scoped.cards[0].title, /\[DEMO-1\]/);
  assert.equal(scoped.cards[0].description, '**Important** work');
  assert.ok(jiraPageWarnings(document).some(warning => /later result pages/.test(warning.reason)));
  assert.ok(jiraPageWarnings(document).some(warning => /not a full backup/.test(warning.reason)));
  assert.deepEqual(documentForFile('jira', 'issues.xml', Buffer.from(xml)), document);
  assert.deepEqual(documentForFile('jira', 'issues.json', Buffer.from('{"issues":[]}')), { issues: [] });
  const unsafeLink = parseJiraIssueXml(xml.replace('https://jira.example.test/jira/browse/DEMO-1', 'javascript:alert(1)'));
  const skippedAttachment = jiraIssueExtras(unsafeLink.issues[0], { textMarkdown: true });
  assert.deepEqual(skippedAttachment.attachments, []);
  assert.ok(skippedAttachment.unsupported.some(loss => loss.path.includes('/attachment/0')));
  assert.throws(() => parseJiraIssueXml('<!DOCTYPE rss [<!ENTITY x SYSTEM "file:///etc/passwd">]><rss>&x;</rss>'), /Invalid/);
  assert.throws(() => parseJiraIssueXml('<rss><channel><item/></channel></rss>'), /not a Jira/i);
  assert.throws(() => parseJiraIssueXml(xml.replace('DEMO-2</key>', 'DEMO-1</key>')), /duplicate/);
  assert.throws(() => parseJiraIssueXml(xml.replace('start="0"', 'start="bad"')), /pagination/);
  assert.throws(() => parseJiraIssueXml(xml.replace('</item>', '</wrong>')), /Invalid/);
  const issueFeed = `<?xml version="1.0"?><rss><channel><issue start="1" end="2" total="3"/>
    <item><title>[TEST-1] Feed issue</title><pubDate>Sat, 19 Dec 2026 05:44:35 +0200</pubDate>
    <description><![CDATA[<table><tr><td><b>Status:</b></td><td>Doing</td></tr>
    <tr><td><b>Labels:</b></td><td>one two</td></tr>
    <tr><td><b>Assignee:</b></td><td><a rel="alice">Alice</a></td></tr></table>
    <table><tr><td id="descriptionArea"><p>Hello <b>world</b></p></td></tr></table>
    <table><tr id="comment-header-3"><td>Comment by <a rel="bob">Bob</a></td></tr>
    <tr id="comment-body-3"><td><p>Comment text</p></td></tr></table>]]></description></item>
    </channel></rss>`;
  const rss = parseJiraIssueXml(issueFeed);
  assert.equal(rss.jiraRssExport, 'issues');
  assert.deepEqual(rss.issues[0].fields.labels, ['one', 'two']);
  assert.equal(rss.issues[0].fields.description, 'Hello **world**');
  assert.equal(rss.issues[0].fields.updated, '2026-12-19T03:44:35.000Z');
  assert.equal(rss.issues[0].fields.created, undefined);
  assert.equal(rss.issues[0].fields.assignee.name, 'alice');
  assert.equal(rss.issues[0].fields.comment.comments[0].author.displayName, 'Bob');
  assert.ok(jiraPageWarnings(rss).some(warning => /earlier result pages/.test(warning.reason)));
  assert.ok(jiraPageWarnings(rss).some(warning => /later result pages/.test(warning.reason)));
  assert.ok(jiraPageWarnings(rss).some(warning => /partial view/.test(warning.reason)));
  assert.deepEqual(documentForFile('jira', 'issues.rss', Buffer.from(issueFeed)), rss);
  const commentFeed = `<rss><channel><comment start="0" end="2" total="2"/>
    <item><title>RE: [TEST-1] Feed issue</title><link>https://jira.example.test/browse/TEST-1?focusedId=3#comment-3</link>
    <pubDate>Sat, 19 Dec 2026 05:40:11 +0200</pubDate><author>Bob</author>
    <description><![CDATA[<p>A comment</p><table><tr><td>user content</td></tr></table>
    <table><tr><td>Author:</td><td><a href="https://jira.example.test/browse/TEST-1">TEST-1</a></td></tr></table>]]></description></item>
    <item><title>RE: [TEST-1] Feed issue</title><description><![CDATA[<p>Second comment</p>]]></description></item>
    </channel></rss>`;
  const commentRss = parseJiraIssueXml(commentFeed);
  assert.equal(commentRss.issues.length, 1);
  assert.equal(commentRss.issues[0].fields.comment.comments.length, 2);
  assert.match(commentRss.issues[0].fields.comment.comments[0].body, /user content/);
  assert.doesNotMatch(commentRss.issues[0].fields.comment.comments[0].body, /Author:/);
  assert.equal(commentRss.issues[0].fields.comment.comments[0].id, '3');
  assert.equal(commentRss.issues[0].fields.comment.comments[0].created, '2026-12-19T03:40:11.000Z');
  assert.throws(() => parseJiraIssueXml(issueFeed.replace('[TEST-1]', 'not a Jira issue')), /RSS issue title/);
  assert.throws(() => parseJiraIssueXml(commentFeed.replace('start="0"', 'start="bad"')), /pagination/);
  assert.throws(() => parseJiraIssueXml(issueFeed.replace('<p>Hello <b>world</b></p>',
    '<div>'.repeat(65) + 'deep' + '</div>'.repeat(65))), /too complex/);
  const exported = formatters.jiraxml({
    board: { title: 'Board & team' },
    items: [
      { cardId: 'parent', title: 'One <two>', listTitle: 'Doing',
        description: '**Important** & safe\n\n**Links**\n\n- [Reference](https://example.test/issue)',
        labels: ['release-ready'], owner: 'alice', createdAt: '2026-12-19T04:25:29.000Z',
        comments: [{ text: 'A **comment**', author: 'bob', date: '2026-12-19T04:25:29.000Z' }],
        customFields: { Team: 'Blue' }, attachmentRefs: [{ id: 'opaque', name: 'note.txt', size: 12 }],
        jiraRemoteLinks: [{ title: 'Reference', url: 'https://example.test/issue' },
          { title: 'Unsafe', url: 'javascript:alert(1)' }] },
      { cardId: 'child', title: 'Child', listTitle: 'Doing', parentCardId: 'parent' },
    ],
  });
  const roundTrip = parseJiraIssueXml(exported);
  assert.equal(roundTrip.issues[0].fields.summary, 'One <two>');
  assert.equal(roundTrip.issues[0].fields.description,
    '**Important** & safe\n\n**Links**\n\n- [Reference](https://example.test/issue)');
  assert.deepEqual(roundTrip.issues[0].fields.labels, ['release-ready']);
  assert.equal(roundTrip.issues[0].fields.comment.comments[0].body, 'A **comment**');
  assert.equal(roundTrip.issues[0].fields.attachment[0].filename, 'note.txt');
  assert.ok(jiraIssueExtras(roundTrip.issues[0], { textMarkdown: true }).unsupported
    .some(loss => loss.path.includes('/attachment/0')));
  assert.equal(roundTrip.issues[1].fields.parent.key, roundTrip.issues[0].key);
  assert.equal(roundTrip.issues[0].fields[Object.keys(roundTrip.names)[0]], 'Blue');
  const rssInput = { board: { title: 'Board & team' }, items: [
    { cardId: 'rss', title: 'Issue <one>', listTitle: 'Doing', description: '**Text**',
      labels: ['release-ready'], modifiedAt: '2026-12-19T03:44:35.000Z',
      comments: [{ text: 'Comment **one**', author: 'bob', date: '2026-12-19T03:40:11.000Z' }] },
  ] };
  const exportedIssueRss = parseJiraIssueXml(formatters.jirarss(rssInput));
  assert.equal(exportedIssueRss.issues[0].fields.summary, 'Issue <one>');
  assert.equal(exportedIssueRss.issues[0].fields.description, '**Text**');
  assert.equal(exportedIssueRss.issues[0].fields.status.name, 'Doing');
  assert.deepEqual(exportedIssueRss.issues[0].fields.labels, ['release-ready']);
  assert.equal(exportedIssueRss.issues[0].fields.comment.comments[0].body, 'Comment **one**');
  const exportedCommentRss = parseJiraIssueXml(formatters.jiracommentrss(rssInput));
  assert.equal(exportedCommentRss.issues[0].fields.summary, 'Issue <one>');
  assert.equal(exportedCommentRss.issues[0].fields.comment.comments[0].body, 'Comment **one**');
  assert.equal(exportedCommentRss.issues[0].fields.comment.comments[0].author.displayName, 'bob');
  assert.throws(() => formatters.jirarss({ board: { title: 'Board' },
    items: [{ cardId: 'x', title: 'invalid\u0001', listTitle: 'Doing' }] }), /invalid XML character/);
  assert.throws(() => formatters.jiraxml({ board: { title: 'B' },
    items: [{ cardId: 'x', title: 'invalid\u0001', listTitle: 'To do' }] }), /invalid XML character/);
  console.log('Jira XML import tests passed');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
