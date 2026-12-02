'use strict';

// Billing, workload, and cloud pages use the shared checkbox style.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const PAGES = [
  { jade: 'client/components/main/billing.jade', css: 'client/components/main/billing.css', scope: '.billing-page' },
  { jade: 'client/components/main/workload.jade', css: 'client/components/main/workload.css', scope: '.workload-page' },
  { jade: 'client/components/cloud/cloudPanel.jade', css: 'client/components/cloud/cloudPanel.css', scope: '.cloud-panel' },
];

const forms = read('client/components/forms/forms.css');
const box = /input\[type="checkbox"\]:not\(\.toggle-switch\) \{([^}]*)\}/.exec(forms);
assert.ok(box, 'native checkboxes use the shared form rule');
for (const decl of ['display: inline-block', 'visibility: visible', 'inset-inline-start: auto']) {
  assert.ok(box[1].includes(decl), decl);
}
for (const { jade, css, scope } of PAGES) {
  assert.match(read(jade), /input\(type="checkbox"/, `${jade} has native checkboxes`);
  assert.ok(!read(css).includes(scope + ' input[type="checkbox"]'), `${css} uses the shared style`);
}
console.log(`nativeCheckboxesShown: ${PAGES.length} pages show their checkboxes`);
