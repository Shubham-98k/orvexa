import { query, withTransaction } from '../db/client.js';
import { accessibleContentSql, canViewProfileDetailsSql } from './contentAccess.js';

const userColumns = `
  id::text AS "id",
  username,
  email,
  password_hash AS "passwordHash",
  display_name AS "displayName",
  bio,
  headline,
  avatar,
  avatar_color AS "avatarColor",
  initials,
  interests,
  platform_role AS "platformRole",
  account_status AS "accountStatus",
  jsonb_build_object(
    'profileVisibility', privacy_profile_visibility,
    'whoCanMessageMe', privacy_who_can_message_me,
    'readReceipts', privacy_read_receipts
  ) AS privacy,
  notification_preferences AS "notificationPreferences",
  followers_count AS "followersCount",
  following_count AS "followingCount",
  email_verified_at AS "emailVerifiedAt",
  email_verification_token AS "emailVerificationToken",
  reset_password_token AS "resetPasswordToken",
  reset_password_expires AS "resetPasswordExpires",
  last_active_at AS "lastActiveAt",
  created_at AS "createdAt",
  updated_at AS "updatedAt"
`;

export const mapUserRow = (row, { includeCredentials = false } = {}) => {
  if (!row) return null;
  const { passwordHash, emailVerificationToken, resetPasswordToken, resetPasswordExpires, ...user } = row;
  return {
    ...user,
    ...(includeCredentials && passwordHash !== undefined ? { passwordHash } : {}),
    ...(includeCredentials && emailVerificationToken !== undefined ? { emailVerificationToken } : {}),
    ...(includeCredentials && resetPasswordToken !== undefined ? { resetPasswordToken } : {}),
    ...(includeCredentials && resetPasswordExpires !== undefined ? { resetPasswordExpires } : {}),
  };
};

export class UserConflictError extends Error {
  constructor(field) {
    super(field === 'username' ? 'That username is already taken.' : 'An account with that email already exists.');
    this.name = 'UserConflictError';
    this.field = field;
  }
}

export const findUserById = async (userId) => {
  const result = await query(
    `SELECT ${userColumns}
     FROM users
     WHERE id = $1`,
    [userId]
  );
  return mapUserRow(result.rows[0]);
};

export const findUserForLogin = async (identifier) => {
  const result = await query(
    `SELECT ${userColumns}
     FROM users
     WHERE lower(email) = $1 OR lower(username) = $1
     LIMIT 1`,
    [identifier]
  );
  return mapUserRow(result.rows[0], { includeCredentials: true });
};

export const createRegisteredUser = async ({
  username,
  email,
  passwordHash,
  displayName,
  initials,
  avatarColor,
  emailVerificationToken,
}) =>
  withTransaction(async (client) => {
    await client.query('SELECT pg_advisory_xact_lock($1)', [728194352]);

    const duplicate = await client.query(
      `SELECT username, email
       FROM users
       WHERE lower(username) = $1 OR lower(email) = $2
       LIMIT 1`,
      [username, email]
    );
    if (duplicate.rows[0]) {
      throw new UserConflictError(
        duplicate.rows[0].username.toLowerCase() === username ? 'username' : 'email'
      );
    }

    const countResult = await client.query('SELECT COUNT(*)::int AS count FROM users');
    const firstUser = countResult.rows[0].count === 0;
    const inserted = await client.query(
      `INSERT INTO users (
         username, email, password_hash, display_name, initials, avatar_color,
         platform_role, email_verification_token, email_verified_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING ${userColumns}`,
      [
        username,
        email,
        passwordHash,
        displayName,
        initials,
        avatarColor,
        firstUser ? 'admin' : 'user',
        emailVerificationToken,
        firstUser ? new Date() : null,
      ]
    );
    return mapUserRow(inserted.rows[0]);
  });

export const updateLastActive = async (userId) => {
  await query('UPDATE users SET last_active_at = NOW(), updated_at = NOW() WHERE id = $1', [userId]);
};

export const findUserByEmail = async (email) => {
  const result = await query(
    `SELECT id::text AS "id", email
     FROM users
     WHERE lower(email) = $1
     LIMIT 1`,
    [email]
  );
  return result.rows[0] ?? null;
};

