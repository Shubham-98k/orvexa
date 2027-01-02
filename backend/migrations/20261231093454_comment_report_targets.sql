-- migrate:up
ALTER TABLE reports DROP CONSTRAINT reports_target_type_check,
  ADD CONSTRAINT reports_target_type_check CHECK (target_type IN
    ('post', 'discussion', 'contribution', 'knowledge', 'message', 'circle', 'user', 'post_reply', 'knowledge_comment'));

-- migrate:down
-- Refuse rollback while comment reports exist to preserve moderation history.
ALTER TABLE reports DROP CONSTRAINT reports_target_type_check,
  ADD CONSTRAINT reports_target_type_check CHECK (target_type IN
    ('post', 'discussion', 'contribution', 'knowledge', 'message', 'circle', 'user'));
