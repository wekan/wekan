'use strict';

const { execFileSync } = require('node:child_process');
const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const { openBoard } = require('../helpers/auth');

test('Kanboard batch import persists across reload, repeated sync and REST export', async ({ loggedInPage: page, user, request }) => {
  test.skip(process.env.KANBOARD_DOCKER_TEST !== '1', 'Requires local Docker and loopback import and sync access');
  test.setTimeout(180000);
  const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8' }).trim();
  const container = docker('run', '-d', '--rm', '-p', '127.0.0.1::80', 'kanboard/kanboard:v1.2.60');
  const boardIds = [];
  try {
    const url = 'http://' + docker('port', container, '80/tcp');
    const sign = { url, username: 'admin', token: 'admin' };
    const rpc = async (method, params) => {
      const response = await request.post(url + '/jsonrpc.php', {
        headers: { Authorization: 'Basic ' + Buffer.from('admin:admin').toString('base64') },
        data: { jsonrpc: '2.0', method, params, id: 1 },
      });
      const { result, error } = await response.json();
      expect(error, method).toBeUndefined();
      return result;
    };
    await expect(async () => expect(await rpc('getVersion')).toBe('v1.2.60')).toPass({ timeout: 30000 });
    const plugin = process.env.KANBOARD_METAMAGIK_DIR;
    if (plugin) docker('cp', plugin, container + ':/var/www/app/plugins/MetaMagik');
    const project_id = await rpc('createProject', { name: 'Workshop', description: 'Inspection notes' });
    const other = await rpc('createProject', { name: 'Warehouse' });
    const task_id = await rpc('createTask', { project_id, title: 'Inspect', tags: ['North'], priority: 2 });
    const closed = await rpc('createTask', { project_id: other, title: 'Finished' });
    expect(await rpc('closeTask', { task_id: closed })).toBe(true);
    expect(await rpc('createSubtask', { task_id, title: 'Check seal', status: 2, time_spent: 2 })).toBeTruthy();
    expect(await rpc('createComment', { task_id, user_id: 1, content: 'Ready' })).toBeTruthy();
    expect(await rpc('createTaskFile', { project_id, task_id, filename: 'proof.txt', blob: 'QUJD' })).toBeTruthy();
    let locationId = task_id;
    if (plugin) {
      // Exercise the plugin's form model. createTaskMeta bypasses its field processing.
      const id = docker('exec', '-w', '/var/www/app', container, 'php', '-r',
        'require "app/common.php"; echo $container["taskCreationModel"]->create(["project_id"=>(int)$argv[1],"title"=>"Location","metamagikkey_Room"=>"A-7"]);', String(project_id));
      locationId = Number(id);
      expect(await rpc('getTaskMetadata', { task_id: Number(id) })).toMatchObject({ Room: 'A-7' });
    } else {
      expect(await rpc('saveTaskMetadata', { task_id, values: { Room: 'A-7' } })).toBe(true);
    }
    const call = (name, ...args) => page.evaluate(({ name, args }) => Meteor.callAsync(name, ...args), { name, args });
    const projects = await call('apiImportList', 'kanboard', sign);
    expect(projects).toHaveLength(2);
    const results = await call('apiImportProjects', 'kanboard', sign, [String(project_id), String(other)], [], 'me', false);
    boardIds.push(...results.filter(row => row.ok).map(row => row.boardId));
    expect(results.map(row => row.ok), JSON.stringify(results)).toEqual([true, true]);
    const [boardId, second] = boardIds;
    expect(db.findOne('cards', { boardId: second, title: 'Finished' }).archived).toBe(true);
    const board = db.getBoard(boardId);
    expect(board.description).toBe('Inspection notes');
    await openBoard(page, boardId, board.slug);
    await page.locator('.js-toggle-board-view').first().click();
    await page.locator('.js-open-overview-view').click();
    await expect(page.locator('.board-overview .overview-list')).toHaveCount(4);
    await page.reload();
    await expect(page.locator('.overview-description')).toHaveText('Inspection notes');
    const field = db.findOne('customFields', { boardIds: boardId, name: 'Kanboard metadata: Room' });
    const location = db.findOne('cards', { boardId, title: plugin ? 'Location' : 'Inspect' });
    expect(location.customFields).toContainEqual({ _id: field._id, value: 'A-7' });
    const card = db.findOne('cards', { boardId, title: 'Inspect' });
    const projectKey = JSON.parse(card.syncSourceKey)[2];
    await call('setListSyncSource', card.listId, {
      type: 'kanboard', ...sign, projectKey, fields: ['title', 'labels', 'checklists', 'comments', 'spentTime', 'custom-fields'],
    });
    expect(await rpc('saveTaskMetadata', { task_id: locationId, values: { Room: 'B-9' } })).toBe(true);
    expect(await rpc('updateTask', { id: task_id, title: 'Recheck' })).toBe(true);
    for (let i = 0; i < 2; i++) expect((await call('syncListNow', card.listId)).error).toBeFalsy();
    expect(db.getCard(location._id).customFields).toContainEqual({ _id: field._id, value: 'B-9' });
    expect(db.getCard(card._id)).toMatchObject({ title: 'Recheck', spentTime: 2 });
    expect(db.find('checklistItems', { cardId: card._id })).toHaveLength(1);
    expect(db.find('card_comments', { cardId: card._id })).toHaveLength(1);
    const exported = async id => {
      const response = await request.get('/api/boards/' + id + '/export/kanboard?authToken=' + encodeURIComponent(user.token));
      expect(response.status()).toBe(200);
      return response.json();
    };
    const output = await exported(boardId);
    expect(output.tasks.find(task => task.title === 'Recheck')).toMatchObject({
      time_spent: 2, priority: 2, subtasks: [{ title: 'Check seal', status: 2 }],
      wekanAttachments: [{ name: 'proof.txt', file: 'QUJD' }],
    });
    expect(output.tasks.some(task => task.metadata?.Room === 'B-9')).toBe(true);
    expect((await exported(second)).tasks[0].is_active).toBe(0);
    const bulk = await request.get('/api/export-all-boards/kanboard', {
      params: { authToken: user.token, boardIds: boardIds.join(',') },
    });
    expect(bulk.status()).toBe(200);
    const { unzipSync, strFromU8 } = require('../../../node_modules/fflate');
    const archive = Object.values(unzipSync(new Uint8Array(await bulk.body()))).map(bytes => JSON.parse(strFromU8(bytes)));
    expect(archive).toHaveLength(2);
    expect(archive.find(doc => doc.board.name === 'Workshop')).toEqual(output);
    const restored = await request.post('/api/boards/import/kanboard', {
      headers: { Authorization: 'Bearer ' + user.token }, data: { board: output, membersMode: 'me' },
    });
    const copy = (await restored.json())._id;
    expect(copy).toBeTruthy();
    boardIds.push(copy);
    const again = await exported(copy);
    expect(again.tasks.some(task => task.metadata?.Room === 'B-9')).toBe(true);
    expect(again.tasks.find(task => task.title === 'Recheck').wekanAttachments[0].file).toBe('QUJD');
  } finally {
    docker('stop', '-t', '2', container);
    db.cleanup({ boardIds });
  }
});
