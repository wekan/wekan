import { jiraRemoteLinkRecord } from '../jiraRemoteLinks.js';
import { jiraNumericHistoryId, jiraNumericHistoryNames } from '../jiraEstimateMapping.js';
import { jiraHistoryFieldMatches, jiraPlanningFields } from '../jiraScrumPlanning.js';
import { jiraComponentPeople, jiraProjectComponents } from '../jiraProjectComponents.js';
import { jiraProjectCategory } from '../jiraProjectCategory.js';
import { jiraProjectIdentity, jiraProjectAvatars, jiraProjectClassification, jiraIssueSecurityScheme, jiraProjectFeatures, jiraProjectHierarchy, jiraPermissionScheme, jiraNotificationScheme, jiraLegacyFieldConfiguration, jiraFieldScheme, jiraFieldSchemeField, jiraProjectRoles, jiraIssueTypeScheme, jiraIssueTypeScreenScheme, jiraScreenId, jiraScreenSchemeDetails, jiraScreenRecord, jiraScreenTabDetails, jiraWorkflowScheme, jiraProjectPriorities } from '../jiraProjectIdentity.js';
import { jiraProjectStatuses } from '../jiraProjectStatuses.js';
import { readJiraIssueVoters } from '../jiraIssueVoters.js';
import { validJiraResolutionTimestamp } from '../jiraSyncTextFields.js';
import {
  assertJiraImportVisibility,
  JiraImportVisibilityError,
  jiraCommentHasNoKnownRestriction,
  verifyJiraDataCenterIssueSecurity,
} from '../jiraImportVisibility.js';

const MAX_PAGES = 200;
const MAX_ISSUES = 20000;

export function jiraApiClient({ url, username, token }, request) {
  const cloud = new URL(url).hostname.endsWith('.atlassian.net');
  if (cloud && !username) throw new Error('Jira Cloud requires the account email');
  const Authorization = username
    ? `Basic ${Buffer.from(`${username}:${token}`).toString('base64')}` : `Bearer ${token}`;
  const headers = { Authorization, Accept: 'application/json' };
  return {
    cloud,
    get: path => request(url + path, { method: 'GET', headers }),
    post: (path, body, emptyStatus) => request(url + path, { method: 'POST', headers, body, emptyStatus }),
    put: (path, body) => request(url + path, { method: 'PUT', headers, body }),
    uploadAttachment: (path, body, multipartBoundary) => request(url + path, {
      method: 'POST', headers: { ...headers, 'X-Atlassian-Token': 'no-check' }, body, multipartBoundary,
    }),
  };
}

export function jiraPublicSyncAttachments(rows, sourceUrl) {
  if (!Array.isArray(rows) || rows.length > 1000 || typeof sourceUrl !== 'string') return undefined;
  const source = new URL(sourceUrl);
  const cloud = source.hostname.endsWith('.atlassian.net');
  const servicePath = source.pathname.replace(/\/+$/, '');
  const files = [];
  const seen = new Set();
  for (const row of rows) {
    const { id, filename, size, content } = row || {};
    const key = String(id);
    if (!/^[1-9]\d{0,15}$/.test(key) || seen.has(key) || typeof filename !== 'string' || !filename.trim() ||
        !Number.isSafeInteger(size) || size < 1 || size > 32 * 1024 * 1024) continue;
    let url;
    if (cloud) {
      url = new URL('/rest/api/3/attachment/content/' + key + '?redirect=false', source);
    } else {
      try {
        url = new URL(content);
      } catch {
        continue;
      }
      const prefix = servicePath + '/secure/attachment/' + key + '/';
      if (url.origin !== source.origin || !url.pathname.startsWith(prefix) ||
          !url.pathname.slice(prefix.length) || url.pathname.slice(prefix.length).includes('/') || url.search || url.hash) continue;
    }
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) continue;
    seen.add(key);
    files.push({ path: 'jira:' + key, url: url.href, name: filename, size, revision: JSON.stringify([filename, size]) });
  }
  return files;
}

export async function listSyncStatuses(credentials, projectKey, request) {
  if (!/^[A-Za-z0-9_]{1,100}$/.test(projectKey)) throw new Error('Choose a Jira project key.');
  const { cloud, get } = jiraApiClient(credentials, request);
  const types = await get(`/rest/api/${cloud ? '3' : '2'}/project/${encodeURIComponent(projectKey)}/statuses`);
  if (!Array.isArray(types) || types.length > MAX_ISSUES) throw new Error('Invalid Jira project statuses.');
  const byId = new Map();
  for (const type of types) {
    if (!Array.isArray(type?.statuses) || type.statuses.length > MAX_ISSUES) throw new Error('Invalid Jira project statuses.');
    for (const status of type.statuses) {
      const id = String(status?.id ?? '');
      if (!/^[1-9]\d{0,15}$/.test(id) || typeof status.name !== 'string' || !status.name.trim() ||
          (byId.has(id) && byId.get(id) !== status.name)) throw new Error('Invalid Jira status.');
      byId.set(id, status.name);
      if (byId.size > MAX_ISSUES) throw new Error('Too many Jira statuses.');
    }
  }
  return [...byId].map(([id, name]) => ({ id, name }));
}

export async function listSyncSavedFilters(credentials, projectKey, request) {
  if (!/^[A-Za-z0-9_]{1,100}$/.test(projectKey)) throw new Error('Choose a Jira project key.');
  const { cloud, get } = jiraApiClient(credentials, request);
  const choices = new Map();
  const add = rows => {
    if (!Array.isArray(rows) || choices.size + rows.length > MAX_ISSUES) {
      throw new Error('Invalid Jira saved filter list.');
    }
    for (const row of rows) {
      const id = String(row?.id ?? '');
      if (!/^[1-9]\d{0,15}$/.test(id) || typeof row.name !== 'string' || !row.name.trim() || choices.has(id)) {
        throw new Error('Invalid or repeated Jira saved filter.');
      }
      choices.set(id, { id, name: row.name });
    }
  };
  if (!cloud) {
    add(await get('/rest/api/2/filter/favourite'));
    return [...choices.values()];
  }
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const startAt = choices.size;
    const result = await get('/rest/api/3/filter/search?startAt=' + startAt + '&maxResults=100');
    if (result?.startAt !== startAt || (result.isLast !== undefined && typeof result.isLast !== 'boolean')) {
      throw new Error('Invalid Jira saved filter pagination.');
    }
    add(result.values);
    if (result.isLast === true || (result.isLast === undefined && choices.size === result.total)) {
      return [...choices.values()];
    }
    if (!result.values.length) break;
  }
  throw new Error('Jira saved filter pagination did not finish.');
}

export async function list(credentials, request) {
  const { cloud, get } = jiraApiClient(credentials, request);
  const choices = rows => rows.filter(project => typeof project?.key === 'string')
    .map(project => ({ id: project.key, name: project.name || project.key }));
  if (!cloud) {
    const projects = await get('/rest/api/2/project');
    if (!Array.isArray(projects)) throw new Error('Invalid Jira project list');
    return choices(projects);
  }
  const projects = [], keys = new Set();
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const result = await get(`/rest/api/3/project/search?startAt=${projects.length}&maxResults=100`);
    const rows = result?.values;
    if (!Array.isArray(rows) || result.startAt !== projects.length ||
        (result.isLast !== undefined && typeof result.isLast !== 'boolean') ||
        rows.length + projects.length > MAX_ISSUES) throw new Error('Invalid Jira project pagination');
    for (const project of rows) {
      const key = project?.key;
      if (typeof key !== 'string' || !/^[A-Z][A-Z0-9_]{0,99}$/i.test(key) || keys.has(key.toUpperCase())) {
        throw new Error('Invalid or repeated Jira project key');
      }
      keys.add(key.toUpperCase());
      projects.push(project);
    }
    if (result.isLast === true || (result.isLast === undefined && projects.length === result.total)) {
      return choices(projects);
    }
    if (!rows.length) break;
  }
  throw new Error('Jira project pagination did not finish');
}

export function jiraCreateMetadataTotal(result, rows, cloud, offset, previousTotal, kind) {
  const start = cloud ? result?.startAt : (result?.startAt ?? result?.start);
  const reportedTotal = result?.total;
  const total = reportedTotal ?? previousTotal;
  if (!Array.isArray(rows) || start !== offset ||
      (reportedTotal == null ? cloud || typeof result.last !== 'boolean'
        : !Number.isSafeInteger(reportedTotal) || (previousTotal !== undefined && reportedTotal !== previousTotal)) ||
      (total !== undefined && (total < offset + rows.length || (result.last === true && total !== offset + rows.length)))) {
    throw new Error(`Invalid Jira ${kind} metadata`);
  }
  return total;
}

