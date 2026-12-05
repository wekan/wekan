import { openCompoundFile } from '../../models/lib/outlookMsgFormat.js';

const STREAM_LIMIT = 16 * 1024 * 1024;
const TEXT_LIMIT = 2400;
const ROW_LIMIT = 13;
const COL_LIMIT = 6;
const RECORD_LIMIT = 250_000;
const ansi = new TextDecoder('windows-1252');

function requireValid(condition) {
  if (!condition) throw new Error('Unsupported or damaged legacy Office document');
}

function textRows(text) {
  return text.replace(/\x13[^\x14\x15]*(?:\x14|\x15)/g, '')
    .split(/[\r\n\v\f]+/)
    .map(line => line.replace(/[\x00-\x08\x0e-\x1f]/g, '').trim())
    .filter(Boolean).slice(0, 20).map(line => [line.slice(0, 100)]);
}

async function wordRows(read) {
  const word = await read('WordDocument');
  requireValid(word.readUInt16LE(0) === 0xa5ec && word.readUInt16LE(2) >= 0x00c1);
  const flags = word.readUInt16LE(10);
  requireValid(!(flags & 0x8100));
  const table = await read(flags & 0x0200 ? '1Table' : '0Table');

  // MS-DOC: the CLX maps main-story character positions to stream offsets.
  const longs = 34 + word.readUInt16LE(32) * 2;
  const pairs = longs + 2 + word.readUInt16LE(longs) * 4;
  const limit = Math.min(TEXT_LIMIT, word.readUInt32LE(longs + 14));
  const clxStart = word.readUInt32LE(pairs + 2 + 33 * 8);
  const clxEnd = clxStart + word.readUInt32LE(pairs + 6 + 33 * 8);
  requireValid(clxEnd <= table.length);
  let pos = clxStart;
  while (pos < clxEnd && table[pos] === 1) pos += 3 + table.readUInt16LE(pos + 1);
  requireValid(table[pos] === 2 && pos + 5 <= clxEnd);
  const length = table.readUInt32LE(pos + 1);
  pos += 5;
  const count = (length - 4) / 12;
  requireValid(Number.isInteger(count) && count > 0 && pos + length <= clxEnd);
  let text = '';
  for (let i = 0; i < count; i += 1) {
    const start = table.readUInt32LE(pos + i * 4);
    if (start >= limit) break;
    const end = Math.min(limit, table.readUInt32LE(pos + (i + 1) * 4));
    requireValid(end > start);
    const fc = table.readUInt32LE(pos + (count + 1) * 4 + i * 8 + 2);
    const compressed = Boolean(fc & 0x40000000);
    const offset = (fc & 0x3fffffff) / (compressed ? 2 : 1);
    const last = offset + (end - start) * (compressed ? 1 : 2);
    requireValid(Number.isInteger(offset) && last <= word.length);
    const chars = word.subarray(offset, last);
    text += compressed ? ansi.decode(chars) : chars.toString('utf16le');
  }
  return textRows(text);
}

function* biffRecords(data, start = 0) {
  let records = 0;
  for (let pos = start; pos + 4 <= data.length;) {
    requireValid(++records <= RECORD_LIMIT);
    const type = data.readUInt16LE(pos);
    const length = data.readUInt16LE(pos + 2);
    pos += 4;
    requireValid(pos + length <= data.length);
    yield { type, body: data.subarray(pos, pos + length) };
    if (type === 0x000a) return;
    pos += length;
  }
  throw new Error('Incomplete BIFF stream');
}

