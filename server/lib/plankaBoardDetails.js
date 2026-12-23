import { createHash } from 'node:crypto';
import { plankaBackgroundPath } from '/models/lib/apiImport/planka';
import Attachments from '/models/attachments';
import { liveAttachments } from '/models/lib/attachmentSoftDelete';
import { softDeleteAttachment } from '/server/attachmentSoftDelete';
import Activities from '/models/activities';
import Boards from '/models/boards';
import ChecklistItems from '/models/checklistItems';
import { generateUniversalAttachmentUrl } from '/models/lib/universalUrlGenerator';
const { streamPlankaFile, storePlankaFile } = require('./plankaAttachment');

function activityFields(action, lists, members, items, cardId) {
  const listId = lists[action.list];
  const oldListId = lists[action.oldList];
  const memberId = action.member && members[action.member];
  const item = items.get(action.item);
  switch (action.type) {
    case 'createCard':
      return listId && { activityType: 'createCard', listId };
    case 'moveCard':
      return listId && oldListId && { activityType: 'moveCard', listId, oldListId };
    case 'addMemberToCard':
    case 'removeMemberFromCard':
      return memberId && { activityType: action.type === 'addMemberToCard' ? 'joinMember' : 'unjoinMember', memberId };
    case 'completeTask':
    case 'uncompleteTask':
      return item?.cardId === cardId && { ...item, activityType: action.type === 'completeTask' ? 'checkedItem' : 'uncheckedItem' };
    default:
      return null;
  }
}

// Resolve references only after every local card and checklist has an ID.
export async function finishPlankaBoard(creator, data, board, ids, items, links, auth) {
  const boardId = board._id;
  for (const { cardId, itemId, target } of links) {
    const linkedCardId = ids.get(target);
    if (!linkedCardId) {
      creator.losses.push({ path: '/tasks', reason: 'Linked Planka card outside this import' });
      continue;
    }
    await ChecklistItems.direct.updateAsync({ _id: itemId, boardId, cardId, linkedCardId: null }, { $set: { linkedCardId } });
  }
  let skipped = 0;
  for (const action of data.activities || []) {
    await creator.plankaTransfer?.checkpoint();
    const cardId = ids.get(action.card);
    const fields = activityFields(action, creator.lists, creator.members, items, cardId);
    if (!fields || !cardId) { skipped++; continue; }
    const _id = createHash('sha256').update(JSON.stringify(['planka-action', boardId, action.id])).digest('hex');
    await Activities.direct.upsertAsync({ _id }, { $setOnInsert: {
      ...fields, boardId, cardId, createdAt: new Date(action.date), userId: creator._user(action.actor),
    } });
  }
  if (skipped) creator.losses.push({ path: '/activities', reason: skipped + ' Planka actions without a matching WeKan activity' });

  const path = data.board?.background;
  if (!path || !creator.wantsAttachments || board.backgroundImageId || board.backgroundImageURL) return;
  try {
    if (!auth?.token || plankaBackgroundPath(path) !== path) throw new Error();
    const url = new URL(auth.url);
    if (url.username || url.password || url.search || url.hash || !/^https?:$/.test(url.protocol)) throw new Error();
    const download = await streamPlankaFile(url.href.replace(/\/+$/, '') + path, {
      transfer: auth.transfer, name: path.split('/').pop(),
      headers: { Cookie: 'accessToken=' + encodeURIComponent(auth.token) },
    });
    if (!/^image\/(png|jpeg|webp|gif)$/i.test(download.type)) {
      download.stream.destroy();
      throw new Error();
    }
    const file = await storePlankaFile(download, { fileName: path.split('/').pop(),
      userId: creator._user(), meta: { boardId, source: 'pending-board-background' } });
    if (!file?._id) throw new Error();
    // The upload hook checks the image bytes before publishing the file.
    const attachment = await Attachments.collection.findOneAsync(liveAttachments({ _id: file._id }));
    if (!attachment || attachment.meta.source !== 'board-background') throw new Error();
    const prefix = new URL(Meteor.absoluteUrl()).pathname.replace(/\/$/, '');
    const applied = await Boards.direct.updateAsync({ _id: boardId, backgroundImageId: { $in: [null, ''] },
      backgroundImageURL: { $in: [null, ''] } }, { $set: {
      backgroundImageId: file._id, backgroundImageURL: prefix + generateUniversalAttachmentUrl(file._id),
    } });
    if (!applied) await softDeleteAttachment({ userId: creator._user(), attachment });
  } catch {
    creator.losses.push({ path: '/background', reason: 'Could not import Planka background image' });
  }
}
