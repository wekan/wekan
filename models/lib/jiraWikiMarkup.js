'use strict';

import { mapMarkdownDestinations, mapMarkdownOutsideCode } from './portableAttachments.js';

// Jira's wiki markup as WeKan's Markdown.
//
// Jira Cloud's REST API v3 gives a description or a comment as an Atlassian
// Document Format object (externalParsers.js adfPlainText). Jira Server and
// Data Center - and API v2 on Cloud too - give it as a STRING of Jira wiki
// markup, the "Text Formatting Notation" of Jira's own help. Kept as it was,
// that string means something else in Markdown: a numbered list item `# step`
// is a heading, `*bold*` is italic, and `{code}`, `[text|url]`, `h2.` and
// `||table||` show as typed. This writes the same text as Markdown, with what
// has no Markdown counterpart (such as panels) kept as its text.
//
// Inside {code} and {noformat} nothing is converted, and neither is
// {{monospace}}, which become a fenced block and inline code.
//
// Pure, no Meteor: tests/jiraServerImport.test.cjs.

// Kept text stands in as \u0000<index>\u0000 until the lines are converted.
export const JIRA_WIKI_LITERAL_BLOCK = /(?<!\\)(^[ \t]+)?\{(code|noformat)(?::([^}]*))?\}([\s\S]*?)\{\2\}/gm;
export const JIRA_WIKI_INLINE_LITERAL = /(?<!\\)\{\{([^\n]*?)\}\}/g;
const PLACEHOLDER = '\u0000';
const anchorName = /^[\p{L}\p{M}\p{N}_.-]+$/u;
const anchorLink = /\[#([\p{L}\p{M}\p{N}_.-]+)\]/gu;
const jiraWikiAttachmentCharacters = /[\p{L}\p{M}\p{N} ._()@+'-]{1,255}/u.source;
export const JIRA_WIKI_ATTACHMENT = new RegExp(`\\[\\^(${jiraWikiAttachmentCharacters})\\]`, 'gu');
const jiraWikiAttachmentFilename = new RegExp(`^${jiraWikiAttachmentCharacters}$`, 'u');

export function jiraWikiAttachmentName(name) {
  return typeof name === 'string' && name.trim() === name &&
    jiraWikiAttachmentFilename.test(name) && /[\p{L}\p{N}]/u.test(name);
}

// Jira may use a decomposed filename in its attachment inventory and a
// composed spelling in the wiki text. Keep the original name for display.
export function jiraWikiAttachmentNameKey(name) {
  if (!jiraWikiAttachmentName(name)) return undefined;
  const normalized = name.normalize('NFC');
  return jiraWikiAttachmentName(normalized) ? normalized : name;
}

const anchorMacro = /\{anchor:([\p{L}\p{M}\p{N}_.-]+)\}/gu;
const wikiColorMarker = /\{color(?::([^\n{}]*))?\}/gi;
// Match MarkdownIt's default nesting limit for the generated block markers.
export const JIRA_WIKI_COLOR_MAX_DEPTH = 20;

export function jiraWikiColor(value) {
  return typeof value === 'string' &&
    /^(?:#(?:[a-f0-9]{3}|[a-f0-9]{6})|aqua|black|blue|fuchsia|fuschia|gray|grey|green|lime|maroon|navy|olive|orange|purple|red|silver|teal|white|yellow)$/i.test(value);
}

function matchedWikiColors(text) {
  const openings = [];
  const pairs = [];
  for (const match of text.matchAll(wikiColorMarker)) {
    if (match[1] !== undefined) {
      openings.push(match);
      continue;
    }
    const opening = openings.pop();
    if (opening && jiraWikiColor(opening[1])) pairs.push([opening, match]);
  }
  return pairs;
}

function inlineWikiColors(text, keep) {
  const tags = new Map();
  for (const [opening, closing] of matchedWikiColors(text)) {
    tags.set(opening.index, keep(`<span style="color:${opening[1]}">`));
    tags.set(closing.index, keep('</span>'));
  }
  return text.replace(wikiColorMarker, (_marker, _color, offset) => tags.get(offset) || '');
}

const jiraWikiImageName = /^[\p{L}\p{M}\p{N} ._()@+'-]{1,250}\.(?:png|jpe?g|gif|bmp|webp|svg)$/iu;
export const jiraWikiImageAlt = /^[\p{L}\p{M}\p{N} ._()@+'-]+$/u;

function wikiImageDestination(name) {
  return encodeURIComponent(name).replace(/[()]/g, character => character === '(' ? '%28' : '%29');
}

export function jiraWikiImageFilename(destination) {
  if (typeof destination !== 'string') return undefined;
  try {
    const name = decodeURIComponent(destination);
    if (jiraWikiImageName.test(name) && jiraWikiAttachmentName(name) &&
        (destination === wikiImageDestination(name) || destination === name)) return name;
  } catch {
    // Invalid escape in the Markdown destination.
  }
  return undefined;
}

export const JIRA_WIKI_IMAGE_OPTIONS_PREFIX = 'jira-image-options:';
const jiraWikiImageOptionPatterns = {
  alt: jiraWikiImageAlt,
  title: jiraWikiImageAlt,
  border: /^\d{1,4}$/,
  width: /^[1-9]\d{0,3}$/,
  height: /^[1-9]\d{0,3}$/,
  align: /^(?:left|right|center|top|middle|bottom)$/,
  hspace: /^\d{1,4}$/,
  vspace: /^\d{1,4}$/,
};

export function jiraWikiImageOptions(options, src) {
  if (typeof options !== 'string' || !options.length || options.length > 512 || /[\r\n]/.test(options)) return undefined;
  const seen = new Set();
  let alt;
  for (const part of options.split(',')) {
    const attribute = part.trim();
    const [key, value, extra] = attribute.split('=');
    if (seen.has(key) || extra !== undefined) return undefined;
    if (key === 'thumbnail') {
      if (value !== undefined || !jiraWikiImageName.test(src)) return undefined;
    } else if (key === 'bordercolor') {
      if (!jiraWikiColor(value)) return undefined;
    } else if (!Object.hasOwn(jiraWikiImageOptionPatterns, key) ||
        value === undefined || !jiraWikiImageOptionPatterns[key].test(value)) return undefined;
    if (key === 'alt') alt = value;
    seen.add(key);
  }
  return { alt };
}

const issueAnchor = /^([A-Z][A-Z0-9_]*-\d+)#([\p{L}\p{M}\p{N}_.-]+)$/u;

export function jiraWikiBaseUrl(issue) {
  if (typeof issue?.self !== 'string') return undefined;
  try {
    const url = new URL(issue.self);
    const restPath = /\/rest\/api\/(?:\d+|latest)\/issue\/[^/]+\/?$/.exec(url.pathname);
    if (!restPath || !/^https?:$/.test(url.protocol) || url.username || url.password) return undefined;
    return url.origin + url.pathname.slice(0, restPath.index);
  } catch {
    return undefined;
  }
}

function issueAnchorLink(target, caption, baseUrl) {
  const match = baseUrl && issueAnchor.exec(target);
  if (!match) return undefined;
  const [, key, name] = match;
  const destination = baseUrl + '/browse/' + key + '#' + encodeURIComponent(name);
  const title = caption ? 'jira-issue-anchor' : 'jira-issue-anchor-unlabeled';
  return '[' + (caption ? inlineEffects(caption) : target) + '](<' + destination + '> "' + title + '")';
}

export function jiraWikiIssueAnchorTarget(href, title) {
  if (title !== 'jira-issue-anchor' && title !== 'jira-issue-anchor-unlabeled') return undefined;
  try {
    const url = new URL(href);
    if (!/^https?:$/.test(url.protocol) || url.username || url.password || url.search) return undefined;
    const target = url.pathname.split('/').slice(-2);
    const name = decodeJiraWikiAnchor(url.hash.slice(1));
    if (target[0] !== 'browse' || !name) return undefined;
    const notation = target[1] + '#' + name;
    if (issueAnchor.test(notation)) return notation;
  } catch {
    return undefined;
  }
}

function wikiBlockAdjacency(source, start, end) {
  // The first pass to see a boundary between protected blocks records it
  // while both sides still have their original spacing.
  const previousLineStart = start > 1 && source[start - 1] === '\n'
    ? source.lastIndexOf('\n', start - 2) + 1 : start;
  const previousLine = source.slice(previousLineStart, start - 1);
  const nextLineEnd = source[end] === '\n' ? source.indexOf('\n', end + 1) : end;
  const nextLine = source.slice(end + 1, nextLineEnd === -1 ? undefined : nextLineEnd);
  const startsProse = /^[ \t]*[^\s{\u0000]/;
  const joinBefore = startsProse.test(previousLine) || /\{(?:panel|color|code|noformat)\}$/.test(previousLine);
  const joinAfter = startsProse.test(nextLine) || /^\{(?:(?:panel|code|noformat)(?=[:}])|color:)/.test(nextLine);
  return (joinBefore ? ':join' : '') + (joinAfter ? ':join-after' : '');
}

function preserveColorSections(text, keep, restore, renderBlocks) {
  const boundaries = [];
  for (const [opening, closing] of matchedWikiColors(text)) {
    const bodyStart = opening.index + opening[0].length;
    if (text[bodyStart] === '\n' && text[closing.index - 1] === '\n') {
      boundaries.push(opening, closing);
    }
  }
  boundaries.sort((a, b) => a.index - b.index);
  // A completed inner section becomes one placeholder before its parent is rendered.
  const sections = [];
  let chunks = [];
  let offset = 0;
  for (const marker of boundaries) {
    chunks.push(text.slice(offset, marker.index));
    offset = marker.index + marker[0].length;
    if (marker[1] !== undefined) {
      if (sections.length >= JIRA_WIKI_COLOR_MAX_DEPTH) return text;
      sections.push({ chunks, opening: marker });
      chunks = [];
      continue;
    }
    const body = chunks.join('');
    const section = sections.pop();
    chunks = section.chunks;
    const color = section.opening[1];
    const content = /\{(?:panel|quote)(?=[:}])/.test(body) ? '' : restore(renderBlocks(body)).trim();
    if (content) {
      const adjacency = wikiBlockAdjacency(text, section.opening.index, offset);
      chunks.push(`\n${keep(`<!-- jira-color-block:${color}${adjacency} -->\n\n${content}\n\n<!-- /jira-color-block -->`)}\n`);
    } else {
      chunks.push(section.opening[0] + body + marker[0]);
    }
  }
  chunks.push(text.slice(offset));
  return chunks.join('');
}

export function decodeJiraWikiAnchor(value) {
  try {
    const name = decodeURIComponent(value);
    if (anchorName.test(name) && encodeURIComponent(name) === value) return name;
  } catch {
    // An invalid percent escape cannot name an anchor.
  }
  return undefined;
}

// Preserve omitted settings separately from an explicit false.
function codeDisplay(attrs) {
  const values = [attrs?.wrap, attrs?.hideLineNumbers];
  return values.some(value => typeof value === 'boolean')
    ? values.map(value => typeof value === 'boolean' ? String(value) : 'default').join(':') : '';
}

function fence(body, lang, { preserveBlankLines = false } = {}) {
  const text = preserveBlankLines ? body : body.replace(/^\n+|\n+$/g, '');
  const longest = (text.match(/`+/g) || []).reduce((length, run) => Math.max(length, run.length), 2);
  const ticks = '`'.repeat(longest + 1);
  const newline = preserveBlankLines && (!text || text.endsWith('\n')) ? '' : '\n';
  return `${ticks}${lang || ''}\n${text}${newline}${ticks}`;
}

function inlineCode(body) {
  const ticks = (body.match(/`+/g) || []).reduce((n, run) => Math.max(n, run.length), 0) + 1;
  const tick = '`'.repeat(ticks);
  // CommonMark removes one space from each edge of a nonblank span.
  const pad = /^`|`$/.test(body) || (/^ .* $/.test(body) && /[^ ]/.test(body)) ? ' ' : '';
  return `${tick}${pad}${body}${pad}${tick}`;
}

// Text effects inside one line. Jira's effect characters count only at a
// word's edge: `*bold*`, not the * of 2*3*4; and not a Markdown `**`.
function escapeMarkdownUrlEntities(url) {
  // Markdown decodes entities in link and image destinations.
  return url.replace(/&(?=(?:#[xX][0-9a-fA-F]+|#\d+|[A-Za-z][A-Za-z0-9]+);)/g, '&amp;');
}

function inline(line, keep, baseUrl) {
  let out = line;
  out = out.replace(jiraWikiLinkedImage, (all, src, options, url) => {
    const image = wikiImageMarkdown(src, options);
    const href = url.startsWith('/') && jiraWikiRelativeAttachment.test(url)
      ? resolveJiraRelativeUrl(url, baseUrl) : url;
    if (!image || !/^https?:\/\//i.test(href || '')) return all;
    const destination = escapeMarkdownUrlEntities(href).replace(/[()]/g, character => '\\' + character);
    return keep(`[${image}](${destination})`);
  });
  // [text|url], [url], [~username], [mailto:x], and an anchor [#name].
  out = out.replace(/\[([^\[\]|\n]*)\|([^\[\]\n]+)\]/g, (all, label, target) => {
    const crossIssue = issueAnchorLink(target.trim(), label.trim(), baseUrl);
    if (crossIssue) return keep(crossIssue);
    let url = target.split('|')[0].trim();
    if (jiraWikiRelativeAttachment.test(url)) url = resolveJiraRelativeUrl(url, baseUrl) || url;
    if (!/^(https?:|mailto:|ftp:|#)/i.test(url)) return all;
    const fragment = url.startsWith('#') && anchorName.test(url.slice(1));
    const escapedUrl = escapeMarkdownUrlEntities(url);
    const destination = fragment ? `#jira-anchor-${encodeURIComponent(url.slice(1))}` : /[()]/.test(url) ? `<${escapedUrl}>` : escapedUrl;
    const caption = label.trim();
    return keep(`[${caption ? inlineEffects(caption) : escapedUrl}](${destination})`);
  });
  out = out.replace(/\[([A-Z][A-Z0-9_]*-\d+#[\p{L}\p{M}\p{N}_.-]+)\]/gu, (all, target) => {
    const crossIssue = issueAnchorLink(target, '', baseUrl);
    return crossIssue ? keep(crossIssue) : all;
  });
  out = out.replace(JIRA_WIKI_ATTACHMENT, (reference, name) =>
    jiraWikiAttachmentName(name) ? keep(reference) : reference);
  out = out.replace(anchorLink, (_all, name) => keep(`[#${name}](#jira-anchor-${encodeURIComponent(name)})`));
  out = out.replace(/\[~([^\[\]\n]+)\]/g, (all, user) => `@${user.trim()}`);
  out = out.replace(/\[((?:https?|ftp):\/\/[^\[\]\s|]+|mailto:[^\[\]\s|]+)\]/gi, (all, url) => {
    const address = /^mailto:([^?]+)$/i.exec(url)?.[1];
    return keep('<' + (address || url) + '>');
  });
  // !image.png! and !image.png|thumbnail! - the issue's attachment of that
  // name, or an address.
  out = out.replace(jiraWikiImagePattern, (all, src, options) => {
    const image = wikiImageMarkdown(src, options);
    return image ? keep(image) : all;
  });
  out = inlineWikiColors(out, keep);
  out = out.replace(anchorMacro, (_all, name) => keep(`<span data-jira-anchor="${encodeURIComponent(name)}"></span>`));
  out = out.replace(/\{anchor:[^}]*\}/g, '');
  out = inlineEffects(out);
  // Keep the wiki spelling, including a standalone em dash that Markdown
  // would otherwise turn into a horizontal rule.
  out = out.replace(/(?<!\S)-{2,3}(?!\S)/g, dashes => {
    const em = dashes.length === 3;
    return keep(`<span data-jira-dash="${em ? 'em' : 'en'}">${em ? '—' : '–'}</span>`);
  });
  // An inline tag also represents breaks in table cells and at line edges.
  out = out.replace(/\s*\\\\\s*/g, '<br>');
  return out;
}

function inlineEffects(out) {
  // ?? citation ??
  out = out.replace(/(^|[^\w?])\?\?(?=\S)(.+?)(?<=\S)\?\?(?![\w?])/g, (all, pre, body) => `${pre}<cite>${body}</cite>`);
  // *strong*  ->  **strong**
  out = out.replace(/(^|[^\w*])\*([^*\s](?:[^*\n]*?[^\s*])?)\*(?![\w*])/g, (all, pre, body) => `${pre}**${body}**`);
  // -deleted-  ->  ~~deleted~~ (never the - of a list, a range or a word)
  out = out.replace(/(^|[\s(])-([^-\s](?:[^-\n]*?[^\s-])?)-(?=$|[\s).,;:!?])/g, (all, pre, body) => `${pre}~~${body}~~`);
  // +inserted+ becomes the safe Markdown inline underline tag.
  out = out.replace(/(^|[^\w+])\+([^+\s](?:[^+\n]*?[^\s+])?)\+(?![\w+])/g, (all, pre, body) => `${pre}<u>${body}</u>`);
  // ^superscript^ and ~subscript~ as HTML, as Markdown allows; Jira takes
  // them inside a word too (x^2^, H~2~O), but never across a space.
  out = out.replace(/(?<!\^)\^([^\s^]+)\^(?!\^)/g, (all, body) => `<sup>${body}</sup>`);
  out = out.replace(/(?<!~)~([^\s~]+)~(?!~)/g, (all, body) => `<sub>${body}</sub>`);
  return out;
}

function escapeTableCell(text) {
  return text.replace(/\\/g, '\\\\').replace(/\|/g, '\\|');
}

const jiraWikiImagePattern = /!([^!\s|][^!|\n]*?)(?:\|([^!\n]*))?!/g;

const jiraWikiRelativeAttachment = /^\/(?!\/)(?:[^/\s\\<>]+\/)*secure\/attachment\/[^\s\\<>]+$/i;
function resolveJiraRelativeUrl(url, baseUrl) {
  if (!baseUrl || !/^\/(?![\\/])/.test(url) || /[\\\s]/.test(url)) return undefined;
  try {
    const destination = new URL(url, baseUrl);
    if (/^https?:$/.test(destination.protocol) && !destination.username && !destination.password) {
      return destination.href;
    }
  } catch {
    // An invalid issue URL cannot establish an origin.
  }
  return undefined;
}

const jiraWikiLinkedImage = /\[!([^!\s|][^!|\n]*?)(?:\|([^!\n]*))?!\|((?:https?:\/\/|\/(?!\/))[^\s\[\]|<>\\]+)\]/gi;

function wikiImageMarkdown(src, options) {
  const name = src.trim();
  if (!jiraWikiImageSource(name)) return undefined;
  const attributes = jiraWikiImageOptions(options, name);
  const alt = attributes?.alt;
  const filename = (jiraWikiRelativeAttachment.test(name) ? name.split(/[?#]/, 1)[0] : name).split('/').pop();
  const label = escapeAdfSpanText(alt ?? filename);
  const escapedName = jiraWikiImageName.test(name)
    ? wikiImageDestination(name) : escapeMarkdownUrlEntities(name);
  const destination = /[()]/.test(escapedName) ? `<${escapedName}>` : escapedName;
  const title = attributes && (options !== `alt=${alt}` || alt === filename)
    ? ` "${JIRA_WIKI_IMAGE_OPTIONS_PREFIX}${encodeURIComponent(options)}"` : '';
  return `![${label}](${destination}${title})`;
}

function jiraWikiImageSource(source) {
  const path = jiraWikiRelativeAttachment.test(source) ? source.split(/[?#]/, 1)[0] : source;
  return /\.(png|jpe?g|gif|bmp|webp|svg)$/i.test(path) || /^https?:\/\//i.test(source);
}

function tableRow(line, renderInline, preserveTableLiterals) {
  const header = /^\s*\|\|/.test(line);
  const protectedCells = line.trim().replace(/^\|\|?/, '').replace(/\|\|?$/, '')
    .replace(jiraWikiLinkedImage, renderInline)
    .replace(/\[[^\[\]|\n]*\|(?:https?:|mailto:|ftp:|#|[A-Z][A-Z0-9_]*-\d+#)[^\[\]|\n]+\]/gi, renderInline)
    .replace(/\[[^\[\]|\n]*\|([^\[\]|\n]+)\]/g,
      (link, url) => jiraWikiRelativeAttachment.test(url.trim()) ? renderInline(link) : link)
    .replace(jiraWikiImagePattern, (image, name) => jiraWikiImageSource(name.trim()) ? renderInline(image) : image);
  const cells = protectedCells.split(/\|\|?/)
    .map(cell => preserveTableLiterals(escapeTableCell(renderInline(cell.trim()))));
  return { header, cells };
}

// Keep only documented plain-text options. They are encoded in fence
// metadata, never emitted as HTML or interpreted as styling by WeKan.
export function jiraCodeMacroLanguage(options, macro) {
  if (typeof options !== 'string' || options.length > 512 || !options.includes('=') || !options.isWellFormed()) return false;
  const seen = new Set();
  const parts = options.split('|');
  let language = macro === 'noformat' ? 'noformat' : 'text';
  if (macro === 'code' && /^[a-z0-9_+.#-]{1,32}$/i.test(parts[0]) && parts[0].toLowerCase() !== 'noformat') {
    language = parts.shift().toLowerCase();
  }
  for (const part of parts) {
    const match = /^(title|borderStyle|borderWidth|borderColor|bgColor|titleBGColor)=([^{}<>\x00-\x1f\x7f]+)$/.exec(part);
    if (!match || seen.has(match[1])) return false;
    const [, name, value] = match;
    if (name === 'borderStyle' && !/^(?:solid|dashed|dotted|double|none)$/.test(value)) return false;
    if (name === 'borderWidth' && !/^\d{1,2}(?:px)?$/.test(value)) return false;
    if (name.endsWith('Color') && !/^#(?:[a-f0-9]{3}|[a-f0-9]{6})$/i.test(value)) return false;
    seen.add(name);
  }
  return language;
}

export function jiraCompactLiteralLanguage(options, macro) {
  if (options === undefined) return macro === 'code' ? 'text' : 'noformat';
  return jiraCodeMacroLanguage(options, macro) ||
    (macro === 'code' && /^[a-z0-9_+.#-]{1,32}$/i.test(options) &&
      options.toLowerCase() !== 'noformat' ? options.toLowerCase() : false);
}

export function jiraWikiToMarkdown(value, { baseUrl } = {}) {
  if (typeof value !== 'string' || !value) return '';
  const kept = [];
  const keep = text => {
    kept.push(text);
    return `${PLACEHOLDER}${kept.length - 1}${PLACEHOLDER}`;
  };
  const protectedBlocks = new Set();
  const keepBlock = body => {
    const marker = keep(body);
    protectedBlocks.add(marker);
    return marker;
  };
  let text = value.replace(/\r\n?/g, '\n');
  // Blocks whose content is literal, first.
  text = text.replace(JIRA_WIKI_LITERAL_BLOCK, (all, indent, macro, options, body, offset, source) => {
    const adjacency = (indent ? ':indent=' + encodeURIComponent(indent) : '') +
      wikiBlockAdjacency(source, offset, offset + all.length);
    const literalFence = (content, info, settings) => fence(content,
      adjacency ? [info, 'jira-adjacency' + adjacency].filter(Boolean).join(' ') : info, settings);
    if (body && !body.includes('\n')) {
      const compactLanguage = jiraCompactLiteralLanguage(options, macro);
      if (compactLanguage) {
        const info = `${compactLanguage} jira-compact:${macro}:${encodeURIComponent(options || '')}`;
        return `\n${keepBlock(literalFence(body, info, { preserveBlankLines: true }))}\n`;
      }
    }
    const language = jiraCodeMacroLanguage(options, macro);
    if (language) {
      const info = language + ' jira-macro:' + encodeURIComponent(options);
      return `\n${keepBlock(literalFence(body.replace(/^\n/, ''), info, { preserveBlankLines: true }))}\n`;
    }
    if (macro === 'noformat') {
      const block = options === undefined
        ? literalFence(body.replace(/^\n/, ''), 'noformat', { preserveBlankLines: true })
        : literalFence(body, '');
      return `\n${keepBlock(block)}\n`;
    }
    const lang = (options || '').split('|').map(part => part.trim())
      .find(part => /^[A-Za-z0-9_+#.-]+$/.test(part) && !part.includes('='));
    return `\n${keepBlock(literalFence(body, lang ? lang.toLowerCase() : ''))}\n`;
  });
  const inlineLiterals = new Map();
  text = text.replace(JIRA_WIKI_INLINE_LITERAL, (all, body) => {
    const code = inlineCode(body);
    const marker = keep(code);
    if (body.includes('|')) inlineLiterals.set(marker, code);
    return marker;
  });
  text = text.replace(/(?<!\\)\\([\[\]{}*_!?+~^#-])/g, (_escaped, character) => {
    if (character === '[' || character === ']') return keep(`\\${character}`);
    if (character === '{' || character === '}') {
      return keep(`<span data-jira-escaped-brace="${character === '{' ? 'open' : 'close'}">${character}</span>`);
    }
    // An entity keeps Markdown from treating the displayed character as a delimiter.
    return keep(`<span data-jira-escaped-punctuation="${character}">&#${character.charCodeAt(0)};</span>`);
  });
  const restore = text => text.replace(/\u0000(\d+)\u0000/g, (all, i) => kept[Number(i)]);
  const renderBlocks = body => wikiBlocks(body, line => inline(line, keep, baseUrl), cell =>
    cell.replace(/\u0000\d+\u0000/g, marker => {
      const code = inlineLiterals.get(marker);
      // Markdown's table parser removes one backslash before a pipe, even in a code span.
      return code ? keep(code.replaceAll('|', '\\|')) : marker;
    }));
  text = preserveColorSections(text, keepBlock, restore, renderBlocks);
  const preservePanels = value => value.replace(/\{panel(?::([^}]*))?\}([\s\S]*?)\{panel\}/g, (all, options, body, offset, source) => {
    if (body.includes('{quote}')) return all;
    if (options !== undefined && !jiraCodeMacroLanguage(options, 'noformat')) return all;
    const oneLine = !body.includes('\n') && /^([ \t]*)(\S(?:.*?\S)?)([ \t]*)$/.exec(body);
    const multiline = !oneLine && /^\n([ \t]*)([\s\S]*?)\n([ \t]*)$/.exec(body);
    if (!oneLine && !multiline) return all;
    const content = restore(renderBlocks(oneLine ? oneLine[2] : multiline[2])).trim();
    if (!content) return all;
    const encodedOptions = encodeURIComponent(options || '');
    const marker = oneLine
      ? `jira-panel-inline:${encodedOptions}:${encodeURIComponent(oneLine[1])}:${encodeURIComponent(oneLine[3])}`
      : `jira-panel:${encodedOptions}`;
    const edges = multiline && (multiline[1] || multiline[3])
      ? ':edges=' + [multiline[1], multiline[3]].map(encodeURIComponent).join(':') : '';
    const adjacency = wikiBlockAdjacency(source, offset, offset + all.length);
    return `\n${keepBlock(`<!-- ${marker}${edges}${adjacency} -->\n\n${content}\n\n<!-- /jira-panel -->`)}\n`;
  });
  // Protect panels inside quotes first. Panels containing quotes can be
  // converted after the quote's body has been replaced by a placeholder.
  text = preservePanels(text);
  text = preserveColorSections(text, keepBlock, restore, renderBlocks);
  // Convert the quote's blocks before adding Markdown quote prefixes. Code
  // placeholders must be expanded inside the quote so each line is prefixed.
  // Markdown needs separated quote blocks even when Jira used one newline.
  // Protected block macros add a synthetic newline on each side.
  let previousQuoteEnd = -1;
  text = text.replace(/\{quote\}([\s\S]*?)\{quote\}/g, (all, body, offset, source) => {
    const previousLineStart = source.lastIndexOf('\n', offset - 2) + 1;
    const previousLine = offset >= 2 && source[offset - 1] === '\n'
      ? source.slice(previousLineStart, offset - 1).trim() : '';
    const previousBlockStart = source.lastIndexOf('\n', previousLineStart - 2) + 1;
    const joinsPreviousBlock = previousLineStart > 0 && !previousLine &&
      protectedBlocks.has(source.slice(previousBlockStart, previousLineStart - 1));
    let beforeSpace = offset;
    while (source[beforeSpace - 1] === ' ' || source[beforeSpace - 1] === '\t') beforeSpace -= 1;
    const beforeBlockLine = source.slice(source.lastIndexOf('\n', beforeSpace - 2) + 1, beforeSpace - 1);
    const touchesBefore = previousQuoteEnd === beforeSpace ||
      (source[beforeSpace - 1] === '\n' && protectedBlocks.has(beforeBlockLine));
    const joinBefore = previousQuoteEnd === offset - 1 && source[previousQuoteEnd] === '\n' ||
      Boolean(previousLine && !previousLine.startsWith('{') && !previousLine.includes('\u0000')) ||
      joinsPreviousBlock;
    previousQuoteEnd = offset + all.length;
    const nextLineEnd = source.indexOf('\n', previousQuoteEnd + 1);
    const nextLine = source[previousQuoteEnd] === '\n'
      ? source.slice(previousQuoteEnd + 1, nextLineEnd < 0 ? undefined : nextLineEnd).trim() : '';
    const nextBlockEnd = nextLineEnd >= 0 ? source.indexOf('\n', nextLineEnd + 1) : -1;
    const joinsNextBlock = source[previousQuoteEnd] === '\n' && !nextLine && nextBlockEnd >= 0 &&
      protectedBlocks.has(source.slice(nextLineEnd + 1, nextBlockEnd));
    const joinAfter = Boolean(nextLine && !nextLine.startsWith('{') && !nextLine.includes('\u0000')) ||
      joinsNextBlock;
    let afterSpace = previousQuoteEnd;
    while (source[afterSpace] === ' ' || source[afterSpace] === '\t') afterSpace += 1;
    const afterBlockEnd = source.indexOf('\n', afterSpace + 1);
    const touchesAfter = source.startsWith('{quote}', afterSpace) ||
      (source[afterSpace] === '\n' && afterBlockEnd >= 0 &&
        protectedBlocks.has(source.slice(afterSpace + 1, afterBlockEnd)));
    const sameLineBefore = encodeURIComponent(source.slice(beforeSpace, offset));
    const sameLineAfter = encodeURIComponent(source.slice(previousQuoteEnd, afterSpace));
    const adjacency = (touchesBefore ? ':touch' + sameLineBefore : joinBefore ? ':join' : '') +
      (touchesAfter ? ':touch-after' + sameLineAfter : joinAfter ? ':join-after' : '');
    const compact = /^([ \t]*)(\S(?:.*?\S)?)([ \t]*)$/.exec(body);
    const quote = restore(renderBlocks(compact ? compact[2] : body)).replace(/^\n+|\n+$/g, '')
      .split('\n').map(line => line ? `> ${line}` : '>').join('\n');
    if (compact && !quote.includes('\n')) {
      const before = encodeURIComponent(compact[1]);
      const after = encodeURIComponent(compact[3]);
      return `\n${keep(`> <!-- jira-quote:inline:${before}:${after}${adjacency} -->\n>\n${quote}`)}\n`;
    }
    if ((/^\n[^\n]+\n$/.test(body) && !quote.includes('\n')) ||
        ((touchesBefore || touchesAfter || joinBefore || joinAfter) && body.startsWith('\n') && body.endsWith('\n'))) {
      return `\n${keep(`> <!-- jira-quote:block${adjacency} -->\n>\n${quote}`)}\n`;
    }
    if (body.trim() && body.includes('\n') && !(body.startsWith('\n') && body.endsWith('\n'))) {
      const start = body.startsWith('\n') ? 'newline' : 'adjacent';
      const end = body.endsWith('\n') ? 'newline' : 'adjacent';
      return `\n${keep(`> <!-- jira-quote:multiline:${start}:${end}${adjacency} -->\n>\n${quote}`)}\n`;
    }
    return `\n${keep(quote)}\n`;
  });
  // A color section can wrap a quote, a panel, or both. Preserve it after
  // its nested macros have their own placeholders.
  text = preserveColorSections(text, keep, restore, renderBlocks);
  text = preservePanels(text);
  text = preserveColorSections(text, keep, restore, renderBlocks);
  return restore(renderBlocks(text)).replace(/\n{3,}/g, '\n\n').replace(/^\n+|\n+$/g, '');
}

function wikiBlocks(text, renderInline, preserveTableLiterals) {
  text = text.replace(/\{panel(?::[^}]*)?\}/g, '\n');

  const out = [];
  let table = null;
  const flushTable = nextLine => {
    if (!table) return;
    const width = Math.max(...table.map(row => row.cells.length));
    const pad = cells => [...cells, ...Array(width - cells.length).fill('')];
    const headerless = !table[0].header;
    const rows = headerless ? [{ header: true, cells: Array(width).fill('') }, ...table] : table;
    const before = Boolean(out.at(-1)?.trim());
    const after = Boolean(nextLine?.trim());
    if (before) out.push('');
    const extraHeaders = table.slice(1).some(row => row.header)
      ? ':headers=' + table.map(row => Number(row.header)).join('') : '';
    const rowWidths = table.some(row => row.cells.length !== width)
      ? ':widths=' + table.map(row => row.cells.length).join(',') : '';
    if (headerless || before || after || extraHeaders || rowWidths) {
      const flags = (headerless ? ':body' : '') + extraHeaders + rowWidths;
      out.push(`<!-- jira-wiki-table:${Number(before)}:${Number(after)}${flags} -->`, '');
    }
    out.push(`| ${pad(rows[0].cells).join(' | ')} |`);
    out.push(`|${Array(width).fill(' --- ').join('|')}|`);
    rows.slice(1).forEach(row => out.push(`| ${pad(row.cells).join(' | ')} |`));
    if (after) out.push('');
    table = null;
  };
  const lines = text.split('\n');
  for (const [index, line] of lines.entries()) {
    if (/^\s*\|/.test(line) && /\|\s*$/.test(line)) {
      if (!table) table = [];
      table.push(tableRow(line, renderInline, preserveTableLiterals));
      continue;
    }
    flushTable(line);
    let match;
    if ((match = /^\s*h([1-6])\.([ \t]*)(\S.*)$/.exec(line))) {
      const [, level, spacing, heading] = match;
      // Markdown treats spaces and tabs as blank, but renders a non-breaking space.
      const before = /[^ \t]/.test(lines[index - 1] ?? '');
      const after = /[^ \t]/.test(lines[index + 1] ?? '');
      if (spacing !== ' ' || before || after) {
        out.push(`<!-- jira-wiki-heading:${encodeURIComponent(spacing)}:${Number(before)}:${Number(after)} -->`);
      }
      out.push(`${'#'.repeat(Number(level))} ${renderInline(heading)}`);
    } else if ((match = /^\s*bq\.\s+(.*)$/.exec(line))) {
      const before = Boolean(lines[index - 1]?.trim());
      const after = Boolean(lines[index + 1]?.trim());
      // Markdown otherwise treats the next prose line as part of the quote.
      if (before && out[out.length - 1] !== '') out.push('');
      if (before || after) out.push(`> <div data-jira-quote-paragraph="${Number(before)}:${Number(after)}"></div>`, '>');
      out.push(`> ${renderInline(match[1])}`);
      if (after) out.push('');
    } else if ((match = /^([ \t]*)([*#-]+)([ \t]+)(.*)$/.exec(line)) && !/^-{2,}$/.test(match[2])
      && (match[2].length === 1 || /^[*#]+$/.test(match[2]))) {
      // * bullet, # numbered, ** and #* nested: each level by the last mark.
      const [, leading, marks, spacing, item] = match;
      const indent = '   '.repeat(marks.length - 1);
      // A Markdown plus bullet retains Jira's alternate dash marker.
      const bullet = { '#': '1.', '*': '-', '-': '+' }[marks.at(-1)];
      const trailing = /[ \t]*$/.exec(item)[0];
      const sourceSpacing = leading || spacing !== ' ' || trailing
        ? '<span data-jira-wiki-list-spacing="' + [leading, spacing, trailing].map(encodeURIComponent).join(':') + '"></span>' : '';
      out.push(`${indent}${bullet} ${sourceSpacing}${renderInline(item.slice(0, item.length - trailing.length))}`);
    } else if (/^\s*-{4,}\s*$/.test(line)) {
      const before = Boolean(lines[index - 1]?.trim());
      const after = Boolean(lines[index + 1]?.trim());
      if (before || after) {
        out.push(`<!-- jira-wiki-rule:${Number(before)}:${Number(after)} -->`);
      }
      out.push('---');
    } else if ((match = /^([ \t]*)!([^!\n|]+)(?:\|([^!\n]*))?!([ \t]*)$/.exec(line)) &&
        (match[1] || match[4]) && wikiImageMarkdown(match[2], match[3])) {
      const [, leading, , , trailing] = match;
      const spacing = [leading, trailing].map(encodeURIComponent).join(':');
      out.push('<span data-jira-wiki-image-spacing="' + spacing + '"></span>' + renderInline(line.trim()));
    } else if ((match = /^([ \t]*)(\S(?:.*?\S)?)([ \t]*)$/.exec(line)) && (match[1] || match[3])) {
      const [, leading, prose, trailing] = match;
      const spacing = value => value ? '<span data-jira-wiki-prose-spacing="' + encodeURIComponent(value) + '"></span>' : '';
      out.push(spacing(leading) + renderInline(prose) + spacing(trailing));
    } else {
      out.push(renderInline(line));
    }
  }
  flushTable();
  return out.join('\n');
}

const jiraLinkMetadataKeys = ['collection', 'id', 'occurrenceKey'];

export function jiraAdfLinkMetadata(attrs) {
  const entries = jiraLinkMetadataKeys.filter(key => Object.hasOwn(attrs, key)).map(key => [key, attrs[key]]);
  if (entries.some(([, value]) => typeof value !== 'string' || /[\x00-\x1f\x7f]/.test(value))) return undefined;
  return Object.fromEntries(entries);
}

function adfLink(marks) {
  const attrs = marks?.find(mark => mark?.type === 'link')?.attrs || {};
  const { href, title } = attrs;
  if (typeof href !== 'string' || !/^(?:https?:\/\/|mailto:)/i.test(href) ||
      /[\s<>\\\x00-\x1f\x7f]/.test(href)) return null;
  return { href, metadata: jiraAdfLinkMetadata(attrs), title: typeof title === 'string' && !/[\x00-\x1f\x7f]/.test(title) ? title : undefined };
}

function markdownLink(body, { href, title, metadata }) {
  const titleEntities = { '&': '&amp;', '"': '&quot;', '<': '&lt;', '>': '&gt;', '\\': '&#92;' };
  const suffix = title === undefined ? '' : ` "${title.replace(/[&"<>\\]/g, character => titleEntities[character])}"`;
  const marker = metadata && Object.keys(metadata).length
    ? `<!-- jira-link-metadata:${encodeURIComponent(JSON.stringify(metadata)).replace(/-/g, '%2D')} -->` : '';
  return `[${marker}${body}](<${escapeMarkdownUrlEntities(href)}>${suffix})`;
}

function adfMarkedText(text, marks, wrapLink = true, htmlEmphasis = false) {
  const types = new Set(marks.map(mark => mark?.type));
  const script = marks.find(mark => mark?.type === 'subsup')?.attrs?.type;
  const hexColor = type => {
    const value = marks.find(mark => mark?.type === type)?.attrs?.color;
    return /^#[a-f0-9]{6}$/i.test(value) ? value.toLowerCase() : null;
  };
  const color = hexColor('textColor');
  const background = hexColor('backgroundColor');
  const scriptTag = ['sub', 'sup'].includes(script) ? script : null;
  const body = types.has('code') ? text : text.trim();
  if (!body) return text;
  const safeLink = adfLink(marks);
  let result = types.has('code') ? inlineCode(body) : body.replace(/[\\`*_[\]~<>#&!]/g, '\\$&')
    .replace(/^([ \t]*)([-+=])(?=[ \t]|[-=]*[ \t]*$)/gm, '$1\\$2')
    .replace(/^([ \t]*\d{1,9})([.)])(?=[ \t]|$)/gm, '$1\\$2');
  if (types.has('em')) result = htmlEmphasis ? `<em>${result}</em>` : `*${result}*`;
  if (types.has('strong')) result = htmlEmphasis ? `<strong>${result}</strong>` : `**${result}**`;
  if (types.has('strike')) result = htmlEmphasis ? `<s>${result}</s>` : `~~${result}~~`;
  if (types.has('underline')) result = `<u>${result}</u>`;
  if (scriptTag) result = `<${scriptTag}>${result}</${scriptTag}>`;
  if (color && !safeLink && !types.has('code')) result = `<span style="color:${color}">${result}</span>`;
  if (background && !types.has('code')) result = `<span style="background-color:${background}">${result}</span>`;
  if (safeLink && wrapLink) result = markdownLink(result, safeLink);
  const start = text.indexOf(body);
  return text.slice(0, start) + result + text.slice(start + body.length);
}

function isEmptyAdfParagraph(node) {
  return node?.type === 'paragraph' && !node.content?.length &&
    !validJiraAdfLocalId(node.attrs?.localId) && !jiraAdfTextLayout(node);
}

function adfListToMarkdown(node, readText, alternateMarker = false) {
  const start = node.attrs?.order;
  const ordered = node.type === 'orderedList';
  const order = Number.isSafeInteger(start) && start >= 0 ? start : 1;
  const delimiters = ordered ? ['.', ')'] : ['-', '+'];
  const delimiter = delimiters[Number(alternateMarker)];
  return node.content.map((item, index) => {
    // Only the first marker sets the start number. Reuse it if advancing
    // would exceed Markdown's nine-digit list marker limit.
    const markerNumber = order + index > 999_999_999 ? order : order + index;
    const marker = ordered ? `${markerNumber}${delimiter} ` : `${delimiter} `;
    const children = Array.isArray(item?.content) ? item.content : [];
    // A blank line after a bare Markdown marker would move the next block out
    // of the list item. ADF can start the item with an empty paragraph.
    const firstContent = children.findIndex(child => !isEmptyAdfParagraph(child));
    const startsWithNestedList = ['bulletList', 'orderedList'].includes(children[firstContent]?.type);
    const start = firstContent < 0 ? children.length : firstContent;
    const visibleChildren = children.slice(startsWithNestedList ? Math.max(0, start - 1) : start);
    const listId = index === 0 && validJiraAdfLocalId(node.attrs?.localId) ? node.attrs.localId : undefined;
    const itemId = validJiraAdfLocalId(item?.attrs?.localId) ? item.attrs.localId : undefined;
    let previousNestedType;
    let alternateNestedMarker = false;
    const body = visibleChildren.map((child, childIndex) => {
      const nested = child?.type === 'bulletList' || child?.type === 'orderedList';
      if (nested && Array.isArray(child.content)) {
        const previous = visibleChildren[childIndex - 1];
        const needsBlankLine = child.type === 'orderedList' && child.attrs?.order !== undefined &&
          child.attrs.order !== 1 && (previous?.[mediaMarker] || (previous?.type === 'paragraph' &&
          (!isEmptyAdfParagraph(previous) || (childIndex === 1 && (listId || itemId)))));
        const separator = needsBlankLine ? '\n\n' : childIndex ? '\n' : '';
        // Markdown joins adjacent lists with the same marker.
        alternateNestedMarker = previousNestedType === child.type && !alternateNestedMarker;
        previousNestedType = child.type;
        return separator + adfListToMarkdown(child, readText, alternateNestedMarker);
      }
      if (!isEmptyAdfParagraph(child)) previousNestedType = undefined;
      const text = readText(adfWithMarkdown(child, readText));
      return (childIndex ? '\n\n' : '') + (child?.type === 'codeBlock' ? text.replace(/^\n+|\n+$/g, '') : text);
    }).join('');
    const [first = '', ...rest] = body.split('\n');
    const indent = ' '.repeat(marker.length);
    const nestedFirst = (startsWithNestedList && firstContent === 0) || undefined;
    if (listId || itemId || nestedFirst) {
      const codeFirst = visibleChildren[0]?.type === 'codeBlock' || undefined;
      const metadata = encodeURIComponent(JSON.stringify({ listId, itemId, codeFirst, nestedFirst, task: item[taskMarker] }));
      const ids = `<span data-jira-list-ids="${metadata}"></span>`;
      return codeFirst || nestedFirst ? [marker + ids, '', ...[first, ...rest].map(line => line ? indent + line : '')].join('\n')
        : [marker + ids + first, ...rest.map(line => line ? indent + line : '')].join('\n');
    }
    return [marker + first, ...rest.map(line => line ? indent + line : '')].join('\n');
  }).join('\n');
}

function adfUrlCardMarkdown(type, attrs) {
  const prefix = type === 'blockCard' ? 'jira-block-card' : 'jira-inline-card';
  const title = prefix + (attrs.localId ? ':' + encodeURIComponent(attrs.localId) : '');
  return markdownLink(escapeAdfSpanText(attrs.url), { href: attrs.url, title });
}

export function jiraAdfTextLayout(node) {
  const blockMarks = node?.marks;
  if (!['paragraph', 'heading'].includes(node?.type) ||
      !Array.isArray(blockMarks) || blockMarks.length !== 1) return undefined;
  const [mark] = blockMarks;
  if (!mark?.attrs || Object.keys(mark).length !== 2 || Object.keys(mark.attrs).length !== 1) return undefined;
  if (node.type === 'paragraph' && mark.type === 'fontSize' && mark.attrs.fontSize === 'small') return mark;
  if (mark.type === 'alignment' && ['center', 'end'].includes(mark.attrs.align)) return mark;
  if (mark.type === 'indentation' && Number.isInteger(mark.attrs.level) &&
      mark.attrs.level >= 1 && mark.attrs.level <= 6) return mark;
}

function jiraAdfTextLayoutAttribute(node) {
  const mark = jiraAdfTextLayout(node);
  if (!mark) return '';
  if (mark.type === 'fontSize') return ' data-jira-text-size="small"';
  return mark.type === 'alignment' ? ` data-jira-text-align="${mark.attrs.align}"`
    : ` data-jira-text-indent="${mark.attrs.level}"`;
}

function adfTableCellMarkdown(cell, readText) {
  function blockMarkup(block) {
    if (block?.[mediaMarker]) return `<span data-jira-cell-block="p">${block[mediaMarker]}</span>`;
    if (block.type === 'blockCard') {
      return `<span data-jira-cell-block="card">${adfUrlCardMarkdown(block.type, block.attrs)}</span>`;
    }
    if (isList(block)) {
      const tag = block.type === 'orderedList' ? 'ol' : 'ul';
      const order = block.attrs?.order;
      const start = tag === 'ol' && Number.isSafeInteger(order) && order >= 0 ? ' start="' + order + '"' : '';
      const listId = validJiraAdfLocalId(block.attrs?.localId) ? ` data-jira-list-id="${encodeURIComponent(block.attrs.localId)}"` : '';
      const items = block.content.map(item => {
        const itemId = validJiraAdfLocalId(item.attrs?.localId) ? ` data-jira-list-item-id="${encodeURIComponent(item.attrs.localId)}"` : '';
        const task = item[taskMarker] ? ` data-jira-task="${item[taskMarker]}"` : '';
        return '<li' + itemId + task + '>' + item.content.map(blockMarkup).join('') + '</li>';
      });
      return '<' + tag + start + listId + '>' + items.join('') + '</' + tag + '>';
    }
    if (block.type === 'blockquote') return jiraAdfQuoteOpenTag(block.attrs) + block.content.map(blockMarkup).join('') + '</blockquote>';
    if (block.type === 'rule') return jiraAdfRuleTag(block.attrs);
    if (block.type === 'panel') {
      return jiraAdfPanelOpenTag(block.attrs) + block.content.map(blockMarkup).join('') + '</div>';
    }
    if (block.type === 'nestedExpand') {
      const title = jiraAdfExpandTitle(block.attrs);
      const summary = title === undefined ? '' : `<summary>${escapeAdfSpanText(title)}</summary>`;
      return `${jiraAdfExpandOpenTag('nested', block.attrs)}${summary}${block.content.map(blockMarkup).join('')}</details>`;
    }
    if (block.type === 'codeBlock') {
      const language = block.attrs?.language;
      const kind = typeof language === 'string' && /^[a-z0-9_+.#-]{1,32}$/i.test(language) ? 'code-' + language : 'code';
      const body = (Array.isArray(block.content) ? block.content : []).map(node =>
        node?.type === 'text' && typeof node.text === 'string' ? node.text : node?.type === 'hardBreak' ? '\n' : '').join('')
        .replace(/[&<>\\\x60*_[\]~!=+():@$"'-]/g, character =>
          ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[character] || '\\' + character)
        .replace(/\n/g, '<br>');
      const localId = validJiraAdfLocalId(block.attrs?.localId) ? '~' + encodeURIComponent(block.attrs.localId) : '';
      const uniqueId = validJiraAdfLocalId(block.attrs?.uniqueId)
        ? ` data-jira-code-unique-id="${encodeURIComponent(block.attrs.uniqueId)}"` : '';
      const display = codeDisplay(block.attrs);
      const settings = display ? ` data-jira-code-display="${display}"` : '';
      return `<span data-jira-cell-block="${kind}${localId}"${uniqueId}${settings}>${body}</span>`;
    }
    const kind = block.type === 'heading' ? `h${block.attrs.level}` : 'p';
    const body = readText({ type: 'doc', content: adfMarkdownContent(block.content || [], readText) });
    const localId = validJiraAdfLocalId(block.attrs?.localId) ? '~' + encodeURIComponent(block.attrs.localId) : '';
    return `<span data-jira-cell-block="${kind}${localId}"${jiraAdfTextLayoutAttribute(block)}>${body}</span>`;
  }
  const isList = block => ['bulletList', 'orderedList'].includes(block?.type);
  const isCellBlock = block => ['paragraph', 'codeBlock'].includes(block?.type) ||
    (block?.type === 'heading' && /^[1-6]$/.test(block.attrs?.level)) ||
    (isList(block) && Array.isArray(block.content) && block.content.every(item =>
      item?.type === 'listItem' && Array.isArray(item.content) && item.content.every(child => child?.[mediaMarker] || isCellBlock(child))));
  const isBlockCard = block => block?.type === 'blockCard' && jiraAdfUrlCardAttributes(block.attrs);
  const isPanel = block => block?.type === 'panel' && jiraAdfPanelTypes.includes(block.attrs?.panelType) &&
    Array.isArray(block.content) && block.content.length > 0 &&
    block.content.every(child => child?.[mediaMarker] ||
      (jiraAdfPanelBlocks.includes(child?.type) && (child.type === 'rule' || isBlockCard(child) || isCellBlock(child))));
  const isQuote = block => block?.type === 'blockquote' && Array.isArray(block.content) &&
    block.content.length > 0 && block.content.every(child => child?.[mediaMarker] || (jiraAdfQuoteBlocks.includes(child?.type) && isCellBlock(child)));
  const isSupportedBlock = block => Boolean(block?.[mediaMarker]) || isCellBlock(block) || isPanel(block) || isQuote(block) ||
    block?.type === 'rule' || isBlockCard(block) ||
    (block?.type === 'nestedExpand' &&
      Array.isArray(block.content) && block.content.every(child => child?.[mediaMarker] || child?.type === 'rule' || isCellBlock(child) || isPanel(child) || isQuote(child)));
  if (Array.isArray(cell.content) && cell.content.length &&
      (cell.content.length > 1 || cell.content[0]?.type !== 'paragraph' ||
        validJiraAdfLocalId(cell.content[0].attrs?.localId) || jiraAdfTextLayout(cell.content[0])) &&
      cell.content.every(isSupportedBlock)) {
    return cell.content.map(blockMarkup).join('');
  }
  const content = Array.isArray(cell.content) ? cell.content : [];
  if (content.some(block => block?.type === 'codeBlock')) {
    return content.map(block => block?.type === 'codeBlock' ? blockMarkup(block)
      : readText(adfWithMarkdown(block, readText))).join('\n');
  }
  return readText(adfWithMarkdown(cell, readText));
}

export function jiraAdfTableAttributes(attributes) {
  if (attributes === undefined) return {};
  if (!attributes || typeof attributes !== 'object' || Array.isArray(attributes)) return undefined;
  const validators = {
    isNumberColumnEnabled: value => typeof value === 'boolean',
    layout: value => ['default', 'wide', 'full-width', 'center', 'align-start'].includes(value),
    width: value => Number.isSafeInteger(value) && value > 0,
    displayMode: value => ['default', 'fixed'].includes(value),
  };
  if (Object.entries(attributes).some(([key, value]) => !Object.hasOwn(validators, key) || !validators[key](value))) {
    return undefined;
  }
  return Object.fromEntries(Object.keys(validators).filter(key => Object.hasOwn(attributes, key))
    .map(key => [key, attributes[key]]));
}

export function jiraAdfCellAttributes(attributes) {
  if (attributes === undefined) return {};
  if (!attributes || typeof attributes !== 'object' || Array.isArray(attributes)) return undefined;
  const span = value => Number.isSafeInteger(value) && value >= 1 && value <= 1000;
  const validators = {
    colspan: span,
    rowspan: span,
    colwidth: value => Array.isArray(value) && value.length === (attributes.colspan ?? 1) &&
      value.every(width => Number.isSafeInteger(width) && width >= 0) && value.some(width => width > 0),
    background: value => typeof value === 'string' && value.length <= 96 &&
      /^(?:#[0-9a-f]{3,8}|[a-z]+|(?:rgba?|hsla?)\([0-9.,% /\t+-]+\))$/i.test(value),
    localId: validJiraAdfLocalId,
  };
  if (Object.entries(attributes).some(([key, value]) => !Object.hasOwn(validators, key) || !validators[key](value))) {
    return undefined;
  }
  return Object.fromEntries(Object.keys(validators).filter(key => Object.hasOwn(attributes, key))
    .map(key => [key, attributes[key]]));
}

export function jiraAdfCellMarker(attributes, legacy = false) {
  const valid = jiraAdfCellAttributes(attributes);
  if (!valid || !Object.keys(valid).length) return '';
  const encoded = encodeURIComponent(JSON.stringify(valid));
  return legacy ? '<!-- jira-adf-cell:' + encoded + ' -->' : '<span data-jira-adf-cell="' + encoded + '"></span>';
}

export function jiraAdfTableHasHeader(table) {
  const cells = table.content?.[0]?.content;
  return Array.isArray(cells) && cells.every(cell => cell?.type === 'tableHeader');
}

export function jiraAdfTableMarker(attributes, headerless = false, legacy = false) {
  const valid = jiraAdfTableAttributes(attributes);
  if (!valid || (!headerless && !Object.keys(valid).length)) return '';
  const name = headerless ? 'jira-adf-table-body' : 'jira-adf-table';
  const encoded = encodeURIComponent(JSON.stringify(attributes === undefined ? null : valid));
  return legacy ? '<!-- ' + name + ':' + encoded + ' -->' : '<div data-' + name + '="' + encoded + '"></div>';
}

// ADF omits cells covered by a span. Markdown uses an empty cell in each
// covered position so the remaining cells still align with their columns.
export function jiraAdfTableGrid(rows, padded = false) {
  if (!rows.length || rows.some(row => !Array.isArray(row?.content) || !row.content.length ||
      row.content.some(cell => !cell))) return undefined;
  const merged = rows.some(row => row.content.some(cell =>
    (cell.attrs?.rowspan ?? 1) !== 1 || (cell.attrs?.colspan ?? 1) !== 1));
  if (!merged) {
    const width = rows[0].content.length;
    return rows.every(row => row.content.length === width) ? rows.map(row => row.content) : undefined;
  }

  const widthLimit = Math.floor(100000 / rows.length);
  const grid = rows.map(() => []);
  for (const [rowIndex, row] of rows.entries()) {
    let column = 0;
    for (const cell of row.content) {
      if (padded && grid[rowIndex][column] === null) {
        if (cell.attrs || cell.content?.some(block => block.content?.length)) return undefined;
        column++;
        continue;
      }
      while (grid[rowIndex][column] !== undefined) column++;
      const rowspan = cell.attrs?.rowspan ?? 1;
      const colspan = cell.attrs?.colspan ?? 1;
      if (!Number.isSafeInteger(rowspan) || rowspan < 1 || rowIndex + rowspan > rows.length ||
          !Number.isSafeInteger(colspan) || colspan < 1 || column + colspan > widthLimit ||
          (padded && column + colspan > row.content.length)) return undefined;
      for (let y = rowIndex; y < rowIndex + rowspan; y++) {
        for (let x = column; x < column + colspan; x++) {
          if (grid[y][x] !== undefined) return undefined;
          grid[y][x] = y === rowIndex && x === column ? cell : null;
        }
      }
      column += padded ? 1 : colspan;
    }
  }
  const width = grid[0].length;
  return grid.every((row, index) => row.length === width &&
    (!padded || rows[index].content.length === width) && Array.from(row).every(cell => cell !== undefined))
    ? grid : undefined;
}

function adfTableToMarkdown(node, readText) {
  const grid = jiraAdfTableGrid(node.content);
  if (!grid) return null;
  const width = grid[0].length;
  // ADF text rendering already escapes literal backslashes. At the table
  // boundary only pipes need one extra escape, including pipes after a slash.
  const rendered = grid.map((row, index) => {
    const localId = node.content[index].attrs?.localId;
    const firstCell = row.findIndex(Boolean);
    return row.map((cell, column) => {
      if (!cell) return '';
      const rowMarker = column === firstCell && validJiraAdfLocalId(localId)
        ? `<span data-jira-row-id="${encodeURIComponent(localId)}"></span>` : '';
      return rowMarker + jiraAdfCellMarker(cell.attrs) + adfTableCellMarkdown(cell, readText).replaceAll('|', '\\|')
        .replace(/ {2}\n/g, '<br>').replace(/[ \t]*\n+/g, ' ');
    });
  });
  if (!jiraAdfTableHasHeader(node)) rendered.unshift(Array(width).fill(''));
  rendered.splice(1, 0, Array(width).fill('---'));
  return rendered.map(row => `| ${row.join(' | ')} |`).join('\n');
}

function adfMarkSignature(marks) {
  return JSON.stringify(Array.isArray(marks) ? marks.map(mark => JSON.stringify(mark)).sort() : marks || []);
}

function hasAdfEmphasis(node) {
  return node?.type === 'text' && typeof node.text === 'string' && Array.isArray(node.marks) &&
    node.marks.some(mark => mark?.type === 'em' || mark?.type === 'strong' || mark?.type === 'strike');
}

function adfMarkdownContent(nodes, readText) {
  const content = [];
  let previousLink;
  let linkedText = '';
  const flush = () => {
    if (!previousLink) return;
    const label = linkedText.trim();
    const offset = linkedText.indexOf(label);
    const text = label ? linkedText.slice(0, offset) + markdownLink(label, previousLink) +
      linkedText.slice(offset + label.length) : linkedText;
    content.push({ type: 'text', text });
    previousLink = undefined;
    linkedText = '';
  };
  let previousListType;
  let alternateListMarker = false;
  for (let index = 0; index < nodes.length; index++) {
    const preceding = nodes[index - 1];
    let node = nodes[index];
    // Adjacent ADF runs with identical marks form a single Markdown span.
    if (node?.type === 'text' && typeof node.text === 'string') {
      const marks = adfMarkSignature(node.marks);
      let text = node.text;
      while (nodes[index + 1]?.type === 'text' && typeof nodes[index + 1].text === 'string' &&
          adfMarkSignature(nodes[index + 1].marks) === marks) {
        text += nodes[++index].text;
      }
      node = { ...node, text };
    }
    const following = nodes[index + 1];
    // Consecutive runs can otherwise produce ambiguous runs of asterisks or tildes.
    const htmlEmphasis = hasAdfEmphasis(node) && (
      (hasAdfEmphasis(preceding) && /\S$/.test(preceding.text) && /^\S/.test(node.text)) ||
      (hasAdfEmphasis(following) && /\S$/.test(node.text) && /^\S/.test(following.text)));
    const listType = ['bulletList', 'orderedList'].includes(node?.type) ? node.type : undefined;
    if (!isEmptyAdfParagraph(node)) {
      alternateListMarker = Boolean(listType && listType === previousListType && !alternateListMarker);
      previousListType = listType;
    }
    const link = node?.type === 'text' && typeof node.text === 'string' &&
      Array.isArray(node.marks) && adfLink(node.marks);
    if (!link || link.href !== previousLink?.href || link.title !== previousLink?.title ||
        JSON.stringify(link.metadata) !== JSON.stringify(previousLink?.metadata)) flush();
    if (link) {
      previousLink = link;
      linkedText += adfMarkedText(node.text, node.marks, false, htmlEmphasis);
    } else if (htmlEmphasis) {
      content.push({ ...node, text: adfMarkedText(node.text, node.marks, true, true) });
    } else if (node?.type === 'hardBreak' && node.attrs?.text === '\n') {
      content.push({ type: 'text', text: '<br data-jira-hard-break-text="true">' });
    } else if (node?.type === 'hardBreak' &&
        (index === 0 || index === nodes.length - 1 ||
          nodes[index - 1]?.type === 'hardBreak' || nodes[index + 1]?.type === 'hardBreak')) {
      // Markdown's whitespace syntax needs text on both sides of the break.
      content.push({ type: 'text', text: '<br>' });
    } else content.push(adfWithMarkdown(node, readText, alternateListMarker));
  }
  flush();
  return content;
}

// Jira Cloud stores inline dates as string epoch milliseconds.
export function jiraAdfDateIso(timestamp) {
  if (typeof timestamp !== 'string' || !/^(?:0|-?[1-9]\d{0,14})$/.test(timestamp)) return null;
  const date = new Date(Number(timestamp));
  const iso = date.toISOString();
  return iso.length === 24 ? iso : null;
}

export function jiraAdfStatusAttributes(attrs) {
  if (!attrs || typeof attrs.text !== 'string' || !attrs.text.trim() || /[\x00-\x1f\x7f]/.test(attrs.text) ||
      typeof attrs.color !== 'string' || !/^(?:neutral|purple|blue|red|yellow|green|#[a-fA-F0-9]{6})$/.test(attrs.color) ||
      Object.keys(attrs).some(key => !['text', 'color', 'localId', 'style'].includes(key)) ||
      (Object.hasOwn(attrs, 'localId') && !validJiraAdfLocalId(attrs.localId)) ||
      (Object.hasOwn(attrs, 'style') && typeof attrs.style !== 'string')) return null;
  const { text, color, localId, style } = attrs;
  return { text, color, ...(localId !== undefined ? { localId } : {}), ...(style !== undefined ? { style } : {}) };
}

export function jiraAdfMentionAttributes(attrs) {
  if (!attrs || typeof attrs.id !== 'string' || !attrs.id.trim() ||
      Object.keys(attrs).some(key => !['id', 'text', 'accessLevel', 'userType', 'localId'].includes(key)) ||
      (Object.hasOwn(attrs, 'text') && (typeof attrs.text !== 'string' || /[\x00-\x1f\x7f]/.test(attrs.text))) ||
      (Object.hasOwn(attrs, 'accessLevel') && !['', 'NONE', 'DEFAULT', 'SITE', 'APPLICATION', 'CONTAINER'].includes(attrs.accessLevel)) ||
      (Object.hasOwn(attrs, 'localId') && !validJiraAdfLocalId(attrs.localId)) ||
      (Object.hasOwn(attrs, 'userType') && !['DEFAULT', 'SPECIAL', 'APP'].includes(attrs.userType))) return null;
  return { ...attrs };
}

export function jiraAdfMentionFallback(id) {
  return ['all', 'here'].includes(id) ? '@' + id : '@unknown';
}

export function jiraAdfEmojiAttributes(attrs) {
  if (!attrs || typeof attrs.shortName !== 'string' || !attrs.shortName.trim() ||
      Object.keys(attrs).some(key => !['id', 'text', 'shortName', 'localId'].includes(key)) ||
      (Object.hasOwn(attrs, 'localId') && !validJiraAdfLocalId(attrs.localId)) ||
      Object.values(attrs).some(value => typeof value !== 'string' || /[\x00-\x1f\x7f]/.test(value))) return null;
  return { ...attrs };
}

function escapeAdfSpanText(text) {
  const html = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '@': '&#64;' };
  return text.replace(/[&<>@\\`*_[\]~|]/g, character => html[character] || '\\' + character);
}

export function validJiraAdfLocalId(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= 128 &&
    value.isWellFormed() && !/[\x00-\x1f\x7f]/.test(value);
}

export function jiraAdfUrlCardAttributes(attrs) {
  const url = attrs?.url;
  if (typeof url !== 'string' || !/^https?:\/\//i.test(url) ||
      /[\s<>\\\x00-\x1f\x7f]/.test(url) ||
      Object.keys(attrs).some(key => key !== 'url' && (key !== 'localId' || !validJiraAdfLocalId(attrs.localId)))) return null;
  try {
    if (!new URL(url).hostname) return null;
  } catch {
    return null;
  }
  return { ...attrs };
}

function jiraAdfRuleTag(attrs) {
  return validJiraAdfLocalId(attrs?.localId) ? `<hr data-jira-rule-id="${encodeURIComponent(attrs.localId)}">` : '<hr>';
}

function jiraAdfExpandOpenTag(kind, attrs) {
  const localId = validJiraAdfLocalId(attrs?.localId) ? ` data-jira-expand-id="${encodeURIComponent(attrs.localId)}"` : '';
  return `<details data-jira-expand="${kind}"${localId}>`;
}

export function jiraAdfExpandTitle(attrs) {
  return typeof attrs?.title === 'string' && !/[\x00-\x1f\x7f]/.test(attrs.title) ? attrs.title : undefined;
}

export function jiraAdfMediaBlock(node) {
  if (!['mediaSingle', 'mediaGroup'].includes(node?.type) || !Array.isArray(node.content) ||
      !node.content.length) return false;
  const single = node.type === 'mediaSingle';
  if (single && node.content.length > 1) {
    const caption = node.content[1];
    if (node.content.length !== 2 || caption?.type !== 'caption' || !Array.isArray(caption.content) ||
        caption.content.some(child => child?.content !== undefined ||
          !(child?.type === 'hardBreak' || (child?.type === 'text' && typeof child.text === 'string')))) return false;
  }
  const media = single ? node.content.slice(0, 1) : node.content;
  return media.every(child => {
    if (child?.type !== 'media') return false;
    const attrs = child.attrs;
    if (attrs?.type !== 'external') return typeof attrs?.id === 'string';
    return !child.content &&
      Boolean(jiraAdfUrlCardAttributes({ url: attrs.url })) &&
      Object.keys(attrs).every(key => {
        if (key === 'type' || key === 'url') return true;
        if (key === 'localId') return validJiraAdfLocalId(attrs.localId);
        if (key === 'alt') return typeof attrs.alt === 'string' && !/[\x00-\x1f\x7f]/.test(attrs.alt);
        return ['width', 'height'].includes(key) && Number.isFinite(attrs[key]) && attrs[key] > 0;
      });
  });
}

export function jiraAdfEmbeddedLink(node) {
  const attrs = node?.attrs;
  return node?.type === 'embedCard' && attrs && !node.marks && !node.content &&
    Boolean(jiraAdfUrlCardAttributes({ url: attrs.url })) &&
    ['wide', 'full-width', 'center', 'wrap-right', 'wrap-left', 'align-end', 'align-start'].includes(attrs.layout) &&
    Object.keys(attrs).every(key => {
      if (key === 'url' || key === 'layout') return true;
      if (key === 'localId') return validJiraAdfLocalId(attrs.localId);
      if (key === 'width') return Number.isFinite(attrs.width) && attrs.width >= 0 && attrs.width <= 100;
      return ['originalHeight', 'originalWidth'].includes(key) && Number.isFinite(attrs[key]) && attrs[key] > 0;
    });
}

export function jiraAdfInlineMedia(node) {
  return node?.type === 'mediaInline' && typeof node.attrs?.id === 'string' && Boolean(node.attrs.id.trim()) &&
    typeof node.attrs.collection === 'string' && (node.marks === undefined || Array.isArray(node.marks)) &&
    Object.keys(node).every(key => ['type', 'attrs', 'marks'].includes(key));
}

export function mapJiraAdfInlineMedia(node, visit) {
  if (jiraAdfInlineMedia(node)) return visit(node);
  if (!Array.isArray(node?.content)) return node;
  return { ...node, content: node.content.map(child => mapJiraAdfInlineMedia(child, visit)) };
}

export const jiraAdfPanelTypes = Object.freeze(['info', 'note', 'tip', 'warning', 'success', 'error', 'custom']);
const jiraAdfPanelOverrideKeys = ['panelColor', 'panelIcon', 'panelIconId', 'panelIconText'];

export function jiraAdfPanelOverrides(attrs) {
  const values = {};
  for (const key of jiraAdfPanelOverrideKeys) {
    if (!Object.hasOwn(attrs, key)) continue;
    const value = attrs[key];
    if (typeof value !== 'string' || value.length > 512 || !value.isWellFormed() || /[\x00-\x1f\x7f]/.test(value)) return null;
    values[key] = value;
  }
  return values;
}

export const jiraAdfQuoteBlocks = Object.freeze(['paragraph', 'bulletList', 'orderedList', 'codeBlock']);
export const jiraAdfPanelBlocks = Object.freeze(['paragraph', 'heading', 'bulletList', 'orderedList', 'codeBlock', 'rule', 'blockCard']);

function jiraAdfQuoteOpenTag(attrs) {
  return validJiraAdfLocalId(attrs?.localId)
    ? `<blockquote data-jira-quote-id="${encodeURIComponent(attrs.localId)}">` : '<blockquote>';
}

function jiraAdfPanelOpenTag(attrs) {
  const localId = validJiraAdfLocalId(attrs.localId) ? ` data-jira-panel-id="${encodeURIComponent(attrs.localId)}"` : '';
  const overrides = jiraAdfPanelOverrides(attrs);
  const metadata = overrides && Object.keys(overrides).length
    ? ` data-jira-panel-overrides="${encodeURIComponent(JSON.stringify(overrides))}"` : '';
  return `<div data-jira-panel="${attrs.panelType}"${localId}${metadata}>`;
}

function embeddedLinkMarkdown(node, scope, index) {
  const { url } = node.attrs;
  return markdownLink(escapeAdfSpanText(url), { href: url, title: `jira-embedded-link:${scope}:${index}` });
}

const mediaMarker = Symbol();
const taskMarker = Symbol();

// Convert Markdown-capable nodes before the plain reader joins the document.
function adfWithMarkdown(node, readText, alternateListMarker = false) {
  if (!node || typeof node !== 'object') return node;
  if (node[mediaMarker]) return { type: 'text', text: node[mediaMarker] };
  if (node.type === 'mention' || node.type === 'emoji') {
    const isMention = node.type === 'mention';
    const attrs = isMention ? jiraAdfMentionAttributes(node.attrs) : jiraAdfEmojiAttributes(node.attrs);
    if (attrs) {
      const { text, ...metadata } = attrs;
      const fallback = isMention ? jiraAdfMentionFallback(attrs.id) : attrs.shortName;
      const encoded = encodeURIComponent(JSON.stringify({ ...metadata, ...(text === '' ? { emptyText: true } : {}),
        ...(text === fallback ? { explicitText: true } : {}) }));
      const label = escapeAdfSpanText(text || fallback);
      return { type: 'text', text: `<span data-jira-${node.type}="${encoded}">${label}</span>` };
    }
  }
  if (node.type === 'status') {
    const attrs = jiraAdfStatusAttributes(node.attrs);
    if (attrs) {
      const { text, color, ...metadata } = attrs;
      const encoded = encodeURIComponent(JSON.stringify(metadata));
      const label = escapeAdfSpanText(text);
      return { type: 'text', text: `<span data-jira-status="${color}/${encoded}">${label}</span>` };
    }
  }
  if (node.type === 'date') {
    const iso = jiraAdfDateIso(node.attrs?.timestamp);
    if (iso) {
      const localId = validJiraAdfLocalId(node.attrs.localId)
        ? ` data-jira-date-id="${encodeURIComponent(node.attrs.localId)}"` : '';
      return { type: 'text', text: `<time datetime="${iso}"${localId}>${iso.slice(0, 10)}</time>` };
    }
  }
  if (node.type === 'blockCard' || node.type === 'inlineCard') {
    const attrs = jiraAdfUrlCardAttributes(node.attrs);
    if (attrs) {
      const link = adfUrlCardMarkdown(node.type, attrs);
      return { type: 'text', text: node.type === 'blockCard' ? '\n\n' + link + '\n\n' : link };
    }
  }
  if (node.type === 'hardBreak') return { type: 'text', text: '  \n' };
  if (node.type === 'rule') {
    const rule = validJiraAdfLocalId(node.attrs?.localId) ? jiraAdfRuleTag(node.attrs) : '---';
    return { type: 'text', text: '\n\n' + rule + '\n\n' };
  }
  if (node.type === 'codeBlock') {
    const language = node.attrs?.language;
    const safeLanguage = typeof language === 'string' && /^[a-z0-9_+.#-]{1,32}$/i.test(language) ? language : '';
    const code = (Array.isArray(node.content) ? node.content : []).map(child =>
      child?.type === 'text' && typeof child.text === 'string' ? child.text : child?.type === 'hardBreak' ? '\n' : '').join('');
    const localId = node.attrs?.localId;
    const noFinalNewline = code && !code.endsWith('\n');
    const uniqueId = node.attrs?.uniqueId;
    const ids = validJiraAdfLocalId(uniqueId)
      ? 'jira-code-unique-id:' + encodeURIComponent(uniqueId) +
        (validJiraAdfLocalId(localId) ? ':local:' + encodeURIComponent(localId) : '')
      : validJiraAdfLocalId(localId) ? 'jira-code-id:' + encodeURIComponent(localId) : '';
    const metadata = ids ? ids + (noFinalNewline ? ':no-eol' : '') : noFinalNewline ? 'jira-code-no-eol' : '';
    const display = codeDisplay(node.attrs);
    const info = [safeLanguage, metadata, display && 'jira-code-display:' + display].filter(Boolean).join(' ');
    return { type: 'text', text: '\n' + fence(code, info, { preserveBlankLines: true }) + '\n\n' };
  }
  if (node.type === 'text' && typeof node.text === 'string') {
    return { ...node, text: adfMarkedText(node.text, Array.isArray(node.marks) ? node.marks : []) };
  }
  const textBlockId = ['heading', 'paragraph'].includes(node.type) && validJiraAdfLocalId(node.attrs?.localId)
    ? encodeURIComponent(node.attrs.localId) : undefined;
  const textLayout = jiraAdfTextLayoutAttribute(node);
  if (!Array.isArray(node.content) && !textBlockId && !textLayout) return node;
  if (node.type === 'table') {
    const table = adfTableToMarkdown(node, readText);
    if (table !== null) {
      const marker = jiraAdfTableMarker(node.attrs, !jiraAdfTableHasHeader(node));
      return { type: 'text', text: '\n' + (marker ? marker + '\n\n' : '') + table + '\n\n' };
    }
  }
  if (node.type === 'bulletList' || node.type === 'orderedList') {
    const list = adfListToMarkdown(node, readText, alternateListMarker);
    return { type: 'text', text: `\n${list}\n\n` };
  }
  let mediaIndex = 0;
  const children = ['doc', 'expand'].includes(node.type) ? node.content.map(child => {
    const embed = jiraAdfEmbeddedLink(child);
    if (!embed && !jiraAdfMediaBlock(child)) return child;
    mediaIndex += 1;
    const marker = embed ? embeddedLinkMarkdown(child, node.type === 'doc' ? 'root' : 'expand', mediaIndex) : '\x60[Jira media ' + mediaIndex + ']\x60';
    return { [mediaMarker]: node.type === 'doc' ? `\n${marker}\n\n` : marker };
  }) : node.content || [];
  const content = adfMarkdownContent(children, readText);
  if (textBlockId || textLayout) {
    const id = textBlockId ? ` data-jira-text-block-id="${textBlockId}"` : '';
    content.unshift({ type: 'text', text: `<span${id}${textLayout}></span>` });
  }
  if (node.type === 'panel' && jiraAdfPanelTypes.includes(node.attrs?.panelType)) {
    const body = content.map(child => readText(child).replace(/^\n+|\n+$/g, '')).join('\n\n');
    return { type: 'text', text: `\n${jiraAdfPanelOpenTag(node.attrs)}\n\n${body}\n\n</div>\n\n` };
  }
  if (node.type === 'expand') {
    const title = jiraAdfExpandTitle(node.attrs);
    const html = { '&': '&amp;', '<': '&lt;', '>': '&gt;' };
    const summary = title === undefined ? '' : `<summary>${title.replace(/[&<>]/g, character => html[character])}</summary>`;
    const body = content.map(child => readText(child).replace(/^\n+|\n+$/g, '')).join('\n\n');
    return { type: 'text', text: `\n${jiraAdfExpandOpenTag('true', node.attrs)}${summary}\n\n${body}\n\n</details>\n\n` };
  }
  if (node.type === 'blockquote') {
    const body = content.map(child => readText(child).replace(/^\n+/, '')).join('\n\n');
    if (validJiraAdfLocalId(node.attrs?.localId) || node.content.some(child => child?.[mediaMarker]?.startsWith('\x60[Jira quote media '))) {
      return { type: 'text', text: `\n${jiraAdfQuoteOpenTag(node.attrs)}\n\n${body.trimEnd()}\n\n</blockquote>\n\n` };
    }
    const quote = body.split('\n').map(line => line ? '> ' + line : '>').join('\n');
    return { type: 'text', text: `\n${quote}\n\n` };
  }
  if (node.type === 'doc') {
    return { ...node, content: content.flatMap(child => child?.type === 'paragraph'
      ? [child, { type: 'text', text: '\n' }] : [child]) };
  }
  const level = node.attrs?.level;
  if (node.type === 'heading' && Number.isInteger(level) && level >= 1 && level <= 6) {
    const text = readText({ ...node, content }).replace(/ {2}\n/g, '<br>').replace(/[ \t]*\r?\n/g, ' ').trim();
    return { type: 'text', text: `\n${'#'.repeat(level)} ${text}\n\n` };
  }
  return { ...node, content };
}

// Use the existing Markdown list markers to carry Jira's list and item IDs.
// Leave unfamiliar task shapes intact so write-back refuses a lossy edit.
export function jiraTaskListBullets(block) {
  if (block?.type !== 'taskList' || !validJiraAdfLocalId(block.attrs?.localId) ||
      Object.keys(block.attrs).length !== 1 || Object.keys(block).length !== 3 ||
      !Array.isArray(block.content) || !block.content.length) return block;
  const ids = new Set([block.attrs.localId]);
  const content = [];
  for (const item of block.content) {
    // ADF stores a sublist after its parent task. Markdown nests it inside.
    if (item?.type === 'taskList') {
      if (!content.length) return block;
      const nested = jiraTaskListBullets(item);
      if (nested === item) return block;
      content.at(-1).content.push(nested);
      continue;
    }
    const id = item?.attrs?.localId;
    if (!['taskItem', 'blockTaskItem'].includes(item?.type) || !validJiraAdfLocalId(id) || ids.has(id) ||
        !['TODO', 'DONE'].includes(item.attrs.state) || Object.keys(item.attrs).length !== 2 ||
        Object.keys(item).some(key => !['type', 'attrs', 'content'].includes(key)) ||
        (item.content !== undefined && !Array.isArray(item.content))) return block;
    ids.add(id);
    const paragraphs = item.type === 'blockTaskItem' ? item.content : [{ type: 'paragraph', content: item.content }];
    if (!paragraphs?.length || paragraphs.some(p => p?.type !== 'paragraph' ||
        (p.content !== undefined && !Array.isArray(p.content)) ||
        (p.marks?.length && jiraAdfTextLayout(p)?.type !== 'fontSize'))) return block;
    const [first, ...rest] = paragraphs;
    const text = (item.attrs.state === 'DONE' ? '☑' : '☐') + (first.content?.length ? ' ' : '');
    const count = item.type === 'blockTaskItem' ? paragraphs.length : 0;
    content.push({ type: 'listItem', attrs: { localId: id }, [taskMarker]: item.attrs.state + '-' + count, content: [
      { ...first, content: [{ type: 'text', text }, ...(first.content || [])] }, ...rest,
    ] });
  }
  return { type: 'bulletList', attrs: block.attrs, content };
}

// Traverse only ADF containers that can hold tasks or lead to them.
// Keep the enclosing path so a Markdown edit cannot reparent a task list.
export function mapJiraTaskLists(node, visit = jiraTaskListBullets, path = '') {
  if (!Array.isArray(node?.content)) return node;
  const acceptsTasks = ['doc', 'panel', 'expand', 'nestedExpand', 'listItem', 'tableCell', 'tableHeader'].includes(node.type);
  if (!acceptsTasks && !['table', 'tableRow', 'bulletList', 'orderedList'].includes(node.type)) return node;
  let changed = false;
  let index = 0;
  const content = node.content.map(block => {
    // Editing surrounding prose must not change a container's identity.
    if (['paragraph', 'heading'].includes(block?.type)) return block;
    const position = index++;
    const replacement = acceptsTasks && ['taskList', 'bulletList'].includes(block?.type)
      ? visit(block, path) : block;
    const mapped = replacement === block
      ? mapJiraTaskLists(block, visit, path + '/' + block?.type + ':' + position) : replacement;
    if (mapped !== block) changed = true;
    return mapped;
  });
  return changed ? { ...node, content } : node;
}

// A Jira description or comment body, whichever form it came in: ADF from
// Cloud's API v3, wiki markup from Server, Data Center and API v2. WeKan's own
// Jira export writes Markdown and says so (`wekanTextFormat: 'markdown'`, see
// models/lib/externalExportFormatters.js): its text is kept as it is, or a
// round trip would read `# Heading` as a numbered list.
export function jiraTextToMarkdown(value, adfPlainText, { markdown = false, baseUrl } = {}) {
  if (typeof value === 'string') return markdown ? value : jiraWikiToMarkdown(value, { baseUrl });
  value = mapJiraTaskLists(value);
  let inlineMediaIndex = 0;
  const withReferences = mapJiraAdfInlineMedia(value, () => ({
    [mediaMarker]: '\x60[Jira inline media ' + (++inlineMediaIndex) + ']\x60',
  }));
  const mediaNumbers = { quote: 0, panel: 0, table: 0, disclosure: 0, list: 0, 'table quote': 0, 'table panel': 0, 'table list': 0 };
  const containerMediaReferences = (node, inCell = false) => {
    if (!['doc', 'expand', 'nestedExpand', 'blockquote', 'panel', 'bulletList', 'orderedList', 'listItem', 'table', 'tableRow', 'tableCell', 'tableHeader'].includes(node?.type) ||
        !Array.isArray(node.content)) return node;
    const isCell = ['tableCell', 'tableHeader'].includes(node.type);
    const container = node.type === 'blockquote' ? (inCell ? 'table quote' : 'quote')
      : node.type === 'panel' ? (inCell ? 'table panel' : 'panel')
      : node.type === 'nestedExpand' ? 'disclosure' : node.type === 'listItem' ? (inCell ? 'table list' : 'list')
      : isCell ? 'table' : undefined;
    return { ...node, content: node.content.map(child => {
      const embed = isCell && jiraAdfEmbeddedLink(child);
      const media = container && (node.type !== 'listItem' || child?.type === 'mediaSingle') && jiraAdfMediaBlock(child);
      if (!embed && !media) return containerMediaReferences(child, inCell || isCell);
      const index = ++mediaNumbers[container];
      return { [mediaMarker]: embed ? embeddedLinkMarkdown(child, 'table', index)
        : '\x60[Jira ' + container + ' media ' + index + ']\x60' };
    }) };
  };
  return adfPlainText(adfWithMarkdown(containerMediaReferences(withReferences), adfPlainText)).replace(/^\n+/, '');
}

// Whether a Jira document is WeKan's own export, whose text is Markdown.
export function jiraTextIsMarkdown(data) {
  return !!data && !Array.isArray(data) && data.wekanTextFormat === 'markdown';
}

function importedJiraFilenameLookup(files) {
  const names = new Map();
  for (const [name, url] of Object.entries(files)) {
    const key = jiraWikiAttachmentNameKey(name);
    if (key) names.set(key, names.has(key) ? null : url);
  }
  return name => names.get(jiraWikiAttachmentNameKey(name));
}

// `!name.png!` of the markup names the issue's attachment of that name: once
// the import has stored those files, the image shows the stored file.
// `files` is { name: url }; an image of no imported file is left as it is.
export function linkImportedImages(markdown, files) {
  if (typeof markdown !== 'string' || !markdown || !files) return markdown;
  return rewriteImportedImages(markdown, files, importedJiraFilenameLookup(files));
}

function rewriteImportedImages(markdown, files, findFilename) {
  return mapMarkdownDestinations(markdown, destination => {
    const filename = jiraWikiImageFilename(destination) ?? destination;
    const url = jiraWikiAttachmentName(filename) ? findFilename(filename)
      : Object.hasOwn(files, filename) ? files[filename] : null;
    return typeof url === 'string' && url ? url : undefined;
  }, /(!\[[^\]\n]*\]\(<?)([^\s)>]+)/g);
}


// Link Jira file references only when the importer stored an unambiguous file.
const importedJiraFileReference = new RegExp(
  `(?<![!\\\\])${JIRA_WIKI_ATTACHMENT.source}(?![\\[(])`, 'gu',
);

export function linkImportedJiraAttachments(markdown, files, { baseUrl } = {}) {
  if (!files) return markdown;
  const lookup = destination => {
    let url = destination.replace(/\\([()])/g, '$1')
      .replace(/&amp;(?=(?:#[xX][0-9a-fA-F]+|#\d+|[A-Za-z][A-Za-z0-9]+);)/g, '&');
    if (url.startsWith('/')) url = resolveJiraRelativeUrl(url, baseUrl);
    return url && Object.hasOwn(files, url) ? files[url] : undefined;
  };
  const angleWrappedLinks = mapMarkdownDestinations(markdown, lookup, /(\]\(<)((?:https?:\/\/|\/(?!\/))[^<>\s]+)(?=>)/gi);
  const inlineLinks = mapMarkdownDestinations(angleWrappedLinks, lookup, /(\]\()((?:https?:\/\/|\/(?!\/))(?:\\[()]|[^\\\s<>()])+)(?=[)\s])/gi);
  const findFilename = importedJiraFilenameLookup(files);
  const images = rewriteImportedImages(inlineLinks, files, findFilename);
  return mapMarkdownOutsideCode(images, text => text
    .replace(/(?<![!\\])\[([^\[\]\n|]+)\|(\/(?![\\/])[^\[\]\n|]+)\]/g, (reference, caption, destination) => {
      const url = lookup(destination.trim());
      return url ? `[${caption}](${url})` : reference;
    })
    .replace(/(?<![\\(])<(https?:\/\/[^<>\s]+)>/gi, (reference, destination) => {
      const url = Object.hasOwn(files, destination) && files[destination];
      return url ? `[${escapeAdfSpanText(destination)}](${url})` : reference;
    })
    .replace(importedJiraFileReference, (reference, name) => {
      const url = findFilename(name);
      return url ? `[${escapeAdfSpanText(name)}](${url})` : reference;
    }));
}
