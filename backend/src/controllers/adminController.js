import { removeReportedComment } from '../repositories/commentModeration.js';
import { mediaUsage } from '../services/mediaStorage.js';
import { query, withTransaction } from '../db/client.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const isStaff = (user) => ['admin', 'moderator'].includes(user?.platformRole) || ['admin', 'moderator'].includes(user?.role);
const isAdmin = (user) => user?.platformRole === 'admin' || user?.role === 'admin';
const parsePage = (value, fallback, maximum) => Math.min(
  maximum,
  Math.max(1, Number.parseInt(value, 10) || fallback)
);
const reportSelect = `
  r.id::text AS "id",
  jsonb_build_object('id', u.id::text, 'displayName', u.display_name, 'username', u.username) AS "reporterId",
  COALESCE(NULLIF(u.display_name, ''), u.username, 'Member') AS "reporterName",
  r.target_type AS "targetType", r.circle_id::text AS "circleId",
  r.target_id::text AS "targetId", r.reason, r.details, r.status,
  r.action_taken AS "actionTaken", r.moderator_id::text AS "moderatorId",
  r.created_at AS "createdAt", r.updated_at AS "updatedAt",
  CASE r.target_type
    WHEN 'post_reply' THEN (SELECT post_id::text FROM post_replies WHERE id = r.target_id)
    WHEN 'knowledge_comment' THEN (SELECT article_id::text FROM knowledge_comments WHERE id = r.target_id)
    WHEN 'contribution' THEN (SELECT discussion_id::text FROM discussion_contributions WHERE id = r.target_id)
    WHEN 'message' THEN (SELECT conversation_id::text FROM messages WHERE id = r.target_id)
    ELSE NULL
  END AS "targetParentId"`;

const contentRemoval = {
  post: { table: 'posts', status: 'deleted', label: 'post', author: 'author_id' },
  discussion: { table: 'discussions', status: 'removed', label: 'discussion', author: 'author_id' },
  knowledge: { table: 'knowledge_articles', status: 'archived', label: 'Knowledge article', author: 'author_id' },
  message: { table: 'messages', status: 'removed', label: 'message', author: 'sender_id' },
};

