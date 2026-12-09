const test = require('node:test');
const assert = require('node:assert/strict');
const { clientIp, createRateLimiter } = require('./rate-limit.cjs');

test('blocks burst traffic over threshold and resets after window', () => {
  const hit = createRateLimiter({ maxRequests: 3, windowMs: 10_000 });
  assert.equal(hit('198.51.100.1', 1000), false);
  assert.equal(hit('198.51.100.1', 2000), false);
  assert.equal(hit('198.51.100.1', 3000), false);
  assert.equal(hit('198.51.100.1', 4000), true);
  assert.equal(hit('198.51.100.2', 4000), false);
  assert.equal(hit('198.51.100.1', 11_001), false);
});

test('extracts first forwarded IP cleanly', () => {
  assert.equal(clientIp({ headers: { 'x-forwarded-for': '203.0.113.5, 10.0.0.1' }, socket: { remoteAddress: '127.0.0.1' } }), '203.0.113.5');
  assert.equal(clientIp({ headers: {}, socket: { remoteAddress: '127.0.0.1' } }), '127.0.0.1');
});
