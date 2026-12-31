// Fetchers for the periodic list-sync job (server/listSync.js). Each one
// calls the external tracker's REST API and returns the RAW JSON in exactly
// the shape models/lib/externalParsers.js already parses for one-time import
// (Jira's `{ issues: [...] }` search result, a GitHub/Gitea issues array, a
// GitLab issues array) - so the sync job hands that JSON to the SAME parser
// the import path uses (parseJira/parseGithub/parseGitlab/parseGitea) instead
// of a second, sync-only parsing implementation.
//
// SyncBleed (GHSA-5q84-p3vr-f3xv): the server URL is chosen by any board
// member with write access, so every request goes through the SSRF guard like
// every other outbound request WeKan makes for a user: private, loopback and
// link-local addresses are refused, DNS is resolved once and pinned, and a
// redirect is refused. What a member sees of a failure is the origin and the
// HTTP status, never the response, because the error text is returned by the
// preview and stored in syncSource.lastSyncError for the board to read.
import * as teamworkapiClient from '/models/lib/apiImport/teamworkapi';
import { fetchSafe } from '/server/lib/ssrfGuard';
import { sameJiraRichText } from '/models/lib/jiraDescriptionWriteBack';
import { jiraCommentHasNoKnownRestriction, verifyJiraDataCenterIssueSecurity } from '/models/lib/jiraImportVisibility';
// In a Sandstorm grain the bridge proxy is the only way out: through the
// Powerbox grant a board member gave the list's tracker (server/sandstormEgress.js).
import { isSandstormServer, syncFetch } from '/server/sandstormEgress';
import { validateAttachmentUrl } from '/models/lib/attachmentUrlValidation';
import { attachRepositoryComments, repositoryMemberSnapshots, rateLimitWait } from '/models/lib/listSyncIssueDetails';
// The services' API clients, as the API import uses them (server/apiImport.js).
import { apiImportRequest } from '/server/lib/apiImportRequest';
import { openProjectCompletionStatus, readOpenProjectCompletion, openProjectBudgetLinks, openProjectCategoryLinks, openProjectPriorityChoices, openProjectSchemaPath, openProjectWorkspaceResourceChoices, readOpenProjectHierarchyMetadata, readOpenProjectLinkTitles, confirmsOpenProjectComment, matchesOpenProjectPhase, matchesOpenProjectSchema, normalizeOpenProjectTimeEntryLinks, normalizeOpenProjectWorkPackagePaths, readOpenProjectMemberSnapshots, readOpenProjectWatcherSnapshots, readOpenProjectPlanning, readOpenProjectPlanningCatalog, readOpenProjectProject, readOpenProjectRelations, readOpenProjectTimeEntries, readOpenProjectWorkPackageDetails, readOpenProjectHierarchyChoices, readOpenProjectVersionChoices } from '/models/lib/apiImport/openproject';
import { JIRA_SPRINT_FIELDS, jiraSprintCatalogValues, catalogReleaseNotes, catalogReleaseState, catalogReleaseDates, catalogDateRangeValid, CATALOG_DATE_KEYS, catalogReleaseProviderMetadata } from '/models/lib/listSyncPlanning';
import { allowedWorkLink, sameScalarWorkValue, sameCustomChoice } from '/models/lib/openProjectApiExport';
import { openProjectSprintAssignment, openProjectVersionReferenceLinks, openProjectVersionLinks, openProjectTitleKey, openProjectPlanningAssignmentId, isOpenProjectCategoryCollection, sameOpenProjectLabels, OPENPROJECT_LABEL_PATH, OPENPROJECT_VERSION_PATH, OPENPROJECT_CATEGORY_PATH, validOpenProjectLabelName } from '/models/lib/openProjectVersions';
import { openProjectQueryWorkspaceId, openProjectResourcePath, validateOpenProjectWorkPackageIdentity, OPENPROJECT_TIME_FIELDS, OPENPROJECT_PEOPLE_FIELDS, OPENPROJECT_REPOSITORY_FIELDS, isoDurationHours, sameOpenProjectDuration, sameOpenProjectEffort } from '/models/lib/openProjectDurations';
import { readJiraSyncComments, readJiraSyncWebLinks, readJiraCloudIssueHistories, readJiraDataCenterIssueHistories, readJiraProjectComponents, readJiraProjectSprints, readJiraProjectVersions } from '/models/lib/apiImport/jira';
import { jiraProjectComponents } from '/models/lib/jiraProjectComponents';
import { JIRA_COMPUTED_TIME_FIELDS } from '/models/lib/jiraVotes';
import { jiraPersonUpdate } from '/models/lib/jiraSyncTextFields';
import { applyJiraStatusTransition } from '/models/lib/jiraStatusTransition';
import { readJiraSyncVoters } from '/models/lib/jiraIssueVoters';
import * as mstodoClient from '/models/lib/apiImport/mstodo';
import * as onenoteClient from '/models/lib/apiImport/onenote';
import * as ticktickapiClient from '/models/lib/apiImport/ticktickapi';
import * as confluenceClient from '/models/lib/apiImport/confluence';
import * as youtrackapiClient from '/models/lib/apiImport/youtrackapi';
import * as focalboardapiClient from '/models/lib/apiImport/focalboardapi';
import * as zenkitClient from '/models/lib/apiImport/zenkit';
import * as tasksorgcaldavClient from '/models/lib/apiImport/tasksorgcaldav';
import * as googlekeepClient from '/models/lib/apiImport/googlekeep';
import * as teamsClient from '/models/lib/apiImport/teams';
import * as googletasksClient from '/models/lib/apiImport/googletasks';
import * as linearapiClient from '/models/lib/apiImport/linearapi';
import * as clickupapiClient from '/models/lib/apiImport/clickupapi';
import * as asanaClient from '/models/lib/apiImport/asana';
import * as mondayapiClient from '/models/lib/apiImport/mondayapi';
import * as wrikeapiClient from '/models/lib/apiImport/wrikeapi';
import * as redmineapiClient from '/models/lib/apiImport/redmineapi';
import * as todoistapiClient from '/models/lib/apiImport/todoistapi';
import * as basecampClient from '/models/lib/apiImport/basecamp';
import * as meistertaskapiClient from '/models/lib/apiImport/meistertaskapi';
import * as mslistsapiClient from '/models/lib/apiImport/mslistsapi';
import * as plannerapiClient from '/models/lib/apiImport/plannerapi';
import * as businessmapapiClient from '/models/lib/apiImport/businessmapapi';
import * as fizzyapiClient from '/models/lib/apiImport/fizzyapi';
import * as quireapiClient from '/models/lib/apiImport/quireapi';
import * as kanbanflowClient from '/models/lib/apiImport/kanbanflow';
import * as kanboardClient from '/models/lib/apiImport/kanboard';
import * as azuredevopsapiClient from '/models/lib/apiImport/azuredevopsapi';
import * as deckClient from '/models/lib/apiImport/deck';
import * as planeapiClient from '/models/lib/apiImport/planeapi';
import * as vikunjaapiClient from '/models/lib/apiImport/vikunjaapi';
import * as plankaClient from '/models/lib/apiImport/planka';
import * as notionapiClient from '/models/lib/apiImport/notionapi';
import * as taigaClient from '/models/lib/apiImport/taiga';
import * as trellolistClient from '/models/lib/apiImport/trellolist';
// Jira's Sprint field schema, as models/lib/jiraScrumPlanning.js
// JIRA_PLANNING_SCHEMA.sprint names it (tests/listSyncPlanning.test.cjs keeps
// the two the same).
const JIRA_SPRINT_SCHEMA = 'com.pyxis.greenhopper.jira:gh-sprint';

const FETCH_TIMEOUT_MS = 20000;
const MAX_RESPONSE_BYTES = 32 * 1024 * 1024;
const MAX_SYNC_PAGES = 1000;
const MAX_SYNC_ITEMS = 100000;
// typeof: the source-loading tests strip the import, which reads as "not a grain".
const inGrain = () => typeof isSandstormServer === 'function' && isSandstormServer();
export const SYNC_URL_BLOCKED_MESSAGE =
  'The Sync server address is not allowed: private, loopback and link-local addresses are refused.';

// What a caller may show for a request that failed. A refusal by the guard is
// one message whatever it named - which address a name resolved to is itself
// internal information - and is marked so the caller can record the attempt.
export function syncFetchError(error) {
  if (/^SSRF_GUARD:/.test(error && error.message)) {
    const blocked = new Error(SYNC_URL_BLOCKED_MESSAGE);
    blocked.ssrfBlocked = true;
    blocked.ssrfDetail = String(error.message).slice(0, 200);
    return blocked;
  }
  return error;
}

// Record a refused Sync address in Admin Panel -> Problems. Nobody can save
// or sync one in the ordinary course, so each refusal is an attempt.
export function recordSyncUrlBlocked({ source, userId, detail }) {
  try {
    // eslint-disable-next-line global-require
    require('/server/lib/securityLog').record({
      key: 'ssrf.list-sync', action: 'blocked', source, userId, detail: String(detail || '').slice(0, 200),
    });
  } catch (e) { /* logging must never break the guard */ }
}

// The same check when Sync settings are SAVED, so a refused address is never
// stored. An address that does not resolve now is left to the fetch, which
// checks again on every request (a name can change what it resolves to).
const BLOCKING_REASONS = new Set(['Localhost is not allowed', 'IP address is not allowed',
  'Resolved IP address is not allowed', 'Only HTTP and HTTPS protocols are allowed']);
export async function assertSyncUrlAllowed(url, { userId } = {}) {
  if (operatorAllowedHost(url)) return;
  const verdict = await validateAttachmentUrl(url);
  if (verdict.valid || !BLOCKING_REASONS.has(verdict.reason)) return;
  recordSyncUrlBlocked({ source: 'setListSyncSource', userId, detail: `${new URL(url).host}: ${verdict.reason}` });
  const error = new Error(SYNC_URL_BLOCKED_MESSAGE);
  error.ssrfBlocked = true;
  throw error;
}

// A self-hosted tracker on the server's own network is a legitimate source,
// and only the server's ADMINISTRATOR may say so: LIST_SYNC_ALLOWED_PRIVATE_HOSTS
// is a comma-separated list of exact host names or addresses, compared with
// the URL's host as written. No board member can change it, so the guard still
// holds against them; an empty or unset value allows nothing.
export function operatorAllowedHost(url, env = process.env) {
  const allowed = String(env.LIST_SYNC_ALLOWED_PRIVATE_HOSTS || '').split(',')
    .map(host => host.trim().toLowerCase()).filter(Boolean);
  return allowed.length > 0 && allowed.includes(new URL(url).hostname.toLowerCase());
}

