'use strict';

const { createHash } = require('node:crypto');
const marker = '_wekanSalgArchiveRun';
const runPattern = /^[0-9]{8}T[0-9]{6}Z-[0-9]{1,12}$/;
const variable = new Set(['_id', 'createdAt', 'modifiedAt', 'listEnteredAt', 'dateLastActivity',
  'lastRecurrenceAt', 'cardNumber', 'archived', marker]);

function ensure(condition, code = 'archive-changed') {
  if (!condition) throw Object.assign(new Error(code), { code });
}

function isCopy(doc, boardId, run) {
  return typeof run === 'string' && runPattern.test(run) && doc.boardId === boardId &&
    doc.archived === true && doc[marker] === run;
}

// Use a disk index, never a JS Set of millions of IDs or a multi-million
// element MongoDB $in. The scratch database is private to this operation.
function copyIndex(path, boardId, run, EJSON) {
  const { DatabaseSync } = require('node:sqlite');
  const index = new DatabaseSync(path);
  index.exec('PRAGMA cache_size=-8192; CREATE TABLE copies (id TEXT PRIMARY KEY, digest BLOB) WITHOUT ROWID; BEGIN');
  const insert = index.prepare('INSERT INTO copies VALUES (?,?)');
  const find = index.prepare('SELECT digest FROM copies WHERE id=?');
  const groups = new Map();
  let count = 0;
  const digest = doc => createHash('sha256').update(EJSON.stringify(doc, { relaxed: false })).digest();
  return {
    selector: run ? { boardId, archived: true, [marker]: run } : null,
    get count() { return count; },
    contains: id => typeof id === 'string' && !!find.get(id),
    add(doc) {
      if (!isCopy(doc, boardId, run)) return;
      ensure(typeof doc._id === 'string' && typeof doc.listId === 'string' &&
        !doc.linkedId && !doc.parentId && !doc.members?.length && !doc.assignees?.length &&
        !doc.coverId && !doc.scrum && !doc.parentIds?.length && !doc.cardDependencies?.length);
      // The script compared every non-job field to the same reference copy.
      const fixed = Object.fromEntries(Object.entries(doc).filter(([key]) => !variable.has(key)));
      const signature = digest(fixed);
      if (!groups.has(doc.listId)) groups.set(doc.listId, { signature, fixed });
      ensure(groups.size <= 2 && groups.get(doc.listId).signature.equals(signature));
      insert.run(doc._id, digest(doc));
      count++;
    },
    finish() { index.exec('COMMIT'); },
    matches(doc) {
      const row = find.get(doc._id);
      return row && digest(doc).equals(row.digest);
    },
    async verifyOriginals(cards) {
      for (const { fixed } of groups.values()) {
        const original = await cards.findOne({ boardId, archived: false, [marker]: { $exists: false },
          listId: fixed.listId, swimlaneId: fixed.swimlaneId, userId: fixed.userId, title: { $eq: fixed.title },
          description: { $eq: fixed.description }, sort: fixed.sort, labelIds: { $eq: fixed.labelIds },
          customFields: { $eq: fixed.customFields } });
        ensure(original, 'original-missing');
      }
    },
    close() { index.close(); },
  };
}

async function checkReferences(db, index) {
  // The archival script protected inbound references even across boards.
  const refs = [
    ['activities', ['cardId'], { activityType: { $ne: 'createCard' } }],
    ['card_comments', ['cardId']], ['card_text_notes', ['cardId']], ['attachments', ['cardId', 'meta.cardId']],
    ['checklists', ['cardId']], ['checklistItems', ['cardId', 'linkedCardId']],
    ['changeHistory', ['cardId', 'entityId']],
    ['cards', ['parentId', 'parentIds', 'linkedId', 'targetId_gantt', 'cardDependencies.cardId']],
  ];
  function checkValue(value, path) {
    if (Array.isArray(value)) return value.forEach(v => checkValue(v, path));
    if (path.length) return checkValue(value?.[path[0]], path.slice(1));
    ensure(!index.contains(value), 'archive-referenced');
  }
  for (const [collection, keys, query] of refs) {
    const projection = Object.fromEntries(keys.map(key => [key, 1]));
    const paths = keys.map(key => key.split('.'));
    for await (const doc of db.collection(collection).find(query || {}, { projection, batchSize: 1000 })) {
      for (const path of paths) checkValue(doc, path);
    }
  }
}

async function deleteCopies(db, index, stillAuthorized, progress) {
  const cards = db.collection('cards');
  ensure(index.count > 0 && index.selector);
  await index.verifyOriginals(cards);
  await checkReferences(db, index);
  let checked = 0;
  const cursor = () => cards.find(index.selector, { sort: { _id: 1 }, batchSize: 500 });
  for await (const doc of cursor()) {
    ensure(index.matches(doc));
    checked++;
  }
  ensure(checked === index.count);
  let batch = [], removed = 0;
  async function flush() {
    if (!batch.length) return;
    if (removed % 10000 === 0) await stillAuthorized();
    const result = await cards.deleteMany({ ...index.selector, $or: batch });
    ensure(result.deletedCount === batch.length);
    removed += result.deletedCount;
    batch = [];
    if (removed % 10000 === 0 || removed === checked) await progress(removed, checked);
  }
  for await (const doc of cursor()) {
    ensure(index.matches(doc));
    batch.push({ _id: doc._id, modifiedAt: doc.modifiedAt, dateLastActivity: doc.dateLastActivity });
    if (batch.length === 500) await flush();
  }
  await flush();
  ensure(removed === checked);
  return removed;
}

module.exports = { marker, runPattern, isCopy, copyIndex, checkReferences, deleteCopies, ensure };
