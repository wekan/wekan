'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const converter = require('./index');

test('converts headings, lists, blocks, attributes and inline tags', () => {
  const convert = converter.convert;
  assert.equal(convert('<div><H2>Title</H2><p title="a > b"> text </p></div>'),
    '## Title\ntext\n\n\n');
  assert.equal(convert('<ol><li>one</li><li>two</li></ol><ul><li>x</li></ul>'),
    '1. one2. two\n* x\n');
  assert.equal(convert('<pre> code </pre><blockquote>quote</blockquote>'),
    '`code\n`> quote\n');
  assert.equal(convert('<b>bold</b><em>i</em><span>plain</span>'),
    '**bold***i*plain');
  assert.equal(convert('<p><strong>x</strong></p>'), '**x**\n\n\n');
  assert.equal(convert('A <strong>bold</strong> <i>word</i> <span>here</span>.'),
    'A **bold** *word* here.');
  assert.equal(convert('<p>ok</p><p>unfinished'), 'ok\n\n\n<p>unfinished');
});

test('preserves literal replacement tokens and unsupported or mismatched tags', () => {
  const literal = "$& $' $` $$";
  assert.equal(converter.convert('<i>' + literal + '</i>'), '*' + literal + '*');
  for (const html of ['<h7>x</h7>', '<h2>x</h3>',
    '<p></p>', '<button>ok</button>', '<b>x</strong>', '<p title="unfinished>']) {
    assert.equal(converter.convert(html), html);
  }
});

test('all built-ins finish on long incomplete and repeated input', () => {
  // A separate process makes the deadline effective even for a synchronous stall.
  execFileSync(process.execPath, ['-e', `
    const { convert } = require('./index');
    const assert = require('node:assert/strict');
    for (const name of ['p','b','strong','i','em','span','h1','ul','ol','pre','blockquote']) {
      const html = ('<' + name + '>').repeat(3000);
      assert.equal(convert(html), html);
    }
    const invalid = '<h9999999999>x</h9999999999>';
    assert.equal(convert(invalid), invalid);
    const items = '<li>'.repeat(3000);
    assert.equal(convert('<ul>' + items + '</ul>'), items + '\\n');
    const partial = '<p title='.repeat(3000);
    assert.equal(convert(partial), partial);
    assert.equal(convert('<p>x</p>'.repeat(20000)), 'x\\n\\n\\n'.repeat(20000));
  `], { cwd: __dirname, timeout: 5000 });
});

test('registered formatters still receive the converted document', () => {
  converter.use(doc => doc + '!');
  assert.equal(converter.convert('<h1>x</h1>'), '# x\n!');
});
