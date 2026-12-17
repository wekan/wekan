import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { adfPlainText } from '../../models/lib/externalParsers.js';
import { jiraAdfLinkMetadata, jiraAdfTextLayout, jiraTextToMarkdown } from '../../models/lib/jiraWikiMarkup.js';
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

function positionedNodes(parent, matches, path = []) {
  return (parent.content || []).flatMap((node, index) => {
    const position = [...path, { index, type: parent.type, attrs: parent.attrs }];
    return matches(node, parent, index)
      ? [{ parent: parent.type, position, node }, ...positionedNodes(node, matches, position)]
      : positionedNodes(node, matches, position);
  });
}

const blockLinks = node => positionedNodes(node, (child, parent) =>
  child.type === 'blockCard' && ['expand', 'tableCell', 'tableHeader'].includes(parent.type));
const embeddedLinks = node => positionedNodes(node, child => child.type === 'embedCard');
const externalMedia = node => positionedNodes(node, child =>
  ['mediaSingle', 'mediaGroup'].includes(child.type) && Array.isArray(child.content) &&
  child.content.some(media => media?.type === 'media' && media.attrs?.type === 'external'));
const captionedMedia = node => positionedNodes(node, child =>
  child.type === 'mediaSingle' && child.content?.[1]?.type === 'caption' && child.content[1].content?.length);
const positionedTextLayout = node => positionedNodes(node, jiraAdfTextLayout);
const panelBlockTypes = ['codeBlock', 'rule', 'blockCard'];
const positionedPanelBlocks = node => positionedNodes(node, (child, parent) =>
  parent.type === 'panel' && panelBlockTypes.includes(child.type) ||
  parent.type === 'nestedExpand' && child.type === 'rule');
const inTableCell = ({ position }) => position.some(step => ['tableCell', 'tableHeader'].includes(step.type));

function editPanelCode(before) {
  const expected = structuredClone(before);
  const blocks = positionedPanelBlocks(expected).filter(row => row.node.type === 'codeBlock');
  assert.ok(blocks.some(({ node }) => node.attrs?.wrap === true && node.attrs?.hideLineNumbers === true),
    'Include a wrapped panel code block with hidden line numbers');
  for (const [index, { node }] of blocks.entries()) {
    // Give identical snippets distinct edits so swapping the blocks cannot pass.
    const text = (node.content || []).map(part => part.text).join('').replace(/\r\n?/g, '\n');
    node.content = [{ type: 'text', text: 'Verified ' + (index + 1) + ': ' + text }];
  }
  return expected;
}

function checkPanelEmphasis(before) {
  const expected = structuredClone(before);
  const paragraphs = doc => positionedNodes(doc, (node, parent) =>
    node.type === 'paragraph' && parent.type === 'panel');
  let edits = 0;
  for (const { node } of paragraphs(expected)) {
    const content = node.content || [];
    for (let i = 0; i + 2 < content.length; i++) {
      const runs = content.slice(i, i + 3);
      if (!runs.every(run => run.type === 'text' && run.marks?.length && run.text?.trim())) continue;
      const marks = new Set(runs.flatMap(run => run.marks.map(mark => mark.type)));
      if (!['strike', 'strong', 'em'].every(type => marks.has(type))) continue;
      runs[1].text = 'Verified ' + runs[1].text;
      edits++;
      break;
    }
  }
  assert.ok(edits, 'Use adjacent strikethrough, bold and italic runs in one panel paragraph');
  const markdown = jiraTextToMarkdown(expected, adfPlainText);
  const after = jiraDescription.jiraCloudDescription(markdown, before);
  assert.ok(isDeepStrictEqual(paragraphs(after), paragraphs(expected)),
    'The edit must keep the original panel text and marks without extra markup');
  jiraDescription.assertEquivalentDescription(markdown, jiraTextToMarkdown(after, adfPlainText));
}

