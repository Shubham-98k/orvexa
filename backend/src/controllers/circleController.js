import crypto from 'node:crypto';
import { query, withTransaction } from '../db/client.js';

const CIRCLE_CATEGORIES = [
  'Technology', 'Business', 'Education', 'Science', 'Health and Fitness',
  'Arts and Creativity', 'Books and Literature', 'Personal Finance', 'Lifestyle',
  'Gaming', 'Travel', 'Community', 'Other',
];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const circleColumns = `
  c.id::text AS "id", c.name, c.slug, c.description,
  c.owner_id::text AS "ownerId", c.icon, c.cover_theme AS "coverTheme",
  c.category, c.tags, c.avatar, c.cover_image AS "coverImage", c.rules,
  c.welcome_message AS "welcomeMessage",
  c.community_guidelines AS "communityGuidelines",
  c.join_policy AS "joinPolicy", c.visibility, c.status, c.settings,
  c.group_conversation_id::text AS "groupConversationId",
  c.members_count AS "membersCount", c.created_at AS "createdAt",
  c.updated_at AS "updatedAt"`;
const settingNames = [
  'allowVisitorPosts', 'allowVisitorDiscussions', 'allowMemberInvites',
  'allowModeratorRemoval', 'allowModeratorAnnouncements', 'maxFeaturedContent',
];
const memberRoles = ['owner', 'admin', 'moderator', 'member'];
const managerRoles = ['owner', 'admin'];
const moderatorRoles = ['owner', 'admin', 'moderator'];

export const canManageCircle = (role) => managerRoles.includes(role);
export const canModerateCircle = (role) => moderatorRoles.includes(role);

export const canLeaveCircle = (circle, membership) =>
  membership?.status === 'active' &&
  circle.ownerId !== membership.userId &&
  membership.role !== 'owner';

const respondError = (res, result) => {
  if (!result?.error) return false;
  res.status(result.status).json({ error: result.error });
  return true;
};

const resolveCircle = async (circleIdOrSlug, client = null) => {
  const execute = client ? client.query.bind(client) : query;
  const result = await execute(
    `SELECT ${circleColumns}
     FROM circles c
     WHERE (c.slug = $1 OR c.id = $2::uuid)
       AND c.status NOT IN ('deleted', 'suspended', 'archived')
     LIMIT 1`,
    [circleIdOrSlug, UUID.test(String(circleIdOrSlug)) ? circleIdOrSlug : null]
  );
  return result.rows[0] ?? null;
};

const getMembership = async (circleId, userId, client = null, lock = false) => {
  if (!userId) return null;
  const execute = client ? client.query.bind(client) : query;
  const result = await execute(
    `SELECT id::text AS "id", circle_id::text AS "circleId",
            user_id::text AS "userId", role, status,
            invited_by::text AS "invitedBy", approved_by::text AS "approvedBy",
            approved_at AS "approvedAt", joined_at AS "joinedAt",
            removed_by::text AS "removedBy", removed_at AS "removedAt",
            ban_reason AS "banReason", ban_expires_at AS "banExpiresAt",
            muted_until AS "mutedUntil", mute_reason AS "muteReason",
            muted_by::text AS "mutedBy", created_at AS "createdAt",
            updated_at AS "updatedAt"
     FROM circle_memberships
     WHERE circle_id = $1 AND user_id = $2
     ${lock ? 'FOR UPDATE' : ''}`,
    [circleId, userId]
  );
  return result.rows[0] ?? null;
};

const getRole = async (circle, userId, client = null) => {
  if (!userId) return null;
  if (circle.ownerId === userId) return 'owner';
  const membership = await getMembership(circle.id, userId, client);
  return membership?.status === 'active' ? membership.role : null;
};

const requireRole = async (circle, userId, roles, res, client = null) => {
  const role = await getRole(circle, userId, client);
  if (!roles.includes(role)) {
    res.status(403).json({
      error: roles.includes('admin') && roles.length === 2
        ? 'Circle owner or admin privileges required'
        : 'Circle moderator privileges required',
    });
    return null;
  }
  return role;
};

const upsertMembership = async (client, circleId, userId, role, status, extra = {}) => {
  const fields = {
    invited_by: extra.invitedBy ?? null,
    approved_by: extra.approvedBy ?? null,
    approved_at: extra.approvedAt ?? null,
    joined_at: extra.joinedAt ?? null,
    removed_by: extra.removedBy ?? null,
    removed_at: extra.removedAt ?? null,
    ban_reason: extra.banReason ?? '',
    ban_expires_at: extra.banExpiresAt ?? null,
    muted_until: extra.mutedUntil ?? null,
    mute_reason: extra.muteReason ?? '',
    muted_by: extra.mutedBy ?? null,
  };
  await client.query(
    `INSERT INTO circle_memberships (
       circle_id, user_id, role, status, invited_by, approved_by, approved_at,
       joined_at, removed_by, removed_at, ban_reason, ban_expires_at,
       muted_until, mute_reason, muted_by
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
     ON CONFLICT (circle_id, user_id) DO UPDATE SET
       role = EXCLUDED.role, status = EXCLUDED.status,
       invited_by = EXCLUDED.invited_by, approved_by = EXCLUDED.approved_by,
       approved_at = EXCLUDED.approved_at, joined_at = EXCLUDED.joined_at,
       removed_by = EXCLUDED.removed_by, removed_at = EXCLUDED.removed_at,
       ban_reason = EXCLUDED.ban_reason, ban_expires_at = EXCLUDED.ban_expires_at,
       muted_until = EXCLUDED.muted_until, mute_reason = EXCLUDED.mute_reason,
       muted_by = EXCLUDED.muted_by, updated_at = NOW()`,
    [
      circleId, userId, role, status, fields.invited_by, fields.approved_by,
      fields.approved_at, fields.joined_at, fields.removed_by, fields.removed_at,
      fields.ban_reason, fields.ban_expires_at, fields.muted_until,
      fields.mute_reason, fields.muted_by,
    ]
  );
};

