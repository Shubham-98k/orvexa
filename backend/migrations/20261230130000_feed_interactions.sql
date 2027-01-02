-- migrate:up
CREATE TABLE feed_interactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  viewer_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  feed_session_id uuid NOT NULL,
  item_type text NOT NULL CHECK (item_type IN ('post', 'discussion', 'knowledge')),
  item_id uuid NOT NULL,
  event_type text NOT NULL CHECK (event_type IN ('impression', 'open', 'like', 'save')),
  dedupe_key text NOT NULL CHECK (char_length(dedupe_key) BETWEEN 1 AND 128),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (viewer_id, feed_session_id, item_type, item_id, event_type)
);
CREATE INDEX idx_feed_interactions_item_time
  ON feed_interactions(item_type, item_id, created_at DESC);
CREATE INDEX idx_feed_interactions_viewer_time
  ON feed_interactions(viewer_id, created_at DESC);

-- migrate:down
DROP TABLE feed_interactions;
