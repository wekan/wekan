'use strict';

const { azureOrganizationUrl, azureSyncTarget } = require('./azureDevOpsApiFormat');

const msListsSyncTargetPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}(?:\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\/(?:[0-9a-f]{64}|~))?$/i;

function validMsListsSyncTarget(key) {
  return typeof key === 'string' && msListsSyncTargetPattern.test(key);
}

function validYouTrackSyncTarget(key) {
  return typeof key === 'string' && /^\d{1,15}-\d{1,15}(?:\/\d{1,15}-\d{1,15}\/(?:\d{1,15}-\d{1,15}|~))?$/.test(key);
}

function validOneNoteMappingId(id) {
  return typeof id === 'string' && /^[A-Za-z0-9!_.+@=:-]{1,256}$/.test(id) && id !== '.' && id !== '..';
}

function validMeisterTaskTarget(key) {
  return typeof key === 'string' && /^[1-9]\d{0,15}(?:\/[1-9]\d{0,15})?$/.test(key) &&
    key.split('/').every(id => Number.isSafeInteger(Number(id)));
}

function validNotionSyncTarget(key) {
  if (typeof key !== 'string') return false;
  const [dataSource, status, extra] = key.split('/');
  const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
  if (!uuid.test(dataSource) || extra !== undefined) return false;
  if (status === undefined) return true;
  if (!status || status.length > 384 || status === '.' || status === '..') return false;
  try {
    return encodeURIComponent(decodeURIComponent(status)) === status;
  } catch {
    return false;
  }
}

