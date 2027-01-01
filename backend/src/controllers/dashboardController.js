import { getNotificationsForUser } from '../repositories/notificationRepo.js';
import { query, withTransaction } from '../db/client.js';
import { authorizeCircleContentSql } from '../repositories/contentAccess.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const isStaff = (user) =>
  user?.platformRole === 'admin' || user?.platformRole === 'moderator' ||
  user?.role === 'admin' || user?.role === 'moderator';

const parsePage = (value, fallback, maximum) =>
  Math.min(maximum, Math.max(1, Number.parseInt(value, 10) || fallback));

export const getDashboardOverview = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const [counts, topContent, recentActivity, membershipCount] = await Promise.all([
      query(
        `SELECT
           (SELECT COUNT(*)::int FROM posts WHERE author_id = $1 AND status = 'published') AS "publishedPosts",
           (SELECT COUNT(*)::int FROM discussions WHERE author_id = $1) AS "discussionsCreated",
           (SELECT COUNT(*)::int FROM knowledge_articles WHERE author_id = $1 AND status = 'published') AS "publishedKnowledge",
           ((SELECT COUNT(*)::int FROM knowledge_drafts WHERE author_id = $1 AND status = 'active')
             + (SELECT COUNT(*)::int FROM user_content_drafts WHERE author_id = $1)) AS "drafts",
           (SELECT followers_count FROM users WHERE id = $1) AS "followers",
           (SELECT COALESCE(SUM(like_count), 0)::int FROM posts WHERE author_id = $1 AND status = 'published') AS "postLikes",
           (SELECT COALESCE(SUM(votes), 0)::int FROM discussions WHERE author_id = $1 AND status NOT IN ('removed', 'closed')) AS "discussionVotes",
           (SELECT COALESCE(SUM(comment_count), 0)::int FROM posts WHERE author_id = $1 AND status = 'published') AS "postComments",
           (SELECT COALESCE(SUM(comments_count), 0)::int FROM discussions WHERE author_id = $1 AND status NOT IN ('removed', 'closed')) AS "discussionComments",
           (SELECT COUNT(*)::int FROM visible_knowledge_comments kc JOIN knowledge_articles k ON k.id = kc.article_id
             WHERE k.author_id = $1 AND k.status = 'published') AS "knowledgeComments",
           (SELECT COALESCE(SUM(helpful_votes), 0)::int FROM knowledge_articles WHERE author_id = $1 AND status = 'published') AS "knowledgeHelpful"`,
        [userId]
      ),
      query(
        `(SELECT p.id::text AS "id", 'post' AS "type",
                 COALESCE(NULLIF(p.title, ''), LEFT(p.body, 90), 'Untitled post') AS "title",
                 p.created_at AS "createdAt", p.updated_at AS "updatedAt",
                 (p.like_count + p.comment_count)::int AS engagement,
                 p.like_count AS reactions, p.comment_count AS comments
          FROM posts p WHERE p.author_id = $1 AND p.status = 'published')
         UNION ALL
         (SELECT d.id::text, 'discussion',
                 d.title, d.created_at, d.updated_at,
                 (d.votes + d.comments_count)::int, d.votes, d.comments_count
          FROM discussions d WHERE d.author_id = $1 AND d.status NOT IN ('removed', 'closed'))
         UNION ALL
         (SELECT k.id::text, 'knowledge',
                 k.title, k.created_at, k.updated_at,
                 (k.helpful_votes + k.save_count + kc.comments)::int, k.helpful_votes, kc.comments
          FROM knowledge_articles k
          CROSS JOIN LATERAL (
            SELECT COUNT(*)::int AS comments FROM visible_knowledge_comments WHERE article_id = k.id
          ) kc WHERE k.author_id = $1 AND k.status = 'published')
         ORDER BY engagement DESC, "updatedAt" DESC LIMIT 5`,
        [userId]
      ),
      getNotificationsForUser(userId, 8),
      query(
        `SELECT COUNT(*)::int AS total
         FROM circle_memberships
         WHERE user_id = $1 AND status = 'active'`,
        [userId]
      ),
    ]);

    const row = counts.rows[0];
    res.json({
      stats: {
        publishedPosts: row.publishedPosts,
        discussionsCreated: row.discussionsCreated,
        publishedKnowledge: row.publishedKnowledge,
        followers: row.followers || 0,
        reactionsReceived: (row.postLikes || 0) + (row.discussionVotes || 0) + (row.knowledgeHelpful || 0),
        contributionsReceived: (row.postComments || 0) + (row.discussionComments || 0) + (row.knowledgeComments || 0),
        drafts: row.drafts,
        circles: membershipCount.rows[0].total,
      },
      topContent: topContent.rows,
      recentActivity,
    });
  } catch (err) {
    next(err);
  }
};

