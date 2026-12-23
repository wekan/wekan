'use strict';

// KANBOARD_DOCKER_TEST=1 node --test tests/kanboardDocker.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');

test('Kanboard Docker JSON-RPC batch, selected sync and export round trip', {
  skip: process.env.KANBOARD_DOCKER_TEST !== '1',
}, async t => {
  const api = await import('../models/lib/apiImport/kanboard.js');
  const { parseKanboard } = await import('../models/lib/externalParsers.js');
  const { planImportedTask, planImportedCustomFields } = await import('../models/lib/importedTaskPlan.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8' }).trim();
  const streaming = process.env.KANBOARD_STREAM_TEST === '1';
  const id = docker('run', '-d', '--rm', '-p', '127.0.0.1::80', streaming ? 'wekan-kanboard-stream:test' : 'kanboard/kanboard:v1.2.60');
  t.after(() => docker('stop', '-t', '2', id));
  const url = 'http://' + docker('port', id, '80/tcp');
  const sign = { url, username: 'admin', token: 'admin' };
  const request = async (target, { headers, body }) => {
    assert.equal(target, url + '/jsonrpc.php');
    const response = await fetch(target, { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(15000) });
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.ok(!data.error, body.method + ' ' + JSON.stringify(data.error));
    return data;
  };
  const rpc = async (method, params) => (await request(url + '/jsonrpc.php', {
    headers: { Authorization: 'Basic ' + Buffer.from('admin:admin').toString('base64') },
    body: { jsonrpc: '2.0', method, params, id: 1 },
  })).result;
  for (let attempt = 0; attempt < 30; attempt++) {
    try { await rpc('getVersion'); break; } catch (error) {
      if (attempt === 29) throw error;
      await new Promise(resolve => setTimeout(resolve, 500));
    }
  }
  for (const name of ['North', 'South']) {
    const project_id = await rpc('createProject', { name, description: name + ' board' });
    const category_id = await rpc('createCategory', { project_id, name: 'Maintenance' });
    const task_id = await rpc('createTask', { project_id, title: name, category_id, tags: ['urgent'], priority: 2, score: 3 });
    const other = await rpc('createTask', { project_id, title: 'Closed' });
    assert.ok(await rpc('createTaskLink', { task_id, opposite_task_id: other, link_id: 1 }));
    assert.ok(await rpc('closeTask', { task_id: other }));
    assert.ok(await rpc('createTaskFile', { project_id, task_id, filename: 'proof.txt', blob: Buffer.from(name).toString('base64') }));
    assert.ok(await rpc('createComment', { task_id, user_id: 1, content: 'Inspect' }));
    assert.ok(await rpc('createSubtask', { task_id, title: 'Measure', status: 2, time_spent: 2 }));
    assert.ok(await rpc('saveTaskMetadata', { task_id, values: { 'inspection.room': 'A-7', api_token: 'omit' } }));
  }
  const projects = await api.list(sign, request);
  assert.deepEqual(projects.map(p => p.name).sort(), ['North', 'South']);
  for (const { id, name } of projects) {
    const raw = await api.fetch(sign, id, request);
    const parsed = parseKanboard(raw);
    assert.equal(parsed.board.description, name + ' board');
    const task = parsed.tasks.find(row => row.title === name);
    assert.equal(parsed.tasks.length, 2);
    assert.ok(parsed.tasks.find(row => row.title === 'Closed').archived);
    assert.ok(task.dependencies?.length);
    const file = task.attachments[0];
    assert.equal(file.name, 'proof.txt');
    assert.equal(file.size, name.length);
    assert.ok(!file.file);
    const { decodeKanboardFile } = require('../server/lib/kanboardAttachment');
    const response = await fetch(url + '/jsonrpc.php', { method: 'POST',
      headers: { Authorization: 'Basic ' + Buffer.from('admin:admin').toString('base64') },
      body: JSON.stringify({ jsonrpc: '2.0', method: 'downloadTaskFile', id: 1, params: { file_id: file.kanboardFileId } }) });
    const chunks = [];
    for await (const chunk of decodeKanboardFile(response.body, file.size, false)) chunks.push(chunk);
    assert.equal(Buffer.concat(chunks).toString(), name);
    if (streaming) {
      const download = extra => fetch(url + '/jsonrpc.php', { method: 'POST',
        headers: { Authorization: 'Basic ' + Buffer.from('admin:admin').toString('base64'),
          'X-Wekan-Stream': 'task-file-v1', ...extra },
        body: JSON.stringify({ jsonrpc: '2.0', method: 'downloadTaskFile', id: 1, params: { file_id: file.kanboardFileId } }) });
      const first = await download({});
      assert.equal(await first.text(), name);
      const tag = first.headers.get('x-wekan-etag');
      assert.match(tag, /^[a-f0-9]{32}$/);
      const rest = await download({ 'X-Wekan-Etag': tag, 'X-Wekan-Offset': '2' });
      assert.equal(rest.headers.get('x-wekan-offset'), '2');
      assert.equal(await rest.text(), name.slice(2));
      assert.equal((await download({ 'X-Wekan-Etag': 'stale' })).status, 412);
    }
    assert.deepEqual(task.tags, ['urgent', 'Maintenance', 'priority:2']);
    const plan = planImportedTask(task, { source: 'kanboard' });
    assert.ok(plan.checklists[0].items[0].isFinished);
    assert.match(plan.comments[0].syncCommentId, /^kanboard:/);
    assert.ok(planImportedCustomFields(parsed.tasks).fields.some(f => f.name === 'Kanboard metadata: inspection.room'));
    assert.ok(!JSON.stringify(parsed).includes('api_token'));
    const synced = parseKanboard(await api.fetchForSync(sign, id, request, ['labels', 'checklists', 'comments', 'spentTime']));
    const row = synced.tasks.find(item => item.externalId === task.externalId);
    assert.deepEqual(row.kanboardSubtasks, task.kanboardSubtasks);
    assert.equal(row.spentTime, 2);
    assert.deepEqual(row.comments, task.comments);
    assert.deepEqual(row.tags, task.tags);
    const output = formatters.kanboard({ board: { title: name }, lists: [], swimlanes: [],
      projectDescription: parsed.board.description, items: parsed.tasks.map(item => ({
        title: item.title, archived: item.archived, labels: item.tags, customFields: item.custom_fields,
      })) });
    assert.deepEqual(output.tasks.find(item => item.title === name).metadata, { 'inspection.room': 'A-7' });
    assert.equal(output.tasks.find(item => item.title === 'Closed').is_active, 0);
    assert.deepEqual(parseKanboard(output).tasks.find(item => item.title === name).custom_fields, task.custom_fields);
  }
});
