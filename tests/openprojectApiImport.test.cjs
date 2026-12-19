'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

test('OpenProject only trusts complete category collections with matching resource IDs', async () => {
  const { openProjectCategoryLinks } = await import('../models/lib/apiImport/openproject.js');
  const first = { _type: 'Category', id: 8, name: 'Release', _links: { self: { href: '/api/v3/categories/8' } } };
  const page = elements => ({ _type: 'Collection', total: elements.length, count: elements.length, _embedded: { elements } });
  assert.deepEqual(openProjectCategoryLinks(page([first])), [{ title: 'Release', href: '/api/v3/categories/8' }]);
  assert.equal(openProjectCategoryLinks({ ...page([first]), total: 2 }), undefined);
  assert.equal(openProjectCategoryLinks(page([first, first])), undefined);
  assert.equal(openProjectCategoryLinks(page([{ ...first, id: 9 }])), undefined);
  assert.equal(openProjectCategoryLinks(page([{ ...first, _links: { self: { href: 'https://other.example/api/v3/categories/8' } } }])), undefined);
});

test('OpenProject labels-only import resolves untitled target versions without reading the full catalog', async () => {
  const { fetch } = await import('../models/lib/apiImport/openproject.js');
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const lookup = '/api/v3/versions/8';
  const paths = [];
  const raw = await fetch({ url: 'https://example.test', token: 'test-key' }, '7', async url => {
    const { pathname } = new URL(url);
    paths.push(pathname);
    if (pathname === '/api/v3/projects/7') return { id: 7, name: 'Selected project' };
    if (pathname === '/api/v3/projects/7/work_packages') return { total: 1, _embedded: { elements: [
      { id: 1, subject: 'Task', _links: { version: { href: '/api/v3/versions/99' }, targetVersions: [
        { href: lookup }, { href: '/api/v3/versions/9', title: 'Already named' },
      ] } },
    ] } };
    assert.equal(pathname, lookup);
    return { id: 8, name: 'Next release' };
  }, ['labels']);
  assert.deepEqual(paths, ['/api/v3/projects/7', '/api/v3/projects/7/work_packages', lookup]);
  assert.deepEqual(parseOpenProject(raw).tasks[0].tags, ['version:Next release', 'version:Already named']);
});

test('OpenProject API import round-trips prefixed work-package source paths without fetching them', async () => {
  const { fetch, normalizeOpenProjectWorkPackagePaths } = await import('../models/lib/apiImport/openproject.js');
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const source = {
    id: 16, subject: 'References', _links: {
      activities: { href: '/tracker/api/v3/work_packages/16/activities' },
      watchers: { href: '/tracker/api/v3/work_packages/16/watchers' },
      timeEntries: { href: 'https://example.test/tracker/work_packages/16/time_entries' },
      markdown: { href: 'https://example.test/tracker/work_packages/DEMO-16.md' },
      attachments: { href: '/tracker/api/v3/work_packages/17/attachments' },
      availableWatchers: { href: '/other/api/v3/work_packages/16/available_watchers' },
      availableRelationCandidates: { href: 'https://other.example/tracker/api/v3/work_packages/16/available_relation_candidates' },
    },
  };
  const paths = [];
  const raw = await fetch({ url: 'https://example.test/tracker', token: 'test-key' }, '7', async url => {
    const { pathname } = new URL(url);
    paths.push(pathname);
    if (pathname === '/tracker/api/v3/projects/7') return { id: 7, name: 'Selected project' };
    assert.equal(pathname, '/tracker/api/v3/projects/7/work_packages');
    return { total: 1, _embedded: { elements: [source] } };
  }, ['title']);
  assert.deepEqual(paths, ['/tracker/api/v3/projects/7', '/tracker/api/v3/projects/7/work_packages']);
  const expected = {
    'OpenProject source activities path': '/api/v3/work_packages/16/activities',
    'OpenProject source watchers path': '/api/v3/work_packages/16/watchers',
    'OpenProject source time entries path': '/work_packages/16/time_entries',
    'OpenProject source Markdown path': '/work_packages/DEMO-16.md',
  };
  const customFields = parseOpenProject(raw).tasks[0].custom_fields;
  assert.deepEqual(customFields, expected);
  const output = formatters.openproject({ items: [{ cardId: 'card', title: source.subject, customFields }] });
  assert.deepEqual(parseOpenProject(output).tasks[0].custom_fields, expected);
  assert.equal(source._links.activities.href, '/tracker/api/v3/work_packages/16/activities');
  const base = 'https://example.test/tracker';
  for (const [field, href] of [
    ['markdown', 'https://other.example/tracker/work_packages/16.md'],
    ['markdown', base + '/../work_packages/16.md'],
    ['markdown', base + '/work_packages/16.md?token=redacted'],
    ['timeEntries', base + '/work_packages/17/time_entries'],
  ]) {
    const row = { ...source, _links: { [field]: { href } } };
    const normalized = normalizeOpenProjectWorkPackagePaths(row, '/tracker', base);
    assert.deepEqual(parseOpenProject([normalized]).tasks[0].custom_fields, {}, href);
  }
});

test('OpenProject API import preserves distinct collection IDs under a URL prefix', async () => {
  const { fetch } = await import('../models/lib/apiImport/openproject.js');
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const prefix = '/tracker';
  const link = (href, title) => ({ href, title });
  const first = link('/api/v3/versions/8', 'Release');
  const second = link('/api/v3/versions/9', 'Release');
  const ancestor = { ...link('/api/v3/work_packages/15', 'Parent'), displayId: 'DEMO-15' };
  const label = link('/api/v3/labels/4', 'Urgent');
  const category = link('/api/v3/categories/5', 'Docs');
  const prefixed = item => ({ ...item, href: prefix + item.href });
  const source = { id: 16, subject: 'References', _links: {
    targetVersions: [prefixed(first), second], observedInVersions: [prefixed(second)],
    labels: [prefixed(label)], categories: [prefixed(category)], ancestors: [prefixed(ancestor)],
    children: [{ href: '/other/api/v3/work_packages/17' }],
  } };
  const raw = await fetch({ url: 'https://example.test' + prefix, token: 'test-key' }, '7', async url => {
    const { pathname } = new URL(url);
    if (pathname === prefix + '/api/v3/projects/7') return { id: 7, name: 'Source' };
    assert.equal(pathname, prefix + '/api/v3/projects/7/work_packages');
    return { total: 1, _embedded: { elements: [source] } };
  }, ['title']);
  const customFields = parseOpenProject(raw).tasks[0].custom_fields;
  const expected = {
    'OpenProject source target versions': [first, second], 'OpenProject source observed versions': [second],
    'OpenProject source categories': [category], 'OpenProject source labels': [label],
    'OpenProject source ancestors': [ancestor],
  };
  for (const [field, values] of Object.entries(expected)) assert.deepEqual(JSON.parse(customFields[field]), values);
  assert.equal(customFields['OpenProject source children'], undefined);
  const exported = formatters.openproject({ items: [{ cardId: 'card', title: source.subject, customFields }] });
  const roundTrip = parseOpenProject(exported).tasks[0].custom_fields;
  for (const [field, values] of Object.entries(expected)) assert.deepEqual(JSON.parse(roundTrip[field]), values);
  assert.equal(source._links.targetVersions[0].href, prefix + first.href);
});

test('OpenProject API import resolves prefixed status and type links from the matching resources', async () => {
  const { fetch } = await import('../models/lib/apiImport/openproject.js');
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const prefix = '/tracker';
  const self = '/api/v3/work_packages/16';
  const status = '/api/v3/statuses/4';
  const type = '/api/v3/types/5';
  const requests = [];
  const statusRow = { _type: 'Status', id: 4, name: 'Resolved', isClosed: true, _links: { self: { href: prefix + status } } };
  const raw = await fetch({ url: 'https://example.test' + prefix, token: 'test-key' }, '7', async url => {
    const { pathname } = new URL(url);
    requests.push(pathname);
    if (pathname === prefix + '/api/v3/projects/7') return { id: 7, name: 'Source' };
    if (pathname === prefix + '/api/v3/projects/7/work_packages') return { total: 1, _embedded: { elements: [{
      id: 16, subject: 'References', _links: {
        self: { href: prefix + self }, status: { href: prefix + status }, type: { href: 'https://example.test' + prefix + type },
        author: { href: 'https://foreign.example.test/tracker/api/v3/users/9' },
      },
    }] } };
    if (pathname === prefix + status) return statusRow;
    if (pathname === prefix + type) return { _type: 'Type', id: 5, name: 'Task', _links: { self: { href: 'https://example.test' + prefix + type } } };
    if (pathname === prefix + '/api/v3/statuses') return { _type: 'Collection', total: 1, count: 1, _embedded: { elements: [statusRow] } };
    if (pathname === prefix + '/api/v3/time_entries') throw Object.assign(new Error('Unavailable'), { status: 403 });
    assert.fail('Unexpected request: ' + pathname);
  }, ['dates', 'people']);
  const [task] = parseOpenProject(raw).tasks;
  assert.equal(task.column_name, 'Resolved');
  assert.equal(task.due_complete, true);
  assert.deepEqual(task.custom_fields, {
    'OpenProject source work package': self, 'OpenProject work package type': 'Task',
    'OpenProject source type path': type, 'OpenProject work package status': 'Resolved',
    'OpenProject source status path': status,
  });
  assert.ok(requests.every(path => path.startsWith(prefix + '/api/v3/')));
});

test('OpenProject link title lookup checks the returned resource origin and prefix', async () => {
  const { readOpenProjectLinkTitles } = await import('../models/lib/apiImport/openproject.js');
  const base = 'https://example.test/tracker';
  const user = '/api/v3/users/9';
  const workPackage = { id: 8, _links: { author: { href: base + user } } };
  for (const [prefix, title] of [
    [base, 'Example user'], ['https://foreign.example.test/tracker', undefined],
    ['https://example.test/other', undefined],
  ]) {
    const [result] = await readOpenProjectLinkTitles(async path => {
      assert.equal(path, user);
      return { _type: 'User', id: 9, name: 'Example user', _links: { self: { href: prefix + user } } };
    }, [workPackage], ['author'], { servicePath: '/tracker', base });
    assert.equal(result._links.author.href, user);
    assert.equal(result._links.author.title, title);
  }
});

test('OpenProject API import fills untitled links from their matching resources', async () => {
  const { fetch } = await import('../models/lib/apiImport/openproject.js');
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const href = '/api/v3/categories/4';
  const status = '/api/v3/statuses/5';
  const type = '/api/v3/types/6';
  const phase = '/api/v3/project_phases/9';
  const budget = '/api/v3/budgets/10';
  const definition = '/api/v3/project_phase_definitions/11';
  const version = '/api/v3/versions/12';
  const project = '/api/v3/projects/13';
  const author = '/api/v3/users/14';
  const assignee = '/api/v3/groups/15';
  const raw = await fetch({ url: 'https://example.test', token: 'test-key' }, '7', async url => {
    const { pathname } = new URL(url);
    if (pathname.endsWith('/activities_emoji_reactions')) throw Object.assign(new Error('Unavailable'), { status: 404 });
    if (pathname === '/api/v3/projects/7') return { id: 7, name: 'Selected project' };
    if (pathname === '/api/v3/projects/7/work_packages') return { total: 1, _embedded: { elements: [
      { id: 1, subject: 'Task', _links: { category: { href }, status: { href: status }, type: { href: type },
        projectPhase: { href: phase }, budget: { href: budget }, projectPhaseDefinition: { href: definition },
        observedInVersions: [{ href: version }, { href: '/api/v3/versions/16' }, { href: '/api/v3/versions/17' }], project: { href: project },
        author: { href: author }, assignee: { href: assignee } },
      _embedded: { observedInVersions: [{ id: 16, name: 'Embedded release' }],
        targetVersions: [{ id: 17, name: 'Shared release record' }] } },
    ] } };
    if (pathname === '/api/v3/statuses') throw Object.assign(new Error('Unavailable'), { status: 403 });
    const records = {
      [href]: { _type: 'Category', id: 4, name: 'Operations' },
      [status]: { _type: 'Status', id: 5, name: 'In progress' },
      [type]: { _type: 'Type', id: 6, name: 'Task' },
      [phase]: { _type: 'ProjectPhase', id: 9, name: 'Delivery' },
      [budget]: { _type: 'Budget', id: 10, subject: 'Operating budget' },
      [definition]: { _type: 'ProjectPhaseDefinition', id: 11, name: 'Standard delivery' },
      [version]: { _type: 'Version', id: 12, name: 'Previous release' },
      [project]: { _type: 'Project', id: 13, name: 'Operations workspace' },
      [author]: { _type: 'User', id: 14, name: 'Casey' },
      [assignee]: { _type: 'Group', id: 15, name: 'Operations' },
    };
    assert.ok(records[pathname]);
    return { ...records[pathname], _links: { self: { href: pathname === project ? '/api/v3/workspaces/13' : pathname } } };
  }, ['labels', 'custom-fields', 'people']);
  const [task] = parseOpenProject(raw).tasks;
  assert.equal(task.column_name, 'In progress');
  assert.ok(task.tags.includes('Task'));
  assert.deepEqual(task.openProjectCategoryLabels, ['OpenProject category: Operations']);
  assert.deepEqual(task.openProjectPhaseLabels, ['OpenProject phase: Delivery']);
  assert.equal(task.custom_fields['OpenProject budget name'], 'Operating budget');
  assert.equal(task.custom_fields['OpenProject phase definition name'], 'Standard delivery');
  assert.equal(task.custom_fields['OpenProject workspace name'], 'Operations workspace');
  assert.equal(task.custom_fields['OpenProject author name'], 'Casey');
  assert.equal(task.requested_by, 'Casey');
  assert.equal(task.owner_username, 'Operations');
  assert.deepEqual(task.observedVersionLabels, ['observed-in:Previous release', 'observed-in:Embedded release', 'observed-in:Shared release record']);
});

test('OpenProject discovers projects and versions when only workspace routes are available', async () => {
  const { fetch, list, readOpenProjectPlanningCatalog } = await import('../models/lib/apiImport/openproject.js');
  const credentials = { url: 'https://example.test/work', token: 'test-key' };
  const project = { _type: 'Project', id: 7, name: 'Delivery' };
  const page = elements => ({ total: elements.length, _embedded: { elements } });
  const version = { id: 42, name: 'Release' };
  const get = async path => {
    const { pathname } = new URL(path, credentials.url);
    if (pathname.startsWith('/api/v3/projects')) throw Object.assign(new Error('Unavailable'), { status: 410 });
    if (pathname === '/api/v3/workspaces') return page([{ _type: 'Portfolio', id: 6, name: 'Portfolio' }, project]);
    if (pathname === '/api/v3/workspaces/7') return project;
    if (pathname === '/api/v3/workspaces/6') return { _type: 'Portfolio', id: 6, name: 'Portfolio' };
    if (pathname === '/api/v3/workspaces/7/versions') return page([version]);
    if (pathname === '/api/v3/workspaces/7/work_packages' || pathname === '/api/v3/time_entries') return page([]);
    throw new Error('Unexpected request: ' + pathname);
  };
  const request = url => get(url.slice(credentials.url.length));
  assert.deepEqual(await list(credentials, request), [{ id: '7', name: 'Delivery' }]);
  assert.deepEqual((await fetch(credentials, '7', request, ['dates']))._embedded.elements, []);
  await assert.rejects(fetch(credentials, '6', request, ['dates']), /Invalid OpenProject project/);
  assert.deepEqual(await readOpenProjectPlanningCatalog(get, '7', ['releases']),
    { sprints: [], versions: [version], unavailable: [] });
});

test('OpenProject import verifies explicit work package identities before reading details', async () => {
  const { fetch } = await import('../models/lib/apiImport/openproject.js');
  const credentials = { url: 'https://example.test/work', token: 'test-key' };
  const page = row => ({ total: 1, _embedded: { elements: [row] } });
  for (const fields of [
    { _type: 'Project' },
    { _links: { self: { href: '/work/api/v3/work_packages/22' } } },
    { _links: { self: { href: 'https://other.invalid/work/api/v3/work_packages/2' } } },
  ]) {
    const paths = [];
    await assert.rejects(fetch(credentials, '7', async url => {
      const { pathname } = new URL(url);
      paths.push(pathname);
      if (pathname.endsWith('/projects/7')) return { id: 7, name: 'Selected project' };
      return page({ id: 2, subject: 'Task', ...fields });
    }, ['title']), /Invalid OpenProject work package identity/);
    assert.deepEqual(paths, ['/work/api/v3/projects/7', '/work/api/v3/projects/7/work_packages']);
  }
});

test('OpenProject import reads workspace pages when the project collection is unavailable', async () => {
  const { fetch } = await import('../models/lib/apiImport/openproject.js');
  const paths = [];
  const raw = await fetch({ url: 'https://example.test/work', token: 'test-key' }, '7', async url => {
    const { pathname, searchParams } = new URL(url);
    paths.push(pathname);
    if (pathname.endsWith('/projects/7')) return { id: 7, name: 'Selected project' };
    if (pathname.endsWith('/projects/7/work_packages')) throw Object.assign(new Error('Unavailable'), { status: 404 });
    if (pathname.endsWith('/time_entries')) return { total: 0, _embedded: { elements: [] } };
    assert.ok(pathname.endsWith('/workspaces/7/work_packages'));
    const id = Number(searchParams.get('offset'));
    return { total: 2, _embedded: { elements: [{ id, subject: 'Task ' + id }] } };
  }, ['dates']);
  assert.deepEqual(raw._embedded.elements.map(row => row.id), [1, 2]);
  assert.deepEqual(paths, ['/work/api/v3/projects/7', '/work/api/v3/projects/7/work_packages',
    '/work/api/v3/workspaces/7/work_packages', '/work/api/v3/workspaces/7/work_packages', '/work/api/v3/time_entries']);
});

test('OpenProject lists projects and imports all pages of the selected project', async () => {
  const client = await import('../models/lib/apiImport/openproject.js');
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const credentials = { url: 'https://example.test/work', token: 'test-key' };
  const request = async (url, { method, headers }) => {
    const { pathname, searchParams, origin } = new URL(url);
    if (pathname.endsWith('/activities_emoji_reactions')) throw Object.assign(new Error('Unavailable'), { status: 404 });
    assert.equal(origin, 'https://example.test');
    assert.equal(method, 'GET');
    assert.equal(headers.Authorization, 'Basic ' + Buffer.from('apikey:test-key').toString('base64'));
    assert.ok(!url.includes('test-key'));
    if (pathname.endsWith('/projects/1')) return { id: 1, name: 'Selected project' };
    if (pathname.endsWith('/projects/1/versions')) return { total: 1, _embedded: { elements: [
      { id: 19, name: 'Project version', status: 'open' },
    ] } };
    if (pathname.endsWith('/sprints')) throw Object.assign(new Error('Unavailable'), { status: 404 });
    const page = Number(searchParams.get('offset'));
    if (pathname.endsWith('/time_entries')) {
      assert.deepEqual(JSON.parse(searchParams.get('sortBy')), [['id', 'asc']]);
      assert.deepEqual(JSON.parse(searchParams.get('filters'))[0], { project_id: { operator: '=', values: ['1'] } });
      const entity = { href: '/api/v3/work_packages/1' };
      const entries = [
        { id: 1, hours: 'PT1H30M', spentOn: '2026-11-30', comment: { raw: 'Work' }, _links: { entity, user: { title: 'Alice' } } },
        { id: 2, hours: 'PT1H', ongoing: true, _links: { entity } },
        { id: 3, hours: 'PT0S', _links: { entity } },
      ];
      return { total: entries.length, _embedded: { elements: entries } };
    }
    assert.equal(searchParams.get('filters'), '[]');
    if (pathname.endsWith('/activities') || pathname.endsWith('/attachments')) {
      const first = pathname.includes('/work_packages/1/');
      const row = pathname.endsWith('/activities')
        ? { id: 1, _type: 'Activity', comment: { raw: 'Looks good' }, _links: { user: { title: 'Alice' } } }
        : { id: 1, fileName: 'plan.pdf', _links: { downloadLocation: { href: '/api/v3/attachments/1/content' } } };
      return { total: first ? 1 : 0, _embedded: { elements: first ? [row] : [] } };
    }
    return { total: 2, _embedded: { elements: [pathname.endsWith('/projects')
      ? { id: page, name: 'Project ' + page } : { id: page, subject: 'Task ' + page }] } };
  };
  assert.deepEqual(await client.list(credentials, request), [
    { id: '1', name: 'Project 1' }, { id: '2', name: 'Project 2' },
  ]);
  const board = parseOpenProject(await client.fetch(credentials, '1', request));
  assert.equal(board.board.name, 'Selected project');
  assert.equal(board.scrumTransfer.releases[0].name, 'Project version');
  assert.deepEqual(board.scrumLosses, [{ path: '/_embedded/sprints',
    reason: "OpenProject did not provide the complete project sprints catalog." }]);
  assert.deepEqual(board.tasks.map(task => task.title), ['Task 1', 'Task 2']);
  assert.equal(board.tasks[0].spent_hours, 1.5);
  assert.deepEqual(board.tasks[0].worklogs, [{ seconds: 5400, day: '2026-11-30', note: 'Work', author: 'Alice' }]);
  assert.equal(board.tasks[1].worklogs, undefined);
  assert.deepEqual(board.unsupported.map(row => row.reason), [
    'An ongoing OpenProject time entry was skipped.',
    'An OpenProject time entry with an invalid or unsupported duration was skipped.',
  ]);
  assert.deepEqual(board.tasks[0].comments.map(comment => comment.text), ['Looks good']);
  assert.deepEqual(board.tasks[0].attachments, [{ name: 'plan.pdf', path: '/api/v3/attachments/1/content' }]);
  const filtered = parseOpenProject(await client.fetch(credentials, '1', request, ['dates']));
  assert.deepEqual(filtered.tasks[0].comments, []);
  assert.equal(filtered.tasks[0].attachments, undefined);
  assert.equal(filtered.scrumTransfer, undefined);
  assert.equal(filtered.scrumLosses, undefined);
});

test('OpenProject scopes time entries to work package batches and checks the response', async () => {
  const { readOpenProjectTimeEntries } = await import('../models/lib/apiImport/openproject.js');
  const ids = Array.from({ length: 101 }, (_, index) => index + 1);
  const batches = [];
  const response = (id, workPackage) => ({
    total: 1,
    _embedded: { elements: [{ id, _links: { workPackage: { href: `/api/v3/work_packages/${workPackage}` } } }] },
  });
  const all = await readOpenProjectTimeEntries(async path => {
    const { pathname, searchParams } = new URL(path, 'https://example.test');
    assert.equal(pathname, '/api/v3/time_entries');
    assert.deepEqual(JSON.parse(searchParams.get('sortBy')), [['id', 'asc']]);
    const filters = JSON.parse(searchParams.get('filters'));
    const values = filters[2].entity_id.values;
    assert.deepEqual(filters, [
      { project_id: { operator: '=', values: ['7'] } },
      { entity_type: { operator: '=', values: ['WorkPackage'] } },
      { entity_id: { operator: '=', values } },
    ]);
    batches.push(values);
    return response(Number(values[0]), values[0]);
  }, 7, [...ids, 1]);
  assert.deepEqual(batches, [ids.slice(0, 100).map(String), ['101']]);
  assert.deepEqual(all.map(row => row.id), [1, 101]);
  const noRequest = () => assert.fail('Unexpected request');
  assert.deepEqual(await readOpenProjectTimeEntries(noRequest, 7, []), []);
  await assert.rejects(readOpenProjectTimeEntries(noRequest, 7, [undefined]), /Invalid OpenProject work package ID/);
  await assert.rejects(readOpenProjectTimeEntries(async () => response(1, 2), 7, [1]), /Unexpected/);
});

test('OpenProject time entries must reference a work package on the configured service', async () => {
  const { readOpenProjectTimeEntries } = await import('../models/lib/apiImport/openproject.js');
  const base = 'https://openproject.example.test/tracker';
  const workPackage = '/api/v3/work_packages/9';
  const accepted = [workPackage, '/tracker' + workPackage, base + workPackage];
  const rejected = [
    '/other' + workPackage, 'https://other.example.test/tracker' + workPackage,
    '//openproject.example.test/tracker' + workPackage, workPackage + '?other=9',
  ];
  const entries = [...accepted, ...rejected].map((href, index) => ({
    id: index + 1, _links: { entity: { href } },
  }));
  const page = elements => ({ total: elements.length, _embedded: { elements } });
  assert.deepEqual(await readOpenProjectTimeEntries(async () => page(entries), 7, undefined, base),
    entries.slice(0, accepted.length));
  assert.deepEqual(await readOpenProjectTimeEntries(async () => page(entries.slice(0, accepted.length)), 7, [9], base),
    entries.slice(0, accepted.length));
  for (const [prefix, projectId, matches] of [
    [base, 7, true], [base, 8, false], ['https://other.example.test/tracker', 7, false],
  ]) {
    const row = { ...entries[0], _links: { ...entries[0]._links, project: { href: prefix + '/api/v3/workspaces/' + projectId } } };
    assert.deepEqual(await readOpenProjectTimeEntries(async () => page([row]), 7, undefined, base), matches ? [row] : []);
    if (matches) {
      assert.deepEqual(await readOpenProjectTimeEntries(async () => page([row]), 7, [9], base), [row]);
    } else {
      await assert.rejects(readOpenProjectTimeEntries(async () => page([row]), 7, [9], base),
        /Unexpected or repeated OpenProject time entry/);
    }
  }
  for (const entry of entries.slice(accepted.length)) {
    await assert.rejects(readOpenProjectTimeEntries(async () => page([entry]), 7, [9], base),
      /Unexpected or repeated OpenProject time entry/);
  }
});

test('OpenProject Sync keeps the newest 500 valid entries without failing other cards', async () => {
  const { openProjectTimeEntriesByPackage } = await import('../models/lib/externalParsers.js');
  const make = (id, spentOn, workPackage = 1) => ({
    id, spentOn, hours: 'PT1H', _links: { entity: { href: `/api/v3/work_packages/${workPackage}` } },
  });
  const entries = Array.from({ length: 501 }, (_, index) => make(index + 1, '2026-11-19'));
  entries.push(make(502, '2026-11-20'), { ...make(503, '2026-11-21'), ongoing: true },
    make(504, '2026-11-19', 2));
  const result = openProjectTimeEntriesByPackage(entries, [{ externalId: '1' }, { externalId: '2' }]);
  const first = result.get('1');
  assert.equal(first.omitted, 2);
  assert.equal(first.entries.length, 500);
  assert.deepEqual(first.entries.slice(0, 2).map(row => row.id), ['502', '501']);
  assert.equal(first.entries.at(-1).id, '3');
  assert.deepEqual(result.get('2'), { omitted: 0, entries: [{ id: '504', hours: 1, date: '2026-11-19' }] });
});