export const getPendingDashboardAppeals = async (req, res, next) => {
  try {
    if (!isStaff(req.user)) return res.status(403).json({ error: 'Moderator access required' });
    const result = await query(
      `SELECT a.id::text AS "id", a.user_id::text AS "userId",
              u.username, u.display_name AS "displayName",
              a.content_type AS "contentType", a.content_id::text AS "contentId",
              CASE a.content_type
                WHEN 'post' THEN (
                  SELECT COALESCE(NULLIF(p.title, ''), LEFT(p.body, 120), 'Untitled post')
                  FROM posts p WHERE p.id = a.content_id
                )
                WHEN 'discussion' THEN (
                  SELECT d.title FROM discussions d WHERE d.id = a.content_id
                )
                WHEN 'knowledge' THEN (
                  SELECT k.title FROM knowledge_articles k WHERE k.id = a.content_id
                )
              END AS "contentTitle",
              a.decision_reason AS "decisionReason", a.appeal_reason AS "appealReason",
              a.status, a.final_reason AS "finalReason",
              a.submitted_at AS "submittedAt", a.reviewed_at AS "reviewedAt"
       FROM content_appeals a
       JOIN users u ON u.id = a.user_id
       WHERE a.status IN ('submitted', 'under_review')
       ORDER BY a.submitted_at ASC`
    );
    res.json({ appeals: result.rows });
  } catch (err) {
    next(err);
  }
};

export const getDashboardContent = async (req, res, next) => {
  try {
    const page = parsePage(req.query.page, 1, Number.MAX_SAFE_INTEGER);
    const limit = parsePage(req.query.limit, 20, 50);
    const type = ['all', 'posts', 'discussions', 'knowledge'].includes(req.query.type)
      ? req.query.type
      : 'all';
    const offset = (page - 1) * limit;
    const whereType = type === 'all'
      ? ''
      : type === 'posts'
        ? `AND "type" = 'post'`
        : type === 'discussions'
          ? `AND "type" = 'discussion'`
          : `AND "type" = 'knowledge'`;

    const result = await query(
      `WITH content AS (
         (SELECT p.id::text AS "id", 'post' AS "type",
                 COALESCE(NULLIF(p.title, ''), LEFT(p.body, 160), 'Untitled post') AS "title",
                 p.body AS "preview", p.body, p.image_url AS "imageUrl", p.tags,
                 NULL::varchar AS category, p.circle_id::text AS "circleId",
                 p.visibility, p.status::text AS status, p.created_at AS "createdAt",
                 p.updated_at AS "updatedAt",
                 p.like_count AS "reactions", p.comment_count AS "comments",
                 0 AS "contributions", p.save_count AS "saves"
          FROM posts p WHERE p.author_id = $1 AND p.status <> 'deleted')
         UNION ALL
         (SELECT d.id::text, 'discussion', d.title, LEFT(d.body, 160), d.body,
                 d.image_url, d.tags, d.category, d.circle_id::text,
                 d.visibility, d.status::text, d.created_at, d.updated_at, d.votes,
                 d.comments_count, d.contributors_count,
                 (SELECT COUNT(*)::int FROM saves WHERE item_type = 'discussion' AND item_id = d.id)
          FROM discussions d WHERE d.author_id = $1)
         UNION ALL
         (SELECT k.id::text, 'knowledge', k.title,
                 COALESCE(k.summary, LEFT(k.content, 160), '') AS "preview",
                 k.content AS body, k.cover_image AS "imageUrl", k.tags, k.category,
                 k.circle_id::text AS "circleId", k.visibility, k.status::text,
                 k.created_at, k.updated_at,
                 k.helpful_votes,
                 (SELECT COUNT(*)::int FROM visible_knowledge_comments WHERE article_id = k.id), 0, k.save_count
          FROM knowledge_articles k WHERE k.author_id = $1)
       )
       SELECT * FROM content
       WHERE TRUE ${whereType}
       ORDER BY "updatedAt" DESC
       LIMIT $2 OFFSET $3`,
      [req.user.id, limit + 1, offset]
    );

    const hasMore = result.rows.length > limit;
    res.json({ content: result.rows.slice(0, limit), page, limit, hasMore });
  } catch (err) {
    next(err);
  }
};

