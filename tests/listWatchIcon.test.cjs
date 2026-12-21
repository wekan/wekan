'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const template = fs.readFileSync(
  path.join(__dirname, '../client/components/lists/listHeader.jade'),
  'utf8',
);
const iconMarkup = template.match(/^\s*i\.list-header-watch-icon\.fa\.fa-eye\s*$/gm) || [];

assert.equal(iconMarkup.length, 2, 'desktop and mobile headers render the eye icon element');
assert.doesNotMatch(
  template,
  /^\s*i\.list-header-watch-icon\s+i\.fa\.fa-eye\s*$/m,
  'the icon shorthand must not be emitted as text inside the watch marker',
);

console.log('listWatchIcon: 2 checks passed');
