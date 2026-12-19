import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import dotenv from 'dotenv';
import { query, closePool } from '../src/db/client.js';
import { getUserByUsername, searchUsers } from '../src/controllers/userController.js';
import { getPublicUserByUsername } from '../src/controllers/publicController.js';
import { forgotPassword } from '../src/controllers/authController.js';
import { getPosts, getPostDetail } from '../src/repositories/postRepo.js';

dotenv.config();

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
  const ownerUsername = `privowner_${suffix}`;
  const followerUsername = `privfollower_${suffix}`;
  const nonFollowerUsername = `privother_${suffix}`;
  const secretHeadline = `SecretHeadline_${suffix}`;
  const secretBio = `SecretBio_${suffix}`;
  const ownerEmail = `${ownerUsername}@example.com`;
  const createdUserIds = [];
  let createdPostId = null;

  try {
    const ownerInsert = await query(
      `INSERT INTO users (
         username, email, password_hash, display_name, initials, avatar_color,
         headline, bio, privacy_profile_visibility
       )
       VALUES ($1, $2, 'hash', 'Owner User', 'OU', 'blue', $3, $4, 'private')
       RETURNING id::text AS id`,
      [ownerUsername, ownerEmail, secretHeadline, secretBio]
    );
    const ownerId = ownerInsert.rows[0].id;
    createdUserIds.push(ownerId);

    const followerInsert = await query(
      `INSERT INTO users (username, email, password_hash, display_name, initials, avatar_color)
       VALUES ($1, $2, 'hash', 'Follower User', 'FU', 'green')
       RETURNING id::text AS id`,
      [followerUsername, `${followerUsername}@example.com`]
    );
    const followerId = followerInsert.rows[0].id;
    createdUserIds.push(followerId);

    const nonFollowerInsert = await query(
      `INSERT INTO users (username, email, password_hash, display_name, initials, avatar_color)
       VALUES ($1, $2, 'hash', 'Other User', 'OU', 'gold')
       RETURNING id::text AS id`,
      [nonFollowerUsername, `${nonFollowerUsername}@example.com`]
    );
    const nonFollowerId = nonFollowerInsert.rows[0].id;
    createdUserIds.push(nonFollowerId);

    await query(
      `INSERT INTO user_followers (follower_id, following_id) VALUES ($1, $2)`,
      [followerId, ownerId]
    );

    const postInsert = await query(
      `INSERT INTO posts (author_id, title, body, visibility, status)
       VALUES ($1, 'Privacy Test Post', 'Body text', 'public', 'published')
       RETURNING id::text AS id`,
      [ownerId]
    );
    createdPostId = postInsert.rows[0].id;

    // 1. PRIVATE profile visibility
    for (const [role, viewerId, expectVisible] of [
      ['owner', ownerId, true],
      ['follower', followerId, false],
      ['non-follower', nonFollowerId, false],
      ['guest', null, false],
    ]) {
      const userRes = createRes();
      await getUserByUsername(
        { params: { username: ownerUsername }, user: viewerId ? { id: viewerId } : null },
        userRes
      );
      assert.equal(userRes.statusCode, 200);
      assert.equal(userRes.body.user.headline, expectVisible ? secretHeadline : null, `private /api/users/:username (${role}) headline`);
      assert.equal(userRes.body.user.bio, expectVisible ? secretBio : null, `private /api/users/:username (${role}) bio`);

      const publicRes = createRes();
      await getPublicUserByUsername(
        { params: { username: ownerUsername }, user: viewerId ? { id: viewerId } : null },
        publicRes,
        (err) => { throw err; }
      );
      assert.equal(publicRes.statusCode, 200);
      assert.equal(publicRes.body.user.headline, expectVisible ? secretHeadline : null, `private /api/public/users/:username (${role}) headline`);
      assert.equal(publicRes.body.user.bio, expectVisible ? secretBio : null, `private /api/public/users/:username (${role}) bio`);

      // Search by @username
      const atSearchRes = createRes();
      await searchUsers(
        { query: { q: `@${ownerUsername}` }, user: viewerId ? { id: viewerId } : null },
        atSearchRes
      );
      assert.equal(atSearchRes.statusCode, 200);
      const foundByAt = atSearchRes.body.users.find((u) => u.id === ownerId);
      assert.ok(foundByAt, `@username search should find user for ${role}`);
      assert.equal(foundByAt.headline, expectVisible ? secretHeadline : null, `private search (${role}) headline`);
      assert.equal(foundByAt.bio, expectVisible ? secretBio : null, `private search (${role}) bio`);

      // Search by hidden headline
      const headlineSearchRes = createRes();
      await searchUsers(
        { query: { q: secretHeadline }, user: viewerId ? { id: viewerId } : null },
        headlineSearchRes
      );
      assert.equal(headlineSearchRes.statusCode, 200);
      const foundByHeadline = headlineSearchRes.body.users.find((u) => u.id === ownerId);
      assert.equal(Boolean(foundByHeadline), expectVisible, `private headline search (${role})`);

      // Post authorHeadline (feed + detail)
      const posts = await getPosts({ viewerId, limit: 20, offset: 0 });
      const post = posts.find((p) => p.id === createdPostId);
      assert.ok(post, `post should appear in feed for ${role}`);
      assert.equal(post.authorHeadline, expectVisible ? secretHeadline : null, `private post authorHeadline (${role})`);

      const detail = await getPostDetail(createdPostId, viewerId);
      assert.ok(detail?.post, `post detail should load for ${role}`);
      assert.equal(detail.post.authorHeadline, expectVisible ? secretHeadline : null, `private post detail authorHeadline (${role})`);
    }

    // 2. FOLLOWERS-ONLY profile visibility
    await query(`UPDATE users SET privacy_profile_visibility = 'followers' WHERE id = $1`, [ownerId]);

    for (const [role, viewerId, expectVisible] of [
      ['owner', ownerId, true],
      ['follower', followerId, true],
      ['non-follower', nonFollowerId, false],
      ['guest', null, false],
    ]) {
      const userRes = createRes();
      await getUserByUsername(
        { params: { username: ownerUsername }, user: viewerId ? { id: viewerId } : null },
        userRes
      );
      assert.equal(userRes.body.user.headline, expectVisible ? secretHeadline : null, `followers /api/users/:username (${role}) headline`);
      assert.equal(userRes.body.user.bio, expectVisible ? secretBio : null, `followers /api/users/:username (${role}) bio`);

      const publicRes = createRes();
      await getPublicUserByUsername(
        { params: { username: ownerUsername }, user: viewerId ? { id: viewerId } : null },
        publicRes,
        (err) => { throw err; }
      );
      assert.equal(publicRes.body.user.headline, expectVisible ? secretHeadline : null, `followers /api/public/users/:username (${role}) headline`);
      assert.equal(publicRes.body.user.bio, expectVisible ? secretBio : null, `followers /api/public/users/:username (${role}) bio`);

      const headlineSearchRes = createRes();
      await searchUsers(
        { query: { q: secretHeadline }, user: viewerId ? { id: viewerId } : null },
        headlineSearchRes
      );
      const foundByHeadline = headlineSearchRes.body.users.find((u) => u.id === ownerId);
      assert.equal(Boolean(foundByHeadline), expectVisible, `followers headline search (${role})`);
    }

    // 3. Forgot password must NOT log the reset token
    const loggedLines = [];
    const originalLog = console.log;
    console.log = (...args) => loggedLines.push(args.join(' '));
    try {
      const forgotRes = createRes();
      await forgotPassword({ body: { email: ownerEmail } }, forgotRes, (err) => { throw err; });
      assert.equal(forgotRes.statusCode, 200);
      assert.equal(
        loggedLines.some((line) => line.toLowerCase().includes('reset token')),
        false,
        'forgotPassword must not log password reset tokens'
      );
    } finally {
      console.log = originalLog;
    }

    console.log('All privacy, search, @username, and reset-token log checks passed.');
  } finally {
    if (createdPostId) {
      await query(`DELETE FROM posts WHERE id = $1`, [createdPostId]);
    }
    if (createdUserIds.length > 0) {
      await query(`DELETE FROM users WHERE id = ANY($1::uuid[])`, [createdUserIds]);
    }
    await closePool();
  }
};

run().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
