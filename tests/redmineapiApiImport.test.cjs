const { test } = require('node:test');
const assert = require('node:assert/strict');

test('Redmine lists projects and reads all issue pages for the selected project', async () => {
  const { list, fetch: fetchProject } = await import('../models/lib/apiImport/redmineapi.js');
  const { parseRedmineApi } = await import('../models/lib/redmineApiFormat.js');
  const credentials = { url: 'https://redmine.example/tracker', token: 'private-token' };
  const request = async (url, { headers }) => {
    const { pathname, searchParams, origin } = new URL(url);
    assert.equal(origin, 'https://redmine.example');
    assert.ok(!url.includes(credentials.token));
    assert.equal(headers['X-Redmine-API-Key'], credentials.token);
    const offset = Number(searchParams.get('offset'));
    if (pathname === '/tracker/projects.json') {
      return { offset, total_count: 2, projects: [{ id: offset + 5, name: 'Pumps' }] };
    }
    if (pathname === '/tracker/projects/5.json') return { project: { id: 5, name: 'Pumps' } };
    assert.equal(pathname, '/tracker/issues.json');
    assert.equal(searchParams.get('project_id'), '5');
    assert.equal(searchParams.get('status_id'), '*');
    assert.equal(searchParams.get('subproject_id'), '!*');
    return { offset, total_count: 2, issues: [{ id: 10 + offset, project: { id: 5 },
      subject: 'Valve', status: { name: 'Resolved' }, done_ratio: 100, spent_hours: 2 }] };
  };
  assert.deepEqual(await list(credentials, request), [{ id: '5', name: 'Pumps' }, { id: '6', name: 'Pumps' }]);
  const parsed = parseRedmineApi(await fetchProject(credentials, '5', request));
  assert.deepEqual(parsed.board, { name: 'Pumps' });
  assert.deepEqual(parsed.tasks.map(card => card.externalId), ['10', '11']);
  assert.deepEqual(parsed.tasks[0].custom_fields, { '% Done': 100 });
  assert.equal(parsed.tasks[0].spent_hours, 2);
  const selected = parseRedmineApi(await fetchProject(credentials, '5', request), ['description']);
  assert.deepEqual(selected.tasks[0].custom_fields, {});
  assert.equal(selected.tasks[0].spent_hours, undefined);
  await assert.rejects(fetchProject(credentials, '../5', request), /Invalid Redmine project/);
  await assert.rejects(list(credentials, async () => ({ offset: 0, total_count: 1, projects: [] })), /incomplete/);
  await assert.rejects(fetchProject(credentials, '5', async url => url.includes('/projects/')
    ? { project: { id: 5, name: 'Pumps' } }
    : { offset: 0, total_count: 1, issues: [{ id: 7, subject: 'Other', project: { id: 6 } }] }), /outside the selected project/);
});