const removeGlobalReportedContent = async (client, report, actor, reason) => {
  if (['post_reply', 'knowledge_comment', 'contribution'].includes(report.targetType)) {
    return removeReportedComment(client, report, actor, reason, null);
  }
  const config = contentRemoval[report.targetType];
  if (!config) {
    return { error: `Reported ${report.targetType} content cannot be removed from this queue.`, status: 400 };
  }
  let content;
  let conversationId = null;
  if (report.targetType === 'message') {
    const result = await client.query(
      `SELECT m.sender_id::text AS "authorId", m.moderation_status AS "previousStatus",
              c.circle_id::text AS "circleId", c.id::text AS "conversationId",
              c.last_message_id::text AS "lastMessageId", c.created_at AS "conversationCreatedAt"
       FROM messages m
       JOIN conversations c ON c.id = m.conversation_id
       WHERE m.id = $1 AND c.type = 'direct'
       FOR UPDATE OF m, c`,
      [report.targetId]
    );
    content = result.rows[0];
    conversationId = content?.conversationId;
  } else {
    const result = await client.query(
      `SELECT author_id::text AS "authorId", circle_id::text AS "circleId",
              status AS "previousStatus"
       FROM ${config.table} WHERE id = $1 FOR UPDATE`,
      [report.targetId]
    );
    content = result.rows[0];
    if (report.targetType === 'knowledge' && !content?.circleId) {
      const origin = await client.query(
        'SELECT origin_circle_id::text AS id FROM knowledge_articles WHERE id = $1',
        [report.targetId]
      );
      if (content) content.circleId = origin.rows[0]?.id ?? null;
    }
  }
  if (!content) return { error: 'Reported content was not found.', status: 404 };
  if (content.circleId) {
    return { error: 'Circle content must be moderated by that Circle’s staff.', status: 403 };
  }

  if (report.targetType === 'message') {
    await client.query(
      `UPDATE messages SET moderation_status = 'removed', deleted_at = NOW(),
              deleted_by = $2, updated_at = NOW() WHERE id = $1`,
      [report.targetId, actor.id]
    );
    if (content.lastMessageId === report.targetId) {
      const latestResult = await client.query(
        `SELECT id, body, sender_id, created_at
         FROM messages
         WHERE conversation_id = $1 AND moderation_status = 'active'
         ORDER BY created_at DESC, id DESC LIMIT 1`,
        [conversationId]
      );
      const latest = latestResult.rows[0];
      await client.query(
        `UPDATE conversations SET last_message = $2, last_message_id = $3,
                last_message_sender_id = $4, last_message_at = COALESCE($5, $6),
                updated_at = NOW()
         WHERE id = $1`,
        [
          conversationId, latest?.body || '', latest?.id ?? null,
          latest?.sender_id ?? null, latest?.created_at ?? null,
          content.conversationCreatedAt,
        ]
      );
    }
  } else {
    await client.query(
      `UPDATE ${config.table} SET status = $2, updated_at = NOW() WHERE id = $1`,
      [report.targetId, config.status]
    );
  }
  if (!content.authorId) return { error: 'The author of the reported content could not be identified.', status: 409 };
  if (content.authorId !== actor.id) {
    await client.query(
      `INSERT INTO notifications (
         recipient_id, actor_id, actor_name, actor_initials, actor_color,
         type, title, message, reason, target_type, target_id
       ) VALUES ($1, $2, $3, $4, $5, 'content_deleted', $6, $7, $7, $8, $9)`,
      [
        content.authorId, actor.id,
        actor.displayName || actor.username || 'Moderation Team',
        actor.initials || 'MOD', actor.avatarColor || 'purple',
        `${config.label} removed by moderation`, reason,
        report.targetType, report.targetId,
      ]
    );
  }
  return {
    previousStatus: content.previousStatus || 'active',
    newStatus: config.status,
    authorId: content.authorId,
  };
};

