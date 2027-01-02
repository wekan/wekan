'use strict';

const { spawn, spawnSync } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const http = require('node:http');
const fs = require('node:fs');
const { isIP } = require('node:net');
const os = require('node:os');
const path = require('node:path');
const updates = require('./standalone-updates.cjs');

const databases = {
  sqlite: ['sqlite', 'SQLite (embedded)', 'Uses the WeKan data directory'],
  postgresql: ['postgresql', 'PostgreSQL', 'postgres://USER:PASSWORD@db.example.org:5432/ferretdb'],
  pgrust: ['postgresql', 'pgrust', 'postgres://USER:PASSWORD@127.0.0.1:5432/ferretdb'],
  yugabyte: ['postgresql', 'YugabyteDB YSQL', 'postgres://USER:PASSWORD@db.example.org:5433/ferretdb'],
  mysql: ['mysql', 'MySQL', 'mysql://USER:PASSWORD@db.example.org:3306/ferretdb?tls=true'],
  mariadb: ['mysql', 'MariaDB', 'mysql://USER:PASSWORD@db.example.org:3306/ferretdb?tls=true'],
  percona: ['mysql', 'Percona Server', 'mysql://USER:PASSWORD@db.example.org:3306/ferretdb?tls=true'],
  tidb: ['mysql', 'TiDB', 'mysql://USER:PASSWORD@db.example.org:4000/ferretdb?tls=true'],
  dolt: ['mysql', 'Dolt', 'mysql://USER:PASSWORD@db.example.org:3306/ferretdb'],
  hana: ['hana', 'SAP HANA Document Store', 'hdb://USER:PASSWORD@db.example.org:39017?databaseName=HXE'],
  'hana-sql': ['hana-sql', 'SAP HANA SQL tables', 'hdb://USER:PASSWORD@db.example.org:39017?databaseName=HXE'],
  oracle: ['oracle', 'Oracle Database', 'oracle://USER:PASSWORD@db.example.org:1521/FREEPDB1'],
  sqlserver: ['sqlserver', 'Microsoft SQL Server', 'sqlserver://USER:PASSWORD@db.example.org:1433?database=ferretdb&encrypt=true'],
  firebird: ['firebird', 'Firebird', 'firebird://USER:PASSWORD@db.example.org:3050/var/lib/firebird/data/ferretdb.fdb'],
  turso: ['turso', 'Turso Database (embedded)', 'file:wekan-turso.db'],
  duckdb: ['duckdb', 'DuckDB (embedded)', 'file:wekan.duckdb'],
  libsql: ['libsql', 'libSQL Server', 'libsql://db.example.org:8080'],
  'turso-cloud': ['turso-cloud', 'Turso Cloud', 'libsql://DATABASE-ORG.turso.io'],
};

function bundleDirectory() {
  const app = path.join(__dirname, 'bundle');
  return fs.existsSync(path.join(app, 'start-wekan.sh')) ? app : __dirname;
}

function availableHandlers(directory = bundleDirectory(), launcher = path.join(directory, process.platform === 'win32' ? 'ferretdb.exe' : 'ferretdb')) {
  const help = spawnSync(launcher, ['--help'], { encoding: 'utf8', windowsHide: true, timeout: 5000 });
  const list = /Backend handler:([\s\S]*?)\(\$FERRETDB_HANDLER\)/.exec(help.stdout || '');
  return new Set(list ? Array.from(list[1].matchAll(/'([a-z-]+)'/g), m => m[1]) : ['sqlite']);
}

function databaseNames(handlers) {
  return Object.keys(databases).filter(id => handlers.has(databases[id][0]));
}

function databaseEnvironment(settings) {
  const name = settings.database || 'sqlite';
  if (!Object.hasOwn(databases, name)) throw new Error('Unsupported FerretDB backend.');
  const [handler] = databases[name];
  if (handler === 'sqlite') return {};
  if (!settings.connection || /[\r\n\0]/.test(settings.connection)) {
    throw new Error('Enter a connection URL or database path for the selected backend.');
  }
  const config = {
    FERRETDB_HANDLER: handler,
    [`FERRETDB_${handler.toUpperCase().replace(/-/g, '_')}_URL`]: settings.connection,
  };
  if (handler === 'libsql' && settings.databaseToken) {
    config.FERRETDB_LIBSQL_AUTH_TOKEN = settings.databaseToken;
  }
  if (handler === 'turso-cloud') {
    if (!settings.databaseToken && !process.env.FERRETDB_TURSO_CLOUD_AUTH_TOKEN) {
      throw new Error('Turso Cloud needs an authentication token.');
    }
    if (settings.databaseToken) config.FERRETDB_TURSO_CLOUD_AUTH_TOKEN = settings.databaseToken;
  }
  return config;
}

