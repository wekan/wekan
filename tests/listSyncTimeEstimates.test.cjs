const { test } = require('node:test');
const assert = require('node:assert/strict');
const time = require('../models/lib/listSyncTimeEstimates');
const { planSyncTextMerge, selectSyncTextFields, syncTextSelector } = require('../models/lib/listSyncTextMerge');
const { describeSyncConflict, planSyncConflictResolution } = require('../server/lib/listSyncConflict');
const { describeSyncSourceCoverage } = require('../server/lib/listSyncSourceCoverage');
const definitions = ['original', 'remaining'].map(key => ({ _id: key, type: 'number', settings: { jiraTimeField: key } }));
const source = { type: 'jira', fields: ['originalEstimate', 'remainingEstimate'] };
const mappings = time.syncTimeMappings(source, definitions);
const parse = fields => time.addSyncTimeEstimates([{ externalId: 'A' }], { issues: [{ key: 'A', fields }] }, mappings)[0];
test('Jira Environment maps rich text, explicit clears and missing values through the Sync journal', () => {
  const { validateStep } = require('../server/lib/syncOperationJournal');
  const source = { type: 'jira', fields: ['jiraEnvironment'] };
  const definition = { _id: 'env', type: 'text', name: 'Jira environment' };
  const mappings = time.syncTimeMappings(source, [definition]);
  assert.throws(() => time.syncTimeMappings(source, [{ ...definition, adminOnly: true }]), /board-visible/);
  assert.throws(() => time.syncTimeMappings(source, [definition, { ...definition, _id: 'clone' }]), /exactly one/);
  const parse = fields => time.addSyncTimeEstimates([{ externalId: 'DEMO-1' }],
    { issues: [{ key: 'DEMO-1', fields }] }, mappings)[0];
  const adf = { type: 'doc', version: 1, content: [{ type: 'paragraph',
    content: [{ type: 'text', text: 'Staging', marks: [{ type: 'strong' }] }] }] };
  const task = parse({ environment: adf });
  assert.equal(task.jiraEnvironment, '**Staging**');
  assert.equal(parse({ environment: '*Staging*' }).jiraEnvironment, '**Staging**');
  assert.equal(parse({ environment: null }).jiraEnvironment, null);
  assert.equal(parse({}).jiraEnvironment, undefined);
  assert.throws(() => parse({ environment: 42 }), /Invalid Jira Environment/);
  assert.throws(() => parse({ environment: 'x'.repeat(10001) }), /text limit/);

  const base = { _id: 'card', boardId: 'board', listId: 'list', syncSourceType: 'jira' };
  const before = { ...base, ...time.syncValueChanges({ jiraEnvironment: task.jiraEnvironment }, null, null, mappings),
    syncLastSource: time.syncTimeBaseline(task, mappings) };
  assert.deepEqual(time.cardSyncTimes(before, mappings), { jiraEnvironment: '**Staging**' });
  assert.doesNotThrow(() => validateStep({ kind: 'create', cardId: 'card', before: null, after: before }));
  const clear = parse({ environment: null });
  const after = { ...before, ...time.syncValueChanges({ jiraEnvironment: null }, before, null, mappings),
    syncLastSource: time.syncTimeBaseline(clear, mappings) };
  assert.deepEqual(after.customFields, []);
  assert.equal(time.jiraMappedTextExportValue(after, 'env', 'jiraEnvironment'), null);
  assert.equal(time.jiraMappedTextExportValue(after, 'other', 'jiraEnvironment'), undefined);
  assert.equal(time.jiraMappedTextExportValue({ ...after, syncSourceType: 'openproject' }, 'env', 'jiraEnvironment'), undefined);
  assert.equal(time.jiraMappedTextExportValue({ customFields: [] }, 'env', 'jiraEnvironment'), undefined);
  assert.equal(time.jiraMappedTextExportValue({ ...after, customFields: [{ _id: 'env', value: 'Production' }] }, 'env', 'jiraEnvironment'), 'Production');
  assert.doesNotThrow(() => validateStep({ kind: 'update', cardId: 'card', before, after }));
  assert.throws(() => validateStep({ kind: 'update', cardId: 'card', before,
    after: { ...after, customFields: [{ _id: 'unmapped', value: 'extra' }] } }), /unmapped-field-change/);
});

test('Jira creator maps a display name through the Sync journal as a read-only field', () => {
  const { validateStep } = require('../server/lib/syncOperationJournal');
  const source = { type: 'jira', fields: ['jiraCreator'], writeBack: true };
  const definition = { _id: 'creator', type: 'text', name: 'Jira creator' };
  const mappings = time.syncTimeMappings(source, [definition]);
  assert.equal(mappings.jiraCreator.jiraReadOnly, true);
  const externalId = 'DEMO-1';
  const parse = creator => time.addSyncTimeEstimates([{ externalId }], { issues: [{ key: externalId,
    fields: { creator, reporter: { displayName: 'Different person' } },
  }] }, mappings)[0];
  const mapped = parse({ displayName: 'Source Creator', accountId: 'private-id', emailAddress: 'private@example.test' });
  assert.deepEqual(mapped, { externalId, jiraCreator: 'Source Creator' });
  for (const creator of [null, undefined, { accountId: 'private-id' }]) {
    assert.deepEqual(parse(creator), { externalId });
  }
  const card = { _id: 'card', boardId: 'board', listId: 'list', syncSourceType: 'jira',
    ...time.syncValueChanges({ jiraCreator: mapped.jiraCreator }, null, null, mappings),
    syncLastSource: time.syncTimeBaseline(mapped, mappings) };
  assert.deepEqual(time.cardSyncTimes(card, mappings), { jiraCreator: 'Source Creator' });
  assert.doesNotThrow(() => validateStep({ kind: 'create', cardId: 'card', before: null, after: card }));
});

test('Jira issue type maps through the Sync journal and resolves only an allowed same-level type', () => {
  const { jiraIssueTypeChange } = require('../models/lib/jiraIssueType');
  const { validateStep } = require('../server/lib/syncOperationJournal');
  const source = { type: 'jira', fields: ['jiraIssueType'] };
  const definition = { _id: 'type', type: 'text', name: 'Jira issue type' };
  const mappings = time.syncTimeMappings(source, [definition]);
  const task = { externalId: 'DEMO-1' };
  const current = { id: '10', name: 'Task', subtask: false, hierarchyLevel: 0 };
  const bug = { id: '11', name: 'Bug', subtask: false, hierarchyLevel: 0 };
  const metadata = { operations: ['set'], allowedValues: [bug] };
  const parse = fields => time.addSyncTimeEstimates([task], { issues: [{ key: task.externalId, fields }] }, mappings)[0];
  const mapped = parse({ issuetype: current });
  assert.equal(mapped.jiraIssueType, 'Task');
  assert.equal(parse({}).jiraIssueType, undefined);
  const card = { _id: 'card', boardId: 'board', listId: 'list', syncSourceType: 'jira',
    ...time.syncValueChanges({ jiraIssueType: mapped.jiraIssueType }, null, null, mappings),
    syncLastSource: time.syncTimeBaseline(mapped, mappings) };
  assert.deepEqual(time.cardSyncTimes(card, mappings), { jiraIssueType: 'Task' });
  assert.doesNotThrow(() => validateStep({ kind: 'create', cardId: 'card', before: null, after: card }));
  assert.deepEqual(jiraIssueTypeChange(current, 'Bug', metadata), { id: '11' });
  for (const allowedValues of [
    [{ ...bug, hierarchyLevel: 1 }],
    [{ ...bug, subtask: true }],
    [bug, { ...bug, id: '12' }],
  ]) assert.equal(jiraIssueTypeChange(current, 'Bug', { ...metadata, allowedValues }), undefined);
  assert.equal(jiraIssueTypeChange(current, null, metadata), undefined);
  assert.equal(jiraIssueTypeChange(current, 'Bug', { ...metadata, operations: 'set' }), undefined);
});

