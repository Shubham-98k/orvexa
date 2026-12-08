-- migrate:up
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TYPE platform_role_enum AS ENUM ('user', 'moderator', 'admin');
CREATE TYPE account_status_enum AS ENUM ('active', 'restricted', 'suspended', 'banned', 'deactivated');
CREATE TYPE profile_visibility_enum AS ENUM ('public', 'followers', 'private');
CREATE TYPE message_permission_enum AS ENUM ('everyone', 'peopleIFollow', 'nobody');
CREATE TYPE circle_join_policy_enum AS ENUM ('open', 'approval_required', 'invite_only');
CREATE TYPE circle_visibility_enum AS ENUM ('public', 'private', 'hidden');
CREATE TYPE circle_status_enum AS ENUM ('active', 'restricted', 'suspended', 'archived', 'deleted');
CREATE TYPE circle_member_role_enum AS ENUM ('owner', 'admin', 'moderator', 'member');
CREATE TYPE circle_member_status_enum AS ENUM ('active', 'pending', 'invited', 'rejected', 'removed', 'banned');
CREATE TYPE content_visibility_enum AS ENUM ('public', 'followers', 'circle');
CREATE TYPE post_status_enum AS ENUM ('published', 'hidden', 'removed', 'deleted');
CREATE TYPE discussion_status_enum AS ENUM ('open', 'trending', 'under_review', 'accepted', 'locked', 'archived', 'removed', 'closed');
CREATE TYPE knowledge_format_enum AS ENUM ('guide', 'explainer', 'research', 'perspective', 'notes', 'synthesis', 'freeform', 'other');
CREATE TYPE knowledge_status_enum AS ENUM ('draft', 'published', 'archived', 'removed');
CREATE TYPE conversation_type_enum AS ENUM ('direct', 'circle_group');

CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    username VARCHAR(50) NOT NULL UNIQUE,
    email VARCHAR(255) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    display_name VARCHAR(100) NOT NULL,
    bio TEXT NOT NULL DEFAULT '',
    headline VARCHAR(255) NOT NULL DEFAULT 'Curious mind · Building in public',
    avatar TEXT NOT NULL DEFAULT '',
    avatar_color VARCHAR(30) NOT NULL DEFAULT 'purple',
    initials VARCHAR(10) NOT NULL DEFAULT 'OP',
    interests TEXT[] NOT NULL DEFAULT '{}',
    platform_role platform_role_enum NOT NULL DEFAULT 'user',
    account_status account_status_enum NOT NULL DEFAULT 'active',
    privacy_profile_visibility profile_visibility_enum NOT NULL DEFAULT 'public',
    privacy_who_can_message_me message_permission_enum NOT NULL DEFAULT 'everyone',
    privacy_read_receipts BOOLEAN NOT NULL DEFAULT TRUE,
    notification_preferences JSONB NOT NULL DEFAULT '{"replies":true,"likes":true,"follows":true,"mentions":true}'::jsonb,
    followers_count INTEGER NOT NULL DEFAULT 0,
    following_count INTEGER NOT NULL DEFAULT 0,
    email_verified_at TIMESTAMPTZ,
    email_verification_token VARCHAR(255),
    reset_password_token VARCHAR(255),
    reset_password_expires TIMESTAMPTZ,
    last_active_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_users_username_lower ON users (LOWER(username));
CREATE INDEX idx_users_email_lower ON users (LOWER(email));
CREATE INDEX idx_users_role_status ON users (platform_role, account_status);
CREATE INDEX idx_users_display_name_trgm ON users USING gin (display_name gin_trgm_ops);

CREATE TABLE user_followers (
    follower_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    following_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (follower_id, following_id),
    CHECK (follower_id <> following_id)
);
CREATE INDEX idx_user_followers_following ON user_followers(following_id);