// MS-XLS: only a continuation inside character data starts with an encoding byte.
function sharedStrings(chunks, wanted) {
  if (!wanted.size) return new Map();
  requireValid(chunks[0]?.length >= 8);
  const count = chunks[0].readUInt32LE(4);
  const last = Math.max(...wanted);
  requireValid(last < count && last < 100_000);
  let chunk = 0;
  let pos = 8;
  function advance() {
    pos = 0;
    requireValid(++chunk < chunks.length && chunks[chunk].length > 0);
  }
  function byte() {
    if (pos === chunks[chunk].length) advance();
    return chunks[chunk][pos++];
  }
  function uint(size) {
    let n = 0;
    for (let i = 0; i < size; i += 1) n += byte() * 256 ** i;
    return n;
  }
  function skip(length) {
    while (length > 0) {
      if (pos === chunks[chunk].length) advance();
      const step = Math.min(length, chunks[chunk].length - pos);
      pos += step;
      length -= step;
    }
  }
  const found = new Map();
  for (let index = 0; index <= last; index += 1) {
    let remaining = uint(2);
    const flags = byte();
    let width = flags & 1 ? 2 : 1;
    const runs = flags & 8 ? uint(2) : 0;
    const phoneticBytes = flags & 4 ? uint(4) : 0;
    let text = '';
    while (remaining > 0) {
      if (pos === chunks[chunk].length) {
        advance();
        width = byte() & 1 ? 2 : 1;
      }
      const chars = Math.min(remaining, Math.floor((chunks[chunk].length - pos) / width));
      requireValid(chars > 0);
      if (wanted.has(index) && text.length < 100) {
        const sample = chunks[chunk].subarray(pos, pos + Math.min(chars, 100 - text.length) * width);
        text += sample.toString(width === 2 ? 'utf16le' : 'latin1');
      }
      pos += chars * width;
      remaining -= chars;
    }
    skip(runs * 4 + phoneticBytes);
    if (wanted.has(index)) found.set(index, text);
  }
  return found;
}

function rkValue(bits) {
  let number;
  if (bits & 2) number = bits >> 2;
  else {
    const bytes = Buffer.alloc(8);
    bytes.writeInt32LE(bits & ~3, 4);
    number = bytes.readDoubleLE();
  }
  return bits & 1 ? number / 100 : number;
}

async function excelRows(read) {
  const workbook = await read('Workbook', 'Book');
  let firstSheet;
  const sst = [];
  let inSst = false;
  for (const { type, body } of biffRecords(workbook)) {
    if (type === 0x0809) requireValid(body.readUInt16LE() === 0x0600);
    if (type === 0x002f) throw new Error('Encrypted BIFF workbook');
    if (type === 0x0085 && body[5] === 0 && firstSheet === undefined) firstSheet = body.readUInt32LE();
    inSst = type === 0x00fc || (inSst && type === 0x003c);
    if (inSst) sst.push(body);
  }
  requireValid(workbook.readUInt16LE(0) === 0x0809 && workbook.readUInt16LE(6) === 0x0005 && firstSheet > 0 && workbook.readUInt16LE(firstSheet) === 0x0809
    && workbook.readUInt16LE(firstSheet + 6) === 0x0010);
  const grid = [];
  const wanted = new Set();
  function cell(row, column, value) {
    if (row >= ROW_LIMIT || column >= COL_LIMIT) return;
    (grid[row] ??= Array(COL_LIMIT).fill(''))[column] = value;
  }
  for (const { type, body } of biffRecords(workbook, firstSheet)) {
    if (![0x00fd, 0x0203, 0x027e, 0x00bd, 0x0205, 0x0006, 0x0204].includes(type)) continue;
    const row = body.readUInt16LE(0);
    const col = body.readUInt16LE(2);
    if (row >= ROW_LIMIT || col >= COL_LIMIT) continue;
    if (type === 0x00fd) {
      const index = body.readUInt32LE(6);
      wanted.add(index);
      cell(row, col, { index });
    } else if (type === 0x0203 || (type === 0x0006 && body.readUInt16LE(12) !== 0xffff)) {
      cell(row, col, body.readDoubleLE(6));
    } else if (type === 0x027e) {
      cell(row, col, rkValue(body.readInt32LE(6)));
    } else if (type === 0x00bd) {
      requireValid(body.length >= 12 && (body.length - 6) % 6 === 0);
      for (let offset = 4, column = col; offset < body.length - 2 && column < COL_LIMIT; offset += 6, column += 1) {
        cell(row, column, rkValue(body.readInt32LE(offset + 2)));
      }
    } else if (type === 0x0205 && body.length >= 8 && body[7] === 0) {
      cell(row, col, body[6] ? 'TRUE' : 'FALSE');
    } else if (type === 0x0204) {
      const width = body[8] & 1 ? 2 : 1;
      const end = 9 + body.readUInt16LE(6) * width;
      requireValid(end <= body.length);
      cell(row, col, body.toString(width === 2 ? 'utf16le' : 'latin1', 9, Math.min(end, 9 + width * 100)));
    }
  }
  const strings = sharedStrings(sst, wanted);
  return Array.from(grid, row => row?.map(value => value?.index === undefined ? value : strings.get(value.index)) ?? []);
}

