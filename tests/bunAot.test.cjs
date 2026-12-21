'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

const workflow = read('.github/workflows/bunaot.yml');
const planner = read('releases/bun/assets.py');
const builder = read('releases/bun/build-aot-target.sh');
const local = read('releases/bun/build-aot-local.sh');

assert.match(workflow, /^on:\n  workflow_dispatch:/m);
assert.match(workflow, /python3 releases\/bun\/assets\.py aot-plan/);
assert.match(workflow, /fromJSON\(needs\.plan\.outputs\.matrix\)/);
assert.match(workflow, /assets\.py aot-fetch "\$TARGET" bundle "\$RELEASE_TAG"/);
assert.match(workflow, /Attach the tested AOT files to the latest release/);
assert.match(workflow, /github-release-upload\.sh "\$GITHUB_REPOSITORY" "\$RELEASE_TAG"/);
assert.match(workflow, /dist\/\*\.zip dist\/\*\.zip\.sha256sum/);
assert.match(workflow, /contents: write/);
assert.doesNotMatch(workflow, /git push|release create/);
assert.match(workflow, /matrix\.kind == 'musl'/);

const compile = builder.indexOf('build --compile --aot --aot-allow-code-from-disk');
const smoke = builder.indexOf('aot-smoke.mjs');
const packageAsset = builder.indexOf('assets.py aot-package');
assert(compile >= 0 && compile < smoke && smoke < packageAsset);
assert.match(builder, /start-wekan-bunaot\.sh/);
assert.match(planner, /wekan-\{tag\[1:\]\}-bunaot-\{target\}\.zip/);
assert.match(planner, /api\(f'repos\/\{repository\}\/releases\/'/);

assert.match(local, /assets\.py aot-fetch "\$target" "\$work\/bundle"/);
assert.doesNotMatch(local, /gh release|unzip/);
assert.match(local, /releases\/bun\/build-aot-target\.sh/);
assert.match(read('build.sh'), /bun-aot/);
assert.match(read('build.bat'), /bun-aot/);
assert.match(read('releases/bun/README.md'), /bunaot-\<target\>/);

console.log('Bun AOT workflow, release asset naming, and local build entry points passed.');
