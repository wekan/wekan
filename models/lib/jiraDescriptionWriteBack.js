'use strict';

const {
  mapJiraTaskLists, jiraTaskListBullets, jiraAdfDateIso, jiraAdfStatusAttributes, jiraAdfMentionAttributes, jiraAdfMentionFallback, jiraAdfLinkMetadata,
  jiraAdfEmojiAttributes, jiraAdfExpandTitle, jiraAdfTextLayout, validJiraAdfLocalId, jiraAdfMediaBlock, jiraAdfEmbeddedLink, jiraAdfPanelTypes, jiraAdfPanelOverrides,
  jiraAdfPanelBlocks, jiraAdfQuoteBlocks, jiraAdfUrlCardAttributes, jiraAdfTableAttributes, jiraAdfTableHasHeader, jiraAdfTableMarker, jiraAdfTableGrid, jiraAdfCellMarker, jiraAdfInlineMedia, mapJiraAdfInlineMedia, jiraCodeMacroLanguage,
  JIRA_WIKI_ATTACHMENT, jiraWikiAttachmentName, jiraWikiImageFilename, jiraWikiImageAlt, jiraWikiImageOptions, JIRA_WIKI_IMAGE_OPTIONS_PREFIX, jiraCompactLiteralLanguage, JIRA_WIKI_LITERAL_BLOCK, JIRA_WIKI_INLINE_LITERAL, decodeJiraWikiAnchor, jiraWikiIssueAnchorTarget, jiraWikiColor, JIRA_WIKI_COLOR_MAX_DEPTH,
} = require('./jiraWikiMarkup');
const MarkdownItModule = require('markdown-it');
const MarkdownIt = MarkdownItModule.default || MarkdownItModule;
const parser = new MarkdownIt({ html: true, breaks: true });
const wikiAttachmentAt = new RegExp(JIRA_WIKI_ATTACHMENT.source, 'uy');
parser.inline.ruler.before('link', 'jira_wiki_attachment', (state, silent) => {
  if (!state.env.jiraWiki || !state.src.startsWith('[^', state.pos)) return false;
  wikiAttachmentAt.lastIndex = state.pos;
  const match = wikiAttachmentAt.exec(state.src);
  if (!match || !jiraWikiAttachmentName(match[1])) return false;
  const end = state.pos + match[0].length;
  if (end > state.posMax || ['(', '['].includes(state.src[end])) return false;
  if (!silent) state.push('jira_wiki_attachment', '', 0).content = match[1];
  state.pos = end;
  return true;
});
const markTypes = { strong: 'strong', em: 'em', s: 'strike', link: 'link' };
const quoteBlocks = jiraAdfQuoteBlocks;
const expandBlocks = [...quoteBlocks, 'blockquote', 'heading', 'panel', 'rule', 'table', 'blockCard'];
const expandReference = node => jiraAdfMediaBlock(node) || jiraAdfEmbeddedLink(node);
const wikiContainerBlocks = [...quoteBlocks, 'blockquote', 'heading', 'rule', 'table', 'wikiPanel', 'wikiColorBlock'];
const listItemBlocks = ['paragraph', 'bulletList', 'orderedList', 'codeBlock'];
const textColorHex = /^#[a-f0-9]{6}$/i;
const safeLanguage = /^[a-z0-9_+.#-]{1,32}$/i;
const jiraBreakTag = /^<br(?: data-jira-hard-break-text="(true)")?\s*\/?>$/;
const codeDisplaySuffix = /(?:^| )jira-code-display:((?:true|false|default):(?:true|false|default))$/;

function readCodeDisplay(value) {
  if (!value) return {};
  const [wrap, hide] = value.split(':');
  if (wrap === 'default' && hide === 'default') unsupported();
  return {
    ...(wrap !== 'default' ? { wrap: wrap === 'true' } : {}),
    ...(hide !== 'default' ? { hideLineNumbers: hide === 'true' } : {}),
  };
}

const jiraCloudCodeFence = /^(?:([a-zA-Z0-9_+.#-]{1,32}) )?(?:jira-code-id:([^:\s]+)(:no-eol)?|(jira-code-no-eol)|jira-code-unique-id:([^:\s]+)(?::local:([^:\s]+))?(:no-eol)?)$/;
const wikiAnchorTag = /^<span data-jira-anchor="([A-Za-z0-9%_.-]+)">$/;
const jiraLinkMetadataMarker = /^<!-- jira-link-metadata:([^\s<>]+) -->$/;
const wikiAnchorHref = /^#jira-anchor-([A-Za-z0-9%_.-]+)$/;

function wikiAnchorLinkName(href) {
  const fragment = wikiAnchorHref.exec(href);
  return fragment && decodeJiraWikiAnchor(fragment[1]);
}

function isListMedia(block) {
  return block?.type === 'mediaSingle' && jiraAdfMediaBlock(block);
}

function supportedListItem(blocks, wiki = false, allowMedia = !wiki) {
  const first = blocks?.[0]?.type;
  return Array.isArray(blocks) && (first === 'paragraph' || (!wiki && ['codeBlock', 'bulletList', 'orderedList'].includes(first)) ||
      (allowMedia && isListMedia(blocks[0]))) &&
    blocks.every(block => listItemBlocks.includes(block?.type) || (allowMedia && isListMedia(block)));
}

function unsupported() {
  throw new Error('Jira description write-back does not support this formatting.');
}

function supportedLink(href) {
  return typeof href === 'string' && /^(?:https?:\/\/|mailto:)/i.test(href) && !/[\s<>\\]/.test(href);
}

function supportedWikiLink(href) {
  return supportedLink(href) || (typeof href === 'string' && /^ftp:\/\//i.test(href) && !/[\s<>\\]/.test(href));
}

function supportedLinkTitle(title) {
  return typeof title === 'string' && !/[\x00-\x1f\x7f]/.test(title);
}

function validExpandAttributes(attrs) {
  return Object.keys(attrs).every(key => key === 'title' ? jiraAdfExpandTitle(attrs) !== undefined
    : key === 'localId' && validJiraAdfLocalId(attrs.localId));
}

function readEmbeddedLinkMarker(tokens, index = 0) {
  const [open, label, close] = tokens.slice(index, index + 3);
  const marker = open?.type === 'link_open' &&
    /^jira-embedded-link:(root|table|expand):([1-9]\d*)$/.exec(open.attrGet('title') || '');
  if (!marker) return undefined;
  if (label?.type !== 'text' || close?.type !== 'link_close' ||
      parser.normalizeLink(label.content) !== open.attrGet('href')) unsupported();
  return { scope: marker[1], number: Number(marker[2]), url: label.content };
}

function readLocalIdAttribute(encodedId, key = 'localId') {
  if (encodedId === undefined) return {};
  let localId;
  try {
    localId = decodeURIComponent(encodedId);
  } catch {
    unsupported();
  }
  if (!validJiraAdfLocalId(localId) || encodeURIComponent(localId) !== encodedId) unsupported();
  return { [key]: localId };
}

function textLayoutMarks(align, level, fontSize) {
  if (fontSize) return { marks: [{ type: 'fontSize', attrs: { fontSize } }] };
  if (align) return { marks: [{ type: 'alignment', attrs: { align } }] };
  if (level) return { marks: [{ type: 'indentation', attrs: { level: Number(level) } }] };
  return {};
}

function readBlockCard(children) {
  if (children?.length !== 3) return undefined;
  const [open, label, close] = children;
  const title = open.type === 'link_open' && /^jira-block-card(?::(.+))?$/.exec(open.attrGet('title') || '');
  if (!title || label.type !== 'text' || close.type !== 'link_close') return undefined;
  const attrs = jiraAdfUrlCardAttributes({ url: label.content, ...readLocalIdAttribute(title[1]) });
  if (!attrs || parser.normalizeLink(attrs.url) !== open.attrGet('href')) unsupported();
  return { type: 'blockCard', attrs };
}

function readPanelOverrides(encoded) {
  if (encoded === undefined) return {};
  let attrs;
  try {
    attrs = JSON.parse(decodeURIComponent(encoded));
  } catch {
    unsupported();
  }
  const overrides = attrs && jiraAdfPanelOverrides(attrs);
  if (!overrides || !Object.keys(overrides).length || encodeURIComponent(JSON.stringify(overrides)) !== encoded) unsupported();
  return overrides;
}

// Replacing a structured description with only its readable text would lose
// information from Jira, even when the readable text matches the baseline.
function assertEditableAdf(value, inlineCards, rootMedia, mediaByExpand, mediaByContainer, mediaByCell) {
  const assertBlock = block => {
    if (block?.type === 'table') return assertEditableTable(block, inlineCards, mediaByCell);
    const kind = block?.type === 'blockquote' ? 'quote' : block?.type === 'panel' ? 'panel' : undefined;
    if (!kind) return assertEditableBlock(block, inlineCards, false, false, mediaByContainer.list);
    const media = Array.isArray(block.content) ? block.content.filter(jiraAdfMediaBlock) : [];
    if (media.length) mediaByContainer[kind].push(media);
    assertEditableBlock(block, inlineCards, false, true, mediaByContainer.list);
  };
  if (value === null) return;
  if (value?.type !== 'doc' || value.version !== 1 || !Array.isArray(value.content)) unsupported();
  for (const block of value.content) {
    if (jiraAdfMediaBlock(block) || jiraAdfEmbeddedLink(block)) {
      rootMedia.push(block);
      continue;
    }
    if (block?.type !== 'expand') {
      assertBlock(block);
      continue;
    }
    const attrs = block.attrs;
    if ((attrs !== undefined && (!attrs || typeof attrs !== 'object' ||
        Array.isArray(attrs) || !validExpandAttributes(attrs))) || block.marks?.length ||
        !Array.isArray(block.content) || !block.content.length ||
        block.content.some(child => !expandBlocks.includes(child?.type) && !expandReference(child))) unsupported();
    const media = [];
    for (const child of block.content) {
      if (expandReference(child)) media.push(child);
      else assertBlock(child);
    }
    mediaByExpand.push(media);
  }
}

function assertEditableCellBlock(block, inlineCards, mediaByCell) {
  if (!['heading', 'panel', 'blockquote', 'rule', ...listItemBlocks].includes(block?.type)) unsupported();
  const kind = block.type === 'panel' ? 'table panel' : block.type === 'blockquote' ? 'table quote' : undefined;
  if (mediaByCell && kind && Array.isArray(block.content)) {
    const media = block.content.filter(jiraAdfMediaBlock);
    if (media.length) mediaByCell[kind].push(media);
  }
  assertEditableBlock(block, inlineCards, true, Boolean(mediaByCell && kind), mediaByCell?.['table list']);
  if (block.type !== 'codeBlock') return;
  if ((block.attrs?.language !== undefined &&
      (typeof block.attrs.language !== 'string' || !safeLanguage.test(block.attrs.language))) ||
      block.content?.some(node => node.type !== 'text' || node.marks?.length || /[\x00-\x08\x0b-\x1f\x7f]/.test(node.text))) unsupported();
}

function assertEditableTable(table, inlineCards, mediaByCell) {
  if (table.marks || !Array.isArray(table.content) || !table.content.length ||
      !jiraAdfTableAttributes(table.attrs)) unsupported();
  if (!jiraAdfTableGrid(table.content)) unsupported();
  const header = jiraAdfTableHasHeader(table);
  table.content.forEach((row, index) => {
    if (row?.type !== 'tableRow' || row.marks ||
        (row.attrs && (Object.keys(row.attrs).length !== 1 || !validJiraAdfLocalId(row.attrs.localId)))) unsupported();
    for (const cell of row.content) {
      if (cell?.type !== (header && index === 0 ? 'tableHeader' : 'tableCell') || cell.marks ||
          (cell.attrs !== undefined && Object.keys(cell.attrs || {}).length && !jiraAdfCellMarker(cell.attrs)) ||
          !Array.isArray(cell.content) || !cell.content.length) unsupported();
      const media = mediaByCell && cell.content.filter(block => jiraAdfMediaBlock(block) || jiraAdfEmbeddedLink(block));
      if (media?.length) mediaByCell.table.push(media);
      for (const block of cell.content) {
        if (media?.includes(block)) continue;
        if (block?.type === 'blockCard') {
          assertEditableBlock(block, inlineCards);
        } else if (block?.type === 'nestedExpand') {
          if (!block.attrs || block.marks?.length || !validExpandAttributes(block.attrs) ||
              !Array.isArray(block.content) || !block.content.length) unsupported();
          const nestedMedia = mediaByCell && block.content.filter(jiraAdfMediaBlock);
          if (nestedMedia?.length) mediaByCell.disclosure.push(nestedMedia);
          for (const child of block.content) {
            if (!nestedMedia?.includes(child)) assertEditableCellBlock(child, inlineCards, mediaByCell);
          }
        } else assertEditableCellBlock(block, inlineCards, mediaByCell);
      }
    }
  });
}

function assertEditableBlock(block, inlineCards, inTableCell = false, allowContainerMedia = false, listMedia) {
  if (block?.type === 'table') {
    assertEditableTable(block, inlineCards);
  } else if (block?.type === 'blockCard') {
    if (!jiraAdfUrlCardAttributes(block.attrs) || block.marks || block.content) unsupported();
  } else if (block?.type === 'rule') {
    if ((block.attrs && (Object.keys(block.attrs).length !== 1 || !validJiraAdfLocalId(block.attrs.localId))) ||
        block.marks || block.content) unsupported();
  } else if (block?.type === 'panel') {
    const attrs = block.attrs;
    const overrides = attrs && jiraAdfPanelOverrides(attrs);
    if (!jiraAdfPanelTypes.includes(attrs?.panelType) || !overrides ||
        Object.keys(attrs).some(key => key !== 'panelType' && !Object.hasOwn(overrides, key) &&
          (key !== 'localId' || !validJiraAdfLocalId(attrs.localId))) ||
        block.marks?.length || !Array.isArray(block.content) || !block.content.length ||
        block.content.some(child => !jiraAdfPanelBlocks.includes(child?.type) &&
          !(allowContainerMedia && jiraAdfMediaBlock(child)))) unsupported();
    for (const child of block.content) {
      if (allowContainerMedia && jiraAdfMediaBlock(child)) continue;
      if (inTableCell && !['bulletList', 'orderedList', 'blockCard'].includes(child.type)) assertEditableCellBlock(child, inlineCards);
      else assertEditableBlock(child, inlineCards, inTableCell, false, listMedia);
    }
  } else if (block?.type === 'blockquote') {
    if (!Array.isArray(block.content) || !block.content.length ||
        (block.attrs && (Object.keys(block.attrs).length !== 1 || !validJiraAdfLocalId(block.attrs.localId))) || block.marks?.length ||
        block.content.some(child => !quoteBlocks.includes(child?.type) && !(allowContainerMedia && jiraAdfMediaBlock(child)))) unsupported();
    for (const child of block.content) {
      if (allowContainerMedia && jiraAdfMediaBlock(child)) continue;
      if (inTableCell && !['bulletList', 'orderedList'].includes(child.type)) assertEditableCellBlock(child, inlineCards);
      else assertEditableBlock(child, inlineCards, inTableCell, false, listMedia);
    }
  } else if (['bulletList', 'orderedList'].includes(block?.type)) {
    if (!Array.isArray(block.content) || !block.content.length || block.marks?.length ||
        Object.keys(block.attrs || {}).some(attr =>
          !(attr === 'localId' && validJiraAdfLocalId(block.attrs.localId)) && (block.type !== 'orderedList' || attr !== 'order')) ||
        (block.attrs?.order !== undefined && (!Number.isSafeInteger(block.attrs.order) || block.attrs.order < 0))) unsupported();
    for (const item of block.content) {
      if (item?.type !== 'listItem' || item.marks?.length ||
          (item.attrs && (Object.keys(item.attrs).length !== 1 || !validJiraAdfLocalId(item.attrs.localId))) ||
          !supportedListItem(item.content, false, Boolean(listMedia))) unsupported();
      let group;
      for (const child of item.content) {
        if (isListMedia(child)) {
          if (!group) {
            group = [];
            listMedia.push(group);
          }
          group.push(child);
        } else if (inTableCell && !['bulletList', 'orderedList'].includes(child.type)) {
          assertEditableCellBlock(child, inlineCards);
        } else {
          assertEditableBlock(child, inlineCards, inTableCell, false, listMedia);
        }
      }
    }
  } else {
    if (!['paragraph', 'heading', 'codeBlock'].includes(block?.type) ||
        (block.content !== undefined && !Array.isArray(block.content))) unsupported();
    if ((block.marks?.length && !jiraAdfTextLayout(block)) || Object.keys(block.attrs || {}).some(attr =>
      !((attr === 'localId' && validJiraAdfLocalId(block.attrs.localId)) ||
        (block.type === 'heading' && attr === 'level') ||
        (block.type === 'codeBlock' && (attr === 'language' ||
          (['wrap', 'hideLineNumbers'].includes(attr) && typeof block.attrs[attr] === 'boolean') ||
          (attr === 'uniqueId' && validJiraAdfLocalId(block.attrs.uniqueId))))))) unsupported();
    if (block.type === 'heading' && (!Number.isInteger(block.attrs?.level) || block.attrs.level < 1 || block.attrs.level > 6)) unsupported();
    if (block.type === 'codeBlock' && block.attrs?.language && !safeLanguage.test(block.attrs.language)) unsupported();
    for (const node of block.content || []) {
      if (jiraAdfInlineMedia(node)) {
        if (block.type === 'codeBlock') unsupported();
        continue;
      }
      if (node?.type === 'emoji') {
        if (block.type === 'codeBlock' || node.marks || node.content || !jiraAdfEmojiAttributes(node.attrs)) unsupported();
        continue;
      }
      if (node?.type === 'mention') {
        if (block.type === 'codeBlock' || node.marks || node.content || !jiraAdfMentionAttributes(node.attrs)) unsupported();
        continue;
      }
      if (node?.type === 'status') {
        if (block.type === 'codeBlock' || node.marks || node.content || !jiraAdfStatusAttributes(node.attrs)) unsupported();
        continue;
      }
      if (node?.type === 'date') {
        if (block.type === 'codeBlock' || node.marks || node.content ||
            !jiraAdfDateIso(node.attrs?.timestamp) || Object.keys(node.attrs).some(key =>
              key !== 'timestamp' && (key !== 'localId' || !validJiraAdfLocalId(node.attrs.localId)))) unsupported();
        continue;
      }
      if (node?.type === 'inlineCard') {
        const attrs = jiraAdfUrlCardAttributes(node.attrs);
        if (!attrs || block.type === 'codeBlock' || node.marks || node.content) unsupported();
        if (!attrs.localId) {
          const href = parser.normalizeLink(attrs.url);
          const existing = inlineCards.get(href);
          inlineCards.set(href, existing === undefined || existing?.url === attrs.url ? attrs : null);
        }
        continue;
      }
      if (!['text', 'hardBreak'].includes(node?.type)) unsupported();
      if (node.type === 'hardBreak' && node.attrs &&
          (block.type === 'codeBlock' || Object.keys(node.attrs).length !== 1 || node.attrs.text !== '\n')) unsupported();
      if (node.marks !== undefined && !Array.isArray(node.marks)) unsupported();
      for (const mark of node.marks || []) {
        if (!['strong', 'em', 'strike', 'link', 'code', 'subsup', 'underline', 'textColor', 'backgroundColor'].includes(mark?.type) ||
            (['textColor', 'backgroundColor'].includes(mark.type) && (!textColorHex.test(mark.attrs?.color) ||
              Object.keys(mark.attrs).length !== 1 ||
              node.marks.some(other => other?.type === 'code' || (mark.type === 'textColor' && other?.type === 'link')))) ||
            (mark.type === 'underline' && mark.attrs !== undefined) ||
            (mark.type === 'subsup' && (!['sub', 'sup'].includes(mark.attrs?.type) || Object.keys(mark.attrs).length !== 1)) ||
            (mark.type === 'link' && (!supportedLink(mark.attrs?.href) || Object.keys(mark.attrs).some(attr => !['href', 'title', 'collection', 'id', 'occurrenceKey'].includes(attr)) ||
              !jiraAdfLinkMetadata(mark.attrs) ||
              (mark.attrs.title !== undefined && !supportedLinkTitle(mark.attrs.title))))) unsupported();
      }
    }
  }
}

const wikiImageSpacingTag = /^<span data-jira-wiki-image-spacing="((?:%20|%09)*):((?:%20|%09)*)">$/;

function inlineContent(tokens, wiki, inlineCards, restoreInlineMedia, mediaReferencesAsText) {
  const active = [];
  const content = [];
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index];
    const inlineMedia = restoreInlineMedia && token.type === 'code_inline' &&
      /^\[Jira inline media ([1-9]\d*)\]$/.exec(token.content);
    if (inlineMedia) {
      if (active.length) unsupported();
      content.push(restoreInlineMedia(Number(inlineMedia[1])));
      continue;
    }
    const imageSpacing = wiki && token.type === 'html_inline' &&
      wikiImageSpacingTag.exec(token.content);
    if (imageSpacing) {
      if (active.length || tokens[index + 1]?.type !== 'html_inline' ||
          tokens[index + 1].content !== '</span>' || tokens[index + 2]?.type !== 'image') unsupported();
      index += 1;
      continue;
    }
    const proseSpacing = wiki && token.type === 'html_inline' &&
      /^<span data-jira-wiki-prose-spacing="((?:%20|%09)+)">$/.exec(token.content);
    if (proseSpacing) {
      if (active.length || tokens[index + 1]?.type !== 'html_inline' ||
          tokens[index + 1].content !== '</span>') unsupported();
      content.push({ type: 'text', text: decodeURIComponent(proseSpacing[1]) });
      index += 1;
      continue;
    }
    const anchor = wiki && token.type === 'html_inline' && wikiAnchorTag.exec(token.content);
    if (anchor) {
      const name = decodeJiraWikiAnchor(anchor[1]);
      if (!name || active.length || tokens[index + 1]?.type !== 'html_inline' ||
          tokens[index + 1].content !== '</span>') unsupported();
      content.push({ type: 'wikiAnchor', name });
      index += 1;
      continue;
    }
    if (!wiki && token.type === 'link_open' && !active.length) {
      const embed = mediaReferencesAsText && readEmbeddedLinkMarker(tokens, index);
      if (embed) {
        content.push({ type: 'text', text: embed.url, marks: [{ type: 'link', attrs: { href: token.attrGet('href') } }] });
        index += 2;
        continue;
      }
      const title = /^jira-inline-card(?::(.+))?$/.exec(token.attrGet('title') || '');
      if (title) {
        const [label, close] = tokens.slice(index + 1, index + 3);
        if (label?.type !== 'text' || close?.type !== 'link_close') unsupported();
        const attrs = jiraAdfUrlCardAttributes({ url: label.content, ...readLocalIdAttribute(title[1]) });
        if (!attrs || parser.normalizeLink(attrs.url) !== token.attrGet('href')) unsupported();
        content.push({ type: 'inlineCard', attrs });
        index += 2;
        continue;
      }
    }
    if (token.type === 'link_open' && token.markup === 'autolink' && !active.length) {
      const href = token.attrGet('href');
      const [text, close] = tokens.slice(index + 1, index + 3);
      if (wiki && supportedWikiLink(href) &&
          text?.type === 'text' && close?.type === 'link_close') {
        const target = href.startsWith('mailto:') && !/^mailto:/i.test(text.content)
          ? 'mailto:' + text.content : text.content;
        if (/[[\]|{}]/.test(target) || parser.normalizeLink(target) !== href) unsupported();
        content.push({ type: 'wikiAutolink', target });
        index += 2;
        continue;
      }
      const attrs = inlineCards?.get(href);
      if (attrs === null) unsupported();
      if (attrs && text?.type === 'text' && close?.type === 'link_close') {
        content.push({ type: 'inlineCard', attrs });
        index += 2;
        continue;
      }
    }
    const statusTag = !wiki && token.type === 'html_inline' &&
      /^<span data-jira-status="([^/"<>]+)\/([^"<>]+)">$/.exec(token.content);
    const inlineLabelTag = !wiki && token.type === 'html_inline' &&
      /^<span data-jira-(mention|emoji)="([^"<>]+)">$/.exec(token.content);
    if (statusTag || inlineLabelTag) {
      const encoded = statusTag ? statusTag[2] : inlineLabelTag[2];
      let metadata;
      try {
        metadata = JSON.parse(decodeURIComponent(encoded));
      } catch {
        unsupported();
      }
      const [text, close] = tokens.slice(index + 1, index + 3);
      if (active.length || text?.type !== 'text' || close?.type !== 'html_inline' ||
          close.content !== '</span>' || !metadata || typeof metadata !== 'object' || Array.isArray(metadata)) unsupported();
      if (statusTag) {
        if (Object.keys(metadata).some(key => !['localId', 'style'].includes(key))) unsupported();
        const attrs = jiraAdfStatusAttributes({ ...metadata, color: statusTag[1], text: text.content });
        if (!attrs) unsupported();
        content.push({ type: 'status', attrs });
      } else {
        const type = inlineLabelTag[1];
        const { emptyText, explicitText, ...attrs } = metadata;
        if ((emptyText !== undefined && emptyText !== true) ||
            (explicitText !== undefined && explicitText !== true) || (emptyText && explicitText) || Object.hasOwn(attrs, 'text')) unsupported();
        const fallback = type === 'mention' ? jiraAdfMentionFallback(attrs.id) : attrs.shortName;
        if (explicitText || text.content !== fallback) attrs.text = text.content;
        else if (emptyText) attrs.text = '';
        const valid = type === 'mention' ? jiraAdfMentionAttributes(attrs) : jiraAdfEmojiAttributes(attrs);
        if (!valid) unsupported();
        content.push({ type, attrs: valid });
      }
      index += 2;
      continue;
    }
    const dateTag = !wiki && token.type === 'html_inline' &&
      /^<time datetime="(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z)"(?: data-jira-date-id="([^"<>\s]+)")?>$/.exec(token.content);
    if (dateTag) {
      const [, iso, encodedId] = dateTag;
      const timestamp = String(Date.parse(iso));
      const [text, close] = tokens.slice(index + 1, index + 3);
      if (active.length || jiraAdfDateIso(timestamp) !== iso ||
          text?.type !== 'text' || text.content !== iso.slice(0, 10) ||
          close?.type !== 'html_inline' || close.content !== '</time>') unsupported();
      content.push({ type: 'date', attrs: { timestamp, ...readLocalIdAttribute(encodedId) } });
      index += 2;
      continue;
    }
    const wikiEscapedBrace = wiki && token.type === 'html_inline' &&
      /^<span data-jira-escaped-brace="(open|close)">$/.exec(token.content);
    const wikiEscapedPunctuation = wiki && token.type === 'html_inline' &&
      /^<span data-jira-escaped-punctuation="([*_!?+~^#-])">$/.exec(token.content);
    if (wikiEscapedBrace || wikiEscapedPunctuation) {
      const character = wikiEscapedBrace ? (wikiEscapedBrace[1] === 'open' ? '{' : '}') : wikiEscapedPunctuation[1];
      const [text, close] = tokens.slice(index + 1, index + 3);
      if (text?.type !== 'text' || text.content !== character ||
          close?.type !== 'html_inline' || close.content !== '</span>') unsupported();
      content.push({ type: 'wikiEscapedCharacter', character, ...(active.length ? { marks: [...active] } : {}) });
      index += 2;
      continue;
    }
    const wikiDash = wiki && token.type === 'html_inline' && /^<span data-jira-dash="(em|en)">$/.exec(token.content);
    if (wikiDash) {
      const em = wikiDash[1] === 'em';
      const [text, close] = tokens.slice(index + 1, index + 3);
      if (text?.type !== 'text' || text.content !== (em ? '—' : '–') ||
          close?.type !== 'html_inline' || close.content !== '</span>') unsupported();
      content.push({ type: 'text', text: em ? '---' : '--', ...(active.length ? { marks: [...active] } : {}) });
      index += 2;
      continue;
    }
    const hardBreak = token.type === 'html_inline' && jiraBreakTag.exec(token.content);
    const type = markTypes[token.type.replace(/_(?:open|close)$/, '')];
    const inlineTag = token.type === 'html_inline' && /^<(\/?)(su[bp]|u|cite|strong|em|s)>$/i.exec(token.content);
    const colorOpen = token.type === 'html_inline' && /^<span style="(color|background-color):([^"<>]+)">$/i.exec(token.content);
    const colorClose = token.type === 'html_inline' && /^<\/span>$/i.test(token.content);
    if (colorOpen || colorClose) {
      if (colorOpen) {
        const background = colorOpen[1].toLowerCase() === 'background-color';
        const type = background ? 'backgroundColor' : 'textColor';
        const color = colorOpen[2];
        if ((wiki ? background || !jiraWikiColor(color) : !textColorHex.test(color)) ||
            active.some(mark => (!wiki && mark.type === type) || mark.type === 'code' || (!background && mark.type === 'link'))) unsupported();
        active.push({ type, attrs: { color: wiki ? color : color.toLowerCase() } });
      } else if (!['textColor', 'backgroundColor'].includes(active.pop()?.type)) unsupported();
    } else if (inlineTag) {
      const tag = inlineTag[2].toLowerCase();
      if ((tag === 'cite' && !wiki) || (tag === 's' && wiki)) unsupported();
      const markType = { cite: 'citation', u: 'underline', sub: 'subsup', sup: 'subsup', strong: 'strong', em: 'em', s: 'strike' }[tag];
      if (inlineTag[1]) {
        const mark = active.pop();
        if (mark?.type !== markType || (markType === 'subsup' && mark.attrs.type !== tag)) unsupported();
      } else {
        if (active.some(mark => mark.type === markType)) unsupported();
        active.push(markType === 'subsup' ? { type: markType, attrs: { type: tag } } : { type: markType });
      }
    } else if (type && token.nesting === 1) {
      if (type === 'link') {
        const href = token.attrGet('href');
        const title = token.attrGet('title');
        if ((!wiki && active.some(mark => mark.type === 'textColor')) ||
            !(wiki ? supportedWikiLink(href) || wikiAnchorLinkName(href) : supportedLink(href)) ||
            (title !== null && (wiki ? !jiraWikiIssueAnchorTarget(href, title) : !supportedLinkTitle(title)))) unsupported();
        const next = tokens[index + 1];
        const marker = !wiki && next?.type === 'html_inline' && jiraLinkMetadataMarker.exec(next.content);
        let metadata;
        if (marker) {
          try {
            const attrs = JSON.parse(decodeURIComponent(marker[1]));
            metadata = attrs && jiraAdfLinkMetadata(attrs);
            if (!metadata || !Object.keys(metadata).length || JSON.stringify(metadata) !== JSON.stringify(attrs)) unsupported();
          } catch {
            unsupported();
          }
          index += 1;
        }
        active.push({ type, attrs: { href, ...(title !== null ? { title } : {}), ...metadata } });
      } else active.push({ type });
    } else if (type && token.nesting === -1) {
      if (active.pop()?.type !== type) unsupported();
    } else if (wiki && token.type === 'jira_wiki_attachment') {
      if (active.some(mark => !['strong', 'em', 'strike', 'underline', 'citation', 'textColor'].includes(mark.type))) unsupported();
      content.push({ type: 'wikiAttachment', name: token.content, ...(active.length ? { marks: [...active] } : {}) });
    } else if (!wiki && mediaReferencesAsText && token.type === 'image') {
      const href = token.attrGet('src');
      if (!supportedLink(href) || !/^https?:/i.test(href)) unsupported();
      const text = token.children?.map(child => child.content).join('') || href;
      const marks = [...active];
      if (!marks.some(mark => mark.type === 'link')) marks.push({ type: 'link', attrs: { href } });
      content.push({ type: 'text', text, marks });
    } else if (wiki && token.type === 'image') {
      const [link] = active;
      if (active.length && (active.length !== 1 || link.type !== 'link' || link.attrs.title !== undefined ||
          !/^https?:\/\//i.test(link.attrs.href) || /[\[\]|]/.test(link.attrs.href) ||
          tokens[index - 1]?.type !== 'link_open' || tokens[index + 1]?.type !== 'link_close')) unsupported();
      const destination = token.attrGet('src');
      const filename = jiraWikiImageFilename(destination);
      const src = filename ?? destination;
      const children = token.children || [];
      const alt = children.map(child => child.content).join('');
      if ((!filename && !/^https?:\/\/[^\s!|{}<>\\]+$/i.test(src || '')) ||
          children.some(child => child.type !== 'text') || !jiraWikiImageAlt.test(alt)) unsupported();
      const title = token.attrGet('title');
      let options;
      if (title !== null) {
        if (!title.startsWith(JIRA_WIKI_IMAGE_OPTIONS_PREFIX) || title.length > 1600) unsupported();
        const encoded = title.slice(JIRA_WIKI_IMAGE_OPTIONS_PREFIX.length);
        try {
          options = decodeURIComponent(encoded);
        } catch {
          unsupported();
        }
        const parsed = jiraWikiImageOptions(options, src);
        if (!parsed || encodeURIComponent(options) !== encoded || alt !== (parsed.alt ?? src.split('/').pop())) unsupported();
      }
      const spacing = wikiImageSpacingTag
        .exec(tokens[index - 2]?.content || '');
      content.push({ type: 'wikiImage', src, alt, options, href: link?.attrs.href,
        ...(spacing ? { leading: decodeURIComponent(spacing[1]), trailing: decodeURIComponent(spacing[2]) } : {}) });
    } else if (token.type === 'text' || token.type === 'code_inline') {
      if (!token.content) continue;
      const marks = token.type === 'code_inline' ? [...active, { type: 'code' }] : [...active];
      if (!wiki && token.type === 'code_inline' && active.some(mark => mark.type !== 'link')) unsupported();
      content.push({ type: 'text', text: token.content, ...(marks.length ? { marks } : {}) });
    } else if (hardBreak) {
      if (active.length) unsupported();
      content.push(wiki ? { type: 'wikiHardBreak' }
        : { type: 'hardBreak', ...(hardBreak[1] ? { attrs: { text: '\n' } } : {}) });
    } else if (token.type === 'softbreak' || token.type === 'hardbreak') {
      if (active.some(mark => ['subsup', 'underline', 'citation', 'textColor', 'backgroundColor'].includes(mark.type))) unsupported();
      content.push({ type: wiki && token.type === 'hardbreak' ? 'wikiHardBreak' : 'hardBreak' });
    } else unsupported();
  }
  if (active.length) unsupported();
  return content;
}

