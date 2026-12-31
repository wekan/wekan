import Activities from '/models/activities';
import CardComments from '/models/cardComments';
import CardCommentReactions from '/models/cardCommentReactions';
import ChecklistItems from '/models/checklistItems';
import Checklists from '/models/checklists';
import RecoveryEvents from '/models/recoveryEvents';
import { writeImportedEntity } from '/models/lib/importPipeline';
import { importLossReport } from '/models/lib/importLossReport';

// The checklists and comments an importer planned for one card (see
// models/lib/importedTaskPlan.js), written the same way for every source.
// .direct inserts bypass the hooks that would derive boardId, and the writer
// keeps each source creation date.
export async function insertImportedChecklists(checklists, { boardId, cardId, now, syncChecklist, onItem, missingOnly = false }) {
  for (const checklist of checklists) {
    const identity = Array.isArray(syncChecklist) ? syncChecklist[checklist.sort] : syncChecklist;
    const existing = missingOnly && identity && await Checklists.findOneAsync({
      boardId, cardId, _id: identity.checklistId,
    });
    const checklistId = existing?._id || await writeImportedEntity(Checklists, {
      ...(identity ? { _id: identity.checklistId, ...identity.fields } : {}),
      boardId, cardId, title: checklist.title, sort: checklist.sort, createdAt: now,
    });
    for (const item of checklist.items) {
      const fields = identity?.itemFields(item);
      const previous = missingOnly && fields?._id && await ChecklistItems.findOneAsync({ boardId, cardId, _id: fields._id });
      const itemId = previous?._id || await ChecklistItems.direct.insertAsync({
        ...fields,
        boardId, cardId, checklistId, title: item.title, sort: item.sort, isFinished: item.isFinished,
        ...(item.dueAt ? { dueAt: item.dueAt } : {}), ...(item.assigneeId ? { assigneeId: item.assigneeId } : {}),
      });
      onItem?.(item, itemId, checklistId, checklist.sort);
    }
  }
}

export async function insertImportedComments(comments, { boardId, cardId, now, importerId, keepSyncIds = false }) {
  const ids = [];
  for await (const comment of comments) {
    const createdAt = comment.createdAt || now;
    const userId = comment.userId || importerId;
    // A reply (models/lib/importedTaskPlan.js threadImportedComments): its
    // immediate parent comes first, so its id is known.
    const parentId = comment.parentIndex !== undefined ? ids[comment.parentIndex] : undefined;
    const commentId = await writeImportedEntity(CardComments, {
      boardId, cardId, createdAt, text: comment.text, userId, ...(parentId ? { parentId } : {}),
      ...(Number.isInteger(comment.importedOrder) ? { importedOrder: comment.importedOrder } : {}),
      ...(keepSyncIds && comment.syncCommentId ? { syncCommentId: comment.syncCommentId } : {}),
      ...(comment.openProjectJournal ? { openProjectJournal: comment.openProjectJournal } : {}),
      ...(comment.openProjectActivityDetailLengths?.length ? { openProjectActivityDetailLengths: comment.openProjectActivityDetailLengths } : {}),
    });
    ids.push(commentId);
    // The activity feed and comment counters read addComment activities.
    await Activities.direct.insertAsync({
      activityType: 'addComment', boardId, cardId, commentId, createdAt, userId,
    });
    // Its reactions, as the comment's reaction row (models/cardCommentReactions.js).
    if (Array.isArray(comment.reactions) && comment.reactions.length) {
      await CardCommentReactions.insertAsync({
        boardId, cardId, cardCommentId: commentId, reactions: comment.reactions,
      });
    }
  }
}

// Record what an import could not bring over as one Recovery row (see
// models/lib/importLossReport.js). Best-effort: RecoveryEvents.record never
// throws, and an import is never failed because its report could not be saved.
export async function recordImportLosses({ source, warnings, unsupported, boardId, boardTitle, userId }) {
  const report = importLossReport({ source, warnings, unsupported });
  if (!report) return null;
  return RecoveryEvents.record(report.type, {
    detail: report.detail,
    severity: report.severity,
    source: `import:${source}`,
    userId,
    boardIds: boardId ? [boardId] : undefined,
    boardTitles: boardTitle ? [String(boardTitle)] : undefined,
  });
}
