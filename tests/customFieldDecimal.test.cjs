'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { parseFieldValue } = require('../models/lib/customFieldDecimal');
const { formatNumberValue, formatCurrencyValue } = require('../imports/lib/customNumberFormat');
const { numberFieldStats, sumCustomFieldValues } = require('../models/lib/customFieldsSum');
const { planImportedCustomFields, importedCustomFieldValues } = require('../models/lib/importedTaskPlan');

const cards = values => values.map(value => ({ customFields: [{ _id: 'a', value }] }));
const sum = values => sumCustomFieldValues(cards(values), ['a']);
const precise = '9007199254740993.12345678901234567890123456789';

test('decimal inputs survive storage, including values beyond binary precision', () => {
  for (const value of [precise, '-0.00000000000000000000000000000001234567890123456789', '0.' + '0'.repeat(500) + '1']) {
    const stored = JSON.parse(JSON.stringify(parseFieldValue(value)));
    assert.equal(formatNumberValue(stored), value);
  }
  assert.equal(parseFieldValue('1,25'), 1.25);
  assert.equal(parseFieldValue('1e-8'), 1e-8);
  assert.equal(parseFieldValue('-0'), 0);
});

test('rejects invalid numbers without interpreting a prefix as an amount', () => {
  for (const value of ['', ' ', null, undefined, true, [], {}, Infinity, NaN, '3USD', '1,2.3', '0xff', '1e999999999']) {
    assert.equal(parseFieldValue(value), null);
    assert.equal(formatNumberValue(value), '');
  }
});

test('decimal sums are independent of order and retain tiny differences', () => {
  assert.equal(sum([0.1, 0.2]), 0.3);
  assert.equal(sum(['0,1', '0.2', -0.3]), 0);
  assert.equal(sum(Array(1000).fill(0.01)), 10);
  assert.equal(sum([precise, 0.1, '-' + precise]), 0.1);
  assert.equal(sum([precise, '-' + precise, 0.1]), 0.1);
  assert.equal(sum([precise, '1e-29']), '9007199254740993.1234567890123456789012345679');
});

test('min, max, sum and count share decimal validation', () => {
  const values = ['1.00000000000000000002', '1.00000000000000000001', '3x', null];
  assert.deepEqual(numberFieldStats(cards(values), ['a']), {
    count: 2, total: 4, min: values[1], max: values[0], sum: '2.00000000000000000003',
  });
});

test('currency keeps all digits and locale conventions, including negative subunits', () => {
  assert.equal(formatCurrencyValue(0.3, 'USD', 'en-US'), '$0.30');
  assert.equal(formatCurrencyValue('-0,005', 'USD', 'en-US'), '-$0.005');
  assert.equal(formatCurrencyValue(precise, 'USD', 'en-US'), '$9,007,199,254,740,993.12345678901234567890123456789');
  assert.match(formatCurrencyValue(1.2345, 'JPY', 'en-US'), /1\.2345$/);
  assert.match(formatCurrencyValue('1,234567', 'EUR', 'fi-FI'), /^1,234567/);
  assert.equal(formatCurrencyValue('', 'EUR', 'en-US'), '');
});

test('typed imports keep decimal strings numeric and preserve their digits', () => {
  const task = { custom_fields: { Weight: precise, Price: precise },
    custom_field_types: { Weight: 'number', Price: 'currency' } };
  const { fields } = planImportedCustomFields([task], undefined, {
    fieldDefinitions: [{ name: 'Price', type: 'currency', currencyCode: 'EUR' }],
  });
  assert.deepEqual(fields.map(field => field.type), ['number', 'currency']);
  assert.deepEqual(importedCustomFieldValues(task, fields), [
    { name: 'Weight', value: precise }, { name: 'Price', value: precise },
  ]);
});

test('Trello exports preserve precise amounts and leave numeric-looking text alone', () => {
  const { formatters } = require('../models/lib/externalExportFormatters');
  const board = formatters.trello({ board: { title: 'Board' }, lists: [], items: [
    { cardId: 'a', customFields: { Weight: precise, Code: '001' }, customFieldTypes: { Weight: 'number' } },
    { cardId: 'b', customFields: { Weight: 1 } },
  ] });
  assert.deepEqual(board.customFields.map(field => field.type), ['number', 'text']);
  assert.deepEqual(board.cards[0].customFieldItems.map(item => item.value), [{ number: precise }, { text: '001' }]);
});

test('the Currency method saves amounts with the bundled BigNumber module namespace', async () => {
  // Reproduce #7064 with the ES module exports instead of Node's CommonJS constructor.
  const bigNumberModule = await import('bignumber.js');
  const decimalSource = require('node:fs').readFileSync(require.resolve('../models/lib/customFieldDecimal'), 'utf8');
  const decimalModule = { exports: {} };
  require('node:vm').runInNewContext(decimalSource, {
    module: decimalModule,
    require(name) {
      assert.equal(name, 'bignumber.js');
      return bigNumberModule;
    },
  });

  const source = require('node:fs').readFileSync(require.resolve('../server/models/cards'), 'utf8');
  const start = source.indexOf('async setCardCustomFieldCurrency(');
  const method = source.slice(start, source.indexOf('\n  },', start) + 4);
  const writes = [];
  const save = require('node:vm').runInNewContext(`({${method}}).setCardCustomFieldCurrency`, {
    parseFieldValue: decimalModule.exports.parseFieldValue, check() {}, Match: { OneOf() {} }, Meteor: { Error },
    Cards: {
      findOneAsync: () => ({ boardId: 'board', customFields: [{ _id: 'price' }] }),
      updateAsync: (id, changes) => writes.push(changes.$set['customFields.0.value']),
    },
    Boards: { findOneAsync: () => ({}) }, CustomFields: { findOneAsync: () => ({}) },
    canEditCardOrLinkedCard: () => true,
  }).bind({ userId: 'editor' }, 'card', 'price');
  for (const value of [42, '3.75', precise, '1,25', 0, '']) await save(value);
  for (const value of ['2USD', '1e999999', Infinity]) await assert.rejects(save(value), /invalid-custom-field-value/);
  assert.deepEqual(writes, [42, 3.75, precise, 1.25, 0, '']);
});