function readSettings(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return {};
    throw error;
  }
}

function getConfiguration(settings, env, data) {
  const port = Number(env.PORT ?? settings.port ?? 8080);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid WeKan port.');
  const rootURL = env.ROOT_URL || settings.rootURL || `http://localhost:${port}`;
  const root = new URL(rootURL);
  if (!['http:', 'https:'].includes(root.protocol) || root.username || root.password ||
      root.search || root.hash) throw new Error('Invalid WeKan public URL.');

  const https = env.WEKAN_HTTPS || settings.https || 'off';
  if (!['off', 'local', 'public'].includes(https)) throw new Error('Invalid HTTPS mode.');
  if (https === 'off') return { port, rootURL };
  const host = root.hostname.replace(/^\[|\]$/g, '');
  const httpsPort = Number(root.port || 443);
  if (root.protocol !== 'https:' || root.pathname !== '/' || httpsPort === port || httpsPort < 1) {
    throw new Error('Caddy needs a bare HTTPS URL and a separate HTTPS port.');
  }
  const local = https === 'local';
  const loopback = ['localhost', '127.0.0.1', '::1'];
  if (local && !loopback.includes(host)) throw new Error('Local HTTPS requires a loopback hostname.');
  if (!local && (httpsPort !== 443 || isIP(host) || !host.includes('.') ||
      host.endsWith('.localhost'))) throw new Error('Public HTTPS requires a DNS hostname on port 443.');

  let listen = [`:${httpsPort}`];
  if (local) {
    const addresses = host === 'localhost' ? ['127.0.0.1', '[::1]'] : [root.hostname];
    listen = addresses.map(address => `${address}:${httpsPort}`);
  }
  const http = {
    https_port: httpsPort,
    servers: {
      wekan: {
        listen,
        automatic_https: { disable_redirects: local },
        tls_connection_policies: [{}],
        routes: [{
          match: [{ host: [host] }],
          handle: [{ handler: 'reverse_proxy', upstreams: [{ dial: `127.0.0.1:${port}` }] }],
        }],
      },
    },
  };
  const apps = { http };
  if (local) {
    apps.pki = { certificate_authorities: { local: { install_trust: false } } };
    apps.tls = { automation: { policies: [{ subjects: [host], issuers: [{ module: 'internal' }] }] } };
  }
  return {
    port,
    rootURL,
    caddy: {
      admin: { disabled: true },
      storage: { module: 'file_system', root: path.join(data, 'caddy') },
      apps,
    },
  };
}

function dataPath() {
  if (process.env.WRITABLE_PATH) return path.resolve(process.env.WRITABLE_PATH);
  const fallback = process.platform === 'darwin' && fs.existsSync(path.join(__dirname, 'bundle')) ?
    path.join(os.homedir(), 'Library', 'Application Support', 'WeKan') : path.join(__dirname, 'data');
  return fallback;
}