CREATE TABLE circles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(100) NOT NULL UNIQUE,
    slug VARCHAR(120) NOT NULL UNIQUE,
    description TEXT NOT NULL,
    owner_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    icon VARCHAR(20) NOT NULL DEFAULT '✧',
    cover_theme VARCHAR(50) NOT NULL DEFAULT 'c1',
    category VARCHAR(100) NOT NULL DEFAULT 'General',
    tags TEXT[] NOT NULL DEFAULT '{}',
    avatar TEXT NOT NULL DEFAULT '',
    cover_image TEXT NOT NULL DEFAULT '',
    rules TEXT[] NOT NULL DEFAULT '{}',
    welcome_message TEXT NOT NULL DEFAULT '',
    community_guidelines TEXT NOT NULL DEFAULT '',
    join_policy circle_join_policy_enum NOT NULL DEFAULT 'open',
    visibility circle_visibility_enum NOT NULL DEFAULT 'public',
    status circle_status_enum NOT NULL DEFAULT 'active',
    settings JSONB NOT NULL DEFAULT '{"allowVisitorPosts":false,"allowVisitorDiscussions":false,"allowMemberInvites":false,"allowModeratorRemoval":false,"allowModeratorAnnouncements":false,"maxFeaturedContent":5}'::jsonb,
    group_conversation_id UUID,
    members_count INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_circles_visibility_status ON circles(visibility, status);
CREATE INDEX idx_circles_category ON circles(category);
CREATE INDEX idx_circles_tags ON circles USING gin (tags);
CREATE INDEX idx_circles_name_trgm ON circles USING gin (name gin_trgm_ops);

