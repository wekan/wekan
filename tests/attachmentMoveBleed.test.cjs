'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { validAttachmentIds, attachmentMoveSelector } = require('../server/lib/attachmentApiIds');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('only nonempty strings are accepted in every attachment transfer ID position', () => {
  const ids = ['file', 'board', 'lane', 'list', 'card'];
  assert.equal(validAttachmentIds(ids), true);
  for (const id of [null, undefined, '', '  ', 1, false, [], {}, { _id: 'file' }]) {
    for (let i = 0; i < ids.length; ++i) {
      assert.equal(validAttachmentIds(ids.with(i, id)), false);
    }
  }
});

test('a move matches only the live file at the location that passed authorization', () => {
  const meta = { boardId: 'board', cardId: 'card', listId: 'list', swimlaneId: 'lane' };
  const filter = attachmentMoveSelector({ _id: 'file', meta });
  assert.deepEqual(filter, {
    _id: 'file', deletedAt: null, 'meta.boardId': 'board', 'meta.cardId': 'card',
    'meta.listId': 'list', 'meta.swimlaneId': 'lane',
  });
  assert.equal(attachmentMoveSelector({ _id: 'file', meta: { boardId: 'board' } })['meta.cardId'], null);
});

test('REST and DDP validate before lookup and reject stale moves', () => {
  for (const file of ['server/routes/attachmentApi.js', 'server/attachmentApi.js']) {
    const src = read(file);
    for (const action of ['copy', 'move']) {
      const start = src.search(new RegExp("['/]api[./]attachment[./]" + action + "'"));
      assert.ok(start >= 0);
      const body = src.slice(start);
      const lookup = body.indexOf('ReactiveCache.getAttachment(');
      assert.ok(lookup > 0);
      assert.match(body.slice(0, lookup), /if \(!validAttachmentIds\(\[attachmentId, targetBoardId, targetSwimlaneId, targetListId, targetCardId\]/);
      if (action === 'move') {
        assert.match(body, /const moved = await Attachments\.updateAsync\(attachmentMoveSelector\(sourceAttachment\),[\s\S]*?if \(!moved\)[\s\S]*?success: true/);
      }
    }
  }
});

test('no attachment write uses the incoming attachmentId as its selector', () => {
  for (const dir of ['server', 'models', 'imports', 'client']) {
    for (const file of fs.readdirSync(path.join(root, dir), { recursive: true })) {
      if (!/\.[cm]?[jt]s$/.test(file) || file.split(path.sep).includes('_build')) continue;
      assert.doesNotMatch(read(path.join(dir, file)), /Attachments\.(?:collection\.)?(?:update|remove)(?:Async)?\(\s*attachmentId\s*[,)]/, file);
    }
  }
});

test('the Meteor method rejects structured IDs before reading and reports a lost race', async () => {
  const src = read('server/attachmentApi.js');
  const start = src.indexOf("async 'api.attachment.move'(");
  const method = src.slice(start, src.indexOf('\n    },', start) + 6);
  let reads = 0;
  let writes = 0;
  const allow = () => true;
  const methods = require('node:vm').runInNewContext('({' + method + '})', {
    Meteor: { Error: class extends Error { constructor(code) { super(code); this.error = code; } } },
    validAttachmentIds, attachmentMoveSelector,
    ReactiveCache: {
      getAttachment() {
        reads++;
        return { _id: 'stored-id', meta: { boardId: 'original', cardId: 'before' } };
      },
      getBoard: () => ({ allowsAttachments: true }),
      getCard: () => ({}),
    },
    userHasBoardWriteAccess: allow, mayReadBoardAttachment: allow,
    mayWriteInCardList: allow, mayWriteCardAttachment: allow, assertAttachmentTarget: () => ({}),
    Attachments: {
      updateAsync(filter, update) {
        assert.equal(filter._id, 'stored-id');
        assert.equal(filter['meta.cardId'], 'before');
        assert.equal(update.$set['meta.cardId'], 'after');
        return ++writes === 1 ? 1 : 0;
      },
    },
  });
  const move = id => methods['api.attachment.move'].call({ userId: 'user' }, id, 'board', 'lane', 'list', 'after');
  await assert.rejects(move({}), { error: 'invalid-parameters' });
  assert.equal(reads, 0);
  assert.equal((await move('id')).success, true);
  await assert.rejects(move('id'), { error: 'move-conflict' });
  assert.equal(writes, 2);
});
