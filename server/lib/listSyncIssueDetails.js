import { createHash } from 'node:crypto';
import { sourceChecklistSync } from '/server/lib/listSyncChecklists';
// List sync, "Comments, labels, state and files" (syncSource.issueDetails):
// applied after a GitHub / GitLab / Gitea / Forgejo sync of a list has
// finished, to the cards that sync manages. What changes and what is never
// touched is decided by models/lib/listSyncIssueDetails.js (pure, tested);
// this reads the cards, labels, comments and files and writes the plan.
//
// It runs AFTER the reconcile and on its own: a failure here is recorded on
// the list and never undoes or blocks the title / description sync, and the
// next run tries again - every step is keyed by the tracker's own ids, so a
// repeated run writes nothing that is already there.
import Boards from '/models/boards';
import CardComments from '/models/cardComments';
const { LABEL_SYNC_SOURCES, COMMENT_SYNC_SOURCES } = require('/models/lib/apiSyncSources');
import Cards from '/models/cards';
import Attachments from '/models/attachments';
import { downloadImportAttachment, fetchImportedAttachment } from '/models/lib/importAttachmentDownload';
import { softDeleteAttachment } from '/server/attachmentSoftDelete';
import { operatorAllowedHost } from '/server/lib/listSyncFetch';

const { planFizzyAttachments } = require('/server/lib/fizzySyncAttachments');
import { PlankaCommentDeletes } from '/server/lib/plankaCommentDeletes';
const { mappedListSourceKeyPattern, syncDetailSourceKey } = require('/models/lib/listSyncSourceIdentity');
const { jiraLabelBaseline, jiraLabelsReflectWriteBack } = require('/models/lib/jiraLabelWriteBack');
const {
  planMirroredAttachments, ISSUE_DETAIL_SOURCES, MAX_DOWNLOADS_PER_RUN, issueLabelNames, selectedIssueLabelNames, boardLabelIdsByName, openProjectLabelAliases, labelColor, planIssueDetails, planIssueLabels, planIssueComments, MIRRORED_COMMENT_IDS,
} = require('/models/lib/listSyncIssueDetails');

// The board's label ids by name, making the labels the issues use and the
// board lacks.
async function ensureLabels(boardId, names, components, assertCurrent, sourceColors, sourceType) {
  let board = await Boards.findOneAsync(boardId);
  const byName = boardLabelIdsByName(board?.labels);
  const aliases = sourceType === 'openproject' ? openProjectLabelAliases(names, byName) : new Map();
  const missing = [...new Set(names.map(name => aliases.get(name) || name))].filter(name => !byName.has(name));
  if (missing.length && board) {
    for (const name of missing) {
      // eslint-disable-next-line no-await-in-loop
      if (assertCurrent) await assertCurrent();
      await board.addLabel(name, sourceColors?.get(name) || labelColor(name), undefined, { jiraComponent: components.get(name) });
    }
    board = await Boards.findOneAsync(boardId);
    for (const l of (board.labels || [])) if (l && l.name && !byName.has(l.name)) byName.set(l.name, l._id);
  }
  for (const [name, canonical] of aliases) if (byName.has(canonical)) byName.set(name, byName.get(canonical));
  return byName;
}

/**
 * Apply comments, labels, state and files for one finished sync run.
 *   list, source, sourceKey   the list and its saved source
 *   tasks                     the parsed issues of this run
 *   actorId                   who the run writes as (the sync actor)
 * Returns { labels, states, comments, files, failedFiles, deferredFiles? }.
 */
