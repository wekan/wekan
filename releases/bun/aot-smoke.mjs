import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { mongoProbe } from './windows-mongo-probe.mjs';

const bundle = resolve(process.argv[2] || 'bundle');
const executable = resolve(bundle, process.platform === 'win32' ? 'bunaot.exe' : 'bunaot');
let handshake = false;
const probe = process.platform === 'win32' ? await mongoProbe(() => {
  handshake = true;
  child.kill();
}) : null;
// The startup check requires an existing writable directory even when
// probing only database selection. Never use a deployer's data directory.
const scratch = mkdtempSync(resolve(bundle, '.aot-smoke-'));
process.once('exit', () => rmSync(scratch, { recursive: true, force: true }));
const child = spawn(executable, [], {
  cwd: bundle,
  env: {
    ...process.env,
    WRITABLE_PATH: scratch,
    WEKAN_AOT_SMOKE: '1',
    MONGO_URL: `mongodb://127.0.0.1:${probe?.port ?? 1}/bun_aot_smoke?serverSelectionTimeoutMS=3000`,
    MONGO_OPLOG_URL: '',
    ROOT_URL: 'http://127.0.0.1:3000',
    PORT: '3000',
    BIND_IP: '127.0.0.1',
    DO_NOT_TRACK: '1',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});

let output = '';
let finished = false;
let timedOut = false;
const timer = setTimeout(() => {
  console.error('Bun AOT did not reach database selection within 60 seconds');
  timedOut = true;
  child.kill('SIGKILL');
}, 60000);

function collect(stream) {
  stream.on('data', data => {
    output += data;
    if (!probe && /MongoServerSelectionError|ECONNREFUSED.*127\.0\.0\.1:1/.test(output)) {
      child.kill();
    }
  });
}

collect(child.stdout);
collect(child.stderr);
child.on('error', error => {
  clearTimeout(timer);
  throw error;
});
child.on('close', () => {
  probe?.close();
  if (finished) return;
  finished = true;
  clearTimeout(timer);
  if (!output.includes('AOT MongoDB driver loaded') ||
      !(probe ? handshake : /MongoServerSelectionError|ECONNREFUSED.*127\.0\.0\.1:1/.test(output)) ||
      /Cannot find module|ERR_MODULE_NOT_FOUND|SyntaxError|ReferenceError|TypeError|ERR_DLOPEN_FAILED|internal AOT error/.test(output) ||
      timedOut) {
    for (const line of output.split(/\r?\n/)) console.error(`[bunaot smoke] ${line}`);
    console.error('Bun AOT executable did not load WeKan up to the expected database connection.');
    process.exitCode = 1;
    return;
  }
  console.log('Bun AOT executable loaded WeKan up to the expected unavailable database.');
  writeFileSync(resolve(bundle, '.bunaot-smoke-ok'), 'AOT startup reached database selection.\n');
});