test('Jira people mappings use Cloud account IDs and preserve omitted or hidden identities', () => {
  const { jiraPersonUpdate } = require('../models/lib/jiraSyncTextFields');
  const { validateStep } = require('../server/lib/syncOperationJournal');
  const source = { type: 'jira', url: 'https://project.atlassian.net', fields: ['jiraAssignee', 'jiraReporter'] };
  const definitions = [{ _id: 'assignee', type: 'text', name: 'Jira assignee' },
    { _id: 'reporter', type: 'text', name: 'Jira reporter' }];
  const mappings = time.syncTimeMappings(source, definitions);
  const parse = fields => time.addSyncTimeEstimates([{ externalId: 'DEMO-1' }],
    { issues: [{ key: 'DEMO-1', fields }] }, mappings)[0];
  const mapped = parse({ assignee: { accountId: 'tenant:dev', name: 'wrong', displayName: 'Developer' }, reporter: null });
  assert.equal(mapped.jiraAssignee, 'tenant:dev');
  assert.equal(mapped.jiraReporter, null);
  assert.deepEqual(parse({ assignee: { name: 'hidden', displayName: 'Hidden' } }), { externalId: 'DEMO-1' });
  const card = { _id: 'card', boardId: 'board', listId: 'list', syncSourceType: 'jira',
    ...time.syncValueChanges({ jiraAssignee: mapped.jiraAssignee, jiraReporter: mapped.jiraReporter }, null, null, mappings),
    syncLastSource: time.syncTimeBaseline(mapped, mappings) };
  assert.deepEqual(time.cardSyncTimes(card, mappings), { jiraAssignee: 'tenant:dev', jiraReporter: null });
  assert.doesNotThrow(() => validateStep({ kind: 'create', cardId: 'card', before: null, after: card }));
  assert.deepEqual(jiraPersonUpdate('tenant:dev', 'accountId', { operations: ['set'] }), { accountId: 'tenant:dev' });
  assert.equal(jiraPersonUpdate('-1', 'accountId', { operations: ['set'] }), undefined);
  assert.equal(jiraPersonUpdate(null, 'name', { operations: ['set'], required: false }), null);
  assert.equal(jiraPersonUpdate(null, 'name', { operations: ['set'], required: true }), undefined);
  assert.equal(jiraPersonUpdate('dev', 'name', { operations: [] }), undefined);
});

test('OpenProject people mappings retain canonical links and ignore undisclosed or unsafe targets', () => {
  const { validateStep } = require('../server/lib/syncOperationJournal');
  const people = ['assignee', 'responsible'];
  const source = { type: 'openproject', fields: people };
  const mappings = time.syncTimeMappings(source, people.map(role =>
    ({ _id: role, type: 'text', name: 'OpenProject ' + role + ' reference' })));
  const parse = links => time.addSyncTimeEstimates([{ externalId: '1' }],
    { _embedded: { elements: [{ id: 1, _links: links }] } }, mappings)[0];
  const mapped = parse({ assignee: { href: '/api/v3/groups/3' }, responsible: { href: null } });
  assert.deepEqual(mapped, { externalId: '1', assignee: '/api/v3/groups/3', responsible: null });
  assert.deepEqual(parse({ assignee: { href: 'urn:openproject-org:api:v3:undisclosed' },
    responsible: { href: '/api/v3/users/../projects/3' } }), { externalId: '1' });
  const card = { _id: 'card', boardId: 'board', listId: 'list', syncSourceType: 'openproject',
    ...time.syncValueChanges({ assignee: mapped.assignee, responsible: mapped.responsible }, null, null, mappings),
    syncLastSource: time.syncTimeBaseline(mapped, mappings) };
  assert.deepEqual(time.cardSyncTimes(card, mappings), { assignee: '/api/v3/groups/3', responsible: null });
  assert.doesNotThrow(() => validateStep({ kind: 'create', cardId: 'card', before: null, after: card }));
});

test('OpenProject single-category Sync tracks legacy and collection links without flattening multiple categories', () => {
  const { openProjectTextValue, OPENPROJECT_TEXT_FIELDS } = require('../models/lib/openProjectDurations');
  const { syncTimeMappings, addSyncTimeEstimates } = require('../models/lib/listSyncTimeEstimates');
  const source = { type: 'openproject', fields: ['category'], writeBack: true };
  const definition = { _id: 'category-field', type: 'text', name: OPENPROJECT_TEXT_FIELDS.category.name };
  const mappings = syncTimeMappings(source, [definition]);
  assert.equal(mappings.category.remote, 'category');
  assert.equal(syncTimeMappings(source, [{ ...definition, readOnly: true }]).category.openProjectReadOnly, true);
  assert.throws(() => syncTimeMappings(source, [{ ...definition, adminOnly: true }]), /board-visible/);

  const category = { href: '/api/v3/categories/8', title: 'Release' };
  const items = [
    { id: 1, _links: { category } },
    { id: 2, _links: { category: { href: null } } },
    { id: 3, _links: { category, categories: [category] } },
    { id: 4, _links: { category, categories: [] } },
    { id: 5, _links: { category, categories: [category, { href: '/api/v3/categories/9', title: 'Other' }] } },
    { id: 6, _links: { category, categories: [{ href: '/api/v3/categories/8' }] } },
  ];
  assert.equal(openProjectTextValue(items[0], 'category'), 'Release');
  assert.equal(openProjectTextValue(items[1], 'category'), null);
  assert.equal(openProjectTextValue(items[2], 'category'), undefined);
  const tasks = addSyncTimeEstimates(items.map(item => ({ externalId: String(item.id) })),
    { _embedded: { elements: items } }, mappings);
  assert.deepEqual(tasks.map(task => task.category), ['Release', null, 'Release', null, undefined, undefined]);
});

test('OpenProject scheduling maps false as a value and keeps missing flags distinct', () => {
  const source = { type: 'openproject', fields: ['scheduleManually', 'ignoreNonWorkingDays'] };
  const fields = [
    { _id: 'manual', name: 'OpenProject manual scheduling', type: 'checkbox' },
    { _id: 'days', name: 'OpenProject allow non-working days', type: 'checkbox' },
    { _id: 'custom-days', name: 'OpenProject allow non-working days', type: 'checkbox', settings: { openProjectScalarType: 'Boolean' } },
  ];
  const mapped = time.syncTimeMappings(source, fields);
  assert.equal(mapped.ignoreNonWorkingDays.localFieldId, 'days');
  assert.throws(() => time.syncTimeMappings(source, [fields[0], fields[2]]), /requires exactly one OpenProject checkbox field/);
  const parseFlags = flags => time.addSyncTimeEstimates([{ externalId: '5' }],
    { _embedded: { elements: [{ id: 5, ...flags }] } }, mapped)[0];
  assert.deepEqual(parseFlags({ scheduleManually: false }), { externalId: '5', scheduleManually: false });
  assert.throws(() => parseFlags({ scheduleManually: 'false' }), /expected a boolean/);
  assert.throws(() => time.syncTimeMappings(source, [{ ...fields[0], adminOnly: true }, fields[1]]), /board-visible/);
  const result = time.syncValueChanges({ ignoreNonWorkingDays: false }, { customFields: [{ _id: 'manual', value: true }] }, null, mapped);
  assert.deepEqual(time.cardSyncTimes(result, mapped), { scheduleManually: true, ignoreNonWorkingDays: false });
});
test('OpenProject milestones use the date field shape, including undated work packages', () => {
  const mappings = time.syncTimeMappings({ type: 'openproject', fields: ['openProjectMilestone'] }, [
    { _id: 'milestone', name: 'OpenProject milestone', type: 'checkbox' },
  ]);
  const parse = fields => time.addSyncTimeEstimates([{ externalId: '5' }],
    { _embedded: { elements: [{ id: 5, ...fields }] } }, mappings)[0];
  assert.equal(parse({ date: '2026-12-01' }).openProjectMilestone, true);
  assert.equal(parse({ date: null }).openProjectMilestone, true);
  assert.equal(parse({ dueDate: null }).openProjectMilestone, false);
  assert.equal(parse({}).openProjectMilestone, undefined);
  assert.throws(() => parse({ date: 'invalid' }), /Invalid OpenProject milestone date/);
});
test('Jira vote count maps separately from a card vote and preserves zero', () => {
  const selected = { type: 'jira', fields: ['jiraVotes'] };
  const field = { _id: 'votes', name: 'Jira votes', type: 'number' };
  const voteMappings = time.syncTimeMappings(selected, [field]);
  const read = votes => time.addSyncTimeEstimates([{ externalId: 'A' }],
    { issues: [{ key: 'A', fields: { votes } }] }, voteMappings)[0];
  assert.equal(read({ votes: 0 }).jiraVotes, 0);
  assert.equal(read(undefined).jiraVotes, undefined);
  for (const votes of [-1, 0.5, '5', null]) assert.throws(() => read({ votes }));
  assert.throws(() => time.syncTimeMappings(selected, [{ ...field, adminOnly: true }]));
  assert.deepEqual(time.syncValueChanges({ jiraVotes: 0 }, { vote: { positive: ['user'] } }, null, voteMappings),
    { customFields: [{ _id: 'votes', value: 0 }] });
});
test('Jira watcher count distinguishes zero, missing data and the legacy watcher field', () => {
  assert.ok(time.syncTimeFieldSelector('jira').$or[1].name.$in.includes('Jira watcher count'));
  const mappings = time.syncTimeMappings({ type: 'jira', fields: ['jiraWatchCount'] },
    [{ _id: 'watch-count', name: 'Jira watcher count', type: 'number' }]);
  const read = fields => time.addSyncTimeEstimates([{ externalId: 'A' }],
    { issues: [{ key: 'A', fields }] }, mappings)[0];
  assert.equal(read({ watches: { watchCount: 0 }, watcher: { watchCount: 5 } }).jiraWatchCount, 0);
  assert.equal(read({ watcher: { watchCount: 5 } }).jiraWatchCount, 5);
  assert.equal(read({ watches: { isWatching: false } }).jiraWatchCount, undefined);
  for (const watchCount of [-1, 0.5, '5', null]) assert.throws(() => read({ watches: { watchCount } }));
  assert.deepEqual(time.syncValueChanges({ jiraWatchCount: 0 }, { watchers: ['user'] }, null, mappings),
    { customFields: [{ _id: 'watch-count', value: 0 }] });
});
test('Jira aggregate time stays separate from direct time and distinguishes zero, null and omitted', () => {
  const mappings = time.syncTimeMappings({ type: 'jira', fields: ['jiraAggregateTimeSpent'] }, [
    { _id: 'total', name: 'Jira aggregate time spent (seconds)', type: 'number' },
  ]);
  const read = fields => time.addSyncTimeEstimates([{ externalId: 'A' }],
    { issues: [{ key: 'A', fields }] }, mappings)[0];
  assert.deepEqual(read({ timespent: 45, aggregatetimespent: 3600 }), { externalId: 'A', jiraAggregateTimeSpent: 3600 });
  assert.equal(read({ aggregatetimespent: 0 }).jiraAggregateTimeSpent, 0);
  assert.equal(read({ aggregatetimespent: null }).jiraAggregateTimeSpent, null);
  assert.equal(read({ timespent: 45 }).jiraAggregateTimeSpent, undefined);
  assert.throws(() => read({ aggregatetimespent: '60' }), /Invalid Jira aggregate/);
});

