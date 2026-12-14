'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { describeSyncSourceCoverage: report } = require('../server/lib/listSyncSourceCoverage');
const row = (result, path, reason) => result.rows.find(item => item.path === path && item.reason === reason);

test('Jira source paths expose discarded fields, rich-text conversion and time fallbacks without values', async () => {
  const { parseJira } = await import('../models/lib/externalParsers.js');
  const raw = { total: 1, startAt: 0, maxResults: 50, issues: [{ key: 'KEY-1', fields: {
    summary: 'Source title', description: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'private-rich-text' }] }] },
    timetracking: { timeSpentSeconds: 0, originalEstimateSeconds: 7200 }, timespent: 3600,
    attachment: [{ filename: 'private-file' }], comment: { comments: [{ body: 'private-comment' }] },
    customfield_12345: { private: 'private-extension' }, status: { name: 'Done' },
  } }] };
  const before = JSON.stringify(raw);
  assert.equal(parseJira(raw).tasks[0].spentTime, 0);
  assert.equal(parseJira(raw).tasks[0].description, 'private-rich-text');
  const result = report('jira', raw, ['title','description','spentTime']);
  for (const path of ['attachment','customfield_12345','timetracking/originalEstimateSeconds','status']) {
    assert.equal(row(result, `/issues/*/fields/${path}`, 'unmapped').count, 1);
  }
  assert.ok(row(result, '/issues/*/fields/comment', 'excluded'));
  assert.ok(row(result, '/issues/*/fields/description', 'converted'));
  assert.ok(row(result, '/issues/*/fields/timetracking/timeSpentSeconds', 'converted'));
  assert.ok(row(result, '/issues/*/fields/timespent', 'fallback'));
  assert.ok(!result.rows.some(item => item.path === '/total'));
  assert.doesNotMatch(JSON.stringify(result), /private-|7200|3600|KEY-1/);
  assert.equal(JSON.stringify(raw), before);
  assert.ok(row(report('jira', raw, ['title']), '/issues/*/fields/description', 'excluded'));
});

test('Jira resolution coverage counts valid values and explicit clears without claiming malformed values', () => {
  const mappings = { jiraResolution: {}, jiraResolutionTimestamp: {} };
  const names = Object.keys(mappings);
  const raw = { issues: [
    { fields: { resolution: { name: 'Private resolution' }, resolutiondate: '2028-02-29T13:14:15.123+0530' } },
    { fields: { resolution: null, resolutiondate: null } },
    { fields: { resolution: { id: 'secret-id' }, resolutiondate: '2028-02-30T13:14:15Z' } },
    { fields: {} },
  ] };
  const result = report('jira', raw, names, null, mappings);
  const excluded = report('jira', raw, [], null, mappings);
  const unmapped = report('jira', raw, []);
  for (const [source, target] of [['resolution', 'jiraResolution'], ['resolutiondate', 'jiraResolutionTimestamp']]) {
    const path = '/issues/*/fields/' + source;
    assert.deepEqual(row(result, path, 'converted'), { path, target, reason: 'converted', count: 2 });
    assert.equal(row(result, path, 'unmapped').count, 1);
    assert.equal(row(excluded, path, 'excluded').count, 2);
    assert.equal(row(unmapped, path, 'unmapped').count, 2);
  }
  assert.doesNotMatch(JSON.stringify(result), /Private resolution|secret-id|2028/);
});

