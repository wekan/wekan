import assert from 'node:assert/strict';
import { Meteor } from 'meteor/meteor';
import { Random } from 'meteor/random';
import {
  NotionBodyCheckpoints, notionBulkCheckpointId, readNotionBulkCheckpoint, writeNotionBulkCheckpoint,
} from '/server/lib/notionBodyCheckpoints';

describe('Notion bulk checkpoint storage', function () {
  it('stores compressed progress, isolates credentials, and removes expired or finished progress', async function () {
    if (!Meteor.isAppTest) this.skip();
    const user = Random.id();
    const source = Random.id();
    const token = Random.secret();
    const fields = ['description'];
    const id = notionBulkCheckpointId(user, source, fields, token);
    const progress = { cursor: Random.id(), document: {
      pages: Array.from({ length: 4 }, () => ({ id: Random.id(), body: 'x'.repeat(4 * 1024 * 1024) })),
    } };
    try {
      assert.equal(await writeNotionBulkCheckpoint(id, progress), true);
      assert.deepEqual(await readNotionBulkCheckpoint(id), progress);
      const record = await NotionBodyCheckpoints.findOneAsync(id);
      assert.ok(record.contents.length < 1024 * 1024);
      assert.equal(JSON.stringify(record).includes(token), false);
      for (const other of [
        notionBulkCheckpointId(Random.id(), source, fields, token),
        notionBulkCheckpointId(user, Random.id(), fields, token),
        notionBulkCheckpointId(user, source, ['labels'], token),
        notionBulkCheckpointId(user, source, fields, Random.secret()),
      ]) assert.equal(await readNotionBulkCheckpoint(other), undefined);

      await NotionBodyCheckpoints.updateAsync(id, { $set: { expiresAt: new Date(0) } });
      assert.equal(await readNotionBulkCheckpoint(id), undefined);
      await writeNotionBulkCheckpoint(id, progress);
      await writeNotionBulkCheckpoint(id, null);
      assert.equal(await NotionBodyCheckpoints.findOneAsync(id), undefined);
    } finally {
      await writeNotionBulkCheckpoint(id, null);
    }
  });
});
