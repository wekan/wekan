/* eslint-env mocha */
import assert from 'node:assert/strict';
import { TrelloCreator } from '/models/trelloCreator';

describe('Trello list validation', function () {
  it('accepts empty boards, lists with defaults and archived lists', function () {
    const creator = new TrelloCreator({});
    creator.checkLists([]);
    creator.checkLists([{ name: 'Open' }, { id: 'old', name: 'Done', closed: true, pos: 0 }]);
  });

  it('rejects a malformed list before creating even the placeholder users', async function () {
    const creator = new TrelloCreator({});
    creator.createPlaceholderUsers = async () => assert.fail('Import started with invalid lists');
    for (const list of [null, {}, { name: ' ' }, { name: 'A', closed: 'invalid' }, { name: 'B', pos: {} }]) {
      await assert.rejects(creator.create({ lists: [{ name: 'Open' }, list] }), {
        error: 'invalid-import-format', reason: 'error-json-schema', statusCode: 400,
      });
    }
  });
});
