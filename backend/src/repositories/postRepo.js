import { query, withTransaction } from '../db/client.js';
import { accessibleContentSql, authorizeCircleContentSql, canViewProfileDetailsSql } from './contentAccess.js';
import {
  migratedReplyContributionJoinSql,
  migratedReplyIsInactiveSql,
} from './migratedReplyPrivacy.js';

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const postColumns = (viewerParam) => `
  p.id::text AS "id",
  p.author_id::text AS "authorId",
  COALESCE(p.author_name, u.display_name) AS "authorName",
  COALESCE(p.author_initials, u.initials) AS "authorInitials",
  COALESCE(p.author_color, u.avatar_color) AS "authorColor",
  u.avatar AS "authorAvatar", u.username AS "authorUsername",
  CASE WHEN ${canViewProfileDetailsSql('u', viewerParam)} THEN u.headline ELSE NULL END AS "authorHeadline",
  p.circle_id::text AS "circleId", COALESCE(p.circle_name, c.name) AS "circleName",
  p.title, p.body, p.image_url AS "imageUrl", p.tags, p.visibility, p.status,
  p.like_count AS "likeCount", p.comment_count AS "commentCount",
  p.save_count AS "saveCount", p.converted_to_discussion_id::text AS "convertedToDiscussionId",
  p.converted_at AS "convertedAt", p.created_at AS "createdAt", p.updated_at AS "updatedAt"`;

const replyColumns = (viewerParam) => `
  r.id::text AS "id",
  r.post_id::text AS "postId", r.parent_reply_id::text AS "parentReplyId",
  CASE WHEN ${migratedReplyIsInactiveSql('r', 'linked_dc')} THEN NULL ELSE r.author_id::text END AS "authorId",
  CASE WHEN ${migratedReplyIsInactiveSql('r', 'linked_dc')} THEN NULL
       ELSE COALESCE(r.author_name, u.display_name) END AS "authorName",
  CASE WHEN ${migratedReplyIsInactiveSql('r', 'linked_dc')} THEN NULL
       ELSE COALESCE(r.author_initials, u.initials) END AS "authorInitials",
  CASE WHEN ${migratedReplyIsInactiveSql('r', 'linked_dc')} THEN NULL
       ELSE COALESCE(r.author_color, u.avatar_color) END AS "authorColor",
  CASE WHEN ${migratedReplyIsInactiveSql('r', 'linked_dc')}
       THEN 'Earlier contribution removed' ELSE r.body END AS body,
  r.migrated_to_contribution_id::text AS "migratedToContributionId",
  r.created_at AS "createdAt", r.updated_at AS "updatedAt",
  CASE WHEN ${migratedReplyIsInactiveSql('r', 'linked_dc')} THEN NULL ELSE u.avatar END AS "authorAvatar",
  CASE WHEN ${migratedReplyIsInactiveSql('r', 'linked_dc')} THEN NULL ELSE u.username END AS "authorUsername",
  CASE WHEN ${migratedReplyIsInactiveSql('r', 'linked_dc')} THEN NULL
       WHEN ${canViewProfileDetailsSql('u', viewerParam)} THEN u.headline ELSE NULL END AS "authorHeadline"`;

const assertUuid = (id) => typeof id === 'string' && uuidPattern.test(id);

const loadPost = async (postId, viewerId, { publishedOnly = false } = {}) => {
  if (!assertUuid(postId)) return null;
  const result = await query(
    `SELECT ${postColumns(2)},
            GREATEST(p.like_count, (
              SELECT COUNT(*)::int FROM post_likes pl WHERE pl.post_id = p.id
            )) AS "likeCount",
            (SELECT COUNT(*)::int FROM post_replies r WHERE r.post_id = p.id) AS "commentCount",
            COALESCE((
              SELECT array_agg(pl.user_id::text ORDER BY pl.created_at)
              FROM post_likes pl WHERE pl.post_id = p.id
            ), ARRAY[]::text[]) AS likes,
            EXISTS (
              SELECT 1 FROM post_likes pl
              WHERE pl.post_id = p.id AND pl.user_id = $2
            ) AS "hasLiked",
            EXISTS (
              SELECT 1 FROM saves s
              WHERE s.user_id = $2 AND s.item_type = 'post' AND s.item_id = p.id
            ) AS "isSaved"
     FROM posts p
     JOIN users u ON u.id = p.author_id
     LEFT JOIN circles c ON c.id = p.circle_id
     WHERE p.id = $1
       AND ($3::boolean = FALSE OR p.status = 'published')
       AND ${accessibleContentSql('p', 2)}`,
    [postId, viewerId, publishedOnly]
  );
  const post = result.rows[0];
  if (!post) return null;
  post.likedBy = post.likes;
  post.isLiked = post.hasLiked;
  post.commentsCount = post.commentCount;
  return post;
};

