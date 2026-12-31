-- migrate:up
ALTER TABLE post_replies ADD COLUMN removed_at timestamptz;
ALTER TABLE knowledge_comments ADD COLUMN removed_at timestamptz;

CREATE VIEW visible_post_replies AS
  SELECT * FROM post_replies WHERE removed_at IS NULL;
CREATE VIEW visible_knowledge_comments AS
  SELECT * FROM knowledge_comments WHERE removed_at IS NULL;

-- migrate:down
-- Refuse to expose moderated content on rollback.
DO $$
BEGIN
  IF EXISTS (SELECT FROM post_replies WHERE removed_at IS NOT NULL)
    OR EXISTS (SELECT FROM knowledge_comments WHERE removed_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Moderated comments exist';
  END IF;
END $$;
DROP VIEW visible_post_replies, visible_knowledge_comments;
ALTER TABLE post_replies DROP COLUMN removed_at;
ALTER TABLE knowledge_comments DROP COLUMN removed_at;