test('OpenProject reports unavailable time entries and keeps importing work packages', async () => {
  const { fetch, readOpenProjectTimeEntries } = await import('../models/lib/apiImport/openproject.js');
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const forbidden = () => { throw Object.assign(new Error('Forbidden'), { status: 403 }); };
  const repeatedPage = () => ({ total: 2, _embedded: { elements: [{
    id: 1, hours: 'PT1H', _links: { entity: { href: '/api/v3/work_packages/17' } },
  }] } });
  for (const readTimeEntries of [forbidden, repeatedPage]) {
    const request = async url => {
      const { pathname } = new URL(url);
      if (pathname.endsWith('/time_entries')) return readTimeEntries();
      if (pathname.endsWith('/projects/1')) return { id: 1, name: 'Project' };
      return { total: 1, _embedded: { elements: [{ id: 17, subject: 'Task', spentTime: 'PT2H' }] } };
    };
    const board = parseOpenProject(await fetch({ url: 'https://example.test', token: 'fixture' }, '1', request, ['dates']));
    assert.equal(board.tasks[0].spent_hours, 2);
    assert.equal(board.tasks[0].worklogs, undefined);
    assert.deepEqual(board.warnings, [{
      path: '/_embedded/timeEntries', reason: 'OpenProject did not provide the complete project time entry collection.',
    }]);
  }
  await assert.rejects(readOpenProjectTimeEntries(async () => repeatedPage(), '1', ['17']),
    /Invalid or repeated OpenProject item/);
});

test('OpenProject import reports skipped time entries without dropping valid ones', async () => {
  const { fetch } = await import('../models/lib/apiImport/openproject.js');
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const { pruneImportDocument } = await import('../models/lib/importParts.js');
  const project = href => ({ href });
  const entity = { href: '/api/v3/work_packages/17' };
  const entry = (id, links) => ({ id, hours: 'PT1H', _links: { entity, ...links } });
  const page = elements => ({ total: elements.length, _embedded: { elements } });
  const request = async address => {
    const { pathname } = new URL(address);
    if (pathname === '/tracker/api/v3/projects/1') return { id: 1, name: 'Project' };
    if (pathname === '/tracker/api/v3/projects/1/work_packages') return page([
      { id: 17, subject: 'Task' },
      { id: 18, subject: 'Complete response has no logs', spentTime: 'PT2H',
        _embedded: { timeEntries: [{ id: 8, hours: 'PT1H' }] } },
    ]);
    assert.equal(pathname, '/tracker/api/v3/time_entries');
    return page([
      entry(1, { project: project('/tracker/api/v3/projects/1') }),
      entry(2, { project: project('/tracker/api/v3/projects/2') }),
      entry(3, { entity: { href: 'https://foreign.example.test/tracker/api/v3/work_packages/17' } }),
      entry(4, { entity: { href: '/api/v3/work_packages/99' } }),
    ]);
  };
  const doc = await fetch({ url: 'https://example.test/tracker', token: 'fixture' }, '1', request, ['dates']);
  const parsed = parseOpenProject(doc);
  assert.deepEqual(parsed.tasks[0].worklogs, [{ seconds: 3600, day: undefined, author: undefined, note: undefined }]);
  assert.equal(parsed.tasks[1].worklogs, undefined);
  assert.equal(parsed.tasks[1].spent_hours, 2);
  assert.match(parsed.warnings[0].reason, /Skipped 3 OpenProject time entry records/);
  assert.deepEqual(parseOpenProject(doc, ['title']).warnings, []);
  assert.equal(pruneImportDocument(structuredClone(doc), ['title'], 'openproject').timeEntriesSkipped, undefined);
});

test('OpenProject rejects path input and duplicate or incomplete pages', async () => {
  const client = await import('../models/lib/apiImport/openproject.js');
  const credentials = { url: 'https://example.test', token: 'test-key' };
  await assert.rejects(client.fetch(credentials, '../1', () => assert.fail('Unexpected request')), /Choose/);
  await assert.rejects(client.list(credentials, async () => ({ total: 2, _embedded: { elements: [{ id: 1 }] } })), /repeated/);
  await assert.rejects(client.list(credentials, async () => ({ total: 2, _embedded: { elements: [] } })), /Incomplete/);
  await assert.rejects(client.list(credentials, async () => ({
    total: 0, _embedded: { elements: [] }, _links: { nextByOffset: { href: '/api/v3/projects?offset=2' } },
  })), /Incomplete/);
});

test('OpenProject import checks collection offsets and reported row counts', async () => {
  const { fetch } = await import('../models/lib/apiImport/openproject.js');
  const credentials = { url: 'https://example.test', token: 'test-key' };
  const importProject = override => fetch(credentials, '1', async url => {
    const { pathname, searchParams } = new URL(url);
    if (pathname === '/api/v3/projects/1') return { id: 1, name: 'Project' };
    assert.equal(pathname, '/api/v3/projects/1/work_packages');
    const offset = Number(searchParams.get('offset'));
    return { offset, count: 1, total: 2, _embedded: { elements: [{ id: offset }] },
      ...(offset === 2 ? override : {}) };
  }, ['description']);
  assert.deepEqual((await importProject({}))._embedded.elements.map(row => row.id), [1, 2]);
  await assert.rejects(importProject({ offset: 1 }), /Invalid OpenProject collection/);
  await assert.rejects(importProject({ count: 2 }), /Invalid OpenProject collection/);
  await assert.rejects(importProject({
    _links: { nextByOffset: { href: '/api/v3/projects/1/work_packages?offset=3' } },
  }), /Incomplete OpenProject collection/);
});

test('OpenProject JSON round-trips dated worklogs and preserves adjusted card totals', async () => {
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const timeEntries = [{ date: '2026-11-30', hours: 1.5, author: 'Alice', note: 'Work' }];
  const result = formatters.openproject({ items: [
    { cardId: '1', title: 'Normal', spentTime: 2, timeEntries },
    { cardId: '2', title: 'Adjusted', spentTime: 1, timeEntries },
  ] });
  const [normal, adjusted] = parseOpenProject(result).tasks;
  assert.equal(normal.spent_hours, 2);
  assert.deepEqual(normal.worklogs, [{ seconds: 5400, day: '2026-11-30', author: 'Alice', note: 'Work' }]);
  assert.equal(adjusted.spent_hours, 1);
  assert.equal(adjusted.worklogs, undefined);
});

test('OpenProject uses one schema request per work package type and preserves named fields', async () => {
  const client = await import('../models/lib/apiImport/openproject.js');
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const credentials = { url: 'https://example.test/work', token: 'test-key' };
  let schemaRequests = 0;
  const request = async url => {
    const { origin, pathname } = new URL(url);
    if (pathname.endsWith('/activities_emoji_reactions')) throw Object.assign(new Error('Unavailable'), { status: 404 });
    assert.equal(origin, 'https://example.test');
    if (pathname.endsWith('/projects/1')) return { id: 1, name: 'Project' };
    if (pathname.endsWith('/work_packages')) return { total: 5, _embedded: { schemas: [{
      _links: { self: { href: 'https://other.test/work/api/v3/work_packages/schemas/1-2' } },
      customField7: { name: 'Other server field', type: 'Integer' },
    }], elements: [1, 2, 3, 4, 5].map(id => ({
      ...(id === 1 ? { _embedded: { schema: {
        _links: { self: { href: '/work/api/v3/work_packages/schemas/1-3' } },
        customField7: { name: 'Other type field', type: 'Integer' },
      } } } : {}),
      id, customField7: id === 3 ? '2028-02-29' : id * 2,
      _links: { schema: { href: `https://ignored.test/api/v3/work_packages/schemas/1-${Math.max(id, 2)}` } },
    })) } };
    if (pathname.endsWith('/schemas/1-2')) {
      schemaRequests += 1;
      return { customField7: { name: 'Effort', type: 'Integer' } };
    }
    if (pathname.endsWith('/schemas/1-3')) {
      schemaRequests += 1;
      return { customField7: { name: 'Review date', type: 'Date' } };
    }
    if (pathname.endsWith('/schemas/1-4')) {
      schemaRequests += 1;
      throw Object.assign(new Error('Forbidden'), { status: 403 });
    }
    if (pathname.endsWith('/schemas/1-5')) {
      schemaRequests += 1;
      return { _links: { self: { href: '/work/api/v3/work_packages/schemas/1-3' } },
        customField7: { name: 'Wrong response field', type: 'Integer' } };
    }
    if (pathname.endsWith('/time_entries')) return { total: 0, _embedded: { elements: [] } };
    assert.fail(pathname);
  };
  const result = await client.fetch(credentials, '1', request, ['custom-fields']);
  const tasks = parseOpenProject(result).tasks;
  assert.deepEqual(tasks.map(task => task.custom_fields), [
    { Effort: 2 }, { Effort: 4 }, { 'Review date': '2028-02-29' }, { customField7: 8 }, { customField7: 10 },
  ]);
  assert.deepEqual(tasks[2].custom_field_types, { 'Review date': 'openProjectDate' });
  assert.equal(schemaRequests, 4);
  await client.fetch(credentials, '1', request, ['dates']);
  assert.equal(schemaRequests, 4);
});

test('OpenProject resolves priority and category names for custom-fields-only API import', async () => {
  const { fetch } = await import('../models/lib/apiImport/openproject.js');
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const credentials = { url: 'https://example.test/work', token: 'test-key' };
  const names = new Map([
    ['/api/v3/priorities/2', { id: 2, _type: 'Priority', name: 'Urgent' }],
    ['/api/v3/categories/4', { id: 4, _type: 'Category', name: 'Operations' }],
  ]);
  const requests = [];
  const request = async url => {
    const path = new URL(url).pathname.replace(/^[/]work/, '');
    if (path === '/api/v3/projects/1') return { id: 1, name: 'Project' };
    if (path.endsWith('/work_packages')) return { total: 1, _embedded: { elements: [{
      id: 1, subject: 'Task', _links: { priority: { href: '/api/v3/priorities/2' },
        categories: [{ href: '/api/v3/categories/4' }] },
    }] } };
    if (names.has(path)) {
      requests.push(path);
      return { ...names.get(path), _links: { self: { href: path } } };
    }
    throw Object.assign(new Error('Unavailable'), { status: 404 });
  };
  const fields = ['custom-fields'];
  const [task] = parseOpenProject(await fetch(credentials, '1', request, fields), fields).tasks;
  assert.equal(task.custom_fields['OpenProject work package priority'], 'Urgent');
  assert.deepEqual(JSON.parse(task.custom_fields['OpenProject source categories']),
    [{ href: '/api/v3/categories/4', title: 'Operations' }]);
  assert.deepEqual(task.tags, []);
  assert.deepEqual(requests.sort(), [...names.keys()].sort());
});

test('OpenProject field selection filters embedded data from an export before parsing', async () => {
  const { pruneImportDocument } = await import('../models/lib/importParts.js');
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const doc = { _embedded: { schemas: [{ customField7: { name: 'Effort' } }], elements: [{
    id: 1, subject: 'Task', customField7: 3, customComment7: 'Review reason', duration: 'P2D', spentTime: 'PT1H', dueDate: '2026-11-30',
    description: { raw: 'Issue text' },
    updatedAt: '2026-11-29T12:00:00Z', derivedStartDate: '2026-11-28',
    derivedEstimatedTime: 'PT2H', derivedPercentageDone: 50, scheduleManually: false, readonly: true,
    _links: {
      customField8: { title: 'Option' }, assignee: { title: 'Source assignee' },
      responsible: { title: 'Source responsible' }, author: { title: 'Source author' },
      parent: { href: '/api/v3/work_packages/22', displayId: 'ROOT-22' },
    },
    _embedded: { activities: [{ comment: { raw: 'Note' } }],
      attachments: [{ _links: { downloadLocation: { href: '/api/v3/attachments/1/content' } } }] },
  }] } };
  const [task] = parseOpenProject(pruneImportDocument(structuredClone(doc), ['labels'], 'openproject')).tasks;
  assert.equal(task.title, 'Task');
  assert.equal(task.description, '');
  assert.equal(task.parent_ref, undefined);
  const [descriptionOnly] = parseOpenProject(pruneImportDocument(structuredClone(doc), ['description'], 'openproject')).tasks;
  assert.equal(descriptionOnly.description, 'Issue text');
  const [subtasks] = parseOpenProject(pruneImportDocument(structuredClone(doc), ['subtasks'], 'openproject')).tasks;
  assert.equal(subtasks.parent_ref, '22');
  assert.equal(subtasks.custom_fields['OpenProject source parent identifier'], undefined);
  assert.deepEqual(task.comments, []);
  assert.equal(task.attachments, undefined);
  assert.deepEqual(task.custom_fields, {});
  assert.equal(task.spent_hours, undefined);
  assert.equal(task.date_due, undefined);
  assert.equal(task.date_modified, undefined);
  assert.equal(task.owner_username, undefined);
  assert.deepEqual(task.assignees, []);
  assert.equal(task.requested_by, undefined);
  const [people] = parseOpenProject(pruneImportDocument(structuredClone(doc), ['people'], 'openproject')).tasks;
  assert.equal(people.owner_username, 'Source assignee');
  assert.deepEqual(people.assignees, ['Source responsible']);
  assert.equal(people.requested_by, 'Source author');
  const [dates] = parseOpenProject(pruneImportDocument(structuredClone(doc), ['dates'], 'openproject')).tasks;
  assert.equal(dates.date_modified, '2026-11-29T12:00:00Z');
  assert.deepEqual(dates.custom_fields, { 'OpenProject last updated': dates.date_modified });
  const [custom] = parseOpenProject(pruneImportDocument(structuredClone(doc), ['custom-fields'], 'openproject')).tasks;
  assert.equal(custom.date_modified, undefined);
  assert.equal(custom.custom_fields.customComment7, 'Review reason');
  assert.equal(custom.parent_ref, undefined);
  assert.equal(custom.custom_fields['OpenProject source parent identifier'], 'ROOT-22');
  assert.equal(custom.custom_fields['Derived start date'], '2026-11-28');
  assert.equal(custom.custom_fields['Total estimated time (hours)'], 2);
  assert.equal(custom.custom_fields['Total progress (%)'], 50);
  assert.equal(custom.custom_fields['OpenProject manual scheduling'], false);
  assert.equal(custom.custom_fields['OpenProject read-only status'], true);
  const [full] = parseOpenProject(pruneImportDocument(doc, [], 'openproject')).tasks;
  assert.equal(full.custom_fields.Effort, 3);
  assert.equal(full.custom_fields['OpenProject scheduled duration'], 'P2D');
  assert.equal(full.spent_hours, 1);
});

test('OpenProject schema dates and choices become native WeKan custom fields', async () => {
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const { planImportedCustomFields, importedCustomFieldValues } = await import('../models/lib/importedTaskPlan.js');
  const result = parseOpenProject({ _embedded: {
    schemas: [{ customField1: { name: 'Review date', type: 'Date' },
      customField2: { name: 'Risk', type: 'CustomOption' }, customField3: { name: 'Tools', type: '[]CustomOption' } }],
    elements: [{ id: 1, customField1: '2026-11-30', _links: {
      customField2: { title: 'High' }, customField3: [{ title: 'One' }, { title: 'Two' }],
    } }],
  } });
  const { fields } = planImportedCustomFields(result.tasks);
  assert.deepEqual(fields.map(({ name, type }) => [name, type]), [
    ['Review date', 'date'], ['Risk', 'dropdown'], ['Tools', 'dropdownMultiSelect'],
  ]);
  assert.deepEqual(importedCustomFieldValues(result.tasks[0], fields).map(({ value }) => value),
    [new Date('2026-11-30T00:00:00Z'), '1', ['1', '2']]);
});

test('OpenProject exports and imports typed fields, including a comma in a choice', async () => {
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const item = { cardId: '1', title: 'Task',
    customFields: { Date: new Date('2026-11-30T10:00:00Z'), Priority: 'High', Places: ['Paris, France', 'Helsinki'] },
    customFieldTypes: { Date: 'date', Priority: 'dropdown', Places: 'dropdownMultiSelect' } };
  const doc = JSON.parse(JSON.stringify(formatters.openproject({ items: [item] })));
  const [task] = parseOpenProject(doc).tasks;
  assert.deepEqual(task.custom_fields, { ...item.customFields, Date: '2026-11-30T10:00:00.000Z' });
  assert.deepEqual(task.custom_field_types, { ...item.customFieldTypes, Date: 'DateTime' });
});

test('OpenProject fetches advertised relations and watchers from the configured instance', async () => {
  const client = await import('../models/lib/apiImport/openproject.js');
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const calls = [];
  let relationsForbidden = false;
  let malformedRelation = false;
  let malformedPage = false;
  let malformedWatchers = false;
  const reverse = { id: 2, type: 'duplicates', _links: {
    from: { href: '/api/v3/work_packages/2' }, to: { href: '/api/v3/work_packages/1' },
  } };
  const request = async url => {
    const { origin, pathname, searchParams } = new URL(url);
    assert.equal(origin, 'https://example.test');
    calls.push(pathname);
    const page = elements => ({ total: elements.length, _embedded: { elements } });
    if (pathname.endsWith('/projects/1')) return { id: 1, name: 'Project' };
    if (pathname.endsWith('/work_packages')) return page([{ id: 1, _links: {
      relations: { href: '/api/v3/work_packages/1/relations' },
      watchers: { href: 'https://ignored.test/api/v3/work_packages/1/watchers' },
    } }, { id: 2, _links: { relations: { href: '/api/v3/work_packages/2/relations' } },
      _embedded: { relations: [reverse] } }]);
    if (pathname === '/api/v3/relations') {
      if (malformedPage) return { count: 2, ...page([]) };
      if (relationsForbidden) throw Object.assign(new Error('Forbidden'), { status: 403 });
      assert.deepEqual(JSON.parse(searchParams.get('filters')), [{ from: { operator: '=', values: ['1'] } }]);
      return page([{ id: 1, type: 'blocks', _links: {
        from: { href: '/api/v3/work_packages/1' }, to: { href: '/api/v3/work_packages/2' },
      } }, ...(malformedRelation ? [{ ...reverse, _links: { ...reverse._links,
        from: { href: '/api/v3/work_packages/1' }, self: { href: '/api/v3/relations/3' },
      } }] : [])]);
    }
    if (pathname.endsWith('/watchers')) return malformedWatchers ? { count: 2, ...page([]) } : page([{ id: 1, name: 'Alice' }]);
    assert.fail(pathname);
  };
  const credentials = { url: 'https://example.test', token: 'fixture' };
  const result = parseOpenProject(await client.fetch(credentials, '1', request, ['dependencies', 'people']));
  assert.deepEqual(result.tasks[0].dependencies, [{ ref: '2', type: 'blocks' }]);
  assert.deepEqual(result.tasks[0].watchers, ['Alice']);
  assert.deepEqual(result.tasks[1].dependencies, [{ ref: '1', type: 'duplicates' }]);
  assert.equal(calls.filter(path => /\/(watchers|relations)$/.test(path)).length, 2);
  const filtered = parseOpenProject(await client.fetch(credentials, '1', request, ['labels']));
  assert.deepEqual(filtered.tasks[0].dependencies, []);
  assert.equal(filtered.tasks[0].watchers, undefined);
  assert.equal(calls.filter(path => path === '/api/v3/relations').length, 1);
  relationsForbidden = true;
  const partial = parseOpenProject(await client.fetch(credentials, '1', request, ['dependencies', 'people']));
  assert.deepEqual(partial.tasks[0].dependencies, []);
  assert.deepEqual(partial.tasks[1].dependencies, [{ ref: '1', type: 'duplicates' }]);
  assert.deepEqual(partial.tasks[0].watchers, ['Alice']);
  assert.deepEqual(partial.warnings, [{
    path: '/_embedded/elements/0/_embedded/relations',
    reason: 'OpenProject did not provide all work package relations.',
  }]);
  relationsForbidden = false;
  malformedRelation = true;
  const mixed = parseOpenProject(await client.fetch(credentials, '1', request, ['dependencies', 'people']));
  assert.deepEqual(mixed.tasks[0].dependencies, [{ ref: '2', type: 'blocks' }]);
  assert.deepEqual(mixed.tasks[1].dependencies, [{ ref: '1', type: 'duplicates' }]);
  assert.deepEqual(mixed.warnings, partial.warnings);
  malformedPage = true;
  const unavailable = parseOpenProject(await client.fetch(credentials, '1', request, ['dependencies', 'people']));
  assert.deepEqual(unavailable.tasks[1].dependencies, [{ ref: '1', type: 'duplicates' }]);
  assert.deepEqual(unavailable.tasks[0].watchers, ['Alice']);
  assert.deepEqual(unavailable.warnings, partial.warnings);
  malformedPage = false;
  malformedRelation = false;
  malformedWatchers = true;
  const watchersMissing = parseOpenProject(await client.fetch(credentials, '1', request, ['dependencies', 'people']));
  assert.deepEqual(watchersMissing.tasks[0].dependencies, [{ ref: '2', type: 'blocks' }]);
  assert.equal(watchersMissing.tasks[0].watchers, undefined);
  assert.deepEqual(watchersMissing.warnings, [{
    path: '/_embedded/elements/0/_embedded/watchers',
    reason: 'OpenProject did not provide all work package watchers.',
  }]);
});

test('OpenProject retains fetched relation records with the configured installation prefix', async () => {
  const { readOpenProjectRelations } = await import('../models/lib/apiImport/openproject.js');
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const source = [{ id: 1, subject: 'Source' }];
  const relation = { id: 2, type: 'blocks', description: 'Wait for review', _links: {
    from: { href: '/tracker/api/v3/work_packages/1' },
    to: { href: '/tracker/api/v3/work_packages/3' },
  } };
  const page = row => ({ total: 1, _embedded: { elements: [row] } });
  const result = await readOpenProjectRelations(async url => {
    assert.match(url, /^\/api\/v3\/relations\?/);
    return page(relation);
  }, source, { servicePath: '/tracker' });
  const [task] = parseOpenProject(result).tasks;
  assert.deepEqual(task.dependencies, [{ ref: '3', type: 'blocks' }]);
  assert.deepEqual(JSON.parse(task.custom_fields['OpenProject source relation records']), [{
    ...relation, _links: {
      from: { href: '/api/v3/work_packages/1' },
      to: { href: '/api/v3/work_packages/3' },
    },
  }]);
  assert.equal(relation._links.from.href, '/tracker/api/v3/work_packages/1');
  const origin = 'https://projects.example.test';
  const base = origin + '/tracker';
  const absolute = { ...relation, _links: {
    from: { href: origin + relation._links.from.href }, to: { href: origin + relation._links.to.href },
  } };
  const absoluteResult = await readOpenProjectRelations(async () => page(absolute), source, { base });
  assert.deepEqual(absoluteResult, result);
  await assert.rejects(() => readOpenProjectRelations(async () => page({
    ...absolute, _links: { ...absolute._links, to: { href: 'https://foreign.example.test' + relation._links.to.href } },
  }), source, { base }), /Invalid OpenProject work package relation/);
  const denied = await readOpenProjectRelations(async () => {
    throw Object.assign(new Error('Forbidden'), { status: 403 });
  }, result, { optional: true, servicePath: '/tracker' });
  assert.equal(parseOpenProject(denied).tasks[0].custom_fields?.['OpenProject source relation records'], undefined);
  const empty = await readOpenProjectRelations(async () => ({
    total: 0, _embedded: { elements: [] },
  }), denied, { optional: true, servicePath: '/tracker' });
  assert.equal(parseOpenProject(empty).tasks[0].custom_fields['OpenProject source relation records'], '[]');
  await assert.rejects(() => readOpenProjectRelations(async () => page({
    ...relation, _links: { ...relation._links, to: { href: '/other/api/v3/work_packages/3' } },
  }), source, { servicePath: '/tracker' }), /Invalid OpenProject work package relation/);
});

test('OpenProject imports embedded relation metadata from a subpath installation', async () => {
  const { fetch } = await import('../models/lib/apiImport/openproject.js');
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const relation = { id: 2, type: 'blocks', description: 'Wait for review', _links: {
    from: { href: '/tracker/api/v3/work_packages/1' },
    to: { href: '/tracker/api/v3/work_packages/3' },
  } };
  const absolute = { ...relation, _links: Object.fromEntries(Object.entries(relation._links)
    .map(([key, { href }]) => [key, { href: 'https://example.test' + href }])) };
  const foreign = { ...relation, _links: { ...relation._links, to: { href: 'https://foreign.example.test' + relation._links.to.href } } };
  const page = elements => ({ total: elements.length, _embedded: { elements } });
  const partial = { total: 2, _embedded: { elements: [relation] } };
  for (const relations of [[relation], [absolute], [foreign], { total: 1, elements: [relation] }, page([relation]), partial]) {
    let checkedFullCollection = false;
    const raw = await fetch({ url: 'https://example.test/tracker', token: 'fixture' }, '5', async url => {
      const { pathname } = new URL(url);
      if (pathname === '/tracker/api/v3/projects/5') return { id: 5, name: 'Project' };
      if (pathname === '/tracker/api/v3/relations') {
        checkedFullCollection = true;
        throw Object.assign(new Error('Forbidden'), { status: 403 });
      }
      assert.equal(pathname, '/tracker/api/v3/projects/5/work_packages');
      return page([{ id: 1, subject: 'Source', _embedded: { relations },
        _links: { relations: { href: '/tracker/api/v3/work_packages/1/relations' } } }]);
    }, ['dependencies']);
    const { tasks: [task], warnings } = parseOpenProject(raw);
    if (relations[0] === foreign) {
      assert.equal(checkedFullCollection, true);
      assert.deepEqual(task.dependencies, []);
      assert.equal(task.custom_fields?.['OpenProject source relation records'], undefined);
      assert.match(warnings[0].reason, /did not provide all work package relations/);
      continue;
    }
    assert.deepEqual(task.dependencies, [{ ref: '3', type: 'blocks' }]);
    assert.equal(checkedFullCollection, relations === partial);
    if (relations === partial) {
      assert.equal(raw._embedded.elements[0]._embedded.relations._embedded.elements[0]._links.from.href,
        '/api/v3/work_packages/1');
      assert.equal(task.custom_fields['OpenProject source relation records'], undefined);
      assert.deepEqual(warnings, [{
        path: '/_embedded/elements/0/_embedded/relations',
        reason: 'OpenProject did not provide all work package relations.',
      }]);
      continue;
    }
    assert.deepEqual(warnings, []);
    assert.deepEqual(JSON.parse(task.custom_fields['OpenProject source relation records']), [{
      ...relation, _links: {
        from: { href: '/api/v3/work_packages/1' },
        to: { href: '/api/v3/work_packages/3' },
      },
    }]);
  }
  assert.equal(relation._links.from.href, '/tracker/api/v3/work_packages/1');
});