const syncCircleGroup = async (client, circle, actorId = null) => {
  let result = await client.query(
    `SELECT id::text AS id, created_at AS "createdAt"
     FROM conversations WHERE type = 'circle_group' AND circle_id = $1`,
    [circle.id]
  );
  let conversation = result.rows[0];
  if (!conversation) {
    result = await client.query(
      `INSERT INTO conversations (type, circle_id, created_by, last_message_at)
       VALUES ('circle_group', $1, $2, COALESCE($3, NOW()))
       ON CONFLICT (circle_id) WHERE type = 'circle_group' AND circle_id IS NOT NULL
       DO UPDATE SET circle_id = EXCLUDED.circle_id
       RETURNING id::text AS id, created_at AS "createdAt"`,
      [circle.id, actorId || circle.ownerId, circle.createdAt]
    );
    conversation = result.rows[0];
  }
  await client.query(
    `UPDATE circles SET group_conversation_id = $2 WHERE id = $1`,
    [circle.id, conversation.id]
  );
  await client.query(
    `INSERT INTO conversation_participants (conversation_id, user_id)
     SELECT $1, cm.user_id FROM circle_memberships cm
     WHERE cm.circle_id = $2 AND cm.status = 'active'
     ON CONFLICT (conversation_id, user_id) DO NOTHING`,
    [conversation.id, circle.id]
  );
  await client.query(
    `DELETE FROM conversation_participants cp
     WHERE cp.conversation_id = $1
       AND NOT EXISTS (
         SELECT 1 FROM circle_memberships cm
         WHERE cm.circle_id = $2 AND cm.user_id = cp.user_id AND cm.status = 'active'
       )`,
    [conversation.id, circle.id]
  );
  const count = await client.query(
    `SELECT COUNT(*)::int AS count FROM circle_memberships
     WHERE circle_id = $1 AND status = 'active'`,
    [circle.id]
  );
  await client.query(
    `UPDATE circles SET members_count = $2, updated_at = NOW() WHERE id = $1`,
    [circle.id, count.rows[0].count]
  );
  return { id: conversation.id, type: 'circle_group', circleId: circle.id };
};

const notifyCircleUser = async (client, { recipientId, actorId, circle, title, type = 'system' }) => {
  await client.query(
    `INSERT INTO notifications (
       recipient_id, actor_id, actor_name, type, title, target_type, target_id, circle_id, time_text
     )
     VALUES ($1, $2, 'Orvexa Circle', $3, $4, 'circle', $5, $5, 'Just now')`,
    [recipientId, actorId, type, title, circle.id]
  );
};

const membershipById = async (circleId, userId, client, lock = false) => {
  const membership = await getMembership(circleId, userId, client, lock);
  return membership;
};

const ensureActiveCircle = async (circleIdOrSlug, client = null) => {
  const circle = await resolveCircle(circleIdOrSlug, client);
  if (!circle || circle.status !== 'active') return null;
  return circle;
};

const decorateCircle = async (circle, userId, client = null) => {
  const execute = client ? client.query.bind(client) : query;
  const [membership, count] = await Promise.all([
    getMembership(circle.id, userId, client),
    execute(
      `SELECT COUNT(*)::int AS count FROM circle_memberships
       WHERE circle_id = $1 AND status = 'active'`,
      [circle.id]
    ),
  ]);
  return {
    ...circle,
    membersCount: count.rows[0].count || (circle.ownerId ? 1 : 0),
    joined: membership?.status === 'active' || circle.ownerId === userId,
    membershipStatus: membership?.status || (circle.ownerId === userId ? 'active' : null),
    role: membership?.role || (circle.ownerId === userId ? 'owner' : null),
  };
};

export const getCircleCategories = async (_req, res) =>
  res.json({ categories: CIRCLE_CATEGORIES });

export const getCircles = async (req, res, next) => {
  try {
    const category = req.query.category && req.query.category !== 'All'
      ? String(req.query.category)
      : null;
    const search = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const joinedOnly = req.query.scope === 'joined';
    if (joinedOnly && !req.user) return res.status(401).json({ error: 'Authentication required' });
    const params = [req.user?.id ?? null];
    const filters = [`c.status = 'active'`];
    if (category) {
      params.push(category);
      filters.push(`c.category = $${params.length}`);
    }
    if (search) {
      params.push(`%${search}%`);
      filters.push(`(c.name ILIKE $${params.length} OR c.description ILIKE $${params.length}
        OR c.category ILIKE $${params.length} OR array_to_string(c.tags, ' ') ILIKE $${params.length})`);
    }
    if (joinedOnly) {
      filters.push(`(c.owner_id = $1 OR EXISTS (
        SELECT 1 FROM circle_memberships joined_membership
        WHERE joined_membership.circle_id = c.id AND joined_membership.user_id = $1
          AND joined_membership.status = 'active'
      ))`);
    } else {
      filters.push(`(c.visibility = 'public' OR c.owner_id = $1 OR EXISTS (
        SELECT 1 FROM circle_memberships joined_membership
        WHERE joined_membership.circle_id = c.id AND joined_membership.user_id = $1
          AND joined_membership.status = 'active'
      ))`);
    }
    const result = await query(
      `SELECT ${circleColumns},
              (SELECT COUNT(*)::int FROM circle_memberships cm
               WHERE cm.circle_id = c.id AND cm.status = 'active') AS "activeMembersCount",
              cm.role AS "viewerRole", cm.status AS "membershipStatus"
       FROM circles c
       LEFT JOIN circle_memberships cm ON cm.circle_id = c.id AND cm.user_id = $1
       WHERE ${filters.join('\n AND ')}
       ORDER BY c.updated_at DESC LIMIT 100`,
      params
    );
    res.json({
      circles: result.rows.map((circle) => {
        const { activeMembersCount, viewerRole, ...data } = circle;
        const legacyOwner = req.user && circle.ownerId === req.user.id;
        return {
          ...data,
          membersCount: activeMembersCount || (circle.ownerId ? 1 : 0),
          joined: circle.membershipStatus === 'active' || Boolean(legacyOwner),
          membershipStatus: circle.membershipStatus || (legacyOwner ? 'active' : null),
          role: viewerRole || (legacyOwner ? 'owner' : null),
        };
      }),
    });
  } catch (err) {
    next(err);
  }
};

export const getJoinedCircles = async (req, res, next) =>
  getCircles({ ...req, query: { ...req.query, scope: 'joined' } }, res, next);

export const getCircleById = async (req, res, next) => {
  try {
    const circle = await resolveCircle(req.params.circleId);
    if (!circle || ['deleted', 'suspended', 'archived'].includes(circle.status)) {
      return res.status(404).json({ error: 'Circle not found or unavailable' });
    }
    const membership = await getMembership(circle.id, req.user?.id);
    const publiclyVisible = circle.visibility === 'public' && circle.status === 'active';
    if (!publiclyVisible && membership?.status !== 'active' && circle.ownerId !== req.user?.id) {
      return res.status(404).json({ error: 'Circle not found or unavailable' });
    }
    const conversation = await withTransaction((client) => syncCircleGroup(client, circle));
    const data = await decorateCircle(circle, req.user?.id);
    res.json({
      circle: {
        ...data,
        groupConversationId: conversation.id,
      },
    });
  } catch (err) {
    next(err);
  }
};

