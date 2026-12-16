'use strict';

// Admin checkboxes use the application-wide material style.

const assert = require('assert');
const fs = require('fs');
const path = require('path');

let passed = 0;
function test(name, fn) { fn(); passed += 1; console.log('  ok -', name); }
const read = rel => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');
const rule = (css, selector) => {
  const at = css.indexOf(selector);
  assert.ok(at !== -1, `${selector} must exist`);
  return css.slice(at, css.indexOf('}', at));
};

const admin = read('client/components/settings/settingBody.css');
const forms = read('client/components/forms/forms.css');

console.log('adminCheckboxStyle:');

const native = 'input[type="checkbox"]:not(.toggle-switch)';

test('native checkboxes render without the size or padding of a text field', () => {
  const box = rule(forms, native + ' {');
  for (const declaration of ['display: inline-block;', 'visibility: visible;',
    'inset-inline-start: auto;', 'appearance: none;', 'min-height: 0;', 'padding: 0;',
    'box-sizing: content-box;']) {
    assert.ok(box.includes(declaration), declaration);
  }
  assert.match(rule(forms, 'input.toggle-switch[type="checkbox"] {'), /display: none;/);
});

test('native and material checkboxes use the same square and the same tick', () => {
  const box = rule(forms, native + ',\n.materialCheckBox {');
  const tick = rule(forms, native + ':checked,\n.materialCheckBox.is-checked {');
  assert.match(box, /width: 13px;[\s\S]*height: 13px;/);
  assert.match(box, /transition: 0\.2s;/);
  assert.match(tick, /border-bottom: 2px solid #3cb500;/);
  assert.match(tick, /transform: rotate\(40deg\);/);
});

test('disabled and focus states are handled', () => {
  assert.match(rule(forms, native + ':disabled {'), /opacity: 0\.6;/);
  assert.match(rule(forms, native + ':focus-visible {'), /outline: 2px solid/);
});

test('no pane re-enables or re-sizes checkboxes on its own any more', () => {
  // Every pane that did picked its own size, which is why no two panes agreed.
  for (const file of ['client/components/settings/attachments.css',
    'client/components/settings/peopleBody.css',
    'client/components/settings/tablePage.css',
    'client/components/settings/adminProblems.css']) {
    const css = read(file);
    for (const m of css.matchAll(/([^{}]*input\[type="checkbox"\][^{}]*)\{([^{}]*)\}/g)) {
      const [, selector, body] = m;
      // A pane may still say something about the LABEL beside a disabled box, and
      // about spacing - but not about the checkbox's own size or visibility.
      if (/\+ label/.test(selector)) continue;
      assert.ok(!/width:|height:|visibility:|display: (inline-)?block/.test(body),
        `${file}: ${selector.trim()} must leave the checkbox itself to the shared rule`);
    }
  }
});

test('the panes that use a native checkbox are the ones this is for', () => {
  // If these ever move to the .materialCheckBox markup the rule can go; until then
  // this is what it covers, and it names them so the reason is not lost.
  const panes = {
    'client/components/settings/peopleBody.jade': ['js-toggle-org-feature',
      'js-toggle-team-feature', 'selectUserChkBox'],
    'client/components/settings/problemsSummary.jade': ['js-problem-check'],
  };
  for (const [file, classes] of Object.entries(panes)) {
    const jade = read(file);
    for (const cls of classes) {
      assert.ok(jade.includes(cls), `${file}: ${cls} is one of the native checkboxes`);
    }
    assert.ok(/type="checkbox"/.test(jade), `${file} still has a native checkbox`);
  }

  // Attachments left this list: styling a NATIVE checkbox into a tick needs the
  // browser to drop its own rendering for `appearance: none`, and where it does
  // not - as in the browser #6465 was reported from - the geometry applies and the
  // colours do not, so every box on those panes drew as a grey rotated rectangle.
  // They are `.materialCheckBox` divs now, like the rest of WeKan.
  const attachments = read('client/components/settings/attachments.jade');
  assert.ok(!/type="checkbox"/.test(attachments),
    'Attachments must not go back to native checkboxes');
  assert.ok(/\.materialCheckBox#s3-read\(class="\{\{#if cloudRead\.s3\}\}is-checked/.test(attachments),
    'its boxes are the material one, bound to the setting');
});

test('several checkboxes side by side are one row', () => {
  // Attachments / Backup's "Attachments, Avatars, Data": inline labels would let a
  // label wrap away from its own checkbox, and the box shifts a few pixels as it
  // becomes the tick, which unaligned text follows.
  const row = rule(admin, '.setting-content .checkbox-row {');
  assert.ok(/display: flex;/.test(row) && /flex-wrap: wrap;/.test(row));
  // One ITEM of that row is a label around a native checkbox, or - since #6465 -
  // the `a.flex > .materialCheckBox + span` the rest of WeKan uses. One rule
  // covers both, so the lookup is on the pair.
  const label = rule(admin, '.setting-content .checkbox-row label,');
  assert.ok(/\.setting-content \.checkbox-row a\.flex \{/.test(label),
    'the material checkbox anchor is placed by the same rule');
  assert.ok(/display: inline-flex;/.test(label) && /align-items: center;/.test(label),
    'each item keeps its own box and words together');
  // Backup's three are material checkboxes now (see above), so the row holds
  // anchors rather than labels - what must not change is that they are ONE row.
  const jade = read('client/components/settings/attachments.jade');
  assert.ok(/\.form-group\.checkbox-row\n(\s+a\.flex\.js-toggle-checkbox\n\s+\.materialCheckBox\.js-backup-\w+\(class="[^\n]*is-checked[^\n]*\n\s+span [^\n]*\n){3}/.test(jade),
    'the Backup include row is three material checkboxes in one row');
});

test('a checkbox written as label > input gets its gap', () => {
  // The `.materialCheckBox` markup is an anchor with a box and a span; a native one
  // written as `label > input + text` has nothing between the box and the words.
  const gap = rule(forms, 'label > ' + native + ':not(:checked) {');
  assert.ok(/margin-inline-end: 6px;/.test(gap), 'logical margin, so RTL is right too');
});

test('the Admin Panel Save buttons are one button, in the panes and in the popups', () => {
  // The panes' Save is a button.primary; the popups' is an input[type=submit].primary
  // in a flex row, and the `.wide` that was meant to size it never applied - the rule
  // for it in forms.css is a DESCENDANT selector, which an input can never match.
  const save = rule(admin, '.setting-content .content-body .main-body .setting-detail button.primary,');
  // Every Admin Panel popup that has a Save, not just some of them.
  const POPUPS = ['editUserPopup', 'editOrgPopup', 'editTeamPopup', 'newUserPopup',
    'newOrgPopup', 'newTeamPopup', 'editTranslationPopup', 'newTranslationPopup'];
  for (const popup of POPUPS) {
    assert.ok(save.includes(`.pop-over[data-popup='${popup}'] .buttonsContainer input[type="submit"].primary`),
      `${popup}'s Save is styled with the panes' Save, not separately`);
  }
  // …and that list is the popups that actually have one: an Admin Panel template
  // with a `.buttonsContainer` submit must be in it, or its Save is left plain.
  const templates = ['client/components/settings/peopleBody.jade',
    'client/components/settings/translationBody.jade'];
  for (const file of templates) {
    const jade = read(file);
    let current = null;
    for (const line of jade.split('\n')) {
      const m = /^template\(name="(\w+)"\)/.exec(line.trim());
      if (m) current = m[1];
      if (!/input\.primary\.wide\(type="submit"/.test(line)) continue;
      // modifyTeamsUsers is a panel inside the People pane, not a popup of its own.
      if (current === 'modifyTeamsUsers') continue;
      assert.ok(POPUPS.includes(current),
        `${current} has a Save and must be styled with the others`);
    }
  }
  // The board sidebar and the member menu use .buttonsContainer too - those are not
  // Admin Panel buttons, which is why the popups are named one by one.
  assert.ok(!/\.pop-over \.buttonsContainer input/.test(admin),
    'the rule must not claim every popup in the app');
  assert.ok(/background: var\(--theme-accent, #005377\);/.test(save),
    'the theme accent, like every other Admin Panel button');
  assert.ok(/padding: var\(--wekan-space-sm\) var\(--wekan-space-xl\);/.test(save) && /font-weight: 700;/.test(save),
    'and the same size and weight');
  // …with the hover/focus and active states listed for both as well.
  assert.ok(/button\.primary:hover,[\s\S]*?input\[type="submit"\]\.primary:hover/.test(admin));
  assert.ok(/button\.primary:active,[\s\S]*?input\[type="submit"\]\.primary:active/.test(admin));
});

console.log(`\n${passed} tests passed`);
