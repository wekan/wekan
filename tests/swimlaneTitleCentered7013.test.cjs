'use strict';

// #7013: the swimlane title sat at the top of a taller header bar. The viewer
// and its paragraph were blocks, so the paragraph's margin (main/layouts.css),
// the viewer's min-height and the line feed markdown-it writes after the
// paragraph (kept by `white-space: pre-wrap`) were all laid out under the title.
// Inline, as a list title is (lists/list.css), only the title's own line is
// left for the header to centre.

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const css = fs.readFileSync(
  path.join(root, 'client/components/swimlanes/swimlanes.css'),
  'utf8',
);

const viewer = '.swimlane .swimlane-header-wrap .swimlane-header .viewer';

const rulesFor = selector => {
  const bodies = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(css))) {
    const selectors = m[1].replace(/\/\*[\s\S]*?\*\//g, '').split(',').map(s => s.trim());
    if (selectors.includes(selector)) bodies.push(m[2]);
  }
  return bodies.join('\n');
};

for (const selector of [viewer, `${viewer} p`]) {
  const body = rulesFor(selector);
  assert.match(body, /display:\s*inline;/, `${selector} is laid out inline`);
  assert.match(body, /min-height:\s*0;/, `${selector} adds no height of its own`);
  assert.match(body, /(^|[\s;])margin:\s*0;/, `${selector} has no margin under the title`);
  // A swimlane name can still hold explicit line breaks.
  assert.match(body, /white-space:\s*pre-wrap;/, `${selector} keeps explicit line breaks`);
}

console.log('swimlaneTitleCentered7013: swimlane title laid out inline passed');