const jiraCellBlockStart = /^<span data-jira-cell-block="(p|card|h[1-6]|code(?:-[a-zA-Z0-9_+.#-]{1,32})?)(?:~([^"<>]+))?"(?: data-jira-code-unique-id="([^"<>\s]+)")?(?: data-jira-code-display="((?:true|false|default):(?:true|false|default))")?(?: data-jira-(?:text-align="(center|end)"|text-indent="([1-6])"|text-size="(small)"))?>$/;
const wikiRuleMarker = /^<!-- jira-wiki-rule:([01]):([01]) -->$/;
const wikiHeadingMarker = /^<!-- jira-wiki-heading:((?:%20|%09)*):([01]):([01]) -->$/;
const wikiTableMarker = /^<!-- jira-wiki-table:([01]):([01])(:body)?(?::headers=([01]+))?(?::widths=([1-9]\d*(?:,[1-9]\d*)*))? -->$/;
const wikiParagraphQuoteMarker = /^<div data-jira-quote-paragraph="([01]):([01])"><\/div>$/;
const jiraQuoteStart = /^<blockquote(?: data-jira-quote-id="([^"<>\s]+)")?>$/;
const jiraRuleTag = /^<hr(?: data-jira-rule-id="([^"<>\s]+)")?\s*\/?>$/;
const jiraCellListStart = /^<(ul|ol)(?: start="(0|[1-9]\d{0,15})")?(?: data-jira-list-id="([^"<>\s]+)")?>$/;
const taskMarker = Symbol();
const jiraCellListItemStart = /^<li(?: data-jira-list-item-id="([^"<>\s]+)")?(?: data-jira-task="([^"<>\s]+)")?>$/;
const jiraListIdsTag = /^<span data-jira-list-ids="([^"<>\s]+)">$/;
const nestedExpandStart = /^<details data-jira-expand="nested"(?: data-jira-expand-id="([^"<>\s]+)")?>$/;

