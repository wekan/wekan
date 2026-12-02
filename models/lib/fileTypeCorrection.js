'use strict';

// General, storage-agnostic file-type detection + extension correction.
//
// The problem this solves (reported in the field): files were uploaded with a
// WRONG or MISSING extension, so double-clicking them on the desktop opened the
// wrong application. This detects the REAL type from the file's first bytes and
// re-stores the attachment/avatar with the correct extension.
//
// It reuses the same streaming approach the attachment migration/move code uses
// (models/lib/fileStoreStrategy.js: getReadStream()/moveToStorage()), so it works
// for every storage backend — filesystem, GridFS and cloud — without loading the
// whole file into RAM: only a small header is streamed to WRITABLE_PATH/files/temp,
// file-type/native or bundled libmagic detects the MIME type, then the temp file is deleted.

const fs = require('fs');
const path = require('path');
const { detectMimeFile } = require('./mimeDetection');
const { sanitizeUploadFileName } = require('./uploadFileName');

// How many bytes from the start of the file are enough to detect its type. libmagic
// (`file`) reads only a small header; 64 KiB is generous and keeps RAM/disk tiny.
const HEADER_BYTES = 64 * 1024;

// Resolve WRITABLE_PATH/files/temp from the factory's storage path
// (WRITABLE_PATH/files/attachments -> WRITABLE_PATH/files/temp) and make sure it
// exists. Returns the temp directory path.
function ensureTempDir(storagePath) {
  const tempDir = path.join(path.dirname(String(storagePath || process.cwd())), 'temp');
  try {
    fs.mkdirSync(tempDir, { recursive: true });
  } catch (e) {
    // Directory may already exist or be un-createable; the caller handles write
    // errors from the actual temp file below.
  }
  return tempDir;
}

// Stream at most maxBytes from readStream into tempPath, then stop reading (so a
// large file is never fully read). Resolves when the header is written, rejects on
// any error after removing the partial temp file.
function streamHeaderToTemp(readStream, tempPath, maxBytes = HEADER_BYTES) {
  return new Promise((resolve, reject) => {
    let written = 0;
    let done = false;
    const writeStream = fs.createWriteStream(tempPath);

    const cleanupAndReject = err => {
      if (done) return;
      done = true;
      try { readStream.destroy(); } catch (e) { /* ignore */ }
      // Remove the partial header file only AFTER the write stream has fully closed, then
      // reject. fs.createWriteStream opens the file asynchronously, so unlinking before the
      // stream closes could race the open and leave the partial file behind — a caller that
      // checks for the temp file right after the rejection would still see it.
      let settled = false;
      const removeAndReject = () => {
        if (settled) return;
        settled = true;
        fs.promises.unlink(tempPath).catch(() => {}).finally(() => reject(err));
      };
      if (writeStream.destroyed) { removeAndReject(); return; }
      writeStream.once('close', removeAndReject);
      try { writeStream.destroy(); } catch (e) { /* ignore */ }
      setTimeout(removeAndReject, 200); // fallback if 'close' never fires
    };

    const finish = () => {
      if (done) return;
      done = true;
      try { readStream.destroy(); } catch (e) { /* ignore */ }
      writeStream.end(() => resolve(tempPath));
    };

    readStream.on('error', cleanupAndReject);
    writeStream.on('error', cleanupAndReject);

    readStream.on('data', chunk => {
      if (done) return;
      let buf = chunk;
      if (written + buf.length >= maxBytes) {
        buf = buf.slice(0, maxBytes - written);
        writeStream.write(buf);
        written += buf.length;
        finish(); // enough header collected — stop streaming
        return;
      }
      written += buf.length;
      writeStream.write(buf);
    });
    readStream.on('end', finish);
  });
}

