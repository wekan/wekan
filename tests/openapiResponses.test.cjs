'use strict';

// Non-200 REST responses belong in the route's JSDoc and are generated into
// public/api/wekan.yml. This pins both halves so a docs rebuild cannot erase
// DELETE /api/users/{user}'s response contract.
//
// Run: node tests/openapiResponses.test.cjs

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const repoRoot = path.resolve(__dirname, '..');
const read = relativePath => fs.readFileSync(
  path.join(repoRoot, relativePath),
  'utf8',
);

const generator = read('openapi/generate_openapi.py');
const users = read('server/models/users.js');
const openapi = read('public/api/wekan.yml');

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log('  ok -', name);
}

const routeAt = users.indexOf("WebApp.handlers.delete('/api/users/:userId'");
const routeDoc = users.slice(users.lastIndexOf('/**', routeAt), routeAt);
const pathAt = openapi.indexOf('  /api/users/{user}:');
const nextPathAt = openapi.indexOf('\n  /api/', pathAt + 1);
const deletePath = openapi.slice(pathAt, nextPathAt);

test('the generator accepts repeatable @response annotations', () => {
  assert.match(generator, /tag == 'response'/);
  assert.match(generator, /self\._doc\.setdefault\('responses', \{\}\)\[code\]/);
  assert.match(generator, /for code, response in self\.responses\.items\(\)/);
});

test('the user DELETE route owns its success and not-found contracts', () => {
  assert.ok(routeAt >= 0, 'the route exists');
  assert.match(routeDoc, /@return_type \{_id: string\}/);
  assert.match(routeDoc, /@response 404 \{error: string\} No user matched/);
});

test('the generated OpenAPI path documents the exact 200 response body', () => {
  assert.ok(pathAt >= 0 && nextPathAt > pathAt, 'the generated user path exists');
  assert.match(
    deletePath,
    /delete:[\s\S]*?'200':[\s\S]*?schema:[\s\S]*?properties:[\s\S]*?_id:[\s\S]*?type: string/,
  );
});

test('the generated OpenAPI path documents the exact 404 response body', () => {
  assert.match(
    deletePath,
    /'404':[\s\S]*?No user matched the requested id\.[\s\S]*?schema:[\s\S]*?properties:[\s\S]*?error:[\s\S]*?type: string/,
  );
});

test('token revocation documents the hash for one session and omission for all sessions', () => {
  const route = users.indexOf("WebApp.handlers.post('/api/deletetoken'");
  const doc = users.slice(users.lastIndexOf('/**', route), route);
  assert.match(doc, /@param \{string\} \[token\].*hashedToken/);

  const definition = openapi.split('  /api/deletetoken:\n')[1].split('\n  /api/')[0];
  const [userId, token] = definition.split('        - name: token\n');
  assert.match(userId, /- name: userId[\s\S]*required: true/);
  assert.match(token, /Base64-encoded SHA-256 digest[\s\S]*required: false/);
  assert.match(token, /Omit[\s\S]*empty string[\s\S]*all sessions/);
  assert.match(token, /'200':[\s\S]*no session matched/);
  assert.match(token, /'400':[\s\S]*non-empty userId[\s\S]*token must be a string/);
  for (const code of [401, 403, 404]) assert.ok(definition.includes("'" + code + "':"));
});

test('board member directory documents only its public fields and access failures', () => {
  const definition = openapi.split('  /api/boards/{board}/members:\n')[1].split('\n  /api/')[0];
  const properties = definition.split('              properties:\n')[1].split("        '401':")[0];
  const names = [...properties.matchAll(/^ {16}(\w+):$/gm)].map(match => match[1]);
  assert.deepEqual(names, ['userId', 'username', 'fullname', 'initials', 'isActive', 'role']);
  for (const code of [401, 403, 404]) assert.ok(definition.includes("'" + code + "':"));
});

test('array markers do not collapse distinct nested OpenAPI owners', () => {
  assert.match(generator, /for part in name\.split\('\.'\)\[:-1\] if part != '\$'/);
  assert.match(generator, /properties\.sort\(key=lambda f: tuple\(part for part in f\.name\.split\('\.'\)\[:-1\] if part != '\$'\)\)/);
  assert.doesNotMatch(generator, /name\.index\('\$'\)/);
});

console.log(`\n${passed} tests passed`);
