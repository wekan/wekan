import { randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';
import { Meteor } from 'meteor/meteor';
import { Random } from 'meteor/random';
import {
  NotionBodyCheckpoints, notionBulkCheckpointId, readNotionBulkCheckpoint, writeNotionBulkCheckpoint,
  readNotionRollupCheckpoint, writeNotionRollupCheckpoint,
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

  it('resumes compressed Markdown snapshots larger than 64 MiB', async function () {
    if (!Meteor.isAppTest) this.skip();
    this.timeout(15000);
    const id = notionBulkCheckpointId(Random.id(), Random.id(), ['description'], Random.secret());
    const body = 'Markdown paragraph. '.repeat(210000);
    const progress = { cursor: 'next-page', document: {
      pages: Array.from({ length: 17 }, (_, index) => ({ id: String(index), body })),
    } };
    try {
      assert.ok(body.length * progress.document.pages.length > 64 * 1024 * 1024);
      assert.equal(await writeNotionBulkCheckpoint(id, progress), true);
      assert.deepEqual(await readNotionBulkCheckpoint(id), progress);
    } finally {
      await writeNotionBulkCheckpoint(id, null);
    }
  });

  it('isolates rollup progress by list and credential and respects its deadline', async function () {
    if (!Meteor.isAppTest) this.skip();
    const list = { _id: Random.id(), boardId: Random.id() };
    const credential = { _id: Random.id() };
    const progress = { sourceId: Random.id(), startedAt: Date.now(), targets: [[Random.id(), Random.id()]] };
    try {
      await writeNotionRollupCheckpoint(list, credential, progress);
      assert.deepEqual(await readNotionRollupCheckpoint(list, credential), progress);
      assert.equal(await readNotionRollupCheckpoint({ ...list, _id: Random.id() }, credential), undefined);
      assert.equal(await readNotionRollupCheckpoint(list, { _id: Random.id() }), undefined);
      await writeNotionRollupCheckpoint(list, credential, { ...progress, startedAt: progress.startedAt - 3600001 });
      assert.equal(await readNotionRollupCheckpoint(list, credential), undefined);
    } finally {
      await writeNotionRollupCheckpoint(list, credential, null);
    }
  });

  it('splits a large page snapshot across MongoDB documents', async function () {
    if (!Meteor.isAppTest) this.skip();
    this.timeout(15000);
    const id = notionBulkCheckpointId(Random.id(), Random.id(), ['description'], Random.secret());
    const progress = { cursor: Random.id(), document: {
      pages: Array.from({ length: 4 }, () => ({ id: Random.id(), body: randomBytes(4 * 1024 * 1024).toString('base64') })),
    } };
    try {
      assert.equal(await writeNotionBulkCheckpoint(id, progress), true);
      const manifest = await NotionBodyCheckpoints.findOneAsync(id);
      assert.ok(manifest.parts > 1);
      assert.deepEqual(await readNotionBulkCheckpoint(id), progress);
      await writeNotionBulkCheckpoint(id, { cursor: 'smaller' });
      assert.equal(await NotionBodyCheckpoints.find({ bulkCheckpointId: id }).countAsync(), 0);
      assert.deepEqual(await readNotionBulkCheckpoint(id), { cursor: 'smaller' });
    } finally {
      await writeNotionBulkCheckpoint(id, null);
    }
  });
});
