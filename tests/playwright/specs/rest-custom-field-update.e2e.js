'use strict';

const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const { loginWithToken, openBoard } = require('../helpers/auth');
const { targetsWeLite, openWeLiteBoard } = require('../helpers/welite-auth');

const headers = token => ({ Authorization: `Bearer ${token}` });

async function createField(request, user, board) {
  const base = `/api/boards/${board.boardId}/custom-fields`;
  const response = await request.post(base, {
    headers: headers(user.token),
    data: { name: 'Original field', type: 'text', settings: {}, showOnCard: true, showLabelOnMiniCard: true },
  });
  expect(response.status()).toBe(200);
  const { _id } = await response.json();
  return { id: _id, url: `${base}/${_id}` };
}

for (const invalid of [{ settings: 'invalid' }, { type: 'invalid' }]) {
  test(`rejected custom-field ${Object.keys(invalid)[0]} leaves the entire definition unchanged`, async ({ request, user, board }) => {
    const field = await createField(request, user, board);
    const before = db.findOne('customFields', { _id: field.id });
    const response = await request.put(field.url, {
      headers: headers(user.token), data: { name: 'Changed field', ...invalid, showOnCard: false },
    });
    expect(response.status()).toBe(500);
    expect(db.findOne('customFields', { _id: field.id })).toEqual(before);
    const read = await request.get(field.url, { headers: headers(user.token) });
    expect(read.status()).toBe(200);
    expect(await read.json()).toMatchObject({ name: before.name, type: before.type, settings: before.settings, showOnCard: before.showOnCard });
  });
}

test('enabling alwaysOnCard fills missing fields on existing cards without replacing values', async ({ request, user, board }) => {
  const field = await createField(request, user, board);
  const scope = { boardId: board.boardId };
  const saved = { _id: field.id, value: 'Keep me' };
  db.updateOne('cards', { ...scope, title: 'Alpha Card' }, { $set: { customFields: [saved] } });

  async function update(data) {
    const response = await request.put(field.url, { headers: headers(user.token), data });
    expect(response.status()).toBe(200);
    const cards = db.find('cards', scope);
    expect(cards).toHaveLength(3);
    for (const card of cards) {
      expect(card.customFields).toEqual([card.title === 'Alpha Card' ? saved : { _id: field.id, value: null }]);
    }
  }

  await update({ alwaysOnCard: true });
  // A later edit also fills gaps while the field is enabled.
  db.updateOne('cards', { ...scope, title: 'Beta Card' }, { $set: { customFields: [] } });
  await update({ name: 'Renamed' });
  await update({ alwaysOnCard: false });
});

if (targetsWeLite) test.use({ javaScriptEnabled: false });

test('custom-field updates persist together and the board displays the accepted name', async ({ page, request, user, board }) => {
  if (!targetsWeLite) {
    await loginWithToken(page, user.id, user.token);
    await openBoard(page, board.boardId, board.slug);
  }
  const field = await createField(request, user, board);
  const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  db.updateOne('boards', { _id: board.boardId }, { $set: { allowsCustomFieldsOnMinicard: true } });
  db.updateOne('cards', { _id: card._id }, { $set: { customFields: [{ _id: field.id, value: 'Visible value' }] } });
  if (targetsWeLite) await openWeLiteBoard(page, user, board.boardId);
  const minicard = targetsWeLite
    ? page.locator(`td[data-list="${card.listId}"]`)
    : page.locator('.minicard-wrapper').filter({ hasText: 'Alpha Card' });
  await expect(minicard).toContainText('Original field');
  const body = {
    name: 'Updated field', type: 'text', settings: {}, showOnCard: true,
    automaticallyOnCard: false, alwaysOnCard: false, showLabelOnMiniCard: true, showSumAtTopOfList: false,
  };
  const response = await request.put(field.url, { headers: headers(user.token), data: body });
  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({ _id: field.id });
  expect(db.findOne('customFields', { _id: field.id })).toMatchObject(body);
  if (targetsWeLite) await page.reload();
  await expect(minicard).toContainText('Updated field');
  await expect(minicard).not.toContainText('Original field');
  await expect(minicard).toContainText('Visible value');

  const rejected = await request.put(field.url, {
    headers: headers(user.token), data: { name: 'Rejected field', settings: 'invalid' },
  });
  expect(rejected.status()).toBe(500);
  expect(db.findOne('customFields', { _id: field.id })).toMatchObject(body);
  await page.reload();
  await expect(minicard).toContainText('Updated field');
  await expect(minicard).not.toContainText('Rejected field');
  if (targetsWeLite) expect(await page.context().cookies()).toEqual([]);
});

