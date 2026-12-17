// Read-only comparison of selected recovery packages and their checksum files.
// node releases/verify-recovery-assets.mjs v13.56 .tools/recovery/v13.56-loong64/*-single-file
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

async function digest(path, algorithm) {
  const hash = createHash(algorithm);
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}

export async function verifyRecoveryAssets(tag, paths, request = fetch) {
  if (!/^v\d+\.\d+$/.test(tag) || !paths.length) throw Error('Supply a release tag and primary package paths');
  const staged = new Map();
  for (const path of paths) {
    const name = basename(path);
    if (!name.split(/[-_]/).includes(tag.slice(1)) || staged.has(name) || /sum$/.test(name) ||
        !(await stat(path)).size) throw Error('Invalid or duplicate recovery package: ' + name);
    const algorithms = /\.(AppImage|flatpak)$/.test(name) ? ['sha256', 'md5'] : ['sha256'];
    for (const algorithm of algorithms) {
      const suffix = '.' + algorithm + 'sum';
      const checksum = await readFile(path + suffix);
      const actual = await digest(path, algorithm);
      if (![actual + '  ' + name, actual + ' *' + name].includes(checksum.toString('utf8').trimEnd())) {
        throw Error('Invalid checksum or filename: ' + name + suffix);
      }
      // The SBOM has a local recovery checksum but ships as JSON alone.
      if (name !== 'wekan-' + tag.slice(1) + '-sbom.cdx.json') {
        staged.set(name + suffix, createHash('sha256').update(checksum).digest('hex'));
      }
      if (algorithm === 'sha256') staged.set(name, actual);
    }
  }
  const response = await request('https://api.github.com/repos/wekan/wekan/releases/tags/' + tag,
    { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw Error('GitHub release lookup failed: HTTP ' + response.status);
  const release = await response.json();
  if (release.tag_name !== tag || release.draft !== false || !Array.isArray(release.assets)) throw Error('Invalid release inventory');
  const errors = [];
  for (const [name, hash] of staged) {
    const matches = release.assets.filter(asset => asset.name === name);
    if (!matches.length) errors.push('Missing: ' + name);
    else if (matches.length !== 1 || matches[0].state !== 'uploaded' || !matches[0].digest) {
      errors.push('Unverified: ' + name);
    } else if (matches[0].digest !== 'sha256:' + hash) errors.push('Different: ' + name);
  }
  return errors;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [tag, ...paths] = process.argv.slice(2);
  try {
    const errors = await verifyRecoveryAssets(tag, paths);
    for (const error of errors) console.error(error);
    console.log(tag, paths.length, 'packages checked,', errors.length, 'package or checksum discrepancies');
    if (errors.length) process.exitCode = 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
