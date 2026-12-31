import test from 'node:test';
import assert from 'node:assert/strict';
import { loopbackOnly } from '../src/controllers/localAccounts.js';

test('local picker requires a local browser, host, socket and development database', () => {
  const original = process.env;
  const url = 'postgres://dev:dev@localhost:5432/orvexa_dev?sslmode=disable';
  const req = { socket: { remoteAddress: '::1' }, hostname: 'localhost', get: () => 'http://localhost:5173' };
  const check = (request, env = {}) => {
    process.env = { NODE_ENV: 'development', APP_ENV: 'development', DATABASE_URL: url, DIRECT_URL: url, ...env };
    return loopbackOnly(request, { sendStatus: code => code, set() {} }, () => 200);
  };
  try {
    assert.equal(check(req), 200);
    assert.equal(check({ ...req, get: () => 'https://example.org' }), 404);
    assert.equal(check({ ...req, hostname: 'example.org' }), 404);
    assert.equal(check({ ...req, socket: { remoteAddress: '192.168.1.5' } }), 404);
    for (const env of [{ APP_ENV: 'staging' }, { NODE_ENV: 'production' }, { RENDER: 'true' }, { DATABASE_URL: 'postgres://example.org' }]) {
      assert.equal(check(req, env), 404);
    }
  } finally {
    process.env = original;
  }
});
