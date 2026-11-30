'use strict';

const MarkdownItModule = require('markdown-it');
const MarkdownIt = MarkdownItModule.default || MarkdownItModule;
const parser = new MarkdownIt({ html: true, breaks: true });
const markTypes = { strong: 'strong', em: 'em', s: 'strike', link: 'link' };
const safeLanguage = /^[a-z0-9_+.#-]{1,32}$/i;

function unsupported() {
  throw new Error('Jira description write-back does not support this formatting.');
}

function supportedLink(href) {
  return typeof href === 'string' && /^(?:https?:\/\/|mailto:)/i.test(href) && !/[\s<>\\]/.test(href);
}

// Replacing a structured description with only its readable text would lose
// information from Jira, even when the readable text matches the baseline.
function assertEditableAdf(value) {
  if (value === null) return;
  if (value?.type !== 'doc' || value.version !== 1 || !Array.isArray(value.content)) unsupported();
  for (const block of value.content) {
    if (!['paragraph', 'heading', 'codeBlock'].includes(block?.type) ||
        (block.content !== undefined && !Array.isArray(block.content))) unsupported();
    if (block.marks?.length || Object.keys(block.attrs || {}).some(attr =>
      !((block.type === 'heading' && attr === 'level') || (block.type === 'codeBlock' && attr === 'language')))) unsupported();
    if (block.type === 'heading' && (!Number.isInteger(block.attrs?.level) || block.attrs.level < 1 || block.attrs.level > 6)) unsupported();
    if (block.type === 'codeBlock' && block.attrs?.language && !safeLanguage.test(block.attrs.language)) unsupported();
    for (const node of block.content || []) {
      if (!['text', 'hardBreak'].includes(node?.type)) unsupported();
      if (node.marks !== undefined && !Array.isArray(node.marks)) unsupported();
      for (const mark of node.marks || []) {
        if (!['strong', 'em', 'strike', 'link', 'code'].includes(mark?.type) ||
            (mark.type === 'link' && (!supportedLink(mark.attrs?.href) || Object.keys(mark.attrs).some(attr => attr !== 'href')))) unsupported();
      }
    }
  }
}

function inlineContent(tokens) {
  const active = [];
  const content = [];
  for (const token of tokens) {
    const type = markTypes[token.type.replace(/_(?:open|close)$/, '')];
    if (type && token.nesting === 1) {
      if (type === 'link') {
        const href = token.attrGet('href');
        if (!supportedLink(href) || token.attrGet('title')) unsupported();
        active.push({ type, attrs: { href } });
      } else active.push({ type });
    } else if (type && token.nesting === -1) {
      active.pop();
    } else if (token.type === 'text' || token.type === 'code_inline') {
      if (!token.content) continue;
      const marks = token.type === 'code_inline' ? [...active, { type: 'code' }] : [...active];
      if (token.type === 'code_inline' && active.some(mark => mark.type !== 'link')) unsupported();
      content.push({ type: 'text', text: token.content, ...(marks.length ? { marks } : {}) });
    } else if (token.type === 'softbreak' || token.type === 'hardbreak') {
      content.push({ type: 'hardBreak' });
    } else unsupported();
  }
  return content;
}

function markdownToAdf(markdown) {
  if (!markdown.trim()) return null;
  const tokens = parser.parse(markdown, {});
  const content = [];
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index];
    if (token.type === 'paragraph_open' || token.type === 'heading_open') {
      const type = token.type === 'heading_open' ? 'heading' : 'paragraph';
      const inline = tokens[index + 1];
      if (inline?.type !== 'inline' || tokens[index + 2]?.type !== type + '_close') unsupported();
      content.push({
        type,
        ...(type === 'heading' ? { attrs: { level: Number(token.tag.slice(1)) } } : {}),
        content: inlineContent(inline.children),
      });
      index += 2;
    } else if (token.type === 'fence' || token.type === 'code_block') {
      const language = token.info?.trim();
      if (language && !safeLanguage.test(language)) unsupported();
      content.push({
        type: 'codeBlock',
        ...(language ? { attrs: { language } } : {}),
        ...(token.content ? { content: [{ type: 'text', text: token.content }] } : {}),
      });
    } else unsupported();
  }
  return { type: 'doc', version: 1, content };
}

function jiraCloudDescription(markdown, previous) {
  assertEditableAdf(previous);
  return markdownToAdf(markdown);
}

function wikiInline(nodes) {
  return nodes.map(node => {
    if (node.type === 'hardBreak') return '\n';
    let text = node.text;
    if (!node.marks?.some(mark => mark.type === 'code') && /[{}\[\]\\]/.test(text)) unsupported();
    let link;
    for (const mark of node.marks || []) {
      if (mark.type === 'link') link = mark.attrs.href;
      else if (mark.type === 'code') {
        if (text.includes('}}') || text.includes('\n')) unsupported();
        text = `{{${text}}}`;
      } else {
        const delimiter = { strong: '*', em: '_', strike: '-' }[mark.type];
        text = `${delimiter}${text}${delimiter}`;
      }
    }
    if (!link) return text;
    if (/[\[\]|\n]/.test(text) || /[\[\]|]/.test(link) || link.includes(')')) unsupported();
    return `[${text}|${link}]`;
  }).join('');
}

function markdownToWiki(markdown) {
  const adf = markdownToAdf(markdown);
  if (!adf) return null;
  return adf.content.map(block => {
    if (block.type === 'codeBlock') {
      const text = block.content?.[0]?.text || '';
      if (text.includes('{code}')) unsupported();
      const language = block.attrs?.language;
      return `{code${language ? ':' + language : ''}}\n${text}{code}`;
    }
    const text = wikiInline(block.content);
    return block.type === 'heading' ? `h${block.attrs.level}. ${text}` : text;
  }).join('\n\n');
}

function jiraDataCenterDescription(markdown, previous, readWiki) {
  // A wiki field may contain macros and effects that have no Markdown
  // equivalent. Require the existing representation to survive the round trip.
  if (previous !== null && (typeof previous !== 'string' ||
      (markdownToWiki(readWiki(previous)) || '') !== previous.replace(/\r\n?/g, '\n'))) unsupported();
  return markdownToWiki(markdown);
}

function assertEquivalentDescription(markdown, canonical) {
  if (parser.render(markdown) !== parser.render(canonical)) unsupported();
}

module.exports = { jiraCloudDescription, jiraDataCenterDescription, assertEquivalentDescription };