// Detect binary formats by magic bytes with the maintained JavaScript
// `file-type` dependency. It intentionally does not identify text formats, so
// libmagic remains a bounded fallback for text and uncommon formats.
// These formats can be reported as generic text by libmagic. Recognize only
// structural signatures at the start of the actual file.
function structuredTextMime(header) {
  const text = header.toString('utf8').replace(/^\uFEFF/, '');
  if (/^\s*ISO-10303-21\s*;\s*HEADER\s*;/i.test(text)) return 'model/step';
  if (/^(?:\s*999[ \t]*\r?\n[^\r\n]*\r?\n)*\s*0[ \t]*\r?\n[ \t]*SECTION[ \t]*\r?\n[ \t]*2[ \t]*\r?\n[ \t]*HEADER\b/i.test(text)) return 'image/vnd.dxf';
  const boundary = text.search(/\r?\n\r?\n/);
  if (boundary < 0) return undefined;
  const headers = text.slice(0, boundary);
  const lines = headers.split(/\r?\n/);
  if (lines.every((line, index) => /^[!-9;-~]+:/.test(line) || (index > 0 && /^[ \t]/.test(line))) &&
      /^From:[ \t]*[^\r\n]+/im.test(headers) &&
      /^Date:[ \t]*[^\r\n]+/im.test(headers) &&
      /^(?:Subject|Message-ID|X-Mozilla-Status):/im.test(headers)) return 'message/rfc822';
  return undefined;
}

async function detectedFileMime(filePath) {
  try {
    const { fileTypeFromFile } = await import('file-type');
    const type = await fileTypeFromFile(String(filePath));
    if (type && type.mime) return String(type.mime).toLowerCase();
  } catch (e) {
    // Detection failure must not prevent reading an existing stored file.
  }
  const detected = await detectMimeFile(String(filePath));
  if (detected && !['text/plain', 'text/html', 'application/octet-stream'].includes(detected)) return detected;
  try {
    const handle = await fs.promises.open(filePath, 'r');
    try {
      const header = Buffer.alloc(HEADER_BYTES);
      const { bytesRead } = await handle.read(header, 0, header.length, 0);
      return structuredTextMime(header.subarray(0, bytesRead)) || detected;
    } finally { await handle.close(); }
  } catch (e) { return detected; }
}

// Detect the real MIME type of an existing stored file by streaming a small header
// to a temp file, running `file` on it, then deleting the temp file. storage-agnostic.
// Returns the MIME string or undefined.
async function detectStoredFileMime(fileObj, fileStoreStrategyFactory, versionName = 'original') {
  if (!fileObj || !fileObj.versions || !fileStoreStrategyFactory) return undefined;
  const version = fileObj.versions[versionName] || fileObj.versions[Object.keys(fileObj.versions)[0]];
  if (!version) return undefined;

  const strategy = fileStoreStrategyFactory.getFileStrategy(fileObj, versionName in fileObj.versions ? versionName : Object.keys(fileObj.versions)[0]);
  let readStream;
  const tempDir = ensureTempDir(fileStoreStrategyFactory.storagePath);
  let scratch;
  try {
    scratch = await fs.promises.mkdtemp(path.join(tempDir, 'detect-'));
    const tempPath = path.join(scratch, 'header');
    readStream = strategy.getReadStream();
    if (!readStream) return undefined;
    await streamHeaderToTemp(readStream, tempPath);
    const detected = await detectedFileMime(tempPath);
    return detected;
  } catch (e) {
    return undefined;
  } finally {
    readStream?.destroy();
    if (scratch) await fs.promises.rm(scratch, { recursive: true, force: true }).catch(() => {});
  }
}

// Compute the corrected name for an existing file from its detected MIME type,
// WITHOUT touching storage. Returns { name, changed, detectedMime }.
async function correctedNameForStoredFile(fileObj, fileStoreStrategyFactory) {
  const detectedMime = await detectStoredFileMime(fileObj, fileStoreStrategyFactory);
  if (!detectedMime) {
    return { name: fileObj && fileObj.name, changed: false, detectedMime: undefined };
  }
  const corrected = sanitizeUploadFileName(fileObj.name, detectedMime);
  return {
    name: corrected,
    changed: corrected !== fileObj.name,
    detectedMime,
  };
}

module.exports = {
  HEADER_BYTES,
  ensureTempDir,
  streamHeaderToTemp,
  detectedFileMime,
  detectStoredFileMime,
  correctedNameForStoredFile,
};