export const getDashboardDrafts = async (req, res, next) => {
  try {
    const page = parsePage(req.query.page, 1, Number.MAX_SAFE_INTEGER);
    const limit = parsePage(req.query.limit, 20, 50);
    const contentType = ['post', 'discussion'].includes(req.query.type)
      ? req.query.type
      : null;
    const result = await query(
      `SELECT id::text AS "id", content_type AS "contentType",
              title, body, image_url AS "imageUrl", tags, category,
              visibility, circle_id::text AS "circleId",
              created_at AS "createdAt", updated_at AS "updatedAt"
       FROM user_content_drafts
       WHERE author_id = $1 AND ($2::text IS NULL OR content_type = $2)
       ORDER BY updated_at DESC
       LIMIT $3 OFFSET $4`,
      [req.user.id, contentType, limit + 1, (page - 1) * limit]
    );
    const hasMore = result.rows.length > limit;
    res.json({ drafts: result.rows.slice(0, limit), page, limit, hasMore });
  } catch (err) {
    next(err);
  }
};

const validateDashboardDraft = (body) => {
  const contentType = body.contentType;
  if (!['post', 'discussion'].includes(contentType)) {
    return { error: 'Draft type must be post or discussion' };
  }
  const title = body.title === undefined ? '' : body.title;
  const text = body.body === undefined ? '' : body.body;
  if (typeof title !== 'string' || title.length > 255) {
    return { error: 'Draft title must be 255 characters or fewer' };
  }
  if (typeof text !== 'string' || text.length > 20000) {
    return { error: 'Draft text must be 20000 characters or fewer' };
  }
  if (body.imageUrl !== undefined && (
    typeof body.imageUrl !== 'string' || body.imageUrl.length > 2048
  )) {
    return { error: 'Draft image URL is invalid' };
  }
  if (body.category !== undefined && (
    typeof body.category !== 'string' || body.category.length > 100
  )) {
    return { error: 'Draft category must be 100 characters or fewer' };
  }
  if (body.tags !== undefined && (
    !Array.isArray(body.tags) || body.tags.length > 20 ||
    body.tags.some((tag) => typeof tag !== 'string' || tag.length > 80)
  )) {
    return { error: 'Draft tags must be a list of up to 20 short text values' };
  }
  return {
    contentType,
    title: title.trim(),
    body: text,
    imageUrl: typeof body.imageUrl === 'string' ? body.imageUrl.trim() : '',
    tags: Array.isArray(body.tags) ? body.tags : [],
    category: typeof body.category === 'string' ? body.category.trim() : 'General',
    visibility: body.visibility || 'public',
    circleId: body.circleId || null,
  };
};