// The administrator's own host is fetched directly, still without redirects,
// bounded in time and size like any other request.
async function fetchOperatorHost(url, headers) {
  const response = await fetch(url, { headers, redirect: 'error', signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  const length = Number(response.headers.get('content-length'));
  if (Number.isFinite(length) && length > MAX_RESPONSE_BYTES) throw new Error(`${new URL(url).origin} answer is too large`);
  return response;
}

// A rate-limited answer is waited out once when the API says it frees up
// within this long (GitHub's secondary limit asks for about a minute at most);
// a longer wait ends the run with the time to try again, and the next
// scheduled run picks it up - git-bug's and Gitea's migrations do the same.
const RATE_LIMIT_WAIT_MS = 60 * 1000;

async function fetchJson(url, headers, retried = false) {
  const origin = new URL(url).origin;
  let response;
  try {
    response = inGrain() ? await syncFetch(url, { headers, timeoutMs: FETCH_TIMEOUT_MS, maxResponseBytes: MAX_RESPONSE_BYTES })
      : operatorAllowedHost(url) ? await fetchOperatorHost(url, headers) : await fetchSafe(url, {
      headers, timeoutMs: FETCH_TIMEOUT_MS, totalTimeoutMs: FETCH_TIMEOUT_MS,
      maxRedirects: 0, maxResponseBytes: MAX_RESPONSE_BYTES,
      // server/listSync.js records a refusal as SyncBleed; a second DnsBleed
      // row for the same attempt would block a member previewing a source
      // somebody saved before the fix.
      recordBlocked: false,
    });
  } catch (error) {
    throw syncFetchError(error);
  }
  if (!response.ok) {
    const wait = rateLimitWait(response.status, response.headers);
    if (wait !== null) {
      if (!retried && wait <= RATE_LIMIT_WAIT_MS) {
        await new Promise(resolve => setTimeout(resolve, wait + 1000));
        return fetchJson(url, headers, true);
      }
      const error = new Error(`${origin} rate limit reached; try again after ${new Date(Date.now() + wait).toISOString()}`);
      error.status = response.status;
      error.rateLimited = true;
      throw error;
    }
    const error = new Error(`${origin} responded with HTTP ${response.status}`);
    error.status = response.status;
    throw error;
  }
  let body;
  // A parse error quotes the start of the response; say only that it was not JSON.
  try { body = await response.json(); } catch (error) { throw new Error(`${origin} did not answer with JSON`); }
  return { body, headers: response.headers };
}

// Follow provider pagination only within the configured origin. No partial
// collection escapes: failures or bounds abort before reconciliation starts.
async function fetchArrayPages(initial, headers, cachedPage) {
  const rows = [], seen = new Set();
  let url = initial, total;
  while (url) {
    if (seen.has(url) || seen.size >= MAX_SYNC_PAGES) throw new Error('Sync pagination did not finish');
    seen.add(url);
    const { body, headers: responseHeaders } = cachedPage
      ? await cachedPage(url, () => fetchJson(url, headers)) : await fetchJson(url, headers);
    if (!Array.isArray(body)) throw new Error('Invalid sync issue page');
    const advertised = responseHeaders.get('x-total-count') ?? responseHeaders.get('x-total');
    if (advertised !== null) {
      const count = Number(advertised);
      if (!/^[0-9]+$/.test(advertised) || !Number.isSafeInteger(count) || (total !== undefined && total !== count)) throw new Error('Invalid or changing sync total');
      total = count;
      if (total > MAX_SYNC_ITEMS) throw new Error('Sync item limit exceeded');
    }
    rows.push(...body);
    if (rows.length > MAX_SYNC_ITEMS) throw new Error('Sync item limit exceeded');
    const link = responseHeaders.get('link') || '';
    const next = link.match(/<([^>]+)>;\s*rel="next"/);
    const nextPage = responseHeaders.get('x-next-page');
    if (next) {
      const target = new URL(next[1], url);
      if (target.origin !== new URL(initial).origin || target.username || target.password) throw new Error('Invalid sync pagination origin');
      url = target.href;
    } else if (nextPage) {
      if (!/^[1-9][0-9]*$/.test(nextPage)) throw new Error('Invalid sync next page');
      const target = new URL(url); target.searchParams.set('page', nextPage); url = target.href;
    } else url = null;
  }
  if (total !== undefined && rows.length !== total) throw new Error('Incomplete sync pagination');
  return rows;
}

// Jira Cloud/Server REST search API. `credential.username` + `.token` are
// Basic-auth'd (Jira Cloud: account email + API token). `list.syncSource.url`
// is the Jira base URL (e.g. https://org.atlassian.net),
// `list.syncSource.projectKey` the project key.
// Planning Sync (models/lib/listSyncPlanning.js): Jira's Sprint field is a
// custom field whose id differs per site, so it is found the way the Jira
// import finds it - by its schema - in Jira's own field list. Its id must be
// a custom field's, and exactly one field may say it is the Sprint.
async function fetchJiraSprintField(base, headers) {
  const { body } = await fetchJson(`${base}/rest/api/2/field`, headers);
  if (!Array.isArray(body)) throw new Error('Invalid Jira field list');
  const ids = body.filter(field => field && field.schema && field.schema.custom === JIRA_SPRINT_SCHEMA)
    .map(field => field.id);
  if (ids.length !== 1 || !/^customfield_\d{1,20}$/.test(ids[0])) throw new Error('Jira has no single Sprint field to sync.');
  return ids[0];
}
// The Sprint field's id in the form Jira's own `expand=schema` gives it, which
// the planning reader (models/lib/jiraScrumPlanning.js jiraPlanningFields) reads.
const sprintSchema = id => ({ [id]: { type: 'array', items: 'json', custom: JIRA_SPRINT_SCHEMA } });

async function fetchJiraStartDateField(get, version) {
  const fields = await get(`/rest/api/${version}/field`);
  if (!Array.isArray(fields)) throw new Error('Invalid Jira field list');
  const ids = new Set(fields.filter(field => typeof field?.name === 'string' &&
    field.name.trim().toLowerCase() === 'start date' && field.schema?.type === 'date' &&
    /^customfield_[1-9]\d{0,15}$/.test(field.id || '')).map(field => field.id));
  if (ids.size !== 1) throw new Error('Jira requires one visible date field named Start date.');
  return ids.values().next().value;
}

function appendJiraIssuePage(issues, keys, ids, rows, allowMissingSecurity = false) {
  for (const issue of rows) {
    if (typeof issue?.key !== 'string' || !issue.key.trim() || keys.has(issue.key)) {
      throw new Error('Invalid or repeated Jira issue key during pagination');
    }
    if (!issue.fields || typeof issue.fields !== 'object' ||
        ((!allowMissingSecurity || Object.hasOwn(issue.fields, 'security')) && issue.fields.security !== null)) {
      throw new Error('Jira sync contains restricted issues or cannot verify their visibility. WeKan cannot preserve their visibility permissions; the sync was not performed.');
    }
    if (issue.id != null) {
      const id = String(issue.id);
      if (ids.has(id)) throw new Error('Repeated Jira issue ID during pagination');
      ids.add(id);
    }
    keys.add(issue.key);
    issues.push(issue);
  }
}

async function fetchJiraCloudIssues(base, jql, headers, estimateFieldId, planning = {}) {
  const issues = [], tokens = new Set(), keys = new Set(), ids = new Set();
  const url = new URL(`${base}/rest/api/3/search/jql`);
  url.searchParams.set('jql', jql);
  url.searchParams.set('maxResults', '200');
  // Enhanced search otherwise returns only issue IDs. Request the fields the
  // shared parser uses so synchronization cannot replace titles with defaults.
  const fields = ['summary', 'description', 'status', 'duedate', 'assignee', 'reporter', 'labels', 'timetracking', 'timespent', 'timeoriginalestimate', 'timeestimate', 'security'];
  if (estimateFieldId !== undefined) {
    if (!/^customfield_\d{1,20}$/.test(estimateFieldId)) throw new Error('Invalid Jira estimate field');
    fields.push(estimateFieldId);
  }
  if (planning.sprintField) fields.push(planning.sprintField);
  if (planning.startDateField) fields.push(planning.startDateField);
  if (planning.labels) fields.push('priority', 'components', 'versions');
  if (planning.releases || planning.labels) fields.push('fixVersions');
  if (planning.dependencies) fields.push('issuelinks');
  if (planning.subtasks) fields.push('parent');
  if (planning.votes) fields.push('votes');
  if (planning.watchCount) fields.push('watches');
  if (planning.environment) fields.push('environment');
  if (planning.creator) fields.push('creator');
  if (planning.attachments) fields.push('attachment');
  if (planning.resolution) fields.push('resolution');
  if (planning.resolutionTimestamp) fields.push('resolutiondate');
  fields.push(...planning.sourceTimestamps || [], ...planning.computedTimeFields || []);
  if (planning.issueType && !fields.includes('issuetype')) fields.push('issuetype');
  url.searchParams.set('fields', fields.join(','));
  for (let page = 0; page < MAX_SYNC_PAGES; page += 1) {
    const { body } = await fetchJson(url.href, headers);
    if (!body || !Array.isArray(body.issues) || typeof body.isLast !== 'boolean') throw new Error('Invalid Jira Cloud pagination');
    appendJiraIssuePage(issues, keys, ids, body.issues);
    if (issues.length > MAX_SYNC_ITEMS) throw new Error('Sync item limit exceeded');
    if (body.isLast) return planning.sprintField ? { issues, schema: sprintSchema(planning.sprintField) } : { issues };
    const token = body.nextPageToken;
    if (typeof token !== 'string' || !token || token.length > 10000 || tokens.has(token)) throw new Error('Incomplete or repeating Jira Cloud pagination');
    tokens.add(token);
    url.searchParams.set('nextPageToken', token);
  }
  throw new Error('Sync pagination did not finish');
}

// Basic USERNAME:TOKEN - Cloud's email and API token, or a Server and Data
// Center username and password - and, with no username outside Cloud, a Data
// Center personal access token, which Jira takes only as Bearer (the import's
// attachment sign-in decides the same, models/lib/importAttachmentAuth.js).
export function jiraAuthorization(base, credential) {
  const username = String((credential && credential.username) || '').trim();
  if (!username && !isJiraCloud(base)) return `Bearer ${credential.token}`;
  return `Basic ${Buffer.from(`${username}:${credential.token}`).toString('base64')}`;
}

export async function fetchJiraIssues(syncSource, credential) {
  const base = String(syncSource.url || '').replace(/\/+$/, '');
  const statusId = syncSource.statusId || '';
  const filterId = syncSource.filterId || '';
  if (statusId && !/^[1-9]\d{0,15}$/.test(statusId)) throw new Error('Invalid Jira status ID');
  if (filterId && !/^[1-9]\d{0,15}$/.test(filterId)) throw new Error('Invalid Jira filter ID');
  const scoped = statusId || filterId;
  if (scoped && !/^[A-Za-z0-9_]{1,100}$/.test(syncSource.projectKey)) throw new Error('Invalid Jira project key');
  const query = [
    scoped ? `project="${syncSource.projectKey}"` : `project=${syncSource.projectKey}`,
    ...(statusId ? [`status=${statusId}`] : []),
    ...(filterId ? [`filter=${filterId}`] : []),
  ].join(' AND ');
  const jql = encodeURIComponent(query);
  const url = `${base}/rest/api/2/search?jql=${jql}&maxResults=200`;
  // In a grain the Powerbox grant carries the Jira sign-in (egress.mjs
  // syncApiRoot): the bridge proxy owns Authorization, so none is sent.
  const headers = inGrain() ? { Accept: 'application/json' } : { Authorization: jiraAuthorization(base, credential), Accept: 'application/json' };
  const fields = Array.isArray(syncSource.fields) ? syncSource.fields : [];
  const comments = fields.includes('comments');
  const cloud = isJiraCloud(base);
  const labels = fields.includes('labels');
  const voterIdentities = fields.includes('jiraVoterIdentities');
  const history = fields.includes('jiraHistory');
  const apiVersion = cloud ? 3 : 2;
  const get = async path => (await fetchJson(base + path, headers)).body;
  const startDateField = fields.includes('startDate') ? await fetchJiraStartDateField(get, apiVersion) : undefined;
  const complete = async result => {
    if (labels && result.issues.some(issue => !Array.isArray(issue?.fields?.labels) ||
        issue.fields.labels.some(label => typeof label !== 'string' || !label.trim()))) {
      throw new Error('Jira did not return complete issue labels');
    }
    const withComments = comments
      ? await readJiraSyncComments(get, apiVersion, syncSource.projectKey, result, syncSource.writeBack === true)
      : result;
    const withHistory = history && cloud
      ? { ...withComments, issues: await readJiraCloudIssueHistories(get, syncSource.projectKey, withComments.issues) }
      : withComments;
    const withWebLinks = fields.includes('jiraWebLinks')
      ? await readJiraSyncWebLinks(get, apiVersion, withHistory) : withHistory;
    const catalogEligible = !scoped && /^[A-Za-z0-9_]{1,100}$/.test(syncSource.projectKey);
    const projectCatalogs = {};
    if (catalogEligible && fields.includes('releases')) {
      const versions = await readJiraProjectVersions(get, cloud, syncSource.projectKey, MAX_SYNC_ITEMS);
      if (versions === undefined) projectCatalogs.jiraProjectVersionsUnavailable = true;
      else projectCatalogs.jiraProjectVersions = versions;
    }
    if (catalogEligible && labels) {
      const components = await readJiraProjectComponents(get, cloud, syncSource.projectKey);
      if (components === undefined) projectCatalogs.jiraProjectComponentsUnavailable = true;
      else projectCatalogs.jiraProjectComponents = jiraProjectComponents(components);
    }
    return {
      ...withWebLinks,
      ...projectCatalogs,
      ...(fields.includes('attachments') ? { jiraPublicAttachmentSource: base } : {}),
      ...(startDateField ? { jiraStartDateFieldId: startDateField } : {}),
      ...(fields.includes('sprint') && catalogEligible ? await readJiraProjectSprints(get, syncSource.projectKey) : {}),
      ...(voterIdentities ? { jiraVoterSnapshots: await readJiraSyncVoters(get, apiVersion, syncSource.projectKey, result.issues) } : {}),
    };
  };
  const planning = { startDateField, labels, attachments: fields.includes('attachments'), releases: fields.includes('releases'), dependencies: fields.includes('dependencies'), comments, voterIdentities, history,
    subtasks: fields.includes('subtasks'), environment: fields.includes('jiraEnvironment'), votes: fields.includes('jiraVotes'), watchCount: fields.includes('jiraWatchCount'), issueType: fields.includes('jiraIssueType'),
    people: fields.includes('jiraPeople'), assignee: fields.includes('jiraAssignee'), reporter: fields.includes('jiraReporter'), creator: fields.includes('jiraCreator'), resolution: fields.includes('jiraResolution'),
    resolutionTimestamp: fields.includes('jiraResolutionTimestamp'),
    computedTimeFields: [...new Set(Object.entries(JIRA_COMPUTED_TIME_FIELDS)
      .filter(([field]) => fields.includes(field)).map(([, { sourceField }]) => sourceField))],
    sourceTimestamps: [
      fields.includes('jiraCreatedTimestamp') && 'created',
      (fields.includes('jiraUpdatedTimestamp') || (!cloud && history)) && 'updated',
      cloud && fields.includes('jiraStatusCategoryChangedTimestamp') && 'statuscategorychangedate',
    ].filter(Boolean),
    sprintField: fields.includes('sprint') ? await fetchJiraSprintField(base, headers) : null };
  if (cloud) {
    return complete(await fetchJiraCloudIssues(base, query, headers, syncSource.estimateFieldId, planning));
  }
  const estimateFieldId = syncSource.estimateFieldId;
  if (estimateFieldId !== undefined && !/^customfield_\d{1,20}$/.test(estimateFieldId)) throw new Error('Invalid Jira estimate field');
  const extraFields = ['security', 'updated', ...(planning.sprintField ? [planning.sprintField] : []), ...(startDateField ? [startDateField] : []), ...(estimateFieldId ? [estimateFieldId] : []), ...(planning.dependencies ? ['issuelinks'] : []), ...(planning.subtasks ? ['parent'] : []), ...(labels ? ['labels', 'priority', 'components', 'versions'] : []), ...(labels || planning.releases ? ['fixVersions'] : []), ...(planning.votes ? ['votes'] : []), ...(planning.watchCount ? ['watches'] : []), ...((fields.includes('jiraStatus') || fields.includes('jiraStatusCategory')) ? ['status'] : []), ...(planning.environment ? ['environment'] : []), ...(planning.resolution ? ['resolution'] : []), ...(planning.resolutionTimestamp ? ['resolutiondate'] : []), ...planning.sourceTimestamps, ...planning.computedTimeFields, ...(planning.issueType ? ['issuetype'] : []), ...(planning.assignee || planning.people ? ['assignee'] : []), ...(planning.reporter ? ['reporter'] : []), ...(planning.creator ? ['creator'] : []), ...(planning.attachments ? ['attachment'] : [])];
  const selectedFields = extraFields.length ? `&fields=*navigable,${extraFields.join(',')}` : '';
  const issues = [], keys = new Set(), ids = new Set();
  let total;
  for (let page = 0; page < MAX_SYNC_PAGES; page += 1) {
    const { body } = await fetchJson(`${url}&startAt=${issues.length}${selectedFields}${history ? '&expand=changelog' : ''}`, headers);
    if (!body || !Array.isArray(body.issues) || !Number.isSafeInteger(body.total) || body.total < 0 || body.startAt !== issues.length) throw new Error('Invalid Jira pagination');
    if (total !== undefined && total !== body.total) throw new Error('Jira results changed during pagination; retry sync');
    total = body.total;
    if (total > MAX_SYNC_ITEMS) throw new Error('Sync item limit exceeded');
    if (!body.issues.length && issues.length < total) throw new Error('Incomplete Jira pagination');
    appendJiraIssuePage(issues, keys, ids, body.issues, true);
    if (issues.length > total) throw new Error('Invalid Jira result count');
    // Jira Server/Data Center returns every navigable field, the Sprint field
    // and fixVersions included; the field list names which one is the Sprint.
    if (issues.length === total) {
      const verified = await verifyJiraDataCenterIssueSecurity(get, issues,
        new Error('Jira sync contains restricted issues or cannot verify their visibility. WeKan cannot preserve their visibility permissions; the sync was not performed.'));
      const completeIssues = history ? await readJiraDataCenterIssueHistories(get, syncSource.projectKey, verified) : verified;
      return complete({ ...body, startAt: 0, issues: completeIssues, ...(planning.sprintField ? { schema: sprintSchema(planning.sprintField) } : {}) });
    }
  }
  throw new Error('Sync pagination did not finish');
}

// GET /repos/{owner}/{repo}/issues?state=all
// A public repository or organization needs no token: none is sent then.
function githubHeaders(token) {
  return { Accept: 'application/vnd.github+json', 'User-Agent': 'WeKan',
    ...(token ? { Authorization: `token ${token}` } : {}) };
}

// The GitHub REST API for the GitHub organization import
// (server/githubOrgImport.js): one answer, or every page of a list, through
// the same SSRF guard, pagination checks and rate-limit handling as sync.
export async function fetchGithubApi(pathAndQuery, token) {
  return (await fetchJson(`https://api.github.com${pathAndQuery}`, githubHeaders(token))).body;
}
export async function fetchGithubApiPages(pathAndQuery, token) {
  return fetchArrayPages(`https://api.github.com${pathAndQuery}`, githubHeaders(token));
}

export async function fetchSyncRepositoryChoices(source, token) {
  if (inGrain()) throw new Error('Repository lookup is not available in Sandstorm.');
  if (source.type === 'github') {
    return (await fetchGithubApiPages('/user/repos?per_page=100', token)).map(row => row?.full_name);
  }
  if (source.type === 'gitlab') {
    return (await fetchArrayPages(source.url + '/api/v4/projects?membership=true&per_page=100',
      { 'PRIVATE-TOKEN': token })).map(row => row?.path_with_namespace);
  }
  if (source.type === 'gitea' || source.type === 'forgejo') {
    return (await fetchArrayPages(source.url + '/api/v1/user/repos?limit=50',
      { Authorization: 'token ' + token })).map(row => row?.full_name);
  }
  throw new Error('Unsupported repository source.');
}

export async function fetchSyncMilestoneChoices(source, token) {
  if (inGrain()) throw new Error('Milestone lookup is not available in Sandstorm.');
  const github = source.type === 'github';
  const rows = github
    ? await fetchGithubApiPages('/repos/' + source.projectKey + '/milestones?state=all&per_page=100', token)
    : source.type === 'gitlab'
      ? await fetchArrayPages(source.url + '/api/v4/projects/' + encodeURIComponent(source.projectKey) + '/milestones?per_page=100',
        { 'PRIVATE-TOKEN': token })
      : await fetchArrayPages(source.url + '/api/v1/repos/' + source.projectKey + '/milestones?state=all&limit=50',
        { Authorization: 'token ' + token });
  const choices = new Map();
  choices.set('none', { id: source.projectKey + (github ? '/none' : '@none'), name: 'milestone=none' });
  for (const row of rows) {
    const number = String((github ? row?.number : row?.id) ?? '');
    if (!/^[1-9]\d{0,15}$/.test(number) || typeof row.title !== 'string' || !row.title.trim() || choices.has(number)) {
      throw new Error('Invalid or repeated milestone.');
    }
    const id = source.projectKey + (github ? '/' : '@') + number;
    choices.set(number, { id, name: row.title.slice(0, 300) });
  }
  return [...choices.values()].slice(0, 1000);
}

async function withRepositoryMembers(source, issues, readProfile) {
  if (source.fields?.includes('repositoryPeople')) {
    // Keep the issue array shape the import parsers and write-back paths use.
    issues.memberSnapshots = await repositoryMemberSnapshots(issues, source.type, readProfile);
  }
  return issues;
}

// With "Comments, labels, state and files" (syncSource.issueDetails), also
// GET /repos/{owner}/{repo}/issues/comments - every comment of the repository
// in one paged list, each naming its issue - rather than one call per issue
// (models/lib/listSyncIssueDetails.js).
export async function fetchGithubIssues(syncSource, credential, cachedPage) {
  const milestone = syncSource.filterId;
  const unassigned = milestone === 'none';
  if (milestone && !unassigned && !/^[1-9]\d{0,15}$/.test(milestone)) throw new Error('Invalid GitHub milestone number.');
  const url = `https://api.github.com/repos/${syncSource.projectKey}/issues?state=all&per_page=100` +
    (milestone ? '&milestone=' + milestone : '');
  const headers = githubHeaders(credential.token);
  if (milestone && !unassigned) {
    const record = await fetchGithubApi('/repos/' + syncSource.projectKey + '/milestones/' + milestone, credential.token);
    if (String(record?.number) !== milestone) throw new Error('GitHub did not confirm the configured milestone.');
  }
  let issues = await fetchArrayPages(url, headers, cachedPage);
  if (milestone && issues.some(issue => unassigned
    ? issue?.milestone !== null : String(issue?.milestone?.number) !== milestone)) {
    throw new Error('GitHub returned an issue outside the configured milestone.');
  }
  if (syncSource.issueDetails) {
    // Avoid a repository-wide request when every issue reports zero comments.
    const comments = issues.some(issue => issue.comments !== 0)
      ? await fetchArrayPages(`https://api.github.com/repos/${syncSource.projectKey}/issues/comments?per_page=100`, headers, cachedPage)
      : [];
    issues = attachRepositoryComments(issues, comments);
  }
  return withRepositoryMembers(syncSource, issues,
    id => fetchGithubApi('/user/' + id, credential.token));
}

// GET /projects/{id-or-path}/issues?state=all - Gitea shares GitHub's issue shape.
// type=issues: without it Gitea lists pull requests too, which the parser
// would only drop again. Comments as for GitHub: GET .../issues/comments.
export async function fetchGiteaIssues(syncSource, credential) {
  const base = String(syncSource.url || '').replace(/\/+$/, '');
  const url = `${base}/api/v1/repos/${syncSource.projectKey}/issues?state=all&type=issues&limit=100`;
  const headers = { Authorization: `token ${credential.token}` };
  const milestone = syncSource.filterId;
  if (milestone && milestone !== 'none') {
    if (!/^[1-9]\d{0,15}$/.test(milestone)) throw new Error('Invalid milestone ID.');
    const { body: record } = await fetchJson(base + '/api/v1/repos/' + syncSource.projectKey + '/milestones/' + milestone, headers);
    if (String(record?.id) !== milestone) throw new Error('The repository did not confirm the configured milestone.');
  }
  let issues = await fetchArrayPages(url, headers);
  // The remote issue filter takes names and splits on commas. Match the
  // stable milestone ID so renames and punctuation cannot change the scope.
  if (milestone === 'none') {
    if (issues.some(issue => issue?.milestone !== null &&
        !/^[1-9]\d*$/.test(String(issue?.milestone?.id)))) {
      throw new Error('Missing or invalid issue milestone data.');
    }
    issues = issues.filter(issue => issue.milestone === null);
  } else if (milestone) {
    issues = issues.filter(issue => String(issue?.milestone?.id) === milestone);
  }
  if (syncSource.issueDetails) {
    const comments = await fetchArrayPages(`${base}/api/v1/repos/${syncSource.projectKey}/issues/comments?limit=100`, headers);
    issues = attachRepositoryComments(issues, comments);
  }
  return withRepositoryMembers(syncSource, issues,
    async login => (await fetchJson(`${base}/api/v1/users/${encodeURIComponent(login)}`, headers)).body);
}

// GET /projects/{id}/issues - GitLab, project id or URL-encoded path.
export async function fetchGitlabIssues(syncSource, credential) {
  const base = String(syncSource.url || 'https://gitlab.com').replace(/\/+$/, '');
  const project = encodeURIComponent(syncSource.projectKey);
  // In a grain the bridge forwards only whitelisted headers, so PRIVATE-TOKEN
  // would be dropped; GitLab also takes the token as private_token.
  const grain = inGrain();
  const query = grain && credential.token ? `&private_token=${encodeURIComponent(credential.token)}` : '';
  const headers = grain ? {} : { 'PRIVATE-TOKEN': credential.token };
  const milestone = syncSource.filterId;
  const unassigned = milestone === 'none';
  if (milestone && !unassigned && !/^[1-9]\d{0,15}$/.test(milestone)) throw new Error('Invalid GitLab milestone ID.');
  const filter = unassigned ? '&milestone_id=None' : '';
  const scope = milestone && !unassigned ? '/milestones/' + milestone : '';
  const issues = await fetchArrayPages(`${base}/api/v4/projects/${project}${scope}/issues?per_page=100${filter}${query}`, headers);
  if (milestone && issues.some(issue => unassigned
    ? issue?.milestone !== null : String(issue?.milestone?.id) !== milestone)) {
    throw new Error('GitLab returned an issue outside the configured milestone.');
  }
  const readProfile = async id => (await fetchJson(`${base}/api/v4/users/${id}${query ? '?' + query.slice(1) : ''}`, headers)).body;
  if (!syncSource.issueDetails) return withRepositoryMembers(syncSource, issues, readProfile);
  // GitLab has no project-wide notes list: GET .../issues/{iid}/notes, only
  // for the issues that have comments, as Gitea's migration does.
  const withNotes = [];
  for (const issue of issues) {
    if (!issue || !(Number(issue.user_notes_count) > 0) || !Number.isSafeInteger(Number(issue.iid))) {
      withNotes.push(issue);
      continue;
    }
    // eslint-disable-next-line no-await-in-loop
    const notes = await fetchArrayPages(`${base}/api/v4/projects/${project}/issues/${Number(issue.iid)}/notes?per_page=100&sort=asc${query}`, headers);
    withNotes.push({ ...issue, notes });
  }
  return withRepositoryMembers(syncSource, withNotes, readProfile);
}

export async function fetchGitlabIssue(syncSource, credential, iid) {
  if (!Number.isSafeInteger(iid) || iid < 1) throw new Error('Invalid GitLab issue ID.');
  const base = String(syncSource.url || 'https://gitlab.com').replace(/\/+$/, '');
  const project = encodeURIComponent(syncSource.projectKey);
  return (await fetchJson(`${base}/api/v4/projects/${project}/issues/${iid}`, { 'PRIVATE-TOKEN': credential.token })).body;
}

// #2698 write-back: one JSON request to a GitLab project's API, PUT or POST,
// through the same address checks as the reads (no redirects, bounded in time
// and size). Not from a Sandstorm grain: its egress bridge only reads.
export async function gitlabWrite(syncSource, credential, method, path, body) {
  if (inGrain()) throw new Error('Writing back to GitLab is not available in Sandstorm.');
  if (!['PUT', 'POST'].includes(method) || !/^issues\/[1-9][0-9]{0,15}(?:\/notes)?$/.test(path)) throw new Error('Invalid write-back request');
  const base = String(syncSource.url || 'https://gitlab.com').replace(/\/+$/, '');
  const url = `${base}/api/v4/projects/${encodeURIComponent(syncSource.projectKey)}/${path}`;
  return writeSyncJson(url, method, { 'PRIVATE-TOKEN': credential.token }, body);
}

async function writeSyncJson(url, method, auth, body, expectNoContent = false) {
  const origin = new URL(url).origin;
  const headers = { ...auth, 'Content-Type': 'application/json', Accept: 'application/json' };
  const payload = body === undefined ? undefined : JSON.stringify(body);
  let response;
  try {
    response = operatorAllowedHost(url)
      ? await fetch(url, { method, headers, body: payload, redirect: 'error', signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) })
      : await fetchSafe(url, { method, headers: { ...headers, 'Content-Length': String(payload === undefined ? 0 : Buffer.byteLength(payload)) }, body: payload,
        timeoutMs: FETCH_TIMEOUT_MS, totalTimeoutMs: FETCH_TIMEOUT_MS, maxRedirects: 0, maxResponseBytes: MAX_RESPONSE_BYTES,
        recordBlocked: false });
  } catch (error) {
    throw syncFetchError(error);
  }
  if (!response.ok) {
    const error = new Error(`${origin} refused the write-back with HTTP ${response.status}`);
    error.status = response.status;
    throw error;
  }
  if (expectNoContent) {
    if (response.status === 204) return;
    throw new Error(`${origin} did not confirm the issue update`);
  }
  try { return await response.json(); } catch (error) { throw new Error(`${origin} did not answer with JSON`); }
}

export function isJiraCloud(url) {
  return new URL(url).hostname.endsWith('.atlassian.net');
}

export async function updateJiraIssue(source, credential, issue, fields, assertCurrent, timetracking, startDateField, estimateField) {
  if (inGrain()) throw new Error('Writing back to Jira is not available in Sandstorm.');
  if (!/^[1-9]\d{0,19}$/.test(String(issue.id))) throw new Error('Invalid Jira issue ID.');
  const base = String(source.url || '').replace(/\/+$/, '');
  const version = isJiraCloud(base) ? 3 : 2;
  const url = `${base}/rest/api/${version}/issue/${issue.id}`;
  const auth = { Authorization: jiraAuthorization(base, credential) };
  const { isDeepStrictEqual } = require('node:util');
  let skippedStartDate = false;
  let skippedDueDate = false;
  let skippedEnvironment = false;
  let skippedDescription = false;
  let skippedTitle = false;
  let skippedIssueType = false;
  let skippedResolution = false;
  let skippedFixVersions = false;
  let skippedPeople = 0;
  let skippedEstimates = 0;
  const personKey = version === 3 ? 'accountId' : 'name';
  let confirmedIssueType;
  let unconfirmedIssueType = false;
  const personFields = ['assignee', 'reporter'].filter(field => Object.hasOwn(fields, field));
  const wantsResolution = Object.hasOwn(fields, 'resolution');
  const wantsFixVersions = Object.hasOwn(fields, 'fixVersions');
  if (timetracking || (estimateField && Object.hasOwn(fields, estimateField)) || wantsFixVersions || wantsResolution || startDateField || Object.hasOwn(fields, 'duedate') || Object.hasOwn(fields, 'environment') || Object.hasOwn(fields, 'issuetype') || personFields.length) {
    const { body: metadata } = await fetchJson(`${url}/editmeta`, { ...auth, Accept: 'application/json' })
      .catch(error => {
        if ([403, 404].includes(error.status)) return {};
        throw error;
      });
    const timeOperations = metadata?.fields?.timetracking?.operations;
    if (timetracking && (!Array.isArray(timeOperations) || !timeOperations.includes('edit'))) {
      skippedEstimates += Object.keys(timetracking).length;
      timetracking = undefined;
    }
    const estimate = metadata?.fields?.[estimateField];
    if (estimateField && Object.hasOwn(fields, estimateField) &&
        (estimate?.schema?.type !== 'number' || !Array.isArray(estimate.operations) ||
          !estimate.operations.includes('set') || (fields[estimateField] === null && estimate.required !== false))) {
      fields = { ...fields };
      delete fields[estimateField];
      skippedEstimates += 1;
    }
    if (wantsFixVersions) {
      const field = metadata?.fields?.fixVersions;
      const versions = fields.fixVersions;
      const attached = new Set((Array.isArray(issue.fields?.fixVersions) ? issue.fields.fixVersions : [])
        .map(row => String(row?.id ?? '')));
      const allowed = new Set((Array.isArray(field?.allowedValues) ? field.allowedValues : [])
        .filter(row => row?.archived !== true).map(row => String(row?.id ?? '')));
      if (!Array.isArray(field?.operations) || !field.operations.includes('set') || !Array.isArray(versions) ||
          (!versions.length && field.required !== false) || versions.some(row =>
            !/^[1-9]\d{0,15}$/.test(row?.id) || (!attached.has(row.id) && !allowed.has(row.id)))) {
        fields = { ...fields };
        delete fields.fixVersions;
        skippedFixVersions = true;
      }
    }
    const date = metadata?.fields?.[startDateField];
    if (startDateField && (date?.schema?.type !== 'date' || !Array.isArray(date.operations) ||
        !date.operations.includes('set') || (fields[startDateField] === null && date.required !== false))) {
      fields = { ...fields };
      delete fields[startDateField];
      skippedStartDate = true;
    }
    const due = metadata?.fields?.duedate;
    if (Object.hasOwn(fields, 'duedate') && (due?.schema?.type !== 'date' || !Array.isArray(due.operations) ||
        !due.operations.includes('set') || (fields.duedate === null && due.required !== false))) {
      fields = { ...fields };
      delete fields.duedate;
      skippedDueDate = true;
    }
    const environment = metadata?.fields?.environment;
    if (Object.hasOwn(fields, 'environment') && (!Array.isArray(environment?.operations) ||
        !environment.operations.includes('set') || (fields.environment === null && environment.required !== false))) {
      fields = { ...fields };
      delete fields.environment;
      skippedEnvironment = true;
    }
    if (Object.hasOwn(fields, 'issuetype')) {
      const { jiraIssueTypeChange } = require('/models/lib/jiraIssueType');
      const issueType = jiraIssueTypeChange(issue.fields?.issuetype, fields.issuetype, metadata?.fields?.issuetype);
      fields = { ...fields };
      if (issueType) fields.issuetype = issueType;
      else {
        delete fields.issuetype;
        skippedIssueType = true;
      }
    }
    if (wantsResolution) {
      const { jiraResolutionOption, validJiraResolution } = require('/models/lib/jiraSyncTextFields');
      const resolution = metadata?.fields?.resolution;
      // Changing whether an issue is resolved belongs to its Jira workflow.
      const option = !Object.hasOwn(fields, 'issuetype') && validJiraResolution(issue.fields?.resolution?.name) &&
        Array.isArray(resolution?.operations) && resolution.operations.includes('set') &&
        jiraResolutionOption(fields.resolution, resolution.allowedValues);
      fields = { ...fields };
      if (option) fields.resolution = option;
      else {
        delete fields.resolution;
        skippedResolution = true;
      }
    }
    if (personFields.length) fields = { ...fields };
    for (const field of personFields) {
      const value = jiraPersonUpdate(fields[field], personKey, metadata?.fields?.[field]);
      if (value !== undefined) fields[field] = value;
      else {
        delete fields[field];
        skippedPeople++;
      }
    }
  }
  const result = updated => ({ updated, skippedStartDate,
    ...(skippedDueDate ? { skippedDueDate } : {}),
    ...(skippedDescription ? { skippedDescription } : {}),
    ...(skippedTitle ? { skippedTitle } : {}),
    ...(confirmedIssueType ? { confirmedIssueType } : {}), ...(unconfirmedIssueType ? { unconfirmedIssueType } : {}),
    ...(skippedEnvironment ? { skippedEnvironment } : {}), ...(skippedIssueType ? { skippedIssueType } : {}),
    ...(skippedPeople ? { skippedPeople } : {}), ...(skippedResolution ? { skippedResolution } : {}),
    ...(skippedFixVersions ? { skippedFixVersions } : {}),
    ...(skippedEstimates ? { skippedEstimates } : {}) });
  if (!Object.keys(fields).length && !timetracking) return result(false);
  const selected = Object.keys(fields);
  const sameRichText = (actual, expected) => sameJiraRichText(actual, expected, version === 3, isDeepStrictEqual);
  const requested = [...selected, ...(timetracking ? ['timetracking'] : []), 'project'];
  const { body: current } = await fetchJson(`${url}?fields=${requested.join(',')}`, { ...auth, Accept: 'application/json' });
  const sameCurrentValue = field => {
    const actual = current.fields[field];
    const expected = issue.fields?.[field];
    return field === 'description' || field === 'environment'
      ? sameRichText(actual, expected) : isDeepStrictEqual(actual, expected);
  };
  if (String(current?.id) !== String(issue.id) || current.key !== issue.key) return result(false);
  if (source.projectKey && Object.hasOwn(current.fields || {}, 'project')) {
    const currentProjectKey = current.fields.project?.key;
    if (typeof currentProjectKey !== 'string' || currentProjectKey.toUpperCase() !== source.projectKey.toUpperCase()) {
      return result(false);
    }
  }
  const changedFields = selected.filter(field => !Object.hasOwn(current.fields || {}, field) || !sameCurrentValue(field));
  if (changedFields.includes('issuetype')) {
    skippedIssueType = true;
    unconfirmedIssueType = true;
    return result(false);
  }
  if (changedFields.length) {
    const independentlySkipped = [startDateField, 'duedate', estimateField, 'description',
      'environment', 'summary', 'fixVersions', 'resolution', ...personFields];
    if (changedFields.some(field => !independentlySkipped.includes(field))) return result(false);
    fields = { ...fields };
    for (const field of changedFields) {
      delete fields[field];
      if (field === 'duedate') skippedDueDate = true;
      else if (field === 'description') skippedDescription = true;
      else if (field === 'environment') skippedEnvironment = true;
      else if (field === 'summary') skippedTitle = true;
      else if (field === 'fixVersions') skippedFixVersions = true;
      else if (field === 'resolution') skippedResolution = true;
      else if (field === estimateField) skippedEstimates += 1;
      else if (personFields.includes(field)) skippedPeople += 1;
      else skippedStartDate = true;
    }
  }
  if (timetracking) {
    const previous = issue.fields?.timetracking;
    const latest = current.fields?.timetracking;
    const eligible = Object.entries(timetracking).filter(([field]) => {
      const seconds = field + 'Seconds';
      return Object.hasOwn(previous || {}, seconds) && Object.hasOwn(latest || {}, seconds) && latest[seconds] === previous[seconds];
    });
    skippedEstimates += Object.keys(timetracking).length - eligible.length;
    timetracking = eligible.length ? Object.fromEntries(eligible) : undefined;
  }
  if (!Object.keys(fields).length && !timetracking) return result(false);
  if (!await assertCurrent()) return result(false);
  try {
    await writeSyncJson(url, 'PUT', auth, {
      ...(Object.keys(fields).length ? { fields } : {}),
      ...(timetracking ? { update: { timetracking: [{ edit: timetracking }] } } : {}),
    }, true);
  } catch (error) {
    if (![400, 409, 422].includes(error.status)) throw error;
    return { ...result(false), rejectedStatus: error.status };
  }
  const confirmFields = ['summary', 'issuetype', 'resolution', 'duedate', startDateField, 'description', 'environment', 'fixVersions', estimateField, ...personFields]
    .filter(field => field && Object.hasOwn(fields, field));
  if (timetracking) confirmFields.push('timetracking');
  if (confirmFields.length) {
    const saved = await fetchJson(`${url}?fields=${[...confirmFields, 'project'].join(',')}`, { ...auth, Accept: 'application/json' })
      .then(result => result.body).catch(() => undefined);
    const sameIssue = String(saved?.id) === String(issue.id) && saved.key === issue.key &&
      saved.fields?.project?.key?.toUpperCase() === source.projectKey?.toUpperCase();
    if (fields.issuetype) {
      if (sameIssue && saved.fields?.issuetype?.id === fields.issuetype.id) confirmedIssueType = fields.issuetype.id;
      else {
        skippedIssueType = true;
        unconfirmedIssueType = true;
      }
    }
    if (fields.resolution && (!sameIssue || saved.fields?.resolution?.id !== fields.resolution.id)) skippedResolution = true;
    if (Object.hasOwn(fields, 'duedate') && (!sameIssue || saved.fields?.duedate !== fields.duedate)) skippedDueDate = true;
    if (startDateField && Object.hasOwn(fields, startDateField) && (!sameIssue || saved.fields?.[startDateField] !== fields[startDateField])) {
      skippedStartDate = true;
    }
    if (Object.hasOwn(fields, 'summary') && (!sameIssue || saved.fields?.summary !== fields.summary)) {
      skippedTitle = true;
    }
    if (Object.hasOwn(fields, 'description') && (!sameIssue || !sameRichText(saved.fields?.description, fields.description))) {
      skippedDescription = true;
    }
    if (Object.hasOwn(fields, 'environment') && (!sameIssue || !sameRichText(saved.fields?.environment, fields.environment))) {
      skippedEnvironment = true;
    }
    if (Object.hasOwn(fields, 'fixVersions')) {
      const actual = saved?.fields?.fixVersions;
      const expected = fields.fixVersions.map(version => version.id).sort();
      skippedFixVersions = !sameIssue || !Array.isArray(actual) ||
        !isDeepStrictEqual(actual.map(version => String(version?.id ?? '')).sort(), expected);
    }
    if (estimateField && Object.hasOwn(fields, estimateField) &&
        (!sameIssue || saved.fields?.[estimateField] !== fields[estimateField])) skippedEstimates += 1;
    for (const [field, duration] of Object.entries(timetracking || {})) {
      const expectedSeconds = Number.parseInt(duration, 10) * 60;
      if (!sameIssue || saved.fields?.timetracking?.[field + 'Seconds'] !== expectedSeconds) skippedEstimates += 1;
    }
    for (const field of personFields) {
      if (!Object.hasOwn(fields, field)) continue;
      const expected = fields[field];
      const actual = saved?.fields?.[field];
      if (!sameIssue || (expected === null ? actual !== null : actual?.[personKey] !== expected[personKey])) skippedPeople += 1;
    }
  }
  return result(true);
}

export async function moveJiraIssueSprint(source, credential, issue, fieldId, { expected, desired }, catalog, stillCurrent) {
  if (inGrain()) throw new Error('Writing back to Jira is not available in Sandstorm.');
  if (!/^[1-9]\d{0,19}$/.test(String(issue.id)) || !/^customfield_\d{1,20}$/.test(fieldId) ||
      [expected, desired].some(id => id !== '' && !/^[1-9]\d{0,15}$/.test(id))) {
    throw new Error('Invalid Jira sprint or issue identity.');
  }
  const { jiraOpenSprintId } = require('/models/lib/listSyncWriteBack');
  const base = source.url.replace(/\/+$/, '');
  const version = isJiraCloud(base) ? 3 : 2;
  const readUrl = base + '/rest/api/' + version + '/issue/' + issue.id + '?fields=project,' + fieldId;
  const auth = { Authorization: jiraAuthorization(base, credential), Accept: 'application/json' };
  const matches = async sprintId => {
    const { body } = await fetchJson(readUrl, auth);
    return String(body?.id) === String(issue.id) && body.key === issue.key &&
      body.fields?.project?.key?.toUpperCase() === source.projectKey?.toUpperCase() &&
      jiraOpenSprintId(body.fields, fieldId, catalog) === sprintId;
  };
  if (!await matches(expected) || !await stillCurrent()) return { attempted: false };
  const path = desired ? '/rest/agile/1.0/sprint/' + desired + '/issue' : '/rest/agile/1.0/backlog/issue';
  try {
    await writeSyncJson(base + path, 'POST', auth, { issues: [String(issue.id)] }, true);
  } catch (error) {
    if (![400, 409, 422].includes(error.status)) throw error;
    return { attempted: true, warning: `Jira refused the sprint edit for issue ${issue.id} with HTTP ${error.status}.` };
  }
  if (!await matches(desired)) {
    return { attempted: true, warning: `Jira did not confirm the sprint edit for issue ${issue.id}.` };
  }
  return { attempted: true, confirmed: true };
}

export async function updateJiraCatalogSprint(source, credential, row, { before, fields }, stillCurrent) {
  if (inGrain()) throw new Error('Catalog write-back is not available in Sandstorm.');
  const id = String(row.id);
  if (!/^[1-9]\d{0,15}$/.test(id) || !Number.isSafeInteger(row.originBoardId) || row.originBoardId < 1 ||
      row.state !== 'future' || !Object.keys(fields).length ||
      Object.keys(fields).some(field => !Object.hasOwn(JIRA_SPRINT_FIELDS, field) || typeof fields[field] !== 'string')) return false;
  const base = source.url.replace(/\/+$/, '');
  const auth = { Authorization: jiraAuthorization(base, credential), Accept: 'application/json' };
  const url = `${base}/rest/agile/1.0/sprint/${id}`;
  const matches = (item, expected) => {
    if (String(item?.id) !== id || item.originBoardId !== row.originBoardId || item.state !== 'future') return false;
    const values = jiraSprintCatalogValues(item);
    return Object.entries(expected).every(([field, value]) => values[field] === value);
  };
  const { body: current } = await fetchJson(url, auth);
  if (!matches(current, before) || !catalogDateRangeValid(jiraSprintCatalogValues(current), fields) ||
      !await stillCurrent()) return false;
  const payload = Object.fromEntries(Object.entries(fields).map(([field, value]) => [JIRA_SPRINT_FIELDS[field], value]));
  const saved = await writeSyncJson(url, 'POST', auth, payload);
  if (!matches(saved, fields)) {
    const error = new Error('Jira did not confirm the sprint update.');
    error.code = 'catalog-sprint-unconfirmed';
    throw error;
  }
  return true;
}

export async function updateSyncCatalogVersion(source, credential, row, { before, fields }, projectId, stillCurrent) {
  if (inGrain()) throw new Error('Catalog write-back is not available in Sandstorm.');
  const id = String(row.id);
  if (!/^[1-9]\d{0,15}$/.test(id)) return false;
  const jira = source.type === 'jira';
  const base = source.url.replace(/\/+$/, '');
  const owner = item => jira ? item.projectId ?? item.project
    : /^\/api\/v3\/(?:workspaces|projects)\/([1-9]\d*)$/.exec(item._links?.definingProject?.href)?.[1];
  const expectedOwner = String(owner(row) ?? '');
  if (!jira && (!expectedOwner || expectedOwner !== String(projectId))) return false;
  const auth = { Authorization: jira ? jiraAuthorization(base, credential)
    : 'Basic ' + Buffer.from('apikey:' + credential.token).toString('base64'), Accept: 'application/json' };
  const path = jira ? '/rest/api/' + (isJiraCloud(base) ? 3 : 2) + '/version/' + id : '/api/v3/versions/' + id;
  const url = base + path;
  const dateKeys = Object.entries(CATALOG_DATE_KEYS[source.type]);
  const payload = {
    ...Object.fromEntries(dateKeys.filter(([field]) => Object.hasOwn(fields, field))
      .map(([field, key]) => [key, fields[field]])),
    ...(fields.name === undefined ? {} : { name: fields.name }),
    ...(fields.notes === undefined ? {} : { description: jira ? fields.notes : { raw: fields.notes } }),
    ...(fields.jiraArchived === undefined ? {} : { archived: fields.jiraArchived }),
    ...(fields.openProjectVersionSharing === undefined ? {} : { sharing: fields.openProjectVersionSharing }),
    ...(fields.openProjectVersionLocked === undefined ? {} : { status: fields.openProjectVersionLocked ? 'locked' : 'open' }),
    ...(fields.state === undefined ? {} : jira ? { released: fields.state === 'released' }
      : { status: fields.state === 'released' ? 'closed' : 'open' }),
  };
  const matchesFields = (item, expected) =>
    (expected.name === undefined || item?.name?.trim() === expected.name) &&
    (expected.notes === undefined || catalogReleaseNotes(source.type, item) === expected.notes) &&
    (expected.state === undefined || catalogReleaseState(source.type, item) === expected.state) &&
    ['jiraArchived', 'openProjectVersionLocked', 'openProjectVersionSharing'].every(field =>
      !Object.hasOwn(expected, field) || catalogReleaseProviderMetadata(source.type, item)[field] === expected[field]) &&
    dateKeys.every(([field]) => !Object.hasOwn(expected, field) ||
      catalogReleaseDates(source.type, item)[field] === expected[field]);
  const matches = (item, expected) => String(item?.id) === id && matchesFields(item, expected) &&
    (!expectedOwner || String(owner(item) ?? '') === expectedOwner);
  if (!jira) {
    const form = await writeSyncJson(url + '/form', 'POST', auth, payload);
    if (form?._type !== 'Form' || Object.keys(form._embedded?.validationErrors || {}).length ||
        !matchesFields(form._embedded?.payload, fields)) return false;
  }
  const { body: current } = await fetchJson(url, auth);
  if (!matches(current, before) || !catalogDateRangeValid(catalogReleaseDates(source.type, current), fields) ||
      !await stillCurrent()) return false;
  const saved = await writeSyncJson(url, jira ? 'PUT' : 'PATCH', auth, payload);
  if (!matches(saved, fields)) {
    const error = new Error('The provider did not confirm the release catalog update.');
    error.code = 'catalog-version-unconfirmed';
    throw error;
  }
  return true;
}

export async function transitionJiraIssue(source, credential, issue, name, stillCurrent, resolution, issueTypeId) {
  if (inGrain()) throw new Error('Writing back to Jira is not available in Sandstorm.');
  const id = String(issue?.id);
  if (source.statusId || source.filterId || !/^[1-9]\d{0,19}$/.test(id)) return { status: false, resolution: false };

  const base = source.url.replace(/\/+$/, '');
  const issuePath = `/rest/api/${isJiraCloud(base) ? 3 : 2}/issue/${id}`;
  const auth = { Authorization: jiraAuthorization(base, credential), Accept: 'application/json' };
  const get = async path => (await fetchJson(base + path, auth)).body;
  if (issueTypeId && issueTypeId !== issue.fields?.issuetype?.id) {
    const saved = await get(issuePath + '?fields=status,project,issuetype' + (resolution !== undefined ? ',resolution' : ''));
    const status = saved?.fields?.status;
    if (String(saved?.id) !== id || saved.key !== issue.key ||
        saved.fields?.project?.key?.toUpperCase() !== source.projectKey?.toUpperCase() ||
        saved.fields?.issuetype?.id !== issueTypeId || !/^[1-9]\d{0,19}$/.test(String(status?.id))) {
      return { status: false, resolution: false };
    }
    if (status.name === name && await stillCurrent()) {
      const currentResolution = saved.fields.resolution;
      return { status: true, resolution: resolution === null ? currentResolution === null :
        typeof resolution === 'string' && currentResolution?.name?.toLowerCase() === resolution.toLowerCase() };
    }
    if (String(status.id) !== String(issue.fields?.status?.id) || status.name !== issue.fields?.status?.name) {
      return { status: false, resolution: false };
    }
  }
  return applyJiraStatusTransition({
    get,
    post: (path, body) => writeSyncJson(base + path, 'POST', auth, body, true),
    issuePath, projectKey: source.projectKey, issue, name, stillCurrent, resolution, requireCurrentResolution: true, issueTypeId,
  }).catch(error => {
    if (error.code !== 'jira-transition-unconfirmed') throw error;
    return { status: false, resolution: false };
  });
}

export async function updateJiraIssuePriority(source, credential, issue, name, assertCurrent) {
  if (inGrain()) throw new Error('Writing back to Jira is not available in Sandstorm.');
  if (!/^[1-9]\d{0,19}$/.test(String(issue.id))) throw new Error('Invalid Jira issue ID.');
  const base = source.url.replace(/\/+$/, '');
  const url = `${base}/rest/api/${isJiraCloud(base) ? 3 : 2}/issue/${issue.id}`;
  const auth = { Authorization: jiraAuthorization(base, credential) };
  const headers = { ...auth, Accept: 'application/json' };
  const { body: metadata } = await fetchJson(`${url}/editmeta`, headers);
  const priority = metadata?.fields?.priority;
  if (!Array.isArray(priority?.operations) || !priority.operations.includes('set')) return undefined;
  const { jiraPriorityId, jiraOptionWriteBackIds } = require('/models/lib/jiraLabelWriteBack');
  let id;
  if (name === null) {
    if (priority.required !== false) return undefined;
  } else {
    const matches = jiraOptionWriteBackIds([name], priority.allowedValues, []);
    if (!matches) return undefined;
    [id] = matches;
  }
  const { body: current } = await fetchJson(`${url}?fields=priority,project`, headers);
  if (String(current?.id) !== String(issue.id) || current.key !== issue.key ||
      current.fields?.project?.key?.toUpperCase() !== source.projectKey.toUpperCase() ||
      jiraPriorityId(current.fields?.priority) !== jiraPriorityId(issue.fields?.priority) ||
      !await assertCurrent()) return undefined;
  await writeSyncJson(url, 'PUT', auth, { fields: { priority: id ? { id } : null } }, true);
  const saved = await fetchJson(`${url}?fields=priority,project`, headers)
    .then(result => result.body).catch(() => undefined);
  const expected = id || 'none';
  if (String(saved?.id) !== String(issue.id) || saved.key !== issue.key ||
      saved.fields?.project?.key?.toUpperCase() !== source.projectKey.toUpperCase() ||
      jiraPriorityId(saved.fields?.priority) !== expected) return undefined;
  return expected;
}

export async function updateJiraIssueOptions(source, credential, issue, optionChanges, assertCurrent) {
  if (inGrain()) throw new Error('Writing back to Jira is not available in Sandstorm.');
  if (!/^[1-9]\d{0,19}$/.test(String(issue.id))) throw new Error('Invalid Jira issue ID.');
  const base = source.url.replace(/\/+$/, '');
  const url = `${base}/rest/api/${isJiraCloud(base) ? 3 : 2}/issue/${issue.id}`;
  const auth = { Authorization: jiraAuthorization(base, credential) };
  const headers = { ...auth, Accept: 'application/json' };
  const { body: metadata } = await fetchJson(`${url}/editmeta`, headers);
  const { JIRA_OPTION_MARKERS, jiraOptionIds, jiraOptionWriteBackIds } = require('/models/lib/jiraLabelWriteBack');
  const optionIds = {};
  const skippedOptions = [];
  for (const [field, names] of Object.entries(optionChanges)) {
    if (!Object.hasOwn(JIRA_OPTION_MARKERS, field)) continue;
    const spec = metadata?.fields?.[field];
    const attached = issue.fields[field];
    const ids = jiraOptionWriteBackIds(names, spec?.allowedValues, attached);
    const removesRemoteOption = attached.some(option => !names.includes(option.name.trim().toLowerCase()));
    if (ids && Array.isArray(spec?.operations) && spec.operations.includes('set') && (names.length || spec.required === false)) {
      optionIds[field] = ids;
    } else if (ids || removesRemoteOption) {
      skippedOptions.push(field);
    }
  }
  const candidateFields = Object.keys(optionIds);
  if (!candidateFields.length) return { optionIds, skippedOptions };
  const { body: current } = await fetchJson(`${url}?fields=${['project', ...candidateFields].join(',')}`, headers);
  if (String(current?.id) !== String(issue.id) || current.key !== issue.key ||
      current.fields?.project?.key?.toUpperCase() !== source.projectKey.toUpperCase()) {
    return { optionIds: {}, skippedOptions: [...skippedOptions, ...candidateFields] };
  }
  for (const field of candidateFields) {
    if (JSON.stringify(jiraOptionIds(current.fields[field])) !== JSON.stringify(jiraOptionIds(issue.fields[field]))) {
      delete optionIds[field];
      skippedOptions.push(field);
    }
  }
  const writtenFields = Object.keys(optionIds);
  if (!writtenFields.length) return { optionIds, skippedOptions };
  if (!await assertCurrent()) return { optionIds: {}, skippedOptions: [...skippedOptions, ...writtenFields] };
  const fields = Object.fromEntries(Object.entries(optionIds).map(([field, ids]) => [field, ids.map(id => ({ id }))]));
  await writeSyncJson(url, 'PUT', auth, { fields }, true);
  const saved = await fetchJson(`${url}?fields=${['project', ...writtenFields].join(',')}`, headers)
    .then(result => result.body).catch(() => undefined);
  const sameIssue = String(saved?.id) === String(issue.id) && saved.key === issue.key &&
    saved.fields?.project?.key?.toUpperCase() === source.projectKey.toUpperCase();
  for (const field of writtenFields) {
    if (!sameIssue || JSON.stringify(jiraOptionIds(saved.fields[field])) !== JSON.stringify(optionIds[field])) {
      delete optionIds[field];
      skippedOptions.push(field);
    }
  }
  return { optionIds, skippedOptions };
}

export async function updateJiraIssueLabels(source, credential, issue, operations, assertCurrent) {
  if (inGrain()) throw new Error('Writing back to Jira is not available in Sandstorm.');
  if (!/^[1-9]\d{0,19}$/.test(String(issue.id))) throw new Error('Invalid Jira issue ID.');
  const base = source.url.replace(/\/+$/, '');
  const url = `${base}/rest/api/${isJiraCloud(base) ? 3 : 2}/issue/${issue.id}`;
  const auth = { Authorization: jiraAuthorization(base, credential) };
  const readLabels = async () => {
    const { body: row } = await fetchJson(`${url}?fields=labels,project`, { ...auth, Accept: 'application/json' });
    const labels = row?.fields?.labels;
    if (String(row?.id) !== String(issue.id) || row.key !== issue.key ||
        row.fields?.project?.key?.toUpperCase() !== source.projectKey.toUpperCase() ||
        !Array.isArray(labels) || labels.some(label => typeof label !== 'string')) return undefined;
    return labels;
  };
  const current = await readLabels();
  if (!current) return false;
  const labels = new Set(current);
  const remaining = operations.filter(op => op.add ? !labels.has(op.add) : labels.has(op.remove));
  if (!await assertCurrent(current)) return false;
  if (!remaining.length) return true;
  await writeSyncJson(url, 'PUT', auth, { update: { labels: remaining } }, true);
  const saved = await readLabels().catch(() => undefined);
  const { jiraLabelsReflectWriteBack } = require('/models/lib/jiraLabelWriteBack');
  return !!saved && jiraLabelsReflectWriteBack(saved, operations);
}

export async function addJiraIssueComment(source, credential, issue, body, claim, deliveryId) {
  if (inGrain()) throw new Error('Writing back to Jira is not available in Sandstorm.');
  if (!/^[1-9]\d{0,19}$/.test(String(issue.id))) throw new Error('Invalid Jira issue ID.');
  const base = String(source.url || '').replace(/\/+$/, '');
  const version = isJiraCloud(base) ? 3 : 2;
  const url = `${base}/rest/api/${version}/issue/${issue.id}`;
  const auth = { Authorization: jiraAuthorization(base, credential) };
  const { body: current } = await fetchJson(`${url}?fields=project,security`, { ...auth, Accept: 'application/json' });
  if (String(current?.id) !== String(issue.id) || current.key !== issue.key ||
      current.fields?.project?.key?.toUpperCase() !== source.projectKey.toUpperCase() || current.fields.security !== null) return null;
  if (!await claim()) return null;
  const { JIRA_DELIVERY_PROPERTY } = require('/models/lib/jiraCommentDelivery');
  const properties = version === 3 && deliveryId ? [{ key: JIRA_DELIVERY_PROPERTY, value: { id: deliveryId } }] : undefined;
  const comment = await writeSyncJson(`${url}/comment`, 'POST', auth, { body, ...(properties ? { properties } : {}) });
  if (typeof comment?.id !== 'string' || !/^[1-9]\d{0,19}$/.test(comment.id)) throw new Error('Jira did not confirm the comment.');
  return `jira:${comment.id}`;
}

export async function updateJiraIssueComment(source, credential, issue, sentId, previousBody, body, assertCurrent, { serviceRequest = false } = {}) {
  if (inGrain()) throw new Error('Writing back to Jira is not available in Sandstorm.');
  const id = String(issue?.id);
  const remoteId = typeof sentId === 'string' && /^jira:([1-9]\d{0,19})$/.exec(sentId)?.[1];
  if (!/^[1-9]\d{0,19}$/.test(id) || !remoteId) throw new Error('Invalid Jira comment identity.');
  const base = source.url.replace(/\/+$/, '');
  const cloud = isJiraCloud(base);
  const issueUrl = `${base}/rest/api/${cloud ? 3 : 2}/issue/${id}`;
  const auth = { Authorization: jiraAuthorization(base, credential) };
  const headers = { ...auth, Accept: 'application/json' };
  const { body: target } = await fetchJson(`${issueUrl}?fields=project,security`, headers);
  if (String(target?.id) !== id || target.key !== issue.key || target.fields?.security !== null ||
      target.fields?.project?.key?.toUpperCase() !== source.projectKey.toUpperCase()) return false;
  const url = `${issueUrl}/comment/${remoteId}`;
  // The Jira platform exposes the edit endpoint. For service requests,
  // confirm visibility through the customer request API independently.
  const confirmPublicRequestComment = async () => {
    const { body: reply } = await fetchJson(`${base}/rest/servicedeskapi/request/${id}/comment/${remoteId}`, headers);
    return String(reply?.id) === remoteId && reply.public === true && jiraCommentHasNoKnownRestriction(reply);
  };
  if (serviceRequest && !await confirmPublicRequestComment()) return false;
  const { body: current } = await fetchJson(url, headers);
  const isPublicComment = value => String(value?.id) === remoteId && jiraCommentHasNoKnownRestriction(value);
  if (!isPublicComment(current)) return false;
  const { isDeepStrictEqual } = require('node:util');
  const sameBody = (actual, expected) => sameJiraRichText(actual, expected, cloud, isDeepStrictEqual);
  if (sameBody(current.body, body)) return true;
  if (!sameBody(current.body, previousBody)) throw new Error('The Jira comment changed since it was sent.');
  if (!await assertCurrent()) return false;
  const confirmed = await writeSyncJson(url, 'PUT', auth, { body });
  if (!isPublicComment(confirmed) || !sameBody(confirmed.body, body) ||
      (serviceRequest && !await confirmPublicRequestComment())) {
    throw new Error('Jira did not confirm the comment edit.');
  }
  return true;
}

export async function addJiraServiceRequestComment(source, credential, issue, body, claim) {
  if (inGrain()) throw new Error('Writing back to Jira is not available in Sandstorm.');
  const id = String(issue?.id);
  if (!/^[1-9]\d{0,19}$/.test(id)) throw new Error('Invalid Jira request ID.');
  const base = source.url.replace(/\/+$/, '');
  const version = isJiraCloud(base) ? 3 : 2;
  const auth = { Authorization: jiraAuthorization(base, credential) };
  const headers = { ...auth, Accept: 'application/json' };
  const issueUrl = `${base}/rest/api/${version}/issue/${id}?fields=project,security`;
  const { body: current } = await fetchJson(issueUrl, headers);
  if (String(current?.id) !== id || current.key !== issue.key || current.fields?.security !== null ||
      current.fields?.project?.key?.toUpperCase() !== source.projectKey.toUpperCase()) return null;

  const requestUrl = `${base}/rest/servicedeskapi/request/${id}`;
  const { body: request } = await fetchJson(requestUrl, headers);
  if (String(request?.issueId) !== id || request.issueKey !== issue.key || !await claim()) return null;
  const comment = await writeSyncJson(`${requestUrl}/comment`, 'POST', auth, { body, public: true });
  if (comment?.public !== true || !jiraCommentHasNoKnownRestriction(comment) || comment.body !== body ||
      typeof comment.id !== 'string' || !/^[1-9]\d{0,19}$/.test(comment.id)) {
    throw new Error('Jira Service Management did not confirm the public comment.');
  }
  return `jira:${comment.id}`;
}

function openProjectWriteBackProjectId(item, base) {
  const path = openProjectResourcePath(item?._links?.project?.href, base);
  return /^\/api\/v3\/(?:projects|workspaces)\/([1-9]\d{0,15})$/.exec(path)?.[1];
}

export async function addOpenProjectComment(source, credential, item, text, claim) {
  if (inGrain()) throw new Error('Writing back to OpenProject is not available in Sandstorm.');
  if (!Number.isSafeInteger(item?.id) || item.id < 1) throw new Error('Invalid OpenProject work package ID.');
  const base = source.url.replace(/\/+$/, '');
  const projectId = openProjectWriteBackProjectId(item, base);
  if (!projectId) return null;
  validateOpenProjectWorkPackageIdentity(item, base);
  const url = `${base}/api/v3/work_packages/${item.id}`;
  const auth = { Authorization: `Basic ${Buffer.from(`apikey:${credential.token}`).toString('base64')}` };
  const { body: current } = await fetchJson(url, { ...auth, Accept: 'application/hal+json' });
  if (current?.id !== item.id || openProjectWriteBackProjectId(current, base) !== projectId) return null;
  validateOpenProjectWorkPackageIdentity(current, base);
  if (!await claim()) return null;
  const comment = await writeSyncJson(`${url}/activities`, 'POST', auth, { comment: { raw: text } });
  if (!confirmsOpenProjectComment(comment, text, base, item.id)) {
    throw new Error('OpenProject did not confirm the comment.');
  }
  return String(comment.id);
}

export async function addOpenProjectTimeEntry(source, credential, item, entry, activityId, claim) {
  if (inGrain()) throw new Error('Writing back to OpenProject is not available in Sandstorm.');
  const { openProjectTimeEntryPayload, confirmedOpenProjectTimeEntry } = require('/models/lib/openProjectTimeEntryWriteBack');
  const payload = openProjectTimeEntryPayload(entry, source.openProjectTimeSince, item?.id, activityId);
  if (!payload) return null;
  const base = source.url.replace(/\/+$/, '');
  const servicePath = new URL(base).pathname.replace(/\/+$/, '');
  const projectId = openProjectWriteBackProjectId(item, base);
  if (!projectId) return null;
  validateOpenProjectWorkPackageIdentity(item, base);
  const auth = { Authorization: `Basic ${Buffer.from(`apikey:${credential.token}`).toString('base64')}` };
  const { body: current } = await fetchJson(`${base}/api/v3/work_packages/${item.id}`, { ...auth, Accept: 'application/hal+json' });
  if (current?.id !== item.id || openProjectWriteBackProjectId(current, base) !== projectId) return null;
  validateOpenProjectWorkPackageIdentity(current, base);
  if (!await claim()) return null;
  const saved = await writeSyncJson(`${base}/api/v3/time_entries`, 'POST', auth, payload);
  if (saved?._links?.project?.href !== undefined && openProjectWriteBackProjectId(saved, base) !== projectId) {
    throw new Error('OpenProject did not confirm the time entry project.');
  }
  return confirmedOpenProjectTimeEntry(normalizeOpenProjectTimeEntryLinks(saved, servicePath, base), payload);
}

async function readDeliveredOpenProjectTimeEntry(source, credential, item, entry) {
  if (inGrain()) throw new Error('Writing back to OpenProject is not available in Sandstorm.');
  const { deliveredOpenProjectTimeEntryPayload } = require('/models/lib/openProjectTimeEntryWriteBack');
  const remoteId = entry.openProjectSentTimeEntryId;
  if (typeof remoteId !== 'string' || !/^[1-9]\d{0,15}$/.test(remoteId) ||
      !Number.isSafeInteger(Number(remoteId)) || entry.openProjectTimeWorkPackageId !== String(item?.id)) {
    throw new Error('Invalid OpenProject time entry identity.');
  }
  const payload = deliveredOpenProjectTimeEntryPayload(entry, item.id);
  if (!payload) throw new Error('The original OpenProject time entry could not be verified.');
  const base = source.url.replace(/\/+$/, '');
  const servicePath = new URL(base).pathname.replace(/\/+$/, '');
  const projectId = openProjectWriteBackProjectId(item, base);
  if (!projectId) throw new Error('Invalid OpenProject work package project.');
  validateOpenProjectWorkPackageIdentity(item, base);
  const auth = { Authorization: `Basic ${Buffer.from(`apikey:${credential.token}`).toString('base64')}` };
  const path = `/api/v3/time_entries/${remoteId}`;
  const { body } = await fetchJson(base + path, { ...auth, Accept: 'application/hal+json' });
  const current = normalizeOpenProjectTimeEntryLinks(body, servicePath, base);
  if (String(current?.id) !== remoteId || openProjectWriteBackProjectId(current, base) !== projectId) {
    throw new Error('The OpenProject time entry changed since it was sent.');
  }
  return { current, payload, path, url: base + path, auth, projectId, servicePath, base };
}

export async function removeOpenProjectTimeEntry(source, credential, item, entry, assertCurrent) {
  const { current, payload, path, url, auth } = await readDeliveredOpenProjectTimeEntry(source, credential, item, entry);
  const { matchesOpenProjectTimeEntry } = require('/models/lib/openProjectTimeEntryWriteBack');
  if (!matchesOpenProjectTimeEntry(current, payload)) throw new Error('The OpenProject time entry changed since it was sent.');
  if (current._links?.delete?.href !== path || current._links.delete.method?.toLowerCase() !== 'delete') {
    throw new Error('OpenProject does not allow removal of this time entry.');
  }
  if (!await assertCurrent()) return false;
  await writeSyncJson(url, 'DELETE', auth, undefined, true);
  return true;
}

export async function updateOpenProjectTimeEntry(source, credential, item, entry, assertCurrent) {
  const { current, payload, path, url, auth, projectId, servicePath, base } = await readDeliveredOpenProjectTimeEntry(source, credential, item, entry);
  const { openProjectTimeEntryPayload, matchesOpenProjectTimeEntry } = require('/models/lib/openProjectTimeEntryWriteBack');
  const next = openProjectTimeEntryPayload(entry, entry.createdAt, item.id, entry.openProjectTimeSentActivityId);
  if (!next) throw new Error('Invalid OpenProject time entry update.');
  // A PATCH may have succeeded even when its confirmation was lost.
  if (matchesOpenProjectTimeEntry(current, next)) return true;
  if (!matchesOpenProjectTimeEntry(current, payload)) throw new Error('The OpenProject time entry changed since it was sent.');
  const action = current._links?.updateImmediately;
  if (action?.href !== path || action.method?.toLowerCase() !== 'patch') {
    throw new Error('OpenProject does not allow changing this time entry.');
  }
  if (!await assertCurrent()) return false;
  const saved = normalizeOpenProjectTimeEntryLinks(await writeSyncJson(url, 'PATCH', auth, {
    spentOn: next.spentOn, hours: next.hours, comment: next.comment || { raw: '' },
  }), servicePath, base);
  if (saved?.id !== current.id || openProjectWriteBackProjectId(saved, base) !== projectId || !matchesOpenProjectTimeEntry(saved, next)) {
    throw new Error('OpenProject did not confirm the time entry update.');
  }
  return true;
}

export async function updateOpenProjectWorkPackage(source, credential, workPackage, fields, stillCurrent) {
  if (inGrain()) throw new Error('Writing back to OpenProject is not available in Sandstorm.');
  const { id, lockVersion } = workPackage;
  if (!Number.isSafeInteger(id) || id < 1 || !Number.isSafeInteger(lockVersion) || lockVersion < 0) {
    throw new Error('Invalid OpenProject work package identity or version.');
  }
  const base = source.url.replace(/\/+$/, '');
  const servicePath = new URL(base).pathname.replace(/\/+$/, '');
  const normalize = item => normalizeOpenProjectWorkPackagePaths(item, servicePath, base);
  validateOpenProjectWorkPackageIdentity(workPackage, base);
  workPackage = normalize(workPackage);
  const warnings = [];
  if (workPackage.readonly === true) {
    const statusFields = Object.fromEntries(Object.entries(fields)
      .filter(([field]) => field === 'status' || field === 'dueComplete'));
    if (Object.keys(statusFields).length !== Object.keys(fields).length) {
      warnings.push('OpenProject only allows status changes on this read-only work package.');
    }
    fields = statusFields;
  }
  const dueField = Object.hasOwn(workPackage, 'date') ? 'date' : 'dueDate';
  const auth = { Authorization: `Basic ${Buffer.from(`apikey:${credential.token}`).toString('base64')}` };
  const payload = { lockVersion,
    ...(fields.title !== undefined ? { subject: fields.title } : {}),
    ...(fields.description !== undefined ? { description: { raw: fields.description } } : {}),
    ...(fields.startDate !== undefined && dueField !== 'date' ? { startDate: fields.startDate || null } : {}),
    ...(fields.dueDate !== undefined ? { [dueField]: fields.dueDate || null } : {}),
  };
  for (const field of ['scheduleManually', 'ignoreNonWorkingDays']) {
    if (!Object.hasOwn(fields, field)) continue;
    if (typeof fields[field] !== 'boolean') throw new Error(`OpenProject ${field} requires a boolean.`);
    payload[field] = fields[field];
  }
  let schemaPromise;
  const readSchema = () => {
    const href = openProjectResourcePath(workPackage._links?.schema?.href, base);
    const path = href && openProjectSchemaPath({ href });
    return path && path === href ? (schemaPromise ||= fetchJson(base + path, { ...auth, Accept: 'application/hal+json' })
      .then(({ body }) => matchesOpenProjectSchema(body, path, base) ? body : undefined).catch(error => {
        if (![403, 404, 410].includes(error.status)) throw error;
        return undefined;
      })) : undefined;
  };
  const scalarFields = ['subject', 'description', 'startDate', dueField]
    .filter(field => Object.hasOwn(payload, field));
  if (scalarFields.length && workPackage._links?.schema) {
    const schema = await readSchema();
    if (stillCurrent && !await stillCurrent()) return;
    for (const field of scalarFields) {
      const property = schema?.[field];
      if (property?.writable === false) {
        warnings.push(`OpenProject reports this ${field} as read-only.`);
      } else if (payload[field] === null && property?.required === true) {
        warnings.push(`OpenProject requires ${field} and cannot clear it.`);
      } else {
        continue;
      }
      delete payload[field];
    }
  }
  if (Object.hasOwn(fields, 'duration')) {
    const days = isoDurationHours(fields.duration, 3600) / 24;
    const duration = `P${days}D`;
    const start = Object.hasOwn(payload, 'startDate') ? payload.startDate : workPackage.startDate;
    const due = Object.hasOwn(payload, 'dueDate') ? payload.dueDate : workPackage.dueDate;
    if (dueField === 'date') {
      warnings.push('OpenProject milestones do not have an editable duration.');
    } else if (fields.duration === null && start && due) {
      warnings.push('OpenProject derives duration when both schedule dates are set.');
    } else if (fields.duration === null) {
      payload.duration = null;
    } else if (!/^P[1-9]\d{0,8}D$/.test(duration) || !sameOpenProjectDuration(fields.duration, duration)) {
      warnings.push('OpenProject scheduled duration requires whole days, for example P2D.');
    } else {
      payload.duration = duration;
    }
  }
  const schedulingFields = ['scheduleManually', 'ignoreNonWorkingDays', 'duration']
    .filter(field => Object.hasOwn(payload, field));
  if (schedulingFields.length && (workPackage._links?.schema || payload.duration === null)) {
    const schema = await readSchema();
    if (stillCurrent && !await stillCurrent()) return;
    for (const field of schedulingFields) {
      const property = schema?.[field];
      if (field === 'duration' && payload.duration === null) {
        if (property?.writable === true && property.required === false) continue;
        warnings.push('OpenProject does not report duration as writable and optional.');
      } else {
        if (property?.writable !== false) continue;
        warnings.push(`OpenProject reports ${field} as read-only.`);
      }
      delete payload[field];
    }
  }
  if (Object.hasOwn(fields, 'estimate')) {
    const points = fields.estimate;
    if (points !== null && (!Number.isSafeInteger(points) || points < 0 || points > 1e12)) {
      warnings.push('OpenProject story points must be nonnegative whole numbers.');
    } else {
      payload.storyPoints = points;
    }
  }
  if (dueField === 'date' && fields.startDate) {
    warnings.push('OpenProject milestones do not have a start date.');
  }
  const completion = Object.hasOwn(fields, 'dueComplete');
  if (completion && (typeof fields.dueComplete !== 'boolean' || source.statusId || source.filterId)) {
    throw new Error('OpenProject completion requires a boolean on an unfiltered list.');
  }
  const projectId = openProjectWriteBackProjectId(workPackage, base);
  const matchesCurrentProject = response => !projectId || response?._links?.project?.href === undefined ||
    openProjectWriteBackProjectId(response, base) === projectId;
  const matchesFormWorkPackage = preview => {
    if (!preview || (preview.id !== undefined && preview.id !== id) ||
        (preview.lockVersion !== undefined && preview.lockVersion !== lockVersion) ||
        !matchesCurrentProject(preview)) return false;
    try {
      validateOpenProjectWorkPackageIdentity({ ...preview, id }, base);
      return true;
    } catch {
      return false;
    }
  };
  const matchesSchemaPreview = form => form?._embedded?.payload === undefined ||
    matchesFormWorkPackage(form._embedded.payload);
  const linkFields = [
    ['budget', /^\/api\/v3\/budgets\/[1-9]\d*$/],
    ['status', /^\/api\/v3\/statuses\/[1-9]\d*$/],
    ['type', /^\/api\/v3\/types\/[1-9]\d*$/],
    ['priority', /^\/api\/v3\/priorities\/[1-9]\d*$/],
    ['category', /^\/api\/v3\/categories\/[1-9]\d*$/],
    ['projectPhase', /^\/api\/v3\/project_phases\/[1-9]\d*$/],
  ].filter(([field]) => Object.hasOwn(fields, field) || (field === 'status' && completion));
  let previewStatus = false;
  if (linkFields.length) {
    if (source.statusId || source.filterId || linkFields.some(([field]) =>
        (field !== 'status' || Object.hasOwn(fields, 'status')) &&
        !(['budget', 'category', 'projectPhase'].includes(field) && fields[field] === null) && (typeof fields[field] !== 'string' || !fields[field].trim()))) {
      throw new Error('OpenProject link fields require an allowed value on an unfiltered list.');
    }
    const form = await writeSyncJson(`${base}/api/v3/work_packages/${id}/form`, 'POST', auth, { lockVersion });
    if (stillCurrent && !await stillCurrent()) return;
    if (!matchesSchemaPreview(form)) return 'OpenProject did not confirm the work package in the edit form.';
    for (const [field, path] of linkFields) {
      const schema = form?._embedded?.schema;
      const currentCategories = workPackage._links?.categories;
      const categoryCollection = field === 'category' && (Object.hasOwn(workPackage._links || {}, 'categories') ||
        Object.hasOwn(schema || {}, 'categories'));
      const target = categoryCollection ? 'categories' : field;
      const property = schema?.[target];
      if (categoryCollection && (!Array.isArray(currentCategories) || currentCategories.length > 1 ||
          currentCategories.some(link => typeof link?.href !== 'string' || !path.test(link.href)))) {
        warnings.push('OpenProject does not report a single category or an empty category list on this work package.');
        continue;
      }
      if (['budget', 'category', 'projectPhase'].includes(field) && fields[field] === null) {
        if (property?.writable === true && property.required === false) {
          (payload._links ||= {})[target] = categoryCollection ? [] : { href: null };
        } else {
          warnings.push(`OpenProject does not report this ${field} as writable and optional.`);
        }
        continue;
      }
      let links = property?._links?.allowedValues;
      if (field === 'budget' && property?.writable === true) {
        const project = workPackage._links?.project?.href;
        const projectId = typeof project === 'string' && /^\/api\/v3\/(?:projects|workspaces)\/([1-9]\d*)$/.exec(project)?.[1];
        const budgetsPath = projectId ? `/api/v3/projects/${projectId}/budgets` : undefined;
        if (budgetsPath && openProjectResourcePath(links?.href, base) === budgetsPath) {
          links = await fetchJson(base + budgetsPath, { ...auth, Accept: 'application/hal+json' })
            .then(({ body }) => openProjectBudgetLinks(body, servicePath, base)).catch(() => undefined);
          if (stillCurrent && !await stillCurrent()) return;
        }
      }
      if (field === 'category' && property?.writable === true) {
        const project = workPackage._links?.project?.href;
        const projectId = typeof project === 'string' && /^\/api\/v3\/(?:projects|workspaces)\/([1-9]\d*)$/.exec(project)?.[1];
        const categoriesPath = openProjectResourcePath(links?.href, base);
        if (isOpenProjectCategoryCollection(categoriesPath, projectId)) {
          links = await fetchJson(base + categoriesPath, { ...auth, Accept: 'application/hal+json' })
            .then(({ body }) => openProjectCategoryLinks(body, { servicePath, projectId, base })).catch(() => undefined);
          if (stillCurrent && !await stillCurrent()) return;
        }
      }
      let embedded = property?._embedded?.allowedValues;
      if (field === 'status' && completion) {
        if (form?._type === 'Form' && property?.writable === true) {
          const catalog = await fetchJson(base + '/api/v3/statuses', { ...auth, Accept: 'application/hal+json' })
            .then(({ body }) => openProjectWorkspaceResourceChoices(body, 'Status', 'statuses', servicePath, base))
            .catch(error => {
              if (error?.rateLimited) throw error;
              const status = error?.status;
              if ([403, 404, 408, 410].includes(status) || (status >= 500 && status < 600)) return undefined;
              throw error;
            });
          if (stillCurrent && !await stillCurrent()) return;
          const link = openProjectCompletionStatus(property, catalog, fields.dueComplete, fields.status, servicePath, base);
          if (link) {
            (payload._links ||= {}).status = link;
            previewStatus = true;
            continue;
          }
        }
        warnings.push('OpenProject does not report a unique allowed status for the requested completion.');
        continue;
      }
      if (field === 'status' && property?.writable === true && openProjectResourcePath(links?.href, base) === '/api/v3/statuses') {
        const choices = await fetchJson(base + '/api/v3/statuses', { ...auth, Accept: 'application/hal+json' })
          .then(({ body }) => openProjectWorkspaceResourceChoices(body, 'Status', 'statuses', servicePath, base)).catch(() => undefined);
        if (stillCurrent && !await stillCurrent()) return;
        if (choices) {
          embedded = choices;
          previewStatus = true;
        }
      }
      if (field === 'priority' && property?.writable === true && openProjectResourcePath(links?.href, base) === '/api/v3/priorities') {
        const choices = await fetchJson(base + '/api/v3/priorities', { ...auth, Accept: 'application/hal+json' })
          .then(({ body }) => openProjectPriorityChoices(body, servicePath, base)).catch(() => undefined);
        if (stillCurrent && !await stillCurrent()) return;
        if (choices) embedded = choices;
      }
      if (field === 'type' && property?.writable === true) {
        const project = workPackage._links?.project?.href;
        const projectId = typeof project === 'string' && /^\/api\/v3\/(?:projects|workspaces)\/([1-9]\d*)$/.exec(project)?.[1];
        const typesPath = openProjectResourcePath(links?.href, base);
        if (projectId && (typesPath === `/api/v3/projects/${projectId}/types` ||
            typesPath === `/api/v3/workspaces/${projectId}/types`)) {
          const choices = await fetchJson(base + typesPath, { ...auth, Accept: 'application/hal+json' })
            .then(({ body }) => openProjectWorkspaceResourceChoices(body, 'Type', 'types', servicePath, base)).catch(() => undefined);
          if (stillCurrent && !await stillCurrent()) return;
          if (choices) embedded = choices;
        }
      }
      const phaseProject = field === 'projectPhase' ? openProjectWriteBackProjectId(workPackage, base) : undefined;
      const rows = Array.isArray(embedded) ? embedded : [];
      const inactivePriorities = field === 'priority' ? new Set(rows
        .filter(row => row?.isActive === false || row?.active === false)
        .map(row => openProjectResourcePath(row._links?.self?.href, base))) : undefined;
      const candidates = [
        ...(Array.isArray(links) ? links : []),
        ...rows.map(value => {
          const href = value?._links?.self?.href;
          const title = field === 'budget' ? value?.subject : value?.name;
          if (field === 'projectPhase' &&
              !matchesOpenProjectPhase(value, openProjectResourcePath(href, base), phaseProject, servicePath, base)) {
            return { href };
          }
          return { title, href };
        }),
      ];
      const eligible = candidates.flatMap(link => {
        const href = openProjectResourcePath(link?.href, base);
        return typeof href === 'string' && path.test(href) && !inactivePriorities?.has(href) ? [{ ...link, href }] : [];
      });
      const hasTitle = link => typeof link.title === 'string' && !!link.title.trim();
      const names = new Set(eligible.filter(hasTitle).map(link => link.href));
      const unnamed = [...new Set(eligible.map(link => link.href).filter(href => !names.has(href)))];
      if (property?.writable === true && unnamed.length) {
        const choices = await readOpenProjectLinkTitles(
          async href => {
            const { body } = await fetchJson(base + href, { ...auth, Accept: 'application/hal+json' });
            if (field === 'projectPhase') {
              return matchesOpenProjectPhase(body, href, phaseProject, servicePath, base) ? body : undefined;
            }
            const self = openProjectResourcePath(body?._links?.self?.href, base);
            return self === href && !(field === 'priority' && (body.isActive === false || body.active === false))
              ? body : undefined;
          },
          unnamed.map(href => ({ _links: { [field]: { href } } })),
          [field], { servicePath, base },
        );
        if (stillCurrent && !await stillCurrent()) return;
        for (const choice of choices) {
          const link = choice._links[field];
          if (hasTitle(link)) {
            names.add(link.href);
            eligible.push(link);
          }
        }
      }
      const matches = new Set(eligible.filter(link => link.title === fields[field]).map(link => link.href));
      if (property?.writable === true && matches.size === 1 && unnamed.every(href => names.has(href))) {
        const link = { href: matches.values().next().value };
        (payload._links ||= {})[target] = categoryCollection ? [link] : link;
      } else {
        warnings.push(field === 'status'
          ? 'OpenProject does not report a unique allowed transition to this status.'
          : `OpenProject does not report this ${field} as a unique allowed value.`);
      }
    }
  }
  if (Object.hasOwn(fields, 'progress')) {
    const progress = fields.progress;
    if (progress !== null && (!Number.isInteger(progress) || progress < 0 || progress > 100)) {
      warnings.push('OpenProject progress requires a whole percentage from 0 to 100.');
    } else {
      const schema = await readSchema();
      if (stillCurrent && !await stillCurrent()) return;
      const property = schema?.percentageDone;
      if (property?.writable !== true) warnings.push('OpenProject does not report this progress field as writable.');
      else if (progress === null && property.required !== false) warnings.push('OpenProject does not report this progress field as optional.');
      else payload.percentageDone = progress;
    }
  }
  const estimates = [];
  for (const field of ['originalEstimate', 'remainingEstimate']) {
    if (!Object.hasOwn(fields, field)) continue;
    const value = fields[field];
    const seconds = value === null ? null : Math.round(value * 3600);
    if (value !== null && (typeof value !== 'number' || value < 0 || value > 1e12 ||
        !Number.isSafeInteger(seconds) || Math.abs(seconds / 3600 - value) > Number.EPSILON * Math.max(1, value))) {
      warnings.push(`OpenProject ${OPENPROJECT_TIME_FIELDS[field].name} requires whole-second precision.`);
      continue;
    }
    const { remote } = OPENPROJECT_TIME_FIELDS[field];
    payload[remote] = seconds === null ? null : `PT${seconds}S`;
    estimates.push([remote, value]);
  }
  const effortFields = ['storyPoints', ...estimates.map(([remote]) => remote)]
    .filter(field => Object.hasOwn(payload, field));
  if (effortFields.length && workPackage._links?.schema) {
    const schema = await readSchema();
    if (stillCurrent && !await stillCurrent()) return;
    for (const field of effortFields) {
      const property = schema?.[field];
      if (property?.writable === false) {
        warnings.push(`OpenProject reports ${field} as read-only.`);
      } else if (payload[field] === null && property?.required === true) {
        warnings.push(`OpenProject requires ${field} and cannot clear it.`);
      } else {
        continue;
      }
      delete payload[field];
    }
  }
  for (const [field, { valid }] of Object.entries(OPENPROJECT_PEOPLE_FIELDS)) {
    if (!Object.hasOwn(fields, field)) continue;
    const value = fields[field];
    if (source.statusId || source.filterId || (value !== null && !valid(value))) {
      throw new Error('OpenProject people fields require a principal link on an unfiltered list.');
    }
    const link = { href: value };
    const form = await writeSyncJson(base + '/api/v3/work_packages/' + id + '/form', 'POST', auth,
      { lockVersion, _links: { [field]: link } }).catch(error => {
      if (![400, 422].includes(error.status)) throw error;
      return undefined;
    });
    if (stillCurrent && !await stillCurrent()) return;
    const { schema, payload: preview, validationErrors } = form?._embedded || {};
    const property = schema?.[field];
    const confirmedLink = normalize(preview)?._links?.[field];
    const confirmedValue = confirmedLink === null ? null : confirmedLink?.href;
    if (form?._type === 'Form' && property?.writable === true && (value !== null || property.required === false) &&
        matchesFormWorkPackage(preview) && confirmedValue === value && !Object.keys(validationErrors || {}).length) {
      (payload._links ||= {})[field] = link;
    } else {
      warnings.push('OpenProject did not allow this ' + field + ' assignment.');
    }
  }
  const status = payload._links?.status;
  if (previewStatus && status) {
    // A name in the global catalog does not establish a workflow transition.
    const form = await writeSyncJson(`${base}/api/v3/work_packages/${id}/form`, 'POST', auth, payload)
      .catch(error => {
        if (![400, 403, 422].includes(error.status)) throw error;
        return null;
      });
    if (stillCurrent && !await stillCurrent()) return;
    const { payload: preview, validationErrors } = form?._embedded || {};
    if (form?._type !== 'Form' || !matchesFormWorkPackage(preview) ||
        openProjectResourcePath(preview?._links?.status?.href, base) !== status.href ||
        Object.keys(validationErrors || {}).length) {
      delete payload._links.status;
      if (!Object.keys(payload._links).length) delete payload._links;
      warnings.push('OpenProject did not confirm the requested status transition.');
    }
  }
  const type = payload._links?.type;
  if (type) {
    // Changing type can change fields and workflow. Preview the full update,
    // keeping milestone conversion separate from ordinary type write-back.
    const form = await writeSyncJson(`${base}/api/v3/work_packages/${id}/form`, 'POST', auth, payload);
    if (stillCurrent && !await stillCurrent()) return;
    const { schema, payload: preview, validationErrors } = form?._embedded || {};
    const compatibleDates = dueField === 'date' ? schema?.date?.type === 'Date'
      : schema?.dueDate?.type === 'Date' && !schema.date;
    if (form?._type !== 'Form' || !matchesFormWorkPackage(preview) || !compatibleDates ||
        openProjectResourcePath(preview?._links?.type?.href, base) !== type.href ||
        Object.keys(validationErrors || {}).length) {
      delete payload._links.type;
      if (!Object.keys(payload._links).length) delete payload._links;
      warnings.push('OpenProject did not confirm a compatible work package type.');
    }
  }
  const confirmPlanningLink = async (field, link, matches) => {
    const proposed = { ...payload, _links: { ...payload._links, [field]: link } };
    if (stillCurrent && !await stillCurrent()) return;
    let form;
    try {
      form = await writeSyncJson(base + '/api/v3/work_packages/' + id + '/form', 'POST', auth, proposed);
    } catch (error) {
      if (![403, 404, 405, 422].includes(error.status)) throw error;
    }
    if (stillCurrent && !await stillCurrent()) return;
    const { payload: preview, validationErrors } = form?._embedded || {};
    const confirmed = form?._type === 'Form' && !Object.keys(validationErrors || {}).length &&
      matchesFormWorkPackage(preview) && matches(normalize(preview));
    if (confirmed) payload._links = proposed._links;
    return confirmed;
  };
  if (Object.hasOwn(fields, 'labels')) {
    const links = workPackage._links?.labels;
    const labels = fields.labels;
    const currentIds = new Set(Array.isArray(links) ? links.map(link => link?.href) : []);
    if (source.statusId || source.filterId || !Array.isArray(links) || !Array.isArray(labels) ||
        labels.some(link => !link || (link.href === null ? !validOpenProjectLabelName(link.title)
          : typeof link.href !== 'string' || !OPENPROJECT_LABEL_PATH.test(link.href) || !currentIds.has(link.href)))) {
      warnings.push('OpenProject could not represent the requested labels.');
    } else {
      const confirmed = await confirmPlanningLink('labels', labels,
        preview => sameOpenProjectLabels(preview?._links?.labels, labels, false));
      if (confirmed === undefined) return;
      if (!confirmed) warnings.push('OpenProject did not confirm the requested labels.');
    }
  }
  const observedVersions = item => openProjectVersionReferenceLinks(item, { observed: true });
  for (const [field, names, current, pathPattern] of [
    ['observedInVersions', fields.observedInVersions, observedVersions(workPackage), OPENPROJECT_VERSION_PATH],
    [Object.hasOwn(workPackage._links || {}, 'categories') ? 'categories' : 'category',
      fields.categoryLabels, workPackage._links?.categories ?? workPackage._links?.category, OPENPROJECT_CATEGORY_PATH],
  ]) {
    if (names === undefined) continue;
    const observed = field === 'observedInVersions';
    const single = field === 'category';
    const nickname = observed ? 'observed versions' : 'categories';
    const currentIds = new Set(Array.isArray(current) ? current.map(link => link?.href) : []);
    const validSelection = value => validOpenProjectLabelName(value) || (
      typeof value?.href === 'string' && pathPattern.test(value.href) && currentIds.has(value.href)
    );
    if (source.statusId || source.filterId || !(single ? current !== undefined : Array.isArray(current)) ||
        !Array.isArray(names) || (single && names.length > 1) ||
        names.some(name => !validSelection(name)) ||
        new Set(names.map(name => typeof name === 'string' ? name : name.href)).size !== names.length) {
      warnings.push(`OpenProject could not represent the requested ${nickname}.`);
      continue;
    }
    let form;
    try {
      form = await writeSyncJson(`${base}/api/v3/work_packages/${id}/form`, 'POST', auth, { lockVersion });
    } catch (error) {
      if (error.status === 409) {
        return [...warnings, `OpenProject refused the update for work package ${id} with HTTP 409.`].join(' ');
      }
      if (![403, 404, 405, 422].includes(error.status)) throw error;
    }
    if (stillCurrent && !await stillCurrent()) return;
    let property = form?._type === 'Form' && matchesSchemaPreview(form) ? form._embedded?.schema?.[field] : undefined;
    const allowed = property?._links?.allowedValues?.href;
    const allowedPath = openProjectResourcePath(allowed, base);
    const projectId = /^\/api\/v3\/(?:projects|workspaces)\/([1-9]\d{0,15})$/.exec(workPackage._links?.project?.href || '')?.[1];
    if (names.length && property?.writable === true && allowedPath) {
      const get = async path => (await fetchJson(base + path, { ...auth, Accept: 'application/hal+json' })).body;
      let allowedValues;
      try {
        if (observed) {
          allowedValues = await readOpenProjectVersionChoices(get, allowedPath, projectId, servicePath, base);
          if (allowedValues) property = { ...property, _embedded: { ...property._embedded, allowedValues } };
        } else if (isOpenProjectCategoryCollection(allowedPath, projectId)) {
          allowedValues = openProjectCategoryLinks(await get(allowedPath), { servicePath, projectId, base });
          if (allowedValues) property = { ...property, _links: { ...property._links, allowedValues } };
        }
      } catch (error) {
        if (![403, 404, 410].includes(error.status)) throw error;
      }
      if (stillCurrent && !await stillCurrent()) return;
      if (!allowedValues) property = undefined;
    }
    const links = names.map(name => allowedWorkLink(name, property, pathPattern, 'name', servicePath, base));
    if (property?.writable !== true || (!links.length && property.required === true) ||
        links.some(link => !link) || new Set(links.map(link => link.href)).size !== links.length) {
      warnings.push(`OpenProject could not resolve the requested ${nickname}.`);
      continue;
    }
    const desired = single ? links[0] ?? { href: null } : links;
    let confirmed;
    try {
      confirmed = await confirmPlanningLink(field, desired, preview =>
        sameCustomChoice(observed ? observedVersions(preview) : preview?._links?.[field], desired));
    } catch (error) {
      if (error.status !== 409) throw error;
      return [...warnings, `OpenProject refused the update for work package ${id} with HTTP 409.`].join(' ');
    }
    if (confirmed === undefined) return;
    if (!confirmed) warnings.push(`OpenProject did not confirm the requested ${nickname}.`);
  }
  const sameSprint = item => openProjectSprintAssignment(item) === fields.sprint;
  if (Object.hasOwn(fields, 'sprint')) {
    if (!Object.hasOwn(workPackage._links || {}, 'sprint') ||
        (fields.sprint !== null && !/^\/api\/v3\/sprints\/[1-9]\d{0,15}$/.test(fields.sprint))) {
      warnings.push('OpenProject could not represent the requested sprint.');
    } else {
      const confirmed = await confirmPlanningLink('sprint', { href: fields.sprint }, sameSprint);
      if (confirmed === undefined) return;
      if (!confirmed) warnings.push('OpenProject did not confirm the requested sprint.');
    }
  }
  const sameVersions = item => {
    const links = openProjectVersionReferenceLinks(item);
    const expected = fields.targetVersions;
    return Array.isArray(links) && links.length === expected.length &&
      expected.every(href => links.some(link => link?.href === href));
  };
  if (Object.hasOwn(fields, 'targetVersions')) {
    const versions = fields.targetVersions;
    const multi = Object.hasOwn(workPackage._links || {}, 'targetVersions');
    if (!Array.isArray(versions) || new Set(versions).size !== versions.length ||
        versions.some(href => !/^\/api\/v3\/versions\/[1-9]\d{0,15}$/.test(href)) ||
        (!multi && (versions.length > 1 || !Object.hasOwn(workPackage._links || {}, 'version')))) {
      warnings.push('OpenProject could not represent the requested target versions.');
    } else {
      const field = multi ? 'targetVersions' : 'version';
      const link = multi ? versions.map(href => ({ href })) : { href: versions[0] || null };
      const confirmed = await confirmPlanningLink(field, link, sameVersions);
      if (confirmed === undefined) return;
      if (!confirmed) warnings.push('OpenProject did not confirm the requested target versions.');
    }
  }
  const customUpdates = [];
  const catalogs = new Map();
  const readChoices = async endpoint => (await fetchJson(base + endpoint, { ...auth, Accept: 'application/hal+json' })).body;
  // Check a submitted field before its comment, including linked fields
  // which the planner collects after the scalar comments.
  const customEdits = fields.openProjectCustomFields || [];
  const parentKeys = new Set(customEdits.map(edit => edit.key));
  const orderedEdits = [...customEdits].sort((a, b) =>
    Number(/^customComment/.test(a.key)) - Number(/^customComment/.test(b.key)));
  for (const { key, type, value, linked } of orderedEdits) {
    const comment = /^customComment[1-9]\d{0,15}$/.test(key) && !linked &&
      ((type === 'String' && (value === null || typeof value === 'string')) ||
       (type === 'Formattable' && (value === null || typeof value?.raw === 'string')));
    if ((!comment && !/^customField[1-9]\d{0,15}$/.test(key)) ||
        !Object.hasOwn((linked ? workPackage._links : workPackage) || {}, key)) {
      warnings.push('OpenProject did not report this custom field on the work package.');
      continue;
    }
    const parentKey = comment && key.replace('customComment', 'customField');
    if (parentKey && parentKeys.has(parentKey) && !customUpdates.some(update => update.key === parentKey)) {
      warnings.push(`OpenProject did not confirm the field for ${key}.`);
      continue;
    }
    const proposed = linked ? { ...payload, _links: { ...payload._links, [key]: value } } : { ...payload, [key]: value };
    const clears = linked ? (Array.isArray(value) ? !value.length : value.href === null) : value === null;
    const matches = (item, expected = value) => linked
      ? sameCustomChoice(normalize(item)?._links?.[key], expected ?? { href: null }, servicePath)
      : sameScalarWorkValue(item?.[key], expected, type);
    let form;
    try {
      form = await writeSyncJson(`${base}/api/v3/work_packages/${id}/form`, 'POST', auth, proposed);
    } catch (error) {
      if (error.status === 409) {
        warnings.push(`OpenProject refused the update for work package ${id} with HTTP 409.`);
        return warnings.join(' ');
      }
      if (![400, 403, 404, 405, 422].includes(error.status)) throw error;
    }
    if (stillCurrent && !await stillCurrent()) return;
    const { schema, payload: preview, validationErrors } = form?._embedded || {};
    const permits = async property => {
      if (property?.type !== type || property.writable !== true ||
          (property.location != null && !(linked && property.location === '_links'))) return false;
      if (clears) return property.required === false;
      if (!linked) return true;
      // The form may echo an invalid selection. Check every explicit list,
      // including empty lists, without treating a catalog URL as a choice.
      const selected = Array.isArray(value) ? value : [value];
      for (const choices of [property._links?.allowedValues, property._embedded?.allowedValues]) {
        if (!Array.isArray(choices)) continue;
        const offered = new Set(choices.map(row =>
          openProjectResourcePath(row?.href ?? row?._links?.self?.href, base)));
        if (!selected.every(link => typeof link?.href === 'string' && offered.has(link.href))) return false;
      }
      const catalog = property._links?.allowedValues;
      const kind = type.replace(/^\[\]/, '');
      if (catalog && !Array.isArray(catalog) && ['Version', 'CustomField::Hierarchy::Item'].includes(kind)) {
        const { href } = catalog;
        if (!projectId || typeof href !== 'string') return false;
        const identity = JSON.stringify([key, kind, href]);
        if (!catalogs.has(identity)) {
          const rows = kind === 'Version'
            ? readOpenProjectVersionChoices(readChoices, openProjectResourcePath(href, base), projectId, servicePath, base)
            : readOpenProjectHierarchyChoices(readChoices, href, key, projectId, base);
          catalogs.set(identity, rows.then(items => items && new Set(items.map(item =>
            openProjectResourcePath(item._links.self.href, base)))).catch(() => undefined));
        }
        const offered = await catalogs.get(identity);
        return selected.every(link => offered?.has(link.href));
      }
      return true;
    };
    // A later form can change the choices behind the same catalog URL.
    catalogs.clear();
    let confirmed = form?._type === 'Form' && !Object.keys(validationErrors || {}).length &&
      matchesFormWorkPackage(preview) && matches(preview) && await permits(schema?.[key]);
    for (const update of customUpdates) {
      if (!confirmed) break;
      // A partial schema can omit a previously confirmed field. Reuse its
      // catalog address, but verify membership again for this combination.
      const property = Object.hasOwn(schema, update.key) ? schema[update.key] : update.property;
      confirmed = update.matches(preview) && await update.permits(property);
    }
    if (confirmed) {
      if (linked) payload._links = proposed._links;
      else payload[key] = value;
      const parentProperty = parentKey && schema[parentKey];
      const parentType = parentProperty?.location == null ? parentProperty?.type : undefined;
      customUpdates.push({ key, linked, matches, permits, property: schema[key], parentType });
    } else {
      warnings.push(`OpenProject did not confirm the requested custom field ${key}.`);
    }
  }
  const scalarAssignments = { budget: 'budget', projectPhase: 'project phase', priority: 'priority', status: 'status',
    assignee: 'assignee', responsible: 'responsible assignment' };
  const assignmentNames = { labels: 'labels', observedInVersions: 'observed versions',
    version: 'target versions', targetVersions: 'target versions', sprint: 'sprint', ...scalarAssignments };
  if (Object.hasOwn(fields, 'categoryLabels') || Object.hasOwn(fields, 'category')) {
    assignmentNames.category = 'categories';
    assignmentNames.categories = 'categories';
  }
  const assignmentFields = Object.keys(assignmentNames).filter(field => Object.hasOwn(payload._links || {}, field));
  const scalarAssignment = (item, field) => {
    const link = item?._links?.[field];
    if (link === null) return null;
    if (link?.href !== undefined) return link.href;
    return link?.title ?? item?.[field];
  };
  if (assignmentFields.length || customUpdates.length || payload._links?.type) {
    // OpenProject may change assignments without incrementing the work
    // package's lock version. Recheck them just before sending the update.
    const { body: currentResponse } = await fetchJson(`${base}/api/v3/work_packages/${id}`, { ...auth, Accept: 'application/hal+json' });
    if (currentResponse) validateOpenProjectWorkPackageIdentity(currentResponse, base);
    const current = normalize(currentResponse);
    if (stillCurrent && !await stillCurrent()) return;
    if (current?.id !== id) {
      warnings.push(`OpenProject did not confirm the identity of work package ${id} before write-back.`);
      return warnings.join(' ');
    }
    if (projectId) {
      const currentProjectId = openProjectWriteBackProjectId(currentResponse, base);
      if (currentProjectId !== projectId) {
        warnings.push(currentProjectId
          ? 'OpenProject work package moved to a different project before write-back.'
          : 'OpenProject did not confirm the work package project before write-back.');
        return warnings.join(' ');
      }
    }
    if (current.lockVersion !== undefined && current.lockVersion !== lockVersion) {
      warnings.push(`OpenProject work package ${id} changed before write-back; its lock version no longer matches.`);
      return warnings.join(' ');
    }
    if ((payload._links?.type || customUpdates.length) &&
        scalarAssignment(current, 'type') !== scalarAssignment(workPackage, 'type')) {
      warnings.push('OpenProject work package type changed before write-back; the edit form may have changed.');
      return warnings.join(' ');
    }
    for (const field of assignmentFields) {
      const expected = workPackage._links?.[field];
      const actual = current?._links?.[field];
      const beforeSprint = field === 'sprint' ? openProjectSprintAssignment(workPackage) : undefined;
      const versionLinks = field === 'observedInVersions' ? observedVersions
        : field === 'version' || field === 'targetVersions' ? openProjectVersionReferenceLinks : undefined;
      const beforeVersions = versionLinks?.(workPackage);
      const matches = field === 'sprint' ? beforeSprint !== undefined && openProjectSprintAssignment(current) === beforeSprint
        : versionLinks ? beforeVersions !== undefined && sameCustomChoice(versionLinks(current), beforeVersions)
        : field === 'labels' ? sameOpenProjectLabels(actual, expected, true)
        : Object.hasOwn(scalarAssignments, field)
          ? scalarAssignment(current, field) === scalarAssignment(workPackage, field)
        : sameCustomChoice(actual, expected ?? { href: null });
      if (matches) continue;
      delete payload._links[field];
      warnings.push(`OpenProject ${assignmentNames[field]} changed before write-back; the remote assignments were preserved.`);
    }
    // A field can appear, disappear or switch between a scalar and a
    // link without a lock version change. Check both locations even when
    // the original response only contained the comment.
    const sameFieldLocations = key =>
      Object.hasOwn(workPackage, key) === Object.hasOwn(current, key) &&
      Object.hasOwn(workPackage._links || {}, key) === Object.hasOwn(current._links || {}, key);
    const sameCommentParent = (key, parentType) => {
      if (!key.startsWith('customComment')) return true;
      const parent = key.replace('customComment', 'customField');
      if (parentKeys.has(parent)) return true; // Checked by its own update.
      if (!sameFieldLocations(parent)) return false;
      if (Object.hasOwn(workPackage._links || {}, parent) &&
          !sameCustomChoice(current._links[parent], workPackage._links[parent] ?? { href: null }, servicePath)) return false;
      if (!Object.hasOwn(workPackage, parent)) return true;
      const original = workPackage[parent];
      // Only a typed form can distinguish normalized values from literal text.
      if (parentType === 'DateTime' || parentType === 'Link') {
        return sameScalarWorkValue(current[parent], original, parentType);
      }
      if (typeof original?.raw === 'string') return current[parent]?.raw === original.raw;
      return JSON.stringify(current[parent]) === JSON.stringify(original);
    };
    for (const { key, linked, matches, parentType } of customUpdates) {
      if (!sameCommentParent(key, parentType)) {
        delete payload[key];
        warnings.push(`OpenProject changed the field for ${key} before write-back.`);
        continue;
      }
      const expected = (linked ? workPackage._links : workPackage)[key];
      if (sameFieldLocations(key) && matches(current, expected)) continue;
      delete (linked ? payload._links : payload)[key];
      if (key.startsWith('customField')) delete payload[key.replace('customField', 'customComment')];
      warnings.push(`OpenProject custom field ${key} changed before write-back; the remote value was preserved.`);
    }
    if (payload._links && !Object.keys(payload._links).length) delete payload._links;
  }
  if (Object.keys(payload).length === 1) return warnings.join(' ') || undefined;
  let updated;
  try {
    updated = normalize(await writeSyncJson(`${base}/api/v3/work_packages/${id}`, 'PATCH', auth, payload));
  } catch (error) {
    if (![409, 422].includes(error.status)) throw error;
    warnings.push(`OpenProject refused the update for work package ${id} with HTTP ${error.status}.`);
    return warnings.join(' ');
  }
  try {
    if (updated) validateOpenProjectWorkPackageIdentity(updated, base);
  } catch (error) {
    warnings.push(`OpenProject did not confirm the update for work package ${id}.`);
    return warnings.join(' ');
  }
  if (updated?.id !== id || !matchesCurrentProject(updated) ||
      (payload.subject !== undefined && updated.subject !== payload.subject) ||
      (payload.description && updated.description?.raw !== payload.description.raw) ||
      customUpdates.some(({ key, linked, matches }) =>
        Object.hasOwn((linked ? payload._links : payload) || {}, key) && !matches(updated)) ||
      ['startDate', dueField, 'storyPoints', 'percentageDone', 'scheduleManually', 'ignoreNonWorkingDays'].some(field => Object.hasOwn(payload, field) && updated[field] !== payload[field]) ||
      (Object.hasOwn(payload, 'duration') && !sameOpenProjectDuration(updated.duration, payload.duration)) ||
      Object.entries(payload._links || {}).some(([field, link]) => {
        if (field === 'targetVersions' || field === 'version') return !sameVersions(updated);
        if (field === 'sprint') return !sameSprint(updated);
        if (field === 'observedInVersions') return !sameCustomChoice(observedVersions(updated), link);
        if (field === 'labels') return !sameOpenProjectLabels(updated._links?.labels, link, true);
        if (Object.hasOwn(assignmentNames, field) && !Object.hasOwn(scalarAssignments, field)) {
          return !sameCustomChoice(updated._links?.[field], link);
        }
        if (/^customField[1-9]\d{0,15}$/.test(field)) return false; // Confirmed by the custom field matcher above.
        const confirmed = updated._links?.[field];
        return !((['budget', 'category', 'projectPhase'].includes(field) || Object.hasOwn(OPENPROJECT_PEOPLE_FIELDS, field)) && link.href === null && confirmed === null) && confirmed?.href !== link.href;
      }) ||
      estimates.some(([remote]) => Object.hasOwn(payload, remote) &&
        !sameOpenProjectEffort(updated[remote], payload[remote]))) {
    warnings.push(`OpenProject did not confirm the update for work package ${id}.`);
  }
  return warnings.join(' ') || undefined;
}

// OpenProject: GET /api/v3/projects/<id or identifier>/work_packages, every
// status (the default filter leaves closed ones out, and a closed work package
// is not one that went away), 100 a page; `offset` is the page number. The
// API key is Basic apikey:KEY. The pages come back as one collection, the
// shape parseOpenProject reads for import.
export async function fetchOpenProjectCardTimeEntries(source, credential, externalId) {
  const base = source.url.replace(/\/+$/, '');
  const project = String(source.projectKey || '').trim();
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(project) || !/^[1-9]\d*$/.test(externalId)) {
    throw new Error('Invalid OpenProject project or work package ID');
  }
  const headers = inGrain() ? { Accept: 'application/hal+json' } : {
    Authorization: `Basic ${Buffer.from(`apikey:${credential.token}`).toString('base64')}`, Accept: 'application/hal+json',
  };
  const get = async path => (await fetchJson(base + path, headers)).body;
  const projectId = /^\d+$/.test(project) ? project : (await readOpenProjectProject(get, project, base))?.id;
  return readOpenProjectTimeEntries(get, projectId, [externalId], base);
}

