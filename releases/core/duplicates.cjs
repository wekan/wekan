'use strict';

// Run from the repository root. Identical bodies are review candidates.
// Parameters, closure bindings and Meteor execution contexts can differ.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const { parse } = require('@babel/parser');

const patterns = ['client', 'server', 'models', 'imports'].flatMap(dir => [dir + '/*.js', dir + '/*.cjs']);
const files = execFileSync('git', ['ls-files', '-z', ...patterns], { encoding: 'utf8' })
  .split('\0').filter(file => file && !/(^|\/)(tests?|vendor|third_party|generated)\/|\.min\.js$|\.test\./.test(file));
const groups = new Map();

function bodyTokens(source, tokens, body) {
  let left = 0, right = tokens.length;
  while (left < right) {
    const mid = Math.floor((left + right) / 2);
    if (tokens[mid].start < body.start) left = mid + 1;
    else right = mid;
  }
  const parts = [];
  for (let i = left; i < tokens.length && tokens[i].end <= body.end; i++) {
    const token = tokens[i];
    if (!String(token.type).startsWith('Comment')) parts.push(source.slice(token.start, token.end));
  }
  return parts;
}

for (const file of files) {
  const source = fs.readFileSync(file, 'utf8');
  const { program, tokens } = parse(source, {
    sourceFilename: file, sourceType: 'unambiguous',
    plugins: ['decorators-legacy', 'jsx', 'importAttributes'], tokens: true,
  });
  function visit(node) {
    if (!node?.type) return;
    if (/Function|Method$/.test(node.type) && node.body?.type === 'BlockStatement'
        && node.loc.end.line - node.loc.start.line >= 4) {
      const parts = bodyTokens(source, tokens, node.body);
      if (parts.length >= 40) {
        const key = JSON.stringify(parts);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push({ file, line: node.loc.start.line });
      }
    }
    for (const child of Object.values(node)) {
      if (Array.isArray(child)) child.forEach(visit);
      else if (child?.type) visit(child);
    }
  }
  visit(program);
}

const duplicates = [...groups.values()].filter(group => new Set(group.map(row => row.file)).size > 1);
const affected = new Set(duplicates.flat().map(row => row.file));
console.log(JSON.stringify({ scanned: files.length, groups: duplicates.length, affected: affected.size, duplicates }, null, 2));