export const getAdminOverview = async (req, res, next) => {
  try {
    if (!isStaff(req.user)) return res.status(403).json({ error: 'Admin access required' });
    const [counts, reports, audit, activity] = await Promise.all([
      query(
        `SELECT
           (SELECT COUNT(*)::int FROM users) AS users,
           (SELECT COUNT(*)::int FROM posts WHERE status = 'published') AS posts,
           (SELECT COUNT(*)::int FROM discussions WHERE status = 'open') AS discussions,
           (SELECT COUNT(*)::int FROM knowledge_articles WHERE status = 'published') AS knowledge,
           (SELECT COUNT(*)::int FROM circles) AS circles,
           (SELECT COUNT(*)::int FROM reports WHERE circle_id IS NULL AND status = 'pending') AS "pendingReports"`
      ),
      query(
        `SELECT ${reportSelect}
         FROM reports r JOIN users u ON u.id = r.reporter_id
         WHERE r.circle_id IS NULL
         ORDER BY r.created_at DESC LIMIT 10`
      ),
      query(
        `SELECT id::text AS "id", actor_id::text AS "actorId",
                actor_name AS "actorName", actor_role AS "actorRole",
                action, target_type AS "targetType", target_id::text AS "targetId",
                reason, metadata, created_at AS "createdAt"
         FROM audit_logs ORDER BY created_at DESC LIMIT 10`
      ),
      query(
        `WITH days AS (
           SELECT generate_series(date_trunc('day', NOW()) - INTERVAL '29 days',
                                  date_trunc('day', NOW()), INTERVAL '1 day') AS day
         ), user_days AS (
           SELECT created_at::date AS day, COUNT(*)::int AS count FROM users
           WHERE created_at >= date_trunc('day', NOW()) - INTERVAL '29 days' GROUP BY 1
         ), post_days AS (
           SELECT created_at::date AS day, COUNT(*)::int AS count FROM posts
           WHERE created_at >= date_trunc('day', NOW()) - INTERVAL '29 days' AND status = 'published' GROUP BY 1
         ), discussion_days AS (
           SELECT created_at::date AS day, COUNT(*)::int AS count FROM discussions
           WHERE created_at >= date_trunc('day', NOW()) - INTERVAL '29 days' AND status = 'open' GROUP BY 1
         ), knowledge_days AS (
           SELECT created_at::date AS day, COUNT(*)::int AS count FROM knowledge_articles
           WHERE created_at >= date_trunc('day', NOW()) - INTERVAL '29 days' AND status = 'published' GROUP BY 1
         )
         SELECT days.day::date::text AS date,
           COALESCE(user_days.count, 0) AS users,
           COALESCE(post_days.count, 0) AS posts,
           COALESCE(discussion_days.count, 0) AS discussions,
           COALESCE(knowledge_days.count, 0) AS knowledge,
           COALESCE(post_days.count, 0) + COALESCE(discussion_days.count, 0) + COALESCE(knowledge_days.count, 0) AS total
         FROM days
         LEFT JOIN user_days ON user_days.day = days.day::date
         LEFT JOIN post_days ON post_days.day = days.day::date
         LEFT JOIN discussion_days ON discussion_days.day = days.day::date
         LEFT JOIN knowledge_days ON knowledge_days.day = days.day::date
         ORDER BY days.day`
      ),
    ]);
    const stats = counts.rows[0];
    res.json({
      stats,
      users: stats.users,
      posts: stats.posts,
      discussions: stats.discussions,
      knowledge: stats.knowledge,
      circles: stats.circles,
      reports: stats.pendingReports,
      recentReports: reports.rows,
      recentAudit: audit.rows,
      analytics: { daily: activity.rows },
    });
  } catch (err) {
    next(err);
  }
};

export const getAdminReports = async (req, res, next) => {
  try {
    if (!isStaff(req.user)) return res.status(403).json({ error: 'Staff access required' });
    const page = parsePage(req.query.page, 1, Number.MAX_SAFE_INTEGER);
    const limit = parsePage(req.query.limit, 10, 100);
    const rawStatus = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const status = rawStatus && rawStatus !== 'all' ? rawStatus : null;
    if (status && !['pending', 'in_review', 'actioned', 'dismissed'].includes(status)) {
      return res.status(400).json({ error: 'Invalid report status filter' });
    }
    const [reports, totalResult] = await Promise.all([
      query(
        `SELECT ${reportSelect}
         FROM reports r JOIN users u ON u.id = r.reporter_id
         WHERE r.circle_id IS NULL AND ($1::text IS NULL OR r.status = $1)
         ORDER BY r.created_at DESC
         LIMIT $2 OFFSET $3`,
        [status, limit, (page - 1) * limit]
      ),
      query(
        `SELECT COUNT(*)::int AS total
         FROM reports r
         WHERE r.circle_id IS NULL AND ($1::text IS NULL OR r.status = $1)`,
        [status]
      ),
    ]);
    const total = totalResult.rows[0].total;
    res.json({
      reports: reports.rows,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    });
  } catch (err) {
    next(err);
  }
};