test('Jira direct and aggregate progress snapshots preserve zero, null and omitted totals', () => {
  const mappings = time.syncTimeMappings({ type: 'jira',
    fields: ['jiraProgressElapsed', 'jiraAggregateProgressTotal', 'jiraAggregateProgressPercent'] }, [
    { _id: 'elapsed', name: 'Jira progress elapsed (seconds)', type: 'number' },
    { _id: 'total', name: 'Jira aggregate progress total (seconds)', type: 'number' },
    { _id: 'percent', name: 'Jira aggregate progress (%)', type: 'number' },
  ]);
  const read = fields => time.addSyncTimeEstimates([{ externalId: 'A' }],
    { issues: [{ key: 'A', fields }] }, mappings)[0];
  assert.deepEqual(read({ progress: { progress: 0, total: 45 }, aggregateprogress: { progress: 60, total: 300, percent: 20 } }),
    { externalId: 'A', jiraProgressElapsed: 0, jiraAggregateProgressTotal: 300, jiraAggregateProgressPercent: 20 });
  assert.deepEqual(read({ progress: null, aggregateprogress: { progress: 60 } }),
    { externalId: 'A', jiraProgressElapsed: null });
  assert.equal(read({ aggregateprogress: { percent: 0 } }).jiraAggregateProgressPercent, 0);
  assert.throws(() => read({ aggregateprogress: { percent: 101 } }), /Invalid Jira aggregate progress/);
});

test('Jira source timestamps keep their offset and skip omissions and impossible dates', () => {
  const mappings = time.syncTimeMappings({ type: 'jira', fields: ['jiraCreatedTimestamp', 'jiraUpdatedTimestamp', 'jiraStatusCategoryChangedTimestamp'] }, [
    { _id: 'created', name: 'Jira source creation time', type: 'text' },
    { _id: 'updated', name: 'Jira source update time', type: 'text' },
    { _id: 'category-change', name: 'Jira status category changed time', type: 'text' },
  ]);
  assert.equal(mappings.jiraCreatedTimestamp.jiraReadOnly, true);
  assert.equal(mappings.jiraUpdatedTimestamp.jiraReadOnly, true);
  assert.equal(mappings.jiraStatusCategoryChangedTimestamp.jiraReadOnly, true);
  const read = fields => time.addSyncTimeEstimates([{ externalId: 'A' }],
    { issues: [{ key: 'A', fields }] }, mappings)[0];
  const created = '2028-02-29T03:04:05.001+0200';
  assert.deepEqual(read({ created, updated: '2027-02-29T03:04:05Z' }), { externalId: 'A', jiraCreatedTimestamp: created });
  assert.deepEqual(read({ statuscategorychangedate: created }), { externalId: 'A', jiraStatusCategoryChangedTimestamp: created });
  assert.deepEqual(read({ statuscategorychangedate: '2027-02-29T03:04:05Z' }), { externalId: 'A' });
  assert.deepEqual(read({ updated: null }), { externalId: 'A', jiraUpdatedTimestamp: null });
});
test('Jira source status maps the issue status independently of its WeKan list', () => {
  const mappings = time.syncTimeMappings({ type: 'jira', fields: ['jiraStatus'] },
    [{ _id: 'status', name: 'Jira source status', type: 'text' }]);
  assert.equal(mappings.jiraStatus.jiraReadOnly, undefined);
  const read = fields => time.addSyncTimeEstimates([{ externalId: 'A', column: 'Inbox' }],
    { issues: [{ key: 'A', fields }] }, mappings)[0];
  assert.deepEqual(read({ status: { name: 'Awaiting review', statusCategory: { key: 'indeterminate' } } }),
    { externalId: 'A', column: 'Inbox', jiraStatus: 'Awaiting review' });
  assert.equal(read({}).jiraStatus, undefined);
  assert.equal(read({ status: { name: ' ' } }).jiraStatus, undefined);
  assert.equal(read({ status: null }).jiraStatus, null);
});
test('Jira Sync mirrors status category keys independently of the status name', () => {
  const mappings = time.syncTimeMappings({ type: 'jira', fields: ['jiraStatusCategory'] },
    [{ _id: 'category', name: 'Jira source status category', type: 'text' }]);
  assert.equal(mappings.jiraStatusCategory.jiraReadOnly, true);
  const read = status => time.addSyncTimeEstimates([{ externalId: 'A' }],
    { issues: [{ key: 'A', fields: { status } }] }, mappings)[0].jiraStatusCategory;
  assert.equal(read({ name: 'Released', statusCategory: { key: 'done' } }), 'done');
  assert.equal(read({ name: 'Released' }), undefined);
  assert.equal(read({ statusCategory: { key: 'unknown' } }), undefined);
  assert.equal(read({ statusCategory: null }), null);
  assert.equal(read(null), null);
});

test('time mappings require one unambiguous numeric Jira field and reject shared estimate targets', () => {
  assert.deepEqual(time.syncTimeMappings({ fields: [] }, definitions), {});
  for (const defs of [[], [definitions[0]], [...definitions, definitions[0]], definitions.map(d => ({ ...d, type: 'text' }))]) {
    assert.throws(() => time.syncTimeMappings(source, defs));
  }
  assert.throws(() => time.syncTimeMappings({ ...source, type: 'github' }, definitions));
  assert.throws(() => time.syncTimeMappings(source, definitions, { localFieldId: 'original' }));
  assert.equal(mappings.originalEstimate.identity, JSON.stringify(['original', 'original', 'hours']));
});
test('numeric seconds become hours; zero, explicit null and missing remain distinct', () => {
  assert.deepEqual(parse({ timetracking: { originalEstimateSeconds: 5400, remainingEstimateSeconds: 0 } }),
    { externalId: 'A', originalEstimate: 1.5, remainingEstimate: 0 });
  assert.equal(parse({ timeoriginalestimate: 7200 }).originalEstimate, 2);
  assert.equal(parse({ timeoriginalestimate: 7200, timetracking: { originalEstimateSeconds: null } }).originalEstimate, null);
  assert.equal(Object.hasOwn(parse({}), 'originalEstimate'), false);
  for (const value of [-1, 1.5, '3600', true, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => parse({ timetracking: { originalEstimateSeconds: value } }));
  }
  assert.deepEqual(selectSyncTextFields([parse({ timeoriginalestimate: 0 })], []), [{ externalId: 'A' }]);
});
test('combined estimate changes preserve unrelated values and clear only the named field', () => {
  const card = { customFields: [{ _id: 'other', value: false }, { _id: 'original', value: 8 }, { _id: 'remaining', value: 3 }] };
  const change = time.syncValueChanges({ estimate: 5, originalEstimate: null, remainingEstimate: 0 }, card,
    { localFieldId: 'points' }, mappings);
  assert.deepEqual(change, { customFields: [{ _id: 'other', value: false }, { _id: 'remaining', value: 0 }, { _id: 'points', value: 5 }] });
  assert.equal(card.customFields.length, 3);
  assert.deepEqual(time.cardSyncTimes(card, mappings), { originalEstimate: 8, remainingEstimate: 3 });
  assert.throws(() => time.cardSyncTimes({ customFields: [{ _id: 'original', value: 'bad' }] }, mappings));
});
test('three-way conflict resolution and mapping changes retain local edits', () => {
  const baseline = time.syncTimeBaseline({ originalEstimate: 2, remainingEstimate: 1 }, mappings);
  const card = { _id: 'card', syncExternalId: 'A', originalEstimate: 2, remainingEstimate: 3,
    customFields: [{ _id: 'remaining', value: 3 }], syncLastSource: baseline };
  const incoming = { externalId: 'A', originalEstimate: 4, remainingEstimate: 2 };
  const merge = planSyncTextMerge([incoming], [card], null, mappings);
  assert.deepEqual(merge.conflicts.map(c => c.field), ['remainingEstimate']);
  const list = { _id: 'list', boardId: 'board' };
  const conflict = describeSyncConflict(merge.conflicts[0], card, incoming, list, 'source');
  const request = { cardId: 'card', field: 'remainingEstimate', choice: 'source', fingerprint: conflict.fingerprint };
  const resolved = planSyncConflictResolution(merge.conflicts, [card], [incoming], list, 'source', request, null, mappings);
  assert.equal(resolved.changes.remainingEstimate, 2);
  const local = planSyncConflictResolution(merge.conflicts, [card], [incoming], list, 'source', { ...request, choice: 'local' }, null, mappings);
  assert.equal(Object.hasOwn(local.changes, 'remainingEstimate'), false);
  assert.equal(local.changes.syncLastSource.remainingEstimate, 2);
  assert.equal(resolved.changes.syncLastSource.remainingEstimateMapping, mappings.remainingEstimate.identity);
  assert.equal(planSyncConflictResolution(merge.conflicts, [card], [{ ...incoming, remainingEstimate: 5 }], list, 'source', request, null, mappings), null);
  assert.ok(syncTextSelector(card, 'board', 'list').customFields);
  const changed = { ...mappings, originalEstimate: { ...mappings.originalEstimate, identity: 'different field' } };
  assert.ok(planSyncTextMerge([incoming], [card], null, changed).conflicts.some(row => row.field === 'originalEstimate'));
});
test('source coverage recognizes selected time fields and labels the unused flat fallback', () => {
  const raw = { issues: [{ key: 'A', fields: { timeoriginalestimate: 3600, timetracking: { originalEstimateSeconds: 7200 } } }] };
  const report = describeSyncSourceCoverage('jira', raw, source.fields, null, mappings);
  assert.ok(report.rows.some(row => row.path.endsWith('/timeoriginalestimate') && row.reason === 'fallback'));
  assert.ok(!report.rows.some(row => row.path.endsWith('/originalEstimateSeconds') && row.reason === 'unmapped'));
});

