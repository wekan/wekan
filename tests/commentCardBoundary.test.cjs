'use strict';
// Hall of Fame regression coverage: CommentBoundaryBleed.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { commentCardMatchesBoard, recordCommentBoundaryDenial } = require('../models/lib/commentCardBoundary');
const { hasPrivateCommentWrite } = require('../models/lib/commentPrivateFields');
const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
test('comment boundary accepts the real card board and rejects foreign or missing cards', () => {
  const card = { _id: 'cardB', boardId: 'B' };
  assert.equal(commentCardMatchesBoard(card, 'cardB', 'B'), true);
  for (const args of [[card, 'cardB', 'A'], [card, 'other', 'B'], [null, 'cardB', 'A'], [card, {}, 'B']]) {
    assert.equal(commentCardMatchesBoard(...args), false);
  }
  assert.doesNotThrow(() => recordCommentBoundaryDenial('test'), 'missing logger cannot break denial');
});
test('comment denial records can leave the account active without changing the rebinding policy', () => {
  const loaded = { exports: {} };
  const events = [];
  new Function('require', 'module', read('models/lib/commentCardBoundary.js'))(
    () => ({ record: event => events.push(event) }), loaded);
  loaded.exports.recordCommentBoundaryDenial('rest:comment-insert', { blocksAccount: false });
  loaded.exports.recordCommentBoundaryDenial('ddp:comment-rebind');
  assert.equal(events[0].blocksAccount, false);
  assert.equal(events[1].blocksAccount, undefined);
});
test('REST rejects missing and mismatched cards and records only a known mismatch', async () => {
  const source = read('server/models/cardComments.js');
  const at = source.indexOf("WebApp.handlers.post('/api/boards/:boardId/cards/:cardId/comments'");
  const start = source.indexOf('    const paramBoardId', at);
  const end = source.indexOf('    // Validate the required', start);
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
  // GHSA-r4gm-mjj9-g3x8: the card rule is the real one (boardCardScope).
  const { assignedOnlyAllowsCard } = require('../models/lib/boardCardScope');
  const run = new AsyncFunction('req', 'res', 'Authentication', 'ReactiveCache', 'allowIsBoardMemberCommentOnly', 'commentCardMatchesBoard', 'recordCommentBoundaryDenial', 'sendJsonResult', 'canCommentInList', 'assignedOnlyAllowsCard', source.slice(start, end) + '\nreturn "validated-boundary";');
  const cases = [
    { card: { _id: 'card', boardId: 'A' }, allowed: true, logged: false },
    { card: { _id: 'card', boardId: 'B' }, allowed: false, logged: true },
    { card: undefined, allowed: false, logged: false },
    { card: undefined, allowed: false, logged: false, auditError: true },
  ];
  for (const { card, allowed, logged, auditError } of cases) {
    const logs = [], responses = [], lookups = [];
    const result = await run({ params: { boardId: 'A', cardId: 'card' }, userId: 'u' }, {},
      { checkLoggedIn() {}, checkBoardExists() {}, async checkAdminOrCondition() {} },
      { getBoard: async () => ({}), getCard: async (query, options) => {
        lookups.push({ query, options, response: responses[0]?.code });
        if (query.boardId === 'A') {
          return card?.boardId === 'A' ? card : undefined;
        }
        if (auditError) throw new Error('audit lookup failed');
        return card?.boardId === 'B' && query.boardId?.$ne === 'A' ? { _id: card._id } : undefined;
      } },
      () => true, commentCardMatchesBoard, (source, options) => logs.push({ source, ...options }),
      (res, data) => responses.push(data),
      // #4527: the card's list may allow or refuse commenting; here it allows.
      async () => true, assignedOnlyAllowsCard);
    assert.equal(result, allowed ? 'validated-boundary' : undefined);
    assert.deepEqual(lookups[0], { query: { _id: 'card', boardId: 'A' }, options: undefined, response: undefined });
    assert.deepEqual(lookups.slice(1), allowed ? [] : [{
      query: { _id: 'card', boardId: { $ne: 'A' } }, options: { fields: { _id: 1 } }, response: 404,
    }]);
    assert.deepEqual(logs, logged ? [{ source: 'rest:comment-insert', blocksAccount: false }] : []);
    assert.deepEqual(responses, allowed ? [] : [{ code: 404, data: { error: 'Card not found' } }]);
  }
});
test('DDP insertion and rebinding cannot bypass the boundary', async () => {
  const source = read('server/permissions/cardComments.js');
  const at = source.indexOf('CardComments.deny({');
  let deny;
  const logs = [];
  // GHSA-r4gm-mjj9-g3x8: an assigned-only member comments only on their cards.
  const { assignedOnlyAllowsCard } = require('../models/lib/boardCardScope');
  const boards = { findOneAsync: async () => ({ _id: 'B', members: [
    { userId: 'u', isActive: true }, { userId: 'limited', isActive: true, isCommentAssignedOnly: true }] }) };
  new Function('CardComments', 'Cards', 'commentCardMatchesBoard', 'recordCommentBoundaryDenial', 'hasPrivateCommentWrite', 'recordCommentPrivateDenial', 'Boards', 'assignedOnlyAllowsCard', source.slice(at, source.indexOf('CardComments.allow({', at)))(
    { deny: value => { deny = value; } }, { findOneAsync: async id => {
      if (id !== 'missing') return { _id: id, boardId: 'B', assignees: id === 'own' ? ['limited'] : [] };
    } }, commentCardMatchesBoard, (source, options) => logs.push({ source, ...options }), hasPrivateCommentWrite, () => {},
    boards, assignedOnlyAllowsCard);
  assert.equal(await deny.insert('u', { cardId: 'missing', boardId: 'B' }), true);
  assert.deepEqual(logs, []);
  assert.equal(await deny.insert('u', { cardId: 'c', boardId: 'A' }), true);
  assert.deepEqual(logs, [{ source: 'ddp:comment-insert', blocksAccount: false }]);
  assert.equal(await deny.insert('u', { cardId: 'c', boardId: 'B' }), false);
  assert.equal(await deny.insert('limited', { cardId: 'c', boardId: 'B' }), true, 'not their card');
  assert.equal(await deny.insert('limited', { cardId: 'own', boardId: 'B' }), false, 'their own card');
  assert.equal(deny.update('u', {}, ['cardId']), true);
  assert.deepEqual(logs.at(-1), { source: 'ddp:comment-rebind' });
  assert.equal(deny.update('u', {}, ['boardId']), true);
  assert.equal(deny.update('u', {}, ['text']), false);
  assert.equal(await deny.insert('u', { cardId: 'c', boardId: 'B', webhookResponseRevision: 'forged' }), true);
  assert.equal(deny.update('u', {}, ['text'], { $rename: { text: 'webhookResponseRevision' } }), true);
});
test('negative: every externally supplied REST comment insert is preceded by the card boundary', () => {
  const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const file = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(file) : file.endsWith('.js') ? [file] : [];
  });
  const paths = walk(path.join(root, 'server')).filter(file => /CardComments\.(?:direct\.)?insertAsync\(/.test(fs.readFileSync(file, 'utf8')));
  assert.deepEqual(paths.map(file => path.relative(root, file).split(path.sep).join('/')).sort(),
    // server/cloudPanel.js: the support chat of a Cloud Panel domain, into
    // that domain's own chat card, after readableDomain.
    ['server/bots.js', 'server/cloudPanel.js', 'server/emailToCard.js', 'server/lib/listSyncIssueDetails.js', 'server/models/cardComments.js', 'server/routes/inboundEmail.js',
      'server/rulesHelper.js']);
  // A reply or an answer to a bot is a comment on the run's own card, by a
  // board admin who may comment in that list, with the card's own board id.
  const bots = read('server/bots.js');
  assert.match(bots, /if \(!card \|\| !\(await canCommentInList\(userId, board, card\.listId\)\)\) throw new Meteor\.Error\('not-authorized'\);\s*const commentId = await CardComments\.insertAsync\(\{ text, boardId: card\.boardId, cardId: card\._id, userId \}\);/);
  // A rule's "add comment" writes on the card the rule ran for, with that
  // card's own board id, as a person who may comment there.
  const rulesHelper = read('server/rulesHelper.js');
  assert.match(rulesHelper, /const board = await ReactiveCache\.getBoard\(card\.boardId\);\s*if \(text && authorId && board && assignedOnlyAllowsCard\(board, authorId, card\)\) \{\s*if \(await this\.ruleListRefuses\(\{ userId: authorId \}, action, card\.boardId, \[card\.listId\], 'comment'\)\) return;\s*if \(!\(await canCommentInList\(authorId, board, card\.listId\)\)\) return;\s*await CardComments\.insertAsync\(\{ text: text\.slice\(0, 65536\), boardId: card\.boardId, cardId: card\._id, userId: authorId \}\);/);
  // List sync's issue comments go only onto cards found ON the synced list's
  // own board and list, and are written with that board's id - the tracker
  // never names a card.
  const issueDetails = read('server/lib/listSyncIssueDetails.js');
  assert.match(issueDetails, /const scope = \{ boardId: list\.boardId, listId: list\._id, syncSourceKey: sourceKey, \.\.\.cardScope \};/);
  assert.match(issueDetails, /Cards\.find\(\{ \.\.\.scope, syncExternalId: \{ \$in: \[\.\.\.byExternalId\.keys\(\)\] \}/);
  assert.match(issueDetails, /CardComments\.insertAsync\(\{\s*boardId: list\.boardId, cardId: card\._id,/);
  // #794: an emailed reply is a comment on a card found ON the board of the
  // address it was sent to, by a member with write access there - the card is
  // never named by the sender.
  const emailToCard = read('server/emailToCard.js');
  assert.match(emailToCard, /Cards\.findOneAsync\(\{ boardId: board\._id, archived: false, 'email\.threadIds'/);
  assert.match(emailToCard, /allowIsBoardMemberWithWriteAccess\(user\._id, board\)/);
  assert.match(read('server/emailView.js'), /ReactiveCache\.getCard\(\{ _id: input\.cardId, boardId: board\._id \}\)/);
  const source = read('server/models/cardComments.js');
  const at = source.indexOf("WebApp.handlers.post('/api/boards/:boardId/cards/:cardId/comments'");
  assert.ok(source.indexOf('commentCardMatchesBoard(card, paramCardId, paramBoardId)', at) < source.indexOf('CardComments.direct.insertAsync(', at));
  // Inbound email derives boardId from the authenticated/authorized card,
  // rather than accepting an independent board id from an HTTP parameter.
  assert.match(read('server/routes/inboundEmail.js'), /boardId:\s*card\.boardId/);
});