export const getAdminUsers = async (req, res, next) => {
  try {
    if (!isStaff(req.user)) return res.status(403).json({ error: 'Staff access required' });
    const page = parsePage(req.query.page, 1, Number.MAX_SAFE_INTEGER);
    const limit = parsePage(req.query.limit, 20, 100);
    const search = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const role = typeof req.query.role === 'string' && req.query.role !== 'all' ? req.query.role : null;
    const status = typeof req.query.status === 'string' && req.query.status !== 'all' ? req.query.status : null;
    if (role && !['user', 'moderator', 'admin'].includes(role)) {
      return res.status(400).json({ error: 'Invalid platform role' });
    }
    if (status && !['active', 'restricted', 'suspended', 'banned'].includes(status)) {
      return res.status(400).json({ error: 'Invalid account status' });
    }
    const params = [search || null, role, status];
    const predicate = `($1::text IS NULL OR position(lower($1) IN lower(username)) > 0
                       OR position(lower($1) IN lower(display_name)) > 0
                       OR position(lower($1) IN lower(email)) > 0)
                       AND ($2::text IS NULL OR platform_role::text = $2)
                       AND ($3::text IS NULL OR account_status::text = $3)`;
    const [users, total] = await Promise.all([
      query(
        `SELECT id::text AS "id", username,
                display_name AS "displayName", email, platform_role AS "platformRole",
                account_status AS "accountStatus", followers_count AS "followersCount",
                following_count AS "followingCount", created_at AS "createdAt"
         FROM users WHERE ${predicate}
         ORDER BY created_at DESC LIMIT $4 OFFSET $5`,
        [...params, limit, (page - 1) * limit]
      ),
      query(`SELECT COUNT(*)::int AS total FROM users WHERE ${predicate}`, params),
    ]);
    const totalCount = total.rows[0].total;
    res.json({
      users: users.rows.map((user) => ({ ...user, role: user.platformRole })),
      total: totalCount,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(totalCount / limit)),
    });
  } catch (err) {
    next(err);
  }
};

export const getAdminUserContent = async (req, res, next) => {
  try {
    if (!isStaff(req.user)) return res.status(403).json({ error: 'Staff access required' });
    const { userId } = req.params;
    if (!UUID.test(userId)) return res.status(404).json({ error: 'User not found' });
    const userResult = await query(
      `SELECT id::text AS "id", username, display_name AS "displayName",
              email, avatar, avatar_color AS "avatarColor", initials, bio, headline,
              platform_role AS "platformRole", account_status AS "accountStatus",
              created_at AS "createdAt"
       FROM users WHERE id = $1`,
      [userId]
    );
    const targetUser = userResult.rows[0];
    if (!targetUser) return res.status(404).json({ error: 'User not found' });
    const [posts, discussions, knowledge] = await Promise.all([
      query(
        `SELECT p.id::text AS "id", p.author_id::text AS "authorId",
                COALESCE(p.author_name, u.display_name) AS "authorName",
                COALESCE(p.author_initials, u.initials) AS "authorInitials",
                COALESCE(p.author_color, u.avatar_color) AS "authorColor",
                p.circle_id::text AS "circleId", p.title, p.body, p.image_url AS "imageUrl",
                p.tags, p.visibility, p.status, p.like_count AS "likeCount",
                p.comment_count AS "commentCount", p.save_count AS "saveCount",
                p.created_at AS "createdAt", p.updated_at AS "updatedAt"
         FROM posts p JOIN users u ON u.id = p.author_id
         WHERE p.author_id = $1 AND p.status <> 'deleted'
         ORDER BY p.created_at DESC`,
        [userId]
      ),
      query(
        `SELECT d.id::text AS "id", d.author_id::text AS "authorId",
                COALESCE(d.author_name, u.display_name) AS "authorName",
                COALESCE(d.author_initials, u.initials) AS "authorInitials",
                COALESCE(d.author_color, u.avatar_color) AS "authorColor",
                d.circle_id::text AS "circleId", d.title, d.body, d.image_url AS "imageUrl",
                d.category, d.tags, d.visibility, d.status, d.votes,
                d.comments_count AS "commentsCount", d.contributors_count AS "contributorsCount",
                d.created_at AS "createdAt", d.updated_at AS "updatedAt"
         FROM discussions d JOIN users u ON u.id = d.author_id
         WHERE d.author_id = $1
         ORDER BY d.created_at DESC`,
        [userId]
      ),
      query(
        `SELECT k.id::text AS "id", k.author_id::text AS "authorId",
                COALESCE(k.author_name, u.display_name) AS "authorName",
                COALESCE(k.author_initials, u.initials) AS "authorInitials",
                COALESCE(k.author_color, u.avatar_color) AS "authorColor",
                k.circle_id::text AS "circleId", k.title, k.subtitle, k.summary,
                k.content, k.body, k.cover_image AS "coverImage", k.format, k.category,
                k.topics, k.tags, k.read_time AS "readTime",
                k.reading_time_minutes AS "readingTimeMinutes", k.status,
                k.helpful_votes AS "helpfulCount", k.save_count AS "savesCount",
                k.published_at AS "publishedAt", k.created_at AS "createdAt",
                k.updated_at AS "updatedAt"
         FROM knowledge_articles k JOIN users u ON u.id = k.author_id
         WHERE k.author_id = $1
         ORDER BY k.created_at DESC`,
        [userId]
      ),
    ]);
    res.json({ user: targetUser, posts: posts.rows, discussions: discussions.rows, knowledge: knowledge.rows });
  } catch (err) {
    next(err);
  }
};

