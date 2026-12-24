'use strict';

// Run the actual PDF search process against the installed pdfjs-dist.
// Run: node tests/pdfjsTextRuntime.test.cjs

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { transformSync } = require('@swc/core');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');

// A one-page PDF with the text "WeKan attachment search", with a correct xref.
function tinyPdf(text) {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 144] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    null,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  const stream = `BT /F1 18 Tf 20 70 Td (${text}) Tj ET`;
  objects[3] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  let out = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((body, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${body}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) out += `${String(o).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

(async () => {
  const src = read('server/lib/documentGif.js') + '\nexports.queuePdf = queuePdf;';
  const api = {};
  let interrupt = false;
  vm.runInNewContext(transformSync(src, { module: { type: 'commonjs' } }).code, {
    exports: api, process, Buffer, console,
    require(name) {
      if (name === 'meteor/mongo') return { Mongo: { Collection: class {} } };
      if (name === './imageGif') return {};
      if (name === 'node:child_process') return {
        execFile(binary, args, options, done) {
          assert.ok(args.includes('--max-old-space-size=96'));
          assert.ok(options.timeout > 0);
          if (interrupt) {
            interrupt = false;
            args[args.indexOf('-e') + 1] = 'process.exit(9)';
          }
          return require(name).execFile(binary, args, options, done);
        },
      };
      return require(name);
    },
  });
  const pdf = tinyPdf('WeKan attachment search');
  const first = api.queuePdf(() => pdf);
  let nextRead = false;
  const bad = api.queuePdf(() => {
    nextRead = true;
    return Buffer.from('not a pdf at all');
  });
  const interrupted = api.queuePdf(() => {
    interrupt = true;
    return Buffer.alloc(1600000);
  });
  const retry = api.queuePdf(() => Buffer.concat([pdf, Buffer.alloc(1600000, 32)]));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(nextRead, false, 'queued PDFs must wait before reading their bytes');
  assert.match(await first, /WeKan attachment search/);
  await assert.rejects(bad, /PDF search text extraction failed/);
  await assert.rejects(interrupted, /PDF search text extraction failed/);
  assert.match(await retry, /WeKan attachment search/);
  console.log('PDF extraction passed, including recovery after invalid input');
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