test('OpenProject estimates use imported numeric fields and distinguish zero, null and omission', () => {
  const source = { type: 'openproject', fields: ['originalEstimate', 'remainingEstimate'] };
  const definitions = Object.values(require('../models/lib/openProjectDurations').OPENPROJECT_TIME_FIELDS).map(({ name }, index) => ({
    _id: String(index), type: 'number', name,
  }));
  assert.throws(() => time.syncTimeMappings({ ...source, writeBack: true },
    [{ ...definitions[0], adminOnly: true }, definitions[1]]), /administrator-only/);
  const mappings = time.syncTimeMappings(source, definitions);
  const apply = fields => time.addSyncTimeEstimates([{ externalId: '14' }],
    { _embedded: { elements: [{ id: 14, ...fields }] } }, mappings)[0];
  assert.deepEqual(apply({ estimatedTime: 'PT2H15M', remainingTime: 'PT0S' }),
    { externalId: '14', originalEstimate: 2.25, remainingEstimate: 0 });
  assert.deepEqual(apply({ remainingTime: null }), { externalId: '14', remainingEstimate: null });
  assert.throws(() => apply({ estimatedTime: '8 hours' }), /ISO 8601/);
  assert.throws(() => time.syncTimeMappings(source, [...definitions, definitions[0]]), /exactly one/);
  const raw = { _embedded: { elements: [{ id: 14, estimatedTime: 'PT1H', remainingTime: 'PT0S' }] } };
  const rows = describeSyncSourceCoverage('openproject', raw, source.fields, null, mappings).rows;
  assert.deepEqual(rows.filter(row => row.reason === 'converted').map(row => row.path), [
    '/_embedded/elements/*/estimatedTime', '/_embedded/elements/*/remainingTime',
  ]);
});

test('OpenProject progress accepts only percent integers, explicit null or omission', () => {
  const source = { type: 'openproject', fields: ['progress'] };
  const definition = { _id: 'progress', type: 'number', name: 'Progress (%)' };
  const mappings = time.syncTimeMappings(source, [definition]);
  const apply = fields => time.addSyncTimeEstimates([{ externalId: '14' }],
    { _embedded: { elements: [{ id: 14, ...fields }] } }, mappings)[0];
  for (const value of [0, 37, 100, null]) assert.equal(apply({ percentageDone: value }).progress, value);
  assert.equal(Object.hasOwn(apply({}), 'progress'), false);
  for (const value of [-1, 0.5, 101, '42']) assert.throws(() => apply({ percentageDone: value }), /percentageDone/);
  assert.throws(() => time.syncTimeMappings({ ...source, type: 'jira' }, [definition]), /OpenProject source/);
  assert.throws(() => time.syncTimeMappings(source, [{ ...definition, adminOnly: true }]), /board-visible/);
});

test('OpenProject read-only work totals preserve missing, zero and null and validate their mappings', () => {
  const source = { type: 'openproject', fields: ['derivedEstimatedTime', 'derivedRemainingTime', 'derivedPercentageDone', 'allocatedTime'] };
  const defs = [
    { _id: 'work', name: 'Total estimated time (hours)', type: 'number' },
    { _id: 'remaining', name: 'Total remaining time (hours)', type: 'number' },
    { _id: 'allocated', name: 'Allocated time (hours)', type: 'number' },
    { _id: 'done', name: 'Total progress (%)', type: 'number' },
  ];
  const mapped = time.syncTimeMappings(source, defs);
  const read = values => time.addSyncTimeEstimates([{ externalId: '1' }],
    { _embedded: { elements: [{ id: 1, ...values }] } }, mapped)[0];
  assert.deepEqual(read({ derivedEstimatedTime: 'PT30M', derivedRemainingTime: null, derivedPercentageDone: 0, allocatedTime: 'PT15M' }),
    { externalId: '1', derivedEstimatedTime: 0.5, derivedRemainingTime: null, derivedPercentageDone: 0, allocatedTime: 0.25 });
  assert.deepEqual(read({ allocatedTime: 'PT0S' }), { externalId: '1', allocatedTime: 0 });
  assert.deepEqual(read({ allocatedTime: null }), { externalId: '1', allocatedTime: null });
  assert.throws(() => read({ allocatedTime: 'unknown' }), /allocatedTime/);
  assert.deepEqual(read({}), { externalId: '1' });
  assert.throws(() => read({ derivedPercentageDone: 100.1 }), /invalid OpenProject/i);
  assert.throws(() => time.syncTimeMappings({ ...source, type: 'jira' }, defs), /requires an OpenProject source/);
  assert.throws(() => time.syncTimeMappings(source, defs.map(def => ({ ...def, adminOnly: true }))), /board-visible/);
});

test('OpenProject backlog position requires a whole number and keeps missing separate from null', () => {
  const source = { type: 'openproject', fields: ['position'] };
  const definition = { _id: 'rank', name: 'OpenProject backlog position', type: 'number' };
  const mappings = time.syncTimeMappings(source, [definition]);
  const read = values => time.addSyncTimeEstimates([{ externalId: '1' }],
    { _embedded: { elements: [{ id: 1, ...values }] } }, mappings)[0];
  assert.deepEqual(read({}), { externalId: '1' });
  assert.equal(read({ position: 137 }).position, 137);
  assert.equal(read({ position: 1, wekanSourceBacklogPosition: 137 }).position, 137);
  assert.equal(read({ wekanSourceBacklogPosition: 0 }).position, 0);
  assert.equal(read({ position: 1, wekanSourceBacklogPosition: null }).position, null);
  assert.equal(read({ position: 1, wekanSourceBacklogPosition: -1 }).position, 1);
  assert.equal(read({ position: 0 }).position, 0);
  assert.equal(read({ position: null }).position, null);
  const { openProjectHasClearedMappedValue } = require('../models/lib/openProjectDurations');
  const cleared = { syncSourceType: 'openproject', syncLastSource: time.syncTimeBaseline({ position: null }, mappings) };
  assert.equal(openProjectHasClearedMappedValue(cleared, 'position', 'rank', 'position', 'rank'), true);
  assert.equal(openProjectHasClearedMappedValue(cleared, 'position', 'rank', 'position', 'hours'), false);
  for (const position of [2.5, -1, '137']) {
    assert.throws(() => read({ position }), /Invalid OpenProject backlog position/);
  }
  assert.throws(() => time.syncTimeMappings(source, [{ ...definition, adminOnly: true }]), /board-visible/);
});

