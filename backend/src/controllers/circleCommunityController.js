import { removeReportedComment } from '../repositories/commentModeration.js';
import { getFeedItemExtras } from '../repositories/feedRepo.js';
import { query, withTransaction } from '../db/client.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const canManage = (role) => ['owner', 'admin'].includes(role);
const canModerate = (role) => ['owner', 'admin', 'moderator'].includes(role);
const pageParams = (input) => {
  const page = Math.max(1, Number.parseInt(input.page, 10) || 1);
  const limit = Math.min(50, Math.max(1, Number.parseInt(input.limit, 10) || 20));
  return { page, limit, skip: (page - 1) * limit };
};
const respondError = (res, result) => {
  if (!result?.error) return false;
  res.status(result.status).json({
    error: result.error,
    ...(result.code ? { code: result.code } : {}),
  });
  return true;
};

const findCircle = async (circleIdOrSlug) => {
  const result = await query(
    `SELECT c.id::text AS "id", c.name, c.slug, c.owner_id::text AS "ownerId",
            c.visibility, c.status, c.settings, c.group_conversation_id::text AS "groupConversationId"
     FROM circles c
     WHERE (c.slug = $1 OR c.id = $2::uuid)
       AND c.status NOT IN ('deleted', 'suspended', 'archived')
     LIMIT 1`,
    [circleIdOrSlug, UUID.test(String(circleIdOrSlug)) ? circleIdOrSlug : null]
  );
  return result.rows[0] ?? null;
};

const getRole = async (circle, userId) => {
  if (!userId) return null;
  if (circle.ownerId === userId) return 'owner';
  const result = await query(
    `SELECT role FROM circle_memberships
     WHERE circle_id = $1 AND user_id = $2 AND status = 'active'`,
    [circle.id, userId]
  );
  return result.rows[0]?.role ?? null;
};

export const canViewCircle = (circle, membership, userId) =>
  circle?.status === 'active' &&
  (
    circle.ownerId === userId ||
    membership?.status === 'active' ||
    circle.visibility === 'public'
  );

const authorizeView = async (circle, userId, res) => {
  if (!circle) {
    res.status(404).json({ error: 'Circle not found or unavailable' });
    return false;
  }
  const role = await getRole(circle, userId);
  const membership = role
    ? { status: 'active' }
    : null;
  if (!canViewCircle(circle, membership, userId)) {
    res.status(404).json({ error: 'Circle not found or unavailable' });
    return false;
  }
  return role;
};

const contentConfig = {
  post: {
    table: 'posts', alias: 'p', state: `p.status = 'published'`,
    fields: `p.id::text AS "id", p.title, p.body,
      p.author_id::text AS "authorId", COALESCE(p.author_name, u.display_name) AS "authorName",
      COALESCE(p.author_initials, u.initials) AS "authorInitials",
      COALESCE(p.author_color, u.avatar_color) AS "authorColor",
      p.image_url AS "imageUrl", p.tags, p.visibility,
      p.created_at AS "createdAt", p.updated_at AS "updatedAt"`,
    time: 'p.created_at',
  },
  discussion: {
    table: 'discussions', alias: 'd', state: `d.status NOT IN ('removed', 'closed')`,
    fields: `d.id::text AS "id", d.title, d.body,
      d.author_id::text AS "authorId", COALESCE(d.author_name, u.display_name) AS "authorName",
      COALESCE(d.author_initials, u.initials) AS "authorInitials",
      COALESCE(d.author_color, u.avatar_color) AS "authorColor",
      d.image_url AS "imageUrl", d.category, d.tags, d.visibility,
      d.created_at AS "createdAt", d.updated_at AS "updatedAt"`,
    time: 'd.created_at',
  },
  knowledge: {
    table: 'knowledge_articles', alias: 'k', state: `k.status = 'published'`,
    fields: `k.id::text AS "id", k.title, k.subtitle,
      k.summary, k.content, k.body, k.author_id::text AS "authorId",
      COALESCE(k.author_name, u.display_name) AS "authorName",
      COALESCE(k.author_initials, u.initials) AS "authorInitials",
      COALESCE(k.author_color, u.avatar_color) AS "authorColor",
      k.cover_image AS "coverImage", k.category, k.tags, k.visibility,
      k.published_at AS "publishedAt", k.created_at AS "createdAt",
      k.updated_at AS "updatedAt"`,
    time: 'k.published_at',
  },
};


const viewerFields = (type, parameter) => ({
  post: `p.like_count AS "likeCount", EXISTS (SELECT 1 FROM post_likes WHERE post_id = p.id AND user_id = ${parameter}) AS "hasLiked"`,
  discussion: `d.votes, COALESCE((SELECT direction FROM discussion_votes WHERE discussion_id = d.id AND user_id = ${parameter}), 0) AS "viewerVote"`,
  knowledge: `(SELECT COUNT(*)::int FROM visible_knowledge_comments kc WHERE kc.article_id = k.id) AS "commentCount", k.helpful_votes AS "helpfulCount", k.read_time AS "readTime", k.reading_time_minutes AS "readTimeMinutes", EXISTS (SELECT 1 FROM knowledge_helpful_votes WHERE article_id = k.id AND user_id = ${parameter}) AS "hasVotedHelpful"`,
})[type];