test('OpenProject keeps time with an invalid calendar date as undated', async () => {
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const board = parseOpenProject({ _embedded: { elements: [{
    id: 1, subject: 'Older time', _embedded: { timeEntries: [{ hours: 'PT2H', spentOn: '2028-02-30' }] },
  }] } });
  assert.equal(board.tasks[0].worklogs[0].seconds, 7200);
  assert.equal(board.tasks[0].worklogs[0].day, undefined);
  assert.equal(board.warnings[0].reason, 'An invalid OpenProject time entry date was omitted.');
  assert.deepEqual(board.unsupported, []);
});

test('OpenProject API import resolves shared sprint and version links using the configured instance', async () => {
  const client = await import('../models/lib/apiImport/openproject.js');
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const paths = [];
  const request = async url => {
    const { origin, pathname } = new URL(url);
    assert.equal(origin, 'https://example.test');
    paths.push(pathname);
    if (pathname.endsWith('/projects/1')) return { id: 1, name: 'Planning' };
    if (pathname.endsWith('/work_packages')) return { total: 2, _embedded: { elements: [1, 2].map(id => ({
      id, _links: { version: { href: 'https://ignored.test/api/v3/versions/2' }, sprint: { href: '/api/v3/sprints/3' } },
    })) } };
    if (pathname.endsWith('/projects/1/versions')) return { total: 1, _embedded: { elements: [
      { id: 8, name: 'Unassigned version', status: 'open' },
    ] } };
    if (pathname.endsWith('/projects/1/sprints')) return { total: 2, _embedded: { elements: [
      { id: 9, name: 'Unassigned sprint', _links: { definingWorkspace: { href: '/api/v3/projects/1' } } },
      { id: 10, name: 'Shared unassigned sprint', _links: { definingWorkspace: { href: '/api/v3/projects/2' } } },
    ] } };
    if (pathname.endsWith('/versions/2')) return { id: 2, name: 'Release', status: 'open', endDate: '2026-12-20' };
    if (pathname.endsWith('/sprints/3')) return { id: 3, name: 'Sprint', startDate: '2026-12-01',
      finishDate: '2026-12-12', _links: { status: { href: 'urn:openproject-org:api:v3:sprints:status:in_planning' } } };
    assert.fail(pathname);
  };
  const result = await client.fetch({ url: 'https://example.test', token: 'fixture' }, '1', request, ['scrum']);
  const { sprints, releases, cards } = parseOpenProject(result).scrumTransfer;
  assert.deepEqual(sprints.map(sprint => sprint.name), ['Sprint', 'Unassigned sprint', 'Shared unassigned sprint']);
  assert.deepEqual(releases.map(release => release.name), ['Release', 'Unassigned version']);
  assert.equal(cards.length, 2);
  assert.ok(cards.every(card => card.scrum.sprintId && card.scrum.releaseId));
  assert.equal(paths.filter(path => path.endsWith('/sprints/3')).length, 1);
  assert.equal(paths.filter(path => path.endsWith('/versions/2')).length, 1);

  const readIncomplete = async url => {
    const { pathname, searchParams } = new URL(url);
    if (!pathname.endsWith('/projects/1/sprints')) return request(url);
    return { total: 2, _embedded: { elements: [{ id: 9, name: 'Partial sprint' }] },
      offset: Number(searchParams.get('offset')) };
  };
  const partial = parseOpenProject(await client.fetch({ url: 'https://example.test', token: 'fixture' },
    '1', readIncomplete, ['scrum']));
  assert.deepEqual(partial.scrumTransfer.sprints.map(sprint => sprint.name), ['Sprint']);
  assert.deepEqual(partial.scrumTransfer.releases.map(release => release.name), ['Release', 'Unassigned version']);
  assert.equal(partial.scrumTransfer.cards.length, 2);
  assert.deepEqual(partial.scrumLosses, [{
    path: '/_embedded/sprints', reason: 'OpenProject did not provide the complete project sprints catalog.',
  }]);
  await assert.rejects(client.readOpenProjectPlanningCatalog(path =>
    readIncomplete(new URL(path, 'https://example.test')), '1', ['sprint']), /Invalid or repeated OpenProject item/);
});

test('OpenProject disambiguates custom fields with the same display name', async () => {
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const schema = (key, type) => ({ [key]: { name: 'Review', type } });
  const doc = { _embedded: { elements: [
    { id: 1, subject: 'Numeric', customField7: 3, _embedded: { schema: schema('customField7', 'Integer') } },
    { id: 2, subject: 'Date', customField8: '2028-02-29', _embedded: { schema: schema('customField8', 'Date') } },
  ] } };
  const [numeric, date] = parseOpenProject(doc).tasks;
  assert.deepEqual(numeric.custom_fields, { 'Review (customField7)': 3 });
  assert.deepEqual(date.custom_fields, { 'Review (customField8)': '2028-02-29' });
  assert.deepEqual(date.custom_field_types, { 'Review (customField8)': 'openProjectDate' });
});

test('OpenProject linked custom fields keep individual user and version choices through JSON', async () => {
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const { importedCustomFieldValues, planImportedCustomFields } = await import('../models/lib/importedTaskPlan.js');
  const source = { _embedded: {
    schemas: [{ customField1: { name: 'Reviewers', type: '[]User' }, customField2: { name: 'Affected versions', type: '[]Version' } }],
    elements: [{ id: 1, subject: 'Task', _links: {
      customField1: [{ href: '/api/v3/users/1', title: 'Doe, Jane' }, { href: '/api/v3/users/2', title: 'Taylor' }],
      customField2: [{ href: '/api/v3/versions/1', title: '1.0, beta' }, { href: '/api/v3/versions/2', title: '2.0' }],
    } }],
  } };
  const [task] = parseOpenProject(source).tasks;
  assert.deepEqual(task.custom_fields, { Reviewers: ['Doe, Jane', 'Taylor'], 'Affected versions': ['1.0, beta', '2.0'] });
  assert.deepEqual(task.custom_field_types, { Reviewers: 'dropdownMultiSelect', 'Affected versions': 'dropdownMultiSelect' });
  const { fields } = planImportedCustomFields([task]);
  assert.deepEqual(fields.find(field => field.name === 'Affected versions').settings.dropdownItems.map(item => item.openProjectHref),
    ['/api/v3/versions/1', '/api/v3/versions/2']);
  const duplicate = parseOpenProject({ ...source, _embedded: { ...source._embedded, elements: [{ id: 2, _links: {
    customField1: [{ href: '/api/v3/users/9', title: 'Doe, Jane' }],
  } }] } }).tasks[0];
  const sharedFields = planImportedCustomFields([task, duplicate]).fields;
  const reviewers = sharedFields.find(field => field.name === 'Reviewers');
  assert.deepEqual(reviewers.settings.dropdownItems.filter(item => item.name === 'Doe, Jane').map(item => item.openProjectHref),
    ['/api/v3/users/1', '/api/v3/users/9']);
  assert.deepEqual(importedCustomFieldValues(task, sharedFields).find(field => field.name === 'Reviewers').value, ['1', '2']);
  assert.deepEqual(importedCustomFieldValues(duplicate, sharedFields), [{ name: 'Reviewers', value: ['3'] }]);
  const doc = formatters.openproject({ items: [{ cardId: 'card', title: 'Task',
    customFields: task.custom_fields, customFieldTypes: task.custom_field_types,
    openProjectChoiceLinks: task.custom_field_choice_links }] });
  assert.equal(doc._embedded.schemas[0].customField1.type, '[]User');
  assert.equal(doc._embedded.schemas[0].customField2.type, '[]Version');
  assert.deepEqual(parseOpenProject(doc).tasks[0].custom_fields, task.custom_fields);
  assert.deepEqual(parseOpenProject(doc).tasks[0].custom_field_choice_links, task.custom_field_choice_links);
});

test('OpenProject single linked fields keep version references and ignore unrelated link paths', async () => {
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const { planImportedCustomFields } = await import('../models/lib/importedTaskPlan.js');
  const [task] = parseOpenProject({ _embedded: {
    schemas: [{ customField1: { name: 'Release train', type: 'Version' } }],
    elements: [{ id: 1, subject: 'Task', _links: {
      customField1: { title: 'Winter', href: '/api/v3/versions/3' },
      customField2: { title: 'Guide', href: 'https://example.test/guide' },
    } }],
  } }).tasks;
  assert.deepEqual(planImportedCustomFields([task]).fields, [
    { name: 'Release train', type: 'dropdown', settings: { dropdownItems: [
      { _id: '1', name: 'Winter', openProjectHref: '/api/v3/versions/3' },
    ] } },
    { name: 'customField2', type: 'text' },
  ]);
});

test('OpenProject preserves selected hierarchy and weighted list items through JSON', async () => {
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const { planImportedCustomFields } = await import('../models/lib/importedTaskPlan.js');
  const component = { title: 'Motor (M)', href: '/api/v3/custom_field_items/21' };
  const branch = { title: 'Drive train', href: '/api/v3/custom_field_items/22' };
  const impact = { title: 'High (16.7)', href: '/api/v3/custom_field_items/30' };
  const [task] = parseOpenProject({ _embedded: {
    schemas: [{ customField1: { name: 'Components' }, customField2: { name: 'Impact' } }],
    elements: [{ id: 1, subject: 'Task', _links: { customField1: [component, branch], customField2: impact } }],
  } }).tasks;
  const { fields } = planImportedCustomFields([task]);
  assert.deepEqual(fields.map(field => [field.type, field.settings.dropdownItems.map(item => item.openProjectHref)]), [
    ['dropdownMultiSelect', [component.href, branch.href]], ['dropdown', [impact.href]],
  ]);
  const output = formatters.openproject({ items: [{ cardId: 'card', title: 'Task',
    customFields: task.custom_fields, customFieldTypes: task.custom_field_types,
    openProjectChoiceLinks: task.custom_field_choice_links }] });
  assert.equal(output._embedded.schemas[0].customField1.type, '[]CustomField::Hierarchy::Item');
  assert.equal(output._embedded.schemas[0].customField2.type, 'CustomField::Hierarchy::Item');
  assert.deepEqual(output._embedded.elements[0]._links.customField1, [component, branch]);
  assert.deepEqual(output._embedded.elements[0]._links.customField2, impact);
  assert.deepEqual(parseOpenProject(output).tasks[0].custom_field_choice_links, task.custom_field_choice_links);
});

test('OpenProject group and placeholder-user links are recognized as people references', () => {
  const { openProjectChoicePath, isOpenProjectPrincipalPath } = require('../models/lib/openProjectVersions.js');
  const group = openProjectChoicePath('https://openproject.example.test/api/v3/groups/2/');
  const placeholder = openProjectChoicePath('/api/v3/placeholder_users/1');
  assert.equal(group, '/api/v3/groups/2');
  assert.equal(placeholder, '/api/v3/placeholder_users/1');
  assert.equal(isOpenProjectPrincipalPath(group), true);
  assert.equal(isOpenProjectPrincipalPath(placeholder), true);
  assert.equal(isOpenProjectPrincipalPath('/api/v3/versions/1'), false);
  assert.equal(openProjectChoicePath('/api/v3/groups/2/members'), undefined);
});

test('OpenProject long-text custom fields round-trip as raw Markdown', async () => {
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const { planImportedCustomFields, importedCustomFieldValues } = await import('../models/lib/importedTaskPlan.js');
  const raw = '## Review\n\n- First\n- Second';
  const [task] = parseOpenProject({ _embedded: {
    schemas: [{ customField1: { name: 'Notes', type: 'Formattable' }, customField2: { name: 'Summary', type: 'String' } }],
    elements: [{ id: 1, subject: 'Task', customField1: { raw, html: '<p>Rendered content</p>' }, customField2: 'Plain' }],
  } }).tasks;
  assert.deepEqual(planImportedCustomFields([task]).fields, [
    { name: 'Notes', type: 'text', settings: { openProjectFormattable: true } },
    { name: 'Summary', type: 'text', settings: { openProjectScalarType: 'String' } },
  ]);
  const output = formatters.openproject({ items: [{ cardId: 'card', title: 'Task',
    customFields: task.custom_fields, customFieldTypes: task.custom_field_types }] });
  assert.equal(output._embedded.schemas[0].customField1.type, 'Formattable');
  assert.deepEqual(output._embedded.elements[0].customField1, { raw });
  assert.equal(output._embedded.elements[0].customField2, 'Plain');
  assert.deepEqual(parseOpenProject(output).tasks[0].custom_fields, { Notes: raw, Summary: 'Plain' });
  output._embedded.elements[0].customField1 = { raw: '' };
  const [emptyTask] = parseOpenProject(output).tasks;
  assert.equal(emptyTask.custom_fields.Notes, '');
  assert.equal(emptyTask.custom_field_types.Notes, 'openProjectFormattable');
  const { fields } = planImportedCustomFields([emptyTask]);
  assert.equal(fields[0].settings.openProjectFormattable, true);
  assert.deepEqual(importedCustomFieldValues(emptyTask, fields)[0], { name: 'Notes', value: '' });
  const emptyOutput = formatters.openproject({ items: [{ cardId: 'card', title: 'Task',
    customFields: emptyTask.custom_fields, customFieldTypes: emptyTask.custom_field_types }] });
  assert.deepEqual(emptyOutput._embedded.elements[0].customField1, { raw: '' });
});

test('OpenProject Link fields retain their URL and schema type through JSON', async () => {
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const { planImportedCustomFields } = await import('../models/lib/importedTaskPlan.js');
  const url = 'https://example.test/review?check=1#notes';
  const [task] = parseOpenProject({ _embedded: {
    schemas: [{ customField1: { name: 'Review link', type: 'Link' }, customField2: { name: 'Plain URL', type: 'String' } }],
    elements: [{ id: 1, subject: 'Task', customField1: url, customField2: url }],
  } }).tasks;
  assert.deepEqual(planImportedCustomFields([task]).fields, [
    { name: 'Review link', type: 'text', settings: { openProjectLink: true } },
    { name: 'Plain URL', type: 'text', settings: { openProjectScalarType: 'String' } },
  ]);
  const output = formatters.openproject({ items: [{ cardId: 'card', title: 'Task',
    customFields: task.custom_fields, customFieldTypes: task.custom_field_types }] });
  assert.equal(output._embedded.schemas[0].customField1.type, 'Link');
  assert.equal(output._embedded.schemas[0].customField2.type, 'String');
  assert.equal(output._embedded.elements[0].customField1, url);
  assert.deepEqual(parseOpenProject(output).tasks[0].custom_field_types, { 'Review link': 'openProjectLink', 'Plain URL': 'String' });
});

test('OpenProject preserves declared scalar types even for zero and false', async () => {
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const { planImportedCustomFields } = await import('../models/lib/importedTaskPlan.js');
  const schema = {
    customField1: { name: 'Count', type: 'Integer' },
    customField2: { name: 'Ratio', type: 'Float' },
    customField3: { name: 'Approved', type: 'Boolean' },
  };
  const [task] = parseOpenProject({ _embedded: {
    schemas: [schema],
    elements: [{ id: 1, subject: 'Task', customField1: 0, customField2: 0, customField3: false }],
  } }).tasks;
  assert.deepEqual(planImportedCustomFields([task]).fields, [
    { name: 'Count', type: 'number', settings: { openProjectScalarType: 'Integer' } },
    { name: 'Ratio', type: 'number', settings: { openProjectScalarType: 'Float' } },
    { name: 'Approved', type: 'checkbox', settings: { openProjectScalarType: 'Boolean' } },
  ]);
  const output = formatters.openproject({ items: [{ cardId: 'card', title: 'Task',
    customFields: task.custom_fields, customFieldTypes: task.custom_field_types }] });
  assert.deepEqual(output._embedded.schemas[0], schema);
  assert.deepEqual(parseOpenProject(output).tasks[0].custom_fields, { Count: 0, Ratio: 0, Approved: false });
});

test('OpenProject date-only custom fields export as calendar days alongside timestamps', async () => {
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const { planImportedCustomFields, importedCustomFieldValues } = await import('../models/lib/importedTaskPlan.js');
  const schema = {
    customField1: { name: 'Day', type: 'Date' },
    customField2: { name: 'Moment', type: 'DateTime' },
  };
  const [task] = parseOpenProject({ _embedded: { schemas: [schema], elements: [
    { id: 1, subject: 'Task', customField1: '2028-02-29', customField2: '2028-02-29T21:15:00-03:00' },
  ] } }).tasks;
  const { fields } = planImportedCustomFields([task]);
  assert.deepEqual(fields, [
    { name: 'Day', type: 'date', settings: { openProjectDateOnly: true } },
    { name: 'Moment', type: 'date', settings: { openProjectScalarType: 'DateTime' } },
  ]);
  const output = formatters.openproject({ items: [{ cardId: 'card', title: 'Task',
    customFields: Object.fromEntries(importedCustomFieldValues(task, fields).map(({ name, value }) => [name, value.toISOString()])),
    customFieldTypes: task.custom_field_types }] });
  assert.deepEqual(output._embedded.schemas[0], schema);
  assert.deepEqual(parseOpenProject(output).tasks[0].custom_fields, {
    Day: '2028-02-29', Moment: '2028-03-01T00:15:00.000Z',
  });
});

test('OpenProject import and Sync reject rollover DateTime custom fields', async () => {
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const schemas = [{ customField1: { name: 'Moment', type: 'DateTime' } }];
  const valid = '2028-03-01T00:00:00-03:00';
  const elements = ['2028-02-29T24:00:00-03:00', '2028-03-01T03:00:00', valid, null]
    .map((customField1, index) => ({ id: index + 1, subject: 'Task', customField1 }));
  for (const forSync of [false, true]) {
    const { tasks } = parseOpenProject({ _embedded: { schemas, elements } }, undefined, { forSync });
    assert.deepEqual(tasks.map(task => task.custom_fields?.Moment), [undefined, undefined, valid, null]);
  }
});

test('OpenProject field comments keep their pairing when exported field numbers change', async () => {
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const { planImportedCustomFields } = await import('../models/lib/importedTaskPlan.js');
  const [task] = parseOpenProject({ _embedded: {
    schemas: [{ customField17: { name: 'Score', type: 'Integer' }, customComment17: { name: 'Rationale', type: 'String' } }],
    elements: [{ id: 1, subject: 'Task', customField17: 3, customComment17: 'Reviewed' }],
  } }).tasks;
  assert.deepEqual(planImportedCustomFields([task]).fields.map(field => [field.type, field.settings.openProjectCommentKey]),
    [['number', 'customField17'], ['text', 'customComment17']]);
  const output = formatters.openproject({ items: [{ cardId: 'card', title: 'Task',
    customFields: task.custom_fields, customFieldTypes: task.custom_field_types,
    openProjectCommentKeys: task.openProjectCommentKeys }] });
  assert.equal(output._embedded.elements[0].customField1, 3);
  assert.equal(output._embedded.elements[0].customComment1, 'Reviewed');
  assert.deepEqual(parseOpenProject(output).tasks[0].custom_fields, { Score: 3, Rationale: 'Reviewed' });
});

test('OpenProject export keeps User schema types when principal references are hidden', async () => {
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const output = formatters.openproject({ items: [{
    cardId: 'card', title: 'Task',
    customFields: { Reviewer: 'Sam', Approvers: ['Lee'], Mixed: ['Sam', '2.0'] },
    customFieldTypes: { Reviewer: 'dropdown', Approvers: 'dropdownMultiSelect', Mixed: 'dropdownMultiSelect' },
    openProjectHiddenPrincipalFields: ['Reviewer', 'Approvers', 'Mixed'],
    openProjectChoiceLinks: { Mixed: [{ title: 'Sam' }, { title: '2.0', href: '/api/v3/versions/2' }] },
  }] });
  const [schema] = output._embedded.schemas;
  assert.equal(schema.customField1.type, 'User');
  assert.equal(schema.customField2.type, '[]User');
  assert.equal(schema.customField3.type, '[]CustomOption');
  assert.deepEqual(output._embedded.elements[0]._links.customField1, { title: 'Sam' });
  assert.doesNotMatch(JSON.stringify(output), /openProjectHiddenPrincipalFields|api\/v3\/users/);
});

test('OpenProject API import and JSON round trips preserve hierarchy metadata and exact weights', async () => {
  const client = await import('../models/lib/apiImport/openproject.js');
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const { planImportedCustomFields } = await import('../models/lib/importedTaskPlan.js');
  const href = '/api/v3/custom_field_items/30';
  const parent = '/api/v3/custom_field_items/29';
  const weight = '16.70000000000000000001';
  const requests = [];
  const request = async url => {
    const { origin, pathname } = new URL(url);
    if (pathname.endsWith('/activities_emoji_reactions')) throw Object.assign(new Error('Unavailable'), { status: 404 });
    assert.equal(origin, 'https://example.test');
    requests.push(pathname);
    if (pathname.endsWith('/projects/1')) return { id: 1, name: 'Planning' };
    if (pathname.endsWith('/work_packages')) return { total: 2, _embedded: { elements: [1, 2].map(id => ({
      id, subject: 'Task', _links: { customField1: { title: 'High (16.7)', href: 'https://different.test' + href } },
    })) } };
    if (pathname === href) return { label: 'High', weight, _links: { self: { href }, parent: { href: 'https://example.test' + parent } } };
    assert.fail(pathname);
  };
  const doc = await client.fetch({ url: 'https://example.test', token: 'fixture' }, '1', request, ['custom-fields']);
  assert.equal(requests.filter(path => path === href).length, 1);
  const { tasks } = parseOpenProject(doc);
  const [option] = planImportedCustomFields(tasks).fields[0].settings.dropdownItems;
  assert.equal(option.openProjectWeight, weight);
  assert.equal(option.openProjectLabel, 'High');
  assert.equal(option.openProjectParentHref, parent);
  const [task] = tasks;
  const output = formatters.openproject({ items: [{ cardId: 'card', title: 'Task',
    customFields: task.custom_fields, customFieldTypes: task.custom_field_types,
    openProjectChoiceLinks: task.custom_field_choice_links }] });
  assert.equal(output._embedded.customFieldItems[0].weight, weight);
  assert.equal(output._embedded.customFieldItems[0].label, 'High');
  assert.deepEqual(output._embedded.customFieldItems[0]._links.parent, { href: parent });
  assert.deepEqual(output._embedded.elements[0]._links.customField1, { title: 'High (16.7)', href });
  const [roundTripped] = parseOpenProject(output).tasks[0].custom_field_choice_links.customField1;
  assert.equal(roundTripped.weight, weight);
  assert.equal(roundTripped.parent, parent);
});

test('OpenProject imports prefixed hierarchy catalogs and preserves branch identities', async () => {
  const { fetch } = await import('../models/lib/apiImport/openproject.js');
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const prefix = '/tracker';
  const ref = id => ({ href: 'https://example.test' + prefix + '/api/v3/custom_field_items/' + id });
  const doc = await fetch({ url: 'https://example.test' + prefix, token: 'fixture' }, '1', async url => {
    const { pathname, search } = new URL(url);
    if (pathname === prefix + '/api/v3/projects/1') return { id: 1, name: 'Planning' };
    if (pathname.endsWith('/activities_emoji_reactions')) throw Object.assign(new Error('Unavailable'), { status: 404 });
    if (pathname === prefix + '/api/v3/projects/1/work_packages') return { total: 1, _embedded: { elements: [{
      id: 1, subject: 'Task', _links: { customField9: ref(8) },
      _embedded: { schema: { customField9: { name: 'Area', type: 'CustomField::Hierarchy::Item' } } },
    }] } };
    const second = search.includes('&offset=');
    assert.equal(pathname + search, prefix + '/api/v3/custom_fields/9/items?project=1' +
      (second ? '&offset=2&pageSize=2' : ''));
    return { total: 3, offset: second ? 2 : 1, pageSize: 2, _embedded: { elements: second ? [
      { label: 'Review', weight: '21.50', _links: { self: ref(8), parent: ref(6) } },
    ] : [
      { label: 'Engineering', _links: { self: ref(6) } },
      { label: 'Review', weight: '16.75', _links: { self: ref(7), parent: ref(6) } },
    ] } };
  }, ['custom-fields']);
  const [task] = parseOpenProject(doc, ['custom-fields'], { forSync: true }).tasks;
  assert.deepEqual(task.openProjectHierarchySelections.Area, ['/api/v3/custom_field_items/8']);
  assert.deepEqual(task.custom_field_choice_links.Area, [{
    title: 'Review (21.50)', href: '/api/v3/custom_field_items/8', label: 'Review',
    weight: '21.50', parent: '/api/v3/custom_field_items/6',
  }]);
});

test('OpenProject hierarchy import retries selected items when a catalog contains mismatched identities', async () => {
  const { readOpenProjectHierarchyMetadata } = await import('../models/lib/apiImport/openproject.js');
  const base = 'https://projects.example.test/tracker';
  const self = '/api/v3/custom_field_items/8';
  const catalog = '/api/v3/custom_fields/9/items?project=1';
  const workPackage = { id: 1, _links: { customField9: { href: self } }, _embedded: {
    schema: { customField9: { type: 'CustomField::Hierarchy::Item', name: 'Area' } },
  } };
  const entry = href => ({ label: 'Selected', weight: '1.50', _links: { self: { href } } });
  for (const elements of [
    [entry('https://foreign.example.test/tracker' + self)],
    [entry('https://projects.example.test/other' + self)],
    [entry(base + self), entry(self)],
  ]) {
    const reads = [];
    const result = await readOpenProjectHierarchyMetadata(async path => {
      reads.push(path);
      if (path === catalog) return { total: elements.length, _embedded: { elements } };
      assert.equal(path, self);
      return entry(base + self);
    }, '1', [workPackage], new Map(), '/tracker', base);
    assert.deepEqual(reads, [catalog, self]);
    assert.equal(result.customFieldCatalogsUnavailable, 1);
    assert.equal(result._embedded.customFieldItems[0].weight, '1.50');
    assert.equal(result._embedded.customFieldItems[0]._links.self.href, self);
  }
});

