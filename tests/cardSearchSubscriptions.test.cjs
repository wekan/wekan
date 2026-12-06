'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const { test } = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(require.resolve('../client/lib/cardSearch.js'), 'utf8');
const classBody = source.slice(source.indexOf('export class')).replace('export class', 'class');

test('stale search callbacks cannot change a newer search or restore cleared results', () => {
  const timers = [];
  const subscriptions = [];
  const CardSearchPaged = vm.runInNewContext(classBody + '\nCardSearchPaged;', {
    ReactiveVar: class {
      constructor(value) { this.value = value; }
      get() { return this.value; }
      set(value) { this.value = value; }
    },
    QueryDebug: class {},
    TAPi18n: { __: key => key },
    SessionData: { getSessionId: () => 'search-session' },
    TABLE_PAGE_ROWS_PER_PAGE: 10,
    Meteor: {
      setTimeout: fn => timers.push(fn),
      subscribe(_name, ...args) {
        const callbacks = args.at(-1);
        subscriptions.push(callbacks);
        return { stop: () => callbacks.onError() };
      },
    },
  });
  const search = new CardSearchPaged();
  let reads = 0;
  search.getSessionData = () => { reads++; return {}; };
  const expected = [{ _id: 'current' }];
  search.getResults = () => expected;

  search.runGlobalSearch({ params: {}, text: 'first' });
  subscriptions[0].onReady();
  search.runGlobalSearch({ params: {}, text: 'second' });
  timers.shift()();
  subscriptions[0].onError();
  assert.equal(reads, 0);
  assert.equal(search.searching.get(), true);
  assert.equal(search.serverError.get(), false);

  subscriptions[1].onReady();
  timers.shift()();
  assert.equal(reads, 1);
  assert.equal(search.searching.get(), false);
  assert.equal(search.results.get(), expected);

  search.nextPage();
  subscriptions[2].onReady();
  search.resetSearch();
  timers.shift()();
  subscriptions[2].onReady();
  assert.equal(timers.length, 0);
  assert.equal(reads, 1);
  assert.equal(search.searching.get(), false);
  assert.equal(search.results.get().length, 0);
  assert.equal(search.serverError.get(), false);
});