export const createCircle = async (req, res, next) => {
  try {
    const body = req.body || {};
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const description = typeof body.description === 'string' ? body.description.trim() : '';
    if (name.length < 3 || name.length > 60) {
      return res.status(400).json({ error: 'Circle name must be between 3 and 60 characters' });
    }
    if (!description || description.length > 1000) {
      return res.status(400).json({ error: 'Circle description is required and must be 1000 characters or fewer' });
    }
    if (body.category && !CIRCLE_CATEGORIES.includes(body.category)) {
      return res.status(400).json({ error: 'Choose a valid Circle category' });
    }
    if (body.visibility && !['public', 'private', 'hidden'].includes(body.visibility)) {
      return res.status(400).json({ error: 'Invalid Circle visibility' });
    }
    if (body.joinPolicy && !['open', 'approval_required', 'invite_only'].includes(body.joinPolicy)) {
      return res.status(400).json({ error: 'Invalid Circle joining policy' });
    }
    if (body.settings !== undefined) {
      const error = validateSettings(body.settings);
      if (error) return res.status(400).json({ error });
    }
    const result = await withTransaction(async (client) => {
      const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') ||
        `circle-${crypto.randomBytes(3).toString('hex')}`;
      const slugResult = await client.query(
        `SELECT EXISTS(SELECT 1 FROM circles WHERE slug = $1) AS exists`,
        [base]
      );
      const slug = slugResult.rows[0].exists
        ? `${base}-${crypto.randomBytes(3).toString('hex')}`
        : base;
      const inserted = await client.query(
        `INSERT INTO circles AS c (
           name, slug, description, owner_id, category, visibility, join_policy,
           tags, avatar, cover_image, rules, welcome_message, community_guidelines, settings
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14::jsonb)
         RETURNING ${circleColumns}`,
        [
          name, slug, description, req.user.id, body.category || 'Other',
          body.visibility || 'public', body.joinPolicy || 'open',
          cleanStringArray(body.tags, 10), cleanText(body.avatar),
          cleanText(body.coverImage), cleanStringArray(body.rules, 10),
          cleanText(body.welcomeMessage, 1000), cleanText(body.communityGuidelines, 3000),
          JSON.stringify({ ...defaultSettings, ...(body.settings || {}) }),
        ]
      );
      const circle = inserted.rows[0];
      await upsertMembership(client, circle.id, req.user.id, 'owner', 'active', {
        joinedAt: new Date(), approvedBy: req.user.id, approvedAt: new Date(),
      });
      const conversation = await syncCircleGroup(client, circle, req.user.id);
      return { circle, conversation };
    });
    res.status(201).json({
      circle: {
        ...result.circle,
        groupConversationId: result.conversation.id,
        membersCount: 1,
        joined: true,
        membershipStatus: 'active',
        role: 'owner',
      },
      conversation: result.conversation,
    });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'A Circle with this name already exists' });
    next(err);
  }
};

const defaultSettings = {
  allowVisitorPosts: false,
  allowVisitorDiscussions: false,
  allowMemberInvites: false,
  allowModeratorRemoval: false,
  allowModeratorAnnouncements: false,
  maxFeaturedContent: 5,
};

const cleanText = (value, limit = 1000) =>
  typeof value === 'string' ? value.trim().slice(0, limit) : '';
const cleanStringArray = (value, limit) =>
  Array.isArray(value)
    ? value.filter((item) => typeof item === 'string').map((item) => item.trim()).filter(Boolean).slice(0, limit)
    : [];
const validateSettings = (settings) => {
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) return 'Settings must be an object';
  for (const [key, value] of Object.entries(settings)) {
    if (!settingNames.includes(key)) return `Unsupported Circle setting: ${key}`;
    if (key === 'maxFeaturedContent') {
      if (!Number.isInteger(value) || value < 1 || value > 20) return 'maxFeaturedContent must be between 1 and 20';
    } else if (typeof value !== 'boolean') return `${key} must be a boolean`;
  }
  return null;
};

export const updateCircle = async (req, res, next) => {
  try {
    const circle = await resolveCircle(req.params.circleId);
    if (!circle) return res.status(404).json({ error: 'Circle not found' });
    const role = await getRole(circle, req.user.id);
    if (!moderatorRoles.includes(role)) return res.status(403).json({ error: 'Circle moderator privileges required' });
    const body = req.body || {};
    if (role !== 'owner' && (body.visibility !== undefined || body.joinPolicy !== undefined || body.settings !== undefined)) {
      return res.status(403).json({ error: 'Only the Circle owner can change visibility, joining policy, or settings' });
    }
    if (!canManageCircle(role)) {
      return res.status(403).json({ error: 'Circle owner or admin privileges required' });
    }
    if (body.name !== undefined && (typeof body.name !== 'string' || body.name.trim().length < 3 || body.name.trim().length > 60)) {
      return res.status(400).json({ error: 'Circle name must be between 3 and 60 characters' });
    }
    if (body.description !== undefined && (!String(body.description).trim() || String(body.description).trim().length > 1000)) {
      return res.status(400).json({ error: 'Circle description is required and must be 1000 characters or fewer' });
    }
    if (body.category !== undefined && !CIRCLE_CATEGORIES.includes(body.category)) {
      return res.status(400).json({ error: 'Choose a valid Circle category' });
    }
    if (body.visibility !== undefined && !['public', 'private', 'hidden'].includes(body.visibility)) {
      return res.status(400).json({ error: 'Invalid Circle visibility' });
    }
    if (body.joinPolicy !== undefined && !['open', 'approval_required', 'invite_only'].includes(body.joinPolicy)) {
      return res.status(400).json({ error: 'Invalid Circle joining policy' });
    }
    if (body.settings !== undefined) {
      const error = validateSettings(body.settings);
      if (error) return res.status(400).json({ error });
    }
    const name = body.name === undefined ? circle.name : body.name.trim();
    const slugBase = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
    const updated = await query(
      `UPDATE circles AS c
       SET name = $2, slug = $3,
           description = COALESCE($4, description),
           category = COALESCE($5, category),
           visibility = COALESCE($6, visibility),
           join_policy = COALESCE($7, join_policy),
           tags = COALESCE($8, tags),
           avatar = COALESCE($9, avatar),
           cover_image = COALESCE($10, cover_image),
           rules = COALESCE($11, rules),
           welcome_message = COALESCE($12, welcome_message),
           community_guidelines = COALESCE($13, community_guidelines),
           settings = CASE WHEN $14::jsonb IS NULL THEN settings ELSE settings || $14::jsonb END,
           updated_at = NOW()
       WHERE id = $1
       RETURNING ${circleColumns}`,
      [
        circle.id, name, slugBase || circle.slug,
        body.description === undefined ? null : body.description.trim(),
        body.category ?? null, body.visibility ?? null, body.joinPolicy ?? null,
        Array.isArray(body.tags) ? cleanStringArray(body.tags, 10) : null,
        body.avatar === undefined ? null : cleanText(body.avatar),
        body.coverImage === undefined ? null : cleanText(body.coverImage),
        Array.isArray(body.rules) ? cleanStringArray(body.rules, 10) : null,
        body.welcomeMessage === undefined ? null : cleanText(body.welcomeMessage),
        body.communityGuidelines === undefined ? null : cleanText(body.communityGuidelines, 3000),
        body.settings === undefined ? null : JSON.stringify(body.settings),
      ]
    );
    res.json({ circle: updated.rows[0] });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'Circle name or URL is already in use' });
    next(err);
  }
};

