'use strict';

const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const { unzipSync, strFromU8 } = require('../../../node_modules/fflate');
const fs = require('node:fs');

const enabled = (service, variable = 'BULK_SERVICES') =>
  process.env[variable]?.split(',').includes(service) ? test : test.skip;

function methods(page) {
  return (name, ...args) => page.evaluate(async ({ name, args }) => {
    try { return await Meteor.callAsync(name, ...args); }
    catch (error) { throw new Error(name + ' ' + error.reason); }
  }, { name, args });
}

for (const [service, format] of Object.entries({
  taiga: 'taiga', fizzyapi: 'fizzy', planeapi: 'wekan', deck: 'deck', redmineapi: 'redmine', openproject: 'openproject', vikunjaapi: 'vikunja', focalboardapi: 'focalboard',
})) {
  enabled(service)(service + ' batch import, export, Sync and re-import', async ({ loggedInPage: page, user, request }) => {
    test.setTimeout(300000);
    const { ids, ...credentials } = JSON.parse(fs.readFileSync(process.env.BULK_FIXTURES + '/' + service + '.json'));
    const call = methods(page);
    const boards = [];
    try {
      const projects = await call('apiImportList', service, credentials);
      expect(projects.map(row => row.id)).toEqual(expect.arrayContaining(ids));
      const batch = async () => {
        const rows = await call('apiImportProjects', service, credentials, ids, [], 'me', false, require('node:crypto').randomUUID());
        boards.push(...rows.filter(row => row.ok).map(row => row.boardId));
        expect(rows.map(row => row.ok), JSON.stringify(rows)).toEqual(ids.map(() => true));
        return rows.map(row => row.boardId);
      };
      const first = await batch();
      const response = await request.get('/api/export-all-boards/' + format, {
        params: { authToken: user.token, boardIds: first.join(',') },
      });
      expect(response.status()).toBe(200);
      const archive = unzipSync(new Uint8Array(await response.body()));
      expect(archive['skipped.txt']).toBeUndefined();
      const files = Object.values(archive);
      expect(files).toHaveLength(ids.length);
      const boardId = first[0];
      const counts = () => ['lists', 'swimlanes', 'cards', 'card_comments', 'attachments'].map(collection =>
        db.find(collection, collection === 'attachments' ? { 'meta.boardId': boardId } : { boardId }).length);
      const before = counts();
      const card = db.findOne('cards', { boardId });
      expect(first).toHaveLength(2);
      expect(new Set(first).size).toBe(2);
      const verifyFile = () => {
        if (!['deck', 'redmineapi', 'vikunjaapi'].includes(service)) return;
        const files = db.find('attachments', { 'meta.boardId': boardId, name: 'test.txt' });
        expect(files).toHaveLength(1);
        expect(fs.readFileSync(files[0].versions.original.path, 'utf8')).toBe('test data');
      };
      verifyFile();
      const content = ['vikunjaapi', 'fizzyapi'].includes(service) ? files.flatMap(bytes => Object.values(unzipSync(bytes))) : files;
      expect(content.some(bytes => strFromU8(bytes).includes(card.title))).toBe(true);
      const [, , projectKey] = JSON.parse(card.syncSourceKey);
      await call('setListSyncSource', card.listId, {
        type: service, ...credentials, projectKey,
        ...(service === 'openproject' ? { statusId: db.findOne('lists', { _id: card.listId }).importSyncStatus.statusId } : {}),
        fields: ['deck', 'planeapi'].includes(service) ? ['title'] : ['title', 'comments'],
      });
      for (let i = 0; i < 2; i++) expect((await call('syncListNow', card.listId)).error).toBeFalsy();
      expect(counts()).toEqual(before);
      db.updateOne('cards', { _id: card._id }, { $set: { title: 'Local edit' } });
      if (service === 'redmineapi') {
        // Simulate a missing attachment without modifying the source project.
        const file = db.findOne('attachments', { 'meta.boardId': boardId, name: 'test.txt' });
        db.deleteOne('attachments', { _id: file._id });
        expect(counts().at(-1)).toBe(before.at(-1) - 1);
      }
      // Recovery records are temporary. Keep the original importer check
      // working when only the board and its import activity remain.
      db.deleteOne('importRuns', { _id: db.getBoard(boardId).importRunId, state: 'finished' });
      expect(await batch()).toEqual(first);
      expect(db.getCard(card._id).title).toBe('Local edit');
      verifyFile();
      expect(counts()).toEqual(before);
    } finally {
      db.cleanup({ boardIds: [...new Set(boards)] });
    }
  });
}

for (const service of ['tasksorgcaldav', 'openproject']) {
  enabled(service, 'BULK_WRITES')(service + ' direct export to a disposable server', async ({ loggedInPage: page, board }) => {
    const { ids, ...credentials } = JSON.parse(fs.readFileSync(process.env.BULK_FIXTURES + '/' + service + '.json'));
    const call = methods(page);
    const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
    const title = 'Export ' + card._id;
    db.updateOne('cards', { _id: card._id }, { $set: { title } });
    const calendar = service === 'tasksorgcaldav';
    const target = calendar ? 'calendar' : ids[0];
    const write = () => call(calendar ? 'apiExportTasksOrgCalDav' : 'apiExportOpenProject',
      board.boardId, { cardId: card._id }, credentials, target, ['title', 'description']);
    expect((await write()).created).toHaveLength(1);
    if (calendar) expect(await write()).toMatchObject({ created: [], status: 412 });
    const snapshot = await call('apiImportFetch', service, credentials, target, ['title', 'description']);
    expect(JSON.stringify(snapshot)).toContain(title);
    if (calendar) {
      const listId = board.listIds[0];
      await call('setListSyncSource', listId, { type: service, ...credentials, projectKey: target, fields: ['title'] });
      for (let i = 0; i < 2; i++) expect((await call('syncListNow', listId)).error).toBeFalsy();
      expect(db.find('cards', { listId, title, syncSourceType: service })).toHaveLength(1);
    }
  });
}

for (const service of ['gitea', 'forgejo', 'gitlab']) {
  enabled(service)(service + ' repository issue Sync and bulk export', async ({ loggedInPage: page, board, request, user }) => {
    const credentials = JSON.parse(fs.readFileSync(process.env.BULK_FIXTURES + '/' + service + '.json'));
    const listId = board.listIds[0];
    const call = methods(page);
    await call('setListSyncSource', listId, { type: service, ...credentials, issueDetails: true, fields: ['title'] });
    for (let i = 0; i < 2; i++) expect((await call('syncListNow', listId)).error).toBeFalsy();
    const cards = db.find('cards', { listId, title: 'Example issue' });
    expect(cards).toHaveLength(1);
    expect(db.find('card_comments', { cardId: cards[0]._id })).toHaveLength(1);
    const response = await request.get('/api/export-all-boards/' + service, {
      params: { authToken: user.token, boardIds: board.boardId },
    });
    expect(response.status()).toBe(200);
    expect(Object.values(unzipSync(new Uint8Array(await response.body())))
      .some(bytes => strFromU8(bytes).includes('Example issue'))).toBe(true);
  });
}