test('all issue parser variants report unknown data and excluded items using their actual parser choices', async () => {
  const { parseGithub, parseGitlab, parseGitea } = await import('../models/lib/externalParsers.js');
  for (const [type, parser] of [['github',parseGithub],['gitea',parseGitea],['forgejo',parseGitea]]) {
    const raw = [{ number: 5, id: 99, title: 'Issue', body: 'Body', description: 'unused-body',
      html_url: 'https://example.org/5', url: 'unused-url',
      comments_data: [{ user: { login: 'private-user' }, body: 'private-comment' }],
      future_data: { nested: { value: 'private-extension' } } },
    { number: 6, title: 'Excluded PR', pull_request: { url: 'private-pr' } }];
    assert.equal(parser(raw).tasks.length,1);
    const result = report(type, raw);
    assert.equal(result.sourceItems,2);assert.equal(result.excludedItems,1);
    assert.ok(row(result,'/*','excluded-item'));
    assert.ok(row(result,'/*/id','fallback'));
    assert.ok(row(result,'/*/description','fallback'));
    assert.ok(row(result,'/*/url','fallback'));
    assert.ok(row(result,'/*/comments_data','converted'));
    assert.ok(row(result,'/*/future_data','unmapped'));
    assert.doesNotMatch(JSON.stringify(result),/private-|unused-|Excluded PR/);
  }
  const raw = [{ iid: 5, id: 99, title: 'Issue', description: 'Body', confidential: true,
    weight: 0, epic: { id: 1, title: 'private-epic' } }];
  assert.equal(parseGitlab(raw).tasks[0].externalId,'5');
  const result=report('gitlab',raw);
  for(const path of ['weight','epic','confidential'])assert.ok(row(result,`/*/${path}`,'unmapped'));
  assert.ok(row(result,'/*/id','fallback'));
  assert.doesNotMatch(JSON.stringify(result),/private-epic/);
  assert.throws(()=>report('unknown',raw),/Unsupported/);
});

test('source report bounds paths and memory while counting additional occurrences', () => {
  const fields = Object.fromEntries(Array.from({length:120},(_,i)=>[`customfield_${i}`,'private-value']));
  const result = report('jira',{issues:[{key:'ONE',fields},{key:'TWO',fields}]});
  assert.equal(result.rows.length,100);assert.equal(result.occurrences,240);
  assert.equal(result.omittedOccurrences,40);assert.equal(result.truncated,true);
  assert.ok(result.rows.every(item=>item.count===2));
  const weird = JSON.parse('{"key":"ONE","fields":{"a/b~c":true,"__proto__":{"value":"private"}}}');
  const escaped = report('jira',[weird]);
  assert.ok(row(escaped,'/*/fields/a~1b~0c','unmapped'));
  assert.ok(row(escaped,'/*/fields/__proto__','unmapped'));
  const huge=report('jira',[{key:'ONE',fields:{['x'.repeat(10000)]:true}}]);
  assert.equal(huge.truncated,true);assert.ok(huge.rows[0].path.length<200);
  assert.doesNotMatch(JSON.stringify(result),/private-value/);
});

test('Jira source coverage distinguishes selected labels and converted comments from omissions', () => {
  const issue = { key: 'P-1', syncComments: [{ body: 'secret reply' }], fields: {
    labels: ['private label'], comment: { comments: [{ body: 'embedded reply' }] },
  } };
  const rows = report('jira', { issues: [issue] }, ['labels', 'comments']).rows;
  assert.deepEqual(rows.map(({ path, reason }) => [path, reason]), [
    ['/issues/*/fields/comment', 'fallback'], ['/issues/*/syncComments', 'converted'],
  ]);
  assert.ok(!JSON.stringify(rows).match(/secret reply|private label|embedded reply/));
  assert.ok(report('jira', { issues: [issue] }, []).rows
    .some(row => row.path === '/issues/*/fields/labels' && row.reason === 'excluded'));
});

test('OpenProject counts mirrored and skipped detail rows without their values', async () => {
  const { openProjectTimeEntriesByPackage, parseOpenProject } = await import('../models/lib/externalParsers.js');
  const _links = { entity: { href: '/api/v3/work_packages/1' } };
  const raw = { _embedded: { elements: [{ id: 1, _embedded: { activities: [
    { id: 5, comment: { raw: 'private text' } },
    { id: 6, internal: true, comment: { raw: 'internal text' } },
    { id: 7, details: [{ raw: 'journal text' }] },
  ] } }] }, timeEntries: [{ id: 1, hours: 'PT1H', _links }, { id: 2, ongoing: true, _links }] };
  const { tasks } = parseOpenProject(raw);
  const timeEntries = openProjectTimeEntriesByPackage(raw.timeEntries, tasks);
  const result = report('openproject', raw, ['comments', 'timeEntries'], null, {}, { tasks, timeEntries });
  for (const [path, converted, excluded] of [
    ['/timeEntries', 1, 1], ['/_embedded/elements/*/_embedded/activities', 2, 1],
  ]) {
    assert.equal(row(result, path, 'converted').count, converted);
    assert.equal(row(result, path, 'excluded-item').count, excluded);
    assert.equal(row(result, path, 'unmapped'), undefined);
  }
  assert.doesNotMatch(JSON.stringify(result), /private text|internal text|journal text/);
});


