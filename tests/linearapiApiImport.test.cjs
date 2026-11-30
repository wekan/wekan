'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');

test('Linear reads team pages and rejects partial GraphQL responses', async () => {
  const { list, fetch } = await import('../models/lib/apiImport/linearapi.js');
  const { parseLinearApi } = await import('../models/lib/linearApiFormat.js');
  const id = '12ab0000-1234-1234-1234-123456789abc';
  const credentials = { token: 'linear-fixture' };
  const calls = [];
  const request = async (url, { headers, method, body }) => {
    assert.equal(url, 'https://api.linear.app/graphql');
    assert.equal(headers.Authorization, credentials.token);
    assert.equal(method, 'POST');
    assert.ok(!JSON.stringify(body).includes(credentials.token));
    calls.push(body.variables);
    if (body.query.includes('query Teams')) {
      return { data: { teams: { nodes: [{ id, name: 'Pumps', key: 'PMP' }], pageInfo: { hasNextPage: false } } } };
    }
    assert.equal(body.variables.teamId, id);
    const issue = body.variables.after === 'more'
      ? { id: 'valve', title: 'Open valve', parent: { id: 'pump' } }
      : { id: 'pump', title: 'Check pump', state: { name: 'Inspection' }, labels: { nodes: [{ name: 'Safety' }] } };
    return { data: { team: { id, name: 'Pumps', issues: {
      nodes: [issue], pageInfo: { hasNextPage: !body.variables.after, endCursor: 'more' },
    } } } };
  };
  assert.deepEqual(await list(credentials, request), [{ id, name: 'Pumps (PMP)' }]);
  const parsed = parseLinearApi(await fetch(credentials, id, request));
  assert.deepEqual(calls.slice(1), [{ teamId: id, after: null }, { teamId: id, after: 'more' }]);
  assert.deepEqual(parsed.tasks.map(task => task.externalId), ['pump', 'valve']);
  assert.deepEqual(parsed.tasks[0].tags, ['Safety']);
  assert.equal(parsed.tasks[0].column_name, 'Inspection');
  assert.equal(parsed.tasks[1].parent_ref, 'pump');
  await assert.rejects(fetch(credentials, id, async (...args) => ({
    ...await request(...args), errors: [{ message: 'Private error' }],
  })), /unsuccessful GraphQL response/);
  await assert.rejects(fetch(credentials, 'wrong', request), /Invalid Linear team ID/);
});
