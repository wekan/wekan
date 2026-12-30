// Keep the logical asset names (and browser hashes) unchanged. Only the
// physical paths in the AOT grain's Meteor asset table point to gzip files.
import { renameSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';

const server = join(process.argv[2], 'programs/server');
const manifest = join(server, 'program.json');
const program = JSON.parse(readFileSync(manifest));
const packed = new Set();
for (const { assets = {} } of program.load) {
  for (const [name, relative] of Object.entries(assets)) {
    if (!/^build-assets\/i18n\/[0-9a-f]{20}\.json$/.test(name)) continue;
    if (relative !== 'assets/app/' + name) throw new Error('Unexpected dictionary path ' + relative);
    if (!packed.has(relative)) {
      const file = join(server, relative);
      writeFileSync(file + '.gz', gzipSync(readFileSync(file)), { flag: 'wx' });
      unlinkSync(file);
      packed.add(relative);
    }
    assets[name] = relative + '.gz';
  }
}
if (!packed.size) throw new Error('No Sandstorm translation assets found');
// Meteor can leave program.json read-only.
writeFileSync(manifest + '.new', JSON.stringify(program), { flag: 'wx' });
renameSync(manifest + '.new', manifest);
console.log('Compressed %d Sandstorm dictionaries', packed.size);