test('OpenProject coverage attributes legacy pull requests to their normalized records', () => {
  const field = 'repositoryMergeRequestRecords';
  const issue = { id: 16, _links: { github_pull_requests: {
    href: '/api/v3/work_packages/16/github_pull_requests',
  } } };
  const raw = { _embedded: { elements: [issue] } };
  const linkPath = '/_embedded/elements/*/_links/github_pull_requests';
  const recordsPath = '/_embedded/elements/*/_embedded/repositoryMergeRequests';
  const mappings = { [field]: {} };
  assert.ok(row(report('openproject', raw, [field], null, mappings), linkPath, 'unmapped'));
  assert.equal(row(report('openproject', raw, [], null, mappings), linkPath, 'excluded').target, field);
  issue._embedded = { repositoryMergeRequests: [] };
  const empty = report('openproject', raw, [field], null, mappings);
  assert.ok(row(empty, linkPath, 'fallback'));
  assert.equal(row(empty, recordsPath, 'converted').target, field);
  issue._embedded.repositoryMergeRequests.push({
    _type: 'RepositoryMergeRequest', id: 7, displayId: '31', title: 'Private review note',
  });
  const populated = report('openproject', raw, [field], null, mappings);
  assert.equal(row(populated, recordsPath, 'converted').target, field);
  assert.doesNotMatch(JSON.stringify(populated), /Private review note/);
});

test('OpenProject Sync reports imported custom fields and their comments as unmapped targets', () => {
  const raw = { _embedded: { elements: [{
    id: 5, subject: 'Issue', customField8: 0, customComment8: 'private-field-comment',
    futureFlag: false, _links: { customField9: { title: 'private-option' } },
  }] } };
  const result = report('openproject', raw, ['title', 'comments']);
  for (const path of ['customField8', 'customComment8', '_links/customField9']) {
    assert.equal(row(result, `/_embedded/elements/*/${path}`, 'unmapped').target, 'custom_fields');
  }
  assert.equal(row(result, '/_embedded/elements/*/futureFlag', 'unmapped').target, undefined);
  assert.doesNotMatch(JSON.stringify(result), /private-field-comment|private-option/);
});

test('OpenProject coverage recognizes hierarchy selections and clears but keeps ordinary fields unmapped', async () => {
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const raw = { _embedded: { elements: [{
    id: 1, subject: 'Issue',
    _embedded: { schema: { customField8: { name: 'Impact', type: '[]CustomField::Hierarchy::Item' } } },
    _links: { customField7: { href: '/api/v3/custom_field_items/30' }, customField8: [],
      customField9: { href: '/api/v3/users/11' } },
  }] } };
  const parsed = parseOpenProject(raw);
  const details = { hierarchyLinkKeys: parsed.openProjectHierarchyLinkKeys };
  for (const [fields, reason] of [[['openProjectHierarchy'], 'converted'], [[], 'excluded']]) {
    const reportResult = report('openproject', raw, fields, null, {}, details);
    for (const key of ['customField7', 'customField8']) {
      assert.equal(row(reportResult, '/_embedded/elements/*/_links/' + key, reason).target, 'openProjectHierarchy');
    }
    assert.equal(row(reportResult, '/_embedded/elements/*/_links/customField9', 'unmapped').target, 'custom_fields');
    assert.doesNotMatch(JSON.stringify(reportResult), /custom_field_items|users\/11/);
  }
  const { syncCoverage } = require('../server/lib/listSyncPreview');
  assert.equal(syncCoverage(parsed, { type: 'openproject', fields: [] }).rows
    .find(item => item.field === 'openProjectHierarchySelections').reason, 'excluded');
  assert.equal(syncCoverage(parsed, { type: 'openproject', fields: ['openProjectHierarchy'] }).rows
    .some(item => item.field === 'openProjectHierarchySelections'), false);
});

