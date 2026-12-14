'use strict';

const { createHash } = require('node:crypto');
const { syncDetailSourceKey } = require('../../models/lib/listSyncSourceIdentity');
const { fizzyAttachmentPath } = require('../../models/lib/fizzyAttachmentPath');

function planFizzyAttachments(task, files, sourceKey, accountUrl, originalKey) {
  const transfers = [];
  if (!Array.isArray(task?.attachments)) return transfers;
  const attachmentSourceKey = syncDetailSourceKey(sourceKey, originalKey);
  const seen = new Set(files.map(file => file.meta?.syncUrl));
  for (const candidate of task.attachments) {
    const file = fizzyAttachmentPath(candidate?.path, accountUrl);
    if (!file) continue;
    // The Rails signed ID identifies the immutable blob independently of its
    // filename or redirect/proxy route. Keep only a digest in WeKan metadata.
    const signedId = file.path.split('/').at(-2);
    const digest = createHash('sha256').update(JSON.stringify([attachmentSourceKey, signedId])).digest('hex');
    const syncUrl = 'fizzy:' + digest;
    if (seen.has(syncUrl)) continue;
    seen.add(syncUrl);
    transfers.push({ file, syncUrl, prior: [] });
  }
  return transfers;
}

module.exports = { planFizzyAttachments };
