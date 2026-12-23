import { getGuestPreviewSeconds, issueGuestPreviewToken } from '../middleware/guestPreview.js';
import { query } from '../db/client.js';
import { accessibleContentSql, canViewProfileDetailsSql } from '../repositories/contentAccess.js';
import { areDemoAccountsEnabled, getSeedPassword } from '../config/demoAccounts.js';

const demoUsernames = ['shubham', 'jamie', 'alicia', 'devon', 'sarah', 'chloe', 'rahul'];
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const parsePage = (value, fallback, maximum) => Math.min(
  maximum,
  Math.max(1, Number.parseInt(value, 10) || fallback)
);

export const getDemoAccounts = async (_req, res, next) => {
  try {
    if (!areDemoAccountsEnabled()) return res.json({ enabled: false, accounts: [] });
    const users = await query(
      `SELECT id::text AS id, username, email, platform_role AS "platformRole"
       FROM users
       WHERE username = ANY($1::text[]) AND account_status = 'active'
       ORDER BY username`,
      [demoUsernames]
    );
    const roles = await query(
      `SELECT cm.user_id::text AS "userId", c.name AS "circleName",
              CASE WHEN c.owner_id = cm.user_id THEN 'owner' ELSE cm.role END AS role
       FROM circle_memberships cm
       JOIN circles c ON c.id = cm.circle_id
       WHERE cm.user_id = ANY($1::uuid[]) AND cm.status = 'active'
         AND c.status = 'active'
       UNION
       SELECT c.owner_id::text AS "userId", c.name AS "circleName", 'owner' AS role
       FROM circles c
       WHERE c.owner_id = ANY($1::uuid[]) AND c.status = 'active'`,
      [users.rows.map((user) => user.id)]
    );
    const rolesByUser = new Map();
    for (const role of roles.rows) {
      if (!['owner', 'admin', 'moderator'].includes(role.role)) continue;
      const current = rolesByUser.get(role.userId) || [];
      current.push({ circleName: role.circleName, role: role.role });
      rolesByUser.set(role.userId, current);
    }
    const accounts = users.rows.map((user) => ({
      username: user.username,
      email: user.email,
      password: getSeedPassword(),
      platformRole: user.platformRole || 'user',
      circleRoles: rolesByUser.get(user.id) || [],
    }));
    res.json({ enabled: true, accounts });
  } catch (err) {
    next(err);
  }
};

export const getPreviewSession = async (req, res) => {
  const guestToken = req.headers['x-guest-preview-token'];
  const maxSeconds = getGuestPreviewSeconds();
  if (!guestToken) {
    return res.json({
      token: issueGuestPreviewToken(),
      maxSeconds,
      remainingSeconds: maxSeconds,
      isExpired: false,
    });
  }
  return res.json({
    token: guestToken,
    maxSeconds,
    remainingSeconds: req.guestSession?.remainingSeconds ?? maxSeconds,
    isExpired: (req.guestSession?.remainingSeconds ?? maxSeconds) <= 0,
  });
};

