import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildFollowingMap,
  createLatestRequestRunner,
  redactProfileOnUnfollow,
} from '../src/utils/privacyRefresh.js';

test('buildFollowingMap initializes follow state from API isFollowing', () => {
  const map = buildFollowingMap([
    { id: 'u1', isFollowing: true },
    { id: 'u2', isFollowing: false },
    { id: 'u3' },
  ]);
  assert.deepEqual(map, { u1: true, u2: false, u3: false });
});

test('simulated failed refresh after unfollow keeps headline/bio hidden until retry succeeds', async () => {
  let profile = {
    id: 'u2',
    username: 'alice',
    headline: 'Followers-only headline',
    bio: 'Followers-only bio',
    isFollowing: true,
  };
  let refreshError = null;
  const runner = createLatestRequestRunner();

  // Simulate unfollow API succeeding, followed by failing refresh GET
  const unfollowRes = { isFollowing: false, followersCount: 0 };
  if (!unfollowRes.isFollowing) {
    profile = redactProfileOnUnfollow({ ...profile, isFollowing: false });
  }

  const refreshProfile = async (apiGetImpl) => {
    const seq = runner.nextSeq();
    const res = await apiGetImpl();
    if (!runner.isLatest(seq)) return false;
    profile = res;
    refreshError = null;
    return true;
  };

  try {
    await refreshProfile(async () => {
      throw new Error('Network error');
    });
  } catch {
    refreshError = 'Unable to refresh profile privacy details.';
  }

  assert.equal(profile.headline, null);
  assert.equal(profile.bio, null);
  assert.equal(refreshError, 'Unable to refresh profile privacy details.');

  // Retry succeeds
  await refreshProfile(async () => ({
    id: 'u2',
    username: 'alice',
    headline: null,
    bio: null,
    isFollowing: false,
  }));
  assert.equal(refreshError, null);
  assert.equal(profile.headline, null);
});

test('stale earlier response cannot overwrite a newer profile/search response', async () => {
  const runner = createLatestRequestRunner();
  let state = null;

  const slowSeq = runner.nextSeq();
  const slowPromise = new Promise((resolve) =>
    setTimeout(() => resolve({ label: 'stale-old-result' }), 30)
  );

  const fastSeq = runner.nextSeq();
  const fastResult = { label: 'fresh-new-result' };
  if (runner.isLatest(fastSeq)) {
    state = fastResult;
  }

  const slowResult = await slowPromise;
  if (runner.isLatest(slowSeq)) {
    state = slowResult;
  }

  assert.deepEqual(state, { label: 'fresh-new-result' });
});