function checkTaskEdit(before) {
  const expected = structuredClone(before);
  const items = positionedNodes(expected, node => ['taskItem', 'blockTaskItem'].includes(node.type));
  const adjacent = positionedNodes(expected, (node, parent, index) => node.type === 'taskList' &&
    parent.content[index - 1]?.type === 'taskList');
  assert.ok(adjacent.length && ['TODO', 'DONE'].every(state =>
    items.some(({ node }) => node.attrs?.state === state)) &&
    items.some(({ node, position }) => node.type === 'blockTaskItem' &&
      node.content?.filter(child => child.type === 'paragraph').length >= 2 &&
      position.filter(step => step.type === 'taskList').length >= 2),
  'Use adjacent task lists with open and completed tasks and a nested multi-paragraph task');
  for (const { node } of items) {
    const blocks = node.type === 'taskItem' ? [node] : node.content;
    for (const block of blocks) {
      const first = block.content?.[0];
      assert.ok(first?.type === 'text' && !first.marks?.length && first.text.trim(),
        'Start each task paragraph with plain text');
      first.text = 'Verified ' + first.text;
    }
  }
  expected.content.unshift({ type: 'paragraph', content: [{ type: 'text', text: 'Verification.' }] });
  const edit = jiraTextToMarkdown(expected, adfPlainText);
  const after = jiraDescription.jiraCloudDescription(edit, before);
  const lists = doc => positionedNodes(doc, (node, parent) =>
    node.type === 'taskList' && parent.type !== 'taskList');
  assert.ok(isDeepStrictEqual(lists(after), lists(expected)),
    'The edit must preserve task IDs, nesting, positions, paragraph boundaries and states');
  jiraDescription.assertEquivalentDescription(edit, jiraTextToMarkdown(after, adfPlainText));
  const exported = jiraDescription.jiraCloudDescription(edit, null);
  assert.ok(isDeepStrictEqual(lists(exported), lists(expected)),
    'New issue export must preserve task IDs, nesting, positions, paragraph boundaries and states');
  jiraDescription.assertEquivalentDescription(edit, jiraTextToMarkdown(exported, adfPlainText));
}

