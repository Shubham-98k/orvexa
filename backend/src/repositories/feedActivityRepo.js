import { query } from '../db/client.js';
import { accessibleContentSql } from './contentAccess.js';

export const recordPostFeedActivity = async ({ viewerId, postId, sessionId, eventType, feedMode }) => {
  await query(
    `INSERT INTO feed_activity_events (viewer_id, post_id, session_id, event_type, feed_mode)
     SELECT $1, p.id, $3, $4, $5 FROM posts p
     WHERE p.id = $2 AND p.status = 'published' AND ${accessibleContentSql('p', 1)}
     ON CONFLICT DO NOTHING`,
    [viewerId, postId, sessionId, eventType, feedMode]
  );
};
