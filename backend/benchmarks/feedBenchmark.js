import express from 'express';
import { performance } from 'node:perf_hooks';
import { randomUUID } from 'node:crypto';
import { createUnifiedFeedController } from '../src/controllers/feedController.js';
import { makeRecordFeedInteraction } from '../src/controllers/feedInteractionController.js';

const args = process.argv.slice(2);
const option = (name) => args[args.indexOf(name) + 1];
const real = args.includes('--base');
const target = args.includes('--target');
if (target && !real) throw new Error('The 15-minute target run requires a confirmed local API and database.');
if (real && (!args.includes('--confirm-local-db') || !option('--base'))) {
  throw new Error('Real mode requires --base http://127.0.0.1:PORT/api --confirm-local-db');
}

let server;
let base;
const fixtureViewer = '00000000-0000-4000-8000-000000000001';
const id = (type, index) => `${type}0000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`;
const data = Object.fromEntries(['discussion', 'post', 'knowledge'].map((type, group) => [
  type, Array.from({ length: 300 }, (_, i) => ({
    id: id(String(group + 1), i), authorId: fixtureViewer, authorName: 'Local fixture',
    title: `Fixture ${i}`, body: 'Local benchmark content', createdAt: new Date(1700000000000 - i * 60000).toISOString(),
    likeCount: i % 17, commentsCount: i % 9, votes: i % 11, helpfulCount: i % 7,
  })),
]));

if (real) {
  const url = new URL(option('--base'));
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || !url.port ||
      url.username || url.password || url.search || url.hash || url.pathname !== '/api') {
    throw new Error('Only http://127.0.0.1:PORT/api is accepted.');
  }
  if (!process.env.BENCHMARK_BEARER_TOKEN) throw new Error('Set BENCHMARK_BEARER_TOKEN for a local test user.');
  base = url.origin + '/api';
} else {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { req.user = { id: fixtureViewer }; next(); });
  app.get('/api/feed', createUnifiedFeedController({
    getFeedContent: async (type, _viewer, { limit }) => data[type].slice(0, limit),
    getFeedItemExtras: async (items) => items,
    getFollowedUserIds: async () => [],
  }));
  const recorded = new Set();
  app.post('/api/feed/interactions', makeRecordFeedInteraction(async (viewer, event) => {
    const key = [viewer, event.feedSessionId, event.itemType, event.itemId, event.eventType].join(':');
    const inserted = !recorded.has(key);
    recorded.add(key);
    return { available: true, inserted };
  }));
  app.use((error, _req, res, _next) => res.status(500).json({ error: error.message }));
  server = await new Promise((resolve, reject) => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
    listener.on('error', reject);
  });
  base = `http://127.0.0.1:${server.address().port}/api`;
}

const headers = real ? { Authorization: `Bearer ${process.env.BENCHMARK_BEARER_TOKEN}` } : {};
const buckets = [100, 250, 500, 1000, 2000, Infinity];
function summarize(samples, trackingErrors) {
  const times = samples.map((s) => s.ms).sort((a, b) => a - b);
  const percentile = (p) => times.length ? +times[Math.ceil(p * times.length) - 1].toFixed(2) : null;
  const successes = samples.filter((s) => s.ok).length;
  return {
    attempts: samples.length,
    successes,
    averageMs: times.length ? +(times.reduce((a, b) => a + b, 0) / times.length).toFixed(2) : null,
    distributionMs: { p50: percentile(0.5), p90: percentile(0.9), p95: percentile(0.95), p99: percentile(0.99), max: percentile(1) },
    buckets: Object.fromEntries(buckets.map((upper, i) => [
      upper === Infinity ? '>2000' : `${i ? buckets[i - 1] : 0}–${upper}`,
      times.filter((t) => t <= upper && (i === 0 || t > buckets[i - 1])).length,
    ])),
    errors: samples.filter((s) => !s.ok).reduce((acc, s) => {
      acc[s.error] = (acc[s.error] || 0) + 1; return acc;
    }, {}),
    successfulWithin1000msPercent: samples.length ? +(100 * samples.filter((s) => s.ok && s.ms <= 1000).length / samples.length).toFixed(2) : 0,
    trackingErrors,
  };
}

async function attempt(tracking, samples, counters) {
  const start = performance.now();
  let items;
  try {
    const res = await fetch(`${base}/feed?filter=for-you&page=1&limit=20`, {
      headers, redirect: 'error', signal: AbortSignal.timeout(10000),
    });
    const body = await res.json();
    if (!res.ok || !Array.isArray(body.items)) throw new Error(res.ok ? 'invalid response' : `HTTP ${res.status}`);
    items = body.items;
    samples.push({ ok: true, ms: performance.now() - start });
  } catch (error) {
    samples.push({ ok: false, ms: performance.now() - start, error: error.message });
    return;
  }
  // Model one visible post per successful page. POST time is reported separately from GET.
  const post = items.find((item) => item.type === 'post');
  if (!tracking || !post) return;
  const feedSessionId = randomUUID();
  const dedupeKey = `${feedSessionId}:post:${post.id}:impression`;
  const trackingStart = performance.now();
  counters.trackingAttempts++;
  try {
    const res = await fetch(`${base}/feed/interactions`, {
      method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, redirect: 'error',
      body: JSON.stringify({ itemType: 'post', itemId: post.id, eventType: 'impression', feedSessionId, dedupeKey }),
      signal: AbortSignal.timeout(10000),
    });
    await res.arrayBuffer();
    if (!res.ok) throw new Error('Tracking failed');
  } catch { counters.trackingErrors++; }
  finally { counters.trackingMs += performance.now() - trackingStart; }
}

try {
  console.log(JSON.stringify({ environment: real ? 'confirmed local API' : 'in-process local fixture', base,
    note: 'GET timings include response body; tracking POSTs are separate.' }));
  for (const tracking of target ? [true] : [false, true]) {
    const samples = [];
    const counters = { trackingErrors: 0, trackingAttempts: 0, trackingMs: 0 };
    if (target) {
      const deadline = performance.now() + 900000;
      await Promise.all(Array.from({ length: 50 }, async () => {
        while (performance.now() < deadline) await attempt(tracking, samples, counters);
      }));
    } else {
      for (let i = 0; i < 20; i++) await attempt(tracking, samples, counters);
    }
    console.log(JSON.stringify({ tracking: tracking ? 'on' : 'off', readers: target ? 50 : 1,
      durationTargetSeconds: target ? 900 : null, ...summarize(samples, counters.trackingErrors),
      ...(target && { targetMet: samples.filter((s) => s.ok && s.ms <= 1000).length / samples.length >= 0.95 }),
      trackingAttempts: counters.trackingAttempts,
      trackingAverageMs: counters.trackingAttempts ? +(counters.trackingMs / counters.trackingAttempts).toFixed(2) : null }));
  }
} finally {
  if (server) await new Promise((resolve) => server.close(resolve));
}
