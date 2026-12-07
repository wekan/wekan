import { Meteor } from 'meteor/meteor';
import { EJSON } from 'meteor/ejson';
import Boards from '/models/boards';
import Cards from '/models/cards';
import Checklists from '/models/checklists';
import ChecklistItems from '/models/checklistItems';
import { canEditCardOrLinkedCard } from '/server/lib/linkedCardPermission';
import { withoutRecording } from '/server/lib/historyRecordingScope';
import { contentForField, valueFromContent } from '/models/lib/changeHistoryGroups';

export const checklistTextField = 'checklistItemsAsText';

const active = new Set();

export function checklistTextConflict() {
  return new Meteor.Error('activity-recovery-control-conflict');
}

export async function withChecklistTextWrite(checklistId, work) {
  if (active.has(checklistId)) throw checklistTextConflict();
  active.add(checklistId);
  try {
    return await work();
  } finally {
    active.delete(checklistId);
  }
}

export async function requireChecklistTextAccess(userId, checklistId, expected) {
  const checklist = await Checklists.findOneAsync(checklistId);
  const card = checklist && await Cards.findOneAsync(checklist.cardId);
  if (!card || card.archived || card.deletedAt ||
      (expected && (card._id !== expected.cardId || card.boardId !== expected.boardId)) ||
      !await canEditCardOrLinkedCard(userId, card, await Boards.findOneAsync(card.boardId))) {
    throw new Meteor.Error('error-notAllowed');
  }
  return { checklistId, cardId: card._id, boardId: card.boardId, listId: card.listId, swimlaneId: card.swimlaneId };
}

export function readChecklistTextItems({ checklistId, cardId }) {
  return ChecklistItems.find({ checklistId, cardId },
    { sort: { sort: 1, _id: 1 }, transform: null }).fetchAsync();
}

export function checklistTextDocument(doc) {
  if (!doc) return null;
  const { modifiedAt, ...content } = doc;
  return content;
}

export function checklistTextContent(entries) {
  return contentForField(checklistTextField, entries);
}

// A kept item only changes order or completion. Lifecycle entries carry the
// original document so undo can recreate the item under its original ID.
function entryValue(entry, doc) {
  if (!doc) return null;
  return entry.lifecycle ? checklistTextDocument(doc) : { sort: doc.sort, isFinished: Boolean(doc.isFinished) };
}

async function liveEntries(scope, entries) {
  const documents = await ChecklistItems.find({ _id: { $in: entries.map(entry => entry.id) } },
    { transform: null }).fetchAsync();
  const byId = new Map(documents.map(doc => [doc._id, doc]));
  return entries.map(entry => {
    const doc = byId.get(entry.id);
    if (doc && (doc.cardId !== scope.cardId || doc.checklistId !== scope.checklistId)) {
      throw checklistTextConflict();
    }
    return { ...entry, value: entryValue(entry, doc) };
  });
}

function comparableEntries(entries) {
  return entries.map(entry => {
    if (!entry.lifecycle || !entry.value) return entry;
    // Inserting through the regular hooks can supply creation bookkeeping for
    // older items whose saved documents predate those fields.
    const { createdAt, userId, ...value } = entry.value;
    return { ...entry, value };
  });
}

function assertChanged(count) {
  if (!count) throw checklistTextConflict();
}

async function writeEntry(scope, before, after) {
  if (EJSON.equals(before.value, after.value)) return;
  const selector = { _id: before.id, cardId: scope.cardId, checklistId: scope.checklistId };
  if (!before.lifecycle) {
    if (!before.value || !after.value) throw checklistTextConflict();
    selector.sort = before.value.sort;
    selector.isFinished = before.value.isFinished ? true : { $in: [false, null] };
    const set = { sort: after.value.sort };
    if (before.value.isFinished !== after.value.isFinished) set.isFinished = after.value.isFinished;
    assertChanged(await ChecklistItems.updateAsync(selector, { $set: set }));
    return;
  }
  if (!before.value) {
    await ChecklistItems.insertAsync({ ...after.value, modifiedAt: new Date() },
      { getAutoValues: false, trimStrings: false, removeEmptyStrings: false });
    const inserted = await ChecklistItems.findOneAsync(selector, { transform: null });
    if (!inserted) throw checklistTextConflict();
    return { ...after, value: checklistTextDocument(inserted) };
  }
  if (after.value) throw checklistTextConflict();
  // Include all observed fields and check the last write stamp so a concurrent
  // metadata edit cannot turn a reviewed deletion into unreviewed data loss.
  const doc = await ChecklistItems.findOneAsync(selector, { transform: null });
  const live = { ...before, value: checklistTextDocument(doc) };
  if (!EJSON.equals(comparableEntries([live]), comparableEntries([before]))) throw checklistTextConflict();
  assertChanged(await ChecklistItems.removeAsync({
    ...selector, ...live.value, modifiedAt: doc.modifiedAt ?? { $exists: false },
  }));
}

export async function writeChecklistTextEntries(scope, before, after, finish = () => true) {
  const live = await liveEntries(scope, before);
  if (!EJSON.equals(comparableEntries(live), comparableEntries(before))) throw checklistTextConflict();
  return withoutRecording(async () => {
    const applied = [];
    const written = after.slice();
    try {
      for (let index = 0; index < before.length; index += 1) {
        written[index] = await writeEntry(scope, live[index], after[index]) || after[index];
        applied.push(index);
      }
      return await finish(written);
    } catch (error) {
      // FerretDB v1 has no multi-document transactions. Reverse writes that
      // completed, using the same guards to preserve intervening edits.
      for (const index of applied.reverse()) {
        try {
          await writeEntry(scope, written[index], live[index]);
        } catch (rollbackError) {
          console.error('checklist text rollback failed', scope.checklistId, before[index].id, rollbackError);
        }
      }
      throw error;
    }
  });
}

export async function currentChecklistTextContent(row) {
  const entries = valueFromContent(row.newContent || row.previousContent);
  return checklistTextContent(await liveEntries({ checklistId: row.entityId, cardId: row.cardId }, entries));
}

export function applyChecklistTextHistory(row, content, direction) {
  return withChecklistTextWrite(row.entityId, async () => {
    const scope = await requireChecklistTextAccess(Meteor.userId(), row.entityId, row);
    const target = valueFromContent(content);
    const source = direction === 'restore' ? await liveEntries(scope, target)
      : valueFromContent(direction === 'undo' ? row.newContent : row.previousContent);
    return writeChecklistTextEntries(scope, source, target);
  });
}