export const createDashboardDraft = async (req, res, next) => {
  try {
    const draft = validateDashboardDraft(req.body || {});
    if (draft.error) return res.status(400).json({ error: draft.error });
    const access = await authorizeCircleContentSql({
      circleId: draft.circleId,
      userId: req.user.id,
      contentType: draft.contentType,
      visibility: draft.visibility,
    });
    if (access.error) return res.status(access.status).json({ error: access.error });
    const result = await query(
      `INSERT INTO user_content_drafts (
         author_id, content_type, title, body, image_url, tags,
         category, visibility, circle_id
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING id::text AS "id", content_type AS "contentType",
                 title, body, image_url AS "imageUrl", tags, category,
                 visibility, circle_id::text AS "circleId",
                 created_at AS "createdAt", updated_at AS "updatedAt"`,
      [
        req.user.id, draft.contentType, draft.title, draft.body,
        draft.imageUrl, draft.tags, draft.category,
        access.visibility, access.circle?.id ?? null,
      ]
    );
    res.status(201).json({ draft: result.rows[0] });
  } catch (err) {
    next(err);
  }
};

export const updateDashboardDraft = async (req, res, next) => {
  try {
    if (!UUID.test(String(req.params.draftId || ''))) {
      return res.status(404).json({ error: 'Draft not found' });
    }
    const currentResult = await query(
      `SELECT id::text AS "id", content_type AS "contentType",
              title, body, image_url AS "imageUrl", tags, category,
              visibility, circle_id::text AS "circleId"
       FROM user_content_drafts WHERE id = $1 AND author_id = $2`,
      [req.params.draftId, req.user.id]
    );
    const current = currentResult.rows[0];
    if (!current) return res.status(404).json({ error: 'Draft not found' });

    const draft = validateDashboardDraft({
      ...current,
      ...(req.body || {}),
      contentType: current.contentType,
    });
    if (draft.error) return res.status(400).json({ error: draft.error });
    const access = await authorizeCircleContentSql({
      circleId: draft.circleId,
      userId: req.user.id,
      contentType: draft.contentType,
      visibility: draft.visibility,
    });
    if (access.error) return res.status(access.status).json({ error: access.error });

    const result = await query(
      `UPDATE user_content_drafts
       SET title = $3, body = $4, image_url = $5, tags = $6,
           category = $7, visibility = $8, circle_id = $9, updated_at = NOW()
       WHERE id = $1 AND author_id = $2
       RETURNING id::text AS "id", content_type AS "contentType",
                 title, body, image_url AS "imageUrl", tags, category,
                 visibility, circle_id::text AS "circleId",
                 created_at AS "createdAt", updated_at AS "updatedAt"`,
      [
        req.params.draftId, req.user.id, draft.title, draft.body,
        draft.imageUrl, draft.tags, draft.category,
        access.visibility, access.circle?.id ?? null,
      ]
    );
    res.json({ draft: result.rows[0] });
  } catch (err) {
    next(err);
  }
};

