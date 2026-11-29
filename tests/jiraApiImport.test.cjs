'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');

for (const cloud of [true, false]) {
  test(`Jira ${cloud ? 'Cloud' : 'Data Center'} lists projects and reads all search pages`, async () => {
    const client = await import('../models/lib/apiImport/jira.js');
    const credentials = { url: cloud ? 'https://jira.atlassian.net' : 'https://example.test/jira',
      token: 'fake-token', ...(cloud ? { username: 'test@example.test' } : {}) };
    const request = async (url, { headers }) => {
      const { pathname, searchParams } = new URL(url);
      assert.ok(!url.includes(credentials.token));
      assert.equal(headers.Authorization, cloud
        ? 'Basic ' + Buffer.from('test@example.test:fake-token').toString('base64') : 'Bearer fake-token');
      const project = { key: 'DEMO', name: 'Demo' };
      if (pathname.endsWith('/project/search')) return { values: [project], isLast: true, startAt: 0 };
      if (pathname.endsWith('/project')) return [project];
      assert.equal(searchParams.get('jql'), 'project = "DEMO" ORDER BY key ASC');
      assert.equal(searchParams.get('fields'), '*all');
      const next = searchParams.has('nextPageToken') || searchParams.get('startAt') === '1';
      const issues = [{ key: next ? 'DEMO-2' : 'DEMO-1', fields: { project } }];
      return cloud
        ? { issues, isLast: next, nextPageToken: 'cursor' }
        : { issues, startAt: next ? 1 : 0, total: 2 };
    };
    assert.deepEqual(await client.list(credentials, request), [{ id: 'DEMO', name: 'Demo' }]);
    const result = await client.fetch(credentials, 'DEMO', request);
    assert.deepEqual(result.issues.map(issue => issue.key), ['DEMO-1', 'DEMO-2']);
    await assert.rejects(client.fetch(credentials, 'DEMO" OR project=OTHER', () => assert.fail('Made request')), /Choose/);
  });
}

test('Jira rejects repeat search cursors and incomplete Data Center pages', async () => {
  const client = await import('../models/lib/apiImport/jira.js');
  await assert.rejects(client.fetch({ url: 'https://jira.atlassian.net', username: 'x', token: 'x' }, 'DEMO',
    async () => ({ issues: [], isLast: false, nextPageToken: 'same' })), /repeating/);
  await assert.rejects(client.fetch({ url: 'https://jira.example.test', token: 'x' }, 'DEMO',
    async () => ({ issues: [], startAt: 0, total: 1 })), /Incomplete/);
});