test('OpenProject warns once for unavailable weight metadata and keeps the selected choices', async () => {
  const client = await import('../models/lib/apiImport/openproject.js');
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const { pruneImportDocument } = await import('../models/lib/importParts.js');
  const choices = [
    { title: 'Forbidden', href: '/api/v3/custom_field_items/10' },
    { title: 'Unweighted', href: '/api/v3/custom_field_items/11' },
    { title: 'Missing', href: '/api/v3/custom_field_items/12' },
  ];
  const request = async url => {
    const { pathname } = new URL(url);
    if (pathname.endsWith('/activities_emoji_reactions')) throw Object.assign(new Error('Unavailable'), { status: 404 });
    if (pathname.endsWith('/projects/1')) return { id: 1, name: 'Planning' };
    if (pathname.endsWith('/work_packages')) return { total: 1, _embedded: { elements: [
      { id: 1, subject: 'Task', _links: { customField1: choices } },
    ] } };
    if (pathname === choices[1].href) return { label: 'Unweighted', short: 'UW', weight: null, _links: { self: { href: pathname }, parent: { href: '/api/v3/custom_field_items/99' } } };
    if (pathname === choices[0].href || pathname === choices[2].href) {
      throw Object.assign(new Error('Unavailable'), { status: pathname === choices[0].href ? 403 : 404 });
    }
    assert.fail(pathname);
  };
  const doc = await client.fetch({ url: 'https://example.test', token: 'fixture' }, '1', request, ['custom-fields']);
  const parsed = parseOpenProject(doc);
  assert.deepEqual(parsed.tasks[0].custom_fields.customField1, choices.map(choice => choice.title));
  assert.equal(parsed.tasks[0].custom_field_choice_links.customField1[1].parent, '/api/v3/custom_field_items/99');
  assert.equal(parsed.tasks[0].custom_field_choice_links.customField1[1].short, 'UW');
  const { planImportedCustomFields } = await import('../models/lib/importedTaskPlan.js');
  const [unavailable, unweighted] = planImportedCustomFields(parsed.tasks).fields[0].settings.dropdownItems;
  assert.equal(unavailable.openProjectUnweighted, undefined);
  assert.equal(unweighted.openProjectUnweighted, true);
  assert.deepEqual(parsed.warnings, [{
    path: '/_embedded/customFieldItems', reason: 'OpenProject did not provide weight metadata for 2 selected items.',
  }]);
  assert.deepEqual(parseOpenProject(pruneImportDocument(doc, ['labels'], 'openproject')).warnings, []);
});

test('OpenProject board import brings unselected hierarchy choices without assigning them to cards', async () => {
  const client = await import('../models/lib/apiImport/openproject.js');
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const { planImportedCustomFields, importedCustomFieldValues } = await import('../models/lib/importedTaskPlan.js');
  const schemaHref = '/api/v3/work_packages/schemas/1-2';
  const self = id => ({ href: `/api/v3/custom_field_items/${id}` });
  const expected = new Set(['/api/v3/projects/1', '/api/v3/projects/1/work_packages', schemaHref, '/api/v3/custom_fields/7/items']);
  const request = async url => {
    const { pathname, searchParams } = new URL(url);
    if (pathname.endsWith('/activities_emoji_reactions')) throw Object.assign(new Error('Unavailable'), { status: 404 });
    assert.ok(expected.delete(pathname), pathname);
    if (pathname === '/api/v3/projects/1') return { id: 1, name: 'Planning' };
    if (pathname.endsWith('/work_packages')) return { total: 2, _embedded: { elements: [
      { id: 1, subject: 'Unset', _links: { schema: { href: schemaHref } } },
      { id: 2, subject: 'Set', _links: { schema: { href: schemaHref }, customField7: self(3) } },
    ] } };
    if (pathname === schemaHref) return { customField7: { name: 'Component', type: 'CustomField::Hierarchy::Item' } };
    assert.equal(searchParams.get('project'), '1');
    return { total: 3, _embedded: { elements: [
      { label: null, weight: null, _links: { self: self(2) } },
      { label: 'Motor', short: 'M', weight: null, _links: { self: self(3), parent: self(2) } },
      { label: 'Housing', weight: null, _links: { self: self(4), parent: self(3) } },
    ] } };
  };
  const doc = await client.fetch({ url: 'https://example.test', token: 'fixture' }, '1', request, ['custom-fields']);
  assert.equal(expected.size, 0);
  const { tasks, warnings } = parseOpenProject(doc);
  assert.deepEqual(warnings, []);
  const { fields } = planImportedCustomFields(tasks);
  const component = fields.find(field => field.name === 'Component');
  assert.deepEqual(component.settings.dropdownItems.map(item => item.name), ['Motor (M)', 'Housing']);
  assert.equal(component.settings.dropdownItems[1].openProjectParentHref, self(3).href);
  assert.deepEqual(importedCustomFieldValues(tasks[0], [component]), []);
  assert.deepEqual(importedCustomFieldValues(tasks[1], [component]), [{ name: 'Component', value: '1' }]);
  assert.equal(planImportedCustomFields([tasks[0]]).fields.find(field => field.name === 'Component').type, 'dropdown');
});

test('OpenProject board JSON round-trips hierarchy options even when the field is unset on every card', async () => {
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const { planImportedCustomFields, importedCustomFieldValues } = await import('../models/lib/importedTaskPlan.js');
  const href = '/api/v3/custom_field_items/90';
  const parent = '/api/v3/custom_field_items/89';
  const output = formatters.openproject({
    items: [{ cardId: 'card', title: 'Task' }],
    openProjectChoiceCatalogs: [{ name: 'Components', type: 'dropdownMultiSelect', choices: [
      { title: 'Motor (local name)', label: 'Motor', href, parent, short: 'M' },
    ] }],
  });
  assert.equal(output._embedded.schemas[0].customField1.type, '[]CustomField::Hierarchy::Item');
  assert.equal(output._embedded.elements[0]._links.customField1, undefined);
  const { tasks } = parseOpenProject(output);
  const { fields } = planImportedCustomFields(tasks);
  assert.deepEqual(fields[0].settings.dropdownItems, [{
    _id: '1', name: 'Motor (local name)', openProjectHref: href,
    openProjectParentHref: parent, openProjectLabel: 'Motor', openProjectShort: 'M',
  }]);
  assert.deepEqual(importedCustomFieldValues(tasks[0], fields), []);
  const empty = parseOpenProject({ ...output, _embedded: { ...output._embedded, elements: [],
    customFieldItems: [{ label: 'Motor', short: 'M', _links: { self: { href }, parent: { href: parent } } }],
  } });
  assert.deepEqual(empty.tasks, []);
  assert.deepEqual(planImportedCustomFields([{ custom_fields: {}, openProjectChoiceCatalogs: empty.openProjectChoiceCatalogs }]).fields, fields);
  const { scopedExternalDocument } = await import('../models/lib/scopedExternalImport.js');
  const scoped = scopedExternalDocument({ ...output, _embedded: { ...output._embedded, elements: [] } });
  assert.deepEqual(scoped.cards, []);
  assert.deepEqual(scoped.customFields, fields.map(field => ({ ...field, _id: 'field-1' })));
});

test('OpenProject board JSON preserves list and version catalogs without selecting options', async () => {
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const { planImportedCustomFields, importedCustomFieldValues } = await import('../models/lib/importedTaskPlan.js');
  const output = formatters.openproject({ items: [{ cardId: 'card', title: 'Task' }], openProjectChoiceCatalogs: [
    { name: 'Material', type: 'dropdown', choices: [{ href: '/api/v3/custom_options/23', title: 'Steel' }] },
    { name: 'Versions', type: 'dropdownMultiSelect', choices: [{ href: '/api/v3/versions/71', title: 'Next release' }] },
  ] });
  assert.deepEqual(Object.values(output._embedded.schemas[0]).map(field => field.type), ['CustomOption', '[]Version']);
  output._embedded.customFieldCatalogs.customField2.push({ _links: { self: { href: '/api/v3/users/1', title: 'Wrong resource' } } });
  const { tasks } = parseOpenProject(output);
  const { fields } = planImportedCustomFields(tasks);
  assert.deepEqual(fields.map(field => field.settings.dropdownItems.map(item => item.name)), [['Steel'], ['Next release']]);
  assert.deepEqual(importedCustomFieldValues(tasks[0], fields), []);
});

test('OpenProject resolves mixed titled and untitled hierarchy selections without shifting references', async () => {
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const self = id => ({ href: `/api/v3/custom_field_items/${id}` });
  const doc = { _embedded: {
    customFieldItems: [{ label: 'Motor', short: 'M', _links: { self: self(2) } }],
    elements: [{ id: 1, subject: 'Task', _links: {
      customField1: [self(99), self(2), { ...self(3), title: 'Housing' }],
    } }],
  } };
  const [task] = parseOpenProject(doc).tasks;
  assert.deepEqual(task.custom_fields.customField1, ['#99', 'Motor (M)', 'Housing']);
  assert.deepEqual(task.custom_field_choice_links.customField1.map(choice => choice.href), [self(99).href, self(2).href, self(3).href]);
});

test('OpenProject hierarchy selections distinguish explicit clears from absent or unresolved links', async () => {
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const self = id => ({ href: `/api/v3/custom_field_items/${id}` });
  const doc = { _embedded: {
    schemas: [{ customField1: { type: '[]CustomField::Hierarchy::Item', name: 'Components' } }],
    elements: [[self(1), self(2)], [], undefined, [self(1), { href: 'urn:undisclosed' }]].map((value, index) => ({
      id: index + 1, subject: 'Task', _links: value === undefined ? {} : { customField1: value },
    })),
  } };
  assert.deepEqual(parseOpenProject(doc).tasks.map(task => task.openProjectHierarchySelections?.Components),
    [[self(1).href, self(2).href], [], undefined, undefined]);
});

test('OpenProject display identifiers round-trip separately from work package identity', async () => {
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const input = { _embedded: { elements: [{ id: 17, subject: 'Moved task', displayId: 'NEW-017' }] } };
  const task = parseOpenProject(input).tasks[0];
  assert.equal(task.externalId, '17');
  assert.equal(task.custom_fields['OpenProject work package identifier'], 'NEW-017');
  const output = formatters.openproject({ board: { title: 'Board' }, items: [
    { cardId: 'card', title: 'Moved task', customFields: task.custom_fields },
  ] });
  assert.equal(output._embedded.elements[0].displayId, 'NEW-017');
  assert.equal(parseOpenProject(output).tasks[0].custom_fields['OpenProject work package identifier'], 'NEW-017');
});

test('OpenProject source creation time keeps precision through JSON round trips', async () => {
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const createdAt = '2028-02-29T13:14:15.123456+02:00';
  const parsed = parseOpenProject({ _embedded: { elements: [{ id: 17, subject: 'Task', createdAt }] } }).tasks[0];
  assert.equal(parsed.custom_fields['OpenProject source creation time'], createdAt);
  const output = formatters.openproject({ board: { title: 'Board' }, items: [
    { cardId: 'card', title: 'Task', createdAt: '2028-02-29T11:14:15.123Z', customFields: parsed.custom_fields },
  ] });
  assert.equal(output._embedded.elements[0].createdAt, createdAt);
});

test('OpenProject project attribute availability round-trips both boolean values', async () => {
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const name = 'OpenProject project attributes available';
  const tasks = parseOpenProject({ _embedded: { elements: [true, false, undefined].map((value, index) =>
    ({ id: index + 1, subject: 'Task', hasProjectAttributes: value })) } }).tasks;
  assert.deepEqual(tasks.map(task => task.custom_fields[name]), [true, false, undefined]);
  const output = formatters.openproject({ board: { title: 'Board' }, items: tasks.map((task, index) =>
    ({ cardId: String(index), title: 'Task', customFields: task.custom_fields })) });
  assert.deepEqual(output._embedded.elements.map(row => row.hasProjectAttributes), [true, false, undefined]);
});

test('OpenProject labels round-trip independently from observed versions', async () => {
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const parse = links => parseOpenProject({ _embedded: { elements: [{ id: 1, subject: 'Task', _links: links }] } }).tasks[0];
  const task = parse({ labels: [{ title: 'Urgent' }], observedInVersions: [{ title: 'Release' }] });
  assert.deepEqual(task.openProjectLabels, ['OpenProject label: Urgent']);
  assert.deepEqual(parse({ labels: [] }).openProjectLabels, []);
  assert.equal(parse({ labels: [{ href: '/api/v3/labels/1' }] }).openProjectLabels, undefined);
  const output = formatters.openproject({ board: { title: 'Board' }, items: [{ cardId: '1', title: 'Task', labels: task.tags }] });
  assert.deepEqual(output._embedded.elements[0]._links.labels, [{ title: 'Urgent' }]);
  assert.deepEqual(output._embedded.elements[0]._links.observedInVersions, [{ title: 'Release' }]);
  const saved = { id: 2, subject: 'Saved labels', wekanLabels: ['OpenProject label: Old', 'Local'] };
  const labels = links => parseOpenProject([{ ...saved, _links: { labels: links } }]).tasks[0].tags;
  assert.deepEqual(labels([{ title: 'New' }]), ['OpenProject label: New', 'Local']);
  assert.deepEqual(labels([]), ['Local']);
  assert.deepEqual(labels([{ title: 'New' }, { href: '/api/v3/labels/1' }]),
    ['OpenProject label: New', ...saved.wekanLabels]);
});

test('OpenProject JSON resolves untitled observed versions from embedded version records', async () => {
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const observed = ids => ids.map(id => ({ href: `/api/v3/versions/${id}` }));
  const [complete, incomplete, cleared] = parseOpenProject({ _embedded: {
    versions: { elements: [{ id: 8, name: 'Project release' }] },
    elements: [[7, 8], [7, 9], []].map((ids, index) => ({
      id: index + 1,
      subject: 'Task',
      _links: { observedInVersions: observed(ids) },
      _embedded: { observedInVersions: [{ id: 7, name: 'Embedded release' }] },
    })),
  } }).tasks;
  assert.deepEqual(complete.observedVersionLabels, ['observed-in:Embedded release', 'observed-in:Project release']);
  assert.equal(incomplete.observedVersionLabels, undefined);
  const { selectedIssueLabelNames } = require('../models/lib/listSyncIssueDetails');
  assert.deepEqual(selectedIssueLabelNames(incomplete, 'openproject'), ['observed-in:Embedded release']);
  assert.deepEqual(selectedIssueLabelNames(incomplete, 'openproject', ['observed-in:Existing', 'observed-in:Embedded release']),
    ['observed-in:Embedded release', 'observed-in:Existing']);
  assert.deepEqual(selectedIssueLabelNames(cleared, 'openproject', ['observed-in:Existing']), []);
  assert.deepEqual(cleared.observedVersionLabels, []);
  const output = formatters.openproject({
    board: { title: 'Board' }, items: [{ cardId: '1', title: 'Task', labels: complete.tags }],
  });
  assert.deepEqual(output._embedded.elements[0]._links.observedInVersions,
    [{ title: 'Embedded release' }, { title: 'Project release' }]);
});

test('OpenProject scoped JSON and API imports honor the Labels selection independently of releases', async () => {
  const { scopedExternalDocument } = await import('../models/lib/scopedExternalImport.js');
  const source = { _embedded: {
    versions: [{ id: 8, name: 'Target release' }],
    elements: [{ id: 1, subject: 'Task', _links: {
      targetVersions: [{ href: '/api/v3/versions/8', title: 'Target release' }],
      observedInVersions: [{ title: 'Observed release' }],
    } }],
  } };
  for (const document of [source, { scopedApiSource: 'openproject', scopedApiDocument: source }]) {
    const included = scopedExternalDocument(document, { includeLabels: true });
    assert.ok(included.labels.some(label => label.name === 'observed-in:Observed release'));
    assert.ok(included.cards[0].labelIds.length);
    const excluded = scopedExternalDocument(document, { includeLabels: false });
    assert.deepEqual(excluded.labels, []);
    assert.deepEqual(excluded.cards[0].labelIds, []);
    assert.equal(excluded.scrumTransfer.releases[0].name, 'Target release');
    assert.deepEqual(excluded.scrumTransfer, included.scrumTransfer);
  }
});

test('OpenProject multiple categories round-trip as a separate label collection', async () => {
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const parse = links => parseOpenProject({ _embedded: { elements: [{ id: 1, subject: 'Task', _links: links }] } }).tasks[0];
  const task = parse({ categories: [{ title: 'Docs' }, { title: 'Platform' }] });
  assert.deepEqual(task.openProjectCategoryLabels, ['OpenProject category: Docs', 'OpenProject category: Platform']);
  assert.deepEqual(parse({ categories: [] }).openProjectCategoryLabels, []);
  assert.equal(parse({ categories: [{ href: '/api/v3/categories/1' }] }).openProjectCategoryLabels, undefined);
  const legacy = parse({ category: { title: 'Legacy' } });
  assert.deepEqual(legacy.tags, ['OpenProject category: Legacy']);
  assert.deepEqual(legacy.openProjectCategoryLabels, legacy.tags);
  assert.deepEqual(parse({ category: { href: null } }).openProjectCategoryLabels, []);
  assert.equal(parse({ category: { href: '/api/v3/categories/1' } }).openProjectCategoryLabels, undefined);
  assert.deepEqual(parse({ categories: [], category: { title: 'Legacy' } }).openProjectCategoryLabels, []);
  const output = formatters.openproject({ board: { title: 'Board' }, items: [{ cardId: '1', title: 'Task', labels: task.tags }] });
  assert.deepEqual(output._embedded.elements[0]._links.categories, [{ title: 'Docs' }, { title: 'Platform' }]);
  assert.equal(output._embedded.elements[0]._links.category, undefined);
  const legacyOutput = formatters.openproject({ board: { title: 'Board' }, items: [{ cardId: '1', title: 'Task', labels: legacy.tags }] });
  const links = legacyOutput._embedded.elements[0]._links;
  assert.deepEqual(links.category, { title: 'Legacy' });
  assert.deepEqual(links.categories, [{ title: 'Legacy' }]);
  assert.deepEqual(parse(links).tags, legacy.tags);
});

test('OpenProject priority links round-trip as one priority', async () => {
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const parse = links => parseOpenProject({ _embedded: { elements: [{ id: 1, subject: 'Task', _links: links }] } }).tasks[0];
  const task = parse({ priority: { title: 'High' } });
  assert.deepEqual(task.openProjectPriorityLabels, ['priority:High']);
  assert.deepEqual(parse({ priority: { href: null } }).openProjectPriorityLabels, []);
  assert.equal(parse({ priority: { href: '/api/v3/priorities/1' } }).openProjectPriorityLabels, undefined);
  const output = formatters.openproject({ board: { title: 'Board' }, items: [
    { cardId: '1', title: 'Task', labels: task.tags },
    { cardId: '2', title: 'Ambiguous', labels: ['priority:High', 'priority:Low'] },
    { cardId: '3', title: 'Edited', labels: ['priority:High'], customFields: { 'OpenProject work package priority': 'Low' } },
  ] });
  assert.deepEqual(output._embedded.elements[0]._links.priority, { title: 'High' });
  assert.equal(output._embedded.elements[1]._links.priority, undefined);
  assert.deepEqual(output._embedded.elements[2]._links.priority, { title: 'Low' });
  assert.deepEqual(parseOpenProject(output).tasks.map(task => task.tags), [
    ['priority:High'], ['priority:High', 'priority:Low'], ['priority:Low'],
  ]);
  const saved = { id: 4, subject: 'Saved priority', wekanLabels: ['priority:High', 'Local'] };
  assert.deepEqual(parseOpenProject([{ ...saved, _links: { priority: { href: null } } }]).tasks[0].tags, ['Local']);
  assert.deepEqual(parseOpenProject([{ ...saved, _links: { priority: { href: '/api/v3/priorities/1' } } }]).tasks[0].tags,
    saved.wekanLabels);
});

test('OpenProject JSON keeps distinct category references even when names match', async () => {
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const name = 'OpenProject source categories';
  const categories = [4, 5].map(id => ({ href: '/api/v3/categories/' + id, title: 'Operations' }));
  const parse = links => parseOpenProject([{ id: 1, subject: 'Task', _links: links }]).tasks[0];
  const task = parse({ categories });
  assert.deepEqual(JSON.parse(task.custom_fields[name]), categories);
  assert.equal(parse({ categories: [...categories].reverse() }).custom_fields[name], task.custom_fields[name]);
  const output = formatters.openproject({ items: [{ cardId: '1', title: 'Task',
    labels: ['OpenProject category: Delivery'], customFields: task.custom_fields }] });
  const reimported = parseOpenProject(output).tasks[0];
  assert.deepEqual(JSON.parse(reimported.custom_fields[name]), categories);
  assert.deepEqual(reimported.tags, ['OpenProject category: Delivery']);
  assert.equal(parse({ categories: [categories[0], categories[0]] }).custom_fields[name], undefined);
  assert.equal(parse({ category: { href: null } }).custom_fields[name], '[]');
});

test('OpenProject retains type, status and priority references independently of display names', async () => {
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const { pruneImportDocument } = await import('../models/lib/importParts.js');
  const links = {
    type: { title: 'Bug', href: '/api/v3/types/2' },
    status: { title: 'Open', href: '/api/v3/statuses/3' },
    priority: { title: 'Normal', href: '/api/v3/priorities/4' },
  };
  const input = [{ id: 1, subject: 'Task', _links: links }];
  const task = parseOpenProject(input).tasks[0];
  const output = formatters.openproject({ items: [{ cardId: '1', title: 'Task', labels: task.tags,
    customFields: task.custom_fields }] });
  const pruned = pruneImportDocument(structuredClone(input), ['labels'], 'openproject');
  for (const [field, link] of Object.entries(links)) {
    const name = 'OpenProject source ' + field + ' path';
    assert.equal(task.custom_fields[name], link.href);
    assert.equal(parseOpenProject(output).tasks[0].custom_fields[name], link.href);
    assert.equal(parseOpenProject(input, ['labels']).tasks[0].custom_fields[name], undefined);
    assert.equal(parseOpenProject(pruned).tasks[0].custom_fields[name], undefined);
  }
  assert.deepEqual(parseOpenProject(pruned).tasks[0].tags, task.tags);
});

test('OpenProject JSON preserves the source budget path independently of its display name', async () => {
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const { pruneImportDocument } = await import('../models/lib/importParts.js');
  const budget = '/api/v3/budgets/12';
  const input = [{ id: 1, subject: 'Task', _links: { budget: { href: budget } } }];
  const fields = parseOpenProject(input).tasks[0].custom_fields;
  assert.equal(fields['OpenProject source budget path'], budget);
  const output = formatters.openproject({ items: [{ cardId: '1', title: 'Task', customFields: fields }] });
  assert.equal(parseOpenProject(output).tasks[0].custom_fields['OpenProject source budget path'], budget);
  const labelsOnly = pruneImportDocument(structuredClone(output), ['labels'], 'openproject');
  assert.equal(parseOpenProject(labelsOnly).tasks[0].custom_fields['OpenProject source budget path'], undefined);
});

test('OpenProject project phase title round-trips separately from priority labels', async () => {
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const parse = links => parseOpenProject({ _embedded: { elements: [{ id: 1, subject: 'Task', _links: links }] } }).tasks[0];
  const task = parse({
    projectPhase: { href: '/api/v3/project_phases/9', title: 'Planning' },
    projectPhaseDefinition: { href: '/api/v3/project_phase_definitions/3', title: 'Discovery' },
    priority: { title: 'High' },
  });
  assert.equal(task.custom_fields['OpenProject project phase'], 'Planning');
  assert.equal(task.custom_fields['OpenProject phase definition name'], 'Discovery');
  assert.deepEqual(task.openProjectPhaseLabels, ['OpenProject phase: Planning']);
  assert.deepEqual(parse({ projectPhase: { href: null } }).openProjectPhaseLabels, []);
  assert.equal(parse({}).openProjectPhaseLabels, undefined);
  const output = formatters.openproject({ board: { title: 'Board' }, items: [{ cardId: '1', title: 'Task', labels: task.tags, customFields: task.custom_fields }] });
  assert.deepEqual(output._embedded.elements[0]._links.projectPhase, { title: 'Planning' });
  const exportedFields = parseOpenProject(output).tasks[0].custom_fields;
  assert.equal(exportedFields['OpenProject source phase path'], '/api/v3/project_phases/9');
  assert.equal(exportedFields['OpenProject source phase definition path'], '/api/v3/project_phase_definitions/3');
  const invalidPhase = parse({ projectPhase: { href: 'https://other.invalid/api/v3/project_phases/9', title: 'Other' } });
  assert.equal(invalidPhase.custom_fields['OpenProject source phase path'], undefined);
  const { pruneImportDocument } = await import('../models/lib/importParts.js');
  const labelsOnly = pruneImportDocument(structuredClone(output), ['labels'], 'openproject');
  assert.equal(parseOpenProject(labelsOnly).tasks[0].custom_fields['OpenProject source phase path'], undefined);

  const edited = formatters.openproject({ items: [{ cardId: '1', title: 'Task', labels: task.tags,
    customFields: { ...task.custom_fields, 'OpenProject project phase': 'Delivery' } }] });
  assert.deepEqual(edited._embedded.elements[0]._links.projectPhase, { title: 'Delivery' });
  assert.deepEqual(parseOpenProject(edited).tasks[0].tags, ['OpenProject phase: Delivery', 'priority:High']);
  const cleared = formatters.openproject({ items: [{ cardId: '1', title: 'Task', labels: task.tags,
    customFields: { ...task.custom_fields, 'OpenProject project phase': null } }] });
  assert.deepEqual(cleared._embedded.elements[0]._links.projectPhase, { href: null });
  assert.deepEqual(parseOpenProject(cleared).tasks[0].openProjectPhaseLabels, []);
  assert.deepEqual(parseOpenProject(cleared).tasks[0].tags, ['priority:High']);
  const unresolved = { ...cleared._embedded.elements[0],
    _links: { projectPhase: { href: '/api/v3/project_phases/9' } } };
  assert.deepEqual(parseOpenProject([unresolved]).tasks[0].tags, task.tags);
  assert.deepEqual(output._embedded.elements[0]._links.projectPhaseDefinition, { title: 'Discovery' });
  assert.deepEqual(output._embedded.elements[0]._links.priority, { title: 'High' });
});

test('OpenProject budget names round-trip without carrying the remote budget URL', async () => {
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const input = { id: 17, subject: 'Task', _links: {
    budget: { href: '/api/v3/budgets/1', title: 'Operating budget' },
    projectPhaseDefinition: { href: '/api/v3/project_phase_definitions/2', title: 'Delivery phase' },
  } };
  const task = parseOpenProject({ _embedded: { elements: [input] } }).tasks[0];
  assert.equal(task.custom_fields['OpenProject budget name'], 'Operating budget');
  const output = formatters.openproject({ board: { title: 'Board' }, items: [
    { cardId: '17', title: 'Task', customFields: task.custom_fields },
  ] });
  assert.deepEqual(output._embedded.elements[0]._links.budget, { title: 'Operating budget' });
  assert.equal(parseOpenProject(output).tasks[0].custom_fields['OpenProject budget name'], 'Operating budget');
  assert.equal(parseOpenProject(output).tasks[0].custom_fields['OpenProject phase definition name'], 'Delivery phase');
  const { pruneImportDocument } = await import('../models/lib/importParts.js');
  for (const doc of [[input], output]) {
    const datesOnly = pruneImportDocument(structuredClone(doc), ['dates'], 'openproject');
    assert.deepEqual(parseOpenProject(datesOnly).tasks[0].custom_fields, {});
  }
});

