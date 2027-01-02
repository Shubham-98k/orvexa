import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { query, closePool } from '../src/db/client.js';
import { billingPeriod, inventory, reserve, usage } from '../src/services/mediaQuota.js';

test('UTC billing boundaries handle short months and year rollover', () => {
  assert.deepEqual(billingPeriod(new Date('2026-02-27T23:59:59Z'), 31), ['2026-01-31','2026-02-28']);
  assert.deepEqual(billingPeriod(new Date('2026-02-28T00:00:00Z'), 31), ['2026-02-28','2026-03-31']);
  assert.deepEqual(billingPeriod(new Date('2026-12-29T00:00:00Z'), 29), ['2026-12-29','2027-01-29']);
});

test('concurrent reservations, incomplete scans and uncertain writes', async () => {
  const db = new URL(process.env.DATABASE_URL);
  assert.ok(['localhost','127.0.0.1'].includes(db.hostname) && db.pathname === '/orvexa_dev');
  const bucket = 'test-' + randomUUID();
  const previous = process.env;
  process.env = { ...previous, MEDIA_MAX_BYTES: '100', MEDIA_MAX_CLASS_A: '10', MEDIA_MAX_CLASS_B: '3' };
  try {
    await query('INSERT INTO media_usage(bucket) VALUES ($1)', [bucket]);
    const put = () => reserve(bucket, 'put', {key:randomUUID(), bytes:50});
    await assert.rejects(put(), { status:503 });
    assert.ok(await inventory(bucket, async () => ({Contents:[]})));
    const results = await Promise.allSettled(Array.from({length:10}, put));
    assert.equal(results.filter(r => r.status === 'fulfilled').length, 2);
    assert.equal(results.filter(r => r.reason?.status === 507).length, 8);
    assert.deepEqual((await usage(bucket)).used, { storage:100, writes:3, reads:0 });
    assert.deepEqual((await usage(bucket)).warnings, ['storage']);
    const reads = await Promise.allSettled(Array.from({length:10}, () => reserve(bucket, 'get')));
    assert.equal(reads.filter(r => r.reason?.status === 429).length, 7);
    // In-flight reservations survive even a forced scan.
    assert.equal(await inventory(bucket, assert.fail, true), false);
    await query("UPDATE media_objects SET created_at=now()-interval '1 hour' WHERE bucket=$1", [bucket]);
    const first = { Contents:[{Key:'one',Size:7}], IsTruncated:true, NextContinuationToken:'page2' };
    await assert.rejects(inventory(bucket, async token => {
      if (!token) return first;
      throw new Error('Interrupted listing');
    }, true), /Interrupted/);
    assert.equal((await usage(bucket)).used.storage, 100);
    assert.ok(await inventory(bucket, async token => {
      await assert.rejects(put(), { status:503 });
      return token ? {Contents:[{Key:'two',Size:13}]} : first;
    }, true));
    assert.deepEqual((await usage(bucket)).used, { storage:20, writes:7, reads:3 });
    assert.equal(await inventory(bucket, assert.fail), false);
  } finally {
    process.env = previous;
    await query('DELETE FROM media_objects WHERE bucket=$1', [bucket]);
    await query('DELETE FROM media_usage WHERE bucket=$1', [bucket]);
    await closePool();
  }
});