async function launch() {
  const windows = process.platform === 'win32';
  const data = dataPath();
  const settings = readSettings(path.join(data, 'settings.json'));
  const config = getConfiguration(settings, process.env, data);
  for (const component of Object.keys(updates.componentNames)) {
    if (!settings.autoUpdate?.[component]) continue;
    try {
      const result = await updates.stage(__dirname, data, component);
      if (result.version) console.log(`Verified ${updates.componentNames[component]} ${result.version} for startup.`);
    } catch (error) { console.error(`Update skipped: ${error.message}`); }
  }
  const originalBundle = bundleDirectory();
  const bundle = updates.installed(__dirname, data, 'wekan').path || originalBundle;
  const env = {
    ...databaseEnvironment(settings),
    ...process.env,
    WRITABLE_PATH: data,
    PORT: String(config.port),
    ROOT_URL: config.rootURL,
    WEKAN_SETTINGS_STARTED: '1',
    FERRETDB_BINARY: updates.installed(__dirname, data, 'ferretdb').path || '',
  };
  if (bundle !== originalBundle && windows) {
    for (const key of Object.keys(env)) if (key.startsWith('WEKAN_VFS_')) delete env[key];
  }
  fs.mkdirSync(data, { recursive: true });
  const children = [];
  let stopping = false;
  function stop(code) {
    if (stopping) return;
    stopping = true;
    process.exitCode = code;
    for (const child of children) {
      if (windows && child.pid && child.exitCode === null) {
        spawnSync('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
      } else {
        child.kill('SIGTERM');
      }
    }
  }
  function start(command, args, stdio, options = {}) {
    const child = spawn(command, args, { env, stdio, ...options });
    children.push(child);
    child.once('error', error => { console.error(error.message); stop(1); });
    child.once('exit', (code, signal) => stop(code ?? (signal ? 1 : 0)));
    return child;
  }
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => stop(0));
  if (config.caddy) {
    env.BIND_IP = '127.0.0.1';
    env.HTTP_FORWARDED_COUNT ||= '1';
    const proxy = start(updates.installed(__dirname, data, 'caddy').path || path.join(__dirname, windows ? 'caddy.exe' : 'caddy'), ['run', '--config', '-'], ['pipe', 'inherit', 'inherit']);
    proxy.stdin.on('error', () => stop(1));
    proxy.stdin.end(JSON.stringify(config.caddy));
  }
  console.log(`Open: ${config.rootURL}\nData: ${data}`);
  if (windows) {
    // Use a fixed relative command with a separate cwd to avoid interpreting
    // any part of the user's installation path as cmd.exe syntax.
    start(process.env.ComSpec || 'cmd.exe', ['/D', '/C', 'start-wekan.bat'], 'inherit', { cwd: bundle });
  } else {
    start(path.join(bundle, 'start-wekan.sh'), [], 'inherit');
  }
}

