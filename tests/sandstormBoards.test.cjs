'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { defaultBoardPermission, grainBoardSelectors } = require('../models/lib/sandstormBoards');

test('only regular boards in a grain default to public', () => {
  assert.equal(defaultBoardPermission(true), 'public');
  assert.equal(defaultBoardPermission(false), 'private');
  assert.equal(defaultBoardPermission(undefined), 'private');
  assert.equal(defaultBoardPermission(true, 'template-container'), 'private');
  assert.equal(defaultBoardPermission(true, 'board', true), 'private');
});

test('grain discovery excludes private, archived and template boards', () => {
  const publicBoard = { permission: 'public', type: 'board', archived: false };
  assert.deepEqual(grainBoardSelectors(true, null), [publicBoard]);
  assert.deepEqual(grainBoardSelectors(true, 'reader'), [
    publicBoard, { ...publicBoard, permission: 'instance' },
  ]);
  assert.deepEqual(grainBoardSelectors(false, 'reader'), []);
  assert.deepEqual(grainBoardSelectors(undefined, null), []);
});
