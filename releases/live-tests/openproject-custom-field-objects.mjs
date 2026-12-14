import { isDeepStrictEqual } from 'node:util';
import { fetch as fetchProject } from '../../models/lib/apiImport/openproject.js';
import { parseOpenProject } from '../../models/lib/externalParsers.js';
import { formatters } from '../../models/lib/externalExportFormatters.js';
import { planListSyncReconcile } from '../../models/lib/listSyncReconcile.js';
import time from '../../models/lib/listSyncTimeEstimates.js';
import durations from '../../models/lib/openProjectDurations.js';
import coverage from '../../server/lib/listSyncSourceCoverage.js';

const field = 'customFieldObjects';
const fieldName = durations.OPENPROJECT_TEXT_FIELDS[field].name;

async function request(address, { method, headers }) {
  const response = await fetch(address, { method, headers, redirect: 'error', signal: AbortSignal.timeout(30000) });
  if (!response.ok) {
    const error = new Error('OpenProject answered HTTP ' + response.status);
    error.status = response.status;
    throw error;
  }
  try {
    return await response.json();
  } catch {
    throw new Error('OpenProject did not return valid JSON.');
  }
}

function check(condition, message) {
  if (!condition) throw new Error(message);
}

export default async function run({ log = console.log, readRequest = request, env = process.env } = {}) {
  const { WEKAN_LIVE_OPENPROJECT_URL: url, WEKAN_LIVE_OPENPROJECT_TOKEN: token,
    WEKAN_LIVE_OPENPROJECT_PROJECT: projectId } = env;
  if (!url || !token || !projectId) {
    log('SKIP openproject-custom-field-objects: set the OpenProject URL, API token and project ID.');
    return 'skipped';
  }
  const site = new URL(url);
  check(['http:', 'https:'].includes(site.protocol) && !site.username && !site.password && !site.search && !site.hash,
    'Enter an OpenProject server URL without credentials, a query or a fragment.');
  const document = await fetchProject({ url: site.href.replace(/\/+$/, ''), token }, projectId,
    readRequest, ['title', 'custom-fields']);
  const imported = parseOpenProject(document);
  const task = imported.tasks.find(row => row.custom_fields?.[fieldName]);
  check(task, 'Use an OpenProject project with a visible object-valued custom field.');
  const source = document._embedded.elements.find(row => String(row.id) === task.externalId);
  const record = task.custom_fields[fieldName];
  const objects = JSON.parse(record);
  const keys = Object.keys(objects);
  check(keys.length > 0 && keys.every(key => source && Object.hasOwn(source, key) &&
    isDeepStrictEqual(objects[key], source[key])),
  'Import did not preserve the source object record.');

  const exported = formatters.openproject({
    items: [{ cardId: 'live-check', title: task.title, customFields: task.custom_fields }],
  });
  const roundTrip = parseOpenProject(JSON.parse(JSON.stringify(exported))).tasks[0];
  check(roundTrip?.custom_fields?.[fieldName] === record,
    'OpenProject JSON export and re-import did not retain the object record.');

  const mappings = time.syncTimeMappings({ type: 'openproject', fields: [field] }, [
    { _id: 'live-check-field', name: fieldName, type: 'text' },
  ]);
  const externalTasks = time.addSyncTimeEstimates([{ externalId: task.externalId }], document, mappings);
  const existingCards = [{ _id: 'live-check', syncExternalId: task.externalId, [field]: '{}' }];
  const plan = planListSyncReconcile({ existingCards, externalTasks });
  check(!plan.toCreate.length && !plan.toArchive.length && plan.toUpdate.length === 1 &&
    plan.toUpdate[0].cardId === 'live-check' && plan.toUpdate[0].changes[field] === record,
    'List Sync planning did not update the existing card with the object record.');

  const report = coverage.describeSyncSourceCoverage('openproject', document, [field], null, mappings);
  check(keys.every(key => report.rows.some(row => row.path === '/_embedded/elements/*/' + key &&
    row.target === field && row.reason === 'converted' && row.count > 0)),
  'The coverage report did not count the converted object field.');
  log('PASS openproject-custom-field-objects: import, JSON round-trip, Sync planning and coverage.');
  return 'passed';
}
