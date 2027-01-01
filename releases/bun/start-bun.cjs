'use strict';

// Shared by the JIT, AOT and extracted single-file distributions.
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const { spawn } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');

function socket(port) {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      const selected = server.address().port;
      server.close(() => resolve(selected));
    });
  });
}

function ready(port) {
  return new Promise(resolve => {
    const probe = net.connect(port, '127.0.0.1');
    function done(ok) { probe.destroy(); resolve(ok); }
    probe.once('connect', () => done(true));
    probe.once('error', () => done(false));
    probe.setTimeout(500, () => done(false));
  });
}

async function main(args) {
  const env = { ...process.env };
  const suffix = process.platform === 'win32' ? '.exe' : '';
  const aot = args[0] === '--aot';
  if (aot) args.shift();
  if (['--settings', '--desktop'].includes(args[0])) {
    const desktop = 'WeKanDesktop' + suffix;
    const directory = !fs.existsSync(path.join(__dirname, desktop)) &&
      fs.existsSync(path.join(__dirname, '..', 'scripts')) ? path.dirname(__dirname) : __dirname;
    const gui = spawn(path.join(directory, desktop), [], { stdio: 'inherit' });
    gui.on('error', error => { console.error(error.message); process.exitCode = 1; });
    gui.on('exit', code => { process.exitCode = code ?? 1; });
    return;
  }
  env.WRITABLE_PATH = path.resolve(env.WRITABLE_PATH || path.join(__dirname, 'data'));
  const settingsFile = path.join(env.WRITABLE_PATH, 'settings.json');
  const settings = fs.existsSync(settingsFile) ? JSON.parse(fs.readFileSync(settingsFile, 'utf8')) : {};
  env.PORT ||= String(settings.port || 3000);
  const useLocalUrl = !env.ROOT_URL && !settings.rootURL;
  env.ROOT_URL ||= settings.rootURL || 'http://localhost:' + env.PORT;
  env.WITH_API ||= 'true';
  const children = new Set();
  let stopped = false;
  function stop(code) {
    if (stopped) return;
    stopped = true;
    process.exitCode = code;
    for (const child of children) child.kill('SIGTERM');
  }
  function launch(file, argv, database = false) {
    const child = spawn(file, argv, { cwd: __dirname, env, stdio: 'inherit', windowsHide: true });
    children.add(child);
    child.once('error', error => { children.delete(child); console.error(error.message); stop(1); });
    child.once('exit', code => { children.delete(child); stop(database ? 1 : code ?? 1); });
  }
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => stop(0));
  try {
    if (!env.MONGO_URL) {
      const files = ['wekan-files', 'files'].includes(path.basename(env.WRITABLE_PATH)) ?
        env.WRITABLE_PATH : path.join(env.WRITABLE_PATH, 'files');
      const db = path.resolve(env.FERRETDB_SQLITE_DIR || path.join(files, 'db'));
      env.WEKAN_LOCAL_SQLITE_DIR = db;
      // The application directory can be read-only or shared by several instances.
      env.FERRETDB_STATE_DIR ||= db;
      fs.mkdirSync(db, { recursive: true, mode: 0o700 });
      const port = await socket(0);
      if (stopped) return;
      const addr = '127.0.0.1:' + port;
      launch(path.join(__dirname, 'ferretdb' + suffix), [
        '--handler=sqlite', '--sqlite-url=file:' + db.replaceAll('\\', '/') + '/',
        '--listen-addr=' + addr, '--debug-addr=-', '--telemetry=disable', '--log-level=error',
      ], true);
      const deadline = Date.now() + 30000;
      while (!stopped && !(await ready(port))) {
        if (Date.now() > deadline) throw new Error('Timed out waiting for bundled FerretDB');
        await delay(100);
      }
      env.MONGO_URL = 'mongodb://' + addr + '/wekan';
      delete env.MONGO_OPLOG_URL;
      env.METEOR_REACTIVITY_ORDER = env.DEFAULT_METEOR_REACTIVITY_ORDER = 'polling';
    }
    if (stopped) return;
    // Only display a URL built here. Configured URLs may contain secrets.
    if (useLocalUrl && /^\d{1,5}$/.test(env.PORT)) {
      console.log('Open: http://localhost:' + Number(env.PORT));
    } else {
      console.log('Starting WeKan');
    }
    if (aot) launch(path.join(__dirname, 'bunaot' + suffix), args);
    else launch(process.execPath, ['index.mjs', ...args]);
  } catch (error) {
    stop(1);
    throw error;
  }
}

main(process.argv.slice(2)).catch(error => { console.error(error.message); process.exitCode = 1; });
