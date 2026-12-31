'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { addressReportColumns } = require('../models/lib/addressReportColumns');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
assert.match(read('server/imports.js'), /import '\/server\/artexGuard';/);

// Exercise the registered handler and security logger up to the database fold.
const events = [];
const env = {};
const logger = vm.runInNewContext(read('server/lib/securityLog.js')
  .replace(/^import .*$/gm, '').replace('export function', 'function')
  .replace('export default { record };', '({ record })'), {
  require: id => require('..' + id),
  process: { env },
  foldEventFireAndForget: event => events.push(event),
  blockAccountForSecurityEvent: () => {},
});
let handler;
let logging = true;
vm.runInNewContext(read('server/artexGuard.js').replace(/^import .*$/gm, ''), {
  WebApp: { rawHandlers: { use: fn => { handler = fn; } } },
  require(id) {
    assert.equal(id, '/server/lib/securityLog');
    if (!logging) throw new Error('unavailable');
    return logger;
  },
});

function request(url, ua, blocked, country) {
  const before = events.length;
  const headers = { 'user-agent': ua, 'cf-ipcountry': country,
    'x-forwarded-for': '192.0.2.99, 2001:db8::4' };
  let status;
  let ended = false;
  let passed = false;
  handler({ url, headers, socket: { remoteAddress: '203.0.113.4' } }, {
    writeHead(code) { status = code; },
    end() { ended = true; },
  }, () => { passed = true; });
  assert.equal(passed, !blocked, url);
  assert.equal(ended, blocked);
  assert.equal(status, blocked ? 403 : undefined);
  assert.equal(events.length, before + Number(blocked && logging));
  return events.at(-1);
}

const row = request('/api?token=secret', 'Mozilla/5.0 (ARTEX-worker/1.0 secret)', true, 'FI');
assert.equal(row.stream, 'security');
assert.equal(row.bleed, 'ARTEX');
assert.equal(row.action, 'blocked');
assert.equal(row.source, 'User-Agent');
assert.doesNotMatch(JSON.stringify(row), /secret/);
assert.equal(require('../models/lib/securityCategories').categoryFor('scan.artex').blocksAccount, false);
const columns = addressReportColumns();
assert.equal(columns[0].value(row), '203.0.113.4');
assert.equal(columns[1].flag(row), '🇫🇮');
env.HTTP_FORWARDED_COUNT = '1';
const v6 = request('/%zz/zz_%61rtx_44/', '', true, 'SE');
assert.equal(v6.source, 'ARTEX probe');
assert.equal(columns[2].value(v6), '2001:db8::4');
assert.equal(columns[3].flag(v6), '🇸🇪');
assert.equal(request('/ARTEX-i8831-verify.txt', '', true).source, 'ARTEX step');
for (const ua of ['artx/1.0', 'ArtExVerify/1.0', 'ArtexFleet-Recon/1.0', 'ARTX']) {
  request('/', ua, true);
}
for (const url of ['/b/id/artex', '/zz_test/', '/nonexistent', '/i8831', '/artx-i2nd',
  '/search?q=/zz_artx_44/', '/api/boards', '/artwork/artext']) {
  request(url, 'SmartExport/1.0 ChartX/2.0 curl', false);
}
logging = false;
request('/', 'ARTEX/1.0', true);
