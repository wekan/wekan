#!/usr/bin/env node
// npm 12 rejects URL dependencies by default. Meteor's server bundle declares
// its commit-pinned source-map-support tarball directly; allow only root URLs.
import { readFileSync, writeFileSync, existsSync, chmodSync, statSync, accessSync, constants } from 'node:fs';
import { resolve, join, relative, isAbsolute } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isBelow } from './bump-bundle-node-gyp.mjs';

const securityMinimums = JSON.parse(readFileSync(new URL('./bundle-npm-security-bumps.json', import.meta.url), 'utf8')).minimums;

// Meteor writes some bundle files read-only. Only the OWNER may chmod, so a
// build whose user does not own the bundle - Termux's system user on the
// runner's bind mount, which the workflow made writable for everyone with
// `chmod -R a+rwX` - failed with EPERM at the chmod although the write itself
// would have worked. Change the mode only when the file is not writable yet.
export function makeWritable(file) {
  try {
    accessSync(file, constants.W_OK);
    return;
  } catch {
    chmodSync(file, statSync(file).mode | 0o200);
  }
}

export function prepareBundleNpm(bundle) {
  const server = join(bundle, 'programs/server');
  const serverManifest = join(server, 'package.json');
  const pkg = JSON.parse(readFileSync(serverManifest, 'utf8'));
  if (pkg.name !== 'meteor-dev-bundle') throw new Error('Expected a Meteor server bundle');
  const remote = Object.entries({ ...pkg.dependencies, ...pkg.devDependencies })
    .filter(([, value]) => /^https?:/.test(value));
  for (const [name, value] of remote) {
    if (name !== 'source-map-support' ||
        !/^https:\/\/github\.com\/meteor\/node-source-map-support\/tarball\/[a-f0-9]{40}$/.test(value)) {
      throw new Error(`Review unexpected bundle URL dependency: ${name}`);
    }
  }
  let changed = false;
  for (const name of ['underscore', 'semver']) {
    const current = pkg.dependencies?.[name];
    if (!/^\d+\.\d+\.\d+$/.test(current)) continue;
    const minimum = securityMinimums[`${name}@${current.split('.')[0]}`] ?? securityMinimums[name];
    if (minimum && isBelow(current, minimum)) {
      pkg.dependencies[name] = minimum;
      changed = true;
    }
  }
  // This node-pre-gyp release still declares tar 7, whose latest version
  // is affected. Its package and install commands use tar.create/extract.
  const preGyp = '@mapbox/node-pre-gyp@2.0.3';
  const tarOverride = pkg.overrides?.[preGyp];
  if (pkg.dependencies?.['@mapbox/node-pre-gyp'] === '2.0.3' &&
      (tarOverride === undefined || (tarOverride && typeof tarOverride === 'object' && tarOverride.tar === undefined))) {
    (pkg.overrides ||= {})[preGyp] = { ...tarOverride, tar: '8.1.8' };
    changed = true;
  }
  if (changed) {
    makeWritable(serverManifest);
    writeFileSync(serverManifest, JSON.stringify(pkg, null, 2) + '\n');
  }
  // Meteor passes a node-pre-gyp option to npm itself. npm 12 rejects that
  // unknown CLI option before rebuilding anything. Keep npm rebuild and its
  // lifecycle scripts; remove only Meteor's obsolete default argument.
  const rebuildFile = join(server, 'npm-rebuild-args.js');
  if (existsSync(rebuildFile)) {
    const before = readFileSync(rebuildFile, 'utf8');
    const after = before.replace(
      /var args = \["rebuild",\s*(?:\/\/[^\n]*\n\s*)*"--update-binary"\];/,
      '// npm 12 accepts npm options only; native install scripts still run.\nvar args = ["rebuild"];',
    );
    if (after.includes('"--update-binary"') || after.includes("'--update-binary'")) {
      throw new Error('Review unexpected Meteor npm rebuild arguments');
    }
    if (after !== before) {
      makeWritable(rebuildFile);
      writeFileSync(rebuildFile, after);
      changed = true;
    }
  }
  const rebuildsFile = join(server, 'npm-rebuilds.json');
  const directories = existsSync(rebuildsFile)
    ? JSON.parse(readFileSync(rebuildsFile, 'utf8')) : [];
  if (!Array.isArray(directories)) throw new Error('Invalid Meteor rebuild directories');
  for (const directory of directories) {
    if (typeof directory !== 'string' || isAbsolute(directory) ||
        relative(server, resolve(server, directory)).split(/[\\/]/).includes('..')) {
      throw new Error('Invalid Meteor rebuild directory');
    }
  }
  // npm 12 requires project policies in package.json. Using allow-scripts in
  // .npmrc leaks into the nested rebuild as a forbidden npm_config environment
  // override. Only these reviewed runtime installers need lifecycle execution.
  if (existsSync(rebuildsFile)) {
    for (const directory of new Set([server, ...directories.map(dir => resolve(server, dir))])) {
      const manifest = join(directory, 'package.json');
      const data = existsSync(manifest) ? JSON.parse(readFileSync(manifest, 'utf8')) : { private: true };
      const policy = { argon2: true, bcrypt: true, 'useragent-ng': true };
      // npm 12 applies allowScripts to the project's DEPENDENCIES only. A
      // package that is installed but not declared is "extraneous", and its
      // install script stays blocked whatever allowScripts says - so argon2
      // and bcrypt were never compiled by Meteor's npm rebuild. Prebuilds hid
      // it on Linux, macOS and Windows; Android has none, and its bundles did
      // not start: "No native build was found for platform=android ...
      // loaded from: .../accounts-password/node_modules/argon2". Declare each
      // reviewed installer this directory has installed, at that version.
      const declared = { ...data.dependencies, ...data.optionalDependencies };
      const dependencies = { ...data.dependencies };
      for (const name of Object.keys(policy)) {
        const installed = join(directory, 'node_modules', name, 'package.json');
        if (declared[name] || !existsSync(installed)) continue;
        dependencies[name] = JSON.parse(readFileSync(installed, 'utf8')).version;
      }
      const sameDependencies = JSON.stringify(dependencies) === JSON.stringify(data.dependencies || {});
      if (JSON.stringify(data.allowScripts) !== JSON.stringify(policy) || !sameDependencies) {
        data.allowScripts = policy;
        if (!sameDependencies) data.dependencies = dependencies;
        if (existsSync(manifest)) makeWritable(manifest);
        writeFileSync(manifest, JSON.stringify(data, null, 2) + '\n');
        changed = true;
      }
    }
  }
  if (!remote.length) return changed;
  const file = join(server, '.npmrc');
  const before = existsSync(file) ? readFileSync(file, 'utf8') : '';
  const lines = before.split(/\r?\n/).filter(line => !/^\s*allow-remote\s*=/.test(line));
  while (lines.at(-1) === '') lines.pop();
  const after = lines.concat('allow-remote=root', '').join('\n');
  if (before !== after) {
    writeFileSync(file, after);
    changed = true;
  }
  return changed;
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const changed = prepareBundleNpm(resolve(process.argv[2] || '.build/bundle'));
    console.log('prepare-bundle-npm: ' + (changed ? 'updated bundle npm compatibility' : 'configuration ready'));
  } catch (error) {
    console.error('::error::' + error.message);
    process.exitCode = 1;
  }
}