export const savePasswordReset = async (email, tokenHash) => {
  const result = await query(
    `UPDATE users
     SET reset_password_token = $2,
         reset_password_expires = NOW() + INTERVAL '1 hour',
         updated_at = NOW()
     WHERE lower(email) = $1
     RETURNING email`,
    [email, tokenHash]
  );
  return result.rows[0] ?? null;
};

export const consumePasswordReset = async (tokenHash, passwordHash) => {
  const result = await query(
    `UPDATE users
     SET password_hash = $2,
         reset_password_token = NULL,
         reset_password_expires = NULL,
         updated_at = NOW()
     WHERE reset_password_token = $1
       AND reset_password_expires > NOW()
     RETURNING id`,
    [tokenHash, passwordHash]
  );
  return result.rowCount > 0;
};

export const verifyEmailToken = async (token) => {
  const result = await query(
    `UPDATE users
     SET email_verified_at = NOW(),
         email_verification_token = NULL,
         updated_at = NOW()
     WHERE email_verification_token = $1
     RETURNING id`,
    [token]
  );
  return result.rowCount > 0;
};

const updateColumns = new Map([
  ['displayName', 'display_name'],
  ['headline', 'headline'],
  ['bio', 'bio'],
  ['avatar', 'avatar'],
]);

export const updateUserProfile = async (userId, updates) => {
  const entries = Object.entries(updates).filter(([field]) => updateColumns.has(field));
  if (entries.length === 0) return findUserById(userId);

  const assignments = entries.map(
    ([field], index) => `${updateColumns.get(field)} = $${index + 2}`
  );
  const values = [userId, ...entries.map(([, value]) => value)];
  const result = await query(
    `UPDATE users
     SET ${assignments.join(', ')}, updated_at = NOW()
     WHERE id = $1
     RETURNING ${userColumns}`,
    values
  );
  return mapUserRow(result.rows[0]);
};

export const updateUserPrivacy = async (userId, updates) => {
  const allowedColumns = new Map([
    ['profileVisibility', 'privacy_profile_visibility'],
    ['whoCanMessageMe', 'privacy_who_can_message_me'],
    ['readReceipts', 'privacy_read_receipts'],
  ]);
  const entries = Object.entries(updates).filter(([field]) => allowedColumns.has(field));
  if (!entries.length) return findUserById(userId);
  const assignments = entries.map(
    ([field], index) => `${allowedColumns.get(field)} = $${index + 2}`
  );
  const result = await query(
    `UPDATE users
     SET ${assignments.join(', ')}, updated_at = NOW()
     WHERE id = $1
     RETURNING ${userColumns}`,
    [userId, ...entries.map(([, value]) => value)]
  );
  return mapUserRow(result.rows[0]);
};

export const updatePasswordHash = async (userId, passwordHash) => {
  const result = await query(
    `UPDATE users
     SET password_hash = $2, reset_password_token = NULL,
         reset_password_expires = NULL, updated_at = NOW()
     WHERE id = $1
     RETURNING id`,
    [userId, passwordHash]
  );
  return result.rowCount > 0;
};

export const getUserNotificationPreferences = async (userId) => {
  const result = await query(
    'SELECT notification_preferences AS preferences FROM users WHERE id = $1',
    [userId]
  );
  return result.rows[0]?.preferences ?? null;
};

export const updateUserNotificationPreferences = async (userId, updates) => {
  const result = await query(
    `UPDATE users
     SET notification_preferences = notification_preferences || $2::jsonb,
         updated_at = NOW()
     WHERE id = $1
     RETURNING notification_preferences AS preferences`,
    [userId, JSON.stringify(updates)]
  );
  return result.rows[0]?.preferences ?? null;
};