function writeSettings(file, settings) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const temp = `${file}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(temp, JSON.stringify(settings, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
    fs.renameSync(temp, file);
  } finally { fs.rmSync(temp, { force: true }); }
}

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[c]);
}

function settingsPage(settings, message = '', handlers = availableHandlers()) {
  const option = (mode, label) =>
    `<option value="${mode}"${settings.https === mode ? ' selected' : ''}>${label}</option>`;
  return `<!doctype html><html lang="en"><meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>WeKan Settings</title>
  <style>
    :root{font:16px system-ui;color-scheme:light dark}
    body{margin:0;padding:2rem 1rem}main{max-width:37rem;margin:auto}
    form{display:grid;gap:1.2rem}label{display:grid;gap:.45rem;font-weight:600}
    input,select,button{font:inherit;padding:.65rem .75rem;border-radius:.4rem;border:1px solid #888}
    .actions{display:flex;gap:.6rem;flex-wrap:wrap}
    button{cursor:pointer}button:first-child{background:#176758;color:white;border-color:#176758}
    .message{border-left:3px solid #d88a16;padding:.5rem 1rem}
  </style>
  <main><h1>WeKan Settings</h1>
  ${message ? `<p class="message" role="status">${escapeHTML(message)}</p>` : ''}
  <form method="post">
    <label>WeKan port<input name="port" type="number" min="1" max="65535" required value="${escapeHTML(settings.port || 8080)}"></label>
    <label>Public URL (ROOT_URL)<input name="rootURL" type="url" required value="${escapeHTML(settings.rootURL || 'http://localhost:8080')}"></label>
    <label>HTTPS<select name="https">${option('off', 'Off or external proxy')}${option('local', 'Caddy local certificate')}${option('public', 'Caddy public certificate')}</select></label>
    <label>FerretDB backend<select name="database">
      ${Object.entries(databases).map(([id, [handler, label]]) =>
        `<option value="${id}"${(settings.database || 'sqlite') === id ? ' selected' : ''}${handlers.has(handler) ? '' : ' disabled'}>${label}${handlers.has(handler) ? '' : ' (unavailable in this build)'}</option>`).join('')}
    </select></label>
    <label>Database URL or path<input type="password" name="connection" autocomplete="off" placeholder="Leave blank to keep the current connection for this backend"></label>
    <label>libSQL or Turso Cloud token<input type="password" name="databaseToken" autocomplete="off" placeholder="Required for Turso Cloud"></label>
    <details><summary>Database connection examples</summary><dl>
      ${Object.values(databases).map(([,name,example]) => `<dt>${name}</dt><dd><code>${escapeHTML(example)}</code></dd>`).join('')}
    </dl></details>
    <p>Changing backends selects different storage. It does not migrate existing boards.</p>
    <p>For local HTTPS, use <code>https://localhost:8443</code>. For public HTTPS, use your domain on port 443. Caddy and WeKan need separate ports.</p>
    <fieldset><legend>Updates</legend>
      ${Object.entries(updates.componentNames).map(([id, label]) => `<p><label><span><input type="checkbox" name="auto-${id}"${settings.autoUpdate?.[id] ? ' checked' : ''}> Automatically update ${label} before startup</span></label>
      <button name="action" value="check-${id}">Check ${label}</button>
      <button name="action" value="update-${id}">Download ${label} update</button></p>`).join('')}
    </fieldset>
    <div class="actions">
      <button name="action" value="start">Save and start</button>
      <button name="action" value="install">Install startup service</button>
      <button name="action" value="remove">Remove service</button>
      <button name="action" value="cancel" formnovalidate>Close</button>
    </div>
  </form></main></html>`;
}

function openBrowser(url) {
  if (process.env.WEKAN_NO_OPEN) return;
  const command = process.platform === 'darwin' ? 'open' :
    process.platform === 'win32' ? 'rundll32.exe' :
    process.platform === 'android' || process.env.PREFIX?.includes('com.termux') ? 'termux-open-url' : 'xdg-open';
  const args = process.platform === 'win32' ? ['url.dll,FileProtocolHandler', url] : [url];
  const commands = process.platform === 'openbsd' ? [command, 'firefox', 'chrome'] : [command];
  function tryBrowser(index) {
    const browser = spawn(commands[index], args, { stdio: 'ignore' });
    browser.on('error', error => {
      if (error.code === 'ENOENT' && index + 1 < commands.length) tryBrowser(index + 1);
    });
    browser.unref();
  }
  tryBrowser(0);
}

function browserSettings({ data = dataPath(), open = openBrowser, service = null, releaseDir = __dirname,
  handlers = availableHandlers() } = {}) {
  const file = path.join(data, 'settings.json');
  const current = readSettings(file);
  return new Promise((resolve, reject) => {
    const route = '/' + randomBytes(24).toString('hex');
    let origin, timer, closed = false;
    const server = http.createServer({ requestTimeout: 10000, headersTimeout: 5000 }, async (request, response) => {
      const send = (status, html) => {
        response.writeHead(status, {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
          'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'",
          'Referrer-Policy': 'same-origin',
          'Connection': 'close',
        });
        response.end(html);
      };
      if (request.url !== route || request.headers.host !== new URL(origin).host || closed) {
        send(404, 'Not found');
        return;
      }
      if (request.method === 'GET') return send(200, settingsPage(current, '', handlers));
      if (request.method !== 'POST' || request.headers.origin !== origin ||
          !/^application\/x-www-form-urlencoded(?:;|$)/.test(request.headers['content-type'] || '')) {
        send(403, 'Invalid request');
        return;
      }
      try {
        let body = '';
        for await (const chunk of request) {
          body += chunk;
          if (body.length > 8192) return send(413, 'Settings are too large.');
        }
        const form = new URLSearchParams(body);
        const action = form.get('action');
        const [operation, component] = (action || '').split('-');
        if (['check', 'update'].includes(operation) && Object.hasOwn(updates.componentNames, component)) {
          const result = operation === 'check' ? await updates.check(releaseDir, data, component) :
            await updates.stage(releaseDir, data, component);
          const note = result.version ? (operation === 'check' ?
            `${updates.componentNames[component]} ${result.version} is available.` :
            `${updates.componentNames[component]} ${result.version} verified. It will be used at the next startup.`) :
            `Already at ${result.current}.`;
          send(200, settingsPage(current, note, handlers));
          return;
        }
        const database = form.get('database') || 'sqlite';
        const settings = {
          port: Number(form.get('port')), rootURL: form.get('rootURL'), https: form.get('https'), database,
          autoUpdate: Object.fromEntries(Object.keys(updates.componentNames).map(id => [id, form.has('auto-' + id)])),
        };
        if (database !== 'sqlite') {
          settings.connection = form.get('connection') || (current.database === database && current.connection) || '';
          if (database === 'libsql' || database === 'turso-cloud') {
            settings.databaseToken = form.get('databaseToken') || (current.database === database && current.databaseToken) || '';
          }
        }
        if (action === 'cancel') {
          send(200, '<p>Settings closed. You can close this tab.</p>');
          close(false);
          return;
        }
        if (action !== 'remove') {
          getConfiguration(settings, {}, data);
          const databaseConfig = databaseEnvironment(settings);
          if (!handlers.has(databaseConfig.FERRETDB_HANDLER || 'sqlite')) {
            throw new Error('This FerretDB build does not provide the selected storage handler.');
          }
        }
        if (action === 'remove' || action === 'install') {
          const manage = service || require('./standalone-service.cjs').manage;
          const note = manage(action, data, settings, file);
          send(200, settingsPage(action === 'install' ? settings : current, note, handlers));
          return;
        }
        if (action !== 'start') throw new Error('Invalid settings action.');
        const configuration = getConfiguration(settings, {}, data);
        writeSettings(file, settings);
        send(200, `<p>WeKan is starting. <a href="${escapeHTML(configuration.rootURL)}">Open WeKan</a></p>`);
        close(true);
      } catch (error) {
        send(400, settingsPage(current, error.message, handlers));
      }
    });
    function close(start) {
      closed = true;
      clearTimeout(timer);
      server.close(() => resolve(start));
    }
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      origin = `http://127.0.0.1:${server.address().port}`;
      const url = origin + route;
      timer = setTimeout(() => close(false), 10 * 60 * 1000);
      console.log(`WeKan settings: ${url}`);
      open(url);
    });
  });
}