test('OpenProject linked text coverage distinguishes titled links, unavailable titles and explicit clears', () => {
  const raw = { _embedded: { elements: [
    { id: 1, _links: { project: { href: '/api/v3/projects/12', title: 'Private workspace' }, author: { title: 'Private Author' } } },
    { id: 2, _links: { project: { href: '/api/v3/projects/12' } } },
    { id: 3, _links: { project: null, budget: { href: null }, author: { href: null } } },
    { id: 4, _links: {} },
  ] } };
  const path = '/_embedded/elements/*/_links/';
  const result = report('openproject', raw, ['project', 'budget', 'author'], null, { project: {}, budget: {}, author: {} });
  assert.equal(row(result, path + 'project', 'converted').count, 2);
  assert.equal(row(result, path + 'project', 'unmapped').count, 1);
  assert.equal(row(result, path + 'budget', 'converted').count, 1);
  assert.equal(row(result, path + 'author', 'converted').count, 2);
  assert.doesNotMatch(JSON.stringify(result), /Private Author|Private workspace|\/api\/v3\/projects/);
  const excluded = report('openproject', raw, [], null, { project: {} });
  assert.equal(row(excluded, path + 'project', 'excluded').count, 2);
});

test('OpenProject category coverage follows the single-category mapping and reports both targets when selected', async () => {
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const category = { href: '/api/v3/categories/12', title: 'Private category' };
  const raw = { _embedded: { elements: [
    { id: 1, subject: 'Single', _links: { categories: [category] } },
    { id: 2, subject: 'Clear', _links: { categories: [] } },
    { id: 3, subject: 'Multiple', _links: { categories: [category, { href: '/api/v3/categories/13', title: 'Second' }] } },
    { id: 4, subject: 'Omitted' },
  ] } };
  const path = '/_embedded/elements/*/_links/categories';
  const single = report('openproject', raw, ['category'], null, { category: {} });
  assert.equal(row(single, path, 'converted').target, 'category');
  assert.equal(row(single, path, 'converted').count, 2);
  assert.equal(row(single, path, 'unmapped').count, 1);
  const both = report('openproject', raw, ['category', 'labels'], null, { category: {} }, { tasks: parseOpenProject(raw).tasks });
  assert.equal(both.rows.find(entry => entry.path === path && entry.target === 'labels').count, 3);
  assert.equal(both.rows.find(entry => entry.path === path && entry.target === 'category' && entry.reason === 'converted').count, 2);
  assert.doesNotMatch(JSON.stringify(both), /Private category|categories\/12/);
});

test('OpenProject source coverage uses local status and type names when their links lack titles', () => {
  const raw = { _embedded: { elements: [
    { id: 1, status: 'Private legacy status' },
    { id: 2, status: 'Private duplicate', _links: { status: { title: 'Private linked status' } } },
    { id: 3, status: 'Private local status', type: 'Private local type',
      _links: { status: { href: '/api/v3/statuses/1' }, type: { href: '/api/v3/types/1' } } },
  ] } };
  const result = report('openproject', raw, ['status', 'type'], null, { status: {}, type: {} });
  assert.equal(row(result, '/_embedded/elements/*/status', 'converted').count, 2);
  assert.equal(row(result, '/_embedded/elements/*/type', 'converted').count, 1);
  assert.equal(row(result, '/_embedded/elements/*/status', 'fallback').count, 1);
  assert.equal(row(result, '/_embedded/elements/*/_links/status', 'converted').count, 2);
  assert.doesNotMatch(JSON.stringify(result), /Private/);
});

test('OpenProject reports native and exported schema references without exposing their values', () => {
  const href = '/api/v3/work_packages/schemas/11-2';
  const raw = { _embedded: { elements: [
    { id: 1, _links: { schema: { href } }, wekanSourceSchema: href },
    { id: 2, _links: { schema: { href: null } }, wekanSourceSchema: href },
    { id: 3, wekanSourceSchema: 'https://other.example/schema' },
    { id: 4, _links: { schema: { href: null } } },
    { id: 5, _links: { schema: { href: 'https://other.example/schema' } }, wekanSourceSchema: href },
  ] } };
  const result = report('openproject', raw, ['schema'], null, { schema: {} });
  const path = '/_embedded/elements/*/';
  assert.equal(row(result, path + '_links/schema', 'converted').count, 1);
  assert.equal(row(result, path + 'wekanSourceSchema', 'converted').count, 1);
  assert.equal(row(result, path + 'wekanSourceSchema', 'fallback').count, 1);
  assert.equal(row(result, path + 'wekanSourceSchema', 'unmapped').count, 2);
  assert.doesNotMatch(JSON.stringify(result), /work_packages|other\.example/);
});