CREATE TABLE circle_memberships (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    circle_id UUID NOT NULL REFERENCES circles(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role circle_member_role_enum NOT NULL DEFAULT 'member',
    status circle_member_status_enum NOT NULL DEFAULT 'active',
    invited_by UUID REFERENCES users(id) ON DELETE SET NULL,
    approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
    approved_at TIMESTAMPTZ,
    joined_at TIMESTAMPTZ,
    removed_by UUID REFERENCES users(id) ON DELETE SET NULL,
    removed_at TIMESTAMPTZ,
    ban_reason TEXT NOT NULL DEFAULT '',
    ban_expires_at TIMESTAMPTZ,
    muted_until TIMESTAMPTZ,
    mute_reason TEXT NOT NULL DEFAULT '',
    muted_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (circle_id, user_id)
);
CREATE INDEX idx_circle_memberships_user ON circle_memberships(user_id, status, circle_id);
CREATE INDEX idx_circle_memberships_circle ON circle_memberships(circle_id, status, role);

CREATE TABLE circle_invitations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    circle_id UUID NOT NULL REFERENCES circles(id) ON DELETE CASCADE,
    inviter_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    invitee_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined', 'cancelled', 'expired')),
    expires_at TIMESTAMPTZ NOT NULL,
    accepted_at TIMESTAMPTZ,
    declined_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX uq_circle_pending_invite ON circle_invitations(circle_id, invitee_id) WHERE status = 'pending';

CREATE TABLE circle_invite_links (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    circle_id UUID NOT NULL UNIQUE REFERENCES circles(id) ON DELETE CASCADE,
    created_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash VARCHAR(255) NOT NULL UNIQUE,
    mode VARCHAR(20) NOT NULL CHECK (mode IN ('join', 'request', 'invitation')),
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE circle_announcements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    circle_id UUID NOT NULL REFERENCES circles(id) ON DELETE CASCADE,
    author_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title VARCHAR(160) NOT NULL,
    body TEXT NOT NULL,
    pinned BOOLEAN NOT NULL DEFAULT FALSE,
    expires_at TIMESTAMPTZ,
    status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'deleted')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_circle_announcements_lookup ON circle_announcements(circle_id, status, pinned DESC, created_at DESC);

CREATE TABLE circle_featured_content (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    circle_id UUID NOT NULL REFERENCES circles(id) ON DELETE CASCADE,
    content_type VARCHAR(20) NOT NULL CHECK (content_type IN ('post', 'discussion', 'knowledge')),
    content_id UUID NOT NULL,
    featured_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (circle_id, content_type, content_id)
);

CREATE TABLE circle_moderation_actions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    circle_id UUID NOT NULL REFERENCES circles(id) ON DELETE CASCADE,
    actor_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    target_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    target_type VARCHAR(50) NOT NULL DEFAULT '',
    target_id UUID,
    action VARCHAR(80) NOT NULL,
    reason TEXT NOT NULL DEFAULT '',
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_circle_mod_actions_circle ON circle_moderation_actions(circle_id, created_at DESC);

CREATE TABLE posts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    author_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    circle_id UUID REFERENCES circles(id) ON DELETE SET NULL,
    title VARCHAR(255) NOT NULL DEFAULT '',
    body TEXT NOT NULL,
    image_url TEXT NOT NULL DEFAULT '',
    tags TEXT[] NOT NULL DEFAULT '{}',
    visibility content_visibility_enum NOT NULL DEFAULT 'public',
    status post_status_enum NOT NULL DEFAULT 'published',
    like_count INTEGER NOT NULL DEFAULT 0,
    comment_count INTEGER NOT NULL DEFAULT 0,
    save_count INTEGER NOT NULL DEFAULT 0,
    converted_to_discussion_id UUID,
    converted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_posts_author ON posts(author_id, created_at DESC);
CREATE INDEX idx_posts_circle_vis ON posts(circle_id, visibility, status, created_at DESC);
CREATE INDEX idx_posts_status_created ON posts(status, created_at DESC);
CREATE INDEX idx_posts_tags ON posts USING gin (tags);
CREATE INDEX idx_posts_fts ON posts USING gin (to_tsvector('english', COALESCE(title, '') || ' ' || body));

CREATE TABLE post_likes (
    post_id UUID NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (post_id, user_id)
);
CREATE INDEX idx_post_likes_user ON post_likes(user_id);

CREATE TABLE post_replies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    post_id UUID NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    parent_reply_id UUID REFERENCES post_replies(id) ON DELETE CASCADE,
    author_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body TEXT NOT NULL,
    migrated_to_contribution_id UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_post_replies_post ON post_replies(post_id, created_at ASC);
CREATE INDEX idx_post_replies_parent ON post_replies(parent_reply_id);

CREATE TABLE discussions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    author_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    circle_id UUID REFERENCES circles(id) ON DELETE SET NULL,
    title VARCHAR(255) NOT NULL,
    body TEXT NOT NULL,
    image_url TEXT NOT NULL DEFAULT '',
    category VARCHAR(100) NOT NULL DEFAULT 'General',
    tags TEXT[] NOT NULL DEFAULT '{}',
    visibility content_visibility_enum NOT NULL DEFAULT 'public',
    status discussion_status_enum NOT NULL DEFAULT 'open',
    votes INTEGER NOT NULL DEFAULT 0,
    comments_count INTEGER NOT NULL DEFAULT 0,
    contributors_count INTEGER NOT NULL DEFAULT 1,
    pinned_contribution_id UUID,
    is_locked BOOLEAN NOT NULL DEFAULT FALSE,
    origin_post_id UUID REFERENCES posts(id) ON DELETE SET NULL,
    origin_metadata JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_discussions_status_created ON discussions(status, created_at DESC);
CREATE INDEX idx_discussions_circle_vis ON discussions(circle_id, visibility, status);
CREATE INDEX idx_discussions_fts ON discussions USING gin (to_tsvector('english', title || ' ' || body));

CREATE TABLE discussion_votes (
    discussion_id UUID NOT NULL REFERENCES discussions(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (discussion_id, user_id)
);

CREATE TABLE discussion_contributions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    discussion_id UUID NOT NULL REFERENCES discussions(id) ON DELETE CASCADE,
    author_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    parent_contribution_id UUID REFERENCES discussion_contributions(id) ON DELETE CASCADE,
    body TEXT NOT NULL,
    votes INTEGER NOT NULL DEFAULT 0,
    status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'hidden', 'removed')),
    depth INTEGER NOT NULL DEFAULT 0,
    origin_post_reply_id UUID REFERENCES post_replies(id) ON DELETE SET NULL,
    is_migrated_from_post BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_contributions_discussion ON discussion_contributions(discussion_id, status, created_at ASC);