test('OpenProject imports labels and source type metadata independently', async () => {
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const source = [{ id: 17, subject: 'Task', _links: {
    status: { title: 'In progress' }, type: { title: 'Feature' }, labels: [{ title: 'Source label' }],
  } }];
  const [labels] = parseOpenProject(source, ['labels']).tasks;
  assert.equal(labels.column_name, 'In progress');
  assert.ok(labels.tags.includes('Feature'));
  assert.ok(labels.tags.some(label => label.endsWith('Source label')));
  assert.deepEqual(labels.custom_fields, {});
  const [metadata] = parseOpenProject(source, ['custom-fields']).tasks;
  assert.deepEqual(metadata.tags, []);
  assert.equal(metadata.custom_fields['OpenProject work package type'], 'Feature');
  assert.equal(metadata.custom_fields['OpenProject work package status'], 'In progress');
});

test('OpenProject workspaces round-trip independently of the board name', async () => {
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const elements = ['Delivery', 'Research'].map((title, index) => ({
    id: index + 10, subject: 'Task ' + index,
    _links: { project: { href: '/api/v3/projects/' + index, title }, type: { href: '/api/v3/types/5', title: 'Feature' } },
  }));
  const imported = parseOpenProject({ _links: { self: { title: 'Combined work' } }, _embedded: { elements } });
  assert.equal(imported.board.name, 'Combined work');
  assert.deepEqual(imported.tasks.map(task => task.custom_fields['OpenProject workspace name']), ['Delivery', 'Research']);
  const output = formatters.openproject({
    board: { title: imported.board.name },
    items: imported.tasks.map(task => ({ cardId: task.externalId, title: task.title, customFields: task.custom_fields })),
  });
  assert.deepEqual(output._embedded.elements.map(row => row._links.project), [{ title: 'Delivery' }, { title: 'Research' }]);
  assert.deepEqual(output._embedded.elements.map(row => row._links.type), [{ title: 'Feature' }, { title: 'Feature' }]);
  assert.equal(parseOpenProject(output).board.name, 'Combined work');
});

test('OpenProject source status and WeKan list name survive a JSON round trip independently', async () => {
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const task = parseOpenProject({ _embedded: { elements: [
    { id: 12, subject: 'Task', _links: { status: { href: '/api/v3/statuses/4', title: 'In progress' } } },
  ] } }).tasks[0];
  assert.equal(task.column_name, 'In progress');
  assert.equal(task.custom_fields['OpenProject work package status'], 'In progress');
  const output = formatters.openproject({ board: { title: 'Board' }, items: [
    { cardId: '12', title: 'Task', listTitle: 'This week', customFields: task.custom_fields },
  ] });
  assert.deepEqual(output._embedded.elements[0]._links.status, { title: 'In progress' });
  assert.equal(parseOpenProject(output).tasks[0].column_name, 'This week');
  assert.equal(parseOpenProject(output).tasks[0].custom_fields['OpenProject work package status'], 'In progress');
  const legacy = { id: 12, subject: 'Task', status: 'Ready' };
  const parse = row => parseOpenProject({ _embedded: { elements: [row] } }).tasks[0];
  const localNames = parse({ ...legacy, type: 'Feature', _links: {
    status: { href: '/api/v3/statuses/4' }, type: { href: '/api/v3/types/2' },
  } });
  assert.equal(localNames.column_name, 'Ready');
  assert.deepEqual(localNames.tags, ['Feature']);
  assert.equal(localNames.custom_fields['OpenProject work package status'], 'Ready');
  assert.equal(localNames.custom_fields['OpenProject work package type'], 'Feature');
  assert.equal(parse({ ...legacy, type: 'Feature' }).custom_fields['OpenProject work package type'], 'Feature');
  assert.equal(parse(legacy).column_name, 'Ready');
  assert.equal(parse(legacy).custom_fields['OpenProject work package status'], 'Ready');
  assert.equal(parse({ ...legacy, _links: { status: { title: 'Done' } } }).custom_fields['OpenProject work package status'], 'Done');
  assert.equal(parse({ ...legacy, _links: { status: { href: null } } }).custom_fields['OpenProject work package status'], undefined);
});

test('OpenProject resolves title-only planning links against unique embedded records', async () => {
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const elements = [{ id: 1, _links: { version: { title: 'Release' }, sprint: { title: 'Sprint' } } }];
  const version = { id: 4, name: 'Release', status: 'open', endDate: '2028-03-01' };
  const sprints = [{ id: 5, name: 'Sprint', startDate: '2028-02-01' }];
  const parse = versions => parseOpenProject({ _embedded: { elements, versions, sprints } }).scrumTransfer;
  const resolved = parse([version]);
  assert.equal(resolved.releases.length, 1);
  assert.equal(resolved.sprints.length, 1);
  assert.equal(resolved.cards[0].scrum.releaseId, resolved.releases[0]._id);
  assert.equal(resolved.cards[0].scrum.sprintId, resolved.sprints[0]._id);
  const ambiguous = parse([version, { ...version, id: 6 }]);
  assert.equal(ambiguous.releases.length, 3);
  assert.equal(ambiguous.cards[0].scrum.releaseId, ambiguous.releases[0]._id);
  assert.equal(ambiguous.releases[0].plannedEnd, undefined);
  const attached = parseOpenProject({ _embedded: {
    versions: [version, { ...version, id: 6 }],
    elements: [{ ...elements[0], _embedded: { version: { ...version, id: 6 } } }],
  } }).scrumTransfer;
  assert.equal(attached.releases.length, 2);
  assert.equal(attached.cards[0].scrum.releaseId, attached.releases[0]._id);
});

test('OpenProject Dates import reads work package completion from the status collection', async () => {
  const { fetch } = await import('../models/lib/apiImport/openproject.js');
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const { planImportedTask } = await import('../models/lib/importedTaskPlan.js');
  const paths = [];
  let statusError;
  let statusTitle = 'Closed';
  const statusPath = '/api/v3/statuses/6';
  const request = async address => {
    const path = new URL(address).pathname;
    paths.push(path);
    if (path === '/api/v3/statuses' && statusError) throw statusError;
    if (path === statusPath) throw Object.assign(new Error('Status detail is unavailable'), { status: 503 });
    if (path === '/api/v3/projects/7') return { id: 7, name: 'Selected project' };
    if (path === '/api/v3/projects/7/work_packages') return { total: 1, _embedded: { elements: [
      { id: 1, subject: 'Closed without a due date', _links: { status: { href: statusPath, title: statusTitle } } },
    ] } };
    if (path === '/api/v3/statuses') return { _type: 'Collection', total: 1, count: 1, _embedded: { elements: [
      { _type: 'Status', id: 6, name: 'Verified closed', isClosed: true, _links: { self: { href: statusPath } } },
    ] } };
    if (path === '/api/v3/time_entries') return { total: 0, _embedded: { elements: [] } };
    assert.fail('Unexpected OpenProject read: ' + path);
  };
  const credentials = { url: 'https://example.test', token: 'fixture' };
  const raw = await fetch(credentials, '7', request, ['dates']);
  const [task] = parseOpenProject(raw).tasks;
  assert.equal(planImportedTask(task, { source: 'openproject' }).card.dueComplete, true);
  assert.equal(task.date_due, undefined);
  assert.equal(task.column_name, 'Closed');
  assert.ok(paths.includes('/api/v3/statuses'));
  paths.length = 0;
  const filtered = await fetch(credentials, '7', request, ['titles']);
  assert.equal(parseOpenProject(filtered).tasks[0].due_complete, undefined);
  assert.equal(paths.includes('/api/v3/statuses'), false);
  for (const status of [403, 408, 429, 503]) {
    statusError = Object.assign(new Error('Status catalog unavailable'), { status });
    const [availableTask] = parseOpenProject(await fetch(credentials, '7', request, ['dates'])).tasks;
    assert.equal(availableTask.title, 'Closed without a due date');
    assert.equal(availableTask.due_complete, undefined);
  }
  statusTitle = undefined;
  statusError = undefined;
  const [withoutStatusTitle] = parseOpenProject(await fetch(credentials, '7', request, ['dates'])).tasks;
  assert.equal(withoutStatusTitle.title, 'Closed without a due date');
  assert.equal(withoutStatusTitle.due_complete, true);
  assert.ok(paths.includes(statusPath));
  assert.equal(withoutStatusTitle.column_name, 'Verified closed');
  const [titleOnly] = parseOpenProject(await fetch(credentials, '7', request, ['titles'])).tasks;
  assert.equal(titleOnly.column_name, 'Verified closed');
  assert.equal(titleOnly.due_complete, undefined);
  statusError = Object.assign(new Error('Unauthorized'), { status: 401 });
  await assert.rejects(() => fetch(credentials, '7', request, ['dates']), /Unauthorized/);
});

test('OpenProject exposes list and version selections and clear values for Custom Fields Sync', async () => {
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const material = { name: 'Material', type: 'CustomOption', _links: {
    allowedValues: [{ href: '/api/v3/custom_options/30', title: 'Steel' }],
  } };
  const versions = { name: 'Releases', type: '[]Version', _embedded: {
    allowedValues: [{ name: 'Next', _links: { self: { href: '/api/v3/versions/4' } } }],
  } };
  const wrap = (id, material, versions) => ({ id, subject: 'Choice', _links: { customField7: material, customField8: versions } });
  const result = parseOpenProject({ _embedded: {
    schemas: [{ customField7: material, customField8: versions }],
    elements: [
      wrap(1, { href: '/api/v3/custom_options/30' }, [{ href: '/api/v3/versions/4' }]),
      wrap(2, { href: null }, []),
      wrap(3, { href: '/api/v3/users/11' }, [{ href: '/api/v3/versions/4' }, { href: '/api/v3/users/11' }]),
    ],
  } });
  assert.deepEqual(result.tasks.map(task => task.openProjectHierarchySelections && { ...task.openProjectHierarchySelections }), [
    { Material: ['/api/v3/custom_options/30'], Releases: ['/api/v3/versions/4'] },
    { Material: [], Releases: [] },
    undefined,
  ]);
  assert.deepEqual(Object.keys(result.tasks[1].openProjectChoiceCatalogs), ['Material', 'Releases']);
});

test('OpenProject scalar Sync data distinguishes typed values, explicit clears and unavailable values', async () => {
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const schema = Object.fromEntries([
    ['Count', 'Integer'], ['Approved', 'Boolean'], ['Review day', 'Date'], ['Notes', 'Formattable'], ['Link', 'Link'],
  ].map(([name, type], index) => ['customField' + (index + 1), { name, type }]));
  const result = parseOpenProject({ _embedded: { schemas: [schema], elements: [
    { id: 1, customField1: 0, customField2: false, customField3: '2028-02-29',
      customField4: { raw: '**Notes**', html: '<b>Notes</b>' }, customField5: 'https://example.test' },
    { id: 2, customField1: 1.5, customField2: null, customField3: '2028-02-30', customField4: { html: '<b>Other</b>' }, customField5: 'https://user:password@example.test' },
  ] } });
  assert.deepEqual({ ...result.tasks[0].openProjectScalarSelections }, {
    Count: { key: 'customField1', type: 'Integer', localType: 'number', value: 0 },
    Approved: { key: 'customField2', type: 'Boolean', localType: 'checkbox', value: false },
    'Review day': { key: 'customField3', type: 'Date', localType: 'date', value: '2028-02-29' },
    Notes: { key: 'customField4', type: 'Formattable', localType: 'text', value: '**Notes**' },
    Link: { key: 'customField5', type: 'Link', localType: 'text', value: 'https://example.test' },
  });
  assert.deepEqual({ ...result.tasks[1].openProjectScalarSelections }, {
    Approved: { key: 'customField2', type: 'Boolean', localType: 'checkbox', value: null },
  });
  assert.deepEqual([...result.openProjectScalarFieldKeys.get(1)], ['customField2']);
});

test('OpenProject custom versions read all pages of the linked workspace catalog', async () => {
  const { readOpenProjectHierarchyMetadata, readOpenProjectVersionChoices } = await import('../models/lib/apiImport/openproject.js');
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const catalog = '/api/v3/workspaces/13/versions';
  const schema = { customField7: { type: '[]Version', name: 'Release targets', _links: { allowedValues: { href: catalog } } } };
  const workPackage = { id: 1, _embedded: { schema }, _links: { customField7: [] } };
  const requests = [];
  const get = async path => {
    requests.push(path);
    const offset = Number(new URL(path, 'https://example.test').searchParams.get('offset')) || 1;
    const id = 70 + offset;
    return { _type: 'Collection', offset, count: 1, total: 2, _embedded: { elements: [
      { id, name: 'Release ' + offset, _links: { self: { href: '/api/v3/versions/' + id } } },
    ] } };
  };
  const metadata = await readOpenProjectHierarchyMetadata(get, '13', [workPackage]);
  assert.deepEqual(requests.map(path => new URL(path, 'https://example.test').searchParams.get('offset')), [null, '1', '2']);
  const parsed = parseOpenProject({ ...metadata, _embedded: { ...metadata._embedded, elements: [workPackage] } });
  assert.deepEqual(parsed.tasks[0].openProjectChoiceCatalogs['Release targets'].choices.map(choice => choice.href),
    ['/api/v3/versions/71', '/api/v3/versions/72']);
  assert.deepEqual(parsed.tasks[0].openProjectHierarchySelections['Release targets'], []);
  assert.equal(await readOpenProjectVersionChoices(get, '/api/v3/workspaces/14/versions', '13'), undefined);
  assert.equal(requests.length, 3);
  const base = 'https://example.test/tracker';
  const absolute = async address => {
    const page = await get(address);
    for (const row of page._embedded.elements) row._links.self.href = base + row._links.self.href;
    return page;
  };
  const absoluteSchema = { customField7: { ...schema.customField7, _links: { allowedValues: { href: base + catalog } } } };
  const absolutePackage = { ...workPackage, _embedded: { schema: absoluteSchema } };
  const absoluteMetadata = await readOpenProjectHierarchyMetadata(absolute, '13', [absolutePackage], new Map(), '/tracker', base);
  assert.deepEqual(absoluteMetadata, metadata);
  const mismatch = await readOpenProjectVersionChoices(async address => {
    const page = await absolute(address);
    if (new URL(address, base).searchParams.get('offset') === '2') {
      page._embedded.elements[0]._links.self.href = 'https://foreign.example.test/tracker/api/v3/versions/72';
    }
    return page;
  }, catalog, '13', '/tracker', base);
  assert.equal(mismatch, undefined);


  for (const inconsistency of ['total-on-first-page', 'total-on-second-page', 'wrong-resource-type']) {
    const changed = await readOpenProjectHierarchyMetadata(async path => {
      const page = await get(path);
      const offset = new URL(path, 'https://example.test').searchParams.get('offset');
      if (inconsistency === 'wrong-resource-type' && offset === '2') page._embedded.elements[0]._type = 'Category';
      if ((inconsistency === 'total-on-first-page' && offset === '1') ||
          (inconsistency === 'total-on-second-page' && offset === '2')) page.total = 3;
      return page;
    }, '13', [workPackage]);
    assert.equal(changed.customFieldCatalogsUnavailable, 1);
    const partial = parseOpenProject({ ...changed, _embedded: { ...changed._embedded, elements: [workPackage] } });
    assert.equal(partial.tasks.length, 1);
    assert.deepEqual(partial.tasks[0].openProjectHierarchySelections['Release targets'], []);
    assert.deepEqual(partial.tasks[0].openProjectChoiceCatalogs?.['Release targets']?.choices ?? [], []);
  }
});

