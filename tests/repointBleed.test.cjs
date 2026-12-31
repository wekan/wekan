'use strict';
// Regression coverage for RuleLinkBleed.

// Guard: RepointBleed (2026-10-02). Rule Triggers, Actions and Rules, and
// webhook Integrations, are allowed to a board admin of the board the document
// is on BEFORE the update. Nothing refused the update itself changing boardId,
// so any registered user - admin of a board they just created - could:
//   - move a rule trigger to '*' (or unset it), which the rule matcher matched
//     on EVERY board, and have a "send email" action mail them card titles,
//     descriptions, comments and attachments from every private board;
//   - move a webhook integration onto someone else's private board and receive
//     its activity, or turn it into a two-way hook that rewrites its comments.
// Run: node tests/repointBleed.test.cjs

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');

function loadGuard() {
  const records = [];
  const src = read('server/lib/boardRepointGuard.js').replace(/^export /gm, '');
  const lib = {};
  // eslint-disable-next-line no-new-func
  new Function('exports', 'require', `${src}\nexports.changesBoardId = changesBoardId;\nexports.denyBoardRepoint = denyBoardRepoint;\nexports.denyRuleLinks = denyRuleLinks;`)(
    lib, name => (name === '/server/lib/securityLog' ? { record: r => records.push(r) } : {}));
  return { ...lib, records };
}

test('the reported attack: moving a trigger or a webhook to another board is refused and recorded', () => {
  const { denyBoardRepoint, records } = loadGuard();
  const deny = denyBoardRepoint('triggers');
  const doc = { _id: 't', boardId: 'mine' };
  for (const [fields, modifier] of [
    [['boardId'], { $set: { boardId: '*' } }],
    [['boardId'], { $set: { boardId: 'victim' } }],
    [['boardId'], { $unset: { boardId: 1 } }],
    [['old'], { $rename: { old: 'boardId' } }],
  ]) {
    assert.equal(deny.update('attacker', doc, fields, modifier), true, JSON.stringify(modifier));
  }
  assert.equal(records.length, 4);
  assert.deepEqual(Object.keys(records[0]).sort(), ['action', 'detail', 'key', 'source', 'userId']);
  assert.equal(records[0].key, 'authz.repoint');
  assert.equal(records[0].action, 'blocked');
  // Ordinary edits are untouched and unrecorded (negative).
  assert.equal(deny.update('admin', doc, ['title'], { $set: { title: 'x' } }), false);
  assert.equal(deny.update('admin', doc, ['url', 'enabled'], { $set: { url: 'https://hooks.example', enabled: true } }), false);
  assert.equal(records.length, 4);
});

