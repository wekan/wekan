const { test } = require('node:test');
const assert = require('node:assert/strict');

test('Redmine lists projects and reads all issue pages for the selected project', async () => {
  const { list, fetch: fetchProject, fetchForSync } = await import('../models/lib/apiImport/redmineapi.js');
  const { parseRedmineApi } = await import('../models/lib/redmineApiFormat.js');
  const credentials = { url: 'https://redmine.example/tracker', token: 'private-token' };
  const request = async (url, { headers }, includes = 'relations,attachments') => {
    const { pathname, searchParams, origin } = new URL(url);
    assert.equal(origin, 'https://redmine.example');
    assert.ok(!url.includes(credentials.token));
    assert.equal(headers['X-Redmine-API-Key'], credentials.token);
    const offset = Number(searchParams.get('offset'));
    if (pathname === '/tracker/projects.json') {
      return { offset, total_count: 2, projects: [{ id: offset + 5, name: 'Pumps' }] };
    }
    if (pathname === '/tracker/projects/5.json') return { project: { id: 5, name: 'Pumps' } };
    if (pathname.startsWith('/tracker/issues/')) {
      assert.equal(includes, 'relations,attachments', 'no journal request in a field-limited fetch');
      assert.equal(searchParams.get('include'), 'journals');
      return { issue: { id: Number(pathname.match(/(\d+)\.json$/)[1]), project: { id: 5 }, journals: [
        { notes: 'Public note', private_notes: false, user: { name: 'Pat' }, created_on: '2026-01-01T12:00:00Z' },
        { notes: 'Private note', private_notes: true, details: [{ property: 'attr', name: 'subject', new_value: 'Private change' }] },
        { notes: 'Unclassified note' },
        { notes: '', private_notes: false, details: [{ property: 'attr', name: 'subject', old_value: 'Pump', new_value: 'Valve' }] },
      ] } };
    }
    assert.equal(pathname, '/tracker/issues.json');
    assert.equal(searchParams.get('project_id'), '5');
    assert.equal(searchParams.get('status_id'), '*');
    assert.equal(searchParams.get('include'), includes);
    assert.equal(searchParams.get('subproject_id'), '!*');
    const relation = { issue_id: 10, issue_to_id: 11, relation_type: 'blocks' };
    return { offset, total_count: 2, issues: [{ id: 10 + offset, project: { id: 5 },
      ...(includes === 'relations' ? { relations: [relation] } : {}),
      subject: 'Valve', status: { name: 'Resolved' }, done_ratio: 100, spent_hours: 2,
      attachments: [{ filename: 'report.txt', content_url: 'https://redmine.example/tracker/attachments/download/3/report.txt' }] }] };
  };
  assert.deepEqual(await list(credentials, request), [{ id: '5', name: 'Pumps' }, { id: '6', name: 'Pumps' }]);
  const parsed = parseRedmineApi(await fetchProject(credentials, '5', request));
  assert.deepEqual(parsed.board, { name: 'Pumps' });
  assert.deepEqual(parsed.tasks.map(card => card.externalId), ['10', '11']);
  assert.deepEqual(parsed.tasks[0].custom_fields, { '% Done': 100 });
  assert.equal(parsed.tasks[0].spent_hours, 2);
  assert.deepEqual(parsed.tasks[0].attachments, [
    { name: 'report.txt', url: 'https://redmine.example/tracker/attachments/download/3/report.txt' },
  ]);
  assert.deepEqual(parsed.tasks[0].comments, [
    { text: 'Public note', author: 'Pat', date: '2026-01-01T12:00:00Z' },
    { text: 'Redmine journal\n\n    "attr" "subject": "Pump" → "Valve"', author: undefined, date: undefined },
  ]);
  const selected = parseRedmineApi(await fetchProject(credentials, '5', (url, opts) => request(url, opts, null), ['description']), ['description']);
  assert.deepEqual(selected.tasks[0].custom_fields, {});
  assert.equal(selected.tasks[0].spent_hours, undefined);
  assert.equal(selected.tasks[0].attachments, undefined);
  const synced = await fetchForSync(credentials, '5', (url, opts) => request(url, opts, null));
  assert.ok(synced.issues.every(issue => !issue.comments));
  const withRelations = await fetchForSync(credentials, '5', (url, opts) => request(url, opts, 'relations'), ['dependencies']);
  assert.deepEqual(parseRedmineApi(withRelations).tasks[0].dependencies, [{ ref: '11', type: 'blocks' }]);
  assert.equal(parseRedmineApi(withRelations).tasks[1].dependencies, undefined);
  await assert.rejects(fetchForSync(credentials, '5', async (url, opts) => {
    const page = await request(url, opts, 'relations');
    if (page.issues) delete page.issues[0].relations;
    return page;
  }, ['dependencies']), /incomplete issue relations/);
  await assert.rejects(fetchProject(credentials, '../5', request), /Invalid Redmine project/);
  await assert.rejects(list(credentials, async () => ({ offset: 0, total_count: 1, projects: [] })), /incomplete/);
  await assert.rejects(fetchProject(credentials, '5', async url => url.includes('/projects/')
    ? { project: { id: 5, name: 'Pumps' } }
    : { offset: 0, total_count: 1, issues: [{ id: 7, subject: 'Other', project: { id: 6 } }] }), /outside the selected project/);
});

test('Redmine imports directed relations once and reports omitted relation details', async () => {
  const { parseRedmineApi } = await import('../models/lib/redmineApiFormat.js');
  const blocks = { issue_id: 2, issue_to_id: 1, relation_type: 'blocks' };
  const precedes = { issue_id: 2, issue_to_id: 3, relation_type: 'precedes', delay: 4 };
  const outside = { issue_id: 2, issue_to_id: 9, relation_type: 'relates' };
  const document = { project: { name: 'Pumps' }, issues: [
    { id: 1, subject: 'First', relations: [blocks] },
    { id: 2, subject: 'Second', relations: [blocks, precedes, outside] },
    { id: 3, subject: 'Third', relations: [precedes] },
  ] };
  const result = parseRedmineApi(document);
  assert.equal(result.tasks[0].dependencies, undefined);
  assert.deepEqual(result.tasks[1].dependencies, [{ ref: '1', type: 'blocks' }, { ref: '3', type: 'related-to' }]);
  assert.equal(result.unsupported.length, 2);
  assert.ok(parseRedmineApi(document, ['description']).tasks.every(task => !task.dependencies));
});
