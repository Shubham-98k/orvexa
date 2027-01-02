import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import dotenv from 'dotenv';
import { query, closePool } from '../src/db/client.js';
import { getUserByUsername, searchUsers } from '../src/controllers/userController.js';
import { getPublicUserByUsername } from '../src/controllers/publicController.js';
import { forgotPassword } from '../src/controllers/authController.js';
import { getPosts, getPostDetail, getPostReplies } from '../src/repositories/postRepo.js';
import { toggleUserFollow } from '../src/repositories/userRepo.js';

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

/**
 * End-to-End Automated Testing
 * 
 * 
 * Problem
After implementing privacy rules, there was no automated way to verify that all APIs followed the same rules.
 * 
 *  Its purpose is to check whether the privacy changes in Orvexa are actually working.
 * 
 * Connects to PostgreSQL.,it creates temporary users, tests different privacy situations, checks the API responses, and verifies that sensitive information is not exposed.
 * 
 */

/*
Main testing function
 checks whether a user's headline and bio are visible to different viewers.


It tests four viewer types:
1. Owner
2. Follower
3. Non-follower
4. Guest (not logged in)


The test checks whether the API returns the correct result


 */

const assertProfileVisibility = async ({
  ownerId,
  ownerUsername,
  secretHeadline,
  secretBio,
  secretInterests,
  createdPostId,
  createdReplyId,
  roles,
  label,
}) => {
  for (const [role, viewerId, expectVisible] of roles) {
    const userRes = createRes();
    await getUserByUsername(
      { params: { username: ownerUsername }, user: viewerId ? { id: viewerId } : null },
      userRes
    );
    assert.equal(userRes.statusCode, 200);
    assert.equal(
      userRes.body.user.headline,
      expectVisible ? secretHeadline : null,
      `${label} /api/users/:username (${role}) headline`
    );
    assert.equal(
      userRes.body.user.bio,
      expectVisible ? secretBio : null,
      `${label} /api/users/:username (${role}) bio`
    );
    assert.deepEqual(
      userRes.body.user.interests,
      expectVisible ? secretInterests : null,
      `${label} /api/users/:username (${role}) interests`
    );

    const publicRes = createRes();
    await getPublicUserByUsername(
      { params: { username: ownerUsername }, user: viewerId ? { id: viewerId } : null },
      publicRes,
      (err) => { throw err; }
    );
    assert.equal(publicRes.statusCode, 200);
    assert.equal(
      publicRes.body.user.headline,
      expectVisible ? secretHeadline : null,
      `${label} /api/public/users/:username (${role}) headline`
    );
    assert.equal(
      publicRes.body.user.bio,
      expectVisible ? secretBio : null,
      `${label} /api/public/users/:username (${role}) bio`
    );

    // Search by @username
    const atSearchRes = createRes();
    await searchUsers(
      { query: { q: `@${ownerUsername}` }, user: viewerId ? { id: viewerId } : null },
      atSearchRes
    );
    assert.equal(atSearchRes.statusCode, 200);
    const foundByAt = atSearchRes.body.users.find((u) => u.id === ownerId);
    assert.ok(foundByAt, `@username search should find user for ${role}`);
    assert.equal(
      foundByAt.headline,
      expectVisible ? secretHeadline : null,
      `${label} search (${role}) headline`
    );
    assert.equal(
      foundByAt.bio,
      expectVisible ? secretBio : null,
      `${label} search (${role}) bio`
    );

    // Search by headline
    const headlineSearchRes = createRes();
    await searchUsers(
      { query: { q: secretHeadline }, user: viewerId ? { id: viewerId } : null },
      headlineSearchRes
    );
    assert.equal(headlineSearchRes.statusCode, 200);
    const foundByHeadline = headlineSearchRes.body.users.find((u) => u.id === ownerId);
    assert.equal(Boolean(foundByHeadline), expectVisible, `${label} headline search (${role})`);

    // Post & reply authorHeadline
    const posts = await getPosts({ viewerId, limit: 20, offset: 0 });
    const post = posts.find((p) => p.id === createdPostId);
    assert.ok(post, `post should appear in feed for ${role}`);
    assert.equal(
      post.authorHeadline,
      expectVisible ? secretHeadline : null,
      `${label} post authorHeadline (${role})`
    );

    const detail = await getPostDetail(createdPostId, viewerId);
    assert.ok(detail?.post, `post detail should load for ${role}`);
    assert.equal(
      detail.post.authorHeadline,
      expectVisible ? secretHeadline : null,
      `${label} post detail authorHeadline (${role})`
    );

    const detailReply = detail.replies.find((r) => r.id === createdReplyId);
    assert.ok(detailReply, `reply should appear in post detail for ${role}`);
    assert.equal(
      detailReply.authorHeadline,
      expectVisible ? secretHeadline : null,
      `${label} post detail reply authorHeadline (${role})`
    );

    const repliesRes = await getPostReplies(createdPostId, viewerId);
    const reply = repliesRes?.replies.find((r) => r.id === createdReplyId);
    assert.ok(reply, `reply should appear in getPostReplies for ${role}`);
    assert.equal(
      reply.authorHeadline,
      expectVisible ? secretHeadline : null,
      `${label} getPostReplies authorHeadline (${role})`
    );
  }
};

