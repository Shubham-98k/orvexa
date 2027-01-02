-- migrate:up
ALTER TABLE notifications DROP CONSTRAINT notifications_type_check,
  ADD CONSTRAINT notifications_type_check CHECK (type IN (
    'follow','like','upvote','comment','contribution','mention','knowledge_published',
    'circle_join','content_deleted','moderation','system'
  ));

-- Both records used transaction-stable now(). Never guess based on proximity.
WITH matches AS (
  SELECT n.id, r.id AS comment_id
  FROM notifications n JOIN post_replies r
    ON r.post_id = n.target_id AND r.author_id = n.actor_id AND r.created_at = n.created_at
  WHERE n.comment_id IS NULL AND n.target_type = 'post' AND n.type = 'comment'
  UNION ALL
  SELECT n.id, dc.id
  FROM notifications n JOIN discussion_contributions dc
    ON dc.discussion_id = n.target_id AND dc.author_id = n.actor_id AND dc.created_at = n.created_at
  WHERE n.comment_id IS NULL AND n.target_type = 'discussion' AND n.type = 'contribution'
), unique_matches AS (
  SELECT id, (array_agg(comment_id))[1] AS comment_id
  FROM matches GROUP BY id HAVING count(*) = 1
)
UPDATE notifications n SET comment_id = m.comment_id
FROM unique_matches m WHERE n.id = m.id;

CREATE INDEX notifications_reaction_lookup ON notifications
  (recipient_id, actor_id, target_id, type, comment_id) WHERE type IN ('like','upvote','follow');

-- migrate:down
-- Keep repaired comment links. The previous constraint blocks rollback if upvotes exist.
DROP INDEX notifications_reaction_lookup;
ALTER TABLE notifications DROP CONSTRAINT notifications_type_check,
  ADD CONSTRAINT notifications_type_check CHECK (type IN (
    'follow','like','comment','contribution','mention','knowledge_published',
    'circle_join','content_deleted','moderation','system'
  ));
