const assert = require('node:assert/strict');
const { test } = require('node:test');

test('avatar names default to off and board overrides are independent for each side', async () => {
  const { showsCardAvatarNames } = await import('../models/lib/cardAvatarNames.js');
  const globals = { showMinicardAvatarFullNames: true };
  assert.equal(showsCardAvatarNames({}, {}, 'card'), false);
  assert.equal(showsCardAvatarNames({}, {}, 'minicard'), false);
  assert.equal(showsCardAvatarNames({}, globals, 'minicard'), true);
  assert.equal(showsCardAvatarNames({ showMinicardAvatarFullNames: false }, globals, 'minicard'), false);
  assert.equal(showsCardAvatarNames({ showCardAvatarFullNames: true }, globals, 'card'), true);
});