export async function listCreateIssueTypes(credentials, projectKey, request, includeSubtasks = false) {
  if (!/^[A-Z][A-Z0-9_]{0,99}$/i.test(projectKey)) throw new Error('Invalid Jira project key');
  const { cloud, get } = jiraApiClient(credentials, request);
  const base = `/rest/api/${cloud ? 3 : 2}/issue/createmeta`;
  const choices = rows => rows
    .filter(row => (row?.subtask === false || (includeSubtasks && row?.subtask === true)) && typeof row.id === 'string' &&
      /^[1-9]\d{0,15}$/.test(row.id) && typeof row.name === 'string' && row.name.trim())
    .map(({ id, name, subtask }) => ({ id, name, ...(subtask ? { subtask } : {}) }));
  const types = [];
  const seen = new Set();
  let total;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    let result;
    try {
      result = await get(`${base}/${projectKey}/issuetypes?startAt=${types.length}&maxResults=100`);
    } catch (error) {
      if (cloud || page !== 0 || error.status !== 404) throw error;
      const legacy = await get(`${base}?projectKeys=${projectKey}`);
      const project = legacy?.projects?.find(project => project.key === projectKey);
      if (!Array.isArray(project?.issuetypes)) throw new Error('Invalid Jira issue type metadata');
      return choices(project.issuetypes);
    }
    const rows = cloud ? result?.issueTypes : result?.values;
    total = jiraCreateMetadataTotal(result, rows, cloud, types.length, total, 'issue type');
    if (rows.some(row => typeof row?.id !== 'string')) {
      throw new Error('Invalid Jira issue type metadata');
    }
    for (const row of rows) {
      if (seen.has(row.id)) throw new Error('Repeated Jira issue type metadata');
      seen.add(row.id);
      types.push(row);
    }
    if (result.last === true || types.length === total) return choices(types);
    if (!rows.length) throw new Error('Incomplete Jira issue type metadata');
  }
  throw new Error('Jira issue type pagination did not finish');
}

// Create metadata lists the available types, but project metadata supplies
// their levels. Intersect the two so an unavailable type cannot be selected.
export async function listJiraCloudCreateHierarchy(client, projectKey, createTypes) {
  if (!client.cloud || !/^[A-Z][A-Z0-9_]{0,99}$/i.test(projectKey)) return [];
  let project;
  try {
    project = await client.get(`/rest/api/3/project/${projectKey}`);
  } catch (error) {
    if ([400, 403, 404].includes(error.status)) return [];
    throw error;
  }
  if (typeof project?.key !== 'string' || project.key.toUpperCase() !== projectKey.toUpperCase() || !Array.isArray(project.issueTypes)) return [];
  const levels = new Map();
  for (const type of project.issueTypes) {
    if (typeof type?.id !== 'string' || levels.has(type.id) ||
        !Number.isSafeInteger(type.hierarchyLevel) || type.hierarchyLevel < -1) return [];
    levels.set(type.id, type.hierarchyLevel);
  }
  return createTypes.filter(type => levels.has(type.id) && Boolean(type.subtask) === (levels.get(type.id) === -1))
    .map(type => ({ ...type, hierarchyLevel: levels.get(type.id) }));
}

async function issueRecords(get, path, key, options = '') {
  const rows = [];
  const seen = new Set();
  let total;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const result = await get(`${path}?startAt=${rows.length}&maxResults=100${options}`);
    if (!Array.isArray(result?.[key]) || result.startAt !== rows.length ||
        !Number.isSafeInteger(result.total) || result.total < 0 || result.total > MAX_ISSUES ||
        (total !== undefined && total !== result.total)) {
      throw new Error('Invalid Jira issue details page');
    }
    total = result.total;
    for (const row of result[key]) {
      if (typeof row?.id !== 'string' || !row.id || seen.has(row.id)) throw new Error('Invalid or repeated Jira issue detail');
      seen.add(row.id);
      rows.push(row);
    }
    if (rows.length === total) return { ...result, [key]: rows, startAt: 0 };
    if (!result[key].length || rows.length > total) throw new Error('Incomplete Jira issue details');
  }
  throw new Error('Jira issue detail pagination did not finish');
}

function temporaryJiraReadFailure(error) {
  const status = error?.status;
  return status === 408 || (status >= 500 && status < 600);
}

// Cloud has a dedicated paginated endpoint. Validate scope before making
// per-issue requests and keep unavailable history distinct from an empty list.
export async function readJiraCloudIssueHistories(get, projectKey, issues) {
  const match = typeof projectKey === 'string' && /^[A-Z][A-Z0-9_]{0,99}$/i.test(projectKey);
  const prefix = match && projectKey.toUpperCase() + '-';
  const keys = new Set();
  for (const issue of issues) {
    const key = typeof issue?.key === 'string' ? issue.key.toUpperCase() : '';
    if (!prefix || !key.startsWith(prefix) || !/^[1-9]\d*$/.test(key.slice(prefix.length)) || keys.has(key)) {
      throw new Error('Unexpected Jira history source issue');
    }
    keys.add(key);
  }

  const result = [];
  for (const { changelog: _embeddedHistory, ...issue } of issues) {
    if (issue.fields?.security !== null) {
      result.push({ ...issue, jiraHistoryUnavailable: true });
      continue;
    }
    try {
      const { values: histories } = await issueRecords(get, `/rest/api/3/issue/${issue.key}/changelog`, 'values');
      result.push({ ...issue, changelog: { histories, oldestFirst: true } });
    } catch (error) {
      if (![403, 404].includes(error.status) && !temporaryJiraReadFailure(error)) throw error;
      result.push({ ...issue, jiraHistoryUnavailable: true });
    }
  }
  return result;
}

export function completeJiraDataCenterHistories(issues) {
  return issues.map(issue => {
    const { changelog, ...row } = issue;
    if (issue.fields?.security !== null || !Array.isArray(changelog?.histories) ||
        changelog.startAt !== 0 || changelog.total !== changelog.histories.length ||
        changelog.histories.length > MAX_ISSUES) return { ...row, jiraHistoryUnavailable: true };
    const ids = new Set();
    for (const record of changelog.histories) {
      const id = typeof record?.id === 'string' || Number.isSafeInteger(record?.id) ? String(record.id) : '';
      if (!id || ids.has(id)) return { ...row, jiraHistoryUnavailable: true };
      ids.add(id);
    }
    return issue;
  });
}

function jiraHistorySnapshotTime(value) {
  if (!validJiraResolutionTimestamp(value)) return undefined;
  const fraction = /\.(\d+)/.exec(value)?.[1] || '';
  // Date.parse only keeps milliseconds. Keep the remaining precision for the snapshot check.
  return Date.parse(value) + ':' + fraction.padEnd(9, '0').slice(3);
}

// Data Center search may omit the expanded changelog or return only part of it.
// The individual issue endpoint can supply it without changing the search snapshot.
export async function readJiraDataCenterIssueHistories(get, projectKey, issues) {
  const validated = completeJiraDataCenterHistories(issues);
  const project = projectKey.toUpperCase();
  const prefix = project + '-';
  for (const [index, issue] of issues.entries()) {
    const { changelog, fields } = issue;
    const snapshotTime = jiraHistorySnapshotTime(fields?.updated);
    const truncated = Array.isArray(changelog?.histories) && Number.isSafeInteger(changelog.total) &&
      changelog.total > changelog.histories.length && changelog.total <= MAX_ISSUES;
    if (validated[index].jiraHistoryUnavailable !== true || fields?.security !== null ||
        (changelog != null && !truncated) || snapshotTime === undefined ||
        !/^[1-9]\d{0,19}$/.test(String(issue.id))) continue;
    const key = issue.key.toUpperCase();
    if (!key.startsWith(prefix) || !/^[1-9]\d*$/.test(key.slice(prefix.length))) continue;
    const detail = await readOptionalIssueDetail(get,
      `/rest/api/2/issue/${encodeURIComponent(issue.key)}?fields=security,updated,project&expand=changelog`)
      .catch(error => {
        if (!temporaryJiraReadFailure(error)) throw error;
        return undefined;
      });
    const detailProjectKey = detail?.fields?.project?.key;
    if (String(detail?.id) !== String(issue.id) || typeof detail?.key !== 'string' || detail.key.toUpperCase() !== key ||
        detail.fields?.security !== null || jiraHistorySnapshotTime(detail.fields.updated) !== snapshotTime ||
        typeof detailProjectKey !== 'string' || detailProjectKey.toUpperCase() !== project ||
        (truncated && detail.changelog?.total !== changelog.total)) continue;
    validated[index] = completeJiraDataCenterHistories([{ ...issue, changelog: detail.changelog }])[0];
  }
  return validated;
}

