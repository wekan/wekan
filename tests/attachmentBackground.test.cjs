'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const routes = fs.readFileSync(path.join(__dirname, '../server/routes/attachmentApi.js'), 'utf8');
const start = routes.indexOf('async function activateUploadedBackground(');
const source = routes.slice(start, routes.indexOf('\n}', start) + 2);
const board = { _id: 'board' };
const attachment = { _id: 'image', meta: { source: 'board-background' } };

function loadActivation({ stored = attachment, updateAsync, getBoard, removed = [] }) {
  return vm.runInNewContext(`(${source})`, {
    URL,
    Meteor: { absoluteUrl: () => 'https://example.org/wekan/' },
    ReactiveCache: { getBoard, getUser: async selector => selector._id === 'site-admin' && selector.isAdmin },
    generateUniversalAttachmentUrl: id => `/cdn/storage/attachments/${id}`,
    Boards: { updateAsync },
    liveAttachments: selector => selector,
    Attachments: { collection: { findOneAsync: async () => stored } },
    softDeleteAttachment: async ({ attachment }) => removed.push(attachment._id),
  });
}

test('only a validated background can replace the current image', async () => {
  const removed = [];
  const activate = loadActivation({ stored: null, removed });
  assert.equal((await activate(board, attachment, 'owner')).status, 400);
  assert.deepEqual(removed, []);

  const pending = { _id: 'image', meta: { source: 'pending-board-background' } };
  const incomplete = loadActivation({ stored: pending, removed });
  assert.equal((await incomplete(board, attachment, 'owner')).status, 500);
  assert.deepEqual(removed, ['image']);
});

test('a caller who lost board admin rights cannot activate the uploaded image', async () => {
  const removed = [];
  const activate = loadActivation({ updateAsync: async () => 0, removed });
  assert.equal((await activate(board, attachment, 'owner')).status, 403);
  assert.deepEqual(removed, ['image']);
});

test('an update error only removes the upload if the board did not save it', async () => {
  const removed = [];
  let backgroundImageId = 'previous';
  const activate = loadActivation({
    updateAsync: async () => { throw new Error('update failed'); },
    getBoard: async () => ({ backgroundImageId }),
    removed,
  });
  assert.equal((await activate(board, attachment, 'owner')).status, 500);
  assert.deepEqual(removed, ['image']);

  backgroundImageId = attachment._id;
  assert.equal(await activate(board, attachment, 'owner'), null);
  assert.deepEqual(removed, ['image']);
});

test('REST activation checks board membership in the write and saves the browser path', async () => {
  const writes = [];
  const activate = loadActivation({
    updateAsync: async (selector, modifier) => {
      writes.push(JSON.parse(JSON.stringify({ selector, ...modifier.$set })));
      return 1;
    },
  });
  assert.equal(await activate(board, attachment, 'owner'), null);
  assert.deepEqual(writes[0], {
    selector: { _id: 'board', members: { $elemMatch: { userId: 'owner', isActive: true, isAdmin: true } } },
    backgroundImageId: 'image',
    backgroundImageURL: '/wekan/cdn/storage/attachments/image',
  });
  assert.equal(await activate(board, attachment, 'site-admin'), null);
  assert.deepEqual(writes[1].selector, { _id: 'board' });
});
