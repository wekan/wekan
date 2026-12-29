'use strict';

function fail(message) { throw new Error(message); }

function plainObject(value, keys) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('Expected an object');
  for (const key of Object.keys(value)) if (!keys.includes(key)) fail(`Unsupported field: ${key}`);
  return value;
}

function requiredText(value, max, message) {
  if (typeof value !== 'string' || value.length > max || value.includes('\0')) fail(message);
  return value.trim();
}

function optionalText(value, max, message) {
  return value === undefined || value === null ? '' : requiredText(value, max, message);
}

module.exports = { plainObject, requiredText, optionalText };
