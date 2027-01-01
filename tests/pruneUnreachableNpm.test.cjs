'use strict';

// Guard: releases/prune-unreachable-npm.mjs removes only what it can prove is
// unreachable, and the proof is re-run every time.
// Run: node tests/pruneUnreachableNpm.test.cjs
//
// programs/server/npm/node_modules is 347 MB of an ~850 MB bundle and 206 MB of
// it is not reachable from any server entry point - it is a full `npm install`,
// devDependencies included, sitting outside the bundler's graph because
// Atmosphere packages load it through Npm.require(), which rspack cannot follow.
//
// Deleting from it is riskier than the uWebSockets.js removal was, so the tool
// has two independent safeties and these tests are mostly about THEM:
//
//   1. the POLICY names what may go, and the reachability graph has a VETO - a
//      policy entry whose package is actually required is refused, so the list
//      cannot outlive its own justification;
//   2. after deleting, every path in the reachable set must still exist.
//
// The tests below therefore care much less about "does it delete typescript"
// than about "does it refuse when the graph disagrees" and "does it leave alone
// everything the policy does not name". A bundle that boots is worth more than
// the megabytes.

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const PRUNE = path.join(ROOT, 'releases', 'prune-unreachable-npm.mjs');

let passed = 0;
function test(name, fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wekan-prune-npm-'));
  try {
    fn(dir);
    passed += 1;
    console.log('  ok -', name);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// A bundle shaped like Meteor's: programs/server with app/app.js, packages/*.js
// and the npm/node_modules tree those load from.
function makeBundle(dir, files) {
  const bundle = path.join(dir, 'bundle');
  for (const [rel, body] of Object.entries(files)) {
    const p = path.join(bundle, rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, body);
  }
  fs.mkdirSync(path.join(bundle, 'programs', 'server', 'npm', 'node_modules', 'meteor'), { recursive: true });
  return bundle;
}

function prune(bundle, args = []) {
  return execFileSync(process.execPath, [PRUNE, bundle, ...args], { encoding: 'utf8' });
}

const NM = 'programs/server/npm/node_modules';
const has = (b, rel) => fs.existsSync(path.join(b, rel));

// A package: its package.json plus one file of code.
function pkg(name, code = '') {
  return {
    [`${NM}/${name}/package.json`]: JSON.stringify({ name: name.split('/').pop(), version: '1.0.0' }),
    [`${NM}/${name}/index.js`]: code,
  };
}

test('it removes a policy-named package that nothing requires', dir => {
  const bundle = makeBundle(dir, Object.assign(
    { 'programs/server/app/app.js': 'require("left-pad");' },
    pkg('typescript', '// a compiler'),
    pkg('left-pad', 'module.exports = 1;'),
  ));
  const out = prune(bundle);
  assert.ok(!has(bundle, `${NM}/typescript`), 'typescript goes');
  assert.ok(has(bundle, `${NM}/left-pad`), 'and the required package stays');
  assert.ok(/removed 1 package/.test(out), `expected a count, got: ${out}`);
});

test('browser chunks and server imports survive pruning browser-only copies', dir => {
  const client = 'programs/web.browser/map.js';
  const bundle = makeBundle(dir, {
    [client]: 'wekan-routes',
    'programs/server/app/app.js': 'require("chart.js/auto");',
    ...pkg('typescript'), ...pkg('@maplibre/maplibre-gl-style-spec'),
    ...pkg('maplibre-gl'), ...pkg('chart.js'), ...pkg('dhtmlx-gantt'),
    ...pkg('meteor/example/node_modules/maplibre-gl'),
  });
  prune(bundle, ['--browser-only']);
  assert.ok(has(bundle, `${NM}/typescript`));
  assert.ok(!has(bundle, `${NM}/@maplibre/maplibre-gl-style-spec`));
  assert.strictEqual(fs.readFileSync(path.join(bundle, client), 'utf8'), 'wekan-routes');
  assert.ok(!has(bundle, `${NM}/maplibre-gl`));
  assert.ok(!has(bundle, `${NM}/dhtmlx-gantt`));
  assert.ok(has(bundle, `${NM}/chart.js`));
  assert.ok(has(bundle, `${NM}/meteor/example/node_modules/maplibre-gl`));
});

test('THE VETO: a policy-named package that IS required is refused', dir => {
  // The safety that matters. If a future WeKan really does require typescript,
  // the policy must not win - the graph must.
  const bundle = makeBundle(dir, Object.assign(
    { 'programs/server/app/app.js': 'const ts = require("typescript");' },
    pkg('typescript', '// a compiler'),
  ));
  const out = prune(bundle);
  assert.ok(has(bundle, `${NM}/typescript`), 'it must still be there');
  assert.ok(/KEEPING typescript/.test(out),
    `and it must SAY it kept it, so the stale policy entry gets noticed. Got: ${out}`);
  assert.ok(/removed 0 package/.test(out), 'and nothing was removed');
});

// CodeQL alert #565: `/` was allowed both between and inside path segments,
// so a quoted `-/-/-/...` could be split in exponentially many ways, and
// es-module-lexer's minified lexer alone took over two seconds. A `/` now only
// separates segments.
test('the VETO also sees the trailing-slash form require("typescript/")', dir => {
  // Node's idiom for "the package, not a built-in of the same name". The old
  // pattern did not match it, so such a package could have been removed.
  const bundle = makeBundle(dir, Object.assign(
    { 'programs/server/app/app.js': 'const ts = require("typescript/");' },
    pkg('typescript', '// a compiler'),
  ));
  const out = prune(bundle);
  assert.ok(has(bundle, `${NM}/typescript`), 'it must still be there');
  assert.ok(/KEEPING typescript/.test(out), out);
});

test('a backtracking-shaped string is scanned in linear time (negative)', dir => {
  const attack = '"' + '-/'.repeat(50000) + '!';
  const bundle = makeBundle(dir, Object.assign(
    { 'programs/server/app/app.js': `const x = ${JSON.stringify(attack)}; require("left-pad");` },
    pkg('typescript', '// a compiler'),
    pkg('left-pad', 'module.exports = 1;'),
  ));
  const started = Date.now();
  prune(bundle);
  assert.ok(Date.now() - started < 10000, `took ${Date.now() - started} ms`);
  assert.ok(!has(bundle, `${NM}/typescript`) && has(bundle, `${NM}/left-pad`), 'and the result is unchanged');
  const src = fs.readFileSync(PRUNE, 'utf8');
  const spec = src.match(/^const SPECIFIER = \/(.*)\/g;$/m);
  assert.ok(spec, 'SPECIFIER is still one regex literal');
  assert.ok(!/\[[^\]]*\/[^\]]*\]\+\)\*/.test(spec[1].replace(/\\\//g, '/')),
    'no repeated path segment whose character class also contains /');
});

test('it never touches a package the policy does not name (negative)', dir => {
  // 590 packages are unreachable; only the provable ones are in the policy. An
  // unreachable package the policy is silent about must survive untouched.
  const bundle = makeBundle(dir, Object.assign(
    { 'programs/server/app/app.js': '// requires nothing' },
    pkg('jquery'), pkg('pdfjs-dist'), pkg('@azure/storage-blob'),
  ));
  prune(bundle);
  for (const p of ['jquery', 'pdfjs-dist', '@azure/storage-blob']) {
    assert.ok(has(bundle, `${NM}/${p}`),
      `${p} is unreachable but unproven, so it stays until someone can say why it may go`);
  }
});

test('an @types package containing real .js is NOT removed (negative)', dir => {
  // The @types entry rests on "declaration files only, so no require() can
  // resolve into one". If that stops being true for a package, the reason is
  // gone and so is the permission.
  const bundle = makeBundle(dir, Object.assign(
    { 'programs/server/app/app.js': '// nothing' },
    { [`${NM}/@types/node/index.d.ts`]: 'declare module "x";' },
    { [`${NM}/@types/sneaky/index.d.ts`]: 'declare module "y";',
      [`${NM}/@types/sneaky/runtime.js`]: 'module.exports = 1;' },
  ));
  prune(bundle);
  assert.ok(!has(bundle, `${NM}/@types/node`), 'declaration-only goes');
  assert.ok(has(bundle, `${NM}/@types/sneaky`), 'one carrying runtime code stays');
});

test('Npm.require from a Meteor package resolves into that package\'s own tree', dir => {
  // packages/<name>.js is a Meteor package, and its Npm.require() looks first in
  // npm/node_modules/meteor/<name>/node_modules. Getting this wrong is how
  // uWebSockets.js would look unreachable while ddp-server requires it.
  //
  // Uses sinon, which the policy DOES name, so the veto is exercised at the same
  // time: found by the graph, proposed by the policy, refused.
  const bundle = makeBundle(dir, Object.assign(
    { 'programs/server/app/app.js': '// nothing',
      'programs/server/packages/ostrio_files.js': "Npm.require('sinon');" },
    { [`${NM}/meteor/ostrio_files/node_modules/sinon/package.json`]: '{"name":"sinon"}',
      [`${NM}/meteor/ostrio_files/node_modules/sinon/index.js`]: '// test lib' },
  ));
  const out = prune(bundle);
  assert.ok(has(bundle, `${NM}/meteor/ostrio_files/node_modules/sinon`),
    'a package a Meteor package Npm.requires must be seen as reachable');
  assert.ok(/KEEPING meteor\/ostrio_files\/node_modules\/sinon/.test(out), `got: ${out}`);
});

test('a package linked the METEOR way counts as reached', dir => {
  // v10.97 shipped without nodemailer-openpgp and crash-looped on
  // `Cannot find module ".../nodemailer-openpgp/lib/nodemailer-openpgp.js"`,
  // because packages/email.js does not require() it - Meteor compiles an ESM
  // import to its own linker call:
  //
  //   module.link('nodemailer-openpgp',{openpgpEncrypt(v){openpgpEncrypt=v}},6);
  //
  // A scan for require() alone missed every ESM import in every Meteor package,
  // which is most of them: the reachable count went from 211 to 450 when this
  // was fixed. Each form below has to count, or the graph declares live code dead.
  for (const [label, source] of [
    ['module.link', "module.link('left-pad',{default(v){lp=v}},0);"],
    ['module.watch(require(...))', "module.watch(require('left-pad'));"],
    ['module.dynamicImport', "module.dynamicImport('left-pad').then(m => m);"],
    ['plain require', "require('left-pad');"],
  ]) {
    const sub = fs.mkdtempSync(path.join(dir, 'link-'));
    const bundle = makeBundle(sub, Object.assign(
      { 'programs/server/app/app.js': source },
      pkg('left-pad', 'module.exports = 1;'),
      pkg('typescript', '// removable, so the run does something'),
    ));
    prune(bundle);
    assert.ok(has(bundle, `${NM}/left-pad`),
      `a package referenced with ${label} must be seen as reachable`);
  }
});

test('--dry-run removes nothing but reports what it would', dir => {
  const bundle = makeBundle(dir, Object.assign(
    { 'programs/server/app/app.js': '// nothing' },
    pkg('typescript'),
  ));
  const out = prune(bundle, ['--dry-run']);
  assert.ok(has(bundle, `${NM}/typescript`), 'nothing is deleted');
  assert.ok(/would remove 1 package/.test(out), `and it says what it would do. Got: ${out}`);
});

test('it clears .bin symlinks left dangling by a removal', dir => {
  const bundle = makeBundle(dir, Object.assign(
    { 'programs/server/app/app.js': '// nothing' },
    pkg('typescript'),
  ));
  const bin = path.join(bundle, NM, '.bin');
  fs.mkdirSync(bin, { recursive: true });
  fs.symlinkSync('../typescript/bin/tsc', path.join(bin, 'tsc'));
  fs.writeFileSync(path.join(bin, 'keep'), '#!/bin/sh\n');
  prune(bundle);
  assert.ok(!fs.existsSync(path.join(bin, 'tsc')) && !fs.lstatSync(path.join(bin, 'tsc'), { throwIfNoEntry: false }),
    'a symlink into a removed package must go with it');
  assert.ok(fs.existsSync(path.join(bin, 'keep')), 'and a real file beside it must stay');
});

test('it refuses a directory that is not a Meteor bundle (negative)', dir => {
  const notABundle = path.join(dir, 'nope');
  fs.mkdirSync(notABundle);
  assert.throws(() => prune(notABundle), /Command failed/,
    'a wrong path must fail loudly, not delete something unexpected');
});

test('browser build inputs go only from the server dependency tree', dir => {
  const names = ['blockly', 'meteor-node-stubs', 'hotkeys-js', 'jquery-ui', 'chart.js', 'frappe-gantt', 'dhtmlx-gantt', 'maplibre-gl', '@maplibre/maplibre-gl-style-spec'];
  const bundle = makeBundle(dir, Object.assign(
    { 'programs/server/app/app.js': '// no browser imports',
      'programs/web.browser/app/client.js': 'const viewer = "keep these browser bytes";' },
    ...names.map(name => pkg(name)), pkg('@wekan/office-open-xml-viewer'),
  ));
  const report = path.join(dir, 'report.json');
  prune(bundle, ['--dry-run', '--report-json', report]);
  for (const name of names) assert.ok(has(bundle, `${NM}/${name}`));
  const rows = JSON.parse(fs.readFileSync(report));
  assert.equal(rows.filter(row => row.action === 'remove').length, names.length);
  prune(bundle);
  for (const name of names) assert.ok(!has(bundle, `${NM}/${name}`));
  assert.ok(has(bundle, `${NM}/@wekan/office-open-xml-viewer`), 'the server thumbnail worker loads Office');
  assert.equal(fs.readFileSync(path.join(bundle, 'programs/web.browser/app/client.js'), 'utf8'),
    'const viewer = "keep these browser bytes";');
});

test('aliased, deferred and virtual-path references veto browser package removal', dir => {
  const references = ['const load = () => r("blockly/core");',
    'const load = () => import("blockly/core");',
    'module.link("/node_modules/blockly/core.js", {});',
    'import Blockly from "blockly/core";'];
  for (const source of references) {
    const bundle = makeBundle(dir, Object.assign(
      { 'programs/server/app/lazy-chunk.js': source }, pkg('blockly')));
    prune(bundle);
    assert.ok(has(bundle, `${NM}/blockly`), source);
  }
});

test('runtime, optional and peer dependency metadata retains computed loads', dir => {
  const bundle = makeBundle(dir, Object.assign(
    { 'programs/server/app/app.js': 'load("native-loader");' },
    pkg('native-loader'), pkg('blockly'), pkg('meteor-node-stubs'), pkg('@wekan/office-open-xml-viewer'),
    { [`${NM}/native-loader/package.json`]: JSON.stringify({ name: 'native-loader',
      dependencies: { blockly: '1' }, optionalDependencies: { 'meteor-node-stubs': '1' },
      peerDependencies: { '@wekan/office-open-xml-viewer': '1' }, devDependencies: { typescript: '1' } }) },
    pkg('typescript'),
  ));
  const report = path.join(dir, 'report.json');
  prune(bundle, ['--report-json', report]);
  for (const name of ['blockly', 'meteor-node-stubs', '@wekan/office-open-xml-viewer']) {
    assert.ok(has(bundle, `${NM}/${name}`));
    const row = JSON.parse(fs.readFileSync(report)).find(row => row.package === name);
    assert.ok(row.reasons.some(reason => reason.includes('runtime dependency')));
  }
  assert.ok(!has(bundle, `${NM}/typescript`));
});

test('only unused client polyfill copies go; server Core-JS and future imports survive', dir => {
  const paths = ['url', 'ecmascript-runtime-client', 'ecmascript-runtime-server'];
  const files = { 'programs/server/app/app.js': '// no polyfills' };
  for (const name of paths) {
    files[`${NM}/meteor/${name}/node_modules/core-js/package.json`] = '{"name":"core-js"}';
    files[`${NM}/meteor/${name}/node_modules/core-js/index.js`] = '// polyfill';
    files[`programs/server/packages/${name}.js`] = '// browser versions only';
  }
  const bundle = makeBundle(dir, files);
  prune(bundle);
  assert.ok(!has(bundle, `${NM}/meteor/url/node_modules/core-js`));
  assert.ok(!has(bundle, `${NM}/meteor/ecmascript-runtime-client/node_modules/core-js`));
  assert.ok(has(bundle, `${NM}/meteor/ecmascript-runtime-server/node_modules/core-js`));
  files['programs/server/packages/url.js'] = 'module.link("/node_modules/meteor/url/node_modules/core-js/modules/new-feature.js", {});';
  makeBundle(dir, files);
  prune(bundle);
  assert.ok(has(bundle, `${NM}/meteor/url/node_modules/core-js`));
});

test('every policy entry states WHY, because the why is what gets re-checked', () => {
  const src = fs.readFileSync(PRUNE, 'utf8');
  const policy = src.slice(src.indexOf('const browserPolicy = ['), src.indexOf('function hasJs'));
  const whys = policy.match(/why:/g) || [];
  const tests = policy.match(/test:/g) || [];
  assert.strictEqual(whys.length, tests.length,
    'each policy entry needs a why beside its test - an entry nobody can re-check is one '
    + 'nobody can safely extend');
  // Three, not four: openpgp + nodemailer-openpgp was removed when v10.97 proved
  // its reason false. An entry is only as good as the sentence beside it, and
  // that sentence said "nothing requires it" about something packages/email.js
  // links on its first tick.
  assert.ok(whys.length >= 3, `expected the proven categories, found ${whys.length}`);
  assert.ok(!/openpgp/.test(policy.replace(/^\s*\/\/.*$/gm, '')),
    'openpgp must not come back into the policy without a reason that survives a boot');
});

// TypeScript is NAMED all over a WeKan bundle and LOADED nowhere: 23 MiB the
// graph kept for a language map's "typescript" value, the package.json files
// rspack inlines, a Babel parser's plugin name and i18next's optional peer.
// Its entry counts only a load; a load of any form still vetoes it.
test('typescript named but never loaded goes, and says where it was named', dir => {
  const bundle = makeBundle(dir, Object.assign(
    { 'programs/server/app/app.js': 'const p={ts:"typescript",py:"python"};const pj={devDependencies:{"typescript":"^5.1.6"}};',
      'programs/server/packages/modules.js': 'install("typescript");' },
    pkg('typescript', '// a compiler'),
    pkg('i18next', 'plugins.push("typescript");'),
    { [`${NM}/i18next/package.json`]: JSON.stringify({ name: 'i18next', version: '27.1.1',
      peerDependencies: { typescript: '^5 || ^6 || ^7' }, peerDependenciesMeta: { typescript: { optional: true } } }) },
  ));
  fs.writeFileSync(path.join(bundle, 'programs/server/app/app.js'),
    fs.readFileSync(path.join(bundle, 'programs/server/app/app.js'), 'utf8') + 'require("i18next");');
  const report = path.join(dir, 'report.json');
  const out = prune(bundle, ['--report-json', report]);
  assert.ok(!has(bundle, `${NM}/typescript`), `typescript goes: ${out}`);
  assert.ok(has(bundle, `${NM}/i18next`), 'and the package that names it stays');
  const row = JSON.parse(fs.readFileSync(report)).find(r => r.package === 'typescript');
  assert.equal(row.action, 'remove');
  for (const where of ['app/app.js', 'packages/modules.js', 'optional peer dependency of npm/node_modules/i18next']) {
    assert.ok(row.mentionedNotLoaded.some(m => m.includes(where)), `${where}: ${row.mentionedNotLoaded}`);
  }
});

test('negative: every form of LOADING typescript still keeps it', dir => {
  const forms = {
    'import from': 'import ts from "typescript";',
    'side-effect import': 'import "typescript";',
    'dynamic import': 'const ts = await import("typescript");',
    'Meteor link': 'module.link("typescript", { default: v => ts = v }, 0);',
    'Npm.require': 'const ts = Npm.require("typescript");',
    'require.resolve': 'const at = require.resolve("typescript");',
    'export from': 'export * from "typescript";',
  };
  for (const [form, code] of Object.entries(forms)) {
    const sub = fs.mkdtempSync(path.join(dir, 'form-'));
    const bundle = makeBundle(sub, Object.assign({ 'programs/server/app/app.js': code }, pkg('typescript')));
    const out = prune(bundle);
    assert.ok(has(bundle, `${NM}/typescript`), `${form}: it stays`);
    assert.ok(/KEEPING typescript/.test(out), `${form}: and it says so: ${out}`);
  }
  // A dependency, and a peer dependency that is NOT optional, are loads too.
  for (const [kind, meta] of [['dependencies', {}], ['peerDependencies', {}],
    ['peerDependencies', { peerDependenciesMeta: { typescript: { optional: false } } }]]) {
    const sub = fs.mkdtempSync(path.join(dir, 'dep-'));
    const bundle = makeBundle(sub, Object.assign({ 'programs/server/app/app.js': 'require("uses-ts");' },
      pkg('typescript'), pkg('uses-ts'),
      { [`${NM}/uses-ts/package.json`]: JSON.stringify({ name: 'uses-ts', [kind]: { typescript: '5' }, ...meta }) }));
    prune(bundle);
    assert.ok(has(bundle, `${NM}/typescript`), `${kind} ${JSON.stringify(meta)}: it stays`);
  }
});

test('negative: only the typescript entry counts loads; another named package is still kept by its name', dir => {
  const bundle = makeBundle(dir, Object.assign(
    { 'programs/server/app/app.js': 'const views={blocks:"blockly"};' },
    pkg('blockly', '// browser only'),
  ));
  const out = prune(bundle);
  assert.ok(has(bundle, `${NM}/blockly`), 'a mention still keeps a package whose entry does not say loadedOnly');
  assert.ok(/KEEPING blockly/.test(out), out);
  const policy = fs.readFileSync(PRUNE, 'utf8');
  assert.equal((policy.match(/^\s*loadedOnly: true,$/gm) || []).length, 1, 'one entry, typescript, counts only loads');
});

test('a case-insensitive package alias shares the policy and reachable path', dir => {
  const bundle = makeBundle(dir, {
    'programs/server/app/app.js': 'const label = "TypeScript";',
    ...pkg('typescript', '// a compiler'),
  });
  const alternate = path.join(bundle, NM, 'TypeScript');
  if (!fs.existsSync(alternate)) {
    // Exercise the same physical-directory alias on case-sensitive runners.
    fs.symlinkSync(path.join(bundle, NM, 'typescript'), alternate, 'junction');
  }
  const physical = fs.statSync(path.join(bundle, NM, 'typescript'), { bigint: true });
  const alias = fs.statSync(alternate, { bigint: true });
  assert.equal(alias.dev, physical.dev);
  assert.equal(alias.ino, physical.ino);
  const root = path.join(bundle, 'programs/server/app/app.js');
  fs.writeFileSync(root, 'require("TypeScript");');
  assert.match(prune(bundle), /KEEPING typescript/);
  fs.writeFileSync(root, 'const label = "TypeScript";');
  assert.match(prune(bundle), /removed 1 package/);
  assert.ok(!has(bundle, `${NM}/typescript`));
});

console.log(`\npruneUnreachableNpm: ${passed} tests passed`);
