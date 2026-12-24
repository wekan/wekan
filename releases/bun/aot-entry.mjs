// Generate a private copy so the normal Bun launcher keeps its original loader.
// A literal require outside createResolver (which shadows require) lets Bun
// compile the driver and its static dependencies without --compile-in-place.
import { readFileSync, writeFileSync } from 'node:fs';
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
if (!relative.startsWith('npm/node_modules/meteor/npm-mongo/node_modules/mongodb/')) {
  throw new Error('Unexpected npm-mongo driver path: ' + relative);
}

const entry = source.replace(hook, hook + `
    if (name === 'mongodb' && getCallerPackagePath() === 'packages/npm-mongo.js') {
      return compiledMongo();
    }`) + `
function compiledMongo() {
  const driver = require(${JSON.stringify('./' + relative)});
  if (process.env.WEKAN_AOT_SMOKE === '1') console.log('AOT MongoDB driver loaded');
  return driver;
}
await boot(path.join(process.cwd(), 'programs', 'server'));
`;
writeFileSync(path.join(server, 'bunaot-entry.mjs'), entry, { flag: 'wx' });
process.stdout.write('programs/server/' + relative);