test('OpenProject planning coverage follows resolved assignments and explicit clears', () => {
  const { sourcePlanning } = require('../models/lib/listSyncPlanning');
  const raw = { _embedded: { elements: [
    { id: 1, _links: { version: { title: 'Private version' }, sprint: { title: 'Private ambiguous sprint' } } },
    { id: 2, _links: { targetVersions: [], sprint: null } },
    { id: 3, _links: { targetVersions: [{ title: 'Private unknown version' }] } },
  ] }, openProjectPlanningCatalog: {
    versions: [{ id: 5, name: 'Private version' }],
    sprints: [{ id: 6, name: 'Private ambiguous sprint' }, { id: 7, name: 'Private ambiguous sprint' }],
  } };
  const fields = ['sprint', 'releases'];
  const result = report('openproject', raw, fields, null, {}, { planningByIssue: sourcePlanning('openproject', raw, fields) });
  const path = '/_embedded/elements/*/_links/';
  assert.equal(row(result, path + 'version', 'converted').count, 1);
  assert.equal(row(result, path + 'targetVersions', 'converted').count, 1);
  assert.equal(row(result, path + 'targetVersions', 'unmapped').count, 1);
  assert.equal(row(result, path + 'sprint', 'converted').count, 1);
  assert.equal(row(result, path + 'sprint', 'unmapped').count, 1);
  assert.doesNotMatch(JSON.stringify(result), /Private/);
});

test('Jira history coverage reports unavailable changelogs without source details', () => {
  const raw = { issues: [
    { jiraHistoryUnavailable: true },
    { changelog: { histories: [] } },
    { changelog: { histories: [{ id: '32', items: [{ field: 'status' }, { private: 'Private history value' }] }] } },
  ] };
  const path = '/issues/*/changelog';
  const selected = report('jira', raw, ['jiraHistory']);
  assert.deepEqual(row(selected, path, 'unmapped'), { path, target: 'jiraHistory', count: 2, reason: 'unmapped' });
  assert.equal(row(selected, path, 'converted').count, 1);
  assert.doesNotMatch(JSON.stringify(selected), /jiraHistoryUnavailable|Private history value/);
  const excluded = report('jira', raw, ['title']);
  assert.equal(row(excluded, path, 'excluded').count, 2);
  assert.equal(row(excluded, path, 'unmapped'), undefined);
});

test('Jira web link coverage distinguishes complete replies from unavailable links', () => {
  const raw = { issues: [
    { jiraWebLinksUnavailable: true },
    { jiraRemoteLinks: [] },
    { jiraRemoteLinks: [{ title: 'Private link', url: 'https://private.invalid' }] },
  ] };
  const path = '/issues/*/jiraRemoteLinks';
  const selected = report('jira', raw, ['jiraWebLinks']);
  assert.deepEqual(row(selected, path, 'unmapped'), { path, target: 'jiraWebLinks', count: 1, reason: 'unmapped' });
  assert.equal(row(selected, path, 'converted').count, 2);
  assert.doesNotMatch(JSON.stringify(selected), /jiraWebLinksUnavailable|Private link|private.invalid/);
  const excluded = report('jira', raw, ['title']);
  assert.equal(row(excluded, path, 'excluded').count, 2);
  assert.equal(row(excluded, path, 'unmapped'), undefined);
});