CREATE TABLE discussion_contribution_votes (
    contribution_id UUID NOT NULL REFERENCES discussion_contributions(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (contribution_id, user_id)
);
ALTER TABLE posts ADD CONSTRAINT fk_posts_converted_discussion
    FOREIGN KEY (converted_to_discussion_id) REFERENCES discussions(id) ON DELETE SET NULL;
ALTER TABLE post_replies ADD CONSTRAINT fk_post_replies_migrated_contribution
    FOREIGN KEY (migrated_to_contribution_id) REFERENCES discussion_contributions(id) ON DELETE SET NULL;
ALTER TABLE discussions ADD CONSTRAINT fk_discussions_pinned_contribution
    FOREIGN KEY (pinned_contribution_id) REFERENCES discussion_contributions(id) ON DELETE SET NULL;

CREATE TABLE source_snapshots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    source_type VARCHAR(20) NOT NULL CHECK (source_type IN ('discussion', 'post')),
    source_id UUID NOT NULL,
    source_title TEXT NOT NULL DEFAULT '',
    source_text TEXT NOT NULL DEFAULT '',
    source_author_id UUID REFERENCES users(id) ON DELETE SET NULL,
    source_author_name VARCHAR(120) NOT NULL DEFAULT '',
    snapshot_boundary_time TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    selection_criteria JSONB NOT NULL DEFAULT '{}'::jsonb,
    source_manifest JSONB NOT NULL DEFAULT '[]'::jsonb,
    total_eligible_sources INTEGER NOT NULL DEFAULT 0,
    unique_contributors INTEGER NOT NULL DEFAULT 0,
    selected_count INTEGER NOT NULL DEFAULT 0,
    status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'stale', 'archived')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_source_snapshots_source ON source_snapshots(source_type, source_id);

CREATE TABLE source_analyses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    snapshot_id UUID NOT NULL REFERENCES source_snapshots(id) ON DELETE CASCADE,
    source_type VARCHAR(20) NOT NULL CHECK (source_type IN ('discussion', 'post')),
    source_id UUID NOT NULL,
    algorithm_version VARCHAR(60) NOT NULL DEFAULT 'v1.0-tfidf-zero-cost',
    stats JSONB NOT NULL DEFAULT '{}'::jsonb,
    themes JSONB NOT NULL DEFAULT '[]'::jsonb,
    suggested_outline JSONB NOT NULL DEFAULT '[]'::jsonb,
    status VARCHAR(20) NOT NULL DEFAULT 'ready' CHECK (status IN ('ready', 'processing', 'failed')),
    error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE knowledge_articles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    author_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    circle_id UUID REFERENCES circles(id) ON DELETE SET NULL,
    visibility content_visibility_enum NOT NULL DEFAULT 'public',
    title VARCHAR(255) NOT NULL,
    subtitle VARCHAR(255) NOT NULL DEFAULT '',
    summary TEXT NOT NULL,
    content TEXT NOT NULL DEFAULT '',
    body JSONB NOT NULL DEFAULT '[]'::jsonb,
    cover_image TEXT NOT NULL DEFAULT '',
    format knowledge_format_enum NOT NULL DEFAULT 'guide',
    category VARCHAR(100) NOT NULL DEFAULT 'General',
    topics TEXT[] NOT NULL DEFAULT '{}',
    tags TEXT[] NOT NULL DEFAULT '{}',
    read_time VARCHAR(50) NOT NULL DEFAULT '5 min read',
    reading_time_minutes INTEGER NOT NULL DEFAULT 5,
    origin_type VARCHAR(50) NOT NULL DEFAULT 'independent',
    origin_post_id UUID REFERENCES posts(id) ON DELETE SET NULL,
    origin_discussion_id UUID REFERENCES discussions(id) ON DELETE SET NULL,
    origin_circle_id UUID REFERENCES circles(id) ON DELETE SET NULL,
    source TEXT NOT NULL DEFAULT 'Independent article',
    source_snapshot_id UUID REFERENCES source_snapshots(id) ON DELETE SET NULL,
    source_references JSONB NOT NULL DEFAULT '[]'::jsonb,
    contributors_credited TEXT[] NOT NULL DEFAULT '{}',
    external_references JSONB NOT NULL DEFAULT '[]'::jsonb,
    ai_assisted BOOLEAN NOT NULL DEFAULT FALSE,
    ai_disclosure TEXT NOT NULL DEFAULT '',
    status knowledge_status_enum NOT NULL DEFAULT 'published',
    helpful_votes INTEGER NOT NULL DEFAULT 0,
    save_count INTEGER NOT NULL DEFAULT 0,
    published_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_knowledge_status_created ON knowledge_articles(status, published_at DESC);