async function readJiraServiceRequestComments(get, issueKey) {
  const path = `/rest/servicedeskapi/request/${issueKey}/comment`;
  const comments = [];
  const seen = new Set();
  let start = 0;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    let result;
    try {
      result = await get(`${path}?start=${start}&limit=100&public=true&internal=false`);
    } catch (error) {
      // Jira project search also returns issues without a customer request.
      if (start === 0 && error.status === 404) return undefined;
      throw error;
    }
    const rows = result?.values;
    if (!Array.isArray(rows) || result.start !== start || typeof result.isLastPage !== 'boolean' ||
        start + rows.length > MAX_ISSUES) {
      throw new Error('Invalid Jira service request comments page');
    }
    for (const row of rows) {
      if (typeof row?.id !== 'string' || !/^[1-9]\d*$/.test(row.id) || seen.has(row.id)) {
        throw new Error('Invalid or repeated Jira service request comment');
      }
      seen.add(row.id);
      // Agents can read internal comments. Require an explicit public flag
      // even when the server accepts the request's visibility filters.
      if (row.public === true) comments.push({ ...row, created: row.created?.iso8601 });
    }
    if (result.isLastPage) return comments;
    if (!rows.length) throw new Error('Incomplete Jira service request comments');
    start += rows.length;
  }
  throw new Error('Jira service request comment pagination did not finish');
}

export async function readJiraSyncWebLinks(get, version, result) {
  const issues = [];
  for (const issue of result.issues) {
    // The issue key is taken from the authorized search and used only on the Jira origin.
    const raw = typeof issue?.key === 'string' && /^[A-Z][A-Z0-9_]{0,99}-[1-9]\d{0,19}$/i.test(issue.key)
      ? await get(`/rest/api/${version}/issue/${issue.key}/remotelink`).catch(() => undefined) : undefined;
    const records = Array.isArray(raw) ? raw.map(link => jiraRemoteLinkRecord(link?.object, link?.relationship)) : undefined;
    const { jiraRemoteLinks, jiraWebLinksUnavailable, ...row } = issue;
    issues.push(records && records.every(Boolean)
      ? { ...row, jiraRemoteLinks: records } : { ...row, jiraWebLinksUnavailable: true });
  }
  return { ...result, issues };
}

export async function readJiraSyncComments(get, version, projectKey, result, expandProperties = false) {
  if (typeof projectKey !== 'string' || !/^[A-Z][A-Z0-9_]{0,99}$/i.test(projectKey)) {
    throw new Error('Invalid Jira project key');
  }
  if (!result.issues.length) return result;
  if (result.issues.some(issue => issue?.fields?.security !== null)) {
    throw new Error('Jira comment sync contains restricted issues or cannot verify their visibility. WeKan cannot preserve their visibility permissions; the sync was not performed.');
  }
  const base = `/rest/api/${version}`;
  const project = await get(`${base}/project/${projectKey}`);
  if (typeof project?.key !== 'string' || project.key.toUpperCase() !== projectKey.toUpperCase() ||
      !['software', 'business', 'service_desk'].includes(project.projectTypeKey)) {
    throw new Error('Jira comment sync requires a Software, Business or Service Management project');
  }
  const issues = [];
  let count = 0;
  const prefix = project.key.toUpperCase() + '-';
  for (const issue of result.issues) {
    if (typeof issue?.key !== 'string' || !issue.key.toUpperCase().startsWith(prefix) ||
        !/^[1-9]\d*$/.test(issue.key.slice(prefix.length))) {
      throw new Error('Unexpected Jira comment source issue');
    }
    const comments = project.projectTypeKey === 'service_desk'
      ? await readJiraServiceRequestComments(get, issue.key)
      : (await issueRecords(get, `${base}/issue/${issue.key}/comment`, 'comments',
        expandProperties && version === 3 ? '&expand=properties' : '')).comments;
    if (comments === undefined) {
      issues.push({ ...issue, syncComments: undefined });
      continue;
    }
    count += comments.length;
    if (count > MAX_ISSUES) throw new Error('Jira comment sync limit exceeded');
    if (comments.some(comment => !/^[1-9]\d*$/.test(comment.id))) throw new Error('Invalid Jira comment ID');
    issues.push({ ...issue, syncComments: comments.filter(jiraCommentHasNoKnownRestriction) });
  }
  return { ...result, issues, commentProjectType: project.projectTypeKey };
}

async function agilePages(get, path, parameters) {
  const rows = [];
  const ids = new Set();
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const query = new URLSearchParams({ ...parameters, startAt: String(rows.length), maxResults: '100' });
    const result = await readOptionalIssueDetail(get, `${path}?${query}`).catch(error => {
      // Jira may expose issues and project metadata while requiring sign-in for Agile.
      if (error.status !== 401) throw error;
      return undefined;
    });
    if (result === undefined) return null;
    if (!Array.isArray(result?.values) || result.startAt !== rows.length ||
        (result.isLast !== undefined && typeof result.isLast !== 'boolean') ||
        rows.length + result.values.length > MAX_ISSUES) throw new Error('Invalid Jira Agile page');
    for (const record of result.values) {
      const id = record?.id;
      if (!Number.isSafeInteger(id) || id < 1 || ids.has(id)) throw new Error('Invalid or repeated Jira Agile record ID');
      ids.add(id);
      rows.push(record);
    }
    if (result.isLast === true || (result.isLast === undefined && rows.length === result.total)) return rows;
    if (!result.values.length) break;
  }
  throw new Error('Incomplete Jira Agile pagination');
}

export async function readJiraProjectSprints(get, projectKey) {
  const boards = await agilePages(get, '/rest/agile/1.0/board', { projectKeyOrId: projectKey, type: 'scrum' });
  if (boards === null) return { jiraProjectSprintsUnavailable: true };
  const sprints = new Map();
  const ambiguous = new Set();
  let unavailable = false;
  for (const { id } of boards) {
    const page = await agilePages(get, `/rest/agile/1.0/board/${id}/sprint`, {});
    if (page === null) { unavailable = true; continue; }
    for (const sprint of page) {
      // Jira boards can display sprints owned by other boards.
      if (sprint.originBoardId !== id || ambiguous.has(sprint.id)) continue;
      if (sprints.has(sprint.id)) {
        // The catalog changed while reading boards. Neither owner is authoritative.
        sprints.delete(sprint.id);
        ambiguous.add(sprint.id);
        unavailable = true;
        continue;
      }
      sprints.set(sprint.id, sprint);
      if (sprints.size + ambiguous.size > MAX_ISSUES) throw new Error('Jira project sprint limit exceeded');
    }
  }
  return { jiraProjectSprints: [...sprints.values()], ...(unavailable ? { jiraProjectSprintsUnavailable: true } : {}) };
}

async function readJiraProjectCatalog(get, cloud, projectKey, resource, limit) {
  const project = `/rest/api/${cloud ? 3 : 2}/project/${encodeURIComponent(projectKey)}`;
  let firstPage;
  try {
    const result = await get(`${project}/${resource}s`);
    if (Array.isArray(result) && result.length <= limit) return result;
    // Compass-backed projects can return a page even from /components.
    if (!cloud || resource !== 'component' || !Array.isArray(result?.values)) {
      throw new Error(`Invalid Jira project ${resource}s`);
    }
    firstPage = result;
  } catch (error) {
    if (error.status === 403 || (!cloud && error.status === 404)) return undefined;
    if (!cloud || ![404, 413].includes(error.status)) throw error;
  }
  const rows = [];
  const ids = new Set();
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const result = page === 0 && firstPage
      ? firstPage : await readOptionalIssueDetail(get, `${project}/${resource}?startAt=${rows.length}&maxResults=100`);
    if (result === undefined) return undefined;
    if (!Array.isArray(result?.values) || result.startAt !== rows.length || typeof result.isLast !== 'boolean' ||
        rows.length + result.values.length > limit) throw new Error(`Invalid Jira project ${resource} page`);
    for (const record of result.values) {
      const id = String(record?.id ?? '');
      if (!/^[1-9]\d{0,15}$/.test(id) || ids.has(id)) throw new Error(`Invalid or repeated Jira project ${resource} ID`);
      ids.add(id);
      rows.push(record);
    }
    if (result.isLast) return rows;
    if (!result.values.length) break;
  }
  throw new Error(`Incomplete Jira project ${resource} pagination`);
}