const moderateDeleteContent = async ({
  req, res, table, contentType, contentId, status, title, defaultReason, successMessage,
}) => {
  if (!isStaff(req.user)) return res.status(403).json({ error: 'Moderation privileges required' });
  if (!UUID.test(contentId)) return res.status(404).json({ error: 'Content not found' });
  const reason = typeof req.body?.reason === 'string' && req.body.reason.trim()
    ? req.body.reason.trim()
    : defaultReason;
  const result = await withTransaction(async (client) => {
    const content = await client.query(
      `SELECT author_id::text AS "authorId", status AS "previousStatus"
       FROM ${table} WHERE id = $1 FOR UPDATE`,
      [contentId]
    );
    const row = content.rows[0];
    if (!row) return { error: 'Content not found', statusCode: 404 };
    await client.query(
      `UPDATE ${table} SET status = $2, updated_at = NOW() WHERE id = $1`,
      [contentId, status]
    );
    if (row.authorId !== req.user.id) {
      await client.query(
        `INSERT INTO notifications (
           recipient_id, actor_id, actor_name, actor_initials, type, title,
           message, reason, target_type, target_id, time_text
         ) VALUES ($1, $2, $3, $4, 'content_deleted', $5, $6, $6, $7, $8, 'Just now')`,
        [
          row.authorId, req.user.id,
          req.user.displayName || req.user.username || 'Moderation Team',
          req.user.initials || 'MOD', title, reason, contentType, contentId,
        ]
      );
    }
    await client.query(
      `INSERT INTO audit_logs (actor_id, actor_name, actor_role, action, target_type, target_id, reason, metadata)
       VALUES ($1, $2, $3, 'content_deleted', $4, $5, $6, $7::jsonb)`,
      [
        req.user.id, req.user.displayName || req.user.username,
        req.user.platformRole || req.user.role, contentType, contentId, reason,
        JSON.stringify({ previousStatus: row.previousStatus, newStatus: status }),
      ]
    );
    return { success: true };
  });
  if (result.error) return res.status(result.statusCode).json({ error: result.error });
  return res.json({ success: true, message: successMessage });
};

export const moderateDeleteKnowledgeArticle = async (req, res, next) => {
  try {
    return await moderateDeleteContent({
      req, res, table: 'knowledge_articles', contentType: 'knowledge',
      contentId: req.params.articleId, status: 'archived',
      title: 'Article removed by moderation',
      defaultReason: 'Your article was removed by moderation for violating community standards.',
      successMessage: 'Knowledge article removed by moderation',
    });
  } catch (err) {
    next(err);
  }
};

export const moderateDeleteDiscussion = async (req, res, next) => {
  try {
    return await moderateDeleteContent({
      req, res, table: 'discussions', contentType: 'discussion',
      contentId: req.params.discussionId, status: 'removed',
      title: 'Discussion removed by moderation',
      defaultReason: 'Your discussion was removed by moderation for violating community standards.',
      successMessage: 'Discussion removed by moderation',
    });
  } catch (err) {
    next(err);
  }
};