test('OpenProject source revision Sync preserves zero and leaves omitted values alone', () => {
  const source = { type: 'openproject', fields: ['lockVersion'] };
  const definition = { _id: 'revision', name: 'OpenProject source revision', type: 'number' };
  const mappings = time.syncTimeMappings(source, [definition]);
  const read = values => time.addSyncTimeEstimates([{ externalId: '1' }],
    { _embedded: { elements: [{ id: 1, ...values }] } }, mappings)[0];
  assert.deepEqual(read({}), { externalId: '1' });
  assert.equal(read({ lockVersion: null }).lockVersion, null);
  const { externalId, ...changes } = read({ lockVersion: 0 });
  const card = time.syncValueChanges(changes, null, null, mappings);
  assert.deepEqual(card.customFields, [{ _id: 'revision', value: 0 }]);
  assert.deepEqual(time.cardSyncTimes(card, mappings), changes);
  for (const lockVersion of [0.5, -1, '12']) {
    assert.throws(() => read({ lockVersion }), /Invalid OpenProject lockVersion/);
  }
  assert.throws(() => time.syncTimeMappings(source, [{ ...definition, adminOnly: true }]), /board-visible/);
});

test('OpenProject hierarchy link Sync distinguishes an empty array from an omitted link', () => {
  const source = { type: 'openproject', fields: ['ancestors', 'children'] };
  const mappings = time.syncTimeMappings(source, [
    { _id: 'ancestors', name: 'OpenProject source ancestors', type: 'text' },
    { _id: 'children', name: 'OpenProject source children', type: 'text' },
  ]);
  const read = links => time.addSyncTimeEstimates([{ externalId: '1' }],
    { _embedded: { elements: [{ id: 1, _links: links }] } }, mappings)[0];
  const href = '/api/v3/work_packages/2';
  const { externalId, ...changes } = read({ ancestors: [{ href, displayId: 'PARENT-2' }], children: [] });
  assert.equal(read({ ancestors: [{ href, displayId: 'invalid\nidentifier' }] }).ancestors, JSON.stringify([{ href }]));
  assert.equal(externalId, '1');
  assert.deepEqual(changes, { ancestors: JSON.stringify([{ href, displayId: 'PARENT-2' }]), children: '[]' });
  assert.deepEqual(time.cardSyncTimes(time.syncValueChanges(changes, null, null, mappings), mappings), changes);
  assert.deepEqual(read({ ancestors: [{ href: '//tracker.invalid/api/v3/work_packages/2' }] }), { externalId: '1' });
});

test('OpenProject Sync stores the source work package path without changing card identity', () => {
  const mappings = time.syncTimeMappings({ type: 'openproject', fields: ['self'] }, [
    { _id: 'source-package', name: 'OpenProject source work package', type: 'text' },
  ]);
  const read = row => time.addSyncTimeEstimates([{ externalId: '16' }],
    { _embedded: { elements: [{ id: 16, ...row }] } }, mappings)[0];
  const href = '/api/v3/work_packages/16';
  const fallback = '/api/v3/work_packages/22';
  const { externalId, ...changes } = read({ _links: { self: { href } }, wekanSourceWorkPackage: fallback });
  assert.equal(externalId, '16');
  assert.deepEqual(changes, { self: href });
  assert.deepEqual(time.cardSyncTimes(time.syncValueChanges(changes, null, null, mappings), mappings), changes);
  assert.deepEqual(read({ wekanSourceWorkPackage: fallback }), { externalId: '16', self: fallback });
  assert.deepEqual(read({ _links: { self: { href: href + '/activities' } } }), { externalId: '16' });
  assert.deepEqual(read({}), { externalId: '16' });
});

test('OpenProject Sync preserves a source workspace path independently of its name', () => {
  const mappings = time.syncTimeMappings({ type: 'openproject', fields: ['project', 'projectReference'] }, [
    { _id: 'workspace-title', name: 'OpenProject workspace name', type: 'text' },
    { _id: 'workspace-path', name: 'OpenProject source workspace path', type: 'text' },
  ]);
  const read = row => time.addSyncTimeEstimates([{ externalId: '16' }],
    { _embedded: { elements: [{ id: 16, ...row }] } }, mappings)[0];
  for (const resource of ['projects', 'workspaces', 'programs', 'portfolios']) {
    const href = '/api/v3/' + resource + '/11';
    assert.deepEqual(read({ _links: { project: { href, title: 'Roadmap' } } }),
      { externalId: '16', project: 'Roadmap', projectReference: href });
  }
  assert.deepEqual(read({ wekanSourceWorkspace: '/api/v3/workspaces/11' }),
    { externalId: '16', projectReference: '/api/v3/workspaces/11' });
  assert.deepEqual(read({ wekanSourceWorkspace: 'https://other.invalid/api/v3/workspaces/11' }), { externalId: '16' });
});

test('OpenProject Sync clears the source parent path only for an explicit source unlink', () => {
  const mappings = time.syncTimeMappings({ type: 'openproject', fields: ['parentReference'] }, [
    { _id: 'source-parent', name: 'OpenProject source parent path', type: 'text' },
  ]);
  const read = row => time.addSyncTimeEstimates([{ externalId: '16' }],
    { _embedded: { elements: [{ id: 16, ...row }] } }, mappings)[0];
  const href = '/api/v3/work_packages/127';
  assert.equal(read({ _links: { parent: { href } } }).parentReference, href);
  assert.equal(read({ _links: { parent: { href: null } } }).parentReference, null);
  assert.equal(read({ _links: { parent: null } }).parentReference, null);
  assert.equal(read({}).parentReference, undefined);
  assert.equal(read({ _links: { parent: { href } }, wekanSourceParent: null }).parentReference, undefined);
  const card = { customFields: [{ _id: 'source-parent', value: href }] };
  assert.deepEqual(time.syncValueChanges({ parentReference: null }, card, null, mappings).customFields, []);
});

test('OpenProject Sync stores the Markdown reference without replacing it when absent', () => {
  const mappings = time.syncTimeMappings({ type: 'openproject', fields: ['markdown'] }, [
    { _id: 'source-md', name: 'OpenProject source Markdown path', type: 'text' },
  ]);
  const read = links => time.addSyncTimeEstimates([{ externalId: '16' }],
    { _embedded: { elements: [{ id: 16, _links: links }] } }, mappings)[0];
  const href = '/work_packages/16.md';
  const { externalId, ...changes } = read({ markdown: { href } });
  assert.equal(externalId, '16');
  assert.deepEqual(changes, { markdown: href });
  assert.deepEqual(time.cardSyncTimes(time.syncValueChanges(changes, null, null, mappings), mappings), changes);
  assert.deepEqual(read({ markdown: { href: 'https://other.invalid' + href } }), { externalId: '16' });
  assert.deepEqual(read({}), { externalId: '16' });
});

test('OpenProject Sync stores the direct parent display ID independently of ancestor links', () => {
  const mappings = time.syncTimeMappings({ type: 'openproject', fields: ['parentDisplayId'] }, [
    { _id: 'parent-display-id', name: 'OpenProject source parent identifier', type: 'text' },
  ]);
  const read = parent => time.addSyncTimeEstimates([{ externalId: '16' }],
    { _embedded: { elements: [{ id: 16, _links: { parent } }] } }, mappings)[0];
  const parent = { href: '/api/v3/work_packages/22', displayId: 'ROOT-22' };
  const expected = { parentDisplayId: parent.displayId };
  const { externalId, ...changes } = read(parent);
  assert.equal(externalId, '16');
  assert.deepEqual(changes, expected);
  assert.deepEqual(time.cardSyncTimes(time.syncValueChanges(changes, null, null, mappings), mappings), expected);
  assert.equal(read({ href: null }).parentDisplayId, null);
  assert.equal(read().parentDisplayId, undefined);
  assert.equal(read({ ...parent, href: '//tracker.invalid' + parent.href }).parentDisplayId, undefined);
});

test('OpenProject custom action references preserve empty lists and ignore invalid links', () => {
  const mappings = time.syncTimeMappings({ type: 'openproject', fields: ['customActions'] }, [
    { _id: 'actions', name: 'OpenProject custom action references', type: 'text' },
  ]);
  const read = links => time.addSyncTimeEstimates([{ externalId: '16' }],
    { _embedded: { elements: [{ id: 16, _links: links }] } }, mappings)[0];
  const action = { href: '/api/v3/custom_actions/4', title: 'Send for review' };
  const expected = { customActions: JSON.stringify([action]) };
  const { externalId, ...changes } = read({ customActions: [{ ...action, method: 'post' }] });
  assert.equal(externalId, '16');
  assert.deepEqual(changes, expected);
  assert.deepEqual(time.cardSyncTimes(time.syncValueChanges(changes, null, null, mappings), mappings), expected);
  assert.deepEqual(read({ customActions: [] }), { externalId: '16', customActions: '[]' });
  assert.deepEqual(read({}), { externalId: '16' });
  for (const href of ['//tracker.invalid' + action.href, action.href + '?secret=1', action.href + '/execute']) {
    assert.deepEqual(read({ customActions: [{ href }] }), { externalId: '16' });
  }
});

