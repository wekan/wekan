'use strict';

const { syncSourceKey, taigaSyncSourceUrls } = require('./listSyncSourceIdentity');

// These providers store the list target as a suffix of the project key.
const importedColumnTypes = ['mslistsapi', 'taiga', 'planeapi', 'linearapi', 'todoistapi', 'mondayapi', 'asana', 'clickupapi', 'kanbanflow', 'meistertaskapi', 'plannerapi', 'onenote', 'notionapi', 'quireapi', 'businessmapapi', 'basecamp', 'redmineapi', 'fizzyapi', 'deck', 'planka', 'kanboard', 'zenkit', 'focalboardapi', 'vikunjaapi', 'wrikeapi', 'teamworkapi', 'ticktickapi', 'azuredevopsapi', 'youtrackapi'];

// A filter is only a useful hint when a list corresponds to one status,
// and that status does not also appear in another list.
function statusIdsByList(entries) {
  const idsByTitle = new Map();
  const titlesById = new Map();
  for (const [title, status] of entries) {
    const id = typeof status === 'number' && Number.isSafeInteger(status) ? String(status) : status;
    const validId = typeof id === 'string' && /^[1-9]\d{0,15}$/.test(id) ? id : null;
    if (!idsByTitle.has(title)) idsByTitle.set(title, new Set());
    idsByTitle.get(title).add(validId);
    if (validId) {
      if (!titlesById.has(validId)) titlesById.set(validId, new Set());
      titlesById.get(validId).add(title);
    }
  }
  const result = new Map();
  for (const [title, ids] of idsByTitle) {
    const [id] = ids;
    if (ids.size === 1 && id && titlesById.get(id).size === 1) result.set(title, id);
  }
  return result;
}

function importedStatusHint(source, statusId) {
  return source && statusId ? { importSyncStatus: { sourceKey: syncSourceKey(source), statusId } } : {};
}

function importedSyncCard(source, externalId) {
  if (!source || (typeof externalId !== 'string' && !Number.isSafeInteger(externalId)) ||
      !String(externalId).trim()) return {};
  return {
    syncSourceType: source.type,
    syncSourceKey: syncSourceKey(source),
    syncExternalId: String(externalId),
  };
}

function importedSyncCandidates(source, lists) {
  if (!source || !['jira', 'openproject'].includes(source.type)) return [];
  return uniqueCandidates(source, lists, configured =>
    configured.projectKey === source.projectKey ? configured.statusId : undefined);
}

function importedColumnCandidates(source, lists) {
  if (!importedColumnTypes.includes(source?.type)) return [];
  const prefix = source.projectKey + '/';
  return uniqueCandidates(source, lists, configured =>
    configured.projectKey?.startsWith(prefix) ? configured.projectKey.slice(prefix.length) : undefined);
}

function uniqueCandidates(source, lists, configuredTarget) {
  const key = syncSourceKey(source);
  const urls = source.type === 'taiga' ? taigaSyncSourceUrls(source.url) : [source.url];
  const statuses = new Map();
  for (const list of lists) {
    if (list.archived) continue;
    const hint = list.importSyncStatus;
    const configured = list.syncSource;
    const configuredStatus = configured?.type === source.type && urls.includes(configured.url) &&
      configuredTarget(configured);
    for (const id of new Set([hint?.sourceKey === key ? hint.statusId : undefined, configuredStatus])) {
      if (id) statuses.set(id, (statuses.get(id) || 0) + 1);
    }
  }
  return lists.filter(list => !list.archived && !list.syncSource?.type &&
    list.importSyncStatus?.sourceKey === key && statuses.get(list.importSyncStatus.statusId) === 1);
}

module.exports = { importedColumnTypes, statusIdsByList, importedStatusHint, importedSyncCard, importedSyncCandidates, importedColumnCandidates };