export async function fetchOpenProjectWorkPackages(syncSource, credential) {
  const base = String(syncSource.url || '').replace(/\/+$/, '');
  const servicePath = new URL(base).pathname.replace(/\/+$/, '');
  const project = String(syncSource.projectKey || '').trim();
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(project)) throw new Error('Invalid OpenProject project identifier');
  const headers = inGrain() ? { Accept: 'application/hal+json' } : {
    Authorization: `Basic ${Buffer.from(`apikey:${credential.token}`).toString('base64')}`, Accept: 'application/hal+json',
  };
  const statusId = syncSource.statusId || '';
  if (statusId && !/^[1-9]\d{0,15}$/.test(statusId)) throw new Error('Invalid OpenProject status ID');
  const filterId = syncSource.filterId || '';
  if (filterId && !/^[1-9]\d{0,15}$/.test(filterId)) throw new Error('Invalid OpenProject query ID');
  if (filterId && statusId) throw new Error('Use the saved OpenProject query or a status ID');
  const projectPath = `/api/v3/projects/${encodeURIComponent(project)}`;
  const get = async path => (await fetchJson(base + path, headers)).body;
  const fields = syncSource.fields || [];
  const needsTimeEntries = fields.includes('timeEntries');
  const catalogEligible = !filterId && !statusId && (fields.includes('sprint') || fields.includes('releases'));
  const needsHierarchy = fields.includes('openProjectHierarchy');
  const needsProjectId = filterId || needsTimeEntries || catalogEligible || needsHierarchy;
  const readProjectId = async () => String((await readOpenProjectProject(get, project, base))?.id || '');
  const projectId = needsProjectId && !/^\d+$/.test(project) ? await readProjectId() : project;
  if (filterId && !/^[1-9]\d*$/.test(projectId)) throw new Error('Invalid OpenProject query project');
  const filters = statusId ? [{ status_id: { operator: '=', values: [statusId] } }] : [];
  let workPackagePath = `${projectPath}/work_packages`;
  const elements = [];
  const workPackageIds = new Set();
  let total;
  for (let page = 1; page <= MAX_SYNC_PAGES; page += 1) {
    const paging = `pageSize=100&offset=${page}`;
    let body;
    if (filterId) {
      const query = await get(`/api/v3/queries/${filterId}?${paging}`);
      const owner = openProjectQueryWorkspaceId(query?._links?.project?.href, base);
      const id = query?.id;
      if ((typeof id !== 'number' && typeof id !== 'string') || String(id) !== filterId ||
          (query._type !== undefined && query._type !== 'Query') || owner !== projectId) {
        throw new Error('The OpenProject query must belong to the configured project');
      }
      body = query._embedded?.results;
    } else {
      const params = `${paging}&filters=${encodeURIComponent(JSON.stringify(filters))}`;
      try {
        body = await get(`${workPackagePath}?${params}`);
      } catch (error) {
        if (page !== 1 || ![404, 410].includes(error.status)) throw error;
        const workspaceId = /^\d+$/.test(projectId) ? projectId : await readProjectId();
        if (!/^[1-9]\d{0,15}$/.test(workspaceId) || !Number.isSafeInteger(Number(workspaceId))) throw error;
        workPackagePath = `/api/v3/workspaces/${workspaceId}/work_packages`;
        body = await get(`${workPackagePath}?${params}`);
      }
    }
    const rows = body && body._embedded && body._embedded.elements;
    if (!Array.isArray(rows) || !Number.isSafeInteger(body.total) || body.total < 0 ||
        (body.offset !== undefined && body.offset !== page) ||
        (body.count !== undefined && body.count !== rows.length)) throw new Error('Invalid OpenProject page');
    if (total !== undefined && total !== body.total) throw new Error('OpenProject results changed during pagination; retry sync');
    total = body.total;
    if (total > MAX_SYNC_ITEMS) throw new Error('Sync item limit exceeded');
    for (const row of rows) {
      const id = row?.id;
      if ((typeof id !== 'number' && typeof id !== 'string') ||
          !/^[1-9]\d*$/.test(String(id)) || !Number.isSafeInteger(Number(id))) {
        throw new Error('Invalid OpenProject work package ID');
      }
      validateOpenProjectWorkPackageIdentity(row, base);
      const statusHref = row._links?.status?.href;
      if (statusId && statusHref !== undefined &&
          openProjectResourcePath(statusHref, base) !== `/api/v3/statuses/${statusId}`) {
        throw new Error('OpenProject returned a work package outside the configured status');
      }
      const key = String(id);
      if (workPackageIds.has(key)) throw new Error('OpenProject returned a repeated work package ID');
      workPackageIds.add(key);
    }
    elements.push(...rows.map(row => normalizeOpenProjectWorkPackagePaths(row, servicePath, base)));
    if (elements.length > total) throw new Error('Invalid OpenProject result count');
    if (elements.length === total) {
      if (body._links?.nextByOffset?.href) throw new Error('Incomplete OpenProject results at reported total');
      const needsLookup = (item, link, kind) => link?.href === undefined && Boolean(openProjectTitleKey(link?.title)) &&
        !openProjectPlanningAssignmentId(item, link, kind);
      const lookupFields = catalogEligible ? [] : fields.filter(field =>
        field === 'sprint' ? elements.some(item => needsLookup(item, item?._links?.sprint, 'sprint'))
          : field === 'releases' && elements.some(item => openProjectVersionLinks(item)
            ?.some(link => needsLookup(item, link, 'version'))));
      const readLookup = async () => {
        if (!lookupFields.length) return undefined;
        let id = projectId;
        if (!/^[1-9]\d*$/.test(id)) {
          try { id = await readProjectId(); }
          catch (error) {
            if (![403, 404].includes(error.status)) throw error;
            return undefined;
          }
        }
        return /^[1-9]\d*$/.test(id) ? readOpenProjectPlanningCatalog(get, id, lookupFields, servicePath, base) : undefined;
      };
      const readTimeEntries = async () => {
        if (!needsTimeEntries) return undefined;
        try {
          return await readOpenProjectTimeEntries(get, projectId, elements.map(row => row?.id), base);
        } catch (error) {
          if (![403, 404].includes(error.status)) throw error;
          return null;
        }
      };
      const [sprints, versions, workPackages, timeEntries, openProjectPlanningCatalog, openProjectPlanningLookup] = await Promise.all([
        fields.includes('sprint') ? readOpenProjectPlanning(get, elements, 'sprint', { base }) : [],
        fields.includes('releases') || fields.includes('labels')
          ? readOpenProjectPlanning(get, elements, 'version', { onlyUntitled: !fields.includes('releases'), base }) : [],
        (fields.includes('dependencies') || fields.includes('relationRecords'))
          ? readOpenProjectRelations(get, elements, {
            optional: !fields.includes('dependencies'), servicePath, base,
          }) : elements,
        readTimeEntries(),
        catalogEligible ? readOpenProjectPlanningCatalog(get, projectId, fields, servicePath, base) : undefined,
        readLookup(),
      ]);
      const detailFields = fields.filter(field => ['comments', 'attachments', 'revisions', 'revisionRecords', 'fileLinks', 'fileLinkRecords', 'activityReactionRecords', 'customActionRecords', 'costSummaryRecords', 'costsByTypeReference', 'meetingAgendaRecords'].includes(field) ||
        Object.hasOwn(OPENPROJECT_REPOSITORY_FIELDS, field));
      const withDetails = detailFields.length
        ? await readOpenProjectWorkPackageDetails(get, workPackages, detailFields, {
          requireComplete: true,
          servicePath,
          base,
        }) : workPackages;
      const linkFields = fields.includes('labels')
        ? ['labels', 'categories', 'category', 'priority', 'projectPhase', 'observedInVersions'] : [];
      for (const field of ['status', 'type', 'priority', 'category', 'budget', 'projectPhase', 'projectPhaseDefinition', 'project', 'author', 'reporter']) {
        if (fields.includes(field) && !linkFields.includes(field)) linkFields.push(field);
      }
      if (fields.includes('category') && !linkFields.includes('categories')) linkFields.push('categories');
      if (fields.includes('labelReferences') && !linkFields.includes('labels')) linkFields.push('labels');
      if (fields.includes('targetVersionReferences')) linkFields.push('targetVersions', 'version');
      if (fields.includes('observedVersionReferences') && !linkFields.includes('observedInVersions')) {
        linkFields.push('observedInVersions');
      }
      const withLinkTitles = linkFields.length
        ? await readOpenProjectLinkTitles(get, withDetails, linkFields, { singleCategoryOnly: !fields.includes('labels'), servicePath, base })
        : withDetails;
      if (needsHierarchy && !/^[1-9]\d{0,15}$/.test(projectId)) throw new Error('Invalid OpenProject project ID');
      const { _embedded: hierarchyEmbedded, ...hierarchyWarnings } = needsHierarchy
        ? await readOpenProjectHierarchyMetadata(get, projectId, withLinkTitles, new Map(), servicePath, base) : {};
      const withCompletion = fields.includes('dueComplete') || fields.includes('status') || fields.includes('statusMetadata')
        ? await readOpenProjectCompletion(get, withLinkTitles, {
          servicePath,
          base,
          includeCompletion: fields.includes('dueComplete'),
          includeStatusMetadata: fields.includes('statusMetadata'),
        })
        : withLinkTitles;
      const memberRoles = [];
      if (fields.includes('openProjectPeople')) memberRoles.push('assignee');
      if (fields.includes('openProjectResponsiblePeople')) memberRoles.push('responsible');
      const memberSnapshots = memberRoles.length ? await readOpenProjectMemberSnapshots(get, withCompletion, memberRoles, servicePath, base) : undefined;
      const watcherSnapshots = fields.includes('openProjectWatchers')
        ? await readOpenProjectWatcherSnapshots(get, withCompletion, servicePath, base) : undefined;
      return { _type: 'WorkPackageCollection', total, count: total, ...hierarchyWarnings,
        ...(watcherSnapshots ? { watcherSnapshots } : {}), ...(memberSnapshots ? { memberSnapshots } : {}), ...(timeEntries ? { timeEntries } : {}),
        ...(timeEntries === null ? { timeEntriesUnavailable: true } : {}),
        ...(openProjectPlanningCatalog ? { openProjectPlanningCatalog: { ...openProjectPlanningCatalog, projectId } } : {}),
        ...(openProjectPlanningLookup ? { openProjectPlanningLookup } : {}), _embedded: {
        elements: withCompletion, ...hierarchyEmbedded, ...(sprints.length ? { sprints } : {}), ...(versions.length ? { versions } : {}),
      } };
    }
    if (!rows.length) throw new Error('Incomplete OpenProject pagination');
  }
  throw new Error('Sync pagination did not finish');
}