// A provider's item ID is meaningful only within its server and project.
// Keep this tuple readable and deterministic; it contains no credential.
function normalizeSyncSource(source) {
  let projectKey = source.type === 'tasksorgcaldav' ? 'calendar' : String(source.projectKey || '').trim();
  if (!projectKey) throw new Error('A Sync project is required.');
  if (source.type === 'azuredevopsapi') {
    projectKey = azureSyncTarget(projectKey);
    if (!projectKey) throw new Error('Choose an Azure DevOps project or work item state.');
  }
  if (source.type === 'mslistsapi') {
    if (!validMsListsSyncTarget(projectKey)) {
      throw new Error('Choose a Microsoft List by its ID.');
    }
    projectKey = projectKey.toLowerCase();
  }
  if (source.type === 'plannerapi' && !/^[A-Za-z0-9_-]{1,128}(?:\/(?:[A-Za-z0-9_-]{1,128}|~))?$/.test(projectKey)) {
    throw new Error('Use a Microsoft Planner plan ID or plan/bucket.');
  }
  if (source.type === 'ticktickapi' && !/^[A-Za-z0-9_-]{1,128}(?:\/(?:[A-Za-z0-9_-]{1,128}|~))?$/.test(projectKey)) {
    throw new Error('Use a TickTick project ID or project/column.');
  }
  if (source.type === 'deck' && !/^[1-9]\d{0,15}(?:\/[1-9]\d{0,15})?$/.test(projectKey)) {
    throw new Error('Use a Nextcloud Deck board ID or board/stack IDs.');
  }
  if (source.type === 'meistertaskapi' && !validMeisterTaskTarget(projectKey)) {
    throw new Error('Use a MeisterTask project ID or project/section.');
  }
  if (source.type === 'fizzyapi' && !/^[a-z0-9]{1,64}(?:\/(?:[a-z0-9]{1,64}|~))?$/i.test(projectKey)) {
    throw new Error('Use a Fizzy board ID or board/column.');
  }
  if (source.type === 'businessmapapi' && !/^[1-9]\d{0,14}(?:\/[1-9]\d{0,14})?$/.test(projectKey)) {
    throw new Error('Use a Businessmap board ID or board/column.');
  }
  if (source.type === 'planeapi') {
    const ids = projectKey.split('/');
    const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
    if (ids.length > 2 || !ids.every(id => uuid.test(id))) {
      throw new Error('Use a Plane project ID or project/state.');
    }
  }
  if (source.type === 'taiga' && !/^[1-9]\d{0,15}(?:\/(?:userstories|tasks|issues|epics)\/[1-9]\d{0,15})?$/.test(projectKey)) {
    throw new Error('Use a Taiga project ID or project/resource/status.');
  }
  if (source.type === 'redmineapi' && !/^[1-9]\d{0,14}(?:\/(?:tracker-|priority-)?[1-9]\d{0,14})?$/.test(projectKey)) {
    throw new Error('Use a Redmine project ID, project/status, project/tracker-ID or project/priority-ID.');
  }
  if (source.type === 'asana' && !/^\d{1,32}(?:\/(?:\d{1,32}|~))?$/.test(projectKey)) {
    throw new Error('Use an Asana project ID or project/section.');
  }
  if (source.type === 'clickupapi' && !/^\d{1,32}(?:\/[A-Za-z0-9_-]{1,128})?$/.test(projectKey)) {
    throw new Error('Use a ClickUp list ID or list/status.');
  }
  if (source.type === 'mondayapi' && !/^[1-9]\d{0,19}(?:\/[A-Za-z0-9_-]{1,128})?$/.test(projectKey)) {
    throw new Error('Use a monday.com board ID or board/group.');
  }
  if (source.type === 'linearapi') {
    const ids = projectKey.split('/');
    const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
    if (ids.length > 2 || !ids.every(id => uuid.test(id))) {
      throw new Error('Use a Linear team ID or team/state.');
    }
  }
  if (source.type === 'quireapi') {
    const [, status] = projectKey.split('/');
    if (!/^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}(?:\/(?:0|[1-9]\d{0,15}))?$/.test(projectKey) ||
        (status !== undefined && !Number.isSafeInteger(Number(status)))) {
      throw new Error('Use a Quire project ID or project/status.');
    }
  }
  if (source.type === 'wrikeapi') {
    const [folder, status, extra] = projectKey.split('/');
    if (!/^[a-z0-9_:=.-]{1,256}$/i.test(folder) || ['.', '..'].includes(folder) ||
        extra !== undefined || (status !== undefined && !/^[A-Z0-9]{16}$/.test(status))) {
      throw new Error('Use a Wrike folder ID or folder/status.');
    }
  }
  if (source.type === 'notionapi' && !validNotionSyncTarget(projectKey)) {
    throw new Error('Use a Notion data source ID or data-source/status.');
  }
  if (source.type === 'teamworkapi' && !/^[1-9]\d{0,15}(?:\/[1-9]\d{0,15})?$/.test(projectKey)) {
    throw new Error('Use a Teamwork project ID or project/task-list.');
  }
  if (source.type === 'onenote' && projectKey.includes('/')) {
    const ids = projectKey.split('/');
    if (ids.length !== 2 || !ids.every(validOneNoteMappingId)) {
      throw new Error('Use a OneNote notebook ID or notebook/section.');
    }
  }
  if (source.type === 'todoistapi' && !/^[A-Za-z0-9]+(?:\/(?:[A-Za-z0-9]+|~))?$/.test(projectKey)) {
    throw new Error('Use a Todoist project ID or project/section.');
  }
  if (source.type === 'vikunjaapi' && !/^[1-9]\d{0,14}(?:\/[1-9]\d{0,14}\/(?:[1-9]\d{0,14}|rule-[a-f0-9]{64}))?$/.test(projectKey)) {
    throw new Error('Use a Vikunja project ID or project/view/bucket.');
  }
  let url = source.url || '';
  if (source.type === 'azuredevopsapi') url = azureOrganizationUrl(url);
  if (source.type === 'github') url = 'https://api.github.com';
  if (source.type === 'gitlab' && !url) url = 'https://gitlab.com';
  // A hosted service of models/lib/apiSyncSources.js: its own address only.
  const fixed = require('./apiSyncSources').apiSyncFixedUrl(source.type);
  if (fixed) url = fixed;
  if (source.type === 'zenkit' && !/^[A-Za-z0-9_-]{1,64}(?:\/[A-Za-z0-9_-]{1,64}\/(?:[1-9]\d{0,15}|~))?$/.test(projectKey)) {
    throw new Error('Choose a Zenkit collection or stage.');
  }
  if (source.type === 'basecamp') {
    require('./apiSyncSources').basecampSyncAccount(url);
    if (!/^[1-9]\d{0,19}(?:\/(?:todos\/)?[1-9]\d{0,19})?$/.test(projectKey)) {
      throw new Error('Choose a Basecamp project ID, project/column, or project/todos/list.');
    }
  }
  if (source.type === 'confluence') {
    const { confluenceOrigin, validId } = require('./confluenceCloud');
    if (!validId(projectKey.replace(/^database-/, ''))) throw new Error('Choose a Confluence space or database by ID.');
    url = confluenceOrigin(url);
  }
  let parsed;
  try { parsed = new URL(url); } catch (error) { throw new Error('A valid Sync server URL is required.'); }
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new Error('Use a Sync server URL without credentials, query parameters or fragments.');
  }
  if (source.type === 'mslistsapi' && (parsed.protocol !== 'https:' ||
      !parsed.hostname.endsWith('.sharepoint.com') || parsed.port)) {
    throw new Error('Use the HTTPS address of a SharePoint site.');
  }
  const { statusId: requestedStatus, filterId: requestedFilter, ...rest } = source;
  const statusId = ['jira', 'openproject'].includes(source.type) ? String(requestedStatus || '').trim() : '';
  if (statusId && !/^[1-9]\d{0,15}$/.test(statusId)) throw new Error('Invalid Sync status ID.');
  let filterId = ['jira', 'openproject', 'github', 'gitlab', 'gitea', 'forgejo'].includes(source.type) ? String(requestedFilter || '').trim() : '';
  if (source.type === 'github' && (filterId || projectKey.split('/').length > 2)) {
    const target = /^([a-z0-9][a-z0-9-]{0,38}\/[a-z0-9_.-]{1,100})(?:\/(none|[1-9]\d{0,15}))?$/i.exec(projectKey);
    if (!target || /\/\.{1,2}$/.test(target[1]) ||
        (target[2] && filterId && filterId !== target[2])) {
      throw new Error('Use a GitHub owner/repo, owner/repo/milestone number or owner/repo/none.');
    }
    projectKey = target[1];
    filterId = target[2]?.toLowerCase() || filterId;
  }
  if (source.type === 'gitlab' && (filterId || projectKey.includes('@'))) {
    const target = /^((?:[1-9]\d{0,19}|(?:[a-z0-9_][a-z0-9_.-]*\/)+[a-z0-9_][a-z0-9_.-]*))(?:@(none|[1-9]\d{0,15}))?$/i.exec(projectKey);
    if (!target || (target[2] && filterId && filterId !== target[2])) {
      throw new Error('Use a GitLab project ID or path followed by @ and the milestone ID or @none.');
    }
    projectKey = target[1];
    filterId = target[2]?.toLowerCase() || filterId;
  }
  if (['gitea', 'forgejo'].includes(source.type) && (filterId || projectKey.includes('@'))) {
    const target = /^([A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100})(?:@(none|[1-9]\d{0,15}))?$/.exec(projectKey);
    if (!target || target[1].split('/').some(part => part === '.' || part === '..') ||
        (target[2] && filterId && filterId !== target[2])) {
      throw new Error('Use an owner/repo path followed by @ and the milestone ID or @none.');
    }
    projectKey = target[1];
    filterId = target[2]?.toLowerCase() || filterId;
  }
  if (filterId && !(['github', 'gitlab', 'gitea', 'forgejo'].includes(source.type) && filterId === 'none') && !/^[1-9]\d{0,15}$/.test(filterId)) throw new Error('Invalid Sync filter ID.');
  if (source.type === 'openproject' && statusId && filterId) {
    throw new Error('Use the saved OpenProject query or a status ID.');
  }
  if (source.type === 'jira' && (statusId || filterId) && !/^[A-Za-z0-9_]{1,100}$/.test(projectKey)) {
    throw new Error('Invalid Jira project key.');
  }
  let baseUrl = parsed.href.replace(/\/+$/, '');
  if (source.type === 'kanboard') {
    if (!/^[1-9]\d*(?:\/[1-9]\d*)?$/.test(projectKey) ||
        !projectKey.split('/').every(id => Number.isSafeInteger(Number(id)))) {
      throw new Error('Choose a Kanboard project ID or project/column.');
    }
    baseUrl = baseUrl.replace(/\/jsonrpc\.php$/, '');
  }
  if (source.type === 'youtrackapi') {
    if (!validYouTrackSyncTarget(projectKey)) throw new Error('Choose a YouTrack project or workflow state by its database IDs.');
    baseUrl = baseUrl.replace(/\/api$/, '');
  }
  if (source.type === 'focalboardapi') {
    if (!/^[A-Za-z0-9_-]{1,100}(?:\/[A-Za-z0-9_-]{1,100}\/(?:[A-Za-z0-9_-]{1,100}|~))?$/.test(projectKey)) {
      throw new Error('Choose a Focalboard board or column.');
    }
    baseUrl = baseUrl.replace(/\/api\/v2$/, '');
  }
  return { ...rest, url: baseUrl, projectKey,
    ...(statusId ? { statusId } : {}), ...(filterId ? { filterId } : {}) };
}

