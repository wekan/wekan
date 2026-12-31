'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const source = fs.readFileSync(path.join(__dirname, '../server/models/cardComments.js'), 'utf8');
const model = fs.readFileSync(path.join(__dirname, '../models/cardComments.js'), 'utf8');
const route = '/api/boards/:boardId/cards/:cardId/comments';

function fixture() {
  const handlers = {};
  const date = new Date();
  const comments = [
    { _id: 'root', cardId: 'card', userId: 'author', text: 'Root', createdAt: date, modifiedAt: date },
    { _id: 'reply', cardId: 'card', parentId: 'root' },
    { _id: 'other', cardId: 'other-card' },
    { _id: 'cycle', cardId: 'card', parentId: 'cycle' },
    { _id: 'broken', cardId: 'card', parentId: 'other' },
  ];
  const writes = [];
  const find = selector => comments.filter(comment =>
    Object.entries(selector).every(([key, value]) => comment[key] === value),
  );
  const context = vm.createContext({
    WebApp: { handlers: {
      get: (name, handler) => { handlers.get = handler; },
      post: (name, handler) => { handlers.post = handler; },
    } },
    Authentication: {
      checkBoardAccess() {}, checkLoggedIn() {}, checkBoardExists() {}, checkAdminOrCondition() {},
    },
    ReactiveCache: {
      getBoard: () => ({}),
      getCard: () => ({ _id: 'card', boardId: 'board' }),
      getCardComment: selector => find(selector)[0],
      getCardComments: find,
    },
    CardComments: { direct: { insertAsync(doc) { writes.push(doc); return 'new'; } } },
    validateCommentBody: body => ({ valid: true, comment: body.comment }),
    commentCardMatchesBoard: () => true,
    assignedOnlyAllowsCard: () => true,
    canCommentInList: () => true,
    commentCreation() {},
    sendJsonResult: (res, result) => Object.assign(res, result),
    httpStatusForError: error => { throw error; },
  });
  vm.runInContext(source.match(/function restComment\([\s\S]*?\n\}/)[0], context);
  vm.runInContext(model.match(/async function validCommentParent\([\s\S]*?\n\}/)[0], context);
  for (const verb of ['get', 'post']) {
    const start = source.indexOf(`WebApp.handlers.${verb}('${route}'`);
    assert.notEqual(start, -1);
    vm.runInContext(source.slice(start, source.indexOf('\n});', start) + 4), context);
  }

  return {
    date,
    writes,
    async request(verb, body) {
      const res = {};
      await handlers[verb]({ userId: 'author', params: { boardId: 'board', cardId: 'card' }, body }, res);
      return res;
    },
  };
}

test('REST comment list returns timestamps and parent IDs, including legacy rows', async () => {
  const f = fixture();
  const response = await f.request('get');
  assert.equal(response.code, 200);
  assert.equal(response.data[0].createdAt, f.date);
  assert.equal(response.data[0].modifiedAt, f.date);
  assert.equal(response.data[0].parentId, '');
  assert.equal(response.data[1].parentId, 'root');
  assert.equal(response.data[1].createdAt, null);
});

test('REST replies are attached to the same-card root and top-level posts still work', async () => {
  const f = fixture();
  for (const parentId of ['root', 'reply', undefined]) {
    assert.equal((await f.request('post', { comment: 'New comment', parentId })).code, 200);
  }
  assert.deepEqual(f.writes.map(doc => doc.parentId), ['root', 'reply', undefined]);
});

test('REST rejects malformed parent IDs and foreign or missing parents without writing', async () => {
  const f = fixture();
  assert.equal((await f.request('post', { comment: 'New comment', parentId: {} })).code, 400);
  for (const parentId of ['missing', 'other', 'broken', 'cycle']) {
    assert.equal((await f.request('post', { comment: 'New comment', parentId })).code, 404);
  }
  assert.deepEqual(f.writes, []);
});
