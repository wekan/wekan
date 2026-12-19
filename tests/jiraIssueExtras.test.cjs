'use strict';

// Jira import: comments, sub-tasks, parents, custom fields, extra labels and
// pagination (models/lib/jiraIssueExtras.js, used by models/jiraCreator.js).
// Run: node tests/jiraIssueExtras.test.cjs
//
// JiraCreator mapped summary, ADF description, status, labels, assignee,
// reporter, dates, time tracking, estimates, issue type and links. Comments,
// sub-tasks, the parent hierarchy, priority, components, fix versions and
// ordinary custom fields were dropped, cards were all sorted -1, and a
// single page of a paginated search imported as if it were the whole result.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

async function main() {
  const { jiraIssueExtras, jiraPageWarnings } = await import('../models/lib/jiraIssueExtras.js');
  const { importedComment, importedChecklists, planImportedCustomFields, importedCustomFieldValues } =
    await import('../models/lib/importedTaskPlan.js');
  const fixture = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/import-formats/jira.json')));
  const expected = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/import-formats/expectations.json')));

  const [issue] = fixture.issues;
  const extra = jiraIssueExtras(issue, { names: fixture.names, importedKeys: new Set(['AUDIT-1']) });
  assert.deepEqual(extra.tags, ['priority:High', 'Audit component', 'component:Audit component', 'version:1.0']);
  assert.deepEqual(extra.custom_fields, { 'Audit points': 5, 'Audit team': 'Blue', 'Jira source status': 'Audit list' });
  assert.deepEqual(extra.checklists, [{ title: 'Sub-tasks', items: [{ title: '[AUDIT-9] Audit subtask', done: true }] }]);
  assert.equal(extra.parentKey, undefined);
  assert.deepEqual(extra.unsupported.map(u => u.path), []);
  // The attachment's documented content address, downloaded by JiraCreator.
  assert.deepEqual(extra.attachments, [{ name: 'audit.txt', url: 'https://example.invalid/audit.txt' }]);
  const noAddress = jiraIssueExtras({ key: 'X-1', fields: { attachment: [{ filename: 'a', content: 'javascript:x' }] } }, { importedKeys: new Set() });
  assert.deepEqual([noAddress.attachments, noAddress.unsupported.map(u => u.path)], [[], ['/issues/X-1/attachment/0']]);
  const comment = importedComment(extra.comments[0], {});
  assert.equal(comment.text, `jira-user: ${expected.comment}`, 'shown by display name, mapped by account id');
  assert.equal(comment.createdAt.toISOString(), '2026-09-30T12:34:56.000Z');
  assert.equal(importedComment(extra.comments[0], { 'jira-acc': 'uJ' }).userId, 'uJ');
  const fields = planImportedCustomFields([extra]).fields;
  assert.deepEqual(fields, [{ name: 'Audit points', type: 'number' }, { name: 'Audit team', type: 'text' }, { name: 'Jira source status', type: 'text' }]);
  assert.deepEqual(importedCustomFieldValues(extra, fields).map(v => v.value), [5, 'Blue', 'Audit list']);
  assert.equal(importedChecklists(extra.checklists)[0].items[0].isFinished, true);

  // Custom field value shapes; the mapped estimate field is not imported twice.
  const shapes = jiraIssueExtras({ key: 'X-1', fields: {
    customfield_1: [{ value: 'a' }, { value: 'b' }],
    customfield_2: { displayName: 'Ann', accountId: 'acc' },
    customfield_3: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'rich' }] }] },
    customfield_4: { value: 'Parent', child: { value: 'Child' } },
    customfield_5: [{ name: 'Sprint 7', id: 7 }],
    customfield_6: 3,
    customfield_7: { self: 'https://x' },
    customfield_8: [],
  } }, { skipFields: ['customfield_6'] });
  assert.deepEqual(shapes.custom_fields, {
    customfield_1: ['a', 'b'], customfield_2: 'Ann', customfield_3: 'rich', customfield_4: ['Parent', 'Child'], customfield_5: ['Sprint 7'],
  });

  assert.deepEqual(importedCustomFieldValues(shapes, planImportedCustomFields([shapes]).fields)
    .find(field => field.name === 'customfield_4'), { name: 'customfield_4', value: 'Parent, Child' });

  const document = { type: 'doc', version: 1, content: [{ type: 'paragraph',
    content: [{ type: 'text', text: 'Approved', marks: [{ type: 'strong' }] }],
  }] };
  const richIssue = { key: 'X-1', fields: { customfield_42: document } };
  const richExtra = jiraIssueExtras(richIssue, { names: { customfield_42: 'Review notes' } });
  assert.equal(richExtra.custom_fields['Review notes'], '**Approved**');
  const { fields: richFields } = planImportedCustomFields([richExtra]);
  assert.deepEqual(importedCustomFieldValues(richExtra, richFields), [{ name: 'Review notes', value: '**Approved**' }]);
  const multipleDocuments = jiraIssueExtras({ fields: { customfield_42: [document, 'Follow-up'] } });
  assert.deepEqual(multipleDocuments.custom_fields.customfield_42, ['**Approved**', 'Follow-up']);

  const textarea = { type: 'string', custom: 'com.atlassian.jira.plugin.system.customfieldtypes:textarea' };
  const names = { customfield_42: 'Review notes', customfield_43: 'Reference' };
  const schema = { customfield_42: textarea, customfield_43: {
    type: 'string', custom: 'com.atlassian.jira.plugin.system.customfieldtypes:textfield',
  } };
  const wikiFields = { fields: { customfield_42: '*Approved*\n\nNext line', customfield_43: '*Literal*' } };
  assert.deepEqual(jiraIssueExtras(wikiFields, { names, schema }).custom_fields, {
    'Review notes': '**Approved**\n\nNext line', Reference: '*Literal*',
  });
  assert.equal(jiraIssueExtras(wikiFields, { names }).custom_fields['Review notes'], '*Approved*\n\nNext line');
  assert.equal(jiraIssueExtras({ fields: { customfield_42: '**Local**' } }, { names, schema, markdown: true })
    .custom_fields['Review notes'], '**Local**');
  const { scopedExternalDocument } = await import('../models/lib/scopedExternalImport.js');
  const scoped = scopedExternalDocument({
    issues: [{ key: 'X-1', fields: { summary: 'Issue', ...wikiFields.fields } }], names, schema,
  });
  const review = scoped.customFields.find(field => field.name === 'Review notes');
  const stored = scoped.cards[0].customFields.find(field => field._id === review._id).value;
  assert.equal(stored, '**Approved**\n\nNext line');
  const { jiraDataCenterDescription } = require('../models/lib/jiraDescriptionWriteBack.js');
  const { jiraWikiToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  assert.equal(jiraDataCenterDescription(stored, null, jiraWikiToMarkdown),
    wikiFields.fields.customfield_42);

  const { JIRA_PORTABLE_CUSTOM_FIELD_SCHEMAS } = await import('../models/lib/jiraIssueExtras.js');
  const customFieldNames = { customfield_51: 'Review day', customfield_52: 'Channel', customfield_53: 'Targets', customfield_54: 'Bad date' };
  const typed = {
    issues: [{ key: 'X-2', fields: { summary: 'Typed fields', customfield_51: '2028-02-29',
      customfield_52: { value: 'Beta' }, customfield_53: [{ value: 'Desktop, beta' }, { value: 'Mobile' }],
      customfield_54: '2026-02-29' } }],
    names: customFieldNames,
    schema: {
      customfield_51: JIRA_PORTABLE_CUSTOM_FIELD_SCHEMAS.date, customfield_52: JIRA_PORTABLE_CUSTOM_FIELD_SCHEMAS.dropdown,
      customfield_53: JIRA_PORTABLE_CUSTOM_FIELD_SCHEMAS.dropdownMultiSelect, customfield_54: JIRA_PORTABLE_CUSTOM_FIELD_SCHEMAS.date,
    },
  };
  const typedBoard = scopedExternalDocument(typed);
  assert.deepEqual(typedBoard.customFields.map(({ name, type }) => [name, type]),
    [['Review day', 'date'], ['Channel', 'dropdown'], ['Targets', 'dropdownMultiSelect']]);
  assert.match(typedBoard.importUnsupported[0].reason, /Jira custom field schema/);
  const targetField = typedBoard.customFields.find(field => field.name === 'Targets');
  assert.deepEqual(targetField.settings.dropdownItems.map(item => item.name), ['Desktop, beta', 'Mobile']);
  const dateField = typedBoard.customFields.find(field => field.name === 'Review day');
  assert.equal(dateField.settings.jiraDateOnly, true);
  assert.equal(typedBoard.cards[0].customFields.find(field => field._id === dateField._id).value.toISOString(), '2028-02-29T00:00:00.000Z');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const typedFile = formatters.jira({ board: { title: 'Typed fields' }, items: [{ cardId: 'one', title: 'Typed',
    customFields: { 'Review day': '2028-02-29', Channel: 'Beta', Targets: ['Desktop, beta', 'Mobile'] },
    customFieldTypes: { 'Review day': 'date', Channel: 'dropdown', Targets: 'dropdownMultiSelect' },
  }] });
  assert.equal(typedFile.schema.customfield_90001.custom, JIRA_PORTABLE_CUSTOM_FIELD_SCHEMAS.date.custom);
  assert.deepEqual(scopedExternalDocument(typedFile).customFields.map(({ name, type }) => [name, type]),
    [['Review day', 'date'], ['Channel', 'dropdown'], ['Targets', 'dropdownMultiSelect']]);

  const { jiraDescriptionWithLinks } = await import('../models/lib/jiraIssueExtras.js');
  const webLink = { object: { title: 'Build [9]', url: 'https://ci.invalid/build/(9)?one=1&two=2',
    summary: 'CI receipt', icon: { url16x16: 'https://ci.invalid/icon' } }, relationship: 'builds' };
  const expectedLink = { object: { title: webLink.object.title, url: webLink.object.url, summary: webLink.object.summary },
    relationship: webLink.relationship };
  const linksIssue = { key: 'X-3', fields: { summary: 'Web links' }, remotelinks: [
    webLink, { object: { url: 'https://user:password@ci.invalid/private' } },
  ] };
  const linkExtras = jiraIssueExtras(linksIssue);
  assert.equal(linkExtras.remoteLinks.length, 1);
  assert.match(linkExtras.unsupported[0].reason, /Invalid Jira web link/);
  const linksText = jiraDescriptionWithLinks('Build notes', linkExtras.remoteLinks);
  assert.equal(linksText, 'Build notes\n\n**Links**\n\n- [Build  9](<https://ci.invalid/build/(9)?one=1&two=2>)');
  const linksFile = formatters.jira({ board: { title: 'Links' }, items: [{ cardId: 'one', title: 'Web links',
    description: linksText, jiraRemoteLinks: linkExtras.remoteLinks }] });
  assert.equal(linksFile.issues[0].fields.description, 'Build notes');
  assert.deepEqual(linksFile.issues[0].remotelinks, [expectedLink]);
  const linksBoard = scopedExternalDocument(linksFile);
  assert.equal(linksBoard.cards[0].description, linksText);
  assert.deepEqual(linksBoard.cards[0].jiraRemoteLinks, linkExtras.remoteLinks);

  const duplicateNames = { customfield_51: 'Risk', customfield_52: 'Risk ', customfield_53: 'customfield_51' };
  const sharedPrefix = 'R'.repeat(100);
  const longNames = { customfield_54: `${sharedPrefix} first`, customfield_55: `${sharedPrefix} second` };
  const longNameIssues = [
    jiraIssueExtras({ fields: { customfield_54: 'First' } }, { names: longNames }),
    jiraIssueExtras({ fields: { customfield_55: 'Second' } }, { names: longNames }),
  ];
  const { fields: longNameFields } = planImportedCustomFields(longNameIssues);
  assert.deepEqual(longNameIssues.map(issue => importedCustomFieldValues(issue, longNameFields)), [
    [{ name: 'customfield_54', value: 'First' }],
    [{ name: 'customfield_55', value: 'Second' }],
  ]);
  const duplicateIssue = jiraIssueExtras({ fields: { customfield_51: 3, customfield_52: 'High', customfield_53: false } },
    { names: duplicateNames });
  assert.deepEqual(duplicateIssue.custom_fields, { customfield_51: 3, customfield_52: 'High', customfield_53: false });
  assert.deepEqual(jiraIssueExtras({ fields: { customfield_52: 'Low' } }, { names: duplicateNames }).custom_fields,
    { customfield_52: 'Low' });

  const statusNames = { customfield_51: 'Jira source status' };
  const withoutStatus = jiraIssueExtras({ fields: { customfield_51: 'Reviewed' } }, { names: statusNames });
  const withStatus = jiraIssueExtras({ fields: { status: { name: 'Open' }, customfield_51: 'Reviewed' } }, { names: statusNames });
  assert.deepEqual(withoutStatus.custom_fields, { customfield_51: 'Reviewed' });
  assert.deepEqual(withStatus.custom_fields, { customfield_51: 'Reviewed', 'Jira source status': 'Open' });

  // Sub-tasks imported alongside link to their parent instead of a checklist.
  const both = new Set(['P-1', 'P-2']);
  assert.deepEqual(jiraIssueExtras({ key: 'P-1', fields: { subtasks: [{ key: 'P-2', fields: { summary: 's' } }] } }, { importedKeys: both }).checklists, []);
  assert.equal(jiraIssueExtras({ key: 'P-2', fields: { parent: { key: 'P-1' } } }, { importedKeys: both }).parentKey, 'P-1');
  const orphan = jiraIssueExtras({ key: 'P-3', fields: { parent: { key: 'EPIC-9' } } }, { importedKeys: both });
  assert.equal(orphan.parentKey, undefined);
  assert.deepEqual(orphan.unsupported, [{ path: '/issues/P-3/parent', reason: 'parent EPIC-9 is not part of this import' }]);

  // Pagination: enhanced search and classic search.
  assert.deepEqual(jiraPageWarnings(fixture), []);
  assert.equal(jiraPageWarnings({ issues: [{}], isLast: false }).length, 1);
  assert.equal(jiraPageWarnings({ issues: [{}], nextPageToken: 'abc' }).length, 1);
  assert.equal(jiraPageWarnings({ issues: [{}], nextPageToken: 'abc', isLast: true }).length, 0);
  assert.match(jiraPageWarnings({ issues: [{}, {}], startAt: 0, total: 5 })[0].reason, /^3 issue/);
  assert.match(jiraPageWarnings({ issues: [{}, {}], startAt: 3, total: 5 })[0].reason, /^3 issue.*earlier/);
  assert.deepEqual(jiraPageWarnings({ issues: [{}], startAt: 2, total: 5, isLast: false }).map(w => w.path),
    ['/startAt', '/nextPageToken', '/total']);
  assert.deepEqual(jiraPageWarnings({ issues: [{}, {}], startAt: 0, total: 2 }), []);
  assert.deepEqual(jiraPageWarnings({ issues: [{}], startAt: -1, total: 1 }), []);
  assert.deepEqual(jiraPageWarnings([{}]), []);
  const databaseWarnings = jiraPageWarnings({
    jiraPostgresExport: true, jiraPostgresRestrictedIssues: 1, jiraPostgresRestrictedComments: 2,
    jiraPostgresRestrictedWorklogs: 3,
  });
  assert.match(databaseWarnings[0].reason, /bypass Jira permissions/);
  assert.match(databaseWarnings[1].reason, /1 issue\(s\), 2 comment\(s\) and 3 worklog\(s\)/);
  assert.match(databaseWarnings[1].reason, /were omitted/);
  const { importLossReport } = await import('../models/lib/importLossReport.js');
  const crowdedReport = importLossReport({
    source: 'jira', warnings: databaseWarnings,
    unsupported: Array.from({ length: 25 }, (_, i) => ({ path: `/issues/${i}`, reason: 'not imported' })),
  });
  assert.match(crowdedReport.detail, /3 worklog\(s\) were omitted/);
  assert.match(jiraPageWarnings({ jiraPostgresExport: true, jiraPostgresRestrictedWorklogs: 1 })[1].reason, /1 worklog/);
  assert.equal(jiraPageWarnings({ jiraPostgresExport: true }).length, 1);

  // Negative: an issue with nothing extra yields nothing.
  assert.deepEqual(jiraIssueExtras({ key: 'E-1', fields: {} }),
    // watchers, worklogs and remoteLinks since 2026-11-28 (OpenProject's Jira
    // Migrator brings them; tests/jiraServerImport.test.cjs) - empty here too.
    { attachments: [], tags: [], comments: [], parentKey: undefined, checklists: [], custom_fields: {}, unsupported: [],
      watchers: [], voters: [], worklogs: [], remoteLinks: [] });
  assert.deepEqual(jiraIssueExtras(null).tags, []);

  // The creator uses all of it, in search order.
  const creator = fs.readFileSync(path.join(__dirname, '../models/jiraCreator.js'), 'utf8');
  assert.match(creator, /sort: index,/);
  assert.doesNotMatch(creator, /sort: -1/);
  assert.match(creator, /\.\.\.extra\.tags/);
  assert.match(creator, /importedCustomFieldValues\(extra, fieldPlan\)/);
  assert.match(creator, /insertImportedChecklists\(importedChecklists\(extra\.checklists, this\.members\)/);
  assert.match(creator, /insertImportedComments\(threadImportedComments\(comments\),/);
  assert.match(creator, /\$set: \{ parentId \}/);

  console.log('  ok - Jira comments, sub-tasks, parents, custom fields, labels and pagination import');
}

main().catch(error => { console.error(error); process.exitCode = 1; });

require('node:test').test('Jira scoped import resolves renamed issue references only from matching IDs', async () => {
  const { scopedExternalDocument } = await import('../models/lib/scopedExternalImport.js');
  const { jiraIssueReferenceResolver, addJiraSyncDependencies } = require('../models/lib/jiraIssueDependencies');
  const link = { type: { name: 'Blocks' }, outwardIssue: { id: '101', key: 'OLD-1' } };
  const issues = [
    { id: 101, key: 'NEW-1', fields: { summary: 'Parent', issuelinks: [],
      subtasks: [{ id: '102', key: 'OLD-2', fields: { summary: 'Child' } }] } },
    { id: '102', key: 'NEW-2', fields: { summary: 'Child', parent: { id: '101', key: 'OLD-1' },
      issuelinks: [link] } },
  ];
  const scoped = scopedExternalDocument({ issues });
  const [parent, child] = scoped.cards;
  assert.equal(child.parentId, parent._id);
  assert.deepEqual(child.cardDependencies, [{ cardId: parent._id, type: 'blocks' }]);
  assert.equal(scoped.checklists?.length || 0, 0);
  assert.equal(jiraIssueReferenceResolver(issues)({ key: 'NEW-2', id: '101' }), undefined);
  assert.equal(jiraIssueReferenceResolver([...issues, { id: '101', key: 'OTHER-1' }])({ id: '101', key: 'OLD-1' }), undefined);
  assert.equal(jiraIssueReferenceResolver(issues)({ key: 'OLD-1' }), 'OLD-1');
  assert.deepEqual(addJiraSyncDependencies(issues, [{ externalId: 'NEW-2' }])[0].dependencies,
    [{ ref: 'NEW-1', type: 'blocks' }]);
});

require('node:test').test('Jira keeps typed scalar clears distinct from missing values and zero', async () => {
  const { scopedExternalDocument } = await import('../models/lib/scopedExternalImport.js');
  const { jiraExportCustomFields } = await import('../models/lib/jiraApiExport.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const specs = [
    ['Day', 'date', 'datepicker', 'date'], ['Time', 'datetime', 'datetime', 'jiraDateTime'],
    ['Address', 'string', 'url', 'jiraUrl'], ['Line', 'string', 'textfield', 'jiraSingleLine'],
    ['Notes', 'string', 'textarea', 'jiraRichText'], ['Count', 'number', 'float', 'number'],
  ];
  const schema = {};
  const names = {};
  const fields = { summary: 'Empty' };
  specs.forEach(([name, type, plugin], index) => {
    const key = 'customfield_' + (10 + index);
    names[key] = name;
    schema[key] = { type, custom: 'com.atlassian.jira.plugin.system.customfieldtypes:' + plugin };
    fields[key] = null;
  });
  const doc = { schema, names, issues: [{ key: 'X-1', fields },
    { key: 'X-2', fields: { summary: 'Other', customfield_15: 0 } }] };
  const expected = specs.map(([name, , , type]) => ({ name, type, value: type === 'jiraRichText' ? '' : null }));
  const serialize = source => {
    const board = scopedExternalDocument(source);
    const definitions = new Map(board.customFields.map(field => [field._id, field]));
    return board.cards.map(card => jiraExportCustomFields(card, definitions));
  };
  const values = serialize(doc);
  assert.deepEqual(values, [expected, [{ name: 'Count', type: 'number', value: 0 }]]);
  assert.deepEqual(serialize({ ...doc, issues: [
    { key: 'X-3', fields: { summary: 'Blank', customfield_12: '', customfield_13: '' } },
    { key: 'X-4', fields: { summary: 'Absent' } },
  ] }), [[expected[2], { name: 'Line', type: 'jiraSingleLine', value: '' }], []]);
  const exported = formatters.jira({ board: { title: 'Board' }, items: values.map((entries, index) => ({
    cardId: String(index), title: 'Card ' + index,
    customFields: Object.fromEntries(entries.map(({ name, value }) => [name, value])),
    customFieldTypes: Object.fromEntries(entries.map(({ name, type }) => [name, type])),
  })) });
  assert.deepEqual(serialize(exported), values);
});
