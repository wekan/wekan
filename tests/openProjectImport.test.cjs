'use strict';

// OpenProject import field fidelity and the shared relationship planner.
// Run: node tests/openProjectImport.test.cjs
//
// The OpenProject parser used to keep subject, description, due date,
// status, assignee and type. It now also reads start and creation dates,
// spent/estimated time (ISO 8601 durations), progress, priority, category,
// version, responsible and author, schema-named custom fields, embedded
// comments, the parent hierarchy and relations; attachments keep their download link. Watchers and attachment
// metadata are reported as losses. Parent and dependency links resolve only
// between items of the same import (models/lib/importedTaskPlan.js).

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

async function main() {
  const { parseOpenProject, isoDurationHours } = await import('../models/lib/externalParsers.js');
  const {
    planImportedTask, planImportedCustomFields, importedCustomFieldValues, planImportedLinks,
    MAX_IMPORTED_CUSTOM_FIELDS,
  } = await import('../models/lib/importedTaskPlan.js');
  const fixture = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/import-formats/openproject.json')));
  const expected = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/import-formats/expectations.json')));

  // Durations.
  assert.equal(isoDurationHours('PT1H30M'), 1.5);
  assert.equal(isoDurationHours('P1DT2H'), 26);
  assert.equal(isoDurationHours('PT45S'), 0.01);
  assert.equal(isoDurationHours('P1D'), 24);
  for (const bad of ['P', 'PT', 'P1DT', '1H', 'PT1X', `PT${'9'.repeat(310)}H`, 5, null]) {
    assert.equal(isoDurationHours(bad), undefined);
  }

  const parsed = parseOpenProject(fixture);
  assert.equal(parsed.board.name, 'Audit project');
  const [task] = parsed.tasks;
  assert.equal(task.title, expected.title);
  assert.equal(task.description, expected.description);
  assert.equal(task.ref, '1');
  assert.deepEqual(task.tags, ['Task', 'priority:High']);
  assert.equal(task.owner_username, 'op-assignee');
  assert.deepEqual(task.assignees, ['op-responsible']);
  assert.equal(task.requested_by, 'op-author');
  assert.deepEqual(task.custom_fields, {
    'Audit text field': 'Audit value', 'Audit list field': 'Option B',
    'Estimated time (hours)': 3, 'Progress (%)': 40,
    'OpenProject assignee reference': '/api/v3/users/5',
    'OpenProject responsible reference': '/api/v3/users/6',
    'OpenProject author name': 'op-author',
    'OpenProject source author path': '/api/v3/users/7',
    'OpenProject source attachments path': '/api/v3/work_packages/1/attachments',
    'OpenProject source creation time': '2026-08-01T10:00:00Z',
    'OpenProject workspace name': 'Audit project',
    'OpenProject source workspace path': '/api/v3/projects/2',
    'OpenProject work package type': 'Task',
    'OpenProject work package status': 'Audit list',
    'OpenProject work package priority': 'High',
    'OpenProject source type path': '/api/v3/types/1',
    'OpenProject source status path': '/api/v3/statuses/1',
    'OpenProject source priority path': '/api/v3/priorities/8',
  });
  assert.deepEqual(task.comments, [{ text: expected.comment, author: 'op-user', date: '2026-09-30T12:34:56Z' }]);
  // Watchers are no longer a parser loss: they become card watchers when
  // mapped to a board member, and the importer reports the rest.
  assert.deepEqual(parsed.unsupported.map(u => u.path), []);
  // The file is downloaded from its documented downloadLocation, relative to
  // the instance (models/lib/importAttachmentAuth.js).
  assert.deepEqual(task.attachments, [{ name: 'audit.txt', path: '/api/v3/attachments/1/content' }]);
  assert.deepEqual(task.watchers, ['op-assignee']);
  const watched = planImportedTask(task, { members: { 'op-assignee': 'u1' }, boardMemberIds: ['u1'] });
  assert.deepEqual([watched.watcherIds, watched.unwatchedCount], [['u1'], 0]);
  const assigned = planImportedTask(task, { source: 'openproject',
    members: { 'op-assignee': 'u1' }, boardMemberIds: ['u1'] });
  assert.deepEqual(assigned.card.assignees, ['u1']);
  assert.equal(watched.card.assignees, undefined, 'generic import keeps its membership behavior');
  assert.equal(planImportedTask(task, { source: 'openproject',
    members: { 'op-assignee': 'u1' }, boardMemberIds: [] }).card.assignees, undefined);
  const unmapped = planImportedTask(task, { members: {}, boardMemberIds: ['u1'] });
  assert.deepEqual([unmapped.watcherIds, unmapped.unwatchedCount], [[], 1], 'an unmapped watcher is counted');

  const { scopedExternalDocument } = await import('../models/lib/scopedExternalImport.js');
  const peopleMapping = [{ source: 'op-assignee', userId: 'u1' }];
  assert.deepEqual(scopedExternalDocument(fixture, { peopleMapping }).cards[0].assignees, ['u1']);
  assert.equal(scopedExternalDocument(fixture, { peopleMapping, includePeople: false }).cards[0].assignees, undefined);

  const plan = planImportedTask(task, { members: {} });
  assert.equal(plan.card.startAt.toISOString(), '2026-09-01T00:00:00.000Z');
  assert.equal(plan.card.createdAt.toISOString(), '2026-08-01T10:00:00.000Z');
  assert.equal(plan.card.spentTime, 1.5);
  assert.deepEqual(plan.comments.map(c => c.text), [`op-user: ${expected.comment}`]);

  // Custom fields use source types where available and infer the rest from values.
  const { fields } = planImportedCustomFields(parsed.tasks);
  assert.deepEqual(fields, [
    { name: 'Audit text field', type: 'text', settings: { openProjectScalarType: 'String' } },
    { name: 'Audit list field', type: 'dropdown', settings: { dropdownItems: [{ _id: '1', name: 'Option B', openProjectHref: '/api/v3/custom_options/9' }] } },
    { name: 'Estimated time (hours)', type: 'number' }, { name: 'Progress (%)', type: 'number' },
    { name: 'OpenProject source attachments path', type: 'text' },
    { name: 'OpenProject assignee reference', type: 'text' },
    { name: 'OpenProject responsible reference', type: 'text' },
    { name: 'OpenProject source creation time', type: 'text' },
    { name: 'OpenProject workspace name', type: 'text' },
    { name: 'OpenProject source workspace path', type: 'text' },
    { name: 'OpenProject author name', type: 'text' },
    { name: 'OpenProject source author path', type: 'text' },
    { name: 'OpenProject work package type', type: 'text' },
    { name: 'OpenProject work package status', type: 'text' },
    { name: 'OpenProject work package priority', type: 'text' },
    { name: 'OpenProject source type path', type: 'text' },
    { name: 'OpenProject source status path', type: 'text' },
    { name: 'OpenProject source priority path', type: 'text' },
  ]);
  assert.deepEqual(importedCustomFieldValues(task, fields).map(v => v.value), ['Audit value', '1', 3, 40, '/api/v3/work_packages/1/attachments', '/api/v3/users/5', '/api/v3/users/6', '2026-08-01T10:00:00Z', 'Audit project', '/api/v3/projects/2', 'op-author', '/api/v3/users/7', 'Task', 'Audit list', 'High',
    '/api/v3/types/1', '/api/v3/statuses/1', '/api/v3/priorities/8']);
  const mixed = planImportedCustomFields([
    { custom_fields: { Points: 3, Done: true, Mixed: 1, Tags: ['a', 'b'], Empty: '', Obj: { name: 'X' } } },
    { custom_fields: { Points: 5, Done: false, Mixed: 'x' } },
  ]).fields;
  assert.deepEqual(mixed, [
    { name: 'Points', type: 'number' }, { name: 'Done', type: 'checkbox' }, { name: 'Mixed', type: 'text' },
    { name: 'Tags', type: 'text' }, { name: 'Obj', type: 'text' },
  ]);
  assert.deepEqual(importedCustomFieldValues({ custom_fields: { Mixed: 1, Tags: ['a', 'b'] } }, mixed),
    [{ name: 'Mixed', value: '1' }, { name: 'Tags', value: 'a, b' }]);
  const many = { custom_fields: Object.fromEntries(Array.from({ length: MAX_IMPORTED_CUSTOM_FIELDS + 5 }, (_, i) => [`f${i}`, i])) };
  const capped = planImportedCustomFields([many]);
  assert.equal(capped.fields.length, MAX_IMPORTED_CUSTOM_FIELDS);
  assert.equal(capped.unsupported.length, 1, 'the overflow is reported once');

  // Hierarchy and relations across work packages.
  const tree = parseOpenProject({ _embedded: { elements: [
    { id: 10, subject: 'Epic', _links: { status: { title: 'Open' } } },
    { id: 11, subject: 'Child', _links: { status: { title: 'Open' }, parent: { href: '/api/v3/work_packages/10' } },
      _embedded: { relations: { elements: [
        { type: 'blocks', _links: { from: { href: '/api/v3/work_packages/11' }, to: { href: '/api/v3/work_packages/12' } } },
        { type: 'follows', _links: { from: { href: '/api/v3/work_packages/11' }, to: { href: '/api/v3/work_packages/10' } } },
        { type: 'relates', _links: { from: { href: '/api/v3/work_packages/99' }, to: { href: '/api/v3/work_packages/11' } } },
      ] } } },
    { id: 12, subject: 'Blocked', _links: { status: { title: 'Open' }, parent: { href: '/api/v3/work_packages/404' } } },
  ] } });
  assert.deepEqual(tree.tasks[1].dependencies, [{ ref: '12', type: 'blocks' }, { ref: '10', type: 'related-to' }]);
  const links = planImportedLinks(tree.tasks);
  assert.deepEqual(links.parents, [{ index: 1, parent: 0 }]);
  assert.deepEqual(links.dependencies, [{ index: 1, deps: [{ target: 2, type: 'blocks' }, { target: 0, type: 'related-to' }] }]);
  assert.deepEqual(links.unsupported, [{ path: '/tasks/2/parent_ref', reason: 'parent is not part of this import' }]);

  // Negative: cycles, self links, duplicates and unknown targets never link.
  const bad = planImportedLinks([
    { ref: 'a', parent_ref: 'b', dependencies: [{ ref: 'a' }, { ref: 'b', type: 'weird' }, { ref: 'b' }, { ref: 'zz' }] },
    { ref: 'b', parent_ref: 'a' },
    { ref: 'a', parent_ref: 'a' },
    { ref: 'c', parent_ref: 'c' },
  ]);
  assert.deepEqual(bad.parents, []);
  assert.deepEqual(bad.dependencies, [{ index: 0, deps: [{ target: 1, type: 'related-to' }] }]);
  assert.deepEqual(bad.unsupported.map(u => u.reason).sort(), [
    'duplicate source id; links resolve to the first item', 'linked item is not part of this import',
    'parent link would form a cycle', 'parent link would form a cycle', 'parent link would form a cycle',
    'parent link would form a cycle',
  ].sort());
  assert.deepEqual(planImportedLinks(undefined), { parents: [], dependencies: [], unsupported: [] });

  // The creator applies the planned fields and links.
  const creator = fs.readFileSync(path.join(__dirname, '../models/kanboardCreator.js'), 'utf8');
  assert.match(creator, /planImportedCustomFields\(fieldSources, portableDropdownCatalogs, \{[^}]*fieldDefinitions \}\)/);
  assert.match(creator, /importedCustomFieldValues\(task, this\.customFieldPlan\)/);
  assert.match(creator, /await this\.createLinks\(tasks, cardIds\)/);
  assert.match(creator, /\$set: \{ parentId: cardIds\[parent\] \}/);
  assert.match(creator, /normalizeDependency\(\{ cardId: cardIds\[dep\.target\], type: dep\.type \}\)/);

  const journalTask = parseOpenProject([{ id: 20, subject: 'Journal', _embedded: { activities: [
    { id: 1, details: [{ raw: 'Status changed' }], createdAt: '2028-02-29T12:00:00Z',
      _links: { user: { title: 'Mina' } } },
    { id: 2, comment: { raw: 'Public note' }, details: [{ raw: 'Priority changed' }] },
    { id: 3, internal: true, comment: { raw: 'Private note' }, details: [{ raw: 'Private change' }] },
    { id: 4, details: [{ html: '<p>No raw data</p>' }] },
  ] } }]).tasks[0];
  assert.deepEqual(journalTask.comments, [
    { externalId: 1, author: 'Mina', date: '2028-02-29T12:00:00Z', openProjectActivityDetails: ['Status changed'], openProjectJournal: { id: '1', author: 'Mina', details: ['Status changed'] }, text: '**OpenProject activity**\n\nStatus changed' },
    { externalId: 2, author: undefined, date: undefined, openProjectActivityDetails: ['Priority changed'], openProjectJournal: { id: '2', comment: 'Public note', details: ['Priority changed'] }, text: 'Public note\n\n**OpenProject activity**\n\nPriority changed' },
  ]);
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const rendered = formatters.openproject({ items: [{ cardId: 'journal', title: 'Journal', comments: [
    { text: 'Comment\n\n**OpenProject activity**\n\nFirst\n\nSecond\n\nParagraph', openProjectActivityDetailLengths: [5, 17] },
    { text: 'Edited comment', openProjectActivityDetailLengths: [5] },
  ] }] })._embedded.elements[0]._embedded.activities;
  assert.deepEqual(rendered[0].details, [{ format: 'custom', raw: 'First' }, { format: 'custom', raw: 'Second\n\nParagraph' }]);
  assert.equal(rendered[0].comment.raw, 'Comment');
  assert.equal(rendered[1].details, undefined);
  assert.equal(rendered[1].comment.raw, 'Edited comment');
  const structured = formatters.openproject({ items: [{ cardId: 'journal', title: 'Journal', comments: [
    { ...journalTask.comments[0], includeJournalAuthor: false },
    journalTask.comments[1],
  ] }] })._embedded.elements[0]._embedded.activities;
  assert.equal(structured[0].id, 1);
  assert.equal(structured[0]._links.user.title, undefined);
  assert.deepEqual(structured[0].details, [{ format: 'custom', raw: 'Status changed' }]);
  assert.equal(structured[1].comment.raw, 'Public note');
  console.log('  ok - OpenProject fields, comments, custom fields, hierarchy and relations import');

  {
    const { formatters } = await import('../models/lib/externalExportFormatters.js');
    const label = { href: '/api/v3/labels/9', title: 'Source label' };
    const source = [{ id: 1, subject: 'Labeled work', _links: { labels: [label] } }];
    const name = 'OpenProject source labels';
    const [task] = parseOpenProject(source).tasks;
    assert.equal(task.custom_fields[name], JSON.stringify([label]));
    assert.equal(parseOpenProject(source, ['labels']).tasks[0].custom_fields[name], undefined);
    const doc = formatters.openproject({ items: [{ cardId: 'ref', title: 'Labeled work',
      labels: ['Local label'], customFields: task.custom_fields }] });
    const [row] = doc._embedded.elements;
    assert.equal(row.labelReferences, JSON.stringify([label]));
    assert.deepEqual(parseOpenProject(doc).tasks[0].tags, ['Local label']);
    assert.equal(parseOpenProject(doc).tasks[0].custom_fields[name], row.labelReferences);
  }
  {
    const { formatters } = await import('../models/lib/externalExportFormatters.js');
    const customFields = { 'OpenProject assignee reference': '/api/v3/users/5',
      'OpenProject responsible reference': null, 'OpenProject author name': 'Source Author' };
    const document = formatters.openproject({ items: [{ cardId: 'ref', title: 'Assigned work',
      owner: 'Local owner', creator: 'Local creator', assignees: ['Local responsible'], customFields }] });
    const [row] = document._embedded.elements;
    assert.deepEqual(row._links.assignee, { href: '/api/v3/users/5' });
    assert.deepEqual(row._links.responsible, { href: null });
    assert.deepEqual(row._links.author, { title: 'Source Author' });
    assert.equal(parseOpenProject(document).tasks[0].custom_fields['OpenProject assignee reference'], '/api/v3/users/5');
    assert.equal(parseOpenProject(document).tasks[0].custom_fields['OpenProject author name'], 'Source Author');
  }
  {
    const { formatters } = await import('../models/lib/externalExportFormatters.js');
    const document = formatters.openproject({ items: [{ cardId: 'ref', title: 'Cleared work',
      labels: ['OpenProject category: Old category', 'Local label'],
      customFields: { 'OpenProject budget name': null, 'OpenProject work package category': null } }] });
    const [row] = document._embedded.elements;
    assert.deepEqual(row._links.budget, { href: null });
    assert.deepEqual(row._links.category, { href: null });
    assert.equal(Object.hasOwn(row._links, 'categories'), false);
    assert.deepEqual(parseOpenProject(document).tasks[0].tags, ['Local label']);
    const portable = { id: 2, subject: 'Category labels', wekanLabels: row.wekanLabels };
    assert.deepEqual(parseOpenProject([{ ...portable, _links: { categories: [] } }]).tasks[0].tags, ['Local label']);
    assert.deepEqual(parseOpenProject([portable]).tasks[0].tags, row.wekanLabels);
    assert.deepEqual(parseOpenProject([{ ...portable, _links: { category: { title: 'Current category' } } }]).tasks[0].tags,
      ['OpenProject category: Current category', 'Local label']);
    assert.deepEqual(parseOpenProject([{ ...portable, _links: {
      categories: [{ title: 'Current category' }, { title: 'Second category' }],
    } }]).tasks[0].tags, ['OpenProject category: Current category', 'OpenProject category: Second category', 'Local label']);
    assert.deepEqual(parseOpenProject([{ ...portable, _links: {
      categories: [{ title: 'Current category' }, { href: '/api/v3/categories/109' }],
    } }]).tasks[0].tags, ['OpenProject category: Current category', ...row.wekanLabels]);
    const renamed = formatters.openproject({ items: [{ cardId: 'ref', title: 'Renamed category', labels: row.wekanLabels,
      customFields: { 'OpenProject work package category': 'Current category' } }] });
    assert.deepEqual(parseOpenProject(renamed).tasks[0].tags, ['OpenProject category: Current category', 'Local label']);
  }
  {
    const empty = { id: 1, subject: 'Empty flags', _links: { customField7: [], customField8: [] },
      _embedded: { schema: { customField7: { type: '[]Version', name: 'Release flags' } } } };
    const [task] = parseOpenProject([empty]).tasks;
    const { fields } = planImportedCustomFields([task]);
    assert.deepEqual(fields, [{ name: 'Release flags', type: 'dropdownMultiSelect', settings: {
      openProjectEmptyChoiceResource: 'versions', dropdownItems: [],
    } }]);
    assert.deepEqual(importedCustomFieldValues(task, fields), [{ name: 'Release flags', value: [] }]);
    const { openProjectExportChoiceFields } = await import('../models/lib/openProjectApiExport.js');
    assert.deepEqual(openProjectExportChoiceFields({ customFields: [{ _id: 'flags', value: [] }] },
      [{ ...fields[0], _id: 'flags' }]), [{ name: 'Release flags', multi: true, choices: [], clearType: 'Version' }]);
  }
  {
    const empty = { id: 1, subject: 'Empty material', _links: { customField7: { href: null } },
      _embedded: { schema: { customField7: { type: 'CustomOption', name: 'Material' } } } };
    const [task] = parseOpenProject([empty]).tasks;
    const { fields } = planImportedCustomFields([task]);
    assert.deepEqual(importedCustomFieldValues(task, fields), [{ name: 'Material', value: '' }]);
    assert.equal(fields[0].settings.openProjectEmptyChoiceResource, 'custom_options');
  }
  // Remaining time in; spent time out and back.
  {
    const { formatters } = await import('../models/lib/externalExportFormatters.js');
    const one = parseOpenProject({ _embedded: { elements: [{ id: 1, subject: 'A', remainingTime: 'PT2H30M', estimatedTime: 'PT4H' }] } });
    assert.equal(one.tasks[0].custom_fields['Remaining time (hours)'], 2.5);
    assert.equal(one.tasks[0].custom_fields['Estimated time (hours)'], 4);
    const out = formatters.openproject({ board: { title: 'B' }, lists: [{ title: 'L' }], swimlanes: [], items: [
      { cardId: 'c', title: 'Spent', listTitle: 'L', labels: [], spentTime: 1.5 }, { cardId: 'd', title: 'None', listTitle: 'L', labels: [] },
      { cardId: 'e', title: 'Zero', listTitle: 'L', labels: [], spentTime: 0 }] });
    const [spent, none, zero] = out._embedded.elements;
    assert.equal(spent.spentTime, 'PT1.5H');
    assert.equal(none.spentTime, undefined, 'negative: no spent time, none written');
    assert.equal(isoDurationHours(spent.spentTime), 1.5);
    assert.equal(zero.spentTime, 'PT0H');
    const roundTrip = parseOpenProject(out).tasks;
    assert.equal(roundTrip[0].spent_hours, 1.5);
    assert.equal(roundTrip[1].spentTime, undefined);
    assert.equal(roundTrip[2].spentTime, 0);
    const { pruneImportDocument } = await import('../models/lib/importParts.js');
    assert.equal(parseOpenProject(pruneImportDocument(out, ['description'], 'openproject')).tasks[2].spentTime, undefined);
    const timeEntries = Array.from({ length: 60 }, () => ({ hours: 'PT1S', spentOn: '2026-12-01' }));
    const item = { id: 1, subject: 'Short logs', spentTime: 'PT30S', _embedded: { timeEntries } };
    const [logged] = parseOpenProject([item]).tasks;
    assert.equal(logged.worklogs.reduce((seconds, log) => seconds + log.seconds, 0), 60);
    assert.equal(logged.spentTime, 0.0167, 'round the 60-second total once');
    assert.equal(parseOpenProject([{ ...item, spentTime: 'PT2M' }]).tasks[0].spentTime, 0.0333);
    console.log('  ok - OpenProject remaining time imports, spent time exports and comes back');
  }
  {
    const { formatters } = await import('../models/lib/externalExportFormatters.js');
    const { pruneImportDocument } = await import('../models/lib/importParts.js');
    const { openProjectExportScalarFields } = await import('../models/lib/openProjectApiExport.js');
    const ancestors = [{ href: '/api/v3/work_packages/9', title: 'Root', displayId: 'ROOT-9' },
      { href: '/api/v3/work_packages/11' }];
    const children = [{ href: '/api/v3/work_packages/12', displayId: 'CHILD-12' }];
    const allocatedPrincipals = [
      { href: '/api/v3/users/9', title: 'Visible allocation' },
      { href: '/api/v3/placeholder_users/14' },
      { href: 'urn:openproject-org:api:v3:undisclosed' },
    ];
    const schema = { href: '/api/v3/work_packages/schemas/11-2' };
    const action = { href: '/api/v3/work_packages/16/custom_actions/4/execute', title: 'Send for review' };
    const actionResource = { href: '/api/v3/custom_actions/4', title: 'Send for review' };
    const customActions = [actionResource, { ...action, method: 'post' }];
    const self = { href: '/api/v3/work_packages/16' };
    const fileLinks = { href: '/api/v3/work_packages/16/file_links' };
    const markdown = { href: '/tracker/work_packages/SE-16.md', type: 'text/markdown' };
    const parent = { href: '/api/v3/work_packages/22', displayId: 'ROOT-22' };
    const revisions = { href: '/api/v3/work_packages/16/revisions' };
    const relations = { href: '/api/v3/work_packages/16/relations' };
    const activities = { href: '/api/v3/work_packages/16/activities' };
    const watchers = { href: '/api/v3/work_packages/16/watchers' };
    const attachments = { href: '/api/v3/work_packages/16/attachments' };
    const availableWatchers = { href: '/api/v3/work_packages/16/available_watchers' };
    const costsByType = { href: '/api/v3/work_packages/16/summarized_costs_by_type' };
    const timeEntries = { href: '/work_packages/16/time_entries' };
    const project = { href: '/api/v3/workspaces/11', title: 'Linked workspace' };
    const fileLinkRecord = { _type: 'FileLink', id: 21, originData: { id: '5503', name: 'Release notes.pdf', size: 12 },
      _links: {
        storage: { href: '/api/v3/storages/42' }, container: { href: '/api/v3/work_package/16' },
        self: { href: '/api/v3/work_package/16/file_links/21' },
        staticOriginOpen: { href: '/api/v3/file_links/21/open' },
        staticOriginOpenLocation: { href: '/api/v3/file_links/21/open?location=true' },
        staticOriginDownload: { href: '/api/v3/file_links/21/download' },
      } };
    const repositoryIssue = { _type: 'RepositoryIssue', id: 6, displayId: '23', title: 'Linked issue',
      state: 'opened', projectName: 'team/repo', webUrl: 'https://tracker.example/issues/23',
      description: { format: 'markdown', raw: 'Read this' }, labels: [{ title: 'bug', color: '#990033' }],
      author: { name: 'Example Author', username: 'example' } };
    const source = { id: 16, subject: 'Linked package',
      _embedded: { fileLinks: [{ ...fileLinkRecord, _links: { ...fileLinkRecord._links,
        originOpen: { href: 'https://other.invalid/private?token=secret' } } }],
      repositoryIssues: [{ ...repositoryIssue, description: { ...repositoryIssue.description, html: '<p>Read this</p>' } }] },
      _links: { ancestors, children, allocatedPrincipals, schema, self, markdown, fileLinks, customActions, parent, revisions, relations, activities, watchers, timeEntries, attachments, availableWatchers, costsByType, project } };
    const { custom_fields: customFields } = parseOpenProject([source]).tasks[0];
    assert.deepEqual(customFields, {
      'OpenProject source ancestors': JSON.stringify(ancestors), 'OpenProject source children': JSON.stringify(children),
      'OpenProject allocated people': JSON.stringify(allocatedPrincipals),
      'OpenProject source schema': schema.href,
      'OpenProject source work package': self.href,
      'OpenProject workspace name': project.title,
      'OpenProject source workspace path': project.href,
      'OpenProject source parent identifier': parent.displayId,
      'OpenProject source parent path': parent.href,
      'OpenProject source Markdown path': markdown.href,
      'OpenProject source file links path': fileLinks.href,
      'OpenProject source file link records': JSON.stringify([fileLinkRecord]),
      'OpenProject source repository issues': JSON.stringify([repositoryIssue]),
      'OpenProject source revisions path': revisions.href,
      'OpenProject source relations path': relations.href,
      'OpenProject source activities path': activities.href,
      'OpenProject source watchers path': watchers.href,
      'OpenProject source time entries path': timeEntries.href,
      'OpenProject source attachments path': attachments.href,
      'OpenProject source available watchers path': availableWatchers.href,
      'OpenProject source summarized costs path': costsByType.href,
      'OpenProject custom action references': JSON.stringify([actionResource, action]),
    });
    const output = formatters.openproject({ items: [{ cardId: 'card', title: source.subject, customFields }] });
    const [row] = output._embedded.elements;
    assert.deepEqual(row._links.ancestors, ancestors);
    assert.deepEqual(row._links.children, children);
    assert.deepEqual(parseOpenProject(output).tasks[0].custom_fields, customFields);
    assert.deepEqual(row._links.allocatedPrincipals, allocatedPrincipals);
    assert.deepEqual(row._links.customActions, [actionResource, action]);
    assert.equal(row.wekanSourceSchema, schema.href);
    assert.equal(row.wekanSourceRevisions, revisions.href);
    assert.equal(row.wekanSourceRelations, relations.href);
    assert.equal(row.wekanSourceActivities, activities.href);
    assert.equal(row.wekanSourceWatchers, watchers.href);
    assert.equal(row.wekanSourceTimeEntries, timeEntries.href);
    assert.equal(row.wekanSourceAttachments, attachments.href);
    assert.equal(row.wekanSourceAvailableWatchers, availableWatchers.href);
    assert.equal(row.wekanSourceCostsByType, costsByType.href);
    for (const input of [[source], output]) {
      const pruned = pruneImportDocument(structuredClone(input), ['description'], 'openproject');
      const fields = parseOpenProject(pruned).tasks[0].custom_fields;
      assert.equal(fields?.['OpenProject source attachments path'], undefined);
      assert.equal(fields?.['OpenProject source activities path'], undefined);
      assert.equal(fields?.['OpenProject source available watchers path'], undefined);
      assert.equal(fields?.['OpenProject source summarized costs path'], undefined);
    }
    const metadata = pruneImportDocument(structuredClone([source]), ['custom-fields'], 'openproject');
    assert.equal(parseOpenProject(metadata, ['custom-fields']).tasks[0]
      .custom_fields['OpenProject source watchers path'], watchers.href);
    assert.equal(parseOpenProject(metadata, ['custom-fields']).tasks[0]
      .custom_fields['OpenProject source activities path'], activities.href);
    const withoutSelf = structuredClone(source);
    delete withoutSelf._links.self;
    const withoutSelfFields = parseOpenProject([withoutSelf]).tasks[0].custom_fields;
    const withoutSelfJson = formatters.openproject({ items: [{ cardId: 'card', title: 'Linked package',
      customFields: withoutSelfFields }] });
    assert.equal(parseOpenProject(withoutSelfJson).tasks[0].custom_fields['OpenProject source watchers path'], watchers.href);
    const wrongPackage = { id: 17, subject: 'Wrong package',
      _links: { relations, activities, watchers, timeEntries, attachments, availableWatchers, costsByType, fileLinks, revisions } };
    const wrongFields = parseOpenProject([wrongPackage]).tasks[0].custom_fields;
    for (const name of ['relations', 'activities', 'watchers', 'time entries', 'attachments', 'available watchers', 'summarized costs', 'file links', 'revisions']) {
      assert.equal(wrongFields['OpenProject source ' + name + ' path'], undefined);
    }
    assert.equal(parseOpenProject([{ id: 16, subject: 'Unsafe revisions reference',
      _links: { revisions: { href: 'https://other.example/api/v3/work_packages/16/revisions' } },
    }]).tasks[0].custom_fields?.['OpenProject source revisions path'], undefined);
    assert.equal(row.wekanSourceWorkPackage, self.href);
    assert.equal(row.wekanSourceWorkspace, project.href);
    assert.deepEqual(row._links.project, { title: project.title });
    for (const resource of ['programs', 'portfolios']) {
      const href = '/api/v3/' + resource + '/17';
      const [task] = parseOpenProject([{ id: 16, subject: 'Scope', _links: { project: { href, title: 'Roadmap' } } }]).tasks;
      assert.equal(task.custom_fields['OpenProject source workspace path'], href);
      const exported = formatters.openproject({ items: [
        { cardId: 'scope', title: task.title, customFields: task.custom_fields },
      ] });
      assert.equal(exported._embedded.elements[0].wekanSourceWorkspace, href);
      assert.deepEqual(exported._embedded.elements[0]._links.project, { title: 'Roadmap' });
      assert.equal(parseOpenProject(exported).tasks[0].custom_fields['OpenProject source workspace path'], href);
    }

    assert.equal(row.parentDisplayId, parent.displayId);
    assert.equal(row.wekanSourceParent, parent.href);
    const withLocalParent = formatters.openproject({ items: [
      { cardId: 'parent', title: 'Local parent' },
      { cardId: 'child', title: 'Child with source', parentCardId: 'parent', customFields },
      { cardId: 'new-child', title: 'Child without source', parentCardId: 'parent' },
    ] });
    const [, linkedChild, newChild] = parseOpenProject(withLocalParent).tasks;
    assert.equal(linkedChild.parent_ref, '1');
    assert.equal(linkedChild.custom_fields['OpenProject source parent path'], parent.href);
    assert.equal(newChild.parent_ref, '1');
    assert.equal(newChild.custom_fields['OpenProject source parent path'], undefined);
    const cleared = formatters.openproject({ items: [{ cardId: 'card', title: 'Child',
      customFields: { 'OpenProject source parent identifier': null } }] });
    assert.equal(cleared._embedded.elements[0].parentDisplayId, null);
    assert.equal(cleared._embedded.elements[0]._links.parent, undefined);
    assert.equal(parseOpenProject([{ id: 16, subject: 'Child', _links: { parent } }])
      .tasks[0].custom_fields['OpenProject source parent identifier'], parent.displayId);
    const parentWithoutCustom = pruneImportDocument([{ id: 16, subject: 'Child', _links: { parent: { ...parent } } }],
      ['subtasks'], 'openproject');
    const [parentWithoutCustomTask] = parseOpenProject(parentWithoutCustom, ['subtasks']).tasks;
    assert.equal(parentWithoutCustomTask.parent_ref, '22');
    assert.equal(parentWithoutCustomTask.custom_fields['OpenProject source parent identifier'], undefined);
    assert.equal(parentWithoutCustomTask.custom_fields['OpenProject source parent path'], undefined);
    const parentMetadataOnly = pruneImportDocument([{ id: 16, subject: 'Child', _links: { parent: { ...parent } } }],
      ['custom-fields'], 'openproject');
    const [parentMetadataTask] = parseOpenProject(parentMetadataOnly, ['custom-fields']).tasks;
    assert.equal(parentMetadataTask.parent_ref, undefined);
    assert.equal(parentMetadataTask.custom_fields['OpenProject source parent path'], parent.href);
    assert.equal(row.wekanSourceMarkdown, markdown.href);
    assert.equal(row.wekanSourceFileLinks, fileLinks.href);
    assert.deepEqual(row._embedded.fileLinks, [fileLinkRecord]);
    assert.deepEqual(row._embedded.repositoryIssues, [repositoryIssue]);
    assert.equal(parseOpenProject(output).tasks[0].custom_fields['OpenProject source repository issues'], JSON.stringify([repositoryIssue]));
    const partial = { ...source, _embedded: { fileLinks: { total: 2, elements: [fileLinkRecord] } } };
    const reported = parseOpenProject([partial]);
    assert.match(reported.unsupported[0].reason, /file link collection is incomplete/);
    assert.equal(reported.tasks[0].custom_fields['OpenProject source file link records'], undefined);
    const excluded = pruneImportDocument(structuredClone([partial]), ['description'], 'openproject');
    assert.deepEqual(parseOpenProject(excluded, ['description']).unsupported, []);
    const badRecord = { ...fileLinkRecord, _links: { ...fileLinkRecord._links,
      staticOriginOpen: { href: '/api/v3/file_links/22/open' },
      staticOriginDownload: { href: '/api/v3/file_links/21/download?secret=1' },
    } };
    const filtered = parseOpenProject([{ ...source, _embedded: { fileLinks: [badRecord] } }])
      .tasks[0].custom_fields['OpenProject source file link records'];
    assert.equal(JSON.parse(filtered)[0]._links.staticOriginOpen, undefined);
    assert.equal(JSON.parse(filtered)[0]._links.staticOriginDownload, undefined);
    assert.equal(parseOpenProject(output).tasks[0].custom_fields['OpenProject source file link records'], JSON.stringify([fileLinkRecord]));
    assert.equal(parseOpenProject(output).tasks[0].custom_fields['OpenProject source file links path'], fileLinks.href);
    assert.equal(parseOpenProject([{ ...source, _links: { fileLinks: { href: fileLinks.href + '?key=secret' } } }])
      .tasks[0].custom_fields['OpenProject source file links path'], undefined);
    assert.equal(parseOpenProject(output).tasks[0].custom_fields['OpenProject source Markdown path'], markdown.href);
    for (const href of ['//other.example/work_packages/16.md', '/work_packages/16.md?key=secret',
      '/tracker/../work_packages/16.md', '/work_packages/16.md#details']) {
      assert.equal(parseOpenProject([{ ...source, _links: { markdown: { href } } }])
        .tasks[0].custom_fields['OpenProject source Markdown path'], undefined);
    }
    for (const document of [output, [source]]) {
      const pruned = pruneImportDocument(structuredClone(document), ['description'], 'openproject');
      assert.equal(parseOpenProject(pruned).tasks[0].custom_fields['OpenProject source Markdown path'], undefined);
      assert.equal(parseOpenProject(pruned).tasks[0].custom_fields['OpenProject source file links path'], undefined);
      assert.equal(parseOpenProject(pruned).tasks[0].custom_fields['OpenProject source file link records'], undefined);
      assert.equal(parseOpenProject(pruned).tasks[0].custom_fields['OpenProject source repository issues'], undefined);
    }
    assert.notEqual(row.id, source.id);
    assert.equal(parseOpenProject([{ ...source, _links: { self: { href: 'https://other.invalid' + self.href } } }])
      .tasks[0].custom_fields['OpenProject source work package'], undefined);
    const wrongPortable = structuredClone(output);
    const wrongPortableRow = wrongPortable._embedded.elements[0];
    wrongPortableRow.wekanSourceFileLinks = '/api/v3/work_packages/17/file_links';
    wrongPortableRow.wekanSourceRevisions = '/api/v3/work_packages/17/revisions';
    const wrongPortableFields = parseOpenProject(wrongPortable).tasks[0].custom_fields;
    assert.equal(wrongPortableFields['OpenProject source file links path'], undefined);
    assert.equal(wrongPortableFields['OpenProject source revisions path'], undefined);
    assert.equal(parseOpenProject(output).tasks[0].custom_fields['OpenProject source schema'], schema.href);
    const withCustomDate = formatters.openproject({ items: [{ cardId: 'card', title: source.subject,
      customFields: { ...customFields, Review: '2026-12-09' }, customFieldTypes: { Review: 'openProjectDate' } }] });
    assert.equal(parseOpenProject(withCustomDate).tasks[0].custom_field_types.Review, 'openProjectDate');
    assert.equal(parseOpenProject([{ ...source, _links: { schema: { href: '//other.example' + schema.href } } }])
      .tasks[0].custom_fields['OpenProject source schema'], undefined);
    const withoutPeople = pruneImportDocument(structuredClone(output), ['custom-fields'], 'openproject');
    assert.equal(parseOpenProject(withoutPeople).tasks[0].custom_fields['OpenProject allocated people'], undefined);
    const { isImportedPersonField, redactImportedPersonFields } = await import('../models/lib/importExportSecurity.js');
    const personFields = { allocatedPrincipals: 'OpenProject allocated people', author: 'OpenProject author name',
      reporter: 'OpenProject reporter name', assignee: 'OpenProject assignee reference', responsible: 'OpenProject responsible reference',
      authorReference: 'OpenProject source author path', reporterReference: 'OpenProject source reporter path',
      revisionRecords: 'OpenProject source revisions' };
    const definitionsWithPeople = Object.entries(personFields).map(([_id, name]) => ({ _id, name }));
    const revisionPath = { _id: 'revisions', name: 'OpenProject source revisions path', value: revisions.href };
    const anon = {
      customFields: [...definitionsWithPeople.map(({ _id }) => ({ _id, value: 'private' })), revisionPath],
      syncLastSource: {
        ...Object.fromEntries(Object.keys(personFields).flatMap(key => [[key, 'private'], [key + 'Mapping', 'mapping']])),
        revisions: revisions.href,
      },
    };
    redactImportedPersonFields(anon, new Set([...definitionsWithPeople, revisionPath].filter(isImportedPersonField).map(field => field._id)));
    assert.deepEqual(anon, { customFields: [revisionPath], syncLastSource: { revisions: revisions.href } });
    assert.deepEqual(parseOpenProject(output).tasks[0].custom_fields, customFields);
    const withoutCustom = pruneImportDocument(structuredClone(output), ['description'], 'openproject');
    assert.equal(parseOpenProject(withoutCustom).tasks[0].custom_fields['OpenProject source ancestors'], undefined);
    assert.equal(parseOpenProject(withoutCustom).tasks[0].custom_fields['OpenProject source schema'], undefined);
    assert.equal(parseOpenProject(withoutCustom).tasks[0].custom_fields['OpenProject source work package'], undefined);
    assert.equal(parseOpenProject(withoutCustom).tasks[0].custom_fields['OpenProject custom action references'], undefined);
    const definitions = Object.keys(customFields).map(name => ({ _id: name, name, type: 'text' }));
    const card = { customFields: definitions.map(({ _id }) => ({ _id, value: customFields[_id] })) };
    assert.deepEqual(openProjectExportScalarFields(card, definitions), []);
    const invalidLinks = [{ href: '/api/v3/users/9', title: 'Wrong resource' }];
    assert.deepEqual(parseOpenProject([{ ...source, _embedded: {}, _links: { ancestors: invalidLinks } }]).tasks[0].custom_fields, {});
  }
  {
    const { formatters } = await import('../models/lib/externalExportFormatters.js');
    const { pruneImportDocument } = await import('../models/lib/importParts.js');
    const relation = { id: 33, type: 'precedes', reverseType: 'follows', description: 'Wait for review', lag: 2,
      _links: { from: { href: '/api/v3/work_packages/16' }, to: { href: '/api/v3/work_packages/22' } } };
    const source = { id: 16, subject: 'Review', _embedded: { relations: [relation] } };
    const name = 'OpenProject source relation records';
    const [task] = parseOpenProject([source]).tasks;
    assert.equal(task.custom_fields[name], JSON.stringify([relation]));
    assert.equal(task.dependencies[0].ref, '22');
    const nested = { ...source, _embedded: { relations: { total: 1, _embedded: { elements: [relation] } } } };
    const [nestedTask] = parseOpenProject([nested]).tasks;
    assert.deepEqual(nestedTask.dependencies, task.dependencies);
    assert.equal(nestedTask.custom_fields[name], task.custom_fields[name]);
    const output = formatters.openproject({ board: { title: 'Board' }, lists: [], swimlanes: [],
      items: [{ cardId: 'review', title: 'Review', labels: [], customFields: task.custom_fields }] });
    assert.equal(parseOpenProject(output).tasks[0].custom_fields[name], JSON.stringify([relation]));
    const future = { ...relation, type: 'constructor', reverseType: 'future_reverse' };
    const [futureTask] = parseOpenProject([{ ...source, _embedded: { relations: [future] } }]).tasks;
    assert.deepEqual(futureTask.dependencies, [{ ref: '22', type: 'related-to' }]);
    assert.deepEqual(JSON.parse(futureTask.custom_fields[name]), [future]);
    const futureExport = formatters.openproject({ items: [{ cardId: 'review', title: 'Review',
      customFields: futureTask.custom_fields }] });
    assert.deepEqual(JSON.parse(parseOpenProject(futureExport).tasks[0].custom_fields[name]), [future]);
    assert.equal(parseOpenProject(pruneImportDocument(structuredClone(output), ['description'], 'openproject'))
      .tasks[0].custom_fields[name], undefined);
  }
  {
    const { pruneImportDocument } = await import('../models/lib/importParts.js');
    const parseSelection = (record, field) => parseOpenProject(pruneImportDocument(
      [{ id: 17, subject: 'Position', ...record }], [field], 'openproject')).tasks[0];
    for (const source of [{ position: 137 }, { position: 1, wekanSourceBacklogPosition: 137 }]) {
      assert.equal(parseSelection(source, 'custom-fields').custom_fields['OpenProject backlog position'], 137);
      assert.equal(parseSelection(source, 'dates').custom_fields['OpenProject backlog position'], undefined);
      assert.equal(parseSelection(source, 'dates').externalId, '17');
    }
  }
  {
    const values = { customField8: [0, false, null, '1, 2', 0], customField9: [null], customField10: [true, false] };
    const name = 'OpenProject source custom field objects';
    const parsed = parseOpenProject([{ id: 21, subject: 'Typed arrays', ...values }]);
    assert.deepEqual(parsed.unsupported, []);
    const [task] = parsed.tasks;
    const { fields } = planImportedCustomFields([task]);
    const imported = importedCustomFieldValues(task, fields);
    assert.deepEqual(imported.map(field => field.name), [name]);
    assert.deepEqual(JSON.parse(imported[0].value), values);
    const doc = formatters.openproject({ items: [{ cardId: 'item', title: 'Typed arrays',
      customFields: { [name]: imported[0].value } }] });
    const [restored] = parseOpenProject(JSON.parse(JSON.stringify(doc))).tasks;
    assert.deepEqual(JSON.parse(restored.custom_fields[name]), values);
    const oversized = parseOpenProject([{ id: 21, subject: 'Oversized array', customField8: [0, 'x'.repeat(10000)] }]);
    assert.ok(oversized.unsupported.some(entry => entry.path.endsWith('/customField8')));
    assert.equal(oversized.tasks[0].custom_fields?.[name], undefined);
  }
  {
    const { formatters } = await import('../models/lib/externalExportFormatters.js');
    const source = { id: 1, subject: 'Rollup', duration: 'P2D', estimatedTime: 'PT1H1S', remainingTime: 'PT0S', percentageDone: 25,
      derivedEstimatedTime: 'PT2H1S', derivedRemainingTime: 'PT0S', derivedPercentageDone: 100, allocatedTime: 'PT15M', lockVersion: 0,
      derivedStartDate: '2028-02-29', derivedDueDate: '2028-03-02', scheduleManually: false, ignoreNonWorkingDays: true, readonly: false };
    const { custom_fields: customFields, custom_field_types: customFieldTypes } = parseOpenProject([source]).tasks[0];
    assert.equal(customFields['Estimated time (hours)'], 3601 / 3600);
    assert.equal(customFields['Total remaining time (hours)'], 0);
    assert.equal(customFields['Allocated time (hours)'], 0.25);
    const document = formatters.openproject({ items: [{ cardId: 'card', title: source.subject, customFields, customFieldTypes }] });
    const [row] = document._embedded.elements;
    assert.equal(customFields['OpenProject scheduled duration'], 'P2D');
    assert.equal(row.duration, 'P2D');
    assert.equal(row.estimatedTime, 'PT3601S');
    assert.equal(row.remainingTime, 'PT0S');
    assert.equal(row.percentageDone, 25);
    assert.equal(row.derivedEstimatedTime, 'PT7201S');
    assert.equal(row.allocatedTime, 'PT900S');
    assert.equal(row.lockVersion, 0);
    assert.equal(customFields['OpenProject source revision'], 0);
    const { pruneImportDocument } = await import('../models/lib/importParts.js');
    const withoutCustom = pruneImportDocument(structuredClone(document), ['description'], 'openproject');
    assert.equal(parseOpenProject(withoutCustom).tasks[0].custom_fields['OpenProject source revision'], undefined);
    const { openProjectExportScalarFields } = await import('../models/lib/openProjectApiExport.js');
    assert.deepEqual(openProjectExportScalarFields(
      { customFields: [{ _id: 'revision', value: 0 }] },
      [{ _id: 'revision', type: 'number', name: 'OpenProject source revision' }],
    ), []);
    assert.equal(row.derivedRemainingTime, 'PT0S');
    assert.equal(row.derivedPercentageDone, 100);
    assert.equal(row.scheduleManually, false);
    assert.equal(row.ignoreNonWorkingDays, true);
    assert.equal(row.readonly, false);
    const flagName = 'OpenProject manual scheduling';
    const customFlag = formatters.openproject({ items: [false, null].map((value, index) => ({
      cardId: `custom-flag-${index}`, title: 'Custom flag', customFields: { [flagName]: value },
      customFieldTypes: { [flagName]: 'Boolean' },
    })) });
    assert.deepEqual(customFlag._embedded.elements.map(item => item.scheduleManually), [undefined, undefined]);
    const importedFlags = parseOpenProject(customFlag).tasks;
    assert.deepEqual(importedFlags.map(task => Object.values(task.custom_fields)), [[false], [null]]);
    assert.deepEqual(importedFlags.map(task => Object.values(task.custom_field_types)), [['Boolean'], ['Boolean']]);
    const { openProjectJsonFieldNames } = await import('../models/lib/exportFields.js');
    const sameNameDefinitions = [
      { _id: 'custom', name: flagName, type: 'checkbox', settings: { openProjectScalarType: 'Boolean' } },
      { _id: 'native', name: flagName, type: 'checkbox' },
      { _id: 'a-different-type', name: flagName, type: 'text' },
      { _id: 'existing', name: `${flagName} (2)` },
    ];
    const exportNames = openProjectJsonFieldNames(sameNameDefinitions);
    assert.deepEqual(openProjectJsonFieldNames(sameNameDefinitions.slice().reverse()), exportNames);
    assert.equal(exportNames.get('native'), flagName);
    assert.equal(exportNames.get('a-different-type'), `${flagName} (3)`);
    assert.equal(exportNames.get('custom'), `${flagName} (4)`);
    const twoFlags = formatters.openproject({ items: [{ cardId: 'flags', title: 'Two flags',
      customFields: { [exportNames.get('native')]: true, [exportNames.get('custom')]: false },
      customFieldTypes: { [exportNames.get('custom')]: 'Boolean' },
    }] });
    assert.equal(twoFlags._embedded.elements[0].scheduleManually, true);
    assert.deepEqual(parseOpenProject(twoFlags).tasks[0].custom_fields,
      { [flagName]: true, [exportNames.get('custom')]: false });
    assert.equal(row.derivedStartDate, '2028-02-29');
    assert.equal(row.derivedDueDate, '2028-03-02');
    const derivedName = 'Derived start date';
    const customDates = [null, '2028-02-29T15:00:00.000Z', '2028-02-29T00:00:00.000Z'];
    const exportedDates = formatters.openproject({ items: customDates.map((value, index) => ({
      cardId: `custom-date-${index}`, title: 'Custom date', customFields: { [derivedName]: value },
      customFieldTypes: { [derivedName]: 'DateTime' },
    })) });
    assert.ok(exportedDates._embedded.elements.every(item => !Object.hasOwn(item, 'derivedStartDate')));
    assert.deepEqual(parseOpenProject(exportedDates).tasks.map(task => Object.values(task.custom_fields)),
      customDates.map(value => [value]));
    assert.deepEqual(customFieldTypes, { 'Derived start date': 'openProjectDerivedDate', 'Derived due date': 'openProjectDerivedDate' });
    assert.deepEqual(parseOpenProject(document).tasks[0].custom_fields, customFields);
    assert.deepEqual(parseOpenProject([{ ...source, duration: 'P2DT', estimatedTime: null, remainingTime: null, percentageDone: 101, derivedEstimatedTime: 'invalid', allocatedTime: 'invalid', lockVersion: 1.5,
      derivedRemainingTime: null, derivedPercentageDone: 101, derivedStartDate: '2028-02-30', derivedDueDate: null, scheduleManually: 'false', ignoreNonWorkingDays: null, readonly: null }]).tasks[0].custom_fields,
    { 'Estimated time (hours)': null, 'Remaining time (hours)': null, 'Total remaining time (hours)': null, 'Derived due date': null });
    const [clearedDates] = parseOpenProject([{ id: 2, subject: 'Cleared dates', derivedStartDate: null, derivedDueDate: null }]).tasks;
    const clearedDateFields = planImportedCustomFields([clearedDates]).fields;
    assert.deepEqual(clearedDateFields.map(field => field.settings), [{ openProjectDerivedDate: true }, { openProjectDerivedDate: true }]);
    const clearedDateValues = importedCustomFieldValues(clearedDates, clearedDateFields);
    const clearedDateExport = formatters.openproject({ items: [{ cardId: 'cleared-dates', title: 'Cleared dates',
      customFields: Object.fromEntries(clearedDateValues.map(({ name, value }) => [name, value])),
      customFieldTypes: clearedDates.custom_field_types }] });
    assert.equal(clearedDateExport._embedded.elements[0].derivedStartDate, null);
    assert.equal(clearedDateExport._embedded.elements[0].derivedDueDate, null);
    assert.deepEqual(parseOpenProject(clearedDateExport).tasks[0].custom_fields, clearedDates.custom_fields);
    const [clearedDuration] = parseOpenProject([{ id: 2, subject: 'Cleared duration', duration: null }]).tasks;
    const durationName = 'OpenProject scheduled duration';
    const durationFields = planImportedCustomFields([clearedDuration]).fields;
    assert.deepEqual(durationFields, [{ name: durationName, type: 'text' }]);
    assert.deepEqual(importedCustomFieldValues(clearedDuration, durationFields), [{ name: durationName, value: null }]);
    const exportedDuration = formatters.openproject({ items: [{ cardId: 'duration', title: 'Cleared duration',
      customFields: clearedDuration.custom_fields, customFieldTypes: clearedDuration.custom_field_types }] });
    assert.equal(exportedDuration._embedded.elements[0].duration, null);
    assert.deepEqual(parseOpenProject(exportedDuration).tasks[0].custom_fields, { [durationName]: null });
    console.log('  ok - OpenProject descendant totals round-trip separately from own work');
    const [cleared] = parseOpenProject([{ id: 2, subject: 'Cleared', estimatedTime: null,
      remainingTime: null, percentageDone: null }]).tasks;
    const { fields } = planImportedCustomFields([cleared]);
    const values = importedCustomFieldValues(cleared, fields);
    assert.deepEqual(fields.map(field => field.type), ['number', 'number', 'number']);
    assert.equal(values.length, 3);
    const clearedDocument = formatters.openproject({ items: [{ cardId: 'cleared', title: 'Cleared',
      customFields: Object.fromEntries(values.map(({ name, value }) => [name, value])) }] });
    const [clearedRow] = clearedDocument._embedded.elements;
    assert.equal(clearedRow.estimatedTime, null);
    assert.equal(clearedRow.remainingTime, null);
    assert.equal(clearedRow.percentageDone, null);
    assert.deepEqual(parseOpenProject(clearedDocument).tasks[0].custom_fields, cleared.custom_fields);
    const readOnlyClears = { derivedEstimatedTime: null, derivedRemainingTime: null, derivedPercentageDone: null,
      allocatedTime: null, lockVersion: null };
    const [clearedRollups] = parseOpenProject([{ id: 2, subject: 'Cleared rollups', ...readOnlyClears }]).tasks;
    const rollupFields = planImportedCustomFields([clearedRollups]).fields;
    assert.equal(rollupFields.length, Object.keys(readOnlyClears).length);
    assert.ok(rollupFields.every(field => field.type === 'number'));
    const rollupValues = importedCustomFieldValues(clearedRollups, rollupFields);
    assert.equal(rollupValues.length, rollupFields.length);
    assert.ok(rollupValues.every(({ value }) => value === null));
    const exportedRollups = formatters.openproject({ items: [{ cardId: 'cleared-rollups', title: 'Cleared rollups',
      customFields: Object.fromEntries(rollupValues.map(({ name, value }) => [name, value])) }] });
    const [rollupRow] = exportedRollups._embedded.elements;
    for (const [key, value] of Object.entries(readOnlyClears)) assert.equal(rollupRow[key], value);
    assert.deepEqual(parseOpenProject(exportedRollups).tasks[0].custom_fields, clearedRollups.custom_fields);

    const sharedSchema = {
      customField1: { name: 'Review', type: 'String' },
      customField2: { name: 'Review', type: 'Boolean' },
    };
    const reviewFields = { customField1: 'Ready', customField2: false };
    for (const [key, value] of Object.entries(reviewFields)) {
      const readPage = fields => parseOpenProject({ _embedded: {
        schemas: [sharedSchema], elements: [{ id: 2, subject: 'Review', ...fields }],
      } }).tasks[0];
      const fieldName = `Review (${key})`;
      const sparse = readPage({ [key]: value });
      const full = readPage(reviewFields);
      assert.deepEqual(sparse.custom_fields, { [fieldName]: value });
      assert.deepEqual(Object.keys(sparse.openProjectScalarSelections), [fieldName]);
      assert.deepEqual(sparse.openProjectScalarSelections[fieldName], full.openProjectScalarSelections[fieldName]);
    }

    const longPrefix = 'R'.repeat(97);
    const workPackages = ['A', 'B'].map((suffix, index) => {
      const property = { name: longPrefix + suffix, type: 'String' };
      return { id: index + 10, subject: 'Long names', customField1: `First ${suffix}`, customField2: `Second ${suffix}`,
        _embedded: { schema: { customField1: property, customField2: property } } };
    });
    const fieldsByPackage = packages => Object.fromEntries(parseOpenProject(packages).tasks.map(task =>
      [task.externalId, task.custom_fields]));
    const longFields = fieldsByPackage(workPackages);
    assert.equal(new Set(Object.values(longFields).flatMap(Object.keys)).size, 4);
    assert.deepEqual(fieldsByPackage(workPackages.slice().reverse()), longFields);

    const objectFields = parseOpenProject([{
      id: 21, subject: 'Object custom fields', customField1: { amount: 12, unit: 'USD' },
      customField2: { raw: 'Notes' }, customField3: [{ quantity: 3 }, { quantity: 1 }],
      customField4: ['Red', 'Blue'],
      customField5: { raw: '42.00', currency: 'EUR' },
      customField6: { raw: 'Formatted notes', format: 'markdown', html: '<p>Formatted notes</p>' },
      customField7: null, customField7Errors: [{ code: 'ERROR_MATHEMATICAL', message: 'Cannot calculate' }],
    }]);
    assert.deepEqual(objectFields.unsupported, []);
    const objectRecord = '{"customField1":{"amount":12,"unit":"USD"},"customField3":[{"quantity":3},{"quantity":1}],"customField5":{"currency":"EUR","raw":"42.00"},"customField7Errors":[{"code":"ERROR_MATHEMATICAL","message":"Cannot calculate"}]}';
    assert.equal(objectFields.tasks[0].custom_fields['OpenProject source custom field objects'], objectRecord);
    assert.equal(objectFields.tasks[0].custom_fields.customField3, undefined);
    assert.deepEqual(objectFields.tasks[0].custom_fields.customField4, ['Red', 'Blue']);
    assert.equal(objectFields.tasks[0].custom_fields.customField5, undefined);
    assert.equal(objectFields.tasks[0].custom_fields.customField6, 'Formatted notes');
    const exportedObjects = formatters.openproject({
      items: [{ cardId: 'objects', title: 'Objects', customFields: objectFields.tasks[0].custom_fields }],
    });
    assert.equal(parseOpenProject(exportedObjects).tasks[0].custom_fields['OpenProject source custom field objects'],
      objectRecord);
    assert.equal(parseOpenProject(pruneImportDocument(structuredClone(exportedObjects), ['title'], 'openproject'))
      .tasks[0].custom_fields['OpenProject source custom field objects'], undefined);
    const withoutDiagnostic = pruneImportDocument({ _embedded: { elements: [{
      id: 21, subject: 'Excluded diagnostic', customField7Errors: [{ code: 'ERROR_MATHEMATICAL', message: 'Cannot calculate' }],
    }] } }, ['title'], 'openproject');
    assert.equal(withoutDiagnostic._embedded.elements[0].customField7Errors, undefined);
    const partial = parseOpenProject([{
      id: 22, subject: 'Unknown object field', customField1: { amount: 12 }, customField0: { amount: 1 },
    }]);
    assert.deepEqual(partial.unsupported, [{
      path: '/_embedded/elements/0/customField0', reason: 'Unsupported OpenProject custom field object.',
    }]);
    assert.equal(partial.tasks[0].custom_fields['OpenProject source custom field objects'], '{"customField1":{"amount":12}}');
    const oversized = parseOpenProject([{
      id: 22, subject: 'Oversized object', customField1: { text: 'a'.repeat(10001) },
    }]);
    assert.deepEqual(oversized.unsupported, [{
      path: '/_embedded/elements/0/customField1', reason: 'Unsupported OpenProject custom field object.',
    }]);

    const scalarDocument = { _embedded: {
      schemas: [{
        customField1: { name: 'Count', type: 'Integer' }, customField2: { name: 'Rate', type: 'Float' },
        customField3: { name: 'Approved', type: 'Boolean' }, customField4: { name: 'Summary', type: 'String' },
        customField5: { name: 'Blank', type: 'String' }, customField6: { name: 'Declined', type: 'Boolean' },
        customField7: { name: 'Review day', type: 'Date' }, customField8: { name: 'Timestamp', type: 'DateTime' },
        customField9: { name: 'Link', type: 'Link' }, customField10: { name: 'Notes', type: 'Formattable' },
      }],
      elements: [{ id: 3, subject: 'Cleared custom values', customField1: null, customField2: null,
        customField3: null, customField4: null, customField5: '', customField6: false,
        customField7: null, customField8: null, customField9: null, customField10: null }],
    } };
    const [scalar] = parseOpenProject(scalarDocument).tasks;
    const { fields: scalarFields } = planImportedCustomFields([scalar]);
    assert.deepEqual(scalarFields, [
      { name: 'Count', type: 'number', settings: { openProjectScalarType: 'Integer' } },
      { name: 'Rate', type: 'number', settings: { openProjectScalarType: 'Float' } },
      { name: 'Approved', type: 'checkbox', settings: { openProjectScalarType: 'Boolean' } },
      { name: 'Summary', type: 'text', settings: { openProjectScalarType: 'String' } },
      { name: 'Blank', type: 'text', settings: { openProjectScalarType: 'String' } },
      { name: 'Declined', type: 'checkbox', settings: { openProjectScalarType: 'Boolean' } },
      { name: 'Review day', type: 'date', settings: { openProjectDateOnly: true } },
      { name: 'Timestamp', type: 'date', settings: { openProjectScalarType: 'DateTime' } },
      { name: 'Link', type: 'text', settings: { openProjectLink: true } },
      { name: 'Notes', type: 'text', settings: { openProjectFormattable: true } },
    ]);
    const scalarValues = importedCustomFieldValues(scalar, scalarFields);
    assert.deepEqual(Object.fromEntries(scalarValues.map(({ name, value }) => [name, value])),
      { Count: null, Rate: null, Approved: null, Summary: null, Blank: '', Declined: false,
        'Review day': null, Timestamp: null, Link: null, Notes: null });
    const scalarExport = formatters.openproject({ items: [{ cardId: 'scalar', title: 'Cleared custom values',
      customFields: Object.fromEntries(scalarValues.map(({ name, value }) => [name, value])),
      customFieldTypes: scalar.custom_field_types }] });
    const [restored] = parseOpenProject(scalarExport).tasks;
    assert.deepEqual(restored.custom_fields, scalar.custom_fields);
    assert.deepEqual(restored.custom_field_types, scalar.custom_field_types);

    const [clearedPoints] = parseOpenProject([{ id: 2, subject: 'Cleared points', storyPoints: null }]).tasks;
    const pointFields = planImportedCustomFields([clearedPoints]).fields;
    assert.deepEqual(pointFields, [{ name: 'Story points', type: 'number' }]);
    assert.deepEqual(importedCustomFieldValues(clearedPoints, pointFields), [{ name: 'Story points', value: null }]);
    const exportedPoints = formatters.openproject({ items: [{ cardId: 'points', title: 'Cleared points',
      customFields: clearedPoints.custom_fields, customFieldTypes: clearedPoints.custom_field_types }] });
    assert.equal(exportedPoints._embedded.elements[0].storyPoints, null);
    assert.deepEqual(parseOpenProject(exportedPoints).tasks[0].custom_fields, clearedPoints.custom_fields);

    const longText = 'x'.repeat(9999) + '🚀' + 'y'.repeat(55535);
    const longDocument = { _embedded: { ...scalarDocument._embedded, elements: [
      { id: 8, subject: 'Long values', customField4: longText, customField10: { raw: longText } },
    ] } };
    const [longTask] = parseOpenProject(longDocument).tasks;
    const planned = planImportedCustomFields([longTask]);
    const stored = Object.fromEntries(importedCustomFieldValues(longTask, planned.fields).map(({ name, value }) => [name, value]));
    assert.deepEqual(stored, { Summary: longText, Notes: longText });
    const longExport = formatters.openproject({ items: [{ cardId: 'long', title: 'Long values',
      customFields: stored, customFieldTypes: longTask.custom_field_types }] });
    assert.deepEqual(parseOpenProject(longExport).tasks[0].custom_fields, stored);
    const synced = parseOpenProject(longDocument, undefined, { forSync: true }).tasks[0];
    assert.equal(synced.openProjectScalarSelections.Notes.value, longText);
    longDocument._embedded.elements[0].customField10.raw += '!';
    for (const forSync of [false, true]) {
      const oversized = parseOpenProject(longDocument, undefined, { forSync });
      assert.deepEqual(oversized.tasks[0].custom_fields, { Summary: longText });
      assert.equal(oversized.tasks[0].openProjectScalarSelections.Notes, undefined);
      assert.deepEqual(oversized.unsupported.map(loss => loss.path), ['/_embedded/elements/0/customField10']);
    }

    const invalidScalars = parseOpenProject({ _embedded: { ...scalarDocument._embedded,
      elements: [{ id: 4, subject: 'Malformed scalar values', customField1: 1.5, customField3: 'false',
        customField5: '', customField7: '2028-02-30', customField10: '**Missing raw wrapper**' }],
    } });
    assert.deepEqual(invalidScalars.tasks[0].custom_fields, { Blank: '' });
    assert.deepEqual(Object.keys(invalidScalars.tasks[0].openProjectScalarSelections), ['Blank']);
    assert.deepEqual(invalidScalars.unsupported.map(({ path }) => path),
      [1, 3, 7, 10].map(key => `/_embedded/elements/0/customField${key}`));
  }
  {
    const { formatters } = await import('../models/lib/externalExportFormatters.js');
    const name = 'OpenProject backlog position';
    const original = parseOpenProject([{ id: 21, subject: 'Backlog item', position: 137 }]);
    const customFields = original.tasks[0].custom_fields;
    assert.equal(customFields[name], 137);
    const item = { cardId: 'item', title: 'Backlog item', customFields };
    const exportPlain = formatters.openproject({ items: [item] });
    assert.equal(exportPlain._embedded.elements[0].position, 137);
    assert.equal(parseOpenProject(exportPlain).tasks[0].custom_fields[name], 137);
    const exportRanked = formatters.openproject({ items: [{ ...item, scrum: { backlogRank: 10 } }] });
    const [ranked] = exportRanked._embedded.elements;
    assert.equal(ranked.position, 1);
    assert.equal(ranked.wekanSourceBacklogPosition, 137);
    assert.equal(parseOpenProject(exportRanked).tasks[0].custom_fields[name], 137);
    const [clear] = parseOpenProject([{ id: 21, subject: 'Cleared backlog position', position: null }]).tasks;
    const clearFields = planImportedCustomFields([clear]).fields;
    assert.deepEqual(clearFields, [{ name, type: 'number' }]);
    assert.deepEqual(importedCustomFieldValues(clear, clearFields), [{ name, value: null }]);
    const clearItem = { ...item, customFields: clear.custom_fields, customFieldTypes: clear.custom_field_types };
    assert.equal(formatters.openproject({ items: [clearItem] })._embedded.elements[0].position, null);
    const [rankedClear] = formatters.openproject({ items: [{ ...clearItem, scrum: { backlogRank: 10 } }] })._embedded.elements;
    assert.equal(rankedClear.position, 1);
    assert.equal(rankedClear.wekanSourceBacklogPosition, null);
    assert.equal(parseOpenProject([rankedClear]).tasks[0].custom_fields[name], null);
    const milestoneName = 'OpenProject milestone';
    const exportCustom = formatters.openproject({ items: [{ ...item, dueAt: '2028-03-02',
      customFields: { [name]: 137, [milestoneName]: true },
      customFieldTypes: { [name]: 'Integer', [milestoneName]: 'Boolean' },
    }] });
    const [customRow] = exportCustom._embedded.elements;
    assert.equal(customRow.position, undefined);
    assert.equal(customRow.wekanSourceBacklogPosition, undefined);
    assert.equal(customRow.date, undefined);
    assert.equal(customRow.dueDate, '2028-03-02');
    const [customTask] = parseOpenProject(exportCustom).tasks;
    assert.deepEqual(Object.values(customTask.custom_fields), [137, true]);
    assert.deepEqual(Object.values(customTask.custom_field_types), ['Integer', 'Boolean']);
    const invalid = parseOpenProject([{ id: 21, subject: 'Backlog item', position: 1.5 }]);
    assert.equal(invalid.tasks[0].custom_fields[name], undefined);
    console.log('  ok - OpenProject source backlog position survives JSON transfer and independent Scrum ordering');
  }


  {
    const { parseOpenProject } = await import('../models/lib/externalParsers.js');
    const schema = {
      customField1: { name: 'Owner', type: 'User' },
      customField2: { name: 'Reviewers', type: '[]User' },
    };
    const task = (owner, reviewers) => parseOpenProject([{
      id: 1, subject: 'Review',
      _embedded: { schema },
      _links: { customField1: owner, customField2: reviewers },
    }]).tasks[0];
    const selected = task({ href: '/api/v3/users/23', title: 'Owner' }, [
      { href: '/api/v3/groups/23', title: 'Review team' },
      { href: '/api/v3/placeholder_users/4', title: 'Triage' },
    ]);
    assert.deepEqual({ ...selected.openProjectHierarchySelections }, {
      Owner: ['/api/v3/users/23'],
      Reviewers: ['/api/v3/groups/23', '/api/v3/placeholder_users/4'],
    });
    assert.deepEqual({ ...selected.openProjectChoiceFieldTypes }, {
      Owner: { key: 'customField1', type: 'dropdown', resource: 'principals' },
      Reviewers: { key: 'customField2', type: 'dropdownMultiSelect', resource: 'principals' },
    });
    assert.deepEqual({ ...task({ href: null }, []).openProjectHierarchySelections }, { Owner: [], Reviewers: [] });
    assert.equal(task({ href: '/api/v3/versions/23' }, { href: '/api/v3/users/23' }).openProjectHierarchySelections, undefined);
    console.log('  ok - OpenProject sync parses single and multi-person fields and explicit clears');
  }

  {
    const { formatters } = await import('../models/lib/externalExportFormatters.js');
    const target = { href: '/api/v3/versions/15' };
    const sameTitle = [9, 8].map(id => ({ href: '/api/v3/versions/' + id, title: 'Release' }));
    const source = [{ id: 21, subject: 'Issue', _links: { version: target, observedInVersions: sameTitle } }];
    const [task] = parseOpenProject(source).tasks;
    const targetName = 'OpenProject source target versions';
    const observedName = 'OpenProject source observed versions';
    assert.deepEqual(JSON.parse(task.custom_fields[targetName]), [target]);
    assert.deepEqual(JSON.parse(task.custom_fields[observedName]), sameTitle.slice().reverse());
    const output = formatters.openproject({ items: [{ cardId: 'card', title: 'Issue', customFields: task.custom_fields }] });
    assert.deepEqual(parseOpenProject(output).tasks[0].custom_fields, task.custom_fields);
    assert.equal(parseOpenProject(source, ['labels']).tasks[0].custom_fields?.[observedName], undefined);
    for (const observedInVersions of [[sameTitle[0], sameTitle[0]], [{ href: '/api/v3/work_packages/9' }]]) {
      const malformed = [{ ...source[0], _links: { observedInVersions } }];
      assert.equal(parseOpenProject(malformed).tasks[0].custom_fields?.[observedName], undefined);
    }
    assert.equal(parseOpenProject([{ ...source[0], _links: { version: null } }]).tasks[0].custom_fields[targetName], '[]');
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