function syncSourceKey(source) {
  const normalized = normalizeSyncSource(source);
  const projectKey = ['ticktickapi', 'youtrackapi', 'azuredevopsapi'].includes(normalized.type) ? normalized.projectKey.split('/')[0] : normalized.projectKey;
  return JSON.stringify([normalized.type, normalized.url, projectKey]);
}

function configuredSyncSourceKey(source) {
  return source?.type ? syncSourceKey(source) : null;
}

function linkedSyncSource(sourceKey, type) {
  try {
    const [provider, url, projectKey] = JSON.parse(sourceKey);
    if (typeof provider !== 'string' || (type !== undefined && provider !== type) || typeof url !== 'string' || typeof projectKey !== 'string') return undefined;
    const source = normalizeSyncSource({ type: provider, url, projectKey });
    if (syncSourceKey(source) === sourceKey) return source;
  } catch {
    return undefined;
  }
}

const mappedListKeySuffixes = new Map([
  ['planeapi', '[0-9a-f-]{36}'],
  ['linearapi', '[0-9A-Fa-f-]{36}'],
  ['mondayapi', '[A-Za-z0-9_-]{1,128}'],
  ['plannerapi', '(?:[A-Za-z0-9_-]{1,128}|~)'],
  ['fizzyapi', '(?:[A-Za-z0-9]{1,64}|~)'],
  ['clickupapi', '[A-Za-z0-9_-]{1,128}'],
  ['asana', '(?:[0-9]{1,32}|~)'],
  ['quireapi', '(?:0|[1-9][0-9]{0,15})'],
  ['todoistapi', '(?:[A-Za-z0-9]+|~)'],
  ['teamworkapi', '[1-9][0-9]{0,15}'],
  ['meistertaskapi', '[1-9][0-9]{0,15}'],
  ['businessmapapi', '[1-9][0-9]{0,14}'],
  ['basecamp', '[1-9][0-9]{0,19}'],
  ['mslistsapi', '(?:[0-9a-f]{64}|~)'],
  ['zenkit', '(?:[1-9][0-9]{0,15}|~)'],
  ['focalboardapi', '(?:[A-Za-z0-9_-]{1,100}|~)'],
  ['redmineapi', '[1-9][0-9]{0,14}'],
  ['taiga', '[1-9][0-9]{0,15}'],
  ['kanboard', '[1-9][0-9]{0,15}'],
  ['deck', '[1-9][0-9]{0,15}'],
  ['planka', '[A-Za-z0-9_-]{1,64}'],
  ['kanbanflow', '[A-Za-z0-9_-]{1,64}'],
  ['vikunjaapi', '[1-9][0-9]{0,14}'],
  ['wrikeapi', '[A-Z0-9]{16}'],
  ['onenote', '[A-Za-z0-9!_.+@=:-]{1,256}'],
  ['notionapi', "(?:[A-Za-z0-9_.~!*'()-]|%[A-F0-9]{2}){1,384}"],
]);