test('custom-field updates preserve authorization, board scope, false values and omitted fields', async ({ request, user, user2, board }) => {
  const field = await createField(request, user, board);
  const before = db.findOne('customFields', { _id: field.id });
  for (const options of [{}, { headers: headers(user2.token) }]) {
    const response = await request.put(field.url, { ...options, data: { name: 'Forbidden field' } });
    expect([401, 403]).toContain(response.status());
    expect(db.findOne('customFields', { _id: field.id })).toEqual(before);
  }
  const other = db.seedBoard({ ownerId: user.id });
  try {
    const response = await request.put(`/api/boards/${other.boardId}/custom-fields/${field.id}`, {
      headers: headers(user.token), data: { name: 'Wrong board' },
    });
    expect(response.status()).toBe(404);
    expect(await response.json()).toEqual({ error: 'Custom field not found' });
    expect(db.findOne('customFields', { _id: field.id })).toEqual(before);
  } finally { db.cleanup({ boardIds: [other.boardId] }); }

  for (const body of [{}, { boardIds: ['other'], adminOnly: true }, { type: 'number', settings: {}, showOnCard: false, showLabelOnMiniCard: false }]) {
    const response = await request.put(field.url, { headers: headers(user.token), data: body });
    expect(response.status()).toBe(200);
    expect(await response.json()).toEqual({ _id: field.id });
  }
  const after = db.findOne('customFields', { _id: field.id });
  expect(after).toEqual({ ...before, modifiedAt: after.modifiedAt, type: 'number', showOnCard: false, showLabelOnMiniCard: false });
});

test('shared field writes require every owner and board deletion only detaches local values', async ({ request, page, user, user2 }) => {
  const local = db.seedBoard({ ownerId: user2.id, cardTitlesPerList: [['Local']] });
  const other = db.seedBoard({ ownerId: user2.id, cardTitlesPerList: [['Other']] });
  db.addBoardMember({ boardId: local.boardId, userId: user.id });
  const id = db.uid('shared');
  const url = '/api/boards/' + local.boardId + '/custom-fields/' + id;
  const options = { headers: headers(user.token) };
  const dropdown = url + '/dropdown-items';
  const values = [{ _id: id, value: 'one' }];
  const definition = { _id: id, boardIds: [other.boardId, local.boardId], name: 'Shared', type: 'dropdown',
    settings: { dropdownItems: [{ _id: 'one', name: 'One' }] } };
  db.insertOne('customFields', definition);
  for (const { boardId } of [local, other]) db.updateOne('cards', { boardId }, { $set: { customFields: values } });
  try {
    await loginWithToken(page, user.id, user.token);
    for (const [verb, path, data] of [['put', url, { name: 'Edited' }], ['post', dropdown, { items: ['Other'] }],
      ['put', dropdown + '/one', { name: 'Edited' }], ['delete', dropdown + '/one', {}]]) {
      const response = await request[verb](path, { ...options, data });
      expect(response.status(), verb + ' ' + path).toBe(403);
    }
    const ddp = modifier => page.evaluate(async ({ id, modifier }) => {
      try {
        if (modifier) await window.Meteor.callAsync('/customFields/update', { _id: id }, modifier);
        else await window.Meteor.callAsync('/customFields/remove', { _id: id });
        return 'allowed';
      } catch (e) { return e.error; }
    }, { id, modifier });
    for (const op of [null, { $set: { name: 'Edited' } },
      { $pull: { boardIds: local.boardId }, $set: { name: 'Edited' } }]) expect(await ddp(op)).toBe(403);
    expect(db.findOne('customFields', { _id: id })).toMatchObject(definition);
    await expect.poll(() => db.findOne('eventlog', { bleed: 'SharedFieldBleed', action: 'blocked', username: user.username })?.count).toBeGreaterThan(0);
    expect((await request.put(url, { headers: headers(user2.token), data: { name: 'Authorized' } })).status()).toBe(200);
    expect(db.findOne('customFields', { _id: id }).name).toBe('Authorized');
    expect((await request.delete(url, options)).status()).toBe(200);
    expect(db.findOne('customFields', { _id: id }).boardIds).toEqual([other.boardId]);
    expect(db.findOne('cards', { boardId: local.boardId }).customFields).toEqual([]);
    expect(db.findOne('cards', { boardId: other.boardId }).customFields).toEqual(values);
    db.updateOne('customFields', { _id: id }, { $push: { boardIds: local.boardId } });
    expect(await ddp({ $pull: { boardIds: local.boardId } })).toBe('allowed');
    // Explicitly targeting a foreign board trips the existing RepointBleed
    // account protection. Test it last so it cannot invalidate earlier requests.
    db.updateOne('customFields', { _id: id }, { $push: { boardIds: local.boardId } });
    expect(await ddp({ $pull: { boardIds: other.boardId } })).toBe(403);
    expect(db.findOne('customFields', { _id: id }).boardIds).toEqual([other.boardId, local.boardId]);
  } finally {
    db.deleteOne('customFields', { _id: id });
    db.cleanup({ boardIds: [local.boardId, other.boardId] });
  }
});
