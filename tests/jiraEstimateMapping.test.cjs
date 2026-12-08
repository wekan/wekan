'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { validateJiraEstimateMapping, jiraEstimateValue, jiraEstimateExportMapping, jiraEstimateExportValue } = require('../models/lib/jiraEstimateMapping');
const mapping = { estimateFieldId: 'customfield_10016', estimateUnit: 'points' };
const field = { _id: 'local', type: 'number', settings: { jiraEstimateFieldId: mapping.estimateFieldId, jiraEstimateUnit: 'points' } };
test('explicit numeric mapping preserves zero, decimal and missing estimates', () => {
  assert.deepEqual(validateJiraEstimateMapping({ wekanScrumMapping: mapping, issues: [{ fields: { customfield_10016: 0 } }] }), mapping);
  for (const value of [0, 2.5, 1e12]) assert.equal(jiraEstimateValue({ customfield_10016: value }, mapping), value);
  assert.equal(jiraEstimateValue({}, mapping), undefined);
  assert.equal(jiraEstimateValue({ customfield_10016: null }, mapping), undefined);
  assert.equal(validateJiraEstimateMapping({ issues: [] }), null);
  assert.deepEqual(validateJiraEstimateMapping({ wekanScrumMapping: mapping, issues: [], schema: { customfield_10016: { type: 'number' } } }), mapping);
});
test('mapping rejects guessed fields, missing units, wrong schema and invalid values', () => {
  for (const estimateFieldId of ['Story Points', '__proto__', 'customfield_a', 'summary']) {
    assert.throws(() => validateJiraEstimateMapping({ wekanScrumMapping: { ...mapping, estimateFieldId }, issues: [] }));
  }
  assert.throws(() => validateJiraEstimateMapping({ wekanScrumMapping: { ...mapping, estimateUnit: '' }, issues: [] }));
  assert.throws(() => validateJiraEstimateMapping({ wekanScrumMapping: mapping, issues: [] }), /absent/);
  assert.throws(() => validateJiraEstimateMapping({ wekanScrumMapping: mapping, issues: [{ fields: { customfield_10016: 1 } }], schema: { customfield_10016: { type: 'string' } } }), /numeric/);
  for (const value of [-1, '3', true, {}, Infinity, NaN, 1e12 + 1]) assert.throws(() => jiraEstimateValue({ customfield_10016: value }, mapping));
});
test('export uses markers, requires both sections and omits ambiguous mapping', () => {
  const exported = jiraEstimateExportMapping([field]);
  assert.equal(exported.localFieldId, 'local');
  assert.deepEqual(jiraEstimateExportValue({ customFields: [{ _id: 'local', value: 0 }] }, exported), { customfield_10016: 0 });
  assert.equal(jiraEstimateExportMapping([field, { ...field, _id: 'duplicate' }]), null);
  for (const selected of [['scrum'], ['custom-fields'], ['dates']]) assert.equal(jiraEstimateExportMapping([field], new Set(selected)), null);
  assert.ok(jiraEstimateExportMapping([field], new Set(['scrum', 'custom-fields'])));
  assert.deepEqual(jiraEstimateExportValue({ customFields: [{ _id: 'local', value: -1 }] }, exported), {});
});

// Discovery (2026-10-02): the numeric fields the export declares are offered
// on the import page. A unique story-points field can be mapped automatically.
{
  const { jiraEstimateCandidates, discoveredJiraEstimateMapping, validateJiraEstimateMapping } =
    require('../models/lib/jiraEstimateMapping');
  const SP = 'com.pyxis.greenhopper.jira:jsw-story-points';
  const data = { names: { customfield_10016: 'Story point estimate', customfield_10030: 'Business value',
    customfield_10040: 'Team' },
  schema: { customfield_10016: { type: 'number', custom: SP }, customfield_10030: { type: 'number' },
    customfield_10040: { type: 'string' } },
  issues: [{ key: 'P-1', fields: { customfield_10016: 3 } }] };
  assert.deepEqual(jiraEstimateCandidates(data), [
    { fieldId: 'customfield_10016', name: 'Story point estimate', storyPoints: true },
    { fieldId: 'customfield_10030', name: 'Business value', storyPoints: false }]);
  assert.deepEqual(discoveredJiraEstimateMapping(data), { estimateFieldId: 'customfield_10016', estimateUnit: 'points' });
  assert.deepEqual(validateJiraEstimateMapping(data), { estimateFieldId: 'customfield_10016', estimateUnit: 'points' });
  // An explicit mapping still wins.
  assert.equal(validateJiraEstimateMapping({ ...data, wekanScrumMapping: { estimateFieldId: 'customfield_10030',
    estimateUnit: 'value' } }).estimateFieldId, 'customfield_10030');
  // Negative: a field merely NAMED like story points, two story point fields,
  // or no schema at all - nothing is chosen.
  assert.equal(discoveredJiraEstimateMapping({ names: { customfield_1: 'Story Points' },
    schema: { customfield_1: { type: 'number' } } }), null);
  assert.equal(discoveredJiraEstimateMapping({ schema: { customfield_1: { type: 'number', custom: SP },
    customfield_2: { type: 'number', custom: SP } } }), null);
  assert.deepEqual(jiraEstimateCandidates({ issues: [] }), []);
  assert.equal(validateJiraEstimateMapping({ issues: [] }), null);
  const fs = require('node:fs'), path = require('node:path');
  const jade = fs.readFileSync(path.join(__dirname, '../client/components/import/import.jade'), 'utf8');
  assert.match(jade, /list='jira-estimate-fields'\)\n\s*datalist#jira-estimate-fields\n\s*each jiraEstimateCandidates/);
  console.log('  ok - estimate discovery requires numeric schema evidence');
}

test('legacy Jira estimate history requires a unique numeric field name', () => {
  const { jiraNumericHistoryNames, jiraNumericHistoryId } = require('../models/lib/jiraEstimateMapping');
  const item = { field: 'Story points', fieldtype: 'custom' };
  const names = { customfield_12: 'Story points' };
  const schema = { customfield_12: { type: 'number' } };
  assert.equal(jiraNumericHistoryId(item, jiraNumericHistoryNames({ names, schema })), 'customfield_12');
  const ambiguous = jiraNumericHistoryNames({ names: { ...names, customfield_13: 'STORY POINTS' }, schema });
  assert.equal(jiraNumericHistoryId(item, ambiguous), null);
  assert.equal(jiraNumericHistoryId({ ...item, fieldId: 'customfield_12' }, ambiguous), 'customfield_12');
});

test('Jira import discovers the standard numeric Story Points field only when unambiguous', () => {
  const { jiraEstimateCandidates, discoveredJiraEstimateMapping } = require('../models/lib/jiraEstimateMapping');
  const standardNumber = { type: 'number', custom: 'com.atlassian.jira.plugin.system.customfieldtypes:float' };
  const names = { customfield_12: 'Story Points', customfield_13: 'Business Value' };
  const schema = { customfield_12: standardNumber, customfield_13: standardNumber };
  assert.equal(jiraEstimateCandidates({ names, schema }).find(field => field.fieldId === 'customfield_12').storyPoints, true);
  assert.deepEqual(discoveredJiraEstimateMapping({ names, schema }), { estimateFieldId: 'customfield_12', estimateUnit: 'points' });
  assert.equal(discoveredJiraEstimateMapping({ names: { ...names, customfield_13: 'Story Points' }, schema }), null);
});
