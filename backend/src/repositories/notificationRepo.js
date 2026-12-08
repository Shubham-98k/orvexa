import { query } from '../db/client.js';

const notificationColumns = `
  n.id::text AS "id",
  n.recipient_id::text AS "recipientId",
  n.actor_id::text AS "actorId",
  n.actor_name AS "actorName",
  n.actor_initials AS "actorInitials",
  n.actor_color AS "actorColor",
  n.type,
  n.title,
  n.message,
  n.reason,
  n.target_type AS "targetType",
  n.target_id::text AS "targetId",
  n.circle_id::text AS "circleId",
  n.time_text AS "timeText",
  n.is_read AS "isRead",
  n.created_at AS "createdAt",
  n.updated_at AS "updatedAt"
`;

export const getNotificationsForUser = async (userId, excludedTypes) => {
  const result = await query(
    `SELECT ${notificationColumns}
     FROM notifications n
     WHERE n.recipient_id = $1
       AND NOT (n.type = ANY($2::text[]))
     ORDER BY n.created_at DESC
     LIMIT 50`,
    [userId, excludedTypes]
  );
  return result.rows;
};

export const countUnreadNotifications = async (userId) => {
  const result = await query(
    'SELECT COUNT(*)::int AS count FROM notifications WHERE recipient_id = $1 AND is_read = FALSE',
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
