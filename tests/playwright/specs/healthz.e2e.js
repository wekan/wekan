'use strict';

const { test, expect } = require('@playwright/test');

test('a running WeKan with a reachable database answers an anonymous health probe (#6956)', async ({ request }) => {
  const response = await request.get('healthz', { maxRedirects: 0 });
  expect(response.status()).toBe(200);
  expect(response.headers()['cache-control']).toBe('no-store');
  expect(await response.text()).toBe('');
});
