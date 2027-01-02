'use strict';

// Embedded in WeKanDesktop. Use the same validation and atomic writer as
// the server. Secrets travel only on stdin and are never echoed back.
const fs = require('node:fs');
const path = require('node:path');
const launcher = require(path.resolve('bundle/run-wekan.cjs'));
const root = process.env.WRITABLE_PATH;
const file = path.join(root, 'settings.json');
const language = path.join(root, 'desktop-language.txt');
const components = ['wekan', 'ferretdb', 'caddy'];

function configure() {
  const settings = launcher.readSettings(file);
  if (process.argv[1] === 'read') {
    const lang = fs.existsSync(language) ? fs.readFileSync(language, 'utf8').trim() : '';
    const port = settings.port || process.env.PORT || 8080;
    const values = [port, settings.rootURL || process.env.ROOT_URL || 'http://localhost:' + port,
      settings.https || 'off', settings.database || 'sqlite', '', '', lang,
      ...components.map(id => settings.autoUpdate?.[id] ? 'yes' : 'no')];
    process.stdout.write(values.join('\0') + '\0');
    return;
  }
  const fields = fs.readFileSync(0, 'utf8').split('\0');
  if (fields.length !== 11 || fields.pop() !== '') throw new Error('Incomplete settings');
  const [port, rootURL, https, database, connection, token, lang, ...automatic] = fields;
  if (!['off', 'local', 'public'].includes(https)) throw new Error('Invalid HTTPS mode');
  if (database === 'sqlite' || database !== settings.database) {
    delete settings.connection;
    delete settings.databaseToken;
  }
  if (database !== 'sqlite' && connection) settings.connection = connection;
  if (['libsql', 'turso-cloud'].includes(database) && token) settings.databaseToken = token;
  Object.assign(settings, { port: Number(port), rootURL, https, database });
  settings.autoUpdate = Object.fromEntries(components.map((id, i) => [id, automatic[i] === 'yes']));
  launcher.getConfiguration(settings, {}, root);
  launcher.databaseEnvironment(settings);
  launcher.writeSettings(file, settings);
  fs.writeFileSync(language, lang + '\n', { mode: 0o600 });
}
try { configure(); } catch (error) {
  console.error(error instanceof SyntaxError ? 'Invalid settings.json' : error.message);
  process.exitCode = 1;
}