export const deleteCircle = async (req, res, next) => {
  try {
    const circle = await resolveCircle(req.params.circleId);
    if (!circle) return res.status(404).json({ error: 'Circle not found' });
    if (await getRole(circle, req.user.id) !== 'owner') {
      return res.status(403).json({ error: 'Only the Circle owner can archive this Circle' });
    }
    await query(`UPDATE circles SET status = 'archived', updated_at = NOW() WHERE id = $1`, [circle.id]);
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
};

export const joinCircle = async (req, res, next) => {
  try {
    const result = await withTransaction(async (client) => {
      const circle = await ensureActiveCircle(req.params.circleId, client);
      if (!circle) return { error: 'Circle not found', status: 404 };
      const userId = req.user.id;
      let existing = await membershipById(circle.id, userId, client, true);
      if (circle.ownerId === userId || existing?.status === 'active') {
        await syncCircleGroup(client, circle, userId);
        const count = await client.query(
          `SELECT members_count AS count FROM circles WHERE id = $1`,
          [circle.id]
        );
        return { joined: true, status: 'active', membersCount: count.rows[0].count };
      }
      if (existing?.status === 'banned') {
        if (!existing.banExpiresAt || new Date(existing.banExpiresAt) > new Date()) {
          return { error: 'You are banned from this Circle', status: 403 };
        }
        await upsertMembership(client, circle.id, userId, existing.role || 'member', 'removed', {
          banReason: '', banExpiresAt: null,
        });
        existing = null;
      }
      if (existing?.status === 'pending') return { joined: false, status: 'pending', statusCode: 202 };
      if (circle.joinPolicy === 'invite_only') return { error: 'This Circle is invite-only', status: 403 };
      if (circle.joinPolicy === 'approval_required') {
        await upsertMembership(client, circle.id, userId, 'member', 'pending');
        await notifyManagers(client, circle, userId);
        return { joined: false, status: 'pending', statusCode: 202 };
      }
      await upsertMembership(client, circle.id, userId, 'member', 'active', {
        approvedBy: userId, approvedAt: new Date(), joinedAt: new Date(),
      });
      await syncCircleGroup(client, circle, userId);
      await notifyCircleUser(client, {
        recipientId: circle.ownerId, actorId: userId, circle,
        title: `A new member joined ${circle.name}`, type: 'circle_join',
      });
      const count = await client.query('SELECT members_count AS count FROM circles WHERE id = $1', [circle.id]);
      return { joined: true, status: 'active', membersCount: count.rows[0].count };
    });
    if (respondError(res, result)) return;
    res.status(result.statusCode || 200).json(result);
  } catch (err) {
    next(err);
  }
};

const notifyManagers = async (client, circle, actorId) => {
  const managers = await client.query(
    `SELECT user_id::text AS id FROM circle_memberships
     WHERE circle_id = $1 AND role IN ('owner', 'admin') AND status = 'active'`,
    [circle.id]
  );
  for (const { id } of managers.rows) {
    await notifyCircleUser(client, {
      recipientId: id, actorId, circle,
      title: `A new member requested to join ${circle.name}`,
    });
  }
};

export const leaveCircle = async (req, res, next) => {
  try {
    const result = await withTransaction(async (client) => {
      const circle = await resolveCircle(req.params.circleId, client);
      if (!circle) return { error: 'Circle not found', status: 404 };
      const member = await getMembership(circle.id, req.user.id, client, true);
      if (!member || member.status !== 'active') {
        return { error: 'You are not an active member of this Circle', status: 400 };
      }
      if (!canLeaveCircle(circle, member)) {
        return { error: 'Transfer Circle ownership before leaving', status: 400 };
      }
      await upsertMembership(client, circle.id, req.user.id, member.role, 'removed', {
        removedAt: new Date(), removedBy: req.user.id,
      });
      await syncCircleGroup(client, circle, req.user.id);
      const count = await client.query('SELECT members_count AS count FROM circles WHERE id = $1', [circle.id]);
      return { left: true, membersCount: count.rows[0].count, circleId: circle.id };
    });
    if (respondError(res, result)) return;
    req.app.get('io')?.to(`user:${req.user.id}`).emit('circle_membership_removed', {
      circleId: result.circleId,
    });
    res.json({ left: result.left, membersCount: result.membersCount });
  } catch (err) {
    next(err);
  }
};

export const getCircleMembers = async (req, res, next) => {
  try {
    const circle = await resolveCircle(req.params.circleId);
    if (!circle) return res.status(404).json({ error: 'Circle not found or unavailable' });
    const viewerMembership = await getMembership(circle.id, req.user?.id);
    const viewerIsOwner = req.user?.id === circle.ownerId;
    const publiclyVisible = circle.visibility === 'public' && circle.status === 'active';
    if (!publiclyVisible && viewerMembership?.status !== 'active' && !viewerIsOwner) {
      return res.status(404).json({ error: 'Circle not found or unavailable' });
    }
    const role = viewerIsOwner ? 'owner' : viewerMembership?.status === 'active' ? viewerMembership.role : null;
    const requestedStatus = ['pending', 'banned'].includes(req.query.status) ? req.query.status : 'active';
    if (['pending', 'banned'].includes(requestedStatus) && !managerRoles.includes(role)) {
      return res.status(403).json({ error: 'Circle owner or admin privileges required' });
    }
    const members = await query(
      `SELECT cm.id::text AS "id", cm.circle_id::text AS "circleId",
              jsonb_build_object(
                'id', u.id::text, 'displayName', u.display_name,
                'username', u.username, 'initials', u.initials,
                'avatarColor', u.avatar_color, 'avatar', u.avatar
              ) AS "userId",
              cm.role, cm.status, cm.invited_by::text AS "invitedBy",
              cm.approved_by::text AS "approvedBy", cm.approved_at AS "approvedAt",
              cm.joined_at AS "joinedAt", cm.removed_at AS "removedAt",
              cm.ban_reason AS "banReason", cm.ban_expires_at AS "banExpiresAt",
              cm.muted_until AS "mutedUntil", cm.mute_reason AS "muteReason",
              cm.created_at AS "createdAt", cm.updated_at AS "updatedAt"
       FROM circle_memberships cm JOIN users u ON u.id = cm.user_id
       WHERE cm.circle_id = $1 AND cm.status = $2
       ORDER BY CASE cm.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1
         WHEN 'moderator' THEN 2 ELSE 3 END, cm.joined_at DESC NULLS LAST
       LIMIT 200`,
      [circle.id, requestedStatus]
    );
    res.json({ members: members.rows });
  } catch (err) {
    next(err);
  }
};

export const getMembershipRequests = async (req, res, next) => {
  try {
    const circle = await resolveCircle(req.params.circleId);
    if (!circle) return res.status(404).json({ error: 'Circle not found' });
    if (!await requireRole(circle, req.user.id, managerRoles, res)) return;
    const requests = await query(
      `SELECT cm.id::text AS "id", cm.circle_id::text AS "circleId",
              jsonb_build_object(
                'id', u.id::text, 'displayName', u.display_name,
                'username', u.username, 'initials', u.initials,
                'avatarColor', u.avatar_color, 'avatar', u.avatar
              ) AS "userId",
              cm.role, cm.status, cm.created_at AS "createdAt"
       FROM circle_memberships cm JOIN users u ON u.id = cm.user_id
       WHERE cm.circle_id = $1 AND cm.status = 'pending'
       ORDER BY cm.created_at ASC LIMIT 100`,
      [circle.id]
    );
    res.json({ requests: requests.rows });
  } catch (err) {
    next(err);
  }
};

export const reviewMembershipRequest = async (req, res, next, forcedDecision = null) => {
  try {
    const decision = forcedDecision || req.body?.decision;
    if (!['approve', 'reject'].includes(decision)) {
      return res.status(400).json({ error: 'Decision must be approve or reject' });
    }
    const result = await withTransaction(async (client) => {
      const circle = await resolveCircle(req.params.circleId, client);
      if (!circle) return { error: 'Circle not found', status: 404 };
      if (!await getRole(circle, req.user.id, client) || !managerRoles.includes(await getRole(circle, req.user.id, client))) {
        return { error: 'Circle owner or admin privileges required', status: 403 };
      }
      const requestResult = await client.query(
        `SELECT user_id::text AS "userId", role, status
         FROM circle_memberships
         WHERE id = $1 AND circle_id = $2 AND status = 'pending'
         FOR UPDATE`,
        [req.params.requestId, circle.id]
      );
      const member = requestResult.rows[0];
      if (!member || member.status !== 'pending') {
        return { error: 'Membership request not found', status: 404 };
      }
      const status = decision === 'approve' ? 'active' : 'rejected';
      await upsertMembership(client, circle.id, member.userId, member.role, status, {
        approvedBy: req.user.id,
        approvedAt: new Date(),
        joinedAt: decision === 'approve' ? new Date() : null,
      });
      if (decision === 'approve') await syncCircleGroup(client, circle, req.user.id);
      await notifyCircleUser(client, {
        recipientId: member.userId, actorId: req.user.id, circle,
        title: decision === 'approve'
          ? `Your request to join ${circle.name} was approved`
          : `Your request to join ${circle.name} was declined`,
      });
      return { success: true, status };
    });
    if (respondError(res, result)) return;
    res.json(result);
  } catch (err) {
    next(err);
  }
};

export const approveMembershipRequest = (req, res, next) =>
  reviewMembershipRequest(req, res, next, 'approve');
export const rejectMembershipRequest = (req, res, next) =>
  reviewMembershipRequest(req, res, next, 'reject');

export const changeMemberRole = async (req, res, next) => {
  try {
    const result = await withTransaction(async (client) => {
      const circle = await resolveCircle(req.params.circleId, client);
      if (!circle) return { error: 'Circle not found', status: 404 };
      const actorRole = await getRole(circle, req.user.id, client);
      const role = req.body?.role;
      if (!['admin', 'moderator', 'member'].includes(role)) return { error: 'Invalid Circle role', status: 400 };
      const target = await getMembership(circle.id, req.params.userId, client, true);
      if (!target || target.status !== 'active') return { error: 'Active Circle member not found', status: 404 };
      if (target.role === 'owner') return { error: 'Circle ownership cannot be changed through role management', status: 400 };
      if (actorRole !== 'owner' && !(actorRole === 'admin' && role !== 'admin' && target.role !== 'admin')) {
        return { error: 'You cannot assign or change this Circle role', status: 403 };
      }
      await upsertMembership(client, circle.id, target.userId, role, 'active');
      await client.query(
        `INSERT INTO circle_moderation_actions (
           circle_id, actor_id, target_user_id, target_type, target_id, action, metadata
         ) VALUES ($1, $2, $3, 'member', $3, 'member_role_changed', $4::jsonb)`,
        [circle.id, req.user.id, target.userId, JSON.stringify({ previousRole: target.role, newRole: role })]
      );
      await notifyCircleUser(client, {
        recipientId: target.userId, actorId: req.user.id, circle,
        title: `Your role in ${circle.name} was updated`,
      });
      return { success: true, role };
    });
    if (respondError(res, result)) return;
    res.json(result);
  } catch (err) {
    next(err);
  }
};

export const executeCircleOwnershipTransfer = async (client, circleId, actorId, targetUserId) => {
  if (!UUID.test(String(circleId || ''))) {
    return { error: 'A valid Circle is required', status: 400 };
  }
  if (!UUID.test(String(targetUserId || ''))) {
    return { error: 'A valid new owner is required', status: 400 };
  }
  if (targetUserId === actorId) {
    return { error: 'You already own this Circle', status: 400 };
  }

  const circleResult = await client.query(
    `SELECT id::text AS id, owner_id::text AS "ownerId"
     FROM circles
     WHERE id = $1 AND status NOT IN ('deleted', 'suspended', 'archived')
     FOR UPDATE`,
    [circleId]
  );
  const circle = circleResult.rows[0];
  if (!circle) return { error: 'Circle not found', status: 404 };
  if (circle.ownerId !== actorId) {
    return { error: 'Only the Circle owner can transfer ownership', status: 403 };
  }

  const targetResult = await client.query(
    `SELECT role, status
     FROM circle_memberships
     WHERE circle_id = $1 AND user_id = $2
     FOR UPDATE`,
    [circleId, targetUserId]
  );
  const target = targetResult.rows[0];
  if (!target || target.status !== 'active') {
    return { error: 'The new owner must be an active Circle member', status: 400 };
  }

  const previousOwnerResult = await client.query(
    `SELECT role, status
     FROM circle_memberships
     WHERE circle_id = $1 AND user_id = $2
     FOR UPDATE`,
    [circleId, actorId]
  );
  const previousOwner = previousOwnerResult.rows[0];
  if (!previousOwner || previousOwner.status !== 'active' || previousOwner.role !== 'owner') {
    return { error: 'Current owner membership is invalid', status: 409 };
  }

  const ownerUpdate = await client.query(
    `UPDATE circles
     SET owner_id = $2, updated_at = NOW()
     WHERE id = $1 AND owner_id = $3
     RETURNING id::text AS id`,
    [circleId, targetUserId, actorId]
  );
  if (!ownerUpdate.rowCount) {
    return { error: 'Circle ownership changed before the transfer completed', status: 409 };
  }

  const newOwnerUpdate = await client.query(
    `UPDATE circle_memberships
     SET role = 'owner', status = 'active', updated_at = NOW()
     WHERE circle_id = $1 AND user_id = $2 AND status = 'active'`,
    [circleId, targetUserId]
  );
  if (!newOwnerUpdate.rowCount) {
    throw new Error('Failed to update the new Circle owner membership');
  }
  const previousOwnerUpdate = await client.query(
    `UPDATE circle_memberships
     SET role = 'admin', status = 'active', updated_at = NOW()
     WHERE circle_id = $1 AND user_id = $2 AND status = 'active'`,
    [circleId, actorId]
  );
  if (!previousOwnerUpdate.rowCount) {
    throw new Error('Failed to update the previous Circle owner membership');
  }
  await client.query(
    `INSERT INTO circle_moderation_actions (
       circle_id, actor_id, target_user_id, target_type, target_id, action, metadata
     ) VALUES ($1, $2, $3, 'member', $3, 'ownership_transferred', $4::jsonb)`,
    [
      circleId,
      actorId,
      targetUserId,
      JSON.stringify({ previousOwnerId: actorId, newOwnerId: targetUserId }),
    ]
  );

  return { success: true, ownerId: targetUserId, previousOwnerId: actorId };
};

export const transferCircleOwnershipWithTransaction = async (
  circleId,
  actorId,
  targetUserId,
  transactionRunner = withTransaction
) => transactionRunner((client) =>
  executeCircleOwnershipTransfer(client, circleId, actorId, targetUserId)
);

export const transferCircleOwnership = async (req, res, next) => {
  try {
    const result = await transferCircleOwnershipWithTransaction(
      req.params.circleId,
      req.user.id,
      req.body?.newOwnerId
    );
    if (respondError(res, result)) return;
    res.json(result);
  } catch (err) {
    next(err);
  }
};

const manageMember = async (req, res, next, action) => {
  try {
    const result = await withTransaction(async (client) => {
      const circle = await resolveCircle(req.params.circleId, client);
      if (!circle) return { error: 'Circle not found', status: 404 };
      const actorRole = await getRole(circle, req.user.id, client);
      if (!moderatorRoles.includes(actorRole)) return { error: 'Circle moderator privileges required', status: 403 };
      const target = await getMembership(circle.id, req.params.userId, client, true);
      if (!target || target.status !== 'active') return { error: 'Active Circle member not found', status: 404 };
      if (target.role === 'owner') return { error: 'The Circle owner cannot be removed or banned', status: 400 };
      if (actorRole === 'moderator' && target.role !== 'member') {
        return { error: 'Moderators can only remove or ban members', status: 403 };
      }
      if (actorRole === 'admin' && target.role === 'admin') {
        return { error: 'Only the Circle owner can remove or ban an admin', status: 403 };
      }
      if (actorRole === 'moderator' && !circle.settings?.allowModeratorRemoval) {
        return { error: 'Circle moderators are not allowed to remove members', status: 403 };
      }
      const reason = cleanText(req.body?.reason, 500);
      if (action === 'ban' && !reason) return { error: 'A ban reason is required', status: 400 };
      if (action === 'mute') {
        if (!reason) return { error: 'A mute reason is required', status: 400 };
        const duration = Math.min(30 * 86400000, Math.max(60000, Number(req.body?.durationMs) || 86400000));
        const mutedUntil = new Date(Date.now() + duration);
        await client.query(
          `UPDATE circle_memberships
           SET muted_until = $3, mute_reason = $4, muted_by = $5, updated_at = NOW()
           WHERE circle_id = $1 AND user_id = $2`,
          [circle.id, target.userId, mutedUntil, reason, req.user.id]
        );
        await client.query(
          `INSERT INTO circle_moderation_actions (
             circle_id, actor_id, target_user_id, target_type, target_id, action, reason, metadata
           ) VALUES ($1, $2, $3, 'member', $3, 'member_muted', $4, $5::jsonb)`,
          [circle.id, req.user.id, target.userId, reason, JSON.stringify({ mutedUntil })]
        );
        return { muted: true, mutedUntil };
      }
      if (action === 'unmute') {
        if (actorRole === 'moderator' && target.role !== 'member') {
          return { error: 'Moderators can only unmute members', status: 403 };
        }
        await client.query(
          `UPDATE circle_memberships
           SET muted_until = NULL, mute_reason = '', muted_by = NULL, updated_at = NOW()
           WHERE circle_id = $1 AND user_id = $2`,
          [circle.id, target.userId]
        );
        await client.query(
          `INSERT INTO circle_moderation_actions (
             circle_id, actor_id, target_user_id, target_type, target_id, action
           ) VALUES ($1, $2, $3, 'member', $3, 'member_unmuted')`,
          [circle.id, req.user.id, target.userId]
        );
        return { muted: false };
      }
      const status = action === 'ban' ? 'banned' : 'removed';
      await upsertMembership(client, circle.id, target.userId, target.role, status, {
        removedBy: req.user.id,
        removedAt: new Date(),
        banReason: action === 'ban' ? reason : '',
      });
      await client.query(
        `INSERT INTO circle_moderation_actions (
           circle_id, actor_id, target_user_id, target_type, target_id, action, reason
         ) VALUES ($1, $2, $3, 'member', $3, $4, $5)`,
        [circle.id, req.user.id, target.userId, action === 'ban' ? 'member_banned' : 'member_removed', action === 'ban' ? reason : '']
      );
      await syncCircleGroup(client, circle, req.user.id);
      await notifyCircleUser(client, {
        recipientId: target.userId, actorId: req.user.id, circle,
        title: action === 'ban' ? `You were banned from ${circle.name}` : `You were removed from ${circle.name}`,
      });
      const count = await client.query('SELECT members_count AS count FROM circles WHERE id = $1', [circle.id]);
      return { success: true, status, membersCount: count.rows[0].count, circleId: circle.id, targetUserId: target.userId };
    });
    if (respondError(res, result)) return;
    if (result.circleId) {
      req.app.get('io')?.to(`user:${result.targetUserId}`).emit('circle_membership_removed', {
        circleId: result.circleId,
      });
      delete result.circleId;
      delete result.targetUserId;
    }
    res.json(result);
  } catch (err) {
    next(err);
  }
};

export const removeCircleMember = (req, res, next) => manageMember(req, res, next, 'remove');
export const banCircleMember = (req, res, next) => manageMember(req, res, next, 'ban');
export const muteCircleMember = (req, res, next) => manageMember(req, res, next, 'mute');
export const unmuteCircleMember = (req, res, next) => manageMember(req, res, next, 'unmute');

export const unbanCircleMember = async (req, res, next) => {
  try {
    const circle = await resolveCircle(req.params.circleId);
    if (!circle) return res.status(404).json({ error: 'Circle not found' });
    if (!managerRoles.includes(await getRole(circle, req.user.id))) {
      return res.status(403).json({ error: 'Circle owner or admin privileges required' });
    }
    const result = await query(
      `UPDATE circle_memberships SET status = 'removed', ban_reason = '',
              ban_expires_at = NULL, updated_at = NOW()
       WHERE circle_id = $1 AND user_id = $2 AND status = 'banned'
       RETURNING user_id`,
      [circle.id, req.params.userId]
    );
    if (!result.rowCount) return res.status(404).json({ error: 'Banned member not found' });
    await query(
      `INSERT INTO circle_moderation_actions (
         circle_id, actor_id, target_user_id, target_type, target_id, action
       ) VALUES ($1, $2, $3, 'member', $3, 'member_unbanned')`,
      [circle.id, req.user.id, req.params.userId]
    );
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
};

const linkMode = (circle) => circle.joinPolicy === 'approval_required'
  ? 'request'
  : circle.joinPolicy === 'invite_only' || circle.visibility !== 'public'
    ? 'invitation'
    : 'join';
const canManageLink = (mode, role) =>
  mode === 'join' ? memberRoles.includes(role)
    : mode === 'request' ? moderatorRoles.includes(role)
      : mode === 'invitation' ? managerRoles.includes(role)
        : false;

export const createCircleInviteLink = async (req, res, next) => {
  try {
    const circle = await ensureActiveCircle(req.params.circleId);
    if (!circle) return res.status(404).json({ error: 'Circle not found' });
    const mode = linkMode(circle);
    if (!canManageLink(mode, await getRole(circle, req.user.id))) {
      return res.status(403).json({ error: 'You do not have permission to generate a Circle link' });
    }
    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 30 * 86400000);
    await query(
      `INSERT INTO circle_invite_links (circle_id, created_by, token_hash, mode, expires_at)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (circle_id) DO UPDATE
       SET created_by = EXCLUDED.created_by, token_hash = EXCLUDED.token_hash,
           mode = EXCLUDED.mode, expires_at = EXCLUDED.expires_at, updated_at = NOW()`,
      [circle.id, req.user.id, crypto.createHash('sha256').update(token).digest('hex'), mode, expiresAt]
    );
    res.status(201).json({ token, mode, expiresAt });
  } catch (err) {
    next(err);
  }
};

export const revokeCircleInviteLink = async (req, res, next) => {
  try {
    const circle = await resolveCircle(req.params.circleId);
    if (!circle) return res.status(404).json({ error: 'Circle not found' });
    const mode = linkMode(circle);
    if (!canManageLink(mode, await getRole(circle, req.user.id))) {
      return res.status(403).json({ error: 'You do not have permission to revoke the Circle link' });
    }
    await query('DELETE FROM circle_invite_links WHERE circle_id = $1', [circle.id]);
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
};

export const redeemCircleInviteLink = async (req, res, next) => {
  try {
    const { token } = req.params;
    if (!/^[a-f0-9]{64}$/i.test(token)) return res.status(400).json({ error: 'Invalid Circle link' });
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const result = await withTransaction(async (client) => {
      const inviteResult = await client.query(
        `SELECT cil.id::text AS id, cil.circle_id::text AS "circleId",
                cil.created_by::text AS "createdBy", cil.mode, cil.expires_at AS "expiresAt",
                c.name, c.slug, c.owner_id::text AS "ownerId", c.visibility, c.join_policy AS "joinPolicy",
                c.settings, c.status
         FROM circle_invite_links cil JOIN circles c ON c.id = cil.circle_id
         WHERE cil.token_hash = $1 AND cil.expires_at > NOW()
         FOR UPDATE OF cil`,
        [tokenHash]
      );
      const invite = inviteResult.rows[0];
      if (!invite) return { error: 'Circle link is invalid or expired', status: 404 };
      const circle = { id: invite.circleId, name: invite.name, slug: invite.slug, ownerId: invite.ownerId, visibility: invite.visibility, joinPolicy: invite.joinPolicy, settings: invite.settings, status: invite.status };
      if (circle.status !== 'active') return { error: 'Circle link is no longer valid', status: 410 };
      if (invite.mode !== linkMode(circle)) return { error: 'Circle link is no longer valid', status: 410 };
      let membership = await getMembership(circle.id, req.user.id, client, true);
      if (membership?.status === 'active') return { joined: true, status: 'active', mode: invite.mode, alreadyMember: true };
      if (membership?.status === 'banned' && (!membership.banExpiresAt || new Date(membership.banExpiresAt) > new Date())) {
        return { error: 'You are banned from this Circle', status: 403 };
      }
      if (membership?.status === 'pending') return { joined: false, status: 'pending', mode: invite.mode, statusCode: 202 };
      if (invite.mode === 'request') {
        await upsertMembership(client, circle.id, req.user.id, 'member', 'pending');
        await notifyManagers(client, circle, req.user.id);
        return { joined: false, status: 'pending', mode: invite.mode, statusCode: 202 };
      }
      if (invite.mode === 'invitation') {
        await client.query(
          `INSERT INTO circle_invitations (
             circle_id, inviter_id, invitee_id, status, expires_at, accepted_at
           ) VALUES ($1, $2, $3, 'accepted', NOW() + INTERVAL '7 days', NOW())`,
          [circle.id, invite.createdBy, req.user.id]
        );
      }
      await upsertMembership(client, circle.id, req.user.id, 'member', 'active', {
        approvedBy: req.user.id, approvedAt: new Date(), joinedAt: new Date(),
        banReason: '', banExpiresAt: null,
      });
      await syncCircleGroup(client, circle, req.user.id);
      await notifyCircleUser(client, {
        recipientId: invite.mode === 'invitation' ? invite.createdBy : circle.ownerId,
        actorId: req.user.id,
        circle,
        title: invite.mode === 'invitation'
          ? `Your invitation link to ${circle.name} was accepted`
          : `A new member joined ${circle.name}`,
        type: invite.mode === 'join' ? 'circle_join' : 'system',
      });
      return { joined: true, status: 'active', mode: invite.mode };
    });
    if (respondError(res, result)) return;
    res.status(result.statusCode || 200).json(result);
  } catch (err) {
    next(err);
  }
};

export const getMyInvitations = async (req, res, next) => {
  try {
    const result = await query(
      `SELECT ci.id::text AS "id",
              ci.inviter_id::text AS "inviterId", ci.invitee_id::text AS "inviteeId",
              ci.status, ci.expires_at AS "expiresAt", ci.accepted_at AS "acceptedAt",
              ci.declined_at AS "declinedAt", ci.created_at AS "createdAt",
              jsonb_build_object('id', c.id::text, 'name', c.name, 'slug', c.slug,
                'description', c.description, 'icon', c.icon, 'avatar', c.avatar,
                'visibility', c.visibility) AS "circleId"
       FROM circle_invitations ci JOIN circles c ON c.id = ci.circle_id
       WHERE ci.invitee_id = $1 AND ci.status = 'pending' AND ci.expires_at > NOW()
       ORDER BY ci.created_at DESC LIMIT 100`,
      [req.user.id]
    );
    res.json({ invitations: result.rows });
  } catch (err) {
    next(err);
  }
};

export const createInvitation = async (req, res, next) => {
  try {
    const result = await withTransaction(async (client) => {
      const circle = await resolveCircle(req.params.circleId, client);
      if (!circle) return { error: 'Circle not found', status: 404 };
      const role = await getRole(circle, req.user.id, client);
      if (!managerRoles.includes(role) && !(role === 'member' && circle.settings?.allowMemberInvites)) {
        return { error: 'You do not have permission to invite members', status: 403 };
      }
      const inviteeId = req.body?.inviteeId;
      if (!UUID.test(String(inviteeId || ''))) return { error: 'Valid invitee is required', status: 400 };
      const user = await client.query('SELECT id FROM users WHERE id = $1', [inviteeId]);
      if (!user.rowCount) return { error: 'User not found', status: 404 };
      const existing = await getMembership(circle.id, inviteeId, client, true);
      if (existing?.status === 'banned') return { error: 'Banned users cannot be invited', status: 403 };
      if (existing?.status === 'active') return { error: 'User is already a Circle member', status: 409 };
      await client.query(
        `UPDATE circle_invitations SET status = 'expired', updated_at = NOW()
         WHERE circle_id = $1 AND invitee_id = $2 AND status = 'pending' AND expires_at <= NOW()`,
        [circle.id, inviteeId]
      );
      const invitation = await client.query(
        `INSERT INTO circle_invitations (circle_id, inviter_id, invitee_id, expires_at)
         VALUES ($1, $2, $3, NOW() + INTERVAL '7 days')
         ON CONFLICT (circle_id, invitee_id) WHERE status = 'pending'
         DO UPDATE SET inviter_id = EXCLUDED.inviter_id,
                       expires_at = EXCLUDED.expires_at, updated_at = NOW()
         RETURNING id::text AS "id", circle_id::text AS "circleId",
                   inviter_id::text AS "inviterId", invitee_id::text AS "inviteeId",
                   status, expires_at AS "expiresAt", created_at AS "createdAt"`,
        [circle.id, req.user.id, inviteeId]
      );
      await upsertMembership(client, circle.id, inviteeId, 'member', 'invited', { invitedBy: req.user.id });
      await notifyCircleUser(client, {
        recipientId: inviteeId, actorId: req.user.id, circle,
        title: `You were invited to join ${circle.name}`,
      });
      return { invitation: invitation.rows[0] };
    });
    if (respondError(res, result)) return;
    res.status(201).json(result);
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'An active invitation already exists for this user' });
    next(err);
  }
};

