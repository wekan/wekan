import { createHash } from 'node:crypto';
import { Meteor } from 'meteor/meteor';
import { check } from 'meteor/check';
import { Random } from 'meteor/random';
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter';
import ChangeHistory from '/models/changeHistory';
import { checklistItemsToText, parseChecklistItemsText, planChecklistItemsTextUpdate } from '/models/lib/checklistItemsAsText';
import {
  checklistTextConflict, checklistTextContent, checklistTextDocument,
  readChecklistTextItems, requireChecklistTextAccess, withChecklistTextWrite, writeChecklistTextEntries,
} from '/server/lib/checklistTextHistory';

const { canonical } = require('/models/lib/changeHistoryIntegrity');

async function checklistTextEdit(userId, checklistId, text, token) {
  const scope = await requireChecklistTextAccess(userId, checklistId);
  const items = await readChecklistTextItems(scope);
  const unchanged = text === checklistItemsToText(items);
  const plan = unchanged ? { keep: items, insert: [], remove: [] }
    : planChecklistItemsTextUpdate(items, parseChecklistItemsText(text));
  const byId = new Map(items.map(item => [item._id, item]));
  const revision = createHash('sha256').update(canonical({ userId, scope, text, items })).digest('hex');
  if (token !== revision) {
    return { preview: {
      token: revision,
      kept: plan.keep.length,
      added: plan.insert.length,
      removed: plan.remove.map(id => {
        const { title, dueAt, assigneeId, linkedCardId } = byId.get(id);
        return { title, hasDue: !!dueAt, hasAssignee: !!assigneeId, hasLinkedCard: !!linkedCardId };
      }),
    } };
  }

  if (unchanged) return { applied: true };
  const sameOrder = !plan.insert.length && !plan.remove.length &&
    plan.keep.every((item, index) => item._id === items[index]._id);
  const before = [];
  const after = [];
  function add(id, title, lifecycle, previous, next) {
    before.push({ id, title, lifecycle, value: previous });
    after.push({ id, title, lifecycle, value: next });
  }
  for (const { _id, sort, isFinished } of plan.keep) {
    const item = byId.get(_id);
    const previous = { sort: item.sort, isFinished: Boolean(item.isFinished) };
    const nextSort = sameOrder ? item.sort : sort;
    if (previous.sort !== nextSort || previous.isFinished !== isFinished) {
      add(_id, item.title, false, previous, { sort: nextSort, isFinished });
    }
  }
  for (const item of plan.insert) {
    const id = Random.id();
    add(id, item.title, true, null, { ...item, _id: id, checklistId, cardId: scope.cardId,
      boardId: scope.boardId, createdAt: new Date() });
  }
  for (const id of plan.remove) {
    const item = byId.get(id);
    add(id, item.title, true, checklistTextDocument(item), null);
  }
  if (!before.length) return { applied: true };

  return writeChecklistTextEntries(scope, before, after, async written => {
    await requireChecklistTextAccess(userId, checklistId, scope);
    const id = await ChangeHistory.record({
      ...scope, entityType: 'checklist', entityId: checklistId, group: 'checklists',
      changeType: 'edited', userId, previousContent: checklistTextContent(before),
      newContent: checklistTextContent(written),
    });
    if (!id) throw new Meteor.Error('error-undefined');
    return { applied: true };
  });
}

Meteor.methods({
  async 'checklists.editItemsAsText'(checklistId, text, token = '') {
    check(checklistId, String);
    check(text, String);
    check(token, String);
    if (text.length > 256000) throw new Meteor.Error('error-undefined');
    if (!token) return checklistTextEdit(this.userId, checklistId, text, token);
    if (!/^[a-f0-9]{64}$/.test(token)) throw checklistTextConflict();
    return withChecklistTextWrite(checklistId, () => checklistTextEdit(this.userId, checklistId, text, token));
  },
});

DDPRateLimiter.addRule({ type: 'method', name: 'checklists.editItemsAsText',
  userId: userId => Boolean(userId) }, 30, 60000);