export const getCircleContent = async (
  type,
  circleId,
  role,
  { limit, offset = 0, executeQuery = query, viewerId } = {}
) => {
  const config = contentConfig[type];
  if (!config) throw new Error(`Unsupported Circle content type: ${type}`);

  const visibility = role ? '' : `AND ${config.alias}.visibility = 'public'`;
  const params = [circleId, limit, offset];

  if (viewerId !== undefined) params.push(viewerId);

  const result = await executeQuery(
    `SELECT ${config.fields}${viewerId === undefined ? '' : ', ' + viewerFields(type, '$4')}
     FROM ${config.table} ${config.alias}
     JOIN users u ON u.id = ${config.alias}.author_id
     WHERE ${config.alias}.circle_id = $1 AND ${config.state} ${visibility}
     ORDER BY ${config.time} DESC, ${config.alias}.id DESC LIMIT $2 OFFSET $3`,
    params
  );

  const total = await executeQuery(
    `SELECT COUNT(*)::int AS total FROM ${config.table} ${config.alias}
     WHERE ${config.alias}.circle_id = $1 AND ${config.state} ${visibility}`,
    [circleId]
  );

  return { items: result.rows, total: total.rows[0].total };
};




const notifyMembers = async (client, circle, actorId, title) => {
  await client.query(
    `INSERT INTO notifications (
       recipient_id, actor_id, actor_name, type, title, target_type, target_id, circle_id
     )
     SELECT user_id, $2, 'Circle', 'system', $3, 'circle', $1, $1
     FROM circle_memberships
     WHERE circle_id = $1 AND status = 'active' AND user_id <> $2`,
    [circle.id, actorId, title]
  );
};

export const getCirclePosts = async (req, res, next) => {
  try {
    const circle = await findCircle(req.params.circleId);
    const role = await authorizeView(circle, req.user?.id, res);
    if (role === false) return;
    const { page, limit, skip } = pageParams(req.query);
    const { items, total } = await getCircleContent('post', circle.id, role, { limit, offset: skip });
    res.json({ posts: items, page, limit, total, hasMore: skip + items.length < total });
  } catch (err) {
    next(err);
  }
};

export const getCircleDiscussions = async (req, res, next) => {
  try {
    const circle = await findCircle(req.params.circleId);
    const role = await authorizeView(circle, req.user?.id, res);
    if (role === false) return;
    const { page, limit, skip } = pageParams(req.query);
    const { items, total } = await getCircleContent('discussion', circle.id, role, { limit, offset: skip });
    res.json({ discussions: items, page, limit, total, hasMore: skip + items.length < total });
  } catch (err) {
    next(err);
  }
};

export const getCircleKnowledge = async (req, res, next) => {
  try {
    const circle = await findCircle(req.params.circleId);
    const role = await authorizeView(circle, req.user?.id, res);
    if (role === false) return;
    const { page, limit, skip } = pageParams(req.query);
    const { items, total } = await getCircleContent('knowledge', circle.id, role, { limit, offset: skip });
    res.json({ articles: items, page, limit, total, hasMore: skip + items.length < total });
  } catch (err) {
    next(err);
  }
};

const getAnnouncements = async (circleId, limit, activeOnly = true) => {
  const result = await query(
    `SELECT id::text AS "id", circle_id::text AS "circleId",
            author_id::text AS "authorId", title, body, pinned,
            expires_at AS "expiresAt", status, created_at AS "createdAt",
            updated_at AS "updatedAt"
     FROM circle_announcements
     WHERE circle_id = $1
       AND ($3::boolean = FALSE OR (status = 'active' AND (expires_at IS NULL OR expires_at > NOW())))
     ORDER BY pinned DESC, created_at DESC LIMIT $2`,
    [circleId, limit, activeOnly]
  );
  return result.rows;
};

