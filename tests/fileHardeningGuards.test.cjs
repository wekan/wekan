'use strict';

// Source-level guards for the upload/serve file-hardening wiring that cannot be
// require()d under plain Node (they pull in Meteor / ESM-only modules). These lock
// in that each requirement stays wired where it belongs.
//
// Run: node tests/fileHardeningGuards.test.cjs

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const read = rel => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

let passed = 0;
function check(name, fn) { fn(); passed += 1; console.log('  ok -', name); }

console.log('fileHardeningGuards:');

check('upload rejects exploit filenames, EICAR virus test files, and corrects names', () => {
  const fv = read('models/fileValidation.js');
  assert.ok(/filenameLooksLikeExploit/.test(fv), 'exploit filename rejection');
  assert.ok(/looksLikeMalwareTestFile/.test(fv) && /EICAR-STANDARD-ANTIVIRUS-TEST-FILE/.test(fv),
    'EICAR virus-test-file rejection');
});

check('attachments upload hook: sanitize exploits -> reject exploit name -> correct extension', () => {
  const s = read('models/attachments.server.js');
  assert.ok(/sanitizeUploadedFileExploits/.test(s), 'exploit sanitize before move');
  assert.ok(/filenameLooksLikeExploit/.test(s) && /Attachments\.removeAsync/.test(s), 'reject exploit filename');
  assert.ok(/detectStoredFileMime/.test(s) && /sanitizeUploadFileName/.test(s) && /rename\(fileObj/.test(s),
    'detect real type + correct stored name/extension');
});

check('avatars upload hook: sanitize exploits + correct extension', () => {
  const s = read('models/avatars.server.js');
  assert.ok(/sanitizeUploadedFileExploits/.test(s), 'exploit sanitize');
  assert.ok(/detectStoredFileMime/.test(s) && /sanitizeUploadFileName/.test(s) && /rename\(fileObj/.test(s),
    'correct stored name/extension');
});

check('exploit sanitize is a general function covering SVG JS + XML loops', () => {
  const s = read('models/lib/sanitizeUploadedFile.js');
  assert.ok(/sanitizeUploadedFileExploits/.test(s) && /isSvgFile/.test(s) && /sanitizeSvgFile\b/.test(s));
});

check('streaming move/copy: disk-space precheck + stop-and-remove partial on error', () => {
  const s = read('models/lib/fileStoreStrategy.js');
  assert.ok(/hasEnoughDiskSpace/.test(s), 'disk-space precheck before filesystem write');
  assert.ok(/unlink\(filePath\)/.test(s), 'moveToStorage removes partial destination on error');
  assert.ok(/unlink\(tempPath\)/.test(s), 'copyFile removes partial temp on error');
});

check('serve-time sanitizer removes exploits from existing files while streaming', () => {
  const s = read('models/lib/serveFileSanitizer.js');
  assert.ok(/headLooksDangerous/.test(s), 'sniffs the file start');
  assert.ok(/<!doctype\|<!entity/.test(s), 'detects start of an XML loop tag');
  assert.ok(/MAX_SANITIZE_BYTES/.test(s) && /Refusing to serve dangerous file over sanitization limit/.test(s),
    'oversized dangerous files are refused, never flushed unsanitized');
  const hs = read('models/lib/httpStream.js');
  assert.ok(/createServeSanitizer/.test(hs), 'wired into the single download choke point');
  assert.match(hs, /serveFileSanitizer unavailable[\s\S]*http\.response\.statusCode = 500;[\s\S]*http\.response\.end\(\);[\s\S]*return;/,
    'sanitizer initialization failure refuses the download');
});

check('migrations fix + sanitize the filename, sanitize content, and number collisions', () => {
  const s = read('models/lib/fileStoreStrategy.js');
  // moveToStorage: content exploit sanitize + general name finalize (detect type,
  // fix extension/length, homoglyphs, numbering) saved at the destination.
  assert.ok(/sanitizeUploadedFileExploits/.test(s), 'moveToStorage sanitizes content exploits');
  assert.ok(/fs\.linkSync/.test(s) && /COPYFILE_EXCL/.test(s), 'physical rename exclusively allocates the destination');
  // copyFile: sanitize content + name too.
  assert.ok(/copyName/.test(s) && /sanitizeUploadFileName/.test(s), 'copyFile sanitizes the copied name');
  assert.ok(/error.code !== 'EEXIST'/.test(s), 'physical path collision is handled');
});

check('existing-file extension corrector reuses the general detector, admin-only + bounded', () => {
  const s = read('server/migrations/correctFileExtensions.js');
  assert.ok(/correctedNameForStoredFile/.test(s), 'reuses the general detector');
  assert.ok(/isAdmin/.test(s), 'admin only');
  assert.ok(/limit/.test(s) && /rename\(fileObj/.test(s), 'bounded batch + renames');
});

check('detector streams only a small header to temp and always deletes it', () => {
  const s = read('models/lib/fileTypeCorrection.js');
  assert.ok(/getReadStream/.test(s), 'reads via the storage strategy (any backend)');
  assert.ok(/HEADER_BYTES/.test(s) && /streamHeaderToTemp/.test(s), 'bounded header streaming');
  assert.ok(/detectMimeFile/.test(s), 'uses shared native/portable libmagic detection');
  assert.ok(/execFile\('file'/.test(read('models/lib/mimeDetection.js')), 'native file detection never uses a shell');
  assert.ok(/unlink\(tempPath\)/.test(s) && /finally/.test(s), 'temp file always deleted');
});

check('filename/content sanitization is logged to Admin Panel / Problems with context', () => {
  // Catalog keys for the sanitized events + EICAR malware.
  const cat = read('models/lib/securityCategories.js');
  assert.ok(/'file\.sanitize'/.test(cat) && /'file\.content'/.test(cat) && /'file\.malware'/.test(cat));
  // The logger records who (userId) + why + where (board/swimlane/list/card/org/team).
  const log = read('server/lib/filenameSanitizeLog.js');
  assert.ok(/logFilenameSanitized/.test(log) && /logContentSanitized/.test(log));
  assert.ok(/resolveFileContext/.test(log) && /action: 'sanitized'/.test(log));
  const ctx = read('server/lib/fileContext.js');
  assert.ok(/boardTitle/.test(ctx) && /swimlaneTitle/.test(ctx) && /cardTitle/.test(ctx), 'board/swimlane/card');
  assert.ok(/orgNames/.test(ctx) && /teamNames/.test(ctx) && /uploaderName/.test(ctx) && /uploadedAt/.test(ctx),
    'org/team/uploader/when');
  // Wired at every fix point: upload, migration, existing-file, and viewing.
  assert.ok(/logFilenameSanitized|logContentSanitized/.test(read('models/attachments.server.js')), 'attachment upload');
  assert.ok(/logFilenameSanitized|logContentSanitized/.test(read('models/avatars.server.js')), 'avatar upload');
  assert.ok(/logContentSanitized/.test(read('models/lib/fileStoreStrategy.js')), 'migration');
  assert.ok(/logFilenameSanitized/.test(read('server/migrations/correctFileExtensions.js')), 'existing-file');
  assert.ok(/logContentSanitized/.test(read('models/lib/httpStream.js')), 'viewing/serve');
  // The report shows the uploader column. It is now a column in the shared
  // table page's event-stream spec (docs/Features/Table.md), rendered as a
  // link via the shared .js-table-page-edit-user handler - which lives on the
  // shared table page itself, not on this report: it is identical for every
  // table, and three reports each had their own copy of it before.
  const reportsJs = read('client/components/settings/adminProblems.js');
  assert.ok(/EVENT_STREAM_COLUMNS[\s\S]*labelKey: 'username'[\s\S]*userId: r => r.userId/.test(reportsJs), 'uploader column in report');
  assert.ok(/js-table-page-edit-user/.test(read('client/components/settings/tablePage.js')),
    'uploader cell opens the edit-user popup');
});

console.log(`\nfileHardeningGuards: ${passed} checks passed`);
