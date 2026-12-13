import assert from 'node:assert/strict';
import { parseDocument, DomUtils } from 'htmlparser2';
import { jiraIssueExtras } from '../../models/lib/jiraIssueExtras.js';
import { jiraWikiBaseUrl, jiraWikiImageFilename, jiraWikiToMarkdown, linkImportedJiraAttachments } from '../../models/lib/jiraWikiMarkup.js';
import jiraDescription from '../../models/lib/jiraDescriptionWriteBack.js';

async function readJson(address, headers) {
  const response = await fetch(address, { headers, redirect: 'error', signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error('Jira Data Center answered HTTP ' + response.status);
  return response.json();
}

function imageInLinkedCell(image) {
  let link;
  for (let parent = image.parent; parent; parent = parent.parent) {
    if (parent.name === 'a' && parent.attribs?.href) link = parent;
    if (['td', 'th'].includes(parent.name)) return Boolean(link);
  }
  return false;
}

function verifyCommentAttachments(issue) {
  const { attachments, comments } = jiraIssueExtras(issue);
  const duplicateNames = new Set(attachments.filter(file => file.ambiguousName).map(file => file.name));
  const links = Object.fromEntries(attachments.filter(file => !file.ambiguousName)
    .map(file => [file.name, '/wekan-check/attachment']));
  assert.ok(duplicateNames.size, 'Use an issue with two attachments that have the same filename');

  const bodies = comments.map(comment => comment.text);
  const ambiguousImage = bodies.flatMap(body => [...body.matchAll(/!\[[^\]\n]*\]\(([^\s)>]+)[^\n)]*\)/g)])
    .find(match => duplicateNames.has(jiraWikiImageFilename(match[1])));
  assert.ok(ambiguousImage, 'Use a comment with an inline image referencing a duplicate filename');
  assert.ok(linkImportedJiraAttachments(ambiguousImage[0], links) === ambiguousImage[0],
    'The ambiguous image must retain its unresolved reference');
  assert.ok(bodies.some(body => /\[\^/.test(body) && linkImportedJiraAttachments(body, links).includes('](/wekan-check/attachment)')),
    'Use a comment containing a wiki file reference to an attachment with a unique filename');

  const duplicateUrls = Object.fromEntries(attachments.filter(file => file.ambiguousName)
    .map(file => [file.url, '/wekan-check/exact-attachment']));
  assert.ok(bodies.some(body => linkImportedJiraAttachments(body, duplicateUrls).includes('](/wekan-check/exact-attachment)')),
    'Use a comment containing the exact URL of one of the same-name attachments');

  const baseUrl = jiraWikiBaseUrl(issue);
  assert.ok(baseUrl, 'Jira must return the attachment issue’s API URL');
  const sourceRows = (issue.fields.comment.comments || []).flatMap(comment =>
    typeof comment.body === 'string' ? comment.body.split(/\r?\n/).filter(line => /^\|[^|]/.test(line.trim())) : []);
  const tableLink = /\[[^\[\]|\n]+\|(\/(?![\\/])[^\[\]|\s\\]+)\]/g;
  const tableLinks = Object.fromEntries(attachments.filter(file => file.url)
    .map(file => [file.url, '/wekan-check/table-attachment']));
  assert.ok(sourceRows.some(row => {
    const matchesAttachment = [...row.matchAll(tableLink)].some(([, path]) =>
      Object.hasOwn(tableLinks, new URL(path, baseUrl).href));
    if (!matchesAttachment) return false;
    const markdown = jiraWikiToMarkdown(row.trim(), { baseUrl });
    const imported = linkImportedJiraAttachments(markdown, tableLinks, { baseUrl });
    return imported.split('\n').some(line => /^\|.*\]\(\/wekan-check\/table-attachment\).*\|$/.test(line));
  }), 'Use a comment with a site-relative attachment link in a wiki table cell');

  const linkedThumbnail = /\[!([^!|\n]+)\|thumbnail!\|(\/(?![\\/])[^\[\]|\s\\]+)\]/g;
  const thumbnailLinks = Object.fromEntries(attachments.filter(file => !file.ambiguousName)
    .map(file => [file.name, '/wekan-check/thumbnail']));
  assert.ok(sourceRows.some(row => {
    const matchesAttachment = [...row.matchAll(linkedThumbnail)].some(([, name, path]) =>
      Object.hasOwn(thumbnailLinks, name) && Object.hasOwn(tableLinks, new URL(path, baseUrl).href));
    if (!matchesAttachment) return false;
    const markdown = jiraWikiToMarkdown(row.trim(), { baseUrl });
    const imported = linkImportedJiraAttachments(markdown, { ...tableLinks, ...thumbnailLinks }, { baseUrl });
    return imported.split('\n').some(line => /^\|.*\[!\[[^\]\n]+\]\(\/wekan-check\/thumbnail "jira-image-options:thumbnail"\)\]\(\/wekan-check\/table-attachment\).*\|$/.test(line));
  }), 'Use a comment table with a clickable thumbnail linking to a site-relative attachment URL');
}

