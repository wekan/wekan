'use strict';
// HistoryScopeBleed: current card/board access is required for History reads and reversal.
const {test}=require('node:test');const assert=require('node:assert/strict');
const {readableHistoryRow}=require('../models/lib/historyReadScope');
test('history authorship and former membership never replace current board visibility',()=>{
 const row={userId:'me',boardId:'private',cardId:'c'};
 assert.equal(readableHistoryRow(row,undefined),false);
 assert.equal(readableHistoryRow(row,{visible:false,assignedOnly:false}),false);
 assert.equal(readableHistoryRow(row,{visible:true,assignedOnly:false}),true);
});
test('assigned-only history excludes hidden cards and broad container snapshots',()=>{
 const scope={visible:true,assignedOnly:true,cardIds:new Set(['assigned'])};
 assert.equal(readableHistoryRow({cardId:'assigned',entityType:'comment'},scope),true);
 assert.equal(readableHistoryRow({entityType:'card',entityId:'assigned'},scope),true);
 assert.equal(readableHistoryRow({cardId:'hidden',userId:'me'},scope),false);
 assert.equal(readableHistoryRow({entityType:'list',previousContent:{cards:['assigned','hidden']}},scope),false);
 assert.equal(readableHistoryRow({entityType:'scrum-sprint'},scope),false);
});
test('all universal history reversal paths share the scope guard and paging filters before search',()=>{
 const fs=require('node:fs');const path=require('node:path');
 const source=fs.readFileSync(path.join(__dirname,'../server/models/changeHistory.js'),'utf8');
 assert.match(source,/async function applyRow\(row, direction\) \{\s*const content = contentForDirection\(row, direction\);\s*await requireHistoryRowAccess\(row, Meteor\.userId\(\), content\);\s*await assertRowListsWritable\(row, content,/);
 // Undo/redo go through applyClaimed (it claims the row first), which calls
 // applyRow with the same direction, so they share the scope guard too.
 assert.ok(source.includes(`applyRow(row, 'restore')`));
 for(const direction of ['undo','redo']) assert.ok(source.includes(`applyClaimed(row, '${direction}', claim)`));
 assert.ok(source.includes('applied = await applyRow(row, direction);'));
 // The streaming reader must retain the original security boundary: filter
 // each batch before search, totals, contributors or page selection.
 // Keep row authorization AND redact protected content before search/counting.
 assert.match(source, /readable: async rows =>[^;]+redactFields\(\s*await filterReadableHistoryRows\(rows, this.userId\), this.userId\)/);
 const scan=fs.readFileSync(path.join(__dirname,'../server/lib/historyPageScan.js'),'utf8');
 const readAt=scan.indexOf('const allowed = await readable(batch)');
 assert.ok(readAt>0);
 assert.ok(scan.indexOf('if (!matches(row)) continue',readAt)>readAt);
 assert.ok(scan.indexOf('total++',readAt)>readAt);
 assert.doesNotMatch(source,/const all = await ChangeHistory.find\(selector/);
});

// HistoryScopeBleed sibling (2026-10-02): rows keep the board they were
// recorded on; a list or swimlane moved to another board since was restored
// wherever it is now, and a row moving something to another board was applied
// without access there.
test('history access follows a list or swimlane to its current board, and any destination', async () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const src = fs.readFileSync(path.join(__dirname, '..', 'server/lib/historyReadScope.js'), 'utf8');
  assert.doesNotMatch(src, /row\.content\b/);
  const { contentForDirection } = require('../models/lib/changeHistoryGroups');
  const boards = { old: { members: [{ userId: 'u', isActive: true }] }, moved: { members: [] } };
  const docs = { list1: { boardId: 'moved' }, list2: { boardId: 'old' } };
  const Meteor = { Error: class extends Error { constructor(e) { super(e); this.error = e; } } };
  const fakeRequire = name => (name === '/models/lib/boardRoleCapabilities'
    ? require('../models/lib/boardRoleCapabilities')
    : { default: { findOneAsync: async id => docs[id] } });
  const Boards = { findOneAsync: async id => boards[id] };
  const Cards = { findOneAsync: async id => ({ _id: id, boardId: 'old' }) };
  const check = new Function('Boards', 'Cards', 'Meteor', 'require', 'filterReadableHistoryRows',
    'canEditCardOrLinkedCard', src.slice(src.indexOf('export async function requireHistoryRowAccess'))
      .replace('export ', 'return '))(Boards, Cards, Meteor, fakeRequire, async rows => rows, async () => true);
  const denied = { error: 'not-authorized' };
  await assert.rejects(check({ entityType: 'list', entityId: 'list1', boardId: 'old' }, 'u'), denied);
  await check({ entityType: 'list', entityId: 'list2', boardId: 'old' }, 'u');
  const row = { entityType: 'card', entityId: 'c', boardId: 'old', group: 'position',
    previousContent: { boardId: 'moved' }, newContent: { boardId: 'old' } };
  const apply = direction => check(row, 'u', contentForDirection(row, direction));
  for (const members of [[], [{ userId: 'u', isActive: false }],
    [{ userId: 'u', isActive: true, isReadOnly: true }]]) {
    boards.moved.members = members;
    await assert.rejects(apply('undo'), denied);
    await apply('redo');
  }
  row.newContent = null;
  await assert.rejects(apply('restore'), denied);
  row.newContent = row.previousContent;
  await assert.rejects(apply('redo'), denied);
  await assert.rejects(apply('restore'), denied);
  boards.moved.members = boards.old.members;
  for (const direction of ['undo', 'redo', 'restore']) await apply(direction);
  row.previousContent = { boardId: 'missing' };
  await assert.rejects(apply('undo'), denied);
  row.previousContent = { boardId: {} };
  await assert.rejects(apply('undo'), denied);
});
