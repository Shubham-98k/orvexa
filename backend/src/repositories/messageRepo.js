import { query, withTransaction } from '../db/client.js';

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const userJson = (alias) => `jsonb_build_object(
  'id', ${alias}.id::text,
  'displayName', ${alias}.display_name,
  'username', ${alias}.username,
  'initials', ${alias}.initials,
  'avatarColor', ${alias}.avatar_color,
  'avatar', ${alias}.avatar
)`;

const messageJson = (alias = 'm', senderAlias = 'u') => `jsonb_build_object(
  'id', ${alias}.id::text,
  'conversationId', ${alias}.conversation_id::text,
  'senderId', ${userJson(senderAlias)},
  'senderName', COALESCE(${alias}.sender_name, ${senderAlias}.display_name),
  'body', ${alias}.body,
  'attachments', ${alias}.attachments,
  'editedAt', ${alias}.edited_at,
  'deletedAt', ${alias}.deleted_at,
  'deletedBy', ${alias}.deleted_by::text,
  'moderationStatus', ${alias}.moderation_status,
  'createdAt', ${alias}.created_at,
  'updatedAt', ${alias}.updated_at
)`;

const throwStatus = (status, message) => {
  const error = new Error(message);
  error.status = status;
  throw error;
};

const assertUuid = (id, message = 'Conversation not found') => {
  if (typeof id !== 'string' || !uuidPattern.test(id)) throwStatus(404, message);
};

const conversationColumns = `
  c.id::text AS "id",
  c.type,
  c.circle_id::text AS "circleId",
  c.created_by::text AS "createdBy",
  c.last_message AS "lastMessage",
  c.last_message_sender_id::text AS "lastMessageSenderId",
  c.last_message_id::text AS "lastMessageId",
  c.last_message_at AS "lastMessageAt",
  c.settings,
  c.created_at AS "createdAt",
  c.updated_at AS "updatedAt"`;

export const getAuthorizedConversation = async (
  conversationId,
  userId,
  { forSend = false, executeQuery = query } = {}
) => {
  assertUuid(conversationId);
  const result = await executeQuery(
    `SELECT ${conversationColumns},
            COALESCE((
              SELECT array_agg(cp.user_id::text ORDER BY cp.joined_at)
              FROM conversation_participants cp
              WHERE cp.conversation_id = c.id
            ), ARRAY[]::text[]) AS participants,
            COALESCE((
              SELECT array_agg(cp.user_id::text ORDER BY cp.joined_at)
              FROM conversation_participants cp
              WHERE cp.conversation_id = c.id AND cp.is_muted
            ), ARRAY[]::text[]) AS "mutedBy",
            ci.id::text AS "circle_id",
            ci.name AS "circle_name",
            ci.status AS "circle_status",
            cm.role AS "membership_role",
            cm.status AS "membership_status",
            cm.muted_until AS "muted_until"
     FROM conversations c
     LEFT JOIN circles ci ON ci.id = c.circle_id
     LEFT JOIN circle_memberships cm
       ON cm.circle_id = c.circle_id AND cm.user_id = $2
     WHERE c.id = $1`,
    [conversationId, userId]
  );
  const row = result.rows[0];
  if (!row) return { error: 'Conversation not found', status: 404 };

  const conversation = {
    id: row.id,
    type: row.type,
    circleId: row.circleId,
    createdBy: row.createdBy,
    lastMessage: row.lastMessage,
    lastMessageSenderId: row.lastMessageSenderId,
    lastMessageId: row.lastMessageId,
    lastMessageAt: row.lastMessageAt,
    settings: row.settings,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    participants: row.participants,
    mutedBy: row.mutedBy,
  };

  if (row.type === 'circle_group') {
    if (
      !row.circle_id ||
      row.circle_status !== 'active' ||
      row.membership_status !== 'active' ||
      !row.participants.includes(userId)
    ) {
      return { error: 'Conversation not found', status: 404 };
    }
    if (forSend && row.muted_until && new Date(row.muted_until) > new Date()) {
      return { error: 'You are muted in this Circle until the mute expires', status: 403 };
    }
    return {
      conversation,
      circle: { id: row.circle_id, name: row.circle_name, status: row.circle_status },
      membership: { role: row.membership_role, status: row.membership_status, mutedUntil: row.muted_until },
    };
  }

  if (!conversation.participants.includes(userId)) {
    return { error: 'Conversation not found', status: 404 };
  }
  return { conversation };
};

