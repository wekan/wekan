'use strict';

// What is BUILT WITH does not have to be SHIPPED.
// Run: node tests/imageBuildOnlyModules.test.cjs
//
// A container scan of ghcr.io/wekan/wekan:v10.91 reported 80 findings against
// "Node.js", three of them CRITICAL, and not one of them was in code WeKan runs:
//
//   tar 6.2.1   x2  node-gyp's and cacache's own copies, in the bundle
//   tar 7.5.11      npm's own copy, in /usr/local/lib/node_modules/npm
//   sigstore, @sigstore/*, ip-address, brace-expansion   npm's, same place
//
// Two build tools, shipped by accident. `npm` runs exactly once in the image -
// the `npm install` that populates programs/server - and the container starts
// wekan-entrypoint.mjs, which never calls it. node-gyp and
// @mapbox/node-pre-gyp are there to COMPILE native modules during that install,
// and the bundle compiles none: uWebSockets.js, bcrypt and argon2 all ship
// prebuilt .node files that node-gyp-build picks at require time.
//
// So both go, after the install that needs them:
//   - releases/prune-build-only-modules.mjs walks what is reachable from
//     programs/server/package.json without those two, and removes the rest - 83
//     of 120 packages, verified by booting the pruned bundle.
//   - the Dockerfile deletes npm and npx in its cleanup step.
//
// This suite pins that both still happen, in the image AND in every .zip.

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const repoRoot = path.resolve(__dirname, '..');
const read = f => fs.readFileSync(path.join(repoRoot, f), 'utf8');
const dockerfile = read('Dockerfile');
const workflow = read('.github/workflows/release-all.yml');
const installNode = read('releases/install-node-for-arch.sh');
const pruner = read('releases/prune-build-only-modules.mjs');

let passed = 0;
function test(name, fn) { fn(); passed += 1; console.log('  ok -', name); }

console.log('imageBuildOnlyModules:');

test('the container drops the standalone web server before staging the runtime', () => {
  const drop = dockerfile.indexOf('rm -f bundle/caddy bundle/Caddy-LICENSE.txt');
  assert.ok(drop > dockerfile.indexOf('test -s bundle/node') && drop < dockerfile.indexOf('mv bundle /out/build'));
  assert.doesNotMatch(read('releases/ferretdb/wekan-entrypoint.mjs'), /\bcaddy\b/i);
});

test('native bcrypt rebuilds omit the development tree containing glob 7', () => {
  const replacements = workflow.split('\n').filter(line => line.includes('cd bcrypt &&') && line.includes('npm install'));
  assert.ok(replacements.length && replacements.every(line => line.includes('--omit=dev') && line.includes('--ignore-scripts')));
  for (const file of ['.github/workflows/release-all.yml', 'releases/repack-bundle-for-arch.sh',
    'releases/bsd/build-bundle.sh', 'releases/musl/build-bundle.sh', 'releases/android/build-bundle.sh']) {
    const installs = read(file).split('\n').filter(line => line.includes('npm install') && line.includes('node-addon-api@'));
    assert.ok(installs.length && installs.every(line => line.includes('--omit=dev')), file);
  }
});

test('the pruner exists and is driven by reachability, not by a list', () => {
  // A hardcoded list of 83 package names would be wrong the first time Meteor
  // changed a dev-bundle dependency, and wrong silently.
  assert.ok(/BUILD_ONLY = \['node-gyp', '@mapbox\/node-pre-gyp'\]/.test(pruner),
    'the two build-only roots are named');
  assert.ok(/keep\.add\(name\)/.test(pruner) && /depsOf\(name\)/.test(pruner),
    'and everything else is kept or dropped by walking dependencies from them');
});

test('it never touches the Meteor packages\' own npm dependencies', () => {
  // programs/server/npm/node_modules/meteor/<package>/node_modules is loaded at
  // run time. Only the top level of programs/server/node_modules is pruned.
  assert.ok(/does NOT touch/.test(pruner) && /npm\/node_modules/.test(pruner),
    'the script says so');
  assert.ok(!/rmSync\([^)]*npm[/\\]node_modules/.test(pruner),
    'and removes nothing under npm/node_modules');
});

