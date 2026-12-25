'use strict';

const { BigNumber } = require('bignumber.js');

// Also used as the HTML pattern so invalid edits stay open for correction.
const decimalPattern = /(?:[+]|-)?(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:[eE]((?:[+]|-)?\d+))?/.source;
const decimalToken = new RegExp(`^${decimalPattern}$`);

// Parse the decimal spelling directly, including legacy numeric values. Reject
// partial matches, non-decimal bases and exponents that could expand a tiny
// untrusted input into millions of digits. Plain fractions have no scale cap.
function fieldDecimal(value) {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  const text = String(value).trim();
  const match = decimalToken.exec(text);
  if (!match || Math.abs(Number(match[1] || 0)) > 10000) return null;
  const decimal = new BigNumber(text.replace(',', '.'));
  if (!decimal.isFinite()) return null;
  return decimal;
}

// Keep existing numeric APIs working when the shortest decimal representation
// survives a round trip. Otherwise store plain decimal text in the same field.
function decimalValue(decimal) {
  if (decimal.isZero()) return 0;
  const number = decimal.toNumber();
  return Number.isFinite(number) && decimal.eq(String(number)) ? number : decimal.toFixed();
}

function parseFieldValue(value) {
  const decimal = fieldDecimal(value);
  return decimal ? decimalValue(decimal) : null;
}

module.exports = { decimalPattern, fieldDecimal, decimalValue, parseFieldValue };
