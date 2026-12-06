'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { ldapConnectionUrls, connectToLdapHost } = require('../packages/wekan-ldap/server/connectionHosts');

test('LDAP parses ordered hosts and preserves TLS and the configured port', () => {
  assert.deepEqual(ldapConnectionUrls(' dc1.example.org , ::1, dc1.example.org ', 636, 'tls'), [
    'ldaps://dc1.example.org:636', 'ldaps://[::1]:636',
  ]);
  assert.deepEqual(ldapConnectionUrls('dc.example.org', 389, 'starttls'), ['ldap://dc.example.org:389']);
});

test('LDAP tries the next host and stops after the first responding directory', async () => {
  const tried = [];
  const failed = [];
  const urls = ['ldap://first:389', 'ldap://second:389', 'ldap://third:389'];
  const client = {};
  assert.equal(await connectToLdapHost(urls, (url, multiple) => {
    assert.equal(multiple, true);
    tried.push(url);
    if (url === urls[0]) throw new Error('Connection timeout');
    return client;
  }, url => failed.push(url)), client);
  assert.deepEqual(tried, urls.slice(0, 2));
  assert.deepEqual(failed, urls.slice(0, 1));
});

test('LDAP surfaces the last connection error when no configured host responds', async () => {
  const failure = new Error('connection refused');
  await assert.rejects(connectToLdapHost(['ldap://first:389', 'ldap://second:389'], () => {
    throw failure;
  }, () => {}), error => error === failure);
  await assert.rejects(connectToLdapHost([], () => assert.fail(), () => assert.fail()), /LDAP_HOST/);
});

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const net = require('node:net');
const ldaptsPath = path.resolve(__dirname,
  '../.build/bundle/programs/server/npm/node_modules/meteor/wekan-ldap/node_modules/ldapts');

test('real LDAP client skips a silent host before sending credentials', {
  skip: !fs.existsSync(ldaptsPath) && 'build WeKan before running the live LDAP test',
}, async t => {
  const { startLdap } = require('./integration/login-providers/ldap.cjs');
  const state = { events: [] };
  const directory = await startLdap(state);
  t.after(() => directory.close());
  const silent = net.createServer(socket => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
  });
  const sockets = new Set();
  // macOS only configures 127.0.0.1 by default. Share the port across IPv4
  // and IPv6 loopback so the silent peer needs no extra interface address.
  await new Promise((resolve, reject) => {
    silent.once('error', reject);
    silent.listen(directory.port, '::1', resolve);
  });
  t.after(() => {
    for (const socket of sockets) socket.destroy();
    return new Promise(resolve => silent.close(resolve));
  });
  const moduleDir = path.resolve(__dirname, '../packages/wekan-ldap/server');
  const source = fs.readFileSync(path.join(moduleDir, 'ldap.js'), 'utf8');
  const connect = source.slice(source.indexOf('  async connect()'), source.indexOf('  async bind('));
  const ldap = vm.runInNewContext(`({${connect}})`, {
    require: name => require(name === 'ldapts' ? ldaptsPath : name),
    ldapConnectionUrls,
    connectToLdapHost,
    ...require(path.join(moduleDir, 'testConnectionProbe')),
    ...require(path.join(moduleDir, 'tlsCertificateHint')),
    normalizeLdapEncryption: () => ({}),
    warnOnceAboutEncryption() {},
    Log: { info() {}, warn() {} },
    URL,
    log_debug() {},
  });
  ldap.options = {
    host: '::1,127.0.0.1', port: directory.port, encryption: 'off',
    timeout: 500, connect_timeout: 500,
  };
  ldap.constructor = { settings_get: () => 'false' };
  await ldap.connect();
  t.after(() => ldap.client.unbind());
  assert.deepEqual(Array.from(ldap.connectionAttempts, item => item.answered), [false, true]);
  await assert.rejects(ldap.client.bind('uid=alice,dc=example,dc=invalid', 'wrong'));
  await ldap.client.bind('uid=alice,dc=example,dc=invalid', 'Alice-test-password');
  assert.deepEqual(state.events.map(({ operation }) => operation), ['search', 'bind', 'bind']);
});