test('Jira coverage counts the component catalog and valid option labels without exposing values', () => {
  const raw = {
    issues: [{ fields: {
      priority: null,
      components: [{ name: 'Private component' }],
      fixVersions: [{ name: 'Private release' }],
      versions: [{ id: '98' }],
    } }],
    jiraProjectComponents: new Map([['Private unassigned component', { description: 'Private description' }]]),
  };
  const labels = report('jira', raw, ['labels']);
  for (const field of ['priority', 'components', 'fixVersions']) {
    assert.equal(row(labels, `/issues/*/fields/${field}`, 'converted').target, 'labels');
  }
  assert.equal(row(labels, '/issues/*/fields/versions', 'unmapped').count, 1);
  assert.deepEqual(row(labels, '/jiraProjectComponents', 'converted'),
    { path: '/jiraProjectComponents', reason: 'converted', target: 'labels', count: 1 });
  const releases = report('jira', raw, ['releases']);
  assert.equal(row(releases, '/issues/*/fields/fixVersions', 'converted').target, 'releases');
  assert.equal(row(releases, '/jiraProjectComponents', 'excluded').count, 1);
  assert.doesNotMatch(JSON.stringify(labels), /Private|98/);
});

test('Jira coverage distinguishes unavailable catalogs and planning records Sync cannot apply', () => {
  const raw = {
    issues: [],
    jiraProjectComponentsUnavailable: true,
    jiraProjectVersions: [{ id: '52', name: 'Private release' }],
    jiraProjectSprints: [
      { id: 21, name: 'Private active', state: 'active' },
      { id: 22, name: 'Private closed', state: 'closed' },
    ],
    jiraProjectSprintsUnavailable: true,
  };
  const result = report('jira', raw, ['labels', 'sprint', 'releases']);
  assert.equal(row(result, '/jiraProjectComponents', 'unmapped').count, 1);
  assert.equal(row(result, '/jiraProjectVersions', 'converted').count, 1);
  assert.equal(row(result, '/jiraProjectSprints', 'converted').count, 2);
  assert.equal(row(result, '/jiraProjectSprints', 'unmapped').count, 1);
  assert.equal(row(report('jira', raw, ['title']), '/jiraProjectSprints', 'excluded').count, 2);
  assert.doesNotMatch(JSON.stringify(result), /Private|Unavailable/);
  const versionsUnavailable = report('jira', { issues: [], jiraProjectVersionsUnavailable: true }, ['releases']);
  assert.equal(row(versionsUnavailable, '/jiraProjectVersions', 'unmapped').count, 1);
});

test('repository coverage reports selected assignee mapping without exposing profile data', () => {
  const issues = [{ number: 7, title: 'Pump', assignees: [{ id: 20, login: 'private-example' }] }];
  const selected = report('gitea', issues, ['title', 'repositoryPeople']);
  assert.equal(row(selected, '/*/assignees', 'converted').target, 'repositoryPeople');
  assert.ok(!JSON.stringify(selected).includes('private-example'));
});

test('OpenProject label coverage distinguishes converted, partial and cleared assignments', async () => {
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const raw = { _embedded: { elements: [
    { id: 1, subject: 'Partial', _links: {
      targetVersions: [{ title: 'Private target' }, { href: '/api/v3/versions/71' }],
      observedInVersions: [{ title: 'Private release' }, { href: '/api/v3/versions/72' }],
      labels: [{ title: 'Private label' }, { href: '/api/v3/labels/74' }],
      categories: [{ title: 'Private category' }, { href: '/api/v3/categories/75' }],
    } },
    { id: 2, subject: 'Cleared', _links: { targetVersions: [], observedInVersions: [], labels: [], categories: [] } },
    { id: 3, subject: 'Unavailable', _links: { observedInVersions: [{ href: '/api/v3/versions/73' }] } },
    { id: 4, subject: 'Omitted' },
  ] } };
  const result = report('openproject', raw, ['labels'], null, {}, { tasks: parseOpenProject(raw).tasks });
  const path = '/_embedded/elements/*/_links/';
  assert.equal(row(result, path + 'targetVersions', 'converted').count, 2);
  assert.equal(row(result, path + 'targetVersions', 'unmapped').count, 1);
  assert.equal(row(result, path + 'observedInVersions', 'converted').count, 2);
  assert.equal(row(result, path + 'observedInVersions', 'unmapped').count, 2);
  for (const key of ['labels', 'categories']) {
    assert.equal(row(result, path + key, 'converted').count, 2);
    assert.equal(row(result, path + key, 'unmapped').count, 1);
  }
  assert.doesNotMatch(JSON.stringify(result), /Private|\/7[1-5]/);
});