export async function readJiraProjectVersions(get, cloud, projectKey, limit = MAX_ISSUES) {
  return readJiraProjectCatalog(get, cloud, projectKey, 'version', limit);
}

export async function readJiraProjectComponents(get, cloud, projectKey) {
  return readJiraProjectCatalog(get, cloud, projectKey, 'component', MAX_ISSUES);
}

function includeScrumHistory(fields) {
  return !fields?.length || fields.includes('scrum');
}

function scrumIssueHistory(issue, numericFields, numericNames, sprintField) {
  const { changelog, ...row } = issue;
  if (issue.fields?.security !== null || !Array.isArray(changelog?.histories)) return row;
  const histories = changelog.histories.flatMap(history => {
    const items = (Array.isArray(history?.items) ? history.items : []).flatMap(item => {
      if (!item) return [];
      const fieldId = jiraNumericHistoryId(item, numericNames);
      const values = { from: item.from, fromString: item.fromString,
        ...(Object.hasOwn(item, 'to') ? { to: item.to } : {}),
        ...(Object.hasOwn(item, 'toString') ? { toString: item.toString } : {}) };
      if (numericFields.has(fieldId)) return [{ fieldId, ...values }];
      if (jiraHistoryFieldMatches(item, 'issue type', 'issuetype')) return [{ fieldId: 'issuetype', ...values }];
      const field = jiraHistoryFieldMatches(item, 'sprint', sprintField) ? 'sprint'
        : jiraHistoryFieldMatches(item, 'status', 'status') ? 'status'
          : jiraHistoryFieldMatches(item, 'resolution', 'resolution') ? 'resolution' : null;
      return field ? [{ field, ...values }] : [];
    });
    return items.length ? [{ created: history.created, items }] : [];
  });
  return { ...row, changelog: { histories, ...(changelog.oldestFirst === true ? { oldestFirst: true } : {}) } };
}

