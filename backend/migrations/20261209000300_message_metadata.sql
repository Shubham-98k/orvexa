-- migrate:up
ALTER TABLE conversations
    ADD COLUMN last_message_id UUID;

ALTER TABLE conversations
    ADD CONSTRAINT fk_conversations_last_message
    FOREIGN KEY (last_message_id) REFERENCES messages(id) ON DELETE SET NULL;

ALTER TABLE messages
    ADD COLUMN sender_name VARCHAR(120);

-- migrate:down
ALTER TABLE messages
    DROP COLUMN sender_name;

ALTER TABLE conversations
    DROP CONSTRAINT fk_conversations_last_message,
    DROP COLUMN last_message_id;
