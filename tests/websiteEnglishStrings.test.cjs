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

test('all catalogs carry the website keys in English order with matching tokens', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const dir = path.join(__dirname, '../imports/i18n/data');
  const keys = catalog => Object.keys(catalog).filter(key => key.startsWith('wekan-fi-'));
  const expected = keys(english);
  // A translation must not change download instructions or introduce a domain.
  const literals = text => (text.match(/https?:\/\/[^\s]+|\/(?:var|data|etc|usr|home)\/[a-zA-Z0-9_/-]+|WRITABLE_PATH|[a-zA-Z0-9.-]+\.(?:com|org|io|net|team|fi)(?![a-zA-Z0-9-])/g) || []).sort();
  const sources = new Map(expected.map(key => [key, literals(english[key])]));
  for (const file of fs.readdirSync(dir).filter(name => name.endsWith('.i18n.json'))) {
    const locale = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
    assert.deepEqual(keys(locale), expected, file);
    for (const key of expected) {
      const value = locale[key];
      assert.ok(typeof value === 'string' && value.trim(), file + ':' + key);
      assert.deepEqual(translationTokens(value), translationTokens(english[key]), file + ':' + key);
      assert.deepEqual(literals(value), sources.get(key), file + ':' + key);
    }
    if (!/^en(?:[._-])/.test(file)) {
      for (const heading of ['what-it-is', 'how-to-use-it', 'how-it-works-in-wekan',
        'read-more', 'how-the-numbers-are-calculated', 'commits']) {
        const key = 'wekan-fi-' + heading;
        assert.notEqual(locale[key], english[key], file + ':' + key);
      }
      assert.notEqual(locale['wekan-fi-install'], 'Install', file);
      assert.notEqual(locale['wekan-fi-on-this-page'], 'On this page', file);
    }
  }
});

test('website navigation includes European, American, Asian and African translations', () => {
  const labels = {
    fi: 'Asenna', 'pt-BR': 'Instalar', ja: 'インストール', sw: 'Sakinisha',
  };
  for (const [locale, install] of Object.entries(labels)) {
    const catalog = require('../imports/i18n/data/' + locale + '.i18n.json');
    assert.equal(catalog['wekan-fi-install'], install, locale);
  }
});

test('translated cloud and upgrade guides keep their closing warnings', () => {
  // A truncated paragraph can preserve every URL and placeholder.
  const cloud = 'wekan-fi-admin-panel-cloud-for-its-cloud-admins';
  const migration = 'wekan-fi-on-first-start-after-upgrading-from-old';
  const warnings = {
    de: [/keine REST API/, /MongoDB-Daten werden niemals geändert oder gelöscht/],
    es: [/no hay API REST/, /MongoDB nunca se modifican ni se eliminan/],
    fr: [/Aucune API REST/, /MongoDB ne sont jamais modifiées ni supprimées/],
    it: [/disponibile alcuna API REST/, /MongoDB non vengono mai modificati né eliminati/],
    pt: [/Não há API REST/, /MongoDB nunca são modificados nem excluídos/],
    pl: [/nie ma interfejsu REST API/, /MongoDB nigdy nie są zmieniane ani usuwane/],
    hu: [/nincs REST API/, /MongoDB-adatok soha nem módosulnak és nem törlődnek/],
  };
  for (const [locale, [noApi, originalsPreserved]] of Object.entries(warnings)) {
    const catalog = require('../imports/i18n/data/' + locale + '.i18n.json');
    assert.match(catalog[cloud], noApi, locale);
    assert.match(catalog[migration], originalsPreserved, locale);
  }
});

test('documentation translations preserve formatting tokens in each scope', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const dir = path.join(__dirname, '../imports/i18n/docs');
  for (const file of fs.readdirSync(dir).filter(name => name.endsWith('.json'))) {
    for (const entries of Object.values(require(path.join(dir, file)))) {
      for (const [source, translated] of Object.entries(entries)) {
        assert.deepEqual(translationTokens(translated), translationTokens(source), file + ':' + source);
      }
    }
  }
});
