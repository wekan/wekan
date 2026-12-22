'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { Readable, Writable } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const { test } = require('node:test');
const { sanitizeSvgString } = require('../models/lib/svgSanitizer');

const source = fs.readFileSync(path.join(__dirname, '../models/lib/serveFileSanitizer.js'), 'utf8');

function loadServeFileSanitizer(sanitizeSvgContent = sanitizeSvgString) {
  const loaded = { exports: {} };
  vm.runInNewContext(source, {
    Buffer,
    module: loaded,
    require(name) {
      if (name === 'stream') return require('node:stream');
      if (name === './sanitizeSvg') return { sanitizeSvgContent };
      if (name === '/imports/lib/fileNameDisplay') {
        return { classifyExploitKinds: () => [] };
      }
      throw new Error(`Unexpected dependency: ${name}`);
    },
  });
  return loaded.exports;
}

function outputCollector() {
  const chunks = [];
  return {
    chunks,
    stream: new Writable({
      write(chunk, encoding, callback) {
        chunks.push(Buffer.from(chunk));
        callback();
      },
    }),
  };
}

test('sanitizes an existing XML/SVG file before serving it', async () => {
  const { SNIFF_BYTES, createServeSanitizer } = loadServeFileSanitizer();
  const collector = outputCollector();
  const xml = '<!DOCTYPE svg [<!ENTITY x "x">]><svg><script>bad()</script><circle/></svg>';
  await pipeline(
    Readable.from([Buffer.from(xml), Buffer.alloc(SNIFF_BYTES, 0x20)]),
    createServeSanitizer('old.svg'),
    collector.stream,
  );
  const output = Buffer.concat(collector.chunks).toString();
  assert.doesNotMatch(output, /<!DOCTYPE|<!ENTITY|<script/i);
  assert.match(output, /<circle\/>/);
});

test('refuses oversized dangerous existing files without emitting their raw bytes', async () => {
  const { SNIFF_BYTES, MAX_SANITIZE_BYTES, createServeSanitizer } = loadServeFileSanitizer();
  const collector = outputCollector();
  const first = Buffer.alloc(SNIFF_BYTES, 0x20);
  Buffer.from('<!DOCTYPE svg><svg>').copy(first);
  const padding = Buffer.alloc(MAX_SANITIZE_BYTES, 0x20);
  await assert.rejects(
    pipeline(Readable.from([first, padding]), createServeSanitizer('old.svg'), collector.stream),
    /sanitization limit/,
  );
  assert.equal(Buffer.concat(collector.chunks).length, 0);

  const oversizedFirstChunk = Buffer.alloc(MAX_SANITIZE_BYTES + 1, 0x20);
  Buffer.from('<!DOCTYPE svg><svg>').copy(oversizedFirstChunk);
  const firstChunkCollector = outputCollector();
  await assert.rejects(
    pipeline(
      Readable.from([oversizedFirstChunk]),
      createServeSanitizer('old.svg'),
      firstChunkCollector.stream,
    ),
    /sanitization limit/,
  );
  assert.equal(Buffer.concat(firstChunkCollector.chunks).length, 0);
});

test('fails closed if the sanitizer cannot process a suspicious file', async () => {
  const { createServeSanitizer } = loadServeFileSanitizer(() => {
    throw new Error('sanitizer failed');
  });
  const collector = outputCollector();
  await assert.rejects(
    pipeline(
      Readable.from([Buffer.from('<!DOCTYPE svg><svg><circle/></svg>')]),
      createServeSanitizer('old.svg'),
      collector.stream,
    ),
    /sanitizer failed/,
  );
  assert.equal(Buffer.concat(collector.chunks).length, 0);
});
