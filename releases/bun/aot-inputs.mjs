// Run on the shared ESM build, before native dependencies are rebuilt. Keep
// package-local requests separate until they can be resolved on the target.
import { readFileSync, writeFileSync } from 'node:fs';
import { isBuiltin } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export function loadPath(file) {
  if (typeof file !== 'string' || !/^(app|packages)\/[\w.@+-]+\.js$/.test(file)) {
    throw new Error('Unexpected Meteor load path: ' + file);
  }
  return file;
}

export function inputs(server, load) {
  const globals = new Set();
  const requests = {};
  for (const item of load) {
    const file = loadPath(item.path);
    const source = readFileSync(path.join(server, file), 'utf8');
    // Match the ESM loader's global declarations without rereading the JS at boot.
    for (const match of source.matchAll(/^(\w+)\s*=\s*Package/gm)) globals.add(match[1]);
    const names = new Set();
    for (const [, name] of source.matchAll(/\b(?:Npm\.require|npmRequire|require)\(\s*['"]([@\w./+-]+)['"]\s*\)/g)) {
      if (!isBuiltin(name) && !name.startsWith('.') && !name.startsWith('meteor/')) names.add(name);
    }
    // Meteor writes module.useNode() stubs with their resolved virtual path
    // in the linker header, including subpaths and namespaced packages.
    for (const [, file] of source.matchAll(/^\/\/ (node_modules\/[^\s]+)\s+\/\/[^\n]*\n(?:[^\n]*\n){0,4}?module\.useNode\(\)/gm)) {
      names.add('/' + file);
    }
    requests[item.path] = [...names];
  }
  return { globals: [...globals], requests };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const server = path.resolve(process.argv[2], 'programs/server');
  const { load } = JSON.parse(readFileSync(path.join(server, 'program.json')));
  const manifest = inputs(server, load);
  writeFileSync(path.join(server, 'aot-inputs.json'), JSON.stringify(manifest) + '\n');
  console.log('AOT inputs:', load.length, 'Meteor files,', Object.values(manifest.requests).flat().length, 'npm requests');
}
