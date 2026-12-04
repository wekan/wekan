'use strict';

// Upload-time filename hardening (models/lib/uploadFileName.js):
//   - sanitizeUploadFileName: URL-decode + fold homoglyphs + strip invisible /
//     exploit chars, give a type-based name when empty, correct the extension to
//     the real MIME type, and cap the length for portability (Amiga OS FFS = 30);
//   - filenameLooksLikeExploit: reject HTML/JS/XML/template/traversal/null-byte
//     filenames outright.
//
// Run: node tests/uploadFileName.test.cjs

const assert = require('assert');
const path = require('path');
const Module = require('module');

// uploadFileName.js imports the shared display lib via the Meteor-absolute path
// '/imports/lib/fileNameDisplay'. Map it to the real file so this runs under plain
// Node (mime-types resolves normally from node_modules).
const origResolve = Module._resolveFilename;
Module._resolveFilename = function(request, ...rest) {
  if (request === '/imports/lib/fileNameDisplay') {
    return path.join(__dirname, '..', 'imports', 'lib', 'fileNameDisplay.js');
  }
  return origResolve.call(this, request, ...rest);
};

const {
  baseNameForMime,
  extensionForMime,
  filenameLooksLikeExploit,
  sanitizeUploadFileName,
  sanitizationReasons,
} = require('../models/lib/uploadFileName.js');

let passed = 0;
function check(name, fn) { fn(); passed += 1; console.log('  ok -', name); }

const ZW = '​';

console.log('uploadFileName:');

check('extensionForMime / baseNameForMime', () => {
  assert.strictEqual(extensionForMime('application/pdf'), '.pdf');
  assert.strictEqual(extensionForMime('image/png'), '.png');
  assert.strictEqual(extensionForMime('nonsense/unknown'), '');
  assert.strictEqual(baseNameForMime('image/png'), 'image');
  assert.strictEqual(baseNameForMime('application/pdf'), 'document');
  assert.strictEqual(baseNameForMime('application/vnd.ms-excel'), 'spreadsheet');
  assert.strictEqual(baseNameForMime('application/zip'), 'archive');
});

check('sanitizeUploadFileName appends a missing extension', () => {
  assert.strictEqual(sanitizeUploadFileName('report', 'application/pdf'), 'report.pdf');
});

check('sanitizeUploadFileName replaces a WRONG extension', () => {
  assert.strictEqual(sanitizeUploadFileName('report.txt', 'application/pdf'), 'report.pdf');
});

check('sanitizeUploadFileName keeps a correct extension (jpg vs jpeg)', () => {
  assert.strictEqual(sanitizeUploadFileName('photo.jpg', 'image/jpeg'), 'photo.jpg');
  assert.strictEqual(sanitizeUploadFileName('photo.jpeg', 'image/jpeg'), 'photo.jpeg');
});

check('sanitizeUploadFileName replaces JFIF with a portable JPEG extension', () => {
  assert.strictEqual(sanitizeUploadFileName('images (1).jfif', 'image/jpeg'), 'images (1).jpeg');
  assert.ok(!sanitizeUploadFileName('photo.jfif', 'image/jpeg').includes('.jfif.jpeg'),
    'the corrected extension replaces JFIF instead of being appended to it');
});

check('sanitizeUploadFileName generates a name from the type when empty', () => {
  assert.strictEqual(sanitizeUploadFileName('', 'image/png'), 'image.png');
  assert.strictEqual(sanitizeUploadFileName('   ' + ZW + '  ', 'text/plain'), 'document.txt');
});

check('sanitizeUploadFileName strips invisible chars and folds homoglyphs', () => {
  assert.strictEqual(sanitizeUploadFileName('evil' + ZW, 'application/pdf'), 'evil.pdf');
  assert.strictEqual(sanitizeUploadFileName('pаypal', 'application/pdf'), 'paypal.pdf'); // Cyrillic a
});

check('preserves long names and removes incompatible characters', () => {
  const name = 'å'.repeat(100) + '.pdf';
  assert.strictEqual(sanitizeUploadFileName(name, 'application/pdf'), name);
  assert.strictEqual(sanitizeUploadFileName('a/b\\c:d*e?f"g< >i|j\u200B.pdf', 'application/pdf'), 'abcdefgij.pdf');
  assert.strictEqual(sanitizeUploadFileName('Online Gantt 20260905 (1).gantt', 'application/json'),
    'Online Gantt 20260905 (1).gantt');
  assert.strictEqual(sanitizeUploadFileName('door.STEP', 'model/step'), 'door.STEP');
  assert.strictEqual(sanitizeUploadFileName('drawing.stp', 'model/step'), 'drawing.stp');
  assert.strictEqual(sanitizeUploadFileName('part.x_t', 'text/plain'), 'part.x_t');
  assert.strictEqual(sanitizeUploadFileName('door.STEP', 'image/png'), 'door.png');
});

check('preserves IFC extensions for STEP content and corrects real mismatches', () => {
  for (const type of ['model/step', 'application/x-step']) {
    assert.strictEqual(sanitizeUploadFileName('building.ifc', type), 'building.ifc');
    assert.strictEqual(sanitizeUploadFileName('building.IFC', type), 'building.IFC');
    assert.strictEqual(sanitizeUploadFileName('building.html', type), 'building.step');
  }
  assert.strictEqual(sanitizeUploadFileName('building.ifc', 'application/pdf'), 'building.pdf');
});