export const toggleUserFollow = async (currentUserId, targetUserId) =>
  withTransaction(async (client) => {
    const target = await client.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [targetUserId]);
    if (target.rowCount === 0) return null;

    const removed = await client.query(
      `DELETE FROM user_followers
       WHERE follower_id = $1 AND following_id = $2
       RETURNING following_id`,
      [currentUserId, targetUserId]
    );
    const isFollowing = removed.rowCount === 0;

    if (isFollowing) {
      await client.query(
        `INSERT INTO user_followers (follower_id, following_id)
         VALUES ($1, $2)
         ON CONFLICT DO NOTHING`,
        [currentUserId, targetUserId]
      );
    }

    const counts = await client.query(
      `UPDATE users
       SET followers_count = (
             SELECT COUNT(*)::int FROM user_followers WHERE following_id = $1
           ),
           updated_at = NOW()
       WHERE id = $1
       RETURNING followers_count AS "followersCount"`,
      [targetUserId]
    );
    await client.query(
      `UPDATE users
       SET following_count = (
             SELECT COUNT(*)::int FROM user_followers WHERE follower_id = $1
           ),
           updated_at = NOW()
       WHERE id = $1`,
      [currentUserId]
    );

    return {
      isFollowing,
      followersCount: counts.rows[0].followersCount,
    };
  });

export const searchUsers = async ({ searchText, viewerId, limit, offset }) => {
  const result = await query(
    `SELECT
       u.id::text AS "id",
       u.username,
       u.display_name AS "displayName",
       CASE WHEN ${canViewProfileDetailsSql('u', 2)} THEN u.headline ELSE NULL END AS headline,
       CASE WHEN ${canViewProfileDetailsSql('u', 2)} THEN u.bio ELSE NULL END AS bio,
       u.initials,
       u.avatar_color AS "avatarColor",
       u.avatar,
       u.platform_role AS "platformRole",
       u.followers_count AS "followersCount",
       u.created_at AS "createdAt",
       EXISTS (
         SELECT 1
         FROM user_followers f
         WHERE f.follower_id = $2 AND f.following_id = u.id
       ) AS "isFollowing"
     FROM users u
     WHERE $1::text IS NULL
        OR position(lower($1) IN lower(u.username)) > 0
        OR position(lower($1) IN lower(u.display_name)) > 0
        OR (${canViewProfileDetailsSql('u', 2)} AND position(lower($1) IN lower(u.headline)) > 0)
     ORDER BY u.followers_count DESC, u.created_at DESC
     LIMIT $3 OFFSET $4`,
    [searchText, viewerId, limit, offset]
  );
  return result.rows;
};

