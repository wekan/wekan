'use strict';

const { Binary, ObjectId } = require('bson');
const { test, expect } = require('../fixtures');
const db = require('../helpers/db');

test('board and individual JSON exports preserve GridFS attachment bytes', async ({ request, user, user2, board }) => {
  const { boardId } = board;
  const cardId = db.findCardIdByTitle({ boardId, title: 'Alpha Card' });
  const id = db.uid('attachment');
  const gridId = new ObjectId();
  // Split a base64 group across two GridFS chunks.
  const bytes = Buffer.from([0, 255, 128, 10, 13, 65, 66, 67]);
  const name = 'report.bin';
  const type = 'application/octet-stream';
  try {
    db.insertOne('attachments.files', {
      _id: gridId, filename: name, length: bytes.length, chunkSize: 5, uploadDate: new Date(),
    });
    db.insertMany('attachments.chunks', [
      { files_id: gridId, n: 0, data: new Binary(bytes.subarray(0, 5)) },
      { files_id: gridId, n: 1, data: new Binary(bytes.subarray(5)) },
    ]);
    db.insertOne('attachments', {
      _id: id, name, type, size: bytes.length, userId: user.id, meta: { boardId, cardId },
      versions: { original: { storage: 'gridfs', meta: { gridFsFileId: gridId.toHexString() }, size: bytes.length, type } },
    });

    const base = `/api/boards/${boardId}`;
    const get = async (path, params = {}) => {
      const response = await request.get(base + path, { params: { authToken: user.token, ...params } });
      expect(response.status()).toBe(200);
      return response.json();
    };
    const attachmentPath = `/attachments/${id}/export`;
    const expected = { _id: id, file: bytes.toString('base64') };
    expect((await get('/export')).attachments).toContainEqual(expect.objectContaining(expected));
    expect(await get(attachmentPath)).toMatchObject(expected);

    db.addBoardMember({ boardId, userId: user2.id });
    const memberExport = await get(attachmentPath, { authToken: user2.token });
    expect(memberExport).toMatchObject(expected);
    const headers = { Authorization: `Bearer ${user2.token}` };
    const response = await request.get(base + attachmentPath, { headers });
    expect(response.status()).toBe(200);
    expect(await response.json()).toEqual(memberExport);
    expect((await request.get('/api/user', { headers })).status()).toBe(200);

    const metadata = await get('/export', { attachments: 'false' });
    const attachment = metadata.attachments.find(a => a._id === id);
    expect(attachment.name).toBe(name);
    expect(attachment).not.toHaveProperty('file');

    db.updateOne('attachments', { _id: id }, { $set: { deletedAt: new Date() } });
    for (const params of [{}, { cardId }]) {
      const exported = await get('/export', params);
      expect(exported.attachments.map(a => a._id)).not.toContain(id);
    }

    // A missing GridFS record must not truncate the rest of the board.
    db.updateOne('attachments', { _id: id }, { $unset: { deletedAt: '' } });
    db.deleteOne('attachments.files', { _id: gridId });
    const missing = await get('/export');
    expect(missing.attachments.find(a => a._id === id).file).toBe('');
    expect(missing.cards.map(c => c._id)).toContain(cardId);
    expect((await get(attachmentPath)).file).toBeNull();

    db.insertOne('attachments.files', {
      _id: gridId, filename: name, length: 0, chunkSize: 5, uploadDate: new Date(),
    });
    expect((await get(attachmentPath)).file).toBe('');
  } finally {
    db.deleteMany('attachments.chunks', { files_id: gridId });
    db.deleteOne('attachments.files', { _id: gridId });
  }
});

test('private attachment exports require board access', async ({ request, board, user2 }) => {
  const url = `/api/boards/${board.boardId}/attachments/missing/export`;
  expect((await request.get(url)).status()).toBe(401);
  const headers = { Authorization: `Bearer ${user2.token}` };
  expect((await request.get(url, { headers })).status()).toBe(403);
});

test('public attachment export preserves an admin-only field denial', async ({ request, board }) => {
  const { boardId } = board;
  const fieldId = db.uid('field');
  db.updateOne('boards', { _id: boardId }, { $set: { permission: 'public' } });
  try {
    db.insertOne('customFields', { _id: fieldId, boardIds: [boardId], name: 'Private', type: 'text', adminOnly: true });
    const response = await request.get(`/api/boards/${boardId}/attachments/missing/export`);
    expect(response.status()).toBe(403);
  } finally {
    db.deleteOne('customFields', { _id: fieldId });
  }
});
