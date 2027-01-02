import test from 'node:test';
import assert from 'node:assert/strict';
import { validateFeedInteraction } from '../src/services/feedInteractionService.js';
import { makeRecordFeedInteraction } from '../src/controllers/feedInteractionController.js';

const body = {
  itemType: 'post',
  itemId: '11111111-1111-4111-8111-111111111111',
  eventType: 'impression',
  feedSessionId: '22222222-2222-4222-8222-222222222222',
  dedupeKey: 'post-impression-1',
};
const response = () => ({
  statusCode: null,
  body: null,
  status(code) { this.statusCode = code; return this; },
  json(value) { this.body = value; return this; },
});
const next = (error) => { throw error || new Error('Unexpected next'); };

test('validates supported types and events and strips extra fields', () => {
  for (const itemType of ['post', 'discussion', 'knowledge']) {
    for (const eventType of ['impression', 'open', 'like', 'save']) {
      const input = { ...body, itemType, eventType };
      assert.deepEqual(validateFeedInteraction({ ...input, text: 'ignored' }), input);
    }
  }
  for (const invalid of [
    null, [], {}, { ...body, itemType: 'unknown' }, { ...body, eventType: 'click' },
    { ...body, itemId: 'bad' }, { ...body, feedSessionId: null },
    { ...body, dedupeKey: '' }, { ...body, dedupeKey: 'x'.repeat(129) },
  ]) assert.equal(validateFeedInteraction(invalid), null);
});

test('uses the authenticated viewer and reports new and duplicate events', async () => {
  const calls = [];
  let inserted = true;
  const handler = makeRecordFeedInteraction(async (viewer, interaction) => {
    calls.push({ viewer, interaction });
    return { available: true, inserted };
  });
  const req = { user: { id: 'server-viewer' }, body: { ...body, viewerId: 'spoofed', createdAt: 'ignored' } };
  const first = response();
  await handler(req, first, next);
  assert.equal(first.statusCode, 201);
  assert.deepEqual(calls[0], { viewer: 'server-viewer', interaction: body });
  inserted = false;
  const duplicate = response();
  await handler(req, duplicate, next);
  assert.equal(duplicate.statusCode, 200);
  assert.deepEqual(duplicate.body, { recorded: false });
});

test('rejects missing viewers, invalid input and unavailable items', async () => {
  let calls = 0;
  const handler = makeRecordFeedInteraction(async () => {
    calls += 1;
    return { available: false, inserted: false };
  });
  for (const [req, status] of [
    [{ body }, 401],
    [{ user: { id: 'viewer' }, body: {} }, 400],
    [{ user: { id: 'viewer' }, body }, 404],
  ]) {
    const res = response();
    await handler(req, res, next);
    assert.equal(res.statusCode, status);
  }
  assert.equal(calls, 1);
});

test('passes persistence failures to error middleware', async () => {
  const failure = new Error('database unavailable');
  const handler = makeRecordFeedInteraction(async () => { throw failure; });
  let received;
  await handler({ user: { id: 'viewer' }, body }, response(), (error) => { received = error; });
  assert.equal(received, failure);
});
