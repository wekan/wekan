const OPENPROJECT_PRIORITY_PREFIX = 'priority:';
const OPENPROJECT_PHASE_PREFIX = 'OpenProject phase: ';
const OPENPROJECT_CATEGORY_PREFIX = 'OpenProject category: ';
const OPENPROJECT_LABEL_PREFIX = 'OpenProject label: ';
const OPENPROJECT_OBSERVED_VERSION_PREFIX = 'observed-in:';
const OPENPROJECT_CHOICE_TYPES_BY_RESOURCE = {
  users: 'User', groups: 'User', placeholder_users: 'User', principals: 'User',
  versions: 'Version', custom_field_items: 'CustomField::Hierarchy::Item', custom_options: 'CustomOption',
};

const OPENPROJECT_LABEL_COLLECTIONS = [
  { remote: 'targetVersions', field: 'openProjectTargetVersionLabels', prefix: 'version:' },
  { remote: 'observedInVersions', field: 'observedVersionLabels', prefix: OPENPROJECT_OBSERVED_VERSION_PREFIX },
  { remote: 'projectPhase', single: true, field: 'openProjectPhaseLabels', prefix: OPENPROJECT_PHASE_PREFIX },
  { remote: 'priority', single: true, field: 'openProjectPriorityLabels', prefix: OPENPROJECT_PRIORITY_PREFIX },
  { remote: 'labels', field: 'openProjectLabels', prefix: OPENPROJECT_LABEL_PREFIX },
  { remote: 'categories', legacy: 'category', field: 'openProjectCategoryLabels', prefix: OPENPROJECT_CATEGORY_PREFIX },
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

function embeddedVersionRows(collection) {
  if (collection == null) return [];
  const rows = Array.isArray(collection) ? collection : collection._embedded?.elements ?? collection.elements;
  if (!Array.isArray(rows) || collection._links?.nextByOffset?.href ||
      ['total', 'count'].some(key => Object.hasOwn(collection, key) && collection[key] !== rows.length)) return undefined;
  return rows;
}

function openProjectEmbeddedVersions(workPackage) {
  const embedded = workPackage?._embedded;
  const versions = embeddedVersionRows(embedded?.targetVersions) ?? [];
  const legacy = embedded?.version;
  return legacy && !versions.some(version => String(version?.id) === String(legacy.id)) ? [...versions, legacy] : versions;
}

function openProjectEmbeddedObservedVersions(workPackage) {
  return embeddedVersionRows(workPackage?._embedded?.observedInVersions) ?? [];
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

function openProjectHierarchyTrail(choice, choicesByPath, { complete = false } = {}) {
  const trail = [];
  const seen = new Set();
  for (let item = choice; item; item = choicesByPath.get(item.parent)) {
    if (seen.has(item.href) || trail.length === 100) return undefined;
    if (complete && item.parent != null && !choicesByPath.has(item.parent)) return undefined;
    if (typeof item.title !== 'string' || !item.title.trim()) {
      if (complete) return undefined;
      break;
    }
    seen.add(item.href);
    trail.unshift(item.title);
  }
  return trail.length > (complete ? 0 : 1) ? trail : undefined;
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

function matchesOpenProjectPlanningResource(record, id, kind) {
  const type = kind === 'version' ? 'Version' : 'Sprint';
  return String(record?.id) === id && (record._type === undefined || record._type === type) &&
    (record._links?.self === undefined || openProjectPlanningLinkId(record._links.self?.href, kind) === id);
}

function embeddedIdsByTitle(records, title, kind) {
  return new Set(records
    .filter(record => {
      const id = String(record?.id);
      return /^\d+$/.test(id) && openProjectTitleKey(record?.name) === title &&
        matchesOpenProjectPlanningResource(record, id, kind);
    })
    .map(record => String(record.id)));
}

function openProjectPlanningAssignmentId(workPackage, link, kind, idsByTitle) {
  if (link?.href !== undefined) return openProjectPlanningLinkId(link.href, kind);
  const title = openProjectTitleKey(link?.title);
  if (!title) return undefined;
  const embedded = kind === 'version' ? openProjectEmbeddedVersions(workPackage) : [workPackage?._embedded?.sprint];
  if (kind === 'version' && !embeddedVersionRows(workPackage?._embedded?.targetVersions)) return undefined;
  const matchingIds = embeddedIdsByTitle(embedded, title, kind);
  if (matchingIds.size === 1) return matchingIds.values().next().value;
  return matchingIds.size === 0 ? idsByTitle?.get(title) : undefined;
}

function openProjectVersionReferenceLinks(workPackage, { observed = false } = {}) {
  const links = observed ? workPackage?._links?.observedInVersions : openProjectVersionLinks(workPackage);
  if (!Array.isArray(links)) return undefined;
  const embedded = observed ? openProjectEmbeddedObservedVersions(workPackage) : openProjectEmbeddedVersions(workPackage);
  const resolved = [];
  const seen = new Set();
  for (const link of links) {
    let href = link?.href;
    if (href === undefined && openProjectTitleKey(link?.title)) {
      const key = observed ? 'observedInVersions' : 'targetVersions';
      if (!embeddedVersionRows(workPackage?._embedded?.[key])) return undefined;
      const ids = embeddedIdsByTitle(embedded, openProjectTitleKey(link.title), 'version');
      if (ids.size === 1) href = '/api/v3/versions/' + ids.values().next().value;
    }
    if (typeof href !== 'string' || !OPENPROJECT_VERSION_PATH.test(href) || seen.has(href)) return undefined;
    seen.add(href);
    resolved.push({ href, ...(link.title == null ? {} : { title: link.title }) });
  }
  return resolved;
}

function openProjectSprintAssignment(workPackage) {
  const link = workPackage?._links?.sprint;
  if (link === null || link?.href === null) return null;
  const path = /^\/api\/v3\/sprints\/[1-9]\d{0,15}$/;
  if (link?.href !== undefined) return typeof link.href === 'string' && path.test(link.href) ? link.href : undefined;
  // A title alone cannot identify a sprint, even if the local board only
  // knows one sprint with that title. Require the embedded remote record.
  const id = openProjectPlanningAssignmentId(workPackage, link, 'sprint');
  const href = '/api/v3/sprints/' + id;
  return path.test(href) ? href : undefined;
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

const OPENPROJECT_LABEL_PATH = /^\/api\/v3\/labels\/[1-9]\d{0,15}$/;
const labelNameKey = value => typeof value === 'string' ? value.trim().toLowerCase() : '';
const validOpenProjectLabelName = value => typeof value === 'string' && value === value.trim() &&
  value.length > 0 && value.length <= 256 && !/[\x00-\x1f\x7f]/.test(value);

function sameOpenProjectLabels(actual, expected, saved) {
  if (!Array.isArray(actual) || actual.length !== expected.length) return false;
  const hrefs = actual.filter(link => link?.href !== null).map(link => link?.href);
  if (new Set(hrefs).size !== hrefs.length || hrefs.some(href =>
    typeof href !== 'string' || !OPENPROJECT_LABEL_PATH.test(href))) return false;
  const unmatched = [...actual];
  for (const link of expected) {
    const index = unmatched.findIndex(candidate => candidate && (
      link.href !== null ? candidate.href === link.href
        : (!saved || candidate.href !== null) &&
          labelNameKey(candidate.title) === labelNameKey(link.title)
    ));
    if (index < 0) return false;
    unmatched.splice(index, 1);
  }
  return true;
}

function planOpenProjectLabelWriteBack(card, boardLabels, remote, referenceMapping) {
  const links = remote?._links?.labels;
  if (card.archived || card.deletedAt || !card.syncLastSource || remote?.readonly === true || !Array.isArray(links)) return;
  if (links.some(link => !validOpenProjectLabelName(link?.title) ||
      typeof link.href !== 'string' || !OPENPROJECT_LABEL_PATH.test(link.href)) ||
      new Set(links.map(link => link.href)).size !== links.length) return;
  const assigned = new Map();
  for (const { href, title } of links) {
    const key = labelNameKey(title);
    if (!assigned.has(key)) assigned.set(key, []);
    assigned.get(key).push({ href });
  }
  const saved = referenceMapping && card.syncLastSource.labelReferencesMapping === referenceMapping
    ? card.syncLastSource.labelReferences : undefined;
  if ((saved !== undefined || assigned.size !== links.length) &&
      !matchesSavedOpenProjectLinks(links, saved, labelNameKey)) return;
  const titles = ids => (ids || []).map(id => boardLabels.get(id))
    .filter(name => name?.startsWith(OPENPROJECT_LABEL_PREFIX))
    .map(name => name.slice(OPENPROJECT_LABEL_PREFIX.length).trim());
  const previous = titles(card.syncLabelIds).map(labelNameKey);
  if (previous.length !== assigned.size || new Set(previous).size !== previous.length ||
      previous.some(name => !assigned.has(name))) return;
  const desired = titles(card.labelIds);
  const keys = desired.map(labelNameKey);
  if (desired.some(name => !validOpenProjectLabelName(name)) || new Set(keys).size !== keys.length ||
      (keys.length === assigned.size && keys.every(name => assigned.has(name)))) return;
  return desired.flatMap((title, index) => assigned.get(keys[index]) ?? [{ href: null, title }]);
}

const OPENPROJECT_VERSION_PATH = /^\/api\/v3\/versions\/[1-9]\d{0,15}$/;

const OPENPROJECT_CATEGORY_PATH = /^\/api\/v3\/categories\/[1-9]\d{0,15}$/;

function matchesSavedOpenProjectLinks(links, saved, titleKey = title => title) {
  if (typeof saved !== 'string' || saved.length > 10000) return false;
  try {
    const rows = JSON.parse(saved);
    if (!Array.isArray(rows) || rows.length !== links.length) return false;
    const titlesByPath = new Map(links.map(({ href, title }) => [href, title]));
    return new Set(rows.map(row => row?.href)).size === rows.length &&
      rows.every(row => titlesByPath.has(row?.href) && titleKey(titlesByPath.get(row.href)) === titleKey(row.title));
  } catch {
    return false;
  }
}

function planOpenProjectNamedLinkWriteBack(card, boardLabels, remote, links, prefix, path, savedReferences) {
  if (card.archived || card.deletedAt || !card.syncLastSource || remote?.readonly === true || !Array.isArray(links)) return;
  const assigned = new Set(links.map(link => link?.title));
  if (new Set(links.map(link => link?.href)).size !== links.length ||
      links.some(link => !validOpenProjectLabelName(link?.title) || !path.test(link?.href || ''))) return;
  const sameTitleAssignments = assigned.size !== links.length;
  if (sameTitleAssignments && !matchesSavedOpenProjectLinks(links, savedReferences)) return;
  const linkNames = ids => (ids || []).map(id => boardLabels.get(id))
    .filter(name => name?.startsWith(prefix))
    .map(name => name.slice(prefix.length));
  const baseline = linkNames(card.syncLabelIds);
  if (baseline.length !== assigned.size || new Set(baseline).size !== baseline.length ||
      baseline.some(name => !assigned.has(name))) return;
  const desired = linkNames(card.labelIds);
  if (desired.some(name => !validOpenProjectLabelName(name)) || new Set(desired).size !== desired.length ||
      (desired.length === assigned.size && desired.every(name => assigned.has(name)))) return;
  if (sameTitleAssignments) {
    return desired.flatMap(title => assigned.has(title)
      ? links.filter(link => link.title === title).map(({ href }) => ({ href }))
      : [title]);
  }
  return desired;
}

function planOpenProjectObservedVersionWriteBack(card, boardLabels, remote) {
  const links = openProjectVersionReferenceLinks(remote, { observed: true });
  return planOpenProjectNamedLinkWriteBack(card, boardLabels, remote, links,
    OPENPROJECT_OBSERVED_VERSION_PREFIX, OPENPROJECT_VERSION_PATH, card.syncLastSource?.observedVersionReferences);
}

function planOpenProjectCategoryLabelWriteBack(card, boardLabels, remote) {
  const relations = remote?._links || {};
  const single = !Object.hasOwn(relations, 'categories');
  const current = relations.category;
  const links = single ? current === undefined ? undefined
    : current === null || current?.href === null ? [] : [current] : relations.categories;
  const desired = planOpenProjectNamedLinkWriteBack(card, boardLabels, remote, links,
    OPENPROJECT_CATEGORY_PREFIX, OPENPROJECT_CATEGORY_PATH, card.syncLastSource?.categoryReferences);
  return single && desired?.length > 1 ? undefined : desired;
}

function planOpenProjectSingleLabelWriteBack(card, boardLabels, remote) {
  const values = {};
  for (const [field, prefix, path] of [
    ['priority', OPENPROJECT_PRIORITY_PREFIX, /^\/api\/v3\/priorities\/[1-9]\d{0,15}$/],
    ['projectPhase', OPENPROJECT_PHASE_PREFIX, /^\/api\/v3\/project_phases\/[1-9]\d{0,15}$/],
  ]) {
    const current = remote?._links?.[field];
    if (current === undefined || (field === 'priority' && !current?.href)) continue;
    const links = current === null || current?.href === null ? [] : [current];
    const desired = planOpenProjectNamedLinkWriteBack(card, boardLabels, remote, links, prefix, path);
    if (desired?.length === 1) values[field] = desired[0];
    else if (field === 'projectPhase' && desired?.length === 0) values[field] = null;
  }
  return values;
}

module.exports = { openProjectVersionReferenceLinks, openProjectSprintAssignment, openProjectHierarchyTrail, planOpenProjectSingleLabelWriteBack, OPENPROJECT_PRIORITY_PREFIX, OPENPROJECT_PHASE_PREFIX, planOpenProjectCategoryLabelWriteBack, OPENPROJECT_CATEGORY_PREFIX, OPENPROJECT_CATEGORY_PATH, planOpenProjectObservedVersionWriteBack, OPENPROJECT_VERSION_PATH, planOpenProjectLabelWriteBack, sameOpenProjectLabels, OPENPROJECT_LABEL_PATH, validOpenProjectLabelName, OPENPROJECT_CHOICE_TYPES_BY_RESOURCE, validOpenProjectVersionSharing, openProjectVersionMetadata, openProjectPlanningAssignmentId, openProjectPlanningLinkId, matchesOpenProjectPlanningResource, openProjectIdsByTitle, openProjectTitleKey, OPENPROJECT_LABEL_COLLECTIONS, OPENPROJECT_LABEL_PREFIX, OPENPROJECT_OBSERVED_VERSION_PREFIX, openProjectVersionLinks, openProjectEmbeddedVersions, openProjectEmbeddedObservedVersions, openProjectChoicePath, isOpenProjectPrincipalPath, isOpenProjectCategoryCollection, OPENPROJECT_WEIGHT_PATTERN, openProjectChoiceWeight, openProjectChoiceParent, openProjectChoiceText };
