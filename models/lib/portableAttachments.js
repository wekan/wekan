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
    return [{ name, type: portableAttachmentType(type), file }];
  });
}
