-- migrate:up
-- Hearts were independent of votes. Do not convert them into votes.
DROP TABLE discussion_contribution_likes;

-- migrate:down
-- Restores the schema only. Historical reactions require a pre-migration backup.
CREATE TABLE discussion_contribution_likes (
  comment_id uuid NOT NULL REFERENCES discussion_contributions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (comment_id, user_id)
);
