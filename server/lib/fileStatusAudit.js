'use strict';
// Read-only inventory. Never infer that an unreferenced file is safe to delete.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { ObjectId } = require('bson');
const { isPathInsideBase } = require('../../models/lib/storagePathContainment');
const { fileAuditIndex } = require('./fileAuditIndex');
const { failureReason } = require('./problemFailure');
// Optional per-run ceilings remain useful in tests. Production bounds working
// memory and the sample list, not the amount of storage that can be audited.
const LIMITS = {
  findings: 500, records: Infinity, versions: Infinity, history: Infinity,
  entries: Infinity, milliseconds: Infinity, bytes: Infinity, fileBytes: Infinity,
};
const HEADER = 65536;
const errorCode = e => String(e?.code || e?.name || 'read-failed').slice(0, 80);
function canonicalMime(value) {
  const mime = String(value || '').split(';')[0].trim().toLowerCase();
  return ({ 'image/jpg': 'image/jpeg', 'image/x-png': 'image/png', 'application/x-gzip': 'application/gzip',
    'text/javascript': 'application/javascript', 'text/xml': 'application/xml' })[mime] || mime;
}
const basename = value => path.basename(String(value || '').replace(/\\/g, '/'));

async function auditFiles({ db, roots, writablePath, detect, remoteRead, mode = 'all',
  limits = {}, report = {}, cancelled = () => false }) {
  const cap = { ...LIMITS, ...limits }, start = Date.now();
  Object.assign(report, { state: 'running', mode, startedAt: new Date(), phase: 'metadata',
    counts: { records: 0, versions: 0, diskFiles: 0, historyRows: 0, bytesRead: 0, filesChecked: 0, checksums: 0, errors: 0 },
    totals: {}, findings: [], limitations: [], roots: [], omittedFindings: 0,
    filesystemScanned: false });
  const note = text => { if (!report.limitations.includes(text)) report.limitations.push(text); };
  // The listed rows are shared fairly between the kinds. First come, first
  // listed, filled the list with one kind: 14358 baseline-move-candidate rows
  // of an integrity baseline took all 500, and the one extension-mismatch a
  // type check is run to find was only a number in the totals. When the list
  // is full, a kind with fewer rows listed takes the place of the last row of
  // the kind with the most; every kind still has its whole count in totals.
  const listed = {};
  const finding = (kind, data = {}) => {
    report.totals[kind] = (report.totals[kind] || 0) + 1;
    const row = { kind, ...data };
    if (report.findings.length < cap.findings) {
      report.findings.push(row);
      listed[kind] = (listed[kind] || 0) + 1;
      return;
    }
    const most = Object.keys(listed).reduce((a, b) => (listed[b] > (listed[a] || 0) ? b : a), kind);
    if (most !== kind && listed[most] > (listed[kind] || 0) + 1) {
      report.findings.splice(report.findings.findLastIndex(r => r.kind === most), 1);
      report.findings.push(row);
      listed[most] -= 1;
      listed[kind] = (listed[kind] || 0) + 1;
    }
    report.omittedFindings++;
  };
  let incomplete = false;
  const partial = text => { incomplete = true; note(text); };
  const problem = (kind, data, error) => {
    // A broken scratch index invalidates reconciliation. Never treat missing
    // index rows as proof of missing or orphaned records.
    if (error?.code === 'ERR_SQLITE_ERROR') throw error;
    report.counts.errors++;
    const reason = failureReason(error);
    finding(kind, { ...data, detail: errorCode(error), reason });
    partial('Some checks failed. See the findings for details.');
  };
  const check = () => {
    if (cancelled()) throw Object.assign(new Error('Scan cancelled'), { code: 'CANCELLED' });
    if (Date.now() - start > cap.milliseconds) throw Object.assign(new Error('Time limit reached'), { code: 'LIMIT' });
  };
  const pause = async () => {
    await new Promise(resolve => setImmediate(resolve));
    check();
  };
  async function rows(collection, filter, projection, limit, visit) {
    const options = { projection, batchSize: 128 };
    if (Number.isFinite(limit)) options.limit = limit + 1;
    const cursor = db.collection(collection).find(filter, options);
    let count = 0;
    try {
      for await (const row of cursor) {
        check();
        if (++count % 128 === 0) await pause();
        if (count > limit) throw Object.assign(new Error(`${collection}: record limit reached`), { code: 'LIMIT' });
        await visit(row);
      }
    } finally {
      try { await cursor.close(); }
      catch (error) { problem('cursor-close-failed', { collection }, error); }
    }
  }
  let index;
  try {
    index = fileAuditIndex();
    // Preserve BSON identifiers for remote storage readers. Keep only one
    // copy of a document, including all its versions, in the temporary index.
    const docs = index.table(require('bson'));
    const history = index.table(), files = index.table(), referenced = index.table();
    const historyPaths = index.pairs(), historyNames = index.pairs();
    const parentCache = index.table();
    let versions = 0;
    function* refs() {
      for (const [key, doc] of docs) {
        const coll = key.split('/')[0];
        if (!doc.versions || typeof doc.versions !== 'object' || !Object.keys(doc.versions).length) {
          yield { coll, doc, version: { path: doc.path, storage: 'fs', size: doc.size }, versionName: '(top-level only)' };
          continue;
        }
        for (const [versionName, version] of Object.entries(doc.versions)) {
          if (version && typeof version === 'object') yield { coll, doc, version, versionName };
        }
      }
    }
    for (const coll of ['attachments', 'avatars']) {
      await rows(coll, {}, { name: 1, extension: 1, type: 1, size: 1, path: 1, versions: 1, meta: 1, sha256: 1 }, cap.records, async doc => {
        report.counts.records++;
        for (const [field, parent] of [['boardId', 'boards'], ['cardId', 'cards']]) {
          const parentId = doc.meta?.[field];
          if (!parentId) { if (coll === 'attachments') finding('missing-owner-metadata', { collection: coll, id: String(doc._id), fields: field }); continue; }
          const key = `${parent}/${parentId}`;
          if (!parentCache.has(key)) {
            try {
              const found = await db.collection(parent).findOne({ _id: parentId }, { projection: { _id: 1 }, maxTimeMS: 5000 });
              parentCache.set(key, !!found);
            } catch (error) {
              problem('parent-lookup-failed', { collection: coll, id: String(doc._id), fields: field }, error);
              continue;
            }
          }
          if (!parentCache.get(key)) finding('missing-parent-record', { collection: coll, id: String(doc._id), fields: field, parentId: String(parentId) });
        }
        const id = String(doc._id), key = `${coll}/${id}`;
        docs.set(key, doc);
        const missing = ['name', 'extension', 'type', 'size'].filter(field => doc[field] === undefined || doc[field] === null || doc[field] === '');
        if (missing.length) finding('incomplete-metadata', { collection: coll, id, fields: missing.join(', '), name: doc.name || '' });
        if (!doc.versions || typeof doc.versions !== 'object' || !Object.keys(doc.versions).length) {
          finding('missing-versions', { collection: coll, id, name: doc.name || '', detail: 'Upload/finalization may be incomplete; cause is not established.' });
          return;
        }
        for (const [versionName, version] of Object.entries(doc.versions || {})) {
          if (++versions > cap.versions) throw Object.assign(new Error('Version limit reached'), { code: 'LIMIT' });
          report.counts.versions++;
          if (!version || typeof version !== 'object') { finding('invalid-version', { collection: coll, id, version: versionName }); continue; }
          const missing = ['size', 'type', 'extension'].filter(field => version[field] === undefined || version[field] === null || version[field] === '');
          if (missing.length) finding('incomplete-version', { collection: coll, id, version: versionName, fields: missing.join(', ') });
        }
      });
    }
    report.phase = 'history';
    await rows('changeHistory', { entityType: 'attachment' }, { entityId: 1, changeType: 1, createdAt: 1, undone: 1, previousContent: 1, newContent: 1 }, cap.history, async row => {
      report.counts.historyRows++;
      const id = String(row.entityId), events = history.get(id) || [];
      if (events.length < 10) events.push({ change: row.changeType, at: row.createdAt, undone: !!row.undone });
      history.set(id, events);
      // Store only path/name evidence, never document contents or actor details.
      let inspectedFields = 0;
      function extract(value, depth = 0) {
        if (!value || typeof value !== 'object' || depth > 5) return;
        for (const [key, field] of Object.entries(value)) {
          if (++inspectedFields > 2000) { partial('Some large history snapshots were truncated.'); return; }
          if (['path', 'name'].includes(key) && typeof field === 'string') {
            const b = basename(field);
            if (b) { historyPaths.add(b, id); historyNames.add(id, b); }
          } else if (field && typeof field === 'object') extract(field, depth + 1);
        }
      }
      extract(row.previousContent); extract(row.newContent);
      for (const content of [row.previousContent, row.newContent]) {
        if (content?.field === 'name' && typeof content.value === 'string') extract({ name: content.value });
      }
    });
    await rows('activities', { attachmentId: { $exists: true } }, { attachmentId: 1, activityType: 1, createdAt: 1 }, cap.history, async row => {
      const id = String(row.attachmentId), events = history.get(id) || [];
      if (events.length < 10) events.push({ change: row.activityType, at: row.createdAt, source: 'activities' });
      history.set(id, events);
    });
    await rows('recoveryEvents', { type: { $in: ['attachment-permanently-deleted', 'board-permanently-deleted', 'restore-backup', 'remigrate', 'restore-failed'] } }, { type: 1, createdAt: 1 }, cap.history, async row => {
      finding('recovery-event-context', { detail: `${row.type}; may be relevant but is not proof of a specific file change.`, at: row.createdAt });
    });
    report.phase = 'filesystem';
    const scanRoots = new Set(Object.values(roots).map(p => path.resolve(p)));
    scanRoots.add(path.resolve(path.dirname(roots.attachments), 'temp'));
    for (const coll of ['attachments', 'avatars']) {
      scanRoots.add(path.resolve(writablePath, coll));
      scanRoots.add(path.resolve(writablePath, 'uploads', coll));
    }
    const realRoots = [];
    // Queue subdirectories on disk. A deep tree only needs one open
    // directory at a time. Recheck paths before opening queued entries.
    const directories = index.table();
    let entries = 0, queued = 0;
    for (const root of scanRoots) {
      let real;
      try { real = await fs.promises.realpath(root); }
      catch (error) {
        report.roots.push({ path: root, status: errorCode(error) });
        if (error.code !== 'ENOENT' || Object.values(roots).map(p => path.resolve(p)).includes(root)) {
          problem('storage-root-unavailable', { path: root }, error);
        }
        continue;
      }
      report.roots.push({ path: root, resolved: real, status: 'accessible' });
      if (!realRoots.includes(real)) {
        realRoots.push(real);
        directories.set(queued++, real);
      }
    }
    for (let i = 0; i < queued; i++) {
      check();
      const directory = directories.get(i);
      try {
        if (await fs.promises.realpath(directory) !== directory) {
          problem('directory-changed-during-scan', { path: directory }, { code: 'CHANGED' });
          continue;
        }
        const dir = await fs.promises.opendir(directory);
        for await (const entry of dir) {
          check();
          if (++entries > cap.entries) throw Object.assign(new Error('Filesystem entry limit reached'), { code: 'LIMIT' });
          const filename = path.join(directory, entry.name);
          if (entry.isSymbolicLink()) { finding('symlink-not-followed', { path: filename }); continue; }
          if (entry.isDirectory()) directories.set(queued++, filename);
          else if (entry.isFile()) {
            try { files.set(filename, { path: filename, stat: await fs.promises.lstat(filename) }); }
            catch (error) { problem('file-changed-during-scan', { path: filename }, error); }
          } else finding('non-regular-file', { path: filename });
        }
      } catch (error) {
        if (['LIMIT', 'CANCELLED', 'ERR_SQLITE_ERROR'].includes(error.code)) throw error;
        problem('directory-unreadable', { path: directory }, error);
      }
    }
    // Old CFS migrations also left <id>-<name> directly in WRITABLE_PATH.
    // Inspect only file entries there, never unrelated directories or files.
    try {
      const root = await fs.promises.realpath(writablePath);
      if (!realRoots.includes(root)) realRoots.push(root);
      const dir = await fs.promises.opendir(root);
      for await (const entry of dir) {
        check();
        if (++entries > cap.entries) throw Object.assign(new Error('Filesystem entry limit reached'), { code: 'LIMIT' });
        if (!entry.isFile()) continue;
        const candidateIds = entry.name.split(/[-_.]/);
        let prefix = '';
        const known = docs.has(`attachments/${entry.name}`) || docs.has(`avatars/${entry.name}`) || candidateIds.some((part, i) => {
          prefix += (i ? entry.name[prefix.length] : '') + part;
          return docs.has(`attachments/${prefix}`) || docs.has(`avatars/${prefix}`);
        });
        if (!known && !historyPaths.stats(entry.name).n) continue;
        const filename = path.join(root, entry.name);
        try { files.set(filename, { path: filename, stat: await fs.promises.lstat(filename) }); }
        catch (error) { problem('file-changed-during-scan', { path: filename }, error); }
      }
    } catch (error) {
      if (['LIMIT', 'CANCELLED', 'ERR_SQLITE_ERROR'].includes(error.code)) throw error;
      problem('legacy-directory-unreadable', { path: writablePath }, error);
    }
    report.counts.diskFiles = files.size;
    report.filesystemScanned = true;
    const byBase = index.pairs(), byHash = index.pairs(), byIdentifier = index.pairs();
    const contents = index.table();
    const lookup = filename => {
      const file = files.get(filename);
      return file && { ...file, ...contents.get(filename) };
    };
    let processed = 0;
    for (const file of files.values()) {
      if (++processed % 128 === 0) await pause();
      const b = basename(file.path);
      byBase.add(b, file.path);
      const prefixes = [b];
      for (let i = 0; i < b.length; i++) if ('-_.'.includes(b[i])) prefixes.push(b.slice(0, i));
      for (const prefix of prefixes) if (docs.has(`attachments/${prefix}`) || docs.has(`avatars/${prefix}`)) {
        byIdentifier.add(prefix, file.path);
      }
    }
    // Hash incrementally and retain just the first 64 KiB for type detection.
    // One descriptor and one reusable buffer bound RAM independently of size.
    const buffer = Buffer.alloc(256 * 1024);
    if (mode !== 'inventory') report.phase = 'content';
    if (mode !== 'inventory') for (const file of files.values()) {
      check();
      const { size } = file.stat;
      const full = mode === 'all' && size <= cap.fileBytes && report.counts.bytesRead + size <= cap.bytes;
      const wanted = full ? size : Math.min(size, HEADER);
      if (report.counts.bytesRead + wanted > cap.bytes || (mode === 'all' && !full)) {
        const skipped = report.counts.bytesRead + wanted > cap.bytes;
        finding(skipped ? 'content-not-checked' : 'checksum-not-checked', { path: file.path, detail: 'Explicit read limit reached.' });
        partial('Some content was skipped due to an explicit read limit.');
        if (skipped) continue;
      }
      let handle, header, sha256;
      try {
        const real = await fs.promises.realpath(file.path);
        if (!realRoots.some(root => isPathInsideBase(root, real))) throw Object.assign(new Error(), { code: 'OUTSIDE_ROOT' });
        handle = await fs.promises.open(file.path, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0) | (fs.constants.O_NONBLOCK || 0));
        const unchanged = stat => stat.isFile() && ['dev', 'ino', 'size', 'mtimeMs', 'ctimeMs'].every(k => stat[k] === file.stat[k]);
        const changed = () => Object.assign(new Error(), { code: 'CHANGED' });
        if (!unchanged(await handle.stat())) throw changed();
        const hash = wanted === size && (mode !== 'all' || full) ? crypto.createHash('sha256') : null;
        header = Buffer.alloc(Math.min(wanted, HEADER));
        let offset = 0;
        while (offset < wanted) {
          check();
          const { bytesRead } = await handle.read(buffer, 0, Math.min(buffer.length, wanted - offset), offset);
          if (!bytesRead) throw changed();
          report.counts.bytesRead += bytesRead;
          if (offset < header.length) buffer.copy(header, offset, 0, bytesRead);
          hash?.update(buffer.subarray(0, bytesRead));
          offset += bytesRead;
        }
        check();
        if (!unchanged(await handle.stat()) || !unchanged(await fs.promises.lstat(file.path))) throw changed();
        sha256 = hash?.digest('hex');
      } catch (error) {
        if (['LIMIT', 'CANCELLED', 'ERR_SQLITE_ERROR'].includes(error.code)) throw error;
        problem('content-read-failed', { path: file.path }, error);
        continue;
      } finally {
        try { await handle?.close(); }
        catch (error) { problem('content-close-failed', { path: file.path }, error); }
      }
      report.counts.filesChecked++;
      if (sha256) {
        byHash.add(sha256, file.path);
        report.counts.checksums++;
      }
      let detected;
      if (!size) finding('empty-file', { path: file.path });
      else {
        try {
          detected = await detect(header);
          if (!detected?.mime || detected.mime === 'application/octet-stream') finding('type-unknown', { path: file.path });
        } catch (error) { problem('type-detection-failed', { path: file.path }, error); }
      }
      contents.set(file.path, { sha256, detected });
    }
    if (mode === 'types') note('Type checks use up to 64 KiB per file; large-file checksums are not verified in this mode.');
    report.phase = 'reconciliation';
    const baselines = index.table();
    await rows('fileIntegrity', {}, { path: 1, size: 1, mtimeMs: 1, digests: 1, at: 1 }, cap.records, async row => {
      const filename = row.path || String(row._id);
      baselines.set(filename, row);
      const file = lookup(filename);
      if (file && (Number(row.size) !== file.stat.size || (file.sha256 && row.digests?.sha256 && row.digests.sha256 !== file.sha256))) {
        finding('integrity-baseline-differs', { path: filename, detail: 'Current size or SHA-256 differs from the saved baseline; review integrity history.', at: row.at });
      }
      if (!file && row.digests?.sha256) for (const moved of byHash.get(row.digests.sha256)) {
        if (++processed % 128 === 0) await pause();
        finding('baseline-move-candidate', { path: moved, previousPath: filename, detail: 'Matches baseline SHA-256. Baseline signature is not verified by this read-only scan.' });
      }
    });
    const gridRefs = { attachments: index.table(), avatars: index.table() };
    const missingRefs = index.table();
    let missingCount = 0;
    function missingRef(context, doc, version) {
      missingRefs.set(++missingCount, { context, doc: { name: doc.name, sha256: doc.sha256 },
        version: { path: version.path, sha256: version.sha256 } });
    }
    for (const { coll, doc, version, versionName } of refs()) {
      if (++processed % 128 === 0) await pause();
      check();
      const id = String(doc._id), context = { collection: coll, id, version: versionName, name: doc.name || '' };
      const storage = version.storage || (version.meta?.gridFsFileId || doc.meta?.source === 'import' ? 'gridfs' : 'fs');
      if (version.size !== undefined && (!Number.isFinite(version.size) || version.size < 0)) finding('invalid-size-metadata', context);
      const hints = ['s3', 'azure', 'gcs'].filter(provider => version.meta?.[`${provider}FileId`]);
      if (!version.storage && hints.length) finding('storage-backend-ambiguous', { ...context, detail: `Storage flag is absent but metadata mentions ${hints.join(', ')}. Check migration/finalization history.` });
      if (!version.storage) finding('inferred-storage', { ...context, detail: `Storage flag absent; inferred ${storage}.` });
      let file;
      if (storage === 'fs') {
        if (!version.path) finding('missing-path', context);
        if (typeof version.path === 'string' && version.path) {
          const resolved = path.resolve(version.path);
          // Do not open arbitrary database-provided paths outside configured roots.
          if (!scanRoots.has(resolved) && ![...scanRoots].some(root => isPathInsideBase(root, resolved))) finding('path-outside-storage-roots', { ...context, path: version.path });
          else {
            try { const real = await fs.promises.realpath(resolved); file = lookup(real); }
            catch (error) { if (error.code !== 'ENOENT') problem('record-path-unreadable', { ...context, path: version.path }, error); }
          }
        }
        if (!file) { missingRef(context, doc, version); finding('missing-or-unverified-file', { ...context, path: version.path || '', history: history.get(id) || [] }); }
        else {
          if (referenced.has(file.path)) finding('duplicate-file-reference', { ...context, path: file.path });
          referenced.add(file.path);
          if (Number.isFinite(version.size) && version.size !== file.stat.size) finding('size-mismatch', { ...context, path: file.path, expected: version.size, actual: file.stat.size });
          const checksum = version.sha256 || (versionName === 'original' && doc.sha256);
          if (checksum && file.sha256 && String(checksum).toLowerCase() !== file.sha256) finding('checksum-mismatch', { ...context, path: file.path });
        }
      } else if (storage === 'gridfs') {
        const gridId = version.meta?.gridFsFileId;
        if (!gridId) { finding('missing-storage-reference', { ...context, storage }); missingRef(context, doc, version); }
        else {
          gridRefs[coll].add(String(gridId));
          const storedId = typeof gridId === 'string' && /^[0-9a-f]{24}$/i.test(gridId) ? new ObjectId(gridId) : gridId;
          let stored;
          try {
            stored = await db.collection(`${coll}.files`).findOne({ _id: storedId }, { projection: { length: 1 }, maxTimeMS: 5000 });
          } catch (error) {
            problem('gridfs-lookup-failed', context, error);
            continue;
          }
          if (!stored) { finding('missing-gridfs-file', { ...context, storage, history: history.get(id) || [] }); missingRef(context, doc, version); }
          else if (Number.isFinite(version.size) && Number(stored.length) !== version.size) finding('size-mismatch', { ...context, expected: version.size, actual: Number(stored.length) });
        }
      }
      if (storage !== 'fs') {
        if (remoteRead && mode !== 'inventory') {
          try {
            if (report.counts.bytesRead + HEADER > cap.bytes) throw Object.assign(new Error(), { code: 'BYTE_LIMIT' });
            const buffer = await remoteRead(coll, doc, versionName, storage);
            report.counts.bytesRead += buffer.length;
            file = { detected: await detect(buffer) };
          } catch (error) {
            problem('remote-read-unverified', { ...context, storage }, error);
          }
        } else finding('remote-content-not-checked', { ...context, storage });
      }
      if (file?.detected?.mime) {
        const { mime, ext } = file.detected;
        if (ext === 'zip' && ['docx', 'xlsx', 'pptx', 'docm', 'xlsm', 'pptm', 'odt', 'ods', 'odp', 'epub'].includes(String(doc.extension || basename(doc.name).split('.').pop()).toLowerCase())) {
          finding('container-subtype-unverified', { ...context, detected: mime, detail: 'ZIP container detected; insufficient evidence to contradict the declared document subtype.' });
          continue;
        }
        if (!doc.type || !doc.extension || !version.type || !version.extension) finding('detected-metadata-for-incomplete-record', {
          ...context, detected: mime, extension: ext || '',
          detail: 'Content detection succeeded during this scan. Missing saved metadata does not establish why finalization failed.',
        });
        if (version.type && canonicalMime(version.type) !== canonicalMime(mime) && mime !== 'application/octet-stream') finding('mime-mismatch', { ...context, stored: version.type, detected: mime });
        const extension = basename(version.name || (versionName === 'original' ? doc.name : '')).split('.').slice(1).pop()?.toLowerCase() || '';
        const aliases = { jpg: ['jpg', 'jpeg', 'jpe'], tif: ['tif', 'tiff'], gz: ['gz', 'gzip', 'tgz', 'svgz'], html: ['html', 'htm'], js: ['js', 'mjs', 'cjs'], yaml: ['yaml', 'yml'], ndjson: ['ndjson', 'jsonl'] };
        if (ext && (version.name || versionName === 'original') && !(aliases[ext] || [ext]).includes(extension)) finding('extension-mismatch', { ...context, detected: ext, stored: extension });
        if (ext && versionName === 'original' && doc.extension && !(aliases[ext] || [ext]).includes(String(doc.extension).toLowerCase())) finding('record-extension-mismatch', { ...context, detected: ext, stored: doc.extension });
        if (versionName === 'original' && doc.type && canonicalMime(doc.type) !== canonicalMime(mime) && mime !== 'application/octet-stream') finding('record-mime-mismatch', { ...context, detected: mime, stored: doc.type });
        if (ext && version.extension && !(aliases[ext] || [ext]).includes(String(version.extension).toLowerCase())) finding('version-extension-mismatch', { ...context, detected: ext, stored: version.extension });
      }
    }
    const candidates = index.table();
    for (const { context, doc, version } of missingRefs.values()) {
      if (++processed % 128 === 0) await pause();
      candidates.clear();
      for (const filename of byIdentifier.get(context.id)) {
        candidates.set(filename, 'identifier in stored filename (candidate, not proof)');
      }
      function* names() {
        yield basename(version.path);
        yield basename(doc.name);
        yield* historyNames.get(context.id);
      }
      for (const name of names()) {
        for (const filename of byBase.get(name)) candidates.set(filename, 'matching filename (ambiguous)');
      }
      const hash = version.sha256 || doc.sha256 || baselines.get(version.path)?.digests?.sha256 || '';
      for (const filename of byHash.get(String(hash).toLowerCase())) {
        if (++processed % 128 === 0) await pause();
        candidates.set(filename, 'matching recorded SHA-256');
      }
      for (const [filename, reason] of candidates) {
        if (++processed % 128 === 0) await pause();
        const type = contents.get(filename)?.detected;
        finding('possible-moved-or-renamed-file', { ...context, path: filename, detail: reason,
          detected: type?.mime || '', extension: type?.ext || '' });
      }
      if (!candidates.size) finding('no-recovery-candidate', context);
    }
    for (const file of files.values()) {
      if (++processed % 128 === 0) await pause();
      if (referenced.has(file.path)) continue;
      file.detected = contents.get(file.path)?.detected;
      const ids = [...historyPaths.get(basename(file.path), 10)];
      finding('file-without-live-reference', { path: file.path, size: file.stat.size,
        detected: file.detected?.mime || '', extension: file.detected?.ext || '', historyIds: ids.slice(0, 10),
        history: ids.slice(0, 3).map(id => ({ id, events: history.get(id) || [] })),
        detail: file.stat.mtimeMs > start - 3600000 ? 'Recently modified: upload or migration may still be in progress.' : 'May be a moved file, deleted record, incomplete upload or lost metadata; not safe to delete based on this scan.' });
    }
    for (const { k, n } of byHash.groups()) {
      if (++processed % 128 === 0) await pause();
      if (n > 1) finding('duplicate-content', { sha256: k, paths: [...byHash.get(k, 10)], count: n });
    }
    for (const coll of ['attachments', 'avatars']) {
      const stored = index.table(), chunks = index.pairs();
      await rows(`${coll}.files`, {}, { length: 1, filename: 1, chunkSize: 1 }, cap.records, async row => {
        const id = String(row._id); stored.set(id, row);
        if (!gridRefs[coll].has(id)) finding('gridfs-without-live-reference', { collection: coll, id, name: row.filename || '' });
      });
      await rows(`${coll}.chunks`, {}, { files_id: 1, n: 1 }, cap.entries, async row => {
        const id = String(row.files_id);
        if (!Number.isInteger(row.n) || row.n < 0 || !chunks.add(id, row.n)) finding('gridfs-invalid-chunk-sequence', { collection: coll, id });
      });
      for (const [id, row] of stored) {
        if (++processed % 128 === 0) await pause();
        const { n, last } = chunks.stats(id);
        const expected = row.chunkSize > 0 ? Math.ceil(Number(row.length) / row.chunkSize) : NaN;
        if (!Number.isFinite(expected) || n !== expected || (n && last >= expected)) finding('gridfs-chunk-count-mismatch', { collection: coll, id, expected: Number.isFinite(expected) ? expected : 'invalid metadata', actual: n });
      }
      for (const { k: id } of chunks.groups()) {
        if (++processed % 128 === 0) await pause();
        if (!stored.has(id)) finding('gridfs-chunks-without-file-record', { collection: coll, id, detail: 'Candidate orphan; inventory may be partial.' });
      }
    }
    check();
    note('Read-only snapshot, not a transaction: uploads, deletion or migration during a scan can change results. Repeat after activity stops.');
    note('Integrity baselines are comparison evidence only here; this scan does not replace the signed baseline verification in Filesystem integrity.');
    note('Unreferenced cloud objects, legacy CollectionFS buckets, external/unmounted directories, backups, filesystem journal and deleted history are not exhaustively inventoried.');
    note('Remote reads inspect at most 64 KiB; full remote checksums and GridFS chunk payloads are not verified (chunk counts/sequences are checked). Unknown/encrypted formats and truncated headers may prevent definitive type detection.');
    report.state = incomplete ? 'partial' : 'completed';
  } catch (error) {
    report.reason = failureReason(error);
    if (error.code !== 'CANCELLED' && error.code !== 'LIMIT') report.counts.errors++;
    report.stoppedAtPhase = report.phase;
    report.state = error.code === 'CANCELLED' ? 'cancelled' : error.code === 'LIMIT' ? 'partial' : 'failed';
    note(error.code === 'LIMIT' || error.code === 'CANCELLED' ? error.message : `Scan failed: ${errorCode(error)}. No repair was performed.`);
  } finally {
    try { index?.close(); }
    catch (error) {
      report.counts.errors++;
      finding('index-close-failed', { reason: failureReason(error) });
      note('Could not close the temporary file index.');
      if (report.state === 'completed') report.state = 'partial';
    }
  }
  report.finishedAt = new Date(); report.phase = 'finished';
  return report;
}
module.exports = { auditFiles, LIMITS };