export const deleteDashboardDraft = async (req, res, next) => {
  try {
    if (!UUID.test(String(req.params.draftId || ''))) {
      return res.status(404).json({ error: 'Draft not found' });
    }
    const result = await query(
      `DELETE FROM user_content_drafts
       WHERE id = $1 AND author_id = $2
       RETURNING id`,
      [req.params.draftId, req.user.id]
    );
    if (!result.rowCount) return res.status(404).json({ error: 'Draft not found' });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
};

export const publishDashboardDraft = async (req, res, next) => {
  try {
    if (!UUID.test(String(req.params.draftId || ''))) {
      return res.status(404).json({ error: 'Draft not found' });
    }
    const result = await withTransaction(async (client) => {
      const selected = await client.query(
        `SELECT id::text AS "id", content_type AS "contentType",
                title, body, image_url AS "imageUrl", tags, category,
                visibility, circle_id::text AS "circleId"
         FROM user_content_drafts
         WHERE id = $1 AND author_id = $2
         FOR UPDATE`,
        [req.params.draftId, req.user.id]
      );
      const draft = selected.rows[0];
      if (!draft) return { error: 'Draft not found', status: 404 };
      if (!draft.body.trim()) return { error: 'Add content before publishing this draft', status: 400 };
      if (draft.contentType === 'discussion' && !draft.title.trim()) {
        return { error: 'Discussions require a title', status: 400 };
      }

      const access = await authorizeCircleContentSql({
        circleId: draft.circleId,
        userId: req.user.id,
        contentType: draft.contentType,
        visibility: draft.visibility,
      });
      if (access.error) return access;

      let published;
      if (draft.contentType === 'post') {
        const inserted = await client.query(
          `INSERT INTO posts (
             author_id, author_name, author_initials, author_color,
             circle_id, circle_name, title, body, image_url, tags, visibility
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
           RETURNING id::text AS "id"`,
          [
            req.user.id, req.user.displayName, req.user.initials, req.user.avatarColor,
            access.circle?.id ?? null, access.circle?.name ?? null,
            draft.title, draft.body.trim(), draft.imageUrl,
            draft.tags.length ? draft.tags : ['#OrvexaCommunity'],
            access.visibility,
          ]
        );
        published = { id: inserted.rows[0].id, type: 'post' };
      } else {
        const inserted = await client.query(
          `INSERT INTO discussions (
             author_id, author_name, author_initials, author_color,
             circle_id, title, body, image_url, category, tags, visibility,
             status, contributors_count
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'open', 0)
           RETURNING id::text AS "id"`,
          [
            req.user.id, req.user.displayName, req.user.initials, req.user.avatarColor,
            access.circle?.id ?? null, draft.title.trim(), draft.body.trim(),
            draft.imageUrl, draft.category || 'General',
            draft.tags.length ? draft.tags : ['#ideas'],
            access.visibility,
          ]
        );
        published = { id: inserted.rows[0].id, type: 'discussion' };
      }
      await client.query(
        'DELETE FROM user_content_drafts WHERE id = $1 AND author_id = $2',
        [draft.id, req.user.id]
      );
      return { published };
    });
    if (result.error) return res.status(result.status).json({ error: result.error });
    res.status(201).json({ published: result.published });
  } catch (err) {
    next(err);
  }
};

export const getDashboardModeration = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const [items, appeals] = await Promise.all([
      query(
        `WITH restricted AS (
           (SELECT p.id::text AS "contentId", 'post' AS "contentType",
                   COALESCE(NULLIF(p.title, ''), LEFT(p.body, 120), 'Untitled post') AS "title",
                   p.status::text AS "status", p.updated_at AS "actionedAt"
            FROM posts p WHERE p.author_id = $1 AND p.status IN ('hidden', 'removed', 'deleted'))
           UNION ALL
           (SELECT d.id::text, 'discussion', d.title, d.status::text,
                   d.updated_at
            FROM discussions d WHERE d.author_id = $1 AND d.status IN ('under_review', 'removed', 'closed'))
           UNION ALL
           (SELECT k.id::text, 'knowledge', k.title, k.status::text,
                   k.updated_at
            FROM knowledge_articles k WHERE k.author_id = $1 AND k.status IN ('draft', 'archived', 'removed'))
         )
         SELECT r.*, n.reason AS "decisionReason",
                n.actor_name AS "moderatorName", n.title AS "decisionTitle",
                n.created_at AS "notifiedAt"
         FROM restricted r
         LEFT JOIN LATERAL (
           SELECT reason, actor_name, title, created_at
           FROM notifications
           WHERE recipient_id = $1
             AND target_type = r."contentType"
             AND target_id::text = r."contentId"
             AND type IN ('content_deleted', 'moderation')
           ORDER BY created_at DESC LIMIT 1
         ) n ON TRUE
         WHERE n.created_at IS NOT NULL
         ORDER BY r."actionedAt" DESC`,
        [userId]
      ),
      query(
        `SELECT id::text AS "id", content_type AS "contentType",
                content_id::text AS "contentId", decision_reason AS "decisionReason",
                appeal_reason AS "appealReason", status, final_reason AS "finalReason",
                submitted_at AS "submittedAt", reviewed_at AS "reviewedAt"
         FROM content_appeals
         WHERE user_id = $1
         ORDER BY submitted_at DESC`,
        [userId]
      ),
    ]);

    res.json({ decisions: items.rows, appeals: appeals.rows });
  } catch (err) {
    next(err);
  }
};

