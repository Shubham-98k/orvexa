-- migrate:up
ALTER TABLE notifications
    ADD COLUMN actor_name VARCHAR(120),
    ADD COLUMN actor_initials VARCHAR(10),
    ADD COLUMN actor_color VARCHAR(30),
    ADD COLUMN time_text VARCHAR(80) NOT NULL DEFAULT 'Just now';

-- migrate:down
ALTER TABLE notifications
    DROP COLUMN time_text,
    DROP COLUMN actor_color,
    DROP COLUMN actor_initials,
    DROP COLUMN actor_name;
