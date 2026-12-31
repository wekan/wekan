'use strict';

const { execFileSync } = require('node:child_process');
const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const { openBoard } = require('../helpers/auth');

test('Kanboard batch import persists across reload, repeated sync and REST export', async ({ loggedInPage: page, user, request }) => {
  test.skip(process.env.KANBOARD_DOCKER_TEST !== '1', 'Requires local Docker and loopback import and sync access');
  test.setTimeout(180000);
  const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8' }).trim();
  const streaming = process.env.KANBOARD_STREAM_TEST === '1';
  const container = docker('run', '-d', '--rm', '-p', '127.0.0.1::80', streaming ? 'wekan-kanboard-stream:test' : 'kanboard/kanboard:v1.2.60');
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
    const settings = 'attachmentStorageSettings';
    const limitId = 'kanboard-' + container;
    let results;
    if (streaming) {
      // Opt-in only on a fresh isolated database.
      expect(db.findOne(settings, {})).toBeFalsy();
      expect(await rpc('createTaskFile', { project_id, task_id, filename: 'over.txt', blob: 'QUJDRA==' })).toBeTruthy();
      db.insertOne(settings, { _id: limitId, limitSettings: { attachmentsUploadMaxBytes: 3 } });
    }
    try {
      results = await call('apiImportProjects', 'kanboard', sign, [String(project_id), String(other)], [], 'me', false);
    } finally {
      if (streaming) db.deleteOne(settings, { _id: limitId });
    }
    boardIds.push(...results.filter(row => row.ok).map(row => row.boardId));
    expect(results.map(row => row.ok), JSON.stringify(results)).toEqual([true, true]);
    const [boardId, second] = boardIds;
    expect(db.findOne('cards', { boardId: second, title: 'Finished' }).archived).toBe(true);
    if (streaming) expect(db.find('attachments', { 'meta.boardId': boardId }).map(row => row.name)).toEqual(['proof.txt']);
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
    expect(copy).not.toBe(boardId);
    const importOne = async project => {
      const apiImportProject = String(project);
      const data = await call('apiImportFetch', 'kanboard', sign, apiImportProject, []);
      return call('importBoard', data, { membersMode: 'me', apiImportProject,
        apiImportUrl: url + '/jsonrpc.php', attachmentAuth: sign }, 'kanboard');
    };

    // Leave local edits, add new remote records and retry the previously
    // blocked file. Two different files can have the same name and size.
    const files = () => db.find('attachments', { 'meta.cardId': card._id });
    const first = files()[0];
    const originalCounts = {
      lists: db.find('lists', { boardId }).length,
      lanes: db.find('swimlanes', { boardId }).length,
      cards: db.find('cards', { boardId }).length,
    };
    db.updateOne('cards', { _id: card._id }, { $set: { title: 'Local title' } });
    db.updateOne('lists', { _id: card.listId }, { $set: { title: 'Local list' } });
    db.updateOne('swimlanes', { _id: card.swimlaneId }, { $set: { title: 'Local lane' } });
    expect(await rpc('createTaskFile', { project_id, task_id, filename: 'proof.txt', blob: 'REVG' })).toBeTruthy();
    expect(await rpc('createComment', { task_id, user_id: 1, content: 'Another note' })).toBeTruthy();
    expect(await rpc('createSubtask', { task_id, title: 'Check label' })).toBeTruthy();
    expect(await rpc('saveTaskMetadata', { task_id, values: { Bin: 'B-10' } })).toBe(true);
    const added = await rpc('createTask', { project_id, title: 'New inspection' });
    expect(await rpc('createTaskLink', { task_id, opposite_task_id: added, link_id: 2 })).toBeTruthy();
    const retry = await call('apiImportProjects', 'kanboard', sign, [String(project_id), String(other)], [], 'me', false);
    expect(retry.map(row => row.boardId), JSON.stringify(retry)).toEqual([boardId, second]);
    const fileIds = files().map(row => row._id).sort();
    expect(fileIds).toContain(first._id);
    expect(fileIds).toHaveLength(streaming ? 3 : 2);
    expect(new Set(files().map(row => row.meta.kanboardFileId)).size).toBe(fileIds.length);
    // Simulate retention cleanup of the completed run after 30 days.
    db.deleteOne('importRuns', { _id: board.importRunId, state: 'finished' });
    expect(await importOne(project_id)).toBe(boardId);
    await page.reload();
    expect(files().map(row => row._id).sort()).toEqual(fileIds);
    expect(db.getCard(card._id).title).toBe('Local title');
    expect(db.find('cards', { boardId })).toHaveLength(originalCounts.cards + 1);
    expect(db.find('cards', { boardId: second })).toHaveLength(1);
    expect(db.find('lists', { boardId })).toHaveLength(originalCounts.lists);
    expect(db.find('swimlanes', { boardId })).toHaveLength(originalCounts.lanes);
    expect(db.find('checklists', { cardId: card._id })).toHaveLength(1);
    expect(db.find('checklistItems', { cardId: card._id })).toHaveLength(2);
    expect(db.find('card_comments', { cardId: card._id })).toHaveLength(2);
    expect(db.find('customFields', { boardIds: boardId, name: field.name })).toHaveLength(1);
    const bin = db.findOne('customFields', { boardIds: boardId, name: 'Kanboard metadata: Bin' });
    expect(db.getCard(card._id).customFields.filter(row => row._id === bin._id)).toEqual([{ _id: bin._id, value: 'B-10' }]);
    expect(db.getCard(card._id).cardDependencies).toHaveLength(1);
    const proof = (await exported(boardId)).tasks.find(row => row.title === 'Local title').wekanAttachments;
    expect(proof.map(row => row.file).sort()).toEqual((streaming ? ['QUJD', 'REVG', 'QUJDRA=='] : ['QUJD', 'REVG']).sort());
    if (streaming) {
      // Larger than PHP memory, the API response guard and the former project budget.
      const size = 1024 ** 3 + 17;
      const project = await rpc('createProject', { name: 'Large files' });
      const task = await rpc('createTask', { project_id: project, title: 'Large file' });
      const digest = docker('exec', '-u', 'nginx', '-w', '/var/www/app', container, 'php', '-r',
        `require "app/common.php";
        $model = $container["taskFileModel"];
        $path = $model->generatePath((int)$argv[1], "large.bin");
        $tmp = tempnam(DATA_DIR, "stream");
        $f = fopen($tmp, "wb");
        fwrite($f, "first");
        fseek($f, (int)$argv[2] - 4);
        fwrite($f, "last");
        fclose($f);
        echo hash_file("sha256", $tmp);
        $container["objectStorage"]->moveFile($tmp, $path);
        $model->create((int)$argv[1], "large.bin", $path, (int)$argv[2], 1);`, String(task), String(size));
      expect(await rpc('getAllTaskFiles', { task_id: task })).toMatchObject([{ size }]);
      const largeBoard = await importOne(project);
      boardIds.push(largeBoard);
      await page.reload();
      const file = db.findOne('attachments', { 'meta.boardId': largeBoard, name: 'large.bin' });
      expect(file?.size, JSON.stringify(db.find('recoveryEvents', { boardIds: largeBoard }, { detail: 1 }))).toBe(size);
      const hash = require('node:crypto').createHash('sha256');
      const fs = require('node:fs');
      for await (const chunk of fs.createReadStream(file.versions.original.path)) hash.update(chunk);
      expect(hash.digest('hex')).toBe(digest);
      expect(await importOne(project)).toBe(largeBoard);
      expect(db.find('attachments', { 'meta.boardId': largeBoard }).map(row => row._id)).toEqual([file._id]);
      fs.rmSync(file.versions.original.path, { force: true });
    }
  } finally {
    docker('stop', '-t', '2', container);
    db.cleanup({ boardIds });
  }
});

