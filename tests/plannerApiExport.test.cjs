'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const sign = { token: 'fixture' };
const planId = 'Plan_1', bucketId = 'Bucket_1';
const records = [
  { cardId: 'local-1', title: 'Release', description: 'Read \\[draft\\]', dueAt: new Date('2028-04-04T15:00:00Z'), dueComplete: true },
  { cardId: 'local-2', title: 'Follow up', description: '**Needs formatting**' },
];

function mockPlanner({ rejectNext } = {}) {
  const calls = [];
  const tasks = [];
  const send = async (target, options) => {
    const { pathname, origin } = new URL(target);
    assert.equal(origin, 'https://graph.microsoft.com');
    assert.equal(options.headers.Authorization, 'Bearer fixture');
    calls.push({ pathname, options });
    if (pathname === '/v1.0/planner/plans/Plan_1') return { id: planId, title: 'Release plan' };
    if (pathname === '/v1.0/planner/plans/Plan_1/buckets') return { value: [{ id: bucketId, planId, name: 'Review' }] };
    if (pathname === '/v1.0/planner/tasks' && options.method === 'POST') {
      if (rejectNext) throw Object.assign(new Error('Fixture error'), { status: rejectNext });
      const task = { ...options.body, id: 'Task_' + (tasks.length + 1), description: null };
      tasks.push(task);
      return task;
    }
    const task = tasks.find(item => pathname.startsWith('/v1.0/planner/tasks/' + item.id));
    assert.ok(task, pathname);
    if (!pathname.endsWith('/details')) return task;
    if (options.method === 'PATCH') {
      assert.equal(options.headers['If-Match'], 'W/"details"');
      task.description = options.body.description;
    }
    return { id: task.id, description: task.description, '@odata.etag': 'W/"details"' };
  };
  return { calls, tasks, send };
}

test('Planner export creates selected tasks in the chosen bucket and writes plain descriptions', async () => {
  const { createPlannerTasks } = await import('../models/lib/plannerApiExport.js');
  const { calls, tasks, send } = mockPlanner();
  const allowed = [];
  const result = await createPlannerTasks(sign, planId, bucketId, records, send, async id => { allowed.push(id); return true; });
  assert.deepEqual(result, { created: [{ cardId: 'local-1', id: 'Task_1' }, { cardId: 'local-2', id: 'Task_2' }],
    skippedDescriptions: 1 });
  assert.deepEqual(calls.filter(call => call.options.method === 'POST').map(call => call.options.body), [
    { planId, bucketId, title: 'Release', dueDateTime: '2028-04-04T15:00:00.000Z', percentComplete: 100 },
    { planId, bucketId, title: 'Follow up' },
  ]);
  assert.equal(tasks[0].description, 'Read [draft]');
  assert.equal(tasks[1].description, null);
  assert.deepEqual(allowed, ['local-1', 'local-1', 'local-2']);
});

test('Planner export validates bucket ownership and stops after uncertain creation', async () => {
  const { createPlannerTasks } = await import('../models/lib/plannerApiExport.js');
  const { calls, send } = mockPlanner({ rejectNext: 503 });
  await assert.rejects(createPlannerTasks(sign, planId, 'Other', records, send, async () => true), /Choose a bucket/);
  assert.equal(calls.some(call => call.options.method === 'POST'), false);
  assert.deepEqual(await createPlannerTasks(sign, planId, bucketId, records, send, async () => true),
    { created: [], stoppedAt: 'local-1', status: 503, outcome: 'unknown', remaining: 1, skippedDescriptions: 0 });
  assert.equal(calls.filter(call => call.options.method === 'POST').length, 1);
});
