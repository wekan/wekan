'use strict';
// Server-only: what importBoard reads for an Import page upload that was
// streamed to the local disk (server/lib/importUpload.js), by the source's
// own way of reading (models/lib/importSources.js):
//   a .zip that is one export of the tool -> { zipFile, maxBytes, inflateLimit }
//                                            (opened from disk, never whole)
//   mail                                  -> { mboxFile }   (a message at a time)
//   a binary file (.msg, .tar)            -> { binaryFile }
//   a workbook                            -> { excelBase64 } / { xlsxBase64 }
//   JSON                                  -> the parsed document
//   text                                  -> the text
// A zip's entries may inflate to the administrator's limit, or with none to
// the free disk space - what unpacking it there could take.
const fs = require('fs');
const { takeUpload } = require('./importUpload');
const { roomFor, importLimitBytes } = require('./importDiskSpace');
const { isZipMagic } = require('./zipSource');

class UploadError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

async function startsAsZip(file) {
  const fd = await fs.promises.open(file, 'r');
  const head = Buffer.alloc(4);
  try { await fd.read(head, 0, 4, 0); } finally { await fd.close(); }
  return isZipMagic(head);
}

async function startsAsXml(file) {
  const fd = await fs.promises.open(file, 'r');
  const head = Buffer.alloc(4096);
  let position = 0;
  try {
    while (true) {
      const { bytesRead } = await fd.read(head, 0, head.length, position);
      if (!bytesRead) return false;
      let index = position === 0 && head[0] === 0xef && head[1] === 0xbb && head[2] === 0xbf ? 3 : 0;
      while (index < bytesRead && [0x20, 0x09, 0x0a, 0x0d].includes(head[index])) index++;
      if (index < bytesRead) return head[index] === 0x3c;
      position += bytesRead;
    }
  } finally { await fd.close(); }
}

async function startsAsJiraCsv(file) {
  const fd = await fs.promises.open(file, 'r');
  const head = Buffer.alloc(65536);
  try {
    const { bytesRead } = await fd.read(head, 0, head.length, 0);
    const text = head.subarray(0, bytesRead).toString('utf8');
    const line = text.split(/\r?\n/, 1)[0];
    if (!/issue key/i.test(line) || !/issue id/i.test(line)) return false;
    if (bytesRead === head.length && line.length === text.length) {
      throw new UploadError('invalid-import-format', 'The Jira CSV header is too long.');
    }
    return require('../../models/lib/jiraCsvImport.js').isJiraCsv(line);
  } finally { await fd.close(); }
}