export const submitDashboardAppeal = async (req, res, next) => {
  try {
    const { contentType, contentId, reason } = req.body || {};
    if (!['post', 'discussion', 'knowledge'].includes(contentType) || !UUID.test(String(contentId || ''))) {
      return res.status(400).json({ error: 'A valid restricted content item is required' });
    }
    if (typeof reason !== 'string' || reason.trim().length < 20 || reason.trim().length > 2000) {
      return res.status(400).json({ error: 'Appeal reason must be between 20 and 2000 characters' });
    }

    const result = await withTransaction(async (client) => {
      let content;
      let originalStatus = 'published';
      if (contentType === 'post') {
        const found = await client.query(
          `SELECT id::text AS "id", author_id::text AS "authorId", status::text,
                  COALESCE(NULLIF(title, ''), LEFT(body, 120), 'Untitled post') AS "title"
           FROM posts WHERE id = $1 FOR UPDATE`,
          [contentId]
        );
        content = found.rows[0];
        originalStatus = 'published';
      } else if (contentType === 'discussion') {
        const found = await client.query(
          `SELECT id::text AS "id", author_id::text AS "authorId", status::text, title
           FROM discussions WHERE id = $1 FOR UPDATE`,
          [contentId]
        );
        content = found.rows[0];
        originalStatus = 'open';
      } else {
        const found = await client.query(
          `SELECT id::text AS "id", author_id::text AS "authorId", status::text, title
           FROM knowledge_articles WHERE id = $1 FOR UPDATE`,
          [contentId]
        );
        content = found.rows[0];
        originalStatus = 'published';
      }

      if (!content) return { status: 404, error: 'Content not found' };
      if (content.authorId !== req.user.id) return { status: 403, error: 'You can only appeal content you created' };
      const allowed = contentType === 'post'
        ? ['hidden', 'removed', 'deleted'].includes(content.status)
        : contentType === 'discussion'
          ? ['under_review', 'removed', 'closed'].includes(content.status)
          : ['draft', 'archived', 'removed'].includes(content.status);
      if (!allowed) return { status: 409, error: 'This content is not currently restricted or removed' };

      const decision = await client.query(
        `SELECT reason FROM notifications
         WHERE recipient_id = $1 AND target_type = $2 AND target_id = $3
           AND type IN ('content_deleted', 'moderation')
         ORDER BY created_at DESC LIMIT 1`,
        [req.user.id, contentType, contentId]
      );
      if (!decision.rows[0]) {
        return { status: 409, error: 'No appealable moderation decision was found for this content' };
      }

      const duplicate = await client.query(
        `SELECT id FROM content_appeals
         WHERE content_type = $1 AND content_id = $2
           AND status IN ('submitted', 'under_review')`,
        [contentType, contentId]
      );
      if (duplicate.rows[0]) return { status: 409, error: 'An appeal is already in progress for this content' };

      const audit = await client.query(
        `SELECT "previousStatus"
         FROM (
           SELECT metadata->>'previousStatus' AS "previousStatus", created_at
           FROM audit_logs
           WHERE target_type = $1 AND target_id = $2
             AND action IN ('content_deleted', 'report_content_removed')
           UNION ALL
           SELECT metadata->>'previousStatus' AS "previousStatus", created_at
           FROM circle_moderation_actions
           WHERE target_type = $1 AND target_id = $2
             AND target_user_id = $3
             AND action IN ('content_deleted', 'report_content_removed')
         ) decisions
         ORDER BY created_at DESC LIMIT 1`,
        [contentType, contentId, req.user.id]
      );
      const statusCandidates = contentType === 'post'
        ? ['published', 'hidden']
        : contentType === 'discussion'
          ? ['open', 'trending', 'under_review', 'accepted', 'locked', 'archived', 'closed']
          : ['published', 'archived', 'draft'];
      const previousStatus = audit.rows[0]?.previousStatus;
      originalStatus = statusCandidates.includes(previousStatus)
        ? previousStatus
        : originalStatus;

      const inserted = await client.query(
        `INSERT INTO content_appeals (
           user_id, content_type, content_id, original_status, decision_reason, appeal_reason
         ) VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id::text AS "id", status, submitted_at AS "submittedAt"`,
        [
          req.user.id, contentType, contentId, originalStatus,
          decision.rows[0].reason || 'Removed or restricted by moderation',
          reason.trim(),
        ]
      );
      return { status: 201, appeal: inserted.rows[0] };
    });

    if (result.error) return res.status(result.status).json({ error: result.error });
    res.status(result.status).json({ appeal: result.appeal });
  } catch (err) {
    next(err);
  }
};