export const getCircleInvitations = async (req, res, next) => {
  try {
    const circle = await resolveCircle(req.params.circleId);
    if (!circle) return res.status(404).json({ error: 'Circle not found' });
    if (!await requireRole(circle, req.user.id, managerRoles, res)) return;
    const result = await query(
      `SELECT ci.id::text AS "id", ci.circle_id::text AS "circleId",
              ci.inviter_id::text AS "inviterId",
              jsonb_build_object('id', u.id::text, 'displayName', u.display_name,
                'username', u.username, 'initials', u.initials, 'avatarColor', u.avatar_color,
                'avatar', u.avatar) AS "inviteeId",
              ci.status, ci.expires_at AS "expiresAt", ci.created_at AS "createdAt"
       FROM circle_invitations ci JOIN users u ON u.id = ci.invitee_id
       WHERE ci.circle_id = $1 AND ci.status = 'pending'
       ORDER BY ci.created_at DESC LIMIT 100`,
      [circle.id]
    );
    res.json({ invitations: result.rows });
  } catch (err) {
    next(err);
  }
};

const respondInvitation = async (req, res, next, decision) => {
  try {
    const result = await withTransaction(async (client) => {
      const found = await client.query(
        `SELECT ci.id::text AS id, ci.circle_id::text AS "circleId",
                ci.inviter_id::text AS "inviterId", ci.expires_at AS "expiresAt",
                c.name, c.owner_id::text AS "ownerId", c.status AS "circleStatus"
         FROM circle_invitations ci JOIN circles c ON c.id = ci.circle_id
         WHERE ci.id = $1 AND ci.circle_id = $2 AND ci.invitee_id = $3 AND ci.status = 'pending'
         FOR UPDATE OF ci`,
        [req.params.invitationId, req.params.circleId, req.user.id]
      );
      const invitation = found.rows[0];
      if (!invitation) return { error: 'Invitation not found', status: 404 };
      const circle = { id: invitation.circleId, name: invitation.name, ownerId: invitation.ownerId };
      if (new Date(invitation.expiresAt) <= new Date()) {
        await client.query(`UPDATE circle_invitations SET status = 'expired' WHERE id = $1`, [invitation.id]);
        return { error: 'Invitation has expired', status: 410 };
      }
      if (invitation.circleStatus !== 'active') return { error: 'Circle is unavailable', status: 404 };
      const membership = await getMembership(circle.id, req.user.id, client, true);
      if (membership?.status === 'banned') return { error: 'You are banned from this Circle', status: 403 };
      if (membership?.status === 'active') return { error: 'You are already a Circle member', status: 409 };
      if (decision === 'accept') {
        await upsertMembership(client, circle.id, req.user.id, 'member', 'active', {
          approvedBy: req.user.id, approvedAt: new Date(), joinedAt: new Date(),
        });
        await syncCircleGroup(client, circle, req.user.id);
        await client.query(
          `UPDATE circle_invitations SET status = 'accepted', accepted_at = NOW(), updated_at = NOW()
           WHERE id = $1`,
          [invitation.id]
        );
        await notifyCircleUser(client, {
          recipientId: invitation.inviterId, actorId: req.user.id, circle,
          title: `Your invitation to ${circle.name} was accepted`,
        });
        return { success: true, status: 'active' };
      }
      await client.query(
        `UPDATE circle_invitations SET status = 'declined', declined_at = NOW(), updated_at = NOW()
         WHERE id = $1`,
        [invitation.id]
      );
      await upsertMembership(client, circle.id, req.user.id, 'member', 'rejected');
      await notifyCircleUser(client, {
        recipientId: invitation.inviterId, actorId: req.user.id, circle,
        title: `Your invitation to ${circle.name} was declined`,
      });
      return { success: true, status: 'declined' };
    });
    if (respondError(res, result)) return;
    res.json(result);
  } catch (err) {
    next(err);
  }
};