export default async function run({ log = console.log, read = readJson, env = process.env } = {}) {
  const url = env.WEKAN_LIVE_JIRA_URL?.trim();
  const token = env.WEKAN_LIVE_JIRA_TOKEN?.trim();
  const username = env.WEKAN_LIVE_JIRA_USERNAME?.trim();
  const alignmentIssue = env.WEKAN_LIVE_JIRA_ALIGNMENT_ISSUE?.trim();
  const indentationIssue = env.WEKAN_LIVE_JIRA_INDENTATION_ISSUE?.trim();
  const smallTextIssue = env.WEKAN_LIVE_JIRA_SMALL_TEXT_ISSUE?.trim();
  const panelIssue = env.WEKAN_LIVE_JIRA_PANEL_ISSUE?.trim();
  const externalMediaIssue = env.WEKAN_LIVE_JIRA_EXTERNAL_MEDIA_ISSUE?.trim();
  const captionIssue = env.WEKAN_LIVE_JIRA_CAPTION_ISSUE?.trim();
  const taskIssue = env.WEKAN_LIVE_JIRA_TASK_ISSUE?.trim();
  const emphasisIssue = env.WEKAN_LIVE_JIRA_PANEL_EMPHASIS_ISSUE?.trim();
  const key = (taskIssue || emphasisIssue || captionIssue || externalMediaIssue || panelIssue || smallTextIssue || indentationIssue || alignmentIssue ||
    env.WEKAN_LIVE_JIRA_DESCRIPTION_ISSUE?.trim())?.toUpperCase();
  if (!url || !token || !username || !key) {
    log('SKIP jira-cloud-description: set the Jira Cloud URL, credentials and a description, alignment, indentation, small text, panel, panel emphasis, external media, task or caption issue key.');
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
  if (taskIssue) {
    checkTaskEdit(before);
    log('PASS jira-cloud-description: local edits and new issue export preserve adjacent and nested tasks');
    return 'passed';
  }
  if (emphasisIssue) {
    checkPanelEmphasis(before);
    log('PASS jira-cloud-description: the local panel edit preserves adjacent strike, bold and italic text');
    return 'passed';
  }
  const protectedBefore = protectedParts(before);
  const positionedLinks = blockLinks(before);
  const layoutBefore = positionedTextLayout(before);
  const panelBlocks = positionedPanelBlocks(before);
  const markType = indentationIssue ? 'indentation' : alignmentIssue ? 'alignment' : undefined;
  const mediaBefore = externalMedia(before);
  const captionsBefore = captionedMedia(before);
  const editSmallText = smallTextIssue && !captionIssue && !externalMediaIssue && !panelIssue;
  if (captionIssue) {
    assert.ok(captionsBefore.some(row => row.parent === 'doc') &&
      captionsBefore.some(row => row.parent === 'expand') && captionsBefore.some(inTableCell),
    'Use captioned images at the top level, inside an expandable section and in a table cell');
  } else if (externalMediaIssue) {
    assert.ok(mediaBefore.some(row => row.parent === 'expand') && mediaBefore.some(inTableCell),
      'Use external media both inside an expandable section and in a table cell');
  } else if (panelIssue) {
    const panelChildren = panelBlocks.filter(row => row.parent === 'panel');
    assert.ok(panelBlockTypes.every(type =>
      panelChildren.some(row => row.node.type === type && inTableCell(row)) &&
      panelChildren.some(row => row.node.type === type && !inTableCell(row))) &&
      panelBlocks.some(row => row.parent === 'nestedExpand' && inTableCell(row)),
    'Use code, a divider and a block link card in panels both inside and outside a table, plus a divider in a table disclosure');
  } else if (editSmallText) {
    const samples = layoutBefore.filter(row => jiraAdfTextLayout(row.node).type === 'fontSize');
    assert.ok(['panel', 'listItem', 'expand', 'nestedExpand'].every(type =>
      samples.some(row => row.parent === type && (type !== 'nestedExpand' || inTableCell(row)))),
    'Use small paragraphs in a panel, list item, expandable section and table disclosure');
    assert.ok(samples.every(({ node }) => node.content?.[0]?.type === 'text' && !node.content[0].marks?.length),
      'Start each small paragraph with plain text');
  } else if (markType) {
    const samples = layoutBefore.filter(row => jiraAdfTextLayout(row.node)?.type === markType);
    const variants = new Set(samples.map(({ node }) => {
      const { align, level } = jiraAdfTextLayout(node).attrs;
      return align ?? level;
    }));
    assert.ok(variants.size >= 2 && ['heading', 'paragraph'].every(type => samples.some(row => row.node.type === type)) &&
      samples.some(inTableCell),
    indentationIssue
      ? 'Use at least two indentation levels, including an indented heading, paragraph and text in a table cell'
      : 'Use a description with centered and end-aligned text, including a heading, a paragraph and text in a table cell');
  } else {
    assert.ok(protectedBefore.some(node => node.type === 'embedCard') &&
      protectedBefore.some(node => node.type === 'mediaInline') &&
      protectedBefore.some(node => node.type === 'link'),
    'Use a description with an embedded link, inline media and a Jira-managed link mark');
    assert.ok(positionedLinks.some(link => link.parent === 'expand'),
      'Use a description with a block link card inside an expandable section');
    assert.ok(positionedLinks.some(link => link.parent === 'tableCell' || link.parent === 'tableHeader'),
      'Use a description with a block link card inside a table cell');
  }

  const expected = panelIssue && !captionIssue && !externalMediaIssue ? editPanelCode(before) : before;
  const markdown = jiraTextToMarkdown(expected, adfPlainText);
  // Ordinary paragraphs use an empty marker. A table disclosure wraps
  // its paragraph text inside the marker instead.
  const edit = editSmallText
    ? markdown.replace(/(data-jira-text-size="small">(?:<\/span>)?)/g, '$1Verified ')
    : markdown.trimEnd() + '\n\nWeKan verification paragraph.';
  const expectedLayout = editSmallText ? layoutBefore.map(row => {
    if (jiraAdfTextLayout(row.node).type !== 'fontSize') return row;
    const edited = structuredClone(row);
    edited.node.content[0].text = 'Verified ' + edited.node.content[0].text;
    return edited;
  }) : layoutBefore;
  const after = jiraDescription.jiraCloudDescription(edit, before);
  assert.ok(isDeepStrictEqual(protectedParts(after), protectedBefore),
    'The edit must preserve the protected Jira nodes');
  assert.ok(isDeepStrictEqual(externalMedia(after), mediaBefore),
    'The edit must keep external media in its original positions');
  assert.ok(isDeepStrictEqual(captionedMedia(after), captionsBefore),
    'The edit must preserve captioned images and their original positions');
  assert.ok(isDeepStrictEqual(embeddedLinks(after), embeddedLinks(before)),
    'The edit must keep each embedded link in its original container');
  assert.ok(isDeepStrictEqual(blockLinks(after), positionedLinks),
    'The edit must keep each block link in its original expandable section or table cell');
  assert.ok(isDeepStrictEqual(positionedTextLayout(after), expectedLayout),
    'The edit must preserve ADF text layout in its original positions');
  assert.ok(isDeepStrictEqual(positionedPanelBlocks(after), positionedPanelBlocks(expected)),
    'The edit must preserve Jira panel blocks and disclosure dividers in their original positions');
  jiraDescription.assertEquivalentDescription(edit, jiraTextToMarkdown(after, adfPlainText));
  log(captionIssue
    ? 'PASS jira-cloud-description: the local edit preserves captioned images at the top level, in expandable sections and in tables'
    : externalMediaIssue
    ? 'PASS jira-cloud-description: the local edit preserves external media in expandable sections and tables'
    : panelIssue
    ? 'PASS jira-cloud-description: local code edits preserve panel display settings, block links and disclosure dividers'
    : editSmallText
    ? 'PASS jira-cloud-description: the local edit preserves small paragraphs in panels, lists and disclosures'
    : indentationIssue
    ? 'PASS jira-cloud-description: the local edit preserves indented headings, paragraphs and table text'
    : alignmentIssue
    ? 'PASS jira-cloud-description: the local edit preserves aligned headings, paragraphs and table text'
    : 'PASS jira-cloud-description: the local edit preserves embedded links, inline media, link metadata and block links in expandable sections and tables');
  return 'passed';
}
