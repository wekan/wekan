// "Import many boards": several export files of one tool, or one .zip that
// holds them, each imported as its own board - what a Trello .zip of many
// boards does, for every import source. The import page and api.py build the
// same document per file that a single import sends (models/lib/importSourceShape.js).
// Plain JavaScript, so tests/importManyFiles.test.cjs runs it in Node.

import { unzipSync } from 'fflate';
import { readCsv } from './todoistCsvFormat.js';
import { csvSeparatorOf } from './csvImportMapping.js';
import { IMPORT_SOURCES } from './importSources.js';
import { massExportFilename } from './exportFields.js';
import { parseJiraMarkup } from './jiraHtmlImport.js';
import { isJiraCsv, parseJiraCsv } from './jiraCsvImport.js';

// What each source's file is sent as comes from the one description of every
// source (models/lib/importSources.js); these lists are read from it.
const keysWhere = test => IMPORT_SOURCES.filter(test).map(source => source.key);
// The import file is an Excel workbook: sent as { excelBase64 }.
export const EXCEL_SOURCES = keysWhere(source => source.send === 'excel');
// A .zip is ONE export of these tools (and of WeKan, with attachments): it is
// a board, not a container of boards.
export const ZIP_EXPORT_SOURCES = keysWhere(source => Boolean(source.zipSend));
// The import reads the file's text.
export const TEXT_SOURCES = keysWhere(source => source.send === 'text');
// Imported by their own creators, not the generalized importer: "One board
// per project" does not apply to them.
export const OWN_CREATOR_SOURCES = keysWhere(source => source.creator !== 'generalized');
export const isGeneralizedSource = source => !OWN_CREATOR_SOURCES.includes(source);

export const MAX_MANY_FILES = 500;
export const MAX_MANY_BYTES = 200 * 1024 * 1024;

const byteLimitReason = `more than ${MAX_MANY_BYTES / 1024 / 1024} MB in all`;

export async function readBulkImportFiles(fileList) {
  const chosen = [];
  const skipped = [];
  for (const file of fileList) {
    try {
      chosen.push({ name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) });
    } catch (error) {
      skipped.push(`${file.name}: ${error?.message || 'could not read file'}`);
    }
  }
  return { chosen, skipped };
}

const extensionOf = name => {
  const match = /\.([a-z0-9]+)$/i.exec(String(name || ''));
  return match ? match[1].toLowerCase() : '';
};
const isNoise = path => /(^|\/)(__MACOSX\/|\.)/.test(path) || /\/$/.test(path);

const isBoardJson = name => !/[\\/]/.test(name) && !isNoise(name) && extensionOf(name) === 'json';

function isWekanBoardArchive(bytes) {
  let native = false;
  let boardCount = 0;
  unzipSync(bytes, { filter: ({ name }) => {
    if (/(^|\/)wekan\.json$/.test(name)) native = true;
    if (isBoardJson(name)) boardCount++;
    return false;
  } });
  return native && boardCount <= 1;
}

const isBoardZip = name => !/[\\/]/.test(name) && extensionOf(name) === 'zip';

function containsOnlyBoardZips(bytes) {
  let boardCount = 0;
  let otherEntries = false;
  unzipSync(bytes, { filter: ({ name }) => {
    if (isNoise(name) || name === 'skipped.txt') return false;
    if (isBoardZip(name)) boardCount++;
    else otherEntries = true;
    return false;
  } });
  return boardCount > 0 && !otherEntries;
}

function toBase64(bytes) {
  if (typeof Buffer !== 'undefined') return Buffer.from(bytes).toString('base64');
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary); // eslint-disable-line no-undef
}