export const getCircleHome = async (req, res, next) => {
  try {
    const circle = await findCircle(req.params.circleId);
    const role = await authorizeView(circle, req.user?.id, res);
    if (role === false) return;
    const { page, limit, skip } = pageParams({ page: req.query.page, limit: req.query.limit || 5 });
    const options = { limit, offset: skip, viewerId: req.user?.id ?? null };
    const [posts, discussions, knowledge, announcements, featuredResult] = await Promise.all([
      getCircleContent('post', circle.id, role, options),
      getCircleContent('discussion', circle.id, role, options),
      getCircleContent('knowledge', circle.id, role, options),
      getAnnouncements(circle.id, 10),
      query(
        `SELECT id::text AS "id", circle_id::text AS "circleId",
                content_type AS "contentType", content_id::text AS "contentId",
                featured_by::text AS "featuredBy", sort_order AS "order",
                created_at AS "createdAt", updated_at AS "updatedAt"
         FROM circle_featured_content WHERE circle_id = $1
         ORDER BY sort_order, created_at DESC LIMIT $2`,
        [circle.id, Math.max(1, Math.min(20, circle.settings?.maxFeaturedContent || 5))]
      ),
    ]);
    const featured = [];
    for (const item of featuredResult.rows) {
      const config = contentConfig[item.contentType];
      if (!config) continue;
      const content = await query(
        `SELECT ${config.fields}, ${viewerFields(item.contentType, '$3')}
         FROM ${config.table} ${config.alias}
         JOIN users u ON u.id = ${config.alias}.author_id
         WHERE ${config.alias}.id = $1 AND ${config.alias}.circle_id = $2
           AND ${config.state} ${role ? '' : `AND ${config.alias}.visibility = 'public'`}`,
        [item.contentId, circle.id, options.viewerId]
      );
      if (content.rows[0]) featured.push({ ...item, content: content.rows[0] });
    }
    const tag = (item, type) => ({ ...item, circleId: circle.id, type });
    const enriched = await getFeedItemExtras([
      ...featured.map(item => tag(item.content, item.contentType)),
      ...posts.items.map(item => tag(item, 'post')),
      ...discussions.items.map(item => tag(item, 'discussion')),
      ...knowledge.items.map(item => tag(item, 'knowledge')),
    ], options.viewerId);
    const items = enriched.slice(featured.length);
    res.json({
      page, limit,
      totals: { posts: posts.total, discussions: discussions.total, knowledge: knowledge.total },
      posts: items.filter(item => item.type === 'post'),
      discussions: items.filter(item => item.type === 'discussion'),
      knowledge: items.filter(item => item.type === 'knowledge'),
      announcements,
      featured: featured.map((item, index) => ({ ...item, content: enriched[index] })),
    });
  } catch (err) {
    next(err);
  }
};

export const getCircleActivity = async (req, res, next) => {
  try {
    const circle = await findCircle(req.params.circleId);
    const role = await authorizeView(circle, req.user?.id, res);
    if (role === false) return;
    const { limit } = pageParams(req.query);
    const [posts, discussions, knowledge, announcements, members] = await Promise.all([
      getCircleContent('post', circle.id, role, { limit }),
      getCircleContent('discussion', circle.id, role, { limit }),
      getCircleContent('knowledge', circle.id, role, { limit }),
      query(
        `SELECT id::text AS "id", title, author_id::text AS "authorId", created_at AS "createdAt"
         FROM circle_announcements WHERE circle_id = $1 AND status = 'active'
         ORDER BY created_at DESC LIMIT $2`,
        [circle.id, limit]
      ),
      query(
        `SELECT cm.id::text AS "id", u.display_name AS "authorName",
                u.username, cm.joined_at AS "createdAt"
         FROM circle_memberships cm JOIN users u ON u.id = cm.user_id
         WHERE cm.circle_id = $1 AND cm.status = 'active'
         ORDER BY cm.joined_at DESC LIMIT $2`,
        [circle.id, limit]
      ),
    ]);
    const activity = [
      ...posts.items.map((item) => ({ type: 'post', ...item })),
      ...discussions.items.map((item) => ({ type: 'discussion', ...item })),
      ...knowledge.items.map((item) => ({ type: 'knowledge', ...item })),
      ...announcements.rows.map((item) => ({ type: 'announcement', ...item })),
      ...members.rows.filter((item) => item.createdAt).map((item) => ({ type: 'member_joined', ...item })),
    ]
      .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
      .slice(0, limit);
    res.json({ activity });
  } catch (err) {
    next(err);
  }
};

export const createAnnouncement = async (req, res, next) => {
  try {
    const circle = await findCircle(req.params.circleId);
    if (!circle) return res.status(404).json({ error: 'Circle not found' });
    const role = await getRole(circle, req.user.id);
    if (!canManage(role) && !(role === 'moderator' && circle.settings?.allowModeratorAnnouncements)) {
      return res.status(403).json({ error: 'Only authorized Circle managers can publish announcements' });
    }
    const title = typeof req.body.title === 'string' ? req.body.title.trim() : '';
    const body = typeof req.body.body === 'string' ? req.body.body.trim() : '';
    if (!title || title.length > 160 || !body || body.length > 5000) {
      return res.status(400).json({ error: 'Announcement title and body are required (160 and 5000 characters maximum)' });
    }
    const expiresAt = req.body.expiresAt ? new Date(req.body.expiresAt) : null;
    if (expiresAt && Number.isNaN(expiresAt.getTime())) return res.status(400).json({ error: 'Announcement expiration date is invalid' });
    const result = await withTransaction(async (client) => {
      const announcement = await client.query(
        `INSERT INTO circle_announcements (circle_id, author_id, title, body, expires_at)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id::text AS "id", circle_id::text AS "circleId",
                   author_id::text AS "authorId", title, body, pinned,
                   expires_at AS "expiresAt", status, created_at AS "createdAt",
                   updated_at AS "updatedAt"`,
        [circle.id, req.user.id, title, body, expiresAt]
      );
      await notifyMembers(client, circle, req.user.id, `New announcement in ${circle.name}: ${title}`);
      return announcement.rows[0];
    });
    res.status(201).json({ announcement: result });
  } catch (err) {
    next(err);
  }
};

