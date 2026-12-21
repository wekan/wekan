'use strict';
// Hall of Fame regression coverage: InvitationBoardBleed.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { canInviteToBoard } = require('../models/lib/invitationBoardPermission');
test('invitation grant requires a supported inviter role on every real board', () => {
  const user = { _id: 'u' };
  const board = flags => ({ members: [{ userId: 'u', isActive: true, ...flags }] });
  assert.equal(canInviteToBoard(user, board({ isAdmin: true }), ['board-admin']), true);
  assert.equal(canInviteToBoard(user, board({}), ['board-admin']), false);
  assert.equal(canInviteToBoard(user, board({}), ['normal']), true);
  assert.equal(canInviteToBoard(user, board({ isActive: false }), ['normal']), false);
  assert.equal(canInviteToBoard(user, { members: [] }, ['normal']), false);
  assert.equal(canInviteToBoard({ ...user, isAdmin: true }, { members: [] }, []), true);
  assert.equal(canInviteToBoard({ ...user, isAdmin: true }, null, []), false);
});
test('negative: complete board grant is checked before either invitation mutation or mail', () => {
  const text = fs.readFileSync('server/models/settings.js', 'utf8');
  const at = text.indexOf('  async sendInvitation(');
  const body = text.slice(at, text.indexOf('\n  },', at));
  const gate = body.indexOf('canInviteToBoard(user, board, allowedRoles)');
  assert.ok(gate > 0);
  for (const write of ['buildReinviteModifier(', 'InvitationCodes.insertAsync(', 'sendInvitationEmail(']) {
    assert.ok(gate < body.indexOf(write), write);
  }
  assert.match(body, /for \(const boardId of new Set\(boards\)\)/);
  assert.match(body, /key: 'authz.invitation-boards'/);
});

test('negative: re-inviting another user pending grant is rejected before mutation', () => {
  const text = fs.readFileSync('server/models/settings.js', 'utf8');
  const at = text.indexOf('  async sendInvitation(');
  const body = text.slice(at, text.indexOf('\n  },', at));
  const ownerGate = body.indexOf('canManageInvitation(invitation, this.userId, user.isAdmin)');
  const mutation = body.indexOf('buildReinviteModifier(invitation, boards');
  assert.ok(ownerGate > 0);
  assert.ok(ownerGate < mutation);
  assert.match(body, /key: 'authz.invitation-author'/);
  assert.doesNotMatch(body, /modifier\.\$set\.authorId\s*=|modifier\.\$set\.code\s*=/);
});

test('#7034 registration invitations require current site permission, even for board admins', async () => {
  const { mayInviteToRegister, registrationInvitationAllowed } = require('../models/lib/invitationBoardPermission');
  const settings = { disableRegistration: true, mailDomainName: 'Example.com' };
  const sender = { _id: 'member', emails: [{ address: 'person@example.com', verified: true }] };
  const cache = { getUser: async id => id === sender._id && sender, getCurrentSetting: async () => settings };
  const redeem = () => registrationInvitationAllowed({ authorId: sender._id }, cache);
  assert.equal(mayInviteToRegister(sender, settings), false);
  assert.equal(await redeem(), false);
  settings.allowDomainInvitations = true;
  assert.equal(await redeem(), true);
  sender.emails[0].address = 'person@otherexample.com';
  assert.equal(await redeem(), false);
  sender.emails[0] = { address: 'person@example.com', verified: false };
  assert.equal(await redeem(), false);
  settings.allowDomainInvitations = false;
  sender.isAdmin = true;
  assert.equal(await redeem(), true);
  sender.loginDisabled = true;
  assert.equal(await redeem(), false);
  assert.equal(await registrationInvitationAllowed({ authorId: 'deleted' }, cache), false);
});

test('#7034 sendInvitation refuses a domain member before board lookup, code mutation or mail', async () => {
  const src = fs.readFileSync('server/models/settings.js', 'utf8');
  const cache = {
    getCurrentUser: async () => ({ emails: [{ address: 'member@example.com', verified: true }] }),
    getCurrentSetting: async () => ({ disableRegistration: true, mailDomainName: 'example.com' }),
  };
  const method = require('node:vm').runInNewContext(`
    ${src.match(/async function isNonAdminAllowedToSendMail[\s\S]*?\n}/)[0]}
    ({${src.match(/async sendInvitation\(emails, boards\)[\s\S]*?\n  },/)[0]}})
  `, {
    check() {}, Meteor: { Error }, getReactiveCache: () => cache,
    mayInviteToRegister: require('../models/lib/invitationBoardPermission').mayInviteToRegister,
  });
  for (const boards of [[], ['board']]) {
    await assert.rejects(method.sendInvitation.call({ userId: 'member' }, ['new@example.com'], boards), /not-allowed/);
  }
});