const jiraPanelStart = /^<div data-jira-panel="([a-z]+)"(?: data-jira-panel-id="([^"<>\s]+)")?(?: data-jira-panel-overrides="([^"<>\s]+)")?>$/;

function jiraPanelFromMarkup(marker, content, allowMedia = false) {
  const [, panelType, id, overrides] = marker;
  if (!jiraAdfPanelTypes.includes(panelType) || !content.length ||
      content.some(child => !jiraAdfPanelBlocks.includes(child.type) && !(allowMedia && jiraAdfMediaBlock(child)))) unsupported();
  return { type: 'panel', attrs: { panelType, ...readLocalIdAttribute(id), ...readPanelOverrides(overrides) }, content };
}

function readJiraTableCell(tokens, inlineCards, restoreInlineMedia, nextMediaGroup, mediaReferencesAsText) {
  let index = 0;
  const isHtml = (token, source) => token?.type === 'html_inline' && token.content === source;
  function readCellBlock(allowContainers = true, allowBlockCard = false) {
    const opener = tokens[index++];
    const panel = allowContainers && opener?.type === 'html_inline' && jiraPanelStart.exec(opener.content);
    if (panel) {
      const blocks = [];
      const media = cellMediaReader('table panel');
      while (index < tokens.length && !isHtml(tokens[index], '</div>')) blocks.push(media.read() ?? readCellBlock(false, true));
      media.verify();
      if (!isHtml(tokens[index++], '</div>')) unsupported();
      return jiraPanelFromMarkup(panel, blocks, true);
    }
    const quote = allowContainers && opener?.type === 'html_inline' && jiraQuoteStart.exec(opener.content);
    if (quote) {
      const blocks = [];
      const media = cellMediaReader('table quote');
      while (index < tokens.length && !isHtml(tokens[index], '</blockquote>')) blocks.push(media.read() ?? readCellBlock(false));
      media.verify();
      if (!blocks.length || !isHtml(tokens[index++], '</blockquote>') ||
          blocks.some(child => !quoteBlocks.includes(child.type) && !jiraAdfMediaBlock(child))) unsupported();
      return { type: 'blockquote', ...(quote[1] ? { attrs: readLocalIdAttribute(quote[1]) } : {}), content: blocks };
    }
    const rule = opener?.type === 'html_inline' && jiraRuleTag.exec(opener.content);
    if (rule) return { type: 'rule', ...(rule[1] ? { attrs: readLocalIdAttribute(rule[1]) } : {}) };
    const list = opener?.type === 'html_inline' && jiraCellListStart.exec(opener.content);
    if (list) {
      const [, tag, start, listId] = list;
      const ordered = tag === 'ol';
      const order = start === undefined ? undefined : Number(start);
      if (order !== undefined && (!ordered || !Number.isSafeInteger(order))) unsupported();
      const content = [];
      let item;
      while (tokens[index]?.type === 'html_inline' && (item = jiraCellListItemStart.exec(tokens[index].content))) {
        index++;
        const attrs = readLocalIdAttribute(item[1]);
        const blocks = [];
        const media = cellMediaReader('table list');
        while (index < tokens.length && !isHtml(tokens[index], '</li>')) blocks.push(media.read() ?? readCellBlock(false));
        media.verify();
        if (!supportedListItem(blocks) || !isHtml(tokens[index++], '</li>')) unsupported();
        content.push({ type: 'listItem', ...(item[2] ? { [taskMarker]: item[2] } : {}), ...(item[1] ? { attrs } : {}), content: blocks });
      }
      if (!content.length || !isHtml(tokens[index++], '</' + tag + '>')) unsupported();
      const attrs = { ...(order === undefined ? {} : { order }), ...readLocalIdAttribute(listId) };
      return { type: ordered ? 'orderedList' : 'bulletList', ...(Object.keys(attrs).length ? { attrs } : {}), content };
    }
    const blockTag = opener?.type === 'html_inline' && jiraCellBlockStart.exec(opener.content);
    if (!blockTag) unsupported();
    const [, kind, encodedId, encodedUniqueId, display, align, indent, size] = blockTag;
    if (size && kind !== 'p') unsupported();
    if (((encodedUniqueId || display) && !kind.startsWith('code')) ||
        ((align || indent) && (kind === 'card' || kind.startsWith('code')))) unsupported();
    const start = index;
    let depth = 1;
    while (index < tokens.length) {
      const token = tokens[index++];
      if (token.type !== 'html_inline') continue;
      if (/^<span(?:\s|>)/i.test(token.content)) depth++;
      if (token.content === '</span>' && --depth === 0) {
        const children = tokens.slice(start, index - 1);
        if (kind === 'card') {
          const card = allowBlockCard && !encodedId && readBlockCard(children);
          if (!card) unsupported();
          return card;
        }
        if (kind.startsWith('code')) {
          const language = kind.slice('code-'.length);
          const code = children.map(child => {
            if (child.type === 'text') return child.content;
            if (isHtml(child, '<br>') || isHtml(child, '<br />')) return '\n';
            unsupported();
          }).join('');
          const attrs = { ...(language ? { language } : {}), ...readLocalIdAttribute(encodedId),
            ...readLocalIdAttribute(encodedUniqueId, 'uniqueId'), ...readCodeDisplay(display) };
          return { type: 'codeBlock', ...(Object.keys(attrs).length ? { attrs } : {}),
            ...(code ? { content: [{ type: 'text', text: code }] } : {}) };
        }
        const content = inlineContent(children, false, inlineCards, restoreInlineMedia, mediaReferencesAsText);
        const attrs = readLocalIdAttribute(encodedId);
        return kind === 'p' ? { type: 'paragraph', ...(encodedId ? { attrs } : {}),
          ...textLayoutMarks(align, indent, size), ...(content.length ? { content } : {}) }
          : { type: 'heading', attrs: { level: Number(kind[1]), ...attrs }, ...textLayoutMarks(align, indent, size), content };
      }
    }
    unsupported();
  }
  function cellMediaReader(kind) {
    let media;
    let mediaIndex = 0;
    return {
      read() {
        if (!nextMediaGroup || !isHtml(tokens[index], '<span data-jira-cell-block="p">')) return undefined;
        const embed = readEmbeddedLinkMarker(tokens, index + 1);
        const code = tokens[index + 1];
        const marker = code?.type === 'code_inline' && /^\[Jira (table(?: quote| panel| list)?|disclosure) (media|embedded link) ([1-9]\d*)\]$/.exec(code.content);
        const closingIndex = index + (embed ? 4 : 2);
        if ((!marker && !embed) || !isHtml(tokens[closingIndex], '</span>')) return undefined;
        if ((embed?.scope || marker[1]) !== kind) unsupported();
        media ??= nextMediaGroup(kind);
        const entry = media[mediaIndex++];
        if (!entry) unsupported();
        index = closingIndex + 1;
        return embed ? entry(embed.number, true, embed.url) : entry(Number(marker[3]), marker[2] === 'embedded link');
      },
      verify() {
        if (media && mediaIndex !== media.length) unsupported();
      },
    };
  }
  const blocks = [];
  const tableMedia = cellMediaReader('table');
  while (index < tokens.length) {
    const media = tableMedia.read();
    if (media) {
      blocks.push(media);
      continue;
    }
    const token = tokens[index];
    const nestedExpand = token?.type === 'html_inline' && nestedExpandStart.exec(token.content);
    if (!nestedExpand) {
      blocks.push(readCellBlock(true, true));
      continue;
    }
    index++;
    const attrs = readLocalIdAttribute(nestedExpand[1]);
    if (isHtml(tokens[index], '<summary>')) {
      index++;
      attrs.title = tokens[index]?.type === 'text' ? tokens[index++].content : '';
      if (!isHtml(tokens[index++], '</summary>') || jiraAdfExpandTitle(attrs) === undefined) unsupported();
    }
    const content = [];
    const disclosureMedia = cellMediaReader('disclosure');
    while (index < tokens.length && !isHtml(tokens[index], '</details>')) {
      content.push(disclosureMedia.read() ?? readCellBlock());
    }
    disclosureMedia.verify();
    if (!content.length || !isHtml(tokens[index++], '</details>')) unsupported();
    blocks.push({ type: 'nestedExpand', attrs, content });
  }
  tableMedia.verify();
  return blocks;
}

const wikiFenceAdjacency = /(?:^| )jira-adjacency(?::indent=((?:%20|%09)+))?(:join(?=:|$))?(:join-after)?$/;

function wikiMacroFence(info) {
  const match = /^([a-z0-9_+.#-]{1,32}) jira-(?:macro:(\S+)|compact:(code|noformat):(\S*))$/.exec(info || '');
  if (!match) return undefined;
  const [, language, blockOptions, compactMacro, compactOptions] = match;
  const encoded = compactMacro ? compactOptions : blockOptions;
  let options;
  try {
    options = decodeURIComponent(encoded);
  } catch {
    unsupported();
  }
  if (encodeURIComponent(options) !== encoded) unsupported();
  if (compactMacro) {
    if (jiraCompactLiteralLanguage(options || undefined, compactMacro) !== language) unsupported();
    return { language, wikiMacroOptions: options, wikiCompactMacro: compactMacro };
  }
  const macro = language === 'noformat' ? 'noformat' : 'code';
  if (jiraCodeMacroLanguage(options, macro) !== language) unsupported();
  return { language, wikiMacroOptions: options };
}

function markdownToAdf(markdown, { wiki = false, inlineCards, rootMedia = [], mediaByExpand = [], mediaByContainer = { quote: [], panel: [], list: [] }, mediaByCell = { table: [], disclosure: [], 'table panel': [], 'table quote': [], 'table list': [] },
  inlineMedia = [], mediaReferencesAsText = false } = {}) {
  const expectedMedia = [...mediaByExpand, ...Object.values(mediaByContainer).flat(), ...Object.values(mediaByCell).flat()].reduce((count, media) => count + media.length, rootMedia.length);
  if (!markdown.trim()) {
    if (expectedMedia || inlineMedia.length) unsupported();
    return null;
  }
  const tokens = parser.parse(markdown, { jiraWiki: wiki });
  const wikiLines = wiki ? markdown.split(/\r?\n|\r/) : undefined;
  let index = 0;
  let restoredInlineMedia = 0;
  let restoredMedia = 0;
  const tableMediaGroups = new Map();
  const tableMediaNumbers = new Map();
  const nextTableMedia = wiki || mediaReferencesAsText ? undefined : kind => {
    const index = tableMediaGroups.get(kind) || 0;
    const media = mediaByCell[kind][index];
    if (!media) unsupported();
    tableMediaGroups.set(kind, index + 1);
    restoredMedia += media.length;
    return media.map(node => (number, embedded, url) => {
      if (number !== (tableMediaNumbers.get(kind) || 0) + 1 ||
          embedded !== (node.type === 'embedCard') || (url !== undefined && url !== node.attrs.url)) unsupported();
      tableMediaNumbers.set(kind, number);
      return structuredClone(node);
    });
  };
  const restoreInlineMedia = wiki || mediaReferencesAsText ? undefined : number => {
    if (number !== restoredInlineMedia + 1 || !inlineMedia[restoredInlineMedia]) unsupported();
    return structuredClone(inlineMedia[restoredInlineMedia++]);
  };
  function readTable() {
    const rows = [];
    const rowMarkerColumns = [];
    for (const section of ['thead', 'tbody']) {
      if (tokens[index]?.type !== section + '_open') continue;
      index++;
      const tag = section === 'thead' ? 'th' : 'td';
      const type = section === 'thead' ? 'tableHeader' : 'tableCell';
      while (tokens[index]?.type === 'tr_open') {
        index++;
        const cells = [];
        let rowId;
        let rowMarkerColumn;
        while (tokens[index]?.type === tag + '_open') {
          if (tokens[index++].attrs?.length) unsupported();
          const inline = tokens[index++];
          if (inline?.type !== 'inline' || tokens[index++]?.type !== tag + '_close') unsupported();
          let children = inline.children;
          const rowMarker = !wiki && children[0]?.type === 'html_inline' &&
            /^<span data-jira-row-id="([^"<>\s]+)">$/.exec(children[0].content);
          if (rowMarker) {
            if (rowId || children[1]?.type !== 'html_inline' || children[1].content !== '</span>') unsupported();
            rowId = rowMarker[1];
            rowMarkerColumn = cells.length;
            children = children.slice(2);
          }
          const leading = children[0];
          const cell = { type };
          if (!wiki && leading?.type === 'html_inline') {
            const legacy = /^<!-- jira-adf-cell:([A-Za-z0-9%_!~*'().-]{1,32768}) -->$/.exec(leading.content);
            const current = /^<span data-jira-adf-cell="([A-Za-z0-9%_!~*'().-]{1,32768})">$/.exec(leading.content);
            const marker = current || legacy;
            if (marker) {
              let attrs;
              try {
                attrs = JSON.parse(decodeURIComponent(marker[1]));
              } catch {
                unsupported();
              }
              if (current && (children[1]?.type !== 'html_inline' || children[1].content !== '</span>')) unsupported();
              const raw = leading.content + (current ? children[1].content : '');
              if (jiraAdfCellMarker(attrs, Boolean(legacy)) !== raw) unsupported();
              cell.attrs = attrs;
              children = children.slice(current ? 2 : 1);
            }
          }
          if (!wiki && children.some(child => child.type === 'html_inline' &&
              (nestedExpandStart.test(child.content) || jiraPanelStart.test(child.content) || jiraQuoteStart.test(child.content) ||
                jiraRuleTag.test(child.content) || jiraCellBlockStart.test(child.content) || jiraCellListStart.test(child.content)))) {
            cell.content = readJiraTableCell(children, inlineCards, restoreInlineMedia, nextTableMedia, mediaReferencesAsText);
          } else {
            const content = inlineContent(children, wiki, inlineCards, restoreInlineMedia, mediaReferencesAsText);
            cell.content = [{ type: 'paragraph', ...(content.length ? { content } : {}) }];
          }
          cells.push(cell);
        }
        if (tokens[index++]?.type !== 'tr_close') unsupported();
        rowMarkerColumns.push(rowMarkerColumn);
        rows.push({ type: 'tableRow', ...(rowId ? { attrs: readLocalIdAttribute(rowId) } : {}), content: cells });
      }
      if (tokens[index++]?.type !== section + '_close') unsupported();
    }
    if (tokens[index++]?.type !== 'table_close') unsupported();
    const grid = jiraAdfTableGrid(rows, true);
    if (!grid || rowMarkerColumns.some((column, row) => column !== undefined && column !== grid[row].findIndex(Boolean))) unsupported();
    const table = { type: 'table', content: rows.map((row, index) => ({ ...row, content: grid[index].filter(Boolean) })) };
    // Wiki cells use internal tokens that are rendered by wikiTable.
    if (!wiki) assertEditableTable(table, inlineCards, { table: [], disclosure: [], 'table panel': [], 'table quote': [], 'table list': [] });
    return table;
  }

  let expandIndex = 0;
  const containerGroups = { quote: 0, panel: 0, list: 0 };
  const containerNumbers = { quote: 0, panel: 0, list: 0 };
  let colorDepth = 0;
  function readBlocks(endType, inExpand = false, media = []) {
    let nextMedia = 0;
    let containerMedia;
    let nextContainerMedia = 0;
    const container = !wiki && (endType === 'jira_cloud_panel_close' ? 'panel'
      : ['blockquote_close', 'jira_cloud_quote_close'].includes(endType) ? 'quote'
      : endType === 'list_item_close' ? 'list' : undefined);
    const content = [];
    while (index < tokens.length && tokens[index].type !== endType) {
      let token = tokens[index++];
      const wikiHeading = wiki && token.type === 'html_block' && wikiHeadingMarker.exec(token.content.trim());
      const wikiRule = wiki && token.type === 'html_block' && wikiRuleMarker.exec(token.content.trim());
      if (wikiHeading || wikiRule) {
        token = tokens[index++];
        if (token?.type !== (wikiHeading ? 'heading_open' : 'hr')) unsupported();
      }
      const expand = !wiki && !endType && !inExpand && token.type === 'html_block' &&
        /^<details data-jira-expand="true"(?: data-jira-expand-id="([^"<>\s]+)")?>(?:<summary>([^<]*)<\/summary>)?$/.exec(token.content.trim());
      const panel = wiki && (!endType || endType === 'blockquote_close' || endType === 'jira_color_block_close') && token.type === 'html_block' &&
        /^<!-- jira-panel(?:(-inline):([^:\s]*):([^:\s]*):([^:\s]*)|:([^:\s]*)(?::edges=((?:%20|%09)*):((?:%20|%09)*))?)(:join)?(:join-after)? -->$/.exec(token.content.trim());
      const colorBlock = wiki && token.type === 'html_block' &&
        /^<!-- jira-color-block:([^:\s]+)(:join)?(:join-after)? -->$/.exec(token.content.trim());
      const cloudPanel = !wiki && !endType && token.type === 'html_block' &&
        jiraPanelStart.exec(token.content.trim());
      const cloudQuote = !wiki && !endType && token.type === 'html_block' && jiraQuoteStart.exec(token.content.trim());
      const htmlBreak = token.type === 'html_block' && jiraBreakTag.exec(token.content.trim());
      const cloudRule = !wiki && token.type === 'html_block' && jiraRuleTag.exec(token.content.trim());
      const wikiTableInfo = wiki && token.type === 'html_block' && wikiTableMarker.exec(token.content.trim());
      if (wikiTableInfo) {
        if (tokens[index++]?.type !== 'table_open') unsupported();
        const table = readTable();
        const [, before, after, headerless, headerRows, widths] = wikiTableInfo;
        if (headerless) {
          const [placeholder, ...rows] = table.content;
          if (!rows.length || placeholder.content.some(cell => cell.content.some(block => block.content?.length))) unsupported();
          table.content = rows;
        }
        if (headerRows && (headerRows.length !== table.content.length || headerRows[0] !== (headerless ? '0' : '1'))) unsupported();
        if (widths) {
          const rowWidths = widths.split(',').map(Number);
          if (rowWidths.length !== table.content.length) unsupported();
          for (const [rowIndex, row] of table.content.entries()) {
            const width = rowWidths[rowIndex];
            if (width > row.content.length ||
                row.content.slice(width).some(cell => cell.content.some(block => block.content?.length))) unsupported();
            row.content = row.content.slice(0, width);
          }
        }
        table.attrs = { joinBefore: before === '1' || undefined, joinAfter: after === '1' || undefined,
          headerless: Boolean(headerless), headerRows };
        content.push(table);
      } else if (cloudQuote) {
        const body = readBlocks('jira_cloud_quote_close');
        if (!body.length || body.some(child => !quoteBlocks.includes(child.type) && !jiraAdfMediaBlock(child))) unsupported();
        content.push({ type: 'blockquote', ...(cloudQuote[1] ? { attrs: readLocalIdAttribute(cloudQuote[1]) } : {}), content: body });
      } else if (endType === 'jira_cloud_quote_close' && token.type === 'html_block' &&
          token.content.trim() === '</blockquote>') {
        if (containerMedia && nextContainerMedia !== containerMedia.length) unsupported();
        return content;
      } else if (cloudPanel) {
        content.push(jiraPanelFromMarkup(cloudPanel, readBlocks('jira_cloud_panel_close'), true));
      } else if (endType === 'jira_cloud_panel_close' && token.type === 'html_block' &&
          token.content.trim() === '</div>') {
        if (containerMedia && nextContainerMedia !== containerMedia.length) unsupported();
        return content;
      } else if (colorBlock) {
        const [, color, joinBefore, joinAfter] = colorBlock;
        if (!jiraWikiColor(color) || colorDepth >= JIRA_WIKI_COLOR_MAX_DEPTH) unsupported();
        colorDepth++;
        const body = readBlocks('jira_color_block_close');
        colorDepth--;
        if (!body.length || body.some(child => !wikiContainerBlocks.includes(child.type))) unsupported();
        content.push({ type: 'wikiColorBlock', attrs: { color,
          ...(joinBefore ? { joinBefore: true } : {}), ...(joinAfter ? { joinAfter: true } : {}) }, content: body });
      } else if (endType === 'jira_color_block_close' && token.type === 'html_block' &&
          token.content.trim() === '<!-- /jira-color-block -->') {
        return content;
      } else if (panel) {
        const [, inline, inlineOptions, encodedBefore, encodedAfter, blockOptions, firstIndent, closingIndent, joinBefore, joinAfter] = panel;
        const encodedOptions = inline ? inlineOptions : blockOptions;
        let options, before, after;
        try {
          options = decodeURIComponent(encodedOptions);
          if (inline) {
            before = decodeURIComponent(encodedBefore);
            after = decodeURIComponent(encodedAfter);
          }
        } catch {
          unsupported();
        }
        if (encodeURIComponent(options) !== encodedOptions ||
            (options && !jiraCodeMacroLanguage(options, 'noformat'))) unsupported();
        if (inline && (/[^ \t]/.test(before) || /[^ \t]/.test(after))) unsupported();
        const body = readBlocks('jira_panel_close');
        if (!body.length) unsupported();
        content.push({ type: 'wikiPanel', attrs: { options, ...(inline ? { before, after } : {}),
          ...(firstIndent || closingIndent ? { firstIndent: decodeURIComponent(firstIndent),
            closingIndent: decodeURIComponent(closingIndent) } : {}),
          ...(joinBefore ? { joinBefore: true } : {}), ...(joinAfter ? { joinAfter: true } : {}) }, content: body });
      } else if (endType === 'jira_panel_close' && token.type === 'html_block' &&
          token.content.trim() === '<!-- /jira-panel -->') {
        return content;
      } else if (expand) {
        const attrs = readLocalIdAttribute(expand[1]);
        if (expand[2] !== undefined) {
          attrs.title = expand[2].replace(/&(?:amp|lt|gt);/g, entity => parser.utils.unescapeAll(entity));
          if (jiraAdfExpandTitle(attrs) === undefined) unsupported();
        }
        const body = readBlocks(undefined, true, mediaByExpand[expandIndex++] || []);
        if (body.some(child => !expandBlocks.includes(child.type) && !expandReference(child))) unsupported();
        content.push({ type: 'expand', attrs, content: body.length ? body : [{ type: 'paragraph' }] });
      } else if (inExpand && token.type === 'html_block' && token.content.trim() === '</details>') {
        if (nextMedia !== media.length) unsupported();
        return content;
      } else if (token.type === 'paragraph_open' || token.type === 'heading_open') {
        const type = token.type === 'heading_open' ? 'heading' : 'paragraph';
        const inline = tokens[index++];
        if (inline?.type !== 'inline' || tokens[index++]?.type !== type + '_close') unsupported();
        if (!wiki && (!endType || endType === 'jira_cloud_panel_close') &&
            type === 'paragraph' && inline.children?.length === 3) {
          const embed = !endType && !mediaReferencesAsText && readEmbeddedLinkMarker(inline.children);
          if (embed) {
            const node = media[nextMedia];
            if (embed.scope !== (inExpand ? 'expand' : 'root') || embed.number !== nextMedia + 1 ||
                node?.type !== 'embedCard' || embed.url !== node.attrs.url) unsupported();
            content.push(structuredClone(node));
            nextMedia += 1;
            restoredMedia += 1;
            continue;
          }
          const card = readBlockCard(inline.children);
          if (card) {
            content.push(card);
            continue;
          }
        }
        const marker = !wiki && type === 'paragraph' && inline.children?.length === 1 &&
          inline.children[0].type === 'code_inline' && /^\[Jira (?:(?:(quote|panel|list) )?media|(embedded link)) ([1-9]\d*)\]$/.exec(inline.children[0].content);
        if (marker && !mediaReferencesAsText) {
          if (marker[1]) {
            if (marker[1] !== container || Number(marker[3]) !== containerNumbers[container] + 1) unsupported();
            containerMedia ??= mediaByContainer[container][containerGroups[container]++];
            if (!containerMedia?.[nextContainerMedia]) unsupported();
            content.push(structuredClone(containerMedia[nextContainerMedia++]));
            containerNumbers[container] += 1;
          } else {
            if (endType || Number(marker[3]) !== nextMedia + 1 || !media[nextMedia] ||
                Boolean(marker[2]) !== (media[nextMedia].type === 'embedCard')) unsupported();
            content.push(structuredClone(media[nextMedia++]));
          }
          restoredMedia += 1;
          continue;
        }
        const [open, close] = inline.children || [];
        const textBlock = !wiki && open?.type === 'html_inline' &&
          /^<span(?: data-jira-text-block-id="([^"<>\s]+)")?(?: data-jira-(?:text-align="(center|end)"|text-indent="([1-6])"|text-size="(small)"))?>$/.exec(open.content);
        const hasTextBlockMarker = Boolean(textBlock && (textBlock[1] || textBlock[2] || textBlock[3] || textBlock[4]));
        if (hasTextBlockMarker && (close?.type !== 'html_inline' || close.content !== '</span>')) unsupported();
        const attrs = {
          ...(type === 'heading' ? { level: Number(token.tag.slice(1)) } : {}),
          ...(wikiHeading ? { wikiHeadingSpacing: decodeURIComponent(wikiHeading[1]),
            joinBefore: wikiHeading[2] === '1' || undefined, joinAfter: wikiHeading[3] === '1' || undefined } : {}),
          ...readLocalIdAttribute(textBlock?.[1]),
        };
        const children = hasTextBlockMarker ? inline.children.slice(2) : inline.children;
        content.push({
          type,
          ...(Object.keys(attrs).length ? { attrs } : {}),
          ...textLayoutMarks(textBlock?.[2], textBlock?.[3], textBlock?.[4]),
          content: inlineContent(children, wiki, inlineCards, restoreInlineMedia, mediaReferencesAsText),
        });
      } else if (htmlBreak) {
        const node = wiki ? { type: 'wikiHardBreak' }
          : { type: 'hardBreak', ...(htmlBreak[1] ? { attrs: { text: '\n' } } : {}) };
        content.push({ type: 'paragraph', content: [node] });
      } else if (token.type === 'fence' || token.type === 'code_block') {
        const info = token.info?.trim();
        const adjacency = wiki && wikiFenceAdjacency.exec(info || '');
        const display = !wiki && codeDisplaySuffix.exec(info || '');
        const header = display ? info.slice(0, display.index) : info;
        const fenceMarker = jiraCloudCodeFence.exec(header || '');
        const codeMarker = !wiki || fenceMarker?.[4] ? fenceMarker : null;
        const language = codeMarker ? codeMarker[1] : adjacency ? info.slice(0, adjacency.index) : header;
        const code = codeMarker?.[3] || codeMarker?.[4] || codeMarker?.[7] ? token.content.replace(/\n$/, '') : token.content;
        const attrs = wiki && wikiMacroFence(language);
        if (!attrs && language && !safeLanguage.test(language)) unsupported();
        const indentation = adjacency?.[1];
        const joinBefore = adjacency?.[2];
        const joinAfter = adjacency?.[3];
        content.push({
          type: 'codeBlock',
          ...(language || display || adjacency || codeMarker?.[2] || codeMarker?.[5] ? { attrs: {
            ...(attrs || (language ? { language } : {})),
            ...readLocalIdAttribute(codeMarker?.[2] ?? codeMarker?.[6]),
            ...readLocalIdAttribute(codeMarker?.[5], 'uniqueId'),
            ...readCodeDisplay(display?.[1]),
            ...(indentation ? { wikiMacroIndent: decodeURIComponent(indentation) } : {}),
            ...(joinBefore ? { joinBefore: true } : {}), ...(joinAfter ? { joinAfter: true } : {}),
          } } : {}),
          ...(code ? { content: [{ type: 'text', text: code }] } : {}),
        });
      } else if (!wiki && token.type === 'html_block' &&
          (token.content.startsWith('<!-- jira-adf-table') || token.content.startsWith('<div data-jira-adf-table'))) {
        const marker = token.content.trim();
        const legacy = /^<!-- jira-adf-table(-body)?:([A-Za-z0-9%_-]{1,512}) -->$/.exec(marker);
        const match = legacy || /^<div data-jira-adf-table(-body)?="([A-Za-z0-9%_-]{1,512})"><\/div>$/.exec(marker);
        if (!match) unsupported();
        const headerless = Boolean(match[1]);
        let attrs;
        try {
          const decoded = JSON.parse(decodeURIComponent(match[2]));
          attrs = decoded === null ? undefined : decoded;
        } catch {
          unsupported();
        }
        if (jiraAdfTableMarker(attrs, headerless, Boolean(legacy)) !== marker || tokens[index++]?.type !== 'table_open') unsupported();
        const table = readTable();
        if (headerless) {
          const [placeholder, ...rows] = table.content;
          if (!rows.length || placeholder.attrs || placeholder.content.some(cell => cell.attrs || cell.content.some(block => block.content?.length))) unsupported();
          table.content = rows;
        }
        if (attrs !== undefined) table.attrs = attrs;
        assertEditableTable(table, inlineCards, { table: [], disclosure: [], 'table panel': [], 'table quote': [], 'table list': [] });
        content.push(table);
      } else if (token.type === 'table_open') {
        content.push(readTable());
      } else if (token.type === 'hr' || cloudRule) {
        const attrs = wikiRule ? { joinBefore: wikiRule[1] === '1' || undefined, joinAfter: wikiRule[2] === '1' || undefined }
          : readLocalIdAttribute(cloudRule?.[1]);
        content.push({ type: 'rule', ...(Object.keys(attrs).length ? { attrs } : {}) });
      } else if (token.type === 'blockquote_open') {
        const marker = wiki && tokens[index]?.type === 'html_block' ? tokens[index].content.trim() : '';
        const paragraphMarker = wikiParagraphQuoteMarker.exec(marker);
        const quoteMarker = /^<!-- jira-quote:(block|inline:((?:%20|%09)*):((?:%20|%09)*)|multiline:(newline|adjacent):(newline|adjacent))(:join|:touch(?:%20|%09)*)?(:join-after|:touch-after(?:%20|%09)*)? -->$/.exec(marker);
        if (paragraphMarker || quoteMarker) index += 1;
        const children = readBlocks('blockquote_close');
        const allowed = wiki ? wikiContainerBlocks : quoteBlocks;
        if (!children.length || children.some(child => !allowed.includes(child.type) && (wiki || !jiraAdfMediaBlock(child)))) unsupported();
        let attrs;
        if (paragraphMarker) {
          attrs = { wikiQuote: 'paragraph', joinBefore: paragraphMarker[1] === '1' || undefined, joinAfter: paragraphMarker[2] === '1' || undefined };
        } else if (quoteMarker?.[4]) {
          attrs = { wikiQuote: 'multiline', before: quoteMarker[4] === 'newline' ? '\n' : '', after: quoteMarker[5] === 'newline' ? '\n' : '' };
        } else if (quoteMarker?.[1] === 'block') {
          attrs = { wikiQuote: 'block' };
        } else if (quoteMarker) {
          attrs = { wikiQuote: 'inline', before: decodeURIComponent(quoteMarker[2]), after: decodeURIComponent(quoteMarker[3]) };
        }
        if (quoteMarker?.[6]) attrs.joinBefore = quoteMarker[6] === ':join' ? true : decodeURIComponent(quoteMarker[6].slice(':touch'.length));
        if (quoteMarker?.[7]) attrs.joinAfter = quoteMarker[7] === ':join-after' ? true : decodeURIComponent(quoteMarker[7].slice(':touch-after'.length));
        content.push({ type: 'blockquote', ...(attrs ? { attrs } : {}), content: children });
      } else if (token.type === 'bullet_list_open' || token.type === 'ordered_list_open') {
        const ordered = token.type === 'ordered_list_open';
        const close = ordered ? 'ordered_list_close' : 'bullet_list_close';
        const order = Number(token.attrGet('start') ?? 1);
        if (!Number.isSafeInteger(order) || order < 0) unsupported();
        const items = [];
        let listId;
        while (tokens[index]?.type === 'list_item_open') {
          index++;
          const inline = tokens[index]?.type === 'paragraph_open' && tokens[index + 1];
          const [open, end] = inline?.children || [];
          const marker = !wiki && open?.type === 'html_inline' && jiraListIdsTag.exec(open.content);
          const spacing = wiki && open?.type === 'html_inline' &&
            /^<span data-jira-wiki-list-spacing="((?:%20|%09)*):((?:%20|%09)+):((?:%20|%09)*)">$/.exec(open.content);
          if (spacing) {
            if (end?.type !== 'html_inline' || end.content !== '</span>') unsupported();
            inline.children = inline.children.slice(2);
          }
          let itemId, task;
          let codeFirst;
          let nestedFirst;
          if (marker) {
            if (end?.type !== 'html_inline' || end.content !== '</span>') unsupported();
            let ids;
            try {
              ids = JSON.parse(decodeURIComponent(marker[1]));
            } catch {
              unsupported();
            }
            if (!ids || typeof ids !== 'object' || Array.isArray(ids) ||
                Object.keys(ids).some(key => !['listId', 'itemId', 'codeFirst', 'nestedFirst', 'task'].includes(key)) ||
                (Object.hasOwn(ids, 'listId') && (items.length || !validJiraAdfLocalId(ids.listId))) ||
                (Object.hasOwn(ids, 'itemId') && !validJiraAdfLocalId(ids.itemId)) ||
                (Object.hasOwn(ids, 'codeFirst') && ids.codeFirst !== true) ||
                (Object.hasOwn(ids, 'nestedFirst') && ids.nestedFirst !== true) ||
                (ids.nestedFirst && ids.codeFirst) || !(ids.listId || ids.itemId || ids.nestedFirst)) unsupported();
            listId = ids.listId ?? listId;
            itemId = ids.itemId;
            if (Object.hasOwn(ids, 'task') && (typeof ids.task !== 'string' || !ids.task)) unsupported();
            task = ids.task;
            codeFirst = ids.codeFirst;
            nestedFirst = ids.nestedFirst;
            inline.children = inline.children.slice(2);
            if (codeFirst || nestedFirst) {
              if (inline.children.length || tokens[index + 2]?.type !== 'paragraph_close') unsupported();
              index += 3;
            }
          }
          const children = readBlocks('list_item_close');
          if (codeFirst && children[0]?.type !== 'codeBlock') unsupported();
          const startsWithList = ['bulletList', 'orderedList'].includes(children[0]?.type);
          if (nestedFirst && !startsWithList) unsupported();
          if (!wiki && (!children.length || (startsWithList && !nestedFirst))) {
            children.unshift({ type: 'paragraph' });
          }
          if (!supportedListItem(children, wiki)) unsupported();
          const itemAttrs = spacing ? {
            leading: decodeURIComponent(spacing[1]),
            spacing: decodeURIComponent(spacing[2]),
            trailing: decodeURIComponent(spacing[3]),
          }
            : itemId ? { localId: itemId } : undefined;
          items.push({ type: 'listItem', ...(task ? { [taskMarker]: task } : {}), ...(itemAttrs ? { attrs: itemAttrs } : {}), content: children });
        }
        if (tokens[index++]?.type !== close) unsupported();
        const dashList = wiki && !ordered && token.markup === '+';
        const previous = content.at(-1);
        const joinsProse = previous?.type === 'paragraph';
        const joinsList = (dashList || previous?.attrs?.dashList) &&
          ['bulletList', 'orderedList'].includes(previous?.type);
        const previousWikiLine = wiki ? wikiLines[token.map[0] - 1] ?? '' : '';
        const joinBefore = (joinsProse && Boolean(previousWikiLine.replace(/^(?:[ \t]*>[ \t]?)+/, '').trim())) ||
          (joinsList && Boolean(previousWikiLine.trim()));
        const attrs = {
          ...(ordered ? { order } : {}), ...(listId ? { localId: listId } : {}),
          ...(dashList ? { dashList: true } : {}), ...(joinBefore ? { joinBefore: true } : {}),
        };
        content.push({ type: ordered ? 'orderedList' : 'bulletList',
          ...(Object.keys(attrs).length ? { attrs } : {}), content: items });
      } else unsupported();
    }
    if (inExpand) unsupported();
    if ((containerMedia && nextContainerMedia !== containerMedia.length) || (endType && tokens[index++]?.type !== endType)) unsupported();
    return content;
  }
  const content = readBlocks(undefined, false, rootMedia);
  if (restoredMedia !== expectedMedia || restoredInlineMedia !== inlineMedia.length) unsupported();
  return { type: 'doc', version: 1, content };
}

function* jiraCodeBlocks(node) {
  if (node.type === 'codeBlock') yield node;
  else for (const child of node.content || []) yield* jiraCodeBlocks(child);
}

function preserveJiraCodeLineEndings(previous, doc) {
  const sources = new Map();
  const keyOf = ({ attrs }, text) =>
    JSON.stringify([attrs?.language, attrs?.localId, attrs?.uniqueId, attrs?.wrap, attrs?.hideLineNumbers, text.replace(/\r\n?/g, '\n')]);

  for (const block of jiraCodeBlocks(previous)) {
    if (!block.content?.every(node => node.type === 'text' && !node.marks?.length)) continue;
    const text = block.content.map(node => node.text).join('');
    const key = keyOf(block, text);
    if (!sources.has(key)) sources.set(key, text);
    else if (sources.get(key) !== text) sources.set(key, null);
  }
  for (const block of jiraCodeBlocks(doc)) {
    const [node] = block.content || [];
    if (!node) continue;
    const original = sources.get(keyOf(block, node.text));
    if (original !== undefined && original !== null) node.text = original;
  }
}

// When creating a new issue there is no remote document to supply the
// task types and states. Only explicit import markers identify Jira tasks.
function exportedTaskTemplate(block, seen) {
  function claim(node) {
    const id = node.attrs?.localId;
    if (!validJiraAdfLocalId(id) || seen.has(id)) unsupported();
    seen.add(id);
  }
  if (block.type !== 'bulletList') unsupported();
  claim(block);
  const content = [];
  for (const item of block.content) {
    claim(item);
    const match = /^(TODO|DONE)-(0|[1-9]\d{0,8})$/.exec(item[taskMarker]);
    if (!match) unsupported();
    const count = Number(match[2]);
    if (count > item.content.length) unsupported();
    content.push({ type: count ? 'blockTaskItem' : 'taskItem',
      attrs: { localId: item.attrs.localId, state: match[1] },
      content: count ? item.content.slice(0, count) : [] });
    for (const child of item.content.slice(count || 1)) content.push(exportedTaskTemplate(child, seen));
  }
  return { type: 'taskList', attrs: block.attrs, content };
}

function restoreTaskList(block, original) {
  if (block?.type !== 'bulletList' || block.attrs?.localId !== original.attrs.localId) unsupported();
  const content = [];
  let index = 0;
  for (const item of block.content) {
    const task = original.content[index++];
    if (!task || task.type === 'taskList' || item.attrs?.localId !== task.attrs.localId) unsupported();
    const blockCount = task.type === 'blockTaskItem' ? task.content.length : 0;
    if (item[taskMarker] && item[taskMarker] !== task.attrs.state + '-' + blockCount) unsupported();
    const count = blockCount || 1;
    const paragraphs = item.content.slice(0, count);
    if (paragraphs.length !== count || paragraphs.some(p => p.type !== 'paragraph' ||
        (p.marks?.length && jiraAdfTextLayout(p)?.type !== 'fontSize'))) unsupported();
    const [paragraph] = paragraphs;
    const [first, ...rest] = paragraph.content || [];
    const symbol = task.attrs.state === 'DONE' ? '☑' : '☐';
    if (first?.type !== 'text' || first.marks?.length ||
        (first.text !== symbol && !first.text.startsWith(symbol + ' '))) unsupported();
    const text = first.text.slice(symbol.length + 1);
    if (text) rest.unshift({ type: 'text', text });
    if (task.type === 'blockTaskItem') {
      if (rest.length || task.content[0].content) paragraph.content = rest;
      else delete paragraph.content;
      content.push({ ...task, content: paragraphs });
    } else {
      if (paragraph.attrs || paragraph.marks) unsupported();
      content.push({ ...task, ...(rest.length || task.content ? { content: rest } : {}) });
    }
    for (const nested of item.content.slice(count)) {
      const child = original.content[index++];
      if (child?.type !== 'taskList') unsupported();
      content.push(restoreTaskList(nested, child));
    }
    if (original.content[index]?.type === 'taskList') unsupported();
  }
  if (index !== original.content.length) unsupported();
  return { ...original, content };
}

function jiraCloudDescription(markdown, previous, { mediaReferencesAsText = false } = {}) {
  const taskLists = new Map();
  previous = mapJiraTaskLists(previous, (block, path) => {
    if (block.type !== 'taskList') return block;
    const bullets = jiraTaskListBullets(block);
    if (bullets === block || taskLists.has(block.attrs.localId)) unsupported();
    taskLists.set(block.attrs.localId, { block, path });
    return bullets;
  });
  const inlineCards = new Map();
  const rootMedia = [];
  const mediaByExpand = [];
  const mediaByContainer = { quote: [], panel: [], list: [] };
  const mediaByCell = { table: [], disclosure: [], 'table panel': [], 'table quote': [], 'table list': [] };
  assertEditableAdf(previous, inlineCards, rootMedia, mediaByExpand, mediaByContainer, mediaByCell);
  const inlineMedia = [];
  mapJiraAdfInlineMedia(previous, node => {
    inlineMedia.push(node);
    return node;
  });
  const doc = markdownToAdf(markdown, { inlineCards, rootMedia, mediaByExpand, mediaByContainer, mediaByCell, inlineMedia, mediaReferencesAsText });
  let hasTaskMarkers = false;
  // ADF allows small paragraphs only in specific containers.
  const checkParagraphsAndTasks = node => {
    for (const child of node?.content || []) {
      if (child[taskMarker]) hasTaskMarkers = true;
      if (child.marks?.some(mark => mark.type === 'fontSize') &&
          (child.type !== 'paragraph' || !['panel', 'listItem', 'expand', 'nestedExpand'].includes(node.type))) unsupported();
      checkParagraphsAndTasks(child);
    }
  };
  checkParagraphsAndTasks(doc);
  const localNodeIds = node => (node?.content || []).flatMap(child =>
    ['expand', 'nestedExpand', 'panel', 'blockquote', 'blockCard', 'inlineCard', 'codeBlock', 'rule', 'date', 'mention', 'emoji', 'paragraph', 'heading', 'bulletList', 'orderedList', 'listItem', 'tableRow', 'status'].includes(child.type) && child.attrs?.localId !== undefined
      ? [[child.type, child.attrs.localId], ...localNodeIds(child)] : localNodeIds(child));
  if (previous !== null || hasTaskMarkers) {
    // Check the parsed lists before restoration, while task IDs and
    // ordinary node IDs are still in the same representation.
    const ids = localNodeIds(doc);
    if ((taskLists.size || hasTaskMarkers) && new Set(ids.map(([, id]) => id)).size !== ids.length) unsupported();
    if (previous !== null && JSON.stringify(localNodeIds(previous)) !== JSON.stringify(ids)) unsupported();
  }
  if (previous !== null) {
    const tableMarkers = node => (node?.content || []).flatMap(child =>
      child.type === 'table' ? [[
        jiraAdfTableMarker(child.attrs, !jiraAdfTableHasHeader(child)),
        ...child.content.flatMap(row => row.content.map(cell => jiraAdfCellMarker(cell.attrs))).filter(Boolean),
      ]] : tableMarkers(child));
    const textLayouts = node => (node?.content || []).flatMap(child => {
      const mark = jiraAdfTextLayout(child);
      return [...(mark ? [[child.type, child.attrs?.localId, mark.type, mark.attrs.align ?? mark.attrs.level ?? mark.attrs.fontSize]] : []),
        ...textLayouts(child)];
    });
    if (JSON.stringify(textLayouts(previous)) !== JSON.stringify(textLayouts(doc))) unsupported();
    const displays = tree => [...jiraCodeBlocks(tree)].flatMap(({ attrs }) =>
      attrs?.wrap !== undefined || attrs?.hideLineNumbers !== undefined
        ? [[attrs.localId, attrs.uniqueId, attrs.wrap, attrs.hideLineNumbers]] : []);
    if (JSON.stringify(displays(previous)) !== JSON.stringify(displays(doc || { content: [] }))) unsupported();
    const uniqueCodeIds = node => (node?.content || []).flatMap(child =>
      child.type === 'codeBlock' && child.attrs?.uniqueId !== undefined ? [child.attrs.uniqueId] : uniqueCodeIds(child));
    if (JSON.stringify(uniqueCodeIds(previous)) !== JSON.stringify(uniqueCodeIds(doc))) unsupported();
    if (doc) preserveJiraCodeLineEndings(previous, doc);
    const panelFormats = node => (node?.content || []).flatMap(child => {
      const overrides = child.type === 'panel' && jiraAdfPanelOverrides(child.attrs);
      const descendants = panelFormats(child);
      return overrides && (child.attrs.panelType === 'custom' || Object.keys(overrides).length)
        ? [[child.attrs.panelType, overrides], ...descendants] : descendants;
    });
    if (JSON.stringify(panelFormats(previous)) !== JSON.stringify(panelFormats(doc))) unsupported();
    const previousMarkers = tableMarkers(previous);
    if (previousMarkers.some(markers => markers.some(Boolean)) &&
        JSON.stringify(previousMarkers) !== JSON.stringify(tableMarkers(doc))) unsupported();
  }
  if (taskLists.size || hasTaskMarkers) {
    const seen = new Set();
    const restored = mapJiraTaskLists(doc, (block, path) => {
      if (previous === null && block.content.some(item => item[taskMarker])) {
        return restoreTaskList(block, exportedTaskTemplate(block, seen));
      }
      const original = taskLists.get(block.attrs?.localId);
      if (!original) return block;
      if (original.path !== path) unsupported();
      taskLists.delete(block.attrs.localId);
      return restoreTaskList(block, original.block);
    });
    const remaining = node => node[taskMarker] || node.content?.some(remaining);
    if (taskLists.size || remaining(restored)) unsupported();
    return restored;
  }
  return doc;
}

function wikiInline(nodes, { table = false } = {}) {
  function render(node, run) {
    if (node.type === 'wikiAutolink') return '[' + node.target + ']';
    if (node.type === 'wikiAnchor') return `{anchor:${node.name}}`;
    if (node.type === 'wikiImage') {
      const attributes = node.options ? `|${node.options}` : node.alt === node.src.split('/').pop() ? '' : `|alt=${node.alt}`;
      const image = `!${node.src}${attributes}!`;
      const linked = node.href ? `[${image}|${node.href}]` : image;
      return (node.leading ?? '') + linked + (node.trailing ?? '');
    }
    if (node.type === 'hardBreak') return '\n';
    if (node.type === 'wikiHardBreak') return '\\\\';
    let text = run.map(part => {
      if (part.type === 'wikiAttachment') return `[^${part.name}]`;
      if (part.type === 'wikiEscapedCharacter') return '\\' + part.character;
      if (part.marks?.some(mark => mark.type === 'code')) {
        if (part.text.includes('}}') || part.text.includes('\n')) unsupported();
        return `{{${part.text}}}`;
      }
      if (/[{}]/.test(part.text) || (table && part.text.includes('|'))) unsupported();
      // Jira's wiki renderer treats two backslashes as a forced line break.
      return part.text.replace(/[\\\[\]]/g, character => character === '\\' ? '&#92;' : '\\' + character);
    }).join('');
    for (const mark of node.marks || []) {
      if (['link', 'textColor', 'code'].includes(mark.type)) continue;
      else if (mark.type === 'subsup') {
        if (!/^[\p{L}\p{N}+-]+$/u.test(text)) unsupported();
        const delimiter = mark.attrs.type === 'sup' ? '^' : '~';
        text = `${delimiter}${text}${delimiter}`;
      } else if (mark.type === 'citation') {
        if (!text.trim() || text !== text.trim() || /\?\?|\n/.test(text)) unsupported();
        text = `??${text}??`;
      } else if (mark.type === 'underline') {
        if (!text.trim() || text !== text.trim() || /[+\n]/.test(text)) unsupported();
        text = `+${text}+`;
      } else {
        const delimiter = { strong: '*', em: '_', strike: '-' }[mark.type];
        text = `${delimiter}${text}${delimiter}`;
      }
    }
    return text;
  }

  function renderLink(link, text) {
    if (/[\[\]|\n]/.test(text) || /[\[\]|]/.test(link.href)) unsupported();
    const issueAnchor = jiraWikiIssueAnchorTarget(link.href, link.title);
    if (issueAnchor) {
      if (link.title === 'jira-issue-anchor-unlabeled') {
        if (text !== issueAnchor) unsupported();
        return '[' + issueAnchor + ']';
      }
      return '[' + text + '|' + issueAnchor + ']';
    }
    const anchor = wikiAnchorLinkName(link.href);
    if (anchor) return text === `#${anchor}` ? `[${text}]` : `[${text}|#${anchor}]`;
    return `[${text}|${link.href}]`;
  }

  let out = '';
  let activeColors = [];
  let activeLink;
  let caption = [];
  const closeLink = () => {
    if (activeLink) out += renderLink(activeLink.attrs, caption.join(''));
    caption = [];
  };
  for (let index = 0; index < nodes.length; index += 1) {
    const node = nodes[index];
    const run = [node];
    if (['text', 'wikiAttachment', 'wikiEscapedCharacter'].includes(node.type) && !node.marks?.some(mark => mark.type === 'code')) {
      const marks = node.marks || [];
      while (index + 1 < nodes.length) {
        const next = nodes[index + 1];
        const nextMarks = next.marks || [];
        if (!['text', 'wikiAttachment', 'wikiEscapedCharacter'].includes(next.type) || marks.length !== nextMarks.length ||
            !marks.every((mark, position) => mark === nextMarks[position])) break;
        run.push(next);
        index += 1;
      }
    }
    // All tokens inside one link share the original Markdown opening mark.
    const link = node.marks?.find(mark => mark.type === 'link');
    if (link !== activeLink) {
      closeLink();
      activeLink = link;
    }
    const colors = node.marks?.filter(mark => mark.type === 'textColor') || [];
    let shared = 0;
    while (shared < activeColors.length && activeColors[shared] === colors[shared]) shared++;
    if (caption.length && (shared !== activeColors.length || shared !== colors.length)) unsupported();
    out += '{color}'.repeat(activeColors.length - shared);
    for (const color of colors.slice(shared)) out += `{color:${color.attrs.color}}`;
    activeColors = colors;
    const text = render(node, run);
    if (activeLink) caption.push(text);
    else out += text;
  }
  closeLink();
  return out + '{color}'.repeat(activeColors.length);
}

function wikiList(block, parents = '') {
  if (block.type === 'orderedList' && block.attrs.order !== 1) unsupported();
  const dashList = block.attrs?.dashList;
  if (dashList && parents) unsupported();
  const marker = dashList ? '-' : block.type === 'orderedList' ? '#' : '*';
  const prefix = parents + marker;
  return block.content.flatMap(item => {
    const [paragraph, ...children] = item.content;
    if ((dashList && children.length) || children.some(child => !['bulletList', 'orderedList'].includes(child.type))) unsupported();
    const text = wikiInline(paragraph.content);
    if (text.includes('\n')) unsupported();
    return [`${item.attrs?.leading ?? ''}${prefix}${item.attrs?.spacing ?? ' '}${text}${item.attrs?.trailing ?? ''}`, ...children.map(child => wikiList(child, prefix))];
  }).join('\n');
}

function wikiTable(table) {
  return table.content.map((row, index) => {
    const isHeader = table.attrs?.headerRows ? table.attrs.headerRows[index] === '1' : index === 0 && !table.attrs?.headerless;
    const delimiter = isHeader ? '||' : '|';
    const cells = row.content.map(cell => wikiInline(cell.content[0].content || [], { table: true }));
    if (cells.some(text => text.includes('\n'))) unsupported();
    return delimiter + cells.map(text => text || ' ').join(delimiter) + delimiter;
  }).join('\n');
}

function markdownToWiki(markdown) {
  const adf = markdownToAdf(markdown, { wiki: true });
  if (!adf) return null;
  return wikiBlockSequence(adf.content);
}

function wikiBlockSequence(blocks) {
  return blocks.map((block, index) => {
    if (!index) return wikiBlock(block);
    const adjacent = block.attrs?.joinBefore ?? blocks[index - 1].attrs?.joinAfter;
    const separator = typeof adjacent === 'string' ? adjacent : adjacent ? '\n' : '\n\n';
    return separator + wikiBlock(block);
  }).join('');
}

function wikiBlock(block) {
  if (block.type === 'wikiColorBlock') {
    const body = wikiBlockSequence(block.content);
    return `{color:${block.attrs.color}}\n${body}\n{color}`;
  }
  if (block.type === 'wikiPanel') {
    const { options, before, after } = block.attrs;
    const start = `{panel${options ? ':' + options : ''}}`;
    const body = wikiBlockSequence(block.content);
    if (before !== undefined) {
      if (block.content.length !== 1 || block.content[0].type !== 'paragraph' || body.includes('\n')) unsupported();
      return `${start}${before}${body}${after}{panel}`;
    }
    return `${start}\n${block.attrs.firstIndent ?? ''}${body}\n${block.attrs.closingIndent ?? ''}{panel}`;
  }
  if (block.type === 'bulletList' || block.type === 'orderedList') return wikiList(block);
  if (block.type === 'rule') return '----';
  if (block.type === 'table') return wikiTable(block);
  if (block.type === 'blockquote') {
    const quote = wikiBlockSequence(block.content);
    // The wiki reader consumes literal blocks and inline code before quotes.
    if (quote.replace(JIRA_WIKI_LITERAL_BLOCK, '').replace(JIRA_WIKI_INLINE_LITERAL, '').includes('{quote}')) unsupported();
    if (block.attrs?.wikiQuote === 'paragraph') {
      if (block.content.length !== 1 || block.content[0].type !== 'paragraph' || quote.includes('\n')) unsupported();
      return `bq. ${quote}`;
    }
    if (block.attrs?.wikiQuote === 'inline') {
      if (block.content.length !== 1 || block.content[0].type !== 'paragraph' || quote.includes('\n')) unsupported();
      return `{quote}${block.attrs.before}${quote}${block.attrs.after}{quote}`;
    }
    if (block.attrs?.wikiQuote === 'multiline') {
      return `{quote}${block.attrs.before}${quote}${block.attrs.after}{quote}`;
    }
    if (block.attrs?.wikiQuote === 'block') return `{quote}\n${quote}\n{quote}`;
    return block.content[0].type !== 'paragraph' || quote.includes('\n')
      ? `{quote}\n${quote}\n{quote}` : `bq. ${quote}`;
  }
  if (block.type === 'codeBlock') {
    const text = block.content?.[0]?.text || '';
    const language = block.attrs?.language;
    const options = block.attrs?.wikiMacroOptions;
    const compactMacro = block.attrs?.wikiCompactMacro;
    const indent = block.attrs?.wikiMacroIndent ?? '';
    if (compactMacro) {
      const body = text.replace(/\n$/, '');
      if (!body || body.includes('\n') || body.includes(`{${compactMacro}}`)) unsupported();
      return indent + `{${compactMacro}${options ? ':' + options : ''}}${body}{${compactMacro}}`;
    }
    if (options) {
      const macro = language === 'noformat' ? 'noformat' : 'code';
      if (text.includes(`{${macro}}`)) unsupported();
      return indent + `{${macro}:${options}}\n${text}{${macro}}`;
    }
    if (language === 'noformat') {
      if (/\{noformat(?::[^}]*)?\}/.test(text)) unsupported();
      return indent + `{noformat}\n${text}{noformat}`;
    }
    if (text.includes('{code}')) unsupported();
    return indent + `{code${language ? ':' + language : ''}}\n${text}{code}`;
  }
  const text = wikiInline(block.content);
  return block.type === 'heading' ? `h${block.attrs.level}.${block.attrs.wikiHeadingSpacing ?? ' '}${text}` : text;
}