test('OpenProject derived dates map to date fields and reject invalid calendar days', () => {
  const source = { type: 'openproject', fields: ['derivedStartDate'] };
  const definitions = [{ _id: 'start', name: 'Derived start date', type: 'date' }];
  const mappings = time.syncTimeMappings(source, definitions);
  const read = value => time.addSyncTimeEstimates([{ externalId: '1' }],
    { _embedded: { elements: [{ id: 1, derivedStartDate: value }] } }, mappings)[0];
  assert.throws(() => read('2028-02-30'), /expected a calendar date/);
  assert.throws(() => time.syncTimeMappings(source, [{ ...definitions[0], type: 'text' }]), /date field/);
  const { externalId, ...changes } = read('2028-02-29');
  const card = time.syncValueChanges(changes, null, null, mappings);
  assert.deepEqual(card.customFields, [{ _id: 'start', value: new Date('2028-02-29') }]);
  assert.deepEqual(time.cardSyncTimes(card, mappings), changes);
  assert.deepEqual(time.cardSyncTimes({ customFields: [{ _id: 'start', value: '' }] }, mappings), { derivedStartDate: null });
  assert.deepEqual(time.syncValueChanges({ derivedStartDate: null }, card, null, mappings).customFields, []);
  const { openProjectHasClearedMappedValue } = require('../models/lib/openProjectDurations');
  const hasClear = (card, id) => openProjectHasClearedMappedValue(card, 'derivedStartDate', id, 'derivedStartDate', 'date');
  const cleared = { syncSourceType: 'openproject', customFields: [],
    syncLastSource: time.syncTimeBaseline({ derivedStartDate: null }, mappings) };
  assert.equal(hasClear(cleared, 'start'), true);
  assert.equal(hasClear(cleared, 'replacement'), false);
  assert.equal(hasClear({ ...cleared, customFields: card.customFields }, 'start'), false);
  const previouslySet = { ...cleared, syncLastSource: time.syncTimeBaseline(changes, mappings) };
  assert.equal(hasClear(previouslySet, 'start'), false);
});

test('OpenProject read-only status is mirrored as a checkbox', () => {
  const mappings = time.syncTimeMappings({ type: 'openproject', fields: ['readonly'] }, [
    { _id: 'read-only', name: 'OpenProject read-only status', type: 'checkbox' },
  ]);
  const parse = row => time.addSyncTimeEstimates([{ externalId: '5' }],
    { _embedded: { elements: [{ id: 5, ...row }] } }, mappings)[0];
  assert.deepEqual(parse({ readonly: false }), { externalId: '5', readonly: false });
  assert.deepEqual(parse({ readonly: true }), { externalId: '5', readonly: true });
  assert.deepEqual(parse({}), { externalId: '5' });
  assert.throws(() => parse({ readonly: 'false' }), /expected a boolean/);
});

test('OpenProject scheduled duration preserves calendar units and explicit clears', () => {
  const mappings = time.syncTimeMappings({ type: 'openproject', fields: ['duration'] }, [
    { _id: 'schedule', name: 'OpenProject scheduled duration', type: 'text' },
  ]);
  const parse = row => time.addSyncTimeEstimates([{ externalId: '5' }],
    { _embedded: { elements: [{ id: 5, ...row }] } }, mappings)[0];
  const task = parse({ duration: 'P2D' });
  assert.equal(task.duration, 'P2D');
  assert.equal(mappings.duration.identity, JSON.stringify(['schedule', 'duration', 'duration']));
  assert.equal(time.syncTimeBaseline(task, mappings).duration, 'P2D');
  const written = time.syncValueChanges({ duration: task.duration }, {}, null, mappings);
  assert.deepEqual(time.cardSyncTimes(written, mappings), { duration: 'P2D' });
  assert.deepEqual(time.syncValueChanges({ duration: parse({ duration: null }).duration }, written, null, mappings),
    { customFields: [] });
  const { openProjectHasClearedMappedValue } = require('../models/lib/openProjectDurations');
  const cleared = { syncSourceType: 'openproject', syncLastSource: time.syncTimeBaseline({ duration: null }, mappings) };
  assert.equal(openProjectHasClearedMappedValue(cleared, 'duration', 'schedule', 'duration', 'duration'), true);
  assert.equal(parse({}).duration, undefined);
  assert.throws(() => parse({ duration: 'P2DT' }), /Invalid OpenProject scheduled duration/);
});


test('OpenProject source modification timestamps mirror without changing the local card date', () => {
  const mappings = time.syncTimeMappings({ type: 'openproject', fields: ['updatedAt'] }, [
    { _id: 'changed', name: 'OpenProject last updated', type: 'text' },
  ]);
  const parse = row => time.addSyncTimeEstimates([{ externalId: '5' }],
    { _embedded: { elements: [{ id: 5, ...row }] } }, mappings)[0];
  const updatedAt = '2028-02-29T13:14:15.123456+02:00';
  const task = parse({ updatedAt });
  assert.equal(time.syncTimeBaseline(task, mappings).updatedAt, updatedAt);
  const changes = time.syncValueChanges({ updatedAt: task.updatedAt }, {}, null, mappings);
  assert.deepEqual(changes, { customFields: [{ _id: 'changed', value: updatedAt }] });
  assert.deepEqual(time.cardSyncTimes(changes, mappings), { updatedAt });
  assert.equal(parse({}).updatedAt, undefined);
  assert.throws(() => parse({ updatedAt: '2028-02-30T12:00:00Z' }), /Invalid OpenProject last updated/);
});

test('Jira time estimates remain readable when their mapping is restricted for write-back', () => {
  const restricted = time.syncTimeMappings(source, [
    { ...definitions[0], adminOnly: true },
    { ...definitions[1], readOnly: true },
  ]);
  assert.equal(restricted.originalEstimate.jiraReadOnly, true);
  assert.equal(restricted.remainingEstimate.jiraReadOnly, true);
  assert.deepEqual(time.timeMappingIdentities(restricted), time.timeMappingIdentities(mappings));
  assert.equal(time.addSyncTimeEstimates([{ externalId: 'A' }],
    { issues: [{ key: 'A', fields: { timeoriginalestimate: 5400 } }] }, restricted)[0].originalEstimate, 1.5);
});

test('OpenProject display identifiers remain text and do not replace the stable task ID', () => {
  const mappings = time.syncTimeMappings({ type: 'openproject', fields: ['displayId'] }, [
    { _id: 'identifier', name: 'OpenProject work package identifier', type: 'text' },
  ]);
  const parse = row => time.addSyncTimeEstimates([{ externalId: '5' }],
    { _embedded: { elements: [{ id: 5, ...row }] } }, mappings)[0];
  assert.deepEqual(parse({ displayId: 'MOVED-005' }), { externalId: '5', displayId: 'MOVED-005' });
  assert.equal(parse({ displayId: null }).displayId, null);
  assert.equal(parse({}).displayId, undefined);
  assert.throws(() => parse({ displayId: 5 }), /Invalid OpenProject work package identifier/);
});

test('OpenProject normalizes equivalent whole-day durations without hiding genuine conflicts', () => {
  const local = { _id: 'card', syncExternalId: '5', duration: 'P2D', syncLastSource: { duration: 'P1D' } };
  const equivalent = planSyncTextMerge([{ externalId: '5', duration: 'PT48H' }], [local]);
  assert.deepEqual(equivalent.conflicts, []);
  assert.equal(equivalent.baselines.get('card').duration, 'PT48H');
  const different = planSyncTextMerge([{ externalId: '5', duration: 'PT49H' }], [local]);
  assert.equal(different.conflicts[0].field, 'duration');
});

test('OpenProject budget sync distinguishes an omitted title from an explicitly cleared link', () => {
  const mappings = time.syncTimeMappings({ type: 'openproject', fields: ['budget'] }, [
    { _id: 'budget-field', name: 'OpenProject budget name', type: 'text' },
  ]);
  const parse = links => time.addSyncTimeEstimates([{ externalId: '5' }],
    { _embedded: { elements: [{ id: 5, _links: links }] } }, mappings)[0];
  const budget = parse({ budget: { href: '/api/v3/budgets/1', title: 'Operating budget' } }).budget;
  const changes = time.syncValueChanges({ budget }, {}, null, mappings);
  assert.deepEqual(changes, { customFields: [{ _id: 'budget-field', value: 'Operating budget' }] });
  assert.equal(parse({}).budget, undefined);
  assert.equal(parse({ budget: { href: '/api/v3/budgets/1' } }).budget, undefined);
  assert.deepEqual(time.syncValueChanges({ budget: parse({ budget: { href: null } }).budget }, changes, null, mappings),
    { customFields: [] });
});

