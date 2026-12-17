// npm's .dev selector can also match packages reached through production
// edges. Remove only dev-only lock entries before npm builds its graph.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export function productionInputs(manifest, lock) {
  if (lock.lockfileVersion !== 3 || manifest.name !== lock.packages[''].name ||
      manifest.version !== lock.packages[''].version) throw Error('Mismatched package and lockfile');
  const { devDependencies, ...pkg } = manifest;
  const packages = Object.fromEntries(Object.entries(lock.packages)
    .filter(([, entry]) => !entry.dev)
    .map(([path, { devDependencies, ...entry }]) => [path, entry]));
  return { pkg, lock: { ...lock, packages } };
}

export function verifyGraph(bom, { pkg, lock }) {
  const root = pkg.name + '@' + pkg.version;
  if (bom.bomFormat !== 'CycloneDX' || bom.metadata.component['bom-ref'] !== root) throw Error('Wrong SBOM root');
  const refs = new Set(bom.components.map(component => component['bom-ref']));
  const graph = new Map(bom.dependencies.map(row => [row.ref, row.dependsOn]));
  if (refs.size !== bom.components.length || graph.size !== bom.dependencies.length ||
      refs.has(root) || graph.size !== refs.size + 1) throw Error('Invalid SBOM graph');
  const expected = new Set();
  for (const [path, entry] of Object.entries(lock.packages)) {
    if (!path || entry.link) continue;
    const name = entry.name || path.split('node_modules/').at(-1);
    expected.add(name + '@' + entry.version);
  }
  for (const ref of expected) if (!refs.has(ref)) throw Error('Missing component ' + ref);
  for (const ref of refs) if (!expected.has(ref)) throw Error('Unexpected component ' + ref);
  const seen = new Set([root]);
  for (const ref of seen) {
    if (!graph.has(ref)) throw Error('Missing dependency row ' + ref);
    for (const child of graph.get(ref)) {
      if (!refs.has(child)) throw Error('Unknown dependency ' + child);
      seen.add(child);
    }
  }
  if (seen.size !== graph.size) throw Error('Unreachable SBOM component');
  for (const name of Object.keys({ ...pkg.dependencies, ...pkg.optionalDependencies })) {
    const entry = lock.packages['node_modules/' + name];
    const target = entry?.link ? lock.packages[entry.resolved] : entry;
    if (!target || !graph.get(root).includes((target.name || name) + '@' + target.version)) {
      throw Error('Missing direct dependency ' + name);
    }
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const read = file => JSON.parse(readFileSync(file, 'utf8'));
  const inputs = productionInputs(read('package.json'), read('package-lock.json'));
  const tmp = resolve('.tools/tmp');
  mkdirSync(tmp, { recursive: true });
  const cwd = mkdtempSync(join(tmp, 'production-sbom-'));
  try {
    writeFileSync(join(cwd, 'package.json'), JSON.stringify(inputs.pkg));
    writeFileSync(join(cwd, 'package-lock.json'), JSON.stringify(inputs.lock));
    const data = execFileSync('npm', ['sbom', '--sbom-format', 'cyclonedx', '--package-lock-only', '--omit', 'dev'], {
      cwd, env: { ...process.env, TMPDIR: cwd, npm_config_offline: 'true' }, maxBuffer: 32 * 1024 * 1024,
    });
    verifyGraph(JSON.parse(data), inputs);
    process.stdout.write(data);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}
