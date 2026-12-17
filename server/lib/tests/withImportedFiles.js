import { Random } from 'meteor/random';
import Attachments from '/models/attachments';
import { KanboardCreator } from '/models/kanboardCreator';

// Keep the parser, creator and attachment metadata intact while replacing
// network and storage I/O for the duration of a server-side import.
export async function withImportedFiles(importBoard) {
  const create = KanboardCreator.prototype.createAttachments;
  const write = Attachments.writeAsync;
  try {
    KanboardCreator.prototype.createAttachments = function (files, context) {
      return create.call(this, files, context, async () => ({ buffer: Buffer.from('fixture') }));
    };
    Attachments.writeAsync = async (buffer, { meta }) => {
      const file = { _id: Random.id(), meta };
      await Attachments.collection.rawCollection().insertOne(file);
      return file;
    };
    return await importBoard();
  } finally {
    KanboardCreator.prototype.createAttachments = create;
    Attachments.writeAsync = write;
  }
}
