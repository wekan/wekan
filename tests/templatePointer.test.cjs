'use strict';
// TemplatePointerBleed, GHSA-f3jc-rx74-57pg
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const read = file => fs.readFileSync(require('node:path').join(__dirname, '..', file), 'utf8');
const users = read('models/users.js');
const server = read('server/models/users.js');
const context = {};
vm.runInNewContext(users.slice(users.indexOf('export const USER_UPDATE_ALLOWED_EXACT'),
  users.indexOf('// Custom MongoDB engine')).replace(/export /g, ''), context);

test('template references are server-managed across profile update operators', () => {
  for (const field of ['templatesBoardId', 'cardTemplatesSwimlaneId', 'listTemplatesSwimlaneId',
    'boardTemplatesSwimlaneId', 'defaultBoardTemplateId', 'defaultBoardTemplateBoardId']) {
    const path = 'profile.' + field;
    for (const modifier of [{ $set: { [path]: 'other' } }, { $unset: { [path]: '' } },
      { $rename: { 'profile.notes': path } }, { $set: { [path + '.child']: 'other' } }]) {
      assert.equal(context.hasForbiddenUserUpdateField(['profile'], modifier), true);
      assert.equal(context.writesTemplatePointer(['profile'], modifier), true);
    }
  }
  assert.equal(context.hasForbiddenUserUpdateField(['profile'], { $set: { profile: {} } }), true);
  assert.equal(context.hasForbiddenUserUpdateField(['profile'], { $set: { 'profile.language': 'fi' } }), false);
  assert.match(read('server/permissions/users.js'), /writesTemplatePointer\(fields, modifier\)[\s\S]*?'authz.template-pointer'/);
});

test('only an active administrator can reuse a live template container', async () => {
  const valid = { type: 'template-container', hasAdmin: id => id === 'owner' };
  const boards = { valid, regular: { ...valid, type: 'board' }, archived: { ...valid, archived: true } };
  const ctx = {
    Boards: { findOneAsync: async id => boards[id] },
    Meteor: { Error },
    Swimlanes: { findOneAsync: async q => q._id === 'lane' && q.boardId === 'valid' &&
      q.type === 'template-container' && q.archived.$ne === true },
  };
  vm.runInNewContext(server.slice(server.indexOf('async function ownsTemplatesBoard'),
    server.indexOf('// #2209: "Create template')).replace(/export /g, ''), ctx);
  assert.equal(await ctx.ownsTemplatesBoard('owner', 'valid'), true);
  assert.equal(await ctx.ownsTemplatesBoard('other', 'valid'), false);
  for (const id of ['regular', 'archived', 'missing', null, { _id: 'valid' }]) {
    assert.equal(await ctx.ownsTemplatesBoard('owner', id), false);
  }
  await ctx.requireTemplateSwimlane('valid', 'lane');
  await assert.rejects(ctx.requireTemplateSwimlane('other', 'lane'));
  await assert.rejects(ctx.requireTemplateSwimlane('valid', null));
});

test('both template saves validate the destination before any list or card write', () => {
  assert.match(server, /if \(await ownsTemplatesBoard\(userId, existingId\)\) return existingId/);
  assert.match(server, /!await ownsTemplatesBoard\(this.userId, templatesBoardId\)/);
  for (const file of ['server/models/cards.js', 'server/publications/boards.js']) {
    const code = read(file);
    const start = code.indexOf('const templatesBoardId = await ensureTemplatesBoardForUserId(this.userId)');
    assert.ok(start >= 0);
    const method = code.slice(start, code.indexOf('\n  },', start));
    const guard = method.indexOf('await requireTemplateSwimlane(templatesBoardId, swimlaneId)');
    assert.ok(guard >= 0 && guard < method.indexOf('Lists.findOneAsync'), file);
  }
  for (const name of ['lists', 'cards']) {
    const code = read('server/permissions/' + name + '.js');
    assert.doesNotMatch(code, /templatesBoardId|getTemplatesBoardId/);
    assert.match(code, /allowIsBoardMemberWithWriteAccess\(userId, await Boards.findOneAsync\(doc.boardId\)\)/);
  }
});
