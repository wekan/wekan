'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { newProblemsSelector } = require('../models/lib/eventLogProblems');

test('the header uses one acknowledgment lookup and one existence check, even with no matches', async () => {
  const model = fs.readFileSync(require.resolve('../models/eventLog'), 'utf8');
  const start = model.indexOf('async function problemSelectors()');
  const end = model.indexOf('    async eventLogProblemAreas()', start);
  const streams = ['security', 'cpu', 'mail'];
  const at = new Date();
  const calls = [];
  let found;
  const EventLogAcks = {
    find() {
      calls.push('acks');
      return { fetchAsync: async () => [{ stream: 'cpu', at }] };
    },
  };
  const EventLog = {
    async findOneAsync(selector, options) {
      calls.push('exists');
      assert.deepEqual(selector, { $or: streams.map(s => newProblemsSelector(s, s === 'cpu' ? at : null)) });
      assert.deepEqual(options.fields, { _id: 1 });
      return found;
    },
  };
  let methods;
  new Function('Meteor', 'EventLog', 'EventLogAcks', 'EVENT_STREAMS', 'requireAdmin', 'newProblemsSelector',
    model.slice(start, end) + '});')(
    { methods(obj) { methods = obj; } }, EventLog, EventLogAcks, streams,
    async () => calls.push('admin'), newProblemsSelector);
  for (const match of [undefined, { _id: 'a' }]) {
    found = match;
    calls.length = 0;
    assert.equal(await methods.eventLogHasProblems.call({ unblock: () => calls.push('unblock') }), !!match);
    assert.deepEqual(calls, ['admin', 'unblock', 'acks', 'exists']);
  }
});