// files: [{ name, bytes: Uint8Array }] as chosen. A .zip that is not one export
// of the source is opened and each file in it becomes one file to import.
// Returns { files, skipped: [reason] }.
export function expandFiles(source, files) {
  const out = [];
  const skipped = [];
  let total = 0;
  const limitReason = (count, bytes) => {
    if (count > MAX_MANY_FILES) return `more than ${MAX_MANY_FILES} files`;
    if (bytes > MAX_MANY_BYTES) return byteLimitReason;
    return '';
  };
  const take = (name, bytes) => {
    const reason = limitReason(out.length + 1, total + bytes.length);
    if (reason) { skipped.push(`${name}: ${reason}`); return; }
    total += bytes.length;
    out.push({ name, bytes });
  };
  for (const file of files || []) {
    const name = String(file.name || 'file');
    if (extensionOf(name) !== 'zip') {
      take(name, file.bytes);
      continue;
    }
    let entries;
    const archiveSkipped = [];
    let bulkZip = false;
    try {
      if (source === 'wekan' && isWekanBoardArchive(file.bytes)) {
        take(name, file.bytes);
        continue;
      }
      if (source !== 'wekan' && ZIP_EXPORT_SOURCES.includes(source)) {
        bulkZip = name.toLowerCase() === massExportFilename(source) || containsOnlyBoardZips(file.bytes);
        if (!bulkZip) {
          take(name, file.bytes);
          continue;
        }
      }
      // Sizes are checked before inflating: an entry's declared size is
      // what fflate's filter sees.
      let count = out.length;
      let declared = total;
      entries = unzipSync(file.bytes, { filter: entry => {
        if (isNoise(entry.name) || (source === 'wekan' && !isBoardJson(entry.name))) return false;
        if (bulkZip && !isBoardZip(entry.name)) return false;
        const size = entry.originalSize || 0;
        const reason = limitReason(count + 1, declared + size);
        if (reason) {
          archiveSkipped.push(`${name}/${entry.name}: ${reason}`);
          return false;
        }
        count++;
        declared += size;
        return true;
      } });
    } catch (error) {
      skipped.push(`${name}: not a readable .zip`);
      continue;
    }
    const paths = Object.keys(entries).sort();
    for (const reason of archiveSkipped) skipped.push(reason);
    if (bulkZip && !paths.length && !archiveSkipped.length) skipped.push(`${name}: no board ZIP files`);
    if (source === 'wekan' && !paths.length && !archiveSkipped.length) skipped.push(`${name}: no board JSON files`);
    paths.forEach(path => take(`${name}/${path}`, entries[path]));
  }
  return { files: out, skipped };
}

// The document a single import of this file sends, for `source`.
export function documentForFile(source, name, bytes) {
  const ext = extensionOf(name);
  // An Outlook .msg, the Teams export's .tar: the bytes themselves.
  if ((IMPORT_SOURCES.find(s => s.key === source)?.binaryFiles || []).includes(`.${ext}`)) return { binaryBase64: toBase64(bytes) };
  if (EXCEL_SOURCES.includes(source) || (source === 'plane' && ext === 'xlsx')) {
    return source === 'plane' ? { xlsxBase64: toBase64(bytes) } : { excelBase64: toBase64(bytes) };
  }
  if (ext === 'zip' && ZIP_EXPORT_SOURCES.includes(source) && source !== 'wekan') return { zipBase64: toBase64(bytes) };
  const text = new TextDecoder('utf-8').decode(bytes).replace(/^﻿/, '');
  if (source === 'jira' && text.trimStart().startsWith('<')) return parseJiraMarkup(text);
  if (source === 'jira' && (ext === 'csv' || (!/^[\[{]/.test(text.trimStart()) && isJiraCsv(text)))) return parseJiraCsv(text);
  if (source === 'csv') {
    // As the import page: a tab separated file is read with tabs, so a value
    // with a comma in it stays one value, and a file with more semicolons than
    // commas in its first line is semicolon separated.
    return readCsv(text, 'CSV', csvSeparatorOf(text)).filter(row => row.some(cell => String(cell).trim()));
  }
  if (TEXT_SOURCES.includes(source)) return text;
  return JSON.parse(text);
}
