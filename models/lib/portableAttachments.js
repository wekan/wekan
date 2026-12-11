export const MAX_PORTABLE_ATTACHMENT_BYTES = 32 * 1024 * 1024;
const MAX_ENCODED_LENGTH = Math.ceil(MAX_PORTABLE_ATTACHMENT_BYTES / 3) * 4;

export function portableAttachmentType(type) {
  return typeof type === 'string' && type.length <= 127 &&
    /^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/i.test(type) ? type : undefined;
}

export function importedPortableAttachments(entries, path, unsupported) {
  if (!Array.isArray(entries)) return [];
  return entries.flatMap((entry, index) => {
    const { name, type, file } = entry || {};
    if (typeof name !== 'string' || !name.trim() || typeof file !== 'string' ||
        !file || file.length > MAX_ENCODED_LENGTH || file.length % 4 !== 0) {
      unsupported.push({ path: `${path}/${index}`, reason: 'Missing or invalid embedded attachment.' });
      return [];
    }
    return [{ name, type: portableAttachmentType(type), file, reference: attachmentReference(index) }];
  });
}

const ATTACHMENT_REFERENCE = '/wekan-export/attachment/';

function attachmentReference(index) {
  return ATTACHMENT_REFERENCE + (index + 1);
}

// The editor emits inline Markdown destinations, optionally angle wrapped.
export function mapMarkdownDestinations(markdown, resolve, pattern = /(\]\(<?)([^\s)>]+)/g) {
  return mapMarkdownOutsideCode(markdown, text => text.replace(pattern, (original, prefix, destination) => {
    const replacement = resolve(destination);
    return replacement ? prefix + replacement : original;
  }));
}

export function mapMarkdownOutsideCode(markdown, rewrite) {
  if (typeof markdown !== 'string' || !markdown) return markdown;
  let fence;
  return markdown.split('\n').map(line => {
    const marker = /^ {0,3}(`{3,}|~{3,})\s*(.*)$/.exec(line);
    if (fence) {
      if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2]) fence = undefined;
      return line;
    }
    if (marker) {
      fence = marker[1];
      return line;
    }
    if (/^(?: {4}|\t)/.test(line)) return line;
    const runs = [...line.matchAll(/`+/g)];
    const nextByLength = new Map();
    const closers = [];
    for (let index = runs.length - 1; index >= 0; index--) {
      const length = runs[index][0].length;
      closers[index] = nextByLength.get(length);
      nextByLength.set(length, index);
    }
    let from = 0;
    let rewritten = '';
    for (let index = 0; index < runs.length; index++) {
      const closer = closers[index];
      if (closer === undefined) continue;
      const start = runs[index].index;
      const end = runs[closer].index + runs[closer][0].length;
      rewritten += rewrite(line.slice(from, start)) + line.slice(start, end);
      from = end;
      index = closer;
    }
    return rewritten + rewrite(line.slice(from));
  }).join('\n');
}

export function portableAttachmentLinkExporter(attachments, rootUrl) {
  const links = new Map(attachments.map(({ id }, index) => [id, attachmentReference(index)]));
  return wekanAttachmentLinkExporter(rootUrl, (id, suffix) => {
    const reference = links.get(id);
    return reference && reference + suffix;
  });
}

export function wekanAttachmentLinkExporter(rootUrl, resolve) {
  const root = new URL(rootUrl);
  const rootPath = root.pathname.replace(/\/$/, '');
  return markdown => mapMarkdownDestinations(markdown, destination => {
    try {
      const url = new URL(destination, root);
      if (url.origin !== root.origin || url.username || url.password) return undefined;
      const path = rootPath && url.pathname.startsWith(rootPath + '/') ? url.pathname.slice(rootPath.length) : url.pathname;
      const match = /^\/cdn\/storage\/attachments\/([a-zA-Z0-9_-]+)(\/thumbnail)?$/.exec(path);
      return match && resolve(match[1], match[2] || '', url);
    } catch {
      return undefined;
    }
  });
}

export function restorePortableAttachmentLinks(markdown, urls) {
  if (!urls || typeof markdown !== 'string' || !markdown.includes(ATTACHMENT_REFERENCE)) return markdown;
  return mapMarkdownDestinations(markdown, destination => {
    const match = /^\/wekan-export\/attachment\/[1-9]\d*(\/thumbnail)?$/.exec(destination);
    if (!match) return undefined;
    const url = urls[destination.replace(/\/thumbnail$/, '')];
    return typeof url === 'string' && url ? url + (match[1] || '') : undefined;
  });
}

export function restorePortableAttachmentComment(comment, urls) {
  const text = restorePortableAttachmentLinks(comment.text, urls);
  const journal = comment.openProjectJournal;
  const journalComment = restorePortableAttachmentLinks(journal?.comment, urls);
  return { ...comment, text, ...(journalComment !== journal?.comment
    ? { openProjectJournal: { ...journal, comment: journalComment } } : {}) };
}
