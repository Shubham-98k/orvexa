-- migrate:up
CREATE TABLE content_appeals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    content_type VARCHAR(20) NOT NULL CHECK (content_type IN ('post', 'discussion', 'knowledge')),
    content_id UUID NOT NULL,
    original_status VARCHAR(30) NOT NULL,
    decision_reason TEXT NOT NULL DEFAULT '',
    appeal_reason TEXT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'submitted'
        CHECK (status IN ('submitted', 'under_review', 'accepted', 'rejected')),
    reviewer_id UUID REFERENCES users(id) ON DELETE SET NULL,
    final_reason TEXT NOT NULL DEFAULT '',
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_content_appeals_user ON content_appeals(user_id, submitted_at DESC);
CREATE INDEX idx_content_appeals_status ON content_appeals(status, submitted_at DESC);
CREATE UNIQUE INDEX uq_content_active_appeal
    ON content_appeals(content_type, content_id)
    WHERE status IN ('submitted', 'under_review');

-- migrate:down
DROP TABLE IF EXISTS content_appeals;
