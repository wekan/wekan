'use strict';

// #6820: all native checkbox inputs share the unpadded material style.

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
let passed = 0;
const test = (name, fn) => { fn(); passed += 1; console.log('  ok -', name); };

const rulesOf = css => [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  .map(m => ({ selector: m[1].trim(), body: m[2] }));
const restoresNative = r => /checkbox/.test(r.selector) && /appearance\s*:\s*(auto|checkbox)/.test(r.body);

test('the shared checkbox style removes text-field padding', () => {
  const css = fs.readFileSync(path.join(root, 'client/components/forms/forms.css'), 'utf8');
  const box = rulesOf(css).find(rule => rule.selector === 'input[type="checkbox"]:not(.toggle-switch)');
  assert.ok(box);
  assert.match(box.body, /padding:\s*0;/);
});

test('no component restores native browser checkbox chrome', () => {
  const skip = new Set(['node_modules', '_build', '.build', '.tools', '.git']);
  const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    if (skip.has(e.name) || e.name.startsWith('_build')) return [];
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : e.name.endsWith('.css') ? [p] : [];
  });
  const offenders = [];
  for (const file of walk(path.join(root, 'client'))) {
    for (const r of rulesOf(fs.readFileSync(file, 'utf8')).filter(restoresNative)) {
      offenders.push(`${path.relative(root, file)}: ${r.selector}`);
    }
  }
  assert.deepStrictEqual(offenders, []);
});

console.log(`\nnativeCheckboxPadding6820: ${passed} tests passed`);
