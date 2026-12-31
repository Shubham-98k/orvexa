import { accessibleContentSql } from './contentAccess.js';
import { query } from '../db/client.js';

const notificationColumns = `
  n.id::text AS "id",
  n.recipient_id::text AS "recipientId",
  n.actor_id::text AS "actorId",
  n.actor_name AS "actorName",
  n.actor_initials AS "actorInitials",
  n.actor_color AS "actorColor",
  n.type,
  CASE WHEN n.type IN ('comment', 'contribution')
          AND n.title ~ '^(replied to|contributed to) '
       THEN COALESCE(NULLIF(n.actor_name, ''), actor.display_name, 'Someone') || ' ' || n.title
       ELSE n.title END AS title,
  n.message,
  n.reason,
  n.comment_id::text AS "commentId",
  n.target_type AS "targetType",
  n.target_id::text AS "targetId",
  n.circle_id::text AS "circleId",
  n.time_text AS "timeText",
  n.is_read AS "isRead",
  n.created_at AS "createdAt",
  n.updated_at AS "updatedAt"
`;

// Keep the dashboard, bell and inbox consistent. Preserve staff notices even
// when their subject was deleted, but never link to an unavailable thread.
const visibleNotifications = `
  FROM notifications n
  JOIN users recipient ON recipient.id = n.recipient_id
  LEFT JOIN users actor ON actor.id = n.actor_id
  WHERE n.recipient_id = $1
    AND NOT (n.type = 'like' AND n.target_type IS NOT DISTINCT FROM 'discussion' AND n.comment_id IS NOT NULL)
    AND recipient.notification_preferences->>(CASE
      WHEN n.type IN ('comment', 'contribution') THEN 'replies'
      WHEN n.type IN ('like', 'upvote') THEN 'likes'
      WHEN n.type IN ('follow', 'circle_join') THEN 'follows'
      WHEN n.type = 'mention' THEN 'mentions'
    END) IS DISTINCT FROM 'false'
    AND (n.type NOT IN ('comment','contribution') OR n.comment_id IS NOT NULL)
    AND (n.type <> 'follow' OR actor.id IS NOT NULL)
    AND (n.type NOT IN ('like','upvote','comment','contribution') OR
      CASE n.target_type
        WHEN 'post' THEN EXISTS (
          SELECT 1 FROM posts p WHERE p.id = n.target_id AND p.status = 'published'
          AND ${accessibleContentSql('p', 1)}
          AND (n.comment_id IS NULL OR EXISTS (
            SELECT 1 FROM visible_post_replies r WHERE r.id = n.comment_id AND r.post_id = p.id)))
        WHEN 'discussion' THEN EXISTS (
          SELECT 1 FROM discussions d WHERE d.id = n.target_id AND d.status NOT IN ('closed','removed')
          AND ${accessibleContentSql('d', 1)}
          AND (n.comment_id IS NULL OR EXISTS (
            SELECT 1 FROM discussion_contributions c
            WHERE c.id = n.comment_id AND c.discussion_id = d.id AND c.status = 'active')))
        WHEN 'knowledge' THEN EXISTS (
          SELECT 1 FROM knowledge_articles k WHERE k.id = n.target_id AND k.status = 'published'
          AND ${accessibleContentSql('k', 1)}
          AND (n.comment_id IS NULL OR EXISTS (
            SELECT 1 FROM visible_knowledge_comments c WHERE c.id = n.comment_id AND c.article_id = k.id)))
        ELSE FALSE
      END)
`;

export const getNotificationsForUser = async (userId, limit = 50) => {
  const result = await query(
    `SELECT ${notificationColumns}, actor.username AS "actorUsername"
     ${visibleNotifications} ORDER BY n.created_at DESC, n.id DESC LIMIT $2`,
    [userId, limit]
  );
  return result.rows;
};

export const countUnreadNotifications = async userId => {
  const result = await query(
    `SELECT COUNT(*)::int AS count ${visibleNotifications} AND n.is_read = FALSE`,
    [userId]
  );
  return result.rows[0].count;
};

export const markNotificationRead = async (userId, notificationId) => {
  const result = await query(
    `UPDATE notifications
     SET is_read = TRUE, updated_at = NOW()
     WHERE id = $1 AND recipient_id = $2
     RETURNING id`,
    [notificationId, userId]
  );
  return result.rowCount > 0;
};

export const markAllNotificationsRead = async (userId) => {
  await query(
    `UPDATE notifications
     SET is_read = TRUE, updated_at = NOW()
     WHERE recipient_id = $1 AND is_read = FALSE`,
    [userId]
  );
};

// Write alongside the comment. Return only recipients whose preferences
// allow the event, so callers can notify their sockets after commit.
export async function notifyComment(client, {
  actorId, targetType, targetId, commentId, rootAuthorId, parentAuthorId,
}) {
  const type = targetType === 'discussion' ? 'contribution' : 'comment';
  const label = targetType === 'knowledge' ? 'article' : targetType;
  const result = await client.query(
    `INSERT INTO notifications
       (recipient_id, actor_id, actor_name, actor_initials, actor_color,
        type, title, target_type, target_id, comment_id)
     SELECT recipient.id, actor.id, actor.display_name, actor.initials, actor.avatar_color,
            $3::varchar, LEFT(actor.display_name || ' ' ||
              CASE WHEN recipient.id = $7 THEN 'replied to your comment'
                   WHEN $7 IS NOT NULL THEN 'replied to a comment on your ' || $8
                   ELSE 'commented on your ' || $8 END, 255),
            $4, $5, $6
     FROM users recipient JOIN users actor ON actor.id = $1
     WHERE recipient.id = ANY($2::uuid[]) AND recipient.id <> actor.id
       AND recipient.notification_preferences->>'replies' IS DISTINCT FROM 'false'
     RETURNING recipient_id`,
    [actorId, [rootAuthorId, parentAuthorId].filter(Boolean),
      type, targetType, targetId, commentId, parentAuthorId ?? null, label]
  );
  return result.rows.map(row => row.recipient_id);
}

// Callers hold the target row lock. A repeated toggle must not flood the inbox.
export async function notifyReaction(client, {
  actorId, recipientId, type, targetType, targetId, commentId = null, action,
}) {
  if (actorId === recipientId) return [];
  const result = await client.query(
    `INSERT INTO notifications (
       recipient_id, actor_id, actor_name, actor_initials, actor_color,
       type, title, target_type, target_id, comment_id
     )
     SELECT recipient.id, actor.id, actor.display_name, actor.initials, actor.avatar_color,
            $3::varchar, LEFT(actor.display_name || ' ' || $4, 255), $5::varchar, $6, $7
     FROM users recipient JOIN users actor ON actor.id = $1
     WHERE recipient.id = $2 AND recipient.id <> actor.id
       AND recipient.notification_preferences->>($8::text) IS DISTINCT FROM 'false'
       AND NOT EXISTS (
         SELECT 1 FROM notifications n WHERE n.recipient_id = recipient.id AND n.actor_id = actor.id
           AND n.target_id = $6 AND n.target_type = $5 AND n.type = $3
           AND n.comment_id IS NOT DISTINCT FROM $7::uuid
       )
     RETURNING recipient_id`,
    [actorId, recipientId, type, action, targetType, targetId, commentId, type === 'follow' ? 'follows' : 'likes']
  );
  return result.rows.map(row => row.recipient_id);
}
