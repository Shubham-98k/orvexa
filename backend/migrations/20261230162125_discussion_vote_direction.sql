-- migrate:up
ALTER TABLE discussion_votes ADD COLUMN direction smallint NOT NULL DEFAULT 1 CHECK (direction IN (-1, 1));
ALTER TABLE discussion_contribution_votes ADD COLUMN direction smallint NOT NULL DEFAULT 1 CHECK (direction IN (-1, 1));

-- migrate:down
-- The old schema only represents upvotes. Refuse to discard existing downvotes.
DO $$
BEGIN
  IF EXISTS (SELECT FROM discussion_votes WHERE direction = -1)
    OR EXISTS (SELECT FROM discussion_contribution_votes WHERE direction = -1) THEN
    RAISE EXCEPTION 'Cannot roll back vote directions while downvotes exist';
  END IF;
END $$;
ALTER TABLE discussion_votes DROP COLUMN direction;
ALTER TABLE discussion_contribution_votes DROP COLUMN direction;
