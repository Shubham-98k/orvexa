
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import dotenv from 'dotenv';
import { query, closePool } from '../src/db/client.js';
import {
  getUserByUsername,
  searchUsers,
} from '../src/controllers/userController.js';
import { getPublicUserByUsername } from '../src/controllers/publicController.js';
import { forgotPassword } from '../src/controllers/authController.js';
import {
  getPosts,
  getPostDetail,
  getPostReplies,
} from '../src/repositories/postRepo.js';
import {
  toggleUserFollow,
  getPeopleSuggestions,
} from '../src/repositories/userRepo.js';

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

const assertProfileVisibility = async ({
  ownerId,
  ownerUsername,
  secretHeadline,
  secretBio,
  createdPostId,
  createdReplyId,
  roles,
  label,
}) => {
  for (const [role, viewerId, expectVisible] of roles) {
    const userRes = createRes();

    await getUserByUsername(
      {
        params: { username: ownerUsername },
        user: viewerId ? { id: viewerId } : null,
      },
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

    const publicRes = createRes();

    await getPublicUserByUsername(
      {
        params: { username: ownerUsername },
        user: viewerId ? { id: viewerId } : null,
      },
      publicRes,
      (err) => {
        throw err;
      }
    );

    assert.equal(publicRes.statusCode, 200);
    assert.equal(
      publicRes.body.user.headline,
      expectVisible ? secretHeadline : null,
      `${label} public profile (${role}) headline`
    );
    assert.equal(
      publicRes.body.user.bio,
      expectVisible ? secretBio : null,
      `${label} public profile (${role}) bio`
    );

    const atSearchRes = createRes();

    await searchUsers(
      {
        query: { q: `@${ownerUsername}` },
        user: viewerId ? { id: viewerId } : null,
      },
      atSearchRes
    );

    assert.equal(atSearchRes.statusCode, 200);

    const foundByAt = atSearchRes.body.users.find(
      (u) => u.id === ownerId
    );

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

    const headlineSearchRes = createRes();

    await searchUsers(
      {
        query: { q: secretHeadline },
        user: viewerId ? { id: viewerId } : null,
      },
      headlineSearchRes
    );

    assert.equal(headlineSearchRes.statusCode, 200);

    const foundByHeadline = headlineSearchRes.body.users.find(
      (u) => u.id === ownerId
    );

    assert.equal(
      Boolean(foundByHeadline),
      expectVisible,
      `${label} headline search (${role})`
    );

    const posts = await getPosts({
      viewerId,
      limit: 20,
      offset: 0,
    });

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

    const detailReply = detail.replies.find(
      (r) => r.id === createdReplyId
    );

    assert.ok(detailReply, `reply should appear in post detail for ${role}`);

    assert.equal(
      detailReply.authorHeadline,
      expectVisible ? secretHeadline : null,
      `${label} post detail reply authorHeadline (${role})`
    );

    const repliesRes = await getPostReplies(createdPostId, viewerId);

    const reply = repliesRes?.replies.find(
      (r) => r.id === createdReplyId
    );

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
  const ownerEmail = `${ownerUsername}@example.com`;

  const createdUserIds = [];

  let createdPostId = null;
  let createdReplyId = null;

  try {
    // Create original privacy-test users.
    const ownerInsert = await query(
      `INSERT INTO users (
         username,
         email,
         password_hash,
         display_name,
         initials,
         avatar_color,
         headline,
         bio,
         privacy_profile_visibility
       )
       VALUES ($1, $2, 'hash', 'Owner User', 'OU', 'blue', $3, $4, 'private')
       RETURNING id::text AS id`,
      [ownerUsername, ownerEmail, secretHeadline, secretBio]
    );

    const ownerId = ownerInsert.rows[0].id;
    createdUserIds.push(ownerId);

    const followerInsert = await query(
      `INSERT INTO users (
         username, email, password_hash, display_name, initials, avatar_color
       )
       VALUES ($1, $2, 'hash', 'Follower User', 'FU', 'green')
       RETURNING id::text AS id`,
      [followerUsername, `${followerUsername}@example.com`]
    );

    const followerId = followerInsert.rows[0].id;
    createdUserIds.push(followerId);

    const nonFollowerInsert = await query(
      `INSERT INTO users (
         username, email, password_hash, display_name, initials, avatar_color
       )
       VALUES ($1, $2, 'hash', 'Other User', 'OU', 'gold')
       RETURNING id::text AS id`,
      [nonFollowerUsername, `${nonFollowerUsername}@example.com`]
    );

    const nonFollowerId = nonFollowerInsert.rows[0].id;
    createdUserIds.push(nonFollowerId);

    // Original follow-count tests.
    const assertFollowCounts = async (expected) => {
      const { rows } = await query(
        `SELECT
           owner.followers_count,
           viewer.following_count
         FROM users owner
         CROSS JOIN users viewer
         WHERE owner.id = $1 AND viewer.id = $2`,
        [ownerId, followerId]
      );

      assert.deepEqual(rows[0], {
        followers_count: expected,
        following_count: expected,
      });
    };

    await assertFollowCounts(0);

    assert.deepEqual(
      await toggleUserFollow(followerId, ownerId),
      {
        isFollowing: true,
        followersCount: 1,
      }
    );

    await assertFollowCounts(1);

    // Create a post and reply for privacy tests.
    const postInsert = await query(
      `INSERT INTO posts (
         author_id, title, body, visibility, status
       )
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

    // 1. PRIVATE profile visibility.
    await assertProfileVisibility({
      ownerId,
      ownerUsername,
      secretHeadline,
      secretBio,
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

    // 2. FOLLOWERS-ONLY profile visibility while following.
    await query(
      `UPDATE users
       SET privacy_profile_visibility = 'followers'
       WHERE id = $1`,
      [ownerId]
    );

    await assertProfileVisibility({
      ownerId,
      ownerUsername,
      secretHeadline,
      secretBio,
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

    // 3. FOLLOWERS-ONLY profile visibility after unfollowing.
    const unfollowResult = await toggleUserFollow(followerId, ownerId);

    assert.deepEqual(unfollowResult, {
      isFollowing: false,
      followersCount: 0,
    });

    await assertFollowCounts(0);

    await assertProfileVisibility({
      ownerId,
      ownerUsername,
      secretHeadline,
      secretBio,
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

    // 4. PUBLIC profile visibility.
    await query(
      `UPDATE users
       SET privacy_profile_visibility = 'public'
       WHERE id = $1`,
      [ownerId]
    );

    await assertProfileVisibility({
      ownerId,
      ownerUsername,
      secretHeadline,
      secretBio,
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

    // --------------------------------------------------
    // 5. PEOPLE SUGGESTIONS TESTS
    // --------------------------------------------------

    // Helper to create temporary users for suggestion tests.
    const createSuggestionUser = async ({
      username,
      displayName,
      privacy = 'public',
      status = 'active',
    }) => {
      const result = await query(
        `INSERT INTO users (
           username,
           email,
           password_hash,
           display_name,
           initials,
           avatar_color,
           privacy_profile_visibility,
           account_status
         )
         VALUES ($1, $2, 'hash', $3, 'TS', 'blue', $4, $5)
         RETURNING id::text AS id`,
        [
          username,
          `${username}@example.com`,
          displayName,
          privacy,
          status,
        ]
      );

      const id = result.rows[0].id;
      createdUserIds.push(id);

      return id;
    };

    // Create the viewer and the common account.
    const suggestionViewerId = await createSuggestionUser({
      username: `suggestviewer_${suffix}`,
      displayName: 'Suggestion Viewer',
    });

    const emptyViewerId = await createSuggestionUser({
      username: `emptyviewer_${suffix}`,
      displayName: 'Empty Viewer',
    });

    const commonUserId = await createSuggestionUser({
      username: `suggestcommon_${suffix}`,
      displayName: 'Suggestion Common',
    });

    // Create four candidate users.
    const eligibleCandidateId = await createSuggestionUser({
      username: `suggesteligible_${suffix}`,
      displayName: 'Eligible Candidate',
    });

    const privateCandidateId = await createSuggestionUser({
      username: `suggestprivate_${suffix}`,
      displayName: 'Private Candidate',
      privacy: 'private',
    });

    const inactiveCandidateId = await createSuggestionUser({
      username: `suggestinactive_${suffix}`,
      displayName: 'Inactive Candidate',
      status: 'deactivated',
    });

    const followedCandidateId = await createSuggestionUser({
      username: `suggestfollowed_${suffix}`,
      displayName: 'Already Followed Candidate',
    });

    // The viewer and all four candidates follow the same common user.
    // This creates mutual-follow suggestions.
    await toggleUserFollow(suggestionViewerId, commonUserId);
    await toggleUserFollow(eligibleCandidateId, commonUserId);
    await toggleUserFollow(privateCandidateId, commonUserId);
    await toggleUserFollow(inactiveCandidateId, commonUserId);
    await toggleUserFollow(followedCandidateId, commonUserId);

    // The viewer already follows this candidate.
    await toggleUserFollow(suggestionViewerId, followedCandidateId);

    // Test 1: eligible mutual-follow candidate is suggested.
    const suggestions = await getPeopleSuggestions({
      viewerId: suggestionViewerId,
      limit: 10,
    });

    const suggestionIds = suggestions.map((user) => user.id);

    assert.ok(
      suggestionIds.includes(eligibleCandidateId),
      'eligible mutual-follow candidate should be suggested'
    );

    const eligibleSuggestion = suggestions.find(
      (user) => user.id === eligibleCandidateId
    );

    assert.ok(
      eligibleSuggestion.reason.includes('Suggestion Common'),
      'suggestion should explain the mutual-follow connection'
    );

    // Test 2: private and deactivated candidates are excluded.
    assert.ok(
      !suggestionIds.includes(privateCandidateId),
      'private candidate should not be suggested'
    );

    assert.ok(
      !suggestionIds.includes(inactiveCandidateId),
      'deactivated candidate should not be suggested'
    );

    // Test 3: already-followed candidate is excluded.
    assert.ok(
      !suggestionIds.includes(followedCandidateId),
      'already-followed candidate should not be suggested'
    );

    // The viewer should never be suggested to themselves.
    assert.ok(
      !suggestionIds.includes(suggestionViewerId),
      'viewer should not appear in their own suggestions'
    );

    // Test 4: a viewer with no follows receives an empty list.
    const emptySuggestions = await getPeopleSuggestions({
      viewerId: emptyViewerId,
      limit: 10,
    });

    assert.deepEqual(
      emptySuggestions,
      [],
      'viewer without mutual-follow connections should receive empty results'
    );

    console.log(
      'People suggestions tests passed: mutual follows, private/inactive exclusion, already-followed exclusion, and empty results.'
    );

    // --------------------------------------------------
    // 6. PASSWORD RESET TOKEN SECURITY TEST
    // --------------------------------------------------

    const loggedChunks = [];

    const originalMethods = {
      log: console.log,
      info: console.info,
      warn: console.warn,
      error: console.error,
    };

    for (const method of Object.keys(originalMethods)) {
      console[method] = (...args) => {
        loggedChunks.push(
          args
            .map((a) =>
              typeof a === 'string' ? a : JSON.stringify(a)
            )
            .join(' ')
        );
      };
    }

    try {
      const forgotRes = createRes();

      await forgotPassword(
        { body: { email: ownerEmail } },
        forgotRes,
        (err) => {
          throw err;
        }
      );

      assert.equal(forgotRes.statusCode, 200);

      const tokenRow = await query(
        `SELECT reset_password_token AS "tokenHash"
         FROM users
         WHERE id = $1`,
        [ownerId]
      );

      const expectedTokenHash = tokenRow.rows[0]?.tokenHash;

      assert.ok(
        expectedTokenHash,
        'reset_password_token hash should be saved in DB'
      );

      const allLogs = loggedChunks.join('\n');
      const hexCandidates = allLogs.match(/[a-f0-9]{64}/gi) || [];

      for (const candidate of hexCandidates) {
        const candidateHash = crypto
          .createHash('sha256')
          .update(candidate)
          .digest('hex');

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

    console.log(
      'All privacy, reply headline, unfollow, search, @username, people suggestions, and reset-token log checks passed.'
    );
  } finally {
    // Clean up temporary test data.
    if (createdReplyId) {
      await query(
        `DELETE FROM post_replies WHERE id = $1`,
        [createdReplyId]
      );
    }

    if (createdPostId) {
      await query(
        `DELETE FROM posts WHERE id = $1`,
        [createdPostId]
      );
    }

    if (createdUserIds.length > 0) {
      // Remove temporary follow relationships first.
      await query(
        `DELETE FROM user_followers
         WHERE follower_id = ANY($1::uuid[])
            OR following_id = ANY($1::uuid[])`,
        [createdUserIds]
      );

      await query(
        `DELETE FROM users
         WHERE id = ANY($1::uuid[])`,
        [createdUserIds]
      );
    }

    await closePool();
  }
};

run().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