export const listConversations = async (userId) => {
  const result = await query(
    `SELECT c.id::text AS "id",
            c.type,
            CASE WHEN ci.id IS NULL THEN NULL ELSE jsonb_build_object(
              'id', ci.id::text,
              'name', ci.name,
              'slug', ci.slug,
              'icon', ci.icon,
              'avatar', ci.avatar,
              'coverImage', ci.cover_image
            ) END AS "circleId",
            c.created_by::text AS "createdBy",
            c.last_message AS "lastMessage",
            c.last_message_sender_id::text AS "lastMessageSenderId",
            c.last_message_id::text AS "lastMessageId",
            c.last_message_at AS "lastMessageAt",
            c.settings,
            c.created_at AS "createdAt",
            c.updated_at AS "updatedAt",
            COALESCE((
              SELECT jsonb_agg(${userJson('u')} ORDER BY cp.joined_at)
              FROM conversation_participants cp
              JOIN users u ON u.id = cp.user_id
              WHERE cp.conversation_id = c.id
            ), '[]'::jsonb) AS participants,
            EXISTS (
              SELECT 1 FROM conversation_participants mine
              WHERE mine.conversation_id = c.id AND mine.user_id = $1 AND mine.is_muted
            ) AS "isMuted",
            CASE WHEN c.type = 'circle_group' THEN EXISTS (
              SELECT 1 FROM circle_memberships cm
              WHERE cm.circle_id = c.circle_id AND cm.user_id = $1 AND cm.status = 'active'
            ) ELSE TRUE END AS "isCircleMember",
            (SELECT COUNT(*)::int
             FROM messages m
             WHERE m.conversation_id = c.id
               AND m.sender_id <> $1
               AND m.moderation_status = 'active'
               AND NOT EXISTS (
                 SELECT 1 FROM message_reads mr
                 WHERE mr.message_id = m.id AND mr.user_id = $1
               )) AS "unreadCount"
     FROM conversations c
     LEFT JOIN circles ci ON ci.id = c.circle_id
     WHERE (
       c.type = 'direct' AND EXISTS (
         SELECT 1 FROM conversation_participants cp
         WHERE cp.conversation_id = c.id AND cp.user_id = $1
       )
     ) OR (
       c.type = 'circle_group' AND EXISTS (
         SELECT 1 FROM circle_memberships cm
         WHERE cm.circle_id = c.circle_id AND cm.user_id = $1 AND cm.status = 'active'
       )
     )
     ORDER BY c.last_message_at DESC`,
    [userId]
  );
  return result.rows;
};

export const getConversationDetails = async (conversationId) => {
  assertUuid(conversationId);
  const result = await query(
    `SELECT c.id::text AS "id",
            c.type,
            CASE WHEN ci.id IS NULL THEN NULL ELSE jsonb_build_object(
              'id', ci.id::text,
              'name', ci.name,
              'slug', ci.slug,
              'icon', ci.icon,
              'avatar', ci.avatar,
              'coverImage', ci.cover_image,
              'description', ci.description
            ) END AS "circleId",
            c.created_by::text AS "createdBy",
            c.last_message AS "lastMessage",
            c.last_message_sender_id::text AS "lastMessageSenderId",
            c.last_message_id::text AS "lastMessageId",
            c.last_message_at AS "lastMessageAt",
            c.settings,
            c.created_at AS "createdAt",
            c.updated_at AS "updatedAt",
            COALESCE((
              SELECT jsonb_agg(${userJson('u')} ORDER BY cp.joined_at)
              FROM conversation_participants cp
              JOIN users u ON u.id = cp.user_id
              WHERE cp.conversation_id = c.id
            ), '[]'::jsonb) AS participants
     FROM conversations c
     LEFT JOIN circles ci ON ci.id = c.circle_id
     WHERE c.id = $1`,
    [conversationId]
  );
  return result.rows[0] ?? null;
};

export const listMessages = async ({ conversationId, before, limit }) => {
  assertUuid(conversationId);
  let beforeTimestamp = null;
  if (before) {
    if (!uuidPattern.test(before)) return { error: 'Invalid message cursor', status: 400 };
    const cursor = await query(
      'SELECT created_at FROM messages WHERE id = $1 AND conversation_id = $2',
      [before, conversationId]
    );
    if (!cursor.rows[0]) return { error: 'Invalid message cursor', status: 400 };
    beforeTimestamp = cursor.rows[0].created_at;
  }

  const [messages, count] = await Promise.all([
    query(
      `SELECT ${messageJson('m', 'u')} AS message
       FROM messages m
       JOIN users u ON u.id = m.sender_id
       WHERE m.conversation_id = $1
         AND m.moderation_status <> 'removed'
         AND ($2::timestamptz IS NULL OR m.created_at < $2)
       ORDER BY m.created_at DESC, m.id DESC
       LIMIT $3`,
      [conversationId, beforeTimestamp, limit]
    ),
    query(
      `SELECT COUNT(*)::int AS total
       FROM messages m
       WHERE m.conversation_id = $1
         AND m.moderation_status <> 'removed'
         AND ($2::timestamptz IS NULL OR m.created_at < $2)`,
      [conversationId, beforeTimestamp]
    ),
  ]);
  const rows = messages.rows.map(({ message }) => message);
  return {
    messages: rows.reverse(),
    hasMore: count.rows[0].total > rows.length,
    nextCursor: rows[0]?.id ?? null,
  };
};

