'use strict';

const assert = require('node:assert/strict');
const { execFile } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { test } = require('node:test');
const { promisify } = require('node:util');
const vm = require('node:vm');

const root = path.join(__dirname, '..');

function loadRoute(command, schedule = setTimeout) {
  let handler;
  const source = fs.readFileSync(path.join(root, 'server/routes/healthz.js'), 'utf8');
  vm.runInNewContext(source.replace(/^import .*;$/gm, ''), {
    WebApp: { handlers: { get(route, fn) {
      assert.equal(route, '/healthz');
      handler = fn;
    } } },
    getRawDb: () => ({ command }),
    setTimeout: schedule,
    clearTimeout,
  });

  return async () => {
    const headers = {};
    const res = {
      setHeader(name, value) { headers[name] = value; },
      end(body) { assert.equal(body, undefined); },
    };
    await handler({}, res);
    assert.equal(headers['Cache-Control'], 'no-store');
    return res.statusCode;
  };
}

test('health endpoint pings the database for each sequential probe', async () => {
  let attempts = 0;
  const request = loadRoute(async command => {
    assert.equal(command.ping, 1);
    if (++attempts === 2) throw new Error('database connection dropped');
    return { ok: 1 };
  });
  assert.equal(await request(), 200);
  assert.equal(await request(), 503);
  assert.equal(await request(), 200);
});

test('overlapping health probes return 503 when one database ping stalls', async () => {
  let attempts = 0;
  const request = loadRoute(() => {
    attempts++;
    return new Promise(() => {});
  }, resolve => setTimeout(resolve, 5));
  assert.deepEqual(await Promise.all([request(), request()]), [503, 503]);
  assert.equal(attempts, 1);
});

test('distroless probe uses the local port and application prefix and rejects redirects', async t => {
  let status = 200;
  const seen = [];
  const server = http.createServer((req, res) => {
    seen.push(req.url);
    res.writeHead(status, { Location: '/wekan/healthz' });
    res.end();
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const probe = () => promisify(execFile)(process.execPath, [
    path.join(root, 'releases/ferretdb/healthcheck.mjs'),
  ], {
    env: { ...process.env, BIND_IP: '0.0.0.0', PORT: String(server.address().port),
      ROOT_URL: 'https://example.test/wekan/' },
  });

  await probe();
  status = 503;
  await assert.rejects(probe(), { code: 1 });
  status = 302;
  await assert.rejects(probe(), { code: 1 });
  assert.deepEqual(seen, Array(3).fill('/wekan/healthz'));
});
