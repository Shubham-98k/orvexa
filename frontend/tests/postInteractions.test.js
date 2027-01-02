import test from 'node:test';
import assert from 'node:assert/strict';
import { createPostActionRunner, mergePostResponse } from '../src/services/postInteractions.js';

function setup() {
  const run = createPostActionRunner();
  const state = { like: false, save: false, pending: {}, errors: {}, tracked: [] };
  const act = (action, request) => run(action, {
    confirmed: state[action], request,
    onPending: (value) => { state.pending[action] = value; },
    onError: (error) => { state.errors[action] = error; },
    onSuccess: (_result, value, added) => {
      state[action] = value;
      if (added) state.tracked.push(action);
    },
  });
  return { state, act };
}

test('actions run independently and duplicate pending clicks are ignored', async () => {
  const { state, act } = setup();
  let resolveLike;
  let requests = 0;
  const like = act('like', () => {
    requests++;
    return new Promise((resolve) => { resolveLike = resolve; });
  });
  await act('like', () => { requests++; });
  await act('save', async () => ({ saved: true }));
  assert.equal(requests, 1);
  assert.equal(state.pending.like, true);
  assert.equal(state.save, true);
  resolveLike({ hasLiked: true, likeCount: 2 });
  await like;
  assert.equal(state.like, true);
  assert.equal(state.save, true);
  assert.deepEqual(state.tracked, ['save', 'like']);
});

test('save failure preserves confirmed state and permits retry', async () => {
  const { state, act } = setup();
  state.like = true;
  await act('save', async () => { throw new Error('offline'); });
  assert.equal(state.save, false);
  assert.equal(state.like, true);
  assert.match(state.errors.save, /save.*try again/i);
  assert.deepEqual(state.tracked, []);
  await act('save', async () => ({ saved: true }));
  assert.equal(state.save, true);
  assert.equal(state.errors.save, null);
});

test('unlike and unsave failures keep confirmed state and report specific errors', async () => {
  const { state, act } = setup();
  state.like = true;
  state.save = true;
  const fail = async () => { throw new Error('offline'); };
  await act('like', fail);
  await act('save', fail);
  assert.equal(state.like, true);
  assert.equal(state.save, true);
  assert.match(state.errors.like, /unlike.*try again/i);
  assert.match(state.errors.save, /unsave.*try again/i);
  assert.deepEqual(state.tracked, []);
});

test('removal and unconfirmed responses never track successful additions', async () => {
  const { state, act } = setup();
  state.like = true;
  state.save = true;
  await act('like', async () => ({ hasLiked: false }));
  await act('save', async () => ({ saved: false }));
  await act('save', async () => ({}));
  assert.equal(state.like, false);
  assert.equal(state.save, false);
  assert.match(state.errors.save, /save.*try again/i);
  assert.deepEqual(state.tracked, []);
});

test('partial responses retain photos and captions', () => {
  const post = { id: 'p', imageUrl: '/photo.jpg', photos: ['a'], caption: 'Caption', body: 'Old' };
  assert.deepEqual(mergePostResponse(post, { body: 'New', imageUrl: null, caption: undefined }), {
    ...post, body: 'New',
  });
  assert.equal(post.body, 'Old');
});

test('interaction failures display login and server messages', async () => {
  const { state, act } = setup();
  await act('like', async () => { throw Object.assign(new Error('Expired'), { status: 401 }); });
  assert.equal(state.errors.like, 'Please log in to continue.');
  await act('save', async () => { throw Object.assign(new Error('Service unavailable'), { status: 503 }); });
  assert.equal(state.errors.save, 'Service unavailable');
  assert.equal(state.like, false);
  assert.equal(state.save, false);
});
