import { isDeepStrictEqual } from 'node:util';
import { readOpenProjectWorkPackageDetails } from '../../models/lib/apiImport/openproject.js';
import { parseOpenProject } from '../../models/lib/externalParsers.js';
import { formatters } from '../../models/lib/externalExportFormatters.js';
import syncTime from '../../models/lib/listSyncTimeEstimates.js';
import { planListSyncReconcile } from '../../models/lib/listSyncReconcile.js';

const { addSyncTimeEstimates, syncTimeMappings } = syncTime;

const field = 'OpenProject summarized costs by type';

async function request(address, headers) {
  const response = await fetch(address, { headers, redirect: 'error', signal: AbortSignal.timeout(30000) });
  if (!response.ok) {
    throw Object.assign(new Error('OpenProject answered HTTP ' + response.status), { status: response.status });
  }
  return response.json();
}

function expectedUnits(text) {
  let values;
  try {
    values = JSON.parse(text);
  } catch {
    throw new Error('Expected costs must be JSON objects keyed by cost type ID.');
  }
  if (!values || typeof values !== 'object' || Array.isArray(values) ||
      !Object.entries(values).every(([id, units]) => /^[1-9]\d{0,15}$/.test(id) && Number.isFinite(units))) {
    throw new Error('Expected costs must map positive cost type IDs to numeric spent units.');
  }
  return values;
}

export default async function run({ log = console.log, readRequest = request, env = process.env } = {}) {
  const {
    WEKAN_LIVE_OPENPROJECT_URL: url, WEKAN_LIVE_OPENPROJECT_TOKEN: fullToken,
    WEKAN_LIVE_OPENPROJECT_OWN_COST_TOKEN: ownToken, WEKAN_LIVE_OPENPROJECT_COST_WORK_PACKAGE: id,
    WEKAN_LIVE_OPENPROJECT_EXPECTED_COSTS: fullCosts, WEKAN_LIVE_OPENPROJECT_EXPECTED_OWN_COSTS: ownCosts,
  } = env;
  if (!url || !fullToken || !ownToken || !id || !fullCosts || !ownCosts) {
    log('SKIP openproject-cost-summary: set the server, both tokens, work package ID and expected units.');
    return 'skipped';
  }
  const site = new URL(url);
  if (!['http:', 'https:'].includes(site.protocol) || site.username || site.password || site.search || site.hash) {
    throw new Error('Enter an OpenProject server URL without credentials, a query or a fragment.');
  }
  if (!/^[1-9]\d{0,15}$/.test(id)) throw new Error('Use a numeric OpenProject work package ID.');
  const full = expectedUnits(fullCosts);
  const own = expectedUnits(ownCosts);
  if (fullToken === ownToken || Object.keys(full).length < 2 || isDeepStrictEqual(full, own) ||
      Object.keys(own).some(type => !Object.hasOwn(full, type))) {
    throw new Error('Use separate tokens, at least two project cost types and distinct expected own costs.');
  }
  const base = site.href.replace(/\/+$/, '');
  const servicePath = site.pathname.replace(/\/+$/, '');
  const snapshots = [];
  for (const [token, expected] of [[fullToken, full], [ownToken, own]]) {
    const headers = { Accept: 'application/hal+json', Authorization: 'Basic ' + Buffer.from('apikey:' + token).toString('base64') };
    const get = path => readRequest(base + path, headers);
    const issue = await get('/api/v3/work_packages/' + id);
    if (String(issue?.id) !== id) throw new Error('OpenProject returned a different work package.');
    const document = await readOpenProjectWorkPackageDetails(get, [issue], ['costSummaryRecords'],
      { requireComplete: true, servicePath, base });
    const [task] = parseOpenProject(document).tasks;
    const saved = task?.custom_fields?.[field];
    if (typeof saved !== 'string') throw new Error('The cost summary was unavailable to a supplied credential.');
    const actual = Object.fromEntries(JSON.parse(saved).map(row =>
      [row._links.costType.href.split('/').at(-1), Number(row.spentUnits)]));
    if (!isDeepStrictEqual(actual, expected)) throw new Error('The imported cost units differ from the expected amounts.');
    const exported = formatters.openproject({ items: [{ cardId: 'live-check', title: task.title, customFields: task.custom_fields }] });
    if (parseOpenProject(exported).tasks[0]?.custom_fields?.[field] !== saved) {
      throw new Error('The OpenProject JSON round trip changed the cost summary.');
    }
    snapshots.push({ document, saved, title: task.title });
  }
  const mappings = syncTimeMappings({ type: 'openproject', fields: ['costSummaryRecords'] },
    [{ _id: 'cost-field', name: field, type: 'text' }]);
  for (const [index, current] of snapshots.entries()) {
    const previous = snapshots[1 - index];
    const plan = planListSyncReconcile({
      existingCards: [{ _id: 'existing-card', syncExternalId: id, title: previous.title,
        costSummaryRecords: previous.saved }],
      externalTasks: addSyncTimeEstimates([{ externalId: id, title: current.title }],
        { _embedded: { elements: current.document } }, mappings),
    });
    if (plan.toCreate.length || plan.toArchive.length || plan.toUpdate.length !== 1 ||
        plan.toUpdate[0].cardId !== 'existing-card' ||
        plan.toUpdate[0].changes.costSummaryRecords !== current.saved) {
      throw new Error('List Sync did not update the existing card with the new cost summary.');
    }
  }
  log('PASS openproject-cost-summary: verified cost visibility, JSON round trips and List Sync reconciliation.');
  return 'passed';
}