const findAnnouncement = async (circleId, announcementId) => {
  if (!UUID.test(String(announcementId))) return null;
  const result = await query(
    `SELECT id::text AS "id", circle_id::text AS "circleId",
            author_id::text AS "authorId", title, body, pinned,
            expires_at AS "expiresAt", status, created_at AS "createdAt",
            updated_at AS "updatedAt"
     FROM circle_announcements
     WHERE id = $1 AND circle_id = $2 AND status = 'active'`,
    [announcementId, circleId]
  );
  return result.rows[0] ?? null;
};

export const updateAnnouncement = async (req, res, next) => {
  try {
    const circle = await findCircle(req.params.circleId);
    if (!circle) return res.status(404).json({ error: 'Circle not found' });
    const role = await getRole(circle, req.user.id);
    const existing = await findAnnouncement(circle.id, req.params.announcementId);
    if (!existing) return res.status(404).json({ error: 'Announcement not found' });
    if (!canManage(role) && existing.authorId !== req.user.id) {
      return res.status(403).json({ error: 'You cannot edit this announcement' });
    }
    const body = req.body || {};
    const title = body.title === undefined
      ? existing.title
      : typeof body.title === 'string' ? body.title.trim() : '';
    const text = body.body === undefined
      ? existing.body
      : typeof body.body === 'string' ? body.body.trim() : '';
    if (!title || title.length > 160) return res.status(400).json({ error: 'Title must be 160 characters or fewer' });
    if (!text || text.length > 5000) return res.status(400).json({ error: 'Body must be 5000 characters or fewer' });
    if (body.pinned !== undefined && !canManage(role)) {
      return res.status(403).json({ error: 'Only Circle managers can pin announcements' });
    }
    const expiresAt = body.expiresAt === undefined
      ? existing.expiresAt
      : body.expiresAt ? new Date(body.expiresAt) : null;
    if (expiresAt && Number.isNaN(expiresAt.getTime())) return res.status(400).json({ error: 'Announcement expiration date is invalid' });
    const result = await query(
      `UPDATE circle_announcements
       SET title = $3, body = $4, expires_at = $5,
           pinned = COALESCE($6, pinned), updated_at = NOW()
       WHERE id = $1 AND circle_id = $2
       RETURNING id::text AS "id", circle_id::text AS "circleId",
                 author_id::text AS "authorId", title, body, pinned,
                 expires_at AS "expiresAt", status, created_at AS "createdAt",
                 updated_at AS "updatedAt"`,
      [req.params.announcementId, circle.id, title, text, expiresAt, body.pinned === undefined ? null : Boolean(body.pinned)]
    );
    res.json({ announcement: result.rows[0] });
  } catch (err) {
    next(err);
  }
};

export const deleteAnnouncement = async (req, res, next) => {
  try {
    const circle = await findCircle(req.params.circleId);
    if (!circle) return res.status(404).json({ error: 'Circle not found' });
    const role = await getRole(circle, req.user.id);
    const announcement = await findAnnouncement(circle.id, req.params.announcementId);
    if (!announcement) return res.status(404).json({ error: 'Announcement not found' });
    if (!canManage(role) && announcement.authorId !== req.user.id) {
      return res.status(403).json({ error: 'You cannot delete this announcement' });
    }
    await query(
      `UPDATE circle_announcements SET status = 'deleted', updated_at = NOW() WHERE id = $1`,
      [req.params.announcementId]
    );
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
};

export const featureCircleContent = async (req, res, next) => {
  try {
    const circle = await findCircle(req.params.circleId);
    if (!circle) return res.status(404).json({ error: 'Circle not found' });
    if (!canManage(await getRole(circle, req.user.id))) {
      return res.status(403).json({ error: 'Circle owner or admin privileges required' });
    }
    const { contentType, contentId } = req.body || {};
    const config = contentConfig[contentType];
    if (!config || !UUID.test(String(contentId || ''))) {
      return res.status(400).json({ error: 'Valid Circle content is required' });
    }
    const maxFeatured = Math.max(1, Math.min(20, circle.settings?.maxFeaturedContent || 5));
    const result = await withTransaction(async (client) => {
      await client.query('SELECT id FROM circles WHERE id = $1 FOR UPDATE', [circle.id]);
      const content = await client.query(
        `SELECT id FROM ${config.table} ${config.alias}
         WHERE id = $1 AND circle_id = $2 AND ${config.state} FOR UPDATE`,
        [contentId, circle.id]
      );
      if (!content.rowCount) return { error: 'Content not found in this Circle', status: 404 };
      // Deleted or unpublished items are absent from the feed and cannot be unfeatured there.
      for (const [type, source] of Object.entries(contentConfig)) {
        await client.query(
          `DELETE FROM circle_featured_content f
           WHERE f.circle_id = $1 AND f.content_type = $2 AND NOT EXISTS (
             SELECT 1 FROM ${source.table} ${source.alias}
             WHERE ${source.alias}.id = f.content_id AND ${source.alias}.circle_id = f.circle_id AND ${source.state}
           )`,
          [circle.id, type]
        );
      }
      const count = await client.query(
        'SELECT COUNT(*)::int AS count, COALESCE(MAX(sort_order), -1) + 1 AS position FROM circle_featured_content WHERE circle_id = $1',
        [circle.id]
      );
      if (count.rows[0].count >= maxFeatured) {
        return { error: `This Circle can feature up to ${maxFeatured} items`, status: 409 };
      }
      const featured = await client.query(
        `INSERT INTO circle_featured_content (circle_id, content_type, content_id, featured_by, sort_order)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id::text AS "id", circle_id::text AS "circleId",
                   content_type AS "contentType", content_id::text AS "contentId",
                   featured_by::text AS "featuredBy", sort_order AS "order",
                   created_at AS "createdAt", updated_at AS "updatedAt"`,
        [circle.id, contentType, contentId, req.user.id, count.rows[0].position]
      );
      return { featured: featured.rows[0] };
    });
    if (respondError(res, result)) return;
    res.status(201).json(result);
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'This content is already featured' });
    next(err);
  }
};