export const getPublicProfileByUsername = async (username, viewerId) => {
  const userResult = await query(
    `SELECT
       u.id::text AS "id",
       u.username,
       u.display_name AS "displayName",
       CASE WHEN ${canViewProfileDetailsSql('u', 2)} THEN u.headline ELSE NULL END AS headline,
       CASE WHEN ${canViewProfileDetailsSql('u', 2)} THEN u.bio ELSE NULL END AS bio,
       u.initials,
       u.avatar_color AS "avatarColor",
       u.avatar,
       u.platform_role AS "platformRole",
       u.followers_count AS "followersCount",
       u.following_count AS "followingCount",
       u.created_at AS "createdAt",
       EXISTS (
         SELECT 1
         FROM user_followers f
         WHERE f.follower_id = $2 AND f.following_id = u.id
       ) AS "isFollowing"
     FROM users u
     WHERE lower(u.username) = $1
     LIMIT 1`,
    [username, viewerId]
  );
  const user = userResult.rows[0];
  if (!user) return null;

  const [postsResult, discussionsResult, knowledgeResult] = await Promise.all([
    query(
      `SELECT
         p.id::text AS "id",
         p.author_id::text AS "authorId", u.display_name AS "authorName",
         u.initials AS "authorInitials", u.avatar_color AS "authorColor",
         u.avatar AS "authorAvatar", u.username AS "authorUsername",
         p.circle_id::text AS "circleId", c.name AS "circleName",
         p.title, p.body, p.image_url AS "imageUrl", p.tags, p.visibility, p.status,
         GREATEST(p.like_count, (
           SELECT COUNT(*)::int FROM post_likes pl WHERE pl.post_id = p.id
         )) AS "likeCount",
         (SELECT ARRAY_AGG(pl.user_id::text) FROM post_likes pl WHERE pl.post_id = p.id) AS likes,
         EXISTS (
           SELECT 1 FROM post_likes pl WHERE pl.post_id = p.id AND pl.user_id = $2
         ) AS "hasLiked",
         (SELECT COUNT(*)::int FROM post_replies pr WHERE pr.post_id = p.id) AS "commentCount",
         p.save_count AS "saveCount", p.converted_to_discussion_id::text AS "convertedToDiscussionId",
         p.converted_at AS "convertedAt", p.created_at AS "createdAt", p.updated_at AS "updatedAt"
       FROM posts p
       JOIN users u ON u.id = p.author_id
       LEFT JOIN circles c ON c.id = p.circle_id
       WHERE p.author_id = $1
         AND p.status = 'published'
         AND ${accessibleContentSql('p', 2)}
       ORDER BY p.created_at DESC
       LIMIT 20`,
      [user.id, viewerId]
    ),
    query(
      `SELECT
         d.id::text AS "id",
         d.author_id::text AS "authorId", u.display_name AS "authorName",
         u.initials AS "authorInitials", u.avatar_color AS "authorColor",
         u.avatar AS "authorAvatar", u.username AS "authorUsername",
         d.circle_id::text AS "circleId", c.name AS "circleName",
         d.title, d.body, d.image_url AS "imageUrl", d.category, d.tags,
         d.visibility, d.status,
         GREATEST(d.votes, (
           SELECT COUNT(*)::int FROM discussion_votes dv WHERE dv.discussion_id = d.id
         )) AS votes,
         (SELECT ARRAY_AGG(dv.user_id::text) FROM discussion_votes dv WHERE dv.discussion_id = d.id) AS voters,
         EXISTS (
           SELECT 1 FROM discussion_votes dv WHERE dv.discussion_id = d.id AND dv.user_id = $2
         ) AS "hasUpvoted",
         d.comments_count AS "commentsCount", d.contributors_count AS "contributorsCount",
         d.pinned_contribution_id::text AS "pinnedContributionId", d.is_locked AS "isLocked",
         d.origin_post_id::text AS "originPostId", d.origin_metadata AS "originMetadata",
         d.created_at AS "createdAt", d.updated_at AS "updatedAt",
         (SELECT COUNT(*)::int FROM discussion_contributions dc
          WHERE dc.discussion_id = d.id AND dc.status = 'active') AS "contributionCount"
       FROM discussions d
       JOIN users u ON u.id = d.author_id
       LEFT JOIN circles c ON c.id = d.circle_id
       WHERE d.author_id = $1
         AND d.status NOT IN ('removed', 'closed')
         AND ${accessibleContentSql('d', 2)}
       ORDER BY d.created_at DESC
       LIMIT 20`,
      [user.id, viewerId]
    ),
    query(
      `SELECT
         k.id::text AS "id",
         k.author_id::text AS "authorId", u.display_name AS "authorName",
         u.initials AS "authorInitials", u.avatar_color AS "authorColor",
         u.avatar AS "authorAvatar", u.username AS "authorUsername",
         k.circle_id::text AS "circleId", c.name AS "circleName",
         k.visibility, k.title, k.subtitle, k.summary, k.content, k.body,
         k.cover_image AS "coverImage", k.format, k.category, k.topics, k.tags,
         k.read_time AS "readTime", k.reading_time_minutes AS "readingTimeMinutes",
         k.origin_type AS "originType", k.origin_post_id::text AS "originPostId",
         k.origin_discussion_id::text AS "originDiscussionId",
         k.origin_circle_id::text AS "originCircleId", k.source,
         k.source_snapshot_id::text AS "sourceSnapshotId",
         k.source_references AS "sourceReferences",
         k.contributors_credited AS "contributorsCredited",
         k.external_references AS "references",
         k.ai_assisted AS "aiAssisted", k.ai_disclosure AS "aiDisclosure",
         k.status,
         GREATEST(k.helpful_votes, (
           SELECT COUNT(*)::int FROM knowledge_helpful_votes khv WHERE khv.article_id = k.id
         )) AS "helpfulCount",
         (SELECT ARRAY_AGG(khv.user_id::text) FROM knowledge_helpful_votes khv
          WHERE khv.article_id = k.id) AS "helpfulVoters",
         k.save_count AS "savesCount", k.published_at AS "publishedAt",
         k.created_at AS "createdAt", k.updated_at AS "updatedAt"
       FROM knowledge_articles k
       JOIN users u ON u.id = k.author_id
       LEFT JOIN circles c ON c.id = k.circle_id
       WHERE k.author_id = $1
         AND k.status = 'published'
         AND ${accessibleContentSql('k', 2)}
       ORDER BY k.published_at DESC, k.created_at DESC
       LIMIT 20`,
      [user.id, viewerId]
    ),
  ]);

  return {
    user,
    posts: postsResult.rows.map((post) => ({
      ...post,
      likes: post.likes ?? [],
      isLiked: post.hasLiked,
      commentsCount: post.commentCount,
    })),
    discussions: discussionsResult.rows.map((discussion) => ({
      ...discussion,
      voters: discussion.voters ?? [],
      voteCount: discussion.votes,
      commentsCount: discussion.contributionCount,
    })),
    knowledge: knowledgeResult.rows.map((article) => {
      const helpfulVoters = article.helpfulVoters ?? [];
      const hasVotedHelpful = viewerId ? helpfulVoters.includes(viewerId) : false;
      return {
        ...article,
        helpfulVoters,
        helpfulVotes: article.helpfulCount,
        hasVotedHelpful,
      };
    }),
  };
};
/**
 * Get paginated list of followers for a target user.
 * Direction: follower_id follows following_id (targetUserId).
 */
