// The Bun single-file WeKan (docs/Platforms/Single-File.md, "Bun single
// files"). releases/single-file/bun/build.mjs compiles this with that
// platform's own Bun as the executable and the platform's published Bun bundle
// ZIP embedded in it, normally without the redundant runtime.
//
// On start it extracts the bundle once, into a cache directory named after the
// version, the target and the archive's hash, and then runs the bundle's
// index.mjs with ITSELF as Bun (BUN_BE_BUN=1) - the bundle's own bun binary is
// not extracted, because this executable is that binary. Everything after the
// first start is as fast as the unpacked bundle.
//
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import payload from './payload/bundle.zip' with { type: 'file' };
import meta from './payload/meta.json' with { type: 'json' };
import linkDesktopGdk from './desktopGdk.cjs';
import { extractZip } from './unzip.mjs';

export function cacheRoot(env = process.env, platform = process.platform, home = os.homedir()) {
  if (env.WEKAN_SINGLE_FILE_CACHE) return env.WEKAN_SINGLE_FILE_CACHE;
  if (platform === 'win32') return path.join(env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'), 'wekan', 'single-file');
  if (platform === 'darwin') return path.join(home, 'Library', 'Caches', 'wekan', 'single-file');
  return path.join(env.XDG_CACHE_HOME || path.join(home, '.cache'), 'wekan', 'single-file');
}

export function bundleDirName(info) {
  return `${info.version}-bun-${info.target}-${String(info.sha256).slice(0, 12)}`;
}

async function ensureExtracted(dir) {
  const done = path.join(dir, '.extracted');
  if (fs.existsSync(done)) return;
  const tmp = `${dir}.tmp-${process.pid}`;
  fs.rmSync(tmp, { recursive: true, force: true });
  const zip = Buffer.from(await Bun.file(payload).arrayBuffer());
  // The bundle's own Bun is this executable.
  const files = extractZip(zip, tmp, { strip: meta.strip, skip: rel => rel === 'bun' || rel === 'bun.exe' });
  linkDesktopGdk(tmp);
  fs.writeFileSync(path.join(tmp, '.extracted'), JSON.stringify({ ...meta, files }));
  try {
    fs.renameSync(tmp, dir);
  } catch (error) {
    // Another start extracted it first: use that one.
    fs.rmSync(tmp, { recursive: true, force: true });
    if (!fs.existsSync(done)) throw error;
  }
}

async function main(argv) {
  if (argv[0] === '--version') {
    console.log(`WeKan ${meta.version} (Bun single file, ${meta.target})`);
    return 0;
  }
  const dir = path.join(cacheRoot(), bundleDirName(meta));
  await ensureExtracted(dir);
  if (argv[0] === '--extract-only') {
    console.log(dir);
    return 0;
  }
  const data = process.env.WRITABLE_PATH || path.join(path.dirname(process.execPath), 'wekan-files');
  const dashboard = path.join(dir, process.platform === 'win32' ? 'WeKanDesktop.exe' : 'WeKanDesktop');
  const hasDisplay = process.platform === 'win32' || process.platform === 'darwin' || process.env.DISPLAY;
  const autoStart = !argv.length && !process.env.WEKAN_NO_UI && hasDisplay && fs.existsSync(dashboard);
  const desktop = autoStart || ['--settings', '--desktop'].includes(argv[0]);
  if (argv[0] === '--server') argv.shift();
  const args = desktop ? (autoStart ? ['--start'] : []) : [path.join(dir, 'start-bun.cjs'), ...argv];
  const child = spawn(desktop ? dashboard : process.execPath, args, {
    cwd: dir,
    stdio: 'inherit',
    env: {
      ...process.env, BUN_BE_BUN: '1', WEKAN_BUN_RUNTIME: process.execPath, WRITABLE_PATH: path.resolve(data),
      WEKAN_PACKAGING: process.env.WEKAN_PACKAGING?.trim() ||
        `wekan-${meta.version}-bun-${meta.target}-single-file${meta.target.startsWith('windows-') ? '.exe' : ''}`,
    },
  });
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
    process.on(signal, () => child.kill(signal));
  }
  return await new Promise((resolve, reject) => child.on('error', reject).on('exit', (code, signal) => resolve(signal ? 1 : code ?? 1)));
}

if (import.meta.main) {
  process.exitCode = await main(process.argv.slice(2));
}