async function completeIssueRecords({ issues, names, schema }, get, cloud, fields, projectKey) {
  const includeComments = !fields?.length || fields.includes('comments');
  const includeWorklogs = !fields?.length || fields.includes('dates');
  const includeWatchers = !fields?.length || fields.includes('people');
  const includeLinks = !fields?.length || fields.includes('description');
  const apiVersion = cloud ? 3 : 2;
  const base = `/rest/api/${apiVersion}/issue`;
  for (const issue of issues) {
    const issuePath = `${base}/${encodeURIComponent(issue.key)}`;
    for (const [field, key] of [['comment', 'comments'], ['worklog', 'worklogs']]) {
      if (field === 'comment' ? !includeComments : !includeWorklogs) continue;
      const current = issue.fields?.[field];
      const count = current?.[key]?.length || 0;
      const spent = issue.fields?.timetracking?.timeSpentSeconds ?? issue.fields?.timespent;
      const missingWorklogs = field === 'worklog' && !Array.isArray(current?.worklogs) &&
        Number.isSafeInteger(spent) && spent > 0;
      if (!(missingWorklogs || current?.total > count || current?.startAt > 0)) continue;
      try {
        issue.fields[field] = await issueRecords(get, `${issuePath}/${field}`, key);
      } catch (error) {
        if (![403, 404].includes(error.status)) throw error;
      }
    }
    const watches = issue.fields?.watches || issue.fields?.watcher;
    if (includeWatchers && watches?.watchCount > 0 &&
        !Array.isArray(issue.watchers) && !Array.isArray(issue.watchers?.watchers) &&
        !Array.isArray(watches.watchers)) {
      const result = await readOptionalIssueDetail(get, `${issuePath}/watchers`);
      if (Array.isArray(result?.watchers)) issue.watchers = result.watchers;
    }
    const votes = issue.fields?.votes;
    if (includeWatchers && votes?.votes > 0 && !Array.isArray(votes.voters)) {
      const voters = await readJiraIssueVoters(get, apiVersion, issue.key);
      if (voters !== undefined) votes.voters = voters;
    }
    if (includeLinks && !Array.isArray(issue.remotelinks) && !Array.isArray(issue.remoteLinks)) {
      const result = await readOptionalIssueDetail(get, `${issuePath}/remotelink`);
      if (Array.isArray(result)) issue.remotelinks = result;
    }
  }
  assertJiraImportVisibility({ issues });
  const issuesWithComments = includeComments
    ? issues.filter(issue => issue.fields?.comment?.comments?.length) : [];
  if (issuesWithComments.length) {
    const projectPath = `/rest/api/${apiVersion}/project/${encodeURIComponent(projectKey)}`;
    let project = await readOptionalIssueDetail(get, projectPath);
    let identity = jiraProjectIdentity(project);
    if (identity && identity.key.toUpperCase() !== projectKey.toUpperCase() &&
        !identity.previousKeys?.includes(projectKey.toUpperCase()) && !cloud) {
      const expanded = await readOptionalIssueDetail(get, projectPath + '?expand=projectKeys');
      const expandedIdentity = jiraProjectIdentity(expanded);
      if (expandedIdentity?.key.toUpperCase() === identity.key.toUpperCase() &&
          (!identity.id || !expandedIdentity.id || identity.id === expandedIdentity.id)) {
        project = expanded;
        identity = expandedIdentity;
      }
    }
    if (!identity || (identity.key.toUpperCase() !== projectKey.toUpperCase() &&
        !identity.previousKeys?.includes(projectKey.toUpperCase())) ||
        !['software', 'business', 'service_desk'].includes(project.projectTypeKey)) {
      throw new JiraImportVisibilityError();
    }
    if (project.projectTypeKey === 'service_desk') {
      const prefix = `${project.key.toUpperCase()}-`;
      for (const issue of issuesWithComments) {
        const key = typeof issue.key === 'string' ? issue.key.toUpperCase() : '';
        if (!key.startsWith(prefix) || !/^[1-9]\d{0,19}$/.test(key.slice(prefix.length))) {
          throw new JiraImportVisibilityError();
        }
        const publicComments = await readJiraServiceRequestComments(get, issue.key);
        const publicIds = new Set((publicComments || [])
          .filter(jiraCommentHasNoKnownRestriction)
          .map(comment => comment.id));
        if (!publicComments || issue.fields.comment.comments.some(comment =>
          typeof comment?.id !== 'string' || !publicIds.has(comment.id))) {
          throw new JiraImportVisibilityError();
        }
      }
    }
  }
  let historyIssues = includeComments || includeScrumHistory(fields)
    ? cloud ? await readJiraCloudIssueHistories(get, projectKey, issues) : await readJiraDataCenterIssueHistories(get, projectKey, issues)
    : issues;
  if (!includeComments && includeScrumHistory(fields)) {
    const numericFields = new Set(Object.keys(schema || {}).filter(id =>
      /^customfield_\d{1,20}$/.test(id) && schema[id]?.type === 'number'));
    const numericNames = jiraNumericHistoryNames({ names, schema });
    const sprintField = jiraPlanningFields({ names, schema }).sprint;
    historyIssues = historyIssues.map(issue => scrumIssueHistory(issue, numericFields, numericNames, sprintField));
  }
  let projectPlanning = {};
  if (!fields?.length || fields.includes('scrum')) {
    const versions = await readJiraProjectVersions(get, cloud, projectKey);
    if (versions === undefined) projectPlanning = { jiraProjectVersionsUnavailable: true };
    else projectPlanning = { jiraProjectVersions: versions };
    Object.assign(projectPlanning, await readJiraProjectSprints(get, projectKey));
    const types = await readOptionalIssueDetail(get, `/rest/api/${apiVersion}/project/${encodeURIComponent(projectKey)}/statuses`);
    if (Array.isArray(types)) {
      const statuses = types.flatMap(type => Array.isArray(type?.statuses) ? type.statuses.map(status => ({
        id: status?.id, category: status?.statusCategory?.key, name: status?.name,
        description: status?.description, categoryName: status?.statusCategory?.name,
        issueTypeId: type.id, issueTypeName: type.name,
      })) : []);
      if (statuses.length <= MAX_ISSUES) projectPlanning.jiraProjectStatuses = jiraProjectStatuses(statuses);
    }
  }
  let projectLabels = {};
  if (!fields?.length || fields.includes('labels')) {
    const components = await readJiraProjectComponents(get, cloud, projectKey);
    if (components === undefined) projectLabels = { jiraProjectComponentsUnavailable: true };
    else {
      const projectComponents = jiraProjectComponents(components);
      const peopleByName = new Map();
      if (!fields?.length || fields.includes('people')) {
        for (const component of components) {
          const name = typeof component?.name === 'string' ? component.name.trim() : '';
          if (name && !peopleByName.has(name)) peopleByName.set(name, Object.fromEntries(jiraComponentPeople(component)));
        }
      }
      projectLabels = { board: { labels: [...projectComponents.keys()] },
        jiraProjectComponents: [...projectComponents].map(([name, metadata]) => ({ name, ...metadata, ...peopleByName.get(name) })) };
    }
  }
  let projectBoard;
  let jiraProjectDetailsUnavailable = false;
  if (includeLinks) {
    const matchesKey = (project, key) => typeof project?.key === 'string' &&
      project.key.toUpperCase() === key.toUpperCase();
    const projectRows = issues.map(issue => issue.fields?.project).filter(project => typeof project?.key === 'string');
    const embeddedProjects = projectRows.filter(project => matchesKey(project, projectKey));
    const pickEmbedded = rows => rows.find(project => typeof project.description === 'string') || rows[0];
    let embeddedProject = pickEmbedded(embeddedProjects);
    const projectPath = `/rest/api/${apiVersion}/project/${encodeURIComponent(projectKey)}`;
    const projectDetails = typeof embeddedProject?.description === 'string' && Object.hasOwn(embeddedProject, 'projectCategory') &&
      Array.isArray(embeddedProject.issueTypes) && Object.hasOwn(embeddedProject, 'lead') &&
      (cloud || Array.isArray(embeddedProject.projectKeys))
      ? embeddedProject : await readOptionalIssueDetail(get, projectPath + (cloud ? '' : '?expand=projectKeys'))
        .catch(error => {
          if (!temporaryJiraReadFailure(error)) throw error;
          jiraProjectDetailsUnavailable = true;
          return undefined;
        });
    const detailsIdentity = jiraProjectIdentity(projectDetails);
    const aliasVerified = detailsIdentity?.previousKeys?.includes(projectKey.toUpperCase()) &&
      projectRows.every(project => {
        if (!matchesKey(project, detailsIdentity.key) && !matchesKey(project, projectKey)) return false;
        const identity = jiraProjectIdentity(project);
        return !detailsIdentity.id || !identity?.id || identity.id === detailsIdentity.id;
      });
    if (aliasVerified) {
      embeddedProject = pickEmbedded(projectRows.filter(project => matchesKey(project, detailsIdentity.key))) || embeddedProject;
    }
    const embeddedIdentity = jiraProjectIdentity(embeddedProject);
    const matchingDetails = detailsIdentity && (matchesKey(projectDetails, projectKey) || aliasVerified) &&
      (!detailsIdentity.id || !embeddedIdentity?.id || detailsIdentity.id === embeddedIdentity.id);
    const project = matchingDetails ? projectDetails : embeddedProject;
    const projectIdentity = matchingDetails ? { ...embeddedIdentity, ...detailsIdentity } : embeddedIdentity;
    // A restored project can still appear archived or deleted in search results.
    if (projectIdentity?.archived === false) delete projectIdentity.archivedDate;
    if (projectIdentity?.deleted === false) {
      delete projectIdentity.deletedDate;
      delete projectIdentity.retentionTillDate;
    }
    if (matchingDetails && embeddedIdentity) {
      for (const [field, normalize] of [
        ['issueTypeScheme', jiraIssueTypeScheme],
        ['issueTypeScreenScheme', jiraIssueTypeScreenScheme],
        ['fieldScheme', jiraFieldScheme],
        ['fieldConfigurationScheme', jiraLegacyFieldConfiguration],
        ['workflowScheme', jiraWorkflowScheme],
        ['issueSecurityScheme', jiraIssueSecurityScheme],
        ['permissionScheme', jiraPermissionScheme],
        ['notificationScheme', jiraNotificationScheme],
      ]) {
        const embedded = embeddedIdentity[field];
        const details = detailsIdentity[field];
        if (embedded && details && embedded.id === details.id &&
            (details.id || (details.name && embedded.name === details.name))) {
          projectIdentity[field] = normalize({ ...embedded, ...details });
        }
      }
    }
    if (projectIdentity) {
      if (project.lead === null) delete projectIdentity.leadDisplayName;
      if (includeWatchers) {
        const path = `/rest/api/${apiVersion}/project/${encodeURIComponent(projectIdentity.id || projectIdentity.key)}`;
        const read = suffix => readOptionalIssueDetail(get, path + suffix).catch(error => {
          if (![400, 401].includes(error.status) && !temporaryJiraReadFailure(error)) throw error;
          return undefined;
        });
        const embeddedSecurityScheme = projectIdentity.issueSecurityScheme;
        if (!embeddedSecurityScheme?.levels) {
          const source = await read('/issuesecuritylevelscheme');
          const scheme = jiraIssueSecurityScheme({ ...source, defaultLevelId: source?.defaultSecurityLevelId });
          if (scheme && (!embeddedSecurityScheme || embeddedSecurityScheme.id === scheme.id)) {
            const security = { ...embeddedSecurityScheme, ...scheme };
            if (source.defaultSecurityLevelId === null) delete security.defaultLevelId;
            projectIdentity.issueSecurityScheme = security;
          }
        }
        const embeddedPermissionScheme = projectIdentity.permissionScheme;
        if (!embeddedPermissionScheme?.grants) {
          const source = await read('/permissionscheme?expand=permissions');
          const grants = Array.isArray(source?.permissions) && source.permissions.map(row => ({
            id: row?.id, permission: row?.permission, holderType: row?.holder?.type,
          }));
          const scheme = jiraPermissionScheme({ ...source, grants });
          if (scheme && (!embeddedPermissionScheme || embeddedPermissionScheme.id === scheme.id)) {
            projectIdentity.permissionScheme = { ...embeddedPermissionScheme, ...scheme };
          }
        }
        const embeddedNotificationScheme = projectIdentity.notificationScheme;
        if (!embeddedNotificationScheme?.events) {
          const source = await read('/notificationscheme' + (cloud ? '?expand=notificationSchemeEvents' : ''));
          const events = Array.isArray(source?.notificationSchemeEvents) && source.notificationSchemeEvents.map(row => ({
            ...row?.event,
            recipientTypes: Array.isArray(row?.notifications) ? row.notifications.map(rule => rule?.notificationType) : undefined,
          }));
          const scheme = jiraNotificationScheme({ ...source, events });
          if (scheme && (!embeddedNotificationScheme || embeddedNotificationScheme.id === scheme.id)) {
            projectIdentity.notificationScheme = { ...embeddedNotificationScheme, ...scheme };
          }
        }
        const embeddedClassification = projectIdentity.classification;
        const defaultLevelKeys = ['defaultClassificationLevel', 'organizationClassificationLevel'];
        if (cloud && [...defaultLevelKeys, 'classificationLevels', 'containerOverride']
          .some(key => !Object.hasOwn(embeddedClassification || {}, key))) {
          const config = await read('/classification-config');
          const classification = { ...embeddedClassification, ...jiraProjectClassification(config) };
          for (const key of defaultLevelKeys) {
            if (config?.[key] === null) delete classification[key];
          }
          if (!classification.defaultClassificationLevel && config?.defaultClassificationLevel !== null) {
            const fallback = await read('/classification-level/default');
            Object.assign(classification, jiraProjectClassification({ defaultClassificationLevel: fallback?.classification }));
          }
          if (Object.keys(classification).length) projectIdentity.classification = classification;
          else delete projectIdentity.classification;
        }
        if (cloud) {
          const details = await read('/roledetails');
          const detailedRoles = Array.isArray(details) ? jiraProjectRoles(details, projectIdentity) : undefined;
          if (detailedRoles?.length && detailedRoles.length === details.length) {
            const roles = new Map((projectIdentity.roles || []).map(role => [role.id, role]));
            for (const role of detailedRoles) roles.set(role.id, { ...roles.get(role.id), ...role });
            const combined = jiraProjectRoles([...roles.values()], projectIdentity);
            if (combined) projectIdentity.roles = combined;
          }
        }
        if (!projectIdentity.roles) {
          const catalog = jiraProjectRoles(await read('/role'), projectIdentity);
          if (catalog) projectIdentity.roles = catalog;
        }
        if (!cloud && projectIdentity.roles?.length) {
          // Data Center has one request per role. Build each request from the
          // confirmed project and numeric role ID, never the supplied link.
          for (const [index, role] of projectIdentity.roles.slice(0, 50).entries()) {
            if (role.description !== undefined) continue;
            const detail = await read('/role/' + role.id);
            const [confirmed] = jiraProjectRoles([detail], projectIdentity) || [];
            if (confirmed?.id === role.id && confirmed.name === role.name) {
              projectIdentity.roles[index] = { ...role, ...confirmed };
            }
          }
        }
      }
      const embeddedAvatars = projectIdentity.avatars;
      if ((!fields?.length || fields.includes('scrum')) && (!embeddedAvatars?.system || !embeddedAvatars?.custom)) {
        const path = `/rest/api/${apiVersion}/project/${encodeURIComponent(projectIdentity.id || projectIdentity.key)}/avatars`;
        const source = await readOptionalIssueDetail(get, path).catch(error => {
          if (![400, 401].includes(error.status) && !temporaryJiraReadFailure(error)) throw error;
          return undefined;
        });
        const avatars = jiraProjectAvatars(source);
        if (avatars) projectIdentity.avatars = jiraProjectAvatars({ ...embeddedAvatars, ...avatars }) || avatars;
      }
      if (cloud && projectIdentity.id && projectIdentity.projectTypeKey === 'software' &&
          (!fields?.length || fields.includes('scrum')) && !projectIdentity.features) {
        const path = '/rest/api/3/project/' + projectIdentity.id + '/features';
        const source = await readOptionalIssueDetail(get, path).catch(error => {
          if (![400, 401].includes(error.status) && !temporaryJiraReadFailure(error)) throw error;
          return undefined;
        });
        if (Array.isArray(source?.features) && source.features.length <= 1000 &&
            source.features.every(feature => jiraScreenId(feature?.projectId) === projectIdentity.id)) {
          const features = jiraProjectFeatures(source.features.map(feature => ({
            id: feature.feature, name: feature.localisedName, description: feature.localisedDescription,
            state: feature.state, prerequisites: feature.prerequisites, toggleLocked: feature.toggleLocked,
          })));
          if (features) projectIdentity.features = features;
        }
      }
      const teamManaged = projectIdentity.simplified === true || projectIdentity.style === 'NEXT_GEN';
      if (cloud && projectIdentity.id && teamManaged &&
          (!fields?.length || fields.includes('scrum')) && !projectIdentity.hierarchy) {
        const path = '/rest/api/3/project/' + projectIdentity.id + '/hierarchy';
        const source = await readOptionalIssueDetail(get, path).catch(error => {
          if (![400, 401].includes(error.status) && !temporaryJiraReadFailure(error)) throw error;
          return undefined;
        });
        if (jiraScreenId(source?.projectId) === projectIdentity.id) {
          const hierarchy = jiraProjectHierarchy(source.hierarchy);
          if (hierarchy) projectIdentity.hierarchy = hierarchy;
        }
      }
      const embeddedIssueTypeScheme = projectIdentity.issueTypeScheme;
      if (cloud && projectIdentity.id && !teamManaged &&
          (!fields?.length || fields.includes('scrum')) && !embeddedIssueTypeScheme?.issueTypeIds) {
        const scheme = await readJiraCloudProjectScheme(get, projectIdentity.id, {
          expectedSchemeId: embeddedIssueTypeScheme?.id,
        });
        if (scheme) projectIdentity.issueTypeScheme = { ...embeddedIssueTypeScheme, ...scheme };
      }
      const embeddedScreenScheme = projectIdentity.issueTypeScreenScheme;
      if (cloud && projectIdentity.id && !teamManaged &&
          (!fields?.length || fields.includes('custom-fields'))) {
        const scheme = embeddedScreenScheme?.issueTypeMappings ? embeddedScreenScheme
          : await readJiraCloudProjectScheme(get, projectIdentity.id, {
            screenScheme: true, expectedSchemeId: embeddedScreenScheme?.id,
          });
        if (scheme) {
          projectIdentity.issueTypeScreenScheme = await readJiraCloudScreens(
            get, { ...embeddedScreenScheme, ...scheme }, projectIdentity.key,
          );
        }
      }
      const embeddedFieldScheme = projectIdentity.fieldScheme;
      if (cloud && projectIdentity.id && !teamManaged &&
          (!fields?.length || fields.includes('custom-fields')) && !embeddedFieldScheme?.fields) {
        const scheme = await readJiraCloudFieldScheme(get, projectIdentity.id, embeddedFieldScheme?.id);
        if (scheme) {
          projectIdentity.fieldScheme = { ...embeddedFieldScheme, ...scheme };
        } else if (!embeddedFieldScheme) {
          const embeddedLegacy = projectIdentity.fieldConfigurationScheme;
          const configuredIds = new Set(embeddedLegacy?.configurations?.map(row => row.id));
          const complete = embeddedLegacy?.issueTypeMappings?.every(row => configuredIds.has(row.fieldConfigurationId));
          if (!embeddedLegacy?.isDefault && !complete) {
            const legacy = await readJiraLegacyFieldConfiguration(get, projectIdentity.id, embeddedLegacy);
            if (legacy) {
              projectIdentity.fieldConfigurationScheme = jiraLegacyFieldConfiguration({
                ...embeddedLegacy, ...legacy,
                ...(legacy.issueTypeMappings ? { configurations: legacy.configurations } : {}),
              });
            }
          }
        }
      }
      const embeddedWorkflowScheme = projectIdentity.workflowScheme;
      if ((!fields?.length || fields.includes('scrum')) && (!embeddedWorkflowScheme?.issueTypeMappings || !embeddedWorkflowScheme.defaultWorkflow)) {
        const scheme = await readJiraWorkflowScheme(get, cloud, projectIdentity, project.simplified);
        if (scheme && (!embeddedWorkflowScheme || (embeddedWorkflowScheme.id === scheme.id &&
          (scheme.id || embeddedWorkflowScheme.name === scheme.name)))) {
          projectIdentity.workflowScheme = { ...embeddedWorkflowScheme, ...scheme };
        }
      }
      const embeddedPriorities = projectIdentity.priorities;
      if ((!fields?.length || fields.includes('scrum')) && (!embeddedPriorities || embeddedPriorities.some(priority => !priority.name))) {
        const catalog = await readJiraProjectPriorities(get, cloud, projectIdentity, names?.priority);
        if (catalog && (!projectIdentity.prioritySchemeId || !catalog.prioritySchemeId ||
            projectIdentity.prioritySchemeId === catalog.prioritySchemeId)) {
          const existing = new Map(embeddedPriorities?.map(priority => [priority.id, priority]));
          const priorities = catalog.priorities.map(priority => {
            const { name, description, statusColor } = existing.get(priority.id) || {};
            return { ...(name ? { name } : {}), ...(description !== undefined ? { description } : {}),
              ...(statusColor ? { statusColor } : {}), ...priority };
          });
          Object.assign(projectIdentity, catalog, { priorities });
        }
      }
      const projectCategory = jiraProjectCategory(
        Object.hasOwn(project, 'projectCategory') ? project.projectCategory : embeddedProject?.projectCategory);
      const description = typeof project.description === 'string' ? project.description : embeddedProject?.description;
      projectBoard = {
        ...(projectCategory ? { projectCategory } : {}),
        projectIdentity,
        ...(projectIdentity.name ? { name: projectIdentity.name } : {}),
        ...(typeof description === 'string' ? { description } : {}),
      };
    }
  }
  return { issues: historyIssues, names, schema, ...projectPlanning, ...projectLabels,
    ...(jiraProjectDetailsUnavailable ? { jiraProjectDetailsUnavailable } : {}),
    ...(projectBoard && Object.keys(projectBoard).length ? { board: { ...projectLabels.board, ...projectBoard } } : {}),
  };
}

