-- migrate:up
-- Keep the indexed people directory and every other reader on the same totals.
-- Block writes while establishing the starting counts for the trigger.
LOCK TABLE user_followers IN SHARE ROW EXCLUSIVE MODE;

CREATE FUNCTION sync_follow_counts() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP IN ('DELETE', 'UPDATE') THEN
    UPDATE users SET following_count = following_count - 1 WHERE id = OLD.follower_id;
    UPDATE users SET followers_count = followers_count - 1 WHERE id = OLD.following_id;
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    UPDATE users SET following_count = following_count + 1 WHERE id = NEW.follower_id;
    UPDATE users SET followers_count = followers_count + 1 WHERE id = NEW.following_id;
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER sync_follow_counts
AFTER INSERT OR DELETE OR UPDATE OF follower_id, following_id ON user_followers
FOR EACH ROW EXECUTE FUNCTION sync_follow_counts();

WITH counts AS (
  SELECT u.id, COALESCE(inbound.total, 0) AS followers, COALESCE(outbound.total, 0) AS following
  FROM users u
  LEFT JOIN (SELECT following_id, count(*)::int AS total FROM user_followers GROUP BY following_id)
    inbound ON inbound.following_id = u.id
  LEFT JOIN (SELECT follower_id, count(*)::int AS total FROM user_followers GROUP BY follower_id)
    outbound ON outbound.follower_id = u.id
)
UPDATE users u SET followers_count = c.followers, following_count = c.following
FROM counts c WHERE u.id = c.id
  AND (u.followers_count, u.following_count) IS DISTINCT FROM (c.followers, c.following);

-- Match the discussion reader: only authors of active contributions count.
ALTER TABLE discussions ALTER COLUMN contributors_count SET DEFAULT 0;
WITH counts AS (
  SELECT d.id, count(DISTINCT dc.author_id)::int AS contributors, count(dc.id)::int AS comments
  FROM discussions d
  LEFT JOIN discussion_contributions dc ON dc.discussion_id = d.id AND dc.status = 'active'
  GROUP BY d.id
)
UPDATE discussions d SET contributors_count = c.contributors, comments_count = c.comments
FROM counts c WHERE d.id = c.id
  AND (d.contributors_count, d.comments_count) IS DISTINCT FROM (c.contributors, c.comments);

-- migrate:down
-- Keep the corrected values. The previous application maintains counts on toggle.
DROP TRIGGER sync_follow_counts ON user_followers;
DROP FUNCTION sync_follow_counts();
ALTER TABLE discussions ALTER COLUMN contributors_count SET DEFAULT 1;