test('OpenProject coverage counts preserved custom field objects without exposing values', () => {
  const raw = { _embedded: { elements: [
    { id: 1, customField1: { private: 'source-private' }, customField2: { raw: 'Notes' },
      customField3Errors: [{ code: 'ERROR_MATHEMATICAL', message: 'source-private' }] },
    { id: 2, customField1: { text: 'a'.repeat(10001) } },
  ] } };
  const path = '/_embedded/elements/*/customField1';
  const mappings = { customFieldObjects: {} };
  const result = report('openproject', raw, ['customFieldObjects'], null, mappings);
  assert.equal(row(result, path, 'converted').count, 1);
  assert.equal(row(result, path, 'unmapped').count, 1);
  assert.equal(row(result, '/_embedded/elements/*/customField3Errors', 'converted').count, 1);
  assert.equal(row(report('openproject', raw, [], null, mappings), path, 'excluded').count, 1);
  assert.doesNotMatch(JSON.stringify(result), /source-private/);
  const portablePath = '/_embedded/elements/*/customFieldObjects';
  const mixed = { _embedded: { elements: [
    { id: 1, customField1: { amount: 12 }, customFieldObjects: '{"customField2":{"amount":9}}' },
    { id: 2, customField1: 'Normal text', customFieldObjects: '{"customField1":{"amount":9}}' },
    { id: 3, customFieldObjects: '{"customField1":{"amount":9}}' },
  ] } };
  const mixedResult = report('openproject', mixed, ['customFieldObjects'], null, mappings);
  assert.equal(row(mixedResult, portablePath, 'converted').count, 2);
  assert.equal(row(mixedResult, portablePath, 'unmapped').count, 1);
  assert.equal(row(mixedResult, path, 'converted').count, 1);
  assert.equal(row(mixedResult, path, 'unmapped').count, 1);
});

test('OpenProject coverage reports complete and empty file link collections without exposing records', () => {
  const file = { id: 2, _type: 'FileLink', originData: { id: 'secret-id', name: 'Private report' } };
  const raw = { _embedded: { elements: [
    { id: 1, _embedded: { fileLinks: [file] } },
    { id: 2, _embedded: { fileLinks: [] } },
    { id: 3, _embedded: { fileLinks: { total: 3, _embedded: { elements: [file] } } } },
  ] } };
  const path = '/_embedded/elements/*/_embedded/fileLinks';
  const mappings = { fileLinkRecords: {} };
  const result = report('openproject', raw, ['fileLinkRecords'], null, mappings);
  assert.equal(row(result, path, 'converted').count, 2);
  assert.equal(row(result, path, 'unmapped').count, 1);
  assert.equal(row(report('openproject', raw, [], null, mappings), path, 'excluded').count, 2);
  assert.doesNotMatch(JSON.stringify(result), /secret-id|Private report/);
});

test('OpenProject reports mapped activity, attachment and available-watcher paths for the same work package', () => {
  const links = {
    activities: { href: '/api/v3/work_packages/7/activities' },
    attachments: { href: '/api/v3/work_packages/7/attachments' },
    availableWatchers: { href: '/api/v3/work_packages/7/available_watchers' },
  };
  const raw = { _embedded: { elements: [{ id: 7, _links: links }, { id: 8, _links: links }] } };
  const mappings = { activitiesReference: {}, attachmentsReference: {}, availableWatchersReference: {} };
  const result = report('openproject', raw, Object.keys(mappings), null, mappings);
  for (const key of Object.keys(links)) {
    const path = '/_embedded/elements/*/_links/' + key;
    assert.equal(row(result, path, 'converted').target, key + 'Reference');
    assert.equal(row(result, path, 'converted').count, 1);
    assert.equal(row(result, path, 'unmapped').count, 1);
  }
  assert.doesNotMatch(JSON.stringify(result), /work_packages/);
});

