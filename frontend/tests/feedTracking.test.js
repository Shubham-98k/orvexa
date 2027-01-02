import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveFeedTrackingEnabled, sendFeedInteraction, watchFeedImpression } from '../src/services/feedTrackingCore.js';
import { createPostActionRunner } from '../src/services/postInteractions.js';

function harness() {
  let now = 0;
  let sequence = 0;
  let intersection;
  let visibility;
  let hidden = false;
  let observers = 0;
  const timers = new Map();
  const events = [];
  const session = { feedSessionId: 'visit', sent: new Set() };
  const send = (eventType, enabled = true, request = (body) => events.push(body.eventType)) =>
    sendFeedInteraction(session, 'post', 'post', eventType, { enabled, request });
  const mount = () => watchFeedImpression({}, {
    observe: (_card, callback) => {
      observers++;
      intersection = (ratio) => callback([{ isIntersecting: ratio > 0, intersectionRatio: ratio }]);
      return () => { observers--; };
    },
    schedule: (callback, delay) => {
      const id = ++sequence;
      timers.set(id, { at: now + delay, callback });
      return id;
    },
    cancel: (id) => timers.delete(id),
    isHidden: () => hidden,
    onVisibilityChange: (callback) => { visibility = callback; return () => { visibility = null; }; },
    isRecorded: () => session.sent.has('visit:post:post:impression'),
    record: () => send('impression'),
  });
  const advance = (ms) => {
    const end = now + ms;
    while (true) {
      const next = [...timers.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) break;
      now = next[1].at;
      timers.delete(next[0]);
      next[1].callback();
    }
    now = end;
  };
  return { mount, advance, send, events, ratio: (r) => intersection(r),
    hide: (value) => { hidden = value; visibility?.(); }, observers: () => observers, timers };
}

test('quick scrolls do not count and dropping below threshold resets the timer', () => {
  const h = harness();
  const stop = h.mount();
  h.ratio(0.8);
  h.advance(400);
  h.ratio(0.1);
  h.advance(2000);
  assert.deepEqual(h.events, []);
  h.ratio(0.5);
  h.advance(800);
  h.ratio(0.49);
  h.ratio(0.5);
  h.advance(999);
  assert.deepEqual(h.events, []);
  h.advance(1);
  assert.deepEqual(h.events, ['impression']);
  stop();
});

test('remount and reconnect do not duplicate impressions or opens', () => {
  const h = harness();
  let stop = h.mount();
  h.ratio(0.5);
  h.advance(1000);
  stop();
  assert.equal(h.observers(), 0);
  assert.equal(h.timers.size, 0);
  stop = h.mount();
  h.ratio(1);
  h.advance(2000);
  h.send('open');
  h.send('open');
  assert.deepEqual(h.events, ['impression', 'open']);
  stop();
});

test('hidden tabs reset the timer and unmount cancels it', () => {
  const h = harness();
  const stop = h.mount();
  h.ratio(1);
  h.advance(700);
  h.hide(true);
  h.advance(2000);
  h.hide(false);
  h.advance(900);
  stop();
  h.advance(1000);
  assert.deepEqual(h.events, []);
});

test('failed save can retry and records one successful save', async () => {
  const h = harness();
  const run = createPostActionRunner();
  let error;
  let saved = false;
  const save = (request) => run('save', {
    confirmed: saved, request, onPending: () => {}, onError: (e) => { error = e; },
    onSuccess: (_res, value, added) => { saved = value; if (added) h.send('save'); },
  });
  await save(async () => { throw new Error('offline'); });
  assert.match(error, /save.*try again/i);
  assert.equal(saved, false);
  assert.deepEqual(h.events, []);
  await save(async () => ({ saved: true }));
  assert.equal(saved, true);
  assert.equal(error, null);
  assert.deepEqual(h.events, ['save']);
});

test('disabled tracking is skipped and failed tracking can retry', async () => {
  const h = harness();
  let calls = 0;
  h.send('open', false, () => { calls++; });
  assert.equal(calls, 0);
  h.send('open', true, () => { calls++; return Promise.reject(new Error('offline')); });
  await Promise.resolve();
  h.send('open', true, () => { calls++; h.events.push('open'); });
  assert.equal(calls, 2);
  assert.deepEqual(h.events, ['open']);
});

test('staging cards have tracking disabled by default and can explicitly disable it', () => {
  assert.equal(resolveFeedTrackingEnabled({ mode: 'staging', dev: false, hostname: 'staging.example' }), false);
  assert.equal(resolveFeedTrackingEnabled({ mode: 'staging', setting: 'false', hostname: 'staging.example' }), false);
  assert.equal(resolveFeedTrackingEnabled({ mode: 'development', dev: true, setting: 'true' }), true);
});

test('changing the tracking control changes whether events are sent', () => {
  const h = harness();
  let setting = 'false';
  const enabled = () => resolveFeedTrackingEnabled({ mode: 'staging', setting });
  assert.equal(enabled(), false);
  h.send('open', enabled());
  assert.deepEqual(h.events, []);
  setting = 'true';
  assert.equal(enabled(), true);
  h.send('open', enabled());
  assert.deepEqual(h.events, ['open']);
});