export const acceptInvitation = (req, res, next) => respondInvitation(req, res, next, 'accept');
export const declineInvitation = (req, res, next) => respondInvitation(req, res, next, 'decline');

export const cancelInvitation = async (req, res, next) => {
  try {
    const circle = await resolveCircle(req.params.circleId);
    if (!circle) return res.status(404).json({ error: 'Circle not found' });
    if (!await requireRole(circle, req.user.id, managerRoles, res)) return;
    const result = await withTransaction(async (client) => {
      const invitation = await client.query(
        `UPDATE circle_invitations SET status = 'cancelled', updated_at = NOW()
         WHERE id = $1 AND circle_id = $2 AND status = 'pending'
         RETURNING invitee_id::text AS "inviteeId"`,
        [req.params.invitationId, circle.id]
      );
      if (!invitation.rows[0]) return { error: 'Invitation not found', status: 404 };
      await client.query(
        `UPDATE circle_memberships SET status = 'removed', removed_by = $3,
                removed_at = NOW(), updated_at = NOW()
         WHERE circle_id = $1 AND user_id = $2 AND status = 'invited'`,
        [circle.id, invitation.rows[0].inviteeId, req.user.id]
      );
      return { success: true };
    });
    if (respondError(res, result)) return;
    res.json(result);
  } catch (err) {
    next(err);
  }
};
