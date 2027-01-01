-- migrate:up
ALTER TABLE users
  ADD COLUMN pinned_post UUID REFERENCES posts(id) ON DELETE SET NULL,
  ADD COLUMN pinned_discussion UUID REFERENCES discussions(id) ON DELETE SET NULL,
  ADD COLUMN pinned_knowledge UUID REFERENCES knowledge_articles(id) ON DELETE SET NULL,
  ADD CONSTRAINT single_profile_pin CHECK (num_nonnulls(pinned_post, pinned_discussion, pinned_knowledge) <= 1);

-- migrate:down
ALTER TABLE users DROP CONSTRAINT single_profile_pin,
  DROP COLUMN pinned_post, DROP COLUMN pinned_discussion, DROP COLUMN pinned_knowledge;