async function readJiraCloudFieldScheme(get, projectId, expectedSchemeId) {
  const root = '/rest/api/3/config/fieldschemes';
  const read = path => readOptionalIssueDetail(get, path).catch(error => {
    if (![400, 401].includes(error.status) && !temporaryJiraReadFailure(error)) throw error;
    return undefined;
  });
  const page = await read(root + '?projectId=' + projectId);
  if (page?.isLast !== true || page.startAt !== 0 ||
      (page.total !== undefined && page.total !== 1) ||
      !Array.isArray(page.values) || page.values.length !== 1) return undefined;
  const [record] = page.values;
  const projects = record?.matchedFilters?.projectIds;
  if (!Array.isArray(projects) || !projects.some(id => jiraScreenId(id) === projectId)) return undefined;
  const scheme = jiraFieldScheme(record);
  if (expectedSchemeId && scheme?.id !== expectedSchemeId) return undefined;
  if (!scheme || scheme.fieldsCount > 1000) return scheme;
  const fields = [];
  let total = scheme.fieldsCount;
  for (let pageNumber = 0; pageNumber < MAX_PAGES; pageNumber++) {
    const query = new URLSearchParams({ startAt: String(fields.length), maxResults: '100' });
    const details = await read(root + '/' + scheme.id + '/fields?' + query);
    if (!Array.isArray(details?.values) || details.startAt !== fields.length ||
        typeof details.isLast !== 'boolean' || fields.length + details.values.length > 1000) return scheme;
    if (details.total !== undefined) {
      if (!Number.isSafeInteger(details.total) || details.total < fields.length + details.values.length ||
          details.total > 1000 || (total !== undefined && total !== details.total)) return scheme;
      total = details.total;
    }
    const records = details.values.map(jiraFieldSchemeField);
    if (records.some(row => !row)) return scheme;
    fields.push(...records);
    if (details.isLast) {
      if (total !== undefined && total !== fields.length) return scheme;
      return jiraFieldScheme({ ...scheme, fields });
    }
    if (!records.length) return scheme;
  }
  return scheme;
}

