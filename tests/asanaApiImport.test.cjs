'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');

test('Asana lists projects and imports each page into the selected project sections', async () => {
  const { list, fetch, fetchForSync } = await import('../models/lib/apiImport/asana.js');
  const { parseAsana } = await import('../models/lib/externalParsers.js');
  const credentials = { token: 'asana-test-token' };
  const detailRequests = [];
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
    if (pathname.endsWith('/stories')) {
      detailRequests.push(pathname);
      assert.equal(searchParams.get('resource_subtype'), 'comment_added');
      return { data: [
        { gid: '31', comment_gid: '41', anchor_gid: '21', resource_subtype: 'comment_added', text: 'Ready' },
        { gid: '32', comment_gid: '42', anchor_gid: '41', resource_subtype: 'comment_added', text: 'Thanks' },
      ], next_page: null };
    }
    if (pathname.endsWith('/attachments')) {
      detailRequests.push(pathname);
      assert.ok(['21', '22'].includes(searchParams.get('parent')));
      return { data: [{ gid: '51', host: 'asana', name: 'report.txt' }], next_page: null };
    }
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
  assert.deepEqual(result.tasks[0].attachments, [{ name: 'report.txt', asanaGid: '51' }]);
  assert.equal(result.tasks[0].comments[0].ref, '41');
  assert.equal(result.tasks[0].comments[1].reply_to, '41');
  assert.equal(detailRequests.length, 4);
  await fetchForSync(credentials, '20', request);
  assert.equal(detailRequests.length, 4, 'List Sync does not fetch task details');
  await fetch(credentials, '20', request, ['description']);
  assert.equal(detailRequests.length, 4, 'excluded import sections are not requested');
  await assert.rejects(fetch(credentials, '../20', request), /Invalid Asana project ID/);
  await assert.rejects(list(credentials,
    async () => ({ data: [], next_page: { offset: 'unchanged' } })), /pagination did not finish/);
});