export const unfeatureCircleContent = async (req, res, next) => {
  try {
    const circle = await findCircle(req.params.circleId);
    if (!circle) return res.status(404).json({ error: 'Circle not found' });
    if (!canManage(await getRole(circle, req.user.id))) return res.status(403).json({ error: 'Circle owner or admin privileges required' });
    const result = await query(
      'DELETE FROM circle_featured_content WHERE id = $1 AND circle_id = $2 RETURNING id',
      [req.params.featuredId, circle.id]
    );
    if (!result.rowCount) return res.status(404).json({ error: 'Featured item not found' });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
};

export const reorderCircleFeaturedContent = async (req, res, next) => {
  try {
    const circle = await findCircle(req.params.circleId);
    if (!circle) return res.status(404).json({ error: 'Circle not found' });
    if (!canManage(await getRole(circle, req.user.id))) return res.status(403).json({ error: 'Circle owner or admin privileges required' });
    const { orderedIds } = req.body || {};
    if (!Array.isArray(orderedIds) || orderedIds.some((id) => !UUID.test(String(id)))) {
      return res.status(400).json({ error: 'A list of featured item IDs is required' });
    }
    const result = await withTransaction(async (client) => {
      await client.query('SELECT id FROM circles WHERE id = $1 FOR UPDATE', [circle.id]);
      const records = await client.query(
        `SELECT id::text AS id FROM circle_featured_content
         WHERE circle_id = $1 AND id = ANY($2::uuid[])`,
        [circle.id, orderedIds]
      );
      if (records.rowCount !== orderedIds.length) return { error: 'The order contains invalid featured items', status: 400 };
      for (const [order, id] of orderedIds.entries()) {
        await client.query(
          `UPDATE circle_featured_content SET sort_order = $3, updated_at = NOW()
           WHERE id = $1 AND circle_id = $2`,
          [id, circle.id, order]
        );
      }
      return { success: true };
    });
    if (respondError(res, result)) return;
    res.json(result);
  } catch (err) {
    next(err);
  }
};

export const getCircleReports = async (req, res, next) => {
  try {
    const circle = await findCircle(req.params.circleId);
    if (!circle) return res.status(404).json({ error: 'Circle not found' });
    if (!canModerate(await getRole(circle, req.user.id))) return res.status(403).json({ error: 'Circle moderation privileges required' });
    const [reports, actions] = await Promise.all([
      query(
        `SELECT r.id::text AS "id", r.reporter_id::text AS "reporterId",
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
                END AS "targetParentId"
         FROM reports r JOIN users u ON u.id = r.reporter_id
         WHERE r.circle_id = $1 AND r.status IN ('pending', 'in_review')
         ORDER BY r.created_at DESC LIMIT 100`,
        [circle.id]
      ),
      query(
        `SELECT id::text AS "id", circle_id::text AS "circleId",
                actor_id::text AS "actorId", target_user_id::text AS "targetUserId",
                target_type AS "targetType", target_id::text AS "targetId",
                action, reason, metadata, created_at AS "createdAt"
         FROM circle_moderation_actions WHERE circle_id = $1
         ORDER BY created_at DESC LIMIT 100`,
        [circle.id]
      ),
    ]);
    res.json({ reports: reports.rows, actions: actions.rows });
  } catch (err) {
    next(err);
  }
};

const findReportTarget = async (targetType, targetId, circleId) => {
  const queries = {
    post: `SELECT author_id::text AS "authorId", circle_id::text AS "circleId" FROM posts WHERE id = $1`,
    discussion: `SELECT author_id::text AS "authorId", circle_id::text AS "circleId" FROM discussions WHERE id = $1`,
    post_reply: `SELECT c.author_id::text AS "authorId", p.circle_id::text AS "circleId"
                 FROM visible_post_replies c JOIN posts p ON p.id = c.post_id WHERE c.id = $1`,
    knowledge_comment: `SELECT c.author_id::text AS "authorId", COALESCE(a.circle_id, a.origin_circle_id)::text AS "circleId"
                        FROM visible_knowledge_comments c JOIN knowledge_articles a ON a.id = c.article_id WHERE c.id = $1`,
    contribution: `SELECT dc.author_id::text AS "authorId", d.circle_id::text AS "circleId"
                   FROM discussion_contributions dc JOIN discussions d ON d.id = dc.discussion_id WHERE dc.id = $1 AND dc.status = 'active'`,
    knowledge: `SELECT author_id::text AS "authorId", COALESCE(circle_id, origin_circle_id)::text AS "circleId"
                FROM knowledge_articles WHERE id = $1`,
    message: `SELECT m.sender_id::text AS "authorId", c.circle_id::text AS "circleId"
              FROM messages m JOIN conversations c ON c.id = m.conversation_id
              WHERE m.id = $1 AND c.type = 'circle_group'`,
  };
  if (!queries[targetType] || !UUID.test(String(targetId || ''))) return null;
  const result = await query(queries[targetType], [targetId]);
  const row = result.rows[0];
  return row && row.circleId === circleId ? row : null;
};

export const reportCircleContent = async (req, res, next) => {
  try {
    const circle = await findCircle(req.params.circleId);
    if (!circle) return res.status(404).json({ error: 'Circle not found or unavailable' });
    if (await authorizeView(circle, req.user.id, res) === false) return;
    const { targetType, targetId, reason, details } = req.body || {};
    if (!['post', 'discussion', 'contribution', 'post_reply', 'knowledge_comment', 'knowledge', 'message'].includes(targetType) ||
      !UUID.test(String(targetId || ''))) {
      return res.status(400).json({ error: 'Invalid report target' });
    }
    if (typeof reason !== 'string' || !reason.trim() || reason.length > 100) {
      return res.status(400).json({ error: 'A valid report reason is required' });
    }
    const target = await findReportTarget(targetType, targetId, circle.id);
    if (!target) return res.status(404).json({ error: 'Report target not found in this Circle' });
    if (target.authorId === req.user.id) return res.status(400).json({ error: 'You cannot report your own content' });
    const result = await query(
      `INSERT INTO reports (reporter_id, target_type, target_id, circle_id, reason, details)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id::text AS "id", reporter_id::text AS "reporterId",
                 target_type AS "targetType", target_id::text AS "targetId",
                 circle_id::text AS "circleId", reason, details, status,
                 created_at AS "createdAt"`,
      [req.user.id, targetType, targetId, circle.id, reason.trim(), typeof details === 'string' ? details.trim().slice(0, 1000) : '']
    );
    res.status(201).json({ report: result.rows[0] });
  } catch (err) {
    next(err);
  }
};

const removalConfig = {
  post: { table: 'posts', status: 'deleted', label: 'post', author: 'author_id' },
  discussion: { table: 'discussions', status: 'removed', label: 'discussion', author: 'author_id' },
  knowledge: { table: 'knowledge_articles', status: 'archived', label: 'Knowledge article', author: 'author_id' },
  message: { table: 'messages', status: 'removed', label: 'Circle message', author: 'sender_id' },
};

const removeReportedContentSql = async (client, report, actor, reason, circleId) => {
  if (['post_reply', 'knowledge_comment', 'contribution'].includes(report.targetType)) {
    return removeReportedComment(client, report, actor, reason, circleId);
  }
  const config = removalConfig[report.targetType];
  if (!config) return { error: `Reported ${report.targetType} content cannot be removed from this queue.`, status: 400 };
  let content = null;
  let conversationId = null;
  if (report.targetType === 'message') {
    const found = await client.query(
      `SELECT m.sender_id::text AS "authorId", m.moderation_status AS "previousStatus",
              c.circle_id::text AS "circleId", c.id::text AS "conversationId",
              c.last_message_id::text AS "lastMessageId", c.created_at AS "conversationCreatedAt"
       FROM messages m JOIN conversations c ON c.id = m.conversation_id
       WHERE m.id = $1 AND c.type = 'circle_group' FOR UPDATE OF m, c`,
      [report.targetId]
    );
    content = found.rows[0];
    conversationId = content?.conversationId;
  } else {
    const found = await client.query(
      `SELECT author_id::text AS "authorId", circle_id::text AS "circleId", status AS "previousStatus"
       FROM ${config.table} WHERE id = $1 FOR UPDATE`,
      [report.targetId]
    );
    content = found.rows[0];
    if (report.targetType === 'knowledge' && !content?.circleId) {
      const origin = await client.query(
        'SELECT origin_circle_id::text AS id FROM knowledge_articles WHERE id = $1',
        [report.targetId]
      );
      content && (content.circleId = origin.rows[0]?.id ?? null);
    }
  }
  if (!content) return { error: 'Reported content was not found.', status: 404 };
  if (circleId && content.circleId !== circleId) return { error: 'Reported content does not belong to this Circle.', status: 404 };
  if (!circleId && content.circleId) return { error: 'Circle content must be moderated by that Circle’s staff.', status: 403 };
  const previousStatus = content.previousStatus || 'active';
  if (report.targetType === 'message') {
    await client.query(
      `UPDATE messages SET moderation_status = 'removed', deleted_at = NOW(),
              deleted_by = $2, updated_at = NOW() WHERE id = $1`,
      [report.targetId, actor.id]
    );
    if (content.lastMessageId === report.targetId) {
      const newest = await client.query(
        `SELECT id, body, sender_id, created_at FROM messages
         WHERE conversation_id = $1 AND moderation_status = 'active'
         ORDER BY created_at DESC, id DESC LIMIT 1`,
        [conversationId]
      );
      const latest = newest.rows[0];
      await client.query(
        `UPDATE conversations SET last_message = $2, last_message_id = $3,
                last_message_sender_id = $4, last_message_at = COALESCE($5, $6), updated_at = NOW()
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
         type, title, message, reason, target_type, target_id, circle_id
       ) VALUES ($1, $2, $3, $4, 'MOD', 'content_deleted', $5, $6, $6, $7, $8, $9)`,
      [
        content.authorId, actor.id, actor.displayName || actor.username || 'Moderation team',
        actor.initials || 'MOD', `${config.label} removed by moderation`,
        reason, report.targetType, report.targetId, circleId,
      ]
    );
  }
  return { previousStatus, newStatus: config.status, content: { authorId: content.authorId } };
};

export const resolveCircleReport = async (req, res, next) => {
  try {
    const circle = await findCircle(req.params.circleId);
    if (!circle) return res.status(404).json({ error: 'Circle not found' });
    if (!canModerate(await getRole(circle, req.user.id))) {
      return res.status(403).json({ error: 'Circle moderation privileges required' });
    }
    const { status, action, actionTaken } = req.body || {};
    const isRemoval = action === 'remove_content';
    const reason = typeof actionTaken === 'string' ? actionTaken.trim().slice(0, 1000) : '';
    if (action !== undefined && !isRemoval) return res.status(400).json({ error: 'Invalid moderation action' });
    if (!isRemoval && !['actioned', 'dismissed', 'in_review'].includes(status)) {
      return res.status(400).json({ error: 'Invalid report status' });
    }
    if (isRemoval && !reason) {
      return res.status(400).json({ error: 'A removal reason is required and will be sent to the content author' });
    }
    const result = await withTransaction(async (client) => {
      const found = await client.query(
        `SELECT id::text AS id, reporter_id::text AS "reporterId",
                target_type AS "targetType", target_id::text AS "targetId",
                reason, status, action_taken AS "actionTaken"
         FROM reports WHERE id = $1 AND circle_id = $2 FOR UPDATE`,
        [req.params.reportId, circle.id]
      );
      const report = found.rows[0];
      if (!report) return { error: 'Circle report not found', status: 404 };
      if (['actioned', 'dismissed'].includes(report.status)) {
        return {
          error: 'Another reviewer already updated this report.',
          status: 409,
          code: 'REPORT_ALREADY_DECIDED',
        };
      }
      const removal = isRemoval
        ? await removeReportedContentSql(client, report, req.user, reason, circle.id)
        : null;
      if (removal?.error) return removal;
      const finalStatus = isRemoval ? 'actioned' : status;
      const actionTakenValue = reason || (typeof actionTaken === 'string' ? actionTaken.trim().slice(0, 1000) : '');
      const updatedReport = await client.query(
        `UPDATE reports SET status = $2, action_taken = $3,
                moderator_id = $4, updated_at = NOW()
         WHERE id = $1
         RETURNING id::text AS "id", reporter_id::text AS "reporterId",
                   target_type AS "targetType", target_id::text AS "targetId",
                   circle_id::text AS "circleId", reason, details, status,
                   action_taken AS "actionTaken", moderator_id::text AS "moderatorId",
                   created_at AS "createdAt", updated_at AS "updatedAt"`,
        [report.id, finalStatus, actionTakenValue, req.user.id]
      );
      const actionResult = await client.query(
        `INSERT INTO circle_moderation_actions (
           circle_id, actor_id, target_user_id, target_type, target_id, action, reason, metadata
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)
         RETURNING id::text AS "id", circle_id::text AS "circleId",
                   actor_id::text AS "actorId", target_user_id::text AS "targetUserId",
                   target_type AS "targetType", target_id::text AS "targetId",
                   action, reason, metadata, created_at AS "createdAt"`,
        [
          circle.id, req.user.id, removal?.content?.authorId ?? null,
          report.targetType, report.targetId,
          isRemoval ? 'report_content_removed' : `report_${finalStatus}`,
          actionTakenValue || report.reason,
          JSON.stringify({
            reportId: report.id,
            ...(removal ? { previousStatus: removal.previousStatus, newStatus: removal.newStatus } : {}),
          }),
        ]
      );
      return {
        report: updatedReport.rows[0],
        moderationAction: actionResult.rows[0],
        ...(removal ? { removedStatus: removal.newStatus } : {}),
      };
    });
    if (respondError(res, result)) return;
    res.json(result);
  } catch (err) {
    next(err);
  }
};

export const moderateDeleteCircleContent = async (req, res, next) => {
  try {
    const circle = await findCircle(req.params.circleId);
    if (!circle) return res.status(404).json({ error: 'Circle not found' });
    if (!canModerate(await getRole(circle, req.user.id))) {
      return res.status(403).json({ error: 'Circle moderation privileges required' });
    }
    const config = {
      post: { table: 'posts', status: 'deleted' },
      discussion: { table: 'discussions', status: 'removed' },
      knowledge: { table: 'knowledge_articles', status: 'archived' },
    }[req.params.contentType];
    if (!config || !UUID.test(String(req.params.contentId))) {
      return res.status(400).json({ error: 'Invalid Circle content target' });
    }
    const reason = typeof req.body.reason === 'string' ? req.body.reason.trim().slice(0, 500) : '';
    if (!reason) return res.status(400).json({ error: 'A moderation reason is required' });
    const result = await withTransaction(async (client) => {
      const found = await client.query(
        `SELECT author_id::text AS "authorId", status AS "previousStatus"
         FROM ${config.table} WHERE id = $1 AND circle_id = $2 FOR UPDATE`,
        [req.params.contentId, circle.id]
      );
      const content = found.rows[0];
      if (!content) return { error: 'Content not found in this Circle', status: 404 };
      if (content.previousStatus === config.status) return { error: 'This content has already been removed', status: 409 };
      await client.query(
        `UPDATE ${config.table} SET status = $2, updated_at = NOW() WHERE id = $1`,
        [req.params.contentId, config.status]
      );
      await client.query(
        `INSERT INTO circle_moderation_actions (
           circle_id, actor_id, target_user_id, target_type, target_id, action, reason, metadata
         ) VALUES ($1, $2, $3, $4, $5, 'content_deleted', $6, $7::jsonb)`,
        [
          circle.id, req.user.id, content.authorId, req.params.contentType,
          req.params.contentId, reason,
          JSON.stringify({ previousStatus: content.previousStatus, newStatus: config.status }),
        ]
      );
      if (content.authorId !== req.user.id) {
        await client.query(
          `INSERT INTO notifications (
             recipient_id, actor_id, actor_name, actor_initials,
             type, title, message, reason, target_type, target_id, circle_id
           ) VALUES ($1, $2, $3, $4, 'content_deleted', $5, $6, $6, $7, $8, $9)`,
          [
            content.authorId, req.user.id,
            req.user.displayName || req.user.username || 'Circle moderation',
            req.user.initials || 'MOD', `Content removed from ${circle.name}`,
            reason, req.params.contentType, req.params.contentId, circle.id,
          ]
        );
      }
      return { success: true, status: config.status };
    });
    if (respondError(res, result)) return;
    res.json(result);
  } catch (err) {
    next(err);
  }
};

export const getCircleAnalytics = async (req, res, next) => {
  try {
    const circle = await findCircle(req.params.circleId);
    if (!circle) return res.status(404).json({ error: 'Circle not found' });
    if (!canManage(await getRole(circle, req.user.id))) {
      return res.status(403).json({ error: 'Circle owner or admin privileges required' });
    }
    const result = await query(
      `SELECT
         (SELECT COUNT(*)::int FROM circle_memberships WHERE circle_id = $1 AND status = 'active') AS "activeMembers",
         (SELECT COUNT(*)::int FROM posts WHERE circle_id = $1 AND status = 'published') AS posts,
         (SELECT COUNT(*)::int FROM discussions WHERE circle_id = $1 AND status NOT IN ('removed', 'closed')) AS discussions,
         (SELECT COUNT(*)::int FROM knowledge_articles WHERE circle_id = $1 AND status = 'published') AS knowledge,
         (SELECT COUNT(*)::int FROM messages m JOIN conversations c ON c.id = m.conversation_id
          WHERE c.circle_id = $1 AND m.moderation_status = 'active') AS messages`,
      [circle.id]
    );
    res.json({ analytics: result.rows[0] });
  } catch (err) {
    next(err);
  }
};