async function readJiraLegacyFieldConfiguration(get, projectId, embedded) {
  const expectedSchemeId = embedded?.id;
  const root = '/rest/api/3/fieldconfigurationscheme';
  const read = path => readOptionalIssueDetail(get, path).catch(error => {
    if (![400, 401, 410].includes(error.status) && !temporaryJiraReadFailure(error)) throw error;
    return undefined;
  });
  const page = await read(root + '/project?projectId=' + projectId);
  if (page?.isLast !== true || page.startAt !== 0 || !Array.isArray(page.values) || page.values.length !== 1 ||
      (page.total !== undefined && page.total !== 1)) return undefined;
  const [record] = page.values;
  if (!Array.isArray(record?.projectIds) || !record.projectIds.some(id => jiraScreenId(id) === projectId)) return undefined;
  if (record.fieldConfigurationScheme == null) return expectedSchemeId ? undefined : { isDefault: true };
  const scheme = jiraLegacyFieldConfiguration(record.fieldConfigurationScheme);
  if (!scheme?.id || (expectedSchemeId && scheme.id !== expectedSchemeId)) return undefined;

  const readPages = async (path, params, limit) => {
    const values = [];
    let total;
    for (let pageNumber = 0; pageNumber < MAX_PAGES; pageNumber++) {
      const query = new URLSearchParams({ ...params, startAt: String(values.length), maxResults: '100' });
      const page = await read(path + '?' + query);
      if (!Array.isArray(page?.values) || page.startAt !== values.length ||
          typeof page.isLast !== 'boolean' || values.length + page.values.length > limit) return undefined;
      values.push(...page.values);
      if (page.total !== undefined) {
        if (!Number.isSafeInteger(page.total) || page.total < values.length ||
            page.total > limit || (total !== undefined && total !== page.total)) return undefined;
        total = page.total;
      }
      if (page.isLast) return total === undefined || total === values.length ? values : undefined;
      if (!page.values.length) return undefined;
    }
  };

  const issueTypeMappings = await readPages(root + '/mapping', { fieldConfigurationSchemeId: scheme.id }, 1000);
  if (!issueTypeMappings || issueTypeMappings.some(row => jiraScreenId(row?.fieldConfigurationSchemeId) !== scheme.id)) {
    return scheme;
  }
  const mapped = jiraLegacyFieldConfiguration({ ...scheme, issueTypeMappings });
  const ids = [...new Set(mapped.issueTypeMappings?.map(row => row.fieldConfigurationId))];
  const mappedIds = new Set(ids);
  const configurations = (embedded?.configurations || []).filter(row => mappedIds.has(row.id));
  const embeddedIds = new Set(configurations.map(row => row.id));
  let remaining = 1000 - configurations.reduce((count, row) => count + row.fields.length, 0);
  // Bound requests even when each configuration has no field settings.
  for (const id of ids.filter(id => !embeddedIds.has(id)).slice(0, MAX_PAGES)) {
    const fields = await readPages('/rest/api/3/fieldconfiguration/' + id + '/fields', {}, remaining);
    if (!fields) continue;
    const validated = jiraLegacyFieldConfiguration({ ...mapped, configurations: [{ id, fields }] });
    if (validated.configurations?.length) {
      configurations.push(validated.configurations[0]);
      remaining -= fields.length;
    }
  }
  return { ...mapped, ...(configurations.length ? { configurations } : {}) };
}

async function readJiraCloudProjectScheme(get, projectId, { screenScheme = false, expectedSchemeId } = {}) {
  const read = path => readOptionalIssueDetail(get, path).catch(error => {
    if (![400, 401].includes(error.status) && !temporaryJiraReadFailure(error)) throw error;
    return undefined;
  });
  const property = screenScheme ? 'issueTypeScreenScheme' : 'issueTypeScheme';
  const parameter = property + 'Id';
  const root = '/rest/api/3/' + property.toLowerCase();
  const page = await read(root + '/project?projectId=' + projectId);
  if (page?.isLast !== true || page.startAt !== 0 || (page.total !== undefined && page.total !== 1) ||
      !Array.isArray(page.values) || page.values.length !== 1) return undefined;
  const [match] = page.values;
  if (!Array.isArray(match?.projectIds) || !match.projectIds.some(id => jiraScreenId(id) === projectId)) return undefined;
  const normalize = screenScheme ? jiraIssueTypeScreenScheme : jiraIssueTypeScheme;
  const scheme = normalize(match[property]);
  if (expectedSchemeId && scheme?.id !== expectedSchemeId) return undefined;
  if (!scheme || scheme.issueTypeIds || scheme.issueTypeMappings) return scheme;
  const entries = new Map();
  let total;
  for (let pageNumber = 0; pageNumber < MAX_PAGES; pageNumber++) {
    const query = new URLSearchParams({ [parameter]: scheme.id, startAt: String(entries.size), maxResults: '100' });
    const mappings = await read(root + '/mapping?' + query);
    if (!Array.isArray(mappings?.values) || mappings.startAt !== entries.size ||
        typeof mappings.isLast !== 'boolean' || entries.size + mappings.values.length > 1000) return scheme;
    if (mappings.total !== undefined) {
      if (!Number.isSafeInteger(mappings.total) || mappings.total < entries.size + mappings.values.length ||
          mappings.total > 1000 || (total !== undefined && total !== mappings.total)) return scheme;
      total = mappings.total;
    }
    for (const row of mappings.values) {
      const issueTypeId = row?.issueTypeId;
      if (row?.[parameter] !== scheme.id || typeof issueTypeId !== 'string' ||
          (!/^[1-9]\d{0,15}$/.test(issueTypeId) && !(screenScheme && issueTypeId === 'default')) ||
          entries.has(issueTypeId)) return scheme;
      entries.set(issueTypeId, row.screenSchemeId);
    }
    if (mappings.isLast) {
      if (total !== undefined && total !== entries.size) return scheme;
      return normalize(screenScheme ? { ...scheme, issueTypeMappings: [...entries].map(([issueTypeId, screenSchemeId]) =>
        ({ issueTypeId, screenSchemeId })) } : { ...scheme, issueTypeIds: [...entries.keys()] });
    }
    if (!mappings.values.length) break;
  }
  return scheme;
}