check('preserves IGES extensions when detected as IGES or generic text', () => {
  for (const name of ['Pipe DN150 Length 800.igs', 'Pipe DN150 Length 800.IGES']) {
    assert.strictEqual(sanitizeUploadFileName(name, 'text/plain'), name);
    assert.strictEqual(sanitizeUploadFileName(name, 'model/iges'), name);
    assert.strictEqual(sanitizeUploadFileName(name, 'image/png'), 'Pipe DN150 Length 800.png');
  }
  assert.strictEqual(sanitizeUploadFileName('part.txt', 'model/iges'), 'part.igs');
});

check('preserves custom suffixes when detection only identifies text or a container', () => {
  for (const ext of ['stl', 'obj', 'nc', 'tap', 'SPF', 'MPF', 'sat', 'vda',
    'gcode', 'anc', 'EIA', 'nc1', 'unregistered-format']) {
    const name = `flange.${ext}`;
    assert.strictEqual(sanitizeUploadFileName(name, 'text/plain'), name);
  }
  for (const type of ['application/xml', 'text/xml']) {
    assert.strictEqual(sanitizeUploadFileName('KUKLOS-A.sym', type), 'KUKLOS-A.sym');
  }
  assert.strictEqual(sanitizeUploadFileName('job.zzx', 'application/zip'), 'job.zzx');
  assert.strictEqual(sanitizeUploadFileName('job.zzx', 'application/octet-stream'), 'job.zzx');
});

check('generic detection still corrects executable and active-content suffixes', () => {
  for (const ext of ['HTML', 'htm', 'svg', 'js', 'exe', 'cmd', 'ps1']) {
    assert.strictEqual(sanitizeUploadFileName(`part.${ext}`, 'text/plain'), 'part.txt');
  }
  assert.strictEqual(sanitizeUploadFileName('part.svg', 'application/xml'), 'part.xml');
  for (const type of ['application/zip', 'application/x-zip-compressed']) {
    assert.strictEqual(sanitizeUploadFileName('part.exe', type), 'part.zip');
  }
  assert.strictEqual(sanitizeUploadFileName('part.eml', 'text/html'), 'part.html');
  assert.strictEqual(sanitizeUploadFileName('part.png', 'application/pdf'), 'part.pdf');
});

check('filenameLooksLikeExploit accepts normal names', () => {
  assert.strictEqual(filenameLooksLikeExploit('report.pdf'), false);
  assert.strictEqual(filenameLooksLikeExploit('Photo 2024.jpg'), false);
  assert.strictEqual(filenameLooksLikeExploit('Отчёт.pdf'), false);
});

check('filenameLooksLikeExploit rejects exploit-looking names (negative tests)', () => {
  assert.strictEqual(filenameLooksLikeExploit('<script>alert(1)</script>.png'), true);
  assert.strictEqual(filenameLooksLikeExploit('<svg onload=alert(1)>.svg'), true);
  assert.strictEqual(filenameLooksLikeExploit('<?xml version="1.0"?>.svg'), true);
  assert.strictEqual(filenameLooksLikeExploit('x<!DOCTYPE y>.xml'), true);
  assert.strictEqual(filenameLooksLikeExploit('x<!ENTITY y>.xml'), true);
  assert.strictEqual(filenameLooksLikeExploit('report{{7*7}}.pdf'), true);
  assert.strictEqual(filenameLooksLikeExploit('a${x}.pdf'), true);
  assert.strictEqual(filenameLooksLikeExploit('javascript:alert(1).png'), true);
  assert.strictEqual(filenameLooksLikeExploit('onerror=alert(1).png'), true);
  assert.strictEqual(filenameLooksLikeExploit('shell.php\u0000.jpg'), true);   // null byte
  assert.strictEqual(filenameLooksLikeExploit('../../etc/passwd'), true);      // path traversal
});

check('sanitizationReasons explains WHY a name was sanitized (for the Problems log)', () => {
  assert.deepStrictEqual(sanitizationReasons('evil' + ZW + '.png', 'image/png', 'evil.png'),
    ['invisible characters']);
  assert.deepStrictEqual(sanitizationReasons('report.txt', 'application/pdf', 'report.pdf'),
    ['wrong file type (.txt → .pdf)']);
  assert.deepStrictEqual(sanitizationReasons('photo.jfif', 'image/jpeg', 'photo.jpeg'),
    ['wrong file type (.jfif → .jpeg)']);
  assert.deepStrictEqual(sanitizationReasons('pаypal.exe', 'application/octet-stream', 'paypal.exe'),
    ['typosquatting (look-alike characters)']);
  const doctype = sanitizationReasons('a<!DOCTYPE y>.svg', 'image/svg+xml', 'a.svg');
  assert.ok(doctype.includes('exploit: XML loop (billion laughs)'));
  assert.deepStrictEqual(sanitizationReasons('clean.png', 'image/png', 'clean.png'), []);
});

console.log(`\nuploadFileName: ${passed} checks passed`);