CREATE INDEX idx_knowledge_circle_vis ON knowledge_articles(circle_id, visibility, status);
CREATE INDEX idx_knowledge_tags ON knowledge_articles USING gin (tags);
CREATE INDEX idx_knowledge_fts ON knowledge_articles USING gin (to_tsvector('english', title || ' ' || summary || ' ' || content));

CREATE TABLE knowledge_drafts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    author_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    circle_id UUID REFERENCES circles(id) ON DELETE SET NULL,
    visibility content_visibility_enum NOT NULL DEFAULT 'public',
    title VARCHAR(255) NOT NULL DEFAULT '',
    subtitle VARCHAR(255) NOT NULL DEFAULT '',
    summary TEXT NOT NULL DEFAULT '',
    format knowledge_format_enum NOT NULL DEFAULT 'guide',
    category VARCHAR(100) NOT NULL DEFAULT 'Thinking',
    topics TEXT[] NOT NULL DEFAULT '{}',
    tags TEXT[] NOT NULL DEFAULT '{}',
    cover_image TEXT NOT NULL DEFAULT '',
    body JSONB NOT NULL DEFAULT '[]'::jsonb,
    outline JSONB NOT NULL DEFAULT '[]'::jsonb,
    source_type VARCHAR(30) NOT NULL DEFAULT 'independent',
    source_id UUID,
    source_snapshot_id UUID REFERENCES source_snapshots(id) ON DELETE SET NULL,
    source_analysis_id UUID REFERENCES source_analyses(id) ON DELETE SET NULL,
    source_references JSONB NOT NULL DEFAULT '[]'::jsonb,
    use_source_context BOOLEAN NOT NULL DEFAULT TRUE,
    ai_assisted BOOLEAN NOT NULL DEFAULT FALSE,
    ai_disclosure TEXT NOT NULL DEFAULT '',
    published_article_id UUID REFERENCES knowledge_articles(id) ON DELETE SET NULL,
    version_number INTEGER NOT NULL DEFAULT 1,
    status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'published', 'discarded')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_knowledge_drafts_author ON knowledge_drafts(author_id, status, updated_at DESC);