function pptRecord(data, offset) {
  const header = data.readUInt16LE(offset);
  const type = data.readUInt16LE(offset + 2);
  const start = offset + 8;
  const end = start + data.readUInt32LE(offset + 4);
  requireValid(end <= data.length);
  return { type, instance: header >>> 4, container: (header & 15) === 15, start, end };
}

function* pptChildren(data, parent) {
  for (let pos = parent.start; pos < parent.end;) {
    const child = pptRecord(data, pos);
    requireValid(child.end <= parent.end);
    yield child;
    pos = child.end;
  }
}

async function powerpointRows(read) {
  const current = await read('Current User');
  const data = await read('PowerPoint Document');
  requireValid(pptRecord(current, 0).type === 4086 && current.readUInt32LE(12) === 0xe391c05f);

  // MS-PPT: later edits override earlier persist-directory entries.
  const offsets = new Map();
  let editOffset = current.readUInt32LE(16);
  let documentId;
  for (let edits = 0; editOffset; edits += 1) {
    const edit = pptRecord(data, editOffset);
    requireValid(edits < 256 && edit.type === 4085 && edit.end - edit.start >= 28);
    documentId ??= data.readUInt32LE(edit.start + 16);
    const directory = pptRecord(data, data.readUInt32LE(edit.start + 12));
    requireValid(directory.type === 6002);
    for (let pos = directory.start; pos < directory.end;) {
      const header = data.readUInt32LE(pos);
      const count = header >>> 20;
      const firstId = header & 0xfffff;
      pos += 4;
      requireValid(count > 0 && pos + count * 4 <= directory.end && offsets.size + count <= 100_000);
      for (let i = 0; i < count; i += 1, pos += 4) {
        if (!offsets.has(firstId + i)) offsets.set(firstId + i, data.readUInt32LE(pos));
      }
    }
    const previous = data.readUInt32LE(edit.start + 8);
    requireValid(previous < editOffset);
    editOffset = previous;
  }
  requireValid(offsets.has(documentId));
  const document = pptRecord(data, offsets.get(documentId));
  requireValid(document.type === 1000 && document.container);
  let slideId;
  const snippets = [];
  let remaining = TEXT_LIMIT;
  let records = 0;
  function collect(record) {
    if (record.type === 4000 || record.type === 4008) {
      const wide = record.type === 4000;
      const sample = data.subarray(record.start, Math.min(record.end, record.start + remaining * (wide ? 2 : 1)));
      const text = sample.toString(wide ? 'utf16le' : 'latin1');
      snippets.push(text);
      remaining -= Math.max(1, text.length);
    }
  }
  for (const list of pptChildren(data, document)) {
    if (list.type !== 4080 || list.instance !== 0) continue;
    for (const record of pptChildren(data, list)) {
      if (record.type === 1011) {
        if (slideId !== undefined) break;
        slideId = data.readUInt32LE(record.start);
      } else if (slideId !== undefined && remaining > 0) collect(record);
    }
    break;
  }
  requireValid(offsets.has(slideId));
  const slide = pptRecord(data, offsets.get(slideId));
  requireValid(slide.type === 1006 && slide.container);
  function collectFromShapes(parent, depth) {
    requireValid(depth < 32);
    for (const record of pptChildren(data, parent)) {
      requireValid(++records <= RECORD_LIMIT);
      if (remaining <= 0) return;
      if (record.container || record.type === 0xf00d) collectFromShapes(record, depth + 1);
      else collect(record);
    }
  }
  if (remaining > 0) collectFromShapes(slide, 0);
  return textRows(snippets.join('\r'));
}

export async function legacyOfficeThumbnailRows(kind, data) {
  // Bound the bytes visited even if damaged allocation tables refer to the same sector repeatedly.
  let bytesLeft = STREAM_LIMIT * 3;
  const compound = await openCompoundFile((offset, length) => {
    bytesLeft -= length;
    requireValid(bytesLeft >= 0);
    return data.subarray(offset, offset + length);
  }, data.length);
  const read = async (...names) => {
    const name = names.find(candidate => compound.streams.has(candidate));
    requireValid(name !== undefined);
    const bytes = await compound.read(name, STREAM_LIMIT);
    requireValid(bytes?.length === compound.streams.get(name).size && bytes.length > 0);
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  };
  const render = { doc: wordRows, xls: excelRows, ppt: powerpointRows }[kind];
  const rows = await render(read);
  requireValid(rows.some(row => row.some(value => value !== '' && value !== undefined)));
  return rows;
}
