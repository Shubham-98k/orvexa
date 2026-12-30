-- migrate:up
CREATE TABLE feed_activity_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL,
  viewer_id uuid REFERENCES users(id) ON DELETE SET NULL,
  post_id uuid NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  event_type text NOT NULL CHECK (event_type IN ('impression', 'open')),
  feed_mode text NOT NULL CHECK (feed_mode IN ('for-you', 'following', 'latest', 'trending')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX uq_feed_session_impression
  ON feed_activity_events(session_id, post_id) WHERE event_type = 'impression';
CREATE INDEX idx_feed_activity_post_time ON feed_activity_events(post_id, created_at);

-- migrate:down
DROP TABLE feed_activity_events;