async function readJiraCloudScreens(get, scheme, projectKey) {
  if (!scheme.issueTypeMappings?.length) return scheme;
  const read = path => readOptionalIssueDetail(get, path).catch(error => {
    if (![400, 401].includes(error.status) && !temporaryJiraReadFailure(error)) throw error;
    return undefined;
  });
  const catalog = async (path, ids) => {
    const rows = new Map();
    const requested = [...ids];
    for (let at = 0; at < requested.length; at += 50) {
      const batch = new Set(requested.slice(at, at + 50));
      let offset = 0;
      let total;
      for (let pageNumber = 0; pageNumber < MAX_PAGES; pageNumber++) {
        const query = new URLSearchParams({ startAt: String(offset), maxResults: '50' });
        for (const id of batch) query.append('id', id);
        const page = await read(path + '?' + query);
        if (!Array.isArray(page?.values) || page.startAt !== offset || typeof page.isLast !== 'boolean' ||
            !Number.isSafeInteger(page.total) || page.total > batch.size || page.total < offset + page.values.length ||
            (total !== undefined && total !== page.total)) return undefined;
        total = page.total;
        for (const row of page.values) {
          const id = jiraScreenId(row?.id);
          if (!batch.has(id) || rows.has(id)) return undefined;
          rows.set(id, row);
        }
        offset += page.values.length;
        if (page.isLast) break;
        if (!page.values.length) return undefined;
      }
      if (offset !== total) return undefined;
    }
    return [...rows.values()];
  };
  const schemeIds = new Set(scheme.issueTypeMappings.map(row => row.screenSchemeId));
  const embeddedSchemes = scheme.screenSchemes || [];
  const missingSchemes = new Set([...schemeIds].filter(id => !embeddedSchemes.some(row => row.id === id)));
  const fetchedSchemes = jiraScreenSchemeDetails(await catalog('/rest/api/3/screenscheme', missingSchemes), missingSchemes);
  const screenSchemes = [...embeddedSchemes, ...(fetchedSchemes || [])];
  if (!screenSchemes.length) return scheme;
  const ids = new Set(screenSchemes.flatMap(row => Object.values(row.screens)));
  const embeddedScreens = scheme.screens || [];
  const missingScreens = new Set([...ids].filter(id => !embeddedScreens.some(row => row.id === id)));
  const fetchedScreens = (await catalog('/rest/api/3/screens', missingScreens))?.map(jiraScreenRecord);
  const screens = [...embeddedScreens, ...(fetchedScreens?.every(Boolean) ? fetchedScreens : [])];
  if (!screens.length) return { ...scheme, screenSchemes };
  const project = '?projectKey=' + encodeURIComponent(projectKey);
  for (const [index, screen] of screens.entries()) {
    const path = '/rest/api/3/screens/' + screen.id + '/tabs';
    const tabs = screen.tabs ?? jiraScreenTabDetails(await read(path + project));
    if (!tabs) continue;
    const completeTabs = [];
    for (const tab of tabs) {
      const fields = tab.fields ?? await read(path + '/' + tab.id + '/fields' + project);
      completeTabs.push(Array.isArray(fields) ? { ...tab, fields } : tab);
    }
    screens[index] = { ...screen, tabs: completeTabs };
  }
  return jiraIssueTypeScreenScheme({ ...scheme, screenSchemes, screens });
}

async function readJiraWorkflowScheme(get, cloud, project, simplified) {
  if (cloud && (!project.id || simplified === true)) return undefined;
  const path = cloud ? '/rest/api/3/workflowscheme/project?projectId=' + project.id
    : '/rest/api/2/project/' + encodeURIComponent(project.id || project.key) + '/workflowscheme';
  const data = await readOptionalIssueDetail(get, path).catch(error => {
    if (![400, 401].includes(error.status) && !temporaryJiraReadFailure(error)) throw error;
    return undefined;
  });
  if (!cloud) return jiraWorkflowScheme(data);
  if (!Array.isArray(data?.values) || data.values.length !== 1) return undefined;
  const [association] = data.values;
  if (!Array.isArray(association?.projectIds) || !association.projectIds.some(id => jiraScreenId(id) === project.id)) return undefined;
  return jiraWorkflowScheme(association.workflowScheme);
}

async function readJiraProjectPriorities(get, cloud, project, fieldName) {
  const read = path => readOptionalIssueDetail(get, path).catch(error => {
    if (![400, 401].includes(error.status) && !temporaryJiraReadFailure(error)) throw error;
    return undefined;
  });
  if (!cloud) {
    const path = '/rest/api/2/project/' + encodeURIComponent(project.id || project.key) + '/priorityscheme';
    const scheme = await read(path);
    if (!Array.isArray(scheme?.optionIds)) return undefined;
    const rows = jiraProjectPriorities(scheme.optionIds.map(id => ({ id })));
    if (!rows) return undefined;
    const catalog = jiraProjectPriorities(await read('/rest/api/2/priority')) || [];
    const byId = new Map(catalog.map(row => [row.id, row]));
    const defaultId = String(scheme.defaultOptionId ?? '');
    const hasDefault = rows.some(row => row.id === defaultId);
    const priorities = rows.map(row => {
      const { name, description, statusColor } = byId.get(row.id) || {};
      return { ...row, name, description, statusColor,
        ...(hasDefault ? { isDefault: row.id === defaultId } : {}) };
    });
    const normalized = jiraProjectIdentity({ key: project.key, priorities, priorityCatalogName: scheme.name,
      prioritySchemeId: String(scheme.id ?? '') });
    return { priorities: normalized.priorities,
      ...(normalized.prioritySchemeId ? { prioritySchemeId: normalized.prioritySchemeId } : {}),
      ...(normalized.priorityCatalogName ? { priorityCatalogName: normalized.priorityCatalogName } : {}) };
  }
  if (!project.id) return undefined;
  const rows = [];
  let total;
  for (let index = 0; index < MAX_PAGES; index++) {
    const query = new URLSearchParams({ projectId: project.id, startAt: String(rows.length), maxResults: '50' });
    const page = await read('/rest/api/3/priority/search?' + query);
    if (!Array.isArray(page?.values) || page.startAt !== rows.length || typeof page.isLast !== 'boolean' ||
        rows.length + page.values.length > 1000) return undefined;
    rows.push(...page.values);
    if (page.total !== undefined) {
      if (!Number.isSafeInteger(page.total) || page.total < rows.length || page.total > 1000 ||
          (total !== undefined && total !== page.total)) return undefined;
      total = page.total;
    }
    if (page.isLast) {
      const priorities = (total === undefined || total === rows.length) && jiraProjectPriorities(rows);
      if (!priorities) return undefined;
      const { priorityCatalogName } = jiraProjectIdentity({ key: project.key, priorityCatalogName: fieldName });
      return { priorities, ...(priorityCatalogName ? { priorityCatalogName } : {}) };
    }
    if (!page.values.length) break;
  }
  return undefined;
}

async function readOptionalIssueDetail(get, path) {
  try {
    return await get(path);
  } catch (error) {
    if (![403, 404].includes(error.status)) throw error;
  }
}

export async function fetch(credentials, id, request, fields) {
  if (typeof id !== 'string' || !/^[A-Z][A-Z0-9_]{0,99}$/i.test(id)) throw new Error('Choose a Jira project');
  const { cloud, get } = jiraApiClient(credentials, request);
  const issues = [];
  const tokens = new Set();
  const keys = new Set();
  const ids = new Set();
  const query = new URLSearchParams({ jql: `project = "${id}" ORDER BY key ASC`, maxResults: '100',
    fields: '*all', expand: !cloud && (includeScrumHistory(fields) || fields.includes('comments')) ? 'names,schema,changelog' : 'names,schema' });
  const path = cloud ? '/rest/api/3/search/jql' : '/rest/api/2/search';
  let total, names, schema;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    if (!cloud) query.set('startAt', String(issues.length));
    const response = await get(`${path}?${query}`);
    if (!Array.isArray(response?.issues)) throw new Error('Invalid Jira issue page');
    if (!cloud) {
      if (response.startAt !== issues.length || !Number.isSafeInteger(response.total) ||
          response.total < 0 || response.total > MAX_ISSUES || (total !== undefined && total !== response.total)) {
        throw new Error('Invalid Jira issue pagination');
      }
      total = response.total;
    }
    names ??= response.names;
    schema ??= response.schema;
    for (const issue of response.issues) {
      if (typeof issue?.key !== 'string' || !issue.key.trim() || keys.has(issue.key)) throw new Error('Invalid or repeated Jira issue');
      if (!issue.fields || typeof issue.fields !== 'object' ||
          ((cloud || Object.hasOwn(issue.fields, 'security')) && issue.fields.security !== null)) {
        throw new JiraImportVisibilityError();
      }
      if (issue.id != null) {
        const id = String(issue.id);
        if (ids.has(id)) throw new Error('Repeated Jira issue ID during pagination');
        ids.add(id);
      }
      keys.add(issue.key);
      issues.push(issue);
      if (issues.length > MAX_ISSUES) throw new Error('Jira issue limit exceeded');
    }
    if (!cloud) {
      if (issues.length === total) {
        const verified = await verifyJiraDataCenterIssueSecurity(get, issues);
        return completeIssueRecords({ issues: verified, names, schema }, get, cloud, fields, id);
      }
      if (issues.length > total || !response.issues.length) throw new Error('Incomplete Jira issue pagination');
      continue;
    }
    if (response.isLast === true) return completeIssueRecords({ issues, names, schema }, get, cloud, fields, id);
    const token = response.nextPageToken;
    if (typeof token !== 'string' || !token || token.length > 10000 || tokens.has(token)) {
      throw new Error('Incomplete or repeating Jira Cloud pagination');
    }
    tokens.add(token);
    query.set('nextPageToken', token);
  }
  throw new Error('Jira issue pagination did not finish');
}
