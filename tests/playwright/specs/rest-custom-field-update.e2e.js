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