async function desktopUpdate(action, component, directory, data) {
  if (!Object.hasOwn(updates.componentNames, component)) throw new Error('Unknown component');
  const result = await (action === '--check' ? updates.check : updates.stage)(directory, data, component);
  console.log(result.version ? updates.componentNames[component] + ' ' + result.version +
    (action === '--check' ? ' available.' : ' verified for next startup.') : 'Already at ' + result.current);
}

async function main() {
  const [, , action, component] = process.argv;
  if (action === '--settings' || action === '--desktop') {
    const executable = process.platform === 'win32' ? 'WeKanDesktop.exe' : 'WeKanDesktop';
    const local = path.join(__dirname, executable);
    const desktop = bundleDirectory() === __dirname ?
      (fs.existsSync(local) || !fs.existsSync(path.join(__dirname, '..', 'scripts')) ? local : path.join(__dirname, '..', executable)) :
      path.join(__dirname, '..', 'MacOS', 'WeKan');
    // The portable CLI sets WEKAN_NO_UI for normal starts. An explicit
    // desktop request on OpenBSD must still open the X11 dashboard.
    const child = spawn(desktop, [], { stdio: 'inherit',
      env: process.platform === 'openbsd' ? { ...process.env, WEKAN_NO_UI: '0' } : process.env });
    child.on('error', error => { console.error(error.message); process.exitCode = 1; });
    child.on('exit', code => { process.exitCode = code ?? 1; });
    return;
  }
  if (action === '--databases') {
    console.log(JSON.stringify(databaseNames(availableHandlers())));
    return;
  }
  if (action === '--check' || action === '--update') {
    return desktopUpdate(action, component, __dirname, dataPath());
  }
  if (action === '--web-settings' && !(await browserSettings())) return;
  if (process.argv[2] === '--install-service' || process.argv[2] === '--remove-service') {
    const action = process.argv[2] === '--install-service' ? 'install' : 'remove';
    const data = dataPath();
    const file = path.join(data, 'settings.json');
    const settings = readSettings(file);
    getConfiguration(settings, {}, data);
    console.log(require('./standalone-service.cjs').manage(action, data, settings, file));
    return;
  }
  await launch();
}

if (require.main === module) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
module.exports = { getConfiguration, browserSettings, readSettings, writeSettings, databaseEnvironment, availableHandlers, databaseNames, desktopUpdate };