export const createDirectConversation = async (userId, recipientId) =>
  withTransaction(async (client) => {
    const lockKey = [userId, recipientId].sort().join(':');
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [lockKey]);

    const existing = await client.query(
      `SELECT c.id::text AS id
       FROM conversations c
       JOIN conversation_participants cp ON cp.conversation_id = c.id
       WHERE c.type = 'direct' AND cp.user_id = ANY($1::uuid[])
       GROUP BY c.id
       HAVING COUNT(*) = 2 AND BOOL_AND(cp.user_id = ANY($1::uuid[]))
       LIMIT 1`,
      [[userId, recipientId]]
    );

    let conversationId = existing.rows[0]?.id;
    if (!conversationId) {
      const inserted = await client.query(
        `INSERT INTO conversations (type, created_by)
         VALUES ('direct', $1)
         RETURNING id::text AS id`,
        [userId]
      );
      conversationId = inserted.rows[0].id;
      await client.query(
        `INSERT INTO conversation_participants (conversation_id, user_id)
         VALUES ($1, $2), ($1, $3)`,
        [conversationId, userId, recipientId]
      );
    }
    return conversationId;
  });

export const createMessage = async ({ conversation, user, body, attachments = [] }) => {
  const cleanBody = typeof body === 'string' ? body.trim() : '';
  if ((!cleanBody && attachments.length === 0) || cleanBody.length > 5000) {
    throwStatus(400, 'Message must be between 1 and 5000 characters');
  }

  return withTransaction(async (client) => {
    const inserted = await client.query(
      `INSERT INTO messages (conversation_id, sender_id, sender_name, body, attachments)
       VALUES ($1, $2, $3, $4, $5::jsonb)
       RETURNING id::text AS id, created_at`,
      [conversation.id, user.id, user.displayName, cleanBody, JSON.stringify(attachments)]
    );
    const { id, created_at: createdAt } = inserted.rows[0];
    await client.query(
      `INSERT INTO message_reads (message_id, user_id)
       VALUES ($1, $2)
       ON CONFLICT (message_id, user_id) DO NOTHING`,
      [id, user.id]
    );
    await client.query(
      `UPDATE conversations
       SET last_message = $2,
           last_message_sender_id = $3,
           last_message_id = $4,
           last_message_at = $5,
           updated_at = NOW()
       WHERE id = $1`,
      [conversation.id, cleanBody || (attachments.length ? 'Photo' : ''), user.id, id, createdAt]
    );
    await client.query(
      `UPDATE conversation_participants
       SET last_read_at = NOW()
       WHERE conversation_id = $1 AND user_id = $2`,
      [conversation.id, user.id]
    );
    const result = await client.query(
      `SELECT ${messageJson('m', 'u')} AS message
       FROM messages m
       JOIN users u ON u.id = m.sender_id
       WHERE m.id = $1`,
      [id]
    );
    return result.rows[0].message;
  });
};

export const updateMessage = async ({ conversationId, messageId, userId, body }) => {
  if (!uuidPattern.test(messageId)) return { error: 'Message not found', status: 404 };
  const cleanBody = typeof body === 'string' ? body.trim() : '';
  if (!cleanBody || cleanBody.length > 5000) {
    return { error: 'Message must be between 1 and 5000 characters', status: 400 };
  }
  return withTransaction(async (client) => {
    const updated = await client.query(
      `UPDATE messages
       SET body = $4, edited_at = NOW(), updated_at = NOW()
       WHERE id = $1 AND conversation_id = $2 AND sender_id = $3
         AND moderation_status = 'active'
       RETURNING id::text AS id, body`,
      [messageId, conversationId, userId, cleanBody]
    );
    if (!updated.rows[0]) return { error: 'Message not found', status: 404 };
    await client.query(
      `UPDATE conversations
       SET last_message = $2, updated_at = NOW()
       WHERE id = $1 AND last_message_id = $3`,
      [conversationId, cleanBody, messageId]
    );
    const result = await client.query(
      `SELECT ${messageJson('m', 'u')} AS message
       FROM messages m JOIN users u ON u.id = m.sender_id
       WHERE m.id = $1`,
      [messageId]
    );
    return { message: result.rows[0].message };
  });
};