test('OpenProject Sync mirrors origin fields as read-only board text', () => {
  const { OPENPROJECT_ORIGIN_FIELDS } = require('../models/lib/openProjectDurations');
  const fields = Object.keys(OPENPROJECT_ORIGIN_FIELDS);
  const definitions = fields.map(field => ({ _id: field, name: OPENPROJECT_ORIGIN_FIELDS[field].name, type: 'text' }));
  const mappings = time.syncTimeMappings({ type: 'openproject', fields }, definitions);
  const origin = { originSource: 'Jira', originId: 'DEMO-5', originHost: 'issues.example.test',
    originUrl: 'https://issues.example.test/browse/DEMO-5' };
  const parse = row => time.addSyncTimeEstimates([{ externalId: '5' }],
    { _embedded: { elements: [{ id: 5, ...row }] } }, mappings)[0];
  assert.deepEqual(parse(origin), { externalId: '5', ...origin });
  assert.deepEqual(parse({ originId: null }), { externalId: '5', originId: null });
  assert.deepEqual(parse({}), { externalId: '5' });
  assert.throws(() => parse({ originUrl: 'https://user:password@issues.example.test/' }), /Invalid OpenProject origin URL/);
});

test('OpenProject Sync stores the source file links path and tolerates omission', () => {
  const mappings = time.syncTimeMappings({ type: 'openproject', fields: ['fileLinks'] }, [
    { _id: 'file-links', name: 'OpenProject source file links path', type: 'text' },
  ]);
  const read = links => time.addSyncTimeEstimates([{ externalId: '16' }],
    { _embedded: { elements: [{ id: 16, _links: links }] } }, mappings)[0];
  const href = '/api/v3/work_packages/16/file_links';
  const task = read({ fileLinks: { href } });
  assert.equal(task.fileLinks, href);
  assert.deepEqual(time.cardSyncTimes(time.syncValueChanges(task, null, null, mappings), mappings), { fileLinks: href });
  assert.equal(read({ fileLinks: { href: 'https://other.invalid' + href } }).fileLinks, undefined);
  assert.equal(read({}).fileLinks, undefined);
});

test('OpenProject Sync maps unknown custom field objects as read-only text', () => {
  const mappings = time.syncTimeMappings({ type: 'openproject', fields: ['customFieldObjects'] }, [
    { _id: 'objects', name: 'OpenProject source custom field objects', type: 'text' },
  ]);
  const read = fields => time.addSyncTimeEstimates([{ externalId: '16' }], {
    _embedded: { elements: [{ id: 16, ...fields }] },
  }, mappings)[0];
  const task = read({ customField1: { unit: 'USD', amount: 12 }, customField2: { raw: 'Notes' } });
  assert.equal(task.customFieldObjects, '{"customField1":{"amount":12,"unit":"USD"}}');
  assert.equal(read({ customField1: { amount: 12, unit: 'USD' } }).customFieldObjects, task.customFieldObjects);
  assert.equal(read({ customFieldObjects: '{"customField1":{"unit":"USD","amount":12}}' }).customFieldObjects,
    task.customFieldObjects);
  assert.deepEqual(time.cardSyncTimes(time.syncValueChanges(task, null, null, mappings), mappings),
    { customFieldObjects: task.customFieldObjects });
  assert.equal(read({ customField1: [{ quantity: 3 }, { quantity: 1 }] }).customFieldObjects,
    '{"customField1":[{"quantity":3},{"quantity":1}]}');

  const previous = '{"customField1":{"amount":12},"customField2":{"amount":9}}';
  const card = { _id: 'card', syncExternalId: '16', customFieldObjects: previous,
    syncLastSource: { customFieldObjects: previous, customFieldObjectsMapping: mappings.customFieldObjects.identity } };
  const merge = fields => planSyncTextMerge([read(fields)], [card], null, mappings);
  assert.equal(merge({ customField1: { amount: 4 } }).tasks[0].customFieldObjects,
    '{"customField1":{"amount":4},"customField2":{"amount":9}}');
  assert.equal(merge({ customField1: null }).tasks[0].customFieldObjects, '{"customField2":{"amount":9}}');
  for (const value of [0, false, '', 'new value', ['first', 'second'], { raw: 'Notes', format: 'markdown' }]) {
    assert.equal(merge({ customField1: value }).tasks[0].customFieldObjects, '{"customField2":{"amount":9}}');
  }
  assert.equal(merge({ customField1: undefined }).tasks[0].customFieldObjects, undefined);
  const typed = [false, null, 0, '0', 0];
  const saved = merge({ customField1: typed }).tasks[0].customFieldObjects;
  assert.deepEqual(JSON.parse(saved), { customField1: typed, customField2: { amount: 9 } });
  const updated = { ...card, customFieldObjects: saved,
    syncLastSource: { ...card.syncLastSource, customFieldObjects: saved } };
  const clear = planSyncTextMerge([read({ customField1: [] })], [updated], null, mappings);
  assert.deepEqual(JSON.parse(clear.tasks[0].customFieldObjects), { customField2: { amount: 9 } });
  const stalePortable = '{"customField1":{"amount":99},"customField3":{"amount":6}}';
  assert.equal(read({ customField1: 'new value', customFieldObjects: stalePortable }).customFieldObjects,
    '{"customField3":{"amount":6}}');
  assert.equal(merge({ customField1: 'new value', customFieldObjects: stalePortable }).tasks[0].customFieldObjects,
    '{"customField2":{"amount":9},"customField3":{"amount":6}}');
  assert.equal(read({ customField1: { amount: 4 }, customFieldObjects: stalePortable }).customFieldObjects,
    '{"customField1":{"amount":4},"customField3":{"amount":6}}');
  assert.equal(merge({ customField1: { raw: 6, currency: 'EUR' } }).tasks[0].customFieldObjects,
    '{"customField1":{"currency":"EUR","raw":6},"customField2":{"amount":9}}');
  assert.equal(merge({ customField1: null, customField2: [] }).tasks[0].customFieldObjects, '{}');
  assert.equal(merge({}).tasks[0].customFieldObjects, undefined);
  const errors = [{ code: 'ERROR_MATHEMATICAL', message: 'Cannot calculate' }];
  const errorRecord = JSON.stringify({ customField7Errors: errors });
  const errored = read({ customField7: null, customField7Errors: errors });
  assert.equal(errored.customFieldObjects, errorRecord);
  const oldError = { ...card, customFieldObjects: errorRecord,
    syncLastSource: { ...card.syncLastSource, customFieldObjects: errorRecord } };
  const recover = fields => planSyncTextMerge([read(fields)], [oldError], null, mappings).tasks[0].customFieldObjects;
  assert.equal(recover({ customField7: 0 }), '{}');
  assert.equal(recover({ customField7Errors: [] }), '{}');
  assert.equal(recover({ customField7: null }), undefined);
  assert.equal(recover({ customField7: 0, customField7Errors: [{ code: 'BROKEN' }] }), undefined);
  assert.equal(recover({ customField7Errors: [{ ...errors[0], message: 'New diagnostic' }] }),
    JSON.stringify({ customField7Errors: [{ ...errors[0], message: 'New diagnostic' }] }));
  const local = { ...card, customFieldObjects: '{"customField1":{"amount":11},"customField2":{"amount":9}}' };
  const conflict = planSyncTextMerge([read({ customField1: { amount: 4 } })], [local], null, mappings);
  assert.deepEqual(conflict.conflicts, [{ cardId: 'card', externalId: '16', field: 'customFieldObjects' }]);
});

test('OpenProject Sync stores complete file link records and distinguishes omission from empty', () => {
  const mappings = time.syncTimeMappings({ type: 'openproject', fields: ['fileLinkRecords'] }, [
    { _id: 'files', name: 'OpenProject source file link records', type: 'text' },
  ]);
  const read = fileLinks => time.addSyncTimeEstimates([{ externalId: '16' }],
    { _embedded: { elements: [{ id: 16, _embedded: { fileLinks } }] } }, mappings)[0].fileLinkRecords;
  const row = { _type: 'FileLink', id: 2, originData: { id: 3, name: 'Report.pdf' } };
  assert.equal(read({ total: 1, _embedded: { elements: [row] } }), JSON.stringify([row]));
  assert.equal(read({ total: 2, _embedded: { elements: [row] } }), undefined);
  assert.equal(read([]), '[]');
  assert.equal(read(undefined), undefined);
});

test('OpenProject Sync maps repository issues only from a complete snapshot', () => {
  const field = 'repositoryIssueRecords';
  const mappings = time.syncTimeMappings({ type: 'openproject', fields: [field] }, [
    { _id: 'issues', name: 'OpenProject source repository issues', type: 'text' },
  ]);
  const read = repositoryIssues => time.addSyncTimeEstimates([{ externalId: '16' }],
    { _embedded: { elements: [{ id: 16, _embedded: { repositoryIssues } }] } }, mappings)[0][field];
  const row = { _type: 'RepositoryIssue', id: 2, displayId: '12', title: 'Linked issue' };
  assert.equal(read([row]), JSON.stringify([row]));
  assert.equal(read([row, row]), undefined);
  assert.equal(read({ total: 2, elements: [row] }), undefined);
  assert.equal(read([]), '[]');
  assert.equal(read(undefined), undefined);
});