async function uploadedImportValue(uploadId, userId, source, { setting = {}, spec } = {}) {
  const upload = takeUpload(uploadId, userId, source);
  if (!upload) throw new UploadError('import-upload-not-found', 'The uploaded file is not there any more; choose it again');
  if (source === 'hackernews') return {}; // withStories streams the owner-checked file.
  const { file } = upload;
  const limit = importLimitBytes(setting);
  if (spec && spec.zipSend === 'zip' && await startsAsZip(file)) {
    const room = await roomFor(require('path').dirname(file));
    return { zipFile: file, maxBytes: limit, inflateLimit: limit || (room === Infinity ? 0 : room) };
  }
  if (source === 'confluence' || source === 'applefreeform' || source === 'whiteboard') {
    const fd = await fs.promises.open(file, 'r');
    const head = Buffer.alloc(4096);
    try { await fd.read(head, 0, head.length, 0); } finally { await fd.close(); }
    const first = head.toString('utf8').trimStart()[0];
    if (first === '%' && head.toString('ascii', 0, 5) === '%PDF-') return WHITEBOARD_PDF;
    if (source === 'whiteboard') {
      if (first === '<') return WHITEBOARD_SVG;
      throw new UploadError('invalid-import-format', 'Expected a PDF or SVG.');
    }
    if (source === 'applefreeform') throw new UploadError('invalid-import-format', 'Expected a Freeform PDF.');
    if (first && !['{', '['].includes(first)) {
      return require('./confluenceDatabaseFile').readDatabaseFile(fs.createReadStream(file, { encoding: 'utf8' }), first === '<');
    }
  }
  if (source === 'mail') return { mboxFile: file };
  // An Outlook .msg or the Teams export's .tar: read as bytes from the disk.
  if (spec && Array.isArray(spec.binaryFiles) && spec.binaryFiles.some(ext => String(upload.name || '').toLowerCase().endsWith(ext))) {
    return { binaryFile: file };
  }
  // CSV/TSV: the rows, parsed on the server as the page parses a pasted text.
  if (source === 'csv') {
    try {
      return await require('./csvUpload').readCsvUploadRows(file);
    } catch (e) {
      throw new UploadError(e.code || 'invalid-import-format', e.message);
    }
  }
  if (spec && spec.send === 'excel') {
    const base64 = (await fs.promises.readFile(file)).toString('base64');
    return source === 'plane' ? { xlsxBase64: base64 } : { excelBase64: base64 };
  }
  if (source === 'plane' && /\.xlsx$/i.test(upload.name || '')) {
    return { xlsxBase64: (await fs.promises.readFile(file)).toString('base64') };
  }
  if (source === 'jira' && await startsAsXml(file)) {
    const { size } = await fs.promises.stat(file);
    if (size > MAX_TEXT_BYTES) throw new UploadError('import-too-large', `A Jira XML file is read as one text, at most ${MAX_TEXT_BYTES} bytes`);
    try {
      return require('../../models/lib/jiraHtmlImport.js').parseJiraMarkup(await fs.promises.readFile(file, 'utf8'));
    } catch (e) {
      throw new UploadError('invalid-import-format', e.message);
    }
  }
  if (source === 'jira' && await startsAsJiraCsv(file)) {
    const { size } = await fs.promises.stat(file);
    if (size > MAX_TEXT_BYTES) throw new UploadError('import-too-large', `A Jira CSV file is read as one text, at most ${MAX_TEXT_BYTES} bytes`);
    try {
      return require('../../models/lib/jiraCsvImport.js').parseJiraCsv(await fs.promises.readFile(file, 'utf8'));
    } catch (e) {
      throw new UploadError('invalid-import-format', e.message);
    }
  }
  // JSON is built from the file a chunk at a time (server/lib/streamJson.js):
  // a JavaScript string cannot exceed about 512 MB, so a larger export could
  // not be read as text at all.
  if (spec && spec.send === 'json') {
    try {
      return await require('./streamJson').parseJsonStream(fs.createReadStream(file, { encoding: 'utf8' }));
    } catch (e) {
      throw new UploadError('invalid-import-format', `The file is not JSON: ${e.message}`);
    }
  }
  // A Mattermost bulk export is JSON Lines: read a line at a time, each line
  // parsed on its own.
  if (source === 'mattermost') {
    const readline = require('readline');
    const lines = [];
    let n = 0;
    for await (const line of readline.createInterface({ input: fs.createReadStream(file, { encoding: 'utf8' }), crlfDelay: Infinity })) {
      n += 1;
      if (!line.trim()) continue;
      try { lines.push(JSON.parse(n === 1 ? line.replace(/^\uFEFF/, '') : line)); } catch (e) {
        throw new UploadError('invalid-import-format', `Line ${n} is not JSON`);
      }
    }
    return { jsonLines: lines };
  }
  // The other text formats are parsed as one text; past what one string can
  // hold that is refused with its reason rather than failing as out of memory.
  const { size } = await fs.promises.stat(file);
  if (size > MAX_TEXT_BYTES) {
    throw new UploadError('import-too-large', `A ${source} file is read as one text, at most ${MAX_TEXT_BYTES} bytes`);
  }
  return (await fs.promises.readFile(file, 'utf8')).replace(/^\uFEFF/, '');
}
const MAX_TEXT_BYTES = 256 * 1024 * 1024;

// A private marker. Neither a JSON upload nor DDP can supply this value.
const WHITEBOARD_PDF = Symbol('Whiteboard PDF');
const WHITEBOARD_SVG = Symbol('Whiteboard SVG');
module.exports = { WHITEBOARD_PDF, WHITEBOARD_SVG, uploadedImportValue, UploadError, MAX_TEXT_BYTES };