test('OpenProject source coverage reports phase names and references independently', () => {
  const raw = { _embedded: { elements: [
    { id: 1, _links: { projectPhase: { href: '/api/v3/project_phases/9', title: 'Planning' } } },
    { id: 2, _links: { projectPhase: { href: null } } },
    { id: 3, _links: { projectPhase: null } },
  ] } };
  const timeMappings = { projectPhase: {}, projectPhaseReference: {} };
  const result = report('openproject', raw, Object.keys(timeMappings), null, timeMappings);
  const path = '/_embedded/elements/*/_links/projectPhase';
  assert.equal(row(result, path + '/title', 'converted').target, 'projectPhase');
  assert.equal(row(result, path + '/href', 'converted').target, 'projectPhaseReference');
  assert.equal(row(result, path + '/href', 'converted').count, 2);
  assert.equal(row(result, path, 'converted').target, 'projectPhaseReference');
});

test('OpenProject attachment coverage distinguishes an empty collection from an unavailable one', () => {
  const raw = { _embedded: { elements: [
    { id: 1, _embedded: { attachments: [] } },
    { id: 2 },
  ] } };
  const path = '/_embedded/elements/*/_embedded/attachments';
  const selected = report('openproject', raw, ['attachments']);
  assert.equal(row(selected, path, 'unmapped').count, 1);
  assert.equal(row(selected, path, 'converted').count, 1);
  const excluded = report('openproject', raw, ['title']);
  assert.equal(row(excluded, path, 'unmapped'), undefined);
});

test('OpenProject coverage reports source version references independently of label mapping', () => {
  const links = {
    version: { href: '/api/v3/versions/1' },
    observedInVersions: [{ href: '/api/v3/versions/2' }],
  };
  const path = '/_embedded/elements/*/_links/';
  const timeMappings = { targetVersionReferences: {}, observedVersionReferences: {} };
  const raw = { _embedded: { elements: [{ id: 1, _links: links }, { id: 2, _links: {
    observedInVersions: [{ title: 'Version without a path' }],
  } }] } };
  const result = report('openproject', raw, Object.keys(timeMappings), null, timeMappings);
  assert.equal(row(result, path + 'version', 'converted').target, 'targetVersionReferences');
  assert.equal(row(result, path + 'observedInVersions', 'converted').target, 'observedVersionReferences');
  assert.deepEqual(result.rows.find(row => row.path === path + 'observedInVersions' &&
    row.reason === 'unmapped' && row.target === 'observedVersionReferences'), {
    path: path + 'observedInVersions', reason: 'unmapped', target: 'observedVersionReferences', count: 1,
  });
  assert.doesNotMatch(JSON.stringify(result), /without a path|api\/v3/);
});

test('OpenProject coverage attributes source person paths to the read-only reference mappings', () => {
  const raw = { _embedded: { elements: [
    { id: 1, _links: { author: { href: '/api/v3/users/4', title: 'Source name' } }, wekanSourceReporter: '/api/v3/users/5' },
    { id: 2, _links: { author: { href: null } }, wekanSourceReporter: null },
  ] } };
  const mappings = { authorReference: {}, reporterReference: {} };
  const result = report('openproject', raw, Object.keys(mappings), null, mappings);
  assert.equal(row(result, '/_embedded/elements/*/_links/author/href', 'converted').target, 'authorReference');
  assert.equal(row(result, '/_embedded/elements/*/wekanSourceReporter', 'converted').target, 'reporterReference');
  assert.doesNotMatch(JSON.stringify(result), /users\/|Source name/);
});

test('OpenProject coverage reports label references independently of card labels', () => {
  const raw = { _embedded: { elements: [
    { id: 1, _links: { labels: [{ href: '/api/v3/labels/9', title: 'Source label' }] } },
    { id: 2, _links: { labels: [] } },
    { id: 3, _links: { labels: [{ title: 'Missing path' }] } },
  ] } };
  const path = '/_embedded/elements/*/_links/labels';
  const result = report('openproject', raw, ['labelReferences'], null, { labelReferences: {} });
  assert.equal(row(result, path, 'converted').target, 'labelReferences');
  assert.equal(row(result, path, 'converted').count, 2);
  assert.equal(result.rows.find(row => row.path === path && row.reason === 'unmapped' &&
    row.target === 'labelReferences').count, 1);
  assert.doesNotMatch(JSON.stringify(result), /Source label|Missing path|api\/v3/);
});