function verifyNestedQuote(issue, key) {
  const fixture = [
    '{quote}', 'Outer before', '{quote}', 'Inner first', '', 'Inner second',
    '{quote}', 'Outer after', '{quote}',
  ].join('\n');
  const description = issue?.fields?.description;
  const html = issue?.renderedFields?.description;
  assert.ok(issue?.key === key && typeof description === 'string' &&
    description.replace(/\r\n?/g, '\n').trim() === fixture && typeof html === 'string',
    'Use the documented nested quote fixture with Jira wiki rendering enabled');

  const rendered = parseDocument(html);
  const quotes = DomUtils.getElementsByTagName('blockquote', rendered.children);
  const paragraphs = quote => DomUtils.findAll(node => node.name === 'p', quote.children)
    .map(paragraph => DomUtils.textContent(paragraph).trim());
  assert.ok(quotes.length === 2 && DomUtils.getElementsByTagName('blockquote', quotes[0].children)[0] === quotes[1] &&
    JSON.stringify(paragraphs(quotes[1])) === JSON.stringify(['Inner first', 'Inner second']) &&
    JSON.stringify(paragraphs(quotes[0])) === JSON.stringify(['Outer before', 'Inner first', 'Inner second', 'Outer after']) &&
    !DomUtils.innerText(rendered).includes('{quote}'),
    'Jira must render both inner paragraphs inside a nested quotation and keep the surrounding outer text');
}

export default async function run({ log = console.log, read = readJson, env = process.env } = {}) {
  const url = env.WEKAN_LIVE_JIRA_URL?.trim();
  const token = env.WEKAN_LIVE_JIRA_TOKEN?.trim();
  const key = env.WEKAN_LIVE_JIRA_DC_DESCRIPTION_ISSUE?.trim().toUpperCase();
  const attachmentKey = env.WEKAN_LIVE_JIRA_DC_ATTACHMENT_ISSUE?.trim().toUpperCase();
  const quoteKey = env.WEKAN_LIVE_JIRA_DC_NESTED_QUOTE_ISSUE?.trim().toUpperCase();
  if (!url || !token || !key) {
    log('SKIP jira-data-center-description: set WEKAN_LIVE_JIRA_URL, WEKAN_LIVE_JIRA_TOKEN and WEKAN_LIVE_JIRA_DC_DESCRIPTION_ISSUE');
    return 'skipped';
  }

  const site = new URL(url);
  if (site.protocol !== 'https:' || site.hostname.endsWith('.atlassian.net') ||
      site.username || site.password || site.search || site.hash) {
    throw new Error('Provide the HTTPS base URL for Jira Data Center.');
  }
  if (!/^[A-Z][A-Z0-9_]{0,127}-[1-9]\d{0,15}$/.test(key)) throw new Error('Provide a Jira issue key.');
  const issueBase = site.href.replace(/\/+$/, '') + '/rest/api/2/issue/';
  const headers = { Authorization: 'Bearer ' + token, Accept: 'application/json' };
  const issue = await read(issueBase + key + '?fields=description&expand=renderedFields', headers);
  assert.ok(issue?.key === key && typeof issue.fields?.description === 'string' &&
    typeof issue.renderedFields?.description === 'string', 'The issue must have wiki text and a rendered description');

  const before = issue.fields.description.replace(/\r\n?/g, '\n');
  const rendered = parseDocument(issue.renderedFields.description);
  const images = DomUtils.getElementsByTagName('img', rendered.children);
  assert.ok(images.some(imageInLinkedCell), 'Use a description with an image linked from inside a table cell');
  const markdown = jiraWikiToMarkdown(before);
  assert.ok(/\[!\[/.test(markdown) && /jira-image-options:[^"]*thumbnail/.test(markdown),
    'Use a description with a linked image and thumbnail options in wiki markup');

  const paragraph = 'WeKan verification paragraph.';
  const edit = markdown.trimEnd() + '\n\n' + paragraph;
  const after = jiraDescription.jiraDataCenterDescription(edit, before, jiraWikiToMarkdown);
  // Report only a generic failure, since the description can contain private text.
  assert.ok(after === before.trimEnd() + '\n\n' + paragraph,
    'The edit must preserve the original wiki markup, including image names, options and links');
  jiraDescription.assertEquivalentDescription(edit, jiraWikiToMarkdown(after));
  if (attachmentKey) {
    if (!/^[A-Z][A-Z0-9_]{0,127}-[1-9]\d{0,15}$/.test(attachmentKey)) throw new Error('Provide a Jira attachment issue key.');
    const attachmentIssue = await read(issueBase + attachmentKey + '?fields=attachment,comment', headers);
    assert.ok(attachmentIssue?.key === attachmentKey, 'Jira must return the selected attachment issue');
    verifyCommentAttachments(attachmentIssue);
    log('PASS jira-data-center-description: checked exact comment links, duplicate image names and site-relative table links and thumbnails');
  }
  if (quoteKey) {
    if (!/^[A-Z][A-Z0-9_]{0,127}-[1-9]\d{0,15}$/.test(quoteKey)) throw new Error('Provide a Jira nested quote issue key.');
    const quoteIssue = await read(issueBase + quoteKey + '?fields=description&expand=renderedFields', headers);
    verifyNestedQuote(quoteIssue, quoteKey);
    log('PASS jira-data-center-description: checked rendered nested wiki quotations');
  }
  log('PASS jira-data-center-description: checked the rendered linked table image and preserved wiki markup in the outgoing edit');
  return 'passed';
}
