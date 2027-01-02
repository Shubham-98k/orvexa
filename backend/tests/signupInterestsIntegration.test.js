import 'dotenv/config';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { query, closePool } from '../src/db/client.js';
import { googleAccount } from '../src/controllers/google.js';
import { getMe, updateProfile } from '../src/controllers/userController.js';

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

const run = async () => {
  const suffix = crypto.randomBytes(4).toString('hex');
  const sub = `google_sub_${suffix}`;
  const email = `google_${suffix}@example.com`;
  let createdUserId = null;

  try {
    // 1. First-time Google signup returns isNewUser: true
    const firstSignup = await googleAccount(
      { sub, email, email_verified: true, name: 'Google Test User' },
      null
    );
    assert.ok(firstSignup?.id, 'Google signup should create a user');
    assert.equal(firstSignup.isNewUser, true, 'First-time Google signup must set isNewUser: true');
    createdUserId = firstSignup.id;

    // 2. Routine Google sign-in for existing user does NOT set isNewUser
    const repeatLogin = await googleAccount(
      { sub, email, email_verified: true, name: 'Google Test User' },
      null
    );
    assert.equal(repeatLogin.id, createdUserId);
    assert.notEqual(repeatLogin.isNewUser, true, 'Existing Google login must not trigger onboarding');

    // 3. PATCH /users/me saves interests to PostgreSQL and returns confirmed list
    const patchRes = createRes();
    await updateProfile(
      { user: { id: createdUserId }, body: { interests: ['React', 'Design'] } },
      patchRes
    );
    assert.equal(patchRes.statusCode, 200);
    assert.deepEqual(patchRes.body.interests, ['React', 'Design']);

    // 4. GET /users/me confirms interests persisted in PostgreSQL
    const meRes = createRes();
    await getMe({ user: { id: createdUserId } }, meRes);
    assert.equal(meRes.statusCode, 200);
    assert.deepEqual(meRes.body.interests, ['React', 'Design']);

    console.log('Google signup isNewUser + PATCH /users/me interests DB persistence checks passed.');
  } finally {
    if (createdUserId) {
      await query('DELETE FROM users WHERE id = $1', [createdUserId]);
    }
    await closePool();
  }
};

run().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
