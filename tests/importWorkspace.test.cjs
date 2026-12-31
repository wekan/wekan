'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const read = file => fs.readFileSync(require.resolve('../' + file), 'utf8');

test('imports reuse personal workspaces, keep other assignments and handle competing creation', async () => {
  const profile = { boardWorkspaceAssignments: { previous: 'old' } };
  let id = 0;
  const users = {
    async findOneAsync(user) {
      assert.equal(user, 'u');
      return { profile: structuredClone(profile) };
    },
    async updateAsync(selector, { $set }) {
      if (JSON.stringify(profile.boardWorkspacesTree ?? null) !== JSON.stringify(selector['profile.boardWorkspacesTree'])) return 0;
      for (const [key, value] of Object.entries($set)) {
        if (key === 'profile.boardWorkspacesTree') profile.boardWorkspacesTree = value;
        else profile.boardWorkspaceAssignments[key.split('.')[2]] = value;
      }
      return 1;
    },
  };
  const code = read('server/lib/importWorkspace.js').replace(/^import .*;$/gm, '').replace(/^export /gm, '');
  const { placeImportedBoards: place, workspaceName } = Function('require', 'Meteor', 'Random', 'importSource',
    code + '\nreturn { placeImportedBoards, workspaceName };')(
    () => require('../models/lib/safeMapKey'), { users, Error }, { id: () => String(++id) },
    (await import('../models/lib/importSources.js')).importSource);
  assert.equal(workspaceName('  ', 'excel'), 'Excel');
  assert.equal(workspaceName(' Team ', 'excel'), 'Team');
  await Promise.all([place('u', ['a', 'b'], 'wekan'), place('u', ['c'], 'WeKan')]);
  assert.equal(profile.boardWorkspacesTree.length, 1);
  assert.deepEqual(profile.boardWorkspaceAssignments, { previous: 'old', a: '1', b: '1', c: '1' });
  await place('u', ['a'], 'Team', '1');
  await place('u', ['b'], 'Team');
  assert.equal(profile.boardWorkspacesTree[0].children.length, 1);
  assert.equal(profile.boardWorkspaceAssignments.a, profile.boardWorkspaceAssignments.b);
  await assert.rejects(place('u', ['a.b'], 'Team'));
  await place('u', [], 'Podcast');
  assert.equal(profile.boardWorkspacesTree.at(-1).name, 'Podcast');
  await place('u', ['episode'], 'podcast');
  assert.equal(profile.boardWorkspaceAssignments.episode, profile.boardWorkspacesTree.at(-1).id);
});

test('one workspace input feeds all batch destinations, including every sheet and split project', () => {
  const jade = read('client/components/import/import.jade');
  assert.equal(jade.match(/id='import-workspace-name'/g).length, 1);
  assert.ok(jade.indexOf('input.js-import-workspace-name') < jade.indexOf('+Template.dynamic(template=currentTemplate)'));
  const client = read('client/components/import/import.js');
  assert.match(client, /trelloStartImport[^\n]*chosenWorkspace\(\)/);
  assert.match(client, /apiImportProjects'[\s\S]{1,250}chosenWorkspace\(\)/);
  assert.equal(read('models/import.js').match(/await placeBoard\(boardId, true\)/g).length, 2);
  assert.match(read('server/routes/importTrelloZip.js'), /placeImportedBoards\(userId, result.boardIds/);
  assert.match(read('models/importZip.js'), /placeImportedBoards\(user\._id, \[newBoardId\]/);
});
