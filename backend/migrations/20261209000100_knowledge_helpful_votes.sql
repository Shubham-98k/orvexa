-- migrate:up
CREATE TABLE knowledge_helpful_votes (
    article_id UUID NOT NULL REFERENCES knowledge_articles(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (article_id, user_id)
);

CREATE INDEX idx_knowledge_helpful_votes_user ON knowledge_helpful_votes(user_id);

-- migrate:down
DROP TABLE knowledge_helpful_votes;
