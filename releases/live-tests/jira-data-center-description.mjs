import assert from 'node:assert/strict';
import { parseDocument, DomUtils } from 'htmlparser2';
import { jiraWikiToMarkdown } from '../../models/lib/jiraWikiMarkup.js';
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

export default async function run({ log = console.log, read = readJson, env = process.env } = {}) {
  const url = env.WEKAN_LIVE_JIRA_URL?.trim();
  const token = env.WEKAN_LIVE_JIRA_TOKEN?.trim();
  const key = env.WEKAN_LIVE_JIRA_DC_DESCRIPTION_ISSUE?.trim().toUpperCase();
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
  const endpoint = site.href.replace(/\/+$/, '') + '/rest/api/2/issue/' + key + '?fields=description&expand=renderedFields';
  const issue = await read(endpoint, { Authorization: 'Bearer ' + token, Accept: 'application/json' });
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
  log('PASS jira-data-center-description: checked the rendered linked table image and preserved wiki markup in the outgoing edit');
  return 'passed';
}
