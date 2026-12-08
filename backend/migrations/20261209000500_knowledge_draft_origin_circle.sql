-- migrate:up
ALTER TABLE knowledge_drafts
    ADD COLUMN origin_circle_id UUID REFERENCES circles(id) ON DELETE SET NULL;

-- migrate:down
ALTER TABLE knowledge_drafts
    DROP COLUMN origin_circle_id;