export async function syncIssueDetails({ list, source, sourceKey, tasks, actorId, assertCurrent, credential, jiraLabelSnapshots, msTodoLabelSnapshots, plankaLabelSnapshots, jiraProjectComponents: sourceComponents, cardScope, markChanged, dryRun = false }) {
  const counts = { labels: 0, states: 0, comments: 0, files: 0, failedFiles: 0 };
  const fullDetails = source?.issueDetails && ISSUE_DETAIL_SOURCES.includes(source.type);
  const commentsOnly = COMMENT_SYNC_SOURCES.includes(source?.type) && source.fields?.includes('comments');
  const selectedLabels = LABEL_SYNC_SOURCES.includes(source?.type) && source.fields?.includes('labels');
  const taigaAttachments = source?.type === 'taiga' && source.fields?.includes('attachments');
  const fizzyAttachments = source?.type === 'fizzyapi' && source.fields?.includes('attachments');
  const openProjectAttachments = source?.type === 'openproject' && source.fields?.includes('attachments');
  const basecampAttachments = source?.type === 'basecamp' && source.fields?.includes('attachments');
  const jiraAttachments = source?.type === 'jira' && source.fields?.includes('attachments');
  const mirroredAttachmentProvider = openProjectAttachments ? 'openProject'
    : taigaAttachments ? 'taiga' : basecampAttachments ? 'basecamp' : jiraAttachments ? 'jira' : undefined;
  const selectedAttachments = mirroredAttachmentProvider || fizzyAttachments;
  const syncChecklists = source?.fields?.includes('checklists') &&
    sourceChecklistSync[source.type];
  if (!commentsOnly && !fullDetails && !selectedLabels && !selectedAttachments && !syncChecklists) return counts;
  const mirrorsComments = commentsOnly && Object.hasOwn(MIRRORED_COMMENT_IDS, source.type);
  const byExternalId = new Map((tasks || []).map(t => [String(t.externalId), t]));
  const scope = { boardId: list.boardId, listId: list._id, syncSourceKey: sourceKey, ...cardScope };
  const cards = await Cards.find({ ...scope, syncExternalId: { $in: [...byExternalId.keys()] },
  }, { fields: { _id: 1, syncExternalId: 1, syncChecklistSourceKey: 1, labelIds: 1, syncLabelIds: 1, jiraLabelBaseline: 1, msTodoLabelBaseline: 1, plankaLabelBaseline: 1, syncIssueState: 1 } }).fetchAsync();
  const assertCardCurrent = async card => {
    await assertCurrent();
    if ((cardScope || openProjectAttachments || basecampAttachments || taigaAttachments || jiraAttachments) && !await Cards.findOneAsync({ ...scope, _id: card._id,
      syncExternalId: card.syncExternalId }, { fields: { _id: 1 } })) {
      throw new Error('The synced card moved.');
    }
  };
  const components = source.type === 'jira' && selectedLabels ? sourceComponents || new Map() : new Map();
  if (!cards.length && !components.size) return counts;
  if (syncChecklists) {
    for (const card of cards) {
      if (await syncChecklists({ card, scope, task: byExternalId.get(card.syncExternalId), assertCurrent })) {
        markChanged?.(card._id);
      }
    }
  }

  if (selectedLabels) await assertCurrent();
  const namesForCard = card => {
    const task = byExternalId.get(String(card.syncExternalId));
    return selectedLabels ? selectedIssueLabelNames(task, source.type) : issueLabelNames(task);
  };
  const cardLabelNames = fullDetails || selectedLabels ? cards.flatMap(card => namesForCard(card) || []) : [];
  let labelIdByName = new Map();
  if (dryRun) {
    labelIdByName = boardLabelIdsByName((await Boards.findOneAsync(list.boardId, { fields: { labels: 1 } }))?.labels);
    for (const name of cardLabelNames) if (!labelIdByName.has(name)) labelIdByName.set(name, Symbol());
  } else if (fullDetails || selectedLabels) {
    const sourceColors = ['meistertaskapi', 'businessmapapi'].includes(source.type) && selectedLabels ? new Map(
      cards.flatMap(card => (byExternalId.get(String(card.syncExternalId))?.tags || []).flatMap(tag =>
        typeof tag?.color === 'string' && /^#[0-9a-f]{6}$/.test(tag.color) ? [[tag.name, tag.color]] : [])),
    ) : undefined;
    labelIdByName = await ensureLabels(list.boardId, cardScope ? cardLabelNames : [...components.keys(), ...cardLabelNames],
      components, cardScope ? assertCurrent : undefined, sourceColors, source.type);
  }
  if (!cards.length) return counts;
  const labelNameById = new Map([...labelIdByName].map(([name, id]) => [id, name]));
  const cardIds = cards.map(c => c._id);
  const comments = fullDetails || commentsOnly ? await CardComments.find({ boardId: list.boardId, cardId: { $in: cardIds },
    $or: [{ syncCommentId: { $exists: true } }, { jiraSentCommentId: { $exists: true } }, { jiraCommentDeliveryId: { $exists: true } },
      { openProjectSentCommentId: { $exists: true } }, { plankaSentCommentId: { $exists: true } }] },
    { fields: { _id: 1, cardId: 1, syncCommentId: 1, jiraSentCommentId: 1, jiraCommentDeliveryId: 1,
      openProjectSentCommentId: 1, plankaSentCommentId: 1, text: 1, openProjectActivityDetailLengths: 1, openProjectJournal: 1 } }).fetchAsync() : [];
  const pendingField = { todoistapi: 'todoistSendStartedAt', planka: 'plankaCommentSendStartedAt' }[source.type];
  const pendingCards = commentsOnly && pendingField ? new Set((await CardComments.find({
    boardId: list.boardId, cardId: { $in: cardIds }, syncCommentId: { $exists: false },
    [pendingField]: { $exists: true },
  }, { fields: { cardId: 1 } }).fetchAsync()).map(comment => comment.cardId)) : new Set();
  const pendingPlankaDeletes = new Map();
  if (commentsOnly && source.type === 'planka') {
    const sourcePattern = mappedListSourceKeyPattern(sourceKey);
    const pending = await PlankaCommentDeletes.find({
      boardId: list.boardId, cardId: { $in: cardIds }, sourceKey: sourcePattern ? { $regex: sourcePattern } : sourceKey,
    }, { fields: { cardId: 1, externalCardId: 1, remoteId: 1 } }).fetchAsync();
    const externalIds = new Map(cards.map(card => [card._id, card.syncExternalId]));
    for (const row of pending) {
      if (externalIds.get(row.cardId) !== row.externalCardId) continue;
      const ids = pendingPlankaDeletes.get(row.cardId) || new Set();
      ids.add(row.remoteId);
      pendingPlankaDeletes.set(row.cardId, ids);
    }
  }
  const files = !fullDetails && !selectedAttachments ? [] : await Attachments.collection.find({ 'meta.cardId': { $in: cardIds }, 'meta.syncUrl': { $exists: true },
    ...(selectedAttachments ? { 'meta.boardId': list.boardId, deletedAt: null } : {}),
  }, mirroredAttachmentProvider ? {} : { fields: { 'meta.cardId': 1, 'meta.syncUrl': 1 } }).fetchAsync();

  let downloads = 0;
  for (const card of cards) {
    if (pendingCards.has(card._id)) continue;
    const task = byExternalId.get(String(card.syncExternalId));
    if (!task) continue;
    const cardComments = comments.filter(comment => comment.cardId === card._id);
    const pendingDeletes = pendingPlankaDeletes.get(card._id);
    const commentTask = pendingDeletes && Array.isArray(task.comments)
      ? { ...task, comments: task.comments.filter(comment => !pendingDeletes.has(comment?.externalId)) } : task;
    const plan = fullDetails ? planIssueDetails({
      card, task, labelIdByName,
      comments: cardComments,
      fileUrls: new Set(files.filter(f => f.meta && f.meta.cardId === card._id).map(f => f.meta.syncUrl)),
    }) : planIssueComments(commentTask, cardComments, mirrorsComments ? source.type : undefined);
    if (dryRun) {
      if (Object.keys(plan.set || {}).length || plan.insertComments.length ||
          plan.updateComments.length || plan.files?.length) markChanged?.(card._id);
      continue;
    }
    for (const { comment, remoteId } of plan.confirmedDeliveries || []) {
      await assertCardCurrent(card);
      const filter = { _id: comment._id, boardId: list.boardId, cardId: card._id,
        jiraCommentDeliveryId: comment.jiraCommentDeliveryId, jiraSentCommentId: { $exists: false } };
      const privateRow = await CardComments.rawCollection().findOne(filter, { projection: { jiraCommentSentBaseline: 1 } });
      if (!privateRow) continue;
      const baseline = privateRow.jiraCommentSentBaseline;
      const canBindEdit = baseline?.sourceKey === sourceKey && baseline.issueKey === card.syncExternalId &&
        typeof baseline.text === 'string' && !baseline.remoteId;
      await assertCardCurrent(card);
      const { exactFieldSelector } = require('/models/lib/exactFieldSelector');
      await CardComments.updateAsync({ ...filter, ...exactFieldSelector(privateRow, ['jiraCommentSentBaseline']) }, {
        $set: { jiraSentCommentId: remoteId, ...(canBindEdit ? { 'jiraCommentSentBaseline.remoteId': remoteId } : {}) },
        $unset: { jiraCommentDeliveryId: '', jiraCommentSendStartedAt: '' },
      });
    }
    const sourceNames = selectedLabels ? selectedIssueLabelNames(task, source.type,
      ['openproject', 'jira'].includes(source.type) ? (card.syncLabelIds || []).map(id => labelNameById.get(id)).filter(Boolean) : undefined) : undefined;
    const labelSnapshot = jiraLabelSnapshots?.get(card._id);
    const { JIRA_OPTION_MARKERS, jiraOptionIds, jiraPriorityId } = require('/models/lib/jiraLabelWriteBack');
    const pendingJiraEdit = source.type === 'jira' && source.writeBack && source.jiraLabelWriteBackSince instanceof Date &&
      card.jiraLabelBaseline?.since?.getTime() === source.jiraLabelWriteBackSince.getTime() &&
      (!labelSnapshot || !require('node:util').isDeepStrictEqual(labelSnapshot.localIds, card.labelIds || []) ||
        !jiraLabelsReflectWriteBack(task.tags, labelSnapshot.operations) ||
        (labelSnapshot.priorityId !== undefined && labelSnapshot.priorityId !==
          jiraPriorityId(task.jiraPriority)) ||
        Object.entries(labelSnapshot.optionIds || {}).some(([field, ids]) =>
          JSON.stringify(ids) !== JSON.stringify(jiraOptionIds(task.jiraOptionValues?.[field]))));
    const msTodoLabelSince = source.type === 'mstodo' && source.writeBack && source.msTodoLabelWriteBackSince;
    const labelState = task?.microsoftTodoLabelState;
    const msTodoLabelSnapshot = msTodoLabelSnapshots?.get(card._id);
    const same = require('node:util').isDeepStrictEqual;
    const pendingMsTodoEdit = msTodoLabelSince instanceof Date &&
      card.msTodoLabelBaseline?.since?.getTime() === msTodoLabelSince.getTime() &&
      (!msTodoLabelSnapshot || !same(msTodoLabelSnapshot.localIds, card.labelIds || []) ||
        (msTodoLabelSnapshot.patch.importance !== undefined &&
          msTodoLabelSnapshot.patch.importance !== labelState?.importance) ||
        (msTodoLabelSnapshot.patch.categories !== undefined &&
          !same(new Set(msTodoLabelSnapshot.patch.categories), new Set(labelState?.categories))));
    const plankaLabelSince = source.type === 'planka' && source.writeBack && source.plankaLabelWriteBackSince;
    const plankaSnapshot = plankaLabelSnapshots?.get(card._id);
    const attached = task?.plankaLabelState;
    const attachedIds = new Set((attached || []).map(label => label.id));
    const pendingPlankaEdit = plankaLabelSince instanceof Date &&
      card.plankaLabelBaseline?.since?.getTime() === plankaLabelSince.getTime() &&
      (!plankaSnapshot || !same(plankaSnapshot.localIds, card.labelIds || []) ||
        plankaSnapshot.operations.some(operation => attachedIds.has(operation.labelId) !== (operation.action === 'add')));
    if (sourceNames !== undefined && !pendingJiraEdit && !pendingMsTodoEdit && !pendingPlankaEdit) {
      const changes = planIssueLabels(card, sourceNames, labelIdByName, true);
      if (source.type === 'openproject' && source.writeBack && !source.statusId && !source.filterId) {
        const { OPENPROJECT_LABEL_PREFIX, OPENPROJECT_OBSERVED_VERSION_PREFIX, OPENPROJECT_CATEGORY_PREFIX, OPENPROJECT_PRIORITY_PREFIX, OPENPROJECT_PHASE_PREFIX } = require('/models/lib/openProjectVersions');
        const managedCollections = [
          [OPENPROJECT_LABEL_PREFIX, task.openProjectLabels, name => name.toLowerCase()],
          [OPENPROJECT_OBSERVED_VERSION_PREFIX, task.observedVersionLabels, name => name],
          [OPENPROJECT_CATEGORY_PREFIX, task.openProjectCategoryLabels, name => name],
          [OPENPROJECT_PRIORITY_PREFIX, task.openProjectPriorityLabels, name => name],
          [OPENPROJECT_PHASE_PREFIX, task.openProjectPhaseLabels, name => name],
        ];
        const confirmed = managedCollections.flatMap(([, names]) =>
          (names || []).map(name => labelIdByName.get(name)).filter(Boolean));
        const owned = changes.syncLabelIds || card.syncLabelIds || [];
        if (confirmed.some(id => !owned.includes(id))) changes.syncLabelIds = [...new Set([...owned, ...confirmed])];
        if (source.writeBackSince && changes.labelIds) {
          const current = new Set(card.labelIds || []);
          for (const [prefix, upstream, nameKey] of managedCollections) {
            if (prefix === OPENPROJECT_PRIORITY_PREFIX && ![...current].some(id => labelNameById.get(id)?.startsWith(prefix))) continue;
            const priorIds = (card.syncLabelIds || []).filter(id => labelNameById.get(id)?.startsWith(prefix));
            const prior = new Set(priorIds.map(id => nameKey(labelNameById.get(id))));
            if (!upstream || same(prior, new Set(upstream.map(nameKey)))) {
              // Keep the removal pending while upstream still has the old assignments.
              const removed = new Set(priorIds.filter(id => !current.has(id)));
              changes.labelIds = changes.labelIds.filter(id => !removed.has(id));
            }
          }
          if (same(current, new Set(changes.labelIds))) delete changes.labelIds;
        }
      }
      if (source.type === 'jira' && source.writeBack && source.jiraLabelWriteBackSince instanceof Date) {
        const baseline = jiraLabelBaseline(changes.labelIds || card.labelIds || [], task.tags, labelIdByName, source.jiraLabelWriteBackSince);
        const priorityId = jiraPriorityId(task.jiraPriority);
        if (priorityId !== undefined) baseline.priorityId = priorityId;
        const optionIds = Object.fromEntries(Object.keys(JIRA_OPTION_MARKERS).flatMap(field => {
          const ids = jiraOptionIds(task.jiraOptionValues?.[field]);
          return ids ? [[field, ids]] : [];
        }));
        if (Object.keys(optionIds).length) baseline.optionIds = optionIds;
        if (!require('node:util').isDeepStrictEqual(card.jiraLabelBaseline, baseline)) changes.jiraLabelBaseline = baseline;
      }
      if (msTodoLabelSnapshots && msTodoLabelSince instanceof Date && labelState) {
        const nameById = new Map([...labelIdByName].map(([name, id]) => [id, name]));
        const localNames = (changes.labelIds || card.labelIds || []).map(id => nameById.get(id)).filter(Boolean);
        const patch = msTodoLabelSnapshot?.patch;
        if (patch?.categories || patch?.importance) {
          const previouslySynced = card.msTodoLabelBaseline;
          const added = (patch.categories || []).filter(name => !previouslySynced.categories.includes(name));
          if (patch.importance === 'high') added.push('High importance');
          if (patch.importance === 'low') added.push('Low importance');
          const accepted = added.map(name => labelIdByName.get(name)).filter(Boolean);
          if (accepted.length) changes.syncLabelIds = [...new Set([...(changes.syncLabelIds || card.syncLabelIds || []), ...accepted])];
        }
        const baseline = { since: msTodoLabelSince, localNames, ...labelState };
        if (!same(card.msTodoLabelBaseline, baseline)) changes.msTodoLabelBaseline = baseline;
      }
      if (plankaLabelSnapshots && plankaLabelSince instanceof Date && attached) {
        const accepted = (plankaSnapshot?.operations || []).filter(operation => operation.action === 'add')
          .map(operation => operation.localId);
        if (accepted.length) changes.syncLabelIds = [...new Set([...(changes.syncLabelIds || card.syncLabelIds || []), ...accepted])];
        const localIds = changes.labelIds || card.labelIds || [];
        const remote = attached.flatMap(({ id, name }) => {
          const localId = labelIdByName.get(name);
          return localIds.includes(localId) ? [{ id, localId, name }] : [];
        }).sort((a, b) => a.id.localeCompare(b.id));
        const baseline = { since: plankaLabelSince, localIds, remote };
        if (!same(card.plankaLabelBaseline, baseline)) changes.plankaLabelBaseline = baseline;
      }
      if (Object.keys(changes).length) {
        await assertCardCurrent(card);
        const { exactFieldSelector } = require('/models/lib/exactFieldSelector');
        const updated = await Cards.updateAsync({
          ...scope, _id: card._id, syncExternalId: card.syncExternalId,
          ...exactFieldSelector(card, ['labelIds', 'syncLabelIds', 'jiraLabelBaseline', 'msTodoLabelBaseline', 'plankaLabelBaseline']),
        }, { $set: changes });
        if (!updated) throw new Error('Card labels changed during Sync.');
        if (changes.labelIds) counts.labels += 1;
        markChanged?.(card._id);
      }
    }
    if (fullDetails && Object.keys(plan.set).length) {
      // Through the hooked collection: the change history records it, and
      // the board history's Restore can undo it like any other edit.
      // eslint-disable-next-line no-await-in-loop
      await assertCardCurrent(card);
      const { exactFieldSelector } = require('/models/lib/exactFieldSelector');
      const updated = await Cards.updateAsync({ ...scope, _id: card._id, syncExternalId: card.syncExternalId,
        ...exactFieldSelector(card, Object.keys(plan.set)) }, { $set: plan.set });
      if (!updated) throw new Error('Card details changed during Sync.');
      markChanged?.(card._id);
      if (plan.set.labelIds) counts.labels += 1;
      if (plan.set.syncIssueState) counts.states += 1;
    }
    for (const comment of fullDetails || commentsOnly ? plan.insertComments : []) {
      await assertCardCurrent(card);
      const createdAt = comment.date && !Number.isNaN(new Date(comment.date).getTime()) ? new Date(comment.date) : new Date();
      // eslint-disable-next-line no-await-in-loop
      await CardComments.insertAsync({
        boardId: list.boardId, cardId: card._id, text: comment.text, userId: actorId, syncCommentId: comment.syncCommentId,
        createdAt,
        ...(comment.openProjectJournal ? { openProjectJournal: comment.openProjectJournal } : {}),
        ...(comment.openProjectActivityDetailLengths?.length ? {
          openProjectActivityDetailLengths: comment.openProjectActivityDetailLengths,
        } : {}),
      });
      counts.comments += 1;
      markChanged?.(card._id);
    }
    for (const comment of fullDetails || commentsOnly ? plan.updateComments : []) {
      await assertCardCurrent(card);
      // eslint-disable-next-line no-await-in-loop
      if (mirrorsComments) {
        // The run owns only its synced copies, even when a different
        // board member started the run. Keep edits fenced to the snapshot.
        const previous = cardComments.find(row => row._id === comment._id);
        const modified = await CardComments.direct.updateAsync({
          _id: previous._id, boardId: list.boardId, cardId: card._id, syncCommentId: previous.syncCommentId, text: previous.text,
          ...(source.type === 'openproject' ? {
            openProjectActivityDetailLengths: previous.openProjectActivityDetailLengths ?? { $exists: false },
            openProjectJournal: previous.openProjectJournal ? { $eq: previous.openProjectJournal } : { $exists: false },
          } : {}),
        }, { $set: { text: comment.text, ...(comment.openProjectActivityDetailLengths ? {
          openProjectActivityDetailLengths: comment.openProjectActivityDetailLengths,
        } : {}), ...(comment.openProjectJournal ? { openProjectJournal: comment.openProjectJournal } : {}) },
        ...(comment.openProjectJournal === null ? { $unset: { openProjectJournal: '' } } : {}) });
        counts.comments += modified;
        if (modified) markChanged?.(card._id);
        continue;
      }
      await CardComments.updateAsync({ _id: comment._id, cardId: card._id }, { $set: { text: comment.text } });
      counts.comments += 1;
      markChanged?.(card._id);
    }
    for (const comment of plan.removeComments || []) {
      await assertCardCurrent(card);
      const removed = await CardComments.direct.removeAsync({
        _id: comment._id, boardId: list.boardId, cardId: card._id, syncCommentId: comment.syncCommentId, text: comment.text,
      });
      counts.comments += removed;
      if (removed) markChanged?.(card._id);
    }
    const attachmentSourceKey = (basecampAttachments || taigaAttachments) ? syncDetailSourceKey(sourceKey, card.syncChecklistSourceKey) : sourceKey;
    const mirrored = mirroredAttachmentProvider
      ? planMirroredAttachments(task, files.filter(file => file.meta?.cardId === card._id), attachmentSourceKey, mirroredAttachmentProvider)
      : undefined;
    const pendingFiles = fizzyAttachments
      ? planFizzyAttachments(task, files.filter(file => file.meta?.cardId === card._id), sourceKey, source.url, card.syncChecklistSourceKey)
      : mirrored?.transfers || (fullDetails ? plan.files.map(file => ({ file, prior: [] })) : []);
    const retainedFiles = new Set();
    for (const { file, prior, revision, current, syncUrl } of pendingFiles) {
      if (current) {
        retainedFiles.add(current._id);
        continue;
      }
      if (downloads >= MAX_DOWNLOADS_PER_RUN) {
        counts.deferredFiles = (counts.deferredFiles || 0) + 1;
        prior.forEach(old => retainedFiles.add(old._id));
        continue;
      }
      downloads += 1;
      try {
        // FollowBleed: every redirect hop is validated and DNS-pinned.
        // eslint-disable-next-line no-await-in-loop
        // The anonymous download itself is the visibility check. Jira's
        // authenticated metadata cannot establish public access to the file.
        const downloaded = jiraAttachments ? await fetchImportedAttachment(file.url, { maxRedirects: 0, maxResponseBytes: file.size })
          : selectedAttachments
          ? await downloadImportAttachment(source.type, file, { url: source.url, token: credential.token },
            openProjectAttachments ? { allowPrivateHost: operatorAllowedHost, useServiceBase: true } : undefined)
          : await fetchImportedAttachment(file.url);
        if (downloaded.blocked || downloaded.lost || !downloaded.buffer?.length ||
            ((openProjectAttachments || jiraAttachments) && downloaded.buffer.length !== file.size) ||
            (openProjectAttachments && file.checksum && createHash(file.checksum.algorithm).update(downloaded.buffer).digest('hex') !== file.checksum.hash)) {
          throw new Error('Attachment download failed');
        }
        // writeAsync's after-upload hook checks the type and size and moves
        // the file to Admin Panel / Attachments / Default Storage.
        // eslint-disable-next-line no-await-in-loop
        await assertCardCurrent(card);
        const written = await Attachments.writeAsync(downloaded.buffer, {
          fileName: file.name || 'attachment',
          type: downloaded.type || 'application/octet-stream',
          userId: actorId,
          meta: { boardId: list.boardId, cardId: card._id, source: 'import', syncUrl: syncUrl || (mirrored ? file.path : file.url),
            ...(mirrored ? { [mirrored.sourceKeyField]: attachmentSourceKey, [mirrored.revisionField]: revision } : {}) },
        }, true);
        if (selectedAttachments && !await Attachments.collection.findOneAsync({
          _id: written?._id, deletedAt: null,
          ...(mirrored ? { ['meta.' + mirrored.sourceKeyField]: attachmentSourceKey } : { 'meta.syncUrl': syncUrl }),
        })) throw new Error('Attachment upload failed');
        counts.files += 1;
        markChanged?.(card._id);
      } catch (error) {
        prior.forEach(old => retainedFiles.add(old._id));
        counts.failedFiles += 1;
      }
    }
    if (mirrored?.removeStale) {
      for (const file of mirrored.owned) {
        if (retainedFiles.has(file._id)) continue;
        await assertCardCurrent(card);
        if (await softDeleteAttachment({ userId: actorId, attachment: file })) markChanged?.(card._id);
      }
    }
  }
  return counts;
}

export default syncIssueDetails;