export const getUserFollowers = async ({ targetUserId, viewerId, limit, offset }) => {
  const countResult = await query(
    `SELECT COUNT(*)::int AS total
     FROM user_followers f
     JOIN users u ON u.id = f.follower_id
     WHERE f.following_id = $1
       AND u.account_status = 'active'
       AND ${canViewProfileDetailsSql('u', 2)}`,
    [targetUserId, viewerId]
  );

  const itemsResult = await query(
    `SELECT
       u.id::text AS "id",
       u.username,
       u.display_name AS "displayName",
       u.headline,
       u.initials,
       u.avatar_color AS "avatarColor",
       u.avatar,
       u.platform_role AS "platformRole",
       EXISTS (
         SELECT 1
         FROM user_followers vf
         WHERE vf.follower_id = $2 AND vf.following_id = u.id
       ) AS "isFollowing"
     FROM user_followers f
     JOIN users u ON u.id = f.follower_id
     WHERE f.following_id = $1
       AND u.account_status = 'active'
       AND ${canViewProfileDetailsSql('u', 2)}
     ORDER BY u.created_at DESC, u.id ASC
     LIMIT $3 OFFSET $4`,
    [targetUserId, viewerId, limit, offset]
  );

  return {
    items: itemsResult.rows,
    total: countResult.rows[0]?.total ?? 0,
  };
};

/**
 * Get paginated list of accounts that a target user is following.
 * Direction: follower_id (targetUserId) follows following_id.
 */
export const getUserFollowing = async ({ targetUserId, viewerId, limit, offset }) => {
  const countResult = await query(
    `SELECT COUNT(*)::int AS total
     FROM user_followers f
     JOIN users u ON u.id = f.following_id
     WHERE f.follower_id = $1
       AND u.account_status = 'active'
       AND ${canViewProfileDetailsSql('u', 2)}`,
    [targetUserId, viewerId]
  );

  const itemsResult = await query(
    `SELECT
       u.id::text AS "id",
       u.username,
       u.display_name AS "displayName",
       u.headline,
       u.initials,
       u.avatar_color AS "avatarColor",
       u.avatar,
       u.platform_role AS "platformRole",
       EXISTS (
         SELECT 1
         FROM user_followers vf
         WHERE vf.follower_id = $2 AND vf.following_id = u.id
       ) AS "isFollowing"
     FROM user_followers f
     JOIN users u ON u.id = f.following_id
     WHERE f.follower_id = $1
       AND u.account_status = 'active'
       AND ${canViewProfileDetailsSql('u', 2)}
     ORDER BY u.created_at DESC, u.id ASC
     LIMIT $3 OFFSET $4`,
    [targetUserId, viewerId, limit, offset]
  );

  return {
    items: itemsResult.rows,
    total: countResult.rows[0]?.total ?? 0,
  };
};