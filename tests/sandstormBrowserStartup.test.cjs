'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

function login() {
  const calls = [];
  const timers = [];
  const posts = [];
  const connection = { status: () => ({ connected: true }), setUserId(id) { this.id = id; } };
  const ctx = {
    __meteor_runtime_config__: { SANDSTORM: true },
    Package: {},
    Tracker: { autorun(fn) { fn(); return { stop() {} }; } },
    ReactiveVar: class {
      constructor(value) { this.set(value); }
      set(value) { this.value = value; }
      get() { return this.value; }
    },
    Random: { secret: () => 'token-' + calls.length },
    Meteor: {
      connection,
      apply(name, [token], options, callback) {
        assert.equal(name, 'loginWithSandstorm');
        calls.push({ token, finish(error, result) {
          options.onResultReceived(error, result);
          callback(error, result);
        } });
      },
      setTimeout(fn) { timers.push(fn); },
    },
    get localStorage() { throw new Error('third-party storage blocked'); },
    async fetch(url, { body }) { posts.push(body); return { ok: true }; },
  };
  vm.runInNewContext(read('packages/wekan-accounts-sandstorm/client.js'), ctx);
  return { calls, timers, posts, connection };
}

test('a timed-out login repeats both halves with a fresh token without browser storage', () => {
  const { calls, timers, posts, connection } = login();
  timers.shift()();
  calls[0].finish({ error: 'timeout' });
  timers.shift()();
  timers.shift()();
  assert.deepEqual(posts, ['token-0', 'token-1']);
  assert.deepEqual(posts, calls.map(c => c.token));
  calls[1].finish(null, { userId: 'member', sandstorm: { id: 'identity' } });
  assert.equal(connection.id, 'member');
  assert.equal(connection._sandstormLoggingIn.get(), false);
  assert.equal(timers.length, 0);
});

test('login retries are bounded and never retry a denial', () => {
  for (const [error, attempts] of [['timeout', 3], [403, 1]]) {
    const { calls, timers, connection } = login();
    for (let i = 0; i < attempts; i++) {
      timers.shift()();
      calls[i].finish({ error });
      if (i + 1 < attempts) timers.shift()();
    }
    assert.equal(timers.length, 0);
    assert.equal(connection._sandstormLoggingIn.get(), false);
    assert.equal(connection.sandstormUser(), null);
  }
});

test('only standalone sites register a worker, keeping the site prefix', () => {
  const source = read('client/00-startup.js');
  const code = source.slice(source.indexOf('// PWA —'), source.indexOf('// Import Blaze helpers'));
  const registered = [];
  for (const sandstorm of [true, false]) {
    vm.runInNewContext(code, {
      URL,
      Meteor: { settings: { public: { sandstorm } }, absoluteUrl: () => sandstorm ? '/' : 'https://example.org/site/' },
      window: { addEventListener(event, fn) { fn(); } },
      navigator: { serviceWorker: { async register(url) { registered.push(url); } } },
    });
  }
  assert.deepEqual(registered, ['/site/pwa-service-worker.js']);
});
