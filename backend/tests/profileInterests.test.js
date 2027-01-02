import assert from 'node:assert/strict';
import test, { mock } from 'node:test';

const userRepoUrl = new URL('../src/repositories/userRepo.js', import.meta.url).href;

let lastUpdateCall = null;
let updateProfileError = null;

mock.module(userRepoUrl, {
  namedExports: {
    findUserById: async () => null,
    getPublicProfileByUsername: async () => null,
    searchUsers: async () => [],
    toggleUserFollow: async () => null,
    toggleUserFollowWithNotifications: async () => null,
    updateUserPrivacy: async () => null,
    setProfilePin: async () => false,
    updateUserProfile: async (userId, updates) => {
      if (updateProfileError) {
        throw updateProfileError;
      }
      lastUpdateCall = { userId, updates };
      return { id: userId, ...updates };
    },
  },
});

const { updateProfile } = await import('../src/controllers/userController.js');

const createRes = () => ({
  statusCode: 200,
  body: null,
  status(code) {
    this.statusCode = code;
    return this;
  },
  json(payload) {
    this.body = payload;
    return this;
  },
});

test('updateProfile rejects non-array interests with 400', async () => {
  lastUpdateCall = null;
  const res = createRes();
  await updateProfile({ user: { id: 'user-1' }, body: { interests: 'React' } }, res);
  assert.equal(res.statusCode, 400);
  assert.equal(lastUpdateCall, null);
});

test('updateProfile rejects non-string items inside interests with 400', async () => {
  lastUpdateCall = null;
  const res = createRes();
  await updateProfile({ user: { id: 'user-1' }, body: { interests: ['React', 42] } }, res);
  assert.equal(res.statusCode, 400);
  assert.equal(lastUpdateCall, null);
});

test('updateProfile trims spaces and ignores empty strings', async () => {
  lastUpdateCall = null;
  const res = createRes();
  await updateProfile(
    { user: { id: 'user-1' }, body: { interests: ['  React  ', '', '   ', 'Design '] } },
    res
  );
  assert.equal(res.statusCode, 200);
  assert.deepEqual(lastUpdateCall.updates.interests, ['React', 'Design']);
});

test('updateProfile removes case-insensitive duplicates', async () => {
  lastUpdateCall = null;
  const res = createRes();
  await updateProfile(
    { user: { id: 'user-1' }, body: { interests: ['React', 'react', 'REACT', 'Design'] } },
    res
  );
  assert.equal(res.statusCode, 200);
  assert.deepEqual(lastUpdateCall.updates.interests, ['React', 'Design']);
});

test('updateProfile rejects more than 20 items with 400', async () => {
  lastUpdateCall = null;
  const tooMany = Array.from({ length: 21 }, (_, i) => `Topic ${i + 1}`);
  const res = createRes();
  await updateProfile({ user: { id: 'user-1' }, body: { interests: tooMany } }, res);
  assert.equal(res.statusCode, 400);
  assert.equal(lastUpdateCall, null);
});

test('updateProfile rejects an item longer than 50 chars after trim with 400', async () => {
  lastUpdateCall = null;
  const tooLong = 'a'.repeat(51);
  const res = createRes();
  await updateProfile({ user: { id: 'user-1' }, body: { interests: [tooLong] } }, res);
  assert.equal(res.statusCode, 400);
  assert.equal(lastUpdateCall, null);
});

test('updateProfile accepts missing req.body and omits interests when not provided', async () => {
  lastUpdateCall = null;
  const res = createRes();
  await updateProfile({ user: { id: 'user-1' } }, res);
  assert.equal(res.statusCode, 200);
  assert.equal('interests' in lastUpdateCall.updates, false);
});

test('updateProfile rejects numbers, symbol-only, and digit-heavy interests with 400', async () => {
  for (const invalidInterest of ['489389383', 'fwf5555', '!!!', 'a', '12345']) {
    lastUpdateCall = null;
    const res = createRes();
    await updateProfile({ user: { id: 'user-1' }, body: { interests: [invalidInterest] } }, res);
    assert.equal(res.statusCode, 400, `Expected 400 for "${invalidInterest}"`);
    assert.equal(lastUpdateCall, null);
  }
});

test('updateProfile rejects oversized raw arrays before validating items', async () => {
  lastUpdateCall = null;
  const hugeList = Array.from({ length: 41 }, () => 123);
  const res = createRes();
  await updateProfile({ user: { id: 'user-1' }, body: { interests: hugeList } }, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.error, /Too many interests/i);
  assert.equal(lastUpdateCall, null);
});

test('updateProfile logs unexpected errors and returns generic 500 without err.message', async () => {
  const originalError = console.error;
  const logged = [];
  console.error = (...args) => logged.push(args);
  updateProfileError = new Error('sensitive internal db error');

  try {
    const res = createRes();
    await updateProfile({ user: { id: 'user-1' }, body: { interests: ['React'] } }, res);
    assert.equal(res.statusCode, 500);
    assert.deepEqual(res.body, { error: 'Update failed. Please try again later.' });
    assert.equal('details' in res.body, false);
    assert.equal(logged.length, 1);
  } finally {
    updateProfileError = null;
    console.error = originalError;
  }
});

test('updateProfile allows valid tech and design topic names', async () => {
  const validInterests = [
    'React',
    'Node.js',
    'C++',
    'C#',
    'C',
    'R',
    '3D',
    '2D',
    'F1',
    'ES2025',
    'ES2024',
    'Café',
    'UI/UX',
    'Web3',
    'HTML5',
    'React 19',
    'AI & ML',
  ];
  lastUpdateCall = null;
  const res = createRes();
  await updateProfile({ user: { id: 'user-1' }, body: { interests: validInterests } }, res);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(lastUpdateCall.updates.interests, validInterests);
});
