'use strict';

// #6749: bulk and individual selection must update the visible checkboxes.
// Run: node tests/rulesSelectAllCheckboxes.test.cjs

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');

let passed = 0;
function test(name, fn) { fn(); passed += 1; console.log('  ok -', name); }

console.log('rulesSelectAllCheckboxes:');

// ---------------------------------------------------------------- the logic

function loadRulesList(rulesOnBoards) {
  const session = new Map();
  const captured = {};
  const sandbox = {
    Session: {
      get: key => (session.has(key) ? JSON.parse(session.get(key)) : undefined),
      set: (key, value) => session.set(key, JSON.stringify(value)),
    },
    ReactiveCache: {
      getRules: ({ boardId }) => rulesOnBoards.filter(r => r.boardId === boardId),
      getRule: id => rulesOnBoards.find(r => r._id === id),
      getCurrentUser: () => ({ isAdmin: true }),
    },
    Rules: { update() {} },
    isSubmitKey: () => false,
    ReactiveVar: function ReactiveVar() {},
    Meteor: { call() {} },
    Popup: { open: () => () => {} },
    Template: {
      rulesList: {
        onCreated() {},
        helpers(h) { captured.helpers = h; },
        events(e) { captured.events = e; },
      },
    },
  };
  const source = read('client/components/rules/rulesList.js')
    .replace(/^import .*;$/gm, '');
  vm.runInNewContext(source, sandbox, { filename: 'rulesList.js' });
  return { ...captured, session: sandbox.Session };
}

const RULES = [
  { _id: 'r1', boardId: 'b1', title: 'One' },
  { _id: 'r2', boardId: 'b1', title: 'Two' },
  { _id: 'r3', boardId: 'b1', title: 'Three' },
  { _id: 'other', boardId: 'b2', title: 'Other board' },
];

function checkedIds(list) {
  return RULES.filter(r => r.boardId === 'b1')
    .filter(r => list.helpers.isSelected.call(r))
    .map(r => r._id);
}

test('Select all ticks every rule of a board with several rules', () => {
  const list = loadRulesList(RULES);
  list.session.set('currentBoard', 'b1');
  assert.deepStrictEqual(checkedIds(list), []);
  list.events['click .js-rules-select-all']();
  assert.deepStrictEqual(checkedIds(list), ['r1', 'r2', 'r3']);
  // Only THIS board's rules: another board's rule is never selected.
  assert.deepStrictEqual(list.session.get('selectedRuleIds'), ['r1', 'r2', 'r3']);
});

test('Unselect all clears every tick, including ones made by hand', () => {
  const list = loadRulesList(RULES);
  list.session.set('currentBoard', 'b1');
  for (const id of ['r1', 'r3']) {
    list.events['change .js-rule-select']({
      currentTarget: { checked: true, getAttribute: () => id },
    });
  }
  assert.deepStrictEqual(checkedIds(list), ['r1', 'r3']);
  list.events['click .js-rules-select-none']();
  assert.deepStrictEqual(checkedIds(list), []);
  // ...and Select all after a partial manual selection still selects all.
  list.events['change .js-rule-select']({
    currentTarget: { checked: true, getAttribute: () => 'r2' },
  });
  list.events['click .js-rules-select-all']();
  assert.deepStrictEqual(checkedIds(list), ['r1', 'r2', 'r3']);
});

test('negative: unticking one rule removes only that rule', () => {
  const list = loadRulesList(RULES);
  list.session.set('currentBoard', 'b1');
  list.events['click .js-rules-select-all']();
  list.events['change .js-rule-select']({
    currentTarget: { checked: false, getAttribute: () => 'r2' },
  });
  assert.deepStrictEqual(checkedIds(list), ['r1', 'r3']);
});

test('each row binds its checkbox to the selection', () => {
  const jade = read('client/components/rules/rulesList.jade');
  assert.match(jade, /input\.js-rule-select\(type="checkbox"[^)\n]*checked=isSelected\)/);
  assert.match(jade, /button\.primary\.js-rules-select-all\(type="button"\)/);
  assert.match(jade, /button\.primary\.js-rules-select-none\(type="button"\)/);
});

// ---------------------------------------------------------------- the CSS

function stripComments(css) { return css.replace(/\/\*[\s\S]*?\*\//g, ''); }

function cssRules(css) {
  const out = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(stripComments(css)))) {
    const decls = {};
    for (const part of m[2].split(';')) {
      const i = part.indexOf(':');
      if (i > 0) decls[part.slice(0, i).trim()] = part.slice(i + 1).trim();
    }
    out.push({ selectors: m[1].split(',').map(s => s.trim()).filter(Boolean), decls });
  }
  return out;
}

test('rules checkboxes use the shared material checkbox style', () => {
  const formsCss = cssRules(read('client/components/forms/forms.css'));
  const box = formsCss.find(rule => rule.selectors.includes('input[type="checkbox"]:not(.toggle-switch)'));
  assert.ok(box);
  assert.strictEqual(box.decls.display, 'inline-block');
  assert.strictEqual(box.decls.visibility, 'visible');
  assert.strictEqual(box.decls['min-height'], '0');
  assert.strictEqual(box.decls['inset-inline-start'], 'auto');

  const rulesCss = cssRules(read('client/components/rules/rules.css'));
  for (const rule of rulesCss) {
    if (!rule.selectors.some(selector => /js-rule-select|email-(attachments|discussion|card-details)/.test(selector))) continue;
    assert.notStrictEqual(rule.decls.display, 'none');
    assert.notStrictEqual(rule.decls.visibility, 'hidden');
    assert.notStrictEqual(rule.decls.appearance, 'auto');
  }
});

console.log(`rulesSelectAllCheckboxes: ${passed} passed`);
