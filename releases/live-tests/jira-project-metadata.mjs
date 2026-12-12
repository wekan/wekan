import { isDeepStrictEqual } from 'node:util';
import { fetch as importProject } from '../../models/lib/apiImport/jira.js';
import { formatters } from '../../models/lib/externalExportFormatters.js';

async function readJson(address, options) {
  const response = await fetch(address, { ...options, redirect: 'error', signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw Object.assign(new Error('Jira returned a failed response.'), { status: response.status });
  return response.json();
}

export default async function run({ log = console.log, read = readJson } = {}) {
  const url = process.env.WEKAN_LIVE_JIRA_URL?.trim().replace(/\/+$/, '');
  const token = process.env.WEKAN_LIVE_JIRA_TOKEN?.trim();
  const project = process.env.WEKAN_LIVE_JIRA_PROJECT?.trim();
  const username = process.env.WEKAN_LIVE_JIRA_USERNAME?.trim();
  if (!url || !token || !project) {
    log('SKIP jira-project-metadata: set WEKAN_LIVE_JIRA_URL, WEKAN_LIVE_JIRA_TOKEN and WEKAN_LIVE_JIRA_PROJECT');
    return 'skipped';
  }
  let site;
  try {
    site = new URL(url);
  } catch {
    throw new Error('Provide a valid Jira HTTPS installation URL.');
  }
  if (site.protocol !== 'https:' || site.username || site.password || site.search || site.hash) {
    throw new Error('Provide a Jira HTTPS installation URL without credentials, a query or a fragment.');
  }
  const cloud = site.hostname.endsWith('.atlassian.net');
  if (cloud && !username) throw new Error('Set WEKAN_LIVE_JIRA_USERNAME to the Jira Cloud account email.');

  let sourceAvatars;
  let sourceClassification;
  let result;
  try {
    result = await importProject({ url, token, username }, project, async (address, options) => {
      const target = new URL(address);
      if (options.method !== 'GET' || target.origin !== site.origin ||
          !target.pathname.startsWith(site.pathname.replace(/\/+$/, '') + '/rest/')) {
        throw new Error('Invalid read-only Jira request.');
      }
      const payload = await read(address, options);
      if (target.pathname.endsWith('/avatars')) sourceAvatars = payload;
      if (target.pathname.endsWith('/classification-config')) sourceClassification = payload;
      return payload;
    }, ['description', 'people', 'scrum']);
  } catch {
    throw new Error('Could not read the configured Jira project. Check the URL, project key and account permissions.');
  }
  const identity = result.board?.projectIdentity;
  if (identity?.key?.toUpperCase() !== project.toUpperCase()) {
    throw new Error('The imported Jira metadata did not identify the configured project.');
  }
  const selected = sourceAvatars?.custom?.find(row => (row.isSelected ?? row.selected) === true);
  if (!selected || !identity.avatars?.custom?.some(row => row.id === String(selected.id) && row.isSelected === true)) {
    throw new Error('Use a Jira project with a selected custom avatar visible through the project avatars API.');
  }
  if (cloud) {
    const { classification } = identity;
    const ids = sourceClassification?.classificationLevels?.map(level => level.id);
    const imported = classification?.classificationLevels?.map(level => level.id);
    if (!ids?.length || !isDeepStrictEqual([...ids].sort(), imported && [...imported].sort()) ||
        !sourceClassification.defaultClassificationLevel?.id ||
        classification?.defaultClassificationLevel?.id !== sourceClassification.defaultClassificationLevel.id ||
        !sourceClassification.organizationClassificationLevel?.id ||
        classification?.organizationClassificationLevel?.id !== sourceClassification.organizationClassificationLevel.id) {
      throw new Error('Use a Jira Cloud project with visible permitted levels, a project default and an organization default.');
    }
  }
  const exported = formatters.jira({ board: { title: 'Board' }, items: [], jiraProjectIdentity: identity });
  if (!isDeepStrictEqual(JSON.parse(JSON.stringify(exported)).board.projectIdentity, identity)) {
    throw new Error('The Jira JSON export did not preserve the imported project metadata.');
  }
  log(cloud
    ? 'PASS jira-project-metadata: verified a selected custom avatar and classification configuration'
    : 'PASS jira-project-metadata: verified a selected custom avatar');
  return 'passed';
}