// The services WeKan imports from through their API (models/lib/apiSyncSources.js),
// read with the same clients and the same SSRF-guarded request as that import
// (server/lib/apiImportRequest.js); `projectKey` is the id of what was chosen
// from the service's list. Not in a Sandstorm grain, where the import is not
// either: a grain reaches other sites only through Powerbox grants.
function apiSyncFetcher(type, client, request = () => apiImportRequest) {
  // `client` and `request` are functions, read at the call: the module's
  // imports are not there yet when the table below is built in a test.
  return async (syncSource, credential, { notionBodyResume, notionRollupResume } = {}) => {
    if (inGrain()) throw new Error('Sync from this service is not available in Sandstorm.');
    const { apiSyncCredentials, DEPENDENCY_SYNC_SOURCES, SUBTASK_SYNC_SOURCES } = require('/models/lib/apiSyncSources');
    const { cleanApiImportCredentials } = require('/models/lib/apiImportServices');
    const sign = cleanApiImportCredentials(type, apiSyncCredentials(type, syncSource, credential));
    try {
      const api = client();
      const fields = DEPENDENCY_SYNC_SOURCES.includes(type) || SUBTASK_SYNC_SOURCES.includes(type) || ['youtrackapi', 'todoistapi', 'notionapi', 'planka', 'kanboard', 'basecamp', 'deck', 'kanbanflow', 'trellolist', 'teams', 'businessmapapi', 'plannerapi', 'fizzyapi'].includes(type)
        ? [syncSource.fields] : [];
      if (type === 'notionapi') fields.push(syncSource.notionBodyAfter, notionBodyResume, notionRollupResume);
      return await (api.fetchForSync || api.fetch)(sign, String(syncSource.projectKey || ''), request(), ...fields);
    } catch (error) {
      throw syncFetchError(error);
    }
  };
}