export const removeMessage = async ({
  conversationId,
  messageId,
  actorId,
  reason = '',
  isModerated = false,
}) =>
  withTransaction(async (client) => {
    if (!uuidPattern.test(messageId)) return { error: 'Message not found', status: 404 };
    const removed = await client.query(
      `UPDATE messages
       SET moderation_status = 'removed', deleted_at = NOW(), deleted_by = $3, updated_at = NOW()
       WHERE id = $1 AND conversation_id = $2 AND moderation_status = 'active'
       RETURNING id::text AS id, sender_id::text AS "senderId"`,
      [messageId, conversationId, actorId]
    );
    if (!removed.rows[0]) return { error: 'Message not found', status: 404 };
    const latest = await client.query(
      `SELECT id, body, sender_id, created_at
       FROM messages
       WHERE conversation_id = $1 AND moderation_status = 'active'
       ORDER BY created_at DESC, id DESC
       LIMIT 1`,
      [conversationId]
    );
    const newest = latest.rows[0];
    const updated = await client.query(
      `UPDATE conversations
       SET last_message = COALESCE($2, ''),
           last_message_id = $3,
           last_message_sender_id = $4,
           last_message_at = COALESCE($5, conversations.created_at),
           updated_at = NOW()
       WHERE id = $1 AND last_message_id = $6
       RETURNING id::text AS "conversationId", last_message AS "lastMessage",
                 last_message_at AS "lastMessageAt"`,
      [
        conversationId,
        newest?.body ?? null,
        newest?.id ?? null,
        newest?.sender_id ?? null,
        newest?.created_at ?? null,
        messageId,
      ]
    );

    if (isModerated) {
      const circle = await client.query(
        `SELECT ci.id::text AS id
         FROM conversations c JOIN circles ci ON ci.id = c.circle_id
         WHERE c.id = $1 AND c.type = 'circle_group'`,
        [conversationId]
      );
      if (circle.rows[0]) {
        await client.query(
          `INSERT INTO circle_moderation_actions (
             circle_id, actor_id, target_user_id, target_type, target_id, action, reason
           ) VALUES ($1, $2, $3, 'message', $4, 'message_deleted', $5)`,
          [circle.rows[0].id, actorId, removed.rows[0].senderId, messageId, reason.slice(0, 500)]
        );
      }
    }
    return {
      message: { id: removed.rows[0].id, conversationId },
      conversation: updated.rows[0] ?? null,
    };
  });

export const markConversationRead = async (conversationId, userId) =>
  withTransaction(async (client) => {
    await client.query(
      `INSERT INTO message_reads (message_id, user_id)
       SELECT id, $2 FROM messages
       WHERE conversation_id = $1 AND sender_id <> $2
       ON CONFLICT (message_id, user_id) DO NOTHING`,
      [conversationId, userId]
    );
    await client.query(
      `UPDATE conversation_participants
       SET last_read_at = NOW()
       WHERE conversation_id = $1 AND user_id = $2`,
      [conversationId, userId]
    );
  });

export const setConversationMuted = async (conversationId, userId, isMuted) => {
  await query(
    `INSERT INTO conversation_participants (conversation_id, user_id, is_muted)
     VALUES ($1, $2, $3)
     ON CONFLICT (conversation_id, user_id)
     DO UPDATE SET is_muted = EXCLUDED.is_muted`,
    [conversationId, userId, isMuted]
  );
};

export const getConversationRecipients = async (conversation) => {
  const result = conversation.type === 'circle_group'
    ? await query(
      `SELECT user_id::text AS id
       FROM circle_memberships
       WHERE circle_id = $1 AND status = 'active'`,
      [conversation.circleId]
    )
    : { rows: conversation.participants.map((id) => ({ id })) };
  return [...new Set(result.rows.map(({ id }) => `user:${id}`))];
};

export const getDirectMessageRecipient = async (recipientId) => {
  if (uuidPattern.test(recipientId)) {
    const byId = await query(
      `SELECT id::text AS "id", username, display_name AS "displayName"
       FROM users WHERE id = $1`,
      [recipientId]
    );
    if (byId.rows[0]) return byId.rows[0];
  }
  const byUsername = await query(
    `SELECT id::text AS "id", username, display_name AS "displayName"
     FROM users WHERE lower(username) = lower($1)`,
    [recipientId]
  );
  return byUsername.rows[0] ?? null;
};

export const getMessageOwner = async (conversationId, messageId) => {
  if (!uuidPattern.test(messageId)) return null;
  const result = await query(
    `SELECT sender_id::text AS "senderId", created_at AS "createdAt"
     FROM messages
     WHERE id = $1 AND conversation_id = $2 AND moderation_status = 'active'`,
    [messageId, conversationId]
  );
  return result.rows[0] ?? null;
};
