const { stableStringify } = require('./cardsLoading');

const OPENPROJECT_TIME_FIELDS = {
  originalEstimate: { remote: 'estimatedTime', name: 'Estimated time (hours)' },
  remainingEstimate: { remote: 'remainingTime', name: 'Remaining time (hours)' },
};

// ISO 8601 duration as hours; OpenProject uses PT..H..M and P..D for days.
function isoDurationHours(value, precision = 100) {
  if (typeof value !== 'string') return undefined;
  const m = /^P(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/.exec(value);
  if (!m || value === 'P' || value.endsWith('T')) return undefined;
  const [, d = 0, h = 0, min = 0, sec = 0] = m;
  const hours = Number(d) * 24 + Number(h) + Number(min) / 60 + Number(sec) / 3600;
  const result = precision === null ? hours : Math.round(hours * precision) / precision;
  return Number.isFinite(result) ? result : undefined;
}

function sameOpenProjectEffort(actual, expected) {
  if (expected === null) return actual === null;
  const actualHours = isoDurationHours(actual, null);
  const expectedHours = isoDurationHours(expected, null);
  return actualHours !== undefined && expectedHours !== undefined &&
    Math.abs(actualHours - expectedHours) <= Number.EPSILON * Math.max(1, expectedHours);
}

function sameOpenProjectDuration(left, right) {
  if (left === right) return true;
  const integral = /^P(?:\d+D)?(?:T(?:\d+H)?(?:\d+M)?(?:\d+S)?)?$/;
  if (typeof left !== 'string' || typeof right !== 'string' || !integral.test(left) || !integral.test(right)) return false;
  const hours = isoDurationHours(left, 3600);
  return Number.isSafeInteger(hours) && hours <= 1e12 && hours % 24 === 0 && hours === isoDurationHours(right, 3600);
}

const OPENPROJECT_PROGRESS_FIELD = { remote: 'percentageDone', name: 'Progress (%)' };

// Read-only work package values include rollups, allocations and the source revision.
const OPENPROJECT_READ_ONLY_WORK_FIELDS = [
  { remote: 'derivedEstimatedTime', name: 'Total estimated time (hours)', duration: true },
  { remote: 'derivedRemainingTime', name: 'Total remaining time (hours)', duration: true },
  { remote: 'derivedPercentageDone', name: 'Total progress (%)', duration: false },
  { remote: 'allocatedTime', name: 'Allocated time (hours)', duration: true },
  { remote: 'lockVersion', name: 'OpenProject source revision', unit: 'integer' },
];

const OPENPROJECT_ACTIVITY_HEADING = '**OpenProject activity**';

function matchesOpenProjectJournalText(text, journal) {
  if (!journal?.details?.length) return false;
  const rendered = [journal.comment, [OPENPROJECT_ACTIVITY_HEADING, ...journal.details].join('\n\n')]
    .filter(Boolean).join('\n\n');
  return text === rendered || (!!journal.author && text === `${journal.author}: ${rendered}`);
}

function openProjectActivityDetailLengths(details) {
  return Array.isArray(details) && details.every(detail => typeof detail === 'string' && detail.length > 0)
    ? details.map(detail => detail.length) : [];
}

const OPENPROJECT_SCHEDULED_DURATION = 'OpenProject scheduled duration';

function validOpenProjectScheduledDuration(value) {
  return typeof value === 'string' && value.length <= 64 &&
    Number.isFinite(isoDurationHours(value, 3600));
}

const { isCalendarDate } = require('./listSyncIssueDueDates');

function validOpenProjectTimestamp(value) {
  return typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/.test(value) &&
    isCalendarDate(value.slice(0, 10)) && Number.isFinite(Date.parse(value));
}

const validLinkTitle = value => typeof value === 'string' && value.length <= 256 && !!value.trim() && !/[\x00-\x1f\x7f]/.test(value);

const { isOpenProjectPrincipalPath, openProjectChoicePath, OPENPROJECT_CATEGORY_PATH, OPENPROJECT_LABEL_PATH, OPENPROJECT_VERSION_PATH, openProjectVersionReferenceLinks } = require('./openProjectVersions');
const validPrincipalLink = value => isOpenProjectPrincipalPath(value) && openProjectChoicePath(value) === value;
const OPENPROJECT_PEOPLE_FIELDS = {
  assignee: { name: 'OpenProject assignee reference', linked: true, valid: validPrincipalLink },
  responsible: { name: 'OpenProject responsible reference', linked: true, valid: validPrincipalLink },
};
const OPENPROJECT_PERSON_FIELD_KEYS = ['author', 'reporter', 'authorReference', 'reporterReference',
  'allocatedPrincipals', ...Object.keys(OPENPROJECT_PEOPLE_FIELDS)];
const OPENPROJECT_CLEARABLE_METADATA_LINKS = ['budget', 'category', 'projectPhase'];
const OPENPROJECT_CLEARABLE_JSON_FIELDS = [...OPENPROJECT_CLEARABLE_METADATA_LINKS, 'parentDisplayId',
  'authorReference', 'reporterReference'];

const OPENPROJECT_ORIGIN_FIELDS = {
  originSource: { name: 'OpenProject origin source', valid: validLinkTitle },
  originId: { name: 'OpenProject origin identifier', valid: validLinkTitle },
  originHost: { name: 'OpenProject origin host', valid: validLinkTitle },
  originUrl: {
    name: 'OpenProject origin URL',
    valid(value) {
      if (typeof value !== 'string' || value.length > 2048 || /[\s\x00-\x1f\x7f\\]/.test(value) ||
          !/^https?:\/\//i.test(value)) return false;
      try {
        const url = new URL(value);
        return !url.username && !url.password;
      } catch {
        return false;
      }
    },
  },
};

const validOpenProjectDisplayId = value => typeof value === 'string' && value.length <= 128 &&
  value.length > 0 && value.trim() === value && !/[\x00-\x1f\x7f]/.test(value);

const OPENPROJECT_WORKSPACE_PATH = /^\/api\/v3\/(?:projects|workspaces|programs|portfolios)\/([1-9]\d{0,15})$/;
function openProjectResourcePath(href, base) {
  if (typeof href !== 'string' || (!href.startsWith('/') && !/^https?:/i.test(href)) ||
      href.startsWith('//') || /[\\\s]/.test(href)) return undefined;
  try {
    const server = new URL(base);
    const link = new URL(href, server.origin);
    if (link.origin !== server.origin || link.username || link.password || link.search || link.hash) return undefined;
    const prefix = server.pathname.endsWith('/') ? server.pathname.slice(0, -1) : server.pathname;
    const path = prefix && link.pathname.startsWith(prefix + '/')
      ? link.pathname.slice(prefix.length) : link.pathname;
    return path.endsWith('/') ? path.slice(0, -1) : path;
  } catch {
    return undefined;
  }
}

function openProjectQueryWorkspaceId(href, base) {
  return OPENPROJECT_WORKSPACE_PATH.exec(openProjectResourcePath(href, base))?.[1];
}

function validateOpenProjectWorkPackageIdentity(row, base) {
  const href = row._links?.self?.href;
  if ((row._type !== undefined && row._type !== 'WorkPackage') ||
      (href !== undefined && openProjectResourcePath(href, base) !== `/api/v3/work_packages/${row.id}`)) {
    throw new Error('Invalid OpenProject work package identity');
  }
}

const OPENPROJECT_PACKAGE_PATH = /^\/api\/v3\/work_packages\/[1-9]\d{0,15}$/;
const OPENPROJECT_VERSION_REFERENCE_FIELDS = {
  targetVersionReferences: { name: 'OpenProject source target versions', link: 'targetVersions' },
  observedVersionReferences: { name: 'OpenProject source observed versions', link: 'observedInVersions' },
};

const OPENPROJECT_LINK_COLLECTION_PATHS = {
  ...Object.fromEntries(Object.keys(OPENPROJECT_VERSION_REFERENCE_FIELDS).map(field => [field, OPENPROJECT_VERSION_PATH])),
  categoryReferences: OPENPROJECT_CATEGORY_PATH,
  labelReferences: OPENPROJECT_LABEL_PATH,
  ancestors: OPENPROJECT_PACKAGE_PATH,
  children: OPENPROJECT_PACKAGE_PATH,
  allocatedPrincipals: /^\/api\/v3\/(?:users|placeholder_users)\/[1-9]\d{0,15}$/,
  customActions: /^\/api\/v3\/(?:custom_actions\/[1-9]\d{0,15}|work_packages\/[1-9]\d{0,15}\/custom_actions\/[1-9]\d{0,15}\/execute)$/,
};
const OPENPROJECT_LINK_COLLECTION_FIELDS = Object.keys(OPENPROJECT_LINK_COLLECTION_PATHS)
  .filter(field => !['categoryReferences', 'labelReferences'].includes(field) && !Object.hasOwn(OPENPROJECT_VERSION_REFERENCE_FIELDS, field));
const OPENPROJECT_UNDISCLOSED_PRINCIPAL = 'urn:openproject-org:api:v3:undisclosed';
// Match the imported custom text field limit so stored JSON stays whole.
const OPENPROJECT_WORK_PACKAGE_LINK_TEXT_LIMIT = 10000;

function normalizeOpenProjectActivityReactions(rows) {
  if (!Array.isArray(rows) || rows.length > 200) return undefined;
  const records = new Map();
  for (const row of rows) {
    const id = typeof row?.id === 'string' && /^([1-9]\d{0,15})-([a-z0-9_+-]{1,60})$/i.exec(row.id);
    if (!id || row.reaction !== id[2] || row._links?.reactable?.href !== '/api/v3/activities/' + id[1] ||
        !validLinkTitle(row.emoji) || row.emoji.length > 40 || !Number.isSafeInteger(row.reactionsCount) ||
        row.reactionsCount < 1 || !validOpenProjectTimestamp(row.firstReactionAt) || records.has(row.id)) return undefined;
    records.set(row.id, {
      _type: 'EmojiReaction', id: row.id, reaction: row.reaction, emoji: row.emoji,
      reactionsCount: row.reactionsCount, firstReactionAt: row.firstReactionAt,
      _links: { reactable: { href: row._links.reactable.href } },
    });
  }
  const normalized = [...records.values()].sort((first, second) => first.id.localeCompare(second.id));
  return JSON.stringify(normalized).length <= OPENPROJECT_WORK_PACKAGE_LINK_TEXT_LIMIT ? normalized : undefined;
}

function readOpenProjectActivityReactions(value) {
  if (typeof value !== 'string' || value.length > OPENPROJECT_WORK_PACKAGE_LINK_TEXT_LIMIT) return undefined;
  try {
    return normalizeOpenProjectActivityReactions(JSON.parse(value));
  } catch {
    return undefined;
  }
}

function openProjectLinks(links, field) {
  if (!Array.isArray(links) || !Object.hasOwn(OPENPROJECT_LINK_COLLECTION_PATHS, field)) return undefined;
  const path = OPENPROJECT_LINK_COLLECTION_PATHS[field];
  const hasWorkPackageDisplayId = field === 'ancestors' || field === 'children';
  const result = [];
  for (const link of links) {
    const href = link?.href;
    if (field === 'allocatedPrincipals' && href === OPENPROJECT_UNDISCLOSED_PRINCIPAL) {
      result.push({ href });
      continue;
    }
    if (typeof href !== 'string' || !path.test(href) ||
        (link.title !== undefined && link.title !== null && !validLinkTitle(link.title))) return undefined;
    result.push({
      href,
      ...(link.title == null ? {} : { title: link.title }),
      ...(hasWorkPackageDisplayId && validOpenProjectDisplayId(link.displayId) ? { displayId: link.displayId } : {}),
    });
  }
  const isUnorderedReference = ['categoryReferences', 'labelReferences'].includes(field) || Object.hasOwn(OPENPROJECT_VERSION_REFERENCE_FIELDS, field);
  if (isUnorderedReference) {
    if (new Set(result.map(link => link.href)).size !== result.length) return undefined;
    result.sort((first, second) => first.href.localeCompare(second.href));
  }
  return result;
}

function readOpenProjectLinkCollection(value, field) {
  if (typeof value !== 'string' || value.length > OPENPROJECT_WORK_PACKAGE_LINK_TEXT_LIMIT) return undefined;
  try {
    return openProjectLinks(JSON.parse(value), field);
  } catch {
    return undefined;
  }
}

const openProjectRevisionTextLimit = 10000;

function normalizeOpenProjectRevisionRecords(rows) {
  if (!Array.isArray(rows)) return undefined;
  const records = [];
  const ids = new Set();
  for (const row of rows) {
    if (!Number.isSafeInteger(row?.id) || row.id < 1 || ids.has(row.id) ||
        !validLinkTitle(row.identifier) || !validOpenProjectTimestamp(row.createdAt)) return undefined;
    const message = row.message?.raw;
    if (message !== undefined && (typeof message !== 'string' || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(message))) return undefined;
    const links = {};
    for (const [key, path] of [
      ['author', /^\/api\/v3\/users\/[1-9]\d{0,15}$/],
      ['project', /^\/api\/v3\/(?:projects|workspaces)\/[1-9]\d{0,15}$/],
      ['showRevision', /^\/(?:[A-Za-z0-9._~-]+\/)*projects\/[A-Za-z0-9_-]+\/repository\/revision\/[A-Za-z0-9_-]+$/],
    ]) {
      const link = row._links?.[key];
      if (typeof link?.href !== 'string' || link.href.length > 512 || !path.test(link.href) ||
          link.href.split('/').some(segment => segment === '.' || segment === '..')) continue;
      links[key] = { href: link.href, ...(validLinkTitle(link.title) ? { title: link.title } : {}) };
    }
    if (row._links?.self?.href === `/api/v3/revisions/${row.id}`) {
      links.self = { href: row._links.self.href };
    }
    ids.add(row.id);
    records.push({
      _type: 'Revision',
      id: row.id,
      identifier: row.identifier,
      createdAt: row.createdAt,
      ...(validLinkTitle(row.formattedIdentifier) ? { formattedIdentifier: row.formattedIdentifier } : {}),
      ...(validLinkTitle(row.authorName) ? { authorName: row.authorName } : {}),
      ...(message === undefined ? {} : { message: { format: 'plain', raw: message } }),
      ...(Object.keys(links).length ? { _links: links } : {}),
    });
  }
  return JSON.stringify(records).length <= openProjectRevisionTextLimit ? records : undefined;
}

function readOpenProjectRevisionRecords(value) {
  if (typeof value !== 'string' || value.length > openProjectRevisionTextLimit) return undefined;
  try {
    return normalizeOpenProjectRevisionRecords(JSON.parse(value));
  } catch {
    return undefined;
  }
}

const openProjectAgendaPaths = {
  meeting: /^\/api\/v3\/meetings\/[1-9]\d{0,15}$/,
  section: /^\/api\/v3\/meeting_sections\/[1-9]\d{0,15}$/,
  workPackage: OPENPROJECT_PACKAGE_PATH,
};

function openProjectAgendaLinks(row, paths, readPath) {
  return Object.fromEntries(Object.entries(paths).flatMap(([key, pattern]) => {
    const link = row._links?.[key];
    const raw = link?.href;
    if (typeof raw !== 'string') return [];
    const href = readPath(raw);
    return pattern.test(href) ? [[key, { href, ...(validLinkTitle(link.title) ? { title: link.title } : {}) }]] : [];
  }));
}

function openProjectAgendaFields(row) {
  const notes = row.notes?.raw;
  const format = row.notes?.format;
  return {
    ...(typeof notes === 'string' && !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(notes)
      ? { notes: { format: format === 'markdown' ? 'markdown' : 'plain', raw: notes } } : {}),
    ...Object.fromEntries(['createdAt', 'updatedAt'].filter(key => validOpenProjectTimestamp(row[key]))
      .map(key => [key, row[key]])),
  };
}

function openProjectMeetingAgendaRecords(rows, workPackageId, readPath = href => href) {
  if (!Array.isArray(rows) || rows.length > 100) return undefined;
  const records = [];
  const ids = new Set();
  for (const row of rows) {
    if (row?._type !== 'MeetingAgendaItem' || !Number.isSafeInteger(row.id) || row.id < 1 ||
        ids.has(row.id) || !['simple', 'work_package'].includes(row.itemType)) return undefined;
    const agendaHref = `/api/v3/meeting_agenda_items/${row.id}`;
    const links = openProjectAgendaLinks(row, openProjectAgendaPaths, readPath);
    if (readPath(row._links?.self?.href) !== agendaHref || !links.meeting) return undefined;
    const outcomes = row._embedded?.outcomes;
    if (outcomes !== undefined && (!Array.isArray(outcomes) || outcomes.length > 100)) return undefined;
    const recordsForItem = [];
    const outcomeIds = new Set();
    for (const outcome of outcomes || []) {
      if (outcome?._type !== 'MeetingOutcome' || !Number.isSafeInteger(outcome.id) || outcome.id < 1 ||
          outcomeIds.has(outcome.id) || !['information', 'work_package'].includes(outcome.kind)) return undefined;
      const outcomeHref = `/api/v3/meeting_outcomes/${outcome.id}`;
      const outcomeLinks = openProjectAgendaLinks(outcome, { workPackage: OPENPROJECT_PACKAGE_PATH }, readPath);
      if (readPath(outcome._links?.self?.href) !== outcomeHref ||
          readPath(outcome._links?.agendaItem?.href) !== agendaHref) return undefined;
      recordsForItem.push({ _type: outcome._type, id: outcome.id, kind: outcome.kind, ...openProjectAgendaFields(outcome),
        _links: { self: { href: outcomeHref }, agendaItem: { href: agendaHref }, ...outcomeLinks } });
      outcomeIds.add(outcome.id);
    }
    const owner = `/api/v3/work_packages/${workPackageId}`;
    if (workPackageId !== undefined && links.workPackage?.href !== owner &&
        !recordsForItem.some(outcome => outcome._links.workPackage?.href === owner)) return undefined;
    records.push({ _type: row._type, id: row.id, itemType: row.itemType,
      ...(validLinkTitle(row.title) ? { title: row.title } : {}),
      ...Object.fromEntries(['position', 'voteScore', 'durationInMinutes', 'lockVersion'].filter(key =>
        Number.isSafeInteger(row[key]) || (key === 'durationInMinutes' && row[key] === null)).map(key => [key, row[key]])),
      ...openProjectAgendaFields(row), _links: { self: { href: agendaHref }, ...links },
      ...(outcomes === undefined ? {} : { _embedded: { outcomes: recordsForItem } }) });
    ids.add(row.id);
  }
  const value = JSON.stringify(records);
  return value.length <= OPENPROJECT_WORK_PACKAGE_LINK_TEXT_LIMIT ? value : undefined;
}

function readOpenProjectMeetingAgendaRecords(value) {
  if (typeof value !== 'string' || value.length > OPENPROJECT_WORK_PACKAGE_LINK_TEXT_LIMIT) return undefined;
  try {
    return openProjectMeetingAgendaRecords(JSON.parse(value));
  } catch {
    return undefined;
  }
}

const OPENPROJECT_MERGE_REQUEST_COUNTS = [
  'commentsCount', 'reviewCommentsCount', 'additionsCount', 'deletionsCount', 'changedFilesCount',
];

const OPENPROJECT_REPOSITORY_FIELDS = {
  repositoryIssueRecords: {
    key: 'repositoryIssues', resource: 'repository_issues', type: 'RepositoryIssue', name: 'OpenProject source repository issues',
    identity: ['displayId', 'title'], text: 'description',
  },
  repositoryMergeRequestRecords: {
    key: 'repositoryMergeRequests', resource: 'repository_merge_requests', type: 'RepositoryMergeRequest',
    name: 'OpenProject source repository merge requests', identity: ['displayId', 'title'], text: 'description',
  },
  repositoryBranchRecords: {
    key: 'repositoryBranches', resource: 'repository_branches', type: 'RepositoryBranch',
    name: 'OpenProject source repository branches', identity: ['name'],
  },
  repositoryCommitRecords: {
    key: 'repositoryCommits', resource: 'repository_commits', type: 'RepositoryCommit',
    name: 'OpenProject source repository commits', identity: ['sha'], text: 'message',
  },
  repositoryPipelineRecords: {
    key: 'repositoryPipelines', resource: 'repository_pipelines', type: 'RepositoryPipeline',
    name: 'OpenProject source repository pipelines', identity: ['status'], nested: true,
  },
};

function repositoryResourceUrl(value) {
  if (typeof value !== 'string' || value.length > 2048 || !/^https?:\/\//i.test(value) ||
      /[\s<>\x00-\x1f\x7f\\]/.test(value)) return undefined;
  try {
    const url = new URL(value);
    return url.hostname && !url.username && !url.password ? value : undefined;
  } catch {
    return undefined;
  }
}

function validRepositoryText(value) {
  return typeof value === 'string' && value.length <= openProjectRevisionTextLimit &&
    !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value);
}

function normalizeRepositoryUser(user) {
  if (!validLinkTitle(user?.name) && !validLinkTitle(user?.username)) return undefined;
  const avatarUrl = repositoryResourceUrl(user.avatarUrl);
  return {
    ...(validLinkTitle(user.name) ? { name: user.name } : {}),
    ...(validLinkTitle(user.username) ? { username: user.username } : {}),
    ...(avatarUrl ? { avatarUrl } : {}),
  };
}

function normalizeGitHubCheckRuns(rows) {
  if (!Array.isArray(rows)) return undefined;
  const checks = [];
  const ids = new Set();
  for (const row of rows) {
    const href = row?._links?.self?.href;
    const linkId = typeof href === 'string' &&
      /^(?:github_check_run\/|\/api\/v3\/github_check_runs\/)([1-9]\d{0,15})$/.exec(href)?.[1];
    const id = row?.id ?? Number(linkId);
    if (row?._type !== 'GithubCheckRun' || !Number.isSafeInteger(id) || id < 1 || ids.has(id) ||
        (linkId && Number(linkId) !== id) || !validLinkTitle(row.name)) return undefined;
    ids.add(id);
    const check = { _type: row._type, id, name: row.name };
    for (const key of ['status', 'conclusion', 'outputTitle']) {
      if (validLinkTitle(row[key])) check[key] = row[key];
    }
    for (const key of ['startedAt', 'completedAt']) {
      if (validOpenProjectTimestamp(row[key])) check[key] = row[key];
    }
    for (const key of ['htmlUrl', 'detailsUrl', 'appOwnerAvatarUrl']) {
      const url = repositoryResourceUrl(row[key]);
      if (url) check[key] = url;
    }
    if (validRepositoryText(row.outputSummary)) check.outputSummary = row.outputSummary;
    checks.push(check);
  }
  return checks;
}

function normalizeOpenProjectRepositoryRecords(rows, { type, resource, identity, text }) {
  if (!Array.isArray(rows)) return undefined;
  const records = [];
  const ids = new Set();
  for (const row of rows) {
    if (row?._type !== type || !Number.isSafeInteger(row.id) || row.id < 1 ||
        ids.has(row.id) || identity.some(key => !validLinkTitle(row[key]))) return undefined;
    ids.add(row.id);
    const record = { _type: type, id: row.id };
    for (const key of [...identity, 'state', 'projectName', 'authorName']) {
      if (validLinkTitle(row[key])) record[key] = row[key];
    }
    for (const key of ['externalUpdatedAt', 'createdAt', 'updatedAt', 'authoredAt', 'startedAt', 'completedAt']) {
      if (validOpenProjectTimestamp(row[key])) record[key] = row[key];
    }
    const webUrl = repositoryResourceUrl(row.webUrl);
    if (webUrl) record.webUrl = webUrl;
    if (type === 'RepositoryMergeRequest') {
      for (const key of OPENPROJECT_MERGE_REQUEST_COUNTS) {
        if (Number.isSafeInteger(row[key]) && row[key] >= 0) record[key] = row[key];
      }
      for (const key of ['draft', 'merged']) {
        if (typeof row[key] === 'boolean') record[key] = row[key];
      }
      if (validOpenProjectTimestamp(row.mergedAt)) record.mergedAt = row.mergedAt;
      const mergedBy = normalizeRepositoryUser(row.mergedBy);
      if (mergedBy) record.mergedBy = mergedBy;
      const repositoryUrl = repositoryResourceUrl(row.repositoryUrl);
      if (repositoryUrl) record.repositoryUrl = repositoryUrl;
      if (row.githubCheckRuns !== undefined && row.githubCheckRuns !== null) {
        const checks = normalizeGitHubCheckRuns(row.githubCheckRuns);
        if (!checks) return undefined;
        record.githubCheckRuns = checks;
      }
    }
    if (type === 'RepositoryPipeline') {
      const detailsUrl = repositoryResourceUrl(row.detailsUrl);
      if (detailsUrl) record.detailsUrl = detailsUrl;
    }
    const raw = text && row[text]?.raw;
    if (typeof raw === 'string') {
      if (!validRepositoryText(raw)) return undefined;
      record[text] = { format: row[text].format === 'plain' ? 'plain' : 'markdown', raw };
    }
    if (Array.isArray(row.labels)) {
      record.labels = row.labels.filter(label => validLinkTitle(label?.title)).map(({ title, color }) =>
        ({ title, ...(typeof color === 'string' && /^#(?:[a-f0-9]{3}|[a-f0-9]{6})$/i.test(color) ? { color } : {}) }));
    }
    const author = normalizeRepositoryUser(row.author);
    if (author) record.author = author;
    const links = {};
    const resourcePath = `/api/v3/${resource}/${row.id}`;
    const copyLink = (key, title) => {
      const href = row._links[key].href;
      links[key] = { href, ...(validLinkTitle(title) ? { title } : {}) };
    };
    if (row._links?.self?.href === resourcePath) copyLink('self', row.title ?? row.name ?? row._links.self.title);
    if (type === 'RepositoryBranch' && OPENPROJECT_PACKAGE_PATH.test(row._links?.workPackage?.href || '')) {
      copyLink('workPackage', row._links.workPackage.title);
    }
    if (type === 'RepositoryMergeRequest') {
      if (row._links?.pipelines?.href === resourcePath + '/repository_pipelines') copyLink('pipelines');
      if (/^\/api\/v3\/repository_pipelines\/[1-9]\d{0,15}$/.test(row._links?.latestPipeline?.href || '')) {
        copyLink('latestPipeline', row._links.latestPipeline.title);
      }
    }
    if (type === 'RepositoryPipeline' &&
        /^\/api\/v3\/repository_merge_requests\/[1-9]\d{0,15}$/.test(row._links?.mergeRequest?.href || '')) {
      copyLink('mergeRequest', row._links.mergeRequest.title);
    }
    if (Object.keys(links).length) record._links = links;
    records.push(record);
  }
  records.sort((first, second) => first.id - second.id);
  return JSON.stringify(records).length <= openProjectRevisionTextLimit ? records : undefined;
}

function readOpenProjectRepositoryRecords(value, field) {
  if (typeof value !== 'string' || value.length > openProjectRevisionTextLimit) return undefined;
  try {
    return normalizeOpenProjectRepositoryRecords(JSON.parse(value), OPENPROJECT_REPOSITORY_FIELDS[field]);
  } catch {
    return undefined;
  }
}

function normalizeOpenProjectFileLinks(rows) {
  if (!Array.isArray(rows)) return undefined;
  const ids = new Set();
  const records = [];
  for (const row of rows) {
    const origin = row?.originData;
    if (!Number.isSafeInteger(row?.id) || row.id < 1 || ids.has(row.id) ||
        (row._type !== undefined && row._type !== 'FileLink') || !validLinkTitle(origin?.name) ||
        !(validLinkTitle(origin.id) || (Number.isSafeInteger(origin.id) && origin.id >= 0))) return undefined;
    ids.add(row.id);
    const storage = row._links?.storage?.href;
    const links = {};
    if (typeof storage === 'string' && /^\/api\/v3\/storages?\/[1-9]\d{0,15}$/.test(storage)) {
      links.storage = { href: storage };
    }
    const container = row._links?.container?.href;
    const validContainer = typeof container === 'string' && /^\/api\/v3\/work_packages?\/[1-9]\d{0,15}$/.test(container);
    const canonicalPath = '/api/v3/file_links/' + row.id;
    const paths = [canonicalPath];
    if (validContainer) {
      links.container = { href: container };
      paths.push(container + '/file_links/' + row.id);
    }
    for (const [key, suffix] of Object.entries({
      self: '', staticOriginOpen: '/open', staticOriginOpenLocation: '/open?location=true',
      staticOriginDownload: '/download',
    })) {
      const href = row._links?.[key]?.href;
      if (paths.some(path => href === path + suffix)) links[key] = { href };
    }
    records.push({
      _type: 'FileLink', id: row.id,
      originData: {
        id: origin.id, name: origin.name,
        ...(validLinkTitle(origin.mimeType) ? { mimeType: origin.mimeType } : {}),
        ...(Number.isSafeInteger(origin.size) && origin.size >= 0 ? { size: origin.size } : {}),
        ...Object.fromEntries(['createdAt', 'lastModifiedAt'].filter(key => validOpenProjectTimestamp(origin[key]))
          .map(key => [key, origin[key]])),
      },
      ...Object.fromEntries(['createdAt', 'updatedAt'].filter(key => validOpenProjectTimestamp(row[key]))
        .map(key => [key, row[key]])),
      ...(Object.keys(links).length ? { _links: links } : {}),
    });
  }
  return JSON.stringify(records).length <= OPENPROJECT_WORK_PACKAGE_LINK_TEXT_LIMIT ? records : undefined;
}

function readOpenProjectFileLinks(value) {
  if (typeof value !== 'string' || value.length > OPENPROJECT_WORK_PACKAGE_LINK_TEXT_LIMIT) return undefined;
  try {
    return normalizeOpenProjectFileLinks(JSON.parse(value));
  } catch {
    return undefined;
  }
}

function normalizeOpenProjectCustomActions(rows) {
  if (!Array.isArray(rows) || rows.length > 100) return undefined;
  const seen = new Set();
  const records = [];
  for (const row of rows) {
    const href = row?._links?.self?.href;
    if (row?._type !== 'CustomAction' || typeof href !== 'string' ||
        !/^\/api\/v3\/custom_actions\/[1-9]\d{0,15}$/.test(href) || seen.has(href)) return undefined;
    const { name, description } = row;
    if ((name != null && !validLinkTitle(name)) || (description != null &&
        (typeof description !== 'string' || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(description)))) return undefined;
    records.push({ _type: 'CustomAction', ...(name != null ? { name } : {}),
      ...(description !== undefined ? { description } : {}), _links: { self: { href } } });
    seen.add(href);
  }
  return JSON.stringify(records).length <= OPENPROJECT_WORK_PACKAGE_LINK_TEXT_LIMIT ? records : undefined;
}

function readOpenProjectCustomActionRecords(value) {
  if (typeof value !== 'string' || value.length > OPENPROJECT_WORK_PACKAGE_LINK_TEXT_LIMIT) return undefined;
  try {
    return normalizeOpenProjectCustomActions(JSON.parse(value));
  } catch {
    return undefined;
  }
}

const OPENPROJECT_RELATION_TYPES = new Set([
  'relates', 'duplicates', 'duplicated', 'blocks', 'blocked', 'precedes', 'follows',
  'includes', 'partof', 'requires', 'required',
]);

function isKnownOpenProjectRelationType(type) {
  return OPENPROJECT_RELATION_TYPES.has(type);
}

function validOpenProjectRelationType(type) {
  return typeof type === 'string' && /^[a-z][a-z0-9_-]{0,63}$/.test(type);
}

function openProjectRelationRows(collection) {
  if (Array.isArray(collection)) return collection;
  const rows = collection?.elements ?? collection?._embedded?.elements;
  return Array.isArray(rows) ? rows : undefined;
}

function openProjectRelationRecords(rows, workPackageId) {
  if (!Array.isArray(rows)) return undefined;
  const records = [];
  const ids = new Set();
  for (const row of rows) {
    const { id, type, reverseType, description, lag } = row || {};
    const from = row?._links?.from?.href;
    const to = row?._links?.to?.href;
    if (!Number.isSafeInteger(id) || id < 1 || ids.has(id) || !validOpenProjectRelationType(type) ||
        typeof from !== 'string' || typeof to !== 'string' ||
        !OPENPROJECT_PACKAGE_PATH.test(from) || !OPENPROJECT_PACKAGE_PATH.test(to) || from === to) return undefined;
    ids.add(id);
    if (workPackageId !== undefined && from !== '/api/v3/work_packages/' + workPackageId) continue;
    records.push({
      id, type,
      ...(validOpenProjectRelationType(reverseType) ? { reverseType } : {}),
      ...(description === null || (typeof description === 'string' && !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(description)) ? { description } : {}),
      ...(lag === null || Number.isSafeInteger(lag) ? { lag } : {}),
      _links: { from: { href: from }, to: { href: to } },
    });
  }
  records.sort((a, b) => a.id - b.id);
  const value = JSON.stringify(records);
  return value.length <= OPENPROJECT_WORK_PACKAGE_LINK_TEXT_LIMIT ? value : undefined;
}

function readOpenProjectRelationRecords(value) {
  if (typeof value !== 'string' || value.length > OPENPROJECT_WORK_PACKAGE_LINK_TEXT_LIMIT) return undefined;
  try {
    return openProjectRelationRecords(JSON.parse(value));
  } catch {
    return undefined;
  }
}

const openProjectStatusProperties = {
  category: value => value === null || ['to_do', 'in_progress', 'closed'].includes(value),
  color: value => value === null || (typeof value === 'string' && /^#[a-f0-9]{6}$/i.test(value)),
  isDefault: value => typeof value === 'boolean',
  isReadonly: value => typeof value === 'boolean',
  excludedFromTotals: value => typeof value === 'boolean',
  defaultDoneRatio: value => value === null || (Number.isInteger(value) && value >= 0 && value <= 100),
  position: value => Number.isSafeInteger(value) && value >= 0,
};

function openProjectStatusMetadata(status) {
  const values = Object.entries(openProjectStatusProperties)
    .filter(([key, valid]) => valid(status?.[key])).map(([key]) => [key, status[key]]);
  return values.length ? JSON.stringify(Object.fromEntries(values)) : undefined;
}

function readOpenProjectStatusMetadata(value) {
  if (typeof value !== 'string' || value.length > 512) return undefined;
  try {
    const status = JSON.parse(value);
    const normalized = openProjectStatusMetadata(status);
    if (normalized && Object.keys(status).length === Object.keys(JSON.parse(normalized)).length) return normalized;
  } catch {
    return undefined;
  }
}

function openProjectCostSummary(rows) {
  if (!Array.isArray(rows) || rows.length > 1000) return undefined;
  const byType = new Map();
  for (const row of rows) {
    const { spentUnits } = row || {};
    const { href, title } = row?._links?.costType || {};
    const validUnits = Number.isFinite(spentUnits) || (typeof spentUnits === 'string' &&
      spentUnits.length <= 64 && /^-?\d+(?:\.\d+)?$/.test(spentUnits));
    if (row?._type !== 'AggregatedCostEntry' || !validUnits || typeof href !== 'string' ||
        !/^\/api\/v3\/cost_types\/[1-9]\d{0,15}$/.test(href) || byType.has(href)) return undefined;
    const costType = row._embedded?.costType;
    const typeId = href.split('/').at(-1);
    const typeDetails = costType?._type === 'CostType' && String(costType.id) === typeId &&
      (costType._links?.self?.href === undefined || costType._links.self.href === href)
      ? { _type: 'CostType', id: costType.id,
        ...(validLinkTitle(costType.name) ? { name: costType.name } : {}),
        ...(validLinkTitle(costType.unit) ? { unit: costType.unit } : {}),
        ...(validLinkTitle(costType.unitPlural) ? { unitPlural: costType.unitPlural } : {}),
        ...(typeof costType.isDefault === 'boolean' ? { isDefault: costType.isDefault } : {}) }
      : undefined;
    byType.set(href, { _type: 'AggregatedCostEntry', spentUnits,
      _links: { costType: { href, ...(validLinkTitle(title) ? { title } : {}) } },
      ...(typeDetails ? { _embedded: { costType: typeDetails } } : {}) });
  }
  const value = JSON.stringify([...byType.keys()].sort().map(href => byType.get(href)));
  return value.length <= OPENPROJECT_WORK_PACKAGE_LINK_TEXT_LIMIT ? value : undefined;
}

function readOpenProjectCostSummary(value) {
  if (typeof value !== 'string' || value.length > OPENPROJECT_WORK_PACKAGE_LINK_TEXT_LIMIT) return undefined;
  try {
    return openProjectCostSummary(JSON.parse(value));
  } catch {
    return undefined;
  }
}

// OpenProject renders amounts using its own currency and locale settings.
const validCostTotal = value => validLinkTitle(value) && /\p{Nd}/u.test(value) && !/[<>]/.test(value);
const OPENPROJECT_COST_TOTAL_FIELDS = {
  overallCosts: { name: 'OpenProject overall costs', valid: validCostTotal },
  laborCosts: { name: 'OpenProject labor costs', valid: validCostTotal },
  materialCosts: { name: 'OpenProject unit costs', valid: validCostTotal },
};

const OPENPROJECT_TEXT_FIELDS = {
  ...OPENPROJECT_COST_TOTAL_FIELDS,
  statusMetadata: { name: 'OpenProject source status metadata', valid: value => Boolean(readOpenProjectStatusMetadata(value)) },
  ...Object.fromEntries(Object.entries(OPENPROJECT_VERSION_REFERENCE_FIELDS).map(([field, { name }]) =>
    [field, { name, valid: value => Boolean(readOpenProjectLinkCollection(value, field)) }])),
  ancestors: { name: 'OpenProject source ancestors', linked: true, valid: value => Boolean(readOpenProjectLinkCollection(value, 'ancestors')) },
  children: { name: 'OpenProject source children', linked: true, valid: value => Boolean(readOpenProjectLinkCollection(value, 'children')) },
  allocatedPrincipals: { name: 'OpenProject allocated people', linked: true,
    valid: value => Boolean(readOpenProjectLinkCollection(value, 'allocatedPrincipals')) },
  customActions: { name: 'OpenProject custom action references', linked: true,
    valid: value => Boolean(readOpenProjectLinkCollection(value, 'customActions')) },
  customActionRecords: { name: 'OpenProject custom action details', valid: value => Boolean(readOpenProjectCustomActionRecords(value)) },
  self: { name: 'OpenProject source work package', linked: true, sourceHrefProperty: 'wekanSourceWorkPackage',
    valid: value => typeof value === 'string' && OPENPROJECT_PACKAGE_PATH.test(value) },
  schema: { name: 'OpenProject source schema', linked: true, sourceHrefProperty: 'wekanSourceSchema',
    valid: value => typeof value === 'string' && value === value.trim() &&
      /^\/api\/v3\/work_packages\/schemas\/[1-9]\d{0,15}-[1-9]\d{0,15}$/.test(value) },
  relationsReference: { name: 'OpenProject source relations path', linked: true, sourceHrefProperty: 'wekanSourceRelations', sourceLink: 'relations', sameWorkPackage: true,
    valid: value => typeof value === 'string' && /^\/api\/v3\/work_packages\/[1-9]\d{0,15}\/relations$/.test(value) },
  activitiesReference: { name: 'OpenProject source activities path', linked: true,
    sourceHrefProperty: 'wekanSourceActivities', sourceLink: 'activities', sameWorkPackage: true,
    valid: value => typeof value === 'string' && /^\/api\/v3\/work_packages\/[1-9]\d{0,15}\/activities$/.test(value) },
  watchersReference: { name: 'OpenProject source watchers path', linked: true, sourceHrefProperty: 'wekanSourceWatchers', sourceLink: 'watchers', sameWorkPackage: true,
    valid: value => typeof value === 'string' && /^\/api\/v3\/work_packages\/[1-9]\d{0,15}\/watchers$/.test(value) },
  timeEntriesReference: { name: 'OpenProject source time entries path', linked: true, sourceHrefProperty: 'wekanSourceTimeEntries', sourceLink: 'timeEntries', sameWorkPackage: true,
    valid: value => typeof value === 'string' && /^\/work_packages\/[1-9]\d{0,15}\/time_entries$/.test(value) },
  attachmentsReference: { name: 'OpenProject source attachments path', linked: true,
    sourceHrefProperty: 'wekanSourceAttachments', sourceLink: 'attachments', sameWorkPackage: true,
    valid: value => typeof value === 'string' && /^\/api\/v3\/work_packages\/[1-9]\d{0,15}\/attachments$/.test(value) },
  availableWatchersReference: { name: 'OpenProject source available watchers path', linked: true,
    sourceHrefProperty: 'wekanSourceAvailableWatchers', sourceLink: 'availableWatchers', sameWorkPackage: true,
    valid: value => typeof value === 'string' && /^\/api\/v3\/work_packages\/[1-9]\d{0,15}\/available_watchers$/.test(value) },
  availableRelationCandidatesReference: { name: 'OpenProject source available relation candidates path', linked: true,
    sourceHrefProperty: 'wekanSourceAvailableRelationCandidates', sourceLink: 'availableRelationCandidates', sameWorkPackage: true,
    valid: value => typeof value === 'string' && /^\/api\/v3\/work_packages\/[1-9]\d{0,15}\/available_relation_candidates$/.test(value) },
  costsByTypeReference: { name: 'OpenProject source summarized costs path', linked: true,
    sourceHrefProperty: 'wekanSourceCostsByType', sourceLink: 'costsByType', sameWorkPackage: true,
    valid: value => typeof value === 'string' && /^\/api\/v3\/work_packages\/[1-9]\d{0,15}\/summarized_costs_by_type$/.test(value) },
  costSummaryRecords: { name: 'OpenProject summarized costs by type', valid: value => Boolean(readOpenProjectCostSummary(value)) },
  meetingAgendaRecords: { name: 'OpenProject meeting agenda items', valid: value => Boolean(readOpenProjectMeetingAgendaRecords(value)) },
  relationRecords: { name: 'OpenProject source relation records', valid: value => Boolean(readOpenProjectRelationRecords(value)) },
  ...Object.fromEntries(Object.entries(OPENPROJECT_REPOSITORY_FIELDS).map(([field, { name }]) =>
    [field, { name, valid: value => Boolean(readOpenProjectRepositoryRecords(value, field)) }])),
  customFieldObjects: { name: 'OpenProject source custom field objects', valid: validOpenProjectCustomFieldObjects },
  fileLinkRecords: { name: 'OpenProject source file link records', valid: value => Boolean(readOpenProjectFileLinks(value)) },
  fileLinks: { name: 'OpenProject source file links path', linked: true, sourceHrefProperty: 'wekanSourceFileLinks', sameWorkPackage: true,
    valid: value => typeof value === 'string' && /^\/api\/v3\/work_packages\/[1-9]\d{0,15}\/file_links$/.test(value) },
  activityReactionRecords: { name: 'OpenProject activity reactions', valid: value => Boolean(readOpenProjectActivityReactions(value)) },
  revisionRecords: { name: 'OpenProject source revisions', valid: value => Boolean(readOpenProjectRevisionRecords(value)) },
  revisions: { name: 'OpenProject source revisions path', linked: true, sourceHrefProperty: 'wekanSourceRevisions', sameWorkPackage: true,
    valid: value => typeof value === 'string' && value === value.trim() &&
      /^\/api\/v3\/work_packages\/[1-9]\d{0,15}\/revisions$/.test(value) },
  markdown: { name: 'OpenProject source Markdown path', linked: true, sourceHrefProperty: 'wekanSourceMarkdown',
    valid: value => typeof value === 'string' && value.length <= 512 &&
      /^\/(?:[A-Za-z0-9_-]+\/)*work_packages\/(?:[A-Za-z][A-Za-z0-9_-]*-)?[1-9]\d{0,15}\.md$/.test(value) &&
      value.trim() === value },
  ...OPENPROJECT_ORIGIN_FIELDS,
  ...OPENPROJECT_PEOPLE_FIELDS,
  duration: { name: OPENPROJECT_SCHEDULED_DURATION, valid: validOpenProjectScheduledDuration },
  createdAt: { name: 'OpenProject source creation time', valid: validOpenProjectTimestamp },
  updatedAt: { name: 'OpenProject last updated', valid: validOpenProjectTimestamp },
  budget: { name: 'OpenProject budget name', linked: true,
    valid: validLinkTitle },
  budgetReference: { name: 'OpenProject source budget path', linked: true,
    sourceHrefProperty: 'wekanSourceBudget', sourceLink: 'budget', nullableSourceLink: true,
    valid: value => typeof value === 'string' && /^\/api\/v3\/budgets\/[1-9]\d{0,15}$/.test(value) },
  projectPhase: { name: 'OpenProject project phase', linked: true, valid: validLinkTitle },
  projectPhaseDefinition: { name: 'OpenProject phase definition name', linked: true, valid: validLinkTitle },
  projectPhaseReference: { name: 'OpenProject source phase path', linked: true,
    sourceHrefProperty: 'wekanSourceProjectPhase', sourceLink: 'projectPhase', nullableSourceLink: true,
    valid: value => typeof value === 'string' && /^\/api\/v3\/project_phases\/[1-9]\d{0,15}$/.test(value) },
  projectPhaseDefinitionReference: { name: 'OpenProject source phase definition path', linked: true,
    sourceHrefProperty: 'wekanSourceProjectPhaseDefinition', sourceLink: 'projectPhaseDefinition', nullableSourceLink: true,
    valid: value => typeof value === 'string' && /^\/api\/v3\/project_phase_definitions\/[1-9]\d{0,15}$/.test(value) },
  project: { name: 'OpenProject workspace name', linked: true, valid: validLinkTitle },
  projectReference: { name: 'OpenProject source workspace path', linked: true,
    sourceLink: 'project', sourceHrefProperty: 'wekanSourceWorkspace',
    valid: value => typeof value === 'string' && OPENPROJECT_WORKSPACE_PATH.test(value) },
  author: { name: 'OpenProject author name', linked: true, valid: validLinkTitle },
  reporter: { name: 'OpenProject reporter name', linked: true, valid: validLinkTitle },
  authorReference: { name: 'OpenProject source author path', linked: true, sourceLink: 'author',
    sourceHrefProperty: 'wekanSourceAuthor', nullableSourceLink: true,
    valid: value => typeof value === 'string' && /^\/api\/v3\/users\/[1-9]\d{0,15}$/.test(value) },
  reporterReference: { name: 'OpenProject source reporter path', linked: true, sourceLink: 'reporter',
    sourceHrefProperty: 'wekanSourceReporter', nullableSourceLink: true,
    valid: value => typeof value === 'string' && /^\/api\/v3\/users\/[1-9]\d{0,15}$/.test(value) },
  type: { name: 'OpenProject work package type', linked: true, valid: validLinkTitle },
  status: { name: 'OpenProject work package status', linked: true, valid: validLinkTitle },
  priority: { name: 'OpenProject work package priority', linked: true, valid: validLinkTitle },
  typeReference: { name: 'OpenProject source type path', linked: true,
    sourceHrefProperty: 'wekanSourceType', sourceLink: 'type',
    valid: value => typeof value === 'string' && /^\/api\/v3\/types\/[1-9]\d{0,15}$/.test(value) },
  statusReference: { name: 'OpenProject source status path', linked: true,
    sourceHrefProperty: 'wekanSourceStatus', sourceLink: 'status',
    valid: value => typeof value === 'string' && /^\/api\/v3\/statuses\/[1-9]\d{0,15}$/.test(value) },
  priorityReference: { name: 'OpenProject source priority path', linked: true,
    sourceHrefProperty: 'wekanSourcePriority', sourceLink: 'priority',
    valid: value => typeof value === 'string' && /^\/api\/v3\/priorities\/[1-9]\d{0,15}$/.test(value) },
  category: { name: 'OpenProject work package category', linked: true, valid: validLinkTitle },
  categoryReferences: { name: 'OpenProject source categories',
    valid: value => Boolean(readOpenProjectLinkCollection(value, 'categoryReferences')) },
  labelReferences: { name: 'OpenProject source labels',
    valid: value => Boolean(readOpenProjectLinkCollection(value, 'labelReferences')) },
  displayId: { name: 'OpenProject work package identifier', valid: validOpenProjectDisplayId },
  parentDisplayId: { name: 'OpenProject source parent identifier', valid: validOpenProjectDisplayId },
  parentReference: { name: 'OpenProject source parent path', linked: true,
    sourceLink: 'parent', sourceHrefProperty: 'wekanSourceParent', preferSourceHref: true,
    valid: value => typeof value === 'string' && OPENPROJECT_PACKAGE_PATH.test(value) },
};

function openProjectHasClearedLink(card, field, fieldId) {
  return Boolean(fieldId && card.syncSourceType === 'openproject' &&
    Object.hasOwn(card.syncLastSource || {}, field) &&
    card.syncLastSource[field + 'Mapping'] === JSON.stringify([fieldId, field, 'text']) &&
    !(card.customFields || []).some(field => field._id === fieldId));
}

function openProjectHasClearedMappedValue(card, field, fieldId, remote, unit) {
  return Boolean(fieldId && card.syncSourceType === 'openproject' && card.syncLastSource?.[field] === null &&
    card.syncLastSource[field + 'Mapping'] === JSON.stringify([fieldId, remote, unit]) &&
    !(card.customFields || []).some(entry => entry._id === fieldId));
}

function isOpenProjectCustomFieldObject(value) {
  // Joining a typed collection as text loses nulls and makes numbers
  // and booleans indistinguishable from strings. Empty arrays still clear.
  if (Array.isArray(value)) return value.some(item => typeof item !== 'string');
  if (!value || typeof value !== 'object') return false;
  // Accept both the API's Formattable response and portable raw-only text.
  // Plugin objects may also have a raw property alongside their own metadata.
  const formattable = typeof value.raw === 'string' &&
    (value.format === undefined || ['plain', 'markdown', 'custom'].includes(value.format)) &&
    (value.html === undefined || typeof value.html === 'string') &&
    Object.keys(value).every(key => ['raw', 'format', 'html'].includes(key));
  return !formattable;
}

function isOpenProjectCustomFieldObjectRecord(key, value) {
  if (/^customField[1-9]\d{0,15}$/.test(key)) return isOpenProjectCustomFieldObject(value);
  return /^customField[1-9]\d{0,15}Errors$/.test(key) && Array.isArray(value) && value.length > 0 &&
    value.every(error => typeof error?.code === 'string' && error.code.trim() &&
      typeof error.message === 'string' && error.message.trim());
}

function clearedOpenProjectCustomFieldObjects(item) {
  return Object.entries(item || {}).flatMap(([key, value]) => {
    if (/^customField[1-9]\d{0,15}Errors$/.test(key) && Array.isArray(value) && value.length === 0) return [key];
    if (!/^customField[1-9]\d{0,15}$/.test(key)) return [];
    if (value === undefined || isOpenProjectCustomFieldObject(value)) return [];
    if (!Number.isFinite(value)) return [key];
    // A numeric replacement also clears stale errors when a calculation succeeds.
    const errors = key + 'Errors';
    return Object.hasOwn(item, errors) ? [key] : [key, errors];
  });
}

function validOpenProjectCustomFieldObjects(value) {
  if (typeof value !== 'string' || value.length > OPENPROJECT_WORK_PACKAGE_LINK_TEXT_LIMIT) return false;
  try {
    const records = JSON.parse(value);
    return Boolean(records && typeof records === 'object' && !Array.isArray(records) &&
      Object.entries(records).every(([key, record]) => isOpenProjectCustomFieldObjectRecord(key, record)));
  } catch {
    return false;
  }
}

// A sparse response updates only reported IDs. Keep the source snapshot
// separate from both possible resolutions so local edits stay local.
function openProjectObjectChoices(card, task, mapping) {
  const saved = card.syncLastSource;
  const previous = saved?.customFieldObjectsMapping === mapping?.identity ? saved?.customFieldObjects : undefined;
  const local = card.customFieldObjects;
  const incoming = mergeOpenProjectCustomFieldObjects(previous ?? local,
    task.customFieldObjects, task.clearedOpenProjectCustomFieldObjects);
  const whole = { incoming, local, source: incoming };
  if (![previous, local, incoming].every(validOpenProjectCustomFieldObjects)) return whole;
  const base = JSON.parse(previous);
  const current = JSON.parse(local);
  const remote = JSON.parse(incoming);
  const keep = {};
  const take = {};
  for (const key of new Set([...Object.keys(base), ...Object.keys(current), ...Object.keys(remote)])) {
    const original = stableStringify(base[key]);
    const here = stableStringify(current[key]);
    const there = stableStringify(remote[key]);
    if (here === original) {
      if (Object.hasOwn(remote, key)) keep[key] = take[key] = remote[key];
    } else {
      if (Object.hasOwn(current, key)) keep[key] = current[key];
      const selected = there === original ? current : remote;
      if (Object.hasOwn(selected, key)) take[key] = selected[key];
    }
  }
  // Leave local whitespace and property order alone on a no-op.
  const canonical = stableStringify(current);
  const render = records => {
    const value = stableStringify(records);
    return value === canonical ? local : value;
  };
  const choices = { incoming, local: render(keep), source: render(take) };
  if (![choices.local, choices.source].every(validOpenProjectCustomFieldObjects)) return whole;
  return choices;
}

function mergeOpenProjectCustomFieldObjects(previous, incoming, cleared = []) {
  if (incoming === undefined && !cleared.length) return undefined;
  const records = validOpenProjectCustomFieldObjects(previous) ? JSON.parse(previous) : {};
  if (incoming === undefined && !cleared.some(key => Object.hasOwn(records, key))) return undefined;
  for (const key of cleared) delete records[key];
  if (incoming !== undefined) {
    if (!validOpenProjectCustomFieldObjects(incoming)) return undefined;
    Object.assign(records, JSON.parse(incoming));
  }
  const combined = stableStringify(records);
  return validOpenProjectCustomFieldObjects(combined) ? combined : undefined;
}

function openProjectTextValue(workPackage, field, { allowSingleCategoryCollection = false, projectVersions } = {}) {
  if (field === 'statusMetadata') return readOpenProjectStatusMetadata(workPackage?.statusMetadata);
  if (field === 'customFieldObjects') {
    const records = Object.entries(workPackage || {}).filter(([key, value]) =>
      isOpenProjectCustomFieldObjectRecord(key, value));
    try {
      const portable = workPackage?.customFieldObjects;
      const hasFallback = validOpenProjectCustomFieldObjects(portable);
      const fallback = hasFallback ? Object.entries(JSON.parse(portable)) : [];
      const cleared = new Set(clearedOpenProjectCustomFieldObjects(workPackage));
      const remaining = fallback.filter(([key]) => !cleared.has(key));
      if (!records.length && !remaining.length && (!hasFallback || fallback.length)) return undefined;
      const value = stableStringify(Object.fromEntries([...remaining, ...records]));
      return validOpenProjectCustomFieldObjects(value) ? value : undefined;
    } catch {
      return undefined;
    }
  }
  if (Object.hasOwn(OPENPROJECT_VERSION_REFERENCE_FIELDS, field)) {
    const links = Object.hasOwn(workPackage || {}, field) ? readOpenProjectLinkCollection(workPackage[field], field)
      : openProjectLinks(openProjectVersionReferenceLinks(workPackage,
        { observed: field === 'observedVersionReferences' }), field);
    if (!links) return undefined;
    const value = JSON.stringify(projectVersions ? links.map(link => {
      const title = projectVersions.get(link.href.split('/').at(-1));
      return !link.title && validLinkTitle(title) ? { ...link, title } : link;
    }) : links);
    return value.length <= OPENPROJECT_WORK_PACKAGE_LINK_TEXT_LIMIT ? value : undefined;
  }
  if (Object.hasOwn(OPENPROJECT_COST_TOTAL_FIELDS, field)) {
    const value = workPackage?.[field];
    return validCostTotal(value) ? value : undefined;
  }
  if (field === 'meetingAgendaRecords') {
    if (workPackage?._embedded?.meetingAgendaItemsUnavailable) return undefined;
    const rows = workPackage?._embedded?.meetingAgendaItems;
    return rows === undefined ? readOpenProjectMeetingAgendaRecords(workPackage?.meetingAgendaRecords)
      : openProjectMeetingAgendaRecords(rows, workPackage.id);
  }
  if (field === 'costSummaryRecords') {
    if (workPackage?._embedded?.costsByTypeUnavailable) return undefined;
    const records = workPackage?._embedded?.costsByType;
    if (records !== undefined) return openProjectCostSummary(records);
    return readOpenProjectCostSummary(workPackage?.costSummaryRecords);
  }
  if (field === 'relationRecords') {
    if (workPackage?._embedded?.relationsUnavailable === true) return undefined;
    if (Object.hasOwn(workPackage || {}, field)) return readOpenProjectRelationRecords(workPackage[field]);
    const collection = workPackage?._embedded?.relations;
    const rows = openProjectRelationRows(collection);
    if (!rows || (!Array.isArray(collection) && collection.total !== rows.length)) return undefined;
    return openProjectRelationRecords(rows, workPackage.id);
  }
  const repositoryField = OPENPROJECT_REPOSITORY_FIELDS[field];
  if (field === 'fileLinkRecords' || repositoryField) {
    const source = workPackage?._embedded?.[repositoryField?.key ?? 'fileLinks'];
    const rows = Array.isArray(source) ? source : source?._embedded?.elements ?? source?.elements;
    if (!Array.isArray(rows) || (!Array.isArray(source) && source.total !== rows.length)) return undefined;
    const records = repositoryField ? normalizeOpenProjectRepositoryRecords(rows, repositoryField) : normalizeOpenProjectFileLinks(rows);
    return records ? JSON.stringify(records) : undefined;
  }
  if (field === 'customActionRecords') {
    const rows = normalizeOpenProjectCustomActions(workPackage?._embedded?.customActions);
    return rows ? JSON.stringify(rows) : undefined;
  }
  if (field === 'activityReactionRecords') {
    const source = workPackage?._embedded?.activityEmojiReactions;
    const rows = Array.isArray(source) ? source : source?._embedded?.elements ?? source?.elements;
    if (!Array.isArray(rows) || (!Array.isArray(source) && source.total !== rows.length)) return undefined;
    const records = normalizeOpenProjectActivityReactions(rows);
    return records ? JSON.stringify(records) : undefined;
  }
  if (field === 'revisionRecords') {
    const source = workPackage?._embedded?.revisions;
    const rows = Array.isArray(source) ? source : source?._embedded?.elements ?? source?.elements;
    if (!Array.isArray(rows) || (!Array.isArray(source) && source.total !== rows.length)) return undefined;
    const records = normalizeOpenProjectRevisionRecords(rows);
    return records ? JSON.stringify(records) : undefined;
  }
  if (field === 'parentDisplayId') {
    // An exported work package may have a renumbered local parent link.
    if (Object.hasOwn(workPackage || {}, field)) return workPackage[field];
    const parent = workPackage?._links?.parent;
    if (parent === null || parent?.href === null) return null;
    return typeof parent?.href === 'string' && OPENPROJECT_PACKAGE_PATH.test(parent.href) &&
      validOpenProjectDisplayId(parent.displayId) ? parent.displayId : undefined;
  }
  if (field === 'parentReference' && !Object.hasOwn(workPackage || {}, 'wekanSourceParent')) {
    const parent = workPackage?._links?.parent;
    if (parent === null || parent?.href === null) return null;
  }
  if (field === 'labelReferences') {
    const links = Object.hasOwn(workPackage || {}, field) ? readOpenProjectLinkCollection(workPackage[field], field)
      : openProjectLinks(workPackage?._links?.labels, field);
    if (!links) return undefined;
    const value = JSON.stringify(links);
    return value.length <= OPENPROJECT_WORK_PACKAGE_LINK_TEXT_LIMIT ? value : undefined;
  }
  if (field === 'categoryReferences') {
    const links = workPackage?._links || {};
    const saved = workPackage?.categoryReferences;
    const category = links.category;
    if (saved !== undefined) {
      const normalized = readOpenProjectLinkCollection(saved, field);
      return normalized ? JSON.stringify(normalized) : undefined;
    }
    const rows = Object.hasOwn(links, 'categories') ? links.categories
      : category === null || category?.href === null ? []
        : category?.href ? [category] : undefined;
    const normalized = openProjectLinks(rows, field);
    if (!normalized) return undefined;
    const value = JSON.stringify(normalized);
    return value.length <= OPENPROJECT_WORK_PACKAGE_LINK_TEXT_LIMIT ? value : undefined;
  }
  if (!OPENPROJECT_TEXT_FIELDS[field].linked) return workPackage?.[field];
  if (field === 'category' && Object.hasOwn(workPackage?._links || {}, 'categories')) {
    const categories = workPackage._links.categories;
    if (!allowSingleCategoryCollection || !Array.isArray(categories) || categories.length > 1) return undefined;
    if (!categories.length) return null;
    const { href, title } = categories[0] || {};
    return typeof href === 'string' && /^\/api\/v3\/categories\/[1-9]\d*$/.test(href) &&
      OPENPROJECT_TEXT_FIELDS.category.valid(title) ? title : undefined;
  }
  const link = workPackage?._links?.[field];
  if (OPENPROJECT_LINK_COLLECTION_FIELDS.includes(field)) {
    const links = openProjectLinks(link, field);
    if (!links) return undefined;
    const value = JSON.stringify(links);
    return value.length <= OPENPROJECT_WORK_PACKAGE_LINK_TEXT_LIMIT ? value : undefined;
  }
  const { sourceHrefProperty, sourceLink, preferSourceHref, sameWorkPackage, nullableSourceLink, valid } = OPENPROJECT_TEXT_FIELDS[field];
  if (sourceHrefProperty) {
    const source = sourceLink ? workPackage?._links?.[sourceLink] : link;
    if (nullableSourceLink && (source === null || source?.href === null)) return null;
    const linkedHref = source?.href;
    const sourceHref = workPackage?.[sourceHrefProperty];
    const href = preferSourceHref && Object.hasOwn(workPackage || {}, sourceHrefProperty) ? sourceHref : linkedHref ?? sourceHref;
    if (href === null && nullableSourceLink) return null;
    if (!valid(href)) return undefined;
    if (sameWorkPackage) {
      // JSON exports may assign new local IDs. The source self reference keeps
      // the original work package ID available for its preserved subresources.
      const self = workPackage?.wekanSourceWorkPackage;
      const sourceId = linkedHref ? String(workPackage?.id)
        : OPENPROJECT_PACKAGE_PATH.test(self) ? self.split('/').pop() : undefined;
      if (sourceId !== undefined && href.split('/').at(-2) !== sourceId) return undefined;
    }
    return href;
  }
  if (link === null || link?.href === null) return null;
  if (Object.hasOwn(OPENPROJECT_PEOPLE_FIELDS, field)) {
    return validPrincipalLink(link?.href) ? link.href : undefined;
  }
  if (OPENPROJECT_TEXT_FIELDS[field].valid(link?.title)) return link.title;
  // The API also supplies these display names as regular properties.
  if (['status', 'type'].includes(field) && OPENPROJECT_TEXT_FIELDS[field].valid(workPackage?.[field])) return workPackage[field];
  return undefined;
}

const OPENPROJECT_MILESTONE_FIELD = 'OpenProject milestone';

const OPENPROJECT_BOOLEAN_FIELDS = {
  scheduleManually: 'OpenProject manual scheduling',
  ignoreNonWorkingDays: 'OpenProject allow non-working days',
  readonly: 'OpenProject read-only status',
  hasProjectAttributes: 'OpenProject project attributes available',
};

const OPENPROJECT_DERIVED_DATES = {
  derivedStartDate: 'Derived start date',
  derivedDueDate: 'Derived due date',
};

const OPENPROJECT_BACKLOG_POSITION_FIELD = 'OpenProject backlog position';

function validOpenProjectBacklogPosition(value) {
  return Number.isSafeInteger(value) && value >= 0 && value <= 1e12;
}

const OPENPROJECT_READ_ONLY_WORK_NAMES = Object.fromEntries(OPENPROJECT_READ_ONLY_WORK_FIELDS.map(field => [field.remote, field.name]));

const OPENPROJECT_WORK_FIELDS = [
  ...Object.values(OPENPROJECT_TIME_FIELDS).map(field => ({ ...field, duration: true, nullable: true })),
  { ...OPENPROJECT_PROGRESS_FIELD, duration: false, nullable: true },
  ...OPENPROJECT_READ_ONLY_WORK_FIELDS.map(field => ({ ...field, nullable: true })),
];

function validOpenProjectWorkValue(value, duration, unit) {
  if (unit === 'integer') return Number.isSafeInteger(value) && value >= 0 && value <= 1e12;
  return Number.isFinite(value) && value >= 0 &&
    (duration ? Number.isSafeInteger(Math.round(value * 3600)) : Number.isInteger(value) && value <= 100);
}

function importedOpenProjectJournal(comment, { includeAuthor = true } = {}) {
  const out = {};
  const journal = comment.openProjectJournal;
  const details = journal?.details;
  if (Array.isArray(details) && details.length &&
      details.every(detail => typeof detail === 'string' && detail.trim())) {
    out.openProjectJournal = {
      details,
      ...(typeof journal.id === 'string' && /^[1-9]\d{0,15}$/.test(journal.id) ? { id: journal.id } : {}),
      ...(includeAuthor && typeof journal.author === 'string' ? { author: journal.author } : {}),
      ...(typeof journal.comment === 'string' ? { comment: journal.comment } : {}),
    };
  }
  const lengths = comment.openProjectActivityDetailLengths;
  if (Array.isArray(lengths) && lengths.length &&
      lengths.every(length => Number.isSafeInteger(length) && length > 0)) {
    out.openProjectActivityDetailLengths = lengths;
  }
  return out;
}

function hasOpenProjectScalarType({ settings }) {
  return Boolean(settings?.openProjectScalarType || settings?.openProjectDateOnly ||
    settings?.openProjectLink || settings?.openProjectFormattable);
}

function isOpenProjectSourceTimestampField(field) {
  return field.type === 'text' && !hasOpenProjectScalarType(field) &&
    [OPENPROJECT_TEXT_FIELDS.createdAt.name, OPENPROJECT_TEXT_FIELDS.updatedAt.name].includes(field.name);
}

function openProjectScopedFieldIdentity({ name, type, settings }, choiceResource) {
  return [name, type, settings?.openProjectScalarType ?? null, Boolean(settings?.openProjectDateOnly),
    Boolean(settings?.openProjectDerivedDate), Boolean(settings?.openProjectLink),
    Boolean(settings?.openProjectFormattable), ...(choiceResource ? [choiceResource] : [])];
}

function openProjectBacklogPosition(workPackage) {
  const original = workPackage?.wekanSourceBacklogPosition;
  return original === null || validOpenProjectBacklogPosition(original) ? original : workPackage?.position;
}

module.exports = { OPENPROJECT_MERGE_REQUEST_COUNTS, OPENPROJECT_WORKSPACE_PATH, openProjectQueryWorkspaceId, openProjectResourcePath, validateOpenProjectWorkPackageIdentity, openProjectStatusMetadata, hasOpenProjectScalarType, isOpenProjectSourceTimestampField, openProjectScopedFieldIdentity, openProjectBacklogPosition, openProjectHasClearedMappedValue, importedOpenProjectJournal, OPENPROJECT_TIME_FIELDS, OPENPROJECT_PROGRESS_FIELD, OPENPROJECT_READ_ONLY_WORK_FIELDS,
  OPENPROJECT_ACTIVITY_HEADING, matchesOpenProjectJournalText, openProjectActivityDetailLengths, OPENPROJECT_BACKLOG_POSITION_FIELD, validOpenProjectBacklogPosition, OPENPROJECT_READ_ONLY_WORK_NAMES, OPENPROJECT_DERIVED_DATES, OPENPROJECT_BOOLEAN_FIELDS, OPENPROJECT_MILESTONE_FIELD, OPENPROJECT_WORK_FIELDS, OPENPROJECT_TEXT_FIELDS, OPENPROJECT_ORIGIN_FIELDS, OPENPROJECT_COST_TOTAL_FIELDS, OPENPROJECT_PEOPLE_FIELDS, OPENPROJECT_PERSON_FIELD_KEYS, OPENPROJECT_CLEARABLE_METADATA_LINKS, OPENPROJECT_CLEARABLE_JSON_FIELDS, OPENPROJECT_LINK_COLLECTION_FIELDS, OPENPROJECT_LINK_COLLECTION_PATHS, OPENPROJECT_VERSION_REFERENCE_FIELDS, readOpenProjectLinkCollection, readOpenProjectRevisionRecords, openProjectMeetingAgendaRecords, readOpenProjectCustomActionRecords, readOpenProjectFileLinks, readOpenProjectActivityReactions, OPENPROJECT_REPOSITORY_FIELDS, readOpenProjectRepositoryRecords, readOpenProjectRelationRecords, isKnownOpenProjectRelationType, openProjectRelationRows, openProjectHasClearedLink, isOpenProjectCustomFieldObject, isOpenProjectCustomFieldObjectRecord, clearedOpenProjectCustomFieldObjects, mergeOpenProjectCustomFieldObjects, openProjectObjectChoices, openProjectTextValue, isoDurationHours, sameOpenProjectDuration, sameOpenProjectEffort, validOpenProjectTimestamp, validOpenProjectWorkValue };