test('custom fields and comment reactions follow the same rule', () => {
  const fields = read('server/permissions/customFields.js');
  assert.match(fields, /CustomFields\.deny\(\{\s*async insert\(userId, doc\) \{\s*if \(!\(await boardsWithoutWrite\(userId, doc\.boardIds \|\| \[\]\)\)\.length\) return false;/);
  assert.ok(fields.includes('boardsWithoutWrite(userId, [...before, ...after])'));
  assert.ok(fields.includes('boardsWithoutWrite(userId, [modifier.$pull.boardIds])'));
  assert.match(read('server/permissions/cardCommentReactions.js'), /CardCommentReactions\.deny\(denyBoardRepoint\('cardCommentReactions', \['boardId', 'cardId', 'cardCommentId'\]\)\);/);
  const { denyBoardRepoint } = loadGuard();
  const reactions = denyBoardRepoint('cardCommentReactions', ['boardId', 'cardId', 'cardCommentId']);
  assert.equal(reactions.update('u', {}, ['cardCommentId'], { $set: { cardCommentId: 'foreign' } }), true);
  assert.equal(reactions.update('u', {}, ['cardId'], { $set: { cardId: 'other' } }), true);
  assert.equal(reactions.update('u', {}, ['reactions'], { $set: { reactions: [] } }), false);
});

test('all four collections refuse a board change, and the matcher keeps a rule on its own board', () => {
  for (const [file, coll] of [['triggers', 'Triggers'], ['actions', 'Actions'], ['rules', 'Rules'], ['integrations', 'Integrations']]) {
    assert.match(read(`server/permissions/${file}.js`), new RegExp(`${coll}\\.deny\\(denyBoardRepoint\\('${file}'\\)\\);`), file);
  }
  const helper = read('server/rulesHelper.js');
  assert.match(helper, /return uniqueRules\(matchingRules\.filter\(rule => rule\.enabled !== false && rule\.boardId === activity\.boardId\)\);/);
  assert.match(read('models/lib/securityCategories.js'), /'authz\.repoint':\s*\{[^}]*bleed: 'RepointBleed'/);
});

test('negative: every board-owned collection with a client update rule refuses a board change', () => {
  // A permissions file whose update rule decides by doc.boardId must also
  // refuse moving the document off that board.
  const BOARD_GUARDS = /denyBoardRepoint\(|denyCrossBoardMove|denyCrossBoardMoveByChecklistItem|field === 'boardId'|name === 'boardId'|boardsWithoutWrite\(/;
  const dir = path.join(ROOT, 'server/permissions');
  const missing = fs.readdirSync(dir).filter(f => f.endsWith('.js')).filter(f => {
    const src = fs.readFileSync(path.join(dir, f), 'utf8');
    const allow = src.slice(src.indexOf('.allow('));
    if (!/update\s*\(/.test(allow) || !/doc\.boardId/.test(allow)) return false;
    return !BOARD_GUARDS.test(src);
  });
  // userPositionHistory has no client update path to guard: inserts are the
  // issue there (PositionHistoryBleed), see tests/positionHistoryBleed*.
  assert.deepEqual(missing.filter(f => f !== 'userPositionHistory.js'), []);
});

test('direct rule writes cannot link components, including indexed and renamed fields', () => {
  const { denyRuleLinks, records } = loadGuard();
  const deny = denyRuleLinks();
  const doc = { boardId: 'mine', triggerId: 'own', actionId: 'own' };
  for (const field of ['triggerId', 'actionId', 'extraActionIds', 'extraTriggerIds']) {
    const value = field.startsWith('extra') ? ['foreign'] : 'foreign';
    assert.equal(deny.insert('u', { ...doc, [field]: value }), true);
    for (const modifier of [
      { $set: { [field]: value } },
      { $push: { [field]: { $each: ['foreign'] } } },
      { $addToSet: { [field]: 'foreign' } },
      { $set: { [field + '.0']: 'foreign' } },
      { $rename: { title: field + '.0' } },
    ]) {
      assert.equal(deny.update('u', doc, ['title'], modifier), true);
    }
  }
  assert.equal(deny.update('u', doc, ['title'], { $set: { title: 'renamed' } }), false);
  assert.equal(records.length, 24);
  assert.ok(records.every(r => r.key === 'authz.rule-link' && r.action === 'blocked'));
});

test('rules are matched to a trigger on the activity\'s own board, never whichever named it first', () => {
  const helper = read('server/rulesHelper.js');
  const body = helper.slice(helper.indexOf('async findMatchingRules('), helper.indexOf('async findMatchingRules(') + 8000);
  assert.doesNotMatch(body, /trigger\.getRule\(\)/);
  // #2076 added the move-direction triggers: five matching paths, each on the activity's own board.
  assert.equal((body.match(/ruleOnBoard\(trigger, activity\.boardId\)/g) || []).length, 5);
  assert.match(read('server/permissions/rules.js'), /Rules\.deny\(denyRuleLinks\(/);
});


test('both REST rule reads filter old foreign references without hiding authorized destinations', async () => {
  const src = read('server/models/rules.js');
  const get = async id => ({ boardId: id, value: id });
  const serialize = new Function('ReactiveCache', 'Authentication',
    src.slice(src.indexOf('const STRIP'), src.indexOf('if (Meteor.isServer)')) + 'return serializeRule;')(
    { getTrigger: get, getAction: get },
    { async checkBoardAccess(user, board) { if (user !== 'member' || board !== 'dest') throw Error(); } });
  const rule = { boardId: 'own', triggerId: 'private', actionId: 'private',
    extraActionIds: ['own', 'dest', 'private'], extraTriggerIds: ['private', 'own'] };
  const result = await serialize(rule, 'member');
  assert.equal(result.trigger, null);
  assert.equal(result.action, null);
  assert.deepEqual(result.extraActions, [{ value: 'own' }, { value: 'dest' }]);
  assert.deepEqual(result.extraTriggers, [{ value: 'own' }]);
  assert.deepEqual((await serialize(rule, 'outsider')).extraActions, [{ value: 'own' }]);
  assert.equal(src.match(/await serializeRule\(rule, req.userId\)/g).length, 2);
});
