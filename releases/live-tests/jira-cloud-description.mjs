import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { adfPlainText } from '../../models/lib/externalParsers.js';
import { jiraAdfLinkMetadata, jiraTextToMarkdown } from '../../models/lib/jiraWikiMarkup.js';
import jiraDescription from '../../models/lib/jiraDescriptionWriteBack.js';

async function readJson(address, headers) {
  const response = await fetch(address, { headers, redirect: 'error', signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error('Jira Cloud answered HTTP ' + response.status);
  return response.json();
}

function protectedParts(node) {
  const own = ['embedCard', 'mediaInline'].includes(node.type) ? [node] : [];
  const links = (node.marks || []).filter(mark => mark.type === 'link' &&
    Object.keys(jiraAdfLinkMetadata(mark.attrs || {}) || {}).length > 0);
  return [...own, ...links, ...(node.content || []).flatMap(protectedParts)];
}

function positionedBlockLinks(parent, path = []) {
  return (parent.content || []).flatMap((node, index) => {
    const position = [...path, { index, type: parent.type, attrs: parent.attrs }];
    return node.type === 'blockCard' && ['expand', 'tableCell', 'tableHeader'].includes(parent.type)
      ? [{ parent: parent.type, position, node }]
      : positionedBlockLinks(node, position);
  });
}

export default async function run({ log = console.log, read = readJson, env = process.env } = {}) {
  const url = env.WEKAN_LIVE_JIRA_URL?.trim();
  const token = env.WEKAN_LIVE_JIRA_TOKEN?.trim();
  const username = env.WEKAN_LIVE_JIRA_USERNAME?.trim();
  const key = env.WEKAN_LIVE_JIRA_DESCRIPTION_ISSUE?.trim().toUpperCase();
  if (!url || !token || !username || !key) {
    log('SKIP jira-cloud-description: set WEKAN_LIVE_JIRA_URL, WEKAN_LIVE_JIRA_TOKEN, WEKAN_LIVE_JIRA_USERNAME and WEKAN_LIVE_JIRA_DESCRIPTION_ISSUE');
    return 'skipped';
  }

  const site = new URL(url);
  if (site.protocol !== 'https:' || !site.hostname.endsWith('.atlassian.net') ||
      site.username || site.password || site.search || site.hash || site.pathname !== '/') {
    throw new Error('Provide the HTTPS origin of a Jira Cloud site.');
  }
  if (!/^[A-Z][A-Z0-9_]{0,127}-[1-9]\d{0,15}$/.test(key)) throw new Error('Provide a Jira issue key.');
  const issue = await read(new URL('/rest/api/3/issue/' + key + '?fields=description', site).href, {
    Authorization: 'Basic ' + Buffer.from(username + ':' + token).toString('base64'),
    Accept: 'application/json',
  });
  assert.ok(issue?.key === key && issue.fields?.description?.type === 'doc',
    'The issue must have a Jira Cloud description');
  const before = issue.fields.description;
  const protectedBefore = protectedParts(before);
  const positionedLinks = positionedBlockLinks(before);
  assert.ok(protectedBefore.some(node => node.type === 'embedCard') &&
    protectedBefore.some(node => node.type === 'mediaInline') &&
    protectedBefore.some(node => node.type === 'link'),
  'Use a description with an embedded link, inline media and a Jira-managed link mark');

  assert.ok(positionedLinks.some(link => link.parent === 'expand'),
    'Use a description with a block link card inside an expandable section');
  assert.ok(positionedLinks.some(link => link.parent === 'tableCell' || link.parent === 'tableHeader'),
    'Use a description with a block link card inside a table cell');

  const edit = jiraTextToMarkdown(before, adfPlainText).trimEnd() + '\n\nWeKan verification paragraph.';
  const after = jiraDescription.jiraCloudDescription(edit, before);
  assert.ok(isDeepStrictEqual(protectedParts(after), protectedBefore),
    'The edit must preserve the protected Jira nodes');
  assert.ok(isDeepStrictEqual(positionedBlockLinks(after), positionedLinks),
    'The edit must keep each block link in its original expandable section or table cell');
  jiraDescription.assertEquivalentDescription(edit, jiraTextToMarkdown(after, adfPlainText));
  log('PASS jira-cloud-description: the local edit preserves embedded links, inline media, link metadata and block links in expandable sections and tables');
  return 'passed';
}
