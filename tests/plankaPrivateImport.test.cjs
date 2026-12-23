// #7061. Run the server guard and account decision without a Meteor process.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const events = [];

function load(file, name, bindings = {}) {
  const source = fs.readFileSync(path.join(__dirname, '..', file + '.js'), 'utf8')
    .replace(/^(import |export default ).*$/gm, '').replace(/^export /gm, '');
  const localRequire = id => id === '/server/lib/securityLog'
    ? { record: event => events.push({ ...event, userId: 'member' }) }
    : id.startsWith('/') ? require('..' + id) : require(id);
  return Function('require', ...Object.keys(bindings), source + '\nreturn ' + name)(localRequire, ...Object.values(bindings));
}

const shouldBlock = load('server/lib/blockOnSecurityEvent', 'shouldBlockAccount');
const fetchSafe = load('server/lib/ssrfGuard', 'fetchSafe', {
  dns: { promises: { lookup: async () => [{ address: '192.168.1.20', family: 4 }] } },
  net: require('node:net'), fs,
  isIpBlocked: load('models/lib/attachmentUrlValidation', 'isIpBlocked', { Meteor: { isServer: true } }),
  ...require('../server/lib/outboundDeadline'),
  ...require('../server/lib/outboundProxy'),
});
const env = {};
const request = load('server/lib/apiImportRequest', 'apiImportRequest', { fetchSafe, process: { env } });

async function run() {
  const client = await import('../models/lib/apiImport/planka.js');
  const credentials = { url: 'https://planka.example', username: 'test', password: 'secret' };
  await assert.rejects(client.list(credentials, request), /API_IMPORT_ALLOWED_PRIVATE_HOSTS/);
  assert.equal(events.length, 1);
  assert.equal(events[0].action, 'blocked');
  assert.equal(shouldBlock(events[0]), false);
  await assert.rejects(fetchSafe(credentials.url), /Blocked IP/);
  assert.equal(events.length, 2);
  assert.equal(shouldBlock(events[1]), true);
  await assert.rejects(request('http://192.168.1.20'), /API_IMPORT_ALLOWED_PRIVATE_HOSTS/);
  console.log('Private imports refused without account lockout');
}
run().catch(error => { console.error(error); process.exitCode = 1; });
