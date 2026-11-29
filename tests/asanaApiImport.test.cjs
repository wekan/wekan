'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');

test('Asana lists projects and imports each page into the selected project sections', async () => {
  const { list, fetch } = await import('../models/lib/apiImport/asana.js');
  const { parseAsana } = await import('../models/lib/externalParsers.js');
  const credentials = { token: 'asana-test-token' };
  const request = async (url, { headers }) => {
    const { origin, searchParams, pathname } = new URL(url);
    assert.equal(origin, 'https://app.asana.com');
    assert.equal(headers.Authorization, 'Bearer asana-test-token');
    assert.ok(!url.includes(credentials.token));
    if (pathname.endsWith('/workspaces')) return { data: [{ gid: '10' }], next_page: null };
    if (pathname.endsWith('/projects')) {
      assert.equal(searchParams.get('workspace'), '10');
      return { data: [{ gid: '20', name: 'Pumps' }], next_page: null };
    }
    if (pathname.endsWith('/projects/20')) return { data: { gid: '20', name: 'Pumps' } };
    assert.equal(pathname, '/api/1.0/projects/20/tasks');
    assert.equal(searchParams.get('limit'), '100');
    if (searchParams.get('offset') === 'page-two') return { data: [{ gid: '22', name: 'Valve' }], next_page: null };
    return {
      data: [{ gid: '21', name: 'Pump', notes: 'Inspect', memberships: [
        { project: { gid: '99' }, section: { name: 'Elsewhere' } },
        { project: { gid: '20' }, section: { name: 'Inspection' } },
      ] }],
      next_page: { offset: 'page-two', uri: 'https://other.example' },
    };
  };
  assert.deepEqual(await list(credentials, request), [{ id: '20', name: 'Pumps' }]);
  const result = parseAsana(await fetch(credentials, '20', request));
  assert.equal(result.board.name, 'Pumps');
  assert.deepEqual(result.tasks.map(task => task.externalId), ['21', '22']);
  assert.equal(result.tasks[0].column_name, 'Inspection');
  assert.equal(result.tasks[0].description, 'Inspect');
  await assert.rejects(fetch(credentials, '../20', request), /Invalid Asana project ID/);
  await assert.rejects(list(credentials,
    async () => ({ data: [], next_page: { offset: 'unchanged' } })), /pagination did not finish/);
});
