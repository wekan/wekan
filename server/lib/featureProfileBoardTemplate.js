import { Meteor } from 'meteor/meteor';
import { Random } from 'meteor/random';
import Boards from '/models/boards';
import CustomFields from '/models/customFields';
import Lists from '/models/lists';
import Settings from '/models/settings';
import Swimlanes from '/models/swimlanes';
import { BOARD_COPIED, wekanBoardFields } from '/models/lib/wekanBoardFields';
import { wekanRecordFields } from '/models/lib/wekanRecordFields';

const { profileForUser } = require('/models/lib/featureProfiles');

// Use the import allowlist, limited to display preferences and structural
// settings. A template can be private and is never published to its recipients.
const SETTINGS = [...BOARD_COPIED, 'allowsPersonalListWidth'].filter(key =>
  /(?:OnCard|OnMinicard|OnSubcard)$|^(?:cardSettings|minicardSettings|allows)/.test(key) ||
  ['cardFieldOrder', 'minicardFieldOrder', 'cardFieldsAlwaysShown', 'showEmptyCardFields', 'cardAging',
    'boardViewSettings', 'boardViewOrder', 'defaultPublicBoardView', 'defaultPrivateBoardView',
    'stickyListHeaders', 'listWidthResizeLocked', 'sharedListHeaders', 'autoWidth',
    'defaultListWidth', 'sameWidthForAllLists', 'sameWidthForAllListsValue',
    'wipLimitGroups', 'commitmentListId'].includes(key));

const pick = (doc, fields) => Object.fromEntries(fields.filter(key => doc[key] != null).map(key => [key, doc[key]]));

export function boardTemplateSelector(_id) {
  return { _id, archived: { $ne: true }, deletedAt: null, $or: [
    { type: { $in: ['board', 'template-board'] } }, { type: { $exists: false } },
  ] };
}

export async function featureProfileBoardTemplate(userId) {
  const [settings, user] = await Promise.all([
    Settings.findOneAsync({}, { fields: { featureProfiles: 1 } }),
    Meteor.users.findOneAsync(userId, { fields: { featureProfileId: 1, teams: 1, orgs: 1 } }),
  ]);
  const id = profileForUser(settings, user)?.boardTemplateId;
  if (!id) return null;
  const board = await Boards.findOneAsync(boardTemplateSelector(id), {
    fields: Object.fromEntries([...SETTINGS, 'labels'].map(key => [key, 1])), transform: null,
  });
  if (!board) return null;
  const active = { boardId: id, archived: { $ne: true }, deletedAt: null };
  const [swimlanes, lists, customFields] = await Promise.all([
    Swimlanes.find(active, { sort: { sort: 1, _id: 1 } }).fetchAsync(),
    Lists.find(active, { sort: { sort: 1, _id: 1 } }).fetchAsync(),
    CustomFields.find({ boardIds: id }).fetchAsync(),
  ]);
  return { board, swimlanes, lists, customFields };
}

export async function applyFeatureProfileBoardTemplate(boardId, template, imported = null) {
  const laneIds = Object.create(null);
  const listIds = Object.create(null);
  let defaultSwimlaneId;
  if (!imported?.swimlanes?.length && !imported?.lists?.length && !imported?.cards?.length) {
    for (const lane of template.swimlanes) {
      const id = await Swimlanes.insertAsync({ boardId, ...pick(lane, ['title', 'sort', 'color', 'height']) });
      laneIds[lane._id] = id;
      defaultSwimlaneId ||= id;
    }
    for (const list of template.lists) {
      listIds[list._id] = await Lists.insertAsync({
        boardId,
        ...pick(list, ['title', 'sort', 'width', 'color', 'collapsed', 'split', 'wipLimit', 'cardsUseListColor']),
        ...(laneIds[list.swimlaneId] ? { swimlaneId: laneIds[list.swimlaneId] } : {}),
      });
    }
  }
  if (!imported?.customFields?.length) {
    for (const field of template.customFields) {
      await CustomFields.insertAsync({
        boardIds: [boardId],
        ...pick(field, ['name', 'type', 'settings', 'showOnCard', 'showLabelOnMiniCard', 'automaticallyOnCard', 'alwaysOnCard', 'sort']),
        ...wekanRecordFields('customFields', field),
      });
    }
  }
  const fields = wekanBoardFields(template.board, SETTINGS, { lists: listIds });
  for (const key of Object.keys(fields)) if (Object.hasOwn(imported || {}, key)) delete fields[key];
  if (!imported?.labels?.length && template.board.labels?.length) {
    fields.labels = template.board.labels.map(label => ({ _id: Random.id(6), ...pick(label, ['name', 'color']) }));
  }
  if (Object.keys(fields).length) await Boards.updateAsync(boardId, { $set: fields });
  return defaultSwimlaneId;
}

export async function applyProfileDefaultsToExternalImport(boardId, template) {
  const [board, list, swimlane, field] = await Promise.all([
    Boards.findOneAsync(boardId, { fields: { labels: 1 }, transform: null }),
    Lists.findOneAsync({ boardId }, { fields: { _id: 1 } }),
    Swimlanes.findOneAsync({ boardId }, { fields: { _id: 1 } }),
    CustomFields.findOneAsync({ boardIds: boardId }, { fields: { _id: 1 } }),
  ]);
  if (!board) return;
  await applyFeatureProfileBoardTemplate(boardId, template, {
    labels: board.labels,
    lists: list ? [list] : [],
    swimlanes: swimlane ? [swimlane] : [],
    customFields: field ? [field] : [],
  });
}

export async function initializeFeatureProfileBoardTemplate(boardId, template) {
  try {
    return await applyFeatureProfileBoardTemplate(boardId, template);
  } catch (error) {
    // These definitions are unique to the new board. Remove them before the
    // board so the normal custom-field authorization still has its owner.
    await CustomFields.removeAsync({ boardIds: [boardId] });
    await Boards.removeAsync(boardId);
    throw error;
  }
}