const run = async () => {
  const suffix = crypto.randomBytes(4).toString('hex');
  const ownerUsername = `privowner_${suffix}`;
  const followerUsername = `privfollower_${suffix}`;
  const nonFollowerUsername = `privother_${suffix}`;
  const secretHeadline = `SecretHeadline_${suffix}`;
  const secretBio = `SecretBio_${suffix}`;
  const secretInterests = ['System Design'];
  const ownerEmail = `${ownerUsername}@example.com`;
  const createdUserIds = [];
  let createdPostId = null;
  let createdReplyId = null;

  try {
    const ownerInsert = await query(
      `INSERT INTO users (
         username, email, password_hash, display_name, initials, avatar_color,
         headline, bio, interests, privacy_profile_visibility
       )
       VALUES ($1, $2, 'hash', 'Owner User', 'OU', 'blue', $3, $4, $5::text[], 'private')
       RETURNING id::text AS id`,
      [ownerUsername, ownerEmail, secretHeadline, secretBio, secretInterests]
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

    const assertFollowCounts = async (expected) => {
      const { rows } = await query(
        `SELECT owner.followers_count, viewer.following_count
         FROM users owner CROSS JOIN users viewer WHERE owner.id = $1 AND viewer.id = $2`,
        [ownerId, followerId]
      );
      assert.deepEqual(rows[0], { followers_count: expected, following_count: expected });
    };
    await assertFollowCounts(0);
    assert.deepEqual(await toggleUserFollow(followerId, ownerId), { isFollowing: true, followersCount: 1 });
    await assertFollowCounts(1);

    const postInsert = await query(
      `INSERT INTO posts (author_id, title, body, visibility, status)
       VALUES ($1, 'Privacy Test Post', 'Body text', 'public', 'published')
       RETURNING id::text AS id`,
      [ownerId]
    );
    createdPostId = postInsert.rows[0].id;

    const replyInsert = await query(
      `INSERT INTO post_replies (post_id, author_id, body)
       VALUES ($1, $2, 'Privacy Test Reply')
       RETURNING id::text AS id`,
      [createdPostId, ownerId]
    );
    createdReplyId = replyInsert.rows[0].id;

    // 1. PRIVATE profile visibility
    await assertProfileVisibility({
      ownerId,
      ownerUsername,
      secretHeadline,
      secretBio,
      secretInterests,
      createdPostId,
      createdReplyId,
      label: 'private',
      roles: [
        ['owner', ownerId, true],
        ['follower', followerId, false],
        ['non-follower', nonFollowerId, false],
        ['guest', null, false],
      ],
    });

    // 2. FOLLOWERS-ONLY profile visibility (while following)
    await query(`UPDATE users SET privacy_profile_visibility = 'followers' WHERE id = $1`, [ownerId]);
    await assertProfileVisibility({
      ownerId,
      ownerUsername,
      secretHeadline,
      secretBio,
      secretInterests,
      createdPostId,
      createdReplyId,
      label: 'followers',
      roles: [
        ['owner', ownerId, true],
        ['follower', followerId, true],
        ['non-follower', nonFollowerId, false],
        ['guest', null, false],
      ],
    });

    // 3. FOLLOWERS-ONLY profile visibility AFTER unfollowing
    const unfollowResult = await toggleUserFollow(followerId, ownerId);
    assert.deepEqual(unfollowResult, { isFollowing: false, followersCount: 0 });
    await assertFollowCounts(0);
    await assertProfileVisibility({
      ownerId,
      ownerUsername,
      secretHeadline,
      secretBio,
      secretInterests,
      createdPostId,
      createdReplyId,
      label: 'followers-after-unfollow',
      roles: [
        ['owner', ownerId, true],
        ['former-follower', followerId, false],
        ['non-follower', nonFollowerId, false],
        ['guest', null, false],
      ],
    });

    // 4. PUBLIC profile visibility
    await query(`UPDATE users SET privacy_profile_visibility = 'public' WHERE id = $1`, [ownerId]);
    await assertProfileVisibility({
      ownerId,
      ownerUsername,
      secretHeadline,
      secretBio,
      secretInterests,
      createdPostId,
      createdReplyId,
      label: 'public',
      roles: [
        ['owner', ownerId, true],
        ['follower', followerId, true],
        ['non-follower', nonFollowerId, true],
        ['guest', null, true],
      ],
    });


    /**
     * Password reset token security test
     * part checks whether the password reset token is accidentally printed in server logs.

It:
1. Intercepts console.log, console.info, console.warn, and console.error.
2. Calls the forgotPassword functionality.
3. Reads the saved SHA-256 token hash from PostgreSQL.
4. Checks captured logs for possible leaked reset tokens.
5. Confirms that the actual reset token has not been exposed.
     */
    // 5. Forgot password must NOT log the actual reset token anywhere
    const loggedChunks = [];
    const originalMethods = {
      log: console.log,
      info: console.info,
      warn: console.warn,
      error: console.error,
    };
    for (const method of Object.keys(originalMethods)) {
      console[method] = (...args) => {
        loggedChunks.push(args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' '));
      };
    }

    try {
      const forgotRes = createRes();
      await forgotPassword({ body: { email: ownerEmail } }, forgotRes, (err) => { throw err; });
      assert.equal(forgotRes.statusCode, 200);

      const tokenRow = await query(
        `SELECT reset_password_token AS "tokenHash" FROM users WHERE id = $1`,
        [ownerId]
      );
      const expectedTokenHash = tokenRow.rows[0]?.tokenHash;
      assert.ok(expectedTokenHash, 'reset_password_token hash should be saved in DB');

      const allLogs = loggedChunks.join('\n');
      const hexCandidates = allLogs.match(/[a-f0-9]{64}/gi) || [];
      for (const candidate of hexCandidates) {
        const candidateHash = crypto.createHash('sha256').update(candidate).digest('hex');
        assert.notEqual(
          candidateHash,
          expectedTokenHash,
          'forgotPassword must never log the actual password reset token'
        );
      }
    } finally {
      for (const [method, fn] of Object.entries(originalMethods)) {
        console[method] = fn;
      }
    }

    console.log('All privacy, reply headline, unfollow, search, @username, and reset-token log checks passed.');
  } finally {
/**
 * Cleanup
 * 
 * After testing, the file deletes the temporary:
- Reply
- Post
- Users
It also closes the database connection.

This cleanup happens in a finally block, so it runs even if a test fails.



npm test
In backend/package.json, the test file is registered with the test command.



 * 
 */

    if (createdReplyId) {
      await query(`DELETE FROM post_replies WHERE id = $1`, [createdReplyId]);
    }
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