export const updateUserRole = async (req, res, next) => {
  try {
    if (!isAdmin(req.user)) {
      return res.status(403).json({ error: 'Only full administrators can change user roles' });
    }
    const { userId } = req.params;
    const { role } = req.body || {};
    if (!['user', 'moderator', 'admin'].includes(role)) {
      return res.status(400).json({ error: 'Invalid platform role' });
    }
    if (userId === req.user.id && role !== 'admin') {
      return res.status(400).json({ error: 'You cannot revoke your own admin status' });
    }
    if (!UUID.test(userId)) return res.status(404).json({ error: 'User not found' });
    const result = await withTransaction(async (client) => {
      const existing = await client.query(
        `SELECT id::text AS id, username, platform_role AS "previousRole"
         FROM users WHERE id = $1 FOR UPDATE`,
        [userId]
      );
      const prev = existing.rows[0];
      if (!prev) return null;
      const updated = await client.query(
        `UPDATE users SET platform_role = $2, updated_at = NOW()
         WHERE id = $1
         RETURNING id::text AS id, username, platform_role AS "platformRole"`,
        [userId, role]
      );
      const user = updated.rows[0];
      const roleNames = { user: 'Member', moderator: 'Moderator', admin: 'Admin' };
      const prevLabel = roleNames[prev.previousRole] || prev.previousRole;
      const nextLabel = roleNames[role] || role;
      let auditAction = 'update_user_role';
      if (role === 'moderator' && prev.previousRole !== 'moderator') {
        auditAction = 'appoint_moderator';
      } else if (prev.previousRole === 'moderator' && role === 'user') {
        auditAction = 'remove_moderator';
      } else if (role === 'admin' && prev.previousRole !== 'admin') {
        auditAction = 'appoint_admin';
      } else if (prev.previousRole === 'admin' && role !== 'admin') {
        auditAction = 'remove_admin';
      }
      const auditReason = `Changed @${prev.username}'s role from ${prevLabel} to ${nextLabel}.`;
      await client.query(
        `INSERT INTO audit_logs (actor_id, actor_name, actor_role, action, target_type, target_id, reason, metadata)
         VALUES ($1, $2, 'admin', $3, 'user', $4, $5, $6::jsonb)`,
        [
          req.user.id,
          req.user.displayName || req.user.username,
          auditAction,
          userId,
          auditReason,
          JSON.stringify({ username: prev.username, previousRole: prev.previousRole, newRole: role }),
        ]
      );
      return user;
    });
    if (!result) return res.status(404).json({ error: 'User not found' });
    res.json({ success: true, user: { ...result, role: result.platformRole } });
  } catch (err) {
    next(err);
  }
};

export const updateUserStatus = async (req, res, next) => {
  try {
    if (!isAdmin(req.user)) return res.status(403).json({ error: 'Admin access required' });
    const { userId } = req.params;
    const { status } = req.body || {};
    if (!['active', 'restricted', 'suspended', 'banned'].includes(status)) {
      return res.status(400).json({ error: 'Invalid account status' });
    }
    if (userId === req.user.id) return res.status(400).json({ error: 'You cannot suspend or ban your own account' });
    if (!UUID.test(userId)) return res.status(404).json({ error: 'User not found' });
    const result = await withTransaction(async (client) => {
      const updated = await client.query(
        `UPDATE users SET account_status = $2, updated_at = NOW()
         WHERE id = $1
         RETURNING id::text AS id, username, account_status AS "accountStatus"`,
        [userId, status]
      );
      const user = updated.rows[0];
      if (!user) return null;
      const statusReason =
        status === 'active'
          ? `Reactivated @${user.username}`
          : status === 'suspended'
            ? `Suspended @${user.username}`
            : `Account status for @${user.username} set to ${status}`;
      await client.query(
        `INSERT INTO audit_logs (actor_id, actor_name, actor_role, action, target_type, target_id, reason, metadata)
         VALUES ($1, $2, 'admin', 'update_account_status', 'user', $3, $4, $5::jsonb)`,
        [
          req.user.id,
          req.user.displayName || req.user.username,
          userId,
          statusReason,
          JSON.stringify({ username: user.username, newStatus: status }),
        ]
      );
      return user;
    });
    if (!result) return res.status(404).json({ error: 'User not found' });
    res.json({ success: true, user: result });
  } catch (err) {
    next(err);
  }
};