test('Kanboard import controls respect throttling and resume the same file', async ({ loggedInPage: page }) => {
  test.skip(process.env.KANBOARD_DOCKER_TEST !== '1', 'Requires loopback API import access');
  test.setTimeout(120000);
  const { navigateInApp } = require('../helpers/auth');
  const offsets = [];
  const lists = [];
  const project = { id: 1, name: 'Interrupted transfer' };
  const server = require('node:http').createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    const { method, params, id } = JSON.parse(body);
    if (method === 'getMyProjects') {
      lists.push(Date.now());
      if (lists.length === 1) return res.writeHead(429, { 'Retry-After': '4' }).end();
    }
    if (method === 'downloadTaskFile') {
      offsets.push(Number(req.headers['x-wekan-offset'] || 0));
      if (offsets.length === 2) return res.writeHead(504).end();
      res.writeHead(200, {
        'X-Wekan-Stream': 'task-file-v1', 'X-Wekan-Etag': 'a'.repeat(32),
        'X-Wekan-Offset': String(offsets.at(-1)),
      });
      if (offsets.length === 1) return res.write('abc');
      return res.end('def');
    }
    const result = {
      getMyProjects: [project], getProjectById: project, getColumns: [{ id: 1, title: 'Todo' }],
      getAllTasks: params?.status_id ? [{ id: 1, project_id: 1, title: 'Sample', column_id: 1 }] : [],
      getTaskMetadata: {}, getTaskTags: {}, getAllTaskFiles: [{ id: 1, task_id: 1, name: 'resume.txt', size: 6 }],
    }[method] ?? [];
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ jsonrpc: '2.0', id, result }));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = 'http://127.0.0.1:' + server.address().port;
  const boards = () => db.find('boards', { 'importSyncSource.url': url }).map(board => board._id);
  try {
    await navigateInApp(page, '/import/kanboard');
    await page.locator('.js-method-api').check();
    await page.locator('#api-import-url').fill(url);
    await page.locator('#api-import-username').fill('fixture');
    await page.locator('#api-import-token').fill('fixture');
    await page.locator('.js-api-import-list').click();
    await expect(page.locator('.js-kanboard-transfer')).toBeVisible();
    await page.locator('.js-planka-retry').click();
    await page.locator('.js-planka-cancel').click();
    await expect(page.locator('.js-kanboard-transfer')).toBeHidden();
    await page.locator('.js-api-import-list').click();
    await page.locator('.js-api-import-item').selectOption('1');
    expect(lists[1] - lists[0]).toBeGreaterThanOrEqual(4000);
    await page.locator('.js-api-import-projects').click();
    await expect(page.locator('.js-planka-transfer')).toContainText('3 / 6', { timeout: 15000 });
    await page.locator('.js-planka-pause').click();
    await page.locator('.js-planka-resume').click();
    await expect(page.locator('.js-planka-retry')).toBeVisible();
    await expect(page.locator('.js-kanboard-transfer')).toBeHidden();
    expect(offsets).toEqual([0, 3, 3]);
    await page.reload();
    expect(boards()).toHaveLength(1);
    const files = db.find('attachments', { 'meta.boardId': boards()[0] });
    expect(files).toHaveLength(1);
    expect(require('node:fs').readFileSync(files[0].versions.original.path, 'utf8')).toBe('abcdef');
  } finally {
    server.closeAllConnections();
    server.close();
    db.cleanup({ boardIds: boards() });
  }
});
