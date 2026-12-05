import { legacyOfficeThumbnailRows } from './legacyOfficeThumbnail.js';
import { dxfThumbnailPaths } from './dxfThumbnail.js';
import fs from 'node:fs/promises';
import path from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { Worker } from 'node:worker_threads';
import { Parser } from 'htmlparser2';
import { ZipDirectory } from '../../models/lib/zipDirectory.js';
import { OdfBlocks } from '../../models/lib/odfBlocks.js';
import thumbnailRules from '../../models/lib/attachmentThumbnail.js';
import previewStore from './attachmentPreviewStore.js';
import { boundedStreamBuffer } from './imageGif.js';

const { THUMBNAIL_EDGE } = thumbnailRules;
export const DOCUMENT_MAX_BYTES = 16 * 1024 * 1024;
const ODF_PART_BYTES = 1024 * 1024;
const MAX_PENDING = 24;
const MAX_RUNNING = 2;
const RENDER_TIMEOUT_MS = 15_000;
const MAX_ROWS = 20;
const building = new Map();
const waiting = [];
let active = 0;

async function odfInput(kind, data) {
  const zip = await new ZipDirectory({ size: data.length, bytes: (a, b) => data.subarray(a, b) }).open();
  if (zip.count > 2048) throw new Error('OpenDocument archive has too many entries');
  let content;
  for await (const entry of zip.entries()) {
    if (!['Thumbnails/thumbnail.png', 'content.xml'].includes(entry.name)
      || entry.size > ODF_PART_BYTES || entry.compressedSize > ODF_PART_BYTES) continue;
    const start = await zip.dataStart(entry);
    const raw = data.subarray(start, start + entry.compressedSize);
    if (raw.length !== entry.compressedSize) continue;
    const bytes = entry.method === 0 ? raw
      : entry.method === 8 ? inflateRawSync(raw, { maxOutputLength: ODF_PART_BYTES }) : null;
    if (!bytes || bytes.length !== entry.size) continue;
    if (entry.name === 'Thumbnails/thumbnail.png'
      && bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) {
      return { kind: 'embedded', input: bytes };
    }
    if (entry.name === 'content.xml') content = bytes;
  }
  if (!content) throw new Error('OpenDocument has no readable first page');

  const blocks = new OdfBlocks();
  const rows = [];
  let pages = 0;
  let stopped = false;
  const parser = new Parser({
    onopentag(name, attrs) {
      if (blocks.scopes.length >= 128) throw new Error('OpenDocument XML is too deeply nested');
      blocks.open(name, attrs);
    },
    ontext: text => blocks.addText(text),
    onclosetag(name) {
      blocks.close(name);
      for (let block = blocks.take(); block && rows.length < MAX_ROWS; block = blocks.take()) {
        if (block.kind === 'page') {
          pages += 1;
          if (kind !== 'odt' && pages > 1) stopped = true;
        } else if (block.kind === 'row') {
          rows.push(block.cells.slice(0, 6).map(text => text.slice(0, 100)));
        } else {
          rows.push([block.text.slice(0, 100)]);
        }
        if (stopped || rows.length === MAX_ROWS) break;
      }
      if (stopped || rows.length === MAX_ROWS) parser.pause();
    },
  }, { xmlMode: true, decodeEntities: true });
  parser.end(content.toString('utf8'));
  return { kind, rows };
}

export async function renderDocumentThumbnail(kind, data, workerSource) {
  if (!Buffer.isBuffer(data) || data.length === 0 || data.length > DOCUMENT_MAX_BYTES) {
    throw new Error('Document exceeds the thumbnail conversion limit');
  }
  let parameters = { kind, input: data };
  if (['odt', 'ods', 'odp'].includes(kind)) parameters = await odfInput(kind, data);
  if (['doc', 'xls', 'ppt'].includes(kind)) parameters = { kind, rows: await legacyOfficeThumbnailRows(kind, data) };
  if (kind === 'dxf') parameters.input = dxfThumbnailPaths(data);
  return new Promise((resolve, reject) => {
    const worker = new Worker(workerSource, {
      eval: true,
      execArgv: [],
      workerData: { ...parameters, edge: THUMBNAIL_EDGE },
      resourceLimits: { maxOldGenerationSizeMb: 128 },
    });
    const timer = setTimeout(() => {
      reject(new Error('Document thumbnail timed out'));
      void worker.terminate();
    }, RENDER_TIMEOUT_MS);
    worker.once('message', message => {
      clearTimeout(timer);
      if (message.error) reject(new Error(message.error));
      else resolve(Buffer.from(message));
    });
    worker.once('error', error => {
      clearTimeout(timer);
      reject(error);
    });
    worker.once('exit', code => {
      clearTimeout(timer);
      reject(new Error(`Document renderer exited before returning a thumbnail (${code})`));
    });
  });
}

export async function getDocumentThumbnail(attachment, key, kind, openStream, loadWorker) {
  const id = String(attachment._id).replace(/[^\w-]/g, '');
  const dir = previewStore.previewRoot();
  const file = path.join(dir, `${id}.thumb-v1-${key}.webp`);
  try {
    return await fs.readFile(file);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  if (building.has(file)) return building.get(file);
  if (building.size >= MAX_PENDING) throw new Error('Document thumbnail queue is full');
  // Reserve the slot before yielding. On completion hand it directly to the
  // next waiter, so a new request cannot claim the same slot.
  const slot = active < MAX_RUNNING ? (active += 1, Promise.resolve())
    : new Promise(resolve => waiting.push(resolve));
  const result = (async () => {
    await slot;
    try {
      const source = await loadWorker();
      const contents = await boundedStreamBuffer(await openStream(), DOCUMENT_MAX_BYTES);
      const image = await renderDocumentThumbnail(kind, contents, source);
      // The file shares the attachment preview directory and deletion hook.
      const temp = `${file}.${process.pid}.tmp`;
      try {
        await fs.mkdir(dir, { recursive: true, mode: 0o700 });
        await fs.writeFile(temp, image, { mode: 0o600 });
        await fs.rename(temp, file);
      } catch (error) {
        await fs.rm(temp, { force: true }).catch(() => {});
        // Some installations provide read-only preview storage. The response
        // can still use the in-memory cache even if the derived file is absent.
      }
      return image;
    } finally {
      building.delete(file);
      const next = waiting.shift();
      if (next) next();
      else active -= 1;
    }
  })();
  building.set(file, result);
  return result;
}
