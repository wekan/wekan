import { randomUUID } from 'node:crypto';
import filenameSanitizer from './filenameSanitizer.js';

import { MAX_PORTABLE_ATTACHMENT_BYTES, portableAttachmentType } from './portableAttachments.js';

export async function exportCardAttachments(card, { readAttachment, send, confirmed, jsonMetadata = false }) {
  let skipped = 0;
  let unknown = 0;
  for (const attachment of card.attachments || []) {
    const bytes = await readAttachment(card.cardId, attachment.id).catch(() => null);
    if (!Buffer.isBuffer(bytes) || bytes.length > MAX_PORTABLE_ATTACHMENT_BYTES) {
      skipped += 1;
      continue;
    }
    const fileName = filenameSanitizer.sanitizeFilename(attachment.name || 'attachment');
    const mimeType = portableAttachmentType(attachment.type) || 'application/octet-stream';
    const multipartBoundary = `wekan-${randomUUID()}`;
    const metadata = jsonMetadata
      ? `--${multipartBoundary}\r\nContent-Disposition: form-data; name="metadata"\r\nContent-Type: application/json\r\n\r\n${JSON.stringify({ fileName })}\r\n`
      : '';
    const body = Buffer.concat([
      Buffer.from(metadata + `--${multipartBoundary}\r\nContent-Disposition: form-data; name="file"; filename="${jsonMetadata ? 'attachment' : fileName}"\r\n` +
        `Content-Type: ${mimeType}\r\n\r\n`),
      bytes,
      Buffer.from(`\r\n--${multipartBoundary}--\r\n`),
    ]);
    try {
      const result = await send(body, multipartBoundary);
      if (!confirmed(result, { fileName, size: bytes.length })) unknown += 1;
    } catch (error) {
      const status = error?.status;
      if (Number.isSafeInteger(status) && status >= 400 && status < 500 && status !== 408) skipped += 1;
      else unknown += 1;
    }
  }
  return { skipped, unknown };
}
