-- migrate:up
ALTER TABLE notifications ADD COLUMN comment_id uuid;

-- migrate:down
ALTER TABLE notifications DROP COLUMN comment_id;
