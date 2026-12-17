'use strict';

// Zenkit import field fidelity (models/lib/externalParsers.js parseZenkit).
// Run: node tests/zenkitImport.test.cjs
//
// Zenkit documents no single-file JSON export schema. Two shapes are read:
// the adapter shape the parser always accepted, now with hierarchy, members,
// item-level custom fields, comments, checklists and a report of unknown
// keys; and the Zenkit API's entries and elements, whose value keys
// (`<element uuid>_text`, `_number`, `_date`, `_categories_sort`,
// `_persons_sort`, `_references_sort`) follow the zenkit client's
// deserialization. Element kinds whose value format is not documented
// (files, formulas, cross-list references, ...) are reported, not guessed.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

async function main() {
  const { parseZenkit } = await import('../models/lib/externalParsers.js');
  const { planImportedTask, planImportedLinks } = await import('../models/lib/importedTaskPlan.js');
  const { validateImportSourceShape } = await import('../models/lib/importSourceShape.js');
  const read = name => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/import-formats', name)));
  const expected = read('expectations.json');

  // Adapter shape.
  const adapter = parseZenkit(read('zenkit-adapter.json'));
  const [item] = adapter.tasks;
  assert.equal(item.title, expected.title);
  assert.equal(item.ref, 'z1');
  assert.equal(item.owner_username, 'zen-a');
  assert.deepEqual(item.assignees, ['zen-b']);
  assert.deepEqual(item.custom_fields, { 'Audit estimate': 3, 'Audit owner team': 'Blue' });
  const plan = planImportedTask(item, { members: { 'zen-user': 'uZ' } });
  assert.deepEqual(plan.comments.map(c => [c.text, c.userId]), [[expected.comment, 'uZ']]);
  assert.deepEqual(plan.checklists[0].items, [{ title: 'Audit item', isFinished: true, sort: 0 }]);
  assert.deepEqual(adapter.unsupported, [{ path: '/items/0', reason: 'unrecognized field(s): vendorOnly' }]);

  // API shape.
  const apiDoc = read('zenkit-api.json');
  assert.doesNotThrow(() => validateImportSourceShape('zenkit', apiDoc));
  assert.throws(() => validateImportSourceShape('zenkit', { elements: [] }), /import document shape/);
  const api = parseZenkit(apiDoc);
  assert.equal(api.board.name, 'Audit Zenkit API list');
  assert.deepEqual(api.columns.map(c => c.title), ['Audit list', 'Done']);
  assert.deepEqual(api.tasks.map(t => t.title), [expected.title, 'Audit child'], 'sorted; the deleted entry is skipped');
  assert.deepEqual(api.warnings, [{ path: '/entries', reason: '1 deleted entr(ies) skipped' }]);
  const [first, child] = api.tasks;
  assert.deepEqual(api.tasks.map(task => task.externalId), api.tasks.map(task => task.ref));
  const renamedEntry = apiDoc.entries.find(entry => entry.uuid === first.externalId);
  const renamed = parseZenkit({ ...apiDoc, entries: [{ ...renamedEntry, displayString: 'Renamed', sortOrder: 900 }] });
  assert.equal(renamed.tasks[0].externalId, first.externalId);
  const { planListSyncReconcile } = await import('../models/lib/listSyncReconcile.js');
  const sync = planListSyncReconcile({
    externalTasks: renamed.tasks,
    existingCards: [
      { _id: 'same-card', syncExternalId: first.externalId, title: first.title, description: renamed.tasks[0].description },
    ],
  });
  assert.equal(sync.toCreate.length, 0);
  assert.equal(sync.toUpdate.length, 1);
  assert.equal(sync.toUpdate[0].cardId, 'same-card');

  assert.equal(parseZenkit({ elements: [], entries: [{ displayString: 'Missing ID' }] }).tasks[0].externalId, undefined);

  assert.equal(first.description, expected.description);
  assert.equal(first.column_name, 'Audit list');
  assert.equal(first.date_due, '2026-09-30');
  const dated = parseZenkit({
    ...apiDoc,
    elements: [...apiDoc.elements, { uuid: 'start', name: 'Start date', elementcategory: 4 }],
    entries: [
      { ...apiDoc.entries[0], 'e-due_date': '2026-09-30', start_date: '2026-09-29T10:30:00+02:00' },
      { ...apiDoc.entries[1], 'e-due_date': null, start_date: '2026-02-30' },
    ],
  }, { syncFields: ['dueDate', 'startDate'] });
  assert.deepEqual(dated.tasks.map(task => [task.dueDate, task.startDate]), [
    ['2026-09-30T00:00:00.000Z', '2026-09-29T08:30:00.000Z'], ['', undefined],
  ]);

  assert.deepEqual(first.tags, [expected.label]);
  const { selectedIssueLabelNames, planIssueLabels } = require('../models/lib/listSyncIssueDetails.js');
  const labelNames = values => {
    const [task] = parseZenkit({ ...apiDoc, entries: [{ ...apiDoc.entries[0], 'e-labels_categories_sort': values }] },
      { syncFields: ['labels'] }).tasks;
    return selectedIssueLabelNames(task, 'zenkit');
  };
  assert.deepEqual(labelNames([{ name: 'Source label' }]), ['Source label']);
  assert.equal(labelNames(undefined), undefined);
  assert.equal(labelNames([{ name: 'Source label' }, null]), undefined);
  assert.deepEqual(labelNames([]), []);
  assert.deepEqual(planIssueLabels({ labelIds: ['source', 'local'], syncLabelIds: ['source'] },
    labelNames([]), new Map(), true), { labelIds: ['local'], syncLabelIds: [] });

  assert.equal(first.owner_username, 'zen-a');
  assert.deepEqual(first.assignees, ['zen-b']);
  assert.deepEqual(first.custom_fields, { 'Audit points': 5 });
  assert.deepEqual(planImportedTask(first).checklists[0].items, [{ title: 'Audit item', isFinished: true, sort: 0 }]);
  assert.equal(planImportedTask(first).card.createdAt.toISOString(), '2026-08-01T10:00:00.000Z');
  assert.equal(child.column_name, 'Done');
  assert.deepEqual(planImportedLinks(api.tasks).parents, [{ index: 1, parent: 0 }]);
  const parseParents = references => parseZenkit({ ...apiDoc, entries: [apiDoc.entries[0],
    { ...apiDoc.entries[1], 'e-parent_references_sort': references }],
  }, { syncFields: ['subtasks'] }).tasks.map(task => task.parent_ref);
  assert.deepEqual(parseParents([{ uuid: first.externalId }]), [undefined, first.externalId]);
  assert.deepEqual(parseParents([]), [undefined, null]);
  assert.deepEqual(parseParents([{ uuid: 'unavailable' }]), [undefined, undefined]);
  assert.deepEqual(parseParents(undefined), [undefined, undefined]);
  assert.deepEqual(parseParents([{ uuid: child.externalId }]), [undefined, undefined]);
  const parseDependencies = references => parseZenkit({
    ...apiDoc,
    elements: [...apiDoc.elements, { uuid: 'dependencies', name: 'Depends on', elementcategory: 19 }],
    entries: [apiDoc.entries[0], { ...apiDoc.entries[1], dependencies_references_sort: references }],
  }, { syncFields: ['dependencies'] }).tasks[1].dependencies;
  assert.deepEqual(parseDependencies([{ uuid: first.externalId }]), [{ ref: first.externalId, type: 'related-to' }]);
  assert.deepEqual(parseDependencies([]), []);
  assert.equal(parseDependencies([{ uuid: first.externalId }, { uuid: 'unavailable' }]), undefined);
  assert.equal(parseDependencies([{ uuid: child.externalId }]), undefined);
  assert.equal(parseDependencies(undefined), undefined);


  assert.deepEqual(api.unsupported.map(u => u.reason).sort(), [
    '2 comment(s) are fetched separately from Zenkit',
    'Files: files are not part of the export',
    'Score: formula results are computed by Zenkit and not imported',
  ].sort());

  // Negative: odd values and unknown element kinds never throw or invent data.
  const odd = parseZenkit({ elements: [{ uuid: 'n', name: 'N', elementcategory: 2 }, { uuid: 'w', name: 'Weird', elementcategory: 99 }, null],
    entries: [{ uuid: 'a', n_number: 'NaN' }, null] });
  assert.deepEqual(odd.tasks[0].custom_fields, {});
  assert.equal(odd.tasks[0].column_name, 'Inbox');
  assert.deepEqual(odd.unsupported.map(u => u.reason), ['Weird: this field type has no documented value format']);
  assert.deepEqual(parseZenkit({ items: [{ title: 'x', fields: ['not', 'an object'], comments: 'x' }] }).tasks[0].custom_fields, {});

  const zenkit = await import('../models/lib/apiImport/zenkit.js');
  const credentials = { token: 'fixture-key' };
  const entryRows = Array.from({ length: 101 }, (_, index) => ({
    ...apiDoc.entries[0], listId: 31, deprecated_at: 'null',
    uuid: 'b17cd9fa-36ac-4dab-90b3-' + String(index).padStart(12, '0'),
  }));
  const requests = [];
  const request = async (url, options) => {
    assert.equal(new URL(url).origin, 'https://zenkit.com');
    assert.equal(options.headers['Zenkit-API-Key'], credentials.token);
    const route = new URL(url).pathname;
    requests.push([route, options.method, options.body?.skip]);
    if (route === '/api/v1/users/me/lists') return [{ shortId: 'collection-A', name: 'Cards' }];
    if (route === '/api/v1/lists/collection-A') return { id: 31, shortId: 'collection-A', name: 'Cards' };
    if (route.endsWith('/elements')) return apiDoc.elements;
    if (route.endsWith('/entries/filter')) return entryRows.slice(options.body.skip, options.body.skip + options.body.limit);
    throw new Error('Unexpected request');
  };
  assert.deepEqual(await zenkit.list(credentials, request), [{ id: 'collection-A', name: 'Cards' }]);
  const fetched = parseZenkit(await zenkit.fetch(credentials, 'collection-A', request));
  assert.equal(fetched.tasks.length, 101);
  assert.equal(fetched.tasks[0].externalId, entryRows[0].uuid);
  assert.deepEqual(requests.filter(([, method]) => method === 'POST').map(([, , skip]) => skip), [0, 100]);
  const stages = await zenkit.listSyncZenkitStages(credentials, 'collection-A', request);
  assert.deepEqual(stages.map(stage => stage.id), ['collection-A/e-stage/1', 'collection-A/e-stage/2', 'collection-A/e-stage/~']);
  entryRows[100]['e-stage_categories_sort'] = [{ id: 2, name: 'Audit list' }];
  const scoped = await zenkit.fetchForSync(credentials, stages[1].id, request);
  assert.deepEqual(parseZenkit(scoped, { stageTarget: scoped.stageTarget }).tasks.map(task => task.externalId),
    [entryRows[100].uuid]);
  assert.equal(parseZenkit(scoped).tasks.length, 101);
  entryRows[98]['e-stage_categories_sort'] = [];
  delete entryRows[99]['e-stage_categories_sort'];
  const unassigned = await zenkit.fetchForSync(credentials, stages[2].id, request);
  assert.deepEqual(parseZenkit(unassigned, { stageTarget: unassigned.stageTarget }).tasks.map(task => task.externalId),
    [entryRows[98].uuid]);
  await assert.rejects(zenkit.fetchForSync(credentials, 'collection-A/e-stage/3', request), /selected stage/);
  const labels = apiDoc.elements.find(element => element.uuid === 'e-labels');
  labels.elementData = { predefinedCategories: [{ id: 3, name: 'Audit label' }] };
  const allChoices = await zenkit.listSyncZenkitStages(credentials, 'collection-A', request);
  assert.ok(allChoices.some(choice => choice.id === 'collection-A/e-labels/3' && choice.name === 'Labels · Audit label'));
  entryRows[100]['e-labels_categories_sort'] = [];
  const byLabel = await zenkit.fetchForSync(credentials, 'collection-A/e-labels/3', request);
  assert.equal(parseZenkit(byLabel, { stageTarget: byLabel.stageTarget }).tasks.length, 100);
  labels.name = 'Renamed labels';
  const afterRename = await zenkit.fetchForSync(credentials, 'collection-A/e-labels/3', request);
  assert.deepEqual(afterRename.stageTarget, byLabel.stageTarget);
  const stagesField = apiDoc.elements.find(element => element.uuid === 'e-stage');
  stagesField.elementData.predefinedCategories[1].name = stagesField.elementData.predefinedCategories[0].name;
  {
    const raw = await zenkit.fetch(credentials, 'collection-A', request, ['description', 'labels']);
    assert.equal(raw.stageTarget, undefined);
    assert.equal(raw.entries.length, 101);
    raw.entries[0]['e-stage_categories_sort'] = [{ id: 1, name: 'Previous name' }];
    raw.entries[1]['e-stage_categories_sort'] = [{ id: 1, name: 'Review' }, { id: 2, name: 'Review' }];
    const linked = parseZenkit(raw, { linkedZenkit: true });
    const target = index => linked.importStatusIds[linked.tasks.find(t => t.ref === entryRows[index].uuid).column_name];
    assert.equal(target(0), 'e-stage/1');
    assert.equal(target(1), undefined);
    assert.equal(target(98), 'e-stage/~');
    assert.equal(target(99), undefined);
    assert.equal(target(100), 'e-stage/2');
    assert.deepEqual(Object.values(linked.importStatusIds).sort(), ['e-stage/1', 'e-stage/2', 'e-stage/~']);
    assert.equal(parseZenkit(raw).importStatusIds, undefined);
  }
  apiDoc.elements.push({ uuid: 'dependencies', name: 'Depends on', elementcategory: 19 });
  entryRows[100]['e-parent_references_sort'] = [{ uuid: entryRows[0].uuid }];
  entryRows[100].dependencies_references_sort = [{ uuid: entryRows[0].uuid }];
  for (const row of entryRows.slice(0, 100)) row['e-labels_categories_sort'] = [{ id: 3, name: 'Audit label' }];
  const { default: liveCheck } = await import('../releases/live-tests/zenkit-import.mjs');
  const env = { WEKAN_LIVE_ZENKIT_TOKEN: credentials.token, WEKAN_LIVE_ZENKIT_COLLECTION: 'collection-A' };
  assert.equal(await liveCheck({ env, readRequest: request, log() {} }), 'passed');
  labels.elementData.predefinedCategories = [];
  await assert.rejects(liveCheck({ env, readRequest: request, log() {} }), /secondary category/);
  await assert.rejects(zenkit.fetch(credentials, '../outside', request), /collection ID/);
  const duplicate = async (url, options) => {
    if (options.body?.skip === 100) return [entryRows[0]];
    return request(url, options);
  };
  await assert.rejects(zenkit.fetch(credentials, 'collection-A', duplicate), /repeated Zenkit entry/);

  console.log('  ok - Zenkit adapter and API shapes import hierarchy, members, fields, checklists and losses');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
