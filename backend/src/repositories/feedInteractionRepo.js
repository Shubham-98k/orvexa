import { query } from '../db/client.js';
import { accessibleContentSql } from './contentAccess.js';

const sources = {
  post: { table: 'posts', status: "i.status = 'published'" },
  discussion: { table: 'discussions', status: "i.status NOT IN ('removed', 'closed')" },
  knowledge: { table: 'knowledge_articles', status: "i.status = 'published'" },
};

export const createFeedInteraction = async (viewerId, interaction) => {
  const { itemType, itemId, eventType, feedSessionId, dedupeKey } = interaction;
  const source = sources[itemType];
  if (!source) throw new Error('Unsupported feed item type');
  const result = await query(
    `WITH eligible AS (
       SELECT i.id FROM ${source.table} i
       WHERE i.id = $2 AND ${source.status} AND ${accessibleContentSql('i', 1)}
     ), inserted AS (
       INSERT INTO feed_interactions
         (viewer_id, item_id, item_type, event_type, feed_session_id, dedupe_key)
       SELECT $1, id, $3, $4, $5, $6 FROM eligible
       ON CONFLICT (viewer_id, feed_session_id, item_type, item_id, event_type) DO NOTHING
       RETURNING id
     )
     SELECT EXISTS (SELECT 1 FROM eligible) AS available,
            EXISTS (SELECT 1 FROM inserted) AS inserted`,
    [viewerId, itemId, itemType, eventType, feedSessionId, dedupeKey]
  );
  return result.rows[0];
};