function jiraDataCenterDescription(markdown, previous, readWiki) {
  let leading = '';
  let trailing = '';
  // A wiki field may contain macros and effects that have no Markdown
  // equivalent. Require the existing representation to survive the round trip.
  if (previous !== null) {
    if (typeof previous !== 'string') unsupported();
    const previousMarkdown = readWiki(previous);
    const source = previous.replace(/\r\n?/g, '\n');
    const restored = markdownToWiki(previousMarkdown) || '';
    if (restored !== source) {
      const first = source.search(/[^\n]/);
      const last = source.search(/[^\n](?=\n*$)/);
      if (first === -1) {
        if (restored) unsupported();
      } else {
        if (restored !== source.slice(first, last + 1)) unsupported();
        leading = source.slice(0, first);
        trailing = source.slice(last + 1);
      }
    }
    const macroInfos = value => parser.parse(value, {}).flatMap(token => {
      if (token.type === 'bullet_list_open' && token.markup === '+') return ['jira-dash-list'];
      if (token.type === 'fence' && (wikiFenceAdjacency.test(token.info.trim()) ||
          wikiMacroFence(token.info.trim()))) return [token.info.trim()];
      if (token.type === 'html_block' && /^<!-- jira-panel(?:-inline)?:\S* -->$/.test(token.content.trim())) return [token.content.trim()];
      if (token.type === 'html_block' && /^<!-- jira-quote:\S* -->$/.test(token.content.trim())) return [token.content.trim()];
      if (token.type === 'html_block' && wikiParagraphQuoteMarker.test(token.content.trim())) return [token.content.trim()];
      if (token.type === 'html_block' && wikiTableMarker.test(token.content.trim())) return [token.content.trim()];
      if (token.type === 'html_block' && (wikiHeadingMarker.test(token.content.trim()) ||
          wikiRuleMarker.test(token.content.trim()))) return [token.content.trim()];
      if (token.type === 'html_block' && /^<!-- jira-color-block:\S+ -->$/.test(token.content.trim())) return [token.content.trim()];
      if (token.type === 'inline') return token.children.flatMap(child => {
        if (child.type === 'html_inline' && wikiAnchorTag.test(child.content)) return [child.content];
        const title = child.type === 'image' && child.attrGet('title');
        return title && title.startsWith(JIRA_WIKI_IMAGE_OPTIONS_PREFIX) ? [title] : [];
      });
      return [];
    });
    if (JSON.stringify(macroInfos(previousMarkdown)) !== JSON.stringify(macroInfos(markdown))) unsupported();
  }
  const result = markdownToWiki(markdown);
  return result === null ? null : leading + result + trailing;
}