export const reviewDashboardAppeal = async (req, res, next) => {
  try {
    if (!isStaff(req.user)) return res.status(403).json({ error: 'Moderator access required' });
    const { appealId } = req.params;
    const { status, reason } = req.body || {};
    if (!UUID.test(String(appealId || '')) || !['under_review', 'accepted', 'rejected'].includes(status)) {
      return res.status(400).json({ error: 'A valid appeal decision is required' });
    }
    if (status !== 'under_review' && (typeof reason !== 'string' || reason.trim().length < 5)) {
      return res.status(400).json({ error: 'Provide a final reason for the appeal decision' });
    }
    const finalReason = typeof reason === 'string' ? reason.trim().slice(0, 2000) : '';

    const result = await withTransaction(async (client) => {
      const appealResult = await client.query(
        `SELECT * FROM content_appeals WHERE id = $1 FOR UPDATE`,
        [appealId]
      );
      const appeal = appealResult.rows[0];
      if (!appeal) return { status: 404, error: 'Appeal not found' };
      if (appeal.user_id === req.user.id) {
        return { status: 403, error: 'You cannot review your own appeal' };
      }
      if (!['submitted', 'under_review'].includes(appeal.status)) {
        return { status: 409, error: 'This appeal has already been decided' };
      }

      if (status === 'accepted') {
        const contentTable = appeal.content_type === 'post'
          ? 'posts'
          : appeal.content_type === 'discussion'
            ? 'discussions'
            : 'knowledge_articles';
        const content = await client.query(
          `SELECT status::text AS status FROM ${contentTable} WHERE id = $1 FOR UPDATE`,
          [appeal.content_id]
        );
        if (!content.rows[0]) return { status: 404, error: 'Appealed content no longer exists' };
        const restrictedStatuses = appeal.content_type === 'post'
          ? ['hidden', 'removed', 'deleted']
          : appeal.content_type === 'discussion'
            ? ['under_review', 'removed', 'closed']
            : ['draft', 'archived', 'removed'];
        if (!restrictedStatuses.includes(content.rows[0].status)) {
          return { status: 409, error: 'The content status changed while this appeal was pending' };
        }
        if (appeal.content_type === 'post') {
          const restored = await client.query(
            `UPDATE posts SET status = $2, updated_at = NOW() WHERE id = $1`,
            [appeal.content_id, appeal.original_status]
          );
          if (!restored.rowCount) return { status: 409, error: 'Appealed Post could not be restored' };
        } else if (appeal.content_type === 'discussion') {
          const restored = await client.query(
            `UPDATE discussions SET status = $2, updated_at = NOW() WHERE id = $1`,
            [appeal.content_id, appeal.original_status]
          );
          if (!restored.rowCount) return { status: 409, error: 'Appealed Discussion could not be restored' };
        } else {
          const restored = await client.query(
            `UPDATE knowledge_articles SET status = $2, updated_at = NOW() WHERE id = $1`,
            [appeal.content_id, appeal.original_status]
          );
          if (!restored.rowCount) return { status: 409, error: 'Appealed Knowledge resource could not be restored' };
        }
      }

      const updated = await client.query(
        `UPDATE content_appeals
         SET status = $2, reviewer_id = $3, final_reason = $4,
             reviewed_at = CASE WHEN $5 THEN NOW() ELSE NULL END,
             updated_at = NOW()
         WHERE id = $1
         RETURNING id::text AS "id", status, final_reason AS "finalReason", reviewed_at AS "reviewedAt"`,
        [appealId, status, req.user.id, finalReason, status !== 'under_review']
      );
      await client.query(
        `INSERT INTO audit_logs (
           actor_id, actor_name, actor_role, action, target_type, target_id, reason, metadata
         ) VALUES ($1, $2, $3, $4, 'content_appeal', $5, $6, $7::jsonb)`,
        [
          req.user.id,
          req.user.displayName || req.user.username || 'Moderation',
          req.user.platformRole || req.user.role || 'moderator',
          status === 'accepted' ? 'appeal_accepted'
            : status === 'rejected' ? 'appeal_rejected' : 'appeal_under_review',
          appealId,
          finalReason || 'Appeal assigned for review',
          JSON.stringify({
            contentType: appeal.content_type,
            contentId: appeal.content_id,
            appealStatus: status,
          }),
        ]
      );
      if (status !== 'under_review') {
        await client.query(
          `INSERT INTO notifications (
             recipient_id, actor_id, type, title, message, reason, target_type, target_id
           ) VALUES ($1, $2, 'moderation', $3, $4, $4, 'appeal', $5)`,
          [
            appeal.user_id,
            req.user.id,
            status === 'accepted' ? 'Appeal accepted' : 'Appeal rejected',
            finalReason,
            appealId,
          ]
        );
      }
      return { status: 200, appeal: updated.rows[0] };
    });

    if (result.error) return res.status(result.status).json({ error: result.error });
    res.json({ appeal: result.appeal });
  } catch (err) {
    next(err);
  }
};
// Reports I Submitted
const REPORT_PAGE_SIZE = 10;

