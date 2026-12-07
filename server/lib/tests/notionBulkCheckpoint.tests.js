import { randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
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
      const pieces = await NotionBodyCheckpoints.find({ bulkCheckpointId: id }).fetchAsync();
      assert.equal(record.format, 'pages');
      assert.ok(pieces.reduce((size, piece) => size + piece.contents.length, 0) < 1024 * 1024);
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

  it('can read single-record and split checkpoints from earlier versions', async function () {
    if (!Meteor.isAppTest) this.skip();
    const id = notionBulkCheckpointId(Random.id(), Random.id(), ['description'], Random.secret());
    const progress = { cursor: 'next-page', document: { pages: [{ id: 'one', body: 'Saved' }] } };
    const contents = gzipSync(JSON.stringify(progress)).toString('base64');
    const expiresAt = new Date(Date.now() + 60000);
    try {
      await NotionBodyCheckpoints.insertAsync({ _id: id, contents, expiresAt });
      assert.deepEqual(await readNotionBulkCheckpoint(id), progress);
      await NotionBodyCheckpoints.updateAsync(id, { $set: { generation: 'previous', parts: 2 }, $unset: { contents: '' } });
      for (const [part, data] of [contents.slice(0, 40), contents.slice(40)].entries()) {
        await NotionBodyCheckpoints.insertAsync({ bulkCheckpointId: id, generation: 'previous', part, contents: data, expiresAt });
      }
      assert.deepEqual(await readNotionBulkCheckpoint(id), progress);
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

  it('resumes bulk import when the decoded checkpoint exceeds 256 MiB', async function () {
    if (!Meteor.isAppTest) this.skip();
    this.timeout(30000);
    const id = notionBulkCheckpointId(Random.id(), Random.id(), ['description'], Random.secret());
    const body = 'Markdown paragraph. '.repeat(325000);
    const pages = Array.from({ length: 42 }, (_, index) => ({ id: String(index), body }));
    const progress = { cursor: 'next-page', document: { source: { title: 'Large import' }, pages } };
    try {
      assert.ok(body.length * pages.length > 256 * 1024 * 1024);
      assert.equal(await writeNotionBulkCheckpoint(id, progress), true);
      const restored = await readNotionBulkCheckpoint(id);
      assert.equal(restored.cursor, progress.cursor);
      assert.deepEqual(restored.document.source, progress.document.source);
      assert.equal(restored.document.pages.length, pages.length);
      for (let index = 0; index < pages.length; index += 1) {
        const page = restored.document.pages[index];
        assert.equal(page.id, pages[index].id);
        assert.ok(page.body === body, 'restored page body is intact');
      }
    } finally {
      await writeNotionBulkCheckpoint(id, null);
    }
  });

  it('resumes bulk import when the encoded checkpoint exceeds 64 MiB', async function () {
    if (!Meteor.isAppTest) this.skip();
    this.timeout(30000);
    const id = notionBulkCheckpointId(Random.id(), Random.id(), ['description'], Random.secret());
    const body = randomBytes(4 * 1024 * 1024).toString('base64');
    const pages = Array.from({ length: 13 }, (_, index) => ({ id: String(index), body }));
    const progress = { cursor: 'next-page', document: { pages } };
    try {
      assert.ok(gzipSync(body).toString('base64').length * pages.length > 64 * 1024 * 1024);
      assert.equal(await writeNotionBulkCheckpoint(id, progress), true);
      const restored = await readNotionBulkCheckpoint(id);
      assert.equal(restored.cursor, progress.cursor);
      assert.deepEqual(restored.document.pages.map(page => page.id), pages.map(page => page.id));
      for (const page of restored.document.pages) assert.ok(page.body === body, 'restored page body is intact');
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
      assert.ok(manifest.parts > progress.document.pages.length + 1);
      const firstPart = await NotionBodyCheckpoints.findOneAsync({ bulkCheckpointId: id, entry: 1, last: false });
      assert.ok(firstPart);
      assert.deepEqual(await readNotionBulkCheckpoint(id), progress);
      await NotionBodyCheckpoints.removeAsync(firstPart._id);
      assert.equal(await readNotionBulkCheckpoint(id), undefined);
      await writeNotionBulkCheckpoint(id, { cursor: 'smaller' });
      assert.equal(await NotionBodyCheckpoints.find({ bulkCheckpointId: id, generation: manifest.generation }).countAsync(), 0);
      assert.deepEqual(await readNotionBulkCheckpoint(id), { cursor: 'smaller' });
    } finally {
      await writeNotionBulkCheckpoint(id, null);
    }
  });
});
