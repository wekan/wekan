'use strict';

// Regression tests for #6480 and #7059: response compression proxies 'drain'
// listeners to its own stream, so removing one from ServerResponse leaves it
// attached. The shared writer must clean up from the emitter that received it.
//
// Run: node tests/exporterBackpressure.test.cjs

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const { writeWithBackpressure } = require('../models/lib/writeWithBackpressure');

let passed = 0;
function test(name, fn) {
  const r = fn();
  if (r && typeof r.then === 'function') return r.then(() => { passed += 1; console.log('  ok -', name); });
  passed += 1;
  console.log('  ok -', name);
  return Promise.resolve();
}

// A fake ServerResponse whose write() reports backpressure (returns false) until
// a 'drain' is emitted — like a full socket buffer.
function fakeRes() {
  const res = new EventEmitter();
  res.setMaxListeners(10); // Node's default; the leak would trip a warning past it
  res.write = () => false;  // always backpressured, forcing the drain path
  return res;
}

function fakeCompressedRes() {
  const res = fakeRes();
  const compressionStream = new EventEmitter();
  const responseOn = res.on.bind(res);
  res.on = (event, listener) => {
    if (event === 'drain') return compressionStream.on(event, listener);
    return responseOn(event, listener);
  };
  return { res, compressionStream };
}

console.log('exporterBackpressure:');

(async () => {

await test('no drain/error listeners remain after a backpressured write drains', async () => {
  const res = fakeRes();
  const p = writeWithBackpressure(res, 'chunk');
  assert.strictEqual(res.listenerCount('drain'), 1);
  assert.strictEqual(res.listenerCount('error'), 1);
  res.emit('drain');
  await p;
  assert.strictEqual(res.listenerCount('drain'), 0, 'drain listener removed');
  assert.strictEqual(res.listenerCount('error'), 0, 'error listener removed (this was the leak)');
});

await test('listeners never accumulate across many backpressured writes', async () => {
  const res = fakeRes();
  for (let i = 0; i < 100; i++) {
    const p = writeWithBackpressure(res, 'x');
    res.emit('drain');
    await p;
    assert.ok(res.listenerCount('error') <= 1, `error listeners leaked at write ${i}`);
    assert.ok(res.listenerCount('drain') <= 1, `drain listeners leaked at write ${i}`);
  }
  assert.strictEqual(res.listenerCount('error'), 0);
  assert.strictEqual(res.listenerCount('drain'), 0);
});

await test('compressed response drain listeners are removed from the compression stream', async () => {
  const { res, compressionStream } = fakeCompressedRes();
  for (let i = 0; i < 100; i++) {
    const p = writeWithBackpressure(res, 'x');
    assert.strictEqual(res.listenerCount('drain'), 0);
    assert.strictEqual(compressionStream.listenerCount('drain'), 1);
    compressionStream.emit('drain');
    await p;
    assert.strictEqual(compressionStream.listenerCount('drain'), 0,
      `compression drain listener leaked at write ${i}`);
    assert.strictEqual(res.listenerCount('error'), 0);
    assert.strictEqual(res.listenerCount('close'), 0);
  }
});

await test('a socket error rejects and still removes both listeners', async () => {
  const { res, compressionStream } = fakeCompressedRes();
  const p = writeWithBackpressure(res, 'x');
  res.emit('error', new Error('socket closed'));
  await assert.rejects(p, /socket closed/);
  assert.strictEqual(compressionStream.listenerCount('drain'), 0);
  assert.strictEqual(res.listenerCount('error'), 0);
  assert.strictEqual(res.listenerCount('close'), 0);
});

await test('a closed compressed response rejects and removes its drain listener', async () => {
  const { res, compressionStream } = fakeCompressedRes();
  const p = writeWithBackpressure(res, 'x');
  res.emit('close');
  await assert.rejects(p, /Export response closed/);
  assert.strictEqual(compressionStream.listenerCount('drain'), 0);
  assert.strictEqual(res.listenerCount('error'), 0);
  assert.strictEqual(res.listenerCount('close'), 0);
});

await test('a write that does NOT backpressure registers no listeners at all', async () => {
  const res = fakeRes();
  res.write = () => true; // buffer has room
  await writeWithBackpressure(res, 'x');
  assert.strictEqual(res.listenerCount('drain'), 0);
  assert.strictEqual(res.listenerCount('error'), 0);
});

// Every affected export path must use the production helper, not a local
// drain wait that can attach listeners to the wrong emitter.
await test('source: all export paths use the shared backpressure helper', () => {
  const read = relativePath => fs.readFileSync(path.join(__dirname, '..', relativePath), 'utf8');
  const paths = [
    'models/exporter.js',
    'server/routes/adminCsvExport.js',
    'server/lib/renderExternalExport.js',
  ];
  for (const relativePath of paths) {
    const code = read(relativePath).replace(/\/\/[^\n]*/g, '');
    assert.ok(code.includes('writeWithBackpressure'), `${relativePath} must use shared helper`);
    assert.ok(!/res\.once\(['"]drain['"]/.test(code),
      `${relativePath} must not wait on drain inline`);
  }
  const helper = read('models/lib/writeWithBackpressure.js');
  assert.ok(/const emitter = res\.on\('drain', onDrain\)/.test(helper),
    'helper must capture the emitter that accepts the drain listener');
  assert.ok(/drainTarget\.removeListener\('drain', onDrain\)/.test(helper),
    'helper must remove drain listener from its actual emitter');
});

console.log(`\n${passed} passed`);

})();