function assertEquivalentDescription(markdown, canonical) {
  const legacyAutolinks = new Map();
  const legacyEmbeds = new Map();
  const render = (value, readLegacyLinks = false) => {
    const env = {};
    let linkIndex = 0;
    const tokens = parser.parse(value, env).filter(token =>
      token.type !== 'html_block' || token.content.trim() !== '<!-- jira-quote:block -->');
    // Earlier imports used comments. Normalize those markers for comparison
    // without modifying the source of a code block or an inline code span.
    for (const token of tokens) {
      if (token.type === 'html_block') {
        if (jiraBreakTag.test(token.content.trim()) || jiraRuleTag.test(token.content.trim())) token.content = token.content.replace(/\s*\/>/, '>');
        token.content = token.content.replace(/^<!-- jira-adf-table(-body)?:([A-Za-z0-9%_-]{1,512}) -->$/gm,
          (_line, suffix, encoded) => '<div data-jira-adf-table' + (suffix || '') + '="' + encoded + '"></div>');
      }
      const children = token.children || [];
      for (let index = 0; index < children.length; index += 1) {
        const child = children[index];
        if (readLegacyLinks && child.type === 'code_inline') {
          const marker = /^\[Jira (table )?embedded link ([1-9]\d*)\]$/.exec(child.content);
          if (marker) legacyEmbeds.set((marker[1] ? 'table:' : 'root:') + marker[2], child);
        }
        if (child.type === 'link_open') {
          const embedTitle = /^jira-embedded-link:((?:root|table):[1-9]\d*)$/.exec(child.attrGet('title') || '');
          // Older card text represented the same scoped embed as a code span.
          const legacyEmbed = !readLegacyLinks && embedTitle && legacyEmbeds.get(embedTitle[1]);
          if (legacyEmbed && children[index + 1]?.type === 'text' && children[index + 2]?.type === 'link_close') {
            children.splice(index, 3, legacyEmbed);
            continue;
          }
          const href = child.attrGet('href');
          if (readLegacyLinks && child.markup === 'autolink') legacyAutolinks.set(linkIndex, href);
          if (!readLegacyLinks && legacyAutolinks.get(linkIndex) === href &&
              child.attrGet('title') === 'jira-inline-card') {
            child.attrs.splice(child.attrIndex('title'), 1);
          }
          linkIndex += 1;
        }
        if (child.type === 'html_inline') {
          const breakTag = jiraBreakTag.exec(child.content);
          if (breakTag && !breakTag[1]) {
            child.type = 'hardbreak';
            continue;
          }
          if (breakTag || jiraRuleTag.test(child.content)) child.content = child.content.replace(/\s*\/>/, '>');
          child.content = child.content.replace(/^<!-- jira-adf-cell:([A-Za-z0-9%_!~*'().-]{1,32768}) -->$/,
            (_marker, encoded) => '<span data-jira-adf-cell="' + encoded + '"></span>');
        }
      }
    }
    const codeMarkers = tokens.filter(token => token.type === 'fence' || token.type === 'code_block')
      .flatMap((token, index) => {
        const info = token.info?.trim() || '';
        const display = codeDisplaySuffix.exec(info);
        const marker = jiraCloudCodeFence.exec(display ? info.slice(0, display.index) : info);
        return marker || display ? [[index, ...(marker?.slice(2) || []), display?.[1]]] : [];
      });
    return JSON.stringify([parser.renderer.render(tokens, parser.options, env), codeMarkers]);
  };
  if (render(markdown, true) !== render(canonical)) unsupported();
}

// Jira can reorder marks or regroup adjacent text after saving an ADF field.
function normalizeJiraAdfText(node, equal) {
  if (!node || typeof node !== 'object') return node;
  const normalized = { ...node };
  if (node.type === 'text' && Array.isArray(node.marks)) {
    if (node.marks.length) {
      normalized.marks = [...node.marks].sort((a, b) => String(a?.type).localeCompare(String(b?.type)));
    } else {
      delete normalized.marks;
    }
  }
  if (Array.isArray(node.content)) {
    normalized.content = [];
    for (const child of node.content) {
      const current = normalizeJiraAdfText(child, equal);
      const previous = normalized.content.at(-1);
      if (previous?.type === 'text' && current?.type === 'text' &&
          typeof previous.text === 'string' && typeof current.text === 'string') {
        const { text: left, ...leftProperties } = previous;
        const { text: right, ...rightProperties } = current;
        if (equal(leftProperties, rightProperties)) {
          previous.text = left + right;
          continue;
        }
      }
      normalized.content.push(current);
    }
    if (node.type === 'codeBlock') {
      for (const child of normalized.content) {
        if (child?.type === 'text' && typeof child.text === 'string') {
          child.text = child.text.replace(/\r\n?/g, '\n');
        }
      }
    }
  }
  return normalized;
}

function sameJiraRichText(actual, expected, cloud, equal) {
  if (cloud && expected?.type === 'doc' && actual?.type === 'doc') {
    return equal(normalizeJiraAdfText(actual, equal), normalizeJiraAdfText(expected, equal));
  }
  return equal(actual, expected);
}

module.exports = { jiraCloudDescription, jiraDataCenterDescription, assertEquivalentDescription, sameJiraRichText };