export const LIST_SYNC_FETCHERS = {
  confluence: apiSyncFetcher('confluence', () => confluenceClient),
  youtrackapi: apiSyncFetcher('youtrackapi', () => youtrackapiClient),
  focalboardapi: apiSyncFetcher('focalboardapi', () => focalboardapiClient),
  zenkit: apiSyncFetcher('zenkit', () => zenkitClient),
  tasksorgcaldav: apiSyncFetcher('tasksorgcaldav', () => tasksorgcaldavClient),
  mstodo: apiSyncFetcher('mstodo', () => mstodoClient),
  onenote: apiSyncFetcher('onenote', () => onenoteClient),
  ticktickapi: apiSyncFetcher('ticktickapi', () => ticktickapiClient),
  googlekeep: apiSyncFetcher('googlekeep', () => googlekeepClient),
  teams: apiSyncFetcher('teams', () => teamsClient),
  googletasks: apiSyncFetcher('googletasks', () => googletasksClient),
  linearapi: apiSyncFetcher('linearapi', () => linearapiClient),
  clickupapi: apiSyncFetcher('clickupapi', () => clickupapiClient),
  asana: apiSyncFetcher('asana', () => asanaClient),
  mondayapi: apiSyncFetcher('mondayapi', () => mondayapiClient),
  wrikeapi: apiSyncFetcher('wrikeapi', () => wrikeapiClient),
  redmineapi: apiSyncFetcher('redmineapi', () => redmineapiClient),
  todoistapi: apiSyncFetcher('todoistapi', () => todoistapiClient),
  teamworkapi: apiSyncFetcher('teamworkapi', () => teamworkapiClient),
  basecamp: apiSyncFetcher('basecamp', () => basecampClient),
  meistertaskapi: apiSyncFetcher('meistertaskapi', () => meistertaskapiClient),
  mslistsapi: apiSyncFetcher('mslistsapi', () => mslistsapiClient),
  plannerapi: apiSyncFetcher('plannerapi', () => plannerapiClient),
  businessmapapi: apiSyncFetcher('businessmapapi', () => businessmapapiClient),
  fizzyapi: apiSyncFetcher('fizzyapi', () => fizzyapiClient),
  quireapi: apiSyncFetcher('quireapi', () => quireapiClient),
  kanbanflow: apiSyncFetcher('kanbanflow', () => kanbanflowClient),
  kanboard: apiSyncFetcher('kanboard', () => kanboardClient),
  azuredevopsapi: apiSyncFetcher('azuredevopsapi', () => azuredevopsapiClient),
  deck: apiSyncFetcher('deck', () => deckClient),
  planeapi: apiSyncFetcher('planeapi', () => planeapiClient),
  vikunjaapi: apiSyncFetcher('vikunjaapi', () => vikunjaapiClient),
  planka: apiSyncFetcher('planka', () => plankaClient),
  notionapi: apiSyncFetcher('notionapi', () => notionapiClient),
  taiga: apiSyncFetcher('taiga', () => taigaClient),
  trellolist: apiSyncFetcher('trellolist', () => trellolistClient),
  jira: fetchJiraIssues,
  openproject: fetchOpenProjectWorkPackages,
  github: fetchGithubIssues,
  gitea: fetchGiteaIssues,
  forgejo: fetchGiteaIssues,
  gitlab: fetchGitlabIssues,
};