test('OpenProject Sync stores relation records with lag and preserves unknown data', () => {
  const mappings = time.syncTimeMappings({ type: 'openproject', fields: ['relationRecords'] }, [
    { _id: 'relations', name: 'OpenProject source relation records', type: 'text' },
  ]);
  const read = relations => time.addSyncTimeEstimates([{ externalId: '16' }],
    { _embedded: { elements: [{ id: 16, _embedded: { relations } }] } }, mappings)[0].relationRecords;
  const row = { id: 1, type: 'precedes', lag: 2,
    _links: { from: { href: '/api/v3/work_packages/16' }, to: { href: '/api/v3/work_packages/20' } } };
  assert.equal(read([row]), JSON.stringify([row]));
  assert.equal(read([]), '[]');
  assert.equal(read(undefined), undefined);
  assert.equal(read({ total: 2, elements: [row] }), undefined);
});

test('OpenProject Sync reads author and reporter paths without assigning users', () => {
  const mappings = time.syncTimeMappings({ type: 'openproject', fields: ['authorReference', 'reporterReference'] }, [
    { _id: 'author', name: 'OpenProject source author path', type: 'text' },
    { _id: 'reporter', name: 'OpenProject source reporter path', type: 'text' },
  ]);
  const read = fields => time.addSyncTimeEstimates([{ externalId: '16' }], {
    _embedded: { elements: [{ id: 16, ...fields }] },
  }, mappings)[0];
  const task = read({ _links: { author: { href: '/api/v3/users/1' }, reporter: { href: '/api/v3/users/2' } } });
  assert.equal(task.authorReference, '/api/v3/users/1');
  assert.equal(task.reporterReference, '/api/v3/users/2');
  assert.equal(read({ _links: { reporter: { href: null } } }).reporterReference, null);
  assert.equal(read({ wekanSourceReporter: null }).reporterReference, null);
  assert.equal(read({ _links: { reporter: { title: 'Same name' } } }).reporterReference, undefined);
  assert.equal(read({ _links: { reporter: { href: '/api/v3/groups/2' } } }).reporterReference, undefined);
  assert.equal(read({}).reporterReference, undefined);
});

test('OpenProject source label mappings distinguish empty, omitted and invalid references', () => {
  const mappings = time.syncTimeMappings({ type: 'openproject', fields: ['labelReferences'] }, [
    { _id: 'labels', name: 'OpenProject source labels', type: 'text' },
  ]);
  const read = links => time.addSyncTimeEstimates([{ externalId: '16' }], {
    _embedded: { elements: [{ id: 16, _links: links }] },
  }, mappings)[0].labelReferences;
  const first = { href: '/api/v3/labels/1' };
  const second = { href: '/api/v3/labels/2', title: 'Same title' };
  assert.equal(read({ labels: [second, first] }), JSON.stringify([first, second]));
  assert.equal(read({ labels: [] }), '[]');
  assert.equal(read({}), undefined);
  assert.equal(read({ labels: [first, first] }), undefined);
  assert.equal(read({ labels: [first, { href: 'https://example.test/api/v3/labels/2' }] }), undefined);
});

test('name-based Sync keeps imported custom values separate from system fields', () => {
  for (const [type, key, name, fieldType, settings, value] of [
    ['jira', 'jiraEnvironment', 'Jira environment', 'text', { jiraRichText: true }, 'Staging'],
    ['jira', 'jiraEnvironment', 'Jira environment', 'text', { openProjectFormattable: true }, 'Review'],
    ['jira', 'jiraWatchCount', 'Jira watcher count', 'number', { jiraTimeField: 'original' }, 0],
    ['jira', 'jiraWatchCount', 'Jira watcher count', 'number', { openProjectScalarType: 'Integer' }, 1],
    ['openproject', 'originalEstimate', 'Estimated time (hours)', 'number', { jiraEstimateFieldId: 'customfield_10' }, 5],
    ['openproject', 'derivedStartDate', 'Derived start date', 'date', { jiraDateOnly: true }, '2028-02-29'],
    ['openproject', 'derivedStartDate', 'Derived start date', 'date', { jiraDateTime: true }, '2028-02-29'],
  ]) {
    const source = { type, fields: [key], writeBack: true };
    const system = { _id: 'system', name, type: fieldType,
      ...(key === 'derivedStartDate' ? { settings: { openProjectDerivedDate: true } } : {}) };
    const custom = { _id: 'custom', name, type: fieldType, settings };
    assert.throws(() => time.syncTimeMappings(source, [custom]), /exactly one/, JSON.stringify(settings));
    const mapping = time.syncTimeMappings(source, [custom, system]);
    assert.equal(mapping[key].localFieldId, 'system');
    const original = { _id: 'custom', value: fieldType === 'date' ? new Date('2027-01-01') : fieldType === 'number' ? 42 : 'Local' };
    const updated = time.syncValueChanges({ [key]: value }, { customFields: [original] }, null, mapping);
    assert.deepEqual(updated.customFields.find(field => field._id === 'custom'), original);
    assert.ok(updated.customFields.some(field => field._id === 'system'));
  }
});

test('OpenProject object Sync merges by source field ID and resolves only competing values', async () => {
  const { planListSyncReconcile } = await import('../models/lib/listSyncReconcile.js');
  const { prepareSyncWrites } = require('../server/lib/listSyncPreview');
  const field = 'customFieldObjects';
  const mappings = time.syncTimeMappings({ type: 'openproject', fields: [field] }, [
    { _id: 'objects', name: 'OpenProject source custom field objects', type: 'text' },
  ]);
  const list = { _id: 'list', boardId: 'board' };
  const read = fields => time.addSyncTimeEstimates([{ externalId: '16' }], {
    _embedded: { elements: [{ id: 16, ...fields }] },
  }, mappings)[0];
  const base = { customField1: { n: 1 }, customField2: [0, false], customField3: { n: 3 } };
  const local = { ...base, customField1: { n: 2 }, customField4: [null] };
  const card = { _id: 'card', syncExternalId: '16', [field]: JSON.stringify(local),
    syncLastSource: { [field]: JSON.stringify(base), customFieldObjectsMapping: mappings[field].identity } };
  const merge = (task, existing = card) => planSyncTextMerge([task], [existing], null, mappings);
  const remote = { customField2: [true, 0] };
  const independent = merge(read(remote));
  assert.deepEqual(independent.conflicts, []);
  assert.deepEqual(JSON.parse(independent.tasks[0][field]), { ...local, ...remote });
  assert.deepEqual(JSON.parse(independent.baselines.get('card')[field]), { ...base, ...remote });
  const plan = planListSyncReconcile({ externalTasks: independent.tasks, existingCards: [card] });
  prepareSyncWrites(plan, independent.baselines);
  const write = time.syncValueChanges(plan.toUpdate[0].changes, card, null, mappings);
  assert.deepEqual(JSON.parse(time.cardSyncTimes(write, mappings)[field]), { ...local, ...remote });
  assert.deepEqual(JSON.parse(write.syncLastSource[field]), { ...base, ...remote });
  const formatted = JSON.stringify(local, null, 2);
  assert.equal(merge(read(base), { ...card, [field]: formatted }).tasks[0][field], formatted);
  const corrected = merge(read({ customField2: [] }));
  assert.deepEqual(corrected.conflicts, []);
  assert.ok(!Object.hasOwn(JSON.parse(corrected.tasks[0][field]), 'customField2'));
  for (const fields of [{ customField1: null }, { customField1: { n: 5 }, ...remote }]) {
    const task = read(fields);
    const { conflicts } = merge(task);
    assert.equal(conflicts.length, 1);
    const preview = describeSyncConflict(conflicts[0], card, task, list, 'source', [card], mappings);
    const source = { ...base, ...fields };
    if (fields.customField1 === null) delete source.customField1;
    const keep = { ...source, customField1: local.customField1, customField4: local.customField4 };
    const take = { ...source, customField4: local.customField4 };
    assert.deepEqual(JSON.parse(preview.local), keep);
    assert.deepEqual(JSON.parse(preview.incoming), take);
    for (const choice of ['local', 'source']) {
      const resolve = row => planSyncConflictResolution(conflicts, [card], [row], list, 'source',
        { ...preview, choice }, null, mappings);
      assert.equal(resolve(read({ customField3: null })), null);
      const { changes } = resolve(task);
      assert.deepEqual(JSON.parse(changes.syncLastSource[field]), source);
      assert.deepEqual(JSON.parse(changes[field] ?? card[field]), choice === 'local' ? keep : take);
      const next = merge(task, { ...card, ...changes });
      assert.deepEqual(next.conflicts, []);
      assert.equal(next.baselines.size, 0);
      if (fields.customField1 === null) assert.equal(next.tasks[0][field], undefined);
      else assert.deepEqual(JSON.parse(next.tasks[0][field]), choice === 'local' ? keep : take);
    }
  }
  assert.equal(merge(read(remote), { ...card, [field]: 'local note' }).conflicts.length, 1);
  assert.equal(merge(read(remote), { ...card, syncLastSource: {} }).conflicts.length, 1);
});
