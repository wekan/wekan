'use strict';

/**
 * html-to-markdown
 * Copyright(c) 2015-2015 Harminder Virk
 * MIT Licensed
 */

// Each formatter scans forward once. Match only a single tag at a time:
// no search for a closing tag from every possible opening position. Keep
// the first opening tag, as the original non-greedy formatters did.
function pairs(doc, names, render) {
  const tags = /<(\/?)([a-z][a-z0-9]*)(?=[\s>])/gi;
  const output = [];
  let copied = 0;
  let opening;
  let match;
  while ((match = tags.exec(doc)) !== null) {
    // A quoted attribute can contain '>'. Never restart a failed scan
    // inside an attribute, even when its closing quote is missing.
    let quote;
    let end = tags.lastIndex;
    for (; end < doc.length; end++) {
      const ch = doc[end];
      if (quote) {
        if (ch === quote) quote = undefined;
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === '>' || ch === '<') {
        break;
      }
    }
    tags.lastIndex = end;
    if (doc[end] !== '>') continue;
    tags.lastIndex++;
    const name = match[2].toLowerCase();
    if (!names.includes(name)) continue;
    if (!match[1]) {
      if (!opening && doc[end - 1] !== '/') {
        opening = { name, start: match.index, end: tags.lastIndex };
      }
    } else if (opening && opening.name === name) {
      if (opening.end < match.index) {
        output.push(doc.slice(copied, opening.start),
          render(doc.slice(opening.end, match.index), name));
        copied = tags.lastIndex;
      }
      opening = undefined;
    }
  }
  if (!copied) return doc;
  output.push(doc.slice(copied));
  return output.join('');
}

function text(names, before = '', after = '\n') {
  return doc => pairs(doc, names, body => before + body.trim() + after);
}

function list(doc, name) {
  let index = 0;
  return pairs(doc, ['li'], item => {
    const prefix = name === 'ul' ? '* ' : ++index + '. ';
    return prefix + item.trim();
  }) + '\n';
}

module.exports = [
  doc => pairs(doc, ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'],
    (body, name) => '#'.repeat(Number(name[1])) + ' ' + body + '\n'),
  text(['p'], '', '\n\n\n'),
  text(['pre'], '`', '\n`'),
  doc => pairs(doc, ['ul'], list),
  doc => pairs(doc, ['ol'], list),
  text(['b', 'strong'], '**', '**'),
  text(['i', 'em'], '*', '*'),
  text(['blockquote'], '> '),
  text(['span'], '', '')
];
