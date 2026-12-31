-- migrate:up
ALTER TABLE users ADD COLUMN allow_knowledge_reuse BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE knowledge_articles
  ADD COLUMN origin_knowledge_id UUID REFERENCES knowledge_articles(id) ON DELETE SET NULL,
  ADD COLUMN origin_link_removed BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE source_snapshots DROP CONSTRAINT source_snapshots_source_type_check,
  ADD CONSTRAINT source_snapshots_source_type_check CHECK (source_type IN ('discussion', 'post', 'knowledge'));
ALTER TABLE source_analyses DROP CONSTRAINT source_analyses_source_type_check,
  ADD CONSTRAINT source_analyses_source_type_check CHECK (source_type IN ('discussion', 'post', 'knowledge'));

-- migrate:down
ALTER TABLE source_analyses DROP CONSTRAINT source_analyses_source_type_check,
  ADD CONSTRAINT source_analyses_source_type_check CHECK (source_type IN ('discussion', 'post')) NOT VALID;
ALTER TABLE source_snapshots DROP CONSTRAINT source_snapshots_source_type_check,
  ADD CONSTRAINT source_snapshots_source_type_check CHECK (source_type IN ('discussion', 'post')) NOT VALID;
ALTER TABLE knowledge_articles DROP COLUMN origin_link_removed, DROP COLUMN origin_knowledge_id;
ALTER TABLE users DROP COLUMN allow_knowledge_reuse;
