'use strict';

const assert = require('node:assert/strict');
const {test} = require('node:test');
const {translationTokens} = require('../releases/translations/placeholder-tokens.mjs');
const english = require('../imports/i18n/data/en.i18n.json');

test('website navigation uses existing labels and adds English sources for new ones', () => {
  assert.equal(english.home, 'Home');
  assert.equal(english.boards, 'Boards');
  assert.equal(english['wekan-fi-docs'], 'Docs');
  assert.equal(english['wekan-fi-install'], 'Install');
  assert.equal(english['wekan-fi-features-by-menu'], 'Features by menu');
  assert.equal(english['wekan-fi-on-this-page'], 'On this page');
  const seen = new Set(Object.entries(english)
    .filter(([key]) => !key.startsWith('wekan-fi-'))
    .map(([, value]) => value.trim().replace(/\s+/gu, ' ').toLowerCase()));
  for (const [key, value] of Object.entries(english)) {
    if (!key.startsWith('wekan-fi-')) continue;
    const label = value.trim().replace(/\s+/gu, ' ').toLowerCase();
    assert.ok(label && !seen.has(label), key);
    assert.deepEqual(translationTokens(value), [], key);
    seen.add(label);
  }
});
