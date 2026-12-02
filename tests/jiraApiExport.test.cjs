'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

test('exports to Cloud and Data Center with their respective authentication and description formats', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const cards = [{ cardId: 'one', title: ' First ', description: 'Details' }];
  for (const [credentials, version, auth, description] of [
    [{ url: 'https://example.atlassian.net', username: 'name@example.com', token: 'test-token' }, '3',
      `Basic ${Buffer.from('name@example.com:test-token').toString('base64')}`,
      { version: 1, type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Details' }] }] }],
    [{ url: 'https://jira.example.test/jira', token: 'test-token' }, '2', 'Bearer test-token', 'Details'],
  ]) {
    const result = await createJiraIssues(credentials, 'PROJ', '10000', cards, async (url, options) => {
      assert.equal(url, `${credentials.url}/rest/api/${version}/issue`);
      assert.equal(options.method, 'POST');
      assert.equal(options.headers.Authorization, auth);
      assert.deepEqual(options.body.fields, { project: { key: 'PROJ' }, issuetype: { id: '10000' }, summary: 'First', description });
      return { key: 'PROJ-9', id: '10003' };
    });
    assert.deepEqual(result, { created: [{ cardId: 'one', id: 'PROJ-9' }], remaining: 0 });
  }
});

test('rejects invalid selection before writing and reports an unconfirmed response', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const credentials = { url: 'https://jira.example.test', token: 'test-token' };
  const cards = [{ cardId: 'one', title: 'First' }, { cardId: 'two', title: 'Second' }, { cardId: 'three', title: 'Third' }];
  const noRequest = () => assert.fail('must not send a request');
  await assert.rejects(createJiraIssues(credentials, 'PROJ', 'invalid', cards, noRequest), /Choose a Jira issue type/);
  await assert.rejects(createJiraIssues(credentials, 'PROJ', '12', [...cards, { title: '' }], noRequest), /needs a title/);
  let count = 0;
  const result = await createJiraIssues(credentials, 'PROJ', '12', cards, async () =>
    ({ key: ++count === 1 ? 'PROJ-9' : 'OTHER-10' }));
  assert.equal(count, 2);
  assert.deepEqual(result, { created: [{ cardId: 'one', id: 'PROJ-9' }], stoppedAt: 'two', outcome: 'unknown', status: 0, remaining: 1 });
});
