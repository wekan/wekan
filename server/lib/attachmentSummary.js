import { fileStoreStrategyFactory } from '/models/attachments.server';

// Map only documents already authorized by the calling route.
export function attachmentSummary(attachment) {
  const strategy = fileStoreStrategyFactory.getFileStrategy(attachment, 'original');
  return {
    attachmentId: attachment._id,
    fileName: attachment.name,
    fileSize: attachment.size,
    fileType: attachment.type,
    storageBackend: strategy.getStorageName(),
    boardId: attachment.meta.boardId,
    swimlaneId: attachment.meta.swimlaneId,
    listId: attachment.meta.listId,
    cardId: attachment.meta.cardId,
    createdAt: attachment.uploadedAt,
    isImage: attachment.isImage,
  };
}