test('OpenProject preserves distinct source author and reporter references and respects People selection', async () => {
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const { readOpenProjectLinkTitles } = await import('../models/lib/apiImport/openproject.js');
  const { pruneImportDocument } = await import('../models/lib/importParts.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const path = '/api/v3/users/17';
  const issues = await readOpenProjectLinkTitles(async href => {
    assert.equal(href, path);
    return { _type: 'User', id: 17, name: 'Source Reporter', _links: { self: { href } } };
  }, [{ id: 1, subject: 'Issue', _links: { author: { title: 'Source Author', href: '/api/v3/users/12' }, reporter: { href: path } } }], ['reporter']);
  const document = { _embedded: { elements: issues } };
  const [task] = parseOpenProject(document).tasks;
  assert.equal(task.custom_fields['OpenProject reporter name'], 'Source Reporter');
  assert.equal(task.custom_fields['OpenProject author name'], 'Source Author');
  const exported = formatters.openproject({ items: [{ cardId: 'card', title: 'Issue', customFields: task.custom_fields }] });
  assert.equal(exported._embedded.elements[0]._links.reporter.title, 'Source Reporter');
  assert.equal(exported._embedded.elements[0].wekanSourceAuthor, '/api/v3/users/12');
  assert.equal(exported._embedded.elements[0].wekanSourceReporter, '/api/v3/users/17');
  const roundTrip = parseOpenProject(exported).tasks[0].custom_fields;
  assert.equal(roundTrip['OpenProject source author path'], '/api/v3/users/12');
  assert.equal(roundTrip['OpenProject source reporter path'], '/api/v3/users/17');
  const invalid = parseOpenProject([{ id: 2, subject: 'Invalid references',
    _links: { author: { href: '//other.example/api/v3/users/12' }, reporter: { href: path + '?key=secret' } },
  }]).tasks[0].custom_fields;
  assert.equal(invalid['OpenProject source author path'], undefined);
  assert.equal(invalid['OpenProject source reporter path'], undefined);
  const [excluded] = parseOpenProject(pruneImportDocument(structuredClone(exported), ['custom-fields'], 'openproject')).tasks;
  assert.equal(excluded.custom_fields['OpenProject reporter name'], undefined);
  assert.equal(excluded.custom_fields['OpenProject source author path'], undefined);
  assert.equal(excluded.custom_fields['OpenProject source reporter path'], undefined);
  const [peopleOnly] = parseOpenProject(pruneImportDocument(structuredClone(exported), ['people'], 'openproject')).tasks;
  assert.equal(peopleOnly.custom_fields['OpenProject source author path'], '/api/v3/users/12');
  assert.equal(peopleOnly.custom_fields['OpenProject source reporter path'], '/api/v3/users/17');
});

test('OpenProject workspace descriptions honor the Description selection', async () => {
  const { fetch } = await import('../models/lib/apiImport/openproject.js');
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const { pruneImportDocument } = await import('../models/lib/importParts.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const credentials = { url: 'https://example.test', token: 'fixture' };
  const raw = '**Workspace overview**\n\nPlan the release.';
  for (const fields of [['description'], ['title']]) {
    const doc = await fetch(credentials, '7', async url => {
      const { pathname } = new URL(url);
      if (pathname === '/api/v3/projects/7') throw Object.assign(new Error('Retired'), { status: 410 });
      if (pathname === '/api/v3/workspaces/7') return { _type: 'Project', id: 7, name: 'Workspace', description: { raw } };
      if (pathname === '/api/v3/projects/7/work_packages') return { total: 0, _embedded: { elements: [] } };
      assert.fail('Unexpected request: ' + pathname);
    }, fields);
    const parsed = parseOpenProject(doc);
    assert.deepEqual(parsed.board, { name: 'Workspace', ...(fields.includes('description') ? { description: raw } : {}) });
    const exported = formatters.openproject({ board: { title: 'Workspace' }, projectDescription: parsed.board.description, items: [] });
    assert.equal(parseOpenProject(exported).board.description, parsed.board.description);
    assert.equal(parseOpenProject(pruneImportDocument(exported, ['title'], 'openproject')).board.description, undefined);
  }
});

test('OpenProject reads status and type resources only for work packages without names', async () => {
  const { readOpenProjectLinkTitles } = await import('../models/lib/apiImport/openproject.js');
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const links = { status: { href: '/api/v3/statuses/4' }, type: { href: '/api/v3/types/2' } };
  const named = { id: 1, status: 'Ready', type: 'Feature', _links: links };
  const read = async href => {
    assert.equal(href, links.status.href);
    return { _type: 'Status', id: 4, name: 'Current status', _links: { self: { href } } };
  };
  const rows = await readOpenProjectLinkTitles(read, [named, { id: 2, type: 'Feature', _links: links }], ['status', 'type']);
  const { tasks } = parseOpenProject({ elements: rows });
  assert.equal(tasks[0].column_name, 'Ready');
  assert.equal(tasks[1].column_name, 'Current status');
  assert.deepEqual(tasks.map(task => task.tags), [['Feature'], ['Feature']]);
  assert.deepEqual(rows[0]._links, links);
  assert.equal(rows[1]._links.status.title, 'Current status');
  assert.deepEqual(await readOpenProjectLinkTitles(() => assert.fail('Unexpected resource lookup'),
    [named], ['status', 'type']), [named]);
});

test('OpenProject member snapshots verify user identity and distinguish unavailable assignees from clears', async () => {
  const { readOpenProjectMemberSnapshots } = await import('../models/lib/apiImport/openproject.js');
  const user = (id, email) => ({ _type: 'User', id, email, _links: { self: { href: '/api/v3/users/' + id } } });
  const task = (id, href, assignee) => ({ id, _links: { assignee: { href } }, _embedded: { assignee } });
  const requests = [];
  const snapshots = await readOpenProjectMemberSnapshots(async href => {
    requests.push(href);
    if (href === '/api/v3/users/23') return user(23, ' Verified@Example.test ');
    if (href === '/api/v3/users/24') return user(27, 'wrong@example.test');
    throw Object.assign(new Error('User is private'), { status: 403 });
  }, [
    task(1, '/api/v3/users/23'),
    task(2, '/api/v3/users/23'),
    task(3, '/api/v3/users/24'),
    task(4, '/api/v3/users/25'),
    task(5, '/api/v3/users/26', user(26, 'embedded@example.test')),
    task(6, '/api/v3/users/28', user(28, 'first@example.test')),
    task(7, '/api/v3/users/28', user(28, 'second@example.test')),
    task(8, 'https://example.test/api/v3/users/23'),
    task(9, '/api/v3/groups/23'),
    task(10, null),
    task(11, undefined),
  ]);
  assert.deepEqual(requests, ['/api/v3/users/23', '/api/v3/users/24', '/api/v3/users/25']);
  assert.deepEqual(snapshots, new Map([
    ['1', { emails: ['verified@example.test'], complete: true }],
    ['2', { emails: ['verified@example.test'], complete: true }],
    ['5', { emails: ['embedded@example.test'], complete: true }],
    ['9', { emails: [], complete: true }],
    ['10', { emails: [], complete: true }],
  ]));
});

test('OpenProject combines selected people roles and keeps partial snapshots', async () => {
  const { readOpenProjectMemberSnapshots } = await import('../models/lib/apiImport/openproject.js');
  const servicePath = '/tracker';
  const assigned = { href: servicePath + '/api/v3/users/23' };
  const responsible = { href: '/api/v3/users/24' };
  const cleared = { href: null };
  const lookups = [];
  const get = async href => {
    lookups.push(href);
    const id = Number(href.split('/').at(-1));
    return { _type: 'User', id, email: id + '@example.test', _links: { self: { href: servicePath + href } } };
  };
  const rows = [
    { id: 1, _links: { assignee: assigned, responsible } },
    { id: 2, _links: { assignee: assigned, responsible: assigned } },
    { id: 3, _links: { responsible } },
    { id: 4, _links: { assignee: cleared, responsible: cleared } },
    { id: 5, _links: { assignee: { href: '/other/api/v3/users/23' } } },
  ];
  assert.deepEqual(await readOpenProjectMemberSnapshots(get, rows, ['assignee', 'responsible'], servicePath), new Map([
    ['1', { emails: ['23@example.test', '24@example.test'], complete: true }],
    ['2', { emails: ['23@example.test'], complete: true }],
    ['3', { emails: ['24@example.test'], complete: false }],
    ['4', { emails: [], complete: true }],
  ]));
  assert.deepEqual(lookups, ['/api/v3/users/23', responsible.href]);
  const origin = 'https://projects.example.test';
  const base = origin + servicePath;
  const [first, , , unassigned] = rows;
  const absolute = { ...first, _links: { ...first._links, assignee: { href: origin + assigned.href } } };
  const snapshots = await readOpenProjectMemberSnapshots(get, [absolute, unassigned],
    ['assignee', 'responsible'], servicePath, base);
  assert.deepEqual(snapshots, new Map([
    ['1', { emails: ['23@example.test', '24@example.test'], complete: true }],
    ['4', { emails: [], complete: true }],
  ]));
  assert.deepEqual(await readOpenProjectMemberSnapshots(get, rows.slice(0, 1), ['responsible'], servicePath), new Map([
    ['1', { emails: ['24@example.test'], complete: true }],
  ]));
});

test('OpenProject watcher snapshots distinguish empty, partial and unavailable lists', async () => {
  const { readOpenProjectWatcherSnapshots } = await import('../models/lib/apiImport/openproject.js');
  const servicePath = '/tracker';
  const base = 'https://projects.example.test' + servicePath;
  const watchPath = id => `/api/v3/work_packages/${id}/watchers`;
  const watcher = (id, email) => ({ _type: 'User', id, email, _links: { self: { href: `${base}/api/v3/users/${id}` } } });
  const workPackages = [1, 2, 3, 4].map(id => ({
    id, _links: { watchers: { href: (id === 4 ? 'https://foreign.example.test/tracker' : base) + watchPath(id) } },
  }));
  const requests = [];
  const snapshots = await readOpenProjectWatcherSnapshots(async url => {
    requests.push(url);
    const [path, query] = url.split('?');
    if (path === watchPath(1)) return { total: 0, _embedded: { elements: [] } };
    if (path === watchPath(2)) {
      const row = new URLSearchParams(query).get('offset') === '1' ? watcher(11, ' Known@Example.test ') : watcher(12);
      return { total: 2, _embedded: { elements: [row] } };
    }
    if (path === '/api/v3/users/12') {
      return { ...watcher(12, 'foreign@example.test'), _links: {
        self: { href: 'https://foreign.example.test/tracker/api/v3/users/12' },
      } };
    }
    throw Object.assign(new Error('Unavailable'), { status: 403 });
  }, workPackages, servicePath, base);
  assert.deepEqual(snapshots, new Map([
    ['1', { emails: [], complete: true }],
    ['2', { emails: ['known@example.test'], complete: false }],
  ]));
  assert.ok(requests.some(url => url.startsWith(`${watchPath(2)}?offset=2&`)));
  assert.ok(requests.includes('/api/v3/users/12'));
  assert.ok(requests.every(url => url.startsWith('/api/v3/') && !url.startsWith(watchPath(4))));
});

test('OpenProject preserves formatted cost totals and respects the selected import fields', async () => {
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const { pruneImportDocument } = await import('../models/lib/importParts.js');
  const { openProjectExportScalarFields } = await import('../models/lib/openProjectApiExport.js');
  const costs = { overallCosts: '1.234,56 €', laborCosts: '1.234,56 €', materialCosts: '0,00 €' };
  const names = { 'OpenProject overall costs': costs.overallCosts, 'OpenProject labor costs': costs.laborCosts,
    'OpenProject unit costs': costs.materialCosts };
  const rows = [{ id: 17, subject: 'Costs', ...costs }];
  const imported = parseOpenProject(rows).tasks[0];
  assert.deepEqual({ ...imported.custom_fields }, names);
  const output = formatters.openproject({ items: [{ cardId: 'card', title: 'Costs', customFields: imported.custom_fields }] });
  for (const [field, value] of Object.entries(costs)) assert.equal(output._embedded.elements[0][field], value);
  assert.deepEqual({ ...parseOpenProject(output).tasks[0].custom_fields }, names);
  const definitions = Object.keys(names).map((name, index) => ({ _id: String(index), name, type: 'text' }));
  const card = { customFields: definitions.map(({ _id, name }) => ({ _id, value: names[name] })) };
  assert.deepEqual(openProjectExportScalarFields(card, definitions), []);
  for (const document of [rows, output]) {
    const datesOnly = pruneImportDocument(structuredClone(document), ['dates'], 'openproject');
    assert.deepEqual({ ...parseOpenProject(datesOnly).tasks[0].custom_fields }, {});
  }
  assert.deepEqual({ ...parseOpenProject(rows, ['dates']).tasks[0].custom_fields }, {});
  for (const rejected of [null, 87, 'Unavailable', '<img src=1>', '1 EUR\n2 EUR']) {
    assert.equal(parseOpenProject([{ ...rows[0], overallCosts: rejected }]).tasks[0].custom_fields['OpenProject overall costs'], undefined);
  }
});

test('OpenProject origin metadata round-trips without changing work package identity', async () => {
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const origin = {
    originSource: 'Jira',
    originId: 'DEMO-17',
    originHost: 'issues.example.test',
    originUrl: 'https://issues.example.test/browse/DEMO-17',
  };
  const parse = row => parseOpenProject({ _embedded: { elements: [{ id: 17, subject: 'Moved task', ...row }] } }).tasks[0];
  const task = parse(origin);
  assert.equal(task.externalId, '17');
  assert.deepEqual(task.custom_fields, {
    'OpenProject origin source': origin.originSource,
    'OpenProject origin identifier': origin.originId,
    'OpenProject origin host': origin.originHost,
    'OpenProject origin URL': origin.originUrl,
  });
  const output = formatters.openproject({ board: { title: 'Board' }, items: [
    { cardId: 'card', title: 'Moved task', customFields: task.custom_fields },
  ] });
  for (const [field, value] of Object.entries(origin)) assert.equal(output._embedded.elements[0][field], value);
  assert.deepEqual(parseOpenProject(output).tasks[0].custom_fields, task.custom_fields);
  const { pruneImportDocument } = await import('../models/lib/importParts.js');
  const native = [{ id: 17, subject: 'Moved task', displayId: 'NEW-17', ...origin }];
  for (const doc of [native, output]) {
    const datesOnly = pruneImportDocument(structuredClone(doc), ['dates'], 'openproject');
    assert.deepEqual(parseOpenProject(datesOnly).tasks[0].custom_fields, {});
    const customOnly = pruneImportDocument(structuredClone(doc), ['custom-fields'], 'openproject');
    assert.equal(parseOpenProject(customOnly).tasks[0].custom_fields['OpenProject origin identifier'], origin.originId);
  }

  for (const originUrl of ['https://user:password@issues.example.test/', 'javascript:example()', '/browse/DEMO-17']) {
    assert.equal(parse({ ...origin, originUrl }).custom_fields['OpenProject origin URL'], undefined);
  }
});

test('OpenProject resolves untitled custom list options through their exact API identities', async () => {
  const { readOpenProjectHierarchyMetadata } = await import('../models/lib/apiImport/openproject.js');
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const ref = id => ({ href: `/api/v3/custom_options/${id}` });
  const schema = {
    customField1: { name: 'Material', type: 'CustomOption' },
    customField2: { name: 'Tags', type: '[]CustomOption',
      _links: { allowedValues: [{ ...ref(10), title: 'Known' }] } },
  };
  const makePackage = id => ({ id, subject: 'Task', _embedded: { schema }, _links: {
    customField1: ref(11),
    customField2: [ref(10), ref(11), ref(12), ref(13), { href: 'https://other.example/14' }],
    customField3: ref(14),
  } });
  const workPackages = [makePackage(1), makePackage(2)];
  const calls = [];
  const metadata = await readOpenProjectHierarchyMetadata(async path => {
    calls.push(path);
    if (path === ref(12).href) throw Object.assign(new Error('Forbidden'), { status: 403 });
    return { _type: 'CustomOption', id: 11, value: 'Copper', _links: { self: ref(11) } };
  }, '5', workPackages);
  assert.deepEqual(calls, [ref(11).href, ref(12).href, ref(13).href]);
  assert.equal(metadata.customFieldCatalogsUnavailable, 2);
  assert.deepEqual(metadata._embedded.customFieldOptions, [{ value: 'Copper', _links: { self: ref(11) } }]);
  const { tasks } = parseOpenProject({ _embedded: { ...metadata._embedded, elements: workPackages } });
  assert.deepEqual(tasks[0].custom_fields, { Material: 'Copper', Tags: ['Known', 'Copper'] });
  assert.deepEqual(tasks[0].custom_field_choice_links.Material, [{ href: ref(11).href, title: 'Copper' }]);
  assert.equal(tasks[0].openProjectHierarchySelections.Tags, undefined, 'an invalid reference does not produce a partial selection');
});

test('OpenProject revisions fetch only matching source paths and round-trip as plain records', async () => {
  const { readOpenProjectWorkPackageDetails } = await import('../models/lib/apiImport/openproject.js');
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const href = '/api/v3/work_packages/16/revisions';
  const record = {
    _type: 'Revision', id: 8, identifier: 'abc123', formattedIdentifier: 'abc',
    createdAt: '2026-12-09T12:01:00Z', authorName: 'Source author',
    message: { format: 'plain', raw: 'Commit summary\nDetails' },
    _links: {
      author: { href: '/api/v3/users/1', title: 'Source author' },
      project: { href: '/api/v3/projects/5', title: 'Source project' },
      showRevision: { href: '/projects/source/repository/revision/abc' },
      self: { href: '/api/v3/revisions/8' },
    },
  };
  const wireRecord = { ...record, message: { ...record.message, html: '<p>Commit summary</p>' } };
  const source = { id: 16, subject: 'Changes', _links: { revisions: { href } } };
  const requests = [];
  const get = async url => {
    if (url.endsWith('/activities_emoji_reactions')) throw Object.assign(new Error('Unavailable'), { status: 404 });
    requests.push(url.split('?')[0]);
    return { total: 1, count: 1, _embedded: { elements: [wireRecord] } };
  };
  const [detail] = await readOpenProjectWorkPackageDetails(get, [source], ['custom-fields']);
  const field = 'OpenProject source revisions';
  const customFields = parseOpenProject([detail]).tasks[0].custom_fields;
  assert.deepEqual(JSON.parse(customFields[field]), [record]);
  const output = formatters.openproject({ items: [{ cardId: 'card', title: source.subject, customFields }] });
  assert.deepEqual(output._embedded.elements[0]._embedded.revisions, [record]);
  assert.equal(parseOpenProject(output).tasks[0].custom_fields[field], customFields[field]);
  const [untrustedLinks] = await readOpenProjectWorkPackageDetails(async () => ({
    total: 1, count: 1, _embedded: { elements: [{ ...wireRecord, _links: {
      author: { href: 'https://other.example/api/v3/users/1' },
      project: { href: '/api/v3/projects/5?access_token=secret' },
      showRevision: { href: '/../projects/source/repository/revision/abc' },
      self: { href: '/api/v3/revisions/9' },
    } }] },
  }), [source], ['revisionRecords'], { requireComplete: true });
  const retained = JSON.parse(parseOpenProject([untrustedLinks]).tasks[0].custom_fields[field]);
  assert.equal(retained[0].identifier, record.identifier);
  assert.equal(retained[0]._links, undefined);
  const [empty] = await readOpenProjectWorkPackageDetails(async () => ({
    total: 0, count: 0, _embedded: { elements: [] },
  }), [source], ['revisionRecords'], { requireComplete: true });
  assert.equal(parseOpenProject([empty]).tasks[0].custom_fields[field], '[]');
  const [external] = await readOpenProjectWorkPackageDetails(get, [{
    ...source, _links: { revisions: { href: 'https://other.example' + href } },
  }], ['custom-fields']);
  assert.equal(parseOpenProject([external]).tasks[0].custom_fields?.[field], undefined);
  assert.deepEqual(requests, [href]);

  const prefixed = { ...source, _links: { revisions: { href: '/tracker' + href } } };
  const prefixedRecord = { ...wireRecord, _links: Object.fromEntries(Object.entries(wireRecord._links)
    .map(([key, link]) => [key, { ...link, href: '/tracker' + link.href }])) };
  const expected = { ...record, _links: { ...record._links,
    showRevision: { href: '/tracker' + record._links.showRevision.href },
  } };
  const getPrefixed = async url => {
    if (url.endsWith('/activities_emoji_reactions')) throw Object.assign(new Error('Unavailable'), { status: 404 });
    requests.push(url.split('?')[0]);
    return { total: 1, count: 1, _embedded: { elements: [prefixedRecord] } };
  };
  for (const [fields, requireComplete] of [[['custom-fields'], false], [['revisionRecords'], true]]) {
    const [detail] = await readOpenProjectWorkPackageDetails(getPrefixed, [prefixed], fields, {
      requireComplete, servicePath: '/tracker',
    });
    const parsed = parseOpenProject([detail]).tasks[0].custom_fields;
    assert.equal(parsed['OpenProject source revisions path'], href);
    assert.deepEqual(JSON.parse(parsed[field]), [expected]);
    const exported = formatters.openproject({ items: [{ cardId: 'card', title: source.subject, customFields: parsed }] });
    assert.deepEqual(exported._embedded.elements[0]._embedded.revisions, [expected]);
  }
  const [embedded] = await readOpenProjectWorkPackageDetails(getPrefixed, [{
    ...prefixed, _embedded: { revisions: { total: 1, _embedded: { elements: [prefixedRecord] } } },
  }], ['custom-fields'], { servicePath: '/tracker' });
  assert.deepEqual(JSON.parse(parseOpenProject([embedded]).tasks[0].custom_fields[field]), [expected]);
  const [pathOnly] = await readOpenProjectWorkPackageDetails(assert.fail, [prefixed], ['revisions'], {
    requireComplete: true, servicePath: '/tracker',
  });
  assert.equal(pathOnly._links.revisions.href, href);
  assert.equal(prefixedRecord._links.self.href, '/tracker' + record._links.self.href);
  assert.deepEqual(requests, [href, href, href]);
  assert.equal(prefixed._links.revisions.href, '/tracker' + href);

  const origin = 'https://tracker.example';
  const base = origin + '/tracker';
  const absolute = record => ({ ...record, _links: Object.fromEntries(Object.entries(record._links)
    .map(([key, link]) => [key, { ...link, href: origin + link.href }])) });
  const absoluteRecord = absolute(prefixedRecord);
  const absoluteSource = absolute(prefixed);
  const page = { total: 1, count: 1, _embedded: { elements: [absoluteRecord] } };
  const [synced] = await readOpenProjectWorkPackageDetails(async address => {
    assert.equal(address.split('?')[0], href);
    return page;
  }, [absoluteSource], ['revisionRecords'], { requireComplete: true, servicePath: '/tracker', base });
  const [imported] = await readOpenProjectWorkPackageDetails(async address => {
    assert.match(address, /activities_emoji_reactions$/);
    throw Object.assign(new Error('Unavailable'), { status: 404 });
  }, [{ ...absoluteSource, _embedded: { revisions: page } }], ['custom-fields'], { servicePath: '/tracker', base });
  for (const result of [synced, imported]) {
    const saved = parseOpenProject([result]).tasks[0].custom_fields;
    assert.equal(saved['OpenProject source revisions path'], href);
    assert.deepEqual(JSON.parse(saved[field]), [expected]);
  }
  for (const target of ['https://foreign.example/tracker', origin + '/other']) {
    const [rejected] = await readOpenProjectWorkPackageDetails(assert.fail, [{
      ...absoluteSource, _links: { revisions: { href: target + href } }, _embedded: { revisions: page },
    }], ['revisionRecords'], { requireComplete: true, servicePath: '/tracker', base });
    assert.equal(rejected._embedded.revisionsUnavailable, true);
    assert.equal(parseOpenProject([rejected]).tasks[0].custom_fields?.[field], undefined);
  }

  const malformedPage = async () => ({ ...page, count: page.total + 1 });
  const [unavailableImport] = await readOpenProjectWorkPackageDetails(malformedPage, [source], ['custom-fields']);
  assert.equal(unavailableImport._embedded.revisionsUnavailable, true);
  assert.match(parseOpenProject([unavailableImport]).warnings.find(warning => warning.path.endsWith('/revisions')).reason,
    /did not provide the revision collection/);
  await assert.rejects(readOpenProjectWorkPackageDetails(malformedPage, [source], ['revisionRecords'],
    { requireComplete: true }), /Invalid OpenProject collection/);

  const withEmbedded = { ...source, _embedded: { revisions: [wireRecord] } };
  for (const status of [403, 404]) {
    const [unavailable] = await readOpenProjectWorkPackageDetails(async url => {
      if (url.startsWith(href + '?')) throw Object.assign(new Error('Unavailable'), { status });
      assert.match(url, /^\/api\/v3\/work_packages\/16\/activities\?/);
      return { total: 0, count: 0, _embedded: { elements: [] } };
    }, [withEmbedded], ['comments', 'revisionRecords'], { requireComplete: true });
    assert.deepEqual(unavailable._embedded, { activities: [], revisionsUnavailable: true });
    const parsed = parseOpenProject([unavailable]);
    assert.equal(parsed.tasks[0].custom_fields?.[field], undefined);
    assert.deepEqual(parsed.warnings.filter(({ path }) => path.endsWith('/revisions')), [{
      path: '/_embedded/elements/0/_embedded/revisions',
      reason: 'OpenProject did not provide the revision collection.',
    }]);
  }

  const [unlinked] = await readOpenProjectWorkPackageDetails(
    () => assert.fail('Sync must only fetch a matching revision link'),
    [{ ...withEmbedded, _links: {} }], ['revisionRecords'], { requireComplete: true },
  );
  assert.equal(parseOpenProject([unlinked]).tasks[0].custom_fields?.[field], undefined);
});

test('OpenProject reads full target planning details when only an observed version summary is embedded', async () => {
  const { readOpenProjectPlanning } = await import('../models/lib/apiImport/openproject.js');
  const href = '/api/v3/versions/8';
  const summary = { id: 8, name: 'Release' };
  const full = { ...summary, status: 'locked', startDate: '2028-03-01', endDate: '2028-03-15' };
  const workPackages = [{
    _links: { targetVersions: [{ href }] },
    _embedded: { observedInVersions: [summary] },
  }];
  assert.deepEqual(await readOpenProjectPlanning(() => assert.fail('Unexpected lookup'), workPackages, 'version',
    { onlyUntitled: true }), [summary]);
  assert.deepEqual(await readOpenProjectPlanning(async path => {
    assert.equal(path, href);
    return full;
  }, workPackages, 'version'), [full]);
  assert.deepEqual(await readOpenProjectPlanning(async () => {
    throw Object.assign(new Error('Forbidden'), { status: 403 });
  }, workPackages, 'version'), [summary]);
  const base = 'https://projects.example.test/tracker';
  const represented = { ...full, _links: { self: { href: base + href } } };
  assert.deepEqual(await readOpenProjectPlanning(async () => represented, workPackages, 'version', { base }), [represented]);
  for (const service of ['https://foreign.example.test/tracker', 'https://projects.example.test/other']) {
    const foreign = { ...full, _links: { self: { href: service + href } } };
    await assert.rejects(() => readOpenProjectPlanning(async () => foreign, workPackages, 'version', { base }),
      /Invalid OpenProject planning resource/);
    const badEmbedded = [{ ...workPackages[0], _embedded: { targetVersions: [foreign] } }];
    assert.deepEqual(await readOpenProjectPlanning(async () => represented, badEmbedded, 'version', { base }), [represented]);
  }
  const mismatches = [
    { ...full, _type: 'Sprint' },
    { ...full, _links: { self: { href: '/api/v3/versions/9' } } },
  ];
  for (const mismatch of mismatches) {
    await assert.rejects(() => readOpenProjectPlanning(async () => mismatch, workPackages, 'version'),
      /Invalid OpenProject planning resource/);
    const badEmbedded = [{ ...workPackages[0], _embedded: { targetVersions: [mismatch] } }];
    assert.deepEqual(await readOpenProjectPlanning(async () => full, badEmbedded, 'version'), [full]);
  }
});

test('OpenProject planning reads title-only sprints through a matching embedded identity', async () => {
  const { readOpenProjectPlanning } = await import('../models/lib/apiImport/openproject.js');
  const sprint = { id: 8, name: 'Sprint', _type: 'Sprint', _links: { self: { href: '/api/v3/sprints/8' } } };
  const read = record => readOpenProjectPlanning(() => assert.fail('Unexpected lookup'), [
    { _links: { sprint: { title: 'Sprint' } }, _embedded: { sprint: record } },
  ], 'sprint');
  assert.deepEqual(await read(sprint), [sprint]);
  assert.deepEqual(await read({ ...sprint, _type: 'Version' }), []);
  assert.deepEqual(await read({ ...sprint, _links: { self: { href: '/api/v3/sprints/9' } } }), []);
});

test('OpenProject typed choice imports reject a different resource or cardinality', async () => {
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const schemas = [{ customField1: { name: 'Release choice', type: 'Version' } }];
  const option = { href: '/api/v3/custom_options/2', title: 'Unrelated option' };
  const version = { href: '/api/v3/versions/3', title: 'Milestone 3' };
  const elements = [option, [version], version, { href: null }, []].map((link, index) => ({
    id: index + 1, subject: 'Work package ' + index, _links: { customField1: link },
  }));
  const { tasks, unsupported } = parseOpenProject({ _embedded: { schemas, elements } });
  assert.deepEqual(tasks.map(task => task.custom_fields), [
    {}, {}, { 'Release choice': 'Milestone 3' }, { 'Release choice': '' }, {},
  ]);
  assert.deepEqual(unsupported.map(row => row.path), [
    '/_embedded/elements/0/_links/customField1', '/_embedded/elements/1/_links/customField1',
    '/_embedded/elements/4/_links/customField1',
  ]);
});

test('OpenProject reads advertised file link records for import and Sync', async () => {
  const { readOpenProjectWorkPackageDetails } = await import('../models/lib/apiImport/openproject.js');
  const path = '/api/v3/work_packages/16/file_links';
  const workPackage = { id: 16, _links: { fileLinks: { href: path } } };
  const rows = [1, 2].map(id => ({ id, _type: 'FileLink', originData: { id, name: 'Report ' + id } }));
  const offsets = [];
  const get = async address => {
    const url = new URL(address, 'https://tracker.example');
    assert.equal(url.pathname, path);
    const offset = Number(url.searchParams.get('offset'));
    offsets.push(offset);
    return { total: 2, count: 1, _embedded: { elements: [rows[offset - 1]] } };
  };
  const [detail] = await readOpenProjectWorkPackageDetails(get, [workPackage], ['fileLinkRecords'], { requireComplete: true });
  assert.deepEqual(detail._embedded.fileLinks, rows);
  assert.deepEqual(offsets, [1, 2]);
  for (const [containerId, accepted] of [[16, true], [17, false]]) {
    const linked = { ...rows[0], _links: { container: { href: '/api/v3/work_package/' + containerId } } };
    const [result] = await readOpenProjectWorkPackageDetails(async () => ({
      total: 1, count: 1, _embedded: { elements: [linked] },
    }), [workPackage], ['fileLinkRecords'], { requireComplete: true });
    assert.deepEqual(result._embedded.fileLinks, accepted ? [linked] : undefined);
    assert.equal(result._embedded.fileLinksUnavailable, accepted ? undefined : true);
  }
  const [unavailable] = await readOpenProjectWorkPackageDetails(async () => {
    throw Object.assign(new Error('Forbidden'), { status: 403 });
  }, [{ ...workPackage, _embedded: { fileLinks: rows } }], ['fileLinkRecords'], { requireComplete: true });
  assert.equal(unavailable._embedded.fileLinks, undefined);
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const parsed = parseOpenProject([unavailable]);
  assert.match(parsed.warnings[0].reason, /did not provide the file link collection/);
  assert.equal(parsed.tasks[0].custom_fields['OpenProject source file link records'], undefined);
});

test('OpenProject board import reports incomplete file and repository collections independently', async () => {
  const { readOpenProjectWorkPackageDetails } = await import('../models/lib/apiImport/openproject.js');
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const path = '/api/v3/work_packages/16';
  const workPackage = { id: 16, subject: 'Report', _links: {
    fileLinks: { href: path + '/file_links' },
    repositoryIssues: { href: path + '/repository_issues' },
  } };
  const get = async address => {
    const { pathname } = new URL(address, 'https://tracker.example');
    if (pathname === path + '/activities_emoji_reactions') throw Object.assign(new Error('Unavailable'), { status: 404 });

    assert.ok([path + '/file_links', path + '/repository_issues'].includes(pathname));
    return { total: 2, _embedded: { elements: [{ id: 1 }] } };
  };
  const [detail] = await readOpenProjectWorkPackageDetails(get, [workPackage], ['custom-fields']);
  assert.equal(detail._embedded.fileLinksUnavailable, true);
  assert.equal(detail._embedded.repositoryIssuesUnavailable, true);
  const parsed = parseOpenProject([detail]);
  assert.equal(parsed.tasks[0].title, 'Report');
  assert.deepEqual(parsed.warnings.map(({ path }) => path).sort(), [
    '/_embedded/elements/0/_embedded/fileLinks',
    '/_embedded/elements/0/_embedded/repositoryIssues',
  ]);
  await assert.rejects(readOpenProjectWorkPackageDetails(get, [workPackage],
    ['fileLinkRecords', 'repositoryIssueRecords'], { requireComplete: true }), /Invalid or repeated OpenProject item/);
});

test('OpenProject preserves file links from an installation under a URL prefix', async () => {
  const { readOpenProjectWorkPackageDetails } = await import('../models/lib/apiImport/openproject.js');
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const base = '/tracker';
  const workPackagePath = '/api/v3/work_packages/16';
  const path = workPackagePath + '/file_links';
  const workPackage = { id: 16, subject: 'Report', _links: { fileLinks: { href: base + path } } };
  const record = {
    _type: 'FileLink', id: 1, originData: { id: 'report', name: 'Report.pdf' },
    _links: {
      storage: { href: '/api/v3/storages/3' },
      container: { href: workPackagePath },
      self: { href: path + '/1' },
      staticOriginOpen: { href: path + '/1/open' },
      staticOriginOpenLocation: { href: path + '/1/open?location=true' },
      staticOriginDownload: { href: path + '/1/download' },
    },
  };
  const wireRecord = { ...record, _links: Object.fromEntries(Object.entries(record._links)
    .map(([key, { href }]) => [key, { href: base + href }])) };
  const page = elements => ({ count: elements.length, total: elements.length, _embedded: { elements } });
  const get = row => async address => {
    if (address.endsWith('/activities_emoji_reactions')) throw Object.assign(new Error('Unavailable'), { status: 404 });
    assert.equal(address.split('?')[0], path);
    return page([row]);
  };
  const field = 'OpenProject source file link records';
  const pathField = 'OpenProject source file links path';
  const origin = 'https://projects.example.test';
  for (const host of ['', origin]) {
    const source = { ...workPackage, _links: { fileLinks: { href: host + base + path } } };
    const row = { ...wireRecord, _links: Object.fromEntries(Object.entries(wireRecord._links)
      .map(([key, { href }]) => [key, { href: host + href }])) };
    for (const [fields, requireComplete] of [[['custom-fields'], false], [['fileLinkRecords'], true]]) {
      const [detail] = await readOpenProjectWorkPackageDetails(get(row), [source], fields, {
        requireComplete, servicePath: base, ...(host ? { base: host + base } : {}),
      });
      const customFields = parseOpenProject([detail]).tasks[0].custom_fields;
      assert.equal(customFields[pathField], path);
      assert.deepEqual(JSON.parse(customFields[field]), [record]);
      const output = formatters.openproject({ items: [{ cardId: 'card', title: workPackage.subject, customFields }] });
      assert.deepEqual(output._embedded.elements[0]._embedded.fileLinks, [record]);
      assert.equal(parseOpenProject(output).tasks[0].custom_fields[field], customFields[field]);
    }
  }
  for (const address of ['https://foreign.example.test/tracker', origin + '/other']) {
    const row = { ...wireRecord, _links: { container: { href: address + workPackagePath } } };
    const [detail] = await readOpenProjectWorkPackageDetails(get(row), [workPackage], ['fileLinkRecords'], {
      requireComplete: true, servicePath: base, base: origin + base,
    });
    assert.equal(detail._embedded.fileLinksUnavailable, true);
    assert.equal(parseOpenProject([detail]).tasks[0].custom_fields[field], undefined);
  }
  assert.equal(workPackage._links.fileLinks.href, base + path);
  assert.equal(wireRecord._links.self.href, base + path + '/1');
  const [pathOnly] = await readOpenProjectWorkPackageDetails(assert.fail, [workPackage], ['fileLinks'], {
    requireComplete: true, servicePath: base,
  });
  assert.equal(pathOnly._links.fileLinks.href, path);
  const [foreign] = await readOpenProjectWorkPackageDetails(assert.fail, [{
    ...workPackage, _links: { fileLinks: { href: '/other' + path } },
  }], ['fileLinkRecords'], { requireComplete: true, servicePath: base });
  assert.equal(foreign._embedded.fileLinks, undefined);
  const [wrongContainer] = await readOpenProjectWorkPackageDetails(async () => page([{
    ...wireRecord, _links: { container: { href: base + '/api/v3/work_packages/17' } },
  }]), [workPackage], ['fileLinkRecords'], { requireComplete: true, servicePath: base });
  assert.equal(wrongContainer._embedded.fileLinksUnavailable, true);
  const [empty] = await readOpenProjectWorkPackageDetails(async () => page([]), [workPackage], ['fileLinkRecords'], {
    requireComplete: true, servicePath: base,
  });
  assert.equal(parseOpenProject([empty]).tasks[0].custom_fields[field], '[]');
});

test('OpenProject reads advertised repository issue pages and preserves permission failures', async () => {
  const { readOpenProjectWorkPackageDetails } = await import('../models/lib/apiImport/openproject.js');
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const path = '/api/v3/work_packages/16/repository_issues';
  const workPackage = { id: 16, subject: 'Issue links', _links: { repositoryIssues: { href: '/tracker' + path } } };
  const rows = [1, 2].map(id => ({ _type: 'RepositoryIssue', id, displayId: String(id + 10), title: 'Linked issue ' + id }));
  const offsets = [];
  const get = async address => {
    const url = new URL(address, 'https://tracker.example');
    assert.equal(url.pathname, path);
    const offset = Number(url.searchParams.get('offset'));
    offsets.push(offset);
    return { total: 2, count: 1, _embedded: { elements: [rows[offset - 1]] } };
  };
  const options = { requireComplete: true, servicePath: '/tracker' };
  const [detail] = await readOpenProjectWorkPackageDetails(get, [workPackage], ['repositoryIssueRecords'], options);
  assert.deepEqual(offsets, [1, 2]);
  assert.deepEqual(detail._embedded.repositoryIssues, rows);
  const [unavailable] = await readOpenProjectWorkPackageDetails(async () => {
    throw Object.assign(new Error('Forbidden'), { status: 403 });
  }, [detail], ['repositoryIssueRecords'], options);
  assert.equal(unavailable._embedded.repositoryIssues, undefined);
  const parsed = parseOpenProject([unavailable]);
  assert.match(parsed.warnings[0].reason, /did not provide the repository collection/);
  const [foreign] = await readOpenProjectWorkPackageDetails(() => assert.fail('followed an unrelated path'), [{
    ...detail, _links: { repositoryIssues: { href: 'https://other.invalid' + path } },
  }], ['repositoryIssueRecords'], options);
  assert.equal(foreign._embedded.repositoryIssues, undefined);
});

test('OpenProject repository merge requests, branches and commits round-trip independently', async () => {
  const { readOpenProjectWorkPackageDetails } = await import('../models/lib/apiImport/openproject.js');
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const fixtures = [
    { key: 'repositoryMergeRequests', resource: 'repository_merge_requests', name: 'merge requests',
      row: { _type: 'RepositoryMergeRequest', id: 21, displayId: '51', title: 'Update tests',
        description: { format: 'markdown', raw: 'Test notes' },
        _links: { pipelines: { href: '/api/v3/repository_merge_requests/21/repository_pipelines' } } } },
    { key: 'repositoryBranches', resource: 'repository_branches', name: 'branches',
      row: { _type: 'RepositoryBranch', id: 21, name: 'update/tests',
        _links: { workPackage: { href: '/api/v3/work_packages/16' } } } },
    { key: 'repositoryCommits', resource: 'repository_commits', name: 'commits',
      row: { _type: 'RepositoryCommit', id: 21, sha: '1234567890abcdef1234567890abcdef12345678', authorName: 'Example Author',
        authoredAt: '2026-10-01T12:00:00Z', message: { format: 'plain', raw: 'Update tests' } } },
  ].map(item => ({ ...item, path: '/api/v3/work_packages/16/' + item.resource }));
  const workspace = { id: 16, subject: 'Issue links', _links: Object.fromEntries(fixtures.map(({ key, path }) => [key, { href: path }])) };
  const get = async address => {
    const path = new URL(address, 'https://tracker.example').pathname;
    if (path.endsWith('/activities_emoji_reactions')) throw Object.assign(new Error('Unavailable'), { status: 404 });
    if (path === '/api/v3/repository_merge_requests/21/repository_pipelines') {
      return { total: 0, count: 0, _embedded: { elements: [] } };
    }
    const fixture = fixtures.find(item => item.path === path);
    assert.ok(fixture, path);
    return { total: 1, count: 1, _embedded: { elements: [fixture.row] } };
  };
  const [detail] = await readOpenProjectWorkPackageDetails(get, [workspace], ['custom-fields']);
  const customFields = parseOpenProject([detail]).tasks[0].custom_fields;
  const exported = formatters.openproject({ items: [{ cardId: 'card', title: workspace.subject, customFields }] });
  for (const { key, name, row } of fixtures) {
    const field = 'OpenProject source repository ' + name;
    assert.deepEqual(JSON.parse(customFields[field]), [row]);
    assert.deepEqual(exported._embedded.elements[0]._embedded[key], [row]);
    assert.equal(parseOpenProject(exported).tasks[0].custom_fields[field], customFields[field]);
  }
  const [wrongBranch] = await readOpenProjectWorkPackageDetails(async () => ({
    total: 1, count: 1, _embedded: { elements: [{ ...fixtures[1].row,
      _links: { workPackage: { href: '/api/v3/work_packages/17' } } }] },
  }), [workspace], ['repositoryBranchRecords'], { requireComplete: true });
  assert.equal(wrongBranch._embedded.repositoryBranches, undefined);
  assert.equal(wrongBranch._embedded.repositoryBranchesUnavailable, true);
});

test('OpenProject preserves linked legacy GitHub pull requests as merge-request records', async () => {
  const { readOpenProjectWorkPackageDetails } = await import('../models/lib/apiImport/openproject.js');
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const endpoint = '/api/v3/work_packages/16/github_pull_requests';
  const source = { id: 16, subject: 'Deploy', _links: { github_pull_requests: { href: endpoint } } };
  const check = { _type: 'GithubCheckRun', id: 11, name: 'CI', status: 'completed', conclusion: 'success',
    outputTitle: 'Tests passed', outputSummary: 'Build passed\nTests passed',
    appOwnerAvatarUrl: 'https://github.com/actions.png', completedAt: '2026-12-09T12:00:00Z' };
  const pull = { _type: 'GithubPullRequest', id: 7, number: 31, title: 'Deployment checks', state: 'closed',
    merged: true, draft: false, mergedAt: '2026-12-09T12:01:00Z',
    repository: 'org/repo', repositoryHtmlUrl: 'https://github.com/org/repo', htmlUrl: 'https://github.com/org/repo/pull/31',
    commentsCount: 0, reviewCommentsCount: 2, additionsCount: 5, deletionsCount: 1, changedFilesCount: 2,
    labels: [{ name: 'reviewed', color: '#663399' }, { name: 'pending', color: '#666' },
      { name: 'unknown color', color: 'invalid' }],
    body: { format: 'markdown', raw: 'Keep this description', html: '<p>Keep this description</p>' },
    _embedded: {
      mergedBy: { login: 'merger' },
      githubUser: { login: 'reviewer', avatarUrl: 'https://github.com/reviewer.png' },
      checkRuns: [{ ...check, id: undefined,
        _links: { self: { href: 'github_check_run/11' } }, detailsUrl: 'invalid' }],
    } };
  const get = async address => {
    assert.equal(new URL(address, 'https://fixture.example').pathname, endpoint);
    return { total: 1, count: 1, _embedded: { elements: [pull] } };
  };
  const [detail] = await readOpenProjectWorkPackageDetails(get, [source], ['repositoryMergeRequestRecords'], { requireComplete: true });
  const field = 'OpenProject source repository merge requests';
  const customFields = parseOpenProject([detail]).tasks[0].custom_fields;
  assert.deepEqual(JSON.parse(customFields[field]), [{
    _type: 'RepositoryMergeRequest', id: 7, displayId: '31', title: 'Deployment checks', state: 'merged',
    projectName: 'org/repo', webUrl: pull.htmlUrl, description: { format: 'markdown', raw: 'Keep this description' },
    repositoryUrl: pull.repositoryHtmlUrl, draft: false, merged: true, mergedAt: pull.mergedAt,
    commentsCount: 0, reviewCommentsCount: 2, additionsCount: 5, deletionsCount: 1, changedFilesCount: 2,
    labels: [{ title: 'reviewed', color: '#663399' }, { title: 'pending', color: '#666' },
      { title: 'unknown color' }],
    author: { username: 'reviewer', avatarUrl: 'https://github.com/reviewer.png' },
    mergedBy: { username: 'merger' }, githubCheckRuns: [check],
  }]);
  const output = formatters.openproject({ items: [{ cardId: 'card', title: source.subject, customFields }] });
  assert.equal(parseOpenProject(output).tasks[0].custom_fields[field], customFields[field]);
  const incomplete = structuredClone(detail);
  incomplete._embedded.repositoryMergeRequests[0].githubCheckRuns.push(check);
  assert.equal(parseOpenProject([incomplete]).tasks[0].custom_fields?.[field], undefined);
  const [wrong] = await readOpenProjectWorkPackageDetails(() => assert.fail('Unexpected request'), [
    { ...source, _links: { github_pull_requests: { href: '/api/v3/work_packages/17/github_pull_requests' } } },
  ], ['repositoryMergeRequestRecords'], { requireComplete: true });
  assert.equal(wrong._embedded.repositoryMergeRequests, undefined);
});

test('OpenProject imports and exports pipeline records from complete merge request collections', async () => {
  const { readOpenProjectWorkPackageDetails } = await import('../models/lib/apiImport/openproject.js');
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const mergeRequests = '/api/v3/work_packages/16/repository_merge_requests';
  const pipelinePath = id => `/api/v3/repository_merge_requests/${id}/repository_pipelines`;
  const source = { id: 16, subject: 'Deploy', _links: { repositoryMergeRequests: { href: mergeRequests } } };
  const id = 21;
  const pipeline = { _type: 'RepositoryPipeline', id: 31, status: 'success',
    startedAt: '2026-10-01T12:00:00Z', completedAt: '2026-10-01T12:10:00Z',
    webUrl: 'https://tracker.example/pipeline', detailsUrl: 'https://tracker.example/jobs',
    _links: { mergeRequest: { href: '/api/v3/repository_merge_requests/21' } } };
  const collection = (rows, total = rows.length) => ({ total, count: rows.length, _embedded: { elements: rows } });
  const mergeRequest = value => ({ _type: 'RepositoryMergeRequest', id: value, title: 'Deploy', displayId: String(value),
    _links: { pipelines: { href: pipelinePath(value) } } });
  const paths = [];
  let mode = '';
  const get = async address => {
    const url = new URL(address, 'https://tracker.example');
    paths.push(url.pathname);
    if (url.pathname === mergeRequests) {
      if (mode === 'empty') return collection([]);
      const second = mergeRequest(id + 1);
      if (mode === 'foreign') second._links.pipelines.href = pipelinePath(id + 2);
      return collection([mergeRequest(id), second]);
    }
    if (url.pathname === pipelinePath(id)) {
      const firstPage = url.searchParams.get('offset') === '1';
      return collection([firstPage ? pipeline : { ...pipeline, id: 32, status: 'running' }], 2);
    }
    assert.equal(url.pathname, pipelinePath(id + 1));
    if (mode === 'denied') throw Object.assign(new Error('Forbidden'), { status: 403 });
    return collection([]);
  };
  const read = async () => (await readOpenProjectWorkPackageDetails(get, [source], ['repositoryPipelineRecords'], { requireComplete: true }))[0];
  const loaded = await read();
  assert.deepEqual(paths, [mergeRequests, pipelinePath(id), pipelinePath(id), pipelinePath(id + 1)]);
  assert.deepEqual(loaded._embedded.repositoryPipelines, [pipeline, { ...pipeline, id: 32, status: 'running' }]);
  const field = 'OpenProject source repository pipelines';
  const customFields = parseOpenProject([loaded]).tasks[0].custom_fields;
  const exported = formatters.openproject({ items: [{ cardId: 'card', title: source.subject, customFields }] });
  assert.deepEqual(exported._embedded.elements[0]._embedded.repositoryPipelines, loaded._embedded.repositoryPipelines);
  assert.equal(parseOpenProject(exported).tasks[0].custom_fields[field], customFields[field]);
  const base = 'https://tracker.example/tracker';
  const absolute = record => ({ ...record, _links: Object.fromEntries(Object.entries(record._links)
    .map(([key, link]) => [key, { ...link, href: base + link.href }])) });
  const absoluteGet = async address => {
    const result = await get(address);
    return collection(result._embedded.elements.map(absolute), result.total);
  };
  const [absoluteDetail] = await readOpenProjectWorkPackageDetails(absoluteGet, [absolute(source)],
    ['repositoryPipelineRecords'], { requireComplete: true, servicePath: '/tracker', base });
  assert.deepEqual(absoluteDetail._embedded.repositoryPipelines, loaded._embedded.repositoryPipelines);
  assert.equal(parseOpenProject([absoluteDetail]).tasks[0].custom_fields[field], customFields[field]);
  for (const prefix of ['https://other.example/tracker', 'https://tracker.example/other']) {
    const [unavailable] = await readOpenProjectWorkPackageDetails(async address => {
      const result = await absoluteGet(address);
      if (address.startsWith(pipelinePath(id) + '?')) {
        result._embedded.elements[0]._links.mergeRequest.href = prefix + '/api/v3/repository_merge_requests/21';
      }
      return result;
    }, [absolute(source)], ['repositoryPipelineRecords'], { requireComplete: true, servicePath: '/tracker', base });
    assert.equal(unavailable._embedded.repositoryPipelines, undefined);
    assert.equal(unavailable._embedded.repositoryPipelinesUnavailable, true);
  }
  for (mode of ['foreign', 'denied']) {
    const incomplete = await read();
    assert.equal(incomplete._embedded.repositoryPipelines, undefined);
    assert.equal(incomplete._embedded.repositoryPipelinesUnavailable, true);
    assert.equal(parseOpenProject([incomplete]).tasks[0].custom_fields[field], undefined);
  }
  mode = 'empty';
  assert.deepEqual((await read())._embedded.repositoryPipelines, []);
});

test('OpenProject attachment Sync requires complete and correctly scoped attachment metadata', async () => {
  const { openProjectSyncAttachmentSnapshot, readOpenProjectWorkPackageDetails } = await import('../models/lib/apiImport/openproject.js');
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const file = {
    _type: 'Attachment', id: 12, fileName: 'Report.txt', fileSize: 10, status: 'uploaded',
    _links: { container: { href: '/api/v3/work_packages/9' }, downloadLocation: { href: 'https://other.invalid/private' } },
  };
  const expected = [{
    name: 'Report.txt', size: 10, path: '/api/v3/attachments/12/content', revision: '["Report.txt",10,""]',
  }];
  assert.deepEqual(openProjectSyncAttachmentSnapshot([file], 9), expected);
  const base = 'https://projects.example.test/openproject';
  for (const [prefix, result] of [
    ['', expected], ['/openproject', expected], [base, expected],
    ['/other', undefined], ['https://other.example.test/openproject', undefined],
  ]) {
    const [row] = await readOpenProjectWorkPackageDetails(async () => ({ total: 1, _embedded: { elements: [{
      ...file, _links: { container: { href: prefix + '/api/v3/work_packages/9' } },
    }] } }), [{ id: 9 }], ['attachments'], { requireComplete: true, servicePath: '/openproject', base });
    assert.deepEqual(openProjectSyncAttachmentSnapshot(row._embedded.attachments, 9), result);
  }
  const path = '/api/v3/work_packages/9';
  const content = '/api/v3/attachments/12/content';
  const attachment = owner => ({ ...file, _links: {
    container: { href: owner }, downloadLocation: { href: content },
  } });
  const page = (...elements) => ({ total: elements.length, _embedded: { elements } });
  const options = { servicePath: '/openproject', base };
  for (const owner of [base + '/api/v3/work_packages/91', 'https://other.example.test/openproject' + path]) {
    const source = { id: 9, subject: 'Package', _embedded: { attachments: page(attachment(owner)) } };
    const [recovered] = await readOpenProjectWorkPackageDetails(async () => page(attachment(base + path)),
      [source], ['attachments'], options);
    assert.deepEqual(parseOpenProject([recovered]).tasks[0].attachments, expected);
    const [unavailable] = await readOpenProjectWorkPackageDetails(async () => page(attachment(owner)),
      [source], ['attachments'], options);
    const parsed = parseOpenProject([unavailable]);
    assert.equal(parsed.tasks[0].attachments, undefined);
    assert.match(parsed.warnings[0].reason, /did not provide attachments for this work package/);
  }
  const malformedPage = async () => ({ ...page(attachment(base + path)), count: 2 });
  const packageWithoutFiles = { id: 9, subject: 'Package' };
  const [missing] = await readOpenProjectWorkPackageDetails(malformedPage, [packageWithoutFiles], ['attachments'], options);
  const partial = parseOpenProject([missing]);
  assert.equal(partial.tasks[0].title, 'Package');
  assert.equal(partial.tasks[0].attachments, undefined);
  assert.match(partial.warnings[0].reason, /did not provide attachments for this work package/);
  await assert.rejects(readOpenProjectWorkPackageDetails(
    malformedPage, [packageWithoutFiles], ['attachments'], { ...options, requireComplete: true },
  ), /Invalid OpenProject collection/);
  const [embedded] = await readOpenProjectWorkPackageDetails(assert.fail, [{
    id: 9, subject: 'Package', _embedded: { attachments: page(attachment(base + path)) },
  }], ['attachments'], options);
  assert.deepEqual(parseOpenProject([embedded]).tasks[0].attachments, expected);
  for (const prefix of ['', '/openproject', base]) {
    const row = attachment(base + path);
    row._links.downloadLocation.href = prefix + content;
    const [normalized] = await readOpenProjectWorkPackageDetails(assert.fail, [{
      id: 9, subject: 'Package', _embedded: { attachments: [row] },
    }], ['attachments'], options);
    assert.deepEqual(parseOpenProject([normalized]).tasks[0].attachments, expected);
  }
  const ordinaryImport = row => parseOpenProject([{ id: 9, subject: 'Package',
    _embedded: { attachments: [row] } }]).tasks[0].attachments[0];
  assert.equal(ordinaryImport(file).revision, undefined);
  assert.equal(ordinaryImport(attachment(path + '1')).revision, undefined);
  assert.equal(ordinaryImport({ ...attachment(path), fileSize: -1 }).revision, undefined);
  const parse = attachments => parseOpenProject([{ id: 9, subject: 'Package', _embedded: { attachments } }],
    undefined, { forSync: true }).tasks[0].attachments;
  assert.deepEqual(parse([file]), expected);
  const hash = 'a'.repeat(32);
  assert.deepEqual(parse([{ ...file, digest: { algorithm: 'MD5', hash: hash.toUpperCase() } }])[0].checksum,
    { algorithm: 'md5', hash });
  assert.equal(parse([{ ...file, digest: { algorithm: 'md5', hash: 'bad' } }]), undefined);
  assert.deepEqual(parse([]), []);
  for (const rows of [undefined, [file, file], [{ ...file, status: 'prepared' }],
    [{ ...file, _links: { container: { href: '/api/v3/work_packages/91' } } }]]) {
    assert.equal(parse(rows), undefined);
  }
});

test('OpenProject shared sprint listings do not fall back after a partial response', async () => {
  const { readOpenProjectAssignableSprints } = await import('../models/lib/apiImport/openproject.js');
  const called = [];
  await assert.rejects(readOpenProjectAssignableSprints(async path => {
    const url = new URL(path, 'https://projects.example.test');
    called.push(url.pathname);
    if (url.searchParams.get('offset') === '1') return { total: 2, _embedded: { elements: [{ id: 1 }] } };
    throw Object.assign(new Error('Unavailable'), { status: 404 });
  }, '7'), { status: 404 });
  assert.deepEqual(called, ['/api/v3/projects/7/sprints', '/api/v3/projects/7/sprints']);
});

test('OpenProject resolves untitled custom versions, including versions outside the choice catalog', async () => {
  const { readOpenProjectHierarchyMetadata } = await import('../models/lib/apiImport/openproject.js');
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const ref = id => ({ href: `/api/v3/versions/${id}` });
  const version = (id, name) => ({ _type: 'Version', id, name, _links: { self: ref(id) } });
  const catalog = '/api/v3/workspaces/5/versions';
  const schema = {
    customField1: { name: 'Release', type: 'Version' },
    customField2: { name: 'Related releases', type: '[]Version', _links: { allowedValues: { href: catalog } } },
    customField3: { name: 'Invalid shape', type: 'Version' },
  };
  const makePackage = id => ({ id, subject: 'Task', _embedded: { schema }, _links: {
    customField1: ref(7),
    customField2: [ref(6), ref(7), ref(8), ref(9), { href: 'https://other.example/api/v3/versions/10' }],
    customField3: [ref(11)],
  } });
  const elements = [makePackage(1), makePackage(2)];
  const calls = [];
  const metadata = await readOpenProjectHierarchyMetadata(async path => {
    calls.push(path);
    if (path === catalog) return { _type: 'Collection', total: 1, _embedded: { elements: [version(6, 'Current')] } };
    if (path === ref(7).href) return version(7, 'Archived');
    if (path === ref(8).href) throw Object.assign(new Error('Forbidden'), { status: 403 });
    if (path === ref(9).href) return version(10, 'Wrong version');
    assert.fail(path);
  }, '5', elements);
  assert.deepEqual(calls, [catalog, ref(7).href, ref(8).href, ref(9).href]);
  assert.equal(metadata.customFieldCatalogsUnavailable, 2);
  const document = { ...metadata, _embedded: { ...metadata._embedded, elements } };
  const [task] = parseOpenProject(document).tasks;
  assert.deepEqual(task.custom_fields, { Release: 'Archived', 'Related releases': ['Current', 'Archived'] });
  const [synced] = parseOpenProject(document, ['custom-fields'], { forSync: true }).tasks;
  assert.deepEqual(synced.openProjectHierarchySelections.Release, [ref(7).href]);
  const output = formatters.openproject({ items: [{
    cardId: 'card', title: 'Task', customFields: task.custom_fields,
    customFieldChoiceLinks: task.custom_field_choice_links,
    customFieldTypes: task.custom_field_types,
  }] });
  assert.equal(parseOpenProject(output).tasks[0].custom_fields.Release, 'Archived');
});

test('OpenProject imports prefixed custom choice catalogs and exact option identities', async () => {
  const { fetch } = await import('../models/lib/apiImport/openproject.js');
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const prefix = '/tracker';
  const base = 'https://example.test' + prefix;
  const catalog = '/api/v3/workspaces/5/versions';
  const version = '/api/v3/versions/6';
  const option = '/api/v3/custom_options/10';
  const inlineOption = '/api/v3/custom_options/11';
  const reads = [];
  const doc = await fetch({ url: base, token: 'fixture' }, '5', async url => {
    const { pathname } = new URL(url);
    assert.ok(pathname.startsWith(prefix + '/'));
    const path = pathname.slice(prefix.length);
    reads.push(path);
    if (path === '/api/v3/projects/5') return { id: 5, name: 'Planning' };
    if (path === '/api/v3/projects/5/work_packages') return { total: 1, _embedded: { elements: [{
      id: 1, subject: 'Task',
      _links: { customField1: { href: prefix + version }, customField2: { href: prefix + option },
        customField3: { href: prefix + inlineOption } },
      _embedded: { schema: {
        customField1: { name: 'Release', type: 'Version', _links: { allowedValues: { href: prefix + catalog } } },
        customField2: { name: 'Material', type: 'CustomOption' },
        customField3: { name: 'Finish', type: 'CustomOption', _links: {
          allowedValues: [{ href: prefix + inlineOption, title: 'Satin' }],
        } },
      } },
    }] } };
    if (path === catalog) return { _type: 'Collection', total: 1, _embedded: { elements: [
      { _type: 'Version', id: 6, name: 'Current', _links: { self: { href: prefix + version } } },
    ] } };
    if (path === option) return { _type: 'CustomOption', id: 10, value: 'Copper', _links: { self: { href: prefix + option } } };
    if (path.endsWith('/activities_emoji_reactions')) throw Object.assign(new Error('Unavailable'), { status: 404 });
    assert.fail(path);
  }, ['custom-fields']);
  assert.ok(reads.includes(catalog));
  assert.ok(reads.includes(option));
  assert.ok(!reads.includes(inlineOption));
  const [task] = parseOpenProject(doc, ['custom-fields'], { forSync: true }).tasks;
  assert.deepEqual(task.custom_fields, { Release: 'Current', Material: 'Copper', Finish: 'Satin' });
  assert.deepEqual(JSON.parse(JSON.stringify(task.openProjectHierarchySelections)),
    { Release: [version], Material: [option], Finish: [inlineOption] });
});

test('OpenProject resolves untitled custom principal choices without copying account details', async () => {
  const { readOpenProjectHierarchyMetadata, normalizeOpenProjectWorkPackagePaths } = await import('../models/lib/apiImport/openproject.js');
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const user = { href: '/api/v3/users/7' };
  const group = { href: '/api/v3/groups/8' };
  const placeholder = { href: '/api/v3/placeholder_users/9' };
  const denied = { href: '/api/v3/users/10' };
  const schema = {
    customField1: { name: 'Reviewer', type: 'User' },
    customField2: { name: 'Review team', type: '[]User' },
  };
  const elements = [{ id: 1, subject: 'Task', _embedded: { schema }, _links: {
    customField1: user,
    customField2: [user, group, placeholder, denied, { href: 'https://other.example/api/v3/users/11' }],
  } }];
  const rows = new Map([
    [user.href, { _type: 'User', id: 7, name: 'Sam', email: 'private@example.test', _links: { self: user } }],
    [group.href, { _type: 'Group', id: 8, name: 'Design', _links: { self: group } }],
    [placeholder.href, { _type: 'PlaceholderUser', id: 9, name: 'Unfilled seat', _links: { self: placeholder } }],
  ]);
  const base = 'https://projects.example.test/tracker';
  elements[0]._links.customField1 = { href: base + user.href };
  elements[0] = normalizeOpenProjectWorkPackagePaths(elements[0], '/tracker', base);
  const calls = [];
  const metadata = await readOpenProjectHierarchyMetadata(async path => {
    calls.push(path);
    if (path === denied.href) throw Object.assign(new Error('Forbidden'), { status: 403 });
    assert.ok(rows.has(path), path);
    const row = rows.get(path);
    return { ...row, _links: { self: { href: base + row._links.self.href } } };
  }, '5', elements, new Map(), '/tracker', base);
  assert.deepEqual(calls, [user.href, group.href, placeholder.href, denied.href]);
  assert.equal(metadata.customFieldCatalogsUnavailable, 1);
  assert.doesNotMatch(JSON.stringify(metadata), /private@example\.test/);
  const document = { ...metadata, _embedded: { ...metadata._embedded, elements } };
  const [task] = parseOpenProject(document).tasks;
  assert.deepEqual(task.custom_fields, { Reviewer: 'Sam', 'Review team': ['Sam', 'Design', 'Unfilled seat'] });
  const [synced] = parseOpenProject(document, ['custom-fields'], { forSync: true }).tasks;
  assert.deepEqual(synced.openProjectHierarchySelections.Reviewer, [user.href]);
  assert.equal(synced.openProjectHierarchySelections['Review team'], undefined);
});

test('OpenProject import and List Sync reject activity belonging to another work package or server', async () => {
  const { readOpenProjectWorkPackageDetails } = await import('../models/lib/apiImport/openproject.js');
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const base = 'https://projects.example.test/tracker';
  const owner = '/api/v3/work_packages/8';
  const activity = href => ({ id: 32, comment: { raw: 'Review complete' }, _links: { workPackage: { href } } });
  const page = (...elements) => ({ total: elements.length, _embedded: { elements } });
  const source = { id: 8, subject: 'Review' };
  const expected = activity(base + owner);
  const scope = { servicePath: '/tracker', base };
  for (const href of [base + '/api/v3/work_packages/9', 'https://foreign.example.test/tracker' + owner]) {
    const wrong = { ...activity(href), id: 33 };
    const [recovered] = await readOpenProjectWorkPackageDetails(async path => {
      assert.equal(path.split('?')[0], owner + '/activities');
      return page(expected);
    }, [{ ...source, _embedded: { activities: page(wrong) } }], ['comments'], scope);
    assert.deepEqual(recovered._embedded.activities, [expected]);
    assert.deepEqual(parseOpenProject([recovered]).tasks[0].comments.map(comment => comment.text), ['Review complete']);
    await assert.rejects(readOpenProjectWorkPackageDetails(async () => page(expected, wrong),
      [source], ['comments'], { ...scope, requireComplete: true }), /activity for a different work package/);
    const [denied] = await readOpenProjectWorkPackageDetails(async () => {
      throw Object.assign(new Error('Forbidden'), { status: 403 });
    }, [{ ...source, _embedded: { activities: page(wrong) } }], ['comments'], scope);
    assert.equal(denied._embedded.activities, undefined);
  }
  const [embedded] = await readOpenProjectWorkPackageDetails(assert.fail,
    [{ ...source, _embedded: { activities: page(expected) } }], ['comments'], scope);
  assert.deepEqual(embedded._embedded.activities, page(expected));
  const malformedPage = async () => ({ ...page(expected), count: 2 });
  const [unavailable] = await readOpenProjectWorkPackageDetails(malformedPage, [source], ['comments'], scope);
  const partial = parseOpenProject([unavailable]);
  assert.equal(partial.tasks[0].title, 'Review');
  assert.match(partial.warnings[0].reason, /did not provide all work package comments/);
  await assert.rejects(readOpenProjectWorkPackageDetails(
    malformedPage, [source], ['comments'], { ...scope, requireComplete: true },
  ), /Invalid OpenProject collection/);
});

test('OpenProject activity reactions round-trip as counts and preserve the distinction between empty and unavailable', async () => {
  const { readOpenProjectWorkPackageDetails } = await import('../models/lib/apiImport/openproject.js');
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const { openProjectTextValue } = require('../models/lib/openProjectDurations');
  const field = 'OpenProject activity reactions';
  const selection = ['activityReactionRecords'];
  const source = { id: 8, subject: 'Add activity reactions' };
  const row = {
    _type: 'EmojiReaction', id: '32-thumbs_up', reaction: 'thumbs_up', emoji: '👍',
    reactionsCount: 2, firstReactionAt: '2024-04-08T15:37:19.275Z',
    _links: { reactable: { href: '/api/v3/activities/32' }, reactingUsers: [{ href: '/api/v3/users/12', title: 'Pat' }] },
  };
  const response = elements => ({ _type: 'Collection', total: elements.length, count: elements.length, _embedded: { elements } });
  const read = async get => (await readOpenProjectWorkPackageDetails(get, [source], selection, { requireComplete: true }))[0];
  const detail = await read(async address => {
    assert.equal(address, '/api/v3/work_packages/8/activities_emoji_reactions');
    return response([row]);
  });
  const customFields = parseOpenProject([detail]).tasks[0].custom_fields;
  const records = JSON.parse(customFields[field]);
  assert.deepEqual(records, [{ ...row, _links: { reactable: row._links.reactable } }]);
  const written = formatters.openproject({ items: [{ cardId: 'card', title: source.subject, customFields }] });
  assert.deepEqual(written._embedded.elements[0]._embedded.activityEmojiReactions, records);
  assert.equal(parseOpenProject(written).tasks[0].custom_fields[field], customFields[field]);
  const empty = await read(async () => response([]));
  assert.equal(openProjectTextValue(empty, selection[0]), '[]');
  const unavailable = await read(async () => { throw Object.assign(new Error('Forbidden'), { status: 403 }); });
  const base = 'https://projects.example.test/tracker';
  const refresh = async prefix => (await readOpenProjectWorkPackageDetails(async () => response([{
    ...row, _links: { ...row._links, reactable: { href: prefix + row._links.reactable.href } },
  }]), [unavailable], selection, { requireComplete: true, servicePath: '/tracker', base }))[0];
  const recovered = await refresh(base);
  assert.equal(recovered._embedded.activityEmojiReactionsUnavailable, undefined);
  assert.deepEqual(JSON.parse(openProjectTextValue(recovered, selection[0])), records);
  const foreign = await refresh('https://foreign.example.test/tracker');
  const notFound = await read(async () => { throw Object.assign(new Error('Unavailable'), { status: 404 }); });
  assert.equal(notFound._embedded.activityEmojiReactionsUnavailable, true);
  const partial = await read(async () => ({ ...response([row]), total: 2 }));
  const invalid = await read(async () => response([{ ...row, id: '34-thumbs_up' }]));
  for (const result of [unavailable, notFound, foreign, partial, invalid]) {
    assert.equal(openProjectTextValue(result, selection[0]), undefined);
  }
});

test('OpenProject preserves available custom action descriptions without importing execution instructions', async () => {
  const { readOpenProjectWorkPackageDetails } = await import('../models/lib/apiImport/openproject.js');
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const { openProjectTextValue } = require('../models/lib/openProjectDurations');
  const href = '/api/v3/custom_actions/9';
  const action = { _type: 'CustomAction', name: 'Request review', description: 'Ask a reviewer to check the draft.',
    _links: { self: { href }, executeImmediately: { href: href + '/execute', method: 'post' } } };
  const source = { id: 8, subject: 'Draft', _links: { customActions: [{ href, title: action.name }] } };
  const fields = ['customActionRecords'];
  let reads = 0;
  const [detail, shared] = await readOpenProjectWorkPackageDetails(async address => {
    assert.equal(address, href);
    reads++;
    return action;
  }, [source, { ...source, id: 10 }], fields, { requireComplete: true });
  assert.equal(reads, 1);
  const expected = { ...action, _links: { self: { href } } };
  assert.deepEqual(JSON.parse(openProjectTextValue(shared, fields[0])), [expected]);
  const name = 'OpenProject custom action details';
  const { custom_fields: customFields } = parseOpenProject([detail]).tasks[0];
  assert.deepEqual(JSON.parse(customFields[name]), [expected]);
  const document = formatters.openproject({ items: [{ cardId: 'draft', title: 'Draft', customFields }] });
  assert.deepEqual(document._embedded.elements[0]._embedded.customActions, [expected]);
  assert.equal(parseOpenProject(document).tasks[0].custom_fields[name], customFields[name]);

  const base = 'https://projects.example.test/tracker';
  const absolute = { ...source, _links: { customActions: [{ href: base + href, title: action.name }] } };
  const absoluteAction = { ...action, _links: { ...action._links, self: { href: base + href } } };
  const options = { requireComplete: true, servicePath: '/tracker', base };
  const [prefixed] = await readOpenProjectWorkPackageDetails(async path => {
    assert.equal(path, href);
    return absoluteAction;
  }, [absolute], fields, options);
  assert.deepEqual(JSON.parse(openProjectTextValue(prefixed, fields[0])), [expected]);
  for (const prefix of ['https://foreign.example.test/tracker', 'https://projects.example.test/other']) {
    const otherAction = { ...absoluteAction, _links: { self: { href: prefix + href } } };
    const [wrongReceipt] = await readOpenProjectWorkPackageDetails(async () => otherAction, [absolute], fields, options);
    assert.equal(wrongReceipt._embedded.customActionsUnavailable, true);
    const [wrongLink] = await readOpenProjectWorkPackageDetails(assert.fail, [{
      ...source, _links: { customActions: [{ href: prefix + href }] },
    }], fields, options);
    assert.equal(wrongLink._embedded.customActionsUnavailable, true);
  }
  const [duplicated] = await readOpenProjectWorkPackageDetails(assert.fail, [{
    ...source, _links: { customActions: [{ href }, { href: base + href }] },
  }], fields, options);
  assert.equal(duplicated._embedded.customActionsUnavailable, true);

  const blocked = async () => { throw Object.assign(new Error('Unavailable'), { status: 403 }); };
  const [unavailable, empty, invalid] = await readOpenProjectWorkPackageDetails(blocked, [
    detail,
    { ...source, _links: { customActions: [] } },
    { ...source, _links: { customActions: [{ href: href + '/execute' }] } },
  ], fields, { requireComplete: true });
  assert.equal(unavailable._embedded.customActionsUnavailable, true);
  assert.equal(openProjectTextValue(unavailable, fields[0]), undefined);
  assert.equal(openProjectTextValue(empty, fields[0]), '[]');
  assert.equal(openProjectTextValue(invalid, fields[0]), undefined);

  const otherHref = '/api/v3/custom_actions/10';
  const multiAction = { ...detail, _links: { customActions: [{ href }, { href: otherHref }] } };
  const partial = { _type: 'CustomAction', name: 'Approve', _links: { self: { href: otherHref } } };
  const read = async other => (await readOpenProjectWorkPackageDetails(
    async address => address === href ? action : other, [multiAction], fields, { requireComplete: true },
  ))[0];
  const incomplete = await read(partial);
  assert.equal(incomplete._embedded.customActionsUnavailable, true);
  assert.equal(openProjectTextValue(incomplete, fields[0]), undefined);
  const complete = await read({ ...partial, description: '' });
  assert.deepEqual(JSON.parse(openProjectTextValue(complete, fields[0])), [expected, { ...partial, description: '' }]);
});

test('OpenProject custom-fields import resolves same-title version references without Labels or Scrum', async () => {
  const { fetch } = await import('../models/lib/apiImport/openproject.js');
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const target = '/api/v3/versions/8';
  const observed = '/api/v3/versions/9';
  const paths = [];
  const raw = await fetch({ url: 'https://example.test', token: 'fixture' }, '7', async url => {
    const { pathname } = new URL(url);
    paths.push(pathname);
    if (pathname === '/api/v3/projects/7') return { id: 7, name: 'Selected project' };
    if (pathname === '/api/v3/projects/7/work_packages') return { total: 1, _embedded: { elements: [
      { id: 1, subject: 'Task', _links: { version: { href: target }, observedInVersions: [{ href: observed }] } },
    ] } };
    if (pathname === '/api/v3/work_packages/1/activities_emoji_reactions') {
      throw Object.assign(new Error('Unavailable'), { status: 404 });
    }
    assert.ok([target, observed].includes(pathname));
    return { id: Number(pathname.split('/').at(-1)), _type: 'Version', name: 'Release',
      _links: { self: { href: pathname } } };
  }, ['custom-fields']);
  assert.deepEqual(paths, ['/api/v3/projects/7', '/api/v3/projects/7/work_packages',
    '/api/v3/work_packages/1/activities_emoji_reactions', observed, target]);
  const { custom_fields: customFields } = parseOpenProject(raw, ['custom-fields']).tasks[0];
  assert.deepEqual(JSON.parse(customFields['OpenProject source target versions']), [{ href: target, title: 'Release' }]);
  assert.deepEqual(JSON.parse(customFields['OpenProject source observed versions']), [{ href: observed, title: 'Release' }]);

  const fromCatalog = parseOpenProject({ _embedded: {
    elements: [{ id: 1, subject: 'Catalog task', _links: { targetVersions: [{ href: target }] } }],
    versions: [{ id: 8, name: 'Catalog release' }],
  } }).tasks[0];
  assert.deepEqual(JSON.parse(fromCatalog.custom_fields['OpenProject source target versions']),
    [{ href: target, title: 'Catalog release' }]);
});

test('OpenProject JSON import preserves version IDs from unambiguous embedded records', async () => {
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const sameTitle = { title: 'Release' };
  const task = { id: 1, subject: 'References', _links: { version: sameTitle, observedInVersions: [sameTitle] },
    _embedded: { version: { id: 8, name: 'Release' }, observedInVersions: [{ id: 9, name: 'Release' }] } };
  const target = 'OpenProject source target versions';
  const observed = 'OpenProject source observed versions';
  const parse = row => parseOpenProject([row], ['custom-fields']).tasks[0].custom_fields || {};
  const resolved = parse(task);
  assert.deepEqual(JSON.parse(resolved[target]), [{ href: '/api/v3/versions/8', title: 'Release' }]);
  assert.deepEqual(JSON.parse(resolved[observed]), [{ href: '/api/v3/versions/9', title: 'Release' }]);
  const ambiguous = parse({ ...task, _embedded: { ...task._embedded,
    observedInVersions: [{ id: 9, name: 'Release' }, { id: 10, name: 'Release' }],
  } });
  assert.equal(ambiguous[observed], undefined);
  const cleared = parse({ ...task, _links: { ...task._links, targetVersions: [], observedInVersions: [] } });
  assert.equal(cleared[target], '[]');
  assert.equal(cleared[observed], '[]');
});

test('OpenProject preserves read-only status details through import, JSON export and List Sync', async () => {
  const { readOpenProjectCompletion } = await import('../models/lib/apiImport/openproject.js');
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const { pruneImportDocument } = await import('../models/lib/importParts.js');
  const { addSyncTimeEstimates, syncTimeMappings } = require('../models/lib/listSyncTimeEstimates.js');
  const metadata = { category: null, color: '#3997AD', isDefault: true, isReadonly: false,
    excludedFromTotals: false, defaultDoneRatio: 0, position: 1 };
  const href = '/api/v3/statuses/1';
  const workPackage = { id: 2, subject: 'Issue', _links: { status: { href, title: 'New' } } };
  const status = { _type: 'Status', id: 1, name: 'New', isClosed: false, ...metadata,
    privateValue: 'ignore', _links: { self: { href } } };
  const readStatuses = async path => {
    assert.equal(path, '/api/v3/statuses');
    return { _type: 'Collection', count: 1, total: 1, _embedded: { elements: [status] } };
  };
  const rows = await readOpenProjectCompletion(readStatuses, [workPackage],
    { includeCompletion: false, includeStatusMetadata: true });
  assert.equal(rows[0].openProjectStatusClosed, undefined);
  assert.deepEqual(JSON.parse(rows[0].statusMetadata), metadata);
  const input = { _embedded: { elements: rows } };
  const field = 'OpenProject source status metadata';
  const [task] = parseOpenProject(input).tasks;
  assert.deepEqual(JSON.parse(task.custom_fields[field]), metadata);
  const portable = formatters.openproject({ items: [{ cardId: 'card', title: 'Issue', customFields: task.custom_fields }] });
  assert.deepEqual(JSON.parse(portable._embedded.elements[0].statusMetadata), metadata);
  assert.equal(parseOpenProject(portable).tasks[0].custom_fields[field], task.custom_fields[field]);
  assert.equal(parseOpenProject(pruneImportDocument(structuredClone(portable), ['title'], 'openproject'))
    .tasks[0].custom_fields[field], undefined);

  const mappings = syncTimeMappings({ type: 'openproject', fields: ['statusMetadata'], writeBack: true },
    [{ _id: 'field', type: 'text', name: field }]);
  assert.equal(mappings.statusMetadata.identity, JSON.stringify(['field', 'statusMetadata', 'text']));
  assert.equal(addSyncTimeEstimates([{ externalId: '2' }], input, mappings)[0].statusMetadata, rows[0].statusMetadata);
  const unknown = await readOpenProjectCompletion(readStatuses, [{
    ...workPackage, _links: { status: { href: '/api/v3/statuses/3' } },
  }], { includeStatusMetadata: true });
  assert.equal(unknown[0].statusMetadata, undefined);
  const base = 'https://projects.example.test/tracker';
  const linked = { ...workPackage, _links: { status: { href: base + href, title: 'New' } } };
  const readAbsolute = prefix => async path => {
    assert.equal(path, '/api/v3/statuses');
    return { _type: 'Collection', count: 1, total: 1, _embedded: { elements: [
      { ...status, isClosed: true, _links: { self: { href: prefix + href } } },
    ] } };
  };
  const options = { base, servicePath: '/tracker', includeStatusMetadata: true };
  const [closed] = await readOpenProjectCompletion(readAbsolute(base), [linked], options);
  assert.equal(closed.openProjectStatusClosed, true);
  assert.deepEqual(closed._links.status, { href, title: 'New' });
  assert.deepEqual(JSON.parse(closed.statusMetadata), metadata);
  for (const prefix of ['https://foreign.example.test/tracker', 'https://projects.example.test/other']) {
    assert.deepEqual(await readOpenProjectCompletion(readAbsolute(prefix), [linked], options), [linked]);
  }
  assert.equal(parseOpenProject({ _embedded: { elements: [{
    ...workPackage, statusMetadata: '{"privateValue":true}',
  }] } }).tasks[0].custom_fields[field], undefined);
});

test('OpenProject object live check runs the real clients, serializers and planner without logging values', async () => {
  const { default: run } = await import('../releases/live-tests/openproject-custom-field-objects.mjs');
  const log = [];
  const recoveryReads = [];
  const env = {
    WEKAN_LIVE_OPENPROJECT_URL: 'https://workspace.example',
    WEKAN_LIVE_OPENPROJECT_TOKEN: 'fixture-secret',
    WEKAN_LIVE_OPENPROJECT_PROJECT: '7',
  };
  let elements = [{ id: 21, subject: 'Private work package',
    customField1: { raw: 'private value', unit: 'USD' } }];
  const readRequest = async (address, options) => {
    const url = new URL(address);
    assert.equal(url.origin, env.WEKAN_LIVE_OPENPROJECT_URL);
    assert.equal(options.method, 'GET');
    if (url.pathname === '/api/v3/projects/7') return { id: 7, name: 'Private project' };
    if (/^\/api\/v3\/work_packages\/(?:21|22)\/activities_emoji_reactions$/.test(url.pathname)) {
      throw Object.assign(new Error('Unavailable'), { status: 404 });
    }
    if (url.pathname === '/api/v3/work_packages/21') {
      assert.equal(options.headers.Authorization, 'Basic ' + Buffer.from('apikey:fixture-secret').toString('base64'));
      return recoveryReads.shift();
    }
    assert.equal(url.pathname, '/api/v3/projects/7/work_packages');
    return { total: elements.length, count: elements.length, _embedded: { elements } };
  };
  const options = { env, readRequest, log: message => log.push(message) };
  assert.equal(await run(options), 'passed');
  assert.doesNotMatch(log.join('\n'), /fixture-secret|workspace\.example|Private|private value/);
  const typedOptions = { ...options, env: { ...env, WEKAN_LIVE_OPENPROJECT_REQUIRE_SCALAR_ARRAY: '1' } };
  await assert.rejects(run(typedOptions), /array with a number, boolean or null/);
  elements = [{ id: 21, subject: 'String array', customField1: ['private value'] }];
  await assert.rejects(run(typedOptions), /array with a number, boolean or null/);
  for (const value of [[0], [false], [null], [0, 'private value', null, false]]) {
    elements = [{ id: 21, subject: 'Other object', customField1: { raw: 'private value', unit: 'USD' } },
      { id: 22, subject: 'Typed collection', customField1: value }];
    assert.equal(await run(typedOptions), 'passed');
  }
  assert.doesNotMatch(log.join('\n'), /private value|Typed collection/);
  elements = [{ id: 21, subject: 'Calculation failed', customField1: null,
    customField1Errors: [{ code: 'ERROR_MATHEMATICAL', message: 'private value' }] }];
  assert.equal(await run(options), 'passed');
  assert.doesNotMatch(log.join('\n'), /private value|ERROR_MATHEMATICAL/);
  elements[0].customField2 = { unit: 'EUR', amount: 10 };
  const recover = { ...options, env: { ...env, WEKAN_LIVE_OPENPROJECT_CALCULATION_WORK_PACKAGE: '21',
    WEKAN_LIVE_OPENPROJECT_CALCULATED_FIELD: 'customField1', WEKAN_LIVE_OPENPROJECT_CALCULATION_WAIT_SECONDS: '10' },
    wait: async () => {} };
  recoveryReads.push({ id: 21, ...elements[0] }, { id: 21, customField1: 0 });
  assert.equal(await run(recover), 'passed');
  assert.equal(recoveryReads.length, 0);
  assert.match(log.join('\n'), /cleared the saved error on the same card/);
  assert.doesNotMatch(log.join('\n'), /fixture-secret|workspace\.example|private value|ERROR_MATHEMATICAL/);
  recoveryReads.push({ id: 22, customField1: 0 });
  await assert.rejects(run(recover), /different work package/);
  recoveryReads.push({ id: 21 }, { id: 21, customField1: null });
  await assert.rejects(run(recover), /did not return a numeric result/);
  elements = [{ id: 21, subject: 'No object', customField1: { raw: 'ordinary text' } }];
  await assert.rejects(run(options), /visible object-valued custom field/);
  assert.equal(await run({ ...options, env: {} }), 'skipped');
});

test('OpenProject Sync accepts only typed field comments and keeps them out of ordinary API fields', async () => {
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const { openProjectExportScalarFields } = await import('../models/lib/openProjectApiExport.js');
  const parse = (value, property) => parseOpenProject({ _embedded: {
    schemas: [{ customComment17: property }],
    elements: [{ id: 1, subject: 'Task', customComment17: value }],
  } }, undefined, { forSync: true });
  const property = { name: 'Rationale', type: 'String' };
  for (const value of ['Reviewed', '', null]) {
    const result = parse(value, property);
    assert.deepEqual(result.tasks[0].openProjectScalarSelections.Rationale,
      { key: 'customComment17', type: 'String', localType: 'text', value });
    assert.ok(result.openProjectScalarFieldKeys.get(0).has('customComment17'));
  }
  for (const [value, schema] of [[false, property], ['x', undefined], ['x', { ...property, location: '_links' }]]) {
    assert.equal(parse(value, schema).tasks[0].openProjectScalarSelections, undefined);
  }
  const field = { _id: 'comment', name: 'Rationale', type: 'text', settings: { openProjectCommentKey: 'customComment17' } };
  const card = { customFields: [{ _id: 'comment', value: 'Reviewed' }] };
  assert.deepEqual(openProjectExportScalarFields(card, [field]), []);
  assert.equal(openProjectExportScalarFields(card, [{ ...field, settings: {} }]).length, 1);
});

test('OpenProject keeps field identities stable when a same-name comment is omitted', async () => {
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const { planImportedCustomFields } = await import('../models/lib/importedTaskPlan.js');
  const schema = {
    customField17: { name: 'Decision', type: 'String' },
    customComment17: { name: 'Decision', type: 'String' },
    customField23: { name: 'Risk', type: 'CustomOption' },
    customComment23: { name: 'Risk', type: 'String' },
  };
  const parse = extra => parseOpenProject({ _embedded: { schemas: [schema], elements: [{
    id: 1, subject: 'Review', customField17: 'Approved',
    _links: { customField23: { href: '/api/v3/custom_options/8', title: 'Low' } }, ...extra,
  }] } }, undefined, { forSync: true }).tasks[0];
  const visible = parse({ customComment17: 'Reviewed', customComment23: 'Checked' });
  const omitted = parse({});
  for (const [name, key] of [['Decision (customField17)', 'customField17'], ['Risk (customField23)', 'customField23']]) {
    assert.equal(omitted.custom_fields[name], visible.custom_fields[name]);
    assert.equal(omitted.openProjectCommentKeys[name], key);
  }
  assert.equal(omitted.openProjectScalarSelections['Decision (customField17)'].key, 'customField17');
  assert.equal(omitted.openProjectScalarSelections['Decision (customComment17)'], undefined);
  assert.deepEqual(planImportedCustomFields([omitted]).fields.map(field => field.settings.openProjectCommentKey),
    ['customField17', 'customField23']);
});

test('OpenProject JSON restores shared schema names only for complete, unchanged pairs', async () => {
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const field = 'Risk (customField17)';
  const comment = 'Risk (customComment17)';
  for (const mode of ['text', 'empty', 'clear', 'missing', 'renamed']) {
    const value = mode === 'clear' ? null : mode === 'empty' ? '' : 'Reviewed';
    const name = mode === 'renamed' ? 'Reason' : comment;
    const item = {
      cardId: 'item', title: 'Review',
      customFields: { [field]: 'High', ...(mode === 'missing' ? {} : { [name]: value }) },
      customFieldTypes: { [field]: 'dropdown', [name]: 'String' },
      openProjectCommentKeys: { [field]: 'customField17', [name]: 'customComment17' },
      openProjectPairNames: { [field]: 'Risk', ...(mode === 'renamed' ? {} : { [name]: 'Risk' }) },
      openProjectChoiceLinks: { [field]: [{ href: '/api/v3/custom_options/10', title: 'High' }] },
    };
    const document = JSON.parse(JSON.stringify(formatters.openproject({ items: [item] })));
    const [schema] = document._embedded.schemas;
    const [task] = parseOpenProject(document).tasks;
    if (mode === 'missing' || mode === 'renamed') {
      assert.equal(schema.customField1.name, field);
      assert.equal(schema.customComment1?.name, mode === 'renamed' ? 'Reason' : undefined);
      continue;
    }
    assert.equal(schema.customField1.name, 'Risk');
    assert.equal(schema.customComment1.name, 'Risk');
    assert.equal(task.custom_fields['Risk (customField1)'], 'High');
    assert.equal(task.custom_fields['Risk (customComment1)'], value);
    assert.equal(task.openProjectPairNames['Risk (customComment1)'], 'Risk');
  }
});