function mappedListSourceKeyPattern(sourceKey) {
  const source = linkedSyncSource(sourceKey);
  if (!source || source.projectKey.split('/').length !== (['mslistsapi', 'zenkit', 'focalboardapi', 'taiga', 'vikunjaapi'].includes(source.type) ? 3 : 2)) return;
  if (source.type === 'vikunjaapi' && source.projectKey.includes('/rule-')) return;
  const axis = source.type === 'redmineapi' && source.projectKey.match(/\/(tracker-|priority-)/);
  const suffix = axis ? axis[1] + '[1-9][0-9]{0,14}' : mappedListKeySuffixes.get(source.type);
  if (!suffix) return;
  const keys = source.type === 'taiga' ? taigaSyncSourceUrls(source.url).map(url => syncSourceKey({ ...source, url })) : [sourceKey];
  const alternatives = keys.map(key => {
    const prefix = key.slice(0, key.lastIndexOf('/'));
    return RegExp.escape(prefix) + '/' + suffix;
  });
  return '^(?:' + alternatives.join('|') + ')"\\]$';
}

function syncDetailSourceKey(sourceKey, originalKey) {
  const pattern = originalKey && mappedListSourceKeyPattern(sourceKey);
  return pattern && new RegExp(pattern).test(originalKey) ? originalKey : sourceKey;
}

