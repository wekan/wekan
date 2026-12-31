'use strict';
// Regression coverage for MarkupBleed.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '../npm-packages/html-to-markdown');

require('../npm-packages/html-to-markdown/convert.test.cjs');

test('the editor uses the patched local package and all formatters scan forward', () => {
  const name = '@wekanteam/html-to-markdown';
  assert.equal(require('../package.json').dependencies[name], 'file:npm-packages/html-to-markdown');
  const source = path.join(root, 'src');
  for (const file of fs.readdirSync(source).filter(name => name.endsWith('.js'))) {
    const code = fs.readFileSync(path.join(source, file), 'utf8');
    assert.ok(!code.includes(String.raw`[\s\S]*?`), file);
    assert.doesNotMatch(code, /\.replace\(\s*match(?:es)?\[0\]/, file);
  }
});