export const getSubmittedReports = async (req, res, next) => {
  try {
    res.set('Cache-Control', 'private, no-store');

    const { after } = req.query;

    if (
      after !== undefined &&
      (typeof after !== 'string' || !UUID.test(after))
    ) {
      return res.status(400).json({
        error: 'Invalid receipt cursor',
      });
    }
    // Validate that the cursor belongs to the current member.
    if (after !== undefined) {
      const { rows: cursorRows } = await query(
        `SELECT 1
         FROM reports
         WHERE id = $1 AND reporter_id = $2`,
        [after, req.user.id]
      );

      if (cursorRows.length === 0) {
        return res.status(400).json({
          error: 'Invalid receipt cursor',
        });
      }
    }

    const { rows } = await query(
      `SELECT id,
              created_at AS "submittedAt",
              target_type,
              status
       FROM reports
       WHERE reporter_id = $1
       AND (
         $2::uuid IS NULL OR (created_at, id) < (
           SELECT created_at, id
           FROM reports
           WHERE id = $2 AND reporter_id = $1
         )
       )
       ORDER BY created_at DESC, id DESC
       LIMIT $3`,
      [req.user.id, after ?? null, REPORT_PAGE_SIZE + 1]
    );

    const reports = rows.slice(0, REPORT_PAGE_SIZE).map((row) => {
      const label = row.target_type.replace(/[_-]+/g, ' ');

      return {
        receiptId: row.id,
        submittedAt: row.submittedAt,

        targetType: /^[a-z]+( [a-z]+)*$/i.test(label)
          ? label[0].toUpperCase() + label.slice(1)
          : 'Content',

        status:
          row.status === 'pending'
            ? 'Submitted'
            : row.status === 'in_review'
              ? 'In review'
              : 'Reviewed',
      };
    });

    res.json({
      reports,
      hasMore: rows.length > REPORT_PAGE_SIZE,
    });

  } catch (error) {
    next(error);
  }
};