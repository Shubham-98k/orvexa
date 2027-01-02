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
    interests: ['React'],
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
  assert.equal(profile.interests, null);
  assert.equal(refreshError, 'Unable to refresh profile privacy details.');

  // Retry succeeds
  await refreshProfile(async () => ({
    id: 'u2',
    username: 'alice',
    headline: null,
    bio: null,
    interests: null,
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

test('in-flight follow on ProfileView is ignored after navigating to another profile', async () => {
  const followRunner = createLatestRequestRunner();
  let activeUsername = 'rahul';
  let currentProfile = { username: 'rahul', isFollowing: false };
  let refreshCount = 0;

  const targetUsername = activeUsername;
  const followSeq = followRunner.nextSeq();
  const isCurrentFollowOp = () =>
    activeUsername === targetUsername && followRunner.isLatest(followSeq);

  // User navigates to Jamie while Rahul's follow request is in-flight
  activeUsername = 'jamie';
  currentProfile = { username: 'jamie', isFollowing: false };

  // Rahul's follow API resolves
  const followRes = { isFollowing: true };
  if (isCurrentFollowOp()) {
    currentProfile = { ...currentProfile, isFollowing: followRes.isFollowing };
    refreshCount += 1;
  }

  assert.deepEqual(currentProfile, { username: 'jamie', isFollowing: false });
  assert.equal(refreshCount, 0);
});

test('in-flight follow on PeopleView is ignored after search query changes', async () => {
  const followRunner = createLatestRequestRunner();
  let activeSearch = 'rahul';
  let people = [{ id: 'u-jamie', username: 'jamie', isFollowing: false }];
  let refreshError = null;

  const capturedQuery = activeSearch;
  const followSeq = followRunner.nextSeq();
  const isCurrentFollowOp = () =>
    activeSearch === capturedQuery && followRunner.isLatest(followSeq);

  // User changes search query to Jamie before Rahul's follow finishes
  activeSearch = 'jamie';

  // Rahul's follow resolves (or fails)
  if (isCurrentFollowOp()) {
    people = [{ id: 'u-rahul', username: 'rahul', isFollowing: true }];
    refreshError = 'stale-error';
  }

  assert.deepEqual(people, [{ id: 'u-jamie', username: 'jamie', isFollowing: false }]);
  assert.equal(refreshError, null);
});

test('per-user follow runners on PeopleView let concurrent actions on different users resolve independently', async () => {
  const followRunners = new Map();
  let activeSearch = '';
  let people = [
    { id: 'u-rahul', username: 'rahul', isFollowing: true, headline: 'Rahul secret', bio: 'Rahul bio' },
    { id: 'u-jamie', username: 'jamie', isFollowing: false, headline: null, bio: null },
  ];

  const getRunner = (userId) => {
    let runner = followRunners.get(userId);
    if (!runner) {
      runner = createLatestRequestRunner();
      followRunners.set(userId, runner);
    }
    return runner;
  };

  // Start Unfollow on Rahul (slower)
  const rahulQuery = activeSearch;
  const rahulRunner = getRunner('u-rahul');
  const rahulSeq = rahulRunner.nextSeq();

  // Start Follow on Jamie (faster)
  const jamieQuery = activeSearch;
  const jamieRunner = getRunner('u-jamie');
  const jamieSeq = jamieRunner.nextSeq();

  // Jamie finishes first
  if (activeSearch === jamieQuery && jamieRunner.isLatest(jamieSeq)) {
    people = people.map((p) => (p.id === 'u-jamie' ? { ...p, isFollowing: true } : p));
  }

  // Rahul finishes second — must NOT be invalidated by Jamie's request
  if (activeSearch === rahulQuery && rahulRunner.isLatest(rahulSeq)) {
    people = people.map((p) =>
      p.id === 'u-rahul' ? { ...redactProfileOnUnfollow(p), isFollowing: false } : p
    );
  }

  assert.equal(people[0].isFollowing, false);
  assert.equal(people[0].headline, null);
  assert.equal(people[0].bio, null);
  assert.equal(people[1].isFollowing, true);
});
