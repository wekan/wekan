// Full HTTP and DDP startup against an isolated, empty Mongo-compatible database.
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const bundle = resolve(process.argv[2] || 'bundle');
const embedded = process.argv.includes('--sqlite');
const mongo = embedded ? '' : process.env.BUN_SMOKE_MONGO_URL;
if (!embedded && !mongo) throw new Error('BUN_SMOKE_MONGO_URL must point at an isolated test database');
const port = process.env.BUN_SMOKE_PORT || '3199';
const url = `http://127.0.0.1:${port}`;
const aot = process.argv[3] === '--aot';
const binary = (!embedded && aot ? 'bunaot' : 'bun') + (process.platform === 'win32' ? '.exe' : '');
const args = embedded ? ['start-bun.cjs', ...(aot ? ['--aot'] : [])] : aot ? [] : ['index.mjs'];
const child = spawn(resolve(bundle, binary), args, {
  cwd: bundle,
  env: { ...process.env, WEKAN_AOT_SMOKE: aot ? '1' : '0', MONGO_URL: mongo, MONGO_OPLOG_URL: '', ROOT_URL: url,
    PORT: port, BIND_IP: '127.0.0.1', WRITABLE_PATH: resolve(bundle, '../smoke-data'), DO_NOT_TRACK: '1' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let exited = false;
let output = '';
child.on('error', error => { output += error.message; exited = true; });
child.on('exit', () => { exited = true; });
for (const stream of [child.stdout, child.stderr]) stream.on('data', data => { output += data; process.stdout.write(data); });
try {
  let html;
  for (let attempt = 0; attempt < 120; attempt++) {
    if (exited) throw new Error('Bun exited before HTTP readiness');
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(1000) });
      if (response.ok) { html = await response.text(); break; }
    } catch { /* server is starting */ }
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  if (!html?.includes('__meteor_runtime_config__')) throw new Error('No Meteor HTML response');
  await new Promise((resolve, reject) => {
    const socket = new WebSocket(url.replace('http:', 'ws:') + '/websocket');
    let unsubscribing = false;
    function finish(error) {
      clearTimeout(timer);
      socket.close();
      if (error) reject(error);
      else resolve();
    }
    const timer = setTimeout(() => finish(new Error('DDP subscription timed out')), 30000);
    socket.onopen = () => socket.send(JSON.stringify({ msg: 'connect', version: '1', support: ['1'] }));
    socket.onmessage = event => {
      const message = JSON.parse(event.data);
      if (message.msg === 'connected' && message.session) {
        socket.send(JSON.stringify({ msg: 'sub', id: 'smoke', name: 'accountSettings', params: [] }));
      } else if (message.msg === 'ready' && message.subs.includes('smoke')) {
        unsubscribing = true;
        socket.send(JSON.stringify({ msg: 'unsub', id: 'smoke' }));
      } else if (message.msg === 'nosub' && message.id === 'smoke') {
        if (message.error || !unsubscribing) finish(new Error(message.error?.reason || 'DDP subscription failed'));
        else finish();
      } else if (message.msg === 'failed') {
        finish(new Error('DDP negotiation failed'));
      }
    };
    socket.onerror = () => finish(new Error('DDP WebSocket failed'));
  });
  if (aot && !output.includes('AOT MongoDB driver loaded')) throw new Error('AOT driver was not used');
  if (exited || /ERR_MODULE_NOT_FOUND|Cannot find module|SyntaxError|ReferenceError|ERR_DLOPEN_FAILED|internal AOT error/.test(output)) {
    throw new Error('Runtime error during startup');
  }
  if (process.env.BUN_SMOKE_BROWSER === '1') {
    const browserSmoke = createRequire(import.meta.url)('../../tests/bun-browser-smoke.cjs');
    await browserSmoke(url);
  }
  writeFileSync(resolve(bundle, aot ? '.bunaot-smoke-ok' : '.bun-smoke-ok'), 'HTTP and DDP subscription passed on target.\n');
  console.log('Bun WeKan HTTP and DDP smoke passed');
} finally {
  child.kill();
  const stop = setTimeout(() => child.kill('SIGKILL'), 5000);
  stop.unref();
}
