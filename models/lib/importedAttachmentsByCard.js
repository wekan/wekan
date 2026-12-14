// File records are authoritative: activity history may be pruned or absent.
// Older exports stored the card association only in addAttachment activities.
export function importedAttachmentsByCard(board, hasAttachmentStream = false) {
  const result = Object.create(null);
  const legacyCards = new Map();
  for (const activity of board.activities || []) {
    if (activity?.activityType === 'addAttachment') {
      legacyCards.set(activity.attachmentId, activity.cardId);
    }
  }
  const seen = new Set();
  for (const attachment of board.attachments || []) {
    if (!attachment) continue;
    const cardId = attachment.meta?.cardId || attachment.cardId || legacyCards.get(attachment._id);
    if (!cardId || seen.has(attachment._id)) continue;
    // ZIP imports and board copies read the bytes by ID when the card is created.
    if (!attachment.file && !attachment.url && !(hasAttachmentStream && attachment._id)) continue;
    if (attachment._id) seen.add(attachment._id);
    (result[cardId] ||= []).push(attachment);
  }
  return result;
}