export const getPublicDiscover = async (req, res, next) => {
  try {
    const page = parsePage(req.query.page, 1, Number.MAX_SAFE_INTEGER);
    const limit = parsePage(req.query.limit, 10, 20);
    const offset = (page - 1) * limit;
    const viewerId = req.user?.id ?? null;
    const [posts, discussions, knowledge] = await Promise.all([
      query(
        `SELECT p.id::text AS "id",
                COALESCE(p.author_name, u.display_name) AS "authorName",
                COALESCE(p.author_initials, u.initials) AS "authorInitials",
                COALESCE(p.author_color, u.avatar_color) AS "authorColor",
                p.title, p.body, p.tags, p.image_url AS "imageUrl",
                p.like_count AS "likeCount", p.comment_count AS "commentCount",
                p.comment_count AS "commentsCount", p.created_at AS "createdAt"
         FROM posts p JOIN users u ON u.id = p.author_id
         WHERE p.status = 'published' AND ${accessibleContentSql('p', 1)}
         ORDER BY p.created_at DESC LIMIT $2 OFFSET $3`,
        [viewerId, limit, offset]
      ),
      query(
        `SELECT d.id::text AS "id",
                COALESCE(d.author_name, u.display_name) AS "authorName",
                COALESCE(d.author_initials, u.initials) AS "authorInitials",
                COALESCE(d.author_color, u.avatar_color) AS "authorColor",
                d.title, d.body, d.category, d.tags, d.votes,
                d.comments_count AS "commentsCount",
                d.contributors_count AS "contributorsCount",
                d.status, d.created_at AS "createdAt"
         FROM discussions d JOIN users u ON u.id = d.author_id
         WHERE d.status NOT IN ('removed', 'closed')
           AND ${accessibleContentSql('d', 1)}
         ORDER BY d.votes DESC, d.created_at DESC LIMIT $2 OFFSET $3`,
        [viewerId, limit, offset]
      ),
      query(
        `SELECT k.id::text AS "id",
                COALESCE(k.author_name, u.display_name) AS "authorName",
                COALESCE(k.author_initials, u.initials) AS "authorInitials",
                COALESCE(k.author_color, u.avatar_color) AS "authorColor",
                k.title, COALESCE(NULLIF(k.summary, ''), LEFT(k.content, 160)) AS excerpt,
                k.category, k.tags, k.reading_time_minutes AS "readTimeMinutes",
                k.helpful_votes AS "helpfulVotes", k.save_count AS "saveCount",
                k.created_at AS "createdAt"
         FROM knowledge_articles k JOIN users u ON u.id = k.author_id
         WHERE k.status = 'published' AND ${accessibleContentSql('k', 1)}
         ORDER BY k.created_at DESC LIMIT $2 OFFSET $3`,
        [viewerId, limit, offset]
      ),
    ]);
    res.json({
      posts: posts.rows,
      discussions: discussions.rows,
      knowledge: knowledge.rows,
      page,
      limit,
      remainingGuestSeconds: req.guestSession?.remainingSeconds ?? null,
    });
  } catch (err) {
    next(err);
  }
};

export const getPublicPostById = async (req, res, next) => {
  try {
    if (!uuidPattern.test(req.params.postId)) {
      return res.status(404).json({ error: 'Post not found or unavailable' });
    }
    const result = await query(
      `SELECT p.id::text AS "id",
              COALESCE(p.author_name, u.display_name) AS "authorName",
              COALESCE(p.author_initials, u.initials) AS "authorInitials",
              COALESCE(p.author_color, u.avatar_color) AS "authorColor",
              p.title, p.body, p.tags, p.image_url AS "imageUrl",
              p.like_count AS "likeCount", p.comment_count AS "commentCount",
              p.comment_count AS "commentsCount", p.created_at AS "createdAt"
       FROM posts p JOIN users u ON u.id = p.author_id
       WHERE p.id = $1 AND p.status = 'published'
         AND ${accessibleContentSql('p', 2)}`,
      [req.params.postId, req.user?.id ?? null]
    );
    if (!result.rows[0]) return res.status(404).json({ error: 'Post not found or unavailable' });
    res.json({ post: result.rows[0] });
  } catch (err) {
    next(err);
  }
};

export const getPublicDiscussionById = async (req, res, next) => {
  try {
    const { discussionId } = req.params;
    if (!uuidPattern.test(discussionId)) return res.status(404).json({ error: 'Discussion not found' });
    const discussionResult = await query(
      `SELECT d.id::text AS "id",
              d.author_id::text AS "authorId",
              COALESCE(d.author_name, u.display_name) AS "authorName",
              COALESCE(d.author_initials, u.initials) AS "authorInitials",
              COALESCE(d.author_color, u.avatar_color) AS "authorColor",
              d.circle_id::text AS "circleId", d.title, d.body, d.image_url AS "imageUrl",
              d.category, d.tags, d.visibility, d.status, d.votes,
              d.comments_count AS "commentsCount", d.contributors_count AS "contributorsCount",
              d.created_at AS "createdAt", d.updated_at AS "updatedAt"
       FROM discussions d JOIN users u ON u.id = d.author_id
       WHERE d.id = $1 AND d.status NOT IN ('removed', 'closed')
         AND ${accessibleContentSql('d', 2)}`,
      [discussionId, req.user?.id ?? null]
    );
    const discussion = discussionResult.rows[0];
    if (!discussion) return res.status(404).json({ error: 'Discussion not found' });
    const contributionResult = await query(
      `SELECT dc.id::text AS "id",
              dc.author_id::text AS "authorId",
              COALESCE(dc.author_name, u.display_name) AS "authorName",
              COALESCE(dc.author_initials, u.initials) AS "authorInitials",
              COALESCE(dc.author_color, u.avatar_color) AS "authorColor",
              dc.body, dc.votes, dc.created_at AS "createdAt"
       FROM discussion_contributions dc
       JOIN users u ON u.id = dc.author_id
       WHERE dc.discussion_id = $1 AND dc.status = 'active'
       ORDER BY dc.votes DESC, dc.created_at ASC`,
      [discussionId]
    );
    const contributions = contributionResult.rows;
    const distinctContributors = new Set(contributions.map((item) => item.authorId)).size;
    res.json({
      discussion: {
        ...discussion,
        votes: discussion.votes || 0,
        commentsCount: contributions.length,
        contributorsCount: distinctContributors,
      },
      contributions,
      totalContributions: contributions.length,
      distinctContributors,
    });
  } catch (err) {
    next(err);
  }
};

