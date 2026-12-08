-- migrate:up
ALTER TABLE posts
    ADD COLUMN author_name VARCHAR(120),
    ADD COLUMN author_initials VARCHAR(10),
    ADD COLUMN author_color VARCHAR(30),
    ADD COLUMN circle_name VARCHAR(100);

ALTER TABLE post_replies
    ADD COLUMN author_name VARCHAR(120),
    ADD COLUMN author_initials VARCHAR(10),
    ADD COLUMN author_color VARCHAR(30);

ALTER TABLE discussions
    ADD COLUMN author_name VARCHAR(120),
    ADD COLUMN author_initials VARCHAR(10),
    ADD COLUMN author_color VARCHAR(30);

ALTER TABLE discussion_contributions
    ADD COLUMN author_name VARCHAR(120),
    ADD COLUMN author_initials VARCHAR(10),
    ADD COLUMN author_color VARCHAR(30);

ALTER TABLE knowledge_articles
    ADD COLUMN author_name VARCHAR(120),
    ADD COLUMN author_initials VARCHAR(10),
    ADD COLUMN author_color VARCHAR(30),
    ADD COLUMN version INTEGER NOT NULL DEFAULT 1;

-- migrate:down
ALTER TABLE knowledge_articles
    DROP COLUMN version,
    DROP COLUMN author_color,
    DROP COLUMN author_initials,
    DROP COLUMN author_name;

ALTER TABLE discussion_contributions
    DROP COLUMN author_color,
    DROP COLUMN author_initials,
    DROP COLUMN author_name;

ALTER TABLE discussions
    DROP COLUMN author_color,
    DROP COLUMN author_initials,
    DROP COLUMN author_name;

ALTER TABLE post_replies
    DROP COLUMN author_color,
    DROP COLUMN author_initials,
    DROP COLUMN author_name;

ALTER TABLE posts
    DROP COLUMN circle_name,
    DROP COLUMN author_color,
    DROP COLUMN author_initials,
    DROP COLUMN author_name;