CREATE TABLE knowledge_versions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    draft_id UUID REFERENCES knowledge_drafts(id) ON DELETE CASCADE,
    article_id UUID REFERENCES knowledge_articles(id) ON DELETE CASCADE,
    version_number INTEGER NOT NULL,
    title VARCHAR(255) NOT NULL DEFAULT '',
    subtitle VARCHAR(255) NOT NULL DEFAULT '',
    summary TEXT NOT NULL DEFAULT '',
    body JSONB NOT NULL DEFAULT '[]'::jsonb,
    outline JSONB NOT NULL DEFAULT '[]'::jsonb,
    source_references JSONB NOT NULL DEFAULT '[]'::jsonb,
    change_summary TEXT NOT NULL DEFAULT 'Manual checkpoint',
    author_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    is_published_snapshot BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (draft_id IS NOT NULL OR article_id IS NOT NULL)
);
CREATE INDEX idx_knowledge_versions_article ON knowledge_versions(article_id, version_number DESC);
CREATE INDEX idx_knowledge_versions_draft ON knowledge_versions(draft_id, version_number DESC);

CREATE TABLE generation_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    job_type VARCHAR(40) NOT NULL CHECK (job_type IN ('source_analysis', 'outline_generation', 'section_draft', 'update_sources')),
    source_type VARCHAR(20) CHECK (source_type IN ('discussion', 'post')),
    source_id UUID,
    draft_id UUID REFERENCES knowledge_drafts(id) ON DELETE SET NULL,
    snapshot_id UUID REFERENCES source_snapshots(id) ON DELETE SET NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'collecting', 'analyzing', 'generating_outline', 'drafting', 'completed', 'failed', 'cancelled')),
    progress_percent INTEGER NOT NULL DEFAULT 0 CHECK (progress_percent BETWEEN 0 AND 100),
    current_stage_label VARCHAR(255) NOT NULL DEFAULT 'Initializing job...',
    idempotency_key VARCHAR(128),
    result_data JSONB,
    error_message TEXT,
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_generation_jobs_user ON generation_jobs(user_id, status, created_at DESC);
CREATE INDEX idx_generation_jobs_idempotency ON generation_jobs(user_id, idempotency_key) WHERE idempotency_key IS NOT NULL;

CREATE TABLE ai_usage_ledgers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    operation_type VARCHAR(30) NOT NULL CHECK (operation_type IN ('outline', 'draft', 'section', 'rewrite', 'assistant', 'review')),
    draft_id UUID REFERENCES knowledge_drafts(id) ON DELETE SET NULL,
    job_id UUID REFERENCES generation_jobs(id) ON DELETE SET NULL,
    provider VARCHAR(40) NOT NULL DEFAULT 'disabled',
    model VARCHAR(80) NOT NULL DEFAULT 'none',
    input_tokens INTEGER NOT NULL DEFAULT 0,
    output_tokens INTEGER NOT NULL DEFAULT 0,
    estimated_cost_inr NUMERIC(12, 6),
    duration_ms INTEGER NOT NULL DEFAULT 0,
    success BOOLEAN NOT NULL DEFAULT TRUE,
    error_reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_ai_usage_user_month ON ai_usage_ledgers(user_id, created_at DESC);

CREATE TABLE conversations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    type conversation_type_enum NOT NULL DEFAULT 'direct',
    circle_id UUID REFERENCES circles(id) ON DELETE CASCADE,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    last_message TEXT NOT NULL DEFAULT '',
    last_message_sender_id UUID REFERENCES users(id) ON DELETE SET NULL,
    last_message_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    settings JSONB NOT NULL DEFAULT '{"notificationsEnabled":true}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX uq_circle_group_conversation ON conversations(circle_id)
    WHERE type = 'circle_group' AND circle_id IS NOT NULL;
ALTER TABLE circles ADD CONSTRAINT fk_circles_group_conversation
    FOREIGN KEY (group_conversation_id) REFERENCES conversations(id) ON DELETE SET NULL;

CREATE TABLE conversation_participants (
    conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    is_muted BOOLEAN NOT NULL DEFAULT FALSE,
    joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_read_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (conversation_id, user_id)
);
CREATE INDEX idx_conv_participants_user ON conversation_participants(user_id);

