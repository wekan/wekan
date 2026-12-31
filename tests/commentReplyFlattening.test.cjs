'use strict';

// Nested replies keep their direct parent. Check both the click handler
// and server validation on the same card.
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const repoRoot = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(repoRoot, rel), 'utf8');

const modelComments = read('models/cardComments.js');
const clientComments = read('client/components/activities/comments.js');
const serverModelSource = modelComments; // before.insert hook lives here too

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log('  ok -', name);
}

const source = modelComments.match(
  /export function resolveParentId\([\s\S]*?\n\}/,
);
assert.ok(source, 'resolveParentId is exported from models/cardComments.js');

// eslint-disable-next-line no-new-func
const resolveParentId = new Function(
  `${source[0].replace(/^export /, '')}\nreturn resolveParentId;`,
)();

// A tiny in-memory "comments" table for the lookup callback.
function makeStore(comments) {
  const byId = new Map(comments.map(c => [c._id, c]));
  return id => byId.get(id);
}

// --------------------------------------------------------------- POSITIVE

test('no parentId -> top-level comment (empty string)', () => {
  assert.strictEqual(resolveParentId('', makeStore([])), '');
  assert.strictEqual(resolveParentId(undefined, makeStore([])), '');
});

test('reply to a TOP-LEVEL comment keeps that parentId as-is', () => {
  const store = makeStore([{ _id: 'top1', parentId: '' }]);
  assert.strictEqual(resolveParentId('top1', store), 'top1');
});

test('a reply keeps its immediate parent even three levels down', () => {
  const store = makeStore([{ _id: 'root' }, { _id: 'reply', parentId: 'root' }, { _id: 'deep', parentId: 'reply' }]);
  assert.strictEqual(resolveParentId('reply', store), 'reply');
  assert.strictEqual(resolveParentId('deep', store), 'deep');
  assert.strictEqual(resolveParentId('missing', store), '');
});

test('the client replies to the selected comment and the server validates its ancestors', () => {
  assert.match(clientComments, /'click \.js-reply-comment'\(evt\) \{[\s\S]*?resolveParentId\(this\._id/);
  assert.match(serverModelSource, /CardComments\.before\.insert[\s\S]*?validCommentParent\(doc\.parentId, doc\.cardId/);
});

test('the schema field is optional and defaults to unset (top-level by default)', () => {
  const field = modelComments.match(/parentId: \{[\s\S]*?\n\s*\},/);
  assert.ok(field, 'parentId schema field exists');
  assert.ok(/optional: true/.test(field[0]));
});

console.log(`\ncommentReplyFlattening: ${passed} passed`);
