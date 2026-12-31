// Generate a private copy so the normal Bun launcher keeps its original loader.
// A literal require outside createResolver (which shadows require) lets Bun
// compile the driver and its static dependencies without --compile-in-place.
import { inputs, loadPath } from './aot-inputs.mjs';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const server = path.resolve(process.argv[2], 'programs/server');
const loader = path.join(server, 'esm-loader.mjs');
const source = readFileSync(loader, 'utf8');
const hook = 'function meteorNpmRequire(name, error) {';
if (source.split(hook).length !== 2) throw new Error('Unexpected Meteor ESM resolver');

const { load } = JSON.parse(readFileSync(path.join(server, 'program.json'), 'utf8'));
const pkg = load.find(item => item.path === 'packages/npm-mongo.js');
if (typeof pkg?.node_modules !== 'string') throw new Error('Missing npm-mongo module directory');
const modules = path.resolve(server, pkg.node_modules);
const driver = createRequire(loader).resolve(path.join(modules, 'mongodb'));
const relative = path.relative(server, driver).split(path.sep).join('/');
const mongoRoot = 'npm/node_modules/meteor/npm-mongo/node_modules/mongodb/';
if (!relative.startsWith(mongoRoot) || !/^[\w./-]+\.js$/.test(relative)) {
  throw new Error('Unexpected npm-mongo driver path: ' + relative);
}

const driverLiteral = JSON.stringify('./' + relative);

// Older JIT archives predate the manifest emitted by bun.yml.
const index = path.join(server, 'aot-inputs.json');
const { requests, globals } = existsSync(index) ? JSON.parse(readFileSync(index)) : inputs(server, load);
const paths = load.map(item => loadPath(item.path));
if (paths.length !== Object.keys(requests).length || paths.some(file => !Array.isArray(requests[file]))) {
  throw new Error('Stale AOT inputs for Meteor load list');
}
const entries = new Set([relative]);
function addFile(resolved) {
  const file = path.relative(server, resolved).split(path.sep).join('/');
  if (!/^(?:npm\/)?node_modules\//.test(file) || !/\.(?:[cm]?js|json)$/.test(file)) return;
  // node-gyp-build locates these native bindings relative to the disk wrapper.
  if (/(?:^|\/)node_modules\/(?:bcrypt|argon2)\//.test(file)) return;
  entries.add(file);
}

function resolveRequest(dir, name) {
  // Meteor email names files directly. Bun enforces the package export map.
  if (name === 'nodemailer/dist/cjs/mail-composer/index.js') name = 'nodemailer/lib/mail-composer';
  if (name === 'nodemailer/dist/cjs/well-known/index.js') name = 'nodemailer/lib/well-known';
  try {
    addFile(createRequire(path.resolve(server, dir, '_v.js')).resolve(name));
    return true;
  } catch (error) {
    if (!['MODULE_NOT_FOUND', 'ERR_PACKAGE_PATH_NOT_EXPORTED'].includes(error.code)) throw error;
    return false;
  }
}

for (const item of load) {
  const dirs = typeof item.node_modules === 'string' ? [item.node_modules] :
    Object.keys(item.node_modules || {}).filter(dir => !item.node_modules[dir].local);
  dirs.push('node_modules');
  for (const name of requests[item.path]) {
    const virtual = name.startsWith('/node_modules/');
    const specifier = virtual ? name.split('/node_modules/').at(-1) : name;
    // The ESM loader looks in the caller's package first. A deferred useNode
    // can run in app context, and package exports can redirect the subpath.
    dirs.some(dir => resolveRequest(dir, specifier));
    if (virtual) {
      resolveRequest('npm/node_modules', specifier);
      const diskPath = path.join(server, 'npm' + name.replaceAll(':', '_'));
      if (existsSync(diskPath)) addFile(diskPath);
    }
  }
}

const loop = 'await import(pathToFileURL(path.join(serverDir, item.path)).href);';
const scan = source.indexOf("  for (const dir of [path.join(serverDir, 'packages'), path.join(serverDir, 'app')])");
const queue = source.indexOf('  // Map core-runtime queue names', scan);
if (scan < 0 || queue < 0 || source.split(loop).length !== 2 || !source.includes('return require(resolved);')) throw new Error('Unexpected Meteor ESM load loop');

// Import from Bun's virtual executable root in Meteor order. An absolute
// file: URL would still load the disk copy even with extra compiler inputs.
const entry = (source.slice(0, scan) + `
  for (const key of ${JSON.stringify(globals)}) {
    if (!(key in globalThis)) globalThis[key] = undefined;
  }
` + source.slice(queue))
  .replace(loop, "await import('./' + item.path);")
  .replaceAll('return require(resolved);', 'return loadNpm(serverDir, resolved, require);')
  .replace('return require(diskPath);', 'return loadNpm(serverDir, diskPath, require);')
  .replace(hook, hook + `
    if (name === 'mongodb' && getCallerPackagePath() === 'packages/npm-mongo.js') {
      const driver = requireDriver();
      if (process.env.WEKAN_AOT_SMOKE === '1') console.log('AOT MongoDB driver loaded');
      return driver;
    }`) + `
function requireDriver() { return require(${driverLiteral}); }
function loadNpm(serverDir, file, fallback) {
  switch (path.relative(serverDir, file).split(path.sep).join('/')) {
${[...entries].map(f => '    case ' + JSON.stringify(f) + ': return require(' + JSON.stringify('./' + f) + ');').join('\n')}
    default: return fallback(file);
  }
}
await boot(path.join(process.cwd(), 'programs', 'server'));
`;
console.error('AOT:', load.length, 'Meteor files and', entries.size, 'npm entry points');
writeFileSync(path.join(server, 'bunaot-entry.mjs'), entry, { flag: 'wx' });
process.stdout.write(['programs/server/' + relative, ...paths].join('\n'));