export const updateReport = async (req, res, next) => {
  try {
    if (!isStaff(req.user)) {
      return res.status(403).json({ error: 'Moderation privileges required' });
    }
    const { reportId } = req.params;
    const { status, action, actionTaken } = req.body || {};
    const removeContent = action === 'remove_content';
    const reason = typeof actionTaken === 'string' ? actionTaken.trim().slice(0, 1000) : '';
    if (action !== undefined && !removeContent) return res.status(400).json({ error: 'Invalid moderation action' });
    if (!removeContent && !['in_review', 'actioned', 'dismissed'].includes(status)) {
      return res.status(400).json({ error: 'Invalid report status' });
    }
    if (removeContent && !reason) {
      return res.status(400).json({ error: 'A removal reason is required and will be sent to the content author' });
    }
    if (!UUID.test(reportId)) return res.status(404).json({ error: 'Report not found' });
    const result = await withTransaction(async (client) => {
      const selected = await client.query(
        `SELECT id::text AS id, reporter_id::text AS "reporterId",
                target_type AS "targetType", target_id::text AS "targetId",
                circle_id::text AS "circleId", reason, details, status,
                action_taken AS "actionTaken"
         FROM reports WHERE id = $1 FOR UPDATE`,
        [reportId]
      );
      const report = selected.rows[0];
      if (!report) return { error: 'Report not found', statusCode: 404 };
      if (report.circleId) {
        return { error: 'Circle reports must be handled by that Circle’s moderators', statusCode: 403 };
      }
      if (['actioned', 'dismissed'].includes(report.status)) {
        return {
          error: 'Another reviewer already updated this report.',
          statusCode: 409,
          code: 'REPORT_ALREADY_DECIDED',
        };
      }
      const removal = removeContent
        ? await removeGlobalReportedContent(client, report, req.user, reason)
        : null;
      if (removal?.error) return { error: removal.error, statusCode: removal.status };
      const finalStatus = removeContent ? 'actioned' : status;
      const actionReason = reason || actionTaken || '';
      const updated = await client.query(
        `UPDATE reports SET status = $2, action_taken = $3,
                moderator_id = $4, updated_at = NOW()
         WHERE id = $1
         RETURNING id::text AS "id",
                   reporter_id::text AS "reporterId", target_type AS "targetType",
                   target_id::text AS "targetId", circle_id::text AS "circleId",
                   reason, details, status, action_taken AS "actionTaken",
                   moderator_id::text AS "moderatorId", created_at AS "createdAt",
                   updated_at AS "updatedAt"`,
        [reportId, finalStatus, actionReason, req.user.id]
      );
      await client.query(
        `INSERT INTO audit_logs (
           actor_id, actor_name, actor_role, action, target_type, target_id, reason, metadata
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)`,
        [
          req.user.id,
          req.user.displayName || req.user.username,
          req.user.platformRole || req.user.role || 'moderator',
          removeContent ? 'report_content_removed' : `report_${finalStatus}`,
          report.targetType, report.targetId,
          actionReason || `Report marked as ${finalStatus}`,
          JSON.stringify({
            ...(removal ? { previousStatus: removal.previousStatus, newStatus: removal.newStatus } : {}),
          }),
        ]
      );
      return {
        report: updated.rows[0],
        ...(removal ? { removedStatus: removal.newStatus } : {}),
      };
    });
    if (result.error) {
      return res.status(result.statusCode).json({
        error: result.error,
        ...(result.code ? { code: result.code } : {}),
      });
    }
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
};

export const submitReport = async (req, res, next) => {
  try {
    const { targetType, targetId, reason, details } = req.body || {};
    const allowed = ['post', 'discussion', 'contribution', 'post_reply', 'knowledge_comment', 'knowledge', 'circle', 'user'];
    if (!allowed.includes(targetType) || !UUID.test(String(targetId || ''))) {
      return res.status(400).json({ error: 'Invalid report target' });
    }
    if (typeof reason !== 'string' || !reason.trim() || reason.trim().length > 100) {
      return res.status(400).json({ error: 'A valid report reason is required' });
    }
    if (details !== undefined && (typeof details !== 'string' || details.length > 1000)) {
      return res.status(400).json({ error: 'Report details must be 1000 characters or fewer' });
    }
    const targetSql = {
      post: `SELECT author_id::text AS "authorId", circle_id::text AS "circleId" FROM posts WHERE id = $1`,
      discussion: `SELECT author_id::text AS "authorId", circle_id::text AS "circleId" FROM discussions WHERE id = $1`,
      post_reply: `SELECT c.author_id::text AS "authorId", p.circle_id::text AS "circleId"
                 FROM visible_post_replies c JOIN posts p ON p.id = c.post_id WHERE c.id = $1`,
    knowledge_comment: `SELECT c.author_id::text AS "authorId", COALESCE(a.circle_id, a.origin_circle_id)::text AS "circleId"
                        FROM visible_knowledge_comments c JOIN knowledge_articles a ON a.id = c.article_id WHERE c.id = $1`,
    contribution: `SELECT dc.author_id::text AS "authorId", d.circle_id::text AS "circleId"
                     FROM discussion_contributions dc JOIN discussions d ON d.id = dc.discussion_id
                     WHERE dc.id = $1 AND dc.status = 'active'`,
      knowledge: `SELECT author_id::text AS "authorId",
                         COALESCE(circle_id, origin_circle_id)::text AS "circleId"
                  FROM knowledge_articles WHERE id = $1`,
      circle: 'SELECT NULL::text AS "authorId", NULL::text AS "circleId" FROM circles WHERE id = $1',
      user: 'SELECT NULL::text AS "authorId", NULL::text AS "circleId" FROM users WHERE id = $1',
    }[targetType];
    const targetResult = await query(targetSql, [targetId]);
    const target = targetResult.rows[0];
    if (!target) return res.status(404).json({ error: 'Report target not found' });
    if (['post', 'discussion', 'contribution', 'post_reply', 'knowledge_comment', 'knowledge'].includes(targetType) && target.authorId === req.user.id) {
      return res.status(400).json({ error: 'You cannot report your own content' });
    }
    if (target.circleId) {
      return res.status(400).json({
        error: 'This content belongs to a Circle. Report it through the Circle so its moderators receive the report.',
        code: 'CIRCLE_REPORT_REQUIRED',
      });
    }
    const result = await query(
      `INSERT INTO reports (reporter_id, target_type, target_id, reason, details)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id::text AS "id",
                 reporter_id::text AS "reporterId", target_type AS "targetType",
                 target_id::text AS "targetId", circle_id::text AS "circleId",
                 reason, details, status, created_at AS "createdAt"`,
      [req.user.id, targetType, targetId, reason.trim(), details?.trim() || '']
    );
    res.status(201).json({ report: result.rows[0], message: 'Report submitted for moderation review' });
  } catch (err) {
    next(err);
  }
};

export async function mediaControls(req, res) {
  if (!isAdmin(req.user)) return res.status(403).json({ error: 'Admin access required' });
  const update = req.method === 'PATCH';
  if (update && !req.body?.mode) return res.status(400).json({ error: 'Choose a media mode.' });
  res.set('Cache-Control', 'no-store').json(await mediaUsage(update ? req.body.mode : undefined));
}