export const getPublicKnowledgeById = async (req, res, next) => {
  try {
    const { articleId } = req.params;
    if (!uuidPattern.test(articleId)) {
      return res.status(404).json({ error: 'Knowledge article not found or unpublished' });
    }
    const result = await query(
      `SELECT k.id::text AS "id",
              COALESCE(k.author_name, u.display_name) AS "authorName",
              COALESCE(k.author_initials, u.initials) AS "authorInitials",
              COALESCE(k.author_color, u.avatar_color) AS "authorColor",
              k.title, COALESCE(NULLIF(k.summary, ''), LEFT(k.content, 160)) AS excerpt,
              k.body, k.category, k.tags,
              k.reading_time_minutes AS "readTimeMinutes",
              k.external_references AS "references",
              k.helpful_votes AS "helpfulVotes", k.save_count AS "saveCount",
              k.created_at AS "createdAt"
       FROM knowledge_articles k JOIN users u ON u.id = k.author_id
       WHERE k.id = $1 AND k.status = 'published'
         AND ${accessibleContentSql('k', 2)}`,
      [articleId, req.user?.id ?? null]
    );
    if (!result.rows[0]) {
      return res.status(404).json({ error: 'Knowledge article not found or unpublished' });
    }
    res.json({ article: result.rows[0] });
  } catch (err) {
    next(err);
  }
};

export const getPublicUserByUsername = async (req, res, next) => {
  try {
    const username = req.params.username.toLowerCase().trim();
    const users = await query(
      `SELECT u.id::text AS "id", u.username,
              u.display_name AS "displayName",
              CASE WHEN ${canViewProfileDetailsSql('u', 2)} THEN u.headline ELSE NULL END AS headline,
              CASE WHEN ${canViewProfileDetailsSql('u', 2)} THEN u.bio ELSE NULL END AS bio,
              u.initials,
              u.avatar_color AS "avatarColor", u.avatar, u.platform_role AS "platformRole",
              u.followers_count AS "followersCount", u.following_count AS "followingCount",
              u.created_at AS "createdAt"
       FROM users u WHERE lower(u.username) = $1 LIMIT 1`,
      [username, req.user?.id ?? null]
    );
    const user = users.rows[0];
    if (!user) return res.status(404).json({ error: 'User not found' });
    const posts = await query(
      `SELECT p.id::text AS "id", p.title, p.body, p.tags,
              p.like_count AS "likeCount", p.comment_count AS "commentsCount",
              p.created_at AS "createdAt"
       FROM posts p
       WHERE p.author_id = $1 AND p.status = 'published'
         AND ${accessibleContentSql('p', 2)}
       ORDER BY p.created_at DESC LIMIT 10`,
      [user.id, req.user?.id ?? null]
    );
    res.json({ user, posts: posts.rows });
  } catch (err) {
    next(err);
  }
};

export const getPublicCircle = async (req, res, next) => {
  try {
    const slugOrId = req.params.slugOrId;
    const id = uuidPattern.test(slugOrId) ? slugOrId : null;
    const result = await query(
      `SELECT c.id::text AS "id", c.name, c.slug,
              c.description, c.icon, c.category, c.members_count AS "membersCount",
              c.avatar, c.cover_image AS "coverImage", c.created_at AS "createdAt"
       FROM circles c
       WHERE c.visibility = 'public' AND c.status = 'active'
         AND (c.slug = $1 OR c.id = $2::uuid)
       LIMIT 1`,
      [slugOrId, id]
    );
    if (!result.rows[0]) return res.status(404).json({ error: 'Circle not found or is private' });
    res.json({ circle: result.rows[0] });
  } catch (err) {
    next(err);
  }
};