function zenkitCollectionStageKeyPattern(sourceKey) {
  const source = linkedSyncSource(sourceKey, 'zenkit');
  if (!source?.projectKey.includes('/')) return undefined;
  const collection = source.projectKey.split('/')[0];
  const prefix = syncSourceKey({ ...source, projectKey: collection }).slice(0, -2);
  return '^' + prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/[A-Za-z0-9_-]{1,64}/(?:[1-9]\\d{0,15}|~)"\\]$';
}

function taigaSyncSourceUrls(url) {
  const base = url.replace(/\/api\/v1$/, '');
  return [base, base + '/api/v1'];
}

function taigaProjectStatusKeyPattern(sourceKey) {
  const source = linkedSyncSource(sourceKey, 'taiga');
  if (source?.projectKey.split('/').length !== 3) return;
  const projectKey = source.projectKey.split('/')[0];
  const prefixes = taigaSyncSourceUrls(source.url).map(url =>
    RegExp.escape(syncSourceKey({ ...source, url, projectKey }).slice(0, -2)));
  return '^(?:' + prefixes.join('|') + ')/(?:userstories|tasks|issues|epics)/[1-9][0-9]{0,15}"\\]$';
}

function plannedApiImportSource(type, url, projectKey) {
  if (type === 'confluence') {
    try { return normalizeSyncSource({ type, url, projectKey }); }
    catch (_) { return undefined; }
  }
  if (['linearapi', 'todoistapi', 'mondayapi', 'asana', 'clickupapi', 'meistertaskapi', 'plannerapi', 'notionapi', 'quireapi'].includes(type)) {
    if (typeof projectKey !== 'string' || projectKey.includes('/')) return undefined;
    try { return normalizeSyncSource({ type, projectKey }); }
    catch (_) { return undefined; }
  }
  if (type === 'onenote') {
    return validOneNoteMappingId(projectKey) ? normalizeSyncSource({ type, projectKey }) : undefined;
  }
  if (type === 'vikunjaapi') {
    if (typeof projectKey !== 'string' || !/^[1-9]\d{0,14}$/.test(projectKey)) return undefined;
    try { return normalizeSyncSource({ type, url, projectKey }); }
    catch (_) { return undefined; }
  }
  if (type === 'focalboardapi') {
    if (typeof projectKey !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(projectKey)) return undefined;
    try { return normalizeSyncSource({ type, url, projectKey }); }
    catch (_) { return undefined; }
  }
  if (type === 'zenkit') {
    if (typeof projectKey !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(projectKey)) return undefined;
    return normalizeSyncSource({ type, projectKey });
  }
  if (type === 'kanboard') {
    if (typeof projectKey !== 'string' || projectKey.includes('/') || projectKey !== projectKey.trim()) return undefined;
    try { return normalizeSyncSource({ type, url, projectKey }); }
    catch (_) { return undefined; }
  }
  if (type === 'planka') {
    if (typeof projectKey !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(projectKey)) return undefined;
    try { return normalizeSyncSource({ type, url, projectKey }); }
    catch (_) { return undefined; }
  }
  if (type === 'deck') {
    if (typeof projectKey !== 'string' || !/^[1-9]\d{0,15}$/.test(projectKey)) return undefined;
    try { return normalizeSyncSource({ type, url, projectKey }); }
    catch (_) { return undefined; }
  }
  if (type === 'fizzyapi') {
    if (typeof projectKey !== 'string' || !/^[a-z0-9]{1,64}$/i.test(projectKey)) return undefined;
    try {
      const source = normalizeSyncSource({ type, url, projectKey });
      return /^\/[0-9]+\/?$/.test(new URL(url).pathname) ? source : undefined;
    } catch (_) { return undefined; }
  }
  if (type === 'redmineapi') {
    if (typeof projectKey !== 'string' || !/^[1-9]\d{0,14}$/.test(projectKey)) return undefined;
    try { return normalizeSyncSource({ type, url, projectKey }); }
    catch (_) { return undefined; }
  }
  if (type === 'basecamp') {
    if (typeof projectKey !== 'string' || !/^[1-9]\d{0,19}$/.test(projectKey)) return undefined;
    try { return normalizeSyncSource({ type, url, projectKey }); }
    catch (_) { return undefined; }
  }
  if (type === 'businessmapapi') {
    const { businessmapOrigin } = require('./apiImport/businessmapapi');
    const origin = businessmapOrigin(url);
    if (!origin || typeof projectKey !== 'string' || !/^[1-9]\d{0,14}$/.test(projectKey)) return undefined;
    return normalizeSyncSource({ type, url: origin, projectKey });
  }
  if (type === 'wrikeapi') {
    if (typeof projectKey !== 'string' || projectKey.includes('/') || projectKey !== projectKey.trim()) return undefined;
    try { return normalizeSyncSource({ type, url, projectKey }); }
    catch (_) { return undefined; }
  }
  if (type === 'teamworkapi') {
    if (typeof projectKey !== 'string' || !/^[1-9]\d{0,15}$/.test(projectKey)) return undefined;
    try {
      const source = normalizeSyncSource({ type, url, projectKey });
      const site = new URL(url);
      const local = ['localhost', '127.0.0.1', '[::1]'].includes(site.hostname);
      return site.pathname === '/' && (site.protocol === 'https:' || local) ? source : undefined;
    } catch (_) { return undefined; }
  }
  if (type === 'kanbanflow') {
    return typeof projectKey === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(projectKey)
      ? normalizeSyncSource({ type, projectKey }) : undefined;
  }
  if (type === 'ticktickapi') {
    return typeof projectKey === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(projectKey)
      ? normalizeSyncSource({ type, projectKey }) : undefined;
  }
  if (type === 'planeapi') {
    try {
      const source = normalizeSyncSource({ type, url, projectKey });
      const workspace = new URL(source.url).pathname.split('/').at(-1);
      if (!source.projectKey.includes('/') && /^[a-z0-9][a-z0-9-]{0,62}$/.test(workspace)) return source;
    } catch (_) { return undefined; }
    return undefined;
  }
  if (['youtrackapi', 'azuredevopsapi', 'mslistsapi'].includes(type)) {
    try { return normalizeSyncSource({ type, url, projectKey }); }
    catch (_) { return undefined; }
  }
  if (!['jira', 'openproject', 'taiga'].includes(type)) return undefined;
  const validProject = type === 'jira' ? /^[A-Z][A-Z0-9_]{0,99}$/i : /^[1-9]\d{0,15}$/;
  if (typeof projectKey !== 'string' || !validProject.test(projectKey)) return undefined;
  try { return normalizeSyncSource({ type, url, projectKey }); }
  catch (_) { return undefined; }
}

// Only mutually exclusive filters can transfer a card between lists.
// Saved queries and whole repositories may overlap independent mappings.
function projectMappingId(source) {
  if (['jira', 'openproject'].includes(source?.type) && !source.filterId) return source.statusId;
  if (['github', 'gitlab', 'gitea', 'forgejo'].includes(source?.type)) return source.filterId;
  return undefined;
}

module.exports = { validOneNoteMappingId, projectMappingId, msListsSyncTargetPattern, validMsListsSyncTarget, validMeisterTaskTarget, validNotionSyncTarget, normalizeSyncSource, syncSourceKey, configuredSyncSourceKey, linkedSyncSource, plannedApiImportSource, mappedListSourceKeyPattern, syncDetailSourceKey, zenkitCollectionStageKeyPattern, taigaProjectStatusKeyPattern, taigaSyncSourceUrls };
