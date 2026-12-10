const OPENPROJECT_LABEL_PREFIX = 'OpenProject label: ';
const OPENPROJECT_OBSERVED_VERSION_PREFIX = 'observed-in:';
const OPENPROJECT_CHOICE_TYPES_BY_RESOURCE = {
  users: 'User', groups: 'User', placeholder_users: 'User', principals: 'User',
  versions: 'Version', custom_field_items: 'CustomField::Hierarchy::Item', custom_options: 'CustomOption',
};

const OPENPROJECT_LABEL_COLLECTIONS = [
  { remote: 'targetVersions', field: 'openProjectTargetVersionLabels', prefix: 'version:' },
  { remote: 'observedInVersions', field: 'observedVersionLabels', prefix: OPENPROJECT_OBSERVED_VERSION_PREFIX },
  { remote: 'projectPhase', single: true, field: 'openProjectPhaseLabels', prefix: 'OpenProject phase: ' },
  { remote: 'priority', single: true, field: 'openProjectPriorityLabels', prefix: 'priority:' },
  { remote: 'labels', field: 'openProjectLabels', prefix: OPENPROJECT_LABEL_PREFIX },
  { remote: 'categories', legacy: 'category', field: 'openProjectCategoryLabels', prefix: 'OpenProject category: ' },
];

// An empty targetVersions array explicitly removes all assignments. A missing
// or malformed field is different from an empty array during List Sync.
function openProjectVersionLinks(workPackage) {
  const links = workPackage?._links;
  if (!links) return undefined;
  if (Object.hasOwn(links, 'targetVersions')) {
    return Array.isArray(links.targetVersions) ? links.targetVersions : undefined;
  }
  if (links.version === null || links.version?.href === null) return [];
  return links.version ? [links.version] : undefined;
}

function openProjectEmbeddedVersions(workPackage) {
  const embedded = workPackage?._embedded;
  const target = embedded?.targetVersions;
  const rows = Array.isArray(target) ? target : target?.elements;
  const versions = Array.isArray(rows) ? rows : [];
  const legacy = embedded?.version;
  return legacy && !versions.some(version => String(version?.id) === String(legacy.id)) ? [...versions, legacy] : versions;
}

function openProjectEmbeddedObservedVersions(workPackage) {
  const versions = workPackage?._embedded?.observedInVersions;
  const rows = Array.isArray(versions) ? versions : versions?.elements;
  return Array.isArray(rows) ? rows : [];
}

function openProjectChoicePath(href) {
  if (typeof href !== 'string') return undefined;
  return /(?:^|\/)api\/v3\/(?:users|groups|placeholder_users|versions|custom_options|custom_field_items)\/[1-9]\d{0,15}\/?$/
    .exec(href)?.[0].replace(/^api/, '/api').replace(/\/$/, '');
}

function isOpenProjectPrincipalPath(path) {
  return typeof path === 'string' && /^\/api\/v3\/(?:users|groups|placeholder_users)\//.test(path);
}

const OPENPROJECT_WEIGHT_PATTERN = /^[+-]?\d{1,40}(?:\.\d{1,40})?(?:e[+-]?\d{1,4})?$/i;

function openProjectChoiceWeight(href, value) {
  return href?.startsWith('/api/v3/custom_field_items/') &&
    typeof value === 'string' && OPENPROJECT_WEIGHT_PATTERN.test(value) ? value : undefined;
}

function openProjectChoiceParent(href, value) {
  const parent = openProjectChoicePath(value);
  return href?.startsWith('/api/v3/custom_field_items/') &&
    parent?.startsWith('/api/v3/custom_field_items/') && parent !== href ? parent : undefined;
}

function openProjectChoiceText(href, value) {
  return href?.startsWith('/api/v3/custom_field_items/') &&
    typeof value === 'string' && value.length > 0 && value.length <= 500 ? value : undefined;
}

const openProjectTitleKey = value => typeof value === 'string' ? value.trim() : '';

function openProjectIdsByTitle(records) {
  const ids = new Map();
  for (const [id, resource] of records) {
    const title = openProjectTitleKey(resource?.name);
    if (title) ids.set(title, ids.has(title) ? null : id);
  }
  return ids;
}

function openProjectPlanningLinkId(href, kind) {
  const match = typeof href === 'string' && /\/api\/v3\/(versions|sprints)\/(\d+)\/?$/.exec(href);
  return match && match[1] === kind + 's' ? match[2] : undefined;
}

function openProjectPlanningAssignmentId(workPackage, link, kind, idsByTitle) {
  if (link?.href !== undefined) return openProjectPlanningLinkId(link.href, kind);
  const title = openProjectTitleKey(link?.title);
  if (!title) return undefined;
  const embedded = kind === 'version' ? openProjectEmbeddedVersions(workPackage) : [workPackage?._embedded?.sprint];
  const matchingIds = new Set(embedded
    .filter(record => openProjectTitleKey(record?.name) === title && /^\d+$/.test(String(record?.id)))
    .map(record => String(record.id)));
  if (matchingIds.size === 1) return matchingIds.values().next().value;
  return matchingIds.size === 0 ? idsByTitle?.get(title) : undefined;
}

function isOpenProjectCategoryCollection(path, projectId) {
  return Boolean(projectId && (path === `/api/v3/projects/${projectId}/categories` ||
    path === `/api/v3/workspaces/${projectId}/categories`));
}

function validOpenProjectVersionSharing(value) {
  return ['none', 'descendants', 'hierarchy', 'tree', 'system'].includes(value);
}

function openProjectVersionMetadata(version) {
  const { status, sharing } = version || {};
  return {
    ...(['open', 'locked', 'closed'].includes(status) ? { openProjectVersionLocked: status === 'locked' } : {}),
    ...(validOpenProjectVersionSharing(sharing) ? { openProjectVersionSharing: sharing } : {}),
  };
}

module.exports = { OPENPROJECT_CHOICE_TYPES_BY_RESOURCE, validOpenProjectVersionSharing, openProjectVersionMetadata, openProjectPlanningAssignmentId, openProjectPlanningLinkId, openProjectIdsByTitle, openProjectTitleKey, OPENPROJECT_LABEL_COLLECTIONS, OPENPROJECT_LABEL_PREFIX, OPENPROJECT_OBSERVED_VERSION_PREFIX, openProjectVersionLinks, openProjectEmbeddedVersions, openProjectEmbeddedObservedVersions, openProjectChoicePath, isOpenProjectPrincipalPath, isOpenProjectCategoryCollection, OPENPROJECT_WEIGHT_PATTERN, openProjectChoiceWeight, openProjectChoiceParent, openProjectChoiceText };
