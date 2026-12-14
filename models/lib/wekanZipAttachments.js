import { sanitizeDownloadFileName } from '../../imports/lib/fileNameDisplay.js';

function legacyName(attachment) {
  return sanitizeDownloadFileName(attachment.name || attachment._id);
}

export function wekanZipAttachmentName(attachment) {
  return `${attachment._id}-${legacyName(attachment)}`;
}

export function indexWekanZipAttachments(files, documentPath, attachments) {
  const prefix = documentPath.slice(0, documentPath.lastIndexOf('/') + 1) + 'attachments/';
  const entries = new Map();
  for (const entry of files) {
    if (entry.type !== 'File' || !entry.path.startsWith(prefix)) continue;
    const name = entry.path.slice(prefix.length);
    if (!name || name.includes('/')) continue;
    entries.set(name, entries.has(name) ? null : entry);
  }

  const rows = Array.isArray(attachments) ? attachments.filter(row => typeof row?._id === 'string' && row._id) : [];
  const keyed = new Map();
  const names = new Map();
  const ids = new Map();
  for (const row of rows) {
    ids.set(row._id, !ids.has(row._id));
    const name = wekanZipAttachmentName(row);
    keyed.set(name, keyed.has(name) ? null : row._id);
    const legacy = legacyName(row);
    names.set(legacy, names.has(legacy) ? null : row._id);
  }

  // A repeated ZIP path or a name claimed by two rows cannot identify a file.
  const result = new Map();
  if ([...keyed.keys()].some(name => entries.has(name))) {
    for (const [name, id] of keyed) {
      if (ids.get(id) && entries.get(name)) result.set(id, entries.get(name));
    }
    return result;
  }

  for (const row of rows) {
    const name = legacyName(row);
    const bare = names.has(row._id) && names.get(row._id) !== row._id
      ? null : entries.get(row._id);
    // Old exports used "-N" for collisions. A numbered filename could also
    // have been the original name of another attachment.
    const unnumbered = name.replace(/-[1-9]\d*(?=\.[^.]+$|$)/, '');
    const uniqueLegacyName = names.get(name) === row._id &&
      names.get(unnumbered) !== null && (!ids.has(name) || name === row._id);
    const entry = bare || (uniqueLegacyName && entries.get(name));
    if (ids.get(row._id) && entry) result.set(row._id, entry);
  }
  return result;
}
