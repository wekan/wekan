const assert = require('node:assert/strict');
const { translationTokens } = require('../releases/translations/placeholder-tokens.mjs');
const english = require('../imports/i18n/data/en.i18n.json');

for (const [locale, expected] of [['sv', 'Administratör'], ['oc', 'Administrator']]) {
  const catalog = require('../imports/i18n/data/' + locale + '.i18n.json');
  for (const key of ['admin', 'impersonation-admin']) {
    assert.equal(catalog[key], expected, locale + ' ' + key);
    assert.deepEqual(translationTokens(catalog[key]), translationTokens(english[key]));
  }
}
