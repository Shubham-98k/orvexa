-- migrate:up
CREATE TABLE user_content_drafts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    author_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    content_type VARCHAR(20) NOT NULL CHECK (content_type IN ('post', 'discussion')),
    title VARCHAR(255) NOT NULL DEFAULT '',
    body TEXT NOT NULL DEFAULT '',
    image_url TEXT NOT NULL DEFAULT '',
    tags TEXT[] NOT NULL DEFAULT '{}',
    category VARCHAR(100) NOT NULL DEFAULT 'General',
    visibility content_visibility_enum NOT NULL DEFAULT 'public',
    circle_id UUID REFERENCES circles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_user_content_drafts_author_updated
    ON user_content_drafts(author_id, updated_at DESC);

-- migrate:down
DROP TABLE IF EXISTS user_content_drafts;
