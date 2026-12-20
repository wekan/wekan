'use strict';

// #7053: Card Settings checkboxes must change their visual state immediately,
// without waiting for the board subscription or a Blaze rerender.
// Run: node tests/issue7053CardSettingToggle.test.cjs

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

test('the shared Card Settings toggle click updates aria and checkbox classes first', () => {
  const js = read('client/components/sidebar/sidebar.js');
  assert.match(
    js,
    /function updateCardSettingsToggleImmediately\(button\)[\s\S]*button\.setAttribute\('aria-checked',[\s\S]*button\.classList\.toggle\(CKCLS, next\)[\s\S]*check\.classList\.toggle\(CKCLS, next\)/,
  );
  assert.match(
    js,
    /'click \.card-field-order-toggle'\(evt, tpl\)[\s\S]*updateCardSettingsToggleImmediately\(evt\.currentTarget\)/,
  );
});

test('all inline Card Settings boxes still use the shared toggle class', () => {
  const jade = read('client/components/sidebar/sidebar.jade');
  assert.match(
    jade,
    /button\.flex\.card-field-order-toggle[\s\S]*?role="checkbox"[\s\S]*?aria-checked/,
  );
  assert.match(
    read('client/components/cards/cardAddFields.css'),
    /\.card-settings-inline \.card-field-order-toggle\.is-animating \.materialCheckBox \{ transition: 0\.2s; \}/,
  );
});