export const getAccessiblePost = loadPost;

export const getPosts = async ({
  viewerId,
  followingIds = null,
  tag = null,
  circleName = null,
  mode = 'latest',
  limit = 20,
  offset = 0,
}) => {
  const params = [viewerId];
  const filters = [`p.status = 'published'`, accessibleContentSql('p', 1)];
  if (tag) {
    params.push([tag]);
    filters.push(`p.tags @> $${params.length}::text[]`);
  }
  if (circleName) {
    params.push(circleName);
    filters.push(`c.name = $${params.length}`);
  }
  if (followingIds) {
    params.push(followingIds);
    filters.push(`p.author_id = ANY($${params.length}::uuid[])`);
  }

  const orderBy = mode === 'trending'
    ? 'p.like_count DESC, p.comment_count DESC, p.created_at DESC'
    : mode === 'for-you' || mode === 'for you'
      ? 'p.like_count DESC, p.created_at DESC'
      : 'p.created_at DESC';
  params.push(limit, offset);
  const result = await query(
    `SELECT ${postColumns(1)},
            GREATEST(p.like_count, (
              SELECT COUNT(*)::int FROM post_likes pl WHERE pl.post_id = p.id
            )) AS "likeCount",
            (SELECT COUNT(*)::int FROM post_replies r WHERE r.post_id = p.id) AS "commentCount",
            EXISTS (
              SELECT 1 FROM post_likes pl
              WHERE pl.post_id = p.id AND pl.user_id = $1
            ) AS "hasLiked"
     FROM posts p
     JOIN users u ON u.id = p.author_id
     LEFT JOIN circles c ON c.id = p.circle_id
     WHERE ${filters.join('\n AND ')}
     ORDER BY ${orderBy}
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );
  return result.rows.map((post) => ({
    ...post,
    hasLiked: Boolean(post.hasLiked),
    isLiked: Boolean(post.hasLiked),
    commentsCount: post.commentCount,
  }));
};

export const getPostDetail = async (postId, viewerId) => {
  const post = await loadPost(postId, viewerId, { publishedOnly: true });
  if (!post) return null;
  const [replyResult, discussionResult] = await Promise.all([
    query(
      `SELECT ${replyColumns(2)}
       FROM post_replies r JOIN users u ON u.id = r.author_id
       ${migratedReplyContributionJoinSql('r', 'linked_dc')}
       WHERE r.post_id = $1
       ORDER BY r.created_at ASC, r.id ASC`,
      [postId, viewerId ?? null]
    ),
    post.convertedToDiscussionId
      ? query(
        `SELECT id::text AS "id", title, comments_count AS "commentsCount",
                contributors_count AS "contributorsCount", votes, status, category
         FROM discussions WHERE id = $1`,
        [post.convertedToDiscussionId]
      )
      : Promise.resolve({ rows: [] }),
  ]);
  const replies = replyResult.rows;
  return {
    post: {
      ...post,
      isSaved: Boolean(post.isSaved),
      saved: Boolean(post.isSaved),
      hasLiked: Boolean(post.hasLiked),
      isLiked: Boolean(post.hasLiked),
      likeCount: Math.max(post.likeCount || 0, post.likes.length),
      commentCount: replies.length,
      commentsCount: replies.length,
      convertedDiscussion: discussionResult.rows[0] ?? null,
    },
    replies: replies.map((reply) => ({
      ...reply,
      authorAvatar: reply.authorAvatar || '',
      authorUsername: reply.authorUsername || '',
      authorHeadline: reply.authorHeadline ?? null,
    })),
  };
};

const authorizeAndLoadCircle = async ({ circleId, userId, visibility }) =>
  authorizeCircleContentSql({ circleId, userId, contentType: 'post', visibility });

export const createPost = async ({ user, body, title, tags, imageUrl, circleId, visibility }) => {
  const cleanBody = typeof body === 'string' ? body.trim() : '';
  if (!cleanBody) return { error: 'Post content is required', status: 400 };
  const circleAccess = await authorizeAndLoadCircle({
    circleId,
    userId: user.id,
    visibility,
  });
  if (circleAccess.error) return circleAccess;
  const result = await query(
    `INSERT INTO posts (
       author_id, author_name, author_initials, author_color, circle_id, circle_name,
       title, body, image_url, tags, visibility
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
     RETURNING id::text AS "id", author_id::text AS "authorId",
               title, body, image_url AS "imageUrl", tags, visibility, status,
               0 AS "likeCount", 0 AS "commentCount", NOW() AS "createdAt", NOW() AS "updatedAt"`,
    [
      user.id,
      user.displayName,
      user.initials,
      user.avatarColor,
      circleAccess.circle?.id ?? null,
      circleAccess.circle?.name ?? null,
      typeof title === 'string' ? title : '',
      cleanBody,
      typeof imageUrl === 'string' ? imageUrl : '',
      Array.isArray(tags) ? tags : ['#OrvexaCommunity'],
      circleAccess.visibility,
    ]
  );
  return { post: result.rows[0] };
};

export const togglePostLike = async (postId, userId) => {
  if (!await loadPost(postId, userId)) return null;
  return withTransaction(async (client) => {
    await client.query('SELECT id FROM posts WHERE id = $1 FOR UPDATE', [postId]);
    const removed = await client.query(
      'DELETE FROM post_likes WHERE post_id = $1 AND user_id = $2 RETURNING post_id',
      [postId, userId]
    );
    const hasLiked = removed.rowCount === 0;
    if (hasLiked) {
      await client.query(
        'INSERT INTO post_likes (post_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [postId, userId]
      );
    }
    const countResult = await client.query(
      'SELECT COUNT(*)::int AS count FROM post_likes WHERE post_id = $1',
      [postId]
    );
    const likeCount = countResult.rows[0].count;
    await client.query(
      'UPDATE posts SET like_count = $2, updated_at = NOW() WHERE id = $1',
      [postId, likeCount]
    );
    return { likeCount, hasLiked, isLiked: hasLiked };
  });
};

export const getPostReplies = async (postId, viewerId) => {
  if (!await loadPost(postId, viewerId)) return null;
  const result = await query(
    `SELECT ${replyColumns(2)}
     FROM post_replies r JOIN users u ON u.id = r.author_id
     ${migratedReplyContributionJoinSql('r', 'linked_dc')}
     WHERE r.post_id = $1
     ORDER BY r.created_at ASC, r.id ASC`,
    [postId, viewerId ?? null]
  );
  return { replies: result.rows, replyCount: result.rowCount };
};

export const addPostReply = async ({ postId, user, body, parentReplyId }) =>
  withTransaction(async (client) => {
    if (!assertUuid(postId)) return { error: 'Post not found', status: 404 };
    const postResult = await client.query(
      `SELECT p.id::text AS id, p.author_id::text AS "authorId", p.title,
              p.converted_to_discussion_id::text AS "convertedToDiscussionId"
       FROM posts p
       WHERE p.id = $1 AND ${accessibleContentSql('p', 2)}
       FOR UPDATE OF p`,
      [postId, user.id]
    );
    const post = postResult.rows[0];
    if (!post) return { error: 'Post not found', status: 404 };
    if (post.convertedToDiscussionId) {
      return {
        error: 'This conversation has been moved to a Discussion. Please post your reply in the linked Discussion.',
        code: 'POST_CONVERTED_TO_DISCUSSION',
        discussionId: post.convertedToDiscussionId,
        status: 409,
      };
    }
    const cleanBody = typeof body === 'string' ? body.trim() : '';
    if (!cleanBody) return { error: 'Reply content is required', status: 400 };
    let parent = null;
    if (parentReplyId) {
      if (!assertUuid(parentReplyId)) return { error: 'Reply not found', status: 404 };
      const parentResult = await client.query(
        `SELECT id::text AS id, author_id::text AS "authorId"
         FROM post_replies WHERE id = $1 AND post_id = $2`,
        [parentReplyId, postId]
      );
      parent = parentResult.rows[0];
      if (!parent) return { error: 'Reply not found', status: 404 };
    }
    const inserted = await client.query(
      `INSERT INTO post_replies (
         post_id, parent_reply_id, author_id, author_name, author_initials, author_color, body
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id::text AS id`,
      [
        postId,
        parent?.id ?? null,
        user.id,
        user.displayName,
        user.initials,
        user.avatarColor,
        cleanBody,
      ]
    );
    const replyId = inserted.rows[0].id;
    const countResult = await client.query(
      'SELECT COUNT(*)::int AS count FROM post_replies WHERE post_id = $1',
      [postId]
    );
    const replyCount = countResult.rows[0].count;
    await client.query(
      'UPDATE posts SET comment_count = $2, updated_at = NOW() WHERE id = $1',
      [postId, replyCount]
    );

    const recipientIds = [...new Set([post.authorId, parent?.authorId].filter((id) => id && id !== user.id))];
    if (recipientIds.length) {
      await client.query(
        `INSERT INTO notifications (
           recipient_id, actor_id, actor_name, actor_initials, actor_color,
           type, title, target_type, target_id
         )
         SELECT recipient.id, $2, $3, $4, $5, 'comment',
                CASE WHEN $6::uuid IS NOT NULL AND recipient.id = $6::uuid
                  THEN 'replied to your reply on "' || COALESCE(NULLIF($7, ''), 'your post') || '"'
                  WHEN $6::uuid IS NOT NULL
                  THEN 'replied to a reply on "' || COALESCE(NULLIF($7, ''), 'your post') || '"'
                  ELSE 'replied to your post "' || COALESCE(NULLIF($7, ''), 'Untitled post') || '"'
                END,
                'post', $8
         FROM users recipient
         WHERE recipient.id = ANY($1::uuid[])
           AND recipient.notification_preferences->>'replies' IS DISTINCT FROM 'false'`,
        [
          recipientIds,
          user.id,
          user.displayName,
          user.initials,
          user.avatarColor,
          parent?.authorId ?? null,
          post.title,
          postId,
        ]
      );
    }
    const replyResult = await client.query(
      `SELECT ${replyColumns(2)}
       FROM post_replies r JOIN users u ON u.id = r.author_id
       ${migratedReplyContributionJoinSql('r', 'linked_dc')}
       WHERE r.id = $1`,
      [replyId, user.id]
    );
    return {
      reply: replyResult.rows[0],
      replyCount,
      commentCount: replyCount,
    };
  });

export const togglePostSave = async (postId, userId) => {
  const post = await loadPost(postId, userId);
  if (!post) return null;
  return withTransaction(async (client) => {
    await client.query(
      'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
      [`${userId}:${postId}:post-save`]
    );
    const removed = await client.query(
      `DELETE FROM saves
       WHERE user_id = $1 AND item_type = 'post' AND item_id = $2
       RETURNING id`,
      [userId, postId]
    );
    if (removed.rowCount) {
      await client.query(
        'UPDATE posts SET save_count = GREATEST(save_count - 1, 0) WHERE id = $1',
        [postId]
      );
      return { saved: false };
    }
    await client.query(
      `INSERT INTO saves (user_id, item_type, item_id, title, description, author, metadata)
       VALUES ($1, 'post', $2, $3, $4, $5, $6::jsonb)
       ON CONFLICT (user_id, item_type, item_id) DO NOTHING`,
      [
        userId,
        postId,
        post.title || post.body.slice(0, 80) || 'Untitled post',
        post.body,
        post.authorName,
        JSON.stringify({
          circleName: post.circleName,
          tags: post.tags,
          imageUrl: post.imageUrl,
        }),
      ]
    );
    await client.query(
      'UPDATE posts SET save_count = save_count + 1 WHERE id = $1',
      [postId]
    );
    return { saved: true };
  });
};

export const updatePost = async (postId, userId, fields) => {
  if (!assertUuid(postId)) return { error: 'Post not found', status: 404 };
  if (fields.body !== undefined && (typeof fields.body !== 'string' || !fields.body.trim())) {
    return { error: 'Post content cannot be blank', status: 400 };
  }
  const current = await loadPost(postId, userId);
  if (!current) return { error: 'Post not found', status: 404 };
  if (current.authorId !== userId) return { error: 'Only the author can edit this post', status: 403 };
  const result = await query(
    `UPDATE posts
     SET title = CASE WHEN $3::boolean THEN $4 ELSE title END,
         body = CASE WHEN $5::boolean THEN $6 ELSE body END,
         image_url = CASE WHEN $7::boolean THEN $8 ELSE image_url END,
         tags = CASE WHEN $9::boolean THEN $10::text[] ELSE tags END,
         updated_at = NOW()
     WHERE id = $1 AND author_id = $2
     RETURNING id::text AS "id", author_id::text AS "authorId",
               $11::text AS "authorName", $12::text AS "authorInitials",
               $13::text AS "authorColor", circle_id::text AS "circleId",
               circle_name AS "circleName", title, body, image_url AS "imageUrl",
               tags, visibility, status, like_count AS "likeCount",
               comment_count AS "commentCount", save_count AS "saveCount",
               converted_to_discussion_id::text AS "convertedToDiscussionId",
               converted_at AS "convertedAt", created_at AS "createdAt", updated_at AS "updatedAt"`,
    [
      postId,
      userId,
      fields.title !== undefined,
      fields.title === undefined ? null : String(fields.title).trim(),
      fields.body !== undefined,
      fields.body === undefined ? null : String(fields.body).trim(),
      fields.imageUrl !== undefined,
      fields.imageUrl === undefined ? null : String(fields.imageUrl).trim(),
      Array.isArray(fields.tags),
      Array.isArray(fields.tags) ? fields.tags : null,
      current.authorName,
      current.authorInitials,
      current.authorColor,
    ]
  );
  return { post: result.rows[0] };
};

export const deletePost = async (postId, userId) => {
  if (!assertUuid(postId)) return { error: 'Post not found', status: 404 };
  const result = await query(
    `UPDATE posts SET status = 'deleted', updated_at = NOW()
     WHERE id = $1 AND author_id = $2
     RETURNING id`,
    [postId, userId]
  );
  if (!result.rowCount) {
    const existing = await loadPost(postId, userId);
    return existing
      ? { error: 'Only the author can delete this post', status: 403 }
      : { error: 'Post not found', status: 404 };
  }
  return { success: true, message: 'Post deleted successfully' };
};

export const moderateDeletePost = async ({ postId, actor, reason }) =>
  withTransaction(async (client) => {
    if (!assertUuid(postId)) return { error: 'Post not found', status: 404 };
    const result = await client.query(
      `SELECT id::text AS id, author_id::text AS "authorId", status::text AS "previousStatus"
       FROM posts WHERE id = $1 FOR UPDATE`,
      [postId]
    );
    if (!result.rows[0]) return { error: 'Post not found', status: 404 };
    const post = result.rows[0];
    await client.query(
      `UPDATE posts SET status = 'deleted', updated_at = NOW() WHERE id = $1`,
      [postId]
    );
    await client.query(
      `INSERT INTO notifications (
         recipient_id, actor_id, actor_name, actor_initials, actor_color,
         type, title, message, reason, target_type, target_id
       )
       SELECT $1, $2, $3, $4, $5, 'content_deleted',
              'Post removed by moderation', $6, $7, 'post', $8
       WHERE $1 IS NOT NULL`,
      [
        post.authorId,
        actor.id,
        actor.displayName || actor.username || 'Moderation Team',
        actor.initials || 'MOD',
        actor.avatarColor || '',
        reason || 'Your post was removed by moderation for violating community standards.',
        reason || 'Violating community guidelines',
        post.id,
      ]
    );
    await client.query(
      `INSERT INTO audit_logs (
         actor_id, actor_name, actor_role, action, target_type, target_id, reason, metadata
       ) VALUES ($1, $2, $3, 'content_deleted', 'post', $4, $5, $6::jsonb)`,
      [
        actor.id,
        actor.displayName || actor.username,
        actor.platformRole || actor.role,
        post.id,
        reason || 'Violating community guidelines',
        JSON.stringify({ previousStatus: post.previousStatus, newStatus: 'deleted' }),
      ]
    );
    return { success: true, message: 'Post deleted successfully' };
  });

export const convertPostToDiscussion = async ({
  postId,
  user,
  customTitle,
  customCategory,
}) =>
  withTransaction(async (client) => {
    if (!assertUuid(postId)) return { error: 'Post not found', status: 404 };
    const postResult = await client.query(
      `SELECT ${postColumns(2)}
       FROM posts p JOIN users u ON u.id = p.author_id
       LEFT JOIN circles c ON c.id = p.circle_id
       WHERE p.id = $1 AND ${accessibleContentSql('p', 2)}
       FOR UPDATE OF p`,
      [postId, user.id]
    );
    const post = postResult.rows[0];
    if (!post) return { error: 'Post not found', status: 404 };
    if (post.authorId !== user.id) {
      return { error: 'Only the author can convert this post to a discussion', status: 403 };
    }
    if (post.convertedToDiscussionId) {
      const existing = await client.query(
        `SELECT id::text AS "id", title, comments_count AS "commentsCount",
                contributors_count AS "contributorsCount", status
         FROM discussions WHERE id = $1`,
        [post.convertedToDiscussionId]
      );
      if (existing.rows[0]) {
        return {
          success: true,
          alreadyConverted: true,
          message: 'Post has already been converted to a Discussion',
          discussion: existing.rows[0],
          migratedContributionsCount: existing.rows[0].commentsCount || 0,
        };
      }
    }
    const bodySnippet = post.body.trim().replace(/\s+/g, ' ');
    const title = String(customTitle || '').trim() ||
      post.title?.trim() ||
      (bodySnippet.length > 80 ? `${bodySnippet.slice(0, 77)}...` : bodySnippet);
    const discussionResult = await client.query(
      `INSERT INTO discussions (
         author_id, author_name, author_initials, author_color, circle_id,
         title, body, image_url, category, tags, visibility, status,
         contributors_count, origin_post_id, origin_metadata
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'open', 1, $12, $13::jsonb)
       RETURNING id::text AS "id", title, body, category,
                 comments_count AS "commentsCount", contributors_count AS "contributorsCount",
                 votes, status, created_at AS "createdAt"`,
      [
        post.authorId,
        post.authorName,
        post.authorInitials,
        post.authorColor,
        post.circleId,
        title,
        post.body,
        post.imageUrl,
        customCategory || (post.circleName ? 'Community' : 'General'),
        post.tags || [],
        post.visibility,
        postId,
        JSON.stringify({
          postId,
          authorName: post.authorName,
          createdAt: post.createdAt,
        }),
      ]
    );
    const discussion = discussionResult.rows[0];
    const repliesResult = await client.query(
      `SELECT id::text AS id, parent_reply_id::text AS "parentReplyId",
              author_id::text AS "authorId", author_name AS "authorName",
              author_initials AS "authorInitials", author_color AS "authorColor",
              body, created_at AS "createdAt"
       FROM post_replies WHERE post_id = $1
       ORDER BY created_at ASC, id ASC`,
      [postId]
    );
    const replies = repliesResult.rows;
    const contributionByReply = new Map();
    const migratedAuthors = new Set([post.authorId]);
    const insertContribution = async (reply, parentContributionId) => {
      const inserted = await client.query(
        `INSERT INTO discussion_contributions (
           discussion_id, author_id, author_name, author_initials, author_color,
           parent_contribution_id, body, status, depth, origin_post_reply_id,
           is_migrated_from_post, created_at, updated_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'active', $8, $9, TRUE, $10, $10)
         RETURNING id::text AS id`,
        [
          discussion.id,
          reply.authorId,
          reply.authorName,
          reply.authorInitials,
          reply.authorColor,
          parentContributionId,
          reply.body,
          parentContributionId ? 1 : 0,
          reply.id,
          reply.createdAt,
        ]
      );
      const contributionId = inserted.rows[0].id;
      contributionByReply.set(reply.id, contributionId);
      migratedAuthors.add(reply.authorId);
      await client.query(
        'UPDATE post_replies SET migrated_to_contribution_id = $2 WHERE id = $1',
        [reply.id, contributionId]
      );
    };

    for (const reply of replies) {
      if (!reply.parentReplyId) await insertContribution(reply, null);
    }
    for (const reply of replies) {
      if (reply.parentReplyId) {
        await insertContribution(
          reply,
          contributionByReply.get(reply.parentReplyId) ?? null
        );
      }
    }
    await client.query(
      `UPDATE discussions
       SET comments_count = $2, contributors_count = $3, updated_at = NOW()
       WHERE id = $1`,
      [discussion.id, replies.length, migratedAuthors.size]
    );
    await client.query(
      `UPDATE posts
       SET converted_to_discussion_id = $2, converted_at = NOW(), updated_at = NOW()
       WHERE id = $1`,
      [postId, discussion.id]
    );
    return {
      success: true,
      message: 'Post successfully converted to Discussion',
      discussion: {
        ...discussion,
        commentsCount: replies.length,
        contributorsCount: migratedAuthors.size,
      },
      migratedContributionsCount: replies.length,
      contributorsCount: migratedAuthors.size,
    };
  });