CREATE TABLE messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    sender_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body TEXT NOT NULL CHECK (length(body) <= 5000),
    attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
    moderation_status VARCHAR(30) NOT NULL DEFAULT 'active' CHECK (moderation_status IN ('active', 'removed', 'hidden')),
    edited_at TIMESTAMPTZ,
    deleted_at TIMESTAMPTZ,
    deleted_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_messages_conv_created ON messages(conversation_id, created_at DESC);

CREATE TABLE message_reads (
    message_id UUID NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    read_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (message_id, user_id)
);

CREATE TABLE notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    recipient_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    actor_id UUID REFERENCES users(id) ON DELETE SET NULL,
    type VARCHAR(50) NOT NULL CHECK (type IN ('follow', 'like', 'comment', 'contribution', 'mention', 'knowledge_published', 'circle_join', 'content_deleted', 'moderation', 'system')),
    title VARCHAR(255) NOT NULL,
    message TEXT NOT NULL DEFAULT '',
    reason TEXT NOT NULL DEFAULT '',
    target_type VARCHAR(50),
    target_id UUID,
    circle_id UUID REFERENCES circles(id) ON DELETE CASCADE,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_notifications_recipient ON notifications(recipient_id, is_read, created_at DESC);

CREATE TABLE saves (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    item_type VARCHAR(50) NOT NULL CHECK (item_type IN ('post', 'discussion', 'knowledge')),
    item_id UUID NOT NULL,
    title TEXT,
    description TEXT,
    author TEXT,
    category TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, item_type, item_id)
);

CREATE TABLE reports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reporter_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    target_type VARCHAR(30) NOT NULL CHECK (target_type IN ('post', 'discussion', 'contribution', 'knowledge', 'message', 'circle', 'user')),
    circle_id UUID REFERENCES circles(id) ON DELETE CASCADE,
    target_id UUID NOT NULL,
    reason TEXT NOT NULL,
    details TEXT NOT NULL DEFAULT '',
    status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_review', 'actioned', 'dismissed')),
    action_taken TEXT,
    moderator_id UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_reports_status ON reports(status, circle_id, created_at DESC);

CREATE TABLE audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    actor_name VARCHAR(120),
    actor_role VARCHAR(40),
    action VARCHAR(100) NOT NULL,
    target_type VARCHAR(50),
    target_id UUID,
    reason TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- migrate:down
DROP TABLE audit_logs;
DROP TABLE reports;
DROP TABLE saves;
DROP TABLE notifications;
DROP TABLE message_reads;
DROP TABLE messages;
DROP TABLE conversation_participants;
DROP TABLE conversations;
DROP TABLE ai_usage_ledgers;
DROP TABLE generation_jobs;
DROP TABLE knowledge_versions;
DROP TABLE knowledge_drafts;
DROP TABLE knowledge_articles;
DROP TABLE source_analyses;
DROP TABLE source_snapshots;
DROP TABLE discussion_contribution_votes;
DROP TABLE discussion_contributions;
DROP TABLE discussion_votes;
DROP TABLE discussions;
DROP TABLE post_replies;
DROP TABLE post_likes;
DROP TABLE posts;
DROP TABLE circle_moderation_actions;
DROP TABLE circle_featured_content;
DROP TABLE circle_announcements;
DROP TABLE circle_invite_links;
DROP TABLE circle_invitations;
DROP TABLE circle_memberships;
DROP TABLE circles;
DROP TABLE user_followers;
DROP TABLE users;

DROP TYPE conversation_type_enum;
DROP TYPE knowledge_status_enum;
DROP TYPE knowledge_format_enum;
DROP TYPE discussion_status_enum;
DROP TYPE post_status_enum;
DROP TYPE content_visibility_enum;
DROP TYPE circle_member_status_enum;
DROP TYPE circle_member_role_enum;
DROP TYPE circle_status_enum;
DROP TYPE circle_visibility_enum;
DROP TYPE circle_join_policy_enum;
DROP TYPE message_permission_enum;
DROP TYPE profile_visibility_enum;
DROP TYPE account_status_enum;
DROP TYPE platform_role_enum;
