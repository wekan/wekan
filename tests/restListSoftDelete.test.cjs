'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { publicErrorData } = require('../server/lib/apiResponseHelpers');

const base = '/api/boards/:boardId/lists';
const routes = new Map();
const items = [
  { _id: 'legacy', boardId: 'board', listId: 'list', archived: false },
  { _id: 'restored', boardId: 'board', listId: 'list', archived: false, deletedAt: null },
  { _id: 'deleted', boardId: 'board', listId: 'list', archived: false, deletedAt: new Date() },
  { _id: 'archived', boardId: 'board', listId: 'list', archived: true },
];
const find = selector => items.filter(item =>
  Object.entries(selector).every(([key, value]) => (item[key] ?? null) === value),
);

const context = {
  WebApp: { handlers: { get: (route, handler) => routes.set(route, handler) } },
  Authentication: { checkBoardAccess: async () => {} },
  ReactiveCache: {
    getLists: find,
    getBoard: () => ({}),
    getList: selector => find(selector)[0],
    getCards: find,
    getCard: selector => find(selector)[0],
  },
  Lists: { findOneAsync: selector => find(selector)[0] },
  Cards: { findOneAsync: selector => find(selector)[0] },
  publicErrorData,
  sendRevision: (res, document, data = document) => Object.assign(res, { code: 200, data }),
  require: () => ({ newestCardChangeByList: () => new Map() }),
  sendJsonResult: (res, result) => Object.assign(res, result),
  cardWithChecklists: card => card,
  restCardListItem: card => card,
  restCardRelatedCounts: () => new Map(),
  restAssigneeEffort: () => ({}),
  restCardWithAssigneeEffort: card => card,
};

for (const [file, names] of [
  ['lists', [base, base + '/:listId']],
  ['cards', [base + '/:listId/cards', base + '/:listId/cards_count',
    base + '/:listId/cards/:cardId', '/api/cards/:cardId']],
]) {
  const source = fs.readFileSync(path.join(__dirname, '../server/models', file + '.js'), 'utf8');
  for (const route of names) {
    const start = source.search(new RegExp("WebApp\\.handlers\\.get\\(\\s*'" + route + "'"));
    assert.notEqual(start, -1, route);
    const handler = source.slice(start).match(/^[\s\S]*?\n(?:\}\);|\);)/)[0];
    vm.runInNewContext(handler, context);
  }
}

async function request(route, params = {}) {
  const response = {};
  await routes.get(route)({ params: { boardId: 'board', ...params } }, response);
  return response;
}

(async () => {
  const listRoute = base + '/:listId';
  const cardsRoute = listRoute + '/cards';
  assert.deepEqual(Array.from((await request(base)).data, item => item._id), ['legacy', 'restored']);
  assert.equal((await request(listRoute, { listId: 'legacy' })).code, 200);
  assert.equal((await request(listRoute, { listId: 'deleted' })).code, 404);
  assert.deepEqual(Array.from((await request(cardsRoute, { listId: 'list' })).data, item => item._id),
    ['legacy', 'restored']);
  assert.equal((await request(listRoute + '/cards_count', { listId: 'list' })).data.list_cards_count, 2);
  assert.equal((await request(cardsRoute + '/:cardId', { listId: 'list', cardId: 'deleted' })).code, 404);
  assert.equal((await request('/api/cards/:cardId', { cardId: 'deleted' })).code, 404);
  assert.equal((await request('/api/cards/:cardId', { cardId: 'archived' })).code, 200);
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