test('the image installs nothing, so it has no build-only tree to prune', () => {
  // The Docker image used to reinstall programs/server from the .zip and redo
  // its post-processing, under QEMU for six of seven platforms. Since the image
  // is built from the .zip as it was published (Dockerfile stage 1, checked
  // against its .sha256sum), it has nothing to redo: the .zip's own leg in
  // release-all.yml already ran these steps. See tests/dockerImageFromBundle.test.cjs.
  const code = dockerfile.replace(/^\s*#.*$/gm, '');
  assert.ok(!/npm install/.test(code), 'no npm install in the image');
  assert.ok(!/node \/tmp\/prune-build-only-modules\.mjs/.test(code), 'and so nothing to prune');
});

test('the image ships no npm and no npx', () => {
  // They are never put there: no npm tarball is unpacked and no npm is
  // installed, so there is nothing to remove afterwards either.
  const code = dockerfile.replace(/^\s*#.*$/gm, '');
  assert.ok(!/bin\/npm|lib\/node_modules\/npm|npm install -g/.test(code),
    'no npm or npx is installed into the image');
});

test('node itself stays - that is what runs WeKan (negative)', () => {
  // The guard against over-correcting: this is about npm, not about node.
  assert.ok(!/rm -rf [^\n]*\/usr\/local\/bin\/node\b/.test(dockerfile),
    'the node binary is never removed');
  assert.ok(/ln -s "\/usr\/local\/bin\/node" "\/out\/usr\/local\/bin\/nodejs"/.test(dockerfile),
    'and is still linked as nodejs');
});

test('every leg that installs programs/server prunes afterwards', () => {
  // A leg that installs and does not prune ships the tree again in its .zip.
  // `bash "$SRC/releases/npm-retry.sh" npm install` and the unquoted container
  // form; the bcrypt replacements use --ignore-scripts and are not these.
  const installs = workflow.split('\n').flatMap(line =>
    [...line.matchAll(/npm-retry\.sh"? npm install(?: --global npm@[^ &]+)?/g)]
      .filter(match => !match[0].includes('--global npm@') && !line.includes('--ignore-scripts')));
  assert.ok(installs.length >= 6, `expected the per-arch installs, found ${installs.length}`);
  const prunes = (workflow.match(/prune-build-only-modules\.mjs/g) || []).length;
  assert.ok(prunes >= installs.length - 1,
    `${installs.length} bundle installs but only ${prunes} prunes`);
  assert.ok(/prune-build-only-modules\.mjs/.test(installNode),
    'and the extra-arch containers prune in install-node-for-arch.sh');
});

test('the container legs prune INSIDE the container, where node is', () => {
  // /releases is mounted read-only and /bundle read-write; the runner's own node
  // is not what those legs run.
  const arm = workflow.slice(workflow.indexOf('  build-arm64:'), workflow.indexOf('  release:'));
  assert.match(arm, /bash \/releases\/install-node-for-arch\.sh --modules-only/);
  const prune = installNode.indexOf('prune-build-only-modules.mjs');
  assert.ok(prune > 0 && prune < installNode.indexOf('then exit 0; fi', prune));
});

if (process.platform !== 'win32') test('package pruning removes build-only npm symlinks before the Bun ZIP step', () => {
  const { execFileSync } = require('node:child_process');
  const tmp = path.join(repoRoot, '.tools/tmp');
  fs.mkdirSync(tmp, { recursive: true });
  const dir = fs.mkdtempSync(path.join(tmp, 'bun-prune-shims-'));
  try {
    const server = path.join(dir, 'bundle', 'programs', 'server');
    const modules = path.join(server, 'node_modules');
    const bin = path.join(modules, '.bin');
    fs.mkdirSync(bin, { recursive: true });
    fs.writeFileSync(path.join(server, 'package.json'), JSON.stringify({ dependencies: {
      'node-gyp': '*', '@mapbox/node-pre-gyp': '*', runtime: '*',
    } }));
    for (const name of ['node-gyp', '@mapbox/node-pre-gyp', 'runtime']) {
      const pkg = path.join(modules, name);
      fs.mkdirSync(pkg, { recursive: true });
      fs.writeFileSync(path.join(pkg, 'cli.js'), name);
    }
    const shims = { gyp: '../node-gyp/cli.js', 'node-pre-gyp': '../@mapbox/node-pre-gyp/cli.js', runtime: '../runtime/cli.js' };
    for (const [name, target] of Object.entries(shims)) fs.symlinkSync(target, path.join(bin, name));
    fs.writeFileSync(path.join(bin, 'local-shim'), 'keep');
    const prune = path.join(repoRoot, 'releases/prune-build-only-modules.mjs');
    execFileSync(process.execPath, [prune, 'bundle', '--dry-run'], { cwd: dir });
    assert.ok(fs.existsSync(path.join(bin, 'gyp')));
    // An earlier toolchain trim may already have removed the package.
    fs.rmSync(path.join(modules, 'node-gyp'), { recursive: true });
    assert.ok(fs.lstatSync(path.join(bin, 'gyp')).isSymbolicLink());
    execFileSync(process.execPath, [prune, 'bundle'], { cwd: dir });
    assert.deepStrictEqual(fs.readdirSync(bin).sort(), ['local-shim', 'runtime']);
    assert.equal(fs.readFileSync(path.join(bin, 'runtime'), 'utf8'), 'runtime');

    fs.writeFileSync(path.join(dir, 'bundle', '.bun-smoke-ok'), '');
    execFileSync('python3', ['-B', path.join(repoRoot, 'releases/bun/assets.py'), 'package',
      'v13.56', 'linux-arm64'], { cwd: dir });
    assert.ok(fs.existsSync(path.join(dir, 'dist', 'wekan-13.56-bun-linux-arm64.zip.sha256sum')));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

console.log(`\nimageBuildOnlyModules: ${passed} tests passed`);
