-- migrate:up
CREATE TABLE knowledge_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  article_id uuid NOT NULL REFERENCES knowledge_articles(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  parent_comment_id uuid,
  body text NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 10000),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (article_id, id),
  FOREIGN KEY (article_id, parent_comment_id) REFERENCES knowledge_comments(article_id, id) ON DELETE CASCADE
);
CREATE INDEX knowledge_comments_thread ON knowledge_comments(article_id, created_at, id);

CREATE TABLE knowledge_comment_likes (
  comment_id uuid NOT NULL REFERENCES knowledge_comments(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (comment_id, user_id)
);
CREATE TABLE post_reply_likes (
  comment_id uuid NOT NULL REFERENCES post_replies(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (comment_id, user_id)
);
CREATE TABLE discussion_contribution_likes (
  comment_id uuid NOT NULL REFERENCES discussion_contributions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (comment_id, user_id)
);

-- migrate:down
DO $$
BEGIN
  IF EXISTS (SELECT FROM knowledge_comments) OR EXISTS (SELECT FROM post_reply_likes)
    OR EXISTS (SELECT FROM discussion_contribution_likes) THEN
    RAISE EXCEPTION 'Review existing comments and likes before rollback';
  END IF;
END $$;
DROP TABLE discussion_contribution_likes, post_reply_likes, knowledge_comment_likes, knowledge_comments;
