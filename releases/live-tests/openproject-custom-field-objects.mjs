import { isDeepStrictEqual } from 'node:util';
import { setTimeout } from 'node:timers/promises';
import { fetch as fetchProject, openProjectApiHeaders } from '../../models/lib/apiImport/openproject.js';
import { parseOpenProject } from '../../models/lib/externalParsers.js';
import { formatters } from '../../models/lib/externalExportFormatters.js';
import { planListSyncReconcile } from '../../models/lib/listSyncReconcile.js';
import time from '../../models/lib/listSyncTimeEstimates.js';
import merge from '../../models/lib/listSyncTextMerge.js';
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

async function verifyCalculationRecovery({ address, token, source, calculatedField, mappings, record,
  waitSeconds, log, readRequest, wait }) {
  const errors = calculatedField + 'Errors';
  const previous = JSON.parse(record);
  const remaining = { ...previous };
  delete remaining[errors];
  check(Object.hasOwn(previous, errors) && source[calculatedField] === null,
    'The selected work package must start with an error for the selected calculated field.');
  const headers = openProjectApiHeaders(token);
  const cards = [{ _id: 'live-check', syncExternalId: String(source.id), syncSourceType: 'openproject',
    [field]: record, syncLastSource: time.syncTimeBaseline({ [field]: record }, mappings) }];
  log('Correct the selected calculation in OpenProject. Waiting for the same work package to return a numeric result.');
  const intervalSeconds = 5;
  for (let elapsed = 0; elapsed < waitSeconds; elapsed += intervalSeconds) {
    await wait(Math.min(intervalSeconds, waitSeconds - elapsed) * 1000);
    const updated = await readRequest(address, { method: 'GET', headers });
    check(String(updated?.id) === String(source.id),
      'OpenProject returned a different work package during the calculation check.');
    if (!Number.isFinite(updated[calculatedField]) ||
        (Object.hasOwn(updated, errors) && (!Array.isArray(updated[errors]) || updated[errors].length))) continue;
    const externalTasks = time.addSyncTimeEstimates([{ externalId: String(source.id) }],
      { _embedded: { elements: [updated] } }, mappings);
    const merged = merge.planSyncTextMerge(externalTasks, cards, null, mappings);
    const plan = planListSyncReconcile({ existingCards: cards, externalTasks: merged.tasks });
    const recovered = plan.toUpdate[0]?.changes[field];
    check(!merged.conflicts.length && !plan.toCreate.length && !plan.toArchive.length &&
      plan.toUpdate.length === 1 && plan.toUpdate[0].cardId === 'live-check' && typeof recovered === 'string',
    'List Sync planning did not clear the calculation error on the existing card.');
    const saved = JSON.parse(recovered);
    const cleared = new Set(durations.clearedOpenProjectCustomFieldObjects(updated));
    check(!Object.hasOwn(saved, errors) && Object.entries(remaining).every(([key, value]) =>
      Object.hasOwn(updated, key) || cleared.has(key) || isDeepStrictEqual(saved[key], value)),
    'List Sync did not preserve the unrelated records omitted by the corrected response.');
    log('PASS openproject-calculation-recovery: corrected source data cleared the saved error on the same card.');
    return;
  }
  throw new Error('The selected calculation did not return a numeric result without errors before the wait ended.');
}

export default async function run({ log = console.log, readRequest = request, env = process.env, wait = setTimeout } = {}) {
  const { WEKAN_LIVE_OPENPROJECT_URL: url, WEKAN_LIVE_OPENPROJECT_TOKEN: token,
    WEKAN_LIVE_OPENPROJECT_PROJECT: projectId,
    WEKAN_LIVE_OPENPROJECT_CALCULATION_WORK_PACKAGE: calculationId,
    WEKAN_LIVE_OPENPROJECT_CALCULATED_FIELD: calculatedField,
    WEKAN_LIVE_OPENPROJECT_REQUIRE_SCALAR_ARRAY: requireScalarArray,
    WEKAN_LIVE_OPENPROJECT_CALCULATION_WAIT_SECONDS: waitSetting = '300' } = env;
  if (!url || !token || !projectId) {
    log('SKIP openproject-custom-field-objects: set the OpenProject URL, API token and project ID.');
    return 'skipped';
  }
  const site = new URL(url);
  check(['http:', 'https:'].includes(site.protocol) && !site.username && !site.password && !site.search && !site.hash,
    'Enter an OpenProject server URL without credentials, a query or a fragment.');
  const checkRecovery = calculationId !== undefined || calculatedField !== undefined;
  const waitSeconds = Number(waitSetting);
  if (checkRecovery) {
    check(/^[1-9]\d{0,15}$/.test(calculationId || '') && /^customField[1-9]\d{0,15}$/.test(calculatedField || '') &&
      Number.isInteger(waitSeconds) && waitSeconds > 0 && waitSeconds <= 900,
    'Set a numeric work package ID, a customField ID, and a calculation wait from 1 to 900 seconds.');
  }
  const base = site.href.replace(/\/+$/, '');
  const document = await fetchProject({ url: base, token }, projectId, readRequest, ['title', 'custom-fields']);
  const imported = parseOpenProject(document);
  const task = imported.tasks.find(row => {
    const record = row.custom_fields?.[fieldName];
    if (!record || (checkRecovery && row.externalId !== calculationId)) return false;
    return requireScalarArray !== '1' || Object.values(JSON.parse(record)).some(value =>
      Array.isArray(value) && value.some(item =>
        item === null || typeof item === 'number' || typeof item === 'boolean'));
  });
  check(task, requireScalarArray === '1'
    ? 'Use a visible object-valued custom field containing an array with a number, boolean or null.'
    : 'Use an OpenProject project with a visible object-valued custom field.');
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
  if (checkRecovery) await verifyCalculationRecovery({ address: base + '/api/v3/work_packages/' + calculationId,
    token, source, calculatedField, mappings, record, waitSeconds, log, readRequest, wait });
  return 'passed';
}
